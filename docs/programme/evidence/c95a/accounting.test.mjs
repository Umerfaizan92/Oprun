import test from 'node:test';
import assert from 'node:assert/strict';
import { open } from './publication.mjs';

test('pinned accounting and reviewed successor survive finalisation mutation attempts',()=>{
 const db=open(':memory:');
 db.exec(`CREATE TABLE review(id INTEGER PRIMARY KEY, prior INTEGER REFERENCES review, actor TEXT NOT NULL);
 CREATE TABLE member(review INTEGER REFERENCES review,worker TEXT,shown INTEGER,PRIMARY KEY(review,worker));
 CREATE TABLE disposition(review INTEGER,worker TEXT,result TEXT NOT NULL CHECK(result IN ('supported','refused','unresolved')),
   PRIMARY KEY(review,worker),FOREIGN KEY(review,worker) REFERENCES member);
 CREATE TABLE final(review INTEGER PRIMARY KEY REFERENCES review);
 CREATE TRIGGER completeness BEFORE INSERT ON final WHEN NOT EXISTS(SELECT 1 FROM member WHERE review=NEW.review)
   OR EXISTS(SELECT 1 FROM member m WHERE m.review=NEW.review AND NOT EXISTS(
   SELECT 1 FROM disposition d WHERE (d.review,d.worker)=(m.review,m.worker) AND result IN ('supported','refused')))
   BEGIN SELECT raise(ABORT,'incomplete'); END;
 CREATE TRIGGER successor BEFORE INSERT ON review WHEN NEW.prior IS NOT NULL AND NOT EXISTS(
   SELECT 1 FROM final f JOIN review r ON r.id=f.review WHERE f.review=NEW.prior AND r.actor<>NEW.actor)
   BEGIN SELECT raise(ABORT,'successor attribution'); END;
 INSERT INTO review VALUES(1,NULL,'a');
 INSERT INTO member VALUES(1,'visible',1),(1,'hidden',0);`);
 for(const table of ['review','final'])for(const op of ['UPDATE','DELETE'])
  db.exec(`CREATE TRIGGER protect_${table}_${op} BEFORE ${op} ON ${table} BEGIN SELECT raise(ABORT,'immutable'); END;`);
 for(const table of ['member','disposition'])for(const op of ['INSERT','UPDATE','DELETE']){
  const ref=op==='INSERT'?'NEW':'OLD';
  db.exec(`CREATE TRIGGER protect_${table}_${op} BEFORE ${op} ON ${table}
   WHEN EXISTS(SELECT 1 FROM final WHERE review=${ref}.review) ${op==='UPDATE'?'OR EXISTS(SELECT 1 FROM final WHERE review=NEW.review)':''}
   BEGIN SELECT raise(ABORT,'immutable'); END;`);
 }
 db.exec("INSERT INTO disposition VALUES(1,'visible','supported')");
 assert.throws(()=>db.exec('INSERT INTO final VALUES(1)'),/incomplete/);
 assert.throws(()=>db.exec("INSERT INTO disposition VALUES(1,'hidden','')"),/CHECK/);
 assert.throws(()=>db.exec("INSERT INTO disposition VALUES(1,'wrong','refused')"),/FOREIGN KEY/);
 db.exec("INSERT INTO disposition VALUES(1,'hidden','unresolved')");
 assert.throws(()=>db.exec('INSERT INTO final VALUES(1)'),/incomplete/);
 db.exec("UPDATE disposition SET result='refused' WHERE worker='hidden'; INSERT INTO final VALUES(1)");
 for(const sql of [
   "INSERT INTO member VALUES(1,'new',0)",'UPDATE member SET shown=1','DELETE FROM member',
   "INSERT OR REPLACE INTO member VALUES(1,'hidden',1)",
   "INSERT INTO member VALUES(1,'hidden',1) ON CONFLICT DO UPDATE SET shown=1",
   "INSERT INTO disposition VALUES(1,'new','supported')","UPDATE disposition SET result='supported'",'DELETE FROM disposition',
   "INSERT OR REPLACE INTO disposition VALUES(1,'hidden','supported')",
   "INSERT INTO disposition VALUES(1,'hidden','supported') ON CONFLICT DO UPDATE SET result='supported'",
   'INSERT OR REPLACE INTO final VALUES(1)','DELETE FROM final','UPDATE review SET actor=3',
 ])assert.throws(()=>db.exec(sql),/immutable/);
 assert.throws(()=>db.exec("INSERT INTO review VALUES(2,1,'a')"),/attribution/);
 db.exec("INSERT INTO review VALUES(2,1,'b')");
 assert.equal(db.prepare('SELECT count(*) n FROM member WHERE review=1').get().n,2);
 db.close();
});
