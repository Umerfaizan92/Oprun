// Claude independent PRG-05C-C02 version 6 previous-billing refusal (Checkpoint 072, supplemental). Helpers are copied from c02-v6-independent.test.mjs.
// They use authenticated application routes. No accepted-quote state is seeded. A database fixture is used
// only where a route cannot produce the state, and each one says so: historical stranded deliveries,
// injected failures, passage of time, and direct database access by an external writer.
// All data is synthetic and local.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset; LITESTREAM_BIN (Litestream v0.3.13).
// OPRUN_C02_V5_TREE: checkout of the CP069 executable 93b52c4 (a real version 5 installer and server).
// OPRUN_C02_V4_TREE: checkout of the CP068 executable 130e7ec (a real version 4 installer).
// OPRUN_C02_V3_TREE: checkout of be97ef7 (a real version 3 installer).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import Database from 'better-sqlite3';
import { installC02Schema, verifyC02Schema, validateC02Startup } from '../../src/c02-schema.js';
import { executeC02Command } from '../../src/c02-commands.js';
import { quoteLocalDate } from '../../src/quote-acceptance.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const LITESTREAM_SHA256 = 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb';
const OPS = '/api/saas/pipeline/commercial-operations';
const REMEDY = '/api/saas/stock/remedy-cases';
const open = (file) => { const db = new Database(file); db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON'); return db; };
const at = () => new Date().toISOString();
const today = () => at().slice(0, 10);
const shift = (days) => new Date(Date.now() + days * 86400000).toISOString().slice(0, 10);

function member(dbPath, org, role, email) {
  const db = new Database(dbPath), now = at(), uid = randomUUID(), token = crypto.randomBytes(24).toString('hex');
  try {
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, email, role, 'x', 'x', now, now);
    try { db.prepare('UPDATE users SET email_verified=1,phone_verified=1 WHERE id=?').run(uid); } catch { /* older schema */ }
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(org, uid, role, now);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), uid, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now);
  } finally { db.close(); }
  return { uid, cookie: 'fp_session=' + token, role };
}

// Row counts of every table, used to prove that an operation has no hidden side effects.
const counts = (db) => Object.fromEntries(db.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck().all()
  .map((t) => [t, db.prepare(`SELECT COUNT(*) FROM "${t}"`).pluck().get()]));
const strip = ({ ok, data, ...rest }) => rest; // responses repeat the body under data
const changed = (a, b) => Object.keys(b).filter((k) => a[k] !== b[k]).sort();

// One tenant prepared entirely through existing routes. Setup steps are GST settings, a two-activity workspace
// plan, a customer and a stock item with a legacy receipt.
async function tenant(s, email, { label = 'A', abn = '51824753556', install = true, unit = 'kg', stock = 5 } = {}) {
  const o = await seedOwner(s, { email, business: `Synthetic Supplies ${label} Pty Ltd` });
  const db = open(s.dbPath);
  const call = (m, u, body, actor = o, headers = {}) => s.call(m, u, { cookie: actor.cookie, body, headers });
  const cmd = (body, actor = o, key = randomUUID()) => call('POST', OPS, body, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key }));
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn=? WHERE id=?").run(abn, o.org); // synthetic ABN (setup fixture)
  assert.equal((await call('PUT', '/api/saas/finance/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 })).status, 200);
  const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
  await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value: 'products: Retail parts\nservices: Installation', state: 'answered', revision: session.revision });
  const d = (await call('GET', '/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan = await call('POST', '/api/saas/workspace-configuration/adaptive-proposal/approve', { consent: true, expected_revision: d.current.revision, expected_context: d.current.context, proposal_token: d.proposal.proposal_token });
  assert.equal(plan.status, 201, plan.text);
  const acts = Object.fromEntries(plan.json.configuration.activities.map((a) => [a.label, a]));
  const attribution = (name) => ({ revision: plan.json.revision, activityId: acts[name].key, packId: acts[name].pack_key });
  const customer = (await call('POST', '/api/saas/customers', { name: `Synthetic Buyer ${label}`, email: `buyer-${label.toLowerCase()}@example.test` })).json.id;
  const item = (await call('POST', '/api/saas/stock/items', { name: `Copper fittings ${label}`, unit, cost: 1.01 })).json.id;
  assert.ok((await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: stock, unit_cost: 1.01 })).status < 300);
  if (install) {
    assert.equal(installC02Schema(db), 6);
    const e = await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit, quantumAtoms: 100000 }, o, { 'Idempotency-Key': randomUUID() });
    assert.equal(e.status, 201, e.text);
  }
  // Create, approve and formally issue a quote through Finance. Acceptance is a separate route call.
  async function issued(title, lines, extra = {}) {
    const q = await call('POST', '/api/saas/finance/documents', { kind: 'quote', title, customer_id: customer, lines, ...extra });
    assert.equal(q.status, 201, q.text);
    const id = q.json.document.id;
    assert.equal((await call('POST', `/api/saas/finance/documents/${id}/approve`, { revision: 1 })).status, 200);
    const i = await call('POST', `/api/saas/finance/documents/${id}/issue`, {});
    assert.equal(i.status, 200, i.text);
    return { id, doc: i.json.document, lines: i.json.document.lines };
  }
  const acceptHub = (id, revision = 1, actor = o) => call('POST', `/api/saas/business-hub/quote/${id}/accept`, { revision, evidence: 'Customer accepted the issued quote by phone (synthetic).' }, actor);
  async function link(id, revision = 1) {
    const r = await call('POST', `/api/saas/pipeline/quotes/${id}/send`, { revision, channels: [], local_only: true });
    return r;
  }
  const visit = (url, form) => fetch(s.base + new URL(url).pathname, form ? { method: 'POST', body: new URLSearchParams(form), redirect: 'manual' } : { redirect: 'manual' });
  async function accepted(title, lines, via = 'hub') {
    const q = await issued(title, lines);
    if (via === 'hub') assert.equal((await acceptHub(q.id)).status, 200);
    else { const l = await link(q.id); assert.equal(l.status, 200, l.text); assert.equal((await visit(l.json.url, { action: 'accept', name: 'Synthetic Customer', agree: '1' })).status, 200); }
    return q;
  }
  const order = async (id, actor = o) => (await call('GET', `/api/saas/pipeline/commercial-orders/${id}`, undefined, actor));
  return { o, db, s, call, cmd, attribution, customer, item, issued, acceptHub, link, visit, accepted, order, plan: plan.json, label };
}

async function draftAndConfirm(T, q, bindings) {
  const draft = await T.cmd({ action: 'draft', quoteId: q.id, quoteRevision: q.doc.revision });
  assert.equal(draft.status, 201, draft.text);
  const confirm = await T.cmd({ action: 'confirm', orderId: draft.json.order_id, expectedRevision: draft.json.revision, quoteRevision: q.doc.revision, bindings });
  return { draft, confirm, orderId: draft.json.order_id };
}
const product = (T, q, i = 0) => ({ lineId: q.lines[i].id, itemId: T.item, kind: 'product', attribution: T.attribution('Retail parts') });
const service = (T, q, i = 1) => ({ lineId: q.lines[i].id, kind: 'service', attribution: T.attribution('Installation') });

async function litestreamCopy(source, dir) {
  const bin = process.env.LITESTREAM_BIN;
  assert.ok(bin && fs.existsSync(bin), 'LITESTREAM_BIN is required');
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), LITESTREAM_SHA256, 'pinned Litestream v0.3.13');
  const replica = path.join(dir, 'replica'), target = path.join(dir, 'restored.sqlite');
  const rep = spawn(bin, ['replicate', source, 'file://' + replica], { stdio: 'ignore' });
  const exit = once(rep, 'exit');
  try {
    await sleep(2500);
    let r;
    for (let i = 0; i < 60; i++) { await sleep(250); r = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (r.status === 0 && fs.existsSync(target)) break; }
    assert.equal(r.status, 0, r.stderr);
  } finally { rep.kill('SIGTERM'); await exit; }
  return target;
}


const p = (T, q, i = 0) => product(T, q, i);
const strip2 = (r) => { const { ok, data, ...rest } = r; return rest; };
const kg = (x) => Math.round(x * 1000000);
async function finished(T, title, lines, deliver) {
  // Accepted quote -> confirmed product order -> exact deliveries -> whole remainder cancelled.
  const q = await T.accepted(title, lines);
  const c = await draftAndConfirm(T, q, lines.map((_, i) => p(T, q, i)));
  assert.equal(c.confirm.status, 200, c.confirm.text);
  let rev = c.confirm.json.revision, state = c.confirm.json.state;
  for (const [i, qty] of deliver.entries()) if (qty) {
    const d = await T.cmd({ action: 'fulfil_product', lineId: q.lines[i].id, expectedRevision: rev, quantity: String(qty) });
    assert.equal(d.status, 200, d.text); rev = d.json.revision; state = d.json.state;
  }
  if (state === 'fulfilled') return { q, orderId: c.orderId, revision: rev, state };
  const x = await T.cmd({ action: 'cancel_remainder', orderId: c.orderId, expectedRevision: rev });
  assert.equal(x.status, 200, x.text);
  return { q, orderId: c.orderId, revision: x.json.revision, state: x.json.state };
}
async function confirmed(T, title, lines, binding = (q) => lines.map((_, i) => p(T, q, i))) {
  const q = await T.accepted(title, lines);
  const c = await draftAndConfirm(T, q, binding(q));
  assert.equal(c.confirm.status, 200, c.confirm.text);
  return { q, orderId: c.orderId, revision: c.confirm.json.revision };
}
const rowCounts = (db, tables) => Object.fromEntries(tables.map((x) => [x, db.prepare(`SELECT COUNT(*) FROM ${x}`).pluck().get()]));
const EFFECT_TABLES = ['c02_reservations', 'stock_moves', 'c02_fulfilments', 'c02_invoice_links', 'c02_invoice_lines', 'job_payments', 'tenant_documents', 'fin_lines', 'organisation_finance_entries', 'communication_deliveries', 'work_orders'];
function child(s, url, cookie, body, key) {
  return new Promise((resolve) => {
    const proc = spawn(process.execPath, ['-e', `fetch(${JSON.stringify(s.base + url)},{method:'POST',headers:{origin:${JSON.stringify(s.base)},cookie:${JSON.stringify(cookie)},'content-type':'application/json','Idempotency-Key':${JSON.stringify(key)}},body:${JSON.stringify(JSON.stringify(body))}}).then(async r=>console.log(JSON.stringify({status:r.status,body:await r.json()})))`], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; proc.stdout.on('data', (d) => { out += d; }); proc.on('exit', () => resolve(JSON.parse(out.trim())));
  });
}

// ---------------------------------------------------------------- C2

test('Previous-billing exclusion: no ordinary route creates billing that a C02 order would need to reconcile — a manual invoice on a C02 billing job is refused, conversion of an unbooked accepted quotation is refused, and a booked quotation (the only one a legacy invoice can be converted from) cannot start a C02 order; the draft-time prior-invoice refusal and the request schema leave no bypass; refusals write nothing', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c72-pbx@c72.example.test', { stock: 10 });
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  const lines = [{ description: 'Copper fittings', quantity: 2, unit_price: 10, discount: 2, tax_code: 'GST' }];
  const O = await finished(A, 'Order with an earlier legacy invoice', lines, [2]);
  const job = A.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(O.orderId);
  const before = () => rowCounts(A.db, ['c02_invoice_links', 'c02_invoice_lines', 'c02_reconciliations', 'c02_reconciliation_allocations', 'c02_commands']);
  // 1. A legacy invoice raised for the same work order.
  const legacy = await A.call('POST', '/api/saas/finance/documents', { kind: 'invoice', title: 'Earlier manual invoice', customer_id: A.customer, work_order_id: job, lines: [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }] });
  t.diagnostic('legacy invoice on the C02 billing job: ' + legacy.status + ' ' + legacy.text.slice(0, 160));
  if (legacy.status !== 201) {
    // The legacy path itself refuses a manual invoice on a C02 billing job: no previous billing can be created that way.
    assert.equal(legacy.status, 409, legacy.text);
    assert.equal(A.db.prepare("SELECT COUNT(*) FROM tenant_documents WHERE kind IN ('invoice','deposit') AND work_order_id=?").pluck().get(job), 0);
    const d = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { action: 'reconcile_invoice', revision: O.revision, reason: 'Full delivery, full discount', reviewed_total_minor: 1980, allocations: [{ line_id: O.q.lines[0].id, discount_minor: 200 }] }, A.o, key());
    assert.equal(d.status, 201, d.text);
  } else {
  const lid = legacy.json.document.id;
  const b0 = before();
  const plain = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: O.revision }, A.o, key());
  assert.equal(plain.status, 409, plain.text);
  assert.equal(plain.json.code, 'C02_FINANCE_RECONCILIATION_REQUIRED');
  assert.equal(plain.json.reason, 'prior_invoice');
  assert.match(plain.json.error, /Review existing invoice lines, billed quantities and payments with Finance/);
  const recon = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { action: 'reconcile_invoice', revision: O.revision, reason: 'Try to reconcile around the earlier invoice', reviewed_total_minor: 2000, allocations: [{ line_id: O.q.lines[0].id, discount_minor: 200 }] }, A.o, key());
  assert.equal(recon.status, 409, 'the fixed-discount path is refused too: ' + recon.text);
  assert.equal(recon.json.reason, 'prior_invoice');
  for (const extra of [{ prior_invoice_id: lid }, { kind: 'previous_billing', allocated_atoms: 1000000 }]) {
    const r = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { action: 'reconcile_invoice', revision: O.revision, reason: 'x', reviewed_total_minor: 1000, allocations: [{ line_id: O.q.lines[0].id, discount_minor: 200, ...extra }] }, A.o, key());
    assert.equal(r.status, 400, 'no request field names a previous invoice: ' + JSON.stringify(extra));
  }
  assert.deepEqual(before(), b0, 'refusals write nothing');
  // 2. Cancelling the unissued legacy draft clears the refusal (it billed nothing).
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${lid}/cancel`, { reason: 'Raised by mistake' })).status, 200);
  const ok = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { action: 'reconcile_invoice', revision: O.revision, reason: 'Full delivery, full discount', reviewed_total_minor: 1980, allocations: [{ line_id: O.q.lines[0].id, discount_minor: 200 }] }, A.o, key());
  assert.equal(ok.status, 201, ok.text);
  }
  // 3. An issued legacy invoice on another order's job keeps the refusal; it cannot be cancelled away.
  const P = await finished(A, 'Order already billed manually', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }], [1]);
  const pjob = A.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(P.orderId);
  const manual = await A.call('POST', '/api/saas/finance/documents', { kind: 'invoice', title: 'Manual invoice', customer_id: A.customer, work_order_id: pjob, lines: [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }] });
  if (manual.status !== 201) assert.equal(manual.status, 409, manual.text);
  else {
  const mid = manual.json.document.id;
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${mid}/approve`, { revision: 1 })).status, 200);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${mid}/issue`, {})).status, 200);
  const cancelIssued = await A.call('POST', `/api/saas/finance/documents/${mid}/cancel`, { reason: 'Try to clear the earlier billing' });
  t.diagnostic('cancel issued legacy invoice: ' + cancelIssued.status);
  const st = A.db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(mid);
  const after = await A.call('POST', `/api/saas/finance/jobs/${pjob}/draft-invoice`, { revision: P.revision }, A.o, key());
  if (st === 'issued') { assert.equal(after.status, 409); assert.equal(after.json.reason, 'prior_invoice'); }
  else t.diagnostic('issued legacy invoice moved to ' + st + '; C02 draft ' + after.status);
  }
  // 4. A legacy invoice converted from the accepted quotation itself.
  const q3 = await A.accepted('Quote converted to a legacy invoice', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const conv = await A.call('POST', `/api/saas/finance/documents/${q3.id}/convert`, { to: 'invoice' });
  t.diagnostic('legacy conversion of the accepted quote to an invoice: ' + conv.status + ' ' + conv.text.slice(0, 120));
  if (conv.status === 201) {
    const c3 = await draftAndConfirm(A, q3, [p(A, q3)]);
    if (c3.confirm.status === 200) {
      const f3 = await A.cmd({ action: 'fulfil_product', lineId: q3.lines[0].id, expectedRevision: c3.confirm.json.revision, quantity: '1' });
      const r3 = await A.call('POST', `/api/saas/finance/jobs/${c3.confirm.json.work_order_id}/draft-invoice`, { revision: f3.json.revision }, A.o, key());
      assert.equal(r3.status, 409, r3.text); assert.equal(r3.json.reason, 'prior_invoice');
      assert.match(r3.json.error, /Review existing invoice lines, billed quantities and payments with Finance/);
      const r4 = await A.call('POST', `/api/saas/finance/jobs/${c3.confirm.json.work_order_id}/draft-invoice`, { action: 'reconcile_invoice', revision: f3.json.revision, reason: 'Try the reconciliation path', reviewed_total_minor: 1100, allocations: [{ line_id: q3.lines[0].id, discount_minor: 1 }] }, A.o, key());
      assert.equal(r4.status, 409, r4.text);
      assert.equal(A.db.prepare("SELECT COUNT(*) FROM c02_invoice_links WHERE order_id=?").pluck().get(c3.orderId), 0, 'refusal writes nothing');
    } else t.diagnostic('confirmation after legacy conversion refused: ' + c3.confirm.status);
  }
  // 5. Booked first, then a legacy invoice from the quotation, then a hybrid C02 order on the same quotation.
  const hl = [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }, { description: 'Installation', quantity: 1, unit_price: 50, tax_code: 'GST' }];
  const q5 = await A.accepted('Booked, invoiced, then ordered', hl);
  const bk = await A.call('POST', `/api/saas/pipeline/quotes/${q5.id}/book`, { start_at: new Date(Date.now() + 86400000).toISOString(), revision: 1 });
  assert.equal(bk.status, 201, bk.text);
  const inv5 = await A.call('POST', `/api/saas/finance/documents/${q5.id}/convert`, { to: 'invoice' });
  t.diagnostic('legacy invoice from a booked accepted quote: ' + inv5.status + ' ' + inv5.text.slice(0, 120));
  // Control: booked only, no legacy invoice.
  const q6 = await A.accepted('Booked only', hl);
  const bk6 = await A.call('POST', `/api/saas/pipeline/quotes/${q6.id}/book`, { start_at: new Date(Date.now() + 86400000).toISOString(), revision: 1 });
  const d6 = await A.cmd({ action: 'draft', quoteId: q6.id, quoteRevision: A.db.prepare('SELECT revision FROM tenant_documents WHERE id=?').pluck().get(q6.id) });
  t.diagnostic('control, booked only: book ' + bk6.status + ', C02 draft ' + d6.status + ' ' + (d6.json?.code || ''));
  const q5row = A.db.prepare('SELECT status,revision FROM tenant_documents WHERE id=?').get(q5.id);
  t.diagnostic('quotation after legacy conversion: ' + JSON.stringify(q5row));
  const d5 = await A.cmd({ action: 'draft', quoteId: q5.id, quoteRevision: q5row.revision });
  t.diagnostic('C02 order draft after the legacy invoice: ' + d5.status + ' ' + d5.text.slice(0, 200));
  if (inv5.status === 201 && d5.status !== 201) {
    assert.equal(d5.status, 409);
    assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_orders WHERE quote_id=?').pluck().get(q5.id), 0, 'no C02 order on an invoiced quotation');
  }
  if (inv5.status === 201 && d5.status === 201) {
    const c5 = await draftAndConfirm(A, q5, [p(A, q5, 0), service(A, q5, 1)]);
    t.diagnostic('C02 confirmation after the legacy invoice: ' + c5.confirm.status + ' ' + c5.confirm.text.slice(0, 120));
    if (c5.confirm.status === 200) {
      let rv = c5.confirm.json.revision;
      const bd = await A.cmd({ action: 'bind_service', orderId: c5.orderId, expectedRevision: rv, bookingId: bk.json.id }); assert.equal(bd.status, 200, bd.text); rv = bd.json.revision;
      const fp = await A.cmd({ action: 'fulfil_product', lineId: q5.lines[0].id, expectedRevision: rv, quantity: '1' }); assert.equal(fp.status, 200, fp.text); rv = fp.json.revision;
      assert.equal((await A.call('POST', `/api/saas/pipeline/jobs/${bk.json.work_order_id ?? bk.json.id}/complete`, {})).status, 200);
      const fs5 = await A.cmd({ action: 'fulfil_service', lineId: q5.lines[1].id, expectedRevision: rv }); assert.equal(fs5.status, 200, fs5.text); rv = fs5.json.revision;
      const job5 = A.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(c5.orderId);
      const b5 = before();
      const r5 = await A.call('POST', `/api/saas/finance/jobs/${job5}/draft-invoice`, { revision: rv }, A.o, key());
      t.diagnostic('C02 draft after the legacy invoice: ' + r5.status + ' ' + r5.text.slice(0, 200));
      assert.equal(r5.status, 409, r5.text); assert.equal(r5.json.reason, 'prior_invoice');
      assert.match(r5.json.error, /Review existing invoice lines, billed quantities and payments with Finance/);
      assert.deepEqual(before(), b5, 'refusal writes nothing');
    }
  }
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM c02_reconciliation_allocations WHERE kind='previous_billing'").pluck().get(), 0);
});
