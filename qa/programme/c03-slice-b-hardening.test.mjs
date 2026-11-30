import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { existsSync, mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createDb, verifyAuditChain } from '../../src/db.js';
import { initialiseWorkspaceConfigurationSchema } from '../../src/workspace-configuration-schema.js';
import { createC03ReviewService } from '../../src/c03-review.js';
import { createC03EvidenceService } from '../../src/c03-evidence.js';
import { installC03AuthoritySchema, installC03ReviewSchema, validateC03Startup, verifyC03Schema } from '../../src/c03-schema.js';

const exec = promisify(execFile);
function fixture(t, file = ':memory:', install = installC03AuthoritySchema) {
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
  const config = {packs:[{key:'pack'}],activities:[{key:'test-pack',pack_key:'pack',operating_context:{version:1,declaration:{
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
  return {db,owner,reviewerIdentity,worker,payload,config,evidence:result.body,service:createC03ReviewService(db,()=>true)};
}

const target = (grant,evidence) => ({
  grantId:grant.body.grantId, grantRevision:1, evidenceId:evidence.evidence_id, evidenceRevision:1,
});
const inspect = (f,request) => f.service.inspect(f.reviewerIdentity,{...request,conflict:'none_declared'});
const issue = f => {
  const grant=f.service.execute(f.owner,randomUUID(),f.payload);
  assert.equal(grant.status,201,JSON.stringify(grant));
  return grant;
};

test('SB-1 and SB-2: authority transitions and reversals permanently invalidate only bound grants', t => {
  const f=fixture(t);
  const {db,owner,reviewerIdentity,evidence}=f;
  const org=owner.organisationId;
  const updateRole=db.prepare('UPDATE memberships SET role=? WHERE organisation_id=? AND user_id=?');
  const updateStatus=db.prepare('UPDATE memberships SET status=? WHERE organisation_id=? AND user_id=?');
  const setUser=db.prepare('UPDATE users SET status=? WHERE id=?');
  for (const [actor,role] of [[reviewerIdentity.actorId,'manager'],[owner.actorId,'owner']]) {
    for (const transition of [
      () => {updateRole.run(role==='owner'?'admin':'owner',org,actor);updateRole.run(role,org,actor);},
      () => {updateRole.run(role==='owner'?'manager':'admin',org,actor);updateRole.run(role,org,actor);},
      () => {updateStatus.run('suspended',org,actor);updateStatus.run('active',org,actor);},
      () => {setUser.run('inactive',actor);setUser.run('active',actor);},
      () => {
        const row=db.prepare('SELECT * FROM memberships WHERE organisation_id=? AND user_id=?').get(org,actor);
        db.prepare('DELETE FROM memberships WHERE organisation_id=? AND user_id=?').run(org,actor);
        db.prepare('INSERT INTO memberships (organisation_id,user_id,role,status,created_at) VALUES (?,?,?,?,?)')
          .run(org,actor,row.role,row.status,row.created_at);
      },
      () => db.prepare('INSERT OR REPLACE INTO memberships SELECT * FROM memberships WHERE organisation_id=? AND user_id=?')
        .run(org,actor),
    ]) {
      const request=target(issue(f),evidence);
      assert.equal(inspect(f,request).status,200);
      db.transaction(transition).immediate();
      assert.equal(inspect(f,request).status,404);
      assert.equal(f.service.recuse(reviewerIdentity,randomUUID(),{...request,reason:'other_conflict'}).status,404);
    }
  }
  assert.equal(inspect(f,target(issue(f),evidence)).status,200);
  assert.equal(db.prepare("SELECT count(*) FROM c03_grant_authority_events WHERE event='invalidated'").pluck().get(),12);
  assert.equal(verifyAuditChain(db,org).ok,true);
});

function snapshot(f,revision,config,restoredFrom=null) {
  f.db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at,restored_from)
    VALUES (?,?,1,?,'{}','synthetic',?,?,?)`).run(f.owner.organisationId,revision,JSON.stringify(config),
    f.owner.actorId,new Date().toISOString(),restoredFrom);
}

test('SB-5: substantive continuity ignores label edits but detects removed and reused location scope', t => {
  const f=fixture(t);
  const request=target(issue(f),f.evidence);
  assert.equal(inspect(f,request).body.scopeStatus,'current_scope');
  const renamed=structuredClone(f.config);
  renamed.activities[0].label='New descriptive label';
  snapshot(f,2,renamed);
  assert.equal(inspect(f,request).body.scopeStatus,'current_scope');
  const removed=structuredClone(renamed);
  removed.activities[0].operating_context.declaration.locations=[];
  snapshot(f,3,removed);
  assert.equal(inspect(f,request).body.scopeStatus,'removed_scope');
  snapshot(f,4,renamed,2);
  const result=inspect(f,request);
  assert.equal(result.body.scopeStatus,'historical_or_changed');
  assert.equal(result.body.config_revision,1);
  assert.equal(result.body.reviewAvailability,'source_applicability_required');
  const unknown=structuredClone(renamed);
  Object.assign(unknown.activities[0].operating_context.declaration.locations[0], {mode:'unknown'});
  snapshot(f,5,unknown);
  assert.equal(inspect(f,request).body.scopeStatus,'unresolved_applicability');
});

test('SB-3 and SB-6: immutable subject conflicts outlive reassessment and constrain regrant', t => {
  for (const reason of ['representative_interest','other_conflict','revoked_conflict','revoked_by_owner']) {
    const f=fixture(t);
    const grant=issue(f), request=target(grant,f.evidence);
    const revoke={action:'revoke',grantId:request.grantId,expectedRevision:1,
      reason:reason.startsWith('revoked_')?reason:'revoked_by_owner'};
    if (!reason.startsWith('revoked_')) {
      const recusal={...request,reason}, key=randomUUID();
      assert.equal(f.service.recuse(f.reviewerIdentity,key,recusal).status,201);
      assert.equal(f.service.recuse(f.reviewerIdentity,key,recusal).status,201);
      const reassessed=createC03EvidenceService(f.db).execute(f.owner,randomUUID(),{
        action:'create',subject:{kind:'worker',workerId:f.worker},category:'licence',configRevision:1,
        activityKey:'test-pack',locationCode:'Depot',metadata:{status:'submitted',method:'owner_declaration',sourceRef:'subscriber_statement'},
      },()=>true);
      assert.equal(reassessed.status,201);
      assert.equal(inspect(f,target(grant,reassessed.body)).status,404);
    }
    assert.equal(f.service.execute(f.owner,randomUUID(),revoke).status,200);
    const replacement={...f.payload,category:'professional_registration',subdivision:'NSW'};
    assert.equal(f.service.execute(f.owner,randomUUID(),replacement).status,reason==='revoked_by_owner'?201:409);
  }
});

test('v2 to v3 migration is atomic, preserves history and permits only freshly bound authority after restore',async t=>{
  const folder=mkdtempSync(join(tmpdir(),'c03-authority-'));
  const f=fixture(t,join(folder,'live.sqlite'),installC03ReviewSchema);
  const {db,owner,payload}=f;
  const v2=await import(process.env.OPRUN_CP080_REVIEW_MODULE);
  const key=randomUUID(), historic=v2.createC03ReviewService(db,()=>true).execute(owner,key,payload);
  assert.equal(historic.status,201);
  const before=db.prepare('SELECT * FROM c03_review_grants').all();
  for (const stage of ['before-create','created','before-verify']) {
    assert.throws(()=>installC03AuthoritySchema(db,point=>{if(point===stage) throw new Error('synthetic rollback');}),/synthetic rollback/);
    assert.equal(verifyC03Schema(db),2);
  }
  assert.equal(installC03AuthoritySchema(db),3);
  assert.deepEqual(db.prepare('SELECT * FROM c03_review_grants').all(),before);
  assert.equal(inspect(f,target(historic,f.evidence)).status,404);
  assert.deepEqual(f.service.execute(owner,key,payload),historic);
  const fresh=issue(f);
  const file=join(folder,'restored.sqlite');
  await db.backup(file);
  const restored=createDb(file);
  t.after(()=>restored.close());
  const service=createC03ReviewService(restored,()=>true);
  assert.equal(inspect({...f,service},target(historic,f.evidence)).status,404);
  assert.equal(inspect({...f,service},target(fresh,f.evidence)).status,200);
  assert.throws(()=>validateC03Startup(restored),/populated data/);
});

test('independent writer commits role reversal before inspection can use the grant',async t=>{
  const file=join(mkdtempSync(join(tmpdir(),'c03-authority-race-')),'live.sqlite');
  const f=fixture(t,file);
  const request=target(issue(f),f.evidence);
  const module=new URL('../../src/db.js',import.meta.url).href;
  const actor=f.reviewerIdentity.actorId;
  const ready=join(f.db.name,'..','writer-ready');
  const child=exec(process.execPath,['--input-type=module','-e',`
    import { writeFileSync } from 'node:fs';
    import { createDb } from ${JSON.stringify(module)};
    const db=createDb(process.argv[1]);
    const update=db.prepare('UPDATE memberships SET role=? WHERE organisation_id=? AND user_id=?');
    db.transaction(()=>{
      update.run('admin',process.argv[2],process.argv[3]);
      writeFileSync(process.argv[4],'locked');
      Atomics.wait(new Int32Array(new SharedArrayBuffer(4)),0,0,300);
      update.run('manager',process.argv[2],process.argv[3]);
    }).immediate();
    db.close();
  `,file,f.owner.organisationId,actor,ready]);
  const deadline=Date.now()+3000;
  while (!existsSync(ready) && Date.now()<deadline) await new Promise(resolve=>setTimeout(resolve,10));
  assert.ok(existsSync(ready),'independent transaction acquired its write lock');
  assert.equal(inspect(f,request).status,404);
  assert.equal((await child).stderr,'');
});

test('an unrelated grantor remains valid and private receipts cannot cross actors or tenants', t=>{
  const f=fixture(t);
  const {db,owner,payload,service}=f;
  const alternative={...owner,actorId:randomUUID()}, at=new Date().toISOString();
  const addUser=db.prepare(`INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at)
    VALUES (?,?,?,?,?,?,?)`);
  const addMembership=db.prepare('INSERT INTO memberships (organisation_id,user_id,role,status,created_at) VALUES (?,?,?,?,?)');
  addUser.run(alternative.actorId,alternative.actorId+'@example.test','Synthetic owner','unused','unused',at,at);
  addMembership.run(owner.organisationId,alternative.actorId,'owner','active',at);
  const key=randomUUID(), original=service.execute(owner,key,payload);
  assert.equal(original.status,201);
  assert.equal(service.execute(alternative,key,payload).status,409);
  const parallel=service.execute(alternative,randomUUID(),{...payload,category:'business_identity'});
  assert.equal(parallel.status,201);
  const foreign={...owner,organisationId:randomUUID()};
  db.prepare('INSERT INTO organisations (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)')
    .run(foreign.organisationId,'Other synthetic workspace',foreign.organisationId,at,at);
  addMembership.run(foreign.organisationId,owner.actorId,'owner','active',at);
  assert.equal(service.execute(foreign,key,payload).status,404);
  db.prepare("UPDATE memberships SET role='manager' WHERE organisation_id=? AND user_id=?")
    .run(owner.organisationId,owner.actorId);
  assert.equal(service.execute(owner,key,payload).status,404);
  assert.ok(db.prepare('SELECT 1 FROM c03_current_grant_authority WHERE grant_id=?').get(parallel.body.grantId));
  assert.equal(inspect(f,target(original,f.evidence)).status,404);
});
