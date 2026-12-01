import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';
import { mkdtempSync,rmSync } from 'node:fs';
import { join } from 'node:path';
import { createHash } from 'node:crypto';

test('roster-scoped revision and staged publication refuse stale and incomplete snapshots',()=>{
 const root=mkdtempSync(join(process.env.C93_ROOT??'/dev/shm','c93-fence-'));
 try{
  const path=join(root,'test.db'), db=new DatabaseSync(path);
  db.exec(`PRAGMA journal_mode=WAL;
    CREATE TABLE roster(id INTEGER PRIMARY KEY,revision INTEGER, scheduling INTEGER);
    INSERT INTO roster VALUES(1,10,0),(2,20,0);
    CREATE TABLE clock(revision INTEGER); INSERT INTO clock VALUES(0);
    CREATE TRIGGER material_update AFTER UPDATE ON roster WHEN old.revision IS NOT new.revision OR old.id IS NOT new.id
      BEGIN UPDATE clock SET revision=revision+1; END;
    CREATE TABLE unrelated(id INTEGER); INSERT INTO unrelated VALUES(1);
    CREATE TABLE candidate(capture INTEGER,id INTEGER,revision INTEGER,PRIMARY KEY(capture,id));
    CREATE TABLE published(capture INTEGER PRIMARY KEY);
    CREATE VIEW visible AS SELECT c.* FROM candidate c JOIN published p USING(capture);`);
  const fingerprint=()=>createHash('sha256').update(db.prepare("SELECT sql FROM sqlite_schema WHERE name='material_update'").get()?.sql??'').digest('hex');
  const trustedFingerprint=fingerprint();
  const writer=new DatabaseSync(path);
  const revision=()=>db.prepare('SELECT revision FROM clock').get().revision;
  const publish=(id,pinned)=>{
    db.exec('BEGIN IMMEDIATE');
    try{
      assert.equal(fingerprint(),trustedFingerprint,'instrumentation drift');
      assert.equal(revision(),pinned,'stale roster');
      const count=db.prepare('SELECT count(*) n FROM candidate WHERE capture=?').get(id).n;
      assert.equal(count,2,'incomplete roster');
      db.prepare('INSERT INTO published VALUES(?)').run(id);
      db.exec('COMMIT');
    }catch(error){db.exec('ROLLBACK');throw error;}
  };
  writer.exec('UPDATE unrelated SET id=2; UPDATE roster SET scheduling=1 WHERE id=1');
  assert.equal(revision(),0);
  db.exec('INSERT INTO candidate VALUES(1,1,10)');
  assert.equal(writer.prepare('SELECT count(*) n FROM visible').get().n,0);
  assert.throws(()=>publish(1,0),/incomplete roster/);
  writer.exec('UPDATE roster SET revision=11 WHERE id=1');
  db.exec('INSERT INTO candidate VALUES(1,2,20)');
  assert.throws(()=>publish(1,0),/stale roster/);
  db.exec('INSERT INTO candidate SELECT 2,id,revision FROM roster');
  publish(2,1);
  assert.equal(writer.prepare('SELECT count(*) n FROM visible').get().n,2);
  writer.exec(`DROP TRIGGER material_update; CREATE TRIGGER material_update AFTER UPDATE ON roster BEGIN SELECT 1; END;
    UPDATE roster SET revision=12 WHERE id=1`);
  assert.equal(writer.prepare('SELECT revision FROM roster WHERE id=1').get().revision,12);
  assert.throws(()=>publish(3,1),/instrumentation drift/);
  writer.close();db.close();
 }finally{rmSync(root,{recursive:true,force:true});}
});
