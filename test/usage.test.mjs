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

function createHarness(initialSessions, { observe = true } = {}) {
  const sessions = new Map(Object.entries(initialSessions).map(([id, session]) => [
    id,
    { inheritedEventCount: 0, revision: 1, ...session },
  ]));
  const stats = { listCalls: 0, observeCalls: 0, readCalls: 0 };
  const routes = [];
  const query = {
    async listSessions() {
      stats.listCalls += 1;
      return [...sessions.keys()].map(id => ({ header: { id } }));
    },
    async observeSession(id, options) {
      stats.observeCalls += 1;
      assert.deepEqual(options, { projectionMode: 'none' });
      const session = sessions.get(id);
      return {
        source: 'live',
        cursor: session.events.at(-1)?.seq ?? -1,
        inheritedEventCount: session.inheritedEventCount,
        revision: session.revision,
        dispose() {},
      };
    },
    async readSession(id) {
      stats.readCalls += 1;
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
  apply(ctx, { enableHolidayRefresh: false });
  assert.equal(routes.length, 1);
  const usage = async () => {
    const response = await routes[0].resource(new Request('http://localhost/api/dsh-meter/usage'));
    return { status: response.status, body: await response.json() };
  };
  return { usage, sessions, stats };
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
