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

function createHarness({ state = signedInState, accountId = 'acct-A', balance = '100', fetch = usageResponse, selection } = {}) {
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
  if (selection) ctx.inject = (_keys, setup) => setup({ ...selection, effect: ctx.effect });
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
  const actions = () => registration.inject();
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
    flush, snapshot, actions, emit, setFetch, setAccount, setState, dispose, counts,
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

test('new account starts with a pending cycle instead of auto-using the current balance', async () => {
  const harness = createHarness({ accountId: 'acct-onboarding', balance: '19' });
  try {
    await harness.flush();
    let snap = harness.snapshot();
    assert.equal(snap.balance.status, 'ready');
    assert.equal(snap.balance.cycle.source, 'pending');
    assert.equal(snap.balance.cycle.limit, null);

    assert.equal(harness.actions().calibrateLimit('19.00', 'initial'), true);
    snap = harness.snapshot();
    assert.equal(snap.balance.cycle.source, 'initial');
    assert.equal(snap.balance.cycle.limit, '19.00');
  } finally {
    harness.dispose();
  }
});

test('initial limit can be entered manually and persists across reload', async () => {
  const first = createHarness({ accountId: 'acct-manual', balance: '19' });
  await first.flush();
  assert.equal(first.actions().calibrateLimit('50', 'manual'), true);
  assert.equal(first.snapshot().balance.cycle.source, 'manual');
  first.dispose();

  const second = createHarness({ accountId: 'acct-manual', balance: '19' });
  try {
    await second.flush();
    const snap = second.snapshot();
    assert.equal(snap.balance.cycle.source, 'manual');
    assert.equal(snap.balance.cycle.limit, '50');
  } finally {
    second.dispose();
  }
});

test('provider changes and manual mode choices switch immediately without a dialog', async () => {
  const h = createHarness();
  try {
    await h.flush();
    const { modes } = h.actions();
    const state = modes.getSnapshot;
    modes.detect('s','qoder');
    assert.equal(state().mode,'intl');
    assert.equal(state().proposal,null);
    assert.equal(h.snapshot().balance.status,'hidden');
    // Manual selection switches immediately without a confirmation dialog.
    modes.ask('ds');
    assert.equal(state().proposal,null);
    assert.equal(state().mode,'ds');
    modes.detect('s','qoder');
    assert.equal(state().mode,'ds');
    // Unknown providers never force a switch or open a dialog.
    modes.detect('s','custom');
    assert.equal(state().proposal,null);
    assert.equal(state().detected.target,undefined);
    // A different mapped provider switches silently again.
    modes.detect('s','qodercn');
    assert.equal(state().mode,'cn');
    assert.equal(state().proposal,null);
    modes.detect('s','deepseek-account');
    await h.flush();
    assert.equal(state().mode,'ds');
    assert.equal(state().proposal,null);
    assert.equal(h.snapshot().balance.status,'ready');
  } finally { h.dispose(); }
});

test('pinning the sidebar meter stops automatic switching until unpinned',async()=>{
  const h=createHarness();
  try {
    const {modes:m}=h.actions();
    m.detect('s','opencode-go');
    assert.equal(m.getSnapshot().mode,'go');
    m.pin('go');
    assert.equal(m.getSnapshot().pinned,true);
    assert.equal(globalThis.localStorage.getItem('dsh.meter.pin.v1'),'go');
    m.detect('s','deepseek-account');
    assert.equal(m.getSnapshot().mode,'go');
    assert.equal(m.getSnapshot().detected.provider,'deepseek-account');
    m.detect('s','qoder');
    assert.equal(m.getSnapshot().mode,'go');
    m.unpin();
    assert.equal(m.getSnapshot().pinned,false);
    assert.equal(m.getSnapshot().mode,'intl');
    assert.equal(globalThis.localStorage.getItem('dsh.meter.pin.v1'),null);
    m.detect('s','qodercn');
    assert.equal(m.getSnapshot().mode,'cn');
  } finally {h.dispose();}
});

test('pinning the open DeepSeek meter preserves account and usage snapshots', async () => {
  const h = createHarness();
  try {
    await h.flush();
    const { modes } = h.actions();
    modes.detect('s', 'deepseek-account');
    const before = h.snapshot();
    const calls = { ...h.counts };
    modes.togglePin();
    assert.equal(h.snapshot().balance, before.balance);
    modes.togglePin();
    await h.flush();
    assert.equal(h.snapshot().usage, before.usage);
    assert.deepEqual(h.counts, calls);
  } finally {
    storage.delete('dsh.meter.pin.v1');
    h.dispose();
  }
});

test('linking a custom provider preserves the pin until the user unpins', () => {
  const h = createHarness();
  try {
    const { modes } = h.actions();
    modes.pin('intl');
    modes.detect('s', 'custom-pinned');
    modes.bind('go');
    modes.answer(modes.getSnapshot().proposal, true);
    assert.equal(modes.getSnapshot().detected.target, 'go');
    assert.equal(modes.getSnapshot().mode, 'intl');
    assert.equal(storage.get('dsh.meter.pin.v1'), 'intl');
    modes.unpin();
    assert.equal(modes.getSnapshot().mode, 'go');
    modes.ask('ds');
    modes.detect('s', 'custom-pinned');
    assert.equal(modes.getSnapshot().mode, 'ds');
  } finally {
    storage.delete('dsh.meter.pin.v1');
    storage.delete('dsh.meter.provider.v1:custom-pinned');
    h.dispose();
  }
});

function watchModel(t, initialProvider) {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  let row = { status: 'ready', routable: true, current: { provider: initialProvider } };
  const listeners = new Set();
  const store = {
    getSnapshot: () => row,
    subscribe(fn) { listeners.add(fn); return () => listeners.delete(fn); },
  };
  const list = {
    getSnapshot: () => ({ byId: { s: { id: 's', retainedBy: { mainView: 1 } } } }),
    subscribe: () => () => {},
  };
  const h = createHarness({ selection: {
    sessions: { list },
    modelDirectories: { directoryFor: () => ({ store }) },
  } });
  t.after(() => {
    h.dispose();
    storage.delete('dsh.meter.pin.v1');
    assert.equal(listeners.size, 0);
  });
  return {
    modes: h.actions().modes,
    select(provider, pending = false) {
      row = pending
        ? { ...row, status: 'selecting', pending: { provider } }
        : { status: 'ready', routable: true, current: { provider } };
      for (const fn of listeners) fn();
    },
    settle: () => t.mock.timers.tick(450),
  };
}

test('unpin immediately returns to the provider selected in the main view', t => {
  const { modes, select, settle } = watchModel(t, 'opencode-go');
  settle();
  assert.equal(modes.getSnapshot().mode, 'go');
  modes.pin('ds');
  select('qoder');
  assert.equal(modes.getSnapshot().mode, 'ds');
  assert.equal(modes.getSnapshot().detected.provider, 'qoder');
  modes.unpin();
  assert.equal(modes.getSnapshot().mode, 'intl');
  assert.equal(modes.getSnapshot().pinned, false);
});

test('a manual choice wins over a queued switch and a same-provider model refresh', t => {
  const { modes, select, settle } = watchModel(t, 'qoder');
  modes.ask('go');
  settle();
  assert.equal(modes.getSnapshot().mode, 'go');
  select('qoder', true);
  select('qoder');
  settle();
  assert.equal(modes.getSnapshot().mode, 'go');
  assert.equal(modes.getSnapshot().detected.provider, 'qoder');
  modes.togglePin();
  modes.togglePin();
  assert.equal(modes.getSnapshot().mode, 'intl');
});

test('unpinning during a model change waits for the new provider', t => {
  const { modes, select, settle } = watchModel(t, 'qoder');
  settle();
  modes.pin('go');
  select('deepseek', true);
  modes.unpin();
  assert.equal(modes.getSnapshot().detected, null);
  assert.equal(modes.getSnapshot().mode, 'go');
  select('deepseek');
  settle();
  assert.equal(modes.getSnapshot().mode, 'ds');
});

test('a delayed provider switch skips a new pin and a stale link confirmation', t => {
  const { modes, select, settle } = watchModel(t, 'custom-before-change');
  modes.bind('cn');
  const proposal = modes.getSnapshot().proposal;
  select('qoder');
  modes.answer(proposal, true);
  assert.equal(storage.has('dsh.meter.provider.v1:custom-before-change'), false);
  modes.pin('ds');
  settle();
  assert.equal(modes.getSnapshot().mode, 'ds');
  modes.unpin();
  assert.equal(modes.getSnapshot().mode, 'intl');
});

test('Go period preference survives reload, stays independent of Pin and resets to Auto', () => {
  const key = 'dsh.meter.goWindow.v1';
  storage.set(key, 'invalid');
  let h = createHarness();
  try {
    const { modes } = h.actions();
    assert.equal(modes.getSnapshot().goWindow, null);
    modes.chooseWindow('weekly');
    modes.pin('go');
    modes.ask('cn');
    assert.equal(storage.get(key), 'weekly');
    h.dispose();
    h = createHarness();
    const restored = h.actions().modes;
    assert.equal(restored.getSnapshot().goWindow, 'weekly');
    assert.equal(restored.getSnapshot().pinned, false);
    restored.chooseWindow(null);
    assert.equal(restored.getSnapshot().goWindow, null);
    assert.equal(storage.has(key), false);
  } finally {
    storage.delete(key);
    storage.delete('dsh.meter.pin.v1');
    h.dispose();
  }
});

test('pinned meter survives reload and manual selection resets it',async()=>{
  const h=createHarness();
  try {
    const {modes:m}=h.actions();
    m.ask('intl');
    m.togglePin();
    assert.equal(globalThis.localStorage.getItem('dsh.meter.pin.v1'),'intl');
    h.dispose();
    const h2=createHarness();
    try {
      const b=h2.actions().modes;
      assert.equal(b.getSnapshot().mode,'intl');
      assert.equal(b.getSnapshot().pinned,true);
      b.detect('s','qoder');
      assert.equal(b.getSnapshot().mode,'intl');
      b.ask('ds');
      assert.equal(b.getSnapshot().mode,'ds');
      assert.equal(b.getSnapshot().pinned,false);
      assert.equal(globalThis.localStorage.getItem('dsh.meter.pin.v1'),null);
    } finally {h2.dispose();}
  } finally {h.dispose();}
});

test('active model store debounces rapid changes, auto-switches and detaches', t => {
  const { modes, select, settle } = watchModel(t, 'qoder');
  select('qodercn');
  select('qoder');
  assert.equal(modes.getSnapshot().mode, 'ds');
  assert.equal(modes.getSnapshot().proposal, null);
  settle();
  assert.equal(modes.getSnapshot().mode, 'intl');
  assert.equal(modes.getSnapshot().proposal, null);
  assert.equal(modes.getSnapshot().detected.provider, 'qoder');
  select('deepseek-account');
  settle();
  assert.equal(modes.getSnapshot().mode, 'ds');
  assert.equal(modes.getSnapshot().proposal, null);
});

test('Qoder can be selected independently of a DeepSeek sign-in',async()=>{
  const h = createHarness({state:{}});
  try {
    const {modes}=h.actions();
    modes.ask('intl');
    assert.equal(modes.getSnapshot().mode,'intl');
    assert.equal(modes.getSnapshot().proposal,null);
    await h.setState(signedInState);
    assert.equal(h.snapshot().balance.status,'hidden');
    assert.equal(h.counts.balance,0);
  } finally {h.dispose();}
});


test('custom provider mapping requires consent, auto-switches once mapped and can be forgotten',async()=>{
  const h=createHarness();
  try {
    const {modes:m}=h.actions();
    const state=m.getSnapshot;
    m.detect('s','my-custom');
    assert.equal(state().proposal,null);
    assert.equal(state().detected.target,undefined);
    m.bind('cn');
    m.answer(state().proposal,false);
    assert.equal(state().detected.target,undefined);
    assert.equal(state().mode,'ds');
    m.bind('intl');
    m.answer(state().proposal,true);
    assert.equal(state().mode,'intl');
    assert.equal(state().detected.target,'intl');
    m.detect('s','deepseek-account');
    assert.equal(state().mode,'ds');
    assert.equal(state().proposal,null);
    m.detect('s','my-custom');
    assert.equal(state().mode,'intl');
    assert.equal(state().proposal,null);
    assert.equal(state().detected.target,'intl');
    m.forget();
    assert.equal(state().detected.target,undefined);
    m.detect('b','my-custom');
    assert.equal(state().proposal,null);
  } finally {h.dispose();}
});

test('OpenCode Go is separate from Zen and switches automatically when mapped',async()=>{
  const h=createHarness();
  try {
    const {modes:m}=h.actions();
    m.detect('s','opencode');
    assert.equal(m.getSnapshot().mode,'ds');
    assert.equal(m.getSnapshot().proposal,null);
    m.detect('s','opencode-go');
    assert.equal(m.getSnapshot().mode,'go');
    assert.equal(m.getSnapshot().proposal,null);
    m.detect('s','deepseek-go-custom');
    assert.equal(m.getSnapshot().mode,'go');
    assert.equal(m.getSnapshot().detected.target,undefined);
    m.bind('go');
    assert.equal(m.getSnapshot().proposal.bind,true);
    m.answer(m.getSnapshot().proposal,true);
    assert.equal(m.getSnapshot().mode,'go');assert.equal(h.snapshot().balance.status,'hidden');
    m.detect('s','deepseek-official');
    assert.equal(m.getSnapshot().mode,'ds');
    assert.equal(m.getSnapshot().proposal,null);
    await h.flush();
    assert.equal(h.snapshot().balance.status,'ready');
    m.detect('s','deepseek-go-custom');
    assert.equal(m.getSnapshot().mode,'go');
    assert.equal(m.getSnapshot().proposal,null);
    assert.equal(m.getSnapshot().detected.target,'go');
  } finally {h.dispose();}
});

test('official daily statistics take precedence, fall back independently and reset on account change',async()=>{
  let available=true, localCalls=0;
  const h=createHarness({fetch:async url=>{
    if(!url.endsWith('/official')){localCalls++;return usageResponse();}
    return {ok:true,json:async()=>available?{ok:true,official:true,dayStart:Math.floor((Date.now()+28800000)/86400000)*86400000-28800000,
      generatedAt:Date.now(),tokens:{input:123,output:45,total:168},costYuan:0.125,requests:7}:{ok:false,error:'network'}};
  }});
  try {
    await h.flush();
    assert.equal(h.snapshot().usage.official,true);
    assert.equal(localCalls,0);
    available=false;h.setAccount('acct-B','50');await h.setState(signedInState);await h.flush();
    assert.equal(h.snapshot().usage.official,false);
    assert.equal(h.snapshot().usage.syncError,'network');
    assert.equal(localCalls,1);
    available=true;await h.triggerFocus();
    assert.equal(h.snapshot().usage.official,true);
    assert.equal(h.snapshot().usage.tokens.total,168);
  } finally {h.dispose();}
});
