import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

function fixture(){
  const db=new DatabaseSync(':memory:');
  let clock=10;
  db.function('trusted_time',()=>clock);
  db.exec(`PRAGMA foreign_keys=ON; PRAGMA recursive_triggers=ON;
  CREATE TABLE account(actor TEXT PRIMARY KEY,active INTEGER NOT NULL);
  CREATE TABLE period(tenant TEXT,actor TEXT,ordinal INTEGER,role TEXT NOT NULL,
    PRIMARY KEY(tenant,actor,ordinal),FOREIGN KEY(actor) REFERENCES account) STRICT;
  CREATE TABLE ended(tenant TEXT,actor TEXT,ordinal INTEGER,PRIMARY KEY(tenant,actor,ordinal),
    FOREIGN KEY(tenant,actor,ordinal) REFERENCES period) STRICT;
  CREATE TRIGGER account_lost AFTER UPDATE ON account WHEN OLD.active=1 AND NEW.active=0 BEGIN
    INSERT OR IGNORE INTO ended SELECT tenant,actor,ordinal FROM period WHERE actor=NEW.actor;
  END;
  CREATE VIEW live AS SELECT p.* FROM period p JOIN account a USING(actor)
    WHERE a.active=1 AND NOT EXISTS(SELECT 1 FROM ended e WHERE (e.tenant,e.actor,e.ordinal)=(p.tenant,p.actor,p.ordinal));
  CREATE TABLE appointment(tenant TEXT,id TEXT, adjudicator TEXT, ap INTEGER, issuer TEXT, ip INTEGER, expires INTEGER, review INTEGER,
    PRIMARY KEY(tenant,id),FOREIGN KEY(tenant,adjudicator,ap) REFERENCES period,
    FOREIGN KEY(tenant,issuer,ip) REFERENCES period) STRICT;
  CREATE TABLE audit(tenant TEXT,id TEXT,meta TEXT NOT NULL,PRIMARY KEY(tenant,id)) STRICT;
  CREATE TABLE decision(tenant TEXT,id TEXT,person TEXT,requester TEXT,rp INTEGER,adjudicator TEXT,ap INTEGER,
    appointment TEXT,issuer TEXT,ip INTEGER,audit TEXT, PRIMARY KEY(tenant,id),CHECK(requester<>adjudicator),
    FOREIGN KEY(tenant,audit) REFERENCES audit,FOREIGN KEY(tenant,appointment) REFERENCES appointment) STRICT;
  CREATE TRIGGER authorize BEFORE INSERT ON decision WHEN NOT EXISTS(
    SELECT 1 FROM appointment g
    JOIN live a ON (a.tenant,a.actor,a.ordinal)=(g.tenant,g.adjudicator,g.ap)
    JOIN live i ON (i.tenant,i.actor,i.ordinal)=(g.tenant,g.issuer,g.ip)
    JOIN live r ON (r.tenant,r.actor,r.ordinal)=(NEW.tenant,NEW.requester,NEW.rp)
    JOIN audit u ON (u.tenant,u.id)=(NEW.tenant,NEW.audit)
    WHERE (g.tenant,g.id,g.adjudicator,g.ap,g.issuer,g.ip)=
      (NEW.tenant,NEW.appointment,NEW.adjudicator,NEW.ap,NEW.issuer,NEW.ip)
      AND a.role IN ('admin','manager') AND i.role='owner'
      AND trusted_time()<g.expires AND trusted_time()<g.review
      AND u.meta=json_array(NEW.tenant,NEW.id,NEW.person,NEW.requester,NEW.rp,NEW.adjudicator,NEW.ap,
          NEW.appointment,NEW.issuer,NEW.ip,NEW.audit,CAST(trusted_time() AS INTEGER))
  ) BEGIN SELECT raise(ABORT,'authority or audit mismatch'); END;
  INSERT INTO account VALUES('r',1),('r2',1),('a',1),('i',1);
  INSERT INTO period VALUES('t','r',1,'member'),('t','r2',1,'member'),('t','a',1,'manager'),('t','i',1,'owner'),
    ('u','a',1,'manager'),('v','a',1,'manager');
  INSERT INTO appointment VALUES('t','g','a',1,'i',1,30,20),('t','expires','a',1,'i',1,20,30);`);
  for(const table of ['period','ended','appointment','audit','decision'])for(const op of ['UPDATE','DELETE'])
    db.exec(`CREATE TRIGGER guard_${table}_${op} BEFORE ${op} ON ${table}
      BEGIN SELECT raise(ABORT,'immutable'); END;`);
  const values=['t','d','worker','r',1,'a',1,'g','i',1,'evt'];
  const insert=(row=values)=>db.prepare('INSERT INTO decision VALUES(?,?,?,?,?,?,?,?,?,?,?)').run(...row);
  const audit=(row=values)=>db.prepare('INSERT INTO audit VALUES(?,?,?)').run(row[0],row[10],JSON.stringify([...row,clock]));
  return {db,values,insert,audit,time:t=>{clock=t;}};
}
const negatives=[
  ['requester period ended',f=>f.db.exec("INSERT INTO ended VALUES('t','r',1)")],
  ['adjudicator period ended',f=>f.db.exec("INSERT INTO ended VALUES('t','a',1)")],
  ['issuer period ended',f=>f.db.exec("INSERT INTO ended VALUES('t','i',1)")],
  ['issuer deactivated and restored',f=>f.db.exec("UPDATE account SET active=0 WHERE actor='i'; UPDATE account SET active=1 WHERE actor='i'")],
  ['account-wide adjudicator loss',f=>{
    f.db.exec("UPDATE account SET active=0 WHERE actor='a'");
    assert.equal(f.db.prepare("SELECT count(*) n FROM ended WHERE actor='a'").get().n,3);
  }],
  ['missed review boundary',f=>f.time(20)],
  ['appointment expiry boundary',f=>f.time(20),row=>row.with(7,'expires')],
  ['substituted requester',null,null,row=>row.with(3,'r2')],
  ['substituted requester period',null,null,row=>row.with(4,2)],
  ['substituted adjudicator period',null,null,row=>row.with(6,2)],
  ['substituted issuer period',null,null,row=>row.with(9,2)],
  ['self adjudication',null,row=>row.with(3,'a')],
];
for(const [name,setup,map,sub] of negatives)test(name,()=>{
  const f=fixture();
  setup?.(f);
  const row=map?map(f.values):f.values;
  f.audit(row);
  assert.throws(()=>f.insert(sub?sub(row):row),/authority or audit mismatch|CHECK constraint/);
  assert.equal(f.db.prepare('SELECT count(*) n FROM decision').get().n,0);
  f.db.close();
});
test('appointment history immutable and accepted attribution survives later loss',()=>{
  const f=fixture();
  f.audit();f.insert();
  for(const sql of [
    "UPDATE appointment SET review=200", "DELETE FROM appointment",
    "INSERT OR REPLACE INTO appointment VALUES('t','g','a',1,'i',1,300,300)",
    "INSERT INTO appointment VALUES('t','g','a',1,'i',1,300,300) ON CONFLICT(tenant,id) DO UPDATE SET review=300",
  ]) assert.throws(()=>f.db.exec(sql),/immutable/);
  f.db.exec("UPDATE account SET active=0 WHERE actor='a'");
  assert.deepEqual([...Object.values(f.db.prepare("SELECT requester,rp,adjudicator,ap,issuer,ip FROM decision").get())],['r',1,'a',1,'i',1]);
  assert.equal(f.db.prepare('PRAGMA foreign_key_check').all().length,0);
  f.db.close();
});
