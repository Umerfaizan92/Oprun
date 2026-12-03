import test from 'node:test';
import assert from 'node:assert/strict';
import {createHash,randomUUID} from 'node:crypto';
import {mkdtempSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import Database from 'better-sqlite3';
import {createSyntheticIdentity} from './fixtures/be07-human-identity.mjs';

const hash = token => createHash('sha256').update(token).digest('hex');
function fixture(t) {
  const dir=mkdtempSync(join(tmpdir(),'be07-'));
  t.after(()=>rmSync(dir,{recursive:true,force:true}));
  const file=join(dir,'fixture.sqlite'), db=new Database(file);
  t.after(()=>db.close());
  const receipts=new Map(), clock={now:1_000_000};
  const app=createSyntheticIdentity(db,{proofFor:id=>receipts.get(id),clock:()=>clock.now});
  const add=db.prepare('INSERT INTO fixture_people(id,realm,tenant,kind,role,valid_until,credential) VALUES (?,?,?,?,?,?,?)');
  add.run('fixture-admin','platform','fixture-platform','human','administrator',9_000_000,'fixture-device');
  add.run('fixture-reviewer','platform','fixture-platform','human','approver',9_000_000,'fixture-device');
  add.run('fixture-other','subscriber','fixture-other-tenant','human','approver',9_000_000,'fixture-device');
  add.run('fixture-machine','platform','fixture-platform','machine','approver',9_000_000,'fixture-device');
  add.run('fixture-ai','platform','fixture-platform','ai','approver',9_000_000,'fixture-device');
  const create=(person,purpose,binding,overrides={})=>{
    const id='fixture-'+randomUUID();
    const {realm,tenant}=db.prepare('SELECT realm,tenant FROM fixture_people WHERE id=?').get(person) ||
      {realm:'platform',tenant:'fixture-platform'};
    receipts.set(id,{id,person,realm,tenant,purpose,binding,at:clock.now,credential:'fixture-device',
      method:'fixture_verified_uv',...overrides});
    return id;
  };
  const login=(person)=>app.login(person,create(person,'login','fixture-challenge'),'fixture-challenge');
  const request=(requester='fixture-admin')=>db.prepare("INSERT INTO fixture_requests VALUES ('fixture-request','platform','fixture-platform',?,'release-review',1,2000000)").run(requester);
  const command=()=>({request:'fixture-request',scope:'release-review',revision:1,key:randomUUID(),rationale:'Verified synthetic review'});
  const elevated=(token,c,overrides)=>create('fixture-reviewer','approve',
    JSON.stringify([hash(token),c.request,c.revision,c.scope,c.rationale,c.key]),overrides);
  return {app,db,file,clock,create,login,request,command,elevated};
}

test('individual enrolment requires fresh administrator authority and fixes employee role',t=>{
  const f=fixture(t), admin=f.login('fixture-admin'), reviewer=f.login('fixture-reviewer'), subject='fixture-new';
  assert.equal(f.app.invite(reviewer,subject,'anything'),null);
  const invite=f.app.invite(admin,subject,f.create('fixture-admin','invite',JSON.stringify([hash(admin),subject])));
  assert.ok(invite);
  const confirmed=f.create(subject,'enrol',hash(invite));
  assert.equal(f.app.enrol(invite,f.create(subject,'enrol',hash(invite),{method:'sms'})),false);
  assert.equal(f.app.enrol(invite,confirmed),true);
  assert.equal(f.app.enrol(invite,confirmed),false);
  const row=f.db.prepare('SELECT kind,role,tenant FROM fixture_people WHERE id=?').get(subject);
  assert.deepEqual(row,{kind:'human',role:'employee',tenant:'fixture-platform'});
  const employee=f.login(subject);
  assert.ok(employee);
  assert.equal(f.app.approve(employee,f.command(),'anything'),403);
  assert.equal(f.app.suspend(admin,subject,f.create('fixture-admin','suspend',JSON.stringify([hash(admin),subject]))),true);
  assert.equal(f.app.identity(employee),null);
  assert.equal(f.login(subject),null);
  assert.throws(()=>f.db.exec('DELETE FROM fixture_identity_history'),/immutable/);
});

test('login proof is bound, single-use and time-limited; recovery channels cannot elevate',t=>{
  const f=fixture(t), actor='fixture-admin';
  const verified=f.create(actor,'login','fixture-challenge');
  assert.equal(f.app.login(actor,verified,'fixture-other-challenge'),null);
  const token=f.app.login(actor,verified,'fixture-challenge');
  assert.ok(token);
  assert.equal(f.app.login(actor,verified,'fixture-challenge'),null);
  for(const method of ['email','sms','recovery-code','machine-token']) {
    assert.equal(f.app.login(actor,f.create(actor,'login','fixture-challenge',{method}),'fixture-challenge'),null);
  }
  const stale=f.create(actor,'login','fixture-challenge');
  f.clock.now+=300_001;
  assert.equal(f.app.login(actor,stale,'fixture-challenge'),null);
  assert.equal(f.app.identity(token),null);
});

test('approval binds realm, human identity, current revision and fresh ceremony',t=>{
  const f=fixture(t), reviewer=f.login('fixture-reviewer'), other=f.login('fixture-other'), c=f.command();
  f.request();
  for(const identity of ['fixture-ai','fixture-machine']) {
    assert.equal(f.login(identity),null);
  }
  assert.equal(f.app.approve(other,c,'anything'),403);
  assert.equal(f.app.approve(reviewer,{...c,revision:2},'anything'),409);
  assert.equal(f.app.approve(reviewer,c,f.elevated(reviewer,c,{method:'ai'})),403);
  assert.equal(f.app.approve(reviewer,c,f.elevated(reviewer,c,{at:f.clock.now-60_001})),403);
  assert.equal(f.app.approve(reviewer,c,f.elevated(reviewer,c,{credential:'fixture-replaced'})),403);
  const verified=f.elevated(reviewer,c);
  assert.equal(f.app.approve(reviewer,c,verified),200);
  assert.equal(f.app.approve(reviewer,c,verified),200);
  assert.equal(f.app.approve(reviewer,{...c,rationale:'Different'},verified),409);
  assert.deepEqual(f.db.prepare('SELECT actor,scope,revision FROM fixture_approvals').all(),
    [{actor:'fixture-reviewer',scope:'release-review',revision:1}]);
  assert.throws(()=>f.db.exec('INSERT OR REPLACE INTO fixture_approvals SELECT * FROM fixture_approvals'),/immutable/);
});

test('self approval and permission changes committed by another writer fail closed',t=>{
  const f=fixture(t), reviewer=f.login('fixture-reviewer'), c=f.command(), verified=f.elevated(reviewer,c);
  f.request('fixture-reviewer');
  assert.equal(f.app.approve(reviewer,c,verified),403);
  const writer=new Database(f.file);
  try {
    writer.exec("UPDATE fixture_requests SET requester='fixture-admin'; UPDATE fixture_people SET role='employee',generation=generation+1 WHERE id='fixture-reviewer'");
  } finally {writer.close();}
  assert.equal(f.app.approve(reviewer,c,verified),403);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM fixture_approvals').get().n,0);
});

test('single-use recovery code records referral without enrolling a credential or issuing a session',t=>{
  const f=fixture(t), subject='fixture-admin', token=f.login(subject);
  const verified=f.create(subject,'recovery_issue',hash(token));
  const code=f.app.issueRecoveryCode(token,verified);
  assert.ok(code);
  assert.equal(f.app.issueRecoveryCode(token,verified),null);
  assert.equal(f.app.referRecovery('fixture-reviewer',code),false);
  assert.equal(f.app.referRecovery(subject,code),true);
  assert.equal(f.app.referRecovery(subject,code),false);
  assert.equal(f.app.identity(code),null);
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM fixture_sessions').get().n,1);
  assert.equal(f.db.prepare('SELECT code_hash FROM fixture_recovery_codes').get().code_hash,hash(code));
  assert.equal(f.db.prepare("SELECT credential FROM fixture_people WHERE id=?").get(subject).credential,'fixture-device');
});
