import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, mkdirSync, writeFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import * as zlib from 'node:zlib';
import { File } from 'node:buffer';
import { observeAuxiliary, trashReader } from '../supplement.js';

const client=readFileSync(new URL('../client.js',import.meta.url),'utf8');
const parseBills=new Function(client.slice(client.indexOf('async function parseBills('),client.indexOf('// BILLING-END'))+';return parseBills')();
const range='2026-12-28_2026-12-28';
const csv=(name,rows)=>new File(['\uFEFFuser_id,start_time_iso,name,',rows],name+'-'+range+'.csv');
const stamp='same,2026-12-27T16:00:00Z,';
const cost=csv('cost','currency,cost\r\n'+stamp+'model,CNY,12.44352616\r\n'+stamp+'tool-search,CNY,0.11\n'+stamp+'tool-fetch,CNY,0.065');
const amount=csv('amount','type,amount\n'+stamp+'"model, test",request_count,949\n'+stamp+'model,input_cache_hit_tokens,180926208\n'+stamp+'model,input_cache_miss_tokens,3028866\n'+stamp+'model,output_tokens,558512\n'+stamp+'tool-search,function_call,22\n'+stamp+'tool-fetch,function_call,13');

test('official daily export counts tool costs once, without turning searches into model calls', async()=>{
  const [d]=await parseBills([amount,cost]);
  assert.equal(d.date,'2026-12-28');
  assert.equal(d.costYuan.toFixed(6),'12.618526');
  assert.equal(d.requests,949);
  assert.equal(d.tokens.total,184513586);
  assert.deepEqual(d.coverage,{searches:22,fetches:13,toolCostYuan:0.175});
  assert.ok(!JSON.stringify(d).includes('same'));
});

test('incomplete, mismatched, mixed currency and corrupt imports are rejected', async()=>{
  for (const files of [[amount],[cost,cost],[cost,csv('amount','type,amount\nother,2026-12-27T16:00:00Z,model,request_count,1')],
    [amount,csv('cost','currency,cost\n'+stamp+'model,USD,3')],[new File(['bad'],'usage.zip')]]) {
    await assert.rejects(()=>parseBills(files));
  }
});

test('both ZIP methods, CRC verification, and CSV import agree', {skip:!zlib.crc32},async()=>{
  const local=[],central=[];
  let pos=0;
  for(const [method,file] of [[0,cost],[8,amount]]) {
    const data=Buffer.from(await file.arrayBuffer()), name=Buffer.from(file.name);
    const compressed=method?zlib.deflateRawSync(data):data;
    const l=Buffer.alloc(30),c=Buffer.alloc(46);
    c.writeUInt32LE(0x02014b50);c.writeUInt16LE(method,10);c.writeUInt32LE(zlib.crc32(data),16);
    c.writeUInt32LE(compressed.length,20);c.writeUInt32LE(data.length,24);c.writeUInt16LE(name.length,28);c.writeUInt32LE(pos,42);
    l.writeUInt32LE(0x04034b50);c.copy(l,4,6,32);
    local.push(l,name,compressed);central.push(c,name);pos+=30+name.length+compressed.length;
  }
  const end=Buffer.alloc(22);end.writeUInt32LE(0x06054b50);end.writeUInt16LE(2,10);end.writeUInt32LE(pos,16);
  const buf=Buffer.concat([...local,...central,end]);
  assert.deepEqual(await parseBills([new File([buf],'export.zip')]),await parseBills([cost,amount]));
  buf[80]^=1;
  await assert.rejects(()=>parseBills([new File([buf],'broken.zip')]));
});

test('auxiliary usage is cumulative, filtered by provider and purpose, and never changes output',async()=>{
  let hook;
  const rows=[];
  observeAuxiliary({on:(name,fn)=>{assert.equal(name,'llm/stream');hook=fn;}},new Set(['deepseek']),row=>rows.push(row));
  const chunks=[{type:'usage',usage:{inputTokens:4}},{type:'text',text:'private'},{type:'usage',usage:{inputTokens:12,outputTokens:3,extra:'private'}}];
  for(const [provider,purpose] of [['deepseek','auto-review'],['deepseek','timeline-report'],['deepseek','session-title'],['deepseek','compaction'],['opencode-go','auto-review'],['deepseek','chat']]) {
    const seen=[];
    for await (const chunk of hook({provider,model:'deepseek-flash',purpose},async function*(){yield*chunks;})) seen.push(chunk);
    assert.deepEqual(seen,chunks);
  }
  assert.equal(rows.length,3);
  assert.equal(rows[0].usage.inputTokens,12);
  assert.ok(!JSON.stringify(rows).includes('private'));
});

test('trash is deduplicated against restored sessions and rejects invalid archives',{skip:!zlib.zstdCompressSync},async t=>{
  const root=mkdtempSync(join(tmpdir(),'dsh-meter-fixture-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const id='session-abc123',folder=join(root,'20261228T130157Z-'+id);
  mkdirSync(folder);
  const file=join(folder,'session.v4.jsonl.zstd');
  writeFileSync(file,zlib.zstdCompressSync(Buffer.from(JSON.stringify({id})+'\n{"seq":1}\n')));
  const read=trashReader(s=>s.events.map(e=>e.seq),root);
  const run=active=>read(new Set(active),Date.now(),new AbortController().signal);
  assert.deepEqual((await run([])).rows,[{id,entries:[1]}]);
  assert.deepEqual((await run([id])).rows,[]);
  writeFileSync(file,'not a session');
  assert.deepEqual(await run([]),{rows:[],failed:true});
});

test('seeded trash archives use the inherited end-seed marker',{skip:!zlib.zstdCompressSync},async t=>{
  const root=mkdtempSync(join(tmpdir(),'dsh-meter-fixture-'));
  t.after(()=>rmSync(root,{recursive:true,force:true}));
  const id='session-abcdef12-3456-789a-bcde-f0123456789a',folder=join(root,'20261228T130157Z-'+id);
  mkdirSync(folder);
  const file=join(folder,'session.v4.jsonl.zstd');
  const header={type:'session',version:4,id,createdAt:1,isSeeded:true,delegationDepth:0};
  const events=[
    {type:'assistant/message',seq:0,time:1,data:{}},
    {type:'session/end-seed',seq:1,time:1,data:{inherited:true}},
    {type:'assistant/message',seq:2,time:2,data:{}},
  ];
  writeFileSync(file,zlib.zstdCompressSync(Buffer.from([JSON.stringify(header),...events.map(e=>JSON.stringify(e))].join('\n')+'\n')));
  const read=trashReader(s=>s.events.filter(e=>e.seq>=s.inheritedEventCount).map(e=>e.seq),root);
  const run=()=>read(new Set(),Date.now(),new AbortController().signal);
  assert.deepEqual(await run(),{rows:[{id,entries:[1,2]}],failed:false});
  writeFileSync(file,zlib.zstdCompressSync(Buffer.from([JSON.stringify(header),JSON.stringify(events[2])].join('\n')+'\n')));
  assert.deepEqual(await run(),{rows:[],failed:true});
});

test('host includes only auxiliary final usage, once per request, also after reload',async t=>{
  const {apply}=await import('../index.js');
  const dir=mkdtempSync(join(tmpdir(),'dsh-meter-aux-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  function host() {
    let hook,route;
    apply({
      effect:fn=>fn(),on:(key,fn)=>{if(key==='llm/stream')hook=fn;},
      sessionQuery:{listSessions:async()=>[]},
      webServer:{register:r=>{if(r.path.endsWith('/usage'))route=r;}}
    },{enableHolidayRefresh:false,ledgerDir:dir});
    return {hook,read:async()=>(await route.resource(new Request('http://localhost/api/dsh-meter/usage'))).json()};
  }
  const h=host();
  const options={purpose:'auto-review',provider:'deepseek-account',model:'deepseek-flash',messages:['private']};
  const stream=h.hook(options,async function*(){yield {type:'usage',usage:{inputTokens:17,cacheReadTokens:80,outputTokens:3}};});
  for await(const _ of stream) { /* consume the response */ }
  for(let i=0;i<2;i++){
    const result=await h.read();
    assert.equal(result.requests,1);
    assert.equal(result.coverage.autoReview,1);
    assert.equal(result.tokens.total,100);
  }
  const {readdirSync}=await import('node:fs');
  const {setTimeout:delay}=await import('node:timers/promises');
  let saved='';
  for(let i=0;i<100&&!saved;i++) {
    await delay(10);
    const name=readdirSync(dir)[0];
    if(name)saved=readFileSync(join(dir,name),'utf8');
  }
  assert.ok(saved&&!saved.includes('private'));
  assert.equal((await host().read()).tokens.total,100);
});
