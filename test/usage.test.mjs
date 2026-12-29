import test from 'node:test';
import assert from 'node:assert/strict';

import { apply } from '../index.js';

const DAY_MS = 24 * 60 * 60 * 1000;
const NOW = Date.parse('2026-12-28T10:00:00+08:00');

function usageEvent(seq, time, options = {}) {
  const {
    model = 'deepseek-flash',
    provider = 'deepseek',
    input = 10,
    output = 5,
    cacheRead = 2,
    cacheWrite = 1,
  } = options;
  return {
    type: 'assistant/message',
    seq,
    time,
    data: {
      usage: {
        inputTokens: input,
        outputTokens: output,
        cacheReadTokens: cacheRead,
        cacheWriteTokens: cacheWrite,
      },
      message: { source: { provider, model } },
    },
  };
}

function createHarness(initialSessions, { observe = true, sessionRecheckIntervalMs } = {}) {
  const sessions = new Map(Object.entries(initialSessions).map(([id, session]) => [
    id,
    { inheritedEventCount: 0, revision: 1, ...session },
  ]));
  const stats = { listCalls: 0, observeCalls: 0, readCalls: 0 };
  const leases = { opened: 0, released: 0 };
  const readErrorIds = new Set();
  const routes = [];
  const query = {
    async listSessions() {
      stats.listCalls += 1;
      return [...sessions.keys()].map(id => ({ header: { id }, live: sessions.get(id).live !== false }));
    },
    async observeSession(id, options) {
      stats.observeCalls += 1;
      assert.equal(options.projectionMode, 'none');
      assert.ok(options.signal instanceof AbortSignal);
      const session = sessions.get(id);
      leases.opened += 1;
      let released = false;
      return {
        source: 'live',
        cursor: session.events.at(-1)?.seq ?? -1,
        inheritedEventCount: session.inheritedEventCount,
        revision: session.revision,
        [Symbol.dispose]() {
          if (released) return;
          released = true;
          leases.released += 1;
        },
      };
    },
    async readSession(id) {
      stats.readCalls += 1;
      if (readErrorIds.has(id)) throw new Error('read failed');
      const session = sessions.get(id);
      return {
        session: { id },
        inheritedEventCount: session.inheritedEventCount,
        events: session.events,
      };
    },
  };
  if (!observe) delete query.observeSession;
  const ctx = {
    effect(fn) { return fn(); },
    webServer: { register(route) { routes.push(route); return () => {}; } },
    sessionQuery: query,
  };
  const applyOptions = { enableHolidayRefresh: false };
  if (sessionRecheckIntervalMs !== undefined) applyOptions.sessionRecheckIntervalMs = sessionRecheckIntervalMs;
  apply(ctx, applyOptions);
  assert.deepEqual(routes.map(r=>r.path), ['/api/dsh-meter/usage','/api/dsh-meter/official','/api/dsh-meter/qoder','/api/dsh-meter/opencode-go']);
  const usage = async (headers) => {
    const response = await routes[0].resource(new Request('http://localhost/api/dsh-meter/usage',{headers}));
    return { status: response.status, body: await response.json() };
  };
  return { usage, sessions, stats, leases, readErrorIds };
}

async function withNow(now, fn) {
  const original = Date.now;
  Date.now = () => now;
  try {
    return await fn();
  } finally {
    Date.now = original;
  }
}

test('the usage route caches unchanged sessions and rereads only changed ones', async () => {
  const harness = createHarness({
    a: { events: [usageEvent(1, NOW), usageEvent(2, NOW)] },
    b: { events: [usageEvent(1, NOW)] },
  });

  await withNow(NOW, async () => {
    const first = await harness.usage();
    assert.equal(first.status, 200);
    assert.equal(first.body.ok, true);
    assert.equal(first.body.requests, 3);
    assert.equal(first.body.tokens.total, 54);
    assert.equal(first.body.priced, true);
    assert.ok(first.body.costYuan > 0);
    assert.deepEqual(harness.stats, { listCalls: 1, observeCalls: 2, readCalls: 2 });

    const second = await harness.usage();
    assert.equal(second.body.tokens.total, 54);
    assert.deepEqual(harness.stats, { listCalls: 2, observeCalls: 4, readCalls: 2 });

    harness.sessions.get('a').events.push(usageEvent(3, NOW));
    const third = await harness.usage();
    assert.equal(third.body.requests, 4);
    assert.equal(third.body.tokens.total, 72);
    assert.deepEqual(harness.stats, { listCalls: 3, observeCalls: 6, readCalls: 3 });

    harness.sessions.get('b').revision = 2;
    const fourth = await harness.usage();
    assert.equal(fourth.body.tokens.total, 72);
    assert.equal(harness.stats.readCalls, 4);

    harness.sessions.delete('b');
    const fifth = await harness.usage();
    assert.equal(fifth.body.tokens.total, 54);
    assert.equal(harness.stats.readCalls, 4);

    harness.sessions.set('b', { inheritedEventCount: 0, revision: 2, events: [usageEvent(1, NOW)] });
    const sixth = await harness.usage();
    assert.equal(sixth.body.tokens.total, 72);
    assert.equal(harness.stats.readCalls, 5);
    assert.equal(harness.leases.released, harness.leases.opened);
  });
});

test('inherited, non-DeepSeek, old, and future events stay out of the daily aggregate', async () => {
  const harness = createHarness({
    a: {
      inheritedEventCount: 1,
      events: [usageEvent(0, NOW, { input: 999 }), usageEvent(1, NOW)],
    },
    b: {
      events: [
        usageEvent(1, NOW - DAY_MS),
        usageEvent(2, NOW + DAY_MS),
        usageEvent(3, NOW, { provider: 'other' }),
      ],
    },
  });

  await withNow(NOW, async () => {
    const { body } = await harness.usage();
    assert.equal(body.requests, 1);
    assert.equal(body.tokens.input, 13);
    assert.equal(body.tokens.output, 5);
    assert.equal(body.tokens.total, 18);
  });
});

test('uncovered holiday years disable the cost estimate instead of guessing', async () => {
  const future = Date.parse('2028-01-05T10:00:00+08:00');
  const harness = createHarness({ a: { events: [usageEvent(1, future)] } });

  await withNow(future, async () => {
    const { body } = await harness.usage();
    assert.equal(body.requests, 1);
    assert.equal(body.tokens.total, 18);
    assert.equal(body.priced, false);
    assert.equal(body.costYuan, null);
    assert.deepEqual(body.uncoveredHolidayYears, [2028]);
    assert.deepEqual(body.pricing.holidayCoverageYears, [2026, 2027]);
  });
});

test('2027 statutory holidays use off-peak pricing while normal weekdays stay peak', async () => {
  const holiday = Date.parse('2027-02-08T10:00:00+08:00');
  const workday = Date.parse('2027-03-01T10:00:00+08:00');
  const holidayHarness = createHarness({ a: { events: [usageEvent(1, holiday)] } });
  const workdayHarness = createHarness({ a: { events: [usageEvent(1, workday)] } });

  await withNow(holiday, async () => {
    const { body } = await holidayHarness.usage();
    assert.equal(body.priced, true);
    assert.equal(body.costYuan, 0.000031);
  });
  await withNow(workday, async () => {
    const { body } = await workdayHarness.usage();
    assert.equal(body.priced, true);
    assert.equal(body.costYuan, 0.000062);
  });
});

test('a query service without observeSession remains functional without stale caching', async () => {
  const harness = createHarness(
    { a: { events: [usageEvent(1, NOW)] } },
    { observe: false },
  );

  await withNow(NOW, async () => {
    await harness.usage();
    await harness.usage();
    assert.equal(harness.stats.readCalls, 2);
    assert.equal(harness.stats.observeCalls, 0);
  });
});

test('observation leases are released even when reading a session fails', async () => {
  const harness = createHarness({
    a: { events: [usageEvent(1, NOW)] },
    b: { events: [usageEvent(1, NOW)] },
  });
  harness.readErrorIds.add('b');

  await withNow(NOW, async () => {
    const { status, body } = await harness.usage();
    assert.equal(status, 200);
    assert.equal(body.ok, true);
    assert.equal(body.requests, 1);
    assert.equal(harness.leases.opened, 2);
    assert.equal(harness.leases.released, 2);
  });
});

test('unchanged cold historical sessions skip observation until the recheck window', async () => {
  const harness = createHarness(
    { old: { live: false, events: [usageEvent(1, NOW)] } },
    { sessionRecheckIntervalMs: 60_000 },
  );

  await withNow(NOW, async () => {
    let result = await harness.usage();
    assert.equal(result.body.tokens.total, 18);
    assert.equal(harness.stats.observeCalls, 1);
    assert.equal(harness.stats.readCalls, 1);

    harness.sessions.get('old').events.push(usageEvent(2, NOW));
    result = await harness.usage();
    assert.equal(result.body.tokens.total, 18);
    assert.equal(harness.stats.observeCalls, 1);
    assert.equal(harness.stats.readCalls, 1);

    await withNow(NOW + 61_000, async () => {
      result = await harness.usage();
      assert.equal(result.body.tokens.total, 36);
      assert.equal(harness.stats.observeCalls, 2);
      assert.equal(harness.stats.readCalls, 2);
    });

    const session = harness.sessions.get('old');
    session.live = true;
    session.events.push(usageEvent(3, NOW));
    await withNow(NOW + 62_000, async () => {
      result = await harness.usage();
      assert.equal(result.body.tokens.total, 54);
      assert.equal(harness.stats.observeCalls, 3);
      assert.equal(harness.stats.readCalls, 3);
    });
  });
});

test('usage route returns 504 when session enumeration hangs past its timeout', async () => {
  const routes = [];
  const ctx = {
    effect(fn) { return fn(); },
    webServer: { register(route) { routes.push(route); return () => {}; } },
    sessionQuery: {
      listSessions() { return new Promise(() => {}); },
      observeSession() { throw new Error('unexpected observe'); },
      readSession() { throw new Error('unexpected read'); },
    },
  };
  apply(ctx, { enableHolidayRefresh: false, usageTimeoutMs: 25 });
  const started = Date.now();
  const response = await routes[0].resource(new Request('http://localhost/api/dsh-meter/usage'));
  const elapsed = Date.now() - started;
  assert.equal(response.status, 504);
  assert.deepEqual(await response.json(), { ok: false, error: 'usage-timeout' });
  assert.ok(elapsed < 500, `expected quick timeout, got ${elapsed}ms`);
});

test('usage route returns 504 when reading a session hangs and releases its lease', async () => {
  const routes = [];
  let released = 0;
  const ctx = {
    effect(fn) { return fn(); },
    webServer: { register(route) { routes.push(route); return () => {}; } },
    sessionQuery: {
      async listSessions() { return [{ header: { id: 'slow' }, live: true }]; },
      async observeSession() {
        return {
          source: 'live',
          cursor: 0,
          inheritedEventCount: 0,
          revision: 1,
          [Symbol.dispose]() { released += 1; },
        };
      },
      readSession() { return new Promise(() => {}); },
    },
  };
  apply(ctx, { enableHolidayRefresh: false, usageTimeoutMs: 25 });
  const response = await routes[0].resource(new Request('http://localhost/api/dsh-meter/usage'));
  assert.equal(response.status, 504);
  assert.equal(released, 1);
});

test('same DeepSeek model on Go, direct and unknown routes is counted only once per billing source',async()=>{
  const h=createHarness({a:{events:['deepseek-account','opencode-go','deepseek-go-custom','other','','opencode_go','deepseek-official'].map((provider,i)=>usageEvent(i+1,NOW,{provider,model:'deepseek-flash'}))}});
  await withNow(NOW,async()=>{
    const ds=(await h.usage()).body;
    assert.equal(ds.requests,2);assert.equal(ds.tokens.total,36);assert.ok(!('other' in ds));
    const go=(await h.usage({'x-dsh-meter-go':'local'})).body;
    assert.equal(go.requests,2);assert.equal(go.tokens,36);assert.equal(go.deepseekTokens,36);assert.ok(!('costYuan' in go));
    const custom=(await h.usage({'x-dsh-meter-go':'local','x-dsh-meter-provider':'deepseek-go-custom'})).body;
    assert.equal(custom.requests,3);assert.equal(custom.tokens,54);
    const check=(await h.usage({'x-dsh-meter-go':'local','x-dsh-meter-provider':'opencode-go'})).body;
    assert.equal(check.requests,2);assert.equal(h.stats.readCalls,1);
  });
});

test('multi-model Go daily total contains the DeepSeek subtotal without pricing',async()=>{
  const h=createHarness({a:{events:['deepseek-v4-pro','opencode-go/deepseek-v4.1-flash','kimi-k3'].map((model,i)=>usageEvent(i+1,NOW,{provider:'opencode-go',model}))}});
  await withNow(NOW,async()=>{
    const go=(await h.usage({'x-dsh-meter-go':'local'})).body;
    assert.equal(go.tokens,54);assert.equal(go.deepseekTokens,36);
    assert.equal((await h.usage()).body.requests,0);
  });
});

test('summaries, successful multi-query searches and fetches are included only for official DeepSeek',async()=>{
  const events=[usageEvent(1,NOW)];
  events.push({type:'compaction/summary',seq:2,time:NOW,data:{provider:'deepseek',model:'deepseek-flash',usage:{inputTokens:20}}});
  function tool(name,error=false) {
    const callId='call-'+events.length;
    events.push({type:'tool/call',time:NOW,seq:events.length+1,data:{name,callId,arguments:'{"queries":["a","b"]}'}});
    events.push({type:'tool/result',time:NOW,seq:events.length+1,data:{message:{source:{callId},isError:error},meta:{sources:[{}],statusCode:200}}});
  }
  tool('web_search');tool('web_fetch');tool('web_search',true);tool('web_fetch',true);
  events.push(usageEvent(11,NOW,{provider:'opencode-go'}));tool('web_search');
  await withNow(NOW,async()=>{
    const {body}=await createHarness({s:{events}}).usage();
    assert.equal(body.requests,2);
    assert.equal(body.tokens.total,38);
    assert.equal(body.coverage.compactions,1);
    assert.equal(body.coverage.searches,2);
    assert.equal(body.coverage.fetches,1);
    assert.equal(body.coverage.toolCostYuan,0.015);
    assert.equal(body.coverage.trashEnabled,false);
  });
});
