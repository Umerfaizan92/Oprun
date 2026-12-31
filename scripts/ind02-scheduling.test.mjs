import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import Database from 'better-sqlite3';
import {startServer} from './test-server.mjs';
import {seedOwner} from './visual/session.mjs';

test('keyed booking replay returns the same booking and work order', async t=>{
  const s=await startServer(); t.after(()=>s.stop());
  const owner=await seedOwner(s);
  const db=new Database(s.dbPath); t.after(()=>db.close());
  const quote=randomUUID(), now=new Date().toISOString();
  db.prepare(`INSERT INTO tenant_documents(id,organisation_id,kind,title,status,amount_cents,revision,created_by,created_at,updated_at)
    VALUES (?,?,'quote','Fixture accepted quote','accepted',12345,1,?,?,?)`).run(quote,owner.org,owner.uid,now,now);
  const url='/api/saas/pipeline/quotes/'+quote+'/book';
  const key=randomUUID(), body={start_at:'2030-03-31T01:30:00+01:00',revision:1,estimated_hours:2};
  const send=(next=body,command=key,actor=owner)=>s.call('POST',url,{cookie:actor.cookie,body:next,headers:{'Idempotency-Key':command}});
  const results=await Promise.all([send(),send()]);
  assert.equal(results[0].status,201,results[0].text);
  assert.equal(results[1].status,201,results[1].text);
  assert.deepEqual(results[1].json,results[0].json);
  assert.deepEqual((await send()).json,results[0].json);
  assert.equal((await send({...body,estimated_hours:3})).status,409);
  assert.equal((await send(body,randomUUID())).status,409);
  assert.equal((await send(body,'malformed')).status,400);
  const foreign=await seedOwner(s,{email:'ind02-foreign@example.test'});
  assert.equal((await send(body,key,foreign)).status,404);
  assert.deepEqual(db.prepare('SELECT start_at,estimated_hours,price_cents FROM work_orders WHERE organisation_id=?').all(owner.org),
    [{start_at:'2030-03-31T00:30:00.000Z',estimated_hours:2,price_cents:12345}]);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM tenant_documents WHERE source_id=? AND kind='booking'").get(quote).n,1);
});

test('workers cannot accept overlapping known-duration jobs and adjacent slots remain available',async t=>{
  const s=await startServer();t.after(()=>s.stop());
  const actor=await seedOwner(s);
  const db=new Database(s.dbPath);t.after(()=>db.close());
  const now=new Date().toISOString(),worker=randomUUID();
  db.prepare("UPDATE memberships SET role='employee' WHERE user_id=? AND organisation_id=?").run(actor.uid,actor.org);
  db.prepare(`INSERT INTO workers(id,organisation_id,user_id,full_name,status,approved_for_scheduling,declared_work_status,created_at,updated_at)
    VALUES (?,?,?,'Synthetic worker','active',1,'australian_citizen',?,?)`).run(worker,actor.org,actor.uid,now,now);
  db.prepare(`INSERT INTO worker_compliance_requirements
    (id,organisation_id,worker_id,requirement_code,category,label,
     required,status,verification_method,evidence_reference,
     verified_at,created_at,updated_at)
    VALUES (?,?,?,'synthetic_work_rights','work_rights',
    'Synthetic work rights evidence',1,'verified',
    'authorised_review','TEST-FIXTURE-ONLY',?,?,?)`)
    .run(randomUUID(),actor.org,worker,now,now,now);
  const offer=(start,hours,status='awaiting_allocation')=>{
    const job=randomUUID(),id=randomUUID();
    db.prepare(`INSERT INTO work_orders(id,organisation_id,title,start_at,estimated_hours,status,created_at,updated_at)
      VALUES (?,?,'Synthetic service',?,?,?,?,?)`).run(job,actor.org,start,hours,status,now,now);
    db.prepare("INSERT INTO job_offers(id,organisation_id,work_order_id,worker_id,status,offered_at) VALUES (?,?,?,?,'offered',?)")
      .run(id,actor.org,job,worker,now);
    return {job,id};
  };
  const send=({id})=>s.call('POST','/api/saas/job-offers/'+id+'/respond',{cookie:actor.cookie,body:{status:'accepted'}});
  const a=offer('2030-04-01T23:00:00Z',2), b=offer('2030-04-02T00:30:00Z',1);
  const results=await Promise.all([send(a),send(b)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409],JSON.stringify(results));
  const rejected=results[0].status===409?a:b;
  assert.equal(db.prepare('SELECT status FROM job_offers WHERE id=?').get(rejected.id).status,'offered');
  assert.equal((await send(offer('2030-04-02T01:30:00Z',1))).status,200);
  const accepted=results[0].status===200?a:b;
  const manager=await seedOwner(s,{email:'manager-ind02@example.test'});
  db.prepare('UPDATE memberships SET organisation_id=?,role=? WHERE user_id=?').run(actor.org,'manager',manager.uid);
  // F01/F02: unauthorised dispatch must be refused
  // before disclosing the allocation state.
  assert.equal((await s.call('POST','/api/saas/work-orders/'+accepted.job+'/offer',{cookie:manager.cookie,body:{}})).status,403);

  // An authorised owner still receives the scheduling conflict.
  const dispatchOwner=await seedOwner(s,{email:'dispatch-owner-ind02@example.test'});
  db.prepare('UPDATE memberships SET organisation_id=?,role=? WHERE user_id=?')
    .run(actor.org,'owner',dispatchOwner.uid);

  assert.equal((await s.call('POST','/api/saas/work-orders/'+accepted.job+'/offer',{cookie:dispatchOwner.cookie,body:{}})).status,409);
  assert.equal(db.prepare('SELECT status FROM work_orders WHERE id=?').get(accepted.job).status,'allocated');
  assert.equal((await send(offer('2030-04-02T04:00:00Z',1,'cancelled'))).status,409);
  db.prepare("INSERT INTO staff_availability(organisation_id,user_id,status,returns_at,updated_at) VALUES (?,?,'on_leave',?,?)")
    .run(actor.org,actor.uid,'2030-04-02T06:00:00Z',now);
  assert.equal((await send(offer('2030-04-02T05:00:00Z',1))).status,409);
  assert.equal((await send(offer('2030-04-02T06:00:00Z',1))).status,200);
  const after=offer('2030-04-02T08:00:00Z',1);
  db.prepare("UPDATE memberships SET status='suspended' WHERE user_id=?").run(actor.uid);
  assert.ok([401,403].includes((await send(after)).status));
  assert.equal(db.prepare('SELECT status FROM job_offers WHERE id=?').get(after.id).status,'offered');
});
