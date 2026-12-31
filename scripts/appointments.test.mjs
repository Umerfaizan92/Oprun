// T-184: appointments, the business calendar, suggested times, clash checks, video links, reminders and team alerts.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { createIntegrationRuntime } from '../src/integration-runtime.js';

import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';
import { zonedToUtc } from '../src/appointments.js';

test('zonedToUtc converts a local business time to UTC across time zones and daylight saving', () => {
  assert.equal(zonedToUtc('2030-01-10', 9, 0, 'Australia/Perth').toISOString(), '2030-01-10T01:00:00.000Z');
  assert.equal(zonedToUtc('2030-01-10', 9, 0, 'Australia/Sydney').toISOString(), '2030-01-09T22:00:00.000Z');
  assert.equal(zonedToUtc('2030-07-10', 9, 0, 'Australia/Sydney').toISOString(), '2030-07-09T23:00:00.000Z');
});

test('appointments: calendar, free times, clashes, video link, approved reminder simulated once, team alert', async (t) => {
  const calls = [];
  const mock = http.createServer((req, res) => { let b = ''; req.on('data', (c) => { b += c; }); req.on('end', () => { calls.push({ auth: req.headers.authorization, path: req.url, body: b ? JSON.parse(b) : null }); res.writeHead(200, { 'content-type': 'application/json' }); res.end(JSON.stringify(req.url === '/resend/emails' ? { id: 'em-' + calls.length } : { data: { id: 'sms-' + calls.length } })); }); });
  await new Promise((r) => mock.listen(0, '127.0.0.1', r)); const mb = `http://127.0.0.1:${mock.address().port}`;
  const env = {
    INTEGRATION_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex')
  };

  const s = await startServer({
    ...env,
    COMMS_MOCK_BASE: mb,
    NODE_OPTIONS: '--import=./scripts/comms-loopback.mjs',
    APPOINTMENT_SWEEP_MS: '500', RESEND_API_BASE_URL: mb + '/resend', RESEND_API_KEY: 're_test', SAAS_VERIFY_FROM: 'Harbour <noreply@example.test>', TELNYX_API_BASE_URL: mb + '/telnyx', TELNYX_API_KEY: 'k', TELNYX_FROM_NUMBER: '+61400000000', PLATFORM_SMS_FOR_BUSINESSES: '1' });
  t.after(async () => { await s.stop(); await new Promise((r) => mock.close(r)); });
  const owner = await seedOwner(s, { business: 'Harbour Plumbing' });
  const O = (m, u, b) => s.call(m, u, { cookie: owner.cookie, body: b });
  const db = new Database(s.dbPath); const cust = crypto.randomUUID(), at = new Date().toISOString();

  const integrations = await s.call(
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

  db.prepare("UPDATE organisations SET timezone='Australia/Perth' WHERE id=?").run(owner.org);
  db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,email,phone,status,source,created_at,updated_at) VALUES (?,?,?,?,?,'current','manual',?,?)").run(cust, owner.org, 'Sam Lee', 'sam@example.org', '0412 345 678', at, at);
  db.close();
  // Suggested free times on a future weekday in the business's hours.
  const day = new Date(Date.now() + 7 * 864e5); while ([0, 6].includes(day.getUTCDay())) day.setUTCDate(day.getUTCDate() + 1);
  const date = day.toISOString().slice(0, 10);
  let r = await O('GET', `/api/saas/appointments/slots?date=${date}&duration=60`);
  assert.equal(r.status, 200, r.text); assert.ok(r.json.slots.length > 0); assert.equal(r.json.slots[0].start, zonedToUtc(date, 8, 0, 'Australia/Perth').toISOString());
  // Video appointment gets a meeting and guest link; the reminder text is previewed and approved by ticking.
  const first = r.json.slots[0].start;
  const originalReminder={
    customer_id:cust,
    title:'Quote review',
    kind:'video',
    starts_at:first,
    duration_min:60,
    remind_customer:true,
    remind_channel:'email',
    remind_before_min:1440,
    staff_before_min:30
  };

  r=await O('POST','/api/saas/appointments/preview',originalReminder);

  assert.equal(r.status,200,r.text);
  assert.equal(r.json.recipient,'sam@example.org');

  const token=r.json.approval_token;

  assert.ok(token);
  assert.match(token,/^[0-9]{13}[.][a-f0-9]{64}$/);

  const tamperedToken=token.slice(0,-1)+
    (token.endsWith('0')?'1':'0');

  const tampered=await O('POST','/api/saas/appointments',{
    ...originalReminder,
    approve_reminder:true,
    reminder_approval_token:tamperedToken
  });

  assert.equal(tampered.status,400);

  console.log('PASS: Tampered approval signature refused');

  const changed=await O('POST','/api/saas/appointments',{
    ...originalReminder,
    title:'Changed message',
    approve_reminder:true,
    reminder_approval_token:token
  });

  assert.equal(changed.status,400);

  const wrongRecipient=await O('POST','/api/saas/appointments',{
    ...originalReminder,
    contact_email:'different@example.test',
    approve_reminder:true,
    reminder_approval_token:token
  });

  assert.equal(wrongRecipient.status,400);

  console.log('PASS: Changed message and recipient refused');
  assert.match(r.json.text, /Reminder from Harbour Plumbing: Quote review on .* Join the video call/);
  const unapproved=await O('POST','/api/saas/appointments',{
    customer_id:cust,
    title:'Unapproved reminder',
    kind:'video',
    starts_at:first,
    remind_customer:true,
    remind_channel:'email'
  });

  assert.equal(unapproved.status,400);

  r=await O('POST','/api/saas/appointments',{
    ...originalReminder,
    approve_reminder:true,
    reminder_approval_token:token
  });
  assert.equal(r.status, 201, r.text); assert.match(r.json.appointment.link, /\/saas\/meet\.html\?m=.+#t=/); assert.equal(r.json.appointment.reminder, 'scheduled');
  const apptId = r.json.appointment.id;

  const replay=await O('POST','/api/saas/appointments',{
    ...originalReminder,
    approve_reminder:true,
    reminder_approval_token:token,
    allow_overlap:true
  });

  assert.equal(replay.status,409,replay.text);
  assert.match(replay.json.error,/already been used/i);

  const replayDb=new Database(s.dbPath,{readonly:true});

  try{
    assert.equal(replayDb.prepare(
      'SELECT COUNT(*) n FROM appointment_approval_consumptions WHERE appointment_id=? AND organisation_id=?'
    ).get(apptId,owner.org).n,1);

    assert.equal(replayDb.prepare(
      'SELECT COUNT(*) n FROM appointments WHERE organisation_id=? AND title=?'
    ).get(owner.org,originalReminder.title).n,1);
  }finally{
    replayDb.close();
  }

  console.log('PASS: Approval replay refused without duplicate appointment');

  // The same time now shows as taken, and booking over it needs confirmation.
  r = await O('GET', `/api/saas/appointments/slots?date=${date}&duration=60`); assert.notEqual(r.json.slots[0].start, first);
  r = await O('POST', '/api/saas/appointments', { title: 'Site visit', starts_at: first, duration_min: 30 });
  assert.equal(r.status, 409); assert.match(r.json.error, /overlaps "Quote review"/);
  assert.equal((await O('POST', '/api/saas/appointments', { title: 'Site visit', starts_at: first, duration_min: 30, allow_overlap: true })).status, 201);
  // Reminders need a contact for the channel.
  assert.equal((await O('POST', '/api/saas/appointments', { title: 'Call back', kind: 'phone', starts_at: new Date(Date.now() + 9 * 864e5).toISOString(), remind_customer: true, approve_reminder: true, remind_channel: 'sms' })).status, 400);
  // Calendar shows it; another business sees nothing.
  const from = new Date(Date.now()).toISOString(), to = new Date(Date.now() + 30 * 864e5).toISOString();
  r = await O('GET', `/api/saas/calendar?from=${from}&to=${to}`); assert.equal(r.json.events.filter((e) => e.type === 'appointment').length, 2);
  const other = await seedOwner(s, { business: 'Other Co', email: 'other-cal@other.example.test' });
  assert.equal((await s.call('GET', `/api/saas/calendar?from=${from}&to=${to}`, { cookie: other.cookie })).json.events.length, 0);
  assert.equal((await s.call('PATCH', `/api/saas/appointments/${apptId}`, { cookie: other.cookie, body: { status: 'cancelled' } })).status, 404);
  // Rescheduling invalidates the original customer reminder approval.
  const soon=new Date(Date.now()+20*6e4).toISOString();

  const moved=await O('PATCH',`/api/saas/appointments/${apptId}`,{
    starts_at:soon,
    allow_overlap:true
  });

  assert.equal(moved.status,200,moved.text);
  assert.equal(moved.json.reminderApprovalInvalidated,true);

  await new Promise(res=>setTimeout(res,2500));

  assert.equal(
    calls.filter(c=>c.path==='/resend/emails').length,
    0,
    'Rescheduled appointment must not send an obsolete approved reminder'
  );

  const checkDb=new Database(s.dbPath,{readonly:true});

  try{
    const changed=checkDb.prepare(
      'SELECT remind_customer,reminded_at,reminder_error FROM appointments WHERE id=? AND organisation_id=?'
    ).get(apptId,owner.org);

    assert.equal(changed.remind_customer,0);
    assert.equal(changed.reminded_at,null);
    assert.match(changed.reminder_error,/approval invalidated/i);
  }finally{
    checkDb.close();
  }

  console.log('PASS: Rescheduling invalidates customer reminder approval');

  const alerts=(await O('GET','/api/saas/notifications'))
    .json.notifications.filter(n=>n.kind==='appointment');

  assert.equal(alerts.length,1);
  assert.match(alerts[0].title,/Video call at .*: Quote review/);

  console.log('PASS: Internal team alerts remain operational');

  // A separately approved, unchanged appointment must send exactly once.
  const approvedStart=new Date(Date.now()+40*6e4).toISOString();

  const deliveryBody={
    customer_id:cust,
    title:'Approved reminder delivery',
    kind:'video',
    starts_at:approvedStart,
    duration_min:30,
    remind_customer:true,
    approve_reminder:true,
    remind_channel:'email',
    remind_before_min:1440,
    staff_before_min:0,
    allow_overlap:true
  };

  const deliveryPreview=await O(
    'POST','/api/saas/appointments/preview',deliveryBody
  );

  assert.equal(deliveryPreview.status,200,deliveryPreview.text);

  const approved=await O('POST','/api/saas/appointments',{
    ...deliveryBody,
    reminder_approval_token:deliveryPreview.json.approval_token
  });

  assert.equal(approved.status,201,approved.text);

  const approvedId=approved.json.appointment.id;

  await new Promise(res=>setTimeout(res,2500));

  const sent=calls.filter(c=>c.path==='/resend/emails');

   assert.equal(sent.length,0,
     'Synthetic reminder must not reach the provider');

   const simulatedDb=new Database(s.dbPath,{readonly:true});

   try{
     const attempt=simulatedDb.prepare(
       'SELECT * FROM appointment_reminder_attempts WHERE appointment_id=? AND organisation_id=?'
     ).get(approvedId,owner.org);

     assert.equal(attempt.state,'submitted');
     assert.match(attempt.provider_reference,/^simulated-/);

     const row=simulatedDb.prepare(
       'SELECT reminded_at,reminder_error,reminder_text FROM appointments WHERE id=? AND organisation_id=?'
     ).get(approvedId,owner.org);

     assert.equal(row.reminded_at,null);
     assert.equal(row.reminder_error,null);
     assert.match(row.reminder_text,/Join the video call/);
   }finally{
     simulatedDb.close();
   }

   await new Promise(res=>setTimeout(res,1500));

  assert.equal(
    calls.filter(c=>c.path==='/resend/emails').length,
    0,
    'Repeated sweeps must not resend the reminder'
  );

  r=await O('GET',`/api/saas/calendar?from=${from}&to=${to}`);

  assert.equal(
    r.json.events.find(e=>e.id===approvedId).reminder,
    'simulated'
  );

  console.log('PASS: Approved reminder simulated without provider transmission');

  assert.equal(
    (await O('PATCH',`/api/saas/appointments/${approvedId}`,{
      status:'cancelled'
    })).status,
    200
  );

  assert.equal(
    (await O('PATCH',`/api/saas/appointments/${approvedId}`,{
      status:'scheduled'
    })).status,
    409,
    'Cancelled appointment cannot be reopened'
  );

  console.log('PASS: Closed appointment reopening refused');

  const reapprovalBody={
    remind_channel:'email',
    remind_before_min:60
  };

  const repreview=await O(
    'POST',
    `/api/saas/appointments/${apptId}/reminder-preview`,
    reapprovalBody
  );

  assert.equal(repreview.status,200,repreview.text);
  assert.equal(repreview.json.recipient,'sam@example.org');
  assert.match(repreview.json.text,/Join the video call/);

  const missingApproval=await O(
    'POST',
    `/api/saas/appointments/${apptId}/reminder-approve`,
    reapprovalBody
  );

  assert.equal(missingApproval.status,400);

  const reapproved=await O(
    'POST',
    `/api/saas/appointments/${apptId}/reminder-approve`,
    {
      ...reapprovalBody,
      approve_reminder:true,
      reminder_approval_token:repreview.json.approval_token
    }
  );

  assert.equal(reapproved.status,200,reapproved.text);

  await new Promise(res=>setTimeout(res,2500));

  assert.equal(
    calls.filter(c=>c.path==='/resend/emails').length,
    0,
    'Fresh approval authorises the rescheduled reminder'
  );

  const verifyDb=new Database(s.dbPath,{readonly:true});

  try{
    const row=verifyDb.prepare(
      'SELECT * FROM appointments WHERE id=? AND organisation_id=?'
    ).get(apptId,owner.org);

    assert.equal(row.reminded_at,null);
     assert.equal(row.reminder_error,null);

     const attempt=verifyDb.prepare(
       'SELECT * FROM appointment_reminder_attempts WHERE appointment_id=? AND organisation_id=?'
     ).get(apptId,owner.org);

     assert.equal(attempt.state,'submitted');
     assert.match(attempt.provider_reference,/^simulated-/);

    assert.equal(verifyDb.prepare(
      'SELECT COUNT(*) n FROM appointments WHERE organisation_id=? AND title=?'
    ).get(owner.org,originalReminder.title).n,1);

    assert.equal(verifyDb.prepare(
      'SELECT COUNT(*) n FROM appointment_approval_consumptions WHERE appointment_id=? AND organisation_id=?'
    ).get(apptId,owner.org).n,2);
  }finally{
    verifyDb.close();
  }

  const repeatedApproval=await O(
    'POST',
    `/api/saas/appointments/${apptId}/reminder-approve`,
    {
      ...reapprovalBody,
      approve_reminder:true,
      reminder_approval_token:repreview.json.approval_token
    }
  );

  assert.equal(repeatedApproval.status,409);

  console.log('PASS: Existing appointment reapproved without duplication');
  console.log('PASS: Reapproved reminder simulated without external delivery');
  console.log('PASS: Repeated reapproval refused');

  // Cancelling closes the video room.
  assert.equal((await O('PATCH', `/api/saas/appointments/${apptId}`, { status: 'cancelled' })).status, 200);
  r = await O('GET', `/api/saas/calendar?from=${from}&to=${to}`); assert.equal(r.json.events.some((e) => e.id === apptId), false);
});
