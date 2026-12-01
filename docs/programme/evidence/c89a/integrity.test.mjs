import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { readFileSync } from 'node:fs';

function fixture() {
  const db = new DatabaseSync(':memory:');
  db.exec(readFileSync(new URL('./integrity.sql', import.meta.url), 'utf8'));
  db.exec(`INSERT INTO worker VALUES ('t','w'),('foreign','v');
    INSERT INTO witness VALUES ('t','a',1,'manager'),('t','x',1,'owner');
    INSERT INTO audit VALUES ('t','ok','a',1,'confirm_distinct','d',1);`);
  return db;
}

test('V1 reciprocal birth and tenant isolation', () => {
  const db = fixture();
  db.exec("BEGIN; INSERT INTO identity VALUES('t','i','d')");
  assert.throws(() => db.exec('COMMIT'), /FOREIGN KEY/);
  db.exec('ROLLBACK');
  assert.equal(db.prepare('SELECT count(*) n FROM identity').get().n, 0);
  db.exec("BEGIN; INSERT INTO identity VALUES('t','i','d')");
  assert.throws(() => db.exec("INSERT INTO decision VALUES('t','d','v','i','r','a',1,'ok',1)"), /FOREIGN KEY/);
  db.exec("INSERT INTO decision VALUES('t','d','w','i','r','a',1,'ok',1); COMMIT");
  assert.deepEqual(db.prepare('SELECT decision,generation FROM head').values?.() ??
    db.prepare('SELECT decision,generation FROM head').all().map(row => [row.decision,row.generation]), [['d',1]]);
  assert.equal(db.prepare('PRAGMA foreign_key_check').all().length, 0);
  for (const sql of [
    "UPDATE decision SET requester='z'",
    'DELETE FROM decision',
    "INSERT OR REPLACE INTO decision VALUES('t','d','w','i','r','a',1,'ok',1)",
    "INSERT INTO decision VALUES('t','d','w','i','r','a',1,'ok',1) ON CONFLICT(tenant,id) DO UPDATE SET requester='z'",
  ]) assert.throws(() => db.exec(sql), /immutable|duplicate/);
  db.close();
});

test('V1 exact audit binding rejects substituted attributes', () => {
  const db = fixture();
  db.exec("BEGIN; INSERT INTO identity VALUES('t','i','d')");
  const inject = db.prepare("INSERT INTO audit VALUES('t',?,?,?,?,?,?)");
  const attempt = db.prepare("INSERT INTO decision VALUES('t','d','w','i','r',?,1,?,1)");
  for (const [key, actor, action, entity, generation] of [
    ['act','a','different','d',1], ['ent','a','confirm_distinct','e',1],
    ['gen','a','confirm_distinct','d',2], ['role','x','confirm_distinct','d',1],
  ]) {
    inject.run(key, actor, 1, action, entity, generation);
    assert.throws(() => attempt.run(actor, key), /evidence mismatch/);
  }
  assert.throws(() => attempt.run('x','ok'), /evidence mismatch/);
  db.exec('ROLLBACK');
  assert.equal(db.prepare('SELECT count(*) n FROM head').get().n, 0);
  db.close();
});

test('V3 replacement and reversal open a successor period even when values return', () => {
  const db = fixture();
  const current = () => db.prepare("SELECT generation FROM period WHERE tenant='t' AND ended=0").get().generation;
  db.exec("INSERT INTO member VALUES('t','a','manager','active',1)");
  assert.equal(current(),1);
  db.exec("UPDATE member SET role='admin'; UPDATE member SET role='manager'");
  assert.equal(current(),3);
  db.exec("UPDATE member SET role=role");
  assert.equal(current(),3);
  db.exec("UPDATE member SET status='off'; UPDATE member SET status='active'");
  assert.equal(current(),5);
  db.exec("INSERT OR REPLACE INTO member VALUES('t','a','manager','active',1)");
  assert.equal(current(),6);
  db.exec("DELETE FROM member; INSERT INTO member VALUES('t','a','manager','active',1)");
  assert.equal(current(),7);
  assert.equal(db.prepare('SELECT count(*) n FROM period WHERE ended=1').get().n,6);
  db.close();
});
