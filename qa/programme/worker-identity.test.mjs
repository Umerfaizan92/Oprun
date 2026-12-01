import test from 'node:test';
import assert from 'node:assert/strict';
import {fork,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {fileURLToPath} from 'node:url';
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
 service.finalise({review:'review',disposition:'supported',outcome:{action:'distinct',target:'identity'}});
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

function overlapFixture(existing,expanded=false){
 const {db,service,actor}=fixture(existing);
 db.exec(`INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at)
 SELECT value,value||'@example.test',value,'synthetic','synthetic','now','now' FROM json_each('["requester2","reviewer2"]');
 INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t','requester2','member','now'),('t','reviewer2','manager','now');
 INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at)
 SELECT id,id,id,'2099-01-01T00:00:00.000Z','now','now' FROM users WHERE id IN ('requester2','reviewer2');
 INSERT INTO workers(id,organisation_id,user_id,full_name,created_at,updated_at)
 VALUES('subject2','t','requester2','synthetic','now','now');`);
 if(expanded)db.exec(`INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at)
 SELECT value,value||'@example.test',value,'synthetic','synthetic','now','now' FROM json_each('["requester3","requester4","reviewer3"]');
 INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t','requester3','member','now'),('t','requester4','member','now'),('t','reviewer3','manager','now');
 INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at)
 SELECT id,id,id,'2099-01-01T00:00:00.000Z','now','now' FROM users WHERE id IN ('requester3','requester4','reviewer3');
 INSERT INTO workers(id,organisation_id,user_id,full_name,created_at,updated_at)
 VALUES('subject3','t','requester3','synthetic','now','now'),('subject4','t','requester4','synthetic','now','now');`);
 const members=expanded?['subject','subject2','subject3','subject4']:['subject','subject2'];
 const revision=service.closeRoster();
 service.stage({id:'capture',revision,workers:members});
 service.publish({id:'capture',expectedSequence:0});
 const expires=Date.now()+60_000;
 service.issueAppointment({id:'first',reviewer:'reviewer',expires,reviewDue:expires});
 service.issueAppointment({id:'second',reviewer:'reviewer2',expires,reviewDue:expires});
 if(expanded)service.issueAppointment({id:'third',reviewer:'reviewer3',expires,reviewDue:expires});
 function decision({id,subject,appointment,caseId,action,target='shared',support=[],prior=null}) {
   service.openReview({id,subject,appointment,caseId,prior});
   for(const worker of members)service.recordDisposition({review:id,worker,result:support.includes(worker)?'supported':'refused'});
   service.finalise({review:id,disposition:'supported',outcome:{action,target}});
 }
 const cases=[[1,'subject','requester','distinct'],[2,'subject2','requester2','continuity']];
 if(expanded){cases.splice(1,0,[4,'subject4','requester4','distinct']);cases.push([3,'subject3','requester3','continuity']);}
 for(const [number,subject,requester,action] of cases){
   const target=number===4?'independent':'shared';
   actor(requester);service.receive({id:'case'+number,subject});
   actor('reviewer');service.transition({caseId:'case'+number,expected:1,expectedHead:null,action:'admit',appointment:'first'});
   if(action==='distinct'){
     service.openReview({id:'bad-distinct'+number,subject,caseId:'case'+number,appointment:'first'});
     for(const worker of members)service.recordDisposition({review:'bad-distinct'+number,worker,result:'supported'});
     assert.throws(()=>service.finalise({review:'bad-distinct'+number,disposition:'supported',outcome:{action,target}}),/conflicts with supported/);
   } else {
     service.openReview({id:'bad-continuity'+number,subject,caseId:'case'+number,appointment:'first'});
     for(const worker of members)service.recordDisposition({review:'bad-continuity'+number,worker,result:'refused'});
     assert.throws(()=>service.finalise({review:'bad-continuity'+number,disposition:'supported',outcome:{action,target}}),/supported target/);
     if(expanded){
       for(const worker of ['subject','subject4'])service.recordDisposition({review:'bad-continuity'+number,worker,result:'supported'});
       assert.throws(()=>service.finalise({review:'bad-continuity'+number,disposition:'supported',outcome:{action,target}}),/not a usable target/);
     }
   }
   decision({id:'initial'+number,subject,caseId:'case'+number,appointment:'first',action,target,support:action==='continuity'?['subject']:[]});
   service.transition({caseId:'case'+number,expected:2,expectedHead:null,action,target,appointment:'first',review:'initial'+number});
 }
 function dispute(number,subject,requester,target='shared'){
   actor(requester);service.receive({id:'dispute'+number,subject});
   actor('reviewer');service.transition({caseId:'dispute'+number,expected:1,expectedHead:1,action:'dispute',target,appointment:'first'});
   actor('reviewer2');
   if(number!==4) decision({id:'replacement'+number,subject,caseId:'dispute'+number,appointment:'second',action:'reaffirm'});
 }
 dispute(1,'subject','requester');
 dispute(2,'subject2','requester2');
 const items=[1,2].map(n=>({caseId:'dispute'+n,expected:2,expectedHead:2,action:'reaffirm',target:'shared',appointment:'second',review:'replacement'+n}));
 return {db,service,items,actor,decision,dispute};
}

test('overlap resolution checks stored component and rolls back all linked outcomes on stale member',()=>{
 const {db,service,items}=overlapFixture();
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

function processWorker(scratch,command) {
 const child=fork(fileURLToPath(new URL('./worker-identity-cp099-child.mjs',import.meta.url)),[JSON.stringify(command)],{stdio:['ignore','inherit','inherit','ipc']});
 const exit=once(child,'exit');
 // The challenge response itself is sent by the child. Ignore it while waiting for ready.
 const started=new Promise((resolve,reject)=>{
   child.on('message',m=>{if(m.ready)resolve()});
   child.once('exit',code=>reject(Error('child exited before ready: '+code)));
 });
 scratch.authoriseChild(child);
 return {child,started,exit};
}
async function executeChildren(workers) {
 await Promise.all(workers.map(w=>w.started));
 const result=workers.map(w=>once(w.child,'message').then(([m])=>m));
 for(const w of workers)w.child.send('start');
 const values=await Promise.all(result);
 await Promise.all(workers.map(w=>w.exit));
 return values;
}
async function interrupt(scratch,command) {
 const worker=processWorker(scratch,{...command,interrupt:true});
 await worker.started;
 const marker=once(worker.child,'message');
 worker.child.send('start');
 assert.equal((await marker)[0].beforeCommit,true);
 assert.ok(worker.child.kill('SIGKILL'));
 assert.equal((await worker.exit)[1],'SIGKILL');
 assert.equal(scratch.db.pragma('integrity_check',{simple:true}),'ok');
}

test('actual scratch publishers race and killed staging and publication roll back',async()=>{
 const scratch=openWorkerIdentityScratch('/dev/shm',{isolatedTest:true});
 try{
  const {db,service}=fixture(scratch.db);
  const revision=service.closeRoster();
  await interrupt(scratch,{actor:'owner',method:'stage',args:{id:'aborted',revision,workers:['subject']}});
  assert.equal(db.prepare('SELECT count(*) n FROM wi_capture').get().n,0);
  for(const id of ['one','two'])service.stage({id,revision,workers:['subject']});
  await interrupt(scratch,{actor:'owner',method:'publish',args:{id:'one',expectedSequence:0}});
  assert.equal(service.current(),null);
  const results=await executeChildren(['one','two'].map(id=>processWorker(scratch,
    {actor:'owner',method:'publish',args:{id,expectedSequence:0}})));
  assert.equal(results.filter(r=>r.ok).length,1);
  assert.match(results.find(r=>!r.ok).error,/stale/);
  assert.equal(service.current().seq,1);
  assert.equal(db.pragma('integrity_check',{simple:true}),'ok');
 }finally{scratch.close()}
});

test('authorised adjudicators race on enlarged component and interruption preserves every hold',async()=>{
 const scratch=openWorkerIdentityScratch('/dev/shm',{isolatedTest:true});
 try{
  const {db,service,items,actor,decision,dispute}=overlapFixture(scratch.db,true);
  dispute(3,'subject3','requester3');
  dispute(4,'subject4','requester4','independent');
  assert.throws(()=>service.resolveComponent({seed:'dispute1',items}),/component changed/);
  const expanded=[...items,{...items[0],caseId:'dispute3',review:'replacement3'}];
  actor('reviewer3');
  for(const [n,subject] of [[1,'subject'],[2,'subject2'],[3,'subject3']]){
   decision({id:'third'+n,subject,caseId:'dispute'+n,appointment:'third',action:'reaffirm'});
  }
  const second=expanded.map((item,i)=>({...item,appointment:'third',review:'third'+(i+1)}));
  await interrupt(scratch,{actor:'reviewer2',method:'resolveComponent',args:{seed:'dispute1',items:expanded}});
  assert.equal(db.prepare('SELECT count(*) n FROM wi_release').get().n,0);
  assert.equal(db.prepare("SELECT count(*) n FROM wi_case_outcome WHERE case_id GLOB 'dispute*'").get().n,0);
  const results=await executeChildren([
   {actor:'reviewer2',method:'resolveComponent',args:{seed:'dispute1',items:expanded}},
   {actor:'reviewer3',method:'resolveComponent',args:{seed:'dispute1',items:second}},
  ].map(command=>processWorker(scratch,command)));
  assert.equal(results.filter(r=>r.ok).length,1);
  assert.match(results.find(r=>!r.ok).error,/component|stale/);
  assert.equal(db.prepare('SELECT count(*) n FROM wi_release').get().n,3);
  assert.deepEqual(db.prepare('SELECT case_id FROM wi_outstanding ORDER BY case_id').pluck().all(),['dispute4']);
  assert.equal(db.pragma('integrity_check',{simple:true}),'ok');
  assert.equal(db.pragma('foreign_key_check').length,0);
  actor('reviewer2');
  service.openReview({id:'wrong-anchor',subject:'subject4',caseId:'dispute4',appointment:'second'});
  for(const worker of ['subject','subject2','subject3','subject4'])
   service.recordDisposition({review:'wrong-anchor',worker,result:worker==='subject'?'supported':'refused'});
  assert.throws(()=>service.finalise({review:'wrong-anchor',disposition:'supported',outcome:{action:'correct',target:'unrelated'}}),/not a usable target/);
  decision({id:'existing-correction',subject:'subject4',caseId:'dispute4',appointment:'second',action:'correct',support:['subject'],prior:'initial4'});
  assert.equal(db.prepare("SELECT count(*) n FROM wi_final WHERE review='initial4'").get().n,1);
  assert.equal(service.finalise({review:'existing-correction',disposition:'supported',outcome:{action:'correct',target:'shared'}}),2);
  assert.throws(()=>service.finalise({review:'existing-correction',disposition:'supported',outcome:{action:'correct_distinct',target:'new'}}),/replay/);
  service.transition({caseId:'dispute4',expected:2,expectedHead:2,action:'correct',target:'shared',appointment:'second',review:'existing-correction'});
  actor('requester4');service.receive({id:'later',subject:'subject4'});
  actor('reviewer');service.transition({caseId:'later',expected:1,expectedHead:3,action:'dispute',target:'shared',appointment:'first'});
  actor('reviewer3');
  decision({id:'new-correction',subject:'subject4',caseId:'later',appointment:'third',action:'correct_distinct',target:'new'});
  assert.throws(()=>service.transition({caseId:'later',expected:2,expectedHead:4,action:'correct',target:'shared',appointment:'third',review:'new-correction'}),/exact review outcome/);
  service.transition({caseId:'later',expected:2,expectedHead:4,action:'correct_distinct',target:'new',appointment:'third',review:'new-correction'});
  assert.equal(db.prepare("SELECT identity FROM wi_head WHERE subject='subject4'").get().identity,'new');
 }finally{scratch.close()}
});

test('roster and successor guards reject invalid rows from the trusted SQL boundary',()=>{
 const {db,service,actor}=fixture();
 const write=workerIdentityTestWriter(db);
 db.exec(`INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at)
 VALUES('other-reviewer','other-reviewer@example.test','reviewer','synthetic','synthetic','now','now');
 INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES('t','other-reviewer','manager','now');
 INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at)
 VALUES('other-reviewer','other-reviewer','other-reviewer','2099-01-01T00:00:00.000Z','now','now');`);
 db.exec("INSERT INTO workers(id,organisation_id,full_name,created_at,updated_at) VALUES('inactive','t','synthetic','now','now'); UPDATE workers SET status='inactive' WHERE id='inactive'");
 write(()=>db.exec("INSERT INTO wi_clock VALUES('t',1)"));
 for(const invalid of ['fabricated','foreign'])
  assert.throws(()=>write(()=>db.prepare("INSERT INTO wi_roster VALUES('t',1,?)").run(invalid)),/worker not current/);
 assert.throws(()=>write(()=>{
   db.exec("INSERT INTO wi_roster VALUES('t',1,'subject')");
   db.prepare("INSERT INTO wi_roster_closed VALUES('t',1,1,?)").run('a'.repeat(64));
 }),/count or revision/);
 assert.throws(()=>write(()=>{
   db.exec("INSERT INTO wi_roster VALUES('t',1,'subject'),('t',1,'inactive')");
   db.prepare("INSERT INTO wi_roster_closed VALUES('t',1,1,?)").run('a'.repeat(64));
 }),/count or revision/);
 const revision=service.closeRoster();
 assert.equal(db.prepare('SELECT count FROM wi_roster_closed').get().count,2);
 service.stage({id:'pub',revision,workers:['subject','inactive']});
 service.publish({id:'pub',expectedSequence:0});
 service.stage({id:'current',revision,workers:['subject','inactive']});
 service.publish({id:'current',expectedSequence:1});
 const expires=Date.now()+60_000;
 service.issueAppointment({id:'grant',reviewer:'reviewer',expires,reviewDue:expires});
 service.issueAppointment({id:'other-grant',reviewer:'other-reviewer',expires,reviewDue:expires});
 actor('reviewer');service.openReview({id:'prior',subject:'subject',appointment:'grant'});
 function insertSuccessor(overrides) {
  const row={...db.prepare("SELECT * FROM wi_review WHERE id='prior'").get(),id:'new',prior:'prior',...overrides};
  return write(()=>db.prepare('INSERT INTO wi_review VALUES(?,?,?,?,?,?,?,?,?,?,?,?)').run(...Object.values(row)));
 }
 const other={reviewer:'other-reviewer',appointment:'other-grant'};
 assert.throws(()=>insertSuccessor(other),/invalid review successor/);
 for(const worker of ['subject','inactive'])service.recordDisposition({review:'prior',worker,result:'refused'});
 service.finalise({review:'prior',disposition:'refused'});
 for(const overrides of [{},{...other,subject:'inactive'},{...other,publication:1,capture:'pub'},{...other,tenant:'other'},{...other,prior:'missing'}])
  assert.throws(()=>insertSuccessor(overrides),/invalid review successor/);
 actor('other-reviewer');
 service.openReview({id:'successor',subject:'subject',appointment:'other-grant',prior:'prior'});
 assert.equal(db.prepare("SELECT prior FROM wi_review WHERE id='successor'").get().prior,'prior');
 assert.equal(db.prepare('SELECT count(*) n FROM wi_final').get().n,1);
 db.exec("DELETE FROM workers WHERE id='inactive'");
 assert.equal(db.prepare("SELECT count(*) n FROM wi_roster WHERE worker='inactive'").get().n,1);
 assert.equal(service.current(),null);
 db.close();
});

test('a matching anchor pinned at finalisation cannot authorise an outcome after it is disputed',()=>{
 const {db,service,items,actor,decision,dispute}=overlapFixture(undefined,true);
 service.resolveComponent({seed:'dispute1',items});
 dispute(4,'subject4','requester4','independent');
 decision({id:'pinned-correction',subject:'subject4',caseId:'dispute4',appointment:'second',action:'correct',support:['subject3']});
 actor('requester3');service.receive({id:'late-anchor-dispute',subject:'subject3'});
 actor('reviewer');service.transition({caseId:'late-anchor-dispute',expected:1,expectedHead:1,action:'dispute',target:'shared',appointment:'first'});
 actor('reviewer2');
 assert.throws(()=>service.transition({caseId:'dispute4',expected:2,expectedHead:2,action:'correct',target:'shared',
   appointment:'second',review:'pinned-correction'}),/not a usable target/);
 assert.throws(()=>service.finalise({review:'pinned-correction',disposition:'supported',outcome:{action:'correct',target:'shared'}}),/not a usable target/);
 assert.equal(db.prepare("SELECT count(*) n FROM wi_outstanding WHERE case_id='dispute4'").get().n,1);
 assert.equal(db.prepare("SELECT count(*) n FROM wi_decision WHERE review='pinned-correction'").get().n,1);
 db.close();
});
