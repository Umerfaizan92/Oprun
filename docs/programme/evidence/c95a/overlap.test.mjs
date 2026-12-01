import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { open } from './publication.mjs';
import { component,resolve } from './overlap.mjs';
test('stored overlap component fences stale and missing members before atomic concurrent resolution',async()=>{
 const dir=mkdtempSync('/dev/shm/c95-overlap-');
 try{
  const path=join(dir,'db'),db=open(path);
  db.exec(`PRAGMA journal_mode=WAL;
   CREATE TABLE actor(id TEXT PRIMARY KEY,role TEXT);
   CREATE TABLE cases(id TEXT PRIMARY KEY,due INTEGER);
   CREATE TABLE hold(c TEXT REFERENCES cases,i TEXT,PRIMARY KEY(c,i));
   CREATE TABLE clock(revision INTEGER); INSERT INTO clock VALUES(1);
   CREATE TABLE resolved(c TEXT PRIMARY KEY REFERENCES cases,actor TEXT REFERENCES actor,revision INTEGER);
   CREATE TABLE release(c TEXT,i TEXT,actor TEXT REFERENCES actor,PRIMARY KEY(c,i),FOREIGN KEY(c,i) REFERENCES hold);
   CREATE TRIGGER version AFTER INSERT ON hold BEGIN UPDATE clock SET revision=revision+1; END;
   INSERT INTO actor VALUES('a','adjudicator'),('b','adjudicator'),('o','coordinator');
   INSERT INTO cases VALUES('1',1),('2',1),('3',1),('4',1),('5',1);
   INSERT INTO hold VALUES('1','x'),('2','x'),('2','y'),('3','y'),('5','unrelated');`);
  for(const table of ['hold','resolved','release'])for(const op of ['UPDATE','DELETE'])
   db.exec(`CREATE TRIGGER imm_${table}_${op} BEFORE ${op} ON ${table} BEGIN SELECT raise(ABORT,'immutable'); END;`);
  const rev=()=>db.prepare('SELECT revision FROM clock').get().revision;
  const snapshot={seed:'1',cases:component(db,'1'),revision:rev(),actor:'a'};
  assert.deepEqual(snapshot.cases,['1','2','3']);
  assert.throws(()=>resolve(db,{...snapshot,cases:['1','2']}),/component changed/);
  assert.throws(()=>resolve(db,{...snapshot,actor:'o'}),/adjudicator/);
  db.exec("INSERT INTO hold VALUES('4','y')");
  assert.throws(()=>resolve(db,snapshot),/component changed/);
  assert.throws(()=>resolve(db,{...snapshot,revision:rev()}),/component changed/);
  assert.equal(db.prepare('SELECT count(*) n FROM release').get().n,0);
  assert.equal(db.prepare('SELECT count(*) n FROM cases WHERE due<2').get().n,5);
  const code="import {open} from './publication.mjs';import {resolve} from './overlap.mjs';try{resolve(open(process.argv[1]),JSON.parse(process.argv[2]))}catch(e){process.exitCode=e.message==='component changed'?2:1}";
  const cases=component(db,'1'),revision=rev();
  assert.deepEqual(cases,['1','2','3','4']);
  const children=['a','b'].map(actor=>spawn(process.execPath,['--disable-warning=ExperimentalWarning','--input-type=module','-e',code,path,JSON.stringify({seed:'1',cases,revision,actor})],{cwd:import.meta.dirname}));
  const endings=await Promise.all(children.map(c=>once(c,'exit')));
  assert.deepEqual(endings.map(e=>e[0]).sort(),[0,2]);
  assert.equal(db.prepare('SELECT count(*) n FROM resolved').get().n,4);
  assert.equal(db.prepare('SELECT count(DISTINCT actor) n FROM resolved').get().n,1);
  assert.equal(db.prepare('SELECT count(*) n FROM release').get().n,5);
  assert.equal(db.prepare("SELECT count(*) n FROM release WHERE c='5'").get().n,0);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  db.close();
 }finally{rmSync(dir,{recursive:true,force:true})}
});
