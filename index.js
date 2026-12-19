/**
 * Host half of DSH_Meter, a compact usage bar for the DSH sidebar.
 * Aggregates today's provider-reported usage from persisted DSH sessions and
 * estimates cost per request with the official DeepSeek price table and peak hours.
 */
import { MODEL_PRICES, PRICING_INFO, isPeakTime } from './pricing.js';

const USAGE_PATH = '/api/dsh-meter/usage';
const BEIJING_OFFSET_MS = 8 * 60 * 60 * 1000;
const DAY_MS = 24 * 60 * 60 * 1000;

export const inject = ['webServer', 'sessionQuery'];

/**
 * @param {import('@deepseek-ai/cordis').Context} ctx host context.
 */
export function apply(ctx) {
  let computing;
  const compute = () => {
    if (computing !== undefined) return computing;
    computing = aggregate(ctx).finally(() => { computing = undefined; });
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
 * @param {import('@deepseek-ai/cordis').Context} ctx host context.
 */
async function aggregate(ctx) {
  const now = Date.now();
  const { dayStart, dayEnd } = beijingDayWindow(now);
  const records = await ctx.sessionQuery.listSessions();
  const tokens = { input: 0, output: 0, cacheRead: 0, cacheWrite: 0, uncachedInput: 0, total: 0 };
  const models = new Map();
  const unpricedModels = new Set();
  const seen = new Set();
  let costYuan = 0;
  let requests = 0;
  for (const record of records) {
    const sessionId = record.header.id;
    let snapshot;
    try { snapshot = await ctx.sessionQuery.readSession(sessionId); }
    catch { continue; }
    const inherited = Number.isFinite(snapshot.inheritedEventCount) ? snapshot.inheritedEventCount : 0;
    for (let i = inherited; i < snapshot.events.length; i++) {
      const event = snapshot.events[i];
      if (event.type !== 'assistant/message' || typeof event.time !== 'number') continue;
      if (event.time < dayStart || event.time >= dayEnd) continue;
      const usage = event.data?.usage;
      if (usage === undefined || usage === null) continue;
      const key = `${sessionId}:${event.seq}`;
      if (seen.has(key)) continue;
      seen.add(key);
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
      requests += 1;
      tokens.uncachedInput += counts.uncachedInput;
      tokens.cacheRead += counts.cacheRead;
      tokens.cacheWrite += counts.cacheWrite;
      tokens.input += inputTotal;
      tokens.output += counts.output;
      tokens.total += total;
      const modelEntry = models.get(model) ?? { model, requests: 0, inputTokens: 0, outputTokens: 0, costYuan: 0, priced: true };
      modelEntry.requests += 1;
      modelEntry.inputTokens += inputTotal;
      modelEntry.outputTokens += counts.output;
      const price = MODEL_PRICES[model];
      if (price === undefined) {
        unpricedModels.add(model);
        modelEntry.priced = false;
      } else {
        const tier = isPeakTime(event.time) ? price.peak : price.offPeak;
        const eventCost = (
          counts.cacheRead * tier.cacheHit
          + (counts.uncachedInput + counts.cacheWrite) * tier.cacheMiss
          + counts.output * tier.output
        ) / PRICING_INFO.unitTokens;
        costYuan += eventCost;
        modelEntry.costYuan += eventCost;
      }
      models.set(model, modelEntry);
    }
  }
  const priced = unpricedModels.size === 0;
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
    pricing: {
      source: PRICING_INFO.source,
      retrievedAt: PRICING_INFO.retrievedAt,
      currency: PRICING_INFO.currency,
      timeZone: PRICING_INFO.timeZone,
    },
    models: [...models.values()].map(entry => ({
      ...entry,
      costYuan: entry.priced ? Math.round(entry.costYuan * 1_000_000) / 1_000_000 : null,
    })),
  };
}

/** @param {unknown} value @returns {number} safe non-negative token count. */
function nonNegative(value) {
  return typeof value === 'number' && Number.isFinite(value) && value > 0 ? value : 0;
}
