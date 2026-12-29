// Numeric-only helpers for DSH Desktop. None of these paths call the LLM.
import path from 'node:path';
import { homedir } from 'node:os';
import { appendFile, mkdir, readFile, readdir, lstat, unlink } from 'node:fs/promises';
import { promisify } from 'node:util';
import * as zlib from 'node:zlib';

const decompress = zlib.zstdDecompress ? promisify(zlib.zstdDecompress) : null;
const purposes = new Set(['auto-review','session-title','timeline-report']);
const day = time => new Date(time + 28800000).toISOString().slice(0,10);
const counts = u => Object.fromEntries(['inputTokens','outputTokens','cacheReadTokens','cacheWriteTokens'].map(k=>[k,Number.isSafeInteger(u?.[k]) && u[k]>=0?u[k]:0]));

// Keep only the final cumulative usage per auxiliary stream. Never copy prompts,
// generated content, tool arguments, account identifiers or API credentials.
export function observeAuxiliary(ctx, official, record) {
  return ctx.on('llm/stream', (options, next) => {
    const {provider,model,purpose} = options;
    if (!official.has(provider) || !purposes.has(purpose)) return next();
    const stream = next();
    const time = Date.now();
    return (async function* () {
      let usage;
      try {
        for await (const chunk of stream) {
          if (chunk?.type === 'usage') usage = counts(chunk.usage);
          yield chunk;
        }
      } finally {
        if (usage && Object.values(usage).some(Boolean)) {
          try { record({time,provider,model,purpose,usage}); } catch { /* metering must never break a call */ }
        }
      }
    })();
  });
}

export function auxiliaryLedger(ctx, official, dir = path.join(process.env.DSH_PROFILE_DIR || path.join(homedir(),'.dsh'),'cache','dsh-meter')) {
  const file = date => path.join(dir,'aux-'+date+'.jsonl');
  let current, ready, entries, failed=false, writes=Promise.resolve();
  function roll(now) {
    const d=day(now);
    if (current===d) return;
    current=d;
    const rows=entries=[];
    ready=readFile(file(d),'utf8').then(text=>{
      for (const line of text.split('\n')) {
        if (!line) continue;
        try {
          const v=JSON.parse(line);
          if (Number.isFinite(v.time) && day(v.time)===d && official.has(v.provider) && purposes.has(v.purpose) && typeof v.model==='string')
            rows.push({time:v.time,provider:v.provider,model:v.model,purpose:v.purpose,usage:counts(v.usage)});
        } catch {failed=true;}
      }
    }).catch(e=>{if(e.code!=='ENOENT')failed=true;});
    void readdir(dir).then(names=>Promise.all(names.filter(n=>/^aux-\d{4}-\d\d-\d\d\.jsonl$/.test(n)&&n.slice(4,14)<day(now-86400000))
      .map(n=>unlink(path.join(dir,n))))).catch(()=>{});
  }
  roll(Date.now());
  observeAuxiliary(ctx,official,row=>{
    roll(Date.now());
    if(day(row.time)!==current) return;
    entries.push(row);
    const dest=file(current), before=ready;
    writes=writes.then(async()=>{await before;await mkdir(dir,{recursive:true});await appendFile(dest,JSON.stringify(row)+'\n',{mode:0o600});}).catch(()=>{failed=true;});
  });
  return async now=>{roll(now);await ready;return {entries:entries.slice(),failed};};
}

// Only when explicitly requested. Skip restored, linked, oversized or invalid
// archives. Cache extracted numeric entries, never conversation bodies.
export function trashReader(extract,dir=path.join(process.env.DSH_PROFILE_DIR || path.join(homedir(),'.dsh'),'session-trash')) {
  let cache=new Map();
  return async function readTrash(active,now,signal) {
    const next=new Map(),rows=[];
    let failed=false, budget=64*1024*1024;
    let dirs;
    try { dirs=await readdir(dir,{withFileTypes:true}); }
    catch(e){return {rows,failed:e.code!=='ENOENT'};}
    for(const item of dirs) {
      if(signal.aborted) break;
      if(!item.isDirectory()||item.isSymbolicLink())continue;
      const match=/^\d{8}T\d{6}Z-(session-[\da-f-]+)$/i.exec(item.name);
      if(!match || active.has(match[1]) || next.has(match[1]))continue;
      const id=match[1],file=path.join(dir,item.name,'session.v4.jsonl.zstd');
      try {
        const stat=await lstat(file);
        if(stat.mtimeMs<now-2*86400000)continue;
        if(!decompress||!stat.isFile()||stat.size>16*1024*1024) {failed=true;continue;}
        const key=item.name+':'+stat.size+':'+stat.mtimeMs;
        let hit=cache.get(id);
        if(hit?.key!==key) {
          if ((budget-=stat.size)<0) {failed=true;continue;}
          const bytes=await decompress(await readFile(file,{signal}),{maxOutputLength:48*1024*1024});
          const lines=bytes.toString('utf8').trim().split('\n');
          const header=JSON.parse(lines.shift());
          const events=lines.map(line=>JSON.parse(line));
          let inheritedEventCount=0;
          if(header.isSeeded){
            let marker=-1;
            for(const event of events) if(event.type==='session/end-seed' && event.data?.inherited===true) marker=event.seq;
            if(!Number.isSafeInteger(marker) || marker<0 || marker>=events.length) {failed=true;continue;}
            inheritedEventCount=marker;
          }
          if(header.id!==id) {failed=true;continue;}
          hit={key,entries:extract({events,inheritedEventCount},now)};
        }
        next.set(id,hit);rows.push({id,entries:hit.entries});
      } catch {failed=true;}
    }
    cache=next;
    return {rows,failed};
  };
}
