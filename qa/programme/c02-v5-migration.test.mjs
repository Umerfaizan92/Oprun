import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, mkdtempSync, rmSync, existsSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { createHash, randomUUID } from 'node:crypto';
import { executeC02Remedy } from '../../src/c02-remedy.js';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { installC02Schema, validateC02Startup, verifyC02Schema } from '../../src/c02-schema.js';

test('v5 snapshots the current v4 revision and rolls back an interrupted upgrade', async t => {
  const server=await startServer();
  t.after(()=>server.stop());
  const owner=await seedOwner(server);
  const db=new Database(server.dbPath);
  t.after(()=>db.close());
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  assert.equal(installC02Schema(db),5);
  // Recreate the exact v4 marker and remove only the added v5 objects on the disposable fixture.
  db.exec(`DROP TRIGGER c02_remedy_revision_insert; DROP TRIGGER c02_remedy_revision_update;
    DROP TRIGGER c02_remedy_revision_delete; DROP TABLE c02_remedy_revisions; DROP TABLE c02_schema;`);
  db.exec(readFileSync(new URL('../../src/c02-work-orders-v4.sql',import.meta.url),'utf8').split('\n')[0]);
  db.exec("INSERT INTO c02_schema VALUES('c02',4,'original-install')");
  db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES('customer',?,'Fixture','then','then')").run(owner.org);
  db.prepare("INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,created_by,created_at,updated_at) VALUES('quote',?,'quote','customer','Fixture',?,'then','then')").run(owner.org,owner.uid);
  db.prepare("INSERT INTO c02_orders(organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES(?,'order','quote','customer','draft','then','then')").run(owner.org);
  db.prepare(`INSERT INTO c02_remedy_cases(organisation_id,id,order_id,reported_defect,requested_outcome,private_notes,state,safety_concern,created_by,created_at,updated_at,revision)
    VALUES(?,'case','order','Defect','Outcome','Private','reviewing',0,?,'then','later',4)`).run(owner.org,owner.uid);
  assert.throws(()=>installC02Schema(db, stage=>{if(stage==='v5-snapshots')throw Error('injected migration failure');}),/injected/);
  assert.equal(db.prepare('SELECT version FROM c02_schema').pluck().get(),4);
  assert.equal(db.prepare("SELECT name FROM sqlite_schema WHERE name='c02_remedy_revisions'").get(),undefined);
  assert.equal(installC02Schema(db),5);
  assert.equal(verifyC02Schema(db),5);
  assert.equal(db.prepare('SELECT installed_at FROM c02_schema').pluck().get(),'original-install');
  const response=await server.call('GET','/api/saas/stock/remedy-cases/case',{cookie:owner.cookie});
  assert.equal(response.status,200);
  assert.equal(response.json.earlier_history_unavailable,true);
  assert.equal(response.json.history.length,1);
  assert.equal(response.json.history[0].revision,4);
  assert.equal(response.json.history[0].source,'migration');
  assert.equal(response.json.history[0].private_notes,'Private');
  assert.equal(response.json.case.updated_at,undefined);
  assert.equal(db.prepare("SELECT updated_at FROM c02_remedy_cases WHERE id='case'").pluck().get(),'later');
  assert.throws(()=>validateC02Startup(db),/writer cutover/);
  const scope={organisationId:owner.org,actorId:owner.uid,key:randomUUID()};
  const review={action:'review',caseId:'case',expectedRevision:4,defect:'Revised',requestedOutcome:'Outcome',privateNotes:'Private after migration'};
  const first=executeC02Remedy(db,scope,review,()=>true);
  assert.equal(first.status,200);
  const bin=process.env.LITESTREAM_BIN;
  assert.ok(bin,'LITESTREAM_BIN must point at the isolated test binary');
  assert.equal(createHash('sha256').update(readFileSync(bin)).digest('hex'),'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb');
  const folder=mkdtempSync(join(tmpdir(),'c69-history-'));
  t.after(()=>rmSync(folder,{recursive:true,force:true}));
  const replica=join(folder,'replica'), target=join(folder,'restored.sqlite'), config=join(folder,'litestream.yml');
  db.pragma('wal_checkpoint(TRUNCATE)');
  writeFileSync(config,`dbs:\n  - path: ${JSON.stringify(server.dbPath)}\n    replicas:\n      - type: file\n        path: ${JSON.stringify(replica)}\n        sync-interval: 1s\n`);
  const replication=spawn(bin,['replicate','-config',config],{stdio:'ignore'});
  const exit=once(replication,'exit');
  try {
    for (let i=0;i<60 && !existsSync(target);i++) {
      await sleep(250);
      spawnSync(bin,['restore','-if-replica-exists','-o',target,'file://'+replica]);
    }
    assert.ok(existsSync(target),'Litestream restore materialized the database');
  } finally {
    replication.kill('SIGTERM');
    await exit;
  }
  const restored=new Database(target);
  try {
    restored.pragma('foreign_keys=ON');
    restored.pragma('recursive_triggers=ON');
    assert.equal(verifyC02Schema(restored),5);
    assert.deepEqual(executeC02Remedy(restored,scope,review,()=>true),first);
    assert.deepEqual(restored.prepare('SELECT revision FROM c02_remedy_revisions ORDER BY revision').pluck().all(),[4,5]);
  } finally { restored.close(); }
});
