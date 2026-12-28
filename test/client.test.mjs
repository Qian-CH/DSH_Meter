import test from 'node:test';
import assert from 'node:assert/strict';

const windowListeners = new Map();
const documentListeners = new Map();
const storage = new Map();
const realFetch = globalThis.fetch;
const realSetTimeout = globalThis.setTimeout;

function addListener(map, type, fn) {
  if (!map.has(type)) map.set(type, new Set());
  map.get(type).add(fn);
}
function removeListener(map, type, fn) {
  map.get(type)?.delete(fn);
}
function dispatch(map, type, event = {}) {
  for (const fn of [...(map.get(type) ?? [])]) fn(event);
}

globalThis.localStorage = {
  getItem: key => storage.has(key) ? storage.get(key) : null,
  setItem: (key, value) => { storage.set(key, String(value)); },
  removeItem: key => { storage.delete(key); },
};
const documentStub = {
  visibilityState: 'visible',
  addEventListener: (type, fn) => addListener(documentListeners, type, fn),
  removeEventListener: (type, fn) => removeListener(documentListeners, type, fn),
};
let capturedModule;
globalThis.window = {
  __ModuleLoader__: { load(module) { capturedModule = module; } },
  addEventListener: (type, fn) => addListener(windowListeners, type, fn),
  removeEventListener: (type, fn) => removeListener(windowListeners, type, fn),
};
globalThis.document = documentStub;
await import('../client.js');

const reactStub = { createElement: () => null, Fragment: Symbol('Fragment') };
const signedInState = {
  view: { status: 'credential-stored', links: { topUpUrl: 'https://platform.deepseek.com/top_up' } },
  failed: false,
};
const usagePayload = () => ({
  ok: true,
  tokens: { input: 13, output: 5, cacheRead: 2, cacheWrite: 1, uncachedInput: 10, total: 18 },
  costYuan: 0.001,
  generatedAt: Date.now(),
  requests: 1,
});
const usageResponse = async () => ({ ok: true, status: 200, json: async () => usagePayload() });

function createHarness({ state = signedInState, accountId = 'acct-A', balance = '100', fetch = usageResponse } = {}) {
  windowListeners.clear();
  documentListeners.clear();
  documentStub.visibilityState = 'visible';
  const effectDisposers = [];
  const handlers = new Map();
  const counts = { profile: 0, balance: 0, usage: 0 };
  let registration;
  let currentState = state;
  let currentAccountId = accountId;
  let currentBalance = balance;
  let fetchImpl = fetch;
  globalThis.fetch = async (url, init) => {
    counts.usage += 1;
    return fetchImpl(url, init);
  };
  const ctx = {
    effect(fn) {
      const disposer = fn();
      if (typeof disposer === 'function') effectDisposers.push(disposer);
      return disposer;
    },
    on(name, fn) {
      if (!handlers.has(name)) handlers.set(name, new Set());
      handlers.get(name).add(fn);
      return () => handlers.get(name)?.delete(fn);
    },
    locale: { register: () => () => {}, getSnapshot: () => ({ active: 'en' }) },
    remote: {
      account: {
        async getProfile() {
          counts.profile += 1;
          return { ok: true, value: { status: 'ready', value: { id: currentAccountId } } };
        },
        async getBalance() {
          counts.balance += 1;
          return {
            ok: true,
            value: { status: 'ready', value: [{ currency: 'CNY', balance: currentBalance }], bonusWallets: [] },
          };
        },
      },
    },
    accountUi: {
      getSnapshot: () => currentState,
      clientMetadata: locale => ({ version: 'test', locale, timezoneOffsetSeconds: 28800 }),
    },
    slots: {
      inject(_name, callback) { callback(); return () => {}; },
      register(value) { registration = value; return () => {}; },
    },
  };
  const plugin = capturedModule.factory(name => {
    if (name === 'react') return reactStub;
    throw new Error(`unexpected require: ${name}`);
  });
  plugin.apply(ctx);
  const flush = async () => {
    await new Promise(resolve => setImmediate(resolve));
    await new Promise(resolve => setImmediate(resolve));
  };
  const snapshot = () => {
    const hooks = registration.inject().hooks;
    return { balance: hooks.balance.getSnapshot(), usage: hooks.usage.getSnapshot() };
  };
  const emit = async (name, ...args) => {
    const results = [];
    for (const fn of [...(handlers.get(name) ?? [])]) results.push(fn(...args));
    await Promise.all(results);
  };
  const setFetch = next => { fetchImpl = next; };
  const setAccount = (id, value) => { currentAccountId = id; currentBalance = value; };
  const setState = (next, reset = true) => emit('account-ui/change', next, reset);
  const dispose = () => {
    for (const disposer of effectDisposers.splice(0).reverse()) {
      try { disposer(); } catch { /* test cleanup */ }
    }
    windowListeners.clear();
    documentListeners.clear();
    globalThis.fetch = realFetch;
  };
  return {
    flush, snapshot, emit, setFetch, setAccount, setState, dispose, counts,
    triggerVisibility: async visible => {
      documentStub.visibilityState = visible ? 'visible' : 'hidden';
      dispatch(documentListeners, 'visibilitychange');
      await flush();
    },
    triggerFocus: async () => {
      dispatch(windowListeners, 'focus');
      await flush();
    },
  };
}

test('client marks usage stale on network interruption and recovers after refresh', async () => {
  let fail = false;
  const harness = createHarness({
    fetch: async (url, init) => {
      if (fail) throw new Error('network down');
      return usageResponse(url, init);
    },
  });
  const originalError = console.error;
  console.error = () => {};
  try {
    await harness.flush();
    let snap = harness.snapshot();
    assert.equal(snap.usage.status, 'ready');
    assert.equal(snap.usage.stale, false);

    fail = true;
    await harness.emit('account-ui/refresh');
    await harness.flush();
    snap = harness.snapshot();
    assert.equal(snap.usage.status, 'ready');
    assert.equal(snap.usage.stale, true);

    fail = false;
    await harness.emit('account-ui/refresh');
    await harness.flush();
    snap = harness.snapshot();
    assert.equal(snap.usage.status, 'ready');
    assert.equal(snap.usage.stale, false);
  } finally {
    console.error = originalError;
    harness.dispose();
  }
});

test('client resets data when switching accounts and when signing out', async () => {
  const harness = createHarness({ accountId: 'acct-A', balance: '100' });
  try {
    await harness.flush();
    let snap = harness.snapshot();
    assert.equal(snap.balance.status, 'ready');
    assert.equal(snap.balance.accountId, 'acct-A');

    harness.setAccount('acct-B', '200');
    await harness.setState(signedInState);
    await harness.flush();
    snap = harness.snapshot();
    assert.equal(snap.balance.status, 'ready');
    assert.equal(snap.balance.accountId, 'acct-B');
    assert.ok(harness.counts.balance >= 2);

    await harness.setState({ view: undefined, failed: false });
    await harness.flush();
    snap = harness.snapshot();
    assert.equal(snap.balance.status, 'hidden');
    assert.equal(snap.usage.status, 'loading');
  } finally {
    harness.dispose();
  }
});

test('visibility and focus wake paths refresh only when the page is visible', async () => {
  const harness = createHarness();
  try {
    await harness.flush();
    const initial = { balance: harness.counts.balance, usage: harness.counts.usage };

    await harness.triggerVisibility(false);
    assert.equal(harness.counts.balance, initial.balance);
    assert.equal(harness.counts.usage, initial.usage);

    await harness.triggerVisibility(true);
    assert.ok(harness.counts.balance > initial.balance);
    assert.ok(harness.counts.usage > initial.usage);

    const beforeFocus = harness.counts.balance;
    await harness.triggerFocus();
    assert.ok(harness.counts.balance > beforeFocus);
  } finally {
    harness.dispose();
  }
});

test('client aborts a hanging usage request after its timeout and marks the snapshot stale', async () => {
  const harness = createHarness();
  const originalError = console.error;
  console.error = () => {};
  let hangingSignal;
  try {
    await harness.flush();
    assert.equal(harness.snapshot().usage.status, 'ready');

    harness.setFetch(async (url, init) => {
      hangingSignal = init.signal;
      return await new Promise((resolve, reject) => {
        const abort = () => {
          const error = new Error('aborted');
          error.name = 'AbortError';
          reject(error);
        };
        if (init.signal.aborted) abort();
        else init.signal.addEventListener('abort', abort, { once: true });
      });
    });
    globalThis.setTimeout = (fn, ms, ...args) => {
      if (ms === 12000) {
        fn(...args);
        return 0;
      }
      return realSetTimeout(fn, ms, ...args);
    };

    await harness.emit('account-ui/refresh');
    await harness.flush();
    assert.ok(hangingSignal instanceof AbortSignal);
    assert.equal(hangingSignal.aborted, true);
    assert.equal(harness.snapshot().usage.status, 'ready');
    assert.equal(harness.snapshot().usage.stale, true);
  } finally {
    globalThis.setTimeout = realSetTimeout;
    console.error = originalError;
    harness.dispose();
  }
});
