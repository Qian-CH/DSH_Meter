import test from 'node:test';
import assert from 'node:assert/strict';
import {goEndpoint,normalizeGo} from '../opencode.js';
const request=()=>new Request('http://localhost/api/dsh-meter/opencode-go',{headers:{'x-dsh-meter-go':'quota'}});
const meter={status:'ok',percent:30,resetsAt:'2026-11-21T15:00:00.000Z'};
const fixture={usage:{rolling:meter,weekly:{...meter,status:'rate-limited',percent:100},monthly:{...meter,percent:0}}};
test('Go: usage is inverted once and limit status stays explicit',()=>{
 const {meters}=normalizeGo(fixture);
 assert.equal(meters.rolling.left,70);assert.equal(meters.weekly.left,0);assert.equal(meters.weekly.limited,true);
 assert.equal(meters.monthly.left,100);assert.equal(meters.rolling.reset,Date.parse(meter.resetsAt));
});
test('Go: incomplete or invalid data cannot fabricate an empty balance',()=>{
 assert.equal(normalizeGo({usage:{weekly:{...meter,percent:123}}}).error,'format');
 const r=normalizeGo({usage:{rolling:meter,weekly:{...meter,resetsAt:'??'}}});
 assert.deepEqual(Object.keys(r.meters),['rolling']);
});
test('Go: no key or cross-site calls never send a request',async()=>{
 let calls=0;
 const ep=goEndpoint({getKey:()=>'',send:async()=>{calls++}});
 assert.equal((await (await ep.resource(request())).json()).error,'no-key');
 const req=request();req.headers.set('sec-fetch-site','cross-site');
 assert.equal((await ep.resource(req)).status,403);assert.equal(calls,0);
});
test('Go: fixed URL, no redirects or token in reply, deduplication, key change',async()=>{
 let calls=0,key='example-a';
 const ep=goEndpoint({getKey:()=>key,send:async(url,opts)=>{
   calls++;assert.equal(url,'https://opencode.ai/inference/go/v1/usage');assert.equal(opts.headers.Authorization,'Bearer '+key);
   assert.equal(opts.redirect,'error');assert.equal(opts.body,undefined);
   return Response.json({...fixture,other:key});
 }});
 const results=await Promise.all(Array.from({length:10},()=>ep.resource(request())));
 for(const r of results){const t=await r.text();assert.ok(!t.includes(key));assert.ok(JSON.parse(t).meters);}
 await ep.resource(request());assert.equal(calls,1);
 key='example-b';await ep.resource(request());assert.equal(calls,2);
 ep.stop();assert.equal((await ep.resource(request())).status,503);
});
test('Go: upstream errors are sanitized and identified separately',async()=>{
 for(const [status,error] of [[401,'invalid-key'],[403,'not-covered'],[429,'slow-down'],[500,'unavailable']]){
 const ep=goEndpoint({getKey:()=>'example',send:async()=>new Response('sensitive',{status})});
 assert.deepEqual(await (await ep.resource(request())).json(),{error});
 }
});
test('Go: cancellation during shutdown releases the request',async()=>{
 const ep=goEndpoint({getKey:()=>'example',send:(_,o)=>new Promise((resolve,reject)=>o.signal.addEventListener('abort',()=>reject(Error())))});
 const task=ep.resource(request());ep.stop();
 assert.deepEqual(await (await task).json(),{error:'timeout'});
});

test('Go: DSH credentials resolve the configured provider reference on refresh',async()=>{
  let value='mock-a';
  const refs=[], sent=[];
  const ctx={get(name){
    assert.equal(name,'credentials');
    return {resolve:async ref=>{refs.push(ref);return value?{value}:undefined;}};
  }};
  const ep=goEndpoint({ctx,send:async(url,init)=>{
    sent.push(init.headers.Authorization);
    return Response.json(fixture);
  }});
  assert.equal((await (await ep.resource(request())).json()).meters.rolling.left,70);
  value='mock-b';
  assert.equal((await (await ep.resource(request())).json()).meters.weekly.left,0);
  value=undefined;
  assert.equal((await (await ep.resource(request())).json()).error,'no-key');
  assert.deepEqual(refs,Array(3).fill('OPENCODE_GO_API_KEY'));
  assert.deepEqual(sent,['Bearer mock-a','Bearer mock-b']);
  ep.stop();
});

test('Go: credential service errors are distinct from unset keys and kept private',async()=>{
  let sends=0;
  const ctx={get:()=>({resolve:async()=>{throw Error('private detail');}})};
  const ep=goEndpoint({ctx,send:async()=>{sends++;}});
  assert.deepEqual(await (await ep.resource(request())).json(),{error:'credential-unavailable'});
  assert.equal(sends,0);
  ep.stop();
});
