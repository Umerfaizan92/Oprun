import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import assert from 'node:assert/strict';

const [mode,path,id]=process.argv.slice(2);
const open=path=>{
  const db=new DatabaseSync(path);
  db.exec('PRAGMA busy_timeout=50; PRAGMA recursive_triggers=ON; PRAGMA foreign_keys=ON');
  return db;
};
const chain=parts=>createHash('sha256').update(JSON.stringify(parts)).digest('hex');
const schema=`PRAGMA journal_mode=WAL;
  CREATE TABLE actor(id TEXT PRIMARY KEY,role TEXT);
  CREATE TABLE case_file(id TEXT PRIMARY KEY,deadline INTEGER);
  CREATE TABLE hold(case_id TEXT REFERENCES case_file,identity TEXT,PRIMARY KEY(case_id,identity));
  CREATE TABLE batch(id TEXT PRIMARY KEY,actor TEXT REFERENCES actor,digest TEXT NOT NULL);
  CREATE TABLE decision(case_id TEXT PRIMARY KEY REFERENCES case_file,batch TEXT REFERENCES batch);
  CREATE TABLE release(case_id TEXT,identity TEXT,batch TEXT REFERENCES batch,
    PRIMARY KEY(case_id,identity),FOREIGN KEY(case_id,identity) REFERENCES hold);
  CREATE TRIGGER decision_role BEFORE INSERT ON decision WHEN NOT EXISTS(
    SELECT 1 FROM batch b JOIN actor a ON b.actor=a.id WHERE b.id=NEW.batch AND a.role='adjudicator')
    BEGIN SELECT raise(ABORT,'adjudicator required'); END;
  CREATE TRIGGER release_role BEFORE INSERT ON release WHEN NOT EXISTS(
    SELECT 1 FROM decision d JOIN batch b ON d.batch=b.id JOIN actor a ON a.id=b.actor
     WHERE d.case_id=NEW.case_id AND d.batch=NEW.batch AND a.role='adjudicator')
    BEGIN SELECT raise(ABORT,'case decision required'); END;
  INSERT INTO actor VALUES('a','adjudicator'),('b','adjudicator'),('c','coordinator');
  INSERT INTO case_file VALUES('1',1),('2',1),('3',1),('4',1);
  INSERT INTO hold VALUES('1','x'),('2','x'),('2','y'),('3','y'),('4','z');`;
if(mode==='child'){
  const db=open(path);
  process.on('message',()=>{
    const cases=id==='a'?['1','2']:['2','3'];
    const start=performance.timeOrigin+performance.now();
    let committed=false,error=null;
    try{
      db.exec('BEGIN IMMEDIATE');
      const previous=db.prepare('SELECT digest FROM batch ORDER BY rowid DESC LIMIT 1').get()?.digest ?? '';
      db.prepare('INSERT INTO batch VALUES(?,?,?)').run(id,id,chain([previous,id,cases]));
      for(const c of cases){
        db.prepare('INSERT INTO decision VALUES(?,?)').run(c,id);
        db.prepare('INSERT INTO release SELECT case_id,identity,? FROM hold WHERE case_id=?').run(id,c);
      }
      db.exec('COMMIT');
      committed=true;
    }catch(e){
      if(db.isTransaction)db.exec('ROLLBACK');
      error=e.message;
    }
    db.close();
    process.send({id,cases,start,end:performance.timeOrigin+performance.now(),committed,error},()=>process.disconnect());
  });
  process.send('ready');
}else{
  const root=mkdtempSync(join(mode,'c93-overlap-'));
  try{
    for(let trial=1;trial<=3;trial++){
      const file=join(root,trial+'.db'),db=open(file);
      db.exec(schema);
      for(const t of ['hold','batch','decision','release'])for(const op of ['UPDATE','DELETE'])
        db.exec(`CREATE TRIGGER imm_${t}_${op} BEFORE ${op} ON ${t} BEGIN SELECT raise(ABORT,'immutable'); END;`);
      db.exec("SAVEPOINT probe; INSERT INTO batch VALUES('coordinator','c','test')");
      assert.throws(()=>db.exec("INSERT INTO decision VALUES('1','coordinator')"),/adjudicator required/);
      assert.throws(()=>db.exec("INSERT INTO release VALUES('1','x','coordinator')"),/case decision required/);
      db.exec('ROLLBACK TO probe; RELEASE probe');
      const children=['a','b'].map(actor=>fork(fileURLToPath(import.meta.url),['child',file,actor],{stdio:['ignore','inherit','inherit','ipc']}));
      const exits=children.map(c=>once(c,'exit'));
      await Promise.all(children.map(c=>once(c,'message')));
      const messages=children.map(c=>once(c,'message'));
      for(const c of trial===2?children.toReversed():children)c.send('go');
      const results=(await Promise.all(messages)).map(([msg])=>msg);
      for(const [code] of await Promise.all(exits))assert.equal(code,0);
      const good=results.filter(r=>r.committed);
      assert.equal(good.length,1);
      assert.match(results.find(r=>!r.committed).error,/UNIQUE/);
      const winner=good[0];
      assert.equal(db.prepare('SELECT digest FROM batch').get().digest,chain(['',winner.id,winner.cases]));
      assert.deepEqual(db.prepare('SELECT case_id FROM decision ORDER BY case_id').all().map(r=>r.case_id),winner.cases);
      const outstanding=db.prepare('SELECT case_id,identity FROM hold EXCEPT SELECT case_id,identity FROM release').all();
      assert.ok(outstanding.some(r=>r.case_id==='4' && r.identity==='z'));
      assert.ok(outstanding.some(r=>['1','3'].includes(r.case_id)));
      assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
      console.log(JSON.stringify({node:process.version,trial,results,outstanding,deadlinePast:true}));
      db.close();
    }
  }finally{rmSync(root,{recursive:true,force:true});}
}
