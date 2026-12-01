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
const variant = process.env.C93_VARIANT ?? "baseline";
assert.ok(["baseline","scoped","staged"].includes(variant));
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
    if(variant!=='baseline') db.exec(`
      CREATE TABLE roster_clock(n INTEGER NOT NULL); INSERT INTO roster_clock VALUES(0);
      CREATE TRIGGER roster_update AFTER UPDATE ON roster
        WHEN OLD.revision IS NOT NEW.revision OR OLD.worker IS NOT NEW.worker OR OLD.engagement IS NOT NEW.engagement
        BEGIN UPDATE roster_clock SET n=n+1; END;
      CREATE TRIGGER roster_insert AFTER INSERT ON roster BEGIN UPDATE roster_clock SET n=n+1; END;
      CREATE TRIGGER roster_delete AFTER DELETE ON roster BEGIN UPDATE roster_clock SET n=n+1; END;
      CREATE TABLE publication(id INTEGER PRIMARY KEY REFERENCES version);
      CREATE VIEW published_rows AS SELECT c.* FROM captured c JOIN publication p ON p.id=c.version;`);
    const observer=variant==='staged' ? new DatabaseSync(path,{readOnly:true}) : null;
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
    const epoch = variant==='baseline' ? () => db.prepare('PRAGMA data_version').get().data_version
      : () => db.prepare('SELECT n FROM roster_clock').get().n;
    const read = db.prepare('SELECT worker,engagement,revision FROM roster ORDER BY worker');
    const version = db.prepare('INSERT INTO version VALUES(?,?)');
    const member = db.prepare('INSERT INTO captured VALUES(?,?,?,?)');
    const mutate = db.prepare('UPDATE roster SET revision=? WHERE worker=(SELECT min(worker) FROM roster)');
    const captures=[], preparation=[], wait=[], hold=[], persistent=[], stalls=[], errors=[], invalidations=[];
    const trace={mutate:[],locks:[]}, walPath=path+'-wal';
    const salt=()=>{ if(!existsSync(walPath)) return null; const b=Buffer.alloc(8), fd=openSync(walPath,'r'); readSync(fd,b,0,8,16); closeSync(fd); return b.toString('hex'); };
    const captureStart=wall(now());
    const spacing=rate ? 1000/rate : 0;
    const phaseStart=now();
    function transaction(i, attempt, kind, action) {
      const requesting=now();
      db.exec('BEGIN IMMEDIATE');
      const acquired=now();
      wait.push(acquired-requesting);
      let committing;
      try {
        action();
        committing=now();
        db.exec('COMMIT');
      } catch(error) {
        db.exec('ROLLBACK');
        throw error;
      } finally {
        const ended=now();
        if(committing) stalls.push(ended-committing);
        hold.push(ended-acquired);
        trace.locks.push({i,attempt,kind,at:wall(acquired),hold:ended-acquired,commit:committing ? ended-committing : null,salt:salt()});
      }
    }
    for(let i=1;i<=200;i++) {
      const start=now();
      let success=false, attempts=0;
      for(let attempt=0;attempt<3;attempt++) {
        attempts++;
        try {
          if(variant==='baseline' || attempt===0) {
            const m0=now();
            mutate.run(hash(['capture',i]));
            trace.mutate.push([wall(m0), now()-m0]);
            if(variant!=='baseline') await sleep(4);
          }
          const t=now();
          let before, rows;
          if(variant==='baseline') { before=epoch(); rows=read.all(); }
          else {
            db.exec('BEGIN');
            before=epoch();
            rows=read.all();
            db.exec('COMMIT');
          }
          const digest=hash(rows);
          preparation.push(now()-t);
          function verifyEpoch() {
            if(before!==epoch()) {
              invalidations.push({i,attempt,reason:variant==='baseline'?'unrelated_writer':'roster_revision'});
              throw Error('revision fence');
            }
          }
          verifyEpoch();
          const id=i*3+attempt;
          if(variant==='staged'){
            for(let offset=0;offset<rows.length;offset+=500){
              transaction(i,attempt,'stage',()=>{
                verifyEpoch();
                if(offset===0) version.run(id,digest);
                for(const row of rows.slice(offset,offset+500)) member.run(id,row.worker,row.engagement,row.revision);
              });
              assert.equal(observer.prepare('SELECT count(*) n FROM published_rows WHERE version=?').get(id).n,0);
              await sleep(4);
            }
            // Verify immutable staged bytes outside the sole publication write lock.
            const verified=db.prepare('SELECT worker,engagement,revision FROM captured WHERE version=? ORDER BY worker').all(id);
            assert.equal(verified.length,size);
            assert.equal(hash(verified),digest);
            transaction(i,attempt,'publish',()=>{
              verifyEpoch();
              assert.equal(db.prepare('SELECT count(*) n FROM captured WHERE version=?').get(id).n,size);
              db.prepare('INSERT INTO publication VALUES(?)').run(id);
            });
          } else transaction(i,attempt,'snapshot',()=>{
            verifyEpoch();
            version.run(id,digest);
            for(const row of rows) member.run(id,row.worker,row.engagement,row.revision);
            if(variant==='scoped') db.prepare('INSERT INTO publication VALUES(?)').run(id);
          });
          persistent.push(now()-start);
          success=true;
          break;
        } catch(error) {
          if(error.message==='revision fence') continue;
          if(!/locked|busy/i.test(error.message)) throw error;
          errors.push({capture:i,attempt,message:error.message});
          await sleep(4);
        }
      }
      captures.push({i,success,attempts});
      if(spacing) await sleep(Math.max(0,phaseStart+i*spacing-now()));
    }
    const schedulingEnd=wall(now());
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
    for(const v of db.prepare(variant==='baseline'?'SELECT * FROM version':'SELECT v.* FROM version v JOIN publication p USING(id)').all()) {
      const saved=rows.all(v.id);
      assert.equal(saved.length,size);
      assert.equal(hash(saved),v.digest);
    }
    assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
    const metadata={sqlite:db.prepare('select sqlite_version() v').get().v,journal:db.prepare('PRAGMA journal_mode').get().journal_mode,
      synchronous:db.prepare('PRAGMA synchronous').get().synchronous,checkpoint:db.prepare('PRAGMA wal_checkpoint(PASSIVE)').get()};
    observer?.close();
    db.close();
    console.log(JSON.stringify({variant,invalidations,schedulingEnd,size, rate, sync:syncText,node:process.version,metadata,plans,captures,errors,
      preparation:summary(preparation),wait:summary(wait),hold:summary(hold),persistence:summary(persistent),commitProxy:summary(stalls),
      writes:writes && {baseline:summary(writes.data.baseline),capture:summary(writes.data.capture),failures:writes.failures},
      instrumentation:{root:arg,captureStart,captureEnd:wall(now()),writerPhases:writes?.phases,writerStamps:writes?.stamps,trace}}));
  } finally { if(child?.exitCode===null) child.kill(); rmSync(root,{recursive:true,force:true}); }
}
