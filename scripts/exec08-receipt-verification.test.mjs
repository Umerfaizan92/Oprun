import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

const recipientPath='/api/saas/billing/receipt-recipient';
const officerPath='/api/operator/billing/receipt-recipient-verification/';
const request={action:'request_verification'};
const proof={evidence_ref:'synthetic-independent-proof'};

test('sole owner requires a tenant-scoped independent officer and exact recipient confirmation', {timeout:120000}, async t => {
  const server=await startServer({JOBS_DISABLED:'1'});
  t.after(()=>server.stop());
  const owner=await seedOwner(server,{email:'sole-owner@example.test'});
  const foreign=await seedOwner(server,{email:'foreign-owner@example.test'});
  const db=new Database(server.dbPath);
  t.after(()=>db.close());
  const at=new Date().toISOString();
  const expires=new Date(Date.now()+3600000).toISOString();
  const expiry=Date.now()+3600000;

  function officer(email,org) {
    const id=randomUUID(), entitlement=randomUUID(), token=randomUUID();
    db.prepare(`INSERT INTO platform_users(id,email,name,password_hash,salt,totp_secret,role,grants_json,created_at)
      VALUES (?,?,?,'synthetic','synthetic','synthetic','custom','[]',?)`).run(id,email,'Verifier',at);
    db.prepare('INSERT INTO platform_sessions VALUES (?,?,?,?)')
      .run(createHash('sha256').update(token).digest('hex'),id,expires,at);
    if (org) db.prepare('INSERT INTO platform_receipt_verification_entitlements VALUES (?,?,?,1,?,?,?)')
      .run(entitlement,id,org,'synthetic-independent-issuer','synthetic-entitlement-proof',expiry);
    return {id,entitlement,headers:{'x-platform-session':token}};
  }
  const verifier=officer('officer@example.test',owner.org);
  const wrongTenant=officer('foreign-officer@example.test',foreign.org);
  const unentitled=officer('unentitled@example.test');
  const applicant=officer('sole-owner@example.test',owner.org);
  const write=(body,actor=owner)=>server.call('POST',recipientPath,{cookie:actor.cookie,body});
  const status=async()=> (await server.call('GET',recipientPath,{cookie:owner.cookie})).json;
  const approve=(id,actor=verifier)=>server.call('POST',officerPath+id+'/approve',{headers:actor.headers,body:proof});
  assert.equal((await write({action:'propose',recipient_id:owner.uid})).status,409);
  async function begin() {
    assert.equal((await write(request)).status,201);
    return (await status()).pending[0].id;
  }
  const confirm=id=>write({action:'confirm',id,confirm:true});
  const original=await begin();
  assert.equal((await confirm(original)).status,409);
  assert.equal((await approve(original,wrongTenant)).status,404);
  assert.equal((await approve(original,unentitled)).status,404);
  assert.equal((await approve(original,applicant)).status,404);
  assert.ok([401,403].includes((await approve(original,{headers:{'x-admin-key':server.adminKey}})).status));
  assert.equal((await server.call('GET',officerPath+original,{headers:verifier.headers})).json.request.address,'sole-owner@example.test');
  assert.ok([401,403].includes((await server.call('GET','/api/operator/platform/payment-custody',{headers:verifier.headers})).status));
  assert.equal((await approve(original)).status,201);
  assert.equal((await approve(original)).status,200);
  assert.equal((await status()).authorised,false);

  const change=db.prepare('UPDATE users SET email=? WHERE id=?');
  change.run('changed@example.test',owner.uid);
  change.run('sole-owner@example.test',owner.uid);
  assert.equal((await confirm(original)).status,404);
  assert.equal((await approve(original)).status,404);

  const demotion=await begin();
  const changeRole=db.prepare('UPDATE memberships SET role=? WHERE organisation_id=? AND user_id=?');
  changeRole.run('employee',owner.org,owner.uid);
  changeRole.run('owner',owner.org,owner.uid);
  assert.equal((await approve(demotion)).status,404);
  assert.equal((await confirm(demotion)).status,404);

  const priorSoleOwner=await begin();
  assert.equal((await approve(priorSoleOwner)).status,201);
  db.prepare("INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,'owner',?)")
    .run(owner.org,foreign.uid,at);
  assert.equal((await write(request)).status,409);
  db.prepare('DELETE FROM memberships WHERE organisation_id=? AND user_id=?').run(owner.org,foreign.uid);
  assert.equal((await confirm(priorSoleOwner)).status,404);

  const revoked=await begin();
  assert.equal((await approve(revoked)).status,201);
  db.prepare('INSERT INTO platform_receipt_verification_revocations VALUES (?,?,?)').run(verifier.entitlement,'synthetic-independent-issuer',at);
  assert.equal((await confirm(revoked)).status,404);
  const replacement=officer('replacement-officer@example.test',owner.org);
  const valid=await begin();
  assert.equal((await approve(valid,replacement)).status,201);
  assert.equal((await confirm(valid)).status,201);
  assert.equal((await status()).authorised,true);
  assert.equal((await confirm(valid)).status,404);
  assert.throws(()=>db.prepare('UPDATE platform_receipt_sole_owner_approvals SET evidence_ref=? WHERE proposal_id=?').run('edited',valid),/immutable/);
  assert.equal((await write({action:'revoke'})).status,200);
  assert.equal((await status()).authorised,false);
  const revisions=db.prepare('SELECT id FROM platform_receipt_address_revisions WHERE user_id=? ORDER BY id').all(owner.uid);
  assert.ok(revisions.length>=3);
  assert.throws(()=>db.prepare('DELETE FROM platform_receipt_address_revisions WHERE id=?').run(revisions[0].id),/immutable/);
});
