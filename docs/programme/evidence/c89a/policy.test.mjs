import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { tmpdir } from 'node:os';

test('V4 pinned versions survive churn; display subset cannot attest completeness', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE version(v INTEGER, worker INTEGER, material INTEGER, PRIMARY KEY(v,worker));
    INSERT INTO version VALUES(1,1,1),(1,2,1),(2,1,2),(2,2,1),(2,3,1);
    CREATE TABLE review(worker INTEGER PRIMARY KEY);
    INSERT INTO review VALUES(1);`);
  const missing = () => db.prepare('SELECT worker FROM version WHERE v=1 EXCEPT SELECT worker FROM review').all();
  assert.equal(missing()[0].worker, 2);
  db.exec('INSERT INTO review VALUES(2)');
  assert.equal(missing().length,0);
  assert.equal(db.prepare('SELECT material FROM version WHERE v=1 AND worker=1').get().material,1);
  assert.equal(db.prepare('SELECT count(*) n FROM version WHERE v=1').get().n,2);
  db.close();
});

test('V5 overlapping holds survive separate resolution and rollback', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE holds (case_id INTEGER, identity INTEGER, released INTEGER DEFAULT 0, PRIMARY KEY(case_id,identity));
    INSERT INTO holds(case_id,identity) VALUES(1,1),(1,2),(2,2),(2,3),(3,3),(3,4),(4,4),(4,5);
    BEGIN IMMEDIATE; UPDATE holds SET released=1 WHERE case_id IN (1,2); ROLLBACK;
    UPDATE holds SET released=1 WHERE case_id=1;`);
  const isHeld = id => Boolean(db.prepare('SELECT 1 FROM holds WHERE identity=? AND released=0').get(id));
  assert.deepEqual([1,2,3,4,5].map(isHeld),[false,true,true,true,true]);
  db.close();
});

test('V6 separate post-backup withdrawal and restrictive re-baseline', () => {
  const root = mkdtempSync(join(tmpdir(), 'c89a-policy-'));
  try {
    const db = new DatabaseSync(join(root, 'before.db'));
    const journal = new DatabaseSync(join(root, 'journal.db'));
    db.exec('CREATE TABLE app(generation INTEGER, active INTEGER); INSERT INTO app VALUES(1,1)');
    db.exec('VACUUM INTO ' + "'" + join(root,'restore.db').replaceAll("'", "''") + "'");
    db.exec('UPDATE app SET generation=2,active=0');
    assert.equal(db.prepare('SELECT active FROM app').get().active,0);
    journal.exec('CREATE TABLE event(generation INTEGER PRIMARY KEY,kind TEXT); INSERT INTO event VALUES(2,\'withdraw\')');
    const restored = new DatabaseSync(join(root, 'restore.db'));
    const positive = ({ knownPrivacy, complete, seal, fork = false, rebaseline = false }) =>
      knownPrivacy && complete && !fork && !rebaseline && seal === restored.prepare('SELECT generation FROM app').get().generation
      && Boolean(restored.prepare('SELECT active FROM app').get().active);
    assert.equal(positive({knownPrivacy:true,complete:false,seal:1}),false);
    assert.equal(positive({knownPrivacy:false,complete:true,seal:1}),false);
    assert.equal(positive({knownPrivacy:true,complete:true,seal:3}),false);
    assert.equal(positive({knownPrivacy:true,complete:true,seal:1,fork:true}),false);
    assert.equal(positive({knownPrivacy:true,complete:true,seal:1,rebaseline:true}),false);
    for (const event of journal.prepare('SELECT * FROM event ORDER BY generation').all()) {
      assert.equal(event.kind,'withdraw');
      restored.prepare('UPDATE app SET generation=?,active=0 WHERE generation=?').run(event.generation,event.generation-1);
    }
    assert.equal(positive({knownPrivacy:true,complete:true,seal:2}),false);
    restored.close();
    journal.close();
    db.close();
  } finally { rmSync(root,{recursive:true,force:true}); }
});

test('V11 synthetic roster projection observes material changes without gating ordinary writes', () => {
  const db = new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE worker(id INTEGER PRIMARY KEY, status TEXT, linked INTEGER, engagement TEXT, payroll INTEGER);
    CREATE TABLE material(worker INTEGER, kind TEXT, version INTEGER, PRIMARY KEY(worker,kind));
    INSERT INTO worker VALUES(1,'active',1,'employee',0);`);
  const projection = () => JSON.stringify([
    db.prepare('SELECT id,status,linked,engagement FROM worker ORDER BY id').all(),
    db.prepare('SELECT * FROM material ORDER BY worker,kind').all(),
  ]);
  let previous = projection();
  db.exec('UPDATE worker SET payroll=payroll+1');
  assert.equal(projection(), previous);
  for (const mutation of [
    "INSERT INTO worker VALUES(2,'active',NULL,'contractor',0)",
    "UPDATE worker SET status='archived' WHERE id=1",
    "UPDATE worker SET status='active', engagement='contractor' WHERE id=1",
    "UPDATE worker SET linked=NULL WHERE id=1",
    "INSERT INTO material VALUES(1,'c03_evidence',1)",
    "UPDATE material SET version=2 WHERE kind='c03_evidence'",
    "INSERT INTO material VALUES(1,'compliance_requirement',1)",
    "UPDATE material SET version=2 WHERE kind='compliance_requirement'",
    "INSERT INTO material VALUES(1,'worker_upload',1)",
    "DELETE FROM worker WHERE id=2",
  ]) {
    db.exec(mutation);
    const next = projection();
    assert.notEqual(next, previous);
    previous = next;
  }
  db.close();
});
