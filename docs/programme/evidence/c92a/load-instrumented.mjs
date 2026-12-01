import { DatabaseSync } from 'node:sqlite';
import { fork } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtempSync, rmSync, openSync, readSync, closeSync, existsSync } from 'node:fs';
import { join } from 'node:path';
import { setTimeout as sleep } from 'node:timers/promises';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const [mode, arg, rateText, syncText] = process.argv.slice(2);
const rate = Number(rateText);
const hash = rows => createHash('sha256').update(JSON.stringify(rows)).digest('hex');
const now = () => performance.now();
const wall = t => performance.timeOrigin + t; // CP092A instrumentation: epoch-aligned timestamps
const summary = values => {
  const sorted = values.toSorted((a,b)=>a-b);
  return { n:sorted.length, ...Object.fromEntries([.5,.95,.99,1].map(p=>[p,sorted[Math.ceil(p*sorted.length)-1] ?? null])) };
};
function open(path) {
  assert.ok(['NORMAL','FULL'].includes(syncText));
  const db = new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=50; PRAGMA wal_autocheckpoint=1000; PRAGMA synchronous='+syncText);
  return db;
}

if (mode === 'writer') {
  const db = open(arg);
  const update = db.prepare('UPDATE other SET revision=revision+1');
  let phase = 'baseline';
  const data = { baseline:[], capture:[] };
  const failures = {baseline:[], capture:[]};
  const stamps = {baseline:[], capture:[]}, phases = {baseline:wall(now())};
  process.on('message', message => {
    if (message === 'capture') { phase = 'capture'; phases.capture = wall(now()); }
    if (message === 'stop') {
      clearInterval(timer); phases.stop = wall(now());
      db.close();
      process.send({data, failures, stamps, phases}, () => process.disconnect());
    }
  });
  const timer = setInterval(() => {
    const start = now();
    try { update.run(); data[phase].push(now()-start); stamps[phase].push([wall(start), now()-start]); }
    catch (error) { failures[phase].push({at:wall(start),elapsed:now()-start,code:error.code,errcode:error.errcode,errstr:error.errstr,message:error.message}); }
    if (data[phase].length === 200) process.send({phase});
  },1000/rate);
  process.send({phase:'ready'});
} else {
  const size = Number(mode);
  assert.ok([200,1000,10000].includes(size));
  assert.ok([0,1,10,50].includes(rate));
  const root = mkdtempSync(join(arg,'c91-'));
  let child;
  try {
    const path = join(root,'test.db');
    const db = open(path);
    db.exec(`PRAGMA journal_mode=WAL;
      CREATE TABLE other(revision INTEGER); INSERT INTO other VALUES(0);
      CREATE TABLE roster(worker TEXT PRIMARY KEY, engagement TEXT, revision TEXT) WITHOUT ROWID;
      CREATE TABLE version(id INTEGER PRIMARY KEY, digest TEXT NOT NULL);
      CREATE TABLE captured(version INTEGER, worker TEXT, engagement TEXT, revision TEXT, PRIMARY KEY(version,worker),
        FOREIGN KEY(version) REFERENCES version(id)) WITHOUT ROWID;`);
    const put = db.prepare('INSERT INTO roster VALUES(?,?,?)');
    db.exec('BEGIN');
    for(let i=0;i<size;i++) put.run(hash(['worker',i]).slice(0,32),hash(['engagement',i]).slice(0,32),hash(['revision',i]));
    db.exec('COMMIT');
    let baseline, capture, output;
    if(rate) {
      child = fork(fileURLToPath(import.meta.url),['writer',path,rateText,syncText],{stdio:['ignore','inherit','inherit','ipc']});
      const receive = phase => new Promise((resolve,reject)=>{
        const listener = msg => { if(msg.phase===phase || phase==='result' && msg.data) { child.off('message',listener); resolve(msg); } };
        child.on('message',listener);
        child.once('exit',code=>reject(Error('writer exited early: '+code)));
      });
      baseline=receive('baseline');
      capture=receive('capture');
      output=receive('result');
      await receive('ready');
      await baseline;
      child.send('capture');
    }
    const epoch = () => db.prepare('PRAGMA data_version').get().data_version;
    const read = db.prepare('SELECT worker,engagement,revision FROM roster ORDER BY worker');
    const version = db.prepare('INSERT INTO version VALUES(?,?)');
    const member = db.prepare('INSERT INTO captured VALUES(?,?,?,?)');
    const mutate = db.prepare('UPDATE roster SET revision=? WHERE worker=(SELECT min(worker) FROM roster)');
    const captures=[], preparation=[], wait=[], hold=[], persistent=[], stalls=[], errors=[];
    const trace={mutate:[],locks:[]}, walPath=path+'-wal';
    const salt=()=>{ if(!existsSync(walPath)) return null; const b=Buffer.alloc(8), fd=openSync(walPath,'r'); readSync(fd,b,0,8,16); closeSync(fd); return b.toString('hex'); };
    const captureStart=wall(now());
    // Space captures throughout the unrelated writer phase instead of measuring only its first burst.
    const spacing = rate ? 1000/rate : 0;
    const phaseStart = now();
    for(let i=1;i<=200;i++) {
      const start=now();
      let success=false, attempts=0;
      for(let attempt=0;attempt<3;attempt++) {
        attempts++;
        let locked=false;
        try {
          { const m0=now(); mutate.run(hash(['capture',i])); trace.mutate.push([wall(m0), now()-m0]); }
          const t=now(), before=epoch();
          const rows=read.all();
          const digest=hash(rows);
          preparation.push(now()-t);
          if(before!==epoch()) continue;
          const requesting=now();
          db.exec('BEGIN IMMEDIATE');
          locked=true;
          const acquired=now();
          wait.push(acquired-requesting);
          if(before!==epoch()) { db.exec('ROLLBACK'); locked=false; hold.push(now()-acquired); trace.locks.push({i,attempt,kind:'rollback',at:wall(acquired),hold:now()-acquired}); continue; }
          version.run(i,digest);
          for(const row of rows) member.run(i,row.worker,row.engagement,row.revision);
          const committing=now();
          db.exec('COMMIT');
          locked=false;
          stalls.push(now()-committing);
          hold.push(now()-acquired);
          trace.locks.push({i,attempt,kind:'commit',at:wall(acquired),hold:now()-acquired,commit:now()-committing,salt:salt()});
          persistent.push(now()-start);
          success=true;
          break;
        } catch(error) {
          if(locked) db.exec('ROLLBACK');
          if(!/locked|busy/i.test(error.message)) throw error;
          errors.push({capture:i,attempt,message:error.message});
          await sleep(1);
        }
      }
      captures.push({i,success,attempts});
      if(spacing) await sleep(Math.max(0,phaseStart+i*spacing-now()));
    }
    let writes;
    if(child) {
      await capture;
      child.send('stop');
      writes=await output;
      const [code]=await once(child,'exit');
      assert.equal(code,0);
    }
    const plans=db.prepare('EXPLAIN QUERY PLAN SELECT * FROM captured WHERE version=? ORDER BY worker').all(1);
    const rows=db.prepare('SELECT worker,engagement,revision FROM captured WHERE version=? ORDER BY worker');
    for(const v of db.prepare('SELECT * FROM version').all()) {
      const saved=rows.all(v.id);
      assert.equal(saved.length,size);
      assert.equal(hash(saved),v.digest);
    }
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    const metadata={sqlite:db.prepare('select sqlite_version() v').get().v,journal:db.prepare('PRAGMA journal_mode').get().journal_mode,
      synchronous:db.prepare('PRAGMA synchronous').get().synchronous,checkpoint:db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get()};
    db.close();
    console.log(JSON.stringify({size, rate, sync:syncText,node:process.version,metadata,plans,captures,errors,
      preparation:summary(preparation),wait:summary(wait),hold:summary(hold),persistence:summary(persistent),commitProxy:summary(stalls),
      writes:writes && {baseline:summary(writes.data.baseline),capture:summary(writes.data.capture),failures:writes.failures},
      instrumentation:{root:arg,captureStart,captureEnd:wall(now()),writerPhases:writes?.phases,writerStamps:writes?.stamps,trace}}));
  } finally { if(child?.exitCode===null) child.kill(); rmSync(root,{recursive:true,force:true}); }
}
