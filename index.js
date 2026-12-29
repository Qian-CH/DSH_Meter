import { officialEndpoint } from './official.js';
import { auxiliaryLedger, trashReader } from './supplement.js';
import { goEndpoint } from './opencode.js';
const OFFICIAL_DS = new Set(['deepseek','deepseek-account','deepseek-official']);
import { quotaEndpoint } from './qoder.js';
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
const USAGE_TIMEOUT_MS = 10_000;
const SESSION_RECHECK_INTERVAL_MS = 5 * 60 * 1000;

export const inject = ['webServer', 'sessionQuery'];

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx host context.
 */
export function apply(ctx, options = {}) {
  const calendar = new HolidayCalendar();
  /** @type {Map<string, { signature: string, entries: Array<object> }>} */
  const sessionCache = new Map();
  const usageTimeoutMs = positiveNumber(options.usageTimeoutMs, USAGE_TIMEOUT_MS);
  const sessionRecheckIntervalMs = positiveNumber(options.sessionRecheckIntervalMs, SESSION_RECHECK_INTERVAL_MS);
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
  const auxiliary = typeof ctx.on === 'function' && options.observeAuxiliary !== false
    ? auxiliaryLedger(ctx, OFFICIAL_DS, options.ledgerDir) : null;
  const trash = trashReader(extractUsageEntries, options.trashDir);
  const computing = new Map();
  const compute = (includeTrash) => {
    if (computing.has(includeTrash)) return computing.get(includeTrash);
    const task = aggregate(ctx, sessionCache, calendar, {
      auxiliary, trash: includeTrash ? trash : null,
      timeoutMs: usageTimeoutMs,
      recheckIntervalMs: sessionRecheckIntervalMs,
    }).finally(() => computing.delete(includeTrash));
    computing.set(includeTrash,task);
    return task;
  };
  ctx.effect(() => ctx.webServer.register({
    kind: 'exact',
    path: USAGE_PATH,
    resource: async (request) => {
      try {
        const { other, ...value } = await compute(request?.headers?.get('x-dsh-meter-trash') === 'include');
        if (request?.headers?.get('x-dsh-meter-go') === 'local') {
          const custom = request.headers.get('x-dsh-meter-provider');
          const ids = new Set(['opencode-go','opencode_go']);
          if (custom && custom.length <= 2048) ids.add(decodeURIComponent(custom));
          let requests=0, tokens=0, deepseekTokens=0;
          for (const id of ids) {
            const row=other.get(id);
            if (row) { requests+=row.requests;tokens+=row.tokens;deepseekTokens+=row.deepseekTokens; }
          }
          return Response.json({ok:true,requests,tokens,deepseekTokens,generatedAt:value.generatedAt}, {headers:{'cache-control':'no-store'}});
        }
        return new Response(JSON.stringify({ ok: true, ...value }), {
          status: 200,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        });
      } catch (_error) {
        const timedOut = _error?.code === 'USAGE_TIMEOUT';
        return new Response(JSON.stringify({ ok: false, error: timedOut ? 'usage-timeout' : 'usage-unavailable' }), {
          status: timedOut ? 504 : 500,
          headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' },
        });
      }
    },
  }), 'dsh-meter: daily usage route');
  ctx.effect(() => {
    const endpoint=officialEndpoint(ctx);
    const off=ctx.on?.('deepseek-account/signed-out',endpoint.reset);
    const unregister=ctx.webServer.register({kind:'exact',path:'/api/dsh-meter/official',auth:'required',resource:endpoint.resource});
    return () => {endpoint.stop();off?.();unregister();};
  }, 'dsh-meter: official usage');
  ctx.effect(() => {
    const endpoint = quotaEndpoint();
    const unregister = ctx.webServer.register({ kind: 'exact', path: '/api/dsh-meter/qoder',
      auth: 'required', resource: endpoint.resource });
    return () => { endpoint.stop(); unregister(); };
  }, 'dsh-meter: regional quota');
  ctx.effect(() => {
    const endpoint=goEndpoint({ ctx });
    const unregister=ctx.webServer.register({kind:'exact',path:'/api/dsh-meter/opencode-go',auth:'required',resource:endpoint.resource});
    return () => {endpoint.stop();unregister();};
  }, 'dsh-meter: OpenCode Go');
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
 * Counts model usage and successful tool operations. Conversation content is never returned.
 * Fork-inherited prefix events are skipped and the persisted event sequence identifies each request,
 * so multi-tab reads, reconnects and repeated polls cannot double count.
 * Complete logs are re-read only when a session's lightweight observation signature
 * (source, cursor, inherited count, durable revision) changes.
 * @param {import('@deepseek-ai/cordis').Context} ctx host context.
 * @param {Map<string, { signature: string, entries: Array<object>, checkedAt: number }>} sessionCache parsed per-session usage.
 * @param {HolidayCalendar} calendar statutory-holiday schedule for the pricing check.
 * @param {{ timeoutMs?: number, recheckIntervalMs?: number }} options aggregate limits.
 */
async function aggregate(ctx, sessionCache, calendar, options = {}) {
  const timeoutMs = positiveNumber(options.timeoutMs, USAGE_TIMEOUT_MS);
  const recheckIntervalMs = positiveNumber(options.recheckIntervalMs, SESSION_RECHECK_INTERVAL_MS);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), timeoutMs);
  if (typeof timeout.unref === 'function') timeout.unref();
  const signal = controller.signal;
  try {
    const now = Date.now();
    const { dayStart, dayEnd } = beijingDayWindow(now);
    const records = await raceWithAbort(ctx.sessionQuery.listSessions(signal), signal);
    const activeIds = new Set();
    const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, uncachedInput: 0, total: 0 };
    const models = new Map();
    const other = new Map();
    const unpricedModels = new Set();
    const uncoveredYears = new Set();
    const seen = new Set();
    let costYuan = 0;
    let requests = 0;
    const coverage = { trashEnabled: !!options.trash, trashRequests:0, compactions:0,
      auxiliary:0, autoReview:0, searches:0, fetches:0, unreadable:0, observer:!!options.auxiliary };
    const extras=[];
    if (options.trash) {
      const archived=await raceWithAbort(options.trash(new Set(records.map(r=>r.header.id)),now,signal),signal);
      if(archived.failed) coverage.unreadable++;
      for(const r of archived.rows) extras.push({id:r.id,items:r.entries,trash:true});
    }
    if (options.auxiliary) {
      const aux=await raceWithAbort(options.auxiliary(now),signal);
      if(aux.failed)coverage.unreadable++;
      const events=aux.entries.map((row,seq)=>({type:'assistant/message',seq,time:row.time,
        data:{usage:row.usage,source:row}}));
      const items=extractUsageEntries({events},now);
      for(const item of items)item.purpose=aux.entries[item.seq].purpose;
      extras.push({id:'@meter/aux',items});
    }
    for (const record of [...records,...extras]) {
      if (signal.aborted) throw usageTimeoutError();
      const sessionId = record.header?.id ?? record.id;
      let entries;
      if (!record.header) entries=record.items;
      else {
        activeIds.add(sessionId);
        const cached = sessionCache.get(sessionId);
        const isCold = record.live === false;
        const needsCheck = cached === undefined
          || !isCold
          || now - cached.checkedAt >= recheckIntervalMs;
        if (!needsCheck) {
          entries = cached.entries;
        } else {
          const signature = await sessionSignature(ctx, sessionId, signal);
          if (signature !== undefined && cached?.signature === signature) {
            cached.checkedAt = now;
            entries = cached.entries;
          } else {
            let snapshot;
            try { snapshot = await raceWithAbort(ctx.sessionQuery.readSession(sessionId), signal); }
            catch (error) {
              if (signal.aborted) throw usageTimeoutError();
              coverage.unreadable++;
              continue;
            }
            entries = extractUsageEntries(snapshot, now);
            if (signature === undefined) sessionCache.delete(sessionId);
            else sessionCache.set(sessionId, { signature, entries, checkedAt: now });
          }
        }
      }
      for (const entry of entries) {
        if (record.trash && !OFFICIAL_DS.has(entry.provider)) continue;
        if (entry.time < dayStart || entry.time >= dayEnd) continue;
        const key = `${sessionId}:${entry.seq}`;
        if (seen.has(key)) continue;
        seen.add(key);
        if (!OFFICIAL_DS.has(entry.provider)) {
          const row=other.get(entry.provider) ?? {requests:0,tokens:0,deepseekTokens:0};
          row.requests++;
          row.tokens+=entry.total;
          // Only a display breakdown after provider isolation, never used for billing.
          if (/(?:^|\/)deepseek(?:[-_.\s/]|$)/i.test(entry.model)) row.deepseekTokens+=entry.total;
          other.set(entry.provider,row);
          continue;
        }
        if (entry.tool) {
          coverage[entry.tool]+=entry.units;
          continue;
        }
        if (entry.compaction) coverage.compactions++;
        if (entry.purpose) {coverage.auxiliary++;if(entry.purpose==='auto-review') coverage.autoReview++;}
        if (record.trash) coverage.trashRequests++;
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
    coverage.toolCostYuan = (coverage.searches + coverage.fetches) * 5 / 1000;
    costYuan += coverage.toolCostYuan;
    const priced = unpricedModels.size === 0 && uncoveredYears.size === 0;
    return {
      other, coverage,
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
  } finally {
    clearTimeout(timeout);
  }
}

/**
 * Lightweight invalidation signature for one session. observeSession does not copy
 * the event log unless events are read, so unchanged sessions stay cheap between polls.
 * @param {import('@deepseek-ai/cordis').Context} ctx host context.
 * @param {string} sessionId logical session id.
 * @param {AbortSignal} signal aggregate timeout signal.
 * @returns {Promise<string | undefined>} signature, or undefined when observation is unavailable.
 */
async function sessionSignature(ctx, sessionId, signal) {
  const query = ctx.sessionQuery;
  if (typeof query.observeSession !== 'function') return undefined;
  if (signal?.aborted) throw usageTimeoutError();
  let observation;
  try { observation = await raceWithAbort(query.observeSession(sessionId, { projectionMode: 'none', signal }), signal); }
  catch (error) {
    if (signal?.aborted || error?.code === 'USAGE_TIMEOUT') throw usageTimeoutError();
    return undefined;
  }
  try {
    const revision = observation.revision === undefined ? '' : String(observation.revision);
    const inherited = Number.isFinite(observation.inheritedEventCount) ? observation.inheritedEventCount : 0;
    return `${observation.source}:${observation.cursor}:${inherited}:${revision}`;
  } finally {
    try { observation[Symbol.dispose](); } catch { /* observation disposal is best-effort */ }
  }
}

function usageTimeoutError() {
  const error = new Error('usage request timed out');
  error.code = 'USAGE_TIMEOUT';
  return error;
}

function raceWithAbort(promise, signal) {
  if (signal === undefined) return promise;
  return new Promise((resolve, reject) => {
    let settled = false;
    const finish = (callback, value) => {
      if (settled) return;
      settled = true;
      signal.removeEventListener('abort', onAbort);
      callback(value);
    };
    const onAbort = () => finish(reject, usageTimeoutError());
    if (signal.aborted) {
      onAbort();
      promise.then(() => {}, () => {});
      return;
    }
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(value => finish(resolve, value), error => finish(reject, error));
  });
}

function positiveNumber(value, fallback) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : fallback;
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
  const calls=new Map();
  let providerForTurn=null;
  for (let i = inherited; i < snapshot.events.length; i++) {
    const event = snapshot.events[i];
    if (!Number.isFinite(event.time)) continue;
    const d=event.data;
    if (event.type==='tool/call' && providerForTurn && d?.callId && (d.name==='web_search'||d.name==='web_fetch')) {
      const search=d.name==='web_search';
      let units=1;
      if(search){
        try {
          const args=typeof d.arguments==='string'?JSON.parse(d.arguments):d.arguments;
          if(!Array.isArray(args?.queries))continue;
          units=args.queries.length;
        } catch {continue;}
      }
      calls.set(d.callId,{tool:search?'searches':'fetches',units,provider:providerForTurn});
      continue;
    }
    if(event.type==='tool/result'){
      const id=d?.message?.source?.callId, call=calls.get(id);
      calls.delete(id);
      if(!call || d.error || d.message.isError || !d.meta)continue;
      if(call.tool==='searches' ? !d.meta.sources?.length : !(d.meta.statusCode>=200 && d.meta.statusCode<300)) continue;
      entries.push({...call,seq:event.seq,time:event.time});
      continue;
    }
    const compaction=event.type==='compaction/summary';
    if(!compaction && event.type!=='assistant/message')continue;
    const origin=compaction?d:d?.message?.source??d?.source;
    if(!compaction)providerForTurn=OFFICIAL_DS.has(origin?.provider)?origin.provider:null;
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
    const source = origin;
    const model = typeof source?.model === 'string' && source.model.length > 0 ? source.model : 'unknown';
    const provider = typeof source?.provider === 'string' ? source.provider : '';
    // Never infer a billing source from a model name or a broad prefix.
    if (!provider) continue;
    if(compaction && !OFFICIAL_DS.has(provider))continue;
    entries.push({ compaction, provider, seq: event.seq, time: event.time, model, counts, inputTotal, total });
  }
  return entries;
}

/** @param {unknown} value @returns {number} safe non-negative token count. */
function nonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}
