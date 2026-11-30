// Claude independent version 6 successor (Checkpoint 072) to qa/programme/c02-bounded-v5-successor.test.mjs (Checkpoint 070),
// itself the version 5 successor of the unchanged CP067 file. On version 6 the version 5 successor fails only at its five
// version literals (5); this file changes exactly those five to 6. Every other line is byte-identical.
// Claude independent successor (Checkpoint 070) to qa/programme/c02-bounded-independent.test.mjs (Checkpoint 067).
// The historical file is unchanged and still asserts C02 schema version 4. On the version 5 candidate it fails
// in three tests, only at those five literal version assertions. The CP068 executable passes it 7/7. This
// successor is the historical file byte for byte apart from this header and the five version literals
// (4 -> 5, at the same assertions). It therefore re-verifies the complete original operational, security,
// inventory, identity, remedy/export/restore and cost-evidence invariants under version 5. Version 5 keeps the
// version 4 identity triggers, and test 5 still exercises them. The original B1 fixture (seeded sent ->
// accepted quote state) is retained deliberately, so the invariant is unchanged. Checkpoint 070's
// c02-v5-independent.test.mjs covers the real acceptance paths.
// (checkout at 0d22405, historical route inventory); OPRUN_C02_V3_TREE (checkout at be97ef7, defective version 3).
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto, { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import vm from 'node:vm';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { pathToFileURL } from 'node:url';
import { setTimeout as sleep } from 'node:timers/promises';
import Database from 'better-sqlite3';
import { verifyAuditChain } from '../../src/db.js';
import { installC02Schema, verifyC02Schema, validateC02Startup } from '../../src/c02-schema.js';
import { createFinance } from '../../src/finance/service.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const ROOT = new URL('../../', import.meta.url).pathname;
const LITESTREAM_SHA256 = 'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb';
const OPS = '/api/saas/pipeline/commercial-operations';
const AUTHORISED_C02_ROUTES = [
  "get '/api/saas/pipeline/commercial-orders/:id'", "get '/api/saas/stock/items/:id/operations'", "get '/api/saas/stock/remedy-cases/:id'",
  "post '/api/saas/pipeline/commercial-operations'", "post '/api/saas/stock/items/:id/operations'", "post '/api/saas/stock/remedy-cases'",
];
const open = (file) => { const db = new Database(file); db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON'); return db; };
const at = () => new Date().toISOString();

function member(dbPath, org, role, email, { policy } = {}) {
  const db = new Database(dbPath), now = at(), uid = randomUUID(), token = crypto.randomBytes(24).toString('hex');
  try {
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)').run(uid, email, role, 'x', 'x', now, now);
    try { db.prepare('UPDATE users SET email_verified=1,phone_verified=1 WHERE id=?').run(uid); } catch { /* older schema */ }
    db.prepare('INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,?,?)').run(org, uid, role, now);
    db.prepare('INSERT INTO user_sessions (id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES (?,?,?,?,?,?)').run(randomUUID(), uid, crypto.createHash('sha256').update(token).digest('hex'), new Date(Date.now() + 3600000).toISOString(), now, now);
    if (policy) db.prepare("INSERT INTO staff_access_policies (organisation_id,user_id,membership_created_at,mode,grants_json,updated_by,updated_at) VALUES (?,?,?,'custom',?,?,?)").run(org, uid, now, JSON.stringify(policy), uid, now);
  } finally { db.close(); }
  return { uid, cookie: 'fp_session=' + token, role };
}

// One tenant prepared through the existing application routes: GST settings, an approved two-activity workspace
// plan, a customer, an enrolled stock item with mixed receipt costs, and issued quotes. The only seeded state is the
// quote transition sent -> accepted, which no application route performs (B1).
async function tenant(s, email, { label = 'A' } = {}) {
  const o = await seedOwner(s, { email });
  const db = open(s.dbPath);
  const call = (m, u, body, actor = o, headers = {}) => s.call(m, u, { cookie: actor.cookie, body, headers });
  const cmd = (body, actor = o, key = randomUUID()) => call('POST', OPS, body, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key }));
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn=? WHERE id=?").run(label === 'B' ? '53004085616' : '51824753556', o.org); // synthetic ABN (setup fixture)
  assert.equal((await call('PUT', '/api/saas/finance/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 })).status, 200);
  const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
  await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value: 'products: Retail parts\nservices: Installation', state: 'answered', revision: session.revision });
  const d = (await call('GET', '/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan = await call('POST', '/api/saas/workspace-configuration/adaptive-proposal/approve', { consent: true, expected_revision: d.current.revision, expected_context: d.current.context, proposal_token: d.proposal.proposal_token });
  assert.equal(plan.status, 201, plan.text);
  const acts = Object.fromEntries(plan.json.configuration.activities.map((a) => [a.label, a]));
  const attribution = (name) => ({ revision: plan.json.revision, activityId: acts[name].key, packId: acts[name].pack_key });
  const customer = (await call('POST', '/api/saas/customers', { name: `Synthetic Buyer ${label}`, email: `buyer-${label.toLowerCase()}@example.test` })).json.id;
  const item = (await call('POST', '/api/saas/stock/items', { name: `Copper fittings ${label}`, unit: 'kg', cost: 1.01 })).json.id;
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: 5, unit_cost: 1.01 })).status < 300, true, 'legacy receipt before enrolment');
  async function quote(title, lines) {
    const q = await call('POST', '/api/saas/finance/documents', { kind: 'quote', title, customer_id: customer, lines });
    assert.equal(q.status, 201, q.text);
    const id = q.json.document.id;
    assert.equal((await call('POST', `/api/saas/finance/documents/${id}/approve`, { revision: 1 })).status, 200);
    assert.equal((await call('POST', `/api/saas/finance/documents/${id}/issue`, {})).status, 200);
    db.prepare("UPDATE tenant_documents SET status='accepted',acceptance_evidence='Synthetic acceptance evidence (B1 fixture)' WHERE organisation_id=? AND id=? AND status='sent'").run(o.org, id);
    return { id, lines: db.prepare('SELECT id,description,quantity FROM fin_lines WHERE organisation_id=? AND document_id=? ORDER BY position').all(o.org, id) };
  }
  return { o, db, call, cmd, attribution, customer, item, quote, plan: plan.json };
}

const stockOps = (t, body, key = randomUUID(), actor = t.o) => t.call('POST', `/api/saas/stock/items/${t.item}/operations`, body, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key }));
const orderOf = async (t, id, actor = t.o) => (await t.call('GET', `/api/saas/pipeline/commercial-orders/${id}`, undefined, actor)).json;
const routeInventory = (root) => fs.readdirSync(path.join(root, 'src')).filter((f) => f.endsWith('.js')).flatMap((f) => [...fs.readFileSync(path.join(root, 'src', f), 'utf8').matchAll(/app\.(get|post|put|patch|delete)\(\s*([^,]+),/g)].map((m) => m[1] + ' ' + m[2].trim())).sort();

// ---------------------------------------------------------------- 1. successor route assertion
test('Successor route assertion: every historical route is preserved and the only additions are the six authorised C02 owner routes; each is owner-only, schema-phased and tenant-derived; C01 identity code and O1 guidance are unchanged', () => {
  const historical = process.env.OPRUN_C01_DEFECTIVE_TREE;
  assert.ok(historical && fs.existsSync(path.join(historical, 'src')), 'OPRUN_C01_DEFECTIVE_TREE is required');
  const before = routeInventory(historical), after = routeInventory(ROOT);
  const remaining = [...after];
  for (const route of before) {
    const i = remaining.indexOf(route);
    assert.ok(i >= 0, 'historical route preserved: ' + route);
    remaining.splice(i, 1);
  }
  assert.deepEqual(remaining.sort(), [...AUTHORISED_C02_ROUTES].sort(), 'only the six authorised additions');
  const src = fs.readFileSync(path.join(ROOT, 'src', 'c02-owner-routes.js'), 'utf8');
  for (const route of AUTHORISED_C02_ROUTES) {
    const [method, quoted] = route.split(' ');
    assert.match(src, new RegExp(`app\\.${method}\\(${quoted.replace(/[/:.*?]/g, '\\$&')}, \\.\\.\\.owner,`), 'owner middleware on ' + route);
  }
  assert.match(src, /const owner = \[requireSaasUser,requireSaasRole\('owner'\)\]/);
  assert.match(src, /organisationId:req\.saas\.organisation_id,actorId:req\.saas\.user_id/, 'tenant and actor come from the session');
  assert.doesNotMatch(src, /req\.(body|query|params)\.(organisation|org|tenant|workspace)/i, 'no client-supplied tenant');
  const copy = (root) => { const sb = { window: {} }; vm.runInNewContext(fs.readFileSync(path.join(root, 'saas/workspace-interview-copy.js'), 'utf8'), sb); return sb.window.OprunInterviewCopy; };
  const accepted = process.env.OPRUN_C01_ACCEPTED_TREE;
  assert.ok(accepted && fs.existsSync(path.join(accepted, 'saas')), 'OPRUN_C01_ACCEPTED_TREE (aed7fcf) is required');
  const [now, then] = [copy(ROOT), copy(accepted)];
  assert.equal(fs.readFileSync(path.join(ROOT, 'saas/workspace-interview.js'), 'utf8'), fs.readFileSync(path.join(accepted, 'saas/workspace-interview.js'), 'utf8'), 'O1 interface unchanged since acceptance');
  for (const key of ['identityReview', 'identityPack', 'identityActivity']) for (const lang of ['en', 'hi', 'ur', 'ar']) assert.equal(now[lang][key], then[lang][key]);
});

// ---------------------------------------------------------------- 2. commercial, stock and finance through routes
test('Authenticated owner operations: draft, confirmation with stable line identity and attribution, multi-SKU-safe holds, partial product fulfilment, explicit remainder cancellation, product anchor, service binding and fulfilment, consolidated draft, approval and local issue; replay never duplicates stock or invoices; legacy Finance and Pipeline paths are refused; profit is withheld', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c67-ops@c67.example.test');
  installC02Schema(A.db);
  assert.equal(verifyC02Schema(A.db), 6);
  // Enrolment on the exact historical grid, then a reservation-aware receipt through the existing stock route.
  assert.equal((await stockOps(A, { action: 'enroll', unit: 'kg', quantumAtoms: 3000 })).status, 409, 'grid that cannot represent 5 kg is refused');
  const enrol = await stockOps(A, { action: 'enroll', unit: 'kg', quantumAtoms: 100000 });
  assert.equal(enrol.status, 201, enrol.text);
  const receipt = await A.call('POST', `/api/saas/stock/items/${A.item}/move`, { kind: 'in', qty: 1, unit_cost: 1.25 }, A.o, { 'Idempotency-Key': randomUUID() });
  assert.ok(receipt.status < 300, receipt.text);
  const moves = () => A.db.prepare('SELECT kind,qty,unit_cost_cents FROM stock_moves WHERE organisation_id=? AND item_id=? ORDER BY rowid').all(A.o.org, A.item);
  assert.equal(moves().length, 2);
  // Product-only order: draft, confirm (automatic hold), partial fulfilment, explicit remainder cancellation.
  const P = await A.quote('Fittings order', [{ description: 'Copper fittings', quantity: 2, unit_price: 10, tax_code: 'GST' }]);
  const draft = await A.cmd({ action: 'draft', quoteId: P.id, quoteRevision: 1 });
  assert.equal(draft.status, 201, draft.text);
  const order = draft.json.order_id;
  const bad = await A.cmd({ action: 'confirm', orderId: order, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: P.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Installation') }] });
  assert.equal(bad.status, 409, 'service activity cannot attribute a product line');
  const confirm = await A.cmd({ action: 'confirm', orderId: order, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: P.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') }] });
  assert.equal(confirm.status, 200, confirm.text);
  assert.equal(confirm.json.state, 'reserved');
  let view = await orderOf(A, order);
  assert.deepEqual(view.lines.map((l) => [l.id, l.kind, l.qty_atoms, l.held_atoms, l.approved_revision]), [[P.lines[0].id, 'product', 2000000, 2000000, A.plan.revision]], 'stable line identity is the quote line');
  const ops = (await A.call('GET', `/api/saas/stock/items/${A.item}/operations`)).json;
  assert.deepEqual([ops.stock.ledger_atoms, ops.stock.held_atoms, ops.stock.available_atoms], ['6000000', '2000000', '4000000']);
  assert.equal(moves().length, 2, 'a reservation is not a physical movement');
  // The product anchor must be created before fulfilment (see B2: afterwards it is refused).
  const anchor = await A.cmd({ action: 'anchor', orderId: order, expectedRevision: confirm.json.revision });
  assert.equal(anchor.status, 201, anchor.text);
  const job = anchor.json.work_order_id;
  const afterAnchor = (await orderOf(A, order)).order.revision;
  const fulfil = await A.cmd({ action: 'fulfil_product', lineId: P.lines[0].id, expectedRevision: afterAnchor, quantity: '1.5' });
  assert.equal(fulfil.status, 200, fulfil.text);
  const replay = await A.cmd({ action: 'fulfil_product', lineId: P.lines[0].id, expectedRevision: afterAnchor, quantity: '1.5' }, A.o, fulfil.key);
  assert.deepEqual([replay.status, replay.json], [fulfil.status, fulfil.json], 'replay returns the receipt');
  const conflict = await A.cmd({ action: 'fulfil_product', lineId: P.lines[0].id, expectedRevision: afterAnchor, quantity: '0.5' }, A.o, fulfil.key);
  assert.deepEqual([conflict.status, conflict.json.code], [409, 'COMMAND_KEY_CONFLICT'], 'conflicting fingerprint');
  assert.equal(moves().filter((m) => m.kind === 'use').length, 1, 'no duplicate stock deduction after replay');
  assert.deepEqual(moves().at(-1), { kind: 'use', qty: -1.5, unit_cost_cents: 125 });
  const cancel = await A.cmd({ action: 'cancel', lineId: P.lines[0].id, expectedRevision: Number(fulfil.json.revision), quantity: '0.5' });
  assert.equal(cancel.status, 200, cancel.text);
  view = await orderOf(A, order);
  assert.deepEqual([view.order.state, view.lines[0].cancelled_atoms, view.lines[0].fulfilled_atoms, view.lines[0].held_atoms], ['partially_fulfilled_remainder_cancelled', 500000, 1500000, 0]);
  const jobRow = A.db.prepare('SELECT start_at,completed_at,status,required_workers,product_order_id FROM work_orders WHERE organisation_id=? AND id=?').get(A.o.org, job);
  assert.deepEqual(jobRow, { start_at: null, completed_at: null, status: 'product_fulfilment', required_workers: 0, product_order_id: order });
  // Legacy Finance and Pipeline entry points refuse the product anchor.
  for (const [m, u, body] of [['POST', `/api/saas/pipeline/jobs/${job}/complete`, {}], ['POST', `/api/saas/pipeline/jobs/${job}/invoice`, {}],
    ['POST', '/api/saas/finance/documents', { kind: 'invoice', title: 'Direct', customer_id: A.customer, work_order_id: job, lines: [{ description: 'x', quantity: 1, unit_price: 1, tax_code: 'GST' }] }],
    ['POST', `/api/saas/finance/documents/${P.id}/convert`, { to: 'invoice' }]]) {
    const r = await A.call(m, u, body);
    assert.ok(r.status >= 400 && r.status < 500, `${u} refused: ${r.status} ${r.text}`);
  }
  // Consolidated draft, approval and local issue through the changed Finance routes.
  const k = randomUUID();
  const inv = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: view.order.revision }, A.o, { 'Idempotency-Key': k });
  assert.equal(inv.status, 201, inv.text);
  assert.deepEqual((await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: view.order.revision }, A.o, { 'Idempotency-Key': k })).json, inv.json, 'draft receipt replay');
  assert.equal((await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: view.order.revision }, A.o, { 'Idempotency-Key': randomUUID() })).status, 409, 'draft uniqueness');
  const invoice = inv.json.invoice_id;
  const lines = A.db.prepare('SELECT quantity,unit_cents,ex_cents,gst_cents FROM fin_lines WHERE organisation_id=? AND document_id=?').all(A.o.org, invoice);
  assert.deepEqual(lines, [{ quantity: 1.5, unit_cents: 1000, ex_cents: 1500, gst_cents: 150 }], 'delivered quantity only, current sales tax');
  assert.equal((await A.call('PUT', `/api/saas/finance/documents/${invoice}`, { title: 'Edited' })).status >= 400, true, 'consolidated invoice not editable through the legacy edit');
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${invoice}/approve`, { revision: 1 })).status, 400, 'approval requires a command key');
  const approve = await A.call('POST', `/api/saas/finance/documents/${invoice}/approve`, { revision: 1 }, A.o, { 'Idempotency-Key': randomUUID() });
  assert.equal(approve.status, 200, approve.text);
  const issueKey = randomUUID();
  const issue = await A.call('POST', `/api/saas/finance/documents/${invoice}/issue`, { revision: 1 }, A.o, { 'Idempotency-Key': issueKey });
  assert.equal(issue.status, 200, issue.text);
  assert.deepEqual((await A.call('POST', `/api/saas/finance/documents/${invoice}/issue`, { revision: 1 }, A.o, { 'Idempotency-Key': issueKey })).json, issue.json);
  const doc = A.db.prepare('SELECT status,amount_cents,gst_cents,work_order_id FROM tenant_documents WHERE organisation_id=? AND id=?').get(A.o.org, invoice);
  assert.deepEqual(doc, { status: 'issued', amount_cents: 1500, gst_cents: 150, work_order_id: job });
  assert.equal(A.db.prepare("SELECT COUNT(*) n FROM tenant_documents WHERE organisation_id=? AND kind='invoice'").get(A.o.org).n, 1, 'no duplicate invoice');
  assert.throws(() => A.db.prepare('UPDATE c02_invoice_lines SET billed_atoms=1 WHERE organisation_id=?').run(A.o.org), 'immutable invoice mapping');
  assert.equal(A.db.prepare("SELECT COUNT(*) n FROM organisation_finance_entries WHERE organisation_id=? AND entry_type='expense'").get(A.o.org).n, 0, 'no purchase expense or input credit');
  assert.equal(A.db.prepare('SELECT COUNT(*) n FROM communication_deliveries WHERE organisation_id=?').get(A.o.org).n, 0, 'no dispatch');
  // Reporting: unresolved product cost is withheld, never zero.
  const pl = (await A.call('GET', '/api/saas/finance/reports/pl?from=2000-01-01&to=2100-01-01')).json.report;
  assert.deepEqual([pl.profit_cents, pl.costing_status], [null, 'purchase_tax_unresolved'], 'P&L profit withheld');
  const before = (await A.call('GET', '/api/saas/finance/reports/pl?from=2000-01-01&to=2000-12-31')).json.report;
  assert.notEqual(before.profit_cents, null, 'a period ending before delivery is unaffected');
  const jobs = (await A.call('GET', '/api/saas/finance/jobs')).json;
  const jp = jobs.jobs.find((j) => j.id === job);
  assert.deepEqual([jp.profit_cents, jp.costing_status], [null, 'purchase_tax_unresolved'], 'job profit withheld');
  const centre = (await A.call('GET', '/api/saas/command-centre')).json;
  assert.deepEqual([centre.finance.profit_cents, centre.finance.costing_status], [null, 'purchase_tax_unresolved'], 'dashboard summary withheld');
  const overview = (await A.call('GET', '/api/saas/finance/overview')).json;
  assert.equal(overview.current.profit_cents, null, 'finance overview margin withheld this month');
  assert.ok(overview.history.every((h) => h.profit_cents === null || h.month < new Date().toISOString().slice(0, 7)), 'months ending after delivery withheld');
  const csv = await A.call('GET', '/api/saas/finance/reports/pl.csv?from=2000-01-01&to=2100-01-01');
  assert.equal(csv.status, 200);
  assert.doesNotMatch(csv.text, /Profit,0(\.00)?\b/i, 'CSV never shows unresolved profit as zero');
  const fin = (await A.call('GET', '/api/saas/finance')).json;
  assert.deepEqual([fin.summary.net_profit_cents, fin.summary.costing_status], [null, 'purchase_tax_unresolved']);
  A.db.prepare('UPDATE work_orders SET gst_applies=0 WHERE organisation_id=? AND id=?').run(A.o.org, job);
  assert.equal((await A.call('GET', '/api/saas/finance')).json.summary.net_profit_cents, null, 'changing the sales GST flag does not establish purchase treatment');
  // Hybrid: product hold, service booking through the existing Pipeline, service evidence only after completion.
  const H = await A.quote('Supply and install', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }, { description: 'Installation', quantity: 1, unit_price: 50, tax_code: 'GST' }]);
  const hd = await A.cmd({ action: 'draft', quoteId: H.id, quoteRevision: 1 });
  const hc = await A.cmd({ action: 'confirm', orderId: hd.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [
    { lineId: H.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') },
    { lineId: H.lines[1].id, kind: 'service', attribution: A.attribution('Installation') }] });
  assert.equal(hc.status, 200, hc.text);
  const book = await A.call('POST', `/api/saas/pipeline/quotes/${H.id}/book`, { start_at: '2030-01-02T09:00:00+08:00', revision: 1 });
  assert.equal(book.status, 201, book.text);
  const bind = await A.cmd({ action: 'bind_service', orderId: hd.json.order_id, expectedRevision: hc.json.revision, bookingId: book.json.id });
  assert.equal(bind.status, 200, bind.text);
  const early = await A.cmd({ action: 'fulfil_service', lineId: H.lines[1].id, expectedRevision: Number(bind.json.revision) });
  assert.deepEqual([early.status, early.json.code], [409, 'C02_SERVICE_EVIDENCE_REQUIRED'], 'no artificial service completion');
  assert.equal((await A.call('POST', `/api/saas/pipeline/jobs/${book.json.work_order_id}/complete`, {})).status, 200);
  const svc = await A.cmd({ action: 'fulfil_service', lineId: H.lines[1].id, expectedRevision: Number(bind.json.revision) });
  assert.equal(svc.status, 200, svc.text);
  const prod = await A.cmd({ action: 'fulfil_product', lineId: H.lines[0].id, expectedRevision: Number(svc.json.revision), quantity: '1' });
  assert.equal(prod.status, 200, prod.text);
  assert.equal((await orderOf(A, hd.json.order_id)).order.state, 'fulfilled');
  const hinv = await A.call('POST', `/api/saas/finance/jobs/${book.json.work_order_id}/draft-invoice`, { revision: Number(prod.json.revision) }, A.o, { 'Idempotency-Key': randomUUID() });
  assert.equal(hinv.status, 201, hinv.text);
  assert.deepEqual(A.db.prepare('SELECT description,quantity,ex_cents FROM fin_lines WHERE organisation_id=? AND document_id=? ORDER BY position').all(A.o.org, hinv.json.invoice_id),
    [{ description: 'Copper fittings', quantity: 1, ex_cents: 1000 }, { description: 'Installation', quantity: 1, ex_cents: 5000 }]);
  // Product cost is never added to the service job's legacy materials.
  assert.equal(A.db.prepare("SELECT COUNT(*) n FROM organisation_finance_entries WHERE organisation_id=? AND work_order_id=? AND category='Materials'").get(A.o.org, book.json.work_order_id).n, 0);
  const db = new Database(s.dbPath, { readonly: true });
  try { assert.equal(verifyAuditChain(db).ok, true); } finally { db.close(); }
  A.db.close();
});

// ---------------------------------------------------------------- 3. security matrix
test('Application security on the six routes and the changed Finance routes: owner only, explicit Finance grants, revoked membership, revoked grants, expired entitlement, stale sessions, foreign tenant references and receipt keys, revalidation before replay, schema phase; no private data or side effects on refusal', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c67-sec-a@c67.example.test', { label: 'A' }), B = await tenant(s, 'c67-sec-b@c67.example.test', { label: 'B' });
  // Before installation every new route is unavailable.
  assert.equal((await A.call('GET', `/api/saas/stock/items/${A.item}/operations`)).status, 404);
  installC02Schema(A.db);
  await stockOps(A, { action: 'enroll', unit: 'kg', quantumAtoms: 100000 });
  const P = await A.quote('Security order', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const draft = await A.cmd({ action: 'draft', quoteId: P.id, quoteRevision: 1 });
  const order = draft.json.order_id;
  const admin = member(s.dbPath, A.o.org, 'admin', 'c67-admin@c67.example.test');
  const manager = member(s.dbPath, A.o.org, 'manager', 'c67-manager@c67.example.test');
  const worker = member(s.dbPath, A.o.org, 'worker', 'c67-worker@c67.example.test');
  const revokedFinanceAdmin = member(s.dbPath, A.o.org, 'admin', 'c67-admin-nofin@c67.example.test', { policy: { finance: [] } });
  const rows = () => JSON.stringify(['c02_orders', 'c02_lines', 'c02_commands', 'c02_reservations', 'c02_remedy_cases', 'stock_moves'].map((tbl) => A.db.prepare(`SELECT COUNT(*) n FROM ${tbl}`).get().n));
  const before = rows();
  const routes = (actor) => [
    A.call('GET', `/api/saas/stock/items/${A.item}/operations`, undefined, actor),
    A.call('POST', `/api/saas/stock/items/${A.item}/operations`, { action: 'observe', quantity: '1' }, actor, { 'Idempotency-Key': randomUUID() }),
    A.call('POST', OPS, { action: 'confirm', orderId: order, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: P.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') }] }, actor, { 'Idempotency-Key': randomUUID() }),
    A.call('GET', `/api/saas/pipeline/commercial-orders/${order}`, undefined, actor),
    A.call('POST', '/api/saas/stock/remedy-cases', { action: 'create', orderId: order, lineId: null, defect: 'Synthetic defect', requestedOutcome: 'Replace', privateNotes: 'Private note', safetyConcern: false }, actor, { 'Idempotency-Key': randomUUID() }),
    A.call('GET', `/api/saas/stock/remedy-cases/${randomUUID()}`, undefined, actor),
  ];
  for (const actor of [admin, manager, worker]) for (const r of await Promise.all(routes(actor))) assert.equal(r.status, 403, `${actor.role}: ${r.text}`);
  assert.equal(rows(), before, 'staff refusals write nothing');
  // Foreign tenant references: B's owner cannot see or act on A's order, line, item or case.
  const foreign = [
    await B.call('GET', `/api/saas/pipeline/commercial-orders/${order}`),
    await B.call('GET', `/api/saas/stock/items/${A.item}/operations`),
    await B.cmd({ action: 'confirm', orderId: order, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: P.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') }] }),
    await B.cmd({ action: 'draft', quoteId: P.id, quoteRevision: 1 }),
  ];
  for (const r of foreign) {
    assert.ok([403, 404].includes(r.status), r.text);
    assert.ok(!r.text.includes(A.o.org) && !r.text.includes('Synthetic Buyer A') && !r.text.includes('Copper fittings A'), 'no disclosure');
  }
  // A's receipt key is not usable as a receipt by B: commands are tenant-scoped, so B's call is evaluated afresh.
  const conf = await A.cmd({ action: 'confirm', orderId: order, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: P.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') }] });
  assert.equal(conf.status, 200, conf.text);
  const crossKey = await B.cmd({ action: 'confirm', orderId: order, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: P.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') }] }, B.o, conf.key);
  assert.equal(crossKey.status, 404, 'foreign key + foreign target is unavailable, not A\'s receipt');
  // Revalidation before replay: revoked entitlement, stale session, demotion and revoked membership all stop replay.
  const replay = () => A.cmd({ action: 'confirm', orderId: order, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: P.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') }] }, A.o, conf.key);
  assert.deepEqual((await replay()).json, conf.json, 'replay works while authorised');
  A.db.prepare("UPDATE organisation_subscriptions SET status='trialing',payment_status='unpaid',trial_ends_at='2000-01-01T00:00:00.000Z' WHERE organisation_id=?").run(A.o.org);
  assert.notEqual((await replay()).status, 200, 'expired entitlement');
  A.db.prepare("UPDATE organisation_subscriptions SET status='active',payment_status='paid' WHERE organisation_id=?").run(A.o.org);
  A.db.prepare("UPDATE user_sessions SET expires_at='2000-01-01T00:00:00.000Z' WHERE user_id=?").run(A.o.uid);
  assert.equal((await replay()).status, 401, 'expired session');
  A.db.prepare('UPDATE user_sessions SET expires_at=? WHERE user_id=?').run(new Date(Date.now() + 3600000).toISOString(), A.o.uid);
  assert.deepEqual((await replay()).json, conf.json);
  // Finance grants: an admin without Finance cannot draft, approve or issue a consolidated invoice.
  assert.ok((await A.call('POST', `/api/saas/finance/jobs/${randomUUID()}/draft-invoice`, { revision: 1 }, revokedFinanceAdmin, { 'Idempotency-Key': randomUUID() })).status >= 400);
  // Invalid bodies and keys.
  for (const body of [{ action: 'draft', quoteId: P.id }, { action: 'hold', lineId: 'x', expectedRevision: 1, quantity: '1', organisationId: B.o.org }, { action: 'nuke' }]) {
    assert.equal((await A.cmd(body)).status, 400, JSON.stringify(body));
  }
  assert.equal((await A.call('POST', OPS, { action: 'draft', quoteId: P.id, quoteRevision: 1 }, A.o, { 'Idempotency-Key': 'not-a-uuid' })).status, 400);
  // Revoked membership.
  A.db.prepare("UPDATE memberships SET status='revoked' WHERE organisation_id=? AND user_id=?").run(A.o.org, A.o.uid);
  assert.ok([401, 403, 404].includes((await replay()).status), 'revoked membership');
  A.db.close(); B.db.close();
});

// ---------------------------------------------------------------- 4. stock contention and discrepancy
test('Inventory: competing holds from independent processes, legacy writes respect reservations, physical observation blocks commitments, replenishment keeps the observation open, affected-order release then recount restores availability, other orders keep their holds, unit and archive protection, unenrolled legacy behaviour', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c67-stock@c67.example.test');
  installC02Schema(A.db);
  await stockOps(A, { action: 'enroll', unit: 'kg', quantumAtoms: 100000 });
  const make = async (title, qty) => {
    const q = await A.quote(title, [{ description: 'Copper fittings', quantity: qty, unit_price: 10, tax_code: 'GST' }]);
    const d = await A.cmd({ action: 'draft', quoteId: q.id, quoteRevision: 1 });
    return { q, order: d.json.order_id, line: q.lines[0].id };
  };
  const [x, y] = [await make('Order X', 3), await make('Order Y', 3)];
  // Two independent processes confirm both orders at once: 5 kg on hand, 3 kg each.
  const script = `
    const [base,cookie,body,key]=process.argv.slice(1);
    const r=await fetch(base+'/api/saas/pipeline/commercial-operations',{method:'POST',headers:{origin:base,cookie,'content-type':'application/json','Idempotency-Key':key},body});
    console.log(JSON.stringify({status:r.status,body:await r.json()}));`;
  const confirmBody = (o) => JSON.stringify({ action: 'confirm', orderId: o.order, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: o.line, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') }] });
  const results = await Promise.all([x, y].map(async (o) => {
    const proc = spawn(process.execPath, ['--input-type=module', '-e', script, s.base, A.o.cookie, confirmBody(o), randomUUID()]);
    let out = ''; proc.stdout.on('data', (c) => { out += c; });
    await once(proc, 'close');
    return JSON.parse(out);
  }));
  assert.deepEqual(results.map((r) => r.status).sort(), [200, 409], JSON.stringify(results));
  assert.equal(results.find((r) => r.status === 409).body.code, 'C02_STOCK_UNAVAILABLE');
  const winner = [x, y][results.findIndex((r) => r.status === 200)];
  let ops = (await A.call('GET', `/api/saas/stock/items/${A.item}/operations`)).json;
  assert.deepEqual([ops.stock.held_atoms, ops.stock.available_atoms, ops.commitments.length], ['3000000', '2000000', 1]);
  // Legacy writer respects the reservation; replay of a legacy enrolled move does not deduct twice.
  const useKey = randomUUID();
  const overUse = await A.call('POST', `/api/saas/stock/items/${A.item}/move`, { kind: 'waste', qty: 3 }, A.o, { 'Idempotency-Key': randomUUID() });
  assert.ok(overUse.status >= 400, 'cannot consume reserved stock: ' + overUse.text);
  const waste = await A.call('POST', `/api/saas/stock/items/${A.item}/move`, { kind: 'waste', qty: 1 }, A.o, { 'Idempotency-Key': useKey });
  assert.ok(waste.status < 300, waste.text);
  await A.call('POST', `/api/saas/stock/items/${A.item}/move`, { kind: 'waste', qty: 1 }, A.o, { 'Idempotency-Key': useKey });
  assert.equal(A.db.prepare("SELECT COUNT(*) n FROM stock_moves WHERE organisation_id=? AND kind='waste'").get(A.o.org).n, 1, 'no duplicate deduction');
  // A second, smaller order holds alongside.
  const z = await make('Order Z', 1);
  const zc = await A.call('POST', OPS, JSON.parse(confirmBody(z)), A.o, { 'Idempotency-Key': randomUUID() });
  assert.equal(zc.status, 200, zc.text);
  // Physical observation below commitments opens a discrepancy; availability becomes unknown; no new commitment.
  const obs = await stockOps(A, { action: 'observe', quantity: '2' });
  assert.deepEqual([obs.status, obs.json.reconciliation_required, obs.json.available_atoms], [200, true, null]);
  ops = (await A.call('GET', `/api/saas/stock/items/${A.item}/operations`)).json;
  assert.equal(ops.stock.available_atoms, null, 'unresolved availability reported, not zero');
  const loser = winner === x ? y : x;
  assert.equal((await A.call('POST', OPS, JSON.parse(confirmBody(loser)), A.o, { 'Idempotency-Key': randomUUID() })).json.code, 'C02_STOCK_RECONCILIATION_REQUIRED');
  // Replenishment keeps the observation open.
  assert.ok((await A.call('POST', `/api/saas/stock/items/${A.item}/move`, { kind: 'in', qty: 2, unit_cost: 1.3 }, A.o, { 'Idempotency-Key': randomUUID() })).status < 300);
  assert.equal((await A.call('GET', `/api/saas/stock/items/${A.item}/operations`)).json.stock.available_atoms, null, 'observation survives replenishment');
  // Recount below commitments is refused; release the affected order's hold, then recount.
  assert.equal((await stockOps(A, { action: 'recount', quantity: '3' })).json.code, 'C02_STOCK_RECONCILIATION_REQUIRED');
  const wOrder = await orderOf(A, winner.order);
  const rel = await stockOps(A, { action: 'release', lineId: winner.line, expectedRevision: wOrder.order.revision, quantity: '3' });
  assert.equal(rel.status, 200, rel.text);
  const rc = await stockOps(A, { action: 'recount', quantity: '3' });
  assert.deepEqual([rc.status, rc.json.reconciliation_required, rc.json.available_atoms], [200, false, '2000000']);
  assert.equal((await orderOf(A, z.order)).lines[0].held_atoms, 1000000, 'other orders keep their commitments');
  // Unit change and archive of an enrolled item are refused; an unenrolled item keeps legacy behaviour.
  assert.ok((await A.call('PATCH', `/api/saas/stock/items/${A.item}`, { unit: 'g' })).status >= 400, 'unit protected');
  assert.ok((await A.call('DELETE', `/api/saas/stock/items/${A.item}`)).status >= 400, 'archive protected');
  const legacy = (await A.call('POST', '/api/saas/stock/items', { name: 'Unenrolled rags', unit: 'each', cost: 0.5 })).json.id;
  assert.ok((await A.call('POST', `/api/saas/stock/items/${legacy}/move`, { kind: 'in', qty: 2 })).status < 300, 'legacy item needs no command key');
  assert.equal((await A.call('GET', `/api/saas/stock/items/${legacy}/operations`)).status, 404);
  // Stock alerts stay tenant-scoped (list only shows this tenant's items).
  const list = (await A.call('GET', '/api/saas/stock')).json;
  assert.ok(JSON.stringify(list).includes('Unenrolled rags'));
  A.db.close();
});

// ---------------------------------------------------------------- 5. version 4 identity
test('Version 4 identity: invalid INSERT, UPDATE, DELETE, REPLACE and UPSERT are refused under the writer pragmas; product, service and hybrid classification and frozen composition hold; the pinned version 3 executable reproduces the original defects; anomalous v3 data refuses upgrade without change; a clean v3 upgrade preserves valid associations', { timeout: 240000 }, async (t) => {
  const v3Tree = process.env.OPRUN_C02_V3_TREE;
  assert.ok(v3Tree && fs.existsSync(path.join(v3Tree, 'src', 'c02-schema.js')), 'OPRUN_C02_V3_TREE is required');
  const v3 = await import(pathToFileURL(path.join(v3Tree, 'src', 'c02-schema.js')));
  const s = await startServer(); t.after(() => s.stop());
  const O = await seedOwner(s, { email: 'c67-v4@c67.example.test' }), F = await seedOwner(s, { email: 'c67-v4-foreign@c67.example.test' });
  const owners = { [O.org]: O.uid, [F.org]: F.uid };
  const seed = (db, org) => {
    db.prepare("INSERT INTO tenant_customers (id,organisation_id,name,created_at,updated_at) VALUES (?,?, 'Buyer', 'now','now')").run(org + ':buyer', org);
    db.prepare("INSERT INTO tenant_customers (id,organisation_id,name,created_at,updated_at) VALUES (?,?, 'Other', 'now','now')").run(org + ':other', org);
    db.prepare("INSERT INTO stock_items (id,organisation_id,name,unit,created_at,updated_at) VALUES (?,?,'SKU','kg','now','now')").run(org + ':sku', org);
    db.prepare("INSERT INTO c02_stock_profiles VALUES (?,?,'kg',1000,?,'now')").run(org, org + ':sku', owners[org]);
  };
  const orderRow = (db, org, id, kinds, { confirm = true } = {}) => {
    db.prepare("INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at) VALUES (?,?,'quote',?,'Quote','accepted',?,'now','now')").run(id, org, org + ':buyer', owners[org]);
    db.prepare("INSERT INTO c02_orders (organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES (?,?,?,?,'draft','now','now')").run(org, id, id, org + ':buyer');
    kinds.forEach((kind, i) => db.prepare(`INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,stock_item_id,description,qty_atoms,unit,unit_cents,discount_cents,ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,frozen_at)
      VALUES (?,?,?,?,?,?,'L',1000000,?,100,0,100,0,100,'AUD','FRE','r',0,0,'now')`).run(org, `${id}:${i}`, id, i, kind, kind === 'product' ? org + ':sku' : null, kind === 'product' ? 'kg' : 'each'));
    if (confirm) db.prepare("UPDATE c02_orders SET state='confirmed',accepted_quote_revision=1,confirmed_at='now' WHERE organisation_id=? AND id=?").run(org, id);
  };
  const job = (db, org, id, extra = {}) => db.prepare(`INSERT INTO work_orders (id,organisation_id,title,customer_id,start_at,status,required_workers,created_at,updated_at${extra.product ? ',product_order_id' : ''}) VALUES (?,?,'J',?,?,?,?,'now','now'${extra.product ? ',?' : ''})`)
    .run(...[id, org, extra.customer ?? org + ':buyer', extra.product ? null : '2030-01-01', extra.product ? 'product_fulfilment' : 'scheduled', extra.product ? 0 : 1, ...(extra.product ? [extra.product] : [])]);

  // Pinned version 3: the original defects reproduce (historical characterisation).
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c67-v3-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const v3File = path.join(dir, 'v3.sqlite');
  { const w = new Database(s.dbPath); w.pragma('wal_checkpoint(TRUNCATE)'); w.close(); }
  fs.copyFileSync(s.dbPath, v3File);
  { const db = open(v3File);
    try {
      assert.equal(v3.installC02Schema(db), 3);
      seed(db, O.org); orderRow(db, O.org, 'pv3', ['product']);
      const anchorTx = db.transaction(() => { job(db, O.org, 'pv3-job', { product: 'pv3' }); db.prepare("UPDATE c02_orders SET billing_job_id='pv3-job',billing_anchor_kind='product_fulfilment' WHERE organisation_id=? AND id='pv3'").run(O.org); });
      anchorTx();
      db.prepare(`INSERT OR REPLACE INTO work_orders (id,organisation_id,title,customer_id,start_at,created_at,updated_at) VALUES ('pv3-job',?,'Replacement',?,'2030-01-01','now','now')`).run(O.org, O.org + ':buyer');
      assert.equal(db.prepare("SELECT product_order_id FROM work_orders WHERE id='pv3-job'").get().product_order_id, null, 'v3 defect: anchor replaced by an ordinary job');
      orderRow(db, O.org, 'pv3b', ['product']); job(db, O.org, 'svc-v3');
      db.prepare("UPDATE c02_orders SET billing_job_id='svc-v3',billing_anchor_kind='service' WHERE organisation_id=? AND id='pv3b'").run(O.org);
      assert.equal(db.prepare("SELECT billing_anchor_kind FROM c02_orders WHERE id='pv3b'").get().billing_anchor_kind, 'service', 'v3 defect: product-only order bound as service');
      const schemaBefore = db.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all();
      assert.throws(() => installC02Schema(db), 'anomalous v3 data refuses upgrade');
      assert.deepEqual(db.prepare('SELECT name,sql FROM sqlite_schema ORDER BY name').all(), schemaBefore, 'rolled back without change');
    } finally { db.close(); } }

  // Clean v3 then upgrade: valid associations preserved.
  const cleanFile = path.join(dir, 'clean.sqlite');
  fs.copyFileSync(s.dbPath, cleanFile);
  { const db = open(cleanFile);
    try {
      v3.installC02Schema(db); seed(db, O.org); orderRow(db, O.org, 'svc', ['service']); job(db, O.org, 'svc-job');
      db.prepare("UPDATE c02_orders SET billing_job_id='svc-job',billing_anchor_kind='service' WHERE organisation_id=? AND id='svc'").run(O.org);
      assert.equal(installC02Schema(db), 6);
      assert.equal(db.prepare("SELECT billing_job_id FROM c02_orders WHERE id='svc'").get().billing_job_id, 'svc-job');
    } finally { db.close(); } }

  // Current version 4 (corrected negative acceptance).
  const db = open(s.dbPath);
  try {
    assert.equal(installC02Schema(db), 6);
    seed(db, O.org); seed(db, F.org);
    orderRow(db, O.org, 'p', ['product']); orderRow(db, O.org, 's', ['service']); orderRow(db, O.org, 'h', ['product', 'service']); orderRow(db, O.org, 'd', ['product'], { confirm: false });
    db.transaction(() => { job(db, O.org, 'p-job', { product: 'p' }); db.prepare("UPDATE c02_orders SET billing_job_id='p-job',billing_anchor_kind='product_fulfilment' WHERE organisation_id=? AND id='p'").run(O.org); })();
    job(db, O.org, 's-job'); db.prepare("UPDATE c02_orders SET billing_job_id='s-job',billing_anchor_kind='service' WHERE organisation_id=? AND id='s'").run(O.org);
    job(db, O.org, 'h-job'); db.prepare("UPDATE c02_orders SET billing_job_id='h-job',billing_anchor_kind='service' WHERE organisation_id=? AND id='h'").run(O.org);
    job(db, O.org, 'free');
    const refused = [
      ['REPLACE product anchor', `INSERT OR REPLACE INTO work_orders (id,organisation_id,title,customer_id,start_at,created_at,updated_at) VALUES ('p-job','${O.org}','R','${O.org}:buyer','2030-01-01','now','now')`],
      ['REPLACE service anchor', `REPLACE INTO work_orders (id,organisation_id,title,customer_id,start_at,created_at,updated_at) VALUES ('s-job','${O.org}','R','${O.org}:buyer','2030-01-01','now','now')`],
      ['UPSERT anchor customer', `INSERT INTO work_orders (id,organisation_id,title,customer_id,start_at,created_at,updated_at) VALUES ('s-job','${O.org}','R','${O.org}:buyer','2030-01-01','now','now') ON CONFLICT(id) DO UPDATE SET customer_id='${O.org}:other'`],
      ['DELETE product anchor', "DELETE FROM work_orders WHERE id='p-job'"],
      ['DELETE service-bound job', "DELETE FROM work_orders WHERE id='h-job'"],
      ['UPDATE anchor id', "UPDATE work_orders SET id='p-job-2' WHERE id='p-job'"],
      ['UPDATE anchor tenant', `UPDATE work_orders SET organisation_id='${F.org}' WHERE id='p-job'`],
      ['UPDATE bound customer', `UPDATE work_orders SET customer_id='${O.org}:other' WHERE id='s-job'`],
      ['detach product discriminator', "UPDATE work_orders SET product_order_id=NULL WHERE id='p-job'"],
      ['attach discriminator to ordinary job', "UPDATE work_orders SET product_order_id='p' WHERE id='free'"],
      ['product-only order to service job', `UPDATE c02_orders SET billing_job_id='free',billing_anchor_kind='service' WHERE organisation_id='${O.org}' AND id='d'`],
      ['draft order bound', `UPDATE c02_orders SET billing_job_id='free',billing_anchor_kind='service' WHERE organisation_id='${O.org}' AND id='d'`],
      ['reparent frozen line', `UPDATE c02_lines SET order_id='s' WHERE organisation_id='${O.org}' AND id='p:0'`],
      ['late line insert', `INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,description,qty_atoms,unit,unit_cents,discount_cents,ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,frozen_at) VALUES ('${O.org}','late','s',5,'service','L',1,'each',1,0,1,0,1,'AUD','FRE','r',0,0,'now')`],
      ['edit frozen line', `UPDATE c02_lines SET qty_atoms=2 WHERE organisation_id='${O.org}' AND id='p:0'`],
      ['delete confirmed order', `DELETE FROM c02_orders WHERE organisation_id='${O.org}' AND id='s'`],
      ['cross-tenant order reference', `INSERT INTO c02_orders (organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES ('${F.org}','x','p','${O.org}:buyer','draft','now','now')`],
      ['cross-tenant anchor', `UPDATE c02_orders SET billing_job_id='p-job',billing_anchor_kind='product_fulfilment' WHERE organisation_id='${O.org}' AND id='d'`],
    ];
    const snapshot = () => JSON.stringify([db.prepare('SELECT * FROM work_orders ORDER BY id').all(), db.prepare('SELECT * FROM c02_orders ORDER BY id').all(), db.prepare('SELECT * FROM c02_lines ORDER BY id').all()]);
    const base = snapshot();
    for (const [why, sql] of refused) assert.throws(() => db.exec(sql), why);
    assert.equal(snapshot(), base, 'no refused statement changed any row');
    assert.deepEqual(db.pragma('foreign_key_check'), []);
    // Legitimate changes still work: rename and reschedule a service-bound job, edit an unbound job.
    db.prepare("UPDATE work_orders SET title='Renamed',start_at='2030-02-01' WHERE id='s-job'").run();
    db.prepare("DELETE FROM work_orders WHERE id='free'").run();
    assert.equal(verifyC02Schema(db), 6);
  } finally { db.close(); }
});

// ---------------------------------------------------------------- 6. remedy, exports, restore and fence
test('Remedy, export, restore and startup fence: owner-only create, read, review, escalate and resolve with private text kept out of receipts, audit and exports; safety escalation is a human action; no refund, communication or determination; Litestream restore keeps v4 identity, reservations, movements, the winning invoice receipt and mappings; the populated-schema fence still refuses startup', { timeout: 300000 }, async (t) => {
  const bin = process.env.LITESTREAM_BIN;
  assert.ok(bin && fs.existsSync(bin));
  assert.equal(crypto.createHash('sha256').update(fs.readFileSync(bin)).digest('hex'), LITESTREAM_SHA256);
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c67-remedy@c67.example.test');
  installC02Schema(A.db);
  await stockOps(A, { action: 'enroll', unit: 'kg', quantumAtoms: 100000 });
  const P = await A.quote('Remedy order', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const d = await A.cmd({ action: 'draft', quoteId: P.id, quoteRevision: 1 });
  const c = await A.cmd({ action: 'confirm', orderId: d.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: P.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') }] });
  const an = await A.cmd({ action: 'anchor', orderId: d.json.order_id, expectedRevision: c.json.revision });
  assert.equal(an.status, 201, an.text);
  const f = await A.cmd({ action: 'fulfil_product', lineId: P.lines[0].id, expectedRevision: (await orderOf(A, d.json.order_id)).order.revision, quantity: '1' });
  assert.equal(f.status, 200, f.text);
  const invKey = randomUUID();
  const inv = await A.call('POST', `/api/saas/finance/jobs/${an.json.work_order_id}/draft-invoice`, { revision: (await orderOf(A, d.json.order_id)).order.revision }, A.o, { 'Idempotency-Key': invKey });
  assert.equal(inv.status, 201, inv.text);
  const secret = 'PRIVATE-DEFECT-TEXT =cmd|calc', outcome = 'PRIVATE-OUTCOME', notes = 'PRIVATE-NOTES';
  const remedy = (body, key = randomUUID()) => A.call('POST', '/api/saas/stock/remedy-cases', body, A.o, { 'Idempotency-Key': key });
  const created = await remedy({ action: 'create', orderId: d.json.order_id, lineId: P.lines[0].id, defect: secret, requestedOutcome: outcome, privateNotes: notes, safetyConcern: true });
  assert.equal(created.status, 201, created.text);
  assert.equal(created.json.state, 'open', 'a safety flag does not auto-escalate or decide anything');
  const caseId = created.json.case_id;
  const read = await A.call('GET', `/api/saas/stock/remedy-cases/${caseId}`);
  assert.equal(read.json.case.reported_defect, secret);
  assert.equal(read.headers?.get?.('cache-control') ?? 'no-store', 'no-store');
  const esc = await remedy({ action: 'escalate', caseId, expectedRevision: 1 });
  assert.deepEqual([esc.status, esc.json.state], [200, 'escalated'], 'human escalation without any AI approval');
  assert.equal(A.db.prepare("SELECT COUNT(*) n FROM workspace_approvals WHERE organisation_id=?").get(A.o.org).n, 0);
  const rev = await remedy({ action: 'review', caseId, expectedRevision: 2, defect: secret, requestedOutcome: outcome, privateNotes: notes + ' reviewed' });
  assert.deepEqual([rev.status, rev.json.state], [200, 'escalated'], 'review does not lower an escalated case');
  const res = await remedy({ action: 'resolve', caseId, expectedRevision: 3 });
  assert.deepEqual([res.status, res.json.state], [200, 'resolved']);
  const everything = JSON.stringify([A.db.prepare('SELECT * FROM c02_commands').all(), A.db.prepare('SELECT * FROM audit_logs WHERE organisation_id=?').all(A.o.org)]);
  for (const text of [secret, outcome, notes]) assert.ok(!everything.includes(text), 'private text not in receipts or audit: ' + text);
  for (const tbl of ['fin_refunds', 'communication_deliveries']) assert.equal(A.db.prepare(`SELECT COUNT(*) n FROM ${tbl} WHERE organisation_id=?`).get(A.o.org).n, 0, 'no ' + tbl);
  // Owner-only redacted exports with formula safety.
  for (const table of ['c02_orders', 'c02_lines', 'c02_fulfilments', 'c02_remedy_cases']) {
    for (const fmt of ['', '&format=csv']) {
      const r = await A.call('GET', `/api/saas/data-export?table=${table}${fmt}`);
      assert.equal(r.status, 200, table + fmt + ' ' + r.text.slice(0, 200));
      for (const text of [secret, outcome, notes, 'fingerprint', 'result_json', invKey]) assert.ok(!r.text.includes(text), `${table}${fmt} excludes ${text}`);
    }
  }
  const admin = member(s.dbPath, A.o.org, 'admin', 'c67-remedy-admin@c67.example.test');
  assert.equal((await A.call('GET', '/api/saas/data-export?table=c02_remedy_cases', undefined, admin)).status, 403);
  // Restore.
  { const w = new Database(s.dbPath); w.pragma('wal_checkpoint(TRUNCATE)'); w.close(); }
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c67-restore-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const replica = path.join(dir, 'replica'), target = path.join(dir, 'restored.sqlite'), yml = path.join(dir, 'l.yml');
  fs.writeFileSync(yml, `dbs:\n  - path: ${JSON.stringify(s.dbPath)}\n    replicas:\n      - type: file\n        path: ${JSON.stringify(replica)}\n        sync-interval: 1s\n`);
  const rep = spawn(bin, ['replicate', '-config', yml], { stdio: 'ignore' }), exit = once(rep, 'exit');
  try {
    let r;
    for (let i = 0; i < 60; i++) { await sleep(250); r = spawnSync(bin, ['restore', '-if-replica-exists', '-o', target, 'file://' + replica], { encoding: 'utf8' }); if (r.status === 0 && fs.existsSync(target)) break; }
    assert.equal(r.status, 0, r.stderr);
  } finally { rep.kill('SIGTERM'); await exit; }
  const restored = open(target);
  try {
    assert.equal(verifyC02Schema(restored), 6);
    assert.equal(restored.pragma('integrity_check', { simple: true }), 'ok');
    assert.deepEqual(restored.pragma('foreign_key_check'), []);
    const reciprocal = restored.prepare('SELECT o.id,j.product_order_id FROM c02_orders o JOIN work_orders j ON j.organisation_id=o.organisation_id AND j.id=o.billing_job_id').all();
    assert.deepEqual(reciprocal, [{ id: d.json.order_id, product_order_id: d.json.order_id }]);
    assert.equal(restored.prepare("SELECT COUNT(*) n FROM stock_moves WHERE organisation_id=? AND kind='use'").get(A.o.org).n, 1);
    const replay = createFinance({ db: restored }).draftC02Invoice({ organisationId: A.o.org, actorId: A.o.uid, key: invKey }, { orderId: d.json.order_id, expectedRevision: (await orderOf(A, d.json.order_id)).order.revision }, (ctx) => ctx.role === 'owner');
    assert.deepEqual([replay.status, replay.body.order_id], [201, inv.json.order_id], 'winning receipt replays');
    assert.equal(replay.body.invoice_id, inv.json.invoice_id);
    assert.equal(restored.prepare("SELECT COUNT(*) n FROM tenant_documents WHERE organisation_id=? AND kind='invoice'").get(A.o.org).n, 1, 'no duplicate invoice');
    assert.equal(restored.prepare("SELECT COUNT(*) n FROM organisation_finance_entries WHERE organisation_id=? AND entry_type='expense'").get(A.o.org).n, 0);
    assert.throws(() => validateC02Startup(restored), /writer cutover/, 'populated-schema fence');
  } finally { restored.close(); }
  // The server itself refuses to start on the populated restored database.
  const refusedStart = await startServer({ DATABASE_PATH: target }).then(async (srv) => { await srv.stop(); return false; }, () => true);
  assert.equal(refusedStart, true, 'startup fence refuses unauthorised activation');
  A.db.close();
});

// ---------------------------------------------------------------- 7. purchase-cost evidence (C04 dependency)
test('Purchase-cost evidence: deliveries at mixed receipt costs (1.01 then 1.25 per kg, 0.4 kg each) record 90 cents of cost evidence, rounded once; the sales GST flag does not change it; issuance posts no expense, input credit or duplicate product cost', { timeout: 240000 }, async (t) => {
  const { readC02BillingEvidence } = await import('../../src/c02-finance-readiness.js');
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c67-cost@c67.example.test');
  installC02Schema(A.db);
  await stockOps(A, { action: 'enroll', unit: 'kg', quantumAtoms: 100000 });
  const P = await A.quote('Mixed cost order', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const d = await A.cmd({ action: 'draft', quoteId: P.id, quoteRevision: 1 });
  const c = await A.cmd({ action: 'confirm', orderId: d.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: P.lines[0].id, itemId: A.item, kind: 'product', attribution: A.attribution('Retail parts') }] });
  const an = await A.cmd({ action: 'anchor', orderId: d.json.order_id, expectedRevision: c.json.revision });
  const rev = async () => (await orderOf(A, d.json.order_id)).order.revision;
  assert.equal((await A.cmd({ action: 'fulfil_product', lineId: P.lines[0].id, expectedRevision: await rev(), quantity: '0.4' })).status, 200);
  assert.ok((await A.call('POST', `/api/saas/stock/items/${A.item}/move`, { kind: 'in', qty: 1, unit_cost: 1.25 }, A.o, { 'Idempotency-Key': randomUUID() })).status < 300);
  assert.equal((await A.cmd({ action: 'fulfil_product', lineId: P.lines[0].id, expectedRevision: await rev(), quantity: '0.4' })).status, 200);
  assert.equal((await A.cmd({ action: 'cancel', lineId: P.lines[0].id, expectedRevision: await rev(), quantity: '0.2' })).status, 200);
  const evidence = () => A.db.transaction(() => readC02BillingEvidence(A.db, A.o.org, d.json.order_id, createFinance({ db: A.db }).orgRules(A.o.org).id))();
  assert.deepEqual(A.db.prepare("SELECT qty,unit_cost_cents FROM stock_moves WHERE organisation_id=? AND kind='use' ORDER BY rowid").all(A.o.org), [{ qty: -0.4, unit_cost_cents: 101 }, { qty: -0.4, unit_cost_cents: 125 }]);
  assert.equal(evidence().product_cost_cents, 90, '40.4 + 50.0 cents, rounded once');
  for (const flag of [0, 1]) {
    A.db.prepare('UPDATE work_orders SET gst_applies=? WHERE organisation_id=? AND id=?').run(flag, A.o.org, an.json.work_order_id);
    assert.equal(evidence().product_cost_cents, 90, 'sales GST flag does not change cost evidence');
  }
  const inv = await A.call('POST', `/api/saas/finance/jobs/${an.json.work_order_id}/draft-invoice`, { revision: await rev() }, A.o, { 'Idempotency-Key': randomUUID() });
  assert.equal(inv.status, 201, inv.text);
  for (const phase of ['approve', 'issue']) assert.equal((await A.call('POST', `/api/saas/finance/documents/${inv.json.invoice_id}/${phase}`, { revision: 1 }, A.o, { 'Idempotency-Key': randomUUID() })).status, 200, phase);
  assert.equal(A.db.prepare('SELECT COUNT(*) n FROM organisation_finance_entries WHERE organisation_id=? AND (entry_type=? OR tax_cents<>0)').get(A.o.org, 'expense').n, 0, 'no expense or input tax');
  assert.equal(A.db.prepare('SELECT completed_at FROM work_orders WHERE organisation_id=? AND id=?').get(A.o.org, an.json.work_order_id).completed_at, null, 'no artificial service completion');
  const gst = (await A.call('GET', '/api/saas/finance/reports/gst?from=2000-01-01&to=2100-01-01')).json.report;
  assert.equal(JSON.stringify(gst).includes('"1B"') ? gst['1B'] ?? 0 : 0, 0, 'no input tax credit claimed');
  A.db.close();
});
