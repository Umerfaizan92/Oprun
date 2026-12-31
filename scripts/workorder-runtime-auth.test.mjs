import { startServer } from './test-server.mjs';
import {createHash,randomBytes,randomUUID} from 'node:crypto';
import assert from 'node:assert/strict';
import Database from 'better-sqlite3';

const server=await startServer({JOBS_DISABLED:'1',SAAS_VERIFICATION_TEST_MODE:'0'});
const {base,dbPath}=server;
let db=null;
try{
  db=new Database(dbPath);
  const now=new Date().toISOString(), expires=new Date(Date.now()+3600000).toISOString();
  const a=randomUUID(),b=randomUUID();
  const org=db.prepare('INSERT INTO organisations (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)');
  org.run(a,'RBAC Test A','rbac-test-a-'+a,now,now);
  org.run(b,'RBAC Test B','rbac-test-b-'+b,now,now);
  const insertUser=db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)');
  const insertMembership=db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)');
  const insertSession=db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)');
  const cookies={}; const userIds={};
  for(const role of ['worker','director','manager','owner','admin','super_admin','other_owner']){
    const userId=randomUUID(), tenant=role==='other_owner'?b:a, memberRole=role==='other_owner'?'owner':role;
    const token=randomBytes(24).toString('hex');
    insertUser.run(userId,role+'-'+userId+'@example.test',role,'not-used','not-used',now,now);
    insertMembership.run(tenant,userId,memberRole,now);
    insertSession.run(randomUUID(),userId,createHash('sha256').update(token).digest('hex'),expires,now,now);
    cookies[role]='fp_session='+token;userIds[role]=userId;
  }
  const workerId=randomUUID();
  db.prepare('INSERT INTO workers (id,organisation_id,user_id,full_name,status,declared_work_status,created_at,updated_at) VALUES (?,?,?,?,?,\'australian_citizen\',?,?)')
    .run(workerId,a,userIds.worker,'Assigned Worker','active',now,now);
  db.prepare("UPDATE workers SET approved_for_scheduling=1,work_rights_status='verified' WHERE id=? AND organisation_id=?").run(workerId,a);
  db.prepare(`INSERT INTO worker_compliance_requirements
    (id,organisation_id,worker_id,requirement_code,category,label,
     required,status,verification_method,evidence_reference,
     verified_at,created_at,updated_at)
    VALUES (?,?,?,'synthetic_work_rights','work_rights',
    'Synthetic work rights evidence',1,'verified',
    'authorised_review','TEST-FIXTURE-ONLY',?,?,?)`)
    .run(randomUUID(),a,workerId,now,now,now);
  const workOrder=db.prepare('INSERT INTO work_orders (id,organisation_id,title,start_at,created_at,updated_at) VALUES (?,?,?,?,?,?)');
  const assigned=randomUUID(), hidden=randomUUID(), otherTenant=randomUUID();
  workOrder.run(assigned,a,'Assigned order','2026-11-01T08:00:00+08:00',now,now);
  workOrder.run(hidden,a,'Unassigned order','2026-11-02T08:00:00+08:00',now,now);
  workOrder.run(otherTenant,b,'Other tenant order','2026-11-03T08:00:00+08:00',now,now);
  const ownOffer=randomUUID();
  db.prepare('INSERT INTO job_offers (id,organisation_id,work_order_id,worker_id,offered_at) VALUES (?,?,?,?,?)')
    .run(ownOffer,a,assigned,workerId,now);

  async function request(route,role=null,method='GET',body=undefined){
    const headers={};
    if(role)headers.Cookie=cookies[role];
    if(body!==undefined)headers['Content-Type']='application/json';
    const response=await fetch(base+route,{method,headers,body:body===undefined?undefined:JSON.stringify(body)});
    const result=await response.json().catch(()=>null);
    return {status:response.status,body:result};
  }
  async function check(route,role,method,body,status){
    const response=await request(route,role,method,body);
    assert.equal(response.status,status,method+' '+route+' ('+role+'): '+JSON.stringify(response.body));
    return response.body;
  }
  const payload={title:'New work order',start_at:'2026-11-04T08:00:00+08:00',required_workers:1,required_level:1,required_skills:[]};
  await check('/api/saas/work-orders',null,'POST',payload,401);
  await check('/api/saas/finance',null,'GET',undefined,401);
  for(const role of ['worker','director']){
    await check('/api/saas/work-orders',role,'POST',payload,403);
    await check('/api/saas/work-orders/'+assigned+'/offer',role,'POST',{},403);
  }
  // F01/F02: unattributed operational writes remain owner-only.
  await check('/api/saas/work-orders','owner','POST',payload,201);

  // Use a separate dispatch fixture so the unassigned
  // visibility control remains genuinely unassigned.
  const dispatchJob=randomUUID();

  workOrder.run(dispatchJob,a,'Dispatch control order',
    '2030-11-05T08:00:00+08:00',now,now);

  await check('/api/saas/work-orders/'+dispatchJob+'/offer',
    'owner','POST',{},200);

  const beforeDenied=db.prepare(
    'SELECT COUNT(*) n FROM work_orders WHERE organisation_id=?'
  ).get(a).n;

  const offersBefore=db.prepare(
    'SELECT COUNT(*) n FROM job_offers WHERE organisation_id=?'
  ).get(a).n;

  for(const role of ['admin','manager','super_admin']){
    await check('/api/saas/work-orders',role,'POST',payload,403);
    await check('/api/saas/work-orders/'+hidden+'/offer',role,'POST',{},403);
  }

  assert.equal(db.prepare(
    'SELECT COUNT(*) n FROM work_orders WHERE organisation_id=?'
  ).get(a).n,beforeDenied);

  assert.equal(db.prepare(
    'SELECT COUNT(*) n FROM job_offers WHERE organisation_id=?'
  ).get(a).n,offersBefore);
  for(const role of ['worker','director','manager']){
    await check('/api/saas/finance',role,'GET',undefined,403);
    await check('/api/saas/finance',role,'POST',
      {entry_type:'expense',category:'Test',amount:2,occurred_on:'2026-10-24'},403);
  }
  for(const role of ['owner','admin','super_admin']){
    await check('/api/saas/finance',role,'GET',undefined,200);
    await check('/api/saas/finance',role,'POST',
      {entry_type:'expense',category:'Test',amount:2,occurred_on:'2026-10-24'},201);
  }
  const own=await check('/api/saas/work-orders','worker','GET',undefined,200);
  const explicitlyOffered=db.prepare(`
    SELECT DISTINCT work_order_id AS id
    FROM job_offers
    WHERE organisation_id=? AND worker_id=?
      AND status IN ('offered','accepted')
  `).all(a,workerId).map(x=>x.id).sort();

  assert.deepEqual(explicitlyOffered,[assigned,dispatchJob].sort());

  assert.deepEqual(own.jobs.map(x=>x.id).sort(),explicitlyOffered,
    'workers must only see explicitly offered orders');

  assert.ok(!own.jobs.some(x=>x.id===hidden));
  assert.ok(!own.jobs.some(x=>x.id===otherTenant));
  const manager=await check('/api/saas/work-orders','manager','GET',undefined,200);
  assert.equal(manager.availability.full_history,false);
  assert.equal(manager.availability.dispatch,false);
  assert.equal(manager.availability.job_media,false);
  assert.deepEqual(manager.jobs,[],
    'manager without exact grants cannot inspect unattributed jobs');

  for(const role of ['admin','super_admin']){
    const restricted=await check('/api/saas/work-orders',role,'GET',undefined,200);
    assert.equal(restricted.availability.full_history,false);
    assert.deepEqual(restricted.jobs,[]);
  }

  const ownerOrders=await check('/api/saas/work-orders','owner','GET',undefined,200);
  assert.ok(ownerOrders.jobs.some(x=>x.id===hidden));
  assert.ok(ownerOrders.jobs.every(x=>x.organisation_id===a));

  const offered=own.jobs.find(x=>x.id===assigned);
  assert.equal(offered.own_offer,true);
  assert.equal(offered.offer_id,ownOffer);
  assert.equal(offered.can_dispatch,false);
  assert.equal(offered.can_view_media,false);

  for(const field of [
    'customer_id','price_cents','paid_cents',
    'materials_cents','labour_rate_cents',
    'owing_cents','address'
  ]){
    assert.equal(Object.hasOwn(offered,field),false,
      'restricted worker projection must not expose '+field);
  }
  await check('/api/saas/job-offers/'+ownOffer+'/respond','manager','POST',{status:'accepted'},404);
  await check('/api/saas/job-offers/'+ownOffer+'/respond','other_owner','POST',{status:'accepted'},404);
  // A custom jobs.read policy permits responding to an
  // explicitly owned offer, not creating or dispatching jobs.
  const permissionPath='/api/saas/team-accounts/members/'+userIds.worker+'/permissions';

  const policy=await check(permissionPath,'owner','GET',undefined,200);

  await check(permissionPath,'owner','PUT',{
    mode:'custom',
    revision:policy.policy.revision,
    grants:['jobs.read']
  },200);

  await check('/api/saas/work-orders','worker','POST',payload,403);
  await check('/api/saas/work-orders/'+assigned+'/offer','worker','POST',{},403);

  await check('/api/saas/job-offers/'+ownOffer+'/respond','worker','POST',{status:'accepted'},200);
  await check('/api/saas/job-offers/'+ownOffer+'/respond','worker','POST',{status:'declined'},409);
  await check('/api/saas/work-orders/'+assigned+'/offer','other_owner','POST',{},404);
  await check('/api/saas/finance','other_owner','POST',
    {entry_type:'revenue',category:'Cross tenant',amount:2,occurred_on:'2026-10-24',work_order_id:assigned},400);
  const other=await check('/api/saas/work-orders','other_owner','GET',undefined,200);
  assert.ok(other.jobs.every(x=>x.organisation_id===b),'other workspace must be isolated');
  console.log('WORK ORDER RUNTIME RBAC PASSED: 7 roles, tenant isolation, assigned visibility, offer ownership, finance restrictions.');
}catch(e){
  console.error('WORK ORDER RUNTIME RBAC FAILED:',e?.stack||e);
  process.exitCode=1;
}finally{
  if(db)db.close();
  await server.stop();
}

// This script performs its assertions at module scope. Report terminal completion to qualification.
if (!process.exitCode) console.log('OPRUN_QUALIFICATION_SCRIPT_COMPLETE');
