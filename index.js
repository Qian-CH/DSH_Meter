/**
 * Host half of DSH_Meter, a compact usage bar for the DSH sidebar.
 * Aggregates today's provider-reported usage from persisted DSH sessions and
 * estimates cost per request with the official DeepSeek price table and peak hours.
 */
import {
  MODEL_PRICES,
  PRICING_INFO,
  beijingParts,
  isPeakTime,
} from './pricing.js';
import {
  HOLIDAY_RETRY_INTERVAL_MS,
  HOLIDAY_REFRESH_INTERVAL_MS,
  HolidayCalendar,
  holidayCachePath,
  loadHolidayCache,
  refreshHolidayCalendar,
  saveHolidayCache,
} from './holidays.js';

const USAGE_PATH = '/api/dsh-meter/usage';
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;
/** Parsed usage older than this is not needed for today's window and is dropped from the cache. */
const CACHE_RETENTION_MS = 7 * DAY_MS;

export const inject = ['webServer', 'sessionQuery'];

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx host context.
 */
export function apply(ctx, options = {}) {
  const calendar = new HolidayCalendar();
  /** @type {Map<string, { signature: string, entries: Array<object> }>} */
  const sessionCache = new Map();
  if (options.enableHolidayRefresh !== false) {
    ctx.effect(() => {
      let disposed = false;
      let timer;
      let cacheLoaded = false;
      const cachePath = holidayCachePath();
      const report = (error) => console.warn('[dsh-meter] holiday refresh failed:', error?.message ?? error);
      const run = async () => {
        if (!cacheLoaded) {
          cacheLoaded = true;
          await loadHolidayCache(cachePath, calendar);
        }
        const result = await refreshHolidayCalendar(calendar);
        if (result.changed) {
          try { await saveHolidayCache(cachePath, calendar); }
          catch (error) { console.warn('[dsh-meter] holiday cache write failed:', error?.message ?? error); }
        }
        for (const item of result.results) {
          if (!item.ok && item.status !== 404) {
            console.warn(`[dsh-meter] holiday refresh failed for ${item.year}: ${item.error}`);
          }
        }
        if (disposed) return;
        const delay = result.results.every(item => item.ok)
          ? HOLIDAY_REFRESH_INTERVAL_MS
          : HOLIDAY_RETRY_INTERVAL_MS;
        timer = setTimeout(() => { void run().catch(report); }, delay);
        if (typeof timer.unref === 'function') timer.unref();
      };
      void run().catch(report);
      return () => {
        disposed = true;
        if (timer !== undefined) clearTimeout(timer);
      };
    }, 'dsh-meter: holiday schedule refresh');
  }
  let computing;
  const compute = () => {
    if (computing !== undefined) return computing;
    computing = aggregate(ctx, sessionCache, calendar).finally(() => { computing = undefined; });
    return computing;
  };
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: USAGE_PATH,
    resource: async () => {
      try {
        const value = await compute();
        return new Response(JSON.stringify({ ok: true, ...value }), {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        });
      } catch (_error) {
        return new Response(JSON.stringify({ ok: false, error: 'usage-unavailable' }), {
          status: 500,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
    },
  }), 'dsh-meter: daily usage route');
}

/**
 * Current Beijing natural-day window as epoch milliseconds.
 * @param {number} now epoch milliseconds.
 */
export function beijingDayWindow(now) {
  const shifted = new Date(now + BEIJING_OFFSET_MS);
  const dayStart = Date.UTC(shifted.getUTCFullYear(), shifted.getUTCMonth(), shifted.getUTCDate()) - BEIJING_OFFSET_MS;
  return { dayStart, dayEnd: dayStart + DAY_MS };
}

/**
 * Aggregate provider-reported assistant usage for today's Beijing calendar day.
 * Reads only token counts and route/model metadata; conversation content is never returned.
 * Fork-inherited prefix events are skipped and the persisted event sequence identifies each request,
 * so multi-tab reads, reconnects and repeated polls cannot double count.
 * Complete logs are re-read only when a session's lightweight observation signature
 * (source, cursor, inherited count, durable revision) changes.
 * @param {import('@deepseek-ai/cordis').Context} ctx host context.
 * @param {Map<string, { signature: string, entries: Array<object> }>} sessionCache parsed per-session usage.
 * @param {HolidayCalendar} calendar statutory-holiday schedule for the pricing check.
 */
async function aggregate(ctx, sessionCache, calendar) {
  const now = Date.now();
  const { dayStart, dayEnd } = beijingDayWindow(now);
  const records = await ctx.sessionQuery.listSessions();
  const activeIds = new Set();
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, uncachedInput: 0, total: 0 };
  const models = new Map();
  const unpricedModels = new Set();
  const uncoveredYears = new Set();
  const seen = new Set();
  let costYuan = 0;
  let requests = 0;
  for (const record of records) {
    const sessionId = record.header.id;
    activeIds.add(sessionId);
    const signature = await sessionSignature(ctx, sessionId);
    const cached = sessionCache.get(sessionId);
    let entries;
    if (signature !== undefined && cached?.signature === signature) {
      entries = cached.entries;
    } else {
      let snapshot;
      try { snapshot = await ctx.sessionQuery.readSession(sessionId); }
      catch { continue; }
      entries = extractUsageEntries(snapshot, now);
      if (signature === undefined) sessionCache.delete(sessionId);
      else sessionCache.set(sessionId, { signature, entries });
    }
    for (const entry of entries) {
      if (entry.time < dayStart || entry.time >= dayEnd) continue;
      const key = `${sessionId}:${entry.seq}`;
      if (seen.has(key)) continue;
      seen.add(key);
      requests += 1;
      tokens.uncachedInput += entry.counts.uncachedInput;
      tokens.cacheRead += entry.counts.cacheRead;
      tokens.cacheWrite += entry.counts.cacheWrite;
      tokens.input += entry.inputTotal;
      tokens.output += entry.counts.output;
      tokens.total += entry.total;
      const modelEntry = models.get(entry.model) ?? { model: entry.model, requests: 0, inputTokens: 0, outputTokens: 0, costYuan: 0, priced: true };
      modelEntry.requests += 1;
      modelEntry.inputTokens += entry.inputTotal;
      modelEntry.outputTokens += entry.counts.output;
      const price = MODEL_PRICES[entry.model];
      if (price === undefined) {
        unpricedModels.add(entry.model);
        modelEntry.priced = false;
      } else if (!calendar.hasYear(beijingParts(entry.time).year)) {
        uncoveredYears.add(beijingParts(entry.time).year);
        modelEntry.priced = false;
      } else {
        const tier = isPeakTime(entry.time, calendar) ? price.peak : price.offPeak;
        const eventCost = (
          entry.counts.cacheRead * tier.cacheHit
          + (entry.counts.uncachedInput + entry.counts.cacheWrite) * tier.cacheMiss
          + entry.counts.output * tier.output
        ) / PRICING_INFO.unitTokens;
        costYuan += eventCost;
        modelEntry.costYuan += eventCost;
      }
      models.set(entry.model, modelEntry);
    }
  }
  for (const sessionId of sessionCache.keys()) {
    if (!activeIds.has(sessionId)) sessionCache.delete(sessionId);
  }
  const priced = unpricedModels.size === 0 && uncoveredYears.size === 0;
  return {
    dayStart,
    dayEnd,
    generatedAt: now,
    requests,
    tokens,
    // Spec: show "—" instead of an incomplete or unreliable money estimate.
    costYuan: priced ? Math.round(costYuan * 1_000_000) / 1_000_000 : null,
    priced,
    unpricedModels: [...unpricedModels],
    uncoveredHolidayYears: [...uncoveredYears].sort((a, b) => a - b),
    pricing: {
      source: PRICING_INFO.source,
      retrievedAt: PRICING_INFO.retrievedAt,
      currency: PRICING_INFO.currency,
      timeZone: PRICING_INFO.timeZone,
      holidayCoverageYears: calendar.coverageYears(),
    },
    models: [...models.values()].map(entry => ({
      ...entry,
      costYuan: entry.priced ? Math.round(entry.costYuan * 1_000_000) / 1_000_000 : null,
    })),
  };
}

/**
 * Lightweight invalidation signature for one session. observeSession does not copy
 * the event log unless events are read, so unchanged sessions stay cheap between polls.
 * @param {import('@deepseek-ai/cordis').Context} ctx host context.
 * @param {string} sessionId logical session id.
 * @returns {Promise<string | undefined>} signature, or undefined when observation is unavailable.
 */
async function sessionSignature(ctx, sessionId) {
  const query = ctx.sessionQuery;
  if (typeof query.observeSession !== 'function') return undefined;
  let observation;
  try { observation = await query.observeSession(sessionId, { projectionMode: 'none' }); }
  catch { return undefined; }
  try {
    const revision = observation.revision === undefined ? '' : String(observation.revision);
    const inherited = Number.isFinite(observation.inheritedEventCount) ? observation.inheritedEventCount : 0;
    return `${observation.source}:${observation.cursor}:${inherited}:${revision}`;
  } finally {
    try { observation.dispose(); } catch { /* observation disposal is best-effort */ }
  }
}

/**
 * Extract only the compact provider usage fields needed by the daily aggregate.
 * @param {{ events: Array<object>, inheritedEventCount?: number }} snapshot full raw log snapshot.
 * @param {number} now current epoch milliseconds.
 */
function extractUsageEntries(snapshot, now) {
  const entries = [];
  const inherited = Number.isFinite(snapshot.inheritedEventCount) ? snapshot.inheritedEventCount : 0;
  const keepFrom = now - CACHE_RETENTION_MS;
  for (let i = inherited; i < snapshot.events.length; i++) {
    const event = snapshot.events[i];
    if (event.type !== 'assistant/message' || typeof event.time !== 'number') continue;
    if (event.time < keepFrom) continue;
    const usage = event.data?.usage;
    if (usage === undefined || usage === null) continue;
    const counts = {
      uncachedInput: nonNegative(usage.inputTokens),
      output: nonNegative(usage.outputTokens),
      cacheRead: nonNegative(usage.cacheReadTokens),
      cacheWrite: nonNegative(usage.cacheWriteTokens),
    };
    // Cached input is part of input; reasoning is already included in outputTokens.
    const inputTotal = counts.uncachedInput + counts.cacheRead + counts.cacheWrite;
    const total = inputTotal + counts.output;
    if (total === 0) continue;
    const source = event.data?.message?.source ?? event.data?.source;
    const model = typeof source?.model === 'string' && source.model.length > 0 ? source.model : 'unknown';
    const provider = typeof source?.provider === 'string' ? source.provider : '';
    // The bar covers this account's DeepSeek routes only.
    if (provider !== '' && !provider.startsWith('deepseek')) continue;
    entries.push({ seq: event.seq, time: event.time, model, counts, inputTotal, total });
  }
  return entries;
}

/** @param {unknown} value @returns {number} safe non-negative token count. */
function nonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}
