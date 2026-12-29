import test from 'node:test';
import assert from 'node:assert/strict';
import {officialEndpoint} from '../official.js';

const start=1798387200;
function setup() {
  const mock={now:start*1000+60000,session:{origin:'https://platform.deepseek.com',token:'grant-value',userId:'account-a'},calls:0};
  const ctx={get(name){assert.equal(name,'deepseekAccount');return {getPlatformSession:async()=>mock.session};}};
  const send=async(url,init)=>{
    mock.calls++;
    assert.equal(init.redirect,'error');
    assert.equal(init.headers['x-dsh-auth-token'],mock.session.token);
    const u=new URL(url);
    assert.equal(u.origin,'https://platform.deepseek.com');
    if(mock.status)return new Response(null,{status:mock.status});
    const payload=biz_data=>Response.json({code:0,data:{biz_code:0,biz_data}});
    if(u.pathname.endsWith('/get_api_keys'))return payload({api_keys:mock.noKey?[]:[{key_type:'DSH',tracking_id:'selected'}]});
    if(mock.pause)await mock.pause;
    const time=Number(u.searchParams.get('start'));
    assert.equal(u.searchParams.get('api_key_tracking_id'),'selected');
    assert.equal(u.searchParams.get('tz'),'28800');
    const frame={start:time,end:Number(u.searchParams.get('end'))};
    assert.equal(frame.end-time,86400);
    const row=(model,data,id='selected')=>({model,api_key:{tracking_id:id},buckets:[{time,...data}]});
    if(u.pathname.endsWith('/amount')) {
      const usage={PROMPT_CACHE_HIT_TOKEN:191798400,PROMPT_CACHE_MISS_TOKEN:3281668,RESPONSE_TOKEN:651754,REQUEST:1013};
      if(mock.bad)delete usage.REQUEST;
      return payload({...frame,series:[row('flash',{usage}),row('flash',{usage},'other')],
        function_series:[row('tool-search',{usage:{FUNCTION_CALL:24}}),row('tool-fetch',{usage:{FUNCTION_CALL:13}})]});
    }
    return payload({...frame,data:[{currency:'CNY',series:[row('flash',{cost:'13.28674'}),row('flash',{cost:100},'other')],
      function_series:[row('tool-search',{cost:'0.12'}),row('tool-fetch',{cost:'0.065'})]}]});
  };
  const endpoint=officialEndpoint(ctx,{clock:()=>mock.now,send});
  mock.request=async(mode='read',site='same-origin')=>endpoint.resource(new Request('http://localhost/api/dsh-meter/official',
    {headers:{'x-dsh-meter-billing':mode,'sec-fetch-site':site}}));
  mock.read=async mode=>(await mock.request(mode)).json();
  mock.reset=endpoint.reset;
  return mock;
}

test('DSH totals match model and tool billing lanes, never expose identifiers',async()=>{
  const h=setup(), result=await h.read();
  assert.equal(result.official,true);
  assert.equal(result.dayStart,start*1000);
  assert.equal(result.requests,1013);
  assert.equal(result.tokens.total,195731822);
  assert.equal(result.costYuan,13.47174);
  assert.equal(result.coverage.toolCostYuan,0.185);
  assert.equal(result.coverage.searches,24);
  assert.equal(result.coverage.fetches,13);
  assert.doesNotMatch(JSON.stringify(result),/grant-value|account-a|selected|other-key/);
});

test('shared requests, forced refresh, five minute expiry and Beijing midnight',async()=>{
  const h=setup();
  await Promise.all([h.read(),h.read(),h.read('refresh')]);
  assert.equal(h.calls,3);
  h.now+=20000;
  await h.read();assert.equal(h.calls,3);
  await h.read('refresh');assert.equal(h.calls,6);
  h.now+=300001;await h.read();assert.equal(h.calls,9);
  h.now=(start+86400)*1000-10;
  await h.read();h.now+=11;
  assert.equal((await h.read()).dayStart,(start+86400)*1000);
  assert.equal(h.calls,15);
});

test('access checks and account changes do not reuse another grant',async()=>{
  const h=setup();
  assert.equal((await h.request('read','cross-site')).status,403);
  await h.read();h.session.token='second';await h.read();
  assert.equal(h.calls,6);
  h.session.origin='https://invalid.example';
  assert.equal((await h.read()).ok,false);
  h.session=null;
  assert.equal((await h.read()).error,'login');
  assert.equal(h.calls,6);
});

test('a sign-out cancels in-flight results and errors cannot become fake zeroes',async()=>{
  const h=setup();
  let resume;
  h.pause=new Promise(r=>{resume=r;});
  const request=h.read();
  await new Promise(r=>setImmediate(r));
  h.reset();resume();
  assert.equal((await request).ok,false);
  h.bad=true;
  assert.equal((await h.read()).error,'format');
  h.reset();h.noKey=true;
  assert.equal((await h.read()).error,'scope');
  h.reset();h.status=429;
  assert.equal((await h.read()).error,'limited');
  const calls=h.calls;h.now+=90000;await h.read('refresh');
  assert.equal(h.calls,calls);
});
