
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import express from 'express';
import { installAppointments } from '../src/appointments.js';

const sleep=ms=>new Promise(r=>setTimeout(r,ms));

async function waitFor(fn,label,timeout=12000){
  const deadline=Date.now()+timeout;
  while(Date.now()<deadline){
    const value=await fn();
    if(value)return value;
    await sleep(100);
  }
  throw new Error('Timed out: '+label);
}

test('HTTP appointment reconciliation with injected provider outcomes',
  {timeout:120000},async t=>{

  const db=new Database(':memory:');
  const app=express();
  app.use(express.json());

  const calls=[];
  const audits=[];
  let pending=null;
  let mode='hold';

  const identity=()=>({
    org:crypto.randomUUID(),
    uid:crypto.randomUUID(),
    session:crypto.randomUUID(),
    cookie:'fixture='+crypto.randomUUID()
  });

  const owner=identity();
  const other=identity();

  const sessions=new Map([
    [owner.cookie,owner],
    [other.cookie,other]
  ]);

  db.exec(`
    CREATE TABLE organisations(
      id TEXT PRIMARY KEY,
      name TEXT,
      display_name TEXT,
      timezone TEXT,
      country TEXT
    );

    CREATE TABLE tenant_customers(
      id TEXT PRIMARY KEY,
      organisation_id TEXT NOT NULL,
      name TEXT,
      email TEXT,
      phone TEXT,
      status TEXT,
      source TEXT,
      created_at TEXT,
      updated_at TEXT
    );
  `);

  for(const actor of [owner,other]){
    db.prepare(`
      INSERT INTO organisations
      VALUES(?,? ,NULL,'Australia/Perth','AU')
    `).run(actor.org,'Synthetic Business');
  }

  const requireSaasUser=(req,res,next)=>{
    const actor=sessions.get(req.headers.cookie);

    if(!actor)
      return res.status(401).json({ok:false});

    req.saas={
      organisation_id:actor.org,
      user_id:actor.uid,
      session_id:actor.session,
      role:'owner'
    };

    next();
  };

  const requireSaasRole=(...roles)=>(req,res,next)=>{
    if(!roles.includes(req.saas?.role))
      return res.status(403).json({ok:false});
    next();
  };

  const runtime=installAppointments(app,{
    db,
    env:{
      APPOINTMENT_SWEEP_MS:'2147483647',
      SAAS_SESSION_SECRET:
        crypto.randomBytes(32).toString('hex')
    },
    requireSaasUser,
    requireSaasRole,
    authorizeMutation:req=>
      req.saas?.role==='owner' &&
      [owner.org,other.org].includes(
        req.saas.organisation_id
      ),
    saasAudit:(...args)=>audits.push(args.slice(1)),
    dispatch:async payload=>{
      assert.equal(payload.organisation_id,owner.org);
      assert.equal(payload.purpose,'appointment_reminder');
      assert.equal(payload.channel,'email');

      calls.push(structuredClone(payload));

      if(mode==='hold')
        return new Promise(resolve=>{pending=resolve});

      if(mode==='missing')return null;

      return 'accepted-fixture-'+calls.length;
    }
  });

  const listener=await new Promise(resolve=>{
    const s=app.listen(0,'127.0.0.1',()=>resolve(s));
  });

  const base='http://127.0.0.1:'+listener.address().port;

  const server={
    async call(method,url,{cookie,body}={}){
      const headers={'Content-Type':'application/json'};
      if(cookie)headers.Cookie=cookie;

      const response=await fetch(base+url,{
        method,headers,
        ...(body===undefined?{}:{
          body:JSON.stringify(body)
        })
      });

      const text=await response.text();
      return {
        status:response.status,
        text,
        json:JSON.parse(text)
      };
    }
  };

  const sweeps=[];

  function sweep(){
    const task=runtime.sweep();
    sweeps.push(task);
    return task;
  }

  t.after(async()=>{
    if(pending){
      pending(null);
      pending=null;
    }

    await Promise.allSettled(sweeps);

    listener.closeAllConnections?.();
    await new Promise(resolve=>listener.close(resolve));
    db.close();
  });

  const anonymous=await server.call(
    'GET','/api/saas/calendar'
  );
  assert.equal(anonymous.status,401);

  const invalid=await server.call(
    'GET','/api/saas/calendar',
    {cookie:'fixture=invalid'}
  );
  assert.equal(invalid.status,401);

  const customer=crypto.randomUUID();
  const stamp=new Date().toISOString();

  db.prepare(`
    INSERT INTO tenant_customers(
      id,organisation_id,name,email,phone,
      status,source,created_at,updated_at
    ) VALUES(
      ?,?,?,?,?,
      'current','manual',?,?
    )
  `).run(
    customer,owner.org,
    'Synthetic Customer',
    'customer@example.org',
    '0412345678',
    stamp,stamp
  );

  const O=(method,url,body)=>
    server.call(method,url,{
      cookie:owner.cookie,body
    });

  const F=(method,url,body)=>
    server.call(method,url,{
      cookie:other.cookie,body
    });

  const attempt=id=>db.prepare(`
    SELECT * FROM appointment_reminder_attempts
    WHERE organisation_id=? AND appointment_id=?
  `).get(owner.org,id);

  const appointment=id=>db.prepare(`
    SELECT * FROM appointments
    WHERE organisation_id=? AND id=?
  `).get(owner.org,id);

  async function create(title,minutes=40){
    const body={
      customer_id:customer,
      title,
      kind:'phone',
      starts_at:new Date(
        Date.now()+minutes*60000
      ).toISOString(),
      duration_min:30,
      remind_customer:true,
      remind_channel:'email',
      remind_before_min:1440,
      staff_before_min:0,
      allow_overlap:true
    };

    const preview=await O(
      'POST',
      '/api/saas/appointments/preview',
      body
    );

    assert.equal(preview.status,200,preview.text);

    const result=await O(
      'POST',
      '/api/saas/appointments',
      {
        ...body,
        approve_reminder:true,
        reminder_approval_token:
          preview.json.approval_token
      }
    );

    assert.equal(result.status,201,result.text);

    return result.json.appointment.id;
  }

  const reapproval={
    remind_channel:'email',
    remind_before_min:60
  };

  async function previewAgain(id){
    return O(
      'POST',
      '/api/saas/appointments/'+id+
        '/reminder-preview',
      reapproval
    );
  }

  async function calendarState(id){
    const from=new Date(
      Date.now()-86400000
    ).toISOString();

    const to=new Date(
      Date.now()+3*86400000
    ).toISOString();

    const r=await O(
      'GET',
      '/api/saas/calendar?from='+from+'&to='+to
    );

    assert.equal(r.status,200,r.text);

    return r.json.events.find(
      event=>event.id===id
    )?.reminder;
  }

  // Scenario 1: provider request remains in flight.
  const first=await create('Interrupted transmission');
  const firstSweep=sweep();

  await waitFor(
    ()=>pending,
    'provider request held'
  );

  assert.equal(attempt(first).state,'claimed');
  assert.equal(appointment(first).reminded_at,null);

  assert.equal(
    calls[0].subject,
    'Reminder: Interrupted transmission'
  );

  assert.deepEqual(
    calls[0].contact_address,
    'customer@example.org'
  );

  assert.ok(
    calls[0].body.includes(
      appointment(first).reminder_text
    ),
    'Provider text must contain the approved reminder'
  );

  assert.equal(
    calls[0].body,
    appointment(first).reminder_text
  );
  assert.equal(calls[0].id,attempt(first).id);

  console.log(
    'PASS: Approved subject, recipient and reminder content preserved'
  );

  assert.equal(
    await calendarState(first),
    'delivery_uncertain'
  );

  assert.equal(
    (await previewAgain(first)).status,
    409
  );

  console.log(
    'PASS: In-flight attempt is not reported as sent'
  );

  // Scenario 2: reschedule while transmission is pending.
  const moved=await O(
    'PATCH',
    '/api/saas/appointments/'+first,
    {
      starts_at:new Date(
        Date.now()+75*60000
      ).toISOString(),
      allow_overlap:true
    }
  );

  assert.equal(moved.status,200,moved.text);
  assert.equal(attempt(first).state,'claimed');

  assert.equal(
    (await previewAgain(first)).status,
    409
  );

  assert.equal(
    await calendarState(first),
    'delivery_uncertain'
  );

  console.log(
    'PASS: Rescheduling preserves in-flight protection'
  );

  // Scenario 3: another tenant cannot alter the attempt.
  const foreign=await F(
    'PATCH',
    '/api/saas/appointments/'+first,
    {status:'cancelled'}
  );

  assert.equal(foreign.status,404);

  const foreignApproval=await F(
    'POST',
    '/api/saas/appointments/'+first+
      '/reminder-preview',
    reapproval
  );

  assert.equal(foreignApproval.status,404);

  console.log(
    'PASS: Foreign tenant cannot mutate or reapprove'
  );

  // Scenario 4: provider returns no acceptance reference.
  mode='missing';

  pending(null);
  pending=null;
  await firstSweep;

  await waitFor(
    ()=>attempt(first)?.state==='uncertain',
    'missing provider reference reconciliation'
  );

  assert.equal(appointment(first).reminded_at,null);

  assert.match(
    appointment(first).reminder_error,
    /could not be confirmed/i
  );

  assert.equal(
    await calendarState(first),
    'delivery_uncertain'
  );

  const movedAgain=await O(
    'PATCH',
    '/api/saas/appointments/'+first,
    {
      starts_at:new Date(
        Date.now()+90*60000
      ).toISOString(),
      allow_overlap:true
    }
  );

  assert.equal(movedAgain.status,200);

  assert.match(
    appointment(first).reminder_error,
    /could not be confirmed/i
  );

  assert.equal(
    (await previewAgain(first)).status,
    409
  );

  await sweep();

  assert.equal(calls.length,1);

  console.log(
    'PASS: Missing provider reference blocks replay'
  );

  console.log(
    'PASS: Further rescheduling preserves uncertainty'
  );

  // Scenario 5: confirmed provider submission.
  mode='success';

  const second=await create(
    'Confirmed provider submission',100
  );

  await sweep();

  await waitFor(
    ()=>attempt(second)?.state==='submitted',
    'confirmed provider submission'
  );

  assert.ok(attempt(second).provider_reference);
  assert.ok(appointment(second).reminded_at);

  assert.equal(
    calls[1].subject,
    'Reminder: Confirmed provider submission'
  );

  assert.deepEqual(
    calls[1].contact_address,
    'customer@example.org'
  );

  assert.ok(
    calls[1].body.includes(
      appointment(second).reminder_text
    )
  );

  console.log(
    'PASS: Confirmed submission preserves approved message'
  );

  assert.equal(
    await calendarState(second),
    'sent'
  );

  assert.equal(
    (await previewAgain(second)).status,
    409
  );

  await sweep();

  assert.equal(calls.length,2);

  console.log(
    'PASS: Provider confirmation required before sent state'
  );

  console.log(
    'PASS: Confirmed submission cannot be replayed'
  );

  // Scenario 6: simulate a persisted unresolved claim.
  const interrupted=crypto.randomUUID();
  const revision=new Date().toISOString();

  db.transaction(()=>{
    db.prepare(`
      INSERT INTO appointments(
        id,organisation_id,customer_id,
        contact_name,contact_email,title,
        kind,starts_at,duration_min,status,
        remind_customer,remind_channel,
        remind_before_min,reminder_text,
        staff_before_min,created_at,updated_at
      ) VALUES(
        ?,?,?,?,?,?,
        'phone',?,30,'scheduled',
        1,'email',1440,?,
        0,?,?
      )
    `).run(
      interrupted,owner.org,customer,
      'Synthetic Customer',
      'customer@example.org',
      'Persisted interrupted claim',
      new Date(Date.now()+120*60000).toISOString(),
      'Synthetic approved reminder',
      revision,revision
    );

    db.prepare(`
      INSERT INTO appointment_reminder_attempts(
        id,organisation_id,appointment_id,
        appointment_revision,channel,state,claimed_at
      ) VALUES(?,?,?,?,'email','claimed',?)
    `).run(
      crypto.randomUUID(),
      owner.org,interrupted,revision,revision
    );
  }).immediate();

  await sweep();
  await sweep();

  assert.equal(calls.length,2);

  assert.equal(
    attempt(interrupted).state,
    'claimed'
  );

  assert.equal(
    await calendarState(interrupted),
    'delivery_uncertain'
  );

  assert.equal(
    (await previewAgain(interrupted)).status,
    409
  );

  console.log(
    'PASS: Persisted unresolved claim cannot be replayed'
  );

  assert.equal(
    db.prepare(`
      SELECT COUNT(*) n
      FROM appointment_reminder_attempts
      WHERE organisation_id=?
    `).get(owner.org).n,
    3
  );

  assert.equal(
    db.prepare(`
      SELECT COUNT(*) n
      FROM appointment_reminder_attempts
      WHERE organisation_id=?
    `).get(other.org).n,
    0
  );

  console.log(
    'PASS: Tenant-bound durable attempt ledger'
  );
});
