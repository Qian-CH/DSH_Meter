import test from 'node:test';
import assert from 'node:assert/strict';
import {quotaEndpoint,snapshot} from '../qoder.js';

const request = region=>new Request('http://localhost/api/dsh-meter/qoder',{headers:{'x-dsh-meter-region':region}});
const source = (getUsageInfo,stop)=>async()=>({qodercliAuth:()=>({}),startDaemon:async()=>({getUsageInfo,stop})});

test('missing account data never becomes a zero balance',()=>{
  assert.equal(snapshot({session:{total_credits:8}}),null);
  assert.equal(snapshot(null),null);
  assert.deepEqual(snapshot({userQuota:{remaining:0,total:10},orgResourcePackage:{remaining:2,cap:5}}),
    {plan:{remaining:0,total:10},extra:null,org:{remaining:2,total:5}});
});
test('regional calls use separate loaders, redact identity, and stop both daemons',async()=>{
  let stopped=0;
  const regional=n=>source(async()=>({userId:'private',userQuota:{remaining:n,total:10},session:{total_credits:10}}),()=>{stopped++});
  const ep=quotaEndpoint({intl:regional(3),cn:regional(8)});
  assert.equal((await ep.resource(request('other'))).status,403);
  for(const [region,n] of [['intl',3],['cn',8]]){
    const value=await (await ep.resource(request(region))).json();
    assert.deepEqual(value,{plan:{remaining:n,total:10},extra:null,org:null});
  }
  assert.equal(stopped,2);
});
test('deadline stops a pending daemon and allows the next query',async()=>{
  let finish,stopped=0;
  const ep=quotaEndpoint({cn:source(()=>new Promise(resolve=>{finish=resolve;}),()=>{stopped++;finish(null);}),
    intl:async()=>{throw Error('missing');}},30);
  const pending=ep.resource(request('cn'));
  assert.equal((await ep.resource(request('cn'))).status,503);
  assert.equal((await (await pending).json()).error,'timeout');
  await new Promise(r=>setImmediate(r));
  assert.equal(stopped,1);
  assert.equal((await (await ep.resource(request('intl'))).json()).error,'sdk');
});

test('cross-site requests are denied before loading the SDK',async()=>{
  let loads=0;
  const ep=quotaEndpoint({intl:async()=>{loads++;throw Error('unexpected');}});
  const req=request('intl');
  req.headers.set('sec-fetch-site','cross-site');
  assert.equal((await ep.resource(req)).status,403);
  assert.equal(loads,0);
});

test('SDK errors close the daemon once and omit internal details',async()=>{
  let stopped=0;
  const ep=quotaEndpoint({cn:source(async()=>{throw Error('internal');},()=>{stopped++;})});
  assert.deepEqual(await (await ep.resource(request('cn'))).json(),{error:'unavailable'});
  assert.equal(stopped,1);
});
test('a stalled SDK cannot hold the active slot after timeout',async()=>{
  const ep=quotaEndpoint({intl:source(()=>new Promise(()=>{}),()=>{}),
    cn:source(async()=>({userQuota:{remaining:4,total:9}}),()=>{})},25);
  assert.equal((await (await ep.resource(request('intl'))).json()).error,'timeout');
  assert.equal((await (await ep.resource(request('cn'))).json()).plan.remaining,4);
});
