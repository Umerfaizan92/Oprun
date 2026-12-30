import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import {createDb} from '../src/db.js';
import {installNotifications} from '../src/notifications.js';
import {installCommunicationTracking} from '../src/message-delivery.js';
import {normalizeRecoveryCode,verifyRecoveryChallenge,verificationCodeDigest,equalVerificationDigest,verificationCodeKeyAvailable} from '../src/recovery-verification.js';
const otpEnv={SAAS_SESSION_SECRET:crypto.randomBytes(32).toString('hex')};
const hash=(id,code)=>verificationCodeDigest(otpEnv,'account-recovery',id,code);
test('recovery verifies the persisted issuing provider, including 4-digit SMS and pasted codes',async()=>{
 const row={id:crypto.randomUUID(),destination:'+61412345678',verification_provider:'telnyx_verify',code_hash:hash('unused','999999')};let called=0;
 const verifySms=async(phone,code)=>{called++;assert.equal(phone,row.destination);assert.equal(code,'1234');return {ok:true}};
 assert.equal(normalizeRecoveryCode(' ۱۲-۳۴ '),'1234');
 assert.equal(await verifyRecoveryChallenge(row,normalizeRecoveryCode('١٢٣٤'),{verifySms,hash}),true);assert.equal(called,1);
 row.verification_provider='local';row.code_hash=hash(row.id,'012345');
 assert.equal(await verifyRecoveryChallenge(row,'012345',{verifySms,hash}),true);assert.equal(called,1);
 assert.equal(await verifyRecoveryChallenge(row,'1234',{verifySms,hash}),false);
 assert.equal(await verifyRecoveryChallenge(row,'999999',{verifySms,hash}),false);
 row.code_hash=crypto.createHash('sha256').update(row.id+':012345').digest('hex');
 assert.equal(await verifyRecoveryChallenge(row,'012345',{verifySms,hash}),false);
 row.code_hash=hash(row.id,'012345');row.verification_provider='unknown';
 assert.equal(await verifyRecoveryChallenge(row,'012345',{verifySms,hash}),false);
 assert.equal(called,1);
});
function fixture(env={},path=':memory:'){
 const db=createDb(path),routes=new Map(),app={get:(p,...handlers)=>routes.set('GET '+p,handlers),post:(p,...handlers)=>routes.set('POST '+p,handlers),put:(p,...handlers)=>routes.set('PUT '+p,handlers)};
 const org=crypto.randomUUID(),other=crypto.randomUUID(),at=new Date().toISOString();
 for(const id of [org,other])db.prepare('INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(id,id,id,at,at);
 function user(o,role){const id=crypto.randomUUID();db.prepare('INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(id,id+'@example.test',role,'unused','unused',at,at);db.prepare('INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(o,id,role,at);return id}
 const owner=user(org,'owner'),employee=user(org,'employee'),outsider=user(other,'owner');
 const auth=(_req,_res,next)=>next(),notify=installNotifications(app,{db,env:{},requireSaasUser:auth});let sends=0;
 const tracking=installCommunicationTracking(app,{db,env,requireSaasUser:auth,requireSaasRole:()=>auth,notify,verifyTelnyx:()=>false,sendFollowUp:async()=>{sends++;return {sent:true}},timers:false});
 const request=(method,path,userId,organisationId,body={})=>{let status=200,data;routes.get(method+' '+path).at(-1)({saas:{user_id:userId,organisation_id:organisationId},body},{status(n){status=n;return this},json(value){data=value}});return {status,data}};
 return {db,routes,org,other,owner,employee,outsider,notify,tracking,request,sends:()=>sends};
}
test('notification defaults, role audience, muted preferences, unread count and tenant boundaries',async()=>{
 const f=fixture();try{
  assert.equal(f.request('GET','/api/saas/notification-preferences',f.owner,f.org).data.preferences.muted,false);
  f.request('PUT','/api/saas/notification-preferences',f.employee,f.org,{muted:true,sound:false,browser:false,sms:false});
  assert.equal(f.request('GET','/api/saas/notification-preferences',f.owner,f.org).data.preferences.muted,false);
  assert.equal(f.request('GET','/api/saas/notification-preferences',f.employee,f.org).data.preferences.muted,true);
  await f.notify.notifyRoles(f.org,['owner','employee'],{kind:'staff_chat',title:'New message',excludeUserId:f.employee});
  assert.equal(f.request('GET','/api/saas/notifications',f.employee,f.org).data.unread,0);
  assert.equal(f.request('GET','/api/saas/notifications',f.outsider,f.other).data.unread,0);
  for(let i=0;i<51;i++)await f.notify.notifyUser(f.org,f.owner,{kind:'test',title:'Alert '+i});
  const alerts=f.request('GET','/api/saas/notifications',f.owner,f.org).data;assert.equal(alerts.notifications.length,50);assert.equal(alerts.unread,52);
  f.request('POST','/api/saas/notifications/read',f.outsider,f.other,{ids:alerts.notifications.map(n=>n.id)});assert.equal(f.request('GET','/api/saas/notifications',f.owner,f.org).data.unread,52);
  f.request('POST','/api/saas/notifications/read',f.owner,f.org,{ids:[alerts.notifications[0].id]});assert.equal(f.request('GET','/api/saas/notifications',f.owner,f.org).data.unread,51);
 }finally{f.tracking.stop();f.db.close()}
});
test('provider receipts never invent delivery/read, deduplicate and do not regress; replies cancel 24h follow-ups',async()=>{
 const f=fixture();try{
  const record=(email,id)=>f.tracking.record({organisationId:f.org,userId:f.owner,channel:'email',recipient:email,subject:'Invitation',category:'hiring_invitation',followUp:{subject:'Following up',frame:{heading:'Hello'}}},{sent:true,email_id:id});
  f.tracking.receipt('resend','early-event','early-email','delivered');const early=record('early@example.test','early-email');assert.equal(f.db.prepare('SELECT status FROM communication_deliveries WHERE id=?').get(early).status,'delivered','a receipt arriving before the send response is retained');
  f.tracking.inbound({organisation_id:f.org,channel:'email',contact_address:'early@example.test',id:'early-reply'});
  const id=record('one@example.test','email-one');assert.equal(f.db.prepare('SELECT status FROM communication_deliveries WHERE id=?').get(id).status,'accepted');
  f.tracking.receipt('resend','event-1','email-one','delivered');f.tracking.receipt('resend','event-2','email-one','opened');f.tracking.receipt('resend','event-3','email-one','sent');f.tracking.receipt('resend','event-2','email-one','opened');
  assert.equal(f.db.prepare('SELECT status FROM communication_deliveries WHERE id=?').get(id).status,'opened');
  f.tracking.inbound({organisation_id:f.other,channel:'email',contact_address:'one@example.test',id:'reply-other'});assert.equal(f.db.prepare('SELECT replied_at FROM communication_deliveries WHERE id=?').get(id).replied_at,null);
  f.tracking.inbound({organisation_id:f.org,channel:'email',contact_address:'ONE@example.test',id:'reply-own'});
  const second=record('two@example.test','email-two');
  await f.tracking.tick();assert.equal(f.sends(),0,'no early follow-up');
  f.db.prepare('UPDATE communication_deliveries SET follow_up_at=?').run(new Date(Date.now()-1000).toISOString());
  f.request('PUT','/api/saas/message-delivery/settings',f.owner,f.org,{follow_ups:false});await f.tracking.tick();assert.equal(f.sends(),0,'owner can disable automatic follow-ups');f.request('PUT','/api/saas/message-delivery/settings',f.owner,f.org,{follow_ups:true});
  await Promise.all([f.tracking.tick(),f.tracking.tick()]);await f.tracking.tick();assert.equal(f.sends(),1);
  assert.equal(f.db.prepare('SELECT follow_up_state FROM communication_deliveries WHERE id=?').get(id).follow_up_state,'cancelled_reply');
  assert.equal(f.db.prepare('SELECT follow_up_state FROM communication_deliveries WHERE id=?').get(second).follow_up_state,'sent');
  assert.equal(f.request('GET','/api/saas/message-delivery',f.outsider,f.other).data.deliveries.length,0);
 }finally{f.tracking.stop();f.db.close()}
});

test('signed email receipt webhooks reject forged events and accept replay-safe provider evidence',async()=>{
 const key=Buffer.from('a sufficiently long test webhook signing secret'),f=fixture({RESEND_WEBHOOK_SECRET:'whsec_'+key.toString('base64')});
 try{
  const id=f.tracking.record({organisationId:f.org,channel:'email',recipient:'recipient@example.test',subject:'Quote'},{sent:true,email_id:'provider-quote'});
  const body=JSON.stringify({type:'email.delivered',data:{email_id:'provider-quote'}}),eventId='msg_test',timestamp=String(Math.floor(Date.now()/1000));
  const signature='v1,'+crypto.createHmac('sha256',key).update(`${eventId}.${timestamp}.${body}`).digest('base64');
  const invoke=async signature=>{let status=200;await f.routes.get('POST /api/webhooks/communications/resend').at(-1)({rawBody:Buffer.from(body),get:k=>({'svix-id':eventId,'svix-timestamp':timestamp,'svix-signature':signature}[k])},{status(n){status=n;return this},json(){}});return status};
  assert.equal(await invoke('v1,forged'),401);assert.equal(f.db.prepare('SELECT status FROM communication_deliveries WHERE id=?').get(id).status,'accepted');
  assert.equal(await invoke(signature),200);assert.equal(await invoke(signature),200);assert.equal(f.db.prepare('SELECT status FROM communication_deliveries WHERE id=?').get(id).status,'delivered');
  assert.equal(f.db.prepare('SELECT COUNT(*) n FROM communication_receipt_events').get().n,1);
 }finally{f.tracking.stop();f.db.close()}
});

test('receipt account, channel, recipient, event identity and campaign token must all agree', async()=>{
 const f=fixture();
 try {
  const {createCommsService}=await import('../src/comms/service.js');
  const service=createCommsService({db:f.db});
  const {record,receipt}=f.tracking, pid='same-provider-id', at=new Date().toISOString();
  const status=id=>f.db.prepare('SELECT status FROM communication_deliveries WHERE id=?').get(id).status;
  const email=(org,recipient,sourceId,scope)=>record({organisationId:org,accountScope:scope,sourceId,channel:'email',recipient,category:'marketing'},{sent:true,email_id:pid});
  const a=email(f.org,'a@example.test','campaign:a','shared');
  const b=email(f.other,'b@example.test','campaign:b','tenant:'+f.other);
  const sms=record({organisationId:f.org,channel:'sms',recipient:'+61412345678'},{sent:true,message_id:pid});
  assert.ok(a && b && sms);
  assert.equal(email(f.other,'other@example.test','campaign:c','shared'),null);
  for(const [org,token] of [[f.org,'a'],[f.other,'b']]) {
   f.db.prepare("INSERT INTO comms_campaigns(id,owner_key,name,channel,status,body,created_at,updated_at) VALUES (?,?,'Fixture','email','sent','Hello',?,?)").run(token,org,at,at);
   f.db.prepare("INSERT INTO comms_campaign_recipients(campaign_id,owner_key,address,status,provider_id,token) VALUES (?,?,?,'sent',?,?)").run(token,org,token+'@example.test',pid,token);
  }
  assert.equal(receipt('resend','wrong',pid,'delivered',undefined,{recipient:'b@example.test'}),false);
  assert.equal(receipt('resend','wrong-scope',pid,'opened',undefined,{org:f.org}),false);
  assert.equal(receipt('telnyx','wrong-type',pid,'opened'),false);
  assert.deepEqual([status(a),status(b),status(sms)],['accepted','accepted','accepted']);
  assert.ok(receipt('resend','e1',pid,'opened'));
  assert.equal(receipt('resend','e1',pid,'failed'),false);
  assert.equal(receipt('resend','e1','changed-id','opened'),false);
  receipt('resend','e2',pid,'delivered');
  receipt('resend','e3',pid,'failed');
  assert.ok(receipt('resend','e1',pid,'delivered',undefined,{org:f.other}));
  assert.deepEqual([status(a),status(b),status(sms)],['opened','delivered','accepted']);
  assert.equal(service.counts('a').opened,1);
  assert.equal(service.counts('b').opened,0);
  assert.equal(service.counts('b').delivered,1);
  f.db.prepare("UPDATE comms_campaign_recipients SET token='reassigned' WHERE token='a'").run();
  assert.equal(service.counts('a').delivered,0);
  f.tracking.telnyxReceipt({event_type:'message.finalized',id:'ambiguous',payload:{id:pid,to:[{status:'delivered'},{status:'failed'}]}});
  assert.equal(status(sms),'accepted');
  receipt('telnyx','e1',pid,'failed');
  receipt('telnyx','e2',pid,'delivered');
  assert.equal(status(sms),'failed');
 } finally {f.tracking.stop();f.db.close()}
});

test('an SMS accepted before tracking fails does not trigger a fallback sender',async t=>{
 const env={TELNYX_API_KEY:'synthetic-test',TELNYX_FROM_NUMBER:'+61411111111'};
 const f=fixture(env);
 t.after(()=>{f.tracking.stop();f.db.close()});
 const app={get(){},post(){},put(){}};
 const notify=installNotifications(app,{db:f.db,env,requireSaasUser(){},smsEnv:()=>({...env})});
 f.db.prepare("UPDATE users SET phone='+61412345678' WHERE id=?").run(f.owner);
 f.db.prepare('INSERT OR REPLACE INTO notification_preferences(organisation_id,user_id,sms) VALUES (?,?,1)').run(f.org,f.owner);
 f.db.exec("CREATE TRIGGER stop_track BEFORE INSERT ON communication_deliveries BEGIN SELECT RAISE(ABORT,'test failure'); END");
 const fetch=t.mock.method(globalThis,'fetch',async()=>({ok:true,json:async()=>({data:{id:'mock-sms'}})}));
 const alert=await notify.notifyUser(f.org,f.owner,{kind:'job',title:'Fixture',urgent:true});
 assert.equal(fetch.mock.callCount(),1);
 assert.equal(alert.sms,false);
 assert.equal(f.db.prepare('SELECT sms_status FROM user_notifications WHERE id=?').get(alert.id).sms_status,'delivery_tracking_unknown');
});

async function campaignFixture(t,provider) {
 const {createAutomationEngine}=await import('../src/automation/engine.js');
 const {createCommsService}=await import('../src/comms/service.js');
 const {mkdtempSync}=await import('node:fs');
 const Database=(await import('better-sqlite3')).default;
 const path=mkdtempSync('/tmp/oprun-campaign-')+'/synthetic.sqlite';
 const env={MARKETING_SEND_WINDOW:'off',RESEND_API_KEY:'synthetic',SAAS_VERIFY_FROM:'mail@example.test',SUPERPRO_POSTAL_ADDRESS:'Test address'};
 const f=fixture(env,path), {db,tracking}=f;
 const db2=new Database(path);
 t.after(()=>{tracking.stop();db2.close();db.close()});
 const engineRef={};
 const calls=[];
 const make=connection=>createCommsService({db:connection,env,engineRef,communicationTracking:tracking,
   fetchImpl:async(url,opts)=>{
     calls.push(JSON.parse(opts.body).to[0]);
     const id=provider?await provider(calls.length):'ack-'+calls.length;
     return {ok:true,json:async()=>({id})};
   }});
 const service=make(db), second=make(db2);
 service.enqueueSend=()=>{};
 const engine=engineRef.current=createAutomationEngine({db,deps:{comms:service,appendAuditLog(){}},
   queue:{register(){},enqueue(){return {}},async drain(){}}});
 const add=who=>db.prepare("INSERT INTO newsletter_subscribers(id,email,consent_text,subscribed_at,updated_at) VALUES (?,?,'yes',?,?)")
   .run(who,who+'@example.test',new Date().toISOString(),new Date().toISOString());
 add('first');
 const draft={name:'Fixture',channel:'email',subject:'Hello',body:'A synthetic update'};
 const id=service.saveCampaign('platform',draft,'tester').campaign.id;
 const submit=async()=>{
   const result=await service.requestSend('platform',id,'tester');
   assert.ok(result.ok,JSON.stringify(result));
   const run=engine.runRow(result.run_id);
   const a=db.prepare('SELECT * FROM platform_approvals WHERE id=?').get(run.approval_id);
   const decide=db.transaction(()=>{
     assert.equal(db.prepare("UPDATE platform_approvals SET status='approved',decided_by='tester',decided_at=? WHERE id=? AND status='pending'").run(new Date().toISOString(),a.id).changes,1);
     assert.ok(engine.onDecision(a,{status:'approved',actor:{id:'tester'}}).ok);
   });
   const execute=async()=>{
     await engine.execute({run_id:run.id});
     assert.equal(engine.runRow(run.id).status,'completed',engine.runRow(run.id).error);
   };
   return {run,a,decide:decide.immediate,execute};
 };
 return {...f,env,service,second,db2,submit,engine,add,calls,id,draft,
   send:()=>service.sendBatch('platform',id),status:()=>db.prepare('SELECT status FROM comms_campaigns WHERE id=?').get(id).status};
}

test('campaign tracking collision cannot commit a sent recipient or submit twice',async t=>{
 const f=await campaignFixture(t,async()=>'collision');
 f.tracking.record({organisationId:f.org,channel:'email',recipient:'b@example.test'},{sent:true,email_id:'collision'});
 const a=await f.submit();a.decide();await a.execute();
 assert.equal((await f.send()).sent_now,0);
 await f.send();
 assert.equal(f.calls.length,1);
 assert.equal(f.service.counts(f.id).sent,0);
 assert.equal(f.service.counts(f.id).unresolved,1);
 assert.equal(f.status(),'reconciliation_required');
 assert.equal(f.db.prepare("SELECT count(*) n FROM communication_deliveries WHERE organisation_id='platform'").get().n,0);
});

test('campaign approval rollback, immutable proposal, edit revision, cancellation and replay',async t=>{
 const f=await campaignFixture(t);
 const updated={...f.draft,revision:1,subject:'Updated'};
 assert.ok(f.service.saveCampaign('platform',updated,'tester',f.id).ok);
 assert.equal(f.second.saveCampaign('platform',updated,'tester',f.id).status,409);
 const a=await f.submit();
 assert.equal(f.engine.validateEdit(a.a,{...JSON.parse(a.run.proposal_json),body:'replaced'}).ok,false);
 assert.equal((await f.second.requestSend('platform',f.id,'tester')).status,409);
 f.db.exec("CREATE TRIGGER fail_recipient BEFORE INSERT ON comms_campaign_recipients BEGIN SELECT RAISE(ABORT,'mock write failure'); END");
 assert.throws(a.decide,/mock write failure/);
 assert.equal(f.status(),'pending_approval');
 assert.equal(f.db.prepare('SELECT count(*) n FROM comms_campaign_targets').get().n,0);
 f.db.exec('DROP TRIGGER fail_recipient');
 for(const [field,value] of [['send_at','2099-01-01T00:00:00Z'],['body','replaced'],['channel','sms'],['owner_key',f.org]]){
   const previous=f.db.prepare('SELECT * FROM comms_campaigns WHERE id=?').get(f.id)[field];
   const set=f.db2.prepare('UPDATE comms_campaigns SET '+field+'=? WHERE id=?');
   set.run(value,f.id); assert.throws(a.decide); set.run(previous,f.id);
 }
 f.env.RESEND_API_KEY='other';
 assert.throws(a.decide);
 f.env.RESEND_API_KEY='synthetic';
 assert.ok(f.second.cancelCampaign('platform',f.id));
 assert.throws(a.decide);
 assert.equal(f.status(),'cancelled');
 assert.equal(f.calls.length,0);
});

test('two database connections cannot double claim, expand the audience or finish during submission',async t=>{
 let release;
 const f=await campaignFixture(t,()=>new Promise(resolve=>{release=resolve}));
 const a=await f.submit();
 f.add('late');
 a.decide();await a.execute();
 assert.equal(f.service.counts(f.id).recipients,1);
 assert.equal((await f.second.sendBatch(f.other,f.id)).skipped,'not approved');
 const sending=f.send();
 const competing=await f.second.sendBatch('platform',f.id);
 assert.equal(competing.done,false);
 assert.equal(f.status(),'sending');
 assert.equal(f.second.cancelCampaign('platform',f.id),false);
 release('accepted');
 assert.equal((await sending).sent_now,1);
 assert.equal(f.status(),'sent');
 assert.throws(()=>f.service.approveCampaign('platform',JSON.parse(a.run.proposal_json),a.run));
 await f.send();assert.deepEqual(f.calls,['first@example.test']);
});

test('withdrawal, unsubscribe and suppression after approval are checked before each claim',async t=>{
 const f=await campaignFixture(t);
 f.add('second');f.add('third');
 const a=await f.submit();a.decide();await a.execute();
 f.db2.prepare("UPDATE newsletter_subscribers SET status='unsubscribed' WHERE id='first'").run();
 f.db2.prepare("UPDATE comms_campaign_recipients SET unsubscribed_at=? WHERE address='second@example.test'").run(new Date().toISOString());
 f.second.suppress('platform','email','third@example.test','manual','synthetic',null);
 await f.send();
 assert.equal(f.status(),'skipped_no_consent');
 assert.equal(f.calls.length,0);
});

for(const mode of ['timeout','missing acknowledgement','interruption'])test('no campaign retry after '+mode,async t=>{
 const f=await campaignFixture(t,()=>{
   if(mode==='timeout')throw new Error('Timeout');
   if(mode==='interruption')return new Promise(()=>{});
   return null;
 });
 const a=await f.submit();a.decide();await a.execute();
 if(mode==='interruption'){
   void f.send();
   f.db2.prepare("UPDATE comms_campaign_targets SET claimed_at='2000-01-01T00:00:00.000Z'").run();
 }else await f.send();
 await f.second.sendBatch('platform',f.id);
 await f.send();
 assert.equal(f.status(),'reconciliation_required');
 assert.equal(f.calls.length,1);
 assert.equal(f.service.counts(f.id).sent,0);
});

test('SECURITY-2375: local verification digests are secret-bound, purpose-bound and versioned',()=>{
 const id=crypto.randomUUID(),code='012345',a=hash(id,code);
 assert.match(a,/^v1:[a-f0-9]{64}$/);
 assert.equal(equalVerificationDigest(a,hash(id,code)),true);
 for(const b of [
  hash(crypto.randomUUID(),code),hash(id,'012346'),
  verificationCodeDigest(otpEnv,'registration-email',id,code),
  verificationCodeDigest(otpEnv,'registration-sms',id,code),
  verificationCodeDigest({SAAS_SESSION_SECRET:crypto.randomBytes(32).toString('hex')},'account-recovery',id,code),
  crypto.createHash('sha256').update(id+':'+code).digest('hex'),null,'v1:'+ 'é'.repeat(64),a+'\n'
 ])assert.equal(equalVerificationDigest(a,b),false);
 assert.equal(verificationCodeKeyAvailable({SAAS_SESSION_SECRET:'short'}),false);
 assert.throws(()=>verificationCodeDigest({},'account-recovery',id,code),e=>e.statusCode===503);
 assert.equal(verificationCodeKeyAvailable({SESSION_SECRET:otpEnv.SAAS_SESSION_SECRET}),true);
});
