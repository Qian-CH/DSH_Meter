// Only the Host loads a regional SDK. No credentials or session messages cross the UI boundary.
const loaders = {
  intl: () => import('@qoder-ai/qoder-agent-sdk'),
  cn: () => import('@qodercn-ai/qodercn-agent-sdk'),
};

function bucket(value, totalKey = 'total') {
  if (!Number.isFinite(value?.remaining) || value.remaining < 0) return null;
  const total = value[totalKey];
  return { remaining: value.remaining, total: Number.isFinite(total) && total > 0 ? total : null };
}
export function snapshot(data) {
  const plan = bucket(data?.userQuota);
  const extra = bucket(data?.addOnQuota);
  const org = bucket(data?.orgResourcePackage, 'cap');
  if (!plan && !extra && !org) return null;
  return { plan, extra, org };
}

export async function readQuota(load, signal) {
  let sdk;
  try { sdk = await load(); } catch { return { error: 'sdk' }; }
  if (signal.aborted) return { error: 'timeout' };
  const q = await sdk.startDaemon({ auth: sdk.qodercliAuth(), launchMode: 'process', initializeTimeoutMs: 10000 });
  let closing;
  function close() {

    closing ??= Promise.resolve().then(() => q.stop()).catch(() => {});
    return closing;
  }
  signal.addEventListener('abort', close, { once: true });
  try {

    if (signal.aborted) return { error: 'timeout' };
    return snapshot(await q.getUsageInfo()) ?? { error: 'unavailable' };
  } finally {
    signal.removeEventListener('abort', close);
    await close();
  }
}

export function quotaEndpoint(sources = loaders, timeout = 15000) {
  let active;
  let stopped = false;
  const reply = (value, status = 200) => Response.json(value, { status, headers: { 'cache-control': 'no-store' } });
  return {
    stop() { stopped = true; active?.controller.abort(); },
    async resource(request) {
      const region = request.headers.get('x-dsh-meter-region');
      if (request.method !== 'GET' || !['intl','cn'].includes(region) ||
          (request.headers.has('sec-fetch-site') && request.headers.get('sec-fetch-site') !== 'same-origin')) {
        return reply({ error: 'invalid' }, 403);
      }
      if (stopped || active) return reply({ error: 'busy' }, 503);
      const controller = new AbortController();
      active = { controller };
      const expired = new Promise(resolve => controller.signal.addEventListener('abort',
        () => resolve({ error: 'timeout' }), { once: true }));
      const timer = setTimeout(() => controller.abort(), timeout);
      const cancel = () => controller.abort();
      if (request.signal.aborted) cancel();
      else request.signal.addEventListener('abort', cancel, { once: true });
      try {
        const job = readQuota(sources[region], controller.signal)
          .catch(() => ({ error: 'unavailable' }));
        return reply(await Promise.race([job, expired]));
      } finally {
        clearTimeout(timer);
        request.signal.removeEventListener('abort', cancel);
        if (active?.controller === controller) active = undefined;
      }
    }
  };
}
