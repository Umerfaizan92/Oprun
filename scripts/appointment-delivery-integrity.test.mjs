import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { createIntegrationRuntime } from '../src/integration-runtime.js';

import {startServer} from './test-server.mjs';
import {seedOwner} from './visual/session.mjs';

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

test('Durable appointment reminder delivery integrity',
  {timeout:120000},async t=>{

  // This fixture exercises real transport formatting against
  // a loopback mock, never a live provider or recipient.
  const {networkInterfaces}=await import('node:os');
  assert.deepEqual(Object.keys(networkInterfaces()),['lo']);

  const calls=[];
  let pending=null;
  let mode='hold';

  const mock=http.createServer((req,res)=>{
    let body='';

    req.on('data',chunk=>body+=chunk);

    req.on('end',()=>{
      const data=body?JSON.parse(body):{};

      if(req.url!=='/resend/emails'){
        res.writeHead(200,{
          'content-type':'application/json'
        });

        res.end(JSON.stringify({
          data:{id:'synthetic-sms'}
        }));

        return;
      }

      assert.equal(
        req.headers.authorization,
        'Bearer synthetic-tenant-email'
      );
      calls.push(data);

      if(mode==='hold'){
        pending=res;
        return;
      }

      res.writeHead(200,{
        'content-type':'application/json'
      });

      res.end(JSON.stringify(
        mode==='missing'?{}:{
          id:'synthetic-email-'+calls.length
        }
      ));
    });
  });

  await new Promise(r=>
    mock.listen(0,'127.0.0.1',r)
  );

  const mb='http://127.0.0.1:'+
    mock.address().port;

  let server;
  let db;

  t.after(async()=>{
    if(pending&&!pending.writableEnded)
      pending.destroy();

    db?.close();

    if(server)await server.stop();

    mock.closeAllConnections?.();

    await new Promise(r=>mock.close(r));
  });

  const env = {
    INTEGRATION_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex')
  };

  server=await startServer({
    ...env,
    COMMS_MOCK_BASE: mb,
    NODE_OPTIONS: '--import=./scripts/comms-loopback.mjs',
    APPOINTMENT_SWEEP_MS:'250',
    RESEND_API_BASE_URL:mb+'/resend',
    RESEND_API_KEY:'re_test',
    SAAS_VERIFY_FROM:'Synthetic <noreply@example.test>',
    TELNYX_API_KEY:'',
    PLATFORM_RECEIPT_DISPATCH:'0'
  });

  const owner=await seedOwner(server,{
    business:'Synthetic Delivery Qualification'
  });

  const other=await seedOwner(server,{
    business:'Synthetic Foreign Tenant',
    email:'foreign-delivery@example.test'
  });

  db=new Database(server.dbPath);
  db.pragma('busy_timeout = 5000');


  const integrations = await server.call(
    'GET',
    '/api/saas/integrations/self-service',
    { cookie: owner.cookie }
  );

  assert.equal(integrations.status, 200, integrations.text);

  const token_bundle = createIntegrationRuntime({env}).encryptBundle({
    email: {
      api_key: 'synthetic-tenant-email',
      sender: 'office@harbour.example'
    }
  });

  const transport = {
    email: {
      status: 'verified',
      sender: 'office@harbour.example'
    }
  };

  assert.equal(db.prepare(
    "UPDATE organisation_integrations SET status='connected',settings_json=? WHERE organisation_id=? AND provider='email_sms'"
  ).run(JSON.stringify({
    tenant_transport: true,
    token_bundle,
    transport
  }), owner.org).changes, 1);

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
    'customer@appointment.localhost',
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
    calls[0].to,
    ['customer@appointment.localhost']
  );

  assert.ok(
    calls[0].text.includes(
      appointment(first).reminder_text
    ),
    'Provider text must contain the approved reminder'
  );

  assert.match(
    calls[0].html,
    /Interrupted transmission/
  );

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

  pending.writeHead(200,{
    'content-type':'application/json'
  });

  pending.end('{}');
  pending=null;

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

  await sleep(1200);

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
    calls[1].to,
    ['customer@appointment.localhost']
  );

  assert.ok(
    calls[1].text.includes(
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

  await sleep(1200);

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
      'customer@appointment.localhost',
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

  await sleep(1500);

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
