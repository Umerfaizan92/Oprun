// Claude-owned version 7 successor of c02-v6-migration.test.mjs (Checkpoint 075). The historical file is unchanged and runs on its
// pinned version 6 executable. This copy changes only the version 6 literals asserted by installC02Schema,
// verifyC02Schema and the c02_schema marker to 7; every other line is byte-identical. Requires central approval (F5).
import assert from 'node:assert/strict';
import test from 'node:test';
import { randomUUID } from 'node:crypto';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import Database from 'better-sqlite3';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { startServer } from '../../scripts/test-server.mjs';
import { installC02Schema, verifyC02Schema, validateC02Startup } from '../../src/c02-schema.js';
import { executeC02Remedy } from '../../src/c02-remedy.js';
import { quoteLocalDate } from '../../src/quote-acceptance.js';

test('v6 atomic upgrade retains remedy text history and the exact v5 receipt', async t => {
  const historical = process.env.OPRUN_C02_V5_TREE;
  assert.ok(historical, 'OPRUN_C02_V5_TREE must point to the pinned historical executable');
  const v5 = await import(pathToFileURL(resolve(historical,'src/c02-schema.js')));
  const server = await startServer();
  t.after(() => server.stop());
  const owner = await seedOwner(server);
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  assert.equal(v5.installC02Schema(db),5);
  const {org,uid}=owner;
  db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES('customer',?,'Fixture','then','then')").run(org);
  db.prepare("INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,created_by,created_at,updated_at) VALUES('quote',?,'quote','customer','Fixture',?,'then','then')").run(org,uid);
  db.prepare("INSERT INTO c02_orders(organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES(?,'order','quote','customer','draft','then','then')").run(org);
  const scope = {organisationId:org,actorId:uid,key:randomUUID()};
  const body = {action:'create',orderId:'order',lineId:null,defect:'Defect',requestedOutcome:'Outcome',privateNotes:'Private',safetyConcern:false};
  const original = executeC02Remedy(db,scope,body,()=>true);
  assert.equal(original.status,201);
  const snapshot=()=>Object.fromEntries(['c02_schema','c02_commands','c02_remedy_cases','c02_remedy_revisions'].map(name=>[name,db.prepare('SELECT * FROM '+name).all()]));
  const before=snapshot();
  for (const at of ['v6-rebuild','v6-copied','v6-verified']) {
    assert.throws(()=>installC02Schema(db, stage=>{if(stage===at) throw Error('interrupted');}),/interrupted/);
    assert.deepEqual(snapshot(),before);
    assert.equal(v5.verifyC02Schema(db),5);
  }
  assert.equal(installC02Schema(db),7);
  assert.equal(installC02Schema(db),7);
  assert.equal(verifyC02Schema(db),7);
  const after=snapshot();
  assert.deepEqual(after.c02_schema,[{...before.c02_schema[0],version:7}]);
  for (const name of ['c02_commands','c02_remedy_cases','c02_remedy_revisions']) assert.deepEqual(after[name],before[name]);
  assert.deepEqual(executeC02Remedy(db,scope,body,()=>true),original);
  assert.throws(()=>db.prepare("UPDATE c02_remedy_cases SET private_notes='lost',revision=revision+1 WHERE id=?").run(original.body.case_id),/FOREIGN KEY/);
  assert.throws(()=>db.prepare('INSERT OR REPLACE INTO c02_remedy_cases SELECT * FROM c02_remedy_cases WHERE id=?').run(original.body.case_id),/cannot be replaced/);
  assert.equal(executeC02Remedy(db,{...scope,key:randomUUID()},
    {action:'escalate',caseId:original.body.case_id,expectedRevision:1},()=>true).status,200);
  assert.equal(db.prepare('SELECT COUNT(*) FROM c02_remedy_revisions').pluck().get(),1);
  assert.throws(()=>validateC02Startup(db),/writer cutover/);
});

test('organisation quote date follows local midnight and daylight saving with explicit UTC fallback',()=>{
  const database = timezone => ({prepare:()=>({get:()=>({timezone})})});
  const date=(tz,at)=>quoteLocalDate(database(tz),'org',Date.parse(at));
  assert.equal(date('Australia/Sydney','2026-04-04T12:59:59Z'),'2026-04-04');
  assert.equal(date('Australia/Sydney','2026-04-04T13:00:00Z'),'2026-04-05');
  assert.equal(date('Australia/Sydney','2026-04-05T13:59:59Z'),'2026-04-05');
  assert.equal(date('Australia/Sydney','2026-04-05T14:00:00Z'),'2026-04-06');
  assert.equal(date('America/Los_Angeles','2026-11-30T07:59:59Z'),'2026-11-29');
  assert.equal(date('America/Los_Angeles','2026-11-30T08:00:00Z'),'2026-11-30');
  assert.equal(date('unconfigured','2026-11-30T00:00:00Z'),'2026-11-30');
});

test('test-server startup rejects an occupied healthy port', async t => {
  const other = await startServer();
  t.after(()=>other.stop());
  await assert.rejects(startServer({PORT:new URL(other.base).port}),/server exited|server not healthy/);
  assert.equal((await fetch(other.base+'/healthz')).ok,true);
});
