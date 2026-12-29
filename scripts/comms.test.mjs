// Phase 07 end to end through the real server, with a local stand-in for the Telnyx and Resend APIs (the real
// providers cannot be reached from the test machine). Webhooks are signed with Ed25519 exactly as Telnyx signs them.
import test from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import crypto from 'node:crypto';
import { createIntegrationRuntime } from '../src/integration-runtime.js';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedSyntheticZeroRates } from './synthetic-rates.mjs';
import { seedOwner } from './visual/session.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
async function mockProviders() {
  const calls = [], failFor = new Set();
  const server = http.createServer((req, res) => {
    let body = ''; req.on('data', (c) => { body += c; }); req.on('end', () => {
      let j = {}; try { j = JSON.parse(body || '{}'); } catch { /* not json */ }
      calls.push({ path: req.url, method: req.method, body: j, auth: req.headers.authorization });
      const send = (status, o) => { res.writeHead(status, { 'content-type': 'application/json' }); res.end(JSON.stringify(o)); };
      if ([...failFor].some((f) => req.url.includes(f) || JSON.stringify(j).includes(f))) return send(422, { errors: [{ detail: 'Mock provider refused this request' }] });
      if (req.url === '/telnyx/messages') return send(200, { data: { id: 'sms-' + crypto.randomUUID() } });
      if (req.url.startsWith('/telnyx/calls/')) return send(200, { data: { result: 'ok' } });
      if (req.url === '/resend/emails') return send(200, { id: 'em-' + crypto.randomUUID() });
      send(404, { error: 'unknown' });
    });
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = `http://127.0.0.1:${server.address().port}`;
  return { base, calls, failFor, close: () => new Promise((r) => server.close(r)) };
}
async function setup() {
  const mock = await mockProviders();
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  const raw = publicKey.export({ format: 'der', type: 'spki' }).subarray(-32).toString('base64');
  const env = { INTEGRATION_ENCRYPTION_KEY:crypto.randomBytes(32).toString('hex') };
  const s = await startServer({ ...env, COMMS_MOCK_BASE:mock.base, NODE_OPTIONS:'--import=./scripts/comms-loopback.mjs', TELNYX_API_BASE_URL: mock.base + '/telnyx', RESEND_API_BASE_URL: mock.base + '/resend', TELNYX_API_KEY: 'test-telnyx-key', TELNYX_PUBLIC_KEY: raw, TELNYX_PHONE_NUMBER: '+61800000000', TELNYX_FROM_NUMBER: '+61400000000', TELNYX_AI_ASSISTANT_ID: 'assistant-test', RESEND_API_KEY: 're_test_key', RESEND_WEBHOOK_SECRET: 'whsec_' + Buffer.from('comms-test-secret-0123456789abcdef').toString('base64'), SAAS_VERIFY_FROM: 'Oprun <noreply@example.test>', PLATFORM_MAIL_FROM: 'Oprun <hello@example.test>', SUPERPRO_POSTAL_ADDRESS: 'PO Box 1, Perth WA 6000' });
  seedSyntheticZeroRates(s.dbPath);
  const owner = await seedOwner(s, { business: 'Harbour Plumbing Pty Ltd' });
  const O = (m, u, b) => s.call(m, u, { cookie: owner.cookie, body: b });
  await O('PUT', '/api/saas/seo/profile', { business_name: 'Harbour Plumbing', services: ['Blocked drains', 'Hot water repairs'], areas: ['Fremantle', 'Cottesloe'], phone: '0400 111 222', website_url: '' });
  await O('GET','/api/saas/integrations/self-service');
  const db = new Database(s.dbPath), now = new Date().toISOString();
  const token_bundle=createIntegrationRuntime({env}).encryptBundle({
    sms:{api_key:'synthetic-tenant-sms',number:'+61400000000',public_key:raw},
    email:{api_key:'synthetic-tenant-email',sender:'office@harbour.example'}
  });
  const transport={sms:{status:'verified',number:'+61400000000'},email:{status:'verified',sender:'office@harbour.example'}};
  assert.equal(db.prepare("UPDATE organisation_integrations SET status='connected',settings_json=? WHERE organisation_id=? AND provider='email_sms'")
    .run(JSON.stringify({tenant_transport:true,token_bundle,transport}),owner.org).changes,1);
  db.prepare("UPDATE organisations SET abn='51824753556', address_formatted='1 Beach Rd, Fremantle WA 6160' WHERE id=?").run(owner.org);
  for (const [ch, addr] of [['sms', '+61400000000'], ['voice', '+61861110000']]) db.prepare("INSERT INTO comms_channels(organisation_id,channel,address,status,activated_at,created_at) VALUES (?,?,?,'active',?,?)").run(owner.org, ch, addr, now, now);
  db.close();
  const hook = async (event_type, payload, id = crypto.randomUUID()) => {
    const body = JSON.stringify({ data: { id, event_type, payload } }), ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto.sign(null, Buffer.from(`${ts}|${body}`), privateKey).toString('base64');
    const r = await fetch(s.base + '/api/webhooks/telnyx', { method: 'POST', headers: { 'content-type': 'application/json', 'telnyx-signature-ed25519': sig, 'telnyx-timestamp': ts }, body });
    assert.equal(r.status, 200, await r.text()); await sleep(150); return id;
  };
  const sql = (q, ...a) => { const d = new Database(s.dbPath); try { return /^\s*select/i.test(q) ? d.prepare(q).all(...a) : d.prepare(q).run(...a); } finally { d.close(); } };
  return { s, mock, owner, O, hook, sql, stop: async () => { await s.stop(); await mock.close(); } };
}
const sms = (from, text) => ({ from: { phone_number: from }, to: [{ phone_number: '+61400000000' }], text, id: 'in-' + crypto.randomUUID() });
const approveRun = async (O, runId) => { const ap = (await O('GET', '/api/saas/approvals')).json.approvals.find((a) => a.automation_run_id === runId); assert.ok(ap, 'approval exists'); const d = await O('POST', `/api/saas/approvals/${ap.id}/decision`, { decision: 'approve' }); assert.equal(d.status, 200, d.text); return ap; };

test('linking is atomic across connections, rejects conflicts and requires independent CRM and finance grants', async t => {
  const { s, owner, O, hook, sql, stop } = await setup();
  t.after(stop);
  const other = await seedOwner(s,{email:'other-link@example.test',business:'Other Link'});
  await hook('message.received',sms('+61412345678','Hi there'));
  const [{id}] = sql('SELECT id FROM comms_threads WHERE organisation_id=?',owner.org);
  const url = `/api/saas/comms/unified/threads/${id}/link`;
  const link = body => O('POST',url,body);
  const now = new Date().toISOString();
  const doc = org => {
    const did = crypto.randomUUID();
    sql("INSERT INTO tenant_documents(id,organisation_id,kind,title,status,created_by,created_at,updated_at) VALUES (?,?,'invoice','Fixture','issued','test',?,?)",did,org,now,now);
    return did;
  };
  const invoice = doc(owner.org), foreign = doc(other.org);
  const create = {create_customer:{},create_enquiry:{}};
  const counts = () => ['tenant_customers','tenant_documents'].map(table=>sql(`SELECT count(*) n FROM ${table} WHERE organisation_id=?`,owner.org)[0].n);
  assert.equal((await link({})).status,400);
  assert.equal((await link({customer_id:crypto.randomUUID(),create_customer:{}})).status,400);
  assert.equal((await link({create_enquiry:{},invoice_id:foreign})).status,409);
  assert.equal((await link({enquiry_id:invoice})).status,409);
  assert.equal((await s.call('POST',url,{cookie:other.cookie,body:create})).status,404);
  sql("UPDATE memberships SET role='manager' WHERE user_id=?",owner.uid);
  sql(`INSERT INTO staff_access_policies(organisation_id,user_id,membership_created_at,mode,grants_json,updated_by,updated_at)
    SELECT organisation_id,user_id,created_at,'custom',?,user_id,? FROM memberships WHERE user_id=?`,
    JSON.stringify(['inbox.read','inbox.create','inbox.edit']),now,owner.uid);
  for (const input of [create,{create_enquiry:{}},{customer_id:crypto.randomUUID()},{enquiry_id:crypto.randomUUID()},{invoice_id:invoice}])
    assert.equal((await link(input)).status,403);
  sql("UPDATE memberships SET role='owner' WHERE user_id=?",owner.uid);
  assert.deepEqual(counts(),[0,1]);
  sql("CREATE TRIGGER stop_link BEFORE UPDATE ON comms_thread_meta BEGIN SELECT RAISE(ABORT,'fixture failure'); END");
  assert.equal((await link(create)).status,500);
  sql('DROP TRIGGER stop_link');
  assert.deepEqual(counts(),[0,1]);
  const results=await Promise.all([link(create),link(create)]);
  assert.deepEqual(results.map(r=>r.status).sort(),[200,409]);
  assert.equal((await link(create)).status,409);
  const linked=results.find(r=>r.status===200).json;
  assert.equal((await link({customer_id:linked.customer_id,enquiry_id:linked.enquiry_id,invoice_id:invoice})).status,200);
  assert.deepEqual(counts(),[1,2]);
  const db=new Database(s.dbPath), writer=new Database(s.dbPath,{timeout:0});
  t.after(()=>{db.close();writer.close()});
  const { createCommsService }=await import('../src/comms/service.js');
  const service=createCommsService({db});
  assert.equal(service.linkFromInbox(owner.org,id,{invoice_id:invoice},owner.uid,()=>{
    assert.ok(db.inTransaction);
    assert.throws(()=>writer.prepare("UPDATE tenant_documents SET status='void' WHERE id=?").run(invoice),{code:'SQLITE_BUSY'});
    return false;
  }).status,403);
  writer.prepare("UPDATE tenant_documents SET status='void' WHERE id=?").run(invoice);
  assert.equal((await link({invoice_id:invoice})).status,409);
  assert.deepEqual(counts(),[1,2]);
});

test('accepted reply with a failed tracking write cannot be resent or reported sent', async t => {
  const { O, hook, sql, stop, mock } = await setup();
  t.after(stop);
  await hook('message.received',sms('+61412345678','Hi'));
  const [{id}]=sql('SELECT id FROM comms_threads');
  const draft=(await O('POST',`/api/saas/comms/unified/threads/${id}/reply`,{body:'One reply'})).json;
  assert.equal((await O('POST',`/api/saas/approvals/${draft.approval_id}/decision`,{decision:'approve'})).status,200);
  sql("CREATE TRIGGER stop_tracking BEFORE INSERT ON communication_deliveries BEGIN SELECT RAISE(IGNORE); END");
  const send=()=>O('POST',`/api/saas/comms/messages/${draft.message_id}/send`,{});
  assert.equal((await send()).status,502);
  assert.equal((await send()).status,409);
  assert.equal(sql('SELECT status FROM comms_messages WHERE id=?',draft.message_id)[0].status,'failed');
  assert.equal(sql('SELECT state FROM comms_reply_delivery WHERE message_id=?',draft.message_id)[0].state,'reconciliation_required');
  const thread=await O('GET',`/api/saas/comms/unified/threads/${id}`);
  assert.equal(thread.json.messages.find(m=>m.id===draft.message_id).status,'reconciliation_required');
  assert.deepEqual(mock.calls.filter(c=>c.path==='/telnyx/messages').map(c=>c.auth),['Bearer synthetic-tenant-sms']);
});

test('manual and scheduled sends both stop on withdrawal, and uncertain scheduled replies stay held',async t=>{
  const {O,hook,sql,stop,mock}=await setup();t.after(stop);
  await hook('message.received',sms('+61412345678','Hi'));
  const [{id}]=sql('SELECT id FROM comms_threads');
  const draft=async scheduled=>{
    const r=await O('POST',`/api/saas/comms/unified/threads/${id}/reply`,{body:'Synthetic reply',send_at:scheduled?new Date().toISOString():null});
    assert.equal(r.status,201,r.text);
    assert.equal((await O('POST',`/api/saas/approvals/${r.json.approval_id}/decision`,{decision:'approve'})).status,200);
    return r.json.message_id;
  };
  const due=()=>O('POST','/api/saas/comms/unified/send-due',{});
  const uncertain=await draft(true);
  sql("CREATE TRIGGER stop_scheduled_tracking BEFORE INSERT ON communication_deliveries BEGIN SELECT RAISE(IGNORE); END");
  assert.equal((await due()).json.sent,0);
  sql('DROP TRIGGER stop_scheduled_tracking');
  assert.equal(sql('SELECT state FROM comms_message_schedule WHERE message_id=?',uncertain)[0].state,'reconciliation_required');
  const manual=await draft(false),scheduled=await draft(true);
  assert.equal((await O('POST','/api/saas/comms/consents',{channel:'sms',address:'+61412345678',status:'withdrawn',evidence:'Synthetic withdrawal'})).status,201);
  assert.equal((await O('POST',`/api/saas/comms/messages/${manual}/send`,{})).status,409);
  assert.equal((await due()).json.sent,0);
  assert.equal(sql('SELECT state FROM comms_message_schedule WHERE message_id=?',scheduled)[0].state,'failed');
  assert.deepEqual(mock.calls.filter(c=>c.path==='/telnyx/messages').map(c=>c.auth),['Bearer synthetic-tenant-sms']);
});

test('reply authorisation, rollback, exact approval and one-use delivery', async t => {
  const { s, owner, O, hook, sql, stop, mock } = await setup();
  t.after(stop);
  await hook('message.received', sms('+61412345678', 'Please call tomorrow'));
  const [{ id }] = sql('SELECT id FROM comms_threads WHERE organisation_id=?', owner.org);
  const reply = extra => O('POST', `/api/saas/comms/unified/threads/${id}/reply`, { body:'Original', ...extra });
  const decide = (a, edited_payload) => O('POST', `/api/saas/approvals/${a}/decision`, { decision:'approve', edited_payload });
  const send = m => O('POST', `/api/saas/comms/messages/${m}/send`, {});
  const counts = () => ['comms_messages','workspace_approvals','workspace_approval_events','comms_bindings','comms_message_schedule']
    .map(table => sql(`SELECT count(*) n FROM ${table}`)[0].n);
  const before = counts();
  const db = new Database(s.dbPath);
  t.after(() => db.close());
  const { createCommsService } = await import('../src/comms/service.js');
  let active = true;
  const service = createCommsService({ db, aiAvailable:() => true, aiReply:async () => {
    await Promise.resolve();
    active = false;
    return 'Synthetic AI draft';
  } });
  await assert.rejects(service.reply(owner.org,id,{use_ai:true},{saas:{user_id:owner.uid}},assert.fail,
    () => { assert.ok(db.inTransaction); return active; }), {status:403});
  assert.equal(active,false);
  assert.deepEqual(counts(),before);
  const send_at = new Date().toISOString();
  for (const table of ['comms_message_schedule','workspace_approvals','comms_bindings']) {
    sql(`CREATE TRIGGER stop_insert BEFORE INSERT ON ${table} BEGIN SELECT RAISE(ABORT,'fixture failure'); END`);
    assert.equal((await reply({send_at})).status,500);
    sql('DROP TRIGGER stop_insert');
    assert.deepEqual(counts(),before);
  }
  const {message_id:m, approval_id:a} = (await reply()).json;
  assert.equal((await decide(a,{body:'Changed',to:'+61400000001'})).status,409);
  sql("UPDATE comms_threads SET contact_address='changed' WHERE id=?",id);
  assert.equal((await decide(a)).status,409);
  sql("UPDATE comms_threads SET contact_address='+61412345678' WHERE id=?",id);
  sql("UPDATE comms_messages SET approval_id=NULL WHERE id=?",m);
  assert.equal((await decide(a)).status,409);
  sql('UPDATE comms_messages SET approval_id=? WHERE id=?',a,m);
  const draft = JSON.parse(sql('SELECT draft_payload_json FROM workspace_approvals WHERE id=?',a)[0].draft_payload_json);
  const patch = edited_payload => O('PATCH',`/api/saas/approvals/${a}`,{edited_payload});
  assert.equal((await patch({...draft,channel:'email'})).status,400);
  assert.equal((await patch({...draft,body:'Authorised'})).status,200);
  assert.equal((await decide(a)).status,200);
  assert.equal((await decide(a)).status,404);
  sql("UPDATE comms_messages SET body='Changed' WHERE id=?",m);
  assert.equal((await send(m)).status,409);
  sql("UPDATE comms_messages SET body='Authorised' WHERE id=?",m);
  assert.equal((await send(m)).status,200);
  sql("UPDATE comms_messages SET status='approved' WHERE id=?",m);
  assert.equal((await send(m)).status,409);
  const scheduled = (await reply({send_at})).json;
  assert.equal((await decide(scheduled.approval_id)).status,200);
  sql("UPDATE comms_message_schedule SET send_at='2000-01-01T00:00:00.000Z' WHERE message_id=?",scheduled.message_id);
  assert.equal((await O('POST','/api/saas/comms/unified/send-due',{})).json.sent,0);
  assert.equal(mock.calls.filter(c => c.path === '/telnyx/messages').length,1);
});

test('unified inbox: inbound SMS is categorised, scored, linked and escalated; STOP suppresses; replies need approval and can be scheduled', async (t) => {
  const { s, mock, owner, O, hook, sql, stop } = await setup(); t.after(stop);
  sql("INSERT INTO tenant_customers(id,organisation_id,name,phone,status,source,created_at,updated_at) VALUES (?,?,?,?,'current','manual',?,?)", crypto.randomUUID(), owner.org, 'Riley Quinn', '0412 345 678', new Date().toISOString(), new Date().toISOString());
  await hook('message.received', sms('+61412345678', 'Hi, how much for a quote to fix a blocked drain in Fremantle? Tomorrow would be good.'));
  let r = await O('GET', '/api/saas/comms/unified?folder=inbox');
  assert.equal(r.status, 200, r.text);
  const item = r.json.items.find((i) => i.address === '+61412345678');
  assert.ok(item, JSON.stringify(r.json.items));
  assert.equal(item.ai.category, 'quote'); assert.equal(item.ai.lead_band, 'hot'); assert.ok(item.links.customer_id, 'linked to the existing customer by phone');
  const th = (await O('GET', `/api/saas/comms/unified/threads/${item.id}`)).json;
  assert.equal(item.unread,true);
  const mark=message_id=>O('POST',`/api/saas/comms/unified/threads/${item.id}/read`,{message_id});
  assert.equal((await mark(crypto.randomUUID())).json.marked,false);
  assert.equal((await mark(th.messages[0].id)).json.marked,true);
  const unread=async()=> (await O('GET','/api/saas/comms/unified')).json.items.find(i=>i.id===item.id).unread;
  assert.equal(await unread(),false);
  assert.ok(th.meta.lead_reasons.some((x) => /Blocked drains/.test(x))); assert.equal(th.customer.name, 'Riley Quinn');
  assert.ok((await O('GET', '/api/saas/comms/unified/suggestions')).json.leads.some((l) => l.thread_id === item.id && l.basis === 'estimate'), 'a hot lead without an enquiry is suggested');
  // Conversation to CRM: create an enquiry from it.
  r = await O('POST', `/api/saas/comms/unified/threads/${item.id}/link`, { create_enquiry: {} });
  assert.equal(r.status, 200, r.text); assert.ok(r.json.enquiry_id);
  assert.equal((await O('GET', '/api/saas/comms/unified?folder=inbox&view=enquiries')).json.items.length, 1);

  // Complaint with legal wording: urgent escalation and a notification.
  await hook('message.received', sms('+61499000111', 'This is unacceptable, the leak is worse. I will go to Fair Trading if not fixed!!'));
  const sug = (await O('GET', '/api/saas/comms/unified/suggestions')).json;
  assert.ok(sug.escalations.some((e) => e.level === 'urgent' && e.reasons.some((x) => /legal|regulator/.test(x))));
  assert.ok(sql("SELECT COUNT(*) n FROM user_notifications WHERE organisation_id=? AND kind='comms_escalation'", owner.org)[0].n >= 1);
  // Spam goes to Spam; a repeated message is flagged as a duplicate.
  await hook('message.received', sms('+61488000222', 'Get backlinks for your site, rank #1 on Google, telegram me'));
  assert.equal((await O('GET', '/api/saas/comms/unified?folder=spam')).json.items.length, 1);
  await hook('message.received', sms('+61412345678', 'Hi, how much for a quote to fix a blocked drain in Fremantle? Tomorrow would be good.'));
  assert.ok(sql("SELECT duplicates_json FROM comms_thread_meta WHERE thread_id=?", item.id)[0].duplicates_json.includes('repeated_message'));
  assert.equal((await mark(th.messages[0].id)).json.marked,false);
  assert.equal(await unread(),true);
  // STOP: suppressed straight away.
  await hook('message.received', sms('+61477000333', 'STOP'));
  assert.equal(sql("SELECT reason FROM marketing_suppressions WHERE owner_key=? AND address='+61477000333'", owner.org)[0].reason, 'stop_reply');

  // Reply: drafted from a template, waits for approval, then sends through the SMS provider.
  r = await O('POST', `/api/saas/comms/unified/threads/${item.id}/reply`, {});
  assert.equal(r.status, 201, r.text); assert.equal(r.json.method, 'template'); assert.match(r.json.body, /Hi Riley/);
  assert.equal((await O('POST', `/api/saas/comms/messages/${r.json.message_id}/send`, {})).status, 409, 'not before approval');
  await O('POST', `/api/saas/approvals/${r.json.approval_id}/decision`, { decision: 'approve' });
  const before = mock.calls.filter((c) => c.path === '/telnyx/messages').length;
  // A refusal says why and the message stays ready to try again.
  mock.failFor.add('/telnyx/messages');
  const refused = await O('POST', `/api/saas/comms/messages/${r.json.message_id}/send`, {});
  assert.equal(refused.status, 502); assert.match(refused.json.error, /Telnyx refused the message: Mock provider refused this request/);
  mock.failFor.delete('/telnyx/messages');
  const before2 = mock.calls.filter((c) => c.path === '/telnyx/messages').length;
  assert.equal((await O('POST', `/api/saas/comms/messages/${r.json.message_id}/send`, {})).status, 200);
  assert.equal(before2, before + 1);
  const sent = mock.calls.filter((c) => c.path === '/telnyx/messages');
  assert.equal(sent.length, before + 2); assert.equal(sent.at(-1).body.to, '+61412345678');
  assert.ok((await O('GET', '/api/saas/comms/unified?folder=sent')).json.items.some((i) => i.id === r.json.message_id));
  const receipt=async()=> (await O('GET',`/api/saas/comms/unified/threads/${item.id}`)).json.messages.find(m=>m.id===r.json.message_id).receipt_status;
  assert.equal(await receipt(),null);
  sql("UPDATE communication_deliveries SET status='delivered' WHERE organisation_id=? AND source_id=?",owner.org,'reply:'+r.json.message_id);
  assert.equal(await receipt(),'delivered');
  // Scheduled reply: appears in Scheduled, goes out after approval once due; a failure lands in Failed.
  const at = new Date(Date.now() + 1200).toISOString();
  r = await O('POST', `/api/saas/comms/unified/threads/${item.id}/reply`, { body: 'We can come tomorrow at 9am.', send_at: at });
  assert.equal(r.status, 201, r.text);
  assert.ok((await O('GET', '/api/saas/comms/unified?folder=scheduled')).json.items.some((i) => i.id === r.json.message_id));
  await O('POST', `/api/saas/approvals/${r.json.approval_id}/decision`, { decision: 'approve' });
  assert.equal((await O('POST', '/api/saas/comms/unified/send-due', {})).json.sent, 0, 'not before its time');
  await sleep(1300);
  assert.equal((await O('POST', '/api/saas/comms/unified/send-due', {})).json.sent, 1);
  mock.failFor.add('We cannot make it');
  r = await O('POST', `/api/saas/comms/unified/threads/${item.id}/reply`, { body: 'We cannot make it today, sorry.', send_at: new Date(Date.now() + 1000).toISOString() });
  await O('POST', `/api/saas/approvals/${r.json.approval_id}/decision`, { decision: 'approve' }); await sleep(1100);
  await O('POST', '/api/saas/comms/unified/send-due', {});
  assert.ok((await O('GET', '/api/saas/comms/unified?folder=failed')).json.items.some((i) => i.id === r.json.message_id), 'a provider refusal shows in Failed');
  // Archive, separation and permissions.
  assert.equal((await O('POST', `/api/saas/comms/unified/threads/${item.id}/move`, { folder: 'archived' })).status, 200);
  assert.ok((await O('GET', '/api/saas/comms/unified?folder=archived')).json.items.some((i) => i.id === item.id));
  const other = await seedOwner(s, { business: 'Other Co', email: 'other@other.example.test' });
  assert.equal((await s.call('GET', `/api/saas/comms/unified/threads/${item.id}`, { cookie: other.cookie })).status, 404);
  assert.equal((await s.call('GET', '/api/saas/comms/unified', { cookie: other.cookie })).json.items.length, 0);
});

test('website contact form creates an enquiry and an inbox conversation, records consent only when ticked, ignores bots', async (t) => {
  const { s, owner, O, sql, stop } = await setup(); t.after(stop);
  let r = await fetch(`${s.base}/api/public/contact/${owner.slug}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Sam Lee', email: 'sam@lee.example.test', message: 'Can you service my hot water system next week?', marketing_consent: true }) });
  assert.equal(r.status, 201, await r.text());
  assert.equal(sql("SELECT COUNT(*) n FROM tenant_documents WHERE organisation_id=? AND kind='enquiry' AND channel='website'", owner.org)[0].n, 1);
  assert.equal(sql("SELECT status FROM marketing_consents WHERE owner_key=? AND address='sam@lee.example.test'", owner.org)[0].status, 'granted');
  const items = (await O('GET', '/api/saas/comms/unified?folder=inbox&view=enquiries')).json.items;
  assert.ok(items.some((i) => i.channel === 'website' && i.links.enquiry_id));
  r = await fetch(`${s.base}/api/public/contact/${owner.slug}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: new URLSearchParams({ name: 'Kim Park', phone: '0400 222 333', message: 'Quote for drains please', return_to: `/sites/${owner.slug}/contact` }), redirect: 'manual' });
  assert.equal(r.status, 303); assert.match(r.headers.get('location'), /form=sent/);
  assert.equal(sql("SELECT COUNT(*) n FROM marketing_consents WHERE owner_key=? AND address LIKE '%400222333'", owner.org)[0].n, 0, 'no consent without the box ticked');
  r = await fetch(`${s.base}/api/public/contact/${owner.slug}`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'Bot', email: 'bot@spam.example.test', message: 'Buy now buy now', website: 'http://spam' }) });
  assert.equal(r.status, 201); assert.equal(sql("SELECT COUNT(*) n FROM tenant_customers WHERE email='bot@spam.example.test'")[0].n, 0, 'honeypot submissions are dropped quietly');
  assert.equal((await fetch(`${s.base}/api/public/contact/no-such-business`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ name: 'X Y', email: 'x@y.example.test', message: 'Hello there' }) })).status, 404);
});

test('voice: routed per number, STRICT consent (no capture), transfer or apology, duplicates, tenant isolation', async (t) => {
  const { s, mock, owner, O, hook, sql, stop } = await setup(); t.after(stop);
  const rp = await O('PUT', '/api/saas/receptionist-profile', { greeting: 'Thanks for calling Harbour Plumbing, how can I help?', knowledge: 'We clear blocked drains and repair hot water systems in Fremantle and Cottesloe.', hours: '24/7', timezone: 'Australia/Perth', revision: 0 });
  assert.equal(rp.status, 200, rp.text);
  const cmd = (id, action) => mock.calls.filter((c) => c.path === `/telnyx/calls/${id}/actions/${action}`);
  // OD-CONSENT-01 STRICT / OD-VOICE-02 (661726d4): without reviewed consent wording for the caller's language there is no
  // transcription, AI assistant or recording. Calls are still answered per number, duplicates ignored, refusals recorded,
  // and the caller always gets a transfer (open hours) or the apology, never silence.
  const capture = (id) => ['transcription_start', 'ai_assistant_start', 'record_start', 'streaming_start'].flatMap((a) => cmd(id, a));
  let id = 'call-' + crypto.randomUUID();
  const evId = await hook('call.initiated', { call_control_id: id, call_session_id: 'sess-1', direction: 'incoming', from: '+61412000999', to: '+61861110000' });
  assert.equal(cmd(id, 'answer').length, 1, 'answered');
  await hook('call.initiated', { call_control_id: id, direction: 'incoming', from: '+61412000999', to: '+61861110000' }, evId);
  assert.equal(cmd(id, 'answer').length, 1, 'a repeated webhook is ignored');
  await hook('call.answered', { call_control_id: id, from: '+61412000999', to: '+61861110000' });
  assert.deepEqual(capture(id), [], 'no transcription, assistant or recording');
  assert.equal(sql('SELECT organisation_id,policy FROM voice_consent_refusals WHERE call_control_id=?', id)[0]?.organisation_id, owner.org);
  const sorry = cmd(id, 'speak').find((c) => /Sorry/.test(c.body.payload)); assert.ok(sorry, 'no transfer number: apology spoken');
  await hook('call.speak.ended', { call_control_id: id, client_state: sorry.body.client_state });
  assert.equal(cmd(id, 'hangup').length, 1, 'then hung up');
  // With a transfer number (open hours) the caller is transferred instead; the number is masked in the dashboard.
  await O('PUT', '/api/saas/comms/voice/settings', { mode: 'assistant', transfer_number: '0412 777 888', recording_notice: true });
  id = 'call-' + crypto.randomUUID();
  await hook('call.initiated', { call_control_id: id, direction: 'incoming', from: '+61412000111', to: '+61861110000' });
  await hook('call.answered', { call_control_id: id });
  assert.equal(cmd(id, 'transfer')[0]?.body.to, '+61412777888'); assert.deepEqual(capture(id), []);
  const v = (await O('GET', '/api/saas/comms/voice')).json;
  assert.equal(v.settings.transfer_number, '••• 888', 'the transfer number is never shown in full');
  // Voicemail mode records nothing under STRICT: the caller hears the apology rather than a recording beep.
  await O('PUT', '/api/saas/comms/voice/settings', { mode: 'voicemail', recording_notice: false, voicemail_greeting: 'You have reached Harbour Plumbing. Leave a message after the tone.' });
  id = 'call-' + crypto.randomUUID();
  await hook('call.initiated', { call_control_id: id, direction: 'incoming', from: '+61412000222', to: '+61861110000' });
  await hook('call.answered', { call_control_id: id });
  assert.deepEqual(capture(id), []); assert.ok(cmd(id, 'speak').some((c) => /Sorry/.test(c.body.payload)));
  // 5. Unknown number: rejected, not answered by a generic assistant.
  id = 'call-' + crypto.randomUUID();
  await hook('call.initiated', { call_control_id: id, direction: 'incoming', from: '+61412000444', to: '+61899999999' });
  assert.equal(cmd(id, 'reject').length, 1); assert.equal(cmd(id, 'answer').length, 0);
  // Other businesses cannot see or transfer this business's calls.
  const other = await seedOwner(s, { business: 'Other Co', email: 'other2@other.example.test' });
  assert.equal((await s.call('GET', '/api/saas/comms/voice', { cookie: other.cookie })).json.calls.length, 0);
  assert.equal((await s.call('POST', `/api/saas/comms/voice/calls/${id}/transfer`, { cookie: other.cookie, body: {} })).status, 404);
});

test('campaigns: consent-only audiences, approval before any send, unsubscribe and STOP honoured, scheduling, edits after submit, tracking', async (t) => {
  const { s, mock, owner, O, sql, stop } = await setup(); t.after(stop);
  const now = new Date().toISOString(), add = (name, email, phone, consent) => { const id = crypto.randomUUID(); sql("INSERT INTO tenant_customers(id,organisation_id,name,email,phone,address,status,source,created_at,updated_at) VALUES (?,?,?,?,?,?,'current','manual',?,?)", id, owner.org, name, email, phone, '1 Beach Rd, Fremantle WA', now, now); return id; };
  add('Ana Ruiz', 'ana@ruiz.example.org', '0400 100 100'); add('Ben Ford', 'ben@ford.example.test', '0400 200 200'); add('Cal Dee', 'cal@dee.example.test', null);
  for (const [ch, a] of [['email', 'ana@ruiz.example.org'], ['email', 'ben@ford.example.test'], ['sms', '0400 100 100']]) assert.equal((await O('POST', '/api/saas/comms/consents', { channel: ch, address: a, status: 'granted', evidence: 'Signed up on the job sheet, 1 Oct' })).status, 201);
  assert.equal((await O('POST', '/api/saas/comms/suppressions', { channel: 'email', address: 'ben@ford.example.test', reason: 'Asked by phone' })).status, 201);
  let r = await O('GET', `/api/saas/growth/campaigns/audience/preview?channel=email&segment=${encodeURIComponent(JSON.stringify({ area: 'Fremantle' }))}`);
  assert.deepEqual([r.json.eligible, r.json.excluded.no_consent, r.json.excluded.suppressed], [1, 1, 1]);
  // Compliance: an email without a subject cannot be submitted.
  r = await O('POST', '/api/saas/growth/campaigns', { name: 'Spring check', channel: 'email', body: 'Hi {first_name}, time for a service.', segment: {} });
  const cid = r.json.campaign.id;
  assert.equal((await O('POST', `/api/saas/growth/campaigns/${cid}/submit`, {})).status, 409);
  r = await O('PUT', `/api/saas/growth/campaigns/${cid}`, { revision:1,name: 'Spring check', channel: 'email', subject: 'Time for your hot water service', body: 'Hi {first_name},\n\nIt is a good time for a hot water service.', cta_url: 'https://harbour.example.test/book', segment: {} });
  assert.ok(r.json.campaign.recommendations.length); assert.ok(r.json.campaign.compliance.ok, JSON.stringify(r.json.campaign.compliance));
  r = await O('POST', `/api/saas/growth/campaigns/${cid}/submit`, {});
  assert.equal(r.status, 201, r.text); assert.equal(r.json.run.status, 'awaiting_approval'); assert.equal(r.json.run.level, 3);
  assert.match(r.json.run.preview.expected_outcome, /1 email/); assert.match(r.json.run.preview.expected_outcome, /1 without consent, 1 unsubscribed/);
  assert.equal(mock.calls.filter((c) => c.path === '/resend/emails').length, 0, 'nothing is sent before approval');
  await approveRun(O, r.json.run.id);
  for(let i=0;i<60&&!mock.calls.some(c=>c.path==='/resend/emails');i++) await sleep(100);
  const emails = mock.calls.filter((c) => c.path === '/resend/emails');
  assert.equal(emails.length, 1); assert.equal(emails[0].auth, 'Bearer synthetic-tenant-email'); assert.deepEqual(emails[0].body.to, ['ana@ruiz.example.org']);
  assert.match(emails[0].body.html, /Hi Ana/); assert.match(emails[0].body.html, /Unsubscribe/); assert.match(emails[0].body.html, /Sent by Harbour Plumbing/);
  assert.match(emails[0].body.headers['List-Unsubscribe'], /\/u\//); assert.equal(emails[0].body.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  let c = (await O('GET', `/api/saas/growth/campaigns/${cid}`)).json;
  assert.equal(c.campaign.status, 'sent'); assert.equal(c.campaign.stats.sent, 1);
  // Click tracking and one-click unsubscribe.
  const tok = emails[0].body.headers['List-Unsubscribe'].match(/\/u\/([^>]+)/)[1];
  const click = await fetch(`${s.base}/c/${tok}`, { redirect: 'manual' }); assert.equal(click.status, 302); assert.equal(click.headers.get('location'), 'https://harbour.example.test/book');
  assert.match(await (await fetch(`${s.base}/u/${tok}`)).text(), /Unsubscribe/, 'GET only asks, so link scanners cannot unsubscribe people');
  assert.equal(sql("SELECT COUNT(*) n FROM marketing_suppressions WHERE address='ana@ruiz.example.org'")[0].n, 0);
  assert.equal((await fetch(`${s.base}/u/${tok}`, { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'List-Unsubscribe=One-Click' })).status, 200);
  c = (await O('GET', `/api/saas/growth/campaigns/${cid}`)).json;
  assert.equal(c.campaign.stats.clicked, 1); assert.equal(c.campaign.stats.unsubscribed, 1);
  // A second campaign now has nobody to send to.
  r = await O('POST', '/api/saas/growth/campaigns', { name: 'Again', channel: 'email', subject: 'Another note for you', body: 'Hello again {first_name}.', segment: {} });
  assert.equal((await O('POST', `/api/saas/growth/campaigns/${r.json.campaign.id}/submit`, {})).status, 409, 'unsubscribed people are never sent to');
  // SMS: scheduled, includes the business name and STOP, and is not sent early.
  r = await O('POST', '/api/saas/growth/campaigns', { name: 'SMS reminder', channel: 'sms', body: 'Winter special on hot water checks. Book online.', send_at: new Date(Date.now() + 2500).toISOString(), segment: {} });
  const sid = r.json.campaign.id;
  r = await O('POST', `/api/saas/growth/campaigns/${sid}/submit`, {}); await approveRun(O, r.json.run.id); await sleep(600);
  assert.equal((await O('GET', `/api/saas/growth/campaigns/${sid}`)).json.campaign.status, 'scheduled');
  assert.equal(mock.calls.filter((x) => x.path === '/telnyx/messages').length, 0, 'not before its time');
  // Wait for the scheduled job rather than a fixed delay: the worker tick is slower under full-suite load.
  for (let waited = 0; waited < 20000 && !mock.calls.some((x) => x.path === '/telnyx/messages'); waited += 250) await sleep(250);
  await sleep(1500); // a duplicate send would arrive within the next ticks
  const texts = mock.calls.filter((x) => x.path === '/telnyx/messages');
  assert.equal(texts.length, 1, 'sent after its time'); assert.match(texts[0].body.text, /^Harbour Plumbing( Pty Ltd)?: /); assert.match(texts[0].body.text, /Reply STOP to opt out$/); assert.equal(texts[0].body.to, '+61400100100');
  // Editing after submitting: the approval cannot send the changed version.
  r = await O('POST', '/api/saas/growth/campaigns', { name: 'Edit me', channel: 'sms', body: 'Original text here.', segment: {} });
  const eid = r.json.campaign.id; r = await O('POST', `/api/saas/growth/campaigns/${eid}/submit`, {});
  sql('UPDATE comms_campaigns SET revision=revision+1, body=? WHERE id=?', 'Changed after approval was requested', eid);
  const stale = (await O('GET','/api/saas/approvals')).json.approvals.find(a=>a.automation_run_id===r.json.run.id);
  assert.equal((await O('POST',`/api/saas/approvals/${stale.id}/decision`,{decision:'approve'})).status,409);
  assert.equal(sql('SELECT status FROM workspace_approvals WHERE id=?',stale.id)[0].status,'pending');
  assert.equal(sql('SELECT count(*) n FROM comms_campaign_recipients WHERE campaign_id=?',eid)[0].n,0);
  // Social campaign: posts join the content calendar as approved items.
  r = await O('POST', '/api/saas/growth/campaigns', { name: 'Before and after', channel: 'social', body: 'Another tidy hot water install in Cottesloe.', social_targets: ['facebook', 'instagram'], segment: {} });
  r = await O('POST', `/api/saas/growth/campaigns/${r.json.campaign.id}/submit`, {}); await approveRun(O, r.json.run.id); await sleep(300);
  assert.equal(sql("SELECT COUNT(*) n FROM growth_calendar WHERE organisation_id=? AND pillar='campaign' AND status='approved'", owner.org)[0].n, 2);
  // Separation: another business sees none of it.
  const other = await seedOwner(s, { business: 'Other Co', email: 'other3@other.example.test' });
  assert.equal((await s.call('GET', '/api/saas/growth/campaigns', { cookie: other.cookie })).json.campaigns.length, 0);
  assert.equal((await s.call('GET', `/api/saas/growth/campaigns/${cid}`, { cookie: other.cookie })).status, 404);
});

test('founder separation: platform campaigns go only to newsletter subscribers, from the platform sender, and never mix with business data', async (t) => {
  const { s, mock, owner, O, hook, sql, stop } = await setup(); t.after(stop);
  const F = (m, u, b) => s.call(m, u, { headers: { 'x-admin-key': s.adminKey }, body: b });
  sql("INSERT INTO newsletter_subscribers(id,email,full_name,source,status,consent_text,subscribed_at,updated_at) VALUES (?,?,?,?,?,?,?,?)", crypto.randomUUID(), 'reader@example.test', 'Pat Reader', 'public_site', 'subscribed', 'Send me product news', new Date().toISOString(), new Date().toISOString());
  sql("INSERT INTO newsletter_subscribers(id,email,full_name,source,status,consent_text,subscribed_at,updated_at) VALUES (?,?,?,?,?,?,?,?)", crypto.randomUUID(), 'gone@example.test', 'Gone', 'public_site', 'unsubscribed', 'x', new Date().toISOString(), new Date().toISOString());
  await hook('message.received', sms('+61412999000', 'Private customer message for the business'));
  assert.equal((await F('POST', '/api/operator/campaigns', { name: 'SMS blast', channel: 'sms', body: 'Hi all', segment: {} })).status, 400, 'platform campaigns are email to subscribers only');
  let r = await F('POST', '/api/operator/campaigns', { name: 'October update', channel: 'email', subject: 'What is new in Oprun', body: 'Hi {first_name}, here is what changed this month.', segment: {} });
  assert.equal(r.status, 201, r.text); assert.equal(r.json.campaign.audience.eligible, 1);
  const pid = r.json.campaign.id;
  r = await F('POST', `/api/operator/campaigns/${pid}/submit`, {});
  assert.equal(r.status, 201, r.text);
  const pa = (await F('GET', '/api/operator/automation')).json.approvals.find((a) => a.run_id === r.json.run.id);
  assert.ok(pa, 'waits for founder approval in the platform queue');
  assert.equal((await O('GET', '/api/saas/approvals')).json.approvals.some((a) => a.automation_run_id === r.json.run.id), false, 'not in any business approval queue');
  await F('POST', `/api/operator/automation/approvals/${pa.id}/decision`, { decision: 'approve' }); await sleep(900);
  const mail = mock.calls.filter((c) => c.path === '/resend/emails');
  assert.equal(mail.length, 1); assert.deepEqual(mail[0].body.to, ['reader@example.test']); assert.equal(mail[0].body.from, 'Oprun <hello@example.test>');
  assert.equal((await O('GET', '/api/saas/growth/campaigns')).json.campaigns.length, 0, 'businesses never see platform campaigns');
  assert.equal((await O('GET', `/api/saas/growth/campaigns/${pid}`)).status, 404);
  const ov = (await F('GET', '/api/operator/comms/overview')).json;
  assert.ok(ov.messages_30d >= 1); assert.ok(!JSON.stringify(ov).includes('Private customer message'), 'the founder sees counts, never business conversations');
  assert.equal((await O('GET', '/api/operator/campaigns')).status, 401);
  assert.equal((await s.call('GET', '/api/saas/comms/unified', { cookie: (await seedOwner(s, { business: 'W', email: 'w@w.example.test' })).cookie })).json.items.length, 0);
  void owner;
});

test('provider receipts: a Resend hard bounce or spam complaint suppresses the address for that business only', async (t) => {
  const { s, owner, sql, stop } = await setup(); t.after(stop);
  const now = new Date().toISOString(), cid = crypto.randomUUID();
  sql("INSERT INTO comms_campaigns(id,owner_key,name,channel,status,subject,body,created_at,updated_at,sent_at) VALUES (?,?,?,?,?,?,?,?,?,?)", cid, owner.org, 'Spring', 'email', 'sent', 'Spring check', 'Hi', now, now, now);
  for (const [addr, pid] of [['bounce@example.test', 'em-b1'], ['complain@example.test', 'em-c1']]) sql("INSERT INTO comms_campaign_recipients(campaign_id,owner_key,address,status,provider_id,token,sent_at) VALUES (?,?,?,'sent',?,?,?)", cid, owner.org, addr, pid, crypto.randomUUID(), now);
  sql(`INSERT INTO communication_deliveries(id,organisation_id,channel,recipient,provider,provider_id,status,category,created_at,account_scope,source_id)
    SELECT token,owner_key,'email',address,'resend',provider_id,'accepted','marketing',sent_at,'shared','campaign:'||token
    FROM comms_campaign_recipients WHERE campaign_id=?`,cid);
  const key = Buffer.from('comms-test-secret-0123456789abcdef');
  const post = async (type, emailId) => {
    const body = JSON.stringify({ type, created_at: now, data: { email_id: emailId } }), id = 'msg_' + crypto.randomUUID(), ts = String(Math.floor(Date.now() / 1000));
    const sig = crypto.createHmac('sha256', key).update(`${id}.${ts}.${body}`).digest('base64');
    const r = await fetch(s.base + '/api/webhooks/communications/resend', { method: 'POST', headers: { 'content-type': 'application/json', 'svix-id': id, 'svix-timestamp': ts, 'svix-signature': 'v1,' + sig }, body });
    assert.equal(r.status, 200, await r.text());
  };
  await post('email.bounced', 'em-b1'); await post('email.complained', 'em-c1'); await post('email.delivered', 'em-unknown');
  const rows = sql("SELECT address,reason source FROM marketing_suppressions WHERE owner_key=? ORDER BY address", owner.org);
  assert.deepEqual(rows.map((r) => [r.address, r.source]), [['bounce@example.test', 'bounce'], ['complain@example.test', 'complaint']]);
  assert.equal(sql("SELECT COUNT(*) n FROM marketing_suppressions WHERE owner_key<>?", owner.org)[0].n, 0, 'no other owner is affected');
});

test('own verified website: form snippet, CORS only for that origin, return to the same site (S5)', async (t) => {
  const { s, owner, O, sql, stop } = await setup(); t.after(stop);
  assert.equal((await O('GET', '/api/saas/website/contact-form')).status, 409, 'no snippet before verification');
  const site = { url: 'https://harbourplumbing.com.au', hostname: 'harbourplumbing.com.au', verified: true, verified_at: new Date().toISOString() };
  sql("INSERT INTO organisation_integrations(organisation_id,provider,display_name,status,settings_json,updated_at) VALUES(?, 'website','Website','connected',?,?) ON CONFLICT(organisation_id,provider) DO UPDATE SET status='connected',settings_json=excluded.settings_json", owner.org, JSON.stringify({ website: site }), new Date().toISOString());
  const snip = (await O('GET', '/api/saas/website/contact-form')).json;
  assert.equal(snip.website, 'https://harbourplumbing.com.au');
  assert.match(snip.html, new RegExp(`action="[^"]+/api/public/contact/${owner.slug}"`));
  assert.match(snip.html, /name="website"/, 'snippet keeps the bot trap');
  const pre = await fetch(`${s.base}/api/public/contact/${owner.slug}`, { method: 'OPTIONS', headers: { origin: 'https://harbourplumbing.com.au', 'access-control-request-method': 'POST' } });
  assert.equal(pre.headers.get('access-control-allow-origin'), 'https://harbourplumbing.com.au');
  const evil = await fetch(`${s.base}/api/public/contact/${owner.slug}`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } });
  assert.equal(evil.headers.get('access-control-allow-origin'), null);
  const send = (return_to) => fetch(`${s.base}/api/public/contact/${owner.slug}`, { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', origin: 'https://harbourplumbing.com.au' }, body: new URLSearchParams({ name: 'Jo Bloggs', email: 'jo@bloggs.example.test', message: 'Leaking tap in the kitchen', return_to }) });
  let r = await send('https://harbourplumbing.com.au/contact-us?x=1');
  assert.equal(r.status, 303); assert.equal(r.headers.get('location'), 'https://harbourplumbing.com.au/contact-us?form=sent#contact');
  assert.equal(r.headers.get('access-control-allow-origin'), 'https://harbourplumbing.com.au');
  r = await send('https://evil.example/phish');
  assert.equal(r.status, 201, 'a foreign return address is ignored, never redirected to');
  assert.equal(sql("SELECT COUNT(*) n FROM tenant_documents WHERE organisation_id=? AND kind='enquiry' AND channel='website'", owner.org)[0].n, 2);
  sql("UPDATE organisation_integrations SET settings_json=? WHERE organisation_id=? AND provider='website'", JSON.stringify({ website: { ...site, verified: false } }), owner.org);
  const after = await fetch(`${s.base}/api/public/contact/${owner.slug}`, { method: 'OPTIONS', headers: { origin: 'https://harbourplumbing.com.au' } });
  assert.equal(after.headers.get('access-control-allow-origin'), null, 'unverified site loses access');
});

test('contact form refuses posts from websites that are not the verified site (S5)', async (t) => {
  const { s, owner, sql, stop } = await setup(); t.after(stop);
  const r = await fetch(`${s.base}/api/public/contact/${owner.slug}`, { method: 'POST', headers: { 'content-type': 'application/json', origin: 'https://evil.example' }, body: JSON.stringify({ name: 'Spam Bot', email: 'x@evil.example.test', message: 'Cheap pills here' }) });
  assert.equal(r.status, 403);
  assert.equal(sql("SELECT COUNT(*) n FROM tenant_customers WHERE email='x@evil.example.test'")[0].n, 0);
});

test('website visit counts: verified site only, no personal data, bots and do-not-track skipped (S5b)', async (t) => {
  const { s, owner, O, sql, stop } = await setup(); t.after(stop);
  assert.equal((await O('GET', '/api/saas/website/visit-script')).status, 409);
  const site = { url: 'https://harbourplumbing.com.au', hostname: 'harbourplumbing.com.au', verified: true };
  sql("INSERT INTO organisation_integrations(organisation_id,provider,display_name,status,settings_json,updated_at) VALUES(?, 'website','Website','connected',?,?) ON CONFLICT(organisation_id,provider) DO UPDATE SET status='connected',settings_json=excluded.settings_json", owner.org, JSON.stringify({ website: site }), new Date().toISOString());
  const script = (await O('GET', '/api/saas/website/visit-script')).json;
  assert.match(script.html, new RegExp(`/api/public/visit/${owner.slug}`)); assert.doesNotMatch(script.html, /cookie/i);
  const visit = (body, headers = {}) => fetch(`${s.base}/api/public/visit/${owner.slug}`, { method: 'POST', headers: { 'content-type': 'text/plain', origin: 'https://harbourplumbing.com.au', 'user-agent': 'Mozilla/5.0 Safari', ...headers }, body: JSON.stringify(body) });
  let r = await visit({ p: '/services/hot-water?email=jo@x.com', r: 'https://www.google.com/search?q=plumber' });
  assert.equal(r.status, 204); assert.equal(r.headers.get('access-control-allow-origin'), 'https://harbourplumbing.com.au');
  await visit({ p: '/services/hot-water', r: 'https://harbourplumbing.com.au/' });
  await visit({ p: '/', r: '' });
  await visit({ p: '/' }, { 'user-agent': 'Googlebot/2.1' });
  await visit({ p: '/' }, { dnt: '1' });
  assert.equal((await visit({ p: '/' }, { origin: 'https://evil.example' })).status, 204, 'same answer for everyone');
  const rows = sql('SELECT kind,key,visits FROM website_visit_counts WHERE organisation_id=? ORDER BY kind,key', owner.org);
  assert.deepEqual(rows.map((x) => [x.kind, x.key, x.visits]), [['page', '/', 1], ['page', '/services/hot-water', 2], ['source', 'direct', 1], ['source', 'google.com', 1]]);
  assert.ok(!JSON.stringify(rows).includes('jo@x.com'), 'query strings are never stored');
  const v = (await O('GET', '/api/saas/website/visits?days=7')).json;
  assert.equal(v.total, 3); assert.equal(v.pages[0].key, '/services/hot-water'); assert.equal(v.sources.length, 2);
  const other = await seedOwner(s, { business: 'Other Co', email: 'other2@other.example.test' });
  assert.equal((await s.call('GET', '/api/saas/website/visits', { cookie: other.cookie })).json.total, 0, 'counts are per business');
});

test('campaigns: "Select all" sends one campaign to every ready channel, each with its own approval (T-178)', async (t) => {
  const { s, mock, owner, O, sql, stop } = await setup(); t.after(stop);
  const now = new Date().toISOString();
  // Before any social account is connected only email and SMS are ready.
  let r = await O('GET', '/api/saas/growth/campaigns/channels');
  assert.equal(r.status, 200, r.text); assert.equal(r.json.email, true); assert.equal(r.json.sms, true);
  assert.equal(r.json.social.filter((x) => x.connected).length, 0);
  sql("INSERT OR REPLACE INTO organisation_integrations(organisation_id,provider,display_name,status,account_label,updated_at) VALUES (?,?,?,?,?,?)", owner.org, 'meta', 'Meta', 'connected', 'Harbour Plumbing Page', now);
  r = await O('GET', '/api/saas/growth/campaigns/channels');
  assert.deepEqual(r.json.social.filter((x) => x.connected).map((x) => x.id).sort(), ['facebook', 'instagram']);
  const cust = crypto.randomUUID();
  sql("INSERT INTO tenant_customers(id,organisation_id,name,email,phone,status,source,created_at,updated_at) VALUES (?,?,?,?,?,'current','manual',?,?)", cust, owner.org, 'Ana Ruiz', 'ana@ruiz.example.test', '0400 100 100', now, now);
  for (const [ch, a] of [['email', 'ana@ruiz.example.test'], ['sms', '0400 100 100']]) assert.equal((await O('POST', '/api/saas/comms/consents', { channel: ch, address: a, status: 'granted', evidence: 'Signed up at the counter' })).status, 201);
  const base = { name: 'Winter special', subject: 'Winter hot water check', body: 'Hi {first_name}, book a winter hot water check this month.', segment: {} };
  // Social needs at least one platform.
  assert.equal((await O('POST', '/api/saas/growth/campaigns/bundle', { ...base, channels: ['email', 'social'] })).status, 400);
  r = await O('POST', '/api/saas/growth/campaigns/bundle', { ...base, channels: ['email', 'sms', 'social'], social_targets: ['facebook', 'instagram'] });
  assert.equal(r.status, 201, r.text);
  assert.deepEqual(r.json.campaigns.map((c) => c.channel), ['email', 'sms', 'social']);
  assert.equal(new Set(r.json.campaigns.map((c) => c.group_id)).size, 1);
  assert.equal(r.json.campaigns.find((c) => c.channel === 'sms').subject, null, 'only email keeps the subject');
  const gid = r.json.group_id;
  // Another business cannot submit this group.
  const other = await seedOwner(s, { business: 'Other Co', email: 'other-bundle@other.example.test' });
  assert.equal((await s.call('POST', `/api/saas/growth/campaigns/bundle/${gid}/submit`, { cookie: other.cookie, body: {} })).status, 404);
  r = await O('POST', `/api/saas/growth/campaigns/bundle/${gid}/submit`, {});
  assert.equal(r.status, 201, r.text);
  assert.deepEqual(r.json.results.map((x) => [x.channel, x.ok]), [['email', true], ['sms', true], ['social', true]], JSON.stringify(r.json.results));
  const rows = sql('SELECT channel,status FROM comms_campaigns WHERE group_id=? ORDER BY channel', gid);
  assert.ok(rows.every((x) => x.status === 'pending_approval'), JSON.stringify(rows));
  assert.equal(mock.calls.filter((c) => ['/resend/emails', '/telnyx/messages'].includes(c.path)).length, 0, 'nothing is sent before approval');
  const pending = (await O('GET', '/api/saas/approvals')).json.approvals.filter((a) => rows.length && a.status !== 'decided');
  assert.ok(pending.length >= 3, 'one approval per channel');
});

test('media studio: "Select all platforms" saves one render per platform in that platform\'s shape (T-178)', async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const owner = await seedOwner(s, { business: 'Render Co', email: 'render@render.example.test' });
  const O = (m, u, b) => s.call(m, u, { cookie: owner.cookie, body: b });
  const spec = { platform: 'Multi-platform', goal: 'More views', aspect_ratio: '9:16', clips: [{ media_id: 'm1', start_seconds: 0, end_seconds: 15, transition: 'auto' }], style_prompt: 'Before and after' };
  let r = await O('POST', '/api/saas/video-renders', { quality: '1080p', edit_spec: spec, platforms: ['TikTok', 'YouTube', 'LinkedIn', 'TikTok'] });
  assert.equal(r.status, 201, r.text); assert.equal(r.json.ids.length, 3, 'duplicates are made once');
  const jobs = (await O('GET', '/api/saas/video-renders')).json.jobs.map((j) => (typeof j.edit_spec === 'string' ? JSON.parse(j.edit_spec) : j.edit_spec));
  const shape = Object.fromEntries(jobs.map((j) => [j.platform, j.aspect_ratio]));
  assert.deepEqual(shape, { TikTok: '9:16', YouTube: '16:9', LinkedIn: '1:1' });
  assert.equal((await O('POST', '/api/saas/video-renders', { quality: '1080p', edit_spec: spec, platforms: ['Myspace'] })).status, 400);
  r = await O('POST', '/api/saas/video-renders', { quality: '1080p', edit_spec: { ...spec, platform: 'TikTok' } });
  assert.equal(r.status, 201); assert.equal(r.json.ids.length, 1, 'one platform still works as before');
});

test('campaigns and posts: several photos and a video travel with a campaign, appear in the email and the calendar (T-179)', async (t) => {
  const { s, mock, owner, O, sql, stop } = await setup(); t.after(stop);
  const now = new Date().toISOString();
  const upload = async (cookie, files) => { const form = new FormData(); for (const [name, type] of files) form.append('files', new Blob([type === 'image/jpeg' ? await (await import('sharp')).default({create:{width:32,height:32,channels:3,background:'#246789'}}).jpeg().toBuffer() : Buffer.concat([Buffer.from([0,0,0,24]),Buffer.from('ftypmp42'),Buffer.alloc(200,7)])], { type }), name); const r = await fetch(s.base + '/api/saas/media', { method: 'POST', headers: { cookie }, body: form }); return { status: r.status, json: await r.json() }; };
  const up = await upload(owner.cookie, [['before.jpg', 'image/jpeg'], ['after.jpg', 'image/jpeg'], ['walkthrough.mp4', 'video/mp4']]);
  assert.equal(up.status, 201, JSON.stringify(up.json)); const [p1, p2, v1] = up.json.ids;
  const other = await seedOwner(s, { business: 'Other Media Co', email: 'other-media@other.example.test' });
  const foreign = (await upload(other.cookie, [['x.jpg', 'image/jpeg']])).json.ids[0];
  sql("INSERT INTO tenant_customers(id,organisation_id,name,email,status,source,created_at,updated_at) VALUES (?,?,?,?,'current','manual',?,?)", crypto.randomUUID(), owner.org, 'Ana Ruiz', 'ana@ruiz.example.org', now, now);
  assert.equal((await O('POST', '/api/saas/comms/consents', { channel: 'email', address: 'ana@ruiz.example.org', status: 'granted', evidence: 'Counter sign-up' })).status, 201);
  const base = { name: 'Before and after', subject: 'See the difference', body: 'Hi {first_name}, here is a recent job.', segment: {} };
  // Another business's photo can never be attached.
  assert.equal((await O('POST', '/api/saas/growth/campaigns', { ...base, channel: 'email', media_ids: [p1, foreign] })).status, 400);
  let r = await O('POST', '/api/saas/growth/campaigns/bundle', { ...base, channels: ['email', 'social'], social_targets: ['facebook', 'instagram'], media_ids: [p1, p2, v1] });
  assert.equal(r.status, 201, r.text);
  assert.deepEqual(r.json.campaigns[0].media.map((m) => m.kind), ['photo', 'photo', 'video']);
  r = await O('POST', `/api/saas/growth/campaigns/bundle/${r.json.group_id}/submit`, {});
  assert.equal(r.status, 201, r.text);
  for (const ap of (await O('GET', '/api/saas/approvals')).json.approvals.filter((a) => a.status === 'pending')) assert.ok([200, 201].includes((await O('POST', `/api/saas/approvals/${ap.id}/decision`, { decision: 'approve' })).status));
  for (let i = 0; i < 60 &&
      !mock.calls.some(c => c.path === '/resend/emails'); i++)
      await sleep(100);
  const email = mock.calls.find((c) => c.path === '/resend/emails');
  assert.ok(email, 'email sent after approval');
    assert.equal(email.auth, 'Bearer synthetic-tenant-email');
    assert.deepEqual(email.body.to, ['ana@ruiz.example.org']);
  const links = [...email.body.html.matchAll(/(?:src|href)="([^"]*\/m\/[^"]+)"/g)].map((m) => m[1]);
  assert.equal(links.filter((l, i) => links.indexOf(l) === i).length, 3, 'two photos shown and a link to the video');
  assert.match(email.body.html, /Watch the video/);
  const pic = await fetch(links[0].replace(/^https?:\/\/[^/]+/, s.base));
  assert.equal(pic.status, 200); assert.equal(pic.headers.get('content-type'), 'image/jpeg');
  assert.equal((await fetch(links[0].replace(/^https?:\/\/[^/]+/, s.base).replace(/.$/, (ch) => (ch === 'A' ? 'B' : 'A')))).status, 404, 'a changed link reaches nothing');
  const posts = sql("SELECT platform,post_type,media_json FROM growth_calendar WHERE organisation_id=? AND pillar='campaign' ORDER BY platform", owner.org);
  assert.deepEqual(posts.map((p) => [p.platform, p.post_type, JSON.parse(p.media_json).length]), [['facebook', 'reel', 3], ['instagram', 'reel', 3]]);
  // A calendar post's photos can be changed; the post goes back to draft for approval.
  const item = sql("SELECT id FROM growth_calendar WHERE organisation_id=? AND platform='instagram'", owner.org)[0];
  sql("UPDATE growth_calendar SET status='approved' WHERE id=?", item.id);
  r = await O('PATCH', `/api/saas/growth/calendar/${item.id}`, { media_ids: [p2, p1] });
  assert.equal(r.status, 200, r.text); assert.equal(r.json.item.post_type, 'carousel'); assert.equal(r.json.item.status, 'draft');
  assert.deepEqual(r.json.item.media.map((m) => m.id), [p2, p1]);
  assert.equal((await O('PATCH', `/api/saas/growth/calendar/${item.id}`, { media_ids: [foreign] })).status, 400);
});

test('inbox messages become enquiries only with the owner rule on, once per conversation, never for spam, marketing replies or ambiguous senders (T-040)', async (t) => {
  const { owner, O, hook, sql, stop } = await setup(); t.after(stop);
  const enquiries = () => sql("SELECT COUNT(*) n FROM tenant_documents WHERE kind='enquiry'")[0].n;
  // Rule off (the default): nothing is created, the manual button stays the only way.
  await hook('message.received', sms('+61411111111', 'Hi, how much for a quote to fix a blocked drain in Fremantle?'));
  assert.equal(enquiries(), 0, 'rule off: no automatic enquiry');
  const rules = (await O('GET', '/api/saas/automation/engine')).json.rules || [];
  assert.ok(rules.some((r) => r.key === 'inbox_enquiries' && r.enabled === false), 'the rule is listed and off by default');
  assert.equal((await O('PUT', '/api/saas/automation/rules/inbox_enquiries', { enabled: true })).status, 200);
  // A new sender asking for a quote: lead plus enquiry, linked to the conversation, owner notified.
  await hook('message.received', sms('+61422222222', 'Hello, can I get a quote to fix a leaking hot water system in Fremantle this week?'));
  assert.equal(enquiries(), 1, 'one enquiry created');
  const e = sql("SELECT d.id,d.channel,d.created_by,c.status,c.source,c.phone FROM tenant_documents d JOIN tenant_customers c ON c.id=d.customer_id WHERE d.kind='enquiry'")[0];
  assert.equal(e.channel, 'sms'); assert.equal(e.status, 'lead'); assert.equal(e.source, 'inbox'); assert.equal(e.created_by, 'inbox_assistant');
  const th = sql("SELECT m.enquiry_id,m.customer_id FROM comms_thread_meta m JOIN comms_threads t ON t.id=m.thread_id WHERE t.contact_address='+61422222222'")[0];
  assert.equal(th.enquiry_id, e.id); assert.ok(th.customer_id);
  assert.equal(sql("SELECT COUNT(*) n FROM user_notifications WHERE organisation_id=? AND kind='inbox_enquiry'", owner.org)[0].n, 1);
  // A follow-up in the same conversation does not open a second enquiry.
  await hook('message.received', sms('+61422222222', 'Also could you quote for a new tap while you are there?'));
  assert.equal(enquiries(), 1, 'once per conversation');
  // An existing customer is linked, not duplicated.
  const cid = crypto.randomUUID(), now = new Date().toISOString();
  sql("INSERT INTO tenant_customers(id,organisation_id,name,phone,status,source,created_at,updated_at) VALUES (?,?,?,?,'current','manual',?,?)", cid, owner.org, 'Sam Lee', '0433 333 333', now, now);
  await hook('message.received', sms('+61433333333', 'Can you give me a quote for a blocked toilet tomorrow?'));
  assert.equal(enquiries(), 2);
  assert.equal(sql("SELECT customer_id FROM tenant_documents WHERE kind='enquiry' ORDER BY created_at DESC LIMIT 1")[0].customer_id, cid, 'linked to the existing customer');
  assert.equal(sql("SELECT COUNT(*) n FROM tenant_customers WHERE phone LIKE '%433%333%333%'")[0].n, 1, 'no duplicate customer');
  // Two customers share a number: left for a person to link.
  for (const n of ['Pat A', 'Pat B']) sql("INSERT INTO tenant_customers(id,organisation_id,name,phone,status,source,created_at,updated_at) VALUES (?,?,?,?,'current','manual',?,?)", crypto.randomUUID(), owner.org, n, '0444 444 444', now, now);
  await hook('message.received', sms('+61444444444', 'Please quote for a blocked drain repair.'));
  assert.equal(enquiries(), 2, 'ambiguous sender: no enquiry');
  // Spam and plain chat: nothing.
  await hook('message.received', sms('+61455555555', 'Quote: our SEO services will rank #1, investment opportunity, telegram me'));
  await hook('message.received', sms('+61466666666', 'Thanks, see you then'));
  assert.equal(enquiries(), 2, 'spam and chat ignored');
  // A reply to the business's own marketing: nothing.
  sql("INSERT INTO comms_campaign_recipients(campaign_id,owner_key,address,name,status,token,sent_at) VALUES (?,?,?,?,'sent',?,?)", crypto.randomUUID(), owner.org, '+61477777777', 'Jo', crypto.randomUUID(), now);
  await hook('message.received', sms('+61477777777', 'Yes please send me a quote for that offer'));
  assert.equal(enquiries(), 2, 'marketing reply ignored');
  // Nothing was written for any other business.
  assert.equal(sql("SELECT COUNT(*) n FROM tenant_documents WHERE kind='enquiry' AND organisation_id<>?", owner.org)[0].n, 0);
});

test("contact redirects reject unauthorized and malformed destinations", async (t) => {
  const { s, owner, stop } = await setup(); t.after(stop);
  const send = (return_to) => fetch(`${s.base}/api/public/contact/${owner.slug}`, {
    method: "POST", redirect: "manual",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ name: "Security Fixture", email: "redirect@example.test", message: "Synthetic redirect security test.", return_to })
  });
  for (const destination of [`/sites/${owner.slug}/`, `/sites/${owner.slug}/contact`]) {
    const r = await send(destination);
    assert.equal(r.status, 303, destination);
    assert.equal(r.headers.get("location"), `${destination}?form=sent#contact`);
  }
  const destinations = ["/sites/another-business/contact", `/sites/${owner.slug}/../another-business`, `/sites/${owner.slug}/%2e%2e/another-business`, `/sites/${owner.slug}//evil.example`, "//evil.example/contact", "https://evil.example/contact", `/sites/${owner.slug}/%5cevil.example`, `/sites/${owner.slug}/%0d%0aLocation:evil.example`, "/office/", "javascript:alert(1)"];
  for (const destination of destinations.slice(0,4)) {
    const r = await send(destination);
    assert.equal(r.status, 201, destination);
    assert.equal(r.headers.get("location"), null, destination);
  }
  const second = await setup(); t.after(second.stop);
  for (const destination of destinations.slice(4)) {
    const target = destination.replace(`/sites/${owner.slug}/`, `/sites/${second.owner.slug}/`);
    const r = await fetch(`${second.s.base}/api/public/contact/${second.owner.slug}`, {
      method: "POST", redirect: "manual",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ name: "Security Fixture", email: "redirect@example.test", message: "Synthetic redirect security test.", return_to: target })
    });
    assert.equal(r.status, 201, target);
    assert.equal(r.headers.get("location"), null, target);
  }
});
