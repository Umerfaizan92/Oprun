import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

function fixture(){
 const db=new DatabaseSync(':memory:');
 db.exec(`PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;
 CREATE TABLE people(id TEXT PRIMARY KEY);
 CREATE TABLE identity(id TEXT PRIMARY KEY);
 CREATE TABLE retired(id TEXT PRIMARY KEY REFERENCES identity);
 CREATE TABLE case_file(id TEXT PRIMARY KEY,person TEXT REFERENCES people,requester TEXT);
 CREATE TABLE case_closed(id TEXT PRIMARY KEY REFERENCES case_file);
 CREATE TABLE event(id TEXT PRIMARY KEY, person TEXT REFERENCES people, prev TEXT REFERENCES event,
   case_id TEXT REFERENCES case_file, kind TEXT, resulting TEXT, target TEXT REFERENCES identity, actor TEXT);
 CREATE TABLE case_identity(case_id TEXT REFERENCES case_file, identity TEXT REFERENCES identity, PRIMARY KEY(case_id,identity));
 CREATE TABLE hold(case_id TEXT,identity TEXT,PRIMARY KEY(case_id,identity),FOREIGN KEY(case_id,identity) REFERENCES case_identity);
 CREATE TABLE released(case_id TEXT,identity TEXT,PRIMARY KEY(case_id,identity),FOREIGN KEY(case_id,identity) REFERENCES hold);
 CREATE VIEW outstanding AS SELECT * FROM hold EXCEPT SELECT * FROM released;
 CREATE VIEW head AS SELECT p.id AS person,e.id,e.resulting,e.target,e.actor FROM people p LEFT JOIN event e
  ON e.rowid=(SELECT max(rowid) FROM event WHERE person=p.id);
 CREATE TRIGGER edge BEFORE INSERT ON event WHEN NOT EXISTS(
   SELECT 1 FROM head h JOIN case_file c ON (c.id,c.person)=(NEW.case_id,NEW.person)
   WHERE h.person=NEW.person AND h.id IS NEW.prev AND c.requester<>NEW.actor
   AND NOT EXISTS(SELECT 1 FROM case_closed WHERE id=c.id) AND (
     (NEW.kind='establish' AND h.id IS NULL AND NEW.resulting='confirmed'
       AND NOT EXISTS(SELECT 1 FROM retired WHERE id=NEW.target)
       AND NOT EXISTS(SELECT 1 FROM outstanding WHERE identity=NEW.target))
     OR (NEW.kind='dispute' AND h.resulting='confirmed' AND NEW.resulting='disputed' AND h.target=NEW.target
       AND EXISTS(SELECT 1 FROM hold WHERE (case_id,identity)=(NEW.case_id,h.target)))
     OR (NEW.kind IN ('reaffirm','correct') AND h.resulting='disputed' AND NEW.resulting='confirmed'
       AND NEW.case_id=(SELECT case_id FROM event WHERE id=h.id)
       AND NEW.actor<>(SELECT actor FROM event WHERE id=(SELECT prev FROM event WHERE id=h.id))
       AND ((NEW.kind='reaffirm' AND h.target=NEW.target) OR
        (NEW.kind='correct' AND h.target<>NEW.target
         AND EXISTS(SELECT 1 FROM head h2 WHERE h2.target=NEW.target AND h2.resulting='confirmed')
         AND NOT EXISTS(SELECT 1 FROM retired WHERE id=NEW.target)
         AND NOT EXISTS(SELECT 1 FROM outstanding WHERE identity=NEW.target)))
     ))) BEGIN SELECT raise(ABORT,'unanchored or ineligible'); END;
 CREATE TRIGGER retire_guard BEFORE INSERT ON retired WHEN EXISTS(SELECT 1 FROM head WHERE target=NEW.id)
 OR EXISTS(SELECT 1 FROM outstanding WHERE identity=NEW.id) BEGIN SELECT raise(ABORT,'identity in use'); END;
 INSERT INTO people VALUES('p'),('anchor');
 INSERT INTO identity VALUES('x'),('y'),('unused');
 INSERT INTO case_file VALUES('c','p','req'),('wrong','p','req'),('a','anchor','req'),('third','p','req'),('closed','p','req');
 INSERT INTO case_closed VALUES('closed');
 INSERT INTO case_identity VALUES('c','x'),('wrong','x'),('wrong','y'),('third','y'),('third','unused');`);
 for(const table of ['event','hold','released','retired','case_closed']) for(const op of ['UPDATE','DELETE'])
   db.exec(`CREATE TRIGGER imm_${table}_${op} BEFORE ${op} ON ${table} BEGIN SELECT raise(ABORT,'immutable'); END;`);
 return db;
}
test('stored predecessor, case and anchor constrain reaffirmation and correction',()=>{
 const db=fixture();
 const insert=db.prepare('INSERT INTO event VALUES(?,?,?,?,?,?,?,?)');
 const admit=(...v)=>insert.run(...v);
 const deny=(...v)=>assert.throws(()=>admit(...v),/unanchored|UNIQUE/);
 deny('closed-intake','p',null,'closed','establish','confirmed','x','a1');
 deny('absent','p',null,'c','reaffirm','confirmed','x','a1');
 admit('birth','p',null,'c','establish','confirmed','x','a1');
 admit('anchor','anchor',null,'a','establish','confirmed','y','a1');
 db.exec("INSERT INTO hold VALUES('c','x')");
 admit('disputed','p','birth','c','dispute','disputed','x','a2');
 deny('disputed','p','birth','c','dispute','disputed','x','a2');
 deny('stale','p','birth','c','reaffirm','confirmed','x','a3');
 deny('wrong-case','p','disputed','wrong','reaffirm','confirmed','x','a3');
 deny('wrong-target','p','disputed','c','reaffirm','confirmed','y','a3');
 deny('same','p','disputed','c','correct','confirmed','x','a3');
 deny('no-anchor','p','disputed','c','correct','confirmed','unused','a3');
 deny('prior-adjudicator','p','disputed','c','reaffirm','confirmed','x','a1');
 db.exec("INSERT INTO hold VALUES('third','y')");
 deny('held-anchor','p','disputed','c','correct','confirmed','y','a3');
 assert.throws(()=>db.exec("INSERT INTO retired VALUES('x')"),/identity in use/);
 admit('reaffirmed','p','disputed','c','reaffirm','confirmed','x','a3');
 db.exec("INSERT INTO released VALUES('third','y')");
 admit('disputed2','p','reaffirmed','c','dispute','disputed','x','a2');
 admit('corrected','p','disputed2','c','correct','confirmed','y','a4');
 assert.equal(db.prepare("SELECT target FROM head WHERE person='p'").get().target,'y');
 assert.equal(db.prepare("SELECT target FROM event WHERE id='disputed'").get().target,'x');
 assert.throws(()=>db.exec("INSERT INTO retired VALUES('x')"),/identity in use/);
 db.exec("INSERT INTO released VALUES('c','x'); INSERT INTO retired VALUES('x')");
 db.close();
});
test('three connected cases retain distinct append-only holds after atomic rollback',()=>{
 const db=fixture();
 db.exec("INSERT INTO hold SELECT * FROM case_identity");
 const component=db.prepare(`WITH RECURSIVE reach(c) AS (VALUES('c') UNION SELECT b.case_id FROM reach
   JOIN case_identity a ON a.case_id=reach.c JOIN case_identity b ON a.identity=b.identity) SELECT c FROM reach ORDER BY c`);
 assert.deepEqual(component.all().map(r=>r.c),['c','third','wrong']);
 db.exec("BEGIN IMMEDIATE; INSERT INTO released VALUES('c','x'),('wrong','x'); ROLLBACK");
 assert.equal(db.prepare('SELECT count(*) n FROM outstanding').get().n,5);
 db.exec("INSERT INTO released VALUES('c','x')");
 assert.equal(db.prepare("SELECT count(*) n FROM outstanding WHERE identity='x'").get().n,1);
 assert.throws(()=>db.exec("DELETE FROM hold"),/immutable/);
 db.close();
});
