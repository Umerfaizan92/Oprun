import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

test('candidate finalisation requires every pinned member, independent of display filter',()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`PRAGMA foreign_keys=ON;
 CREATE TABLE candidate(version INTEGER, worker TEXT, shown INTEGER, PRIMARY KEY(version,worker));
 CREATE TABLE review(id INTEGER PRIMARY KEY, version INTEGER, UNIQUE(id,version));
 CREATE TABLE disposition(review INTEGER,version INTEGER,worker TEXT,result TEXT,
   PRIMARY KEY(review,worker),FOREIGN KEY(review,version) REFERENCES review(id,version),
   FOREIGN KEY(version,worker) REFERENCES candidate);
 CREATE TABLE final(review INTEGER PRIMARY KEY REFERENCES review);
 CREATE TRIGGER complete BEFORE INSERT ON final WHEN EXISTS(
   SELECT 1 FROM review r JOIN candidate c USING(version) WHERE r.id=NEW.review
    AND NOT EXISTS(SELECT 1 FROM disposition d WHERE d.review=r.id AND d.worker=c.worker))
   BEGIN SELECT raise(ABORT,'incomplete'); END;
 INSERT INTO review VALUES(1,1);
 INSERT INTO candidate VALUES(1,'a',1),(1,'b',0),(1,'c',1),(1,'d',0),(2,'a',1),(2,'other',1);`);
 assert.equal(db.prepare('SELECT count(*) n FROM candidate WHERE version=1 AND shown=1').get().n,2);
 let refused=0;
 for(let subset=0;subset<16;subset++){
   db.exec('SAVEPOINT selection');
   for(const [i,worker] of ['a','b','c','d'].entries())if(subset&(1<<i))
      db.prepare("INSERT INTO disposition VALUES(1,1,?,'reviewed')").run(worker);
   if(subset===15) db.exec('INSERT INTO final VALUES(1)');
   else{
     assert.throws(()=>db.exec('INSERT INTO final VALUES(1)'),/incomplete/);
     refused++;
   }
   db.exec('ROLLBACK TO selection; RELEASE selection');
 }
 assert.equal(refused,15);
 assert.throws(()=>db.exec("INSERT INTO disposition VALUES(1,2,'other','reviewed')"),/FOREIGN KEY/);
 db.close();
});
for(const size of [200,10000]) test('B2 ordered reconstruction matches B1 at '+size,()=>{
 const db=new DatabaseSync(':memory:');
 db.exec(`CREATE TABLE history(version INTEGER PRIMARY KEY);
   CREATE TABLE b1(version INTEGER, worker TEXT, hash TEXT, PRIMARY KEY(version,worker)) WITHOUT ROWID;
   CREATE TABLE b2(worker TEXT, version INTEGER, hash TEXT, PRIMARY KEY(worker,version)) WITHOUT ROWID;
   INSERT INTO history VALUES(1),(2),(3),(4);`);
 const put=db.prepare('INSERT INTO b2 VALUES(?,?,?)');
 const original=new Map();
 for(let w=0;w<size;w++){
   const key=w.toString(16).padStart(8,'0'), hash=createHash('sha256').update(key).digest('hex');
   original.set(key,hash); put.run(key,1,hash);
 }
 const b1=db.prepare('INSERT INTO b1 VALUES(?,?,?)');
 for(let v=1;v<=4;v++){
   if(v>1){
     const key=(v*3).toString(16).padStart(8,'0'), hash=createHash('sha256').update(key+v).digest('hex');
     original.set(key,hash); put.run(key,v,hash);
   }
   for(const [worker,hash] of original)b1.run(v,worker,hash);
 }
 const sql=`SELECT worker,hash FROM b2 a WHERE version=(SELECT max(version) FROM b2 b WHERE b.worker=a.worker AND version<=?) ORDER BY worker`;
 const rebuild=v=>{
   const n=db.prepare('SELECT count(*) n FROM history WHERE version BETWEEN 1 AND ?').get(v).n;
   if(n!==v) throw Error('missing version');
   return db.prepare(sql).all(v);
 };
 const times=[];
 for(let v=1;v<=4;v++){
   const start=performance.now(), rebuilt=rebuild(v);
   times.push(performance.now()-start);
   assert.deepEqual(rebuilt,db.prepare('SELECT worker,hash FROM b1 WHERE version=? ORDER BY worker').all(v));
   assert.equal(db.prepare('SELECT count(*) n FROM history WHERE version<=?').get(v).n,v);
 }
 db.exec('DELETE FROM history WHERE version=2');
 assert.throws(()=>rebuild(4),/missing version/);
 console.log(JSON.stringify({size,times,plan:db.prepare('EXPLAIN QUERY PLAN '+sql).all(4),
   objects:db.prepare('SELECT name,sum(pgsize) allocated,sum(payload) payload FROM dbstat GROUP BY name').all()}));
 db.close();
});
