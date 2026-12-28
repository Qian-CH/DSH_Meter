// OpenCode Go account quota, independent of DSH conversation statistics.
const URL_GO = 'https://opencode.ai/inference/go/v1/usage';
const windows = ['rolling', 'weekly', 'monthly'];
export function normalizeGo(data) {
  const meters = {};
  for (const key of windows) {
    const item = data?.usage?.[key];
    if (!item || !['ok','rate-limited'].includes(item.status) ||
        !Number.isInteger(item.percent) || item.percent < 0 || item.percent > 100 ||
        typeof item.resetsAt !== 'string' || !Number.isFinite(Date.parse(item.resetsAt))) continue;
    const limited = item.status === 'rate-limited';
    meters[key] = { limited, left: limited ? 0 : 100 - item.percent, reset: Date.parse(item.resetsAt) };
  }
  return Object.keys(meters).length ? { meters, synced: Date.now() } : { error:'format' };
}
const GO_REF = 'OPENCODE_GO_API_KEY';
// Resolve exactly the reference used by the opencode-go provider. The DSH
// credential service owns the choice between settings and launch environment.
function resolveGoKey(ctx) {
  const credentials = ctx?.get?.('credentials');
  if (credentials == null) return process.env[GO_REF];
  return Promise.resolve(credentials.resolve(GO_REF)).then(hit => hit?.value);
}

export function goEndpoint({ ctx, getKey = () => resolveGoKey(ctx), send = globalThis.fetch, timeout = 10000 } = {}) {
  let pending, cached, stopped = false;
  const lifetime = new AbortController();
  async function query(key) {
    const signal = AbortSignal.any([lifetime.signal, AbortSignal.timeout(timeout)]);
    try {
      const res = await send(URL_GO, {
        method:'GET', redirect:'error', cache:'no-store', credentials:'omit', signal,
        headers:{ Authorization:'Bearer '+key, Accept:'application/json' },
      });
      if (!res.ok) {
        await res.body?.cancel().catch(()=>{});
        return { error:({401:'invalid-key',403:'not-covered',429:'slow-down'})[res.status] ?? 'unavailable' };
      }
      return normalizeGo(await res.json());
    } catch { return { error:signal.aborted?'timeout':'unavailable' }; }
  }
  const reply = (data, status = 200) => Response.json(data,{ status,headers:{'cache-control':'no-store'} });
  return {
    stop() { stopped=true;lifetime.abort();cached=undefined; },
    async resource(request) {
      if (request.method!=='GET' || request.headers.get('x-dsh-meter-go')!=='quota' ||
          (request.headers.has('sec-fetch-site') && request.headers.get('sec-fetch-site')!=='same-origin'))
        return reply({error:'invalid'},403);
      if (stopped) return reply({error:'unavailable'},503);
      let key;
      try {
        const result = getKey();
        const value = typeof result === 'string' ? result : await result;
        key = value?.trim();
      } catch {
        cached = undefined;
        return reply({error:'credential-unavailable'});
      }
      if (stopped) return reply({error:'unavailable'},503);
      if (!key) {
        cached = undefined;
        return reply({error:'no-key'});
      }
      if (cached?.key===key && Date.now()<cached.until) return reply(cached.data);
      if (pending && pending.key!==key) return reply({error:'busy'},503);
      if (!pending) {
        const task=query(key).then(data=>{
          if (!stopped) cached={key,data,until:Date.now()+(data.error==='slow-down'?60000:10000)};
          return data;
        }).finally(()=>{pending=undefined;});
        pending={key,task};
      }
      return reply(await pending.task);
    }
  };
}
