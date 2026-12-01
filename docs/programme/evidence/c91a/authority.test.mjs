import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { createHash } from 'node:crypto';

const digest = value => createHash('sha256').update(value).digest('hex');
function fixture() {
  const db=new DatabaseSync(':memory:');
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;
    CREATE TABLE account(actor TEXT PRIMARY KEY,active INTEGER);
    CREATE TABLE member(tenant TEXT,actor TEXT,role TEXT,PRIMARY KEY(tenant,actor),FOREIGN KEY(actor) REFERENCES account);
    CREATE TABLE period(tenant TEXT,actor TEXT,seq INTEGER,role TEXT,PRIMARY KEY(tenant,actor,seq));
    CREATE TABLE ended(tenant TEXT,actor TEXT,seq INTEGER,PRIMARY KEY(tenant,actor,seq), FOREIGN KEY(tenant,actor,seq) REFERENCES period);
    CREATE TABLE appointment(tenant TEXT,id TEXT,actor TEXT,seq INTEGER,expires INTEGER,review_due INTEGER,
      PRIMARY KEY(tenant,id), UNIQUE(tenant,id,actor,seq), FOREIGN KEY(tenant,actor,seq) REFERENCES period);
    CREATE TABLE subject(tenant TEXT,id TEXT,PRIMARY KEY(tenant,id));
    CREATE TABLE audit(tenant TEXT,id TEXT PRIMARY KEY,metadata TEXT,chain TEXT);
    CREATE TABLE decision(tenant TEXT,id TEXT,subject TEXT,generation INTEGER, disposition TEXT, requester TEXT,actor TEXT,seq INTEGER,appt TEXT,snapshot TEXT,audit_id TEXT,
      CHECK(requester<>actor), PRIMARY KEY(tenant,id), UNIQUE(tenant,subject,generation),
      FOREIGN KEY(tenant,subject) REFERENCES subject, FOREIGN KEY(tenant,appt,actor,seq) REFERENCES appointment(tenant,id,actor,seq),
      FOREIGN KEY(audit_id) REFERENCES audit);
    CREATE VIEW current_head AS SELECT * FROM decision d WHERE generation=(SELECT max(generation) FROM decision WHERE tenant=d.tenant AND subject=d.subject);
    CREATE TRIGGER entered AFTER INSERT ON member WHEN (SELECT active FROM account WHERE actor=NEW.actor)=1 BEGIN
      INSERT INTO period SELECT NEW.tenant,NEW.actor,coalesce(max(seq),0)+1,NEW.role
        FROM period WHERE tenant=NEW.tenant AND actor=NEW.actor;
    END;
    CREATE TRIGGER left_member AFTER DELETE ON member BEGIN
      INSERT OR IGNORE INTO ended SELECT tenant,actor,seq FROM period WHERE tenant=OLD.tenant AND actor=OLD.actor;
    END;
    CREATE TRIGGER account_lost AFTER UPDATE ON account WHEN OLD.active=1 AND NEW.active=0 BEGIN
      INSERT OR IGNORE INTO ended SELECT tenant,actor,seq FROM period WHERE actor=NEW.actor;
    END;
    CREATE TRIGGER account_restored AFTER UPDATE ON account WHEN OLD.active=0 AND NEW.active=1 BEGIN
      INSERT INTO period SELECT m.tenant,m.actor,1+coalesce((SELECT max(p.seq) FROM period p
        WHERE p.tenant=m.tenant AND p.actor=m.actor),0),m.role FROM member m WHERE m.actor=NEW.actor;
    END;
    CREATE TRIGGER member_role AFTER UPDATE ON member WHEN NEW.role<>OLD.role BEGIN
      INSERT OR IGNORE INTO ended SELECT tenant,actor,seq FROM period WHERE tenant=OLD.tenant AND actor=OLD.actor;
      INSERT INTO period SELECT NEW.tenant,NEW.actor,coalesce(max(seq),0)+1,NEW.role
        FROM period WHERE tenant=NEW.tenant AND actor=NEW.actor
        HAVING (SELECT active FROM account WHERE actor=NEW.actor)=1;
    END;
    CREATE TRIGGER metadata BEFORE INSERT ON decision WHEN NOT EXISTS(
      SELECT 1 FROM audit WHERE audit.tenant=NEW.tenant AND audit.id=NEW.audit_id AND metadata=json_array(
        NEW.tenant,NEW.subject,NEW.id,NEW.generation,NEW.disposition,NEW.appt,NEW.snapshot))
      BEGIN SELECT raise(ABORT,'metadata mismatch'); END;
    INSERT INTO account VALUES('arb',1);
    INSERT INTO member VALUES('a','arb','manager'),('b','arb','manager'),('c','arb','manager');
    INSERT INTO appointment VALUES('a','grant','arb',1,50,30),('a','long_review','arb',1,50,60),('b','grant','arb',1,50,30),('c','grant','arb',1,50,30);
    INSERT INTO subject VALUES('a','w'),('b','w'),('c','w');`);
  for(const table of ['period','ended','decision','audit']) for(const op of ['UPDATE','DELETE'])
    db.exec(`CREATE TRIGGER immutable_${table}_${op} BEFORE ${op} ON ${table}
       BEGIN SELECT raise(ABORT,'immutable history'); END;`);
  return db;
}
const eligible=(db,tenant,time,appointment='grant')=>Boolean(db.prepare(`SELECT 1 FROM appointment a JOIN account u USING(actor)
  WHERE a.tenant=? AND a.id=? AND u.active=1 AND ?<min(expires,review_due)
  AND NOT EXISTS(SELECT 1 FROM ended WHERE (tenant,actor,seq)=(a.tenant,a.actor,a.seq))`).get(tenant,appointment,time));
const insert=db=>db.prepare("INSERT INTO decision VALUES('a','d','w',1,'distinct',?,'arb',1,'grant','snap','event')");

test('audit metadata substitutions, immutable history and exact decision attribution',()=>{
  const db=fixture();
  const values=['a','w','d',1,'distinct','grant','snap'];
  const audit=db.prepare("INSERT INTO audit VALUES('a','event',?,?)");
  for(let i=0;i<values.length;i++){
    db.exec('SAVEPOINT tamper');
    const metadata=JSON.stringify(values.with(i,'substituted'));
    audit.run(metadata,digest(metadata));
    assert.throws(()=>insert(db).run('requester'),/metadata mismatch/);
    db.exec('ROLLBACK TO tamper; RELEASE tamper');
  }
  const canonical=JSON.stringify(values);
  audit.run(canonical,digest(canonical));
  assert.throws(()=>insert(db).run('arb'),/CHECK constraint/);
  assert.throws(()=>db.exec("INSERT INTO decision VALUES('a','d','w',1,'distinct','r','arb',2,'grant','snap','event')"),/FOREIGN KEY/);
  insert(db).run('requester');
  for(const sql of ["UPDATE period SET role='owner'", 'DELETE FROM period',
    "INSERT OR REPLACE INTO period VALUES('a','arb',1,'owner')",
    'DELETE FROM decision','DELETE FROM audit','UPDATE current_head SET generation=8'])
    assert.throws(()=>db.exec(sql),/immutable|cannot modify/);
  assert.equal(db.prepare('SELECT seq FROM current_head').get().seq,1);
  assert.equal(db.prepare('SELECT chain FROM audit').get().chain,digest(canonical));
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length,0);
  db.close();
});
test('three-tenant account withdrawal, expiry, missed review and re-admission',()=>{
  const db=fixture();
  for(const tenant of ['a','b','c']){
    assert.equal(eligible(db,tenant,29),true);
    assert.equal(eligible(db,tenant,30),false);
    assert.equal(eligible(db,tenant,50),false);
  }
  assert.equal(eligible(db,'a',49,'long_review'),true);
  assert.equal(eligible(db,'a',50,'long_review'),false);
  db.exec("CREATE TABLE receipt(id TEXT PRIMARY KEY, actor TEXT, result TEXT); INSERT INTO receipt VALUES('r1','arb','original')");
  const replay=actor=>actor==='arb' && eligible(db,'a',20) ?
    db.prepare("SELECT result FROM receipt WHERE id='r1' AND actor=?").get(actor)?.result : null;
  assert.equal(replay('arb'),'original');
  assert.equal(replay('other'),null);
  db.exec("UPDATE account SET active=1");
  assert.equal(db.prepare('SELECT count(*) n FROM ended').get().n,0);
  db.exec("UPDATE account SET active=0; UPDATE account SET active=1");
  for(const tenant of ['a','b','c']) assert.equal(eligible(db,tenant,20),false);
  assert.equal(replay('arb'),null);
  db.exec("UPDATE member SET role='admin' WHERE tenant='b'; UPDATE member SET role='manager' WHERE tenant='b'");
  assert.equal(db.prepare("SELECT max(seq) n FROM period WHERE tenant='b'").get().n,4);
  assert.equal(eligible(db,'b',20),false);
  db.exec("DELETE FROM member WHERE tenant='a'; INSERT INTO member VALUES('a','arb','manager'); INSERT INTO subject VALUES('a','ordinary')");
  assert.equal(db.prepare("SELECT max(seq) n FROM period WHERE tenant='a'").get().n,3);
  assert.equal(eligible(db,'a',20),false);
  db.close();
});
