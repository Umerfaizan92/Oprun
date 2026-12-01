import { DatabaseSync } from 'node:sqlite';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';

const [mode,arg,op,version]=process.argv.slice(2);
const hash=x=>createHash('sha256').update(x).digest('hex');
const open=path=>{
  const db=new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=20');
  return db;
};
if(mode==='child'){
  const db=open(arg);
  const row=()=>db.prepare('SELECT * FROM state').get();
  process.on('message',async ()=>{
    let busy=0;
    for(let attempt=0;attempt<3;attempt++){
      try{
        db.exec('BEGIN IMMEDIATE');
      }catch(e){
        if(!/busy|locked/i.test(e.message)) throw e;
        busy++;
        await sleep(5);
        continue;
      }
      const s=row();
      const applies=op==='decision' ? s.active===1 && s.hold===0 :
        op==='capture' ? s.roster===Number(version) :
        op.startsWith('batch') ? s.batch===0 : true;
      if(applies){
        db.exec({
          decision:'UPDATE state SET decisions=decisions+1',
          membership:'UPDATE state SET active=0',
          dispute:'UPDATE state SET hold=1',
          roster:'UPDATE state SET roster=roster+1',
          capture:'UPDATE state SET snapshot=roster',
          batchA:'UPDATE state SET batch=1,hold=1',
          batchB:'UPDATE state SET batch=2,hold=1',
        }[op]);
      }
      const prev=db.prepare('SELECT digest FROM audit ORDER BY seq DESC LIMIT 1').get()?.digest ?? '';
      const digest=hash(JSON.stringify([prev,op,applies]));
      db.prepare('INSERT INTO audit(op,applied,digest) VALUES(?,?,?)').run(op,Number(applies),digest);
      db.exec('COMMIT');
      db.close();
      process.send({op,applies,busy},()=>process.disconnect());
      return;
    }
    db.close();
    process.send({op,unresolved:true,busy},()=>process.disconnect());
  });
  process.send('ready');
}else{
  const root=mkdtempSync(join(mode,'c91-races-'));
  try{
    for(const pair of [['decision','membership'],['decision','dispute'],['capture','roster'],['batchA','batchB']])
      for(let i=0;i<3;i++){
        const path=join(root,pair[0]+pair[1]+i+'.db');
        const db=open(path);
        db.exec(`PRAGMA journal_mode=WAL;
          CREATE TABLE state(active INTEGER, hold INTEGER, decisions INTEGER, roster INTEGER, snapshot INTEGER,batch INTEGER);
          INSERT INTO state VALUES(1,0,0,1,0,0);
          CREATE TABLE audit(seq INTEGER PRIMARY KEY,op TEXT,applied INTEGER,digest TEXT);`);
        const children=pair.map(action=>fork(fileURLToPath(import.meta.url),['child',path,action,'1'],{stdio:['ignore','inherit','inherit','ipc']}));
        const exits=children.map(child=>once(child,'exit'));
        await Promise.all(children.map(child=>once(child,'message')));
        const results=children.map(child=>once(child,'message'));
        for(const child of i===1 ? children.toReversed() : children) child.send('go');
        const messages=(await Promise.all(results)).map(([message]) => message);
        for(const [code] of await Promise.all(exits)) assert.equal(code,0);
        assert.equal(messages.filter(m=>m.unresolved).length,0);
        const audit=db.prepare('SELECT * FROM audit ORDER BY seq').all();
        let prev='';
        for(const item of audit){
          assert.equal(item.digest,hash(JSON.stringify([prev,item.op,Boolean(item.applied)])));
          prev=item.digest;
        }
        assert.equal(audit.length,2);
        const state=db.prepare('SELECT * FROM state').get();
        switch(pair[1]){
          case 'membership': assert.equal(state.active,0); assert.equal(state.decisions,Number(audit[0].op==='decision')); break;
          case 'dispute': assert.equal(state.hold,1); assert.equal(state.decisions,Number(audit[0].op==='decision')); break;
          case 'roster': assert.equal(state.roster,2); assert.equal(state.snapshot,Number(audit[0].op==='capture')); break;
          default: assert.equal(audit.reduce((sum,a)=>sum+a.applied,0),1); assert.equal(state.hold,1);
        }
        console.log(JSON.stringify({node:process.version,pair,trial:i+1,messages,audit,state}));
        db.close();
      }
  }finally{rmSync(root,{recursive:true,force:true});}
}
