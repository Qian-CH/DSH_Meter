// Host only. The platform grant and per-key records never cross the renderer boundary.
import { createHash } from 'node:crypto';

const ORIGIN = 'https://platform.deepseek.com';
const DAY = 86400000, TZ = 28800;
const paths = {
  keys: '/api/v0/users/get_api_keys',
  amount: '/api/v0/usage/by_api_key/amount',
  cost: '/api/v0/usage/by_api_key/cost',
};
function fail(code='format') { throw Object.assign(new Error('Official usage unavailable'),{reason:code}); }
function check(ok) { if(!ok) fail(); }
function count(value) {
  check(/^\d+$/.test(String(value)) && Number.isSafeInteger(Number(value)));
  return Number(value);
}
function list(rows) { check(Array.isArray(rows)); return rows; }
function dayStart(now) { return Math.floor((now + TZ*1000)/DAY)*DAY - TZ*1000; }
function identity(session) {
  if(!session?.token) fail('login');
  if(session.origin!==ORIGIN) fail('origin');
  return createHash('sha256').update(JSON.stringify([session.userId,session.token])).digest('hex');
}

export function aggregateOfficial(amount, cost, id, start, end) {
  for(const data of [amount,cost]) check(data && Number(data.start)===start && Number(data.end)===end);
  const tokens={cacheRead:0,uncachedInput:0,output:0};
  const coverage={searches:0,fetches:0,otherTools:0};
  let requests=0, modelCost=0, toolCost=0;
  let rowsSeen=0, rowsMatched=0;
  function each(series,consume) {
    for(const row of list(series)) {
      rowsSeen++;
      if(row.api_key?.tracking_id!==id) continue;
      rowsMatched++;
      for(const b of list(row.buckets)) {
        const time=count(b.time);
        check(time>=start && time<end);
        consume(b,row);
      }
    }
  }
  each(amount.series,({usage:u})=>{
    requests+=count(u.REQUEST);
    tokens.cacheRead+=count(u.PROMPT_CACHE_HIT_TOKEN);
    tokens.uncachedInput+=count(u.PROMPT_CACHE_MISS_TOKEN);
    tokens.output+=count(u.RESPONSE_TOKEN);
  });
  each(amount.function_series,({usage:u},row)=>{
    const name=String(row.model).toLowerCase();
    const key=name.includes('search')?'searches':name.includes('fetch')?'fetches':'otherTools';
    coverage[key]+=count(u.FUNCTION_CALL);
  });
  tokens.input=tokens.cacheRead+tokens.uncachedInput;
  tokens.total=tokens.input+tokens.output;
  for(const n of [...Object.values(tokens),...Object.values(coverage),requests]) count(n);
  if(rowsSeen && !rowsMatched) fail('scope');
  rowsSeen=rowsMatched=0;
  const units=({cost})=>{
    check(typeof cost==='string'||typeof cost==='number');
    check(String(cost).trim()!=='' && Number(cost)>=0);
    return count(Math.round(Number(cost)*1e10));
  };
  let hasCny=false;
  for(const group of list(cost.data)) {
    if(group.currency!=='CNY') {
      if([...list(group.series),...list(group.function_series)].some(row=>row.api_key?.tracking_id===id && row.buckets?.length)) fail('currency');
      continue;
    }
    hasCny=true;
    each(group.series,b=>{modelCost+=units(b);});
    each(group.function_series,b=>{toolCost+=units(b);});
  }
  if(rowsSeen && !rowsMatched) fail('scope');
  check(hasCny || (!cost.data.length && !requests && !tokens.total && !Object.values(coverage).some(Boolean)));
  coverage.toolCostYuan=toolCost/1e10;
  return {ok:true,official:true,dayStart:start*1000,requests,tokens,coverage,costYuan:count(modelCost+toolCost)/1e10};
}

export async function fetchOfficial(session, now, signal, send=globalThis.fetch) {
  identity(session);
  async function read(kind,query) {
    const url=new URL(paths[kind],ORIGIN);
    if(query) url.search=new URLSearchParams(query).toString();
    const response=await send(url.href,{
      method:'GET',redirect:'error',cache:'no-store',credentials:'omit',signal,
      headers:{...session.requestHeaders,accept:'application/json','x-client-platform':'web',
        'x-client-locale':'zh_CN','x-client-timezone-offset':String(TZ),'x-dsh-auth-token':session.token},
    });
    if(!response.ok) fail(response.status===401?'login':response.status===403?'denied':response.status===429?'limited':'network');
    const reader=response.body.getReader();
    const chunks=[];
    let size=0;
    for(;;){
      const {value,done}=await reader.read();
      if(done) break;
      if((size+=value.length)>8*1024*1024) {await reader.cancel();fail();}
      chunks.push(value);
    }
    const payload=JSON.parse(Buffer.concat(chunks).toString('utf8'));
    if(payload.code!==0 || payload.data?.biz_code!==0 || !payload.data.biz_data) fail('platform');
    return payload.data.biz_data;
  }
  const keys=list((await read('keys')).api_keys).filter(k=>k.key_type==='DSH');
  const id=keys[0]?.tracking_id;
  if(keys.length!==1 || typeof id!=='string' || !id.trim() || id==='null') fail('scope');
  const start=dayStart(now)/1000, end=start+86400;
  const query={start,end,tz:TZ,api_key_tracking_id:id};
  const [amount,cost]=await Promise.all([read('amount',query),read('cost',query)]);
  return aggregateOfficial(amount,cost,id,start,end);
}

export function officialEndpoint(ctx,{clock=Date.now,send}={}) {
  let state, stopped=false;
  function reset() {
    state?.controller?.abort();
    state=undefined;
  }
  const session=async()=>ctx.get?.('deepseekAccount')?.getPlatformSession?.();
  async function current(force) {
    const grant=await session();
    if(stopped || !grant) {reset();fail('login');}
    const now=clock(), key=identity(grant)+dayStart(now);
    if(state?.key!==key) {reset();state={key};}
    const s=state;
    if(s.pending) return s.pending;
    if(s.result && now>=s.checked && now<s.retry && (!force || now-s.checked<15000 || s.result.error==='limited')) return s.result;
    const controller=s.controller=new AbortController();
    const timer=setTimeout(()=>controller.abort(),10000);
    s.pending=(async()=>{
      try {
        const result=await fetchOfficial(grant,now,controller.signal,send);
        const latest=await session();
        if(s!==state || key!==identity(latest)+dayStart(clock()) || controller.signal.aborted) fail('changed');
        s.checked=clock();
        s.retry=s.checked+300000;
        return s.result={...result,generatedAt:s.checked};
      } catch(error) {
        s.checked=clock();
        s.retry=s.checked+(error?.reason==='limited'?300000:60000);
        return s.result={ok:false,error:error?.reason||'network'};
      } finally {
        clearTimeout(timer);
        controller.abort();
        s.pending=undefined;
      }
    })();
    return s.pending;
  }
  return {
    reset,stop(){stopped=true;reset();},
    async resource(request) {
      const mode=request.headers.get('x-dsh-meter-billing');
      if(request.method!=='GET'||!['read','refresh'].includes(mode)||
        (request.headers.has('sec-fetch-site')&&request.headers.get('sec-fetch-site')!=='same-origin'))
        return new Response(null,{status:403});
      const result=await current(mode==='refresh').catch(error=>{
        reset();
        return {ok:false,error:['login','origin'].includes(error?.reason)?error.reason:'unavailable'};
      });
      return Response.json(result,{headers:{'cache-control':'no-store'}});
    },
  };
}
