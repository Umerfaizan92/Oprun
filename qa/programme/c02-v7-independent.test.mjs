// Claude independent PRG-05C-C02 version 7 final bounded acceptance (Checkpoint 075). Tests run on the exact candidate
// e525cb8 (runtime of 177243c). Helpers are copied from c02-v6-independent.test.mjs (Checkpoint 072), adapted to version 7.
// They use authenticated application routes. No accepted-quote state is seeded. A database fixture is used
// only where a route cannot produce the state, and each one says so: historical stranded deliveries,
// injected failures, passage of time, and direct database access by an external writer.
// All data is synthetic and local.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset; LITESTREAM_BIN (Litestream v0.3.13).
// OPRUN_C02_V6_TREE: checkout of the historical defective version 6 executable 121979b (installer and server).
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
import { createFinance } from '../../src/finance/service.js';
import { verifyAuditChain } from '../../src/db.js';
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
async function tenant(s, email, { label = 'A', abn = '51824753556', install = true, unit = 'kg', stock = 5, installer = installC02Schema, version = 7, quantum = 100000, seed = seedOwner } = {}) {
  const o = await seed(s, { email, business: `Synthetic Supplies ${label} Pty Ltd` });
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
    assert.equal(installer(db), version);
    const e = await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit, quantumAtoms: quantum }, o, { 'Idempotency-Key': randomUUID() });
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

// ---------------------------------------------------------------- version 7 helpers
const FIN = '/api/saas/finance';
const fkey = () => ({ 'Idempotency-Key': randomUUID() });
// Finance C02 commands through the authenticated routes, each with its own key unless one is given.
const fin = (T) => ({
  draft: (job, body, key = randomUUID(), actor = T.o) => T.call('POST', `${FIN}/jobs/${job}/draft-invoice`, body, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key })),
  approve: (id, revision, key = randomUUID(), actor = T.o) => T.call('POST', `${FIN}/documents/${id}/approve`, { revision }, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key })),
  issue: (id, revision, key = randomUUID(), actor = T.o) => T.call('POST', `${FIN}/documents/${id}/issue`, { revision }, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key })),
  withdraw: (id, revision, order_revision, reason = 'Owner review of a stale approval', key = randomUUID(), actor = T.o) => T.call('POST', `${FIN}/documents/${id}/cancel`, { action: 'withdraw_approval', revision, order_revision, reason }, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key })),
  abandon: (id, revision, order_revision, reason = 'Abandon the unissued draft', key = randomUUID(), actor = T.o) => T.call('POST', `${FIN}/documents/${id}/cancel`, { action: 'abandon_draft', revision, order_revision, reason }, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key })),
  doc: (id, actor = T.o) => T.call('GET', `${FIN}/documents/${id}`, undefined, actor),
});
const DISCOUNTED = [{ description: 'Copper fittings', quantity: 2, unit_price: 10, discount: 2, tax_code: 'GST' }];
// The B4 shape: 2 kg @ $10 with a $2 discount, 1 kg delivered, the remainder cancelled; an independent 1 kg replacement.
async function b4(T, title = 'Discounted original') {
  const O = await finished(T, title, DISCOUNTED, [1]);
  const R = await confirmed(T, title + ' replacement', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const job = T.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(O.orderId);
  const reconcile = (revision = O.revision) => ({ action: 'reconcile_invoice', revision, reason: 'Half delivered, half discount', reviewed_total_minor: 990, allocations: [{ line_id: O.q.lines[0].id, discount_minor: 100 }] });
  const linkBody = (over = {}) => ({ action: 'link_correction', orderId: O.orderId, replacementId: R.orderId, expectedRevision: O.revision, replacementRevision: R.revision,
    reason: 'Customer re-ordered the cancelled quantity', mappings: [{ originalLineId: O.q.lines[0].id, replacementLineId: R.q.lines[0].id, atoms: kg(1) }], ...over });
  return { O, R, job, reconcile, linkBody };
}
const orderRev = (db, id) => db.prepare('SELECT revision FROM c02_orders WHERE id=?').pluck().get(id);
const docRow = (db, id) => db.prepare('SELECT id,status,revision,approved_revision,approved_by,issued_at,number,updated_at FROM tenant_documents WHERE id=?').get(id);
const linkRow = (db, id) => db.prepare('SELECT * FROM c02_invoice_links WHERE invoice_id=?').get(id);
const withdrawals = (db, id) => db.prepare("SELECT * FROM audit_logs WHERE action='finance.c02_approval_withdrawn' AND entity_id=? ORDER BY created_at,rowid").all(id);
// Every C02, stock and finance row that a refused or replayed command must leave untouched.
const FROZEN = ['c02_orders', 'c02_lines', 'c02_reservations', 'c02_fulfilments', 'c02_order_corrections', 'c02_order_correction_lines', 'c02_invoice_links', 'c02_invoice_lines',
  'c02_reconciliations', 'c02_reconciliation_allocations', 'stock_moves', 'tenant_documents', 'fin_lines', 'job_payments', 'work_orders', 'organisation_finance_entries'];
const frozen = (db) => JSON.stringify(FROZEN.map((tb) => db.prepare(`SELECT * FROM ${tb} ORDER BY rowid`).all()));
const auditOf = (db) => db.prepare('SELECT COUNT(*) FROM audit_logs').pluck().get();

// Independent OS processes, each with its own SQLite connection, start together and run one C02 operation through
// the same service functions that the routes use. Authority is the owner check; route authority is tested separately.
const WORKER = `
import Database from 'better-sqlite3';
import { createFinance } from './src/finance/service.js';
import { linkC02Correction } from './src/c02-commercial.js';
import { executeC02Command } from './src/c02-commands.js';
const [file, org, actor, key, op, raw, start] = process.argv.slice(1);
const db = new Database(file, { timeout: 10000 });
db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
const finance = createFinance({ db });
const id = { organisationId: org, actorId: actor, key }, auth = (c) => c.role === 'owner', d = JSON.parse(raw);
while (Date.now() < Number(start)) { /* spin to the common start */ }
let r;
try {
  r = op === 'withdraw' ? finance.withdrawC02InvoiceApproval(id, d, auth)
    : op === 'abandon' ? finance.abandonC02Invoice(id, d, auth)
    : op === 'draft' ? finance.draftC02Invoice(id, d, auth)
    : op === 'correction' ? executeC02Command(db, { ...id, kind: 'link_correction', payload: d }, { authorize: auth, apply: (c) => linkC02Correction(db, c, d) })
    : finance.transitionC02Invoice(id, { ...d, phase: op }, auth);
} catch (e) { r = { status: 500, body: { error: String(e.message) } }; }
console.log(JSON.stringify({ op, status: r.status, body: r.body, at: Date.now() }));
db.close();`;
async function race(T, ops) {
  const start = Date.now() + 700;
  return Promise.all(ops.map(([op, data, delay = 0]) => new Promise((resolve, reject) => {
    const proc = spawn(process.execPath, ['--input-type=module', '-e', WORKER, T.s.dbPath, T.o.org, T.o.uid, randomUUID(), op, JSON.stringify(data), String(start + delay)], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; proc.stdout.on('data', (x) => { out += x; });
    proc.on('exit', (code) => { try { resolve({ pid: proc.pid, ...JSON.parse(out.trim()) }); } catch { reject(new Error('worker ' + op + ' exited ' + code + ': ' + out)); } });
  })));
}
const draftData = (F, revision) => ({ orderId: F.O.orderId, expectedRevision: revision, reconciliation: { reason: 'Half delivered, half discount', reviewed_total_minor: 990, allocations: [{ line_id: F.O.q.lines[0].id, discount_minor: 100 }] } });
const corrData = (F, over = {}) => { const { action, ...b } = F.linkBody(over); return b; };

// ---------------------------------------------------------------- B4 prevention
test('B4 prevention: correction linking is refused while the original has an unissued consolidated invoice (unapproved or approved), inside the command transaction and without any effect or revision change; the refusal is a deterministic replayable receipt with actionable guidance; after issue the same correction links and the issued invoice, its lines, reconciliation and allocations are unchanged; independent OS processes racing correction with drafting, approval and issue never strand an approved invoice', { timeout: 900000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c75-b4@c75.example.test', { stock: 60 });
  const F = await b4(A);
  const f = fin(A);
  const d = await f.draft(F.job, F.reconcile());
  assert.equal(d.status, 201, d.text);
  const inv = d.json.invoice_id;
  const refuse = async (label) => {
    const before = frozen(A.db), audits = auditOf(A.db);
    const r = await A.cmd(F.linkBody());
    assert.equal(r.status, 409, label + ': ' + r.text);
    assert.equal(r.json.code, 'C02_CORRECTION_UNISSUED_INVOICE', label);
    assert.match(r.json.error, /unissued consolidated invoice\. Issue it first or abandon the draft\. If it is already approved and cannot be issued, withdraw approval before abandoning it/, label);
    assert.equal(frozen(A.db), before, label + ': no order, line, stock, correction, invoice, link, reconciliation or allocation change');
    assert.equal(auditOf(A.db), audits, label + ': no audit event for a refusal');
    const receipt = A.db.prepare("SELECT result_status,result_json FROM c02_commands WHERE kind='link_correction' AND command_key=?").get(r.key);
    assert.equal(receipt.result_status, 409, label + ': deterministic refusal receipt');
    const replay = await A.cmd(F.linkBody(), A.o, r.key);
    assert.deepEqual([replay.status, replay.json.code], [409, 'C02_CORRECTION_UNISSUED_INVOICE'], label + ': replay');
    assert.equal(frozen(A.db), before);
  };
  await refuse('unapproved draft');
  const a = await f.approve(inv, 1);
  assert.equal(a.status, 200, a.text);
  await refuse('approved, unissued invoice');
  // The UI receives no correction control path around the guard: a different key and reason are refused the same way.
  assert.equal((await A.cmd(F.linkBody({ reason: 'Another reason' }))).json.code, 'C02_CORRECTION_UNISSUED_INVOICE');
  // After issue the correction is legitimate and leaves the issued invoice and its evidence untouched.
  const i = await f.issue(inv, 1);
  assert.equal(i.status, 200, i.text);
  const issuedEvidence = () => JSON.stringify([docRow(A.db, inv), linkRow(A.db, inv), A.db.prepare('SELECT * FROM c02_invoice_lines WHERE invoice_id=?').all(inv),
    A.db.prepare('SELECT * FROM fin_lines WHERE document_id=? ORDER BY rowid').all(inv), A.db.prepare('SELECT * FROM c02_reconciliations WHERE resolved_invoice_id=?').all(inv),
    A.db.prepare('SELECT a.* FROM c02_reconciliation_allocations a JOIN c02_reconciliations r ON r.id=a.reconciliation_id WHERE r.resolved_invoice_id=?').all(inv)]);
  const evidence = issuedEvidence(), r0 = orderRev(A.db, F.O.orderId);
  const ok = await A.cmd(F.linkBody());
  assert.equal(ok.status, 201, ok.text);
  assert.equal(orderRev(A.db, F.O.orderId), r0 + 1);
  assert.equal(issuedEvidence(), evidence, 'issued invoice, link, lines, reconciliation and allocations unchanged');
  assert.equal(A.db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(inv), 'issued');
  // The guard is inside linkC02Correction, which executeC02Command runs in its own immediate transaction.
  const commands = fs.readFileSync(path.join(ROOT, 'src/c02-commands.js'), 'utf8'), commercial = fs.readFileSync(path.join(ROOT, 'src/c02-commercial.js'), 'utf8');
  assert.match(commands, /return execute\.immediate\(\);/);
  const body = commercial.slice(commercial.indexOf('export function linkC02Correction'));
  assert.ok(body.indexOf('C02_CORRECTION_UNISSUED_INVOICE') < body.indexOf('INSERT INTO c02_order_corrections'), 'checked before any insert or revision change');
  assert.match(body.slice(0, body.indexOf('INSERT INTO c02_order_corrections')), /l\.order_id IN \(\?,\?\)/, 'both affected orders are checked');

  // Independent OS processes. Each round uses fresh orders; the two workers get alternating head starts.
  const outcomes = { draft: [], approve: [], issue: [] };
  for (let round = 0; round < 4; round++) {
    const head = round % 2 ? [0, 15] : [15, 0];
    // Correction against drafting: exactly one commits, and a committed correction leaves no linked invoice.
    { const G = await b4(A, 'Race draft ' + round);
      const [c, dr] = await race(A, [['correction', corrData(G), head[0]], ['draft', draftData(G, G.O.revision), head[1]]]);
      assert.deepEqual([c.status, dr.status].sort(), [201, 409], JSON.stringify([c, dr]));
      const links = A.db.prepare("SELECT COUNT(*) FROM c02_invoice_links WHERE order_id=? AND state='linked'").pluck().get(G.O.orderId);
      const corrections = A.db.prepare('SELECT COUNT(*) FROM c02_order_corrections WHERE original_order_id=?').pluck().get(G.O.orderId);
      assert.deepEqual([links, corrections], c.status === 201 ? [0, 1] : [1, 0]);
      if (c.status === 409) assert.equal(c.body.code, 'C02_CORRECTION_UNISSUED_INVOICE'); else assert.equal(dr.body.code, 'C02_ORDER_CHANGED');
      outcomes.draft.push(c.status === 201 ? 'correction' : 'draft'); }
    // Correction against approval of an existing draft: the correction is always refused.
    { const G = await b4(A, 'Race approve ' + round);
      const dd = await f.draft(G.job, G.reconcile()); assert.equal(dd.status, 201);
      const [c, ap] = await race(A, [['correction', corrData(G), head[0]], ['approve', { invoiceId: dd.json.invoice_id, expectedRevision: 1 }, head[1]]]);
      assert.deepEqual([c.status, c.body.code, ap.status], [409, 'C02_CORRECTION_UNISSUED_INVOICE', 200], JSON.stringify([c, ap]));
      assert.equal(orderRev(A.db, G.O.orderId), G.O.revision);
      outcomes.approve.push('refused'); }
    // Correction against issue of an approved invoice: issue always succeeds; the correction commits only after issue.
    { const G = await b4(A, 'Race issue ' + round);
      const dd = await f.draft(G.job, G.reconcile()); assert.equal(dd.status, 201);
      assert.equal((await f.approve(dd.json.invoice_id, 1)).status, 200);
      const [c, is] = await race(A, [['correction', corrData(G), head[0]], ['issue', { invoiceId: dd.json.invoice_id, expectedRevision: 1 }, head[1]]]);
      assert.equal(is.status, 200, JSON.stringify([c, is]));
      assert.ok([201, 409].includes(c.status), JSON.stringify(c));
      if (c.status === 409) assert.equal(c.body.code, 'C02_CORRECTION_UNISSUED_INVOICE');
      assert.equal(A.db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(dd.json.invoice_id), 'issued', 'never stranded');
      outcomes.issue.push(c.status === 201 ? 'issued-then-linked' : 'link-refused-then-issued'); }
  }
  t.diagnostic('race outcomes ' + JSON.stringify(outcomes));
  // No approved, unissued consolidated invoice anywhere has a stale reconciliation revision.
  assert.equal(A.db.prepare(`SELECT COUNT(*) FROM tenant_documents d JOIN c02_invoice_links l ON l.invoice_id=d.id AND l.state='linked'
    JOIN c02_reconciliations r ON r.resolved_invoice_id=d.id JOIN c02_orders o ON o.id=l.order_id
    WHERE d.status='approved' AND d.issued_at IS NULL AND r.expected_order_revision<>o.revision`).pluck().get(), 0);
});

// ---------------------------------------------------------------- version 7 schema and trigger contract
async function fromTree(env, rel) { const tree = process.env[env]; assert.ok(tree && fs.existsSync(path.join(tree, rel)), env + ' is required'); return import(pathToFileURL(path.join(tree, rel)).href); }
// A synthetic external writer: one transaction that applies a forged withdrawal, as a database client could.
function forge(db, { inv, over = {}, doc = {}, link = {}, eventHash, keep = false, writer }) {
  const d = db.prepare('SELECT * FROM tenant_documents WHERE id=?').get(inv), l = linkRow(db, inv);
  const ap = db.prepare("SELECT * FROM audit_logs WHERE action='finance.invoice_approved' AND entity_id=? ORDER BY created_at DESC,rowid DESC LIMIT 1").get(inv);
  const at = new Date(Date.parse(d.updated_at) + 1000).toISOString(), rev = l.invoice_revision + 1;
  const { user_role: _role, ...rest } = over;
  const meta = { invoice_id: inv, order_id: l.order_id, order_revision: orderRev(db, l.order_id), command_key: randomUUID(), reason: 'Forged by an external writer',
    approval_actor: ap.user_id, approval_revision: l.invoice_revision, approval_event_id: ap.id, approval_event_hash: ap.event_hash, approval_timestamp: ap.created_at,
    previous_document_revision: l.invoice_revision, document_revision: rev, withdrawal_actor: ap.user_id, withdrawal_timestamp: at, ...rest };
  db.exec('SAVEPOINT c75_forge');
  try {
    db.prepare(`INSERT INTO audit_logs (id,organisation_id,user_id,user_role,action,module,entity_type,entity_id,metadata_json,created_at,retention_until,prev_hash,event_hash)
      VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`).run(randomUUID(), d.organisation_id, writer ?? meta.withdrawal_actor, over.user_role ?? 'owner', 'finance.c02_approval_withdrawn', 'finance', 'invoice', inv,
      JSON.stringify(meta), at, '2099-01-01T00:00:00.000Z', null, eventHash ?? crypto.randomBytes(32).toString('hex'));
    const dd = { status: 'draft', approved_revision: null, approved_by: null, revision: rev, updated_at: at, ...doc };
    db.prepare(`UPDATE tenant_documents SET ${Object.keys(dd).map((k) => k + '=?').join(',')} WHERE id=?`).run(...Object.values(dd), inv);
    const ll = { invoice_revision: rev, ...link };
    db.prepare(`UPDATE c02_invoice_links SET ${Object.keys(ll).map((k) => k + '=?').join(',')} WHERE invoice_id=?`).run(...Object.values(ll), inv);
    if (keep) db.exec('RELEASE c75_forge'); else { db.exec('ROLLBACK TO c75_forge'); db.exec('RELEASE c75_forge'); }
    return 'accepted';
  } catch (e) { db.exec('ROLLBACK TO c75_forge'); db.exec('RELEASE c75_forge'); return e.message; }
}

test('Version 7 schema: only the marker and the invoice-link update trigger differ from the exact version 6 DDL, which is preserved byte-for-byte; the trigger keeps identities, linked time and adjacency, matches the actual document revision, requires cleared approval pointers, no issuance evidence and exactly linked withdrawal and approval evidence, and protects cancelled links; arbitrary hashes, unrelated or contradictory evidence, gaps, rollback, substitution and resurrection are refused with and without writer pragmas; consistent forged evidence from an unrestricted writer is accepted (D1)', { timeout: 600000 }, async (t) => {
  // Exact DDL files.
  const git = (args) => spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
  for (const f of ['src/c02-commercial-v6.sql', 'src/c02-remedy-v5.sql']) {
    const historic = git(['show', 'e749efb9e99ca9b710fa3b901bea17971080578f:' + f]);
    assert.equal(historic.status, 0, historic.stderr);
    assert.equal(fs.readFileSync(path.join(ROOT, f), 'utf8'), historic.stdout, f + ' byte-for-byte');
  }
  const v7sql = fs.readFileSync(path.join(ROOT, 'src/c02-invoice-withdrawal-v7.sql'), 'utf8');
  assert.equal((v7sql.match(/^CREATE /gm) || []).length, 2, 'exactly two objects');
  assert.match(v7sql, /^CREATE TABLE c02_schema .*CHECK\(version=7\)/m);
  assert.match(v7sql, /^CREATE TRIGGER c02_invoice_link_update BEFORE UPDATE ON c02_invoice_links/m);
  // Installed definitions: a pinned v6 install against a fresh v7 install of the same application database.
  const v6schema = await fromTree('OPRUN_C02_V6_TREE', 'src/c02-schema.js');
  const s0 = await startServer(); const base0 = open(s0.dbPath); base0.pragma('wal_checkpoint(TRUNCATE)'); base0.close();
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c75-schema-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  fs.copyFileSync(s0.dbPath, path.join(dir, 'v6.sqlite')); fs.copyFileSync(s0.dbPath, path.join(dir, 'v7.sqlite')); await s0.stop();
  const d6 = open(path.join(dir, 'v6.sqlite')), d7 = open(path.join(dir, 'v7.sqlite'));
  assert.equal(v6schema.installC02Schema(d6), 6); assert.equal(installC02Schema(d7), 7);
  const defs = (d) => new Map(d.prepare("SELECT type,name,sql FROM sqlite_schema WHERE (name GLOB 'c02_*' OR tbl_name GLOB 'c02_*') AND sql IS NOT NULL").all().map((r) => [r.name, r.type + ':' + r.sql]));
  const m6 = defs(d6), m7 = defs(d7);
  assert.deepEqual([...m7.keys()].sort(), [...m6.keys()].sort(), 'same object names');
  assert.deepEqual([...m7.keys()].filter((k) => m6.get(k) !== m7.get(k)).sort(), ['c02_invoice_link_update', 'c02_schema'], 'only the marker and the link update trigger differ');
  assert.equal(m7.get('c02_invoice_link_update'), 'trigger:' + v7sql.slice(v7sql.indexOf('CREATE TRIGGER')).trim().replace(/;$/, ''));
  assert.throws(() => v6schema.verifyC02Schema(d7), /drift/i, 'the historical v6 validator refuses version 7');
  d6.close(); d7.close();

  // A real approved, unissued reconciled invoice, then disposable copies for the external-writer experiments.
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c75-schema@c75.example.test', { stock: 20 });
  const F = await b4(A), f = fin(A);
  const d = await f.draft(F.job, F.reconcile()); assert.equal(d.status, 201, d.text);
  const inv = d.json.invoice_id;
  assert.equal((await f.approve(inv, 1)).status, 200);
  // A second invoice (another order) whose approval evidence is "unrelated" to the first.
  const G = await b4(A, 'Unrelated order');
  const gd = await f.draft(G.job, G.reconcile()); assert.equal(gd.status, 201);
  assert.equal((await f.approve(gd.json.invoice_id, 1)).status, 200);
  const other = A.db.prepare("SELECT * FROM audit_logs WHERE action='finance.invoice_approved' AND entity_id=?").get(gd.json.invoice_id);
  A.db.pragma('wal_checkpoint(TRUNCATE)');
  const file = path.join(dir, 'approved.sqlite'); fs.copyFileSync(s.dbPath, file);
  const X = open(file);
  const ap = X.prepare("SELECT * FROM audit_logs WHERE action='finance.invoice_approved' AND entity_id=?").get(inv);
  const refusals = [
    ['linked-to-linked update without any withdrawal', () => { try { X.prepare('UPDATE c02_invoice_links SET invoice_revision=2 WHERE invoice_id=?').run(inv); return 'accepted'; } catch (e) { return e.message; } }],
    ['document still approved', () => forge(X, { inv, doc: { status: 'approved', approved_revision: 1, approved_by: ap.user_id } })],
    ['approval pointer left set', () => forge(X, { inv, doc: { approved_by: ap.user_id } })],
    ['issuance evidence: number', () => forge(X, { inv, doc: { number: 'INV-FORGED' } })],
    ['issuance evidence: compliance snapshot', () => forge(X, { inv, doc: { compliance_json: '{}' } })],
    ['issuance evidence: ruleset', () => forge(X, { inv, doc: { ruleset_id: 'forged' } })],
    ['issued document', () => forge(X, { inv, doc: { issued_at: new Date().toISOString() } })],
    ['document revision not matching the link', () => forge(X, { inv, doc: { revision: 3 } })],
    ['revision gap', () => forge(X, { inv, doc: { revision: 3 }, link: { invoice_revision: 3 }, over: { document_revision: 3 } })],
    ['revision rollback', () => forge(X, { inv, doc: { revision: 1 }, link: { invoice_revision: 1 }, over: { document_revision: 1 } })],
    ['order substitution', () => forge(X, { inv, link: { order_id: G.O.orderId } })],
    ['invoice substitution', () => forge(X, { inv, link: { invoice_id: gd.json.invoice_id } })],
    ['tenant substitution', () => forge(X, { inv, link: { organisation_id: randomUUID() } })],
    ['linked time changed', () => forge(X, { inv, link: { linked_at: '2000-01-01T00:00:00.000Z' } })],
    ['arbitrary approval hash', () => forge(X, { inv, over: { approval_event_hash: 'f'.repeat(64) } })],
    ['unrelated approval event (another invoice)', () => forge(X, { inv, over: { approval_event_id: other.id, approval_event_hash: other.event_hash, approval_timestamp: other.created_at } })],
    ['approval actor contradicts the event', () => forge(X, { inv, over: { approval_actor: randomUUID() } })],
    ['approval timestamp contradicts the event', () => forge(X, { inv, over: { approval_timestamp: '2000-01-01T00:00:00.000Z' } })],
    ['approval revision contradicts', () => forge(X, { inv, over: { approval_revision: 2 } })],
    ['evidence for another order', () => forge(X, { inv, over: { order_id: G.O.orderId } })],
    ['evidence for another invoice', () => forge(X, { inv, over: { invoice_id: gd.json.invoice_id } })],
    ['stale order revision in evidence', () => forge(X, { inv, over: { order_revision: F.O.revision - 1 } })],
    ['previous revision contradicts', () => forge(X, { inv, over: { previous_document_revision: 2 } })],
    ['new revision contradicts', () => forge(X, { inv, over: { document_revision: 3 } })],
    ['withdrawal time differs from the document update', () => forge(X, { inv, over: { withdrawal_timestamp: '2000-01-01T00:00:00.000Z' } })],
    ['withdrawal actor differs from the event writer', () => forge(X, { inv, writer: randomUUID() })],
    ['non-owner role', () => forge(X, { inv, over: { user_role: 'admin' } })],
    ['malformed command key', () => forge(X, { inv, over: { command_key: 'x'.repeat(35) } })],
    ['reason too short', () => forge(X, { inv, over: { reason: 'no' } })],
    ['withdrawal hash not 64 characters', () => forge(X, { inv, eventHash: 'abc' })],
  ];
  for (const pragmas of [['ON', 'ON'], ['OFF', 'OFF']]) {
    X.pragma('foreign_keys = ' + pragmas[0]); X.pragma('recursive_triggers = ' + pragmas[1]);
    for (const [label, attempt] of refusals) assert.match(attempt(), /C02 invoice link cannot be changed/, label + ' (pragmas ' + pragmas + ')');
  }
  X.pragma('foreign_keys = ON'); X.pragma('recursive_triggers = ON');
  // D1: an unrestricted writer that copies the exact contract is accepted. The SQL contract checks the withdrawal
  // event's own hash only for length; the audit chain verifier then reports the forged row.
  assert.equal(forge(X, { inv, eventHash: 'a'.repeat(64), keep: true }), 'accepted', 'consistent forged evidence is not authenticated by SQL (D1)');
  const chain = verifyAuditChain(X, A.o.org);
  assert.equal(chain.ok, false, 'the forged event is detectable by chain verification');
  assert.ok(chain.broken.some((b) => b.reason === 'row content does not match its hash'));
  // Terminal cancelled links cannot be resurrected or rewritten.
  const at2 = new Date().toISOString();
  X.prepare("UPDATE tenant_documents SET status='cancelled',revision=3,updated_at=? WHERE id=?").run(at2, inv);
  X.prepare("UPDATE c02_invoice_links SET state='cancelled',invoice_revision=3 WHERE invoice_id=?").run(inv);
  for (const [label, sql] of [['resurrection', "UPDATE c02_invoice_links SET state='linked',invoice_revision=4 WHERE invoice_id=?"], ['cancelled rewrite', 'UPDATE c02_invoice_links SET invoice_revision=4 WHERE invoice_id=?'], ['delete', 'DELETE FROM c02_invoice_links WHERE invoice_id=?']]) {
    X.prepare("UPDATE tenant_documents SET status='draft',revision=4 WHERE id=?").run(inv);
    assert.throws(() => X.prepare(sql).run(inv), /C02 invoice link/, label);
  }
  X.close();
});

// ---------------------------------------------------------------- historical B4, migration, recovery and restore
const allTables = (d) => d.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name NOT LIKE 'sqlite_%' ORDER BY name").pluck().all();
const dumpAll = (d, skip = []) => Object.fromEntries(allTables(d).filter((n) => !skip.includes(n)).map((n) => [n, d.prepare(`SELECT * FROM "${n}" ORDER BY rowid`).all()]));
const objectsOf = (d) => d.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema ORDER BY type,name").all();

test('Historical B4 recovery: the dead end is built through the pinned defective version 6 server (121979b) with populated commercial and financial history; a quiesced copy migrates to version 7 only from the exact recognised schema, rolls back at every stage, preserves every row and the installation time, passes schema, foreign-key and integrity checks and is refused by the v6 validator and the startup fence; earlier and fresh installs reach 7; the owner then identifies, withdraws, abandons, redrafts, approves and issues through version 7 routes, stale reapproval stays refused, changed GST registration and rules need no restoring, and a Litestream restore keeps all evidence and replays the withdrawal without effect', { timeout: 1200000 }, async (t) => {
  const v6srv = await fromTree('OPRUN_C02_V6_TREE', 'scripts/test-server.mjs');
  const v6schema = await fromTree('OPRUN_C02_V6_TREE', 'src/c02-schema.js');
  const v5schema = await fromTree('OPRUN_C02_V5_TREE', 'src/c02-schema.js');
  const v4schema = await fromTree('OPRUN_C02_V4_TREE', 'src/c02-schema.js');
  const v3schema = await fromTree('OPRUN_C02_V3_TREE', 'src/c02-schema.js');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c75-hist-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  // 1. Populated history and two dead ends through the pinned v6 routes.
  const S6 = await v6srv.startServer();
  let H, hist, D1x, D2x;
  try {
    H = await tenant(S6, 'c75-hist@c75.example.test', { stock: 40, installer: v6schema.installC02Schema, version: 6 });
    const f6 = fin(H);
    const P = await finished(H, 'Fully delivered order', [{ description: 'Copper fittings', quantity: 2, unit_price: 10, tax_code: 'GST' }], [2]);
    const pj = H.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(P.orderId);
    const pi = await f6.draft(pj, { revision: P.revision }); assert.equal(pi.status, 201, pi.text);
    assert.equal((await f6.approve(pi.json.invoice_id, 1)).status, 200);
    assert.equal((await f6.issue(pi.json.invoice_id, 1)).status, 200);
    const open1 = await confirmed(H, 'Open order with a reservation', [{ description: 'Copper fittings', quantity: 3, unit_price: 10, tax_code: 'GST' }]);
    const dead = async (title) => {
      const F = await b4(H, title);
      const first = await f6.draft(F.job, F.reconcile()); assert.equal(first.status, 201, first.text);
      assert.equal((await f6.abandon(first.json.invoice_id, 1, F.O.revision, 'Abandoned before the stale approval')).status, 200);
      const second = await f6.draft(F.job, F.reconcile(F.O.revision + 1)); assert.equal(second.status, 201, second.text);
      const inv = second.json.invoice_id;
      assert.equal((await f6.approve(inv, 1)).status, 200);
      const corr = await H.cmd(F.linkBody({ expectedRevision: F.O.revision + 1 })); assert.equal(corr.status, 201, 'v6 allows the stranding correction: ' + corr.text);
      const now = orderRev(H.db, F.O.orderId);
      const is = await f6.issue(inv, 1), ab = await f6.abandon(inv, 1, now), re = await f6.draft(F.job, F.reconcile(now));
      assert.deepEqual([is.status, is.json.code, ab.status, ab.json.code, re.status, re.json.reason], [409, 'C02_FINANCE_RECONCILIATION_REQUIRED', 409, 'C02_DRAFT_ABANDONMENT_REVIEW', 409, 'existing_consolidated_invoice'], 'historical dead end');
      return { F, inv, cancelled: first.json.invoice_id, orderRevision: now, staleRevision: F.O.revision + 1 };
    };
    D1x = await dead('Historical dead end one');
    D2x = await dead('Historical dead end two');
    const rc = await H.call('POST', REMEDY, { action: 'create', orderId: D1x.F.O.orderId, lineId: null, defect: 'Historical private defect', requestedOutcome: 'Replace', privateNotes: 'Historical note', safetyConcern: false }, H.o, fkey());
    assert.equal(rc.status, 201, rc.text);
    assert.equal((await H.call('POST', REMEDY, { action: 'review', caseId: rc.json.case_id, expectedRevision: 1, defect: 'Historical private defect', requestedOutcome: 'Replace', privateNotes: 'Historical note revised' }, H.o, fkey())).status, 200);
    void open1;
    // Quiesced: every request has completed. Copy through the SQLite backup API before the pinned server stops.
    hist = path.join(dir, 'v6-populated.sqlite');
    await H.db.backup(hist);
    H.db.close();
  } finally { await S6.stop(); }
  const copy = (n) => { const f = path.join(dir, n + '.sqlite'); fs.copyFileSync(hist, f); return open(f); };
  const v6 = copy('inspect');
  assert.equal(v6.prepare('SELECT version FROM c02_schema').pluck().get(), 6);
  assert.equal(v6schema.verifyC02Schema(v6), 6);
  const installedAt = v6.prepare('SELECT installed_at FROM c02_schema').pluck().get();
  const v6rows = dumpAll(v6), v6objects = objectsOf(v6);
  for (const [tb, min] of [['c02_orders', 6], ['c02_reservations', 1], ['c02_fulfilments', 3], ['c02_order_corrections', 2], ['c02_invoice_links', 5], ['c02_reconciliation_allocations', 4], ['c02_commands', 20], ['c02_remedy_revisions', 2]])
    assert.ok(v6rows[tb].length >= min, `populated ${tb}: ${v6rows[tb].length}`);
  assert.ok(v6rows.c02_invoice_links.some((l) => l.state === 'cancelled') && v6rows.c02_reservations.some((r) => r.held_atoms > 0));
  v6.close();
  // 2. Exact recognised schema only; every stage rolls back.
  for (const stage of ['v7-before-replacement', 'v7-replaced', 'v7-before-verification']) {
    const d = copy('fail-' + stage);
    assert.throws(() => installC02Schema(d, (x) => { if (x === stage) throw new Error('c75 injected ' + stage); }), /c75 injected/);
    assert.deepEqual(objectsOf(d), v6objects, stage + ': objects');
    assert.deepEqual(dumpAll(d), v6rows, stage + ': every row');
    d.close();
  }
  const refusedCopy = (label, mutate) => { const d = copy(label); mutate(d); const o = objectsOf(d), r = dumpAll(d); assert.throws(() => installC02Schema(d), undefined, label); assert.deepEqual([objectsOf(d), dumpAll(d)], [o, r], label + ' unchanged'); d.close(); };
  refusedCopy('extra-index', (d) => d.exec('CREATE INDEX c02_unexpected ON c02_orders(state)'));
  refusedCopy('drifted-link-trigger', (d) => { const sql = d.prepare("SELECT sql FROM sqlite_schema WHERE name='c02_invoice_link_update'").pluck().get(); d.exec('DROP TRIGGER c02_invoice_link_update'); d.exec(sql.replace("OLD.state<>'linked'", "OLD.state<>'linked' AND 1=1")); });
  refusedCopy('missing-receipt-trigger', (d) => { const n = d.prepare("SELECT name FROM sqlite_schema WHERE type='trigger' AND tbl_name='c02_commands' LIMIT 1").pluck().get(); d.exec('DROP TRIGGER ' + n); });
  refusedCopy('future-marker', (d) => d.exec('PRAGMA ignore_check_constraints=ON; UPDATE c02_schema SET version=8; PRAGMA ignore_check_constraints=OFF'));
  refusedCopy('foreign-key-violation', (d) => { d.pragma('foreign_keys = OFF'); const l = d.prepare('SELECT * FROM c02_invoice_lines LIMIT 1').get(); d.prepare('INSERT INTO c02_invoice_lines VALUES (?,?,?,?,?,?)').run(l.organisation_id, l.order_id, l.invoice_id, randomUUID(), randomUUID(), 1); d.pragma('foreign_keys = ON'); assert.notDeepEqual(d.pragma('foreign_key_check'), []); });
  // 3. Successful migration of the quiesced copy.
  const mfile = path.join(dir, 'migrated.sqlite'); fs.copyFileSync(hist, mfile);
  let M = open(mfile);
  assert.equal(installC02Schema(M), 7);
  M.close(); M = open(mfile); // verified again after reopening
  assert.equal(verifyC02Schema(M), 7);
  assert.equal(M.prepare('SELECT installed_at FROM c02_schema').pluck().get(), installedAt, 'installation time preserved');
  assert.deepEqual(dumpAll(M, ['c02_schema']), Object.fromEntries(Object.entries(v6rows).filter(([n]) => n !== 'c02_schema')), 'every row of every table preserved');
  assert.deepEqual(M.pragma('foreign_key_check'), []);
  assert.equal(M.pragma('integrity_check', { simple: true }), 'ok');
  assert.throws(() => v6schema.verifyC02Schema(M), /drift/i, 'the pinned v6 executable refuses version 7');
  assert.throws(() => validateC02Startup(M), /completed writer cutover/, 'populated startup fence');
  assert.equal(installC02Schema(M), 7, 'idempotent');
  M.pragma('wal_checkpoint(TRUNCATE)'); M.close();
  await assert.rejects(startServer({ DATABASE_PATH: mfile }), /completed writer cutover/, 'a server process refuses the populated version 7 database');
  // 4. Earlier supported paths and a fresh install.
  const appOnly = async () => { const s2 = await startServer(); const f = path.join(dir, randomUUID() + '.sqlite'); const d0 = open(s2.dbPath); d0.pragma('wal_checkpoint(TRUNCATE)'); d0.close(); fs.copyFileSync(s2.dbPath, f); await s2.stop(); return open(f); };
  for (const [label, installer, version] of [['v3', v3schema, 3], ['v4', v4schema, 4], ['v5', v5schema, 5], ['v6', v6schema, 6]]) {
    const d = await appOnly(); assert.equal(installer.installC02Schema(d), version, label);
    assert.equal(installC02Schema(d), 7, label + ' -> 7'); assert.equal(verifyC02Schema(d), 7); assert.deepEqual(d.pragma('foreign_key_check'), []); d.close();
  }
  { const d = await appOnly(); assert.equal(installC02Schema(d), 7); assert.equal(installC02Schema(d), 7); d.close(); }

  // 5. Recovery through version 7 routes. A version 7 server starts on an empty database (the only state the fence
  // admits); the migrated copy is then written into it with the SQLite backup API while the server is idle.
  const S7 = await startServer(); t.after(() => S7.stop());
  { const src = open(mfile); await src.backup(S7.dbPath); src.close(); }
  const T = { o: H.o, db: open(S7.dbPath), s: S7, call: (m, u, body, actor = H.o, headers = {}) => S7.call(m, u, { cookie: actor.cookie, body, headers }) };
  T.cmd = (body, actor = H.o, key = randomUUID()) => T.call('POST', OPS, body, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key }));
  t.after(() => T.db.close());
  assert.equal(verifyC02Schema(T.db), 7);
  const f7 = fin(T);
  // A. Identify: the approved, unissued invoice offers withdrawal at the current order revision; its reconciliation is stale.
  const view = await f7.doc(D1x.inv);
  assert.equal(view.status, 200, view.text);
  assert.deepEqual([view.json.document.stored_status, view.json.document.withdraw_order_revision, view.json.document.abandon_order_revision], ['approved', D1x.orderRevision, undefined]);
  const staleRec = () => T.db.prepare('SELECT * FROM c02_reconciliations WHERE resolved_invoice_id=?').get(D1x.inv);
  const rec0 = staleRec();
  assert.equal(rec0.expected_order_revision, D1x.staleRevision);
  assert.notEqual(rec0.expected_order_revision, orderRev(T.db, D1x.F.O.orderId));
  // Issue is still refused, and the stale historical order revision cannot be used to withdraw.
  assert.equal((await f7.issue(D1x.inv, 1)).json.code, 'C02_FINANCE_RECONCILIATION_REQUIRED');
  assert.equal((await f7.withdraw(D1x.inv, 1, D1x.staleRevision)).json.code, 'C02_APPROVAL_WITHDRAWAL_REVIEW', 'withdrawal needs the current order revision');
  // B. Withdraw with current revisions.
  const before = { lines: T.db.prepare('SELECT * FROM fin_lines WHERE document_id=? ORDER BY rowid').all(D1x.inv), maps: T.db.prepare('SELECT * FROM c02_invoice_lines WHERE invoice_id=?').all(D1x.inv),
    alloc: T.db.prepare('SELECT * FROM c02_reconciliation_allocations ORDER BY rowid').all(), ful: T.db.prepare('SELECT * FROM c02_fulfilments ORDER BY rowid').all(), stock: T.db.prepare('SELECT * FROM stock_moves ORDER BY rowid').all(),
    approval: T.db.prepare("SELECT * FROM audit_logs WHERE action='finance.invoice_approved' AND entity_id=?").all(D1x.inv) };
  const w = await f7.withdraw(D1x.inv, 1, D1x.orderRevision, 'Recover the historical stale approval');
  assert.equal(w.status, 200, w.text);
  assert.deepEqual(strip2(w.json), { invoice_id: D1x.inv, status: 'draft', revision: 2, order_revision: D1x.orderRevision });
  assert.deepEqual(staleRec(), rec0, 'historical reconciliation unchanged');
  assert.equal(orderRev(T.db, D1x.F.O.orderId), D1x.orderRevision, 'order revision unchanged');
  assert.deepEqual({ lines: T.db.prepare('SELECT * FROM fin_lines WHERE document_id=? ORDER BY rowid').all(D1x.inv), maps: T.db.prepare('SELECT * FROM c02_invoice_lines WHERE invoice_id=?').all(D1x.inv),
    alloc: T.db.prepare('SELECT * FROM c02_reconciliation_allocations ORDER BY rowid').all(), ful: T.db.prepare('SELECT * FROM c02_fulfilments ORDER BY rowid').all(), stock: T.db.prepare('SELECT * FROM stock_moves ORDER BY rowid').all(),
    approval: T.db.prepare("SELECT * FROM audit_logs WHERE action='finance.invoice_approved' AND entity_id=?").all(D1x.inv) }, before, 'lines, mappings, allocations, fulfilment, stock and the historical approval event unchanged');
  // Withdrawal makes nothing valid: the withdrawn draft cannot be reapproved on stale evidence.
  const reapprove = await f7.approve(D1x.inv, 2);
  assert.deepEqual([reapprove.status, reapprove.json.code], [409, 'C02_FINANCE_RECONCILIATION_REQUIRED']);
  // Withdrawal alone releases no capacity: a new draft is still refused.
  assert.equal((await f7.draft(D1x.F.job, D1x.F.reconcile(D1x.orderRevision))).json.reason, 'existing_consolidated_invoice');
  // C. Abandon.  D. Redraft at the current order revision.  E. Approve and issue locally.
  const ab = await f7.abandon(D1x.inv, 2, D1x.orderRevision, 'Abandon the recovered stale draft');
  assert.equal(ab.status, 200, ab.text);
  const nd = await f7.draft(D1x.F.job, D1x.F.reconcile(orderRev(T.db, D1x.F.O.orderId)));
  assert.equal(nd.status, 201, nd.text);
  const inv3 = nd.json.invoice_id;
  assert.equal((await f7.approve(inv3, 1)).status, 200);
  const is3 = await f7.issue(inv3, 1); assert.equal(is3.status, 200, is3.text);
  assert.deepEqual(staleRec(), rec0, 'historical reconciliation still unchanged');
  assert.equal(T.db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(inv3), 'issued');
  assert.equal(T.db.prepare('SELECT state FROM c02_invoice_links WHERE invoice_id=?').pluck().get(D1x.inv), 'cancelled');
  // Changed GST registration and changed applicable rules: withdrawal and abandonment need neither restored.
  assert.equal((await T.call('PUT', `${FIN}/settings`, { gst_registered: false, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 })).status, 200);
  const rules0 = createFinance({ db: T.db }).orgRules(H.o.org).id;
  T.db.prepare("UPDATE organisations SET country='NZ' WHERE id=?").run(H.o.org); // fixture: a changed applicable ruleset (no route changes the country)
  assert.notEqual(createFinance({ db: T.db }).orgRules(H.o.org).id, rules0);
  const w2 = await f7.withdraw(D2x.inv, 1, D2x.orderRevision, 'Recover after tax and rule changes');
  assert.equal(w2.status, 200, w2.text);
  assert.equal((await f7.abandon(D2x.inv, 2, D2x.orderRevision, 'Abandon after tax and rule changes')).status, 200);
  assert.deepEqual([T.db.prepare('SELECT gst_registered FROM fin_settings WHERE organisation_id=?').pluck().get(H.o.org), T.db.prepare('SELECT country FROM organisations WHERE id=?').pluck().get(H.o.org)], [0, 'NZ'], 'settings were not restored');
  T.db.prepare("UPDATE organisations SET country='AU' WHERE id=?").run(H.o.org);
  assert.equal(verifyAuditChain(T.db, H.o.org).ok, true);

  // 6. Litestream restore of the recovered database.
  T.db.pragma('wal_checkpoint(TRUNCATE)');
  const rdir = fs.mkdtempSync(path.join(os.tmpdir(), 'c75-restore-')); t.after(() => fs.rmSync(rdir, { recursive: true, force: true }));
  const target = await litestreamCopy(S7.dbPath, rdir);
  const RDB = open(target);
  try {
    assert.equal(verifyC02Schema(RDB), 7);
    for (const tb of ['c02_invoice_links', 'c02_reconciliations', 'c02_reconciliation_allocations', 'c02_invoice_lines', 'c02_commands', 'c02_order_corrections'])
      assert.deepEqual(RDB.prepare(`SELECT * FROM ${tb} ORDER BY rowid`).all(), T.db.prepare(`SELECT * FROM ${tb} ORDER BY rowid`).all(), tb);
    const ev = (d) => d.prepare("SELECT * FROM audit_logs WHERE entity_id IN (?,?) AND action IN ('finance.invoice_approved','finance.c02_approval_withdrawn','finance.invoice_issued') ORDER BY rowid").all(D1x.inv, inv3);
    assert.deepEqual(ev(RDB), ev(T.db));
    assert.deepEqual(ev(RDB).map((e) => e.action), ['finance.invoice_approved', 'finance.c02_approval_withdrawn', 'finance.invoice_approved', 'finance.invoice_issued']);
    assert.equal(RDB.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(inv3), 'issued');
    assert.equal(verifyAuditChain(RDB, H.o.org).ok, true);
    const auditN = auditOf(RDB), frozenR = frozen(RDB);
    const replay = createFinance({ db: RDB }).withdrawC02InvoiceApproval({ organisationId: H.o.org, actorId: H.o.uid, key: w.key },
      { invoiceId: D1x.inv, expectedRevision: 1, expectedOrderRevision: D1x.orderRevision, reason: 'Recover the historical stale approval' }, (c) => c.role === 'owner');
    assert.deepEqual([replay.status, replay.body], [200, { invoice_id: D1x.inv, status: 'draft', revision: 2, order_revision: D1x.orderRevision }], 'restored receipt replays');
    assert.deepEqual([auditOf(RDB), frozen(RDB)], [auditN, frozenR], 'replay adds no audit event and changes nothing');
    assert.throws(() => validateC02Startup(RDB), /completed writer cutover/);
  } finally { RDB.close(); }
  await assert.rejects(startServer({ DATABASE_PATH: target }), /completed writer cutover/, 'restored populated database cannot start');
  t.diagnostic('historical dead ends recovered: ' + JSON.stringify({ one: D1x.inv, two: D2x.inv, replacement: inv3 }));
});

// ---------------------------------------------------------------- withdrawal authority and fingerprints
// One approved, unissued reconciled invoice (no correction, so its evidence is current).
async function approvedInvoice(T, title) {
  const F = await b4(T, title), f = fin(T);
  const d = await f.draft(F.job, F.reconcile()); assert.equal(d.status, 201, d.text);
  const a = await f.approve(d.json.invoice_id, 1); assert.equal(a.status, 200, a.text);
  return { F, inv: d.json.invoice_id, draftKey: d.key, approveKey: a.key, orderRevision: orderRev(T.db, F.O.orderId) };
}
const unchangedBy = async (T, inv, label, fn) => {
  const before = frozen(T.db), audits = auditOf(T.db);
  const r = await fn();
  assert.equal(frozen(T.db), before, label + ': no change');
  assert.equal(withdrawals(T.db, inv).length, 0, label + ': no withdrawal evidence');
  void audits;
  return r;
};

test('Withdrawal authority: only the owner with an active membership, a current session and Finance entitlement can withdraw, through the existing Finance cancel endpoint; non-owners, suspended members, expired sessions, revoked entitlement, foreign tenants, wrong invoices, stale revisions, malformed input and contradictory customer or billing associations change nothing; authority is revalidated before receipt replay; the tagged withdraw_approval payload cannot collide with draft, approval, issue, reconciliation or abandonment receipts', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c75-auth@c75.example.test', { stock: 30 });
  const B = await tenant(s, 'c75-auth-foreign@c75.example.test', { label: 'B', abn: '53004085616' });
  const f = fin(A), X = await approvedInvoice(A, 'Authority order');
  const { inv } = X, orev = X.orderRevision;
  const admin = member(s.dbPath, A.o.org, 'admin', 'c75-admin@c75.example.test');
  const legacy = await A.call('POST', `${FIN}/documents`, { kind: 'invoice', title: 'Legacy invoice', customer_id: A.customer, lines: [{ description: 'Labour', quantity: 1, unit_price: 10, tax_code: 'GST' }] });
  const quote = await A.issued('Plain quote', [{ description: 'Labour', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const cases = [
    ['admin (not owner)', () => f.withdraw(inv, 1, orev, undefined, undefined, admin), [403]],
    ['foreign tenant owner', () => fin(B).withdraw(inv, 1, orev), [404]],
    ['unknown invoice', () => f.withdraw(randomUUID(), 1, orev), [404]],
    ['ordinary Finance invoice', () => f.withdraw(legacy.json?.document?.id ?? randomUUID(), 1, 1), [404]],
    ['quotation', () => f.withdraw(quote.id, 1, 1), [404]],
    ['stale document revision', () => f.withdraw(inv, 2, orev), [409], 'C02_APPROVAL_WITHDRAWAL_REVIEW'],
    ['stale order revision', () => f.withdraw(inv, 1, orev - 1), [409], 'C02_APPROVAL_WITHDRAWAL_REVIEW'],
    ['future order revision', () => f.withdraw(inv, 1, orev + 1), [409], 'C02_APPROVAL_WITHDRAWAL_REVIEW'],
    ['blank reason', () => f.withdraw(inv, 1, orev, '   '), [400]],
    ['short reason', () => f.withdraw(inv, 1, orev, 'no'), [400]],
    ['long reason', () => f.withdraw(inv, 1, orev, 'x'.repeat(301)), [400]],
    ['extra field', () => A.call('POST', `${FIN}/documents/${inv}/cancel`, { action: 'withdraw_approval', revision: 1, order_revision: orev, reason: 'Review', order_id: X.F.O.orderId }, A.o, fkey()), [400]],
    ['zero revision', () => f.withdraw(inv, 0, orev), [400]],
    ['missing idempotency key', () => A.call('POST', `${FIN}/documents/${inv}/cancel`, { action: 'withdraw_approval', revision: 1, order_revision: orev, reason: 'Review' }), [400]],
  ];
  for (const [label, fn, statuses, code] of cases) {
    const r = await unchangedBy(A, inv, label, fn);
    assert.ok(statuses.includes(r.status), `${label}: ${r.status} ${r.text}`);
    if (code) assert.equal(r.json.code, code, label);
    assert.doesNotMatch(r.text, /Synthetic Buyer B|53004085616/, label + ': no foreign data');
  }
  // Suspended membership, expired session and revoked entitlement.
  const db = A.db;
  const toggles = [
    ['suspended membership', () => db.prepare("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?").run(A.o.org, A.o.uid), () => db.prepare("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?").run(A.o.org, A.o.uid)],
    ['expired session', () => db.prepare("UPDATE user_sessions SET expires_at='2000-01-01T00:00:00.000Z' WHERE user_id=?").run(A.o.uid), () => db.prepare('UPDATE user_sessions SET expires_at=? WHERE user_id=?').run(new Date(Date.now() + 3600000).toISOString(), A.o.uid)],
    ['revoked entitlement', () => db.prepare("UPDATE organisation_subscriptions SET status='expired',trial_ends_at='2000-01-01' WHERE organisation_id=?").run(A.o.org), () => db.prepare("UPDATE organisation_subscriptions SET status='trialing',trial_ends_at=? WHERE organisation_id=?").run(new Date(Date.now() + 86400000 * 5).toISOString(), A.o.org)],
  ];
  for (const [label, off, on] of toggles) {
    off();
    try { const r = await unchangedBy(A, inv, label, () => f.withdraw(inv, 1, orev)); assert.notEqual(r.status, 200, label); assert.ok(r.status >= 400 && r.status < 500, label + ' ' + r.status); }
    finally { on(); }
  }
  // Fingerprints in the shared draft_invoice namespace: a key already used for drafting (reconcile_invoice is its own
  // kind), approval or a plain draft never replays as a withdrawal, and a withdrawal key never replays as anything else.
  const plain = await finished(A, 'Plain draft order', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }], [1]);
  const pd = await f.draft(A.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(plain.orderId), { revision: plain.revision });
  assert.equal(pd.status, 201, pd.text);
  for (const [label, key] of [['approval key', X.approveKey], ['plain draft key', pd.key]]) {
    const r = await unchangedBy(A, inv, label, () => f.withdraw(inv, 1, orev, 'Owner review', key));
    assert.deepEqual([r.status, r.json.code], [409, 'COMMAND_KEY_CONFLICT'], label);
  }
  // reconcile_invoice is its own command kind with its own receipt namespace, so its key starts a new withdrawal
  // command (it does not replay the draft receipt). This is the existing per-kind key contract.
  const w = await f.withdraw(inv, 1, orev, 'Owner review', X.draftKey);
  assert.equal(w.status, 200, w.text);
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM c02_commands WHERE command_key=?").pluck().get(X.draftKey), 2, 'two receipts, two kinds');
  const replayBody = { action: 'withdraw_approval', revision: 1, order_revision: orev, reason: 'Owner review' };
  const replay = (who = A.o) => A.call('POST', `${FIN}/documents/${inv}/cancel`, replayBody, who, { 'Idempotency-Key': w.key });
  assert.deepEqual(strip2((await replay()).json), strip2(w.json), 'replay returns the stored result');
  assert.equal(withdrawals(A.db, inv).length, 1);
  for (const [label, off, on] of toggles) {
    off();
    try { const r = await replay(); assert.ok(r.status >= 400 && r.status < 500, label + ' blocks replay: ' + r.status); }
    finally { on(); }
  }
  assert.ok((await replay(admin)).status >= 400, 'another member cannot replay');
  assert.equal((await A.call('POST', `${FIN}/documents/${inv}/cancel`, replayBody, B.o, { 'Idempotency-Key': w.key })).status, 404, 'foreign tenant cannot replay');
  assert.equal((await replay()).status, 200, 'replay after authority is restored');
  assert.equal(withdrawals(A.db, inv).length, 1, 'no second withdrawal event');
  // A withdrawal key reused for another payload or another operation is a conflict, never a replay.
  assert.equal((await A.call('POST', `${FIN}/documents/${inv}/cancel`, { ...replayBody, reason: 'Different reason' }, A.o, { 'Idempotency-Key': w.key })).json.code, 'COMMAND_KEY_CONFLICT');
  assert.equal((await f.approve(inv, 2, w.key)).json.code, 'COMMAND_KEY_CONFLICT');
  assert.equal((await f.issue(inv, 2, w.key)).json.code, 'COMMAND_KEY_CONFLICT');
  assert.equal(docRow(A.db, inv).status, 'draft');
  // Contradictory customer or billing association (synthetic external edits, restored afterwards).
  const Y = await approvedInvoice(A, 'Association order');
  const otherCustomer = (await A.call('POST', '/api/saas/customers', { name: 'Unrelated customer' })).json.id;
  const otherJob = A.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(X.F.O.orderId);
  for (const [label, col, value] of [['document customer', 'customer_id', otherCustomer], ['document billing job', 'work_order_id', otherJob]]) {
    const old = A.db.prepare(`SELECT ${col} FROM tenant_documents WHERE id=?`).pluck().get(Y.inv);
    A.db.prepare(`UPDATE tenant_documents SET ${col}=? WHERE id=?`).run(value, Y.inv);
    try { const r = await f.withdraw(Y.inv, 1, Y.orderRevision); assert.deepEqual([r.status, r.json.code], [409, 'C02_APPROVAL_WITHDRAWAL_REVIEW'], label); assert.equal(withdrawals(A.db, Y.inv).length, 0); }
    finally { A.db.prepare(`UPDATE tenant_documents SET ${col}=? WHERE id=?`).run(old, Y.inv); }
  }
  assert.equal((await f.withdraw(Y.inv, 1, Y.orderRevision)).status, 200, 'restored association withdraws');
});

// ---------------------------------------------------------------- approval evidence integrity
test('Approval evidence: withdrawal requires exactly one finance.invoice_approved event for the tenant, invoice and revision whose recomputed hash matches, whose actor is the live approver and whose predecessor exists; missing, duplicated, re-pointed, modified, contradictory, predecessor-less and legacy-formula evidence is refused without effect and is not fabricated; a foreign tenant event does not interfere; the withdrawal event records both actors, the original event, revisions, reason, actual time and command identity; repeated cycles keep distinct evidence and an intact chain', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c75-evidence@c75.example.test', { stock: 40 });
  const B = await tenant(s, 'c75-evidence-foreign@c75.example.test', { label: 'B', abn: '53004085616' });
  const f = fin(A), db = A.db;
  const dropSql = db.prepare("SELECT name,sql FROM sqlite_schema WHERE name IN ('audit_logs_no_update','audit_logs_no_delete')").all();
  const unguarded = (fn) => { db.exec('DROP TRIGGER audit_logs_no_update; DROP TRIGGER audit_logs_no_delete'); try { fn(); } finally { for (const x of dropSql) db.exec(x.sql); } };
  const approvalOf = (inv) => db.prepare("SELECT * FROM audit_logs WHERE action='finance.invoice_approved' AND entity_id=?").all(inv);
  const hashOf = (r, module = r.module) => crypto.createHash('sha256').update([r.organisation_id || '', r.user_id || '', r.action, module, r.entity_id || '', r.metadata_json, r.prev_hash || '', r.created_at, r.id].join('|')).digest('hex');
  const insertAudit = (r) => db.prepare(`INSERT INTO audit_logs (id,organisation_id,user_id,user_role,action,module,entity_type,entity_id,metadata_json,created_at,retention_until,prev_hash,event_hash) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
    .run(r.id, r.organisation_id, r.user_id, r.user_role, r.action, r.module, r.entity_type, r.entity_id, r.metadata_json, r.created_at, r.retention_until, r.prev_hash, r.event_hash);
  // Every approval event written by the application recomputes with the current formula.
  const first = await approvedInvoice(A, 'Evidence baseline');
  const ev0 = approvalOf(first.inv)[0];
  assert.equal(hashOf(ev0), ev0.event_hash);
  assert.equal(JSON.parse(ev0.metadata_json).revision, 1);
  const cases = [
    ['missing', (X) => unguarded(() => db.prepare('DELETE FROM audit_logs WHERE id=?').run(approvalOf(X.inv)[0].id))],
    ['duplicated', (X) => { const r = approvalOf(X.inv)[0]; const c = { ...r, id: randomUUID(), created_at: new Date().toISOString() }; c.event_hash = hashOf(c); insertAudit(c); }],
    ['re-pointed to another invoice', (X) => unguarded(() => db.prepare('UPDATE audit_logs SET entity_id=? WHERE id=?').run(first.inv, approvalOf(X.inv)[0].id))],
    ['modified metadata', (X) => unguarded(() => db.prepare('UPDATE audit_logs SET metadata_json=? WHERE id=?').run(JSON.stringify({ revision: 1, note: 'altered' }), approvalOf(X.inv)[0].id))],
    ['contradictory approver', (X) => db.prepare('UPDATE tenant_documents SET approved_by=? WHERE id=?').run(A.o.uid === 'x' ? 'y' : randomUUID(), X.inv)],
    ['predecessor missing', (X) => unguarded(() => { const r = approvalOf(X.inv)[0]; const c = { ...r, prev_hash: crypto.randomBytes(32).toString('hex') }; db.prepare('UPDATE audit_logs SET prev_hash=?,event_hash=? WHERE id=?').run(c.prev_hash, hashOf(c), r.id); })],
    ['legacy hash formula', (X) => unguarded(() => { const r = approvalOf(X.inv)[0]; db.prepare('UPDATE audit_logs SET event_hash=? WHERE id=?').run(hashOf(r, r.entity_type), r.id); })],
    ['invalid metadata JSON', (X) => { const r = approvalOf(X.inv)[0]; const c = { ...r, id: randomUUID(), metadata_json: '{not json', created_at: new Date().toISOString() }; c.event_hash = hashOf(c); insertAudit(c); }],
  ];
  for (const [label, damage] of cases) {
    const X = await approvedInvoice(A, 'Evidence ' + label);
    damage(X);
    const before = frozen(db);
    const r = await f.withdraw(X.inv, 1, X.orderRevision);
    assert.deepEqual([r.status, r.json.code], [409, 'C02_APPROVAL_EVIDENCE_REVIEW'], label + ': ' + r.text);
    assert.match(r.json.error, /original approval evidence could not be verified/);
    assert.equal(frozen(db), before, label + ': no change');
    assert.equal(withdrawals(db, X.inv).length, 0, label + ': no withdrawal evidence fabricated');
    assert.equal(docRow(db, X.inv).status, 'approved', label + ': remains for review');
  }
  // A foreign tenant's event for the same invoice identifier does not count.
  const Z = await approvedInvoice(A, 'Foreign interference');
  { const r = approvalOf(Z.inv)[0]; const c = { ...r, id: randomUUID(), organisation_id: B.o.org, created_at: new Date().toISOString() }; c.event_hash = hashOf(c); insertAudit(c); }
  // The full withdrawal record, then two complete cycles.
  const t0 = new Date().toISOString();
  const w1 = await f.withdraw(Z.inv, 1, Z.orderRevision, 'First withdrawal');
  assert.equal(w1.status, 200, w1.text);
  const e1 = withdrawals(db, Z.inv)[0], m1 = JSON.parse(e1.metadata_json), ap1 = approvalOf(Z.inv).find((x) => x.organisation_id === A.o.org);
  const doc1 = db.prepare('SELECT updated_at FROM tenant_documents WHERE id=?').pluck().get(Z.inv);
  assert.deepEqual([e1.organisation_id, e1.user_id, e1.user_role, e1.module, e1.entity_type, e1.entity_id], [A.o.org, A.o.uid, 'owner', 'finance', 'invoice', Z.inv]);
  assert.deepEqual(m1, { invoice_id: Z.inv, order_id: Z.F.O.orderId, order_revision: Z.orderRevision, command_key: w1.key, reason: 'First withdrawal',
    approval_actor: ap1.user_id, approval_revision: 1, approval_event_id: ap1.id, approval_event_hash: ap1.event_hash, approval_timestamp: ap1.created_at,
    previous_document_revision: 1, document_revision: 2, withdrawal_actor: A.o.uid, withdrawal_timestamp: doc1 });
  assert.ok(m1.withdrawal_timestamp >= t0 && m1.withdrawal_timestamp <= new Date().toISOString(), 'actual withdrawal time');
  assert.equal(e1.event_hash, hashOf(e1), 'the withdrawal event is chained by the existing audit writer');
  assert.ok(db.prepare("SELECT 1 FROM audit_logs WHERE action='c02.draft_invoice' AND entity_id=? AND json_extract(metadata_json,'$.withdrawal_event_id')=?").get(Z.inv, e1.id), 'command audit references the withdrawal event');
  assert.equal((await f.approve(Z.inv, 2)).status, 200, 'current evidence can be approved again');
  const w2 = await f.withdraw(Z.inv, 2, Z.orderRevision, 'Second withdrawal');
  assert.equal(w2.status, 200, w2.text);
  const evs = withdrawals(db, Z.inv).map((e) => JSON.parse(e.metadata_json));
  assert.equal(evs.length, 2);
  assert.notEqual(evs[0].approval_event_id, evs[1].approval_event_id);
  assert.deepEqual(evs.map((e) => [e.approval_revision, e.previous_document_revision, e.document_revision, e.reason]), [[1, 1, 2, 'First withdrawal'], [2, 2, 3, 'Second withdrawal']]);
  assert.equal(approvalOf(Z.inv).filter((x) => x.organisation_id === A.o.org).length, 2, 'both approvals preserved');
  assert.deepEqual([docRow(db, Z.inv).revision, linkRow(db, Z.inv).invoice_revision, docRow(db, Z.inv).approved_by], [3, 3, null]);
  assert.equal(verifyAuditChain(db, A.o.org).ok, false, 'the deliberately damaged rows above are reported');
  const intact = verifyAuditChain(db, A.o.org).broken.map((b) => b.id);
  assert.ok(!intact.includes(e1.id) && !intact.includes(withdrawals(db, Z.inv)[1].id), 'both withdrawal events verify');
});

// ---------------------------------------------------------------- financial and revision invariants
test('Financial and revision invariants: withdrawal advances the document and link revisions exactly once, leaves the order revision, lines, mappings, allocations, fulfilment and stock unchanged, clears live approval pointers and keeps the approval event; it releases no capacity; abandonment then releases only that invoice capacity; issued capacity never returns; issued, paid, part-paid, cancelled and financially dependent documents and contradictory issuance, issue-audit, payment, paid-balance, late-fee and child evidence are refused; no refund, credit, payment, tax entry or stock reversal is ever written', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c75-invariants@c75.example.test', { stock: 60 });
  const f = fin(A), db = A.db;
  const money = () => JSON.stringify(['fin_refunds', 'job_payments', 'organisation_finance_entries', 'fin_bank_lines'].map((tb) => db.prepare(`SELECT COUNT(*) FROM ${tb}`).pluck().get())
    .concat(db.prepare("SELECT COUNT(*) FROM tenant_documents WHERE kind IN ('credit_note','deposit')").pluck().get()));
  const money0 = money();
  // An issued invoice on another order, whose allocations must never be released.
  const I = await approvedInvoice(A, 'Issued elsewhere');
  assert.equal((await f.issue(I.inv, 1)).status, 200);
  const issuedAlloc = () => JSON.stringify(db.prepare('SELECT a.* FROM c02_reconciliation_allocations a JOIN c02_reconciliations r ON r.id=a.reconciliation_id WHERE r.resolved_invoice_id=?').all(I.inv));
  const issued0 = issuedAlloc();
  const X = await approvedInvoice(A, 'Invariant order');
  const snap = () => ({ order: orderRev(db, X.F.O.orderId), lines: db.prepare('SELECT * FROM fin_lines WHERE document_id=? ORDER BY rowid').all(X.inv), maps: db.prepare('SELECT * FROM c02_invoice_lines WHERE invoice_id=?').all(X.inv),
    alloc: db.prepare('SELECT * FROM c02_reconciliation_allocations ORDER BY rowid').all(), recs: db.prepare('SELECT * FROM c02_reconciliations ORDER BY rowid').all(), ful: db.prepare('SELECT * FROM c02_fulfilments ORDER BY rowid').all(),
    res: db.prepare('SELECT * FROM c02_reservations ORDER BY rowid').all(), stock: db.prepare('SELECT * FROM stock_moves ORDER BY rowid').all(), approvals: db.prepare("SELECT * FROM audit_logs WHERE action='finance.invoice_approved' AND entity_id=?").all(X.inv) });
  const s0 = snap(), d0 = docRow(db, X.inv), l0 = linkRow(db, X.inv);
  const w = await f.withdraw(X.inv, 1, X.orderRevision);
  assert.equal(w.status, 200, w.text);
  const d1 = docRow(db, X.inv), l1 = linkRow(db, X.inv);
  assert.deepEqual([d1.status, d1.revision, d1.approved_revision, d1.approved_by, d1.issued_at, d1.number], ['draft', d0.revision + 1, null, null, null, null]);
  assert.deepEqual({ ...l1, invoice_revision: l0.invoice_revision }, l0, 'only the link revision changes');
  assert.equal(l1.invoice_revision, l0.invoice_revision + 1);
  assert.deepEqual(snap(), s0, 'order revision, lines, mappings, allocations, reconciliations, fulfilment, reservations, stock and approval event unchanged');
  // No capacity released by withdrawal: a further draft for the order is refused.
  assert.equal((await f.draft(X.F.job, X.F.reconcile())).json.reason, 'existing_consolidated_invoice');
  // Abandonment releases only this invoice: the full allocation is available again; the issued one is untouched.
  assert.equal((await f.abandon(X.inv, 2, X.orderRevision)).status, 200);
  const again = await f.draft(X.F.job, X.F.reconcile(orderRev(db, X.F.O.orderId)));
  assert.equal(again.status, 201, again.text);
  assert.equal(issuedAlloc(), issued0, 'issued allocations unchanged');
  for (const [label, r] of [['withdraw issued', await f.withdraw(I.inv, 1, I.orderRevision)], ['abandon issued', await f.abandon(I.inv, 1, I.orderRevision)], ['withdraw cancelled', await f.withdraw(X.inv, 2, orderRev(db, X.F.O.orderId))], ['withdraw draft', await f.withdraw(again.json.invoice_id, 1, orderRev(db, X.F.O.orderId))]])
    assert.equal(r.status, 409, label + ': ' + r.text);
  assert.equal(issuedAlloc(), issued0);
  // Contradictory financial evidence on an approved, unissued invoice (synthetic external edits, each undone).
  const Y = await approvedInvoice(A, 'Contradictions');
  const job = db.prepare('SELECT work_order_id FROM tenant_documents WHERE id=?').pluck().get(Y.inv), now = new Date().toISOString();
  const edits = [
    ['issuance snapshot: number', `UPDATE tenant_documents SET number='INV-X' WHERE id='${Y.inv}'`, `UPDATE tenant_documents SET number=NULL WHERE id='${Y.inv}'`],
    ['issuance snapshot: compliance', `UPDATE tenant_documents SET compliance_json='{}' WHERE id='${Y.inv}'`, `UPDATE tenant_documents SET compliance_json=NULL WHERE id='${Y.inv}'`],
    ['issuance snapshot: seller', `UPDATE tenant_documents SET seller_json='{}' WHERE id='${Y.inv}'`, `UPDATE tenant_documents SET seller_json=NULL WHERE id='${Y.inv}'`],
    ['issuance snapshot: ruleset', `UPDATE tenant_documents SET ruleset_id='x' WHERE id='${Y.inv}'`, `UPDATE tenant_documents SET ruleset_id=NULL WHERE id='${Y.inv}'`],
    ['issued time', `UPDATE tenant_documents SET issued_at='${now}' WHERE id='${Y.inv}'`, `UPDATE tenant_documents SET issued_at=NULL WHERE id='${Y.inv}'`],
    ['work order issued', `UPDATE work_orders SET invoice_issued_at='${now}' WHERE id='${job}'`, `UPDATE work_orders SET invoice_issued_at=NULL WHERE id='${job}'`],
    ['work order paid balance', `UPDATE work_orders SET paid_cents=500 WHERE id='${job}'`, `UPDATE work_orders SET paid_cents=0 WHERE id='${job}'`],
    ['work order fully paid', `UPDATE work_orders SET paid_cents=990,paid_at='${now}' WHERE id='${job}'`, `UPDATE work_orders SET paid_cents=0,paid_at=NULL WHERE id='${job}'`],
    ['late fee', `UPDATE work_orders SET late_fee_cents=100 WHERE id='${job}'`, `UPDATE work_orders SET late_fee_cents=0 WHERE id='${job}'`],
    ['payment row', `INSERT INTO job_payments (id,organisation_id,work_order_id,provider,status,amount_cents,created_at,updated_at) VALUES ('c75-pay','${A.o.org}','${job}','manual','pending',100,'${now}','${now}')`, `DELETE FROM job_payments WHERE id='c75-pay'`],
    ['child document', `INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at,parent_id) VALUES ('c75-child','${A.o.org}','credit_note','${A.customer}','Child','draft','${A.o.uid}','${now}','${now}','${Y.inv}')`, `DELETE FROM tenant_documents WHERE id='c75-child'`],
    ['other invoice on the billing job', `INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at,work_order_id) VALUES ('c75-other','${A.o.org}','invoice','${A.customer}','Other','draft','${A.o.uid}','${now}','${now}','${job}')`, `DELETE FROM tenant_documents WHERE id='c75-other'`],
  ];
  for (const [label, apply, undo] of edits) {
    db.exec(apply);
    try {
      const before = frozen(db);
      const r = await f.withdraw(Y.inv, 1, Y.orderRevision);
      assert.deepEqual([r.status, r.json.code], [409, 'C02_APPROVAL_WITHDRAWAL_REVIEW'], label + ': ' + r.text);
      assert.equal(frozen(db), before, label);
    } finally { db.exec(undo); }
  }
  // Issue audit evidence cannot be undone (the audit log is append-only), so it is the last contradiction.
  db.prepare(`INSERT INTO audit_logs (id,organisation_id,user_id,action,module,entity_type,entity_id,metadata_json,created_at,retention_until) VALUES (?,?,?,?,?,?,?,?,?,?)`)
    .run(randomUUID(), A.o.org, A.o.uid, 'finance.invoice_issued', 'finance', 'invoice', Y.inv, '{}', now, '2099-01-01T00:00:00.000Z');
  assert.deepEqual([(await f.withdraw(Y.inv, 1, Y.orderRevision)).json.code, docRow(db, Y.inv).status], ['C02_APPROVAL_WITHDRAWAL_REVIEW', 'approved']);
  assert.equal(money(), money0, 'no refund, payment, finance entry, bank line, credit note or deposit written (stock is checked around each withdrawal)');
});

// ---------------------------------------------------------------- ABA, replay, rollback and contention
test('ABA, replay, rollback and contention: a captured issue request from an earlier approval stays stale after withdrawal and reapproval, across cycles, and its receipt stays a refusal; a lost withdrawal response replays without a second event or revision; failures injected after the audit insert, the document update, the link update and at the receipt roll everything back; independent OS processes racing withdrawal with issue, duplicate withdrawal, abandonment and reapproval, and abandonment with replacement drafting, each commit exactly one compatible lifecycle', { timeout: 900000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c75-aba@c75.example.test', { stock: 120 });
  const f = fin(A), db = A.db;
  // ABA.
  const X = await approvedInvoice(A, 'ABA order');
  const captured = [{ key: randomUUID(), revision: 1 }];
  assert.equal((await f.withdraw(X.inv, 1, X.orderRevision, 'First cycle')).status, 200);
  assert.equal((await f.approve(X.inv, 2)).status, 200);
  const stale1 = await f.issue(X.inv, 1, captured[0].key);
  assert.equal(stale1.status, 409, 'captured issue request from the first approval: ' + stale1.text);
  assert.equal(docRow(db, X.inv).status, 'approved');
  captured.push({ key: randomUUID(), revision: 2 });
  assert.equal((await f.withdraw(X.inv, 2, X.orderRevision, 'Second cycle')).status, 200);
  assert.equal((await f.approve(X.inv, 3)).status, 200);
  for (const c of captured) {
    const r = await f.issue(X.inv, c.revision, c.key);
    assert.equal(r.status, 409, 'revision ' + c.revision + ' stays stale');
  }
  assert.equal((await f.issue(X.inv, 1, captured[0].key)).status, 409, 'the stored refusal replays as a refusal');
  assert.equal(docRow(db, X.inv).status, 'approved');
  assert.equal((await f.issue(X.inv, 3)).status, 200, 'only the current approval issues');
  // Lost response after a committed withdrawal: the same request replays.
  const L = await approvedInvoice(A, 'Lost response');
  const key = randomUUID();
  const lost = child(s, `${FIN}/documents/${L.inv}/cancel`, A.o.cookie, { action: 'withdraw_approval', revision: 1, order_revision: L.orderRevision, reason: 'Lost response' }, key);
  await lost; // the client process exits; its response is discarded by the caller
  const state = () => [docRow(db, L.inv).revision, linkRow(db, L.inv).invoice_revision, withdrawals(db, L.inv).length, auditOf(db)];
  const s1 = state();
  assert.deepEqual(s1.slice(0, 3), [2, 2, 1]);
  const again = await f.withdraw(L.inv, 1, L.orderRevision, 'Lost response', key);
  assert.equal(again.status, 200, again.text);
  assert.deepEqual(state(), s1, 'replay: no second event, revision or audit');
  // Injected failures (a separate connection with connection-local triggers runs the same service).
  const conn = open(s.dbPath), svc = createFinance({ db: conn });
  t.after(() => conn.close());
  const J = await approvedInvoice(A, 'Injection');
  const points = [
    ['after the withdrawal audit insert', `AFTER INSERT ON audit_logs WHEN NEW.action='finance.c02_approval_withdrawn'`],
    ['after the document update', `AFTER UPDATE ON tenant_documents WHEN NEW.id='${J.inv}'`],
    ['after the link update', `AFTER UPDATE ON c02_invoice_links WHEN NEW.invoice_id='${J.inv}'`],
    ['at the command receipt', `AFTER INSERT ON c02_commands WHEN NEW.kind='draft_invoice'`],
  ];
  const ikey = randomUUID(), request = { invoiceId: J.inv, expectedRevision: 1, expectedOrderRevision: J.orderRevision, reason: 'Injected failure' };
  for (const [label, when] of points) {
    conn.exec(`CREATE TEMP TRIGGER c75_inject ${when} BEGIN SELECT RAISE(ABORT,'c75 injected'); END`);
    const before = frozen(db), audits = auditOf(db);
    try { assert.throws(() => svc.withdrawC02InvoiceApproval({ organisationId: A.o.org, actorId: A.o.uid, key: ikey }, request, (c) => c.role === 'owner'), /c75 injected/, label); }
    finally { conn.exec('DROP TRIGGER temp.c75_inject'); }
    assert.equal(frozen(db), before, label + ': rolled back');
    assert.equal(auditOf(db), audits, label + ': no audit row');
    assert.equal(db.prepare('SELECT COUNT(*) FROM c02_commands WHERE command_key=?').pluck().get(ikey), 0, label + ': no receipt');
  }
  assert.equal(svc.withdrawC02InvoiceApproval({ organisationId: A.o.org, actorId: A.o.uid, key: ikey }, request, (c) => c.role === 'owner').status, 200, 'the same key then succeeds once');
  // Independent OS processes.
  const tally = {};
  const note = (k, v) => { (tally[k] ??= []).push(v); };
  for (let round = 0; round < 2; round++) {
    const head = round ? [20, 0] : [0, 20];
    { const R = await approvedInvoice(A, 'Withdraw vs issue ' + round);
      const data = { invoiceId: R.inv, expectedRevision: 1, expectedOrderRevision: R.orderRevision, reason: 'Concurrent review' };
      const [w, i] = await race(A, [['withdraw', data, head[0]], ['issue', { invoiceId: R.inv, expectedRevision: 1 }, head[1]]]);
      assert.equal([w, i].filter((x) => x.status === 200).length, 1, JSON.stringify([w, i]));
      const d = docRow(db, R.inv);
      assert.deepEqual(w.status === 200 ? [d.status, d.revision, withdrawals(db, R.inv).length] : [d.status, d.revision, withdrawals(db, R.inv).length], w.status === 200 ? ['draft', 2, 1] : ['issued', 1, 0]);
      note('withdraw-vs-issue', w.status === 200 ? 'withdrawn' : 'issued'); }
    { const R = await approvedInvoice(A, 'Duplicate withdraw ' + round);
      const data = { invoiceId: R.inv, expectedRevision: 1, expectedOrderRevision: R.orderRevision, reason: 'Concurrent review' };
      const out = await race(A, [['withdraw', data, head[0]], ['withdraw', data, head[1]]]);
      assert.deepEqual(out.map((x) => x.status).sort(), [200, 409], JSON.stringify(out));
      assert.deepEqual([withdrawals(db, R.inv).length, docRow(db, R.inv).revision, linkRow(db, R.inv).invoice_revision], [1, 2, 2]);
      note('duplicate-withdraw', 'one'); }
    { const R = await approvedInvoice(A, 'Withdraw vs abandon ' + round);
      const [w, ab] = await race(A, [['withdraw', { invoiceId: R.inv, expectedRevision: 1, expectedOrderRevision: R.orderRevision, reason: 'Concurrent review' }, head[0]],
        ['abandon', { invoiceId: R.inv, expectedRevision: 2, expectedOrderRevision: R.orderRevision, reason: 'Concurrent abandonment' }, head[1]]]);
      assert.equal(w.status, 200, JSON.stringify([w, ab]));
      const d = docRow(db, R.inv), l = linkRow(db, R.inv);
      if (ab.status === 200) assert.deepEqual([d.status, d.revision, l.state, l.invoice_revision], ['cancelled', 3, 'cancelled', 3]);
      else { assert.equal(ab.status, 409); assert.deepEqual([d.status, d.revision, l.state, l.invoice_revision], ['draft', 2, 'linked', 2]); }
      note('withdraw-vs-abandon', ab.status === 200 ? 'withdrawn-then-abandoned' : 'abandon-refused-first'); }
    { const R = await approvedInvoice(A, 'Withdraw vs reapprove ' + round);
      const [w, ap] = await race(A, [['withdraw', { invoiceId: R.inv, expectedRevision: 1, expectedOrderRevision: R.orderRevision, reason: 'Concurrent review' }, head[0]],
        ['approve', { invoiceId: R.inv, expectedRevision: 2 }, head[1]]]);
      assert.equal(w.status, 200, JSON.stringify([w, ap]));
      const d = docRow(db, R.inv);
      assert.deepEqual([d.status, d.revision, linkRow(db, R.inv).invoice_revision], [ap.status === 200 ? 'approved' : 'draft', 2, 2]);
      note('withdraw-vs-reapprove', ap.status === 200 ? 'withdrawn-then-reapproved' : 'reapprove-refused-first'); }
    { const F = await b4(A, 'Abandon vs redraft ' + round);
      const dd = await f.draft(F.job, F.reconcile()); assert.equal(dd.status, 201);
      const [ab, nd] = await race(A, [['abandon', { invoiceId: dd.json.invoice_id, expectedRevision: 1, expectedOrderRevision: F.O.revision, reason: 'Concurrent abandonment' }, head[0]],
        ['draft', draftData(F, F.O.revision + 1), head[1]]]);
      assert.equal(ab.status, 200, JSON.stringify([ab, nd]));
      assert.ok([201, 409].includes(nd.status));
      assert.equal(db.prepare("SELECT COUNT(*) FROM c02_invoice_links WHERE order_id=? AND state='linked'").pluck().get(F.O.orderId), nd.status === 201 ? 1 : 0);
      note('abandon-vs-redraft', nd.status === 201 ? 'abandoned-then-redrafted' : 'redraft-refused-first'); }
  }
  t.diagnostic('race outcomes ' + JSON.stringify(tally));
});

// ---------------------------------------------------------------- E13 and E16
const localDay = (zone, ms = Date.now(), days = 0) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(ms + days * 86400000));
test('E13 and E16: an active owner confirms an IANA organisation time zone (audited, idempotent, aliases resolved, offsets and invalid names refused); non-owners cannot; nothing changes silently and the configured and owner-confirmed states stay distinct; quotation validity follows the confirmed local date across DST; booked, expired, withdrawn, superseded and accepted-but-unissued quotations get distinct safe guidance while a foreign quotation gets none; an already accepted quotation stays valid after its offer date; a reviewed-total mismatch has its own guidance', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c75-e13@c75.example.test', { stock: 20 });
  const B = await tenant(s, 'c75-e13-foreign@c75.example.test', { label: 'B', abn: '53004085616' });
  const admin = member(s.dbPath, A.o.org, 'admin', 'c75-e13-admin@c75.example.test');
  const settings = (actor = A.o) => A.call('GET', `${FIN}/settings`, undefined, actor);
  const confirm = (timezone, actor = A.o) => A.call('PUT', `${FIN}/settings`, { action: 'confirm_organisation_timezone', timezone }, actor);
  const confirmations = () => A.db.prepare("SELECT COUNT(*) FROM audit_logs WHERE action='finance.organisation_timezone_confirmed'").pluck().get();
  // Registration behaviour unchanged: Perth, configured but not confirmed; reading settings changes nothing.
  const g0 = await settings();
  assert.deepEqual([g0.json.organisation_timezone, g0.json.can_confirm_timezone], [{ configured: 'Australia/Perth', owner_confirmed: false }, true]);
  assert.equal((await settings(admin)).json.can_confirm_timezone, false);
  assert.deepEqual((await settings()).json.organisation_timezone, g0.json.organisation_timezone);
  assert.equal(confirmations(), 0);
  // Refusals.
  assert.equal((await confirm('Australia/Sydney', admin)).status, 403, 'admin cannot confirm');
  for (const bad of ['Mars/Phobos', 'UTC+10', '+10:00', 'GMT+10', 'Australia', '', 'Australia/Sydney; DROP', 'x'.repeat(101)]) {
    const r = await confirm(bad); assert.equal(r.status, 400, `${JSON.stringify(bad)}: ${r.status} ${r.text}`);
  }
  assert.equal((await A.call('PUT', `${FIN}/settings`, { action: 'confirm_organisation_timezone', timezone: 'Australia/Sydney', extra: 1 })).status, 400);
  const etc = await confirm('Etc/GMT-10');
  t.diagnostic('Etc/GMT-10 (a fixed offset without daylight saving): ' + etc.status + ' ' + etc.text.slice(0, 120));
  // Confirmation.
  const c1 = await confirm('Australia/Sydney');
  assert.equal(c1.status, 200, c1.text);
  assert.deepEqual(c1.json.organisation_timezone, { configured: 'Australia/Sydney', owner_confirmed: true });
  const n1 = confirmations();
  assert.equal((await confirm('Australia/Sydney')).status, 200);
  assert.equal(confirmations(), n1, 'confirming the same zone again writes nothing');
  const alias = await confirm('Australia/NSW');
  t.diagnostic('alias Australia/NSW confirmed as ' + JSON.stringify(alias.json?.organisation_timezone));
  assert.equal(alias.status, 200);
  assert.ok(alias.json.organisation_timezone.owner_confirmed);
  const ev = A.db.prepare("SELECT * FROM audit_logs WHERE action='finance.organisation_timezone_confirmed' ORDER BY rowid DESC LIMIT 1").get();
  assert.deepEqual([ev.user_id, ev.user_role, ev.entity_id], [A.o.uid, 'owner', A.o.org]);
  // Another organisation is untouched; a changed configured zone (fixture) is no longer reported as confirmed.
  assert.deepEqual((await settings(B.o)).json.organisation_timezone, { configured: 'Australia/Perth', owner_confirmed: false });
  A.db.prepare("UPDATE organisations SET timezone='Australia/Perth' WHERE id=?").run(A.o.org);
  assert.deepEqual((await settings()).json.organisation_timezone, { configured: 'Australia/Perth', owner_confirmed: false });
  // Local validity across DST (the function used by issue, acceptance, customer links and C02 drafting).
  const zone = (z, iso) => { A.db.prepare('UPDATE organisations SET timezone=? WHERE id=?').run(z, A.o.org); return quoteLocalDate(A.db, A.o.org, Date.parse(iso)); };
  assert.equal(zone('Australia/Sydney', '2026-04-04T12:59:59Z'), '2026-04-04', 'AEDT (+11) before the April change');
  assert.equal(zone('Australia/Sydney', '2026-04-04T13:00:00Z'), '2026-04-05', 'local midnight in AEDT');
  assert.equal(zone('Australia/Sydney', '2026-04-05T13:59:59Z'), '2026-04-05', 'AEST (+10) after the change');
  assert.equal(zone('Australia/Sydney', '2026-04-05T14:00:00Z'), '2026-04-06');
  assert.equal(zone('America/New_York', '2026-03-08T04:59:59Z'), '2026-03-07', 'EST before the March change');
  assert.equal(zone('America/New_York', '2026-03-09T03:59:59Z'), '2026-03-08', 'EDT after the change');
  assert.equal(zone('America/New_York', '2026-03-09T04:00:00Z'), '2026-03-09');
  // Route-level validity at a far-east zone confirmed by the owner: valid through its local day, refused after.
  assert.equal((await confirm('Pacific/Kiritimati')).status, 200);
  const lines = [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }];
  const qa = await A.issued('Valid to the local day', lines);
  A.db.prepare('UPDATE tenant_documents SET valid_until=? WHERE id=?').run(localDay('Pacific/Kiritimati'), qa.id); // fixture: passage of time
  assert.equal((await A.acceptHub(qa.id)).status, 200, 'valid on the local day');
  const qb = await A.issued('Expired by the local day', lines);
  A.db.prepare('UPDATE tenant_documents SET valid_until=? WHERE id=?').run(localDay('Pacific/Kiritimati', Date.now(), -1), qb.id);
  assert.notEqual((await A.acceptHub(qb.id)).status, 200, 'expired after the local day');
  // E16: distinct guidance.
  const draft = (q, revision = 1, T = A) => T.cmd({ action: 'draft', quoteId: q.id, quoteRevision: revision });
  const expect = async (label, r, reason, text) => {
    assert.deepEqual([r.status, r.json.code, r.json.reason], [409, 'C02_QUOTE_REVIEW_REQUIRED', reason], label + ': ' + r.text);
    assert.match(r.json.error, text, label);
    assert.doesNotMatch(r.text, /Synthetic Buyer B|53004085616/, label + ': no foreign data');
  };
  // A quotation that does not exist for this tenant is simply unavailable.
  const unknown = await A.cmd({ action: 'draft', quoteId: randomUUID(), quoteRevision: 1 });
  assert.deepEqual([unknown.status, unknown.json.code, unknown.json.reason], [404, 'C02_TARGET_UNAVAILABLE', undefined]);
  const booked = await A.accepted('Booked quotation', lines);
  assert.equal((await A.call('POST', `/api/saas/pipeline/quotes/${booked.id}/book`, { start_at: new Date(Date.now() + 86400000).toISOString(), revision: 1 })).status, 201);
  await expect('booked', await draft(booked), 'already_booked', /already booked\. Review the existing booking and its billing in Finance/);
  const expired = await A.issued('Expired quotation', lines);
  A.db.prepare('UPDATE tenant_documents SET valid_until=? WHERE id=?').run('2000-01-01', expired.id); // fixture: passage of time
  await expect('expired', await draft(expired), 'expired', /has expired\. Review its validity/);
  const withdrawn = await A.issued('Withdrawn quotation', lines);
  assert.equal((await A.call('POST', `${FIN}/documents/${withdrawn.id}/cancel`, { reason: 'Customer withdrew' })).status, 200);
  await expect('withdrawn', await draft(withdrawn), 'withdrawn', /no longer available\. Review its history before issuing a replacement/);
  const sup = await A.accepted('Superseded revision', lines);
  await expect('superseded', await draft(sup, 2), 'superseded', /latest quotation revision/);
  const legacy = await A.call('POST', `${FIN}/documents`, { kind: 'quote', title: 'Accepted without issue', customer_id: A.customer, lines });
  assert.equal((await A.call('POST', `${FIN}/documents/${legacy.json.document.id}/approve`, { revision: 1 })).status, 200);
  assert.equal((await A.acceptHub(legacy.json.document.id)).status, 200);
  await expect('accepted without issue', await draft({ id: legacy.json.document.id }), 'accepted_without_issue', /accepted without formal issuance\. To continue, create and issue a new quotation/);
  const foreign = await draft(sup, 1, B);
  assert.deepEqual([foreign.status, foreign.json.code, foreign.json.reason], [404, 'C02_TARGET_UNAVAILABLE', undefined], 'a foreign quotation reveals nothing');
  assert.doesNotMatch(foreign.text, /booked|expired|superseded|withdrawn|Synthetic Buyer A/);
  // A valid acceptance stays valid after the offer date elapses.
  const old = await A.accepted('Accepted before the offer date', lines);
  A.db.prepare('UPDATE tenant_documents SET valid_until=? WHERE id=?').run('2000-01-01', old.id); // fixture: passage of time
  const ok = await draft(old);
  assert.equal(ok.status, 201, ok.text);
  // Reviewed-total mismatch.
  const F = await b4(A, 'Reviewed total');
  const mism = await fin(A).draft(F.job, { ...F.reconcile(), reviewed_total_minor: 991 });
  assert.deepEqual([mism.status, mism.json.code, mism.json.reason], [409, 'C02_FINANCE_RECONCILIATION_REQUIRED', 'reviewed_total_mismatch']);
  assert.match(mism.json.error, /reviewed total differs from the calculated invoice total/);
  const alloc = await fin(A).draft(F.job, { ...F.reconcile(), allocations: [{ line_id: F.O.q.lines[0].id, discount_minor: 201 }] });
  assert.equal(alloc.json.reason, 'fixed_discount', 'allocation errors keep their own guidance');
});

// ---------------------------------------------------------------- E14 exact conversion (the shipped browser functions)
test('E14 exact conversion: the shipped exactScaled, decimal and displayLedger functions convert Latin, Arabic-Indic, Persian and Devanagari digits with the Arabic or Latin decimal separator exactly; grouping, signs, exponents and spaces inside numbers are refused; six-place quantities and currency precision are enforced (zero, two and three decimal currencies under the hundredths ledger); values beyond safe integers are refused; nothing is rounded', () => {
  const src = fs.readFileSync(path.join(ROOT, 'saas/workspace-finance-platform.js'), 'utf8');
  // The four helpers are one contiguous block ending before quoteOperations.
  const code = src.slice(src.indexOf('const exactScaled = '), src.indexOf('function quoteOperations('));
  assert.ok(code.includes('const displayLedger = ') && code.length < 3000, 'helper block located');
  const { exactScaled, decimal, displayLedger } = new Function(code + '\nreturn { exactScaled, decimal, currencyPlaces, displayLedger };')();
  const q = (x) => exactScaled(x, 6);
  for (const [input, atoms] of [['1', 1000000], ['1.5', 1500000], ['0.000001', 1], ['12.345678', 12345678], ['١٫٥', 1500000], ['١.٥', 1500000], ['۱٫۲۵', 1250000], ['१.७५', 1750000], ['٠٫٠٠٠٠٠١', 1], [' 2.25 ', 2250000], ['0', 0], ['007', 7000000]])
    assert.equal(q(input), atoms, JSON.stringify(input));
  for (const bad of ['1,5', '1,000', '1٬000', '1 000', '1.2345678', '-1', '+1', '1e3', '.5', '5.', '', '٫', '1.5.1', 'NaN', '١,٥', '9'.repeat(25), '9007199254.740992'])
    assert.equal(q(bad), null, JSON.stringify(bad));
  const aud = (x) => exactScaled(x, 2, 2), jpy = (x) => exactScaled(x, 2, 0), kwd = (x) => exactScaled(x, 2, 3);
  assert.deepEqual(['9.90', '9.9', '٩٫٩٠', '1', '0.01'].map(aud), [990, 990, 990, 100, 1]);
  assert.deepEqual(['1.005', '1.001', '1.000', '0.001'].map(aud), [null, null, null, null], 'AUD allows two places');
  assert.deepEqual(['12', '12.5', '12.0'].map(jpy), [1200, null, null], 'JPY allows whole units only');
  assert.deepEqual(['1.230', '1.23', '1.234', '1.2345'].map(kwd), [123, 123, null, null], 'KWD: third place only when zero (hundredths ledger)');
  assert.deepEqual([decimal(1500000, 6, true), decimal(1, 6, true), decimal(1000000, 6, true), decimal(990, 2), decimal(5, 2)], ['1.5', '0.000001', '1', '9.90', '0.05']);
  assert.deepEqual([displayLedger(990, 'AUD'), displayLedger(1200, 'JPY'), displayLedger(1250, 'JPY'), displayLedger(123, 'KWD')], ['9.90 AUD', '12 JPY', '12.50 JPY', '1.230 KWD']);
});
