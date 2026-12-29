#!/usr/bin/env node
/**
 * Stability monitor for the dsh-meter Host plugin.
 * Runs the real Host plugin code against a synthetic session corpus and records
 * real process memory/CPU usage while polling the usage route.
 */
import { apply } from '../index.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const sleep = ms => new Promise(resolve => setTimeout(resolve, ms));

function parseArgs(argv) {
  const options = {
    sessions: 1000,
    events: 40,
    duration: 30,
    interval: 5,
    warmup: 1,
    maxRssGrowthMb: 128,
    maxHeapGrowthMb: 96,
  };
  const flags = {
    '--sessions': 'sessions',
    '--events': 'events',
    '--duration': 'duration',
    '--interval': 'interval',
    '--warmup': 'warmup',
    '--max-rss-growth-mb': 'maxRssGrowthMb',
    '--max-heap-growth-mb': 'maxHeapGrowthMb',
  };
  for (let i = 0; i < argv.length; i += 1) {
    const key = flags[argv[i]];
    if (!key) throw new Error(`unknown argument: ${argv[i]}`);
    const value = Number(argv[i + 1]);
    if (!Number.isFinite(value) || value < 0) throw new Error(`invalid value for ${argv[i]}`);
    options[key] = value;
    i += 1;
  }
  if (!Number.isInteger(options.sessions) || options.sessions < 1) throw new Error('sessions must be a positive integer');
  if (!Number.isInteger(options.events) || options.events < 1) throw new Error('events must be a positive integer');
  if (options.interval <= 0) throw new Error('interval must be greater than 0');
  return options;
}

function usageEvent(seq, time, model = 'deepseek-flash') {
  return {
    type: 'assistant/message',
    seq,
    time,
    data: {
      usage: { inputTokens: 10, outputTokens: 5, cacheReadTokens: 2, cacheWriteTokens: 1 },
      message: { source: { provider: 'deepseek', model } },
      stream: [],
    },
  };
}

function buildCorpus(sessions, eventCount, now) {
  const corpus = new Map();
  for (let i = 0; i < sessions; i += 1) {
    const events = [];
    for (let seq = 1; seq < eventCount; seq += 1) {
      events.push(usageEvent(seq, now - 60 * DAY_MS - seq * 1000 - i));
    }
    events.push(usageEvent(eventCount, now));
    corpus.set(`session-${i}`, {
      live: i < 4,
      revision: 1,
      inheritedEventCount: 0,
      events,
    });
  }
  return corpus;
}

function toMb(bytes) {
  return Math.round((bytes / 1024 / 1024) * 100) / 100;
}

const options = parseArgs(process.argv.slice(2));
const now = Date.now();
const sessions = buildCorpus(options.sessions, options.events, now);
const stats = { listCalls: 0, observeCalls: 0, readCalls: 0, leasesOpened: 0, leasesReleased: 0 };
const query = {
  async listSessions() {
    stats.listCalls += 1;
    return [...sessions.entries()].map(([id, session]) => ({ header: { id }, live: session.live }));
  },
  async observeSession(id) {
    stats.observeCalls += 1;
    const session = sessions.get(id);
    stats.leasesOpened += 1;
    let released = false;
    return {
      source: 'live',
      cursor: session.events.at(-1)?.seq ?? -1,
      inheritedEventCount: session.inheritedEventCount,
      revision: session.revision,
      [Symbol.dispose]() {
        if (released) return;
        released = true;
        stats.leasesReleased += 1;
      },
    };
  },
  async readSession(id) {
    stats.readCalls += 1;
    const session = sessions.get(id);
    return { session: { id }, inheritedEventCount: session.inheritedEventCount, events: session.events };
  },
};

let usageResource;
const disposers = [];
const ctx = {
  effect(fn) {
    const disposer = fn();
    if (typeof disposer === 'function') disposers.push(disposer);
    return disposer;
  },
  webServer: {
    register(route) {
      if (route.path === '/api/dsh-meter/usage') usageResource = route.resource;
      return () => {};
    },
  },
  sessionQuery: query,
};
apply(ctx, { enableHolidayRefresh: false });
if (typeof usageResource !== 'function') throw new Error('usage route was not registered');

async function poll() {
  const started = process.hrtime.bigint();
  const response = await usageResource(new Request('http://localhost/api/dsh-meter/usage'));
  const body = await response.json();
  if (response.status !== 200 || body.ok !== true) throw new Error(`usage route failed: ${response.status} ${JSON.stringify(body)}`);
  return Number(process.hrtime.bigint() - started) / 1e6;
}

await poll();
await sleep(options.warmup * 1000);

const baseline = process.memoryUsage();
const cpuBefore = process.cpuUsage();
const startedAt = Date.now();
const latencies = [];
let maxRss = baseline.rss;
let maxHeap = baseline.heapUsed;
let readCallsAtBaseline = stats.readCalls;
let samples = 0;
let maxReadCallsPerSample = 0;

while (Date.now() - startedAt < options.duration * 1000) {
  const beforeReads = stats.readCalls;
  latencies.push(await poll());
  const afterReads = stats.readCalls;
  maxReadCallsPerSample = Math.max(maxReadCallsPerSample, afterReads - beforeReads);
  samples += 1;
  // Keep one live session changing so the monitor exercises cache invalidation.
  const active = sessions.get('session-0');
  active.revision += 1;
  active.events.push(usageEvent(active.events.at(-1).seq + 1, Date.now()));
  const memory = process.memoryUsage();
  maxRss = Math.max(maxRss, memory.rss);
  maxHeap = Math.max(maxHeap, memory.heapUsed);
  const elapsed = Date.now() - startedAt;
  const remaining = options.duration * 1000 - elapsed;
  if (remaining > 0) await sleep(Math.min(options.interval * 1000, remaining));
}

const final = process.memoryUsage();
const cpu = process.cpuUsage(cpuBefore);
const rssGrowthMb = toMb(final.rss - baseline.rss);
const heapGrowthMb = toMb(final.heapUsed - baseline.heapUsed);
const summary = {
  options,
  samples,
  baseline: { rssMb: toMb(baseline.rss), heapUsedMb: toMb(baseline.heapUsed) },
  final: { rssMb: toMb(final.rss), heapUsedMb: toMb(final.heapUsed) },
  max: { rssMb: toMb(maxRss), heapUsedMb: toMb(maxHeap) },
  growth: { rssMb: rssGrowthMb, heapUsedMb: heapGrowthMb },
  cpu: { userMs: Math.round(cpu.user / 1000), systemMs: Math.round(cpu.system / 1000) },
  latencyMs: {
    average: latencies.length ? Math.round((latencies.reduce((a, b) => a + b, 0) / latencies.length) * 100) / 100 : 0,
    max: latencies.length ? Math.round(Math.max(...latencies) * 100) / 100 : 0,
  },
  reads: { total: stats.readCalls, atBaseline: readCallsAtBaseline, maxPerSample: maxReadCallsPerSample },
  calls: { list: stats.listCalls, observe: stats.observeCalls, leasesOpened: stats.leasesOpened, leasesReleased: stats.leasesReleased },
  limits: { rssGrowthMb: options.maxRssGrowthMb, heapGrowthMb: options.maxHeapGrowthMb },
};
for (const disposer of disposers.reverse()) {
  try { disposer(); } catch { /* monitor cleanup */ }
}
console.log(JSON.stringify(summary, null, 2));
if (rssGrowthMb > options.maxRssGrowthMb || heapGrowthMb > options.maxHeapGrowthMb) {
  console.error(`stability monitor exceeded memory growth limits: rss=${rssGrowthMb}MB heap=${heapGrowthMb}MB`);
  process.exitCode = 1;
}
