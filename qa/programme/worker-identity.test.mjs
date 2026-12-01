import test from 'node:test';
import assert from 'node:assert/strict';
import {spawnSync} from 'node:child_process';
import {createDb,verifyAuditChain} from '../../src/db.js';
import {installWorkerIdentityTestSchema,verifyWorkerIdentitySchema,workerIdentityTestWriter,openWorkerIdentityScratch} from '../../src/worker-identity-schema.js';
import {createWorkerIdentityService} from '../../src/worker-identity.js';

function fixture(existing) {
 const db=existing??createDb(':memory:');
 if(!existing)installWorkerIdentityTestSchema(db,{isolatedTest:true});
 db.exec(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES('t','t','t','now','now'),('other','other','other','now','now');
 INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at)
 SELECT value,value||'@example.test',value,'synthetic','synthetic','now','now' FROM json_each('["owner","reviewer","requester"]');
 INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES
 ('t','owner','owner','now'),('t','reviewer','manager','now'),('t','requester','member','now'),
 ('other','reviewer','manager','now');
 INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at)
 SELECT id,id,id,'2099-01-01T00:00:00.000Z','now','now' FROM users;
 INSERT INTO workers(id,organisation_id,user_id,full_name,created_at,updated_at)
 VALUES('subject','t','requester','synthetic','now','now'),('foreign','other',NULL,'synthetic','now','now');`);
 let actor='owner',tenant='t',ready=true;
 const service=createWorkerIdentityService(db,{enabled:true,authenticatedContext:()=>({session_id:actor,user_id:actor,organisation_id:tenant}),
  readiness:()=>({writerCoverage:ready,privacy:true,recovery:true})});
 return {db,service,actor:value=>{actor=value},tenant:value=>{tenant=value},ready:value=>{ready=value}};
}

test('installer stays opt-in, fresh and transactional',()=>{
 const db=createDb(':memory:');
 assert.throws(()=>installWorkerIdentityTestSchema(db),/isolated/);
 assert.throws(()=>createWorkerIdentityService(db).closeRoster(),/disabled/);
 db.exec('ALTER TABLE memberships RENAME COLUMN status TO fixture_status');
 assert.throws(()=>installWorkerIdentityTestSchema(db,{isolatedTest:true}),/unsupported parent/);
 assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE name GLOB 'wi_*'").get().n,0);
 db.close();
});
test('staged publication refuses raw, partial, duplicate, cross-tenant and stale changes',()=>{
 const {db,service,tenant}=fixture();
 const revision=service.closeRoster();
 assert.throws(()=>db.prepare('INSERT INTO wi_roster VALUES(?,?,?)').run('t',revision,'bad'),/closed|trusted/);
 assert.throws(()=>service.stage({id:'raw',revision,workers:['foreign']}),/FOREIGN KEY/);
 assert.throws(()=>service.stage({id:'dup',revision,workers:['subject','subject']}),/UNIQUE/);
 service.stage({id:'z',revision,workers:['subject']});
 assert.equal(service.current(),null);
 assert.throws(()=>db.exec("INSERT INTO wi_publication VALUES('t',1,'z',1)"),/trusted/);
 assert.equal(service.publish({id:'z',expectedSequence:0}),1);
 service.stage({id:'a',revision,workers:['subject']});
 assert.throws(()=>service.publish({id:'a',expectedSequence:0}),/stale/);
 assert.equal(service.publish({id:'a',expectedSequence:1}),2);
 assert.equal(service.current().capture,'a');
 db.exec("UPDATE workers SET status='active' WHERE id='foreign'; UPDATE organisations SET status='active' WHERE id='other'");
 assert.equal(service.current().capture,'a');
 assert.throws(()=>db.exec("UPDATE wi_clock SET revision=1"),/sequence/);
 db.exec("UPDATE workers SET approved_for_scheduling=1 WHERE id='subject'");
 assert.equal(service.current().capture,'a');
 db.exec("UPDATE workers SET status='active' WHERE id='subject'");
 assert.equal(service.current(),null);
 assert.throws(()=>service.publish({id:'z',expectedSequence:2}),/stale/);
 tenant('other');
 assert.throws(()=>service.closeRoster(),/authenticated/);
 db.close();
});
test('full roster boundary rejects 201 while ordinary inserts persist and TEMP drift denies identity',()=>{
 const {db,service}=fixture();
 const put=db.prepare("INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at) VALUES(?,'t','synthetic','now','now')");
 for(let i=0;i<199;i++) put.run('member'+i);
 assert.equal(service.closeRoster(),1);
 put.run('over');
 assert.throws(()=>service.closeRoster(),/exceeds 200/);
 db.exec('CREATE TEMP TRIGGER rewind AFTER UPDATE ON workers BEGIN SELECT 1; END');
 assert.throws(()=>service.current(),/instrumentation/);
 put.run('ordinary');
 assert.equal(db.prepare("SELECT count(*) n FROM workers WHERE organisation_id='t'").get().n,202);
 db.close();
});
test('typed accounting and replay bind live issuer and reviewer and preserve the audit chain',()=>{
 const {db,service,actor,ready}=fixture();
 const revision=service.closeRoster();
 service.stage({id:'capture',revision,workers:['subject']});
 service.publish({id:'capture',expectedSequence:0});
 const expires=Date.now()+60_000;
 assert.throws(()=>service.issueAppointment({id:'grant',reviewer:'reviewer',expires,reviewDue:expires,now:0}),/unexpected/);
 service.issueAppointment({id:'grant',reviewer:'reviewer',expires,reviewDue:expires});
 actor('reviewer');
 service.openReview({id:'review',subject:'subject',appointment:'grant'});
 assert.throws(()=>service.finalise({review:'review',disposition:'supported'}),/incomplete/);
 service.recordDisposition({review:'review',worker:'subject',result:'unresolved'});
 assert.throws(()=>service.finalise({review:'review',disposition:'supported'}),/incomplete/);
 service.recordDisposition({review:'review',worker:'subject',result:'supported'});
 assert.equal(service.finalise({review:'review',disposition:'supported'}),1);
 assert.throws(()=>db.exec("UPDATE wi_disposition SET result='refused'"),/final|trusted/);
 const authorised=workerIdentityTestWriter(db);
 assert.throws(()=>authorised(()=>db.exec('INSERT OR REPLACE INTO wi_decision SELECT * FROM wi_decision')),/immutable|association/);
 assert.throws(()=>authorised(()=>db.exec("DELETE FROM wi_disposition")),/final/);
 assert.throws(()=>authorised(()=>db.exec("INSERT OR REPLACE INTO wi_disposition SELECT * FROM wi_disposition")),/final/);
 assert.equal(service.finalise({review:'review',disposition:'supported'}),1);
 assert.ok(verifyAuditChain(db,'t').ok);
 const endedBefore=db.prepare("SELECT count(*) n FROM wi_period_end").get().n;
 db.exec("UPDATE users SET status='suspended' WHERE id='owner'; UPDATE users SET status='active' WHERE id='owner'");
 assert.ok(db.prepare("SELECT count(*) n FROM wi_period_end").get().n>endedBefore);
 assert.throws(()=>service.finalise({review:'review',disposition:'supported'}),/incarnation|snapshot/);
 ready(false);
 assert.throws(()=>service.current(),/readiness/);
 ready(true);
 assert.doesNotThrow(()=>verifyWorkerIdentitySchema(db));
 db.close();
});

test('lifecycle consumes a case-bound decision and preserves disputes after withdrawal',()=>{
 const {db,service,actor}=fixture();
 const revision=service.closeRoster();
 service.stage({id:'capture',revision,workers:['subject']});
 service.publish({id:'capture',expectedSequence:0});
 const expires=Date.now()+60_000;
 service.issueAppointment({id:'grant',reviewer:'reviewer',expires,reviewDue:expires});
 assert.throws(()=>service.receive({id:'intake',subject:'subject'}),/representative/);
 actor('requester');
 service.receive({id:'intake',subject:'subject'});
 actor('reviewer');
 service.transition({caseId:'intake',expected:1,expectedHead:null,action:'admit',appointment:'grant'});
 assert.throws(()=>service.transition({caseId:'intake',expected:1,expectedHead:null,action:'distinct',appointment:'grant'}),/predecessor/);
 service.openReview({id:'review',subject:'subject',appointment:'grant',caseId:'intake'});
 service.recordDisposition({review:'review',worker:'subject',result:'supported'});
 service.finalise({review:'review',disposition:'supported'});
 service.transition({caseId:'intake',expected:2,expectedHead:null,action:'distinct',target:'identity',appointment:'grant',review:'review'});
 assert.throws(()=>service.supersede({caseId:'intake',revision:3,identity:'identity',appointment:'grant'}),/retirement scope/);
 actor('requester');
 service.receive({id:'challenge',subject:'subject'});
 actor('reviewer');
 service.transition({caseId:'challenge',expected:1,expectedHead:1,action:'dispute',target:'identity',appointment:'grant'});
 actor('requester');
 service.transition({caseId:'challenge',expected:2,expectedHead:2,action:'join'});
 service.transition({caseId:'challenge',expected:3,expectedHead:2,action:'withdraw'});
 assert.equal(db.prepare('SELECT count(*) n FROM wi_outstanding').get().n,1);
 assert.equal(db.prepare("SELECT status FROM wi_case_event WHERE case_id='challenge' ORDER BY revision DESC").get().status,'disputed');
 actor('owner');
 service.restrictPrivacy({subject:'subject',status:'unknown'});
 actor('reviewer');
 assert.throws(()=>service.openReview({id:'challenge-review',subject:'subject',appointment:'grant',caseId:'challenge'}),/unavailable/);
 assert.ok(verifyAuditChain(db,'t').ok);
 db.close();
});

test('additive installer coexists with accepted schemas and rolls back after DDL',async()=>{
 const db=createDb(':memory:');
 const {validateC02Startup}=await import('../../src/c02-schema.js');
 const {installC03Schema,installC03ReviewSchema,installC03AuthoritySchema,validateC03Startup}=await import('../../src/c03-schema.js');
 const {initialiseWorkspaceConfigurationSchema}=await import('../../src/workspace-configuration-schema.js');
 db.exec('ALTER TABLE organisations ADD COLUMN modules_json TEXT; ALTER TABLE onboarding_profiles ADD COLUMN pipeline_stages_json TEXT');
 initialiseWorkspaceConfigurationSchema(db);
 installC03Schema(db);
 installC03ReviewSchema(db);
 installC03AuthoritySchema(db);
 const baseline=db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c02_*' OR name GLOB 'c03_*' ORDER BY name").all();
 assert.throws(()=>installWorkerIdentityTestSchema(db,{isolatedTest:true,observe(){throw Error('injected interruption')}}),/interruption/);
 assert.equal(db.prepare("SELECT count(*) n FROM sqlite_schema WHERE name GLOB 'wi_*'").get().n,0);
 installWorkerIdentityTestSchema(db,{isolatedTest:true});
 assert.deepEqual(db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c02_*' OR name GLOB 'c03_*' ORDER BY name").all(),baseline);
 assert.doesNotThrow(()=>validateC02Startup(db));
 assert.doesNotThrow(()=>validateC03Startup(db));
 db.exec("CREATE TRIGGER surprise AFTER UPDATE ON work_orders BEGIN SELECT 1; END");
 assert.throws(()=>verifyWorkerIdentitySchema(db),/instrumentation/);
 db.close();
 assert.throws(()=>openWorkerIdentityScratch('/dev/shm'),/authorisation/);
 const scratch=openWorkerIdentityScratch('/dev/shm',{isolatedTest:true});
 try{assert.doesNotThrow(()=>verifyWorkerIdentitySchema(scratch.db))}finally{scratch.close()}
});

test('an independent application writer fences staging on the actual service',()=>{
 const scratch=openWorkerIdentityScratch('/dev/shm',{isolatedTest:true});
 try {
  const {db,service}=fixture(scratch.db);
  const revision=service.closeRoster();
  service.stage({id:'capture',revision,workers:['subject']});
  const code=`import Database from 'better-sqlite3';
   const db=new Database(process.argv[1]); db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
   db.prepare("UPDATE workers SET status='inactive',approved_for_scheduling=0,updated_at=? WHERE organisation_id=? AND user_id=?").run('now','t','requester');
   db.close();`;
  const child=spawnSync(process.execPath,['--input-type=module','-e',code,scratch.path],{encoding:'utf8',timeout:10000});
  assert.equal(child.status,0,child.stderr);
  assert.equal(db.prepare("SELECT status FROM workers WHERE id='subject'").get().status,'inactive');
  assert.throws(()=>service.publish({id:'capture',expectedSequence:0}),/stale/);
  assert.equal(service.current(),null);
 }finally{scratch.close()}
});

test('account loss records permanent authority end across tenant scopes',()=>{
 const {db,service,tenant}=fixture();
 db.exec("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('other','owner','owner','now')");
 const expires=Date.now()+60_000;
 service.issueAppointment({id:'one',reviewer:'reviewer',expires,reviewDue:expires});
 tenant('other');
 service.issueAppointment({id:'two',reviewer:'reviewer',expires,reviewDue:expires});
 db.exec("UPDATE users SET status='suspended' WHERE id='reviewer'; UPDATE users SET status='active' WHERE id='reviewer'");
 assert.deepEqual(db.prepare("SELECT tenant FROM wi_period_end WHERE actor='reviewer' ORDER BY tenant").pluck().all(),['other','t']);
 service.issueAppointment({id:'three',reviewer:'reviewer',expires,reviewDue:expires});
 assert.equal(db.prepare("SELECT reviewer_generation FROM wi_appointment WHERE id='three'").get().reviewer_generation,2);
 db.close();
});

test('overlap resolution checks stored component and rolls back all linked outcomes on stale member',()=>{
 const {db,service,actor}=fixture();
 db.exec(`INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at)
 SELECT value,value||'@example.test',value,'synthetic','synthetic','now','now' FROM json_each('["requester2","reviewer2"]');
 INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t','requester2','member','now'),('t','reviewer2','manager','now');
 INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at)
 SELECT id,id,id,'2099-01-01T00:00:00.000Z','now','now' FROM users WHERE id IN ('requester2','reviewer2');
 INSERT INTO workers(id,organisation_id,user_id,full_name,created_at,updated_at)
 VALUES('subject2','t','requester2','synthetic','now','now');`);
 const revision=service.closeRoster(), members=['subject','subject2'];
 service.stage({id:'capture',revision,workers:members});
 service.publish({id:'capture',expectedSequence:0});
 const expires=Date.now()+60_000;
 service.issueAppointment({id:'first',reviewer:'reviewer',expires,reviewDue:expires});
 service.issueAppointment({id:'second',reviewer:'reviewer2',expires,reviewDue:expires});
 function decision({id,subject,appointment,caseId}) {
   service.openReview({id,subject,appointment,caseId});
   for(const worker of members)service.recordDisposition({review:id,worker,result:'supported'});
   service.finalise({review:id,disposition:'supported'});
 }
 for(const [number,subject,requester,action] of [[1,'subject','requester','distinct'],[2,'subject2','requester2','continuity']]){
   actor(requester);service.receive({id:'case'+number,subject});
   actor('reviewer');service.transition({caseId:'case'+number,expected:1,expectedHead:null,action:'admit',appointment:'first'});
   decision({id:'initial'+number,subject,caseId:'case'+number,appointment:'first'});
   service.transition({caseId:'case'+number,expected:2,expectedHead:null,action,target:'shared',appointment:'first',review:'initial'+number});
 }
 for(const [number,subject,requester] of [[1,'subject','requester'],[2,'subject2','requester2']]){
   actor(requester);service.receive({id:'dispute'+number,subject});
   actor('reviewer');service.transition({caseId:'dispute'+number,expected:1,expectedHead:1,action:'dispute',target:'shared',appointment:'first'});
   actor('reviewer2');decision({id:'replacement'+number,subject,caseId:'dispute'+number,appointment:'second'});
 }
 const items=[1,2].map(n=>({caseId:'dispute'+n,expected:2,expectedHead:2,action:'reaffirm',target:'shared',appointment:'second',review:'replacement'+n}));
 assert.throws(()=>service.resolveComponent({seed:'dispute1',items:items.slice(0,1)}),/component changed/);
 assert.throws(()=>service.resolveComponent({seed:'dispute1',items:[items[0],{...items[1],expected:1}]}),/predecessor/);
 assert.equal(db.prepare('SELECT count(*) n FROM wi_release').get().n,0);
 assert.equal(db.prepare("SELECT count(*) n FROM wi_head WHERE status='disputed'").get().n,2);
 assert.deepEqual(service.resolveComponent({seed:'dispute1',items}),[3,3]);
 assert.equal(db.prepare('SELECT count(*) n FROM wi_release').get().n,2);
 assert.equal(db.prepare("SELECT count(*) n FROM wi_head WHERE status='confirmed'").get().n,2);
 assert.throws(()=>service.resolveComponent({seed:'dispute1',items}),/component changed|outcome/);
 assert.ok(verifyAuditChain(db,'t').ok);
 db.close();
});
