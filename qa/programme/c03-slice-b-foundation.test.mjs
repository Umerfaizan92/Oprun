import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createDb, verifyAuditChain } from '../../src/db.js';
import { initialiseWorkspaceConfigurationSchema } from '../../src/workspace-configuration-schema.js';
import { createC03ReviewService } from '../../src/c03-review.js';
import { createC03EvidenceService } from '../../src/c03-evidence.js';
import { installC03ReviewSchema, installC03Schema, validateC03Startup, verifyC03Schema } from '../../src/c03-schema.js';

const exec = promisify(execFile);
function fixture(t, file = ':memory:', install = installC03ReviewSchema) {
  const db = createDb(file);
  t.after(() => db.close());
  db.exec('ALTER TABLE organisations ADD COLUMN modules_json TEXT; ALTER TABLE onboarding_profiles ADD COLUMN pipeline_stages_json TEXT');
  initialiseWorkspaceConfigurationSchema(db);
  install(db);
  const org=randomUUID(), worker=randomUUID(), actor=randomUUID(), reviewer=randomUUID();
  const at = new Date().toISOString();
  db.prepare('INSERT INTO organisations (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(org,'Synthetic workspace',org,at,at);
  for (const [uid,role] of [[actor,'owner'],[reviewer,'manager']]) {
    db.prepare(`INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at)
      VALUES (?,?,?,?,?,?,?)`).run(uid,uid+'@example.test','Synthetic user','unused','unused',at,at);
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,status,created_at) VALUES (?,?,?,?,?)')
      .run(org,uid,role,'active',at);
  }
  db.prepare(`INSERT INTO workers (id,organisation_id,full_name,employment_type,status,created_at,updated_at)
    VALUES (?,?,?,'contractor','active',?,?)`).run(worker,org,'Synthetic worker',at,at);
  const owner = {organisationId:org,actorId:actor};
  const reviewerIdentity = {organisationId:org,actorId:reviewer};
  const config = {activities:[{key:'test-pack',operating_context:{version:1,declaration:{
    role:'primary',model:'services',payer:'customer',scope:'evidence',
    locations:[{code:'Depot',mode:'premises',state:'reported',country:'AU',region:'WA'}],
  },readiness:'evidence_required',review:'owner_reviewed',authorisation:'unverified'}}]};
  db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at)
    VALUES (?,1,1,?,'{}','synthetic',?,?)`).run(org,JSON.stringify(config),actor,at);
  const result = createC03EvidenceService(db).execute(owner,randomUUID(),{
    action:'create',subject:{kind:'worker',workerId:worker},category:'licence',configRevision:1,
    activityKey:'test-pack',locationCode:'Depot',metadata:{status:'submitted',method:'owner_declaration',
      sourceRef:'subscriber_statement',issuer:'Synthetic Board',maskedReference:'****X1'},
  },()=>true);
  assert.equal(result.status,201,JSON.stringify(result.body));
  const payload = {action:'grant',reviewerId:reviewer,workerId:worker,category:'licence',
    country:'AU',subdivision:'WA',effectiveAt:new Date(Date.now()-10000).toISOString(),
    expiresAt:new Date(Date.now()+3600000).toISOString()};
  return {db,owner,reviewerIdentity,worker,payload,evidence:result.body,service:createC03ReviewService(db,()=>true)};
}

test('CP079 private grant scope, replay, recusal and immediate revocation', t => {
  const {db,owner,reviewerIdentity,worker,payload,evidence,service} = fixture(t);
  const key = randomUUID(), first = service.execute(owner,key,payload);
  assert.equal(first.status,201);
  assert.deepEqual(service.execute(owner,key,payload),first);
  assert.equal(service.execute(owner,key,{...payload,category:'business_identity'}).status,409);
  assert.equal(service.execute(owner,randomUUID(),payload).status,409);
  assert.equal(service.execute(reviewerIdentity,key,payload).status,404);
  assert.equal(service.execute(owner,randomUUID(),{...payload,workerId:randomUUID()}).status,404);
  assert.equal(service.execute(owner,randomUUID(),{...payload,source:'https://example.test'}).status,400);
  const grantId=first.body.grantId;
  const request={grantId,grantRevision:1,evidenceId:evidence.evidence_id,evidenceRevision:1};
  assert.equal(service.inspect(reviewerIdentity,request).status,404);
  const reviewed=service.inspect(reviewerIdentity,{...request,conflict:'none_declared'});
  assert.equal(reviewed.status,200);
  assert.equal(reviewed.body.reviewAvailability,'source_applicability_required');
  assert.equal(reviewed.body.masked_reference,undefined);
  db.prepare('UPDATE workers SET user_id=? WHERE id=?').run(reviewerIdentity.actorId,worker);
  assert.equal(service.inspect(reviewerIdentity,{...request,conflict:'none_declared'}).status,404);
  db.prepare('UPDATE workers SET user_id=NULL WHERE id=?').run(worker);
  const recusal={...request,reason:'representative_interest'}, recusalKey=randomUUID();
  assert.equal(service.recuse(reviewerIdentity,recusalKey,recusal).status,201);
  assert.equal(service.recuse(reviewerIdentity,recusalKey,recusal).status,201);
  assert.equal(service.inspect(reviewerIdentity,{...request,conflict:'none_declared'}).status,404);
  const shorten={action:'shorten',grantId,expectedRevision:1,expiresAt:new Date(Date.now()+1800000).toISOString()};
  assert.equal(service.execute(owner,randomUUID(),shorten).status,200);
  assert.equal(service.execute(owner,randomUUID(),shorten).status,409);
  const revoke={action:'revoke',grantId,expectedRevision:2,reason:'revoked_by_owner'};
  assert.equal(service.execute(owner,randomUUID(),revoke).status,200);
  assert.equal(service.recuse(reviewerIdentity,recusalKey,recusal).status,404);
  assert.deepEqual(service.execute(owner,key,payload),first);
  db.prepare("UPDATE memberships SET status='suspended' WHERE user_id=?").run(owner.actorId);
  assert.equal(service.execute(owner,key,payload).status,404);
  assert.throws(()=>db.exec('DELETE FROM c03_review_grants'),/immutable/);
  assert.throws(()=>db.exec('INSERT OR REPLACE INTO c03_review_commands SELECT * FROM c03_review_commands'),/immutable|receipt/);
  assert.throws(()=>validateC03Startup(db),/populated data/);
  assert.equal(verifyAuditChain(db,owner.organisationId).ok,true);
});

test('CP079 explicit migration rollback, Slice A preservation, drift and restored replay', async t => {
  const folder=mkdtempSync(join(tmpdir(),'c03-review-synthetic-'));
  const {db,owner,payload,service}=fixture(t,join(folder,'source.sqlite'),installC03Schema);
  const predecessor=db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c03_*' ORDER BY name").all();
  const before=db.prepare('SELECT * FROM c03_commands').all();
  const timestamp=db.prepare('SELECT installed_at FROM c03_schema').pluck().get();
  for (const stage of ['before-create','created','before-verify']) {
    assert.throws(()=>installC03ReviewSchema(db,step=>{if (step===stage) throw new Error('injected');}),/injected/);
    assert.equal(verifyC03Schema(db),1);
    assert.deepEqual(db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c03_*' ORDER BY name").all(),predecessor);
  }
  assert.equal(installC03ReviewSchema(db),2);
  assert.equal(db.prepare('SELECT installed_at FROM c03_schema').pluck().get(),timestamp);
  assert.deepEqual(db.prepare('SELECT * FROM c03_commands').all(),before);
  assert.throws(()=>installC03Schema(db),/refuses version 2/);
  const key=randomUUID(), result=service.execute(owner,key,payload);
  assert.equal(result.status,201);
  const copy=join(folder,'copy.sqlite');
  await db.backup(copy);
  const restored=createDb(copy);
  t.after(()=>restored.close());
  assert.deepEqual(createC03ReviewService(restored,()=>true).execute(owner,key,payload),result);
  assert.equal(restored.prepare('SELECT count(*) FROM c03_review_grant_revisions').pluck().get(),1);
  assert.throws(()=>validateC03Startup(restored),/populated data/);
  restored.exec('DROP TRIGGER c03_review_grants_no_update');
  assert.throws(()=>verifyC03Schema(restored),/drift/);
});

test('CP079 independent processes contend for one overlapping grant', async t => {
  const file=join(mkdtempSync(join(tmpdir(),'c03-review-contention-')),'source.sqlite');
  const {db,owner,payload}=fixture(t,file);
  const dbModule=new URL('../../src/db.js',import.meta.url).href;
  const reviewModule=new URL('../../src/c03-review.js',import.meta.url).href;
  const run=key=>exec(process.execPath,['--input-type=module','-e',`
    import { createDb } from ${JSON.stringify(dbModule)};
    import { createC03ReviewService } from ${JSON.stringify(reviewModule)};
    const db=createDb(process.argv[1]);
    console.log(createC03ReviewService(db,()=>true)
      .execute(JSON.parse(process.argv[2]),process.argv[3],JSON.parse(process.argv[4])).status);
    db.close();
  `,file,JSON.stringify(owner),key,JSON.stringify(payload)]);
  assert.deepEqual((await Promise.all([run(randomUUID()),run(randomUUID())]))
    .map(result=>Number(result.stdout.trim())).sort(),[201,409]);
  assert.equal(db.prepare('SELECT count(*) FROM c03_review_grants').pluck().get(),1);
});
