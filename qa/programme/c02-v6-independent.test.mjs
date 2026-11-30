// Claude independent PRG-05C-C02 version 6 final reacceptance (Checkpoint 072). Tests run on the exact candidate.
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
test('C2 correction: authenticated linking of a finished original to an independently quoted, accepted and confirmed replacement enforces tenant, customer, distinct quotes, both revisions, eligible states, time order, frozen exact line ownership, compatible kind/unit/item/currency, quantity bounds, one replacement per original, no replacement-line reuse and immutability; it writes no stock, fulfilment, invoice or payment rows; two OS processes cannot both link; injected failure rolls back; replay, later lifecycle, chains and restore keep the relationship', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c72-c2@c72.example.test', { stock: 40 });
  const B = await tenant(s, 'c72-c2-foreign@c72.example.test', { label: 'B', abn: '53004085616' });
  const early = await confirmed(A, 'Confirmed before the original', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const O = await finished(A, 'Original order', [{ description: 'Copper fittings', quantity: 2, unit_price: 10, tax_code: 'GST' }, { description: 'Copper elbows', quantity: 1, unit_price: 10, tax_code: 'GST' }], [1, 0]);
  assert.equal(O.state, 'partially_fulfilled_remainder_cancelled');
  const R = await confirmed(A, 'Replacement order', [{ description: 'Copper fittings', quantity: 1.5, unit_price: 10, tax_code: 'GST' }, { description: 'Fitting labour', quantity: 1, unit_price: 50, tax_code: 'GST' }],
    (q) => [p(A, q, 0), service(A, q, 1)]);
  const Rx = await confirmed(A, 'Another replacement', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  // A replacement for another customer of the same tenant.
  const other = (await A.call('POST', '/api/saas/customers', { name: 'Other Customer' })).json.id;
  const oq = await A.issued('Other customer quote', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }], { customer_id: other });
  assert.equal((await A.acceptHub(oq.id)).status, 200);
  const od = await draftAndConfirm(A, oq, [p(A, oq)]);
  assert.equal(od.confirm.status, 200);
  const line = (q, i) => q.lines[i].id;
  const link = (over = {}, key) => A.cmd({ action: 'link_correction', orderId: O.orderId, replacementId: R.orderId, expectedRevision: O.revision, replacementRevision: R.revision,
    reason: 'Customer re-ordered after a supply error', mappings: [{ originalLineId: line(O.q, 0), replacementLineId: line(R.q, 0), atoms: kg(1) }], ...over }, A.o, key);
  const effects = rowCounts(A.db, EFFECT_TABLES);
  const refusals = [
    ['stale original revision', { expectedRevision: O.revision - 1 }, 'C02_ORDER_CHANGED'],
    ['stale replacement revision', { replacementRevision: R.revision + 1 }, 'C02_ORDER_CHANGED'],
    ['replacement for another customer', { replacementId: od.orderId, replacementRevision: od.confirm.json.revision, mappings: [{ originalLineId: line(O.q, 0), replacementLineId: line(oq, 0), atoms: kg(1) }] }],
    ['replacement confirmed before the original', { replacementId: early.orderId, replacementRevision: early.revision, mappings: [{ originalLineId: line(O.q, 0), replacementLineId: line(early.q, 0), atoms: kg(1) }] }],
    ['original still open', { orderId: R.orderId, expectedRevision: R.revision, replacementId: Rx.orderId, replacementRevision: Rx.revision, mappings: [{ originalLineId: line(R.q, 0), replacementLineId: line(Rx.q, 0), atoms: kg(1) }] }],
    ['kind mismatch', { mappings: [{ originalLineId: line(O.q, 0), replacementLineId: line(R.q, 1), atoms: kg(1) }] }],
    ['above the original cancelled quantity', { mappings: [{ originalLineId: line(O.q, 0), replacementLineId: line(R.q, 0), atoms: kg(1) + 1 }] }],
    ['replacement line reused', { mappings: [{ originalLineId: line(O.q, 0), replacementLineId: line(R.q, 0), atoms: kg(0.5) }, { originalLineId: line(O.q, 1), replacementLineId: line(R.q, 0), atoms: kg(0.5) }] }],
    ['replacement line from another order', { mappings: [{ originalLineId: line(O.q, 0), replacementLineId: line(Rx.q, 0), atoms: kg(1) }] }],
    ['original line from another order', { mappings: [{ originalLineId: line(Rx.q, 0), replacementLineId: line(R.q, 0), atoms: kg(1) }] }],
  ];
  for (const [name, over, code = 'C02_CORRECTION_REVIEW_REQUIRED'] of refusals) {
    const r = await link(over);
    assert.equal(r.status, 409, name + ': ' + r.text);
    assert.equal(r.json.code, code, name);
  }
  assert.equal((await link({ mappings: [] })).status, 400, 'at least one mapping');
  assert.equal((await link({ reason: ' ' })).status, 400, 'reason required');
  const foreign = await A.cmd({ action: 'link_correction', orderId: O.orderId, replacementId: R.orderId, expectedRevision: O.revision, replacementRevision: R.revision, reason: 'x', mappings: [{ originalLineId: line(O.q, 0), replacementLineId: line(R.q, 0), atoms: 1 }] }, B.o);
  assert.ok([403, 404].includes(foreign.status), 'foreign tenant');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_order_corrections').pluck().get(), 0);
  // Injected failure after the inserts (revision update) rolls everything back with no receipt.
  A.db.exec(`CREATE TRIGGER c72_inject AFTER UPDATE OF revision ON c02_orders WHEN NEW.id='${O.orderId}' BEGIN SELECT RAISE(ABORT,'c72 injected'); END`);
  const injectedKey = randomUUID();
  try {
    assert.equal((await link({}, injectedKey)).status, 500);
    assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_order_corrections').pluck().get(), 0);
    assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_order_correction_lines').pluck().get(), 0);
    assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_commands WHERE command_key=?').pluck().get(injectedKey), 0);
  } finally { A.db.exec('DROP TRIGGER c72_inject'); }
  // Success, then replay and immutable evidence.
  const before = { o: A.db.prepare('SELECT revision FROM c02_orders WHERE id=?').pluck().get(O.orderId), r: A.db.prepare('SELECT revision FROM c02_orders WHERE id=?').pluck().get(R.orderId) };
  const t0 = at();
  const ok = await link({}, injectedKey);
  assert.equal(ok.status, 201, ok.text);
  assert.deepEqual(strip2(ok.json), { order_id: O.orderId, replacement_order_id: R.orderId, revision: O.revision + 1, replacement_revision: R.revision + 1 });
  assert.deepEqual(rowCounts(A.db, EFFECT_TABLES), effects, 'linking writes no reservation, stock, fulfilment, invoice, payment, document or job row');
  const rec = A.db.prepare('SELECT * FROM c02_order_corrections WHERE original_order_id=?').get(O.orderId);
  assert.deepEqual([rec.replacement_order_id, rec.customer_id, rec.original_revision, rec.replacement_revision, rec.command_key, rec.recorded_by], [R.orderId, A.customer, O.revision, R.revision, injectedKey, A.o.uid]);
  assert.ok(rec.recorded_at >= t0 && rec.recorded_at <= at());
  assert.deepEqual(A.db.prepare('SELECT original_line_id,replacement_line_id,corrected_atoms FROM c02_order_correction_lines').all(), [{ original_line_id: line(O.q, 0), replacement_line_id: line(R.q, 0), corrected_atoms: kg(1) }]);
  assert.deepEqual([A.db.prepare('SELECT revision FROM c02_orders WHERE id=?').pluck().get(O.orderId), A.db.prepare('SELECT revision FROM c02_orders WHERE id=?').pluck().get(R.orderId)], [before.o + 1, before.r + 1]);
  assert.ok(A.db.prepare("SELECT 1 FROM audit_logs WHERE organisation_id=? AND entity_id=? AND metadata_json LIKE ?").get(A.o.org, O.orderId, `%${R.orderId}%`), 'audit');
  assert.deepEqual(strip2((await link({}, injectedKey)).json), strip2(ok.json), 'replay');
  assert.equal((await link({ expectedRevision: O.revision + 1, replacementRevision: R.revision + 1 })).json.code, 'C02_CORRECTION_REVIEW_REQUIRED', 'second link for the same original');
  assert.equal((await link({ orderId: O.orderId, replacementId: Rx.orderId, expectedRevision: O.revision + 1, replacementRevision: Rx.revision, mappings: [{ originalLineId: line(O.q, 1), replacementLineId: line(Rx.q, 0), atoms: kg(1) }] })).json.code, 'C02_CORRECTION_REVIEW_REQUIRED', 'one direct replacement per original');
  const views = [(await A.order(O.orderId)).json, (await A.order(R.orderId)).json];
  for (const v of views) assert.deepEqual(v.correction.map((c) => [c.original_order_id, c.replacement_order_id]), [[O.orderId, R.orderId]]);
  // Direct SQL cannot change the evidence, with or without writer pragmas.
  const refused = (sql) => assert.throws(() => A.db.prepare(sql).run(), /immutable|requires review|constraint/i, sql);
  for (const sql of ["UPDATE c02_order_corrections SET reason='rewritten'", 'DELETE FROM c02_order_corrections', "UPDATE c02_order_correction_lines SET corrected_atoms=1", 'DELETE FROM c02_order_correction_lines',
    'INSERT OR REPLACE INTO c02_order_corrections SELECT * FROM c02_order_corrections', 'INSERT OR REPLACE INTO c02_order_correction_lines SELECT * FROM c02_order_correction_lines',
    "INSERT INTO c02_order_correction_lines SELECT * FROM c02_order_correction_lines WHERE true ON CONFLICT DO UPDATE SET corrected_atoms=1"]) refused(sql);
  A.db.pragma('foreign_keys = OFF'); A.db.pragma('recursive_triggers = OFF');
  for (const sql of ["UPDATE c02_order_corrections SET reason='rewritten'", 'DELETE FROM c02_order_correction_lines', 'INSERT OR REPLACE INTO c02_order_corrections SELECT * FROM c02_order_corrections']) refused(sql);
  A.db.pragma('foreign_keys = ON'); A.db.pragma('recursive_triggers = ON');
  // Later lifecycle: the replacement delivers and finishes independently; the original and the link are unchanged.
  const snap = JSON.stringify([A.db.prepare('SELECT * FROM c02_order_corrections').all(), A.db.prepare('SELECT * FROM c02_order_correction_lines').all(), A.db.prepare('SELECT state,revision FROM c02_orders WHERE id=?').get(O.orderId)]);
  let rv = R.revision + 1;
  const bk = await A.call('POST', `/api/saas/pipeline/quotes/${R.q.id}/book`, { start_at: new Date(Date.now() + 86400000).toISOString(), revision: 1 });
  assert.equal(bk.status, 201, bk.text);
  const bd = await A.cmd({ action: 'bind_service', orderId: R.orderId, expectedRevision: rv, bookingId: bk.json.id }); assert.equal(bd.status, 200, bd.text); rv = bd.json.revision;
  const dv = await A.cmd({ action: 'fulfil_product', lineId: line(R.q, 0), expectedRevision: rv, quantity: '1' }); assert.equal(dv.status, 200, dv.text); rv = dv.json.revision;
  const cr = await A.cmd({ action: 'cancel_remainder', orderId: R.orderId, expectedRevision: rv }); assert.equal(cr.status, 200, cr.text); rv = cr.json.revision;
  assert.equal(JSON.stringify([A.db.prepare('SELECT * FROM c02_order_corrections').all(), A.db.prepare('SELECT * FROM c02_order_correction_lines').all(), A.db.prepare('SELECT state,revision FROM c02_orders WHERE id=?').get(O.orderId)]), snap);
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_fulfilments f JOIN c02_lines l ON l.id=f.line_id WHERE l.order_id=?').pluck().get(O.orderId), 1, 'no obligation moved to or from the original');
  // A chain: the finished replacement becomes the original of a later order (two OS processes race for it).
  const R2 = await confirmed(A, 'Chain replacement one', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const R3 = await confirmed(A, 'Chain replacement two', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const body = (rep) => ({ action: 'link_correction', orderId: R.orderId, replacementId: rep.orderId, expectedRevision: rv, replacementRevision: rep.revision, reason: 'Second correction', mappings: [{ originalLineId: line(R.q, 0), replacementLineId: line(rep.q, 0), atoms: kg(0.5) }] });
  const race = await Promise.all([child(s, OPS, A.o.cookie, body(R2), randomUUID()), child(s, OPS, A.o.cookie, body(R3), randomUUID())]);
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409], 'independent OS processes: exactly one link');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_order_corrections WHERE original_order_id=?').pluck().get(R.orderId), 1);
  // Restore keeps the chain and its receipts; the startup fence still refuses.
  A.db.pragma('wal_checkpoint(TRUNCATE)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c72-c2-'));
  const target = await litestreamCopy(s.dbPath, dir);
  const Rdb = open(target);
  try {
    assert.equal(verifyC02Schema(Rdb), 6);
    assert.deepEqual(Rdb.pragma('foreign_key_check'), []);
    assert.deepEqual(Rdb.prepare('SELECT * FROM c02_order_corrections ORDER BY recorded_at').all(), A.db.prepare('SELECT * FROM c02_order_corrections ORDER BY recorded_at').all());
    assert.equal(JSON.parse(Rdb.prepare("SELECT result_json FROM c02_commands WHERE kind='link_correction' AND command_key=?").pluck().get(injectedKey)).replacement_order_id, R.orderId);
    assert.throws(() => validateC02Startup(Rdb), /completed writer cutover/);
  } finally { Rdb.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- C3 fixed discount
test('C3 fixed discount: only explicit owner allocations in integer minor units; full original discount for fully delivered lines; no proration; refusals for missing, zero, duplicate, unrelated, above-frozen and above-eligible allocations, an incorrect reviewed total and changed tax settings; totals equal the existing Finance calculation for the same lines; draft, mappings, allocation, receipt and audit are atomic; two OS processes cannot both draft; abandonment releases only unissued capacity; approval and issue recheck evidence', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c72-c3@c72.example.test', { stock: 20 });
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  const lines = [
    { description: 'Fittings with discount', quantity: 2, unit_price: 10, discount: 4, tax_code: 'GST' },
    { description: 'Valves with discount', quantity: 1.5, unit_price: 2, discount: 2.5, tax_code: 'GST' },
    { description: 'Plain fittings', quantity: 1, unit_price: 5, tax_code: 'GST' },
  ];
  const q = await A.accepted('Discounted order', lines);
  const c = await draftAndConfirm(A, q, lines.map((_, i) => p(A, q, i)));
  assert.equal(c.confirm.status, 200, c.confirm.text);
  let rev = c.confirm.json.revision;
  for (const [i, qty] of [[0, '2'], [1, '0.3'], [2, '1']]) {
    const d = await A.cmd({ action: 'fulfil_product', lineId: q.lines[i].id, expectedRevision: rev, quantity: qty }); assert.equal(d.status, 200, d.text); rev = d.json.revision;
  }
  const x = await A.cmd({ action: 'cancel_remainder', orderId: c.orderId, expectedRevision: rev }); assert.equal(x.status, 200, x.text); rev = x.json.revision;
  const job = c.confirm.json.work_order_id;
  const L = q.lines.map((l) => l.id);
  // The existing Finance calculation for exactly the delivered lines and the chosen allocation (0.40 of 2.50 on 0.3 of 1.5 valves).
  const legacy = await A.call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Calculation reference', customer_id: A.customer, lines: [
    { description: 'Fittings with discount', quantity: 2, unit_price: 10, discount: 4, tax_code: 'GST' }, { description: 'Valves with discount', quantity: 0.3, unit_price: 2, discount: 0.4, tax_code: 'GST' }, { description: 'Plain fittings', quantity: 1, unit_price: 5, tax_code: 'GST' }] });
  assert.equal(legacy.status, 201, legacy.text);
  const ref = legacy.json.document, refLines = A.db.prepare('SELECT quantity,unit_cents,discount_cents,ex_cents,gst_cents,inc_cents FROM fin_lines WHERE document_id=? ORDER BY position').all(ref.id);
  const total = A.db.prepare('SELECT amount_cents+gst_cents FROM tenant_documents WHERE id=?').pluck().get(ref.id);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${ref.id}/cancel`, { reason: 'Calculation reference only' })).status, 200);
  const draft = (allocations, reviewed = total, extra = {}, k = key()) => A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { action: 'reconcile_invoice', revision: rev, reason: 'Delivered quantities reviewed with the customer', reviewed_total_minor: reviewed, allocations, ...extra }, A.o, k);
  const ok = [{ line_id: L[0], discount_minor: 400 }, { line_id: L[1], discount_minor: 40 }];
  assert.equal((await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: rev }, A.o, key())).json.reason, 'fixed_discount', 'no automatic discount or proration');
  const cases = [
    ['missing allocation for a discounted line', [ok[0]]],
    ['fully delivered line below its full discount', [{ line_id: L[0], discount_minor: 399 }, ok[1]]],
    ['above the frozen discount', [ok[0], { line_id: L[1], discount_minor: 251 }]],
    ['above the eligible delivered amount', [ok[0], { line_id: L[1], discount_minor: 61 }]],
    ['allocation on a line without discount', [...ok, { line_id: L[2], discount_minor: 1 }]],
    ['duplicate line allocation', [ok[0], ok[1], { line_id: L[1], discount_minor: 1 }]],
    ['unknown line', [ok[0], { line_id: randomUUID(), discount_minor: 40 }]],
  ];
  for (const [name, allocations] of cases) {
    const r = await draft(allocations);
    assert.equal(r.status, 409, name + ': ' + r.text);
    assert.equal(r.json.reason, 'fixed_discount', name);
    assert.match(r.json.error, /discount/);
  }
  assert.equal((await draft([ok[0], { line_id: L[1], discount_minor: 0 }])).status, 400, 'zero allocation');
  assert.equal((await draft([ok[0], { line_id: L[1], discount_minor: 40.5 }])).status, 400, 'non-integer allocation');
  assert.equal((await draft(ok, total + 1)).status, 409, 'incorrect reviewed total');
  assert.equal((await draft(ok, total, { allocations: ok.map((a) => ({ ...a, kind: 'previous_billing' })) })).status, 400, 'no other allocation kind can be requested');
  const admin = member(s.dbPath, A.o.org, 'admin', 'c72-c3-admin@c72.example.test');
  assert.equal((await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { action: 'reconcile_invoice', revision: rev, reason: 'x', reviewed_total_minor: total, allocations: ok }, admin, key())).status, 403, 'owner only');
  // Changed tax settings are refused, then restored.
  const settings = { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 };
  assert.equal((await A.call('PUT', '/api/saas/finance/settings', { ...settings, prices_include_gst: true })).status, 200);
  // The quotation's frozen price-inclusion basis governs the invoice, not the current setting (accepted behaviour).
  const incl = await draft(ok);
  assert.equal(incl.status, 201, incl.text);
  assert.equal(A.db.prepare('SELECT prices_include_gst FROM tenant_documents WHERE id=?').pluck().get(incl.json.invoice_id), 0);
  const inclRev = A.db.prepare('SELECT revision FROM tenant_documents WHERE id=?').pluck().get(incl.json.invoice_id);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${incl.json.invoice_id}/cancel`, { action: 'abandon_draft', revision: inclRev, order_revision: rev, reason: 'Inclusion basis check only' }, A.o, key())).status, 200);
  rev = A.db.prepare('SELECT revision FROM c02_orders WHERE id=?').pluck().get(c.orderId);
  assert.equal((await A.call('PUT', '/api/saas/finance/settings', settings)).status, 200);
  // A changed GST registration is refused.
  assert.equal((await A.call('PUT', '/api/saas/finance/settings', { ...settings, gst_registered: false })).status, 200);
  const unreg = await draft(ok);
  assert.equal(unreg.status, 409, 'changed GST registration: ' + unreg.text);
  assert.equal((await A.call('PUT', '/api/saas/finance/settings', settings)).status, 200);
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM c02_invoice_links WHERE state='linked'").pluck().get(), 0);
  // Injected failure on the allocation insert: nothing is written and no receipt is stored.
  A.db.exec("CREATE TRIGGER c72_alloc BEFORE INSERT ON c02_reconciliation_allocations WHEN NEW.ordinal=2 BEGIN SELECT RAISE(FAIL,'c72 injected'); END");
  const ik = key();
  try {
    assert.ok([409, 500].includes((await draft(ok, total, {}, ik)).status));
    assert.deepEqual(rowCounts(A.db, ['c02_invoice_links', 'c02_invoice_lines', 'c02_reconciliations', 'c02_reconciliation_allocations']), { c02_invoice_links: 1, c02_invoice_lines: 3, c02_reconciliations: 1, c02_reconciliation_allocations: 2 });
    assert.equal(A.db.prepare("SELECT COUNT(*) FROM tenant_documents WHERE kind='invoice' AND work_order_id=? AND status<>'cancelled'").pluck().get(job), 0);
    assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_commands WHERE command_key=?').pluck().get(ik['Idempotency-Key']), 0);
  } finally { A.db.exec('DROP TRIGGER c72_alloc'); }
  // Two OS processes draft concurrently: one draft.
  const body = { action: 'reconcile_invoice', revision: rev, reason: 'Delivered quantities reviewed', reviewed_total_minor: total, allocations: ok };
  const race = await Promise.all([child(s, `/api/saas/finance/jobs/${job}/draft-invoice`, A.o.cookie, body, randomUUID()), child(s, `/api/saas/finance/jobs/${job}/draft-invoice`, A.o.cookie, body, randomUUID())]);
  assert.deepEqual(race.map((r) => r.status).sort(), [201, 409]);
  const first = race.find((r) => r.status === 201).body.invoice_id;
  const invLines = (id) => A.db.prepare('SELECT quantity,unit_cents,discount_cents,ex_cents,gst_cents,inc_cents FROM fin_lines WHERE document_id=? ORDER BY position').all(id);
  assert.deepEqual(invLines(first), refLines, 'lines equal the existing Finance calculation');
  const docOf = (id) => A.db.prepare('SELECT status,revision,amount_cents,gst_cents,amount_cents+gst_cents AS total_cents,approved_revision,issued_at FROM tenant_documents WHERE id=?').get(id);
  assert.equal(docOf(first).total_cents, total);
  assert.deepEqual(A.db.prepare("SELECT a.source_line_id,a.kind,a.discount_minor,a.prior_invoice_id,a.allocated_atoms FROM c02_reconciliation_allocations a JOIN c02_reconciliations r ON r.id=a.reconciliation_id WHERE r.resolved_invoice_id=? ORDER BY a.ordinal").all(first), [
    { source_line_id: L[0], kind: 'fixed_discount', discount_minor: 400, prior_invoice_id: null, allocated_atoms: null }, { source_line_id: L[1], kind: 'fixed_discount', discount_minor: 40, prior_invoice_id: null, allocated_atoms: null }]);
  assert.deepEqual(A.db.prepare('SELECT billed_atoms FROM c02_invoice_lines WHERE invoice_id=? ORDER BY rowid').pluck().all(first), [2000000, 300000, 1000000]);
  // Abandon releases the unissued capacity; a different explicit allocation then drafts.
  const orderRev = () => A.db.prepare('SELECT revision FROM c02_orders WHERE id=?').pluck().get(c.orderId);
  const ab = await A.call('POST', `/api/saas/finance/documents/${first}/cancel`, { action: 'abandon_draft', revision: docOf(first).revision, order_revision: orderRev(), reason: 'Customer asked for a smaller allocation' }, A.o, key());
  assert.equal(ab.status, 200, ab.text);
  rev = orderRev();
  const second = await draft([ok[0], { line_id: L[1], discount_minor: 50 }], total - 11); // 0.3 x 2.00 - 0.50 = 0.10 + 0.01 GST
  assert.equal(second.status, 201, second.text);
  const inv = second.json.invoice_id;
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_reconciliations').pluck().get(), 3, 'abandoned reconciliations stay as history');
  // Approval and issue recheck evidence: a changed GST registration refuses approval; restoring it allows approval and issue.
  assert.equal((await A.call('PUT', '/api/saas/finance/settings', { ...settings, gst_registered: false })).status, 200);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${inv}/approve`, { revision: docOf(inv).revision }, A.o, key())).status, 409);
  assert.equal((await A.call('PUT', '/api/saas/finance/settings', settings)).status, 200);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${inv}/approve`, { revision: docOf(inv).revision }, A.o, key())).status, 200);
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM c02_reconciliation_allocations").pluck().get(), 6);
  const issued = await A.call('POST', `/api/saas/finance/documents/${inv}/issue`, { revision: docOf(inv).revision }, A.o, key());
  assert.equal(issued.status, 200, issued.text);
  assert.equal(docOf(inv).status, 'issued');
  // Issued capacity is never released: abandonment and a further draft are refused; the cap counts it.
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${inv}/cancel`, { action: 'abandon_draft', revision: docOf(inv).revision, order_revision: orderRev(), reason: 'Try to abandon an issued invoice' }, A.o, key())).status, 409);
  assert.equal((await draft(ok, total)).json.reason, 'existing_consolidated_invoice');
  assert.equal(A.db.prepare(`SELECT SUM(a.discount_minor) FROM c02_reconciliation_allocations a JOIN c02_reconciliations r ON r.id=a.reconciliation_id
    JOIN c02_invoice_links k ON k.invoice_id=r.resolved_invoice_id AND k.state='linked' WHERE a.source_line_id=?`).pluck().get(L[1]), 50);
  assert.throws(() => A.db.prepare("INSERT INTO c02_reconciliation_allocations (organisation_id,reconciliation_id,order_id,ordinal,source_line_id,kind,discount_minor) SELECT organisation_id,reconciliation_id,order_id,99,source_line_id,kind,1 FROM c02_reconciliation_allocations WHERE source_line_id=? LIMIT 1").run(L[1]), /current draft|requires review/, 'no allocation after issue');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM communication_deliveries').pluck().get(), 0, 'no dispatch');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM organisation_finance_entries WHERE organisation_id=?').pluck().get(A.o.org), 0, 'no expense or tax entries');
});

// ---------------------------------------------------------------- previous billing and payments
test('Previous-billing and payment boundary: no runtime path writes previous-billing allocations; the schema has no payment identity; an unrelated same-customer invoice does not block or reduce an order; a deposit or invoice tied to the quote or job is refused with guidance; correction links do not transfer billed obligations; requests cannot name prior invoices or payments', { timeout: 300000 }, async (t) => {
  // Static: the only previous_billing text in runtime is the schema itself.
  const runtime = [...fs.readdirSync(path.join(ROOT, 'src'), { recursive: true })].filter((f) => /\.(js|mjs)$/.test(f))
    .filter((f) => fs.readFileSync(path.join(ROOT, 'src', f), 'utf8').includes('previous_billing'));
  assert.deepEqual(runtime, [], 'no JavaScript runtime file mentions previous_billing');
  assert.doesNotMatch(fs.readFileSync(path.join(ROOT, 'saas/workspace-finance-platform.js'), 'utf8'), /previous_billing|prior_invoice/);
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c72-pb@c72.example.test', { stock: 10 });
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM pragma_table_info('c02_reconciliation_allocations') WHERE name LIKE '%payment%'").pluck().get(), 0, 'no prior_payment_id');
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM sqlite_schema WHERE name='c02_fin_payment_tenant_key' OR (tbl_name='job_payments' AND name GLOB 'c02_*')").pluck().get(), 0, 'no payment identity index');
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  // An unrelated issued invoice for the same customer.
  const wo = await A.call('POST', '/api/saas/work-orders', { title: 'Unrelated earlier job', start_at: new Date(Date.now() - 86400000).toISOString(), required_workers: 1, required_level: 1, customer_id: A.customer });
  assert.ok(wo.status < 300, wo.text);
  const unrelated = await A.call('POST', '/api/saas/finance/documents', { kind: 'invoice', title: 'Unrelated earlier sale', customer_id: A.customer, work_order_id: wo.json.id ?? wo.json.work_order?.id, lines: [{ description: 'Other goods', quantity: 1, unit_price: 30, tax_code: 'GST' }] });
  assert.equal(unrelated.status, 201, unrelated.text);
  const uid = unrelated.json.document.id;
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${uid}/approve`, { revision: 1 })).status, 200);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${uid}/issue`, {})).status, 200);
  const O = await finished(A, 'Order after unrelated sale', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }], [1]);
  const job = A.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(O.orderId);
  const d = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: O.revision }, A.o, key());
  assert.equal(d.status, 201, 'an unrelated same-customer invoice does not block');
  assert.equal(A.db.prepare('SELECT amount_cents+gst_cents FROM tenant_documents WHERE id=?').pluck().get(d.json.invoice_id), 1100, 'and does not reduce the order');
  // Requests cannot carry prior invoice, payment or previous-billing fields.
  const extra = [{ prior_invoice_id: uid }, { prior_payment_id: randomUUID() }, { kind: 'previous_billing' }, { allocated_atoms: 1 }];
  for (const e of extra) {
    const r = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { action: 'reconcile_invoice', revision: O.revision, reason: 'x', reviewed_total_minor: 1, allocations: [{ line_id: O.q.lines[0].id, discount_minor: 1, ...e }] }, A.o, key());
    assert.equal(r.status, 400, JSON.stringify(e));
  }
  // A deposit raised from the accepted quote before ordering is refused at billing with guidance.
  const q2 = await A.accepted('Deposit first', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const dep = await A.call('POST', `/api/saas/finance/documents/${q2.id}/convert`, { to: 'deposit' });
  if (dep.status === 201) {
    const c2 = await draftAndConfirm(A, q2, [p(A, q2)]);
    assert.equal(c2.confirm.status, 200, c2.confirm.text);
    const f2 = await A.cmd({ action: 'fulfil_product', lineId: q2.lines[0].id, expectedRevision: c2.confirm.json.revision, quantity: '1' });
    const r = await A.call('POST', `/api/saas/finance/jobs/${c2.confirm.json.work_order_id}/draft-invoice`, { revision: f2.json.revision }, A.o, key());
    assert.equal(r.status, 409);
    assert.equal(r.json.reason, 'existing_deposit');
    assert.match(r.json.error, /deposit and its payment allocation/);
  } else t.diagnostic('deposit conversion from an accepted issued quote refused: ' + dep.status + ' ' + dep.text.slice(0, 160));
  // A correction link does not move billed obligations: the replacement bills only its own deliveries.
  const R = await confirmed(A, 'Replacement after billing', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const orig = await finished(A, 'Original to correct', [{ description: 'Copper fittings', quantity: 2, unit_price: 10, tax_code: 'GST' }], [1]);
  const R2 = await confirmed(A, 'Replacement order', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const l = await A.cmd({ action: 'link_correction', orderId: orig.orderId, replacementId: R2.orderId, expectedRevision: orig.revision, replacementRevision: R2.revision, reason: 'Re-supply', mappings: [{ originalLineId: orig.q.lines[0].id, replacementLineId: R2.q.lines[0].id, atoms: kg(1) }] });
  assert.equal(l.status, 201, l.text);
  const fr = await A.cmd({ action: 'fulfil_product', lineId: R2.q.lines[0].id, expectedRevision: l.json.replacement_revision, quantity: '1' });
  assert.equal(fr.status, 200, fr.text);
  const jr = A.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(R2.orderId);
  const dr = await A.call('POST', `/api/saas/finance/jobs/${jr}/draft-invoice`, { revision: fr.json.revision }, A.o, key());
  assert.equal(dr.status, 201, dr.text);
  assert.deepEqual(A.db.prepare('SELECT quantity,ex_cents FROM fin_lines WHERE document_id=?').all(dr.json.invoice_id), [{ quantity: 1, ex_cents: 1000 }]);
  assert.equal(R.orderId.length > 0, true);
});

// ---------------------------------------------------------------- C5 abandonment and the approved-but-unissued lifecycle
test('C5 abandonment: owner-only abandonment of the current unapproved, unissued consolidated draft checks both revisions, the reciprocal link, the work order and dependent payments; it records reason, actor and time, advances revisions, keeps lines and mappings immutable and allows a replacement draft; two OS processes racing abandon and approve commit one compatible outcome; replay and restore hold; legacy cancellation stays refused; an approved but unissued invoice has no withdrawal path', { timeout: 600000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c72-c5@c72.example.test', { stock: 40 });
  const B = await tenant(s, 'c72-c5-foreign@c72.example.test', { label: 'B', abn: '53004085616' });
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  const docOf = (id) => A.db.prepare('SELECT status,revision,approved_revision,issued_at,reason FROM tenant_documents WHERE id=?').get(id);
  const ordRev = (id) => A.db.prepare('SELECT revision FROM c02_orders WHERE id=?').pluck().get(id);
  const O = await finished(A, 'Abandonment order', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }], [1]);
  const job = A.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(O.orderId);
  const d1 = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: O.revision }, A.o, key());
  assert.equal(d1.status, 201, d1.text);
  const inv = d1.json.invoice_id;
  const linesBefore = JSON.stringify([A.db.prepare('SELECT * FROM fin_lines WHERE document_id=? ORDER BY position').all(inv), A.db.prepare('SELECT * FROM c02_invoice_lines WHERE invoice_id=?').all(inv)]);
  const abandon = (over = {}, actor = A.o, k = key()) => A.call('POST', `/api/saas/finance/documents/${inv}/cancel`, { action: 'abandon_draft', revision: docOf(inv).revision, order_revision: ordRev(O.orderId), reason: 'Customer requested a corrected invoice', ...over }, actor, k);
  // Legacy direct cancellation of a consolidated document stays refused.
  const legacyCancel = await A.call('POST', `/api/saas/finance/documents/${inv}/cancel`, { reason: 'Legacy cancel attempt' });
  assert.equal(legacyCancel.status, 409);
  assert.match(legacyCancel.text, /consolidated billing/);
  // Refusals.
  assert.equal((await abandon({ revision: docOf(inv).revision + 1 })).json.code, 'C02_DRAFT_ABANDONMENT_REVIEW', 'stale invoice revision');
  assert.equal((await abandon({ order_revision: ordRev(O.orderId) - 1 })).json.code, 'C02_DRAFT_ABANDONMENT_REVIEW', 'stale order revision');
  assert.equal((await abandon({ reason: 'x' })).status, 400, 'reason required');
  const admin = member(s.dbPath, A.o.org, 'admin', 'c72-c5-admin@c72.example.test');
  assert.notEqual((await abandon({}, admin)).status, 200, 'owner only');
  assert.ok([403, 404].includes((await B.call('POST', `/api/saas/finance/documents/${inv}/cancel`, { action: 'abandon_draft', revision: 1, order_revision: 1, reason: 'Foreign attempt' }, B.o, key())).status), 'foreign tenant');
  // A recorded job payment is a dependent financial record (database fixture standing in for a manual receipt).
  A.db.prepare("INSERT INTO job_payments(id,organisation_id,work_order_id,provider,status,amount_cents,created_at,updated_at) VALUES(?,?,?,'manual','paid',100,?,?)").run(randomUUID(), A.o.org, job, at(), at());
  assert.equal((await abandon()).json.code, 'C02_DRAFT_ABANDONMENT_REVIEW', 'payment dependency');
  A.db.prepare('DELETE FROM job_payments WHERE work_order_id=?').run(job);
  assert.equal(docOf(inv).status, 'draft');
  // Success.
  const k = key(), r0 = { inv: docOf(inv).revision, ord: ordRev(O.orderId) }, t0 = at();
  const ok = await abandon({}, A.o, k);
  assert.equal(ok.status, 200, ok.text);
  assert.deepEqual(strip2(ok.json), { invoice_id: inv, status: 'cancelled', revision: r0.inv + 1, order_revision: r0.ord + 1 });
  assert.deepEqual([docOf(inv).status, docOf(inv).revision, docOf(inv).issued_at, docOf(inv).reason], ['cancelled', r0.inv + 1, null, 'Customer requested a corrected invoice']);
  assert.deepEqual(A.db.prepare('SELECT state,invoice_revision FROM c02_invoice_links WHERE invoice_id=?').get(inv), { state: 'cancelled', invoice_revision: r0.inv + 1 });
  assert.equal(ordRev(O.orderId), r0.ord + 1);
  assert.equal(JSON.stringify([A.db.prepare('SELECT * FROM fin_lines WHERE document_id=? ORDER BY position').all(inv), A.db.prepare('SELECT * FROM c02_invoice_lines WHERE invoice_id=?').all(inv)]), linesBefore, 'lines and mappings unchanged');
  const audit = A.db.prepare("SELECT metadata_json FROM audit_logs WHERE organisation_id=? AND entity_id=? ORDER BY rowid DESC LIMIT 1").pluck().get(A.o.org, inv);
  assert.match(audit, new RegExp(A.o.uid)); const abandonedAt = JSON.parse(audit).abandoned_at ?? JSON.parse(audit).details?.abandoned_at;
  assert.ok(!abandonedAt || (abandonedAt >= t0 && abandonedAt <= at()));
  assert.ok(A.db.prepare("SELECT 1 FROM c02_commands WHERE kind='abandon_draft' AND command_key=?").get(k['Idempotency-Key']), 'durable receipt');
  assert.deepEqual(strip2((await A.call('POST', `/api/saas/finance/documents/${inv}/cancel`, { action: 'abandon_draft', revision: r0.inv, order_revision: r0.ord, reason: 'Customer requested a corrected invoice' }, A.o, k)).json), strip2(ok.json), 'replay');
  for (const sql of ["UPDATE c02_invoice_links SET state='linked' WHERE invoice_id=?", 'DELETE FROM c02_invoice_links WHERE invoice_id=?', 'UPDATE c02_invoice_lines SET billed_atoms=1 WHERE invoice_id=?', 'DELETE FROM c02_invoice_lines WHERE invoice_id=?']) {
    assert.throws(() => A.db.prepare(sql).run(inv), /cannot be changed|immutable|constraint/i, sql);
  }
  // A replacement draft.
  const d2 = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: ordRev(O.orderId) }, A.o, key());
  assert.equal(d2.status, 201, d2.text);
  const inv2 = d2.json.invoice_id;
  // Two OS processes race abandon and approve on the replacement draft: one compatible outcome.
  const race = await Promise.all([
    child(s, `/api/saas/finance/documents/${inv2}/cancel`, A.o.cookie, { action: 'abandon_draft', revision: docOf(inv2).revision, order_revision: ordRev(O.orderId), reason: 'Race abandon' }, randomUUID()),
    child(s, `/api/saas/finance/documents/${inv2}/approve`, A.o.cookie, { revision: docOf(inv2).revision }, randomUUID()),
  ]);
  const st = docOf(inv2), wins = race.filter((r) => r.status === 200).length;
  assert.equal(wins, 1, JSON.stringify(race.map((r) => r.status)));
  assert.ok((st.status === 'cancelled' && st.approved_revision === null) || (st.status === 'approved' && A.db.prepare('SELECT state FROM c02_invoice_links WHERE invoice_id=?').pluck().get(inv2) === 'linked'), JSON.stringify(st));
  t.diagnostic('abandon/approve race winner: ' + st.status);
  if (st.status === 'cancelled') {
    const d3 = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: ordRev(O.orderId) }, A.o, key());
    assert.equal(d3.status, 201);
    assert.equal((await A.call('POST', `/api/saas/finance/documents/${d3.json.invoice_id}/approve`, { revision: 1 }, A.o, key())).status, 200);
  }
  const approvedId = st.status === 'approved' ? inv2 : A.db.prepare("SELECT invoice_id FROM c02_invoice_links WHERE order_id=? AND state='linked'").pluck().get(O.orderId);
  // Approved but unissued: no withdrawal, no abandonment and no legacy cancellation.
  const ap = docOf(approvedId);
  assert.equal(ap.status, 'approved');
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${approvedId}/cancel`, { action: 'abandon_draft', revision: ap.revision, order_revision: ordRev(O.orderId), reason: 'Withdraw the approval' }, A.o, key())).json.code, 'C02_DRAFT_ABANDONMENT_REVIEW');
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${approvedId}/cancel`, { reason: 'Withdraw the approval' })).status, 409);
  assert.equal((await A.call('PUT', `/api/saas/finance/documents/${approvedId}`, { title: 'Return to draft' })).status, 409, 'no edit back to draft');
  // A reversible blocker: a changed GST registration stops issue until restored.
  const settings = { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 };
  assert.equal((await A.call('PUT', '/api/saas/finance/settings', { ...settings, gst_registered: false })).status, 200);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${approvedId}/issue`, { revision: ap.revision }, A.o, key())).status, 409);
  assert.equal((await A.call('PUT', '/api/saas/finance/settings', settings)).status, 200);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${approvedId}/issue`, { revision: ap.revision }, A.o, key())).status, 200, 'reversible after restoring the setting');
  // An irreversible blocker: a reconciled (fixed-discount) invoice approved, then a correction link advances the original order revision.
  const D = await finished(A, 'Discounted original', [{ description: 'Copper fittings', quantity: 2, unit_price: 10, discount: 2, tax_code: 'GST' }], [1]);
  const djob = A.db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(D.orderId);
  const rd = await A.call('POST', `/api/saas/finance/jobs/${djob}/draft-invoice`, { action: 'reconcile_invoice', revision: D.revision, reason: 'Half delivered; half of the discount', reviewed_total_minor: 990, allocations: [{ line_id: D.q.lines[0].id, discount_minor: 100 }] }, A.o, key());
  assert.equal(rd.status, 201, rd.text);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${rd.json.invoice_id}/approve`, { revision: 1 }, A.o, key())).status, 200);
  const R = await confirmed(A, 'Replacement for the cancelled half', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const linked = await A.cmd({ action: 'link_correction', orderId: D.orderId, replacementId: R.orderId, expectedRevision: ordRev(D.orderId), replacementRevision: R.revision, reason: 'Re-supply the cancelled half', mappings: [{ originalLineId: D.q.lines[0].id, replacementLineId: R.q.lines[0].id, atoms: kg(1) }] });
  assert.equal(linked.status, 201, 'correction linking is allowed while the original has an approved, unissued reconciled invoice: ' + linked.text);
  const stuck = docOf(rd.json.invoice_id);
  const issue = await A.call('POST', `/api/saas/finance/documents/${rd.json.invoice_id}/issue`, { revision: stuck.revision }, A.o, key());
  const abandonStuck = await A.call('POST', `/api/saas/finance/documents/${rd.json.invoice_id}/cancel`, { action: 'abandon_draft', revision: stuck.revision, order_revision: ordRev(D.orderId), reason: 'Recover the stuck invoice' }, A.o, key());
  const redraft = await A.call('POST', `/api/saas/finance/jobs/${djob}/draft-invoice`, { action: 'reconcile_invoice', revision: ordRev(D.orderId), reason: 'Retry', reviewed_total_minor: 990, allocations: [{ line_id: D.q.lines[0].id, discount_minor: 100 }] }, A.o, key());
  t.diagnostic(`dead end: issue ${issue.status} ${issue.json?.code}; abandon ${abandonStuck.status} ${abandonStuck.json?.code}; new draft ${redraft.status} ${redraft.json?.reason}`);
  assert.equal(issue.status, 409, 'the approved reconciled invoice can no longer be issued');
  assert.equal(abandonStuck.json.code, 'C02_DRAFT_ABANDONMENT_REVIEW', 'and cannot be abandoned');
  assert.equal(redraft.json.reason, 'existing_consolidated_invoice', 'and blocks any new draft: the delivered half cannot be billed (finding B4)');
  // Restore keeps abandonment history and replay.
  A.db.pragma('wal_checkpoint(TRUNCATE)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c72-c5-'));
  const target = await litestreamCopy(s.dbPath, dir);
  const Rdb = open(target);
  try {
    assert.equal(verifyC02Schema(Rdb), 6);
    assert.deepEqual(Rdb.prepare('SELECT state,invoice_revision FROM c02_invoice_links WHERE invoice_id=?').get(inv), { state: 'cancelled', invoice_revision: r0.inv + 1 });
    assert.deepEqual(JSON.parse(Rdb.prepare("SELECT result_json FROM c02_commands WHERE kind='abandon_draft' AND command_key=?").pluck().get(k['Idempotency-Key'])), strip2(ok.json));
    assert.throws(() => validateC02Startup(Rdb), /completed writer cutover/);
  } finally { Rdb.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- version 6 migration of a genuine version 5 database
async function fromTree(env, rel) { const tree = process.env[env]; assert.ok(tree && fs.existsSync(path.join(tree, rel)), env + ' is required'); return import(pathToFileURL(path.join(tree, rel)).href); }
test('Version 6 migration: a genuine version 5 database built through the pinned CP069 server (with v4-authored remedy text, the v5 migration snapshot, confirmed orders, product and service fulfilment, open reservations, receipts, consolidated invoice mappings and private history) upgrades with every row, the installation time and all receipt triggers preserved; the deferred fulfilment-to-receipt key still holds; old receipts replay; each v6 stage rolls back exactly; drift and unknown versions are refused; v3, v4 and fresh installs reach version 6', { timeout: 600000 }, async (t) => {
  const v5srv = await fromTree('OPRUN_C02_V5_TREE', 'scripts/test-server.mjs');
  const v5session = await fromTree('OPRUN_C02_V5_TREE', 'scripts/visual/session.mjs');
  const v5schema = await fromTree('OPRUN_C02_V5_TREE', 'src/c02-schema.js');
  const v4schema = await fromTree('OPRUN_C02_V4_TREE', 'src/c02-schema.js');
  const v4remedy = await fromTree('OPRUN_C02_V4_TREE', 'src/c02-remedy.js');
  const v3schema = await fromTree('OPRUN_C02_V3_TREE', 'src/c02-schema.js');
  const s = await v5srv.startServer(); t.after(() => s.stop());
  const o = await v5session.seedOwner(s, { email: 'c72-v5db@c72.example.test', business: 'Synthetic Migration Supplies' });
  const db = open(s.dbPath);
  const call = (m, u, body, h = {}) => s.call(m, u, { cookie: o.cookie, body, headers: h });
  const cmd = (body, k = randomUUID()) => call('POST', OPS, body, { 'Idempotency-Key': k }).then((r) => Object.assign(r, { key: k, body }));
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn='51824753556' WHERE id=?").run(o.org);
  await call('PUT', '/api/saas/finance/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 });
  const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
  await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value: 'products: Retail parts\nservices: Installation', state: 'answered', revision: session.revision });
  const dd = (await call('GET', '/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan = (await call('POST', '/api/saas/workspace-configuration/adaptive-proposal/approve', { consent: true, expected_revision: dd.current.revision, expected_context: dd.current.context, proposal_token: dd.proposal.proposal_token })).json;
  const acts = Object.fromEntries(plan.configuration.activities.map((a) => [a.label, a]));
  const attr = (n) => ({ revision: plan.revision, activityId: acts[n].key, packId: acts[n].pack_key });
  const customer = (await call('POST', '/api/saas/customers', { name: 'Migration Buyer' })).json.id;
  const item = (await call('POST', '/api/saas/stock/items', { name: 'Brass valve', unit: 'kg', cost: 1.01 })).json.id;
  await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: 10, unit_cost: 1.01 });
  // Version 4 remedy text first (pinned CP068 installer and command service), then the pinned v5 upgrade snapshot.
  assert.equal(v4schema.installC02Schema(db), 4);
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit: 'kg', quantumAtoms: 100000 }, { 'Idempotency-Key': randomUUID() })).status, 404, 'v4 routes are closed');
  const qid = async (title, lines) => {
    const q = await call('POST', '/api/saas/finance/documents', { kind: 'quote', title, customer_id: customer, lines });
    await call('POST', `/api/saas/finance/documents/${q.json.document.id}/approve`, { revision: 1 });
    const i = await call('POST', `/api/saas/finance/documents/${q.json.document.id}/issue`, {});
    return { id: q.json.document.id, lines: i.json.document.lines };
  };
  db.prepare("INSERT INTO c02_orders(organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES(?,?,?,?,'draft',?,?)").run(o.org, 'v4-remedy-order', (await qid('V4 remedy holder', [{ description: 'X', quantity: 1, unit_price: 1, tax_code: 'GST' }])).id, customer, at(), at());
  const v4case = v4remedy.executeC02Remedy(db, { organisationId: o.org, actorId: o.uid, key: randomUUID() }, { action: 'create', orderId: 'v4-remedy-order', lineId: null, defect: 'V4 private defect', requestedOutcome: 'Replace', privateNotes: 'V4 note', safetyConcern: false });
  v4remedy.executeC02Remedy(db, { organisationId: o.org, actorId: o.uid, key: randomUUID() }, { action: 'review', caseId: v4case.body.case_id, expectedRevision: 1, defect: 'V4 defect revised', requestedOutcome: 'Replace', privateNotes: 'V4 note revised' });
  assert.equal(v5schema.installC02Schema(db), 5);
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit: 'kg', quantumAtoms: 100000 }, { 'Idempotency-Key': randomUUID() })).status, 201);
  // Version 5 operations through the pinned v5 routes.
  const accept = async (title, lines) => { const q = await qid(title, lines); assert.equal((await call('POST', `/api/saas/business-hub/quote/${q.id}/accept`, { revision: 1, evidence: 'Accepted by phone (synthetic).' })).status, 200); return q; };
  const pq = await accept('Product order', [{ description: 'Brass valve', quantity: 2, unit_price: 10, tax_code: 'GST' }]);
  const pd = await cmd({ action: 'draft', quoteId: pq.id, quoteRevision: 1 });
  const confirmBody = { action: 'confirm', orderId: pd.json.order_id, expectedRevision: pd.json.revision, quoteRevision: 1, bindings: [{ lineId: pq.lines[0].id, itemId: item, kind: 'product', attribution: attr('Retail parts') }] };
  const pc = await cmd(confirmBody);
  assert.equal(pc.status, 200, pc.text);
  const pf = await cmd({ action: 'fulfil_product', lineId: pq.lines[0].id, expectedRevision: pc.json.revision, quantity: '2' });
  assert.equal(pf.status, 200, pf.text);
  const inv = await call('POST', `/api/saas/finance/jobs/${pc.json.work_order_id}/draft-invoice`, { revision: pf.json.revision }, { 'Idempotency-Key': randomUUID() });
  assert.equal(inv.status, 201, inv.text);
  assert.equal((await call('POST', `/api/saas/finance/documents/${inv.json.invoice_id}/approve`, { revision: 1 }, { 'Idempotency-Key': randomUUID() })).status, 200);
  assert.equal((await call('POST', `/api/saas/finance/documents/${inv.json.invoice_id}/issue`, { revision: 1 }, { 'Idempotency-Key': randomUUID() })).status, 200);
  const hq = await accept('Hybrid order', [{ description: 'Brass valve', quantity: 3, unit_price: 10, tax_code: 'GST' }, { description: 'Installation', quantity: 1, unit_price: 50, tax_code: 'GST' }]);
  const hd = await cmd({ action: 'draft', quoteId: hq.id, quoteRevision: 1 });
  const hc = await cmd({ action: 'confirm', orderId: hd.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: hq.lines[0].id, itemId: item, kind: 'product', attribution: attr('Retail parts') }, { lineId: hq.lines[1].id, kind: 'service', attribution: attr('Installation') }] });
  assert.equal(hc.status, 200, hc.text);
  const bk = await call('POST', `/api/saas/pipeline/quotes/${hq.id}/book`, { start_at: new Date(Date.now() + 86400000).toISOString(), revision: 1 });
  const hb = await cmd({ action: 'bind_service', orderId: hd.json.order_id, expectedRevision: hc.json.revision, bookingId: bk.json.id });
  const hf = await cmd({ action: 'fulfil_product', lineId: hq.lines[0].id, expectedRevision: hb.json.revision, quantity: '1' });
  assert.equal(hf.status, 200, hf.text);
  assert.equal((await call('POST', `/api/saas/pipeline/jobs/${bk.json.work_order_id}/complete`, {})).status, 200);
  const hs = await cmd({ action: 'fulfil_service', lineId: hq.lines[1].id, expectedRevision: hf.json.revision });
  assert.equal(hs.status, 200, hs.text);
  const rc = await call('POST', REMEDY, { action: 'create', orderId: hd.json.order_id, lineId: null, defect: 'V5 private defect', requestedOutcome: 'Repair', privateNotes: 'V5 note', safetyConcern: false }, { 'Idempotency-Key': randomUUID() });
  assert.equal(rc.status, 201, rc.text);
  assert.equal((await call('POST', REMEDY, { action: 'review', caseId: rc.json.case_id, expectedRevision: 1, defect: 'V5 private defect', requestedOutcome: 'Repair', privateNotes: 'V5 note revised' }, { 'Idempotency-Key': randomUUID() })).status, 200);
  db.pragma('wal_checkpoint(TRUNCATE)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c72-v6m-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = path.join(dir, 'v5.sqlite'); fs.copyFileSync(s.dbPath, base);
  const copy = (n) => { const f = path.join(dir, n + '.sqlite'); fs.copyFileSync(base, f); return open(f); };
  const tables = (d) => d.prepare("SELECT name FROM sqlite_schema WHERE type='table' AND name GLOB 'c02_*' AND name<>'c02_schema' ORDER BY name").pluck().all();
  const dump = (d, names) => Object.fromEntries(names.map((n) => [n, d.prepare(`SELECT * FROM ${n} ORDER BY 1,2,3`).all()]));
  const objects = (d) => d.prepare("SELECT type,name,tbl_name,sql FROM sqlite_schema WHERE name GLOB 'c02_*' OR tbl_name GLOB 'c02_*' ORDER BY name").all();
  // The pinned v5 database content.
  const v5db = copy('inspect');
  assert.equal(v5db.prepare('SELECT version FROM c02_schema').pluck().get(), 5);
  const v5tables = tables(v5db), v5rows = dump(v5db, v5tables), installedAt = v5db.prepare('SELECT installed_at FROM c02_schema').pluck().get();
  const receiptTriggers = v5db.prepare("SELECT name,sql FROM sqlite_schema WHERE type='trigger' AND tbl_name='c02_commands' ORDER BY name").all();
  assert.ok(receiptTriggers.length >= 2, 'v5 receipt immutability triggers present');
  assert.ok(v5rows.c02_reservations.some((r) => r.held_atoms > 0), 'open reservation');
  assert.ok(v5rows.c02_fulfilments.some((r) => r.kind === 'fulfil_service') && v5rows.c02_fulfilments.some((r) => r.kind === 'fulfil_product'));
  assert.ok(v5rows.c02_invoice_lines.length && v5rows.c02_remedy_revisions.some((r) => r.recorded_by === 'system:c02-v5-migration'));
  const v5objects = objects(v5db); v5db.close();
  // Failure injection at each v6 stage restores the exact v5 objects and rows.
  for (const stage of ['v6-rebuild', 'v6-copied', 'v6-verified']) {
    const d = copy('fail-' + stage);
    assert.throws(() => installC02Schema(d, (x) => { if (x === stage) throw new Error('c72 injected ' + stage); }), /c72 injected/);
    assert.deepEqual(objects(d), v5objects, 'objects after ' + stage);
    assert.deepEqual(dump(d, v5tables), v5rows, 'rows after ' + stage);
    assert.equal(d.prepare('SELECT version FROM c02_schema').pluck().get(), 5);
    assert.deepEqual(d.pragma('foreign_key_check'), []);
    d.close();
  }
  // Drift and incompatible versions are refused without change.
  { const d = copy('drift'); d.exec('CREATE INDEX c02_unexpected ON c02_orders(state)'); const before = objects(d);
    assert.throws(() => installC02Schema(d), /Unexpected C02|drift|definition/i); assert.deepEqual(objects(d), before); d.close(); }
  { const d = copy('trigger-drift'); d.exec(`DROP TRIGGER ${receiptTriggers[0].name}`); const before = objects(d);
    assert.throws(() => installC02Schema(d)); assert.deepEqual(objects(d), before); d.close(); }
  { const d = copy('future'); d.exec("PRAGMA ignore_check_constraints=ON; UPDATE c02_schema SET version=7; PRAGMA ignore_check_constraints=OFF"); assert.throws(() => installC02Schema(d)); assert.equal(d.prepare('SELECT version FROM c02_schema').pluck().get(), 7); d.close(); }
  // Successful upgrade.
  const m = copy('migrated');
  assert.equal(installC02Schema(m), 6);
  assert.equal(verifyC02Schema(m), 6);
  assert.equal(m.prepare('SELECT installed_at FROM c02_schema').pluck().get(), installedAt, 'installation time preserved');
  assert.deepEqual(dump(m, v5tables), v5rows, 'every v5 row preserved, including receipts');
  for (const trg of receiptTriggers) assert.equal(m.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?").pluck().get(trg.name), trg.sql, 'receipt trigger restored ' + trg.name);
  assert.equal(m.prepare('SELECT COUNT(*) FROM c02_remedy_text_obligations').pluck().get(), v5rows.c02_remedy_revisions.length, 'one obligation per existing history row');
  assert.deepEqual(m.pragma('foreign_key_check'), []);
  assert.equal(m.pragma('integrity_check', { simple: true }), 'ok');
  assert.throws(() => m.prepare("UPDATE c02_commands SET result_json='{}'").run(), /immutable|receipt|constraint/i, 'receipts stay immutable');
  assert.throws(() => m.prepare('DELETE FROM c02_commands').run(), /immutable|receipt|constraint/i);
  // The deferred fulfilment-to-receipt key still applies at commit.
  assert.throws(() => m.transaction(() => {
    const f = m.prepare('SELECT * FROM c02_fulfilments LIMIT 1').get(), line = m.prepare('SELECT id FROM c02_lines WHERE id=?').pluck().get(f.line_id);
    m.prepare('INSERT INTO c02_fulfilments VALUES (?,?,?,?,?,?,?,?,?,?)').run(f.organisation_id, randomUUID(), line, f.kind, randomUUID(), 1, null, f.work_order_id, f.recorded_by, at());
  })(), /FOREIGN KEY|constraint/i);
  // An old receipt replays through the v6 command service without applying again.
  let applied = false;
  const replay = executeC02Command(m, { organisationId: o.org, actorId: o.uid, key: pc.key, kind: 'confirm', payload: confirmBody }, { authorize: () => true, apply: () => { applied = true; return { status: 200, body: {} }; } });
  assert.equal(applied, false, 'receipt replay, not re-execution');
  assert.equal(replay.status, 200);
  assert.equal(replay.body.work_order_id, pc.json.work_order_id);
  assert.throws(() => validateC02Startup(m), /completed writer cutover/, 'the populated startup fence holds');
  m.close();
  // Earlier upgrade paths and a fresh installation.
  const blank = (n) => { const f = path.join(dir, n + '.sqlite'); fs.copyFileSync(base, f); const d = open(f); return d; };
  const appOnly = async () => { const s2 = await v5srv.startServer(); const f = path.join(dir, randomUUID() + '.sqlite'); const d0 = open(s2.dbPath); d0.pragma('wal_checkpoint(TRUNCATE)'); d0.close(); fs.copyFileSync(s2.dbPath, f); await s2.stop(); return open(f); };
  for (const [label, installer, version] of [['v3', v3schema, 3], ['v4', v4schema, 4]]) {
    const d = await appOnly(); installer.installC02Schema(d);
    assert.equal(d.prepare('SELECT version FROM c02_schema').pluck().get(), version);
    assert.equal(installC02Schema(d), 6, label + ' -> 6'); assert.equal(verifyC02Schema(d), 6); d.close();
  }
  { const d = await appOnly(); assert.equal(installC02Schema(d), 6); assert.equal(installC02Schema(d), 6, 'idempotent'); d.close(); }
  void blank;
});

// ---------------------------------------------------------------- D1 remedy current-case integrity
test('D1 remedy integrity: a text change to the current case cannot commit without its history row; replacement, identity edits and revision skips are refused; legitimate reviews append history and status-only changes create no obligation; obligations are immutable; history must follow the case update within the transaction; with the writer pragmas off, or with a coordinated forged history row, the database cannot authenticate the writer (D1)', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c72-d1@c72.example.test');
  const q = await A.accepted('Remedy order', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const { orderId } = await draftAndConfirm(A, q, [p(A, q)]);
  const post = (body) => A.call('POST', REMEDY, body, A.o, { 'Idempotency-Key': randomUUID() });
  const c = await post({ action: 'create', orderId, lineId: null, defect: 'Leaking valve', requestedOutcome: 'Replace', privateNotes: 'First note', safetyConcern: false });
  assert.equal(c.status, 201, c.text);
  const id = c.json.case_id, db = A.db;
  const obligations = () => db.prepare('SELECT revision FROM c02_remedy_text_obligations WHERE case_id=? ORDER BY revision').pluck().all(id);
  const history = () => db.prepare('SELECT revision FROM c02_remedy_revisions WHERE case_id=? ORDER BY revision').pluck().all(id);
  assert.deepEqual([obligations(), history()], [[1], [1]]);
  // Status-only transitions create no text obligation; text reviews append history.
  assert.equal((await post({ action: 'escalate', caseId: id, expectedRevision: 1 })).status, 200);
  assert.equal((await post({ action: 'review', caseId: id, expectedRevision: 2, defect: 'Leaking valve', requestedOutcome: 'Replace', privateNotes: 'Second note' })).status, 200);
  assert.deepEqual([obligations(), history()], [[1, 3], [1, 3]]);
  // Direct text change without history cannot commit (deferred key, checked at statement end in autocommit).
  assert.throws(() => db.prepare("UPDATE c02_remedy_cases SET private_notes='silent',revision=revision+1 WHERE id=?").run(id), /FOREIGN KEY/);
  assert.throws(() => db.transaction(() => db.prepare("UPDATE c02_remedy_cases SET private_notes='silent',revision=revision+1 WHERE id=?").run(id))(), /FOREIGN KEY/);
  // History before the case update is refused by the history trigger; the case update must come first.
  assert.throws(() => db.transaction(() => {
    db.prepare("INSERT INTO c02_remedy_revisions SELECT organisation_id,id,revision+1,?,?,reported_defect,requested_outcome,'early' FROM c02_remedy_cases WHERE id=?").run(A.o.uid, at(), id);
  })(), /conflicts|history|constraint/i);
  // Replacement, identity edits and revision skips.
  const refused = (sql, ...a) => assert.throws(() => db.prepare(sql).run(...a), /cannot be replaced|revision is invalid|immutable|constraint/i, sql);
  refused('INSERT OR REPLACE INTO c02_remedy_cases SELECT * FROM c02_remedy_cases WHERE id=?', id);
  refused("UPDATE c02_remedy_cases SET organisation_id='x',revision=revision+1 WHERE id=?", id);
  refused("UPDATE c02_remedy_cases SET order_id=order_id||'',created_by='forged',revision=revision+1 WHERE id=?", id);
  refused("UPDATE c02_remedy_cases SET state='open',revision=revision+2 WHERE id=?", id);
  refused("UPDATE c02_remedy_cases SET state='open' WHERE id=?", id);
  refused('DELETE FROM c02_remedy_text_obligations WHERE case_id=?', id);
  refused('UPDATE c02_remedy_text_obligations SET revision=99 WHERE case_id=?', id);
  refused('DELETE FROM c02_remedy_cases WHERE id=?', id);
  db.pragma('recursive_triggers = OFF');
  refused('INSERT OR REPLACE INTO c02_remedy_cases SELECT * FROM c02_remedy_cases WHERE id=?', id);
  db.pragma('recursive_triggers = ON');
  assert.equal(verifyC02Schema(db), 6);
  // D1: a coordinated writer can change the case and append a matching row with any actor; integrity passes.
  db.transaction(() => {
    db.prepare("UPDATE c02_remedy_cases SET private_notes='forged',revision=revision+1 WHERE id=?").run(id);
    db.prepare("INSERT INTO c02_remedy_revisions SELECT organisation_id,id,revision,'forged-actor','2000-01-01',reported_defect,requested_outcome,private_notes FROM c02_remedy_cases WHERE id=?").run(id);
  })();
  assert.equal(verifyC02Schema(db), 6, 'database integrity cannot authenticate the writer');
  // D1: with foreign_keys off the obligation is not enforced; verification and the startup gate detect the divergence.
  db.pragma('foreign_keys = OFF');
  db.prepare("UPDATE c02_remedy_cases SET private_notes='unlogged',revision=revision+1 WHERE id=?").run(id);
  db.pragma('foreign_keys = ON');
  assert.throws(() => verifyC02Schema(db), /remedy history requires explicit review|foreign-key/i);
  // Authorised writers: every writable opener in the repository sets both pragmas, and the command service requires them.
  for (const f of ['src/db.js', 'scripts/restore-database.mjs', 'scripts/restore-drill.mjs', 'scripts/receptionist-copy.mjs']) {
    const text = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.match(text, /foreign_keys\s*=\s*ON/i, f); assert.match(text, /recursive_triggers\s*=\s*ON/i, f);
  }
  assert.match(fs.readFileSync(path.join(ROOT, 'src/c02-commands.js'), 'utf8'), /recursive_triggers/);
});

// ---------------------------------------------------------------- E8 to E13 and preservation
test('E8-E13: product history is labelled without photo controls while service history keeps them; expired quotes cannot be issued and legacy approval-only acceptance still works; the booking selector lists only this quotation\'s unbound scheduled bookings and forged or stale bindings are refused; remedy actor names resolve only from active same-tenant membership; the organisation timezone governs validity, with UTC only for an invalid zone — and every AU registration defaults to Australia/Perth with no setting to change it (E13)', { timeout: 400000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c72-e@c72.example.test', { stock: 10 });
  const B = await tenant(s, 'c72-e-foreign@c72.example.test', { label: 'B', abn: '53004085616' });
  const lines = [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }];
  // E8.
  const pq = await A.accepted('Product sale', lines);
  const pc = await draftAndConfirm(A, pq, [p(A, pq)]);
  const hq = await A.accepted('Supply and install', [...lines, { description: 'Installation', quantity: 1, unit_price: 50, tax_code: 'GST' }]);
  const hc = await draftAndConfirm(A, hq, [p(A, hq, 0), service(A, hq, 1)]);
  const book = (quote) => A.call('POST', `/api/saas/pipeline/quotes/${quote}/book`, { start_at: new Date(Date.now() + 86400000).toISOString(), revision: 1 });
  const b1 = await book(hq.id), b2 = await book(hq.id);
  assert.equal(b2.status, 409, 'one booking per quotation');
  assert.equal(b1.status, 201, b1.text);
  const cust = (await A.call('GET', `/api/saas/customers/${A.customer}`)).json.jobs;
  const prod = cust.find((j) => j.id === pc.confirm.json.work_order_id), svc = cust.find((j) => j.id === b1.json.work_order_id);
  assert.deepEqual(Object.keys(prod).sort(), ['id', 'kind', 'status', 'title'], 'product history without photo fields');
  assert.equal(prod.kind, 'product_order');
  assert.equal(svc.kind, 'service_job');
  assert.ok('before_count' in svc && 'after_count' in svc);
  assert.equal((await A.call('GET', `/api/saas/work-orders/${svc.id}/media`)).status, 200, 'service media intact');
  // E10.
  const view = (await A.order(hc.orderId)).json;
  assert.deepEqual(view.bookings.map((b) => b.id), [b1.json.id], 'only this quotation\'s scheduled, unbound booking');
  const other = await A.accepted('Another quote', [{ description: 'Installation', quantity: 1, unit_price: 50, tax_code: 'GST' }]);
  const ob = await book(other.id);
  const bq = await B.accepted('Foreign quote', [{ description: 'Installation', quantity: 1, unit_price: 50, tax_code: 'GST' }]);
  const fb = await B.call('POST', `/api/saas/pipeline/quotes/${bq.id}/book`, { start_at: new Date(Date.now() + 86400000).toISOString(), revision: 1 });
  for (const [name, bookingId] of [['another quotation', ob.json.id], ['another tenant', fb.json.id], ['product anchor id', pc.confirm.json.work_order_id], ['unknown', randomUUID()]]) {
    const r = await A.cmd({ action: 'bind_service', orderId: hc.orderId, expectedRevision: hc.confirm.json.revision, bookingId });
    assert.ok([404, 409].includes(r.status), name + ' ' + r.status);
  }
  const bound = await A.cmd({ action: 'bind_service', orderId: hc.orderId, expectedRevision: hc.confirm.json.revision, bookingId: b1.json.id });
  assert.equal(bound.status, 200, bound.text);
  assert.equal((await A.cmd({ action: 'bind_service', orderId: hc.orderId, expectedRevision: bound.json.revision, bookingId: b1.json.id })).status, 409, 'stale second binding');
  assert.deepEqual((await A.order(hc.orderId)).json.bookings, [], 'no candidates once bound');
  assert.equal(A.db.prepare('SELECT completed_at FROM work_orders WHERE id=?').pluck().get(b1.json.work_order_id), null, 'no fabricated completion');
  // E11.
  const second = member(s.dbPath, A.o.org, 'owner', 'c72-second-owner@c72.example.test');
  A.db.prepare("UPDATE users SET full_name='Second Owner' WHERE id=?").run(second.uid);
  const rc = await A.call('POST', REMEDY, { action: 'create', orderId: pc.orderId, lineId: null, defect: 'Scratched', requestedOutcome: 'Replace', privateNotes: 'n1', safetyConcern: false }, second, { 'Idempotency-Key': randomUUID() });
  assert.equal(rc.status, 201, rc.text);
  const hist = async () => (await A.call('GET', `${REMEDY}/${rc.json.case_id}`)).json.history;
  assert.deepEqual((await hist()).map((h) => [h.recorded_by, h.actor_name]), [[second.uid, 'Second Owner']]);
  A.db.prepare("UPDATE memberships SET status='revoked' WHERE organisation_id=? AND user_id=?").run(A.o.org, second.uid);
  assert.deepEqual((await hist()).map((h) => [h.recorded_by, h.actor_name]), [[second.uid, null]], 'removed actor falls back to the immutable identifier');
  // E9.
  const past = await A.call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Expired quote', customer_id: A.customer, lines, valid_until: shift(-2) });
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${past.json.document.id}/approve`, { revision: 1 })).status, 200);
  const exp = await A.call('POST', `/api/saas/finance/documents/${past.json.document.id}/issue`, {});
  assert.equal(exp.status, 409);
  assert.match(exp.text, /expired.*validity date/i);
  const legacy = await A.call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Legacy approval-only', customer_id: A.customer, lines });
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${legacy.json.document.id}/approve`, { revision: 1 })).status, 200);
  assert.equal((await A.acceptHub(legacy.json.document.id)).status, 200, 'legacy approved quote acceptance unchanged');
  // E12 and E13.
  const instant = Date.parse('2026-11-30T14:30:00Z'); // 01:30 on 1 Dec in Sydney (AEDT), 22:30 on 30 Nov in Perth
  const tz = (zone) => { A.db.prepare('UPDATE organisations SET timezone=? WHERE id=?').run(zone, A.o.org); return quoteLocalDate(A.db, A.o.org, instant); };
  assert.equal(tz('Australia/Sydney'), '2026-12-01');
  assert.equal(tz('Australia/Perth'), '2026-11-30');
  assert.equal(tz('Pacific/Auckland'), '2026-12-01');
  assert.equal(tz('America/New_York'), '2026-11-30');
  assert.equal(tz('Not/AZone'), '2026-11-30', 'invalid zone -> UTC');
  assert.equal(quoteLocalDate(A.db, A.o.org, Date.parse('2026-10-03T16:00:00Z')), '2026-10-03', 'UTC fallback');
  A.db.prepare('UPDATE organisations SET timezone=? WHERE id=?').run('Australia/Sydney', A.o.org);
  assert.equal(quoteLocalDate(A.db, A.o.org, Date.parse('2026-10-03T13:59:59Z')), '2026-10-03', 'before Sydney local midnight (AEST, +10)');
  assert.equal(quoteLocalDate(A.db, A.o.org, Date.parse('2026-10-03T14:00:00Z')), '2026-10-04', 'local midnight on the DST start day');
  assert.equal(quoteLocalDate(A.db, A.o.org, Date.parse('2026-10-04T13:00:00Z')), '2026-10-05', 'AEDT (+11) after the change');
  // E13: the column default and AU registration path give Australia/Perth for every AU business; no route updates it.
  assert.match(A.db.prepare("SELECT sql FROM sqlite_schema WHERE name='organisations'").pluck().get(), /timezone TEXT NOT NULL DEFAULT 'Australia\/Perth'/);
  const server = fs.readFileSync(path.join(ROOT, 'src/server.js'), 'utf8');
  assert.match(server, /row\.timezone\|\|'Australia\/Perth'/);
  const writers = [...fs.readdirSync(path.join(ROOT, 'src'), { recursive: true })].filter((f) => /\.m?js$/.test(f))
    .filter((f) => /UPDATE organisations SET[^`;]*timezone/i.test(fs.readFileSync(path.join(ROOT, 'src', f), 'utf8')));
  assert.deepEqual(writers, [], 'no route changes the organisation timezone');
  A.db.prepare("UPDATE organisations SET timezone='Australia/Perth',address_state='NSW' WHERE id=?").run(A.o.org);
  assert.equal(quoteLocalDate(A.db, A.o.org, instant), '2026-11-30', 'a NSW business at 01:30 local on 1 Dec is still on 30 Nov for validity (E13)');
});
