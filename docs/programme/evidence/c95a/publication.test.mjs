import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { open,install,publish,digest } from './publication.mjs';
const seed=db=>{install(db);db.exec("INSERT INTO clock VALUES('t',1),('other',1); INSERT INTO roster VALUES('t',1,'a','x'),('t',1,'b','y')")};
function stage(db,id,rows=[{worker:'a',data:'x'},{worker:'b',data:'y'}],rev=1){
 db.prepare("INSERT INTO capture VALUES('t',?,?,2,?)").run(id,rev,digest(rows));
 for(const row of rows)db.prepare("INSERT INTO staged VALUES('t',?,?,?)").run(id,row.worker,row.data);
}
test('P1–P6 successor verifies membership, digest and revision atomically',()=>{
 const db=open(':memory:');seed(db);
 stage(db,'partial',[{worker:'a',data:'x'}]);
 stage(db,'substituted',[{worker:'a',data:'x'},{worker:'c',data:'z'}]);
 assert.throws(()=>db.exec("INSERT INTO staged VALUES('t','partial','a','x')"),/UNIQUE/);
 assert.throws(()=>publish(db,'t','partial',0),/invalid roster/);
 assert.throws(()=>publish(db,'t','substituted',0),/invalid roster/);
 assert.throws(()=>publish(db,'other','partial',0),/stale/);
 stage(db,'good');
 assert.throws(()=>db.exec("INSERT INTO publication VALUES('t',9,'good')"),/publication order/);
 assert.throws(()=>db.exec("UPDATE staged SET data='change' WHERE id='good'"),/immutable/);
 assert.throws(()=>publish(db,'t','good',0,true),/interrupted/);
 assert.equal(db.prepare('SELECT count(*) n FROM published').get().n,0);
 assert.equal(publish(db,'t','good',0),1);
 for(const sql of ["INSERT INTO staged VALUES('t','good','c','x')","UPDATE staged SET data='x'",
  "DELETE FROM staged","INSERT OR REPLACE INTO staged VALUES('t','good','a','x')",
  "INSERT INTO staged VALUES('t','good','a','z') ON CONFLICT DO UPDATE SET data='z'"])
  assert.throws(()=>db.exec(sql),/immutable/);
 db.exec("UPDATE clock SET rev=2 WHERE tenant='t'");
 assert.equal(db.prepare('SELECT count(*) n FROM current').get().n,0);
 assert.throws(()=>publish(db,'t','good',1),/stale/);
 db.close();
});
test('two OS-process publishers serialize, and current is independent of capture id',async()=>{
 const dir=mkdtempSync('/dev/shm/c95-race-');
 try{
  const path=join(dir,'db'),db=open(path);seed(db);
  stage(db,'z'); stage(db,'y');
  const code="import {open,publish} from './publication.mjs';try{publish(open(process.argv[1]),'t',process.argv[2],0)}catch(e){process.exitCode=e.message==='stale publication'?2:1}";
  const children=['z','y'].map(id=>spawn(process.execPath,['--disable-warning=ExperimentalWarning','--input-type=module','-e',code,path,id],{cwd:import.meta.dirname}));
  const endings=await Promise.all(children.map(c=>once(c,'exit')));
  assert.deepEqual(endings.map(e=>e[0]).sort(),[0,2]);
  stage(db,'a');
  assert.equal(publish(db,'t','a',1),2);
  assert.deepEqual({...db.prepare('SELECT id,seq FROM current').get()},{id:'a',seq:2});
  db.close();
 }finally{rmSync(dir,{recursive:true,force:true})}
});

test('SIGKILL between staged writes leaves no published version or positive current state',async()=>{
 const dir=mkdtempSync('/dev/shm/c95-interrupt-');
 try{
  const path=join(dir,'db'),db=open(path);seed(db);
  stage(db,'crash',[{worker:'a',data:'x'}]);
  const code="import {open} from './publication.mjs';const db=open(process.argv[1]);db.exec(\"BEGIN IMMEDIATE; INSERT INTO staged VALUES('t','crash','b','y')\");console.log('ready');setInterval(()=>{},1000)";
  const child=spawn(process.execPath,['--disable-warning=ExperimentalWarning','--input-type=module','-e',code,path],{cwd:import.meta.dirname,stdio:['ignore','pipe','inherit']});
  const ending=once(child,'exit');
  assert.match(String((await once(child.stdout,'data'))[0]),/ready/);
  child.kill('SIGKILL');
  assert.equal((await ending)[1],'SIGKILL');
  assert.equal(db.prepare('SELECT count(*) n FROM staged').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM current').get().n,0);
  assert.throws(()=>publish(db,'t','crash',0),/invalid roster/);
  assert.equal(db.prepare('PRAGMA integrity_check').get().integrity_check,'ok');
  db.close();
 }finally{rmSync(dir,{recursive:true,force:true})}
});
