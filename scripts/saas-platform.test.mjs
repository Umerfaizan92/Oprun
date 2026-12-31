import { startServer } from './test-server.mjs';
import {createHash,createHmac,randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

const MAIL_SECRET='mail-secret-'+randomBytes(8).toString('hex'),META_SECRET='meta-secret-'+randomBytes(8).toString('hex');
const server=await startServer({JOBS_DISABLED:'1',SAAS_VERIFICATION_TEST_MODE:'0',
  INBOUND_EMAIL_WEBHOOK_SECRET:MAIL_SECRET,META_APP_SECRET:META_SECRET,WHATSAPP_VERIFY_TOKEN:'verify-me'});
const {base,dbPath}=server;
const call=async(method,url,cookie,body,headers={})=>{const r=await fetch(base+url,{method,headers:{origin:base,...(cookie?{cookie}:{}),...(body!==undefined?{'content-type':'application/json'}:{}),...headers},body:body!==undefined?(typeof body==='string'?body:JSON.stringify(body)):undefined});const text=await r.text();let json=null;try{json=JSON.parse(text)}catch{}return {status:r.status,json,text,headers:r.headers}};
let db=null;
try{
  db=new Database(dbPath);
  const now=new Date().toISOString(),expires=new Date(Date.now()+3600000).toISOString();
  const A=randomUUID(),B=randomUUID();
  const org=db.prepare('INSERT INTO organisations (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)');
  org.run(A,'Platform A','platform-a-'+A,now,now);org.run(B,'Platform B','platform-b-'+B,now,now);
  const cookies={},ids={};
  for(const [key,tenant,role] of [['owner',A,'owner'],['admin',A,'admin'],['manager',A,'manager'],['worker',A,'employee'],['ownerB',B,'owner']]){
    const uid=randomUUID(),token=randomBytes(24).toString('hex');
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid,key+'-'+uid+'@example.test',key,'x','x',now,now);
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(tenant,uid,role,now);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(),uid,createHash('sha256').update(token).digest('hex'),expires,now,now);
    cookies[key]='fp_session='+token;ids[key]=uid;
  }

  // 1. envelope
  const me=await call('GET','/api/saas/me',cookies.owner);
  assert.equal(me.status,200);assert.equal(me.json.ok,true);assert.equal(typeof me.json.data,'object');
  const anon=await call('GET','/api/saas/me');
  assert.equal(anon.status,401);assert.equal(anon.json.ok,false);assert.equal(typeof anon.json.error,'string');

  // 2. data portability: owner only, no secrets, tenant-scoped, CSV injection-safe
  const wId=randomUUID();
  db.prepare("INSERT INTO workers (id,organisation_id,full_name,email,status,declared_work_status,created_at,updated_at) VALUES (?,?,?,?,'active','australian_citizen',?,?)").run(wId,A,'=HYPERLINK("x")','w@example.test',now,now);
  db.prepare("INSERT INTO workers (id,organisation_id,full_name,status,created_at,updated_at) VALUES (?,?,?,'active',?,?)").run(randomUUID(),B,'Tenant B Worker',now,now);
  for(const k of ['admin','manager','worker'])assert.equal((await call('GET','/api/saas/data-export',cookies[k])).status,403,k+' must not export');
  assert.equal((await call('GET','/api/saas/data-export')).status,401);
  const exp=await call('GET','/api/saas/data-export',cookies.owner);
  assert.equal(exp.status,200);
  assert.ok(exp.json.data.tables.workers.some(w=>w.id===wId));
  assert.ok(!exp.text.includes('Tenant B Worker'),'cross-tenant leak in export');
  assert.ok(!/password_hash|password_salt|mfa_secret|token_hash/.test(exp.text),'secret column in export');
  assert.equal((await call('GET','/api/saas/data-export?format=csv',cookies.owner)).status,400);
  const csv=await call('GET','/api/saas/data-export?format=csv&table=workers',cookies.owner);
  assert.equal(csv.status,200);assert.match(csv.headers.get('content-type'),/text\/csv/);
  assert.ok(csv.text.includes("'=HYPERLINK"),'formula not neutralised');

  // 3. VEVO result record and the offer gate
  const visa=randomUUID(),visaUser=ids.worker,wo=randomUUID(),offer=randomUUID();
  db.prepare("INSERT INTO workers (id,organisation_id,user_id,full_name,status,declared_work_status,created_at,updated_at) VALUES (?,?,?,?,'active','visa_holder',?,?)").run(visa,A,visaUser,'Visa Worker',now,now);
  db.prepare(`INSERT INTO worker_compliance_requirements
    (id,organisation_id,worker_id,requirement_code,category,label,
     required,status,verification_method,evidence_reference,
     verified_at,created_at,updated_at)
    VALUES (?,?,?,'synthetic_work_rights','work_rights',
    'Synthetic work rights evidence',1,'verified',
    'authorised_review','TEST-FIXTURE-ONLY',?,?,?)`)
    .run(randomUUID(),A,visa,now,now,now);
  db.prepare('INSERT INTO work_orders (id,organisation_id,title,start_at,created_at,updated_at) VALUES (?,?,?,?,?,?)').run(wo,A,'Gate job','2026-12-01T08:00:00+08:00',now,now);
  db.prepare('INSERT INTO job_offers (id,organisation_id,work_order_id,worker_id,offered_at) VALUES (?,?,?,?,?)').run(offer,A,wo,visa,now);
  assert.equal((await call('POST',`/api/saas/job-offers/${offer}/respond`,cookies.worker,{status:'accepted'})).status,409,'visa holder without VEVO must be blocked');
  const vevoBody={status:'verified',checked_on:'2026-10-20',reference:'VEVO-123',work_rights_expiry:'2030-01-01',consent_confirmed:true};
  assert.equal((await call('PUT',`/api/saas/workers/${visa}/vevo`,cookies.worker,vevoBody)).status,403);
  assert.equal((await call('PUT',`/api/saas/workers/${visa}/vevo`,cookies.manager,{...vevoBody,consent_confirmed:false})).status,400);
  assert.equal((await call('PUT',`/api/saas/workers/${visa}/vevo`,cookies.ownerB,vevoBody)).status,404,'cross-tenant VEVO write');
  assert.equal((await call('PUT',`/api/saas/workers/${visa}/vevo`,cookies.manager,vevoBody)).status,200);
  const w=db.prepare('SELECT vevo_status,vevo_consent_id FROM workers WHERE id=?').get(visa);
  assert.equal(w.vevo_status,'verified');
  assert.equal(db.prepare("SELECT record_type FROM privacy_governance WHERE id=?").get(w.vevo_consent_id).record_type,'consent');
  // VEVO verification must activate the fully qualified synthetic worker.
  const qualified=db.prepare(
    'SELECT status,approved_for_scheduling,work_rights_status FROM workers WHERE id=? AND organisation_id=?'
  ).get(visa,A);
  assert.equal(qualified.status,'active');
  assert.equal(qualified.approved_for_scheduling,1);
  assert.equal(qualified.work_rights_status,'verified');
  assert.equal((await call('POST',`/api/saas/job-offers/${offer}/respond`,cookies.worker,{status:'accepted'})).status,200);

  // 4. channels, signed webhooks, tenant routing
  assert.equal((await call('PUT','/api/saas/comms/channels/email',cookies.manager,{address:'desk@a.example'})).status,403);
  assert.equal((await call('PUT','/api/saas/comms/channels/email',cookies.owner,{address:'desk@a.example'})).status,202);
  assert.equal((await call('PUT','/api/saas/comms/channels/email',cookies.ownerB,{address:'DESK@a.example'})).status,409,'address squatting');
  const mail=(id,over={})=>{const body=JSON.stringify({message_id:id,from:{address:'cust@x.example',name:'Cust'},to:'desk@a.example',subject:'Quote',text:'Hello',...over});const ts=String(Math.floor(Date.now()/1000));return call('POST','/api/webhooks/inbound-email',null,body,{'x-webhook-timestamp':ts,'x-webhook-signature':createHmac('sha256',MAIL_SECRET).update(`${ts}.${body}`).digest('hex')})};
  assert.equal((await mail('m1')).json.routed,false,'pending channel must not route');
  db.prepare("UPDATE comms_channels SET status='active' WHERE organisation_id=? AND channel='email'").run(A);
  const first=await mail('m2');assert.equal(first.status,202);assert.equal(first.json.routed,true);
  assert.equal((await mail('m2')).json.duplicate,true);
  const badBody=JSON.stringify({from:{address:'a@b.co'},to:'desk@a.example'});
  assert.equal((await call('POST','/api/webhooks/inbound-email',null,badBody,{'x-webhook-timestamp':String(Math.floor(Date.now()/1000)),'x-webhook-signature':'0'.repeat(64)})).status,401);
  const oldTs=String(Math.floor(Date.now()/1000)-3600);
  assert.equal((await call('POST','/api/webhooks/inbound-email',null,badBody,{'x-webhook-timestamp':oldTs,'x-webhook-signature':createHmac('sha256',MAIL_SECRET).update(`${oldTs}.${badBody}`).digest('hex')})).status,401,'replay');
  assert.equal((await call('GET','/api/saas/comms/threads',cookies.manager)).status,403,'manager needs owner-assigned inbox access');
  const access=(await call('GET','/api/saas/access/me',cookies.manager)).json.access;
  assert.equal((await call('PUT',`/api/saas/team-accounts/members/${ids.manager}/permissions`,cookies.owner,{mode:'custom',revision:access.revision,grants:[...access.grants,'inbox.read','inbox.create','inbox.edit','inbox.approve']})).status,200);
  const threads=await call('GET','/api/saas/comms/threads',cookies.manager);
  assert.equal(threads.json.threads.length,1);
  assert.equal((await call('GET','/api/saas/comms/threads',cookies.worker)).status,403);
  const tid=threads.json.threads[0].id;
  assert.equal((await call('GET','/api/saas/comms/threads/'+tid,cookies.ownerB)).status,404,'cross-tenant thread read');
  assert.equal((await call('GET','/api/saas/comms/threads/'+tid,cookies.manager)).json.messages.length,1);
  // Webhook verification security
  for(const endpoint of ["whatsapp","meta-messaging"]){
    const prefix="/api/webhooks/"+endpoint+"?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=";
    for(const challenge of ["abc123","123456789","fixture_123-ABC"]){
      const verified=await call("GET",prefix+encodeURIComponent(challenge));
      assert.equal(verified.status,200,endpoint);
      assert.equal(verified.text,challenge);
      assert.ok(verified.headers.get("content-type").startsWith("text/plain"));
      assert.equal(verified.headers.get("x-content-type-options"),"nosniff");
    }
    for(const challenge of ["","<script>alert(1)</script>","a b","abc\n","x".repeat(129)]){
      const refused=await call("GET",prefix+encodeURIComponent(challenge));
      assert.equal(refused.status,403,endpoint+" invalid challenge");
    }
    assert.equal((await call("GET",prefix+"abc&hub.challenge=def")).status,403);
    assert.equal((await call("GET",prefix+"abc&hub.verify_token=verify-me")).status,403);
  }
  // WhatsApp
  assert.equal((await call('GET','/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=verify-me&hub.challenge=abc123')).text,'abc123');
  assert.equal((await call('GET','/api/webhooks/whatsapp?hub.mode=subscribe&hub.verify_token=wrong&hub.challenge=abc123')).status,403);
  const wa=JSON.stringify({entry:[{changes:[{value:{metadata:{display_phone_number:'61400000000',phone_number_id:'phone-a'},contacts:[{wa_id:'61411111111',profile:{name:'Pat'}}],messages:[{id:'wamid.1',from:'61411111111',type:'text',text:{body:'Hi'}}]}}]}]});
  assert.equal((await call('POST','/api/webhooks/whatsapp',null,wa,{'x-hub-signature-256':'sha256='+'0'.repeat(64)})).status,401);
  assert.equal((await call('POST','/api/webhooks/whatsapp',null,wa,{'x-hub-signature-256':'sha256='+createHmac('sha256',META_SECRET).update(wa).digest('hex')})).status,200);
  db.prepare("INSERT INTO comms_channels(organisation_id,channel,address,status,created_at) VALUES (?,'whatsapp','+61400000000','active',?)").run(A,now);
  const phone={id:'phone-a',type:'whatsapp_phone'};
  db.prepare("INSERT OR REPLACE INTO organisation_integrations(organisation_id,provider,display_name,status,capabilities_json,settings_json,updated_at) VALUES (?,'whatsapp','WhatsApp','connected','[]',?,?)").run(A,JSON.stringify({account_confirmed:true,resources:[phone],selected_resources:[phone]}),now);
  const deliverWhatsApp=body=>call('POST','/api/webhooks/whatsapp',null,body,{'x-hub-signature-256':'sha256='+createHmac('sha256',META_SECRET).update(body).digest('hex')});
  await deliverWhatsApp(wa.replace('phone-a','phone-other'));
  assert.equal(db.prepare("SELECT count(*) n FROM comms_threads WHERE organisation_id=? AND channel='whatsapp'").get(A).n,0,'wrong provider phone ID must not route');
  await deliverWhatsApp(wa);
  assert.equal(db.prepare("SELECT count(*) n FROM comms_threads WHERE organisation_id=? AND channel='whatsapp'").get(A).n,1,'confirmed selected phone routes to its own business');
  // Social channels
  assert.equal((await call('PUT','/api/saas/comms/channels/instagram',cookies.owner,{address:'@Acme.Plumbing'})).status,202);
  assert.equal((await call('PUT','/api/saas/comms/channels/facebook',cookies.manager,{address:'12345'})).status,403);
  db.prepare("UPDATE comms_channels SET status='active' WHERE organisation_id=? AND channel='instagram'").run(A);
  const soc=(id,to)=>{const body=JSON.stringify({message_id:id,to,from:{id:'ig_user_9',name:'Sam'},text:'Hi, can I get a quote?'});const ts=String(Math.floor(Date.now()/1000));return call('POST','/api/webhooks/social/instagram',null,body,{'x-webhook-timestamp':ts,'x-webhook-signature':createHmac('sha256',MAIL_SECRET).update(`${ts}.${body}`).digest('hex')})};
  const social=await soc('s1','acme.plumbing');
  assert.equal(social.status,202,'social webhook accepts the fixture email secret as a fallback');
  assert.equal(social.json.routed,true);
  assert.equal((await soc('s1','acme.plumbing')).json.duplicate,true);
  assert.equal((await soc('s2','someone.else')).json.routed,false);
  assert.equal((await call('POST','/api/webhooks/social/myspace',null,'{}',{})).status,404);
  assert.equal((await call('POST','/api/webhooks/social/instagram',null,'{}',{'x-webhook-timestamp':String(Math.floor(Date.now()/1000)),'x-webhook-signature':'0'.repeat(64)})).status,401);
  // voice log API
  assert.equal((await call('POST','/api/saas/comms/voice-logs',cookies.worker,{contact_address:'+61422222222'})).status,403);
  assert.equal((await call('POST','/api/saas/comms/voice-logs',cookies.manager,{contact_address:'+61422222222',summary:'Wants a quote',duration_seconds:90,external_id:'call-1'})).status,201);
  assert.equal((await call('POST','/api/saas/comms/voice-logs',cookies.manager,{contact_address:'+61422222222',summary:'Wants a quote',duration_seconds:90,external_id:'call-1'})).status,200,'voice log idempotent');

  // 5. approvals gate
  assert.equal((await call('POST',`/api/saas/comms/threads/${tid}/draft`,cookies.manager,{})).status,503,'draft needs AI configured');
  const intent=await call('POST','/api/saas/ai/intents',cookies.worker,{intent:'send_message',title:'Message all customers'});
  assert.equal(intent.status,202);assert.equal(intent.json.executed,false);
  assert.equal(db.prepare("SELECT status FROM workspace_approvals WHERE id=?").get(intent.json.approval_id).status,'pending');
  assert.equal((await call('POST','/api/saas/ai/intents',cookies.worker,{intent:'totally_new_action',title:'Unknown'})).json.staged,true,'unknown intents fail closed');
  assert.equal((await call('POST','/api/saas/ai/intents',cookies.worker,{intent:'summarise',title:'Summary'})).json.staged,false);
  assert.equal((await call('POST',`/api/saas/approvals/${intent.json.approval_id}/decision`,cookies.worker,{decision:'approve'})).status,403,'worker must not approve');
  // Use the real creation path so the proposal has a server-owned binding.
  const reply=await call('POST',`/api/saas/comms/unified/threads/${tid}/reply`,cookies.manager,{body:'Draft text'});
  assert.equal(reply.status,201,reply.text);
  const {message_id:msg,approval_id:appr}=reply.json;
  assert.equal((await call('POST',`/api/saas/comms/messages/${msg}/send`,cookies.manager)).status,409,'cannot send before approval');
  assert.equal((await call('POST',`/api/saas/approvals/${appr}/decision`,cookies.ownerB,{decision:'approve'})).status,404,'cross-tenant approval');
  assert.equal((await call('POST',`/api/saas/approvals/${appr}/decision`,cookies.manager,{decision:'approve',edited_payload:{body:'Edited by human'}})).status,200);
  assert.deepEqual(db.prepare('SELECT status,body FROM comms_messages WHERE id=?').get(msg),{status:'approved',body:'Edited by human'});
  assert.equal((await call('POST',`/api/saas/approvals/${appr}/decision`,cookies.manager,{decision:'approve'})).status,404,'double decision');
  const sent=await call('POST',`/api/saas/comms/messages/${msg}/send`,cookies.manager);
  assert.equal(sent.status,409,'email provider is not configured in test');
  assert.equal(db.prepare('SELECT status FROM comms_messages WHERE id=?').get(msg).status,'approved','failed dispatch must stay approved');

  // The inbox exercise is complete; restore the manager role policy for unrelated module contracts.
  assert.equal((await call('PUT',`/api/saas/team-accounts/members/${ids.manager}/permissions`,cookies.owner,{mode:'role',revision:1,grants:[]})).status,200);

  const denied=await call('POST',`/api/saas/comms/messages/${msg}/send`,cookies.owner);
  assert.equal(denied.status,409,'owner cannot use a revoked manager approval');
  assert.match(denied.json.error,/current approval/);
  assert.equal((await call('POST',`/api/saas/comms/unified/threads/${tid}/reply`,cookies.manager,{body:'Revoked'})).status,403);
  assert.equal((await call('POST',`/api/saas/comms/messages/${msg}/send`,cookies.ownerB)).status,404);

  // 6. privacy requests and statutory erasure
  const held=randomUUID(),free=randomUUID(),past=new Date(Date.now()-86400000).toISOString(),future=new Date(Date.now()+86400000*400).toISOString();
  db.prepare("INSERT INTO workers (id,organisation_id,full_name,email,phone,status,fair_work_retain_until,created_at,updated_at) VALUES (?,?,?,?,?,'active',?,?,?)").run(held,A,'Held Person','h@example.test','+61433333333',future,now,now);
  db.prepare("INSERT INTO workers (id,organisation_id,full_name,email,phone,status,fair_work_retain_until,created_at,updated_at) VALUES (?,?,?,?,?,'inactive',?,?,?)").run(free,A,'Free Person','f@example.test','+61444444444',past,now,now);
  assert.equal((await call('POST','/api/saas/privacy/requests',cookies.manager,{request_type:'deletion',worker_id:held,subject_name:'Held'})).status,403);
  const r1=await call('POST','/api/saas/privacy/requests',cookies.admin,{request_type:'deletion',worker_id:held,subject_name:'Held Person'});
  const r2=await call('POST','/api/saas/privacy/requests',cookies.admin,{request_type:'deletion',worker_id:free,subject_name:'Free Person'});
  assert.equal(r1.status,201);
  assert.equal((await call('POST',`/api/saas/privacy/requests/${r1.json.id}/erase`,cookies.admin)).status,403,'erasure is owner-exclusive');
  assert.equal((await call('POST',`/api/saas/privacy/requests/${r1.json.id}/erase`,cookies.ownerB)).status,404);
  assert.equal((await call('POST',`/api/saas/privacy/requests/${r1.json.id}/erase`,cookies.owner)).json.outcome,'retained_by_law');
  assert.equal(db.prepare('SELECT full_name FROM workers WHERE id=?').get(held).full_name,'Held Person','retained record must be untouched');
  assert.equal((await call('POST',`/api/saas/privacy/requests/${r2.json.id}/erase`,cookies.owner)).json.outcome,'erased');
  const erased=db.prepare('SELECT full_name,email,phone FROM workers WHERE id=?').get(free);
  assert.deepEqual(erased,{full_name:'Erased worker',email:null,phone:null});

  // 6b. migration wizard API: dry run, duplicates, role limits, idempotent commit, tenant isolation
  const people=[{Name:'Alice Import',Mail:'alice.import@example.test',Mobile:'0400 111 222',Type:'Full time'},{Name:'Bob Import',Mail:'',Mobile:'',Type:'casual'},{Name:'Alice Import',Mail:'alice.import@example.test',Mobile:'',Type:'part time'},{Name:'',Mail:'bad',Mobile:'',Type:'martian'},{Name:'Existing Person',Mail:'w@example.test',Mobile:'',Type:'casual'}];
  const wmap={full_name:'Name',email:'Mail',phone:'Mobile',employment_type:'Type'};
  assert.equal((await call('POST','/api/saas/migration/preview',cookies.worker,{entity:'workers',mapping:wmap,rows:people})).status,403);
  assert.equal((await call('POST','/api/saas/migration/preview',cookies.manager,{entity:'finance_entries',mapping:{},rows:[{a:1}]})).status,403,'manager cannot import finance');
  const big=await call('POST','/api/saas/migration/preview',cookies.manager,{entity:'workers',mapping:wmap,rows:Array.from({length:1001},(_,i)=>({Name:'N'+i}))});
  assert.equal(big.status,400,'row cap');
  db.prepare(`INSERT OR REPLACE INTO staff_access_policies(organisation_id,user_id,membership_created_at,updated_by,mode,grants_json,updated_at)
    VALUES (?,?,?,?,'custom',?,?)`).run(A,ids.manager,now,ids.owner,'["migration.read","migration.export"]',now);
  assert.equal((await call('GET','/api/saas/data-export',cookies.manager)).status,403);
  for (const step of ['preview','commit']) assert.equal((await call('POST','/api/saas/migration/'+step,cookies.manager,{entity:'workers',mapping:wmap,rows:people,confirm:true})).status,403);
  db.prepare('UPDATE staff_access_policies SET grants_json=? WHERE user_id=?').run('["migration.read","migration.import"]',ids.manager);
  const pv=await call('POST','/api/saas/migration/preview',cookies.manager,{entity:'workers',mapping:wmap,rows:people});
  assert.equal(pv.status,200);assert.equal(pv.json.dry_run,true);
  assert.deepEqual([pv.json.counts.will_create,pv.json.counts.duplicate_in_file,pv.json.counts.invalid,pv.json.counts.duplicate_existing],[2,1,1,1],'counts: 2 new (Alice, Bob), 1 repeat, 1 invalid, 1 existing (w@example.test)');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM workers WHERE organisation_id=? AND email='alice.import@example.test'").get(A).n,0,'dry run must not write');
  assert.equal((await call('POST','/api/saas/migration/commit',cookies.manager,{entity:'workers',mapping:wmap,rows:people})).status,400,'commit needs confirm');
  const done=await call('POST','/api/saas/migration/commit',cookies.manager,{entity:'workers',mapping:wmap,rows:people,confirm:true});
  assert.equal(done.status,201);assert.equal(done.json.created,2);
  const alice=db.prepare("SELECT id,declared_work_status,status,employment_type FROM workers WHERE organisation_id=? AND email='alice.import@example.test'").get(A);
  assert.equal(alice.declared_work_status,'requires_review','imported work rights are never trusted');
  assert.equal(alice.status,'onboarding');assert.equal(alice.employment_type,'full_time');
  assert.ok(db.prepare('SELECT COUNT(*) n FROM worker_documents WHERE worker_id=?').get(alice.id).n>=3,'compliance documents seeded');
  const again=await call('POST','/api/saas/migration/commit',cookies.manager,{entity:'workers',mapping:wmap,rows:people,confirm:true});
  assert.equal(again.json.created,0,'re-import is idempotent');
  const other=await call('POST','/api/saas/migration/preview',cookies.ownerB,{entity:'workers',mapping:wmap,rows:people.slice(0,2)});
  assert.equal(other.json.counts.will_create,2,'other tenant must not see duplicates from this tenant');
  const fin=await call('POST','/api/saas/migration/preview',cookies.admin,{entity:'finance_entries',mapping:{entry_type:'T',category:'C',amount:'A',occurred_on:'D'},rows:[{T:'Income',C:'Sales',A:'$1,250.50',D:'24/10/2026'},{T:'Cost',C:'Fuel',A:'abc',D:'2026-10-01'}]});
  assert.deepEqual([fin.json.counts.will_create,fin.json.counts.invalid],[1,1]);
  assert.equal(fin.json.preview[0].value.amount_cents,125050);assert.equal(fin.json.preview[0].value.occurred_on,'2026-10-24');

  // 7. everything above was audited with request context
  db.prepare('DELETE FROM staff_access_policies WHERE user_id=?').run(ids.manager);
  const audit=db.prepare("SELECT action,ip_address,user_role FROM audit_logs WHERE organisation_id=? AND action IN ('privacy.data_exported','worker.vevo_recorded','privacy.worker_erased','ai.intent_staged','migration.committed')").all(A);
  assert.ok(audit.length>=4);
  assert.ok(audit.every(a=>a.ip_address&&a.user_role),'audit rows need ip and role');
  console.log('SAAS PLATFORM TEST PASSED: envelope, owner-only export, tenant isolation, VEVO gate, signed webhooks, approvals gate, erasure with statutory retention, audit context.');
}finally{
  try{db?.close()}catch{}
  await server.stop();
}

// This script performs its assertions at module scope. Report terminal completion to qualification.
if (!process.exitCode) console.log('OPRUN_QUALIFICATION_SCRIPT_COMPLETE');
