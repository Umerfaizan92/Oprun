// Claude independent version 6 successor (Checkpoint 072) to qa/programme/c02-v5-independent.test.mjs (Checkpoint 070).
// The historical file is unchanged and runs on its pinned version 5 executable. On version 6 it fails. This file
// changes eleven version literals from 5 to 6 and, in test 3 only, adapts three intentional version 6 corrections:
// the marker definition is skipped in the definition comparison, and the current-case direct-change, REPLACE and
// forged-history blocks now expect the version 6 guards (the forged write is wrapped in one transaction; two
// verify-equals-6 assertions are added). Adapted lines are marked [v6 successor]. Every other line is byte-identical. See docs/programme/CLAUDE-PRG05C-C02-V6-FINAL-ACCEPTANCE.md, section K.
// Original header follows.
// Claude independent PRG-05C-C02 version 5 reacceptance (Checkpoint 070). Tests run on the exact candidate.
// They use authenticated application routes. No accepted-quote state is seeded. A database fixture is used
// only where a route cannot produce the state, and each one says so: historical stranded deliveries,
// injected failures, passage of time, and direct database access by an external writer.
// All data is synthetic and local.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset; LITESTREAM_BIN (Litestream v0.3.13).
// OPRUN_C02_V4_TREE: checkout of the CP068 executable 130e7ec, a real version 4 installer.
// OPRUN_C02_V3_TREE: checkout of be97ef7, a real version 3 installer.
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

// ---------------------------------------------------------------- B1
test('B1 reacceptance: issued quotes enter C02 through authenticated business-hub acceptance and an authorised customer link, with exact revision, issue time, validity, seller, buyer, ruleset and immutable values; superseded, expired, withdrawn, foreign, stale and reused links are refused; no issue date is fabricated; legacy approved-quote acceptance is unchanged; no booking, dispatch or automation follows formal acceptance', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c70-b1@c70.example.test');
  const B = await tenant(s, 'c70-b1-foreign@c70.example.test', { label: 'B', abn: '53004085616' });
  const lines = [{ description: 'Copper fittings', quantity: 2, unit_price: 10, tax_code: 'GST' }];
  const snapshot = (id) => A.db.prepare(`SELECT kind,status,revision,approved_revision,issued_at,valid_until,ruleset_id,seller_json,buyer_json,compliance_json,amount_cents,gst_cents,number,customer_id
    FROM tenant_documents WHERE id=?`).get(id);
  const finLines = (id) => A.db.prepare('SELECT id,position,description,quantity,unit_cents,discount_cents,ex_cents,gst_cents,inc_cents,tax_code FROM fin_lines WHERE document_id=? ORDER BY position').all(id);

  for (const via of ['hub', 'link']) {
    const q = await A.issued(`Issued fittings via ${via}`, lines);
    const before = snapshot(q.id), beforeLines = finLines(q.id);
    assert.equal(before.status, 'sent');
    assert.ok(before.issued_at && before.ruleset_id && before.valid_until >= today() && before.approved_revision === 1);
    const seller = JSON.parse(before.seller_json), buyer = JSON.parse(before.buyer_json);
    assert.equal(seller.abn, '51824753556');
    assert.equal(buyer.name, 'Synthetic Buyer A');
    // A draft is refused before acceptance.
    assert.equal((await A.cmd({ action: 'draft', quoteId: q.id, quoteRevision: 1 })).json.code, 'C02_QUOTE_REVIEW_REQUIRED');
    const rows = counts(A.db);
    if (via === 'hub') {
      assert.equal((await A.acceptHub(q.id, 2)).status, 409, 'stale revision refused');
      assert.equal((await A.acceptHub(q.id, 1, B.o)).status, 404, 'foreign tenant cannot record acceptance');
      const ok = await A.acceptHub(q.id, 1);
      assert.equal(ok.status, 200, ok.text);
      assert.equal((await A.acceptHub(q.id, 1)).status, 409, 'acceptance is recorded once');
    } else {
      assert.equal((await A.link(q.id, 2)).status, 409, 'link for a stale revision refused');
      const foreign = await s.call('POST', `/api/saas/pipeline/quotes/${q.id}/send`, { cookie: B.o.cookie, body: { revision: 1, channels: [], local_only: true } });
      assert.equal(foreign.status, 404, 'foreign tenant cannot create a link');
      const delivery = await A.call('POST', `/api/saas/pipeline/quotes/${q.id}/send`, { revision: 1, channels: ['email'], local_only: true });
      assert.equal(delivery.status, 409, 'a local link never selects delivery channels');
      const l = await A.link(q.id);
      assert.equal(l.status, 200, l.text);
      assert.deepEqual(l.json.queued, []);
      assert.equal(l.json.local_only, true);
      const page = await A.visit(l.json.url);
      assert.equal(page.status, 200);
      assert.equal((await A.visit(l.json.url, { action: 'accept', name: 'Synthetic Customer' })).status, 200, 'agreement box required');
      assert.equal(snapshot(q.id).status, 'sent');
      const ok = await A.visit(l.json.url, { action: 'accept', name: 'Synthetic Customer', agree: '1' });
      const html = await ok.text();
      assert.equal(ok.status, 200);
      assert.match(html, /is accepted/);
      assert.doesNotMatch(html, /You are booked|will contact you to confirm a time/, 'no booking promise for a formal quote');
      const again = await A.visit(l.json.url, { action: 'accept', name: 'Synthetic Customer', agree: '1' });
      assert.doesNotMatch(await again.text(), /is accepted\.<\/p>/, 'a used link cannot accept again');
    }
    const after = snapshot(q.id);
    assert.deepEqual({ ...after, status: undefined }, { ...before, status: undefined }, 'acceptance keeps issue time, validity, seller, buyer, ruleset, number and amounts');
    assert.equal(after.status, 'accepted');
    assert.deepEqual(finLines(q.id), beforeLines, 'immutable commercial line values');
    const evidence = A.db.prepare('SELECT acceptance_evidence FROM tenant_documents WHERE id=?').pluck().get(q.id);
    assert.ok(evidence && evidence.length >= 12);
    // Only the audit trail and (for the link) the link row change: no booking, work order, delivery, approval or automation run.
    const diff = changed(rows, counts(A.db)).filter((t) => !['audit_logs', 'governance_ledger', 'customer_links'].includes(t));
    assert.deepEqual(diff, [], 'no side effects: ' + diff.join(','));
    assert.equal(A.db.prepare("SELECT COUNT(*) FROM automation_runs WHERE organisation_id=? AND trigger_type='quote.accepted'").pluck().get(A.o.org), 0);
    // C02 order creation and confirmation from the accepted quote.
    const { confirm, orderId } = await draftAndConfirm(A, q, [product(A, q)]);
    assert.equal(confirm.status, 200, confirm.text);
    const view = (await A.order(orderId)).json;
    assert.equal(view.order.quote_id, q.id);
    assert.deepEqual(view.lines.map((l) => [l.id, l.qty_atoms]), [[q.lines[0].id, 2000000]]);
    const frozen = A.db.prepare('SELECT ruleset_id,currency,unit_cents,ex_cents,gst_cents,inc_cents,seller_gst_registered,prices_include_gst FROM c02_lines WHERE order_id=?').get(orderId);
    assert.deepEqual(frozen, { ruleset_id: before.ruleset_id, currency: seller.currency, unit_cents: beforeLines[0].unit_cents, ex_cents: beforeLines[0].ex_cents, gst_cents: beforeLines[0].gst_cents, inc_cents: beforeLines[0].inc_cents, seller_gst_registered: Number(seller.gst_registered), prices_include_gst: Number(seller.prices_include_gst) });
    assert.equal(A.db.prepare('SELECT accepted_quote_revision FROM c02_orders WHERE id=?').pluck().get(orderId), 1);
    assert.equal((await A.cmd({ action: 'draft', quoteId: q.id, quoteRevision: 1 })).json.code, 'C02_QUOTE_ORDER_EXISTS');
    // Accepted quotes are frozen: Finance edit, cancel and convert are refused.
    assert.equal((await A.call('PUT', `/api/saas/finance/documents/${q.id}`, { title: 'Changed title' })).status, 409);
    assert.equal((await A.call('POST', `/api/saas/finance/documents/${q.id}/cancel`, { reason: 'withdraw after order' })).status, 409);
  }

  // Withdrawn (cancelled after issue), expired, and stale or reused links are refused on both paths.
  const w = await A.issued('Withdrawn quote', lines);
  const wl = await A.link(w.id);
  assert.equal(wl.status, 200);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${w.id}/cancel`, { reason: 'Withdrawn before acceptance' })).status, 200);
  assert.equal((await A.acceptHub(w.id)).status, 409, 'withdrawn quote cannot be accepted');
  const wp = await A.visit(wl.json.url, { action: 'accept', name: 'Synthetic Customer', agree: '1' });
  assert.doesNotMatch(await wp.text(), /is accepted\.<\/p>/, 'withdrawn quote link refused');
  assert.equal(snapshot(w.id).status, 'cancelled');
  assert.equal((await A.cmd({ action: 'draft', quoteId: w.id, quoteRevision: 1 })).json.code, 'C02_QUOTE_REVIEW_REQUIRED');

  const past = await A.call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Already expired quote', customer_id: A.customer, lines, valid_until: shift(-2) });
  assert.equal(past.status, 201, past.text);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${past.json.document.id}/approve`, { revision: 1 })).status, 200);
  const pastIssue = await A.call('POST', `/api/saas/finance/documents/${past.json.document.id}/issue`, {});
  const expiredIssued = pastIssue.status === 200;
  if (expiredIssued) {
    assert.equal((await A.acceptHub(past.json.document.id)).status, 409, 'expired issued quote cannot be accepted');
    assert.equal((await A.link(past.json.document.id)).status, 409, 'no link for an expired quote');
  }
  // Passage of time after a link was created: the quote validity is moved to yesterday on a disposable fixture
  // (time-travel fixture, the only seeded state in this test).
  const e = await A.issued('Expires after link', lines);
  const el = await A.link(e.id);
  A.db.prepare('UPDATE tenant_documents SET valid_until=? WHERE id=?').run(shift(-1), e.id);
  assert.equal((await A.acceptHub(e.id)).status, 409, 'expired quote cannot be accepted through the hub');
  assert.equal((await A.visit(el.json.url)).status, 410, 'expired quote link shows unavailable');
  assert.doesNotMatch(await (await A.visit(el.json.url, { action: 'accept', name: 'Synthetic Customer', agree: '1' })).text(), /is accepted\.<\/p>/);
  assert.equal(snapshot(e.id).status, 'sent');

  // Superseded link: the legacy approved quote changes revision after a link was created.
  const legacy = await A.call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Legacy approved quote', customer_id: A.customer, lines });
  const lid = legacy.json.document.id;
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${lid}/approve`, { revision: 1 })).status, 200);
  assert.equal((await A.link(lid)).status, 409, 'a local link is only for an issued quote');
  // Legacy business-hub acceptance of an approved (never issued) quote keeps working and is not given an issue date.
  const legacyAccept = await A.acceptHub(lid);
  assert.equal(legacyAccept.status, 200, legacyAccept.text);
  const ls = snapshot(lid);
  assert.equal(ls.status, 'accepted');
  assert.equal(ls.issued_at, null, 'no fabricated issue date');
  assert.equal(ls.ruleset_id, null);
  const refused = await A.cmd({ action: 'draft', quoteId: lid, quoteRevision: 1 });
  assert.equal(refused.json.code, 'C02_QUOTE_REVIEW_REQUIRED');
  assert.match(refused.json.error, /create and issue a new quotation and obtain fresh acceptance/);
  // A superseded approved revision invalidates an existing acceptance attempt.
  const sup = await A.call('POST', '/api/saas/finance/documents', { kind: 'quote', title: 'Superseded quote', customer_id: A.customer, lines });
  const sid = sup.json.document.id;
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${sid}/approve`, { revision: 1 })).status, 200);
  assert.equal((await A.call('PUT', `/api/saas/finance/documents/${sid}`, { title: 'Superseded quote (revised)' })).status, 200);
  assert.equal((await A.acceptHub(sid, 1)).status, 409, 'superseded revision refused');
  assert.equal(snapshot(sid).revision, 2);
  // A stale link from another tenant's quote id does not resolve. An unknown token is unavailable.
  assert.notEqual((await fetch(s.base + '/q/' + 'x'.repeat(43))).status, 200);
  t.diagnostic(`issuing a quote whose validity date is already past: ${expiredIssued ? 'permitted by Finance (acceptance then refused)' : 'refused by Finance'}`);
});

// ---------------------------------------------------------------- B2
test('B2 reacceptance: product-only confirmation commits frozen lines, reservations, an unscheduled reciprocal product anchor, receipt and audit together; injected failure and stock refusal leave nothing; two processes cannot both confirm; replay and restore return the same anchor; delivery requires a valid billing association; hybrid delivery needs a service anchor but no fabricated completion; explicit anchors and historical stranded deliveries stay supported or blocked for review', { timeout: 400000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c70-b2@c70.example.test', { stock: 10 });
  const two = [{ description: 'Copper fittings', quantity: 2, unit_price: 10, tax_code: 'GST' }, { description: 'More copper fittings', quantity: 2, unit_price: 10, tax_code: 'GST' }];
  // Atomic success.
  const q = await A.accepted('Atomic product order', two);
  const { confirm, orderId } = await draftAndConfirm(A, q, [product(A, q, 0), product(A, q, 1)]);
  assert.equal(confirm.status, 200, confirm.text);
  assert.equal(confirm.json.state, 'reserved');
  const job = A.db.prepare('SELECT id,start_at,completed_at,booking_id,required_workers,status,product_order_id,customer_id FROM work_orders WHERE product_order_id=?').all(orderId);
  assert.deepEqual(job, [{ id: confirm.json.work_order_id, start_at: null, completed_at: null, booking_id: null, required_workers: 0, status: 'product_fulfilment', product_order_id: orderId, customer_id: A.customer }]);
  const ord = A.db.prepare('SELECT billing_job_id,billing_anchor_kind,state,revision FROM c02_orders WHERE id=?').get(orderId);
  assert.deepEqual(ord, { billing_job_id: job[0].id, billing_anchor_kind: 'product_fulfilment', state: 'reserved', revision: confirm.json.revision });
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_lines WHERE order_id=? AND frozen_at IS NOT NULL').pluck().get(orderId), 2);
  assert.deepEqual(A.db.prepare('SELECT held_atoms FROM c02_reservations r JOIN c02_lines l ON l.id=r.line_id WHERE l.order_id=? ORDER BY l.position').pluck().all(orderId), [2000000, 2000000]);
  const receipt = A.db.prepare("SELECT result_status AS status,result_json FROM c02_commands WHERE organisation_id=? AND kind='confirm' AND command_key=?").get(A.o.org, confirm.key);
  assert.equal(receipt.status, 200);
  assert.equal(JSON.parse(receipt.result_json).work_order_id, job[0].id);
  assert.ok(A.db.prepare("SELECT 1 FROM audit_logs WHERE organisation_id=? AND entity_id=? AND metadata_json LIKE ?").get(A.o.org, orderId, `%${job[0].id}%`), 'audit records the anchor');
  // Replay returns the same body and anchor. A second key is refused.
  assert.deepEqual((await A.cmd({ action: 'confirm', orderId, expectedRevision: 1, quoteRevision: 1, bindings: [product(A, q, 0), product(A, q, 1)] }, A.o, confirm.key)).json, confirm.json);
  assert.equal((await A.cmd({ action: 'confirm', orderId, expectedRevision: 1, quoteRevision: 1, bindings: [product(A, q, 0), product(A, q, 1)] })).status, 409);
  // The explicit anchor operation returns the already-bound anchor at the current revision.
  const explicit = await A.cmd({ action: 'anchor', orderId, expectedRevision: confirm.json.revision });
  assert.equal(explicit.json.work_order_id, job[0].id);
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM work_orders WHERE product_order_id=?').pluck().get(orderId), 1);

  // Stock refusal on the second line rolls back the first hold, the lines and the anchor (4 kg held, 6 kg left).
  const big = await A.accepted('Too large order', [{ description: 'Copper fittings', quantity: 0.5, unit_price: 10, tax_code: 'GST' }, { description: 'Copper fittings bulk', quantity: 6, unit_price: 10, tax_code: 'GST' }]);
  const before = counts(A.db);
  const r1 = await draftAndConfirm(A, big, [product(A, big, 0), product(A, big, 1)]);
  assert.equal(r1.confirm.status, 409);
  assert.equal(r1.confirm.json.code, 'C02_STOCK_UNAVAILABLE');
  const diff = changed(before, counts(A.db)).filter((x) => !['audit_logs', 'governance_ledger'].includes(x));
  assert.deepEqual(diff.sort(), ['c02_commands', 'c02_orders'].sort(), 'only the draft and the refusal receipts were written');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_lines WHERE order_id=?').pluck().get(r1.orderId), 0);
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM work_orders WHERE product_order_id=?').pluck().get(r1.orderId), 0);

  // Injected failure at anchor insertion (disposable trigger fixture) leaves the draft untouched. The same key then succeeds.
  const inj = await A.accepted('Injected failure order', [{ description: 'Copper fittings', quantity: 0.5, unit_price: 10, tax_code: 'GST' }]);
  const idraft = await A.cmd({ action: 'draft', quoteId: inj.id, quoteRevision: 1 });
  const ibody = { action: 'confirm', orderId: idraft.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [product(A, inj, 0)] };
  const key = randomUUID();
  A.db.exec(`CREATE TRIGGER c70_inject BEFORE INSERT ON work_orders WHEN NEW.product_order_id IS NOT NULL BEGIN SELECT RAISE(ABORT,'c70 injected'); END`);
  try {
    assert.equal((await A.cmd(ibody, A.o, key)).status, 500);
    const v = (await A.order(idraft.json.order_id)).json;
    assert.deepEqual([v.order.state, v.order.revision, v.order.billing_job_id, v.lines.length], ['draft', 1, null, 0]);
    assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_commands WHERE command_key=?').pluck().get(key), 0, 'no receipt for a failed transaction');
  } finally { A.db.exec('DROP TRIGGER c70_inject'); }
  const iok = await A.cmd(ibody, A.o, key);
  assert.equal(iok.status, 200, iok.text);

  // Two independent processes confirm the same draft with different keys: exactly one wins and one anchor exists.
  const race = await A.accepted('Race order', [{ description: 'Copper fittings', quantity: 0.5, unit_price: 10, tax_code: 'GST' }]);
  const rd = await A.cmd({ action: 'draft', quoteId: race.id, quoteRevision: 1 });
  const body = JSON.stringify({ action: 'confirm', orderId: rd.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [product(A, race, 0)] });
  const child = (k) => new Promise((resolve) => {
    const p = spawn(process.execPath, ['-e', `fetch(${JSON.stringify(s.base + OPS)},{method:'POST',headers:{origin:${JSON.stringify(s.base)},cookie:${JSON.stringify(A.o.cookie)},'content-type':'application/json','Idempotency-Key':${JSON.stringify(k)}},body:${JSON.stringify(body)}}).then(async r=>console.log(r.status))`], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('exit', () => resolve(Number(out.trim())));
  });
  const statuses = (await Promise.all([child(randomUUID()), child(randomUUID())])).sort();
  assert.deepEqual(statuses, [200, 409]);
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM work_orders WHERE product_order_id=?').pluck().get(rd.json.order_id), 1);

  // Hybrid: product delivery needs a service anchor; binding a scheduled booking is enough; service evidence waits for real completion.
  const h = await A.accepted('Supply and install', [{ description: 'Parts', quantity: 1, unit_price: 10, tax_code: 'GST' }, { description: 'Installation', quantity: 1, unit_price: 50, tax_code: 'GST' }]);
  const hc = await draftAndConfirm(A, h, [product(A, h, 0), service(A, h, 1)]);
  assert.equal(hc.confirm.status, 200, hc.confirm.text);
  assert.equal(hc.confirm.json.work_order_id, undefined, 'no product anchor for a hybrid order');
  assert.equal((await A.cmd({ action: 'fulfil_product', lineId: h.lines[0].id, expectedRevision: hc.confirm.json.revision, quantity: '1' })).json.code, 'C02_BILLING_ANCHOR_REVIEW');
  const booking = await A.call('POST', `/api/saas/pipeline/quotes/${h.id}/book`, { start_at: new Date(Date.now() + 2 * 86400000).toISOString(), revision: 1 });
  assert.equal(booking.status, 201, booking.text);
  const bound = await A.cmd({ action: 'bind_service', orderId: hc.orderId, expectedRevision: hc.confirm.json.revision, bookingId: booking.json.id });
  assert.equal(bound.status, 200, bound.text);
  const delivered = await A.cmd({ action: 'fulfil_product', lineId: h.lines[0].id, expectedRevision: bound.json.revision, quantity: '1' });
  assert.equal(delivered.status, 200, delivered.text);
  assert.equal(A.db.prepare('SELECT completed_at FROM work_orders WHERE id=?').pluck().get(booking.json.work_order_id), null, 'no fabricated service completion');
  assert.equal((await A.cmd({ action: 'fulfil_service', lineId: h.lines[1].id, expectedRevision: delivered.json.revision })).json.code, 'C02_SERVICE_EVIDENCE_REQUIRED');

  // Historical stranded delivery (database fixture: a fulfilment recorded without an anchor by the pre-CP068 executable).
  const st = await A.accepted('Historical stranded order', [{ description: 'Copper fittings', quantity: 0.2, unit_price: 10, tax_code: 'GST' }]);
  const sd = await A.cmd({ action: 'draft', quoteId: st.id, quoteRevision: 1 });
  A.db.transaction(() => {
    const now = at(), line = st.lines[0].id, org = A.o.org;
    const l = A.db.prepare('SELECT * FROM c02_lines WHERE order_id=?').get(orderId);
    A.db.prepare(`INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,stock_item_id,description,qty_atoms,unit,unit_cents,discount_cents,ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,approved_revision,activity_id,pack_id,activity_model,frozen_at)
      VALUES (?,?,?,0,'product',?,'Copper fittings',200000,'kg',1000,0,200,20,220,'AUD','GST',?,0,1,?,?,?,?,?)`).run(org, line, sd.json.order_id, A.item, l.ruleset_id, l.approved_revision, l.activity_id, l.pack_id, l.activity_model, now);
    A.db.prepare("UPDATE c02_orders SET state='confirmed',accepted_quote_revision=1,confirmed_at=?,revision=2 WHERE id=?").run(now, sd.json.order_id);
    const mv = randomUUID();
    A.db.prepare("INSERT INTO stock_moves (id,organisation_id,item_id,kind,qty,unit_cost_cents,created_at) VALUES (?,?,?,'use',-0.2,101,?)").run(mv, org, A.item, now);
    const hk = randomUUID();
    A.db.prepare("INSERT INTO c02_commands VALUES (?,'fulfil_product',?,?,?,200,'{}',?)").run(org, hk, A.o.uid, '0'.repeat(64), now);
    A.db.prepare("INSERT INTO c02_fulfilments VALUES (?,?,?,'fulfil_product',?,200000,?,NULL,?,?)").run(org, randomUUID(), line, hk, mv, A.o.uid, now);
    A.db.prepare("UPDATE c02_orders SET state='fulfilled',revision=3 WHERE id=?").run(sd.json.order_id);
  })();
  const sv = (await A.order(sd.json.order_id)).json;
  assert.equal(sv.billing_status, 'billing_anchor_review');
  assert.equal((await A.cmd({ action: 'anchor', orderId: sd.json.order_id, expectedRevision: 3 })).json.code, 'C02_BILLING_ANCHOR_INELIGIBLE', 'no late anchor for a stranded delivery');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM tenant_documents WHERE organisation_id=? AND kind=? AND source_id=?').pluck().get(A.o.org, 'invoice', st.id), 0);

  // Restore: reciprocal anchor, a single movement per delivery and receipt replay on the restored copy.
  A.db.pragma('wal_checkpoint(TRUNCATE)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c70-b2-'));
  const target = await litestreamCopy(s.dbPath, dir);
  const R = open(target);
  try {
    assert.equal(verifyC02Schema(R), 6);
    assert.equal(R.pragma('integrity_check', { simple: true }), 'ok');
    assert.deepEqual(R.pragma('foreign_key_check'), []);
    assert.equal(R.prepare('SELECT product_order_id FROM work_orders WHERE id=?').pluck().get(job[0].id), orderId);
    assert.deepEqual(JSON.parse(R.prepare("SELECT result_json FROM c02_commands WHERE command_key=?").pluck().get(confirm.key)), strip(confirm.json));
    assert.throws(() => validateC02Startup(R), /completed writer cutover/);
  } finally { R.close(); fs.rmSync(dir, { recursive: true, force: true }); }
});

// ---------------------------------------------------------------- E6 schema and migration
function v5Definitions() {
  return fs.readFileSync(path.join(ROOT, 'src/c02-remedy-v5.sql'), 'utf8').trim().split(/\n(?=CREATE )/).map((s) => s.trim().replace(/;$/, ''));
}
async function legacyInstaller(envName) {
  const tree = process.env[envName];
  assert.ok(tree && fs.existsSync(path.join(tree, 'src/c02-schema.js')), envName + ' is required');
  return import(pathToFileURL(path.join(tree, 'src/c02-schema.js')).href);
}

test('E6 version 5 schema: exact STRICT tenant-qualified history with immutable rows; a genuine version 4 database (pinned CP068 installer) migrates with one snapshot per case at its actual revision, the explicit migration actor and the real recording time; earlier history is reported unavailable; interrupted, drifted or invalid upgrades roll back unchanged; version 3 upgrades through version 5; every direct INSERT, UPDATE, DELETE, REPLACE and UPSERT on history is refused, with or without the writer pragmas; a direct change to the current case is detected but not prevented', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const O = await seedOwner(s, { email: 'c70-e6@c70.example.test' });
  const v4 = await legacyInstaller('OPRUN_C02_V4_TREE');
  const v4Remedy = await import(pathToFileURL(path.join(process.env.OPRUN_C02_V4_TREE, 'src/c02-remedy.js')).href);
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c70-e6-')); t.after(() => fs.rmSync(dir, { recursive: true, force: true }));
  const base = path.join(dir, 'base.sqlite');
  { const db = open(s.dbPath); db.pragma('wal_checkpoint(TRUNCATE)'); db.close(); }
  fs.copyFileSync(s.dbPath, base);
  const fixture = (name) => { const f = path.join(dir, name + '.sqlite'); fs.copyFileSync(base, f); return open(f); };
  const objects = (db) => db.prepare("SELECT type,name,sql FROM sqlite_schema WHERE name GLOB 'c02_*' ORDER BY name").all();
  const seedOrder = (db) => {
    db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES('cust',?,'Synthetic customer','then','then')").run(O.org);
    db.prepare("INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,created_by,created_at,updated_at) VALUES('quote',?,'quote','cust','Synthetic quote',?,'then','then')").run(O.org, O.uid);
    db.prepare("INSERT INTO c02_orders(organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES(?,'order','quote','cust','draft','then','then')").run(O.org);
  };
  // Cases authored through the pinned version 4 command service (its review overwrites the earlier text).
  const v4Case = (db, text, reviews) => {
    const scope = { organisationId: O.org, actorId: O.uid };
    const c = v4Remedy.executeC02Remedy(db, { ...scope, key: randomUUID() }, { action: 'create', orderId: 'order', lineId: null, defect: text, requestedOutcome: 'Replace part', privateNotes: text + ' notes', safetyConcern: false });
    assert.equal(c.status, 201, JSON.stringify(c.body));
    let rev = 1;
    for (const r of reviews) { const x = v4Remedy.executeC02Remedy(db, { ...scope, key: randomUUID() }, { action: 'review', caseId: c.body.case_id, expectedRevision: rev, defect: r, requestedOutcome: 'Replace part', privateNotes: r + ' notes' }); assert.equal(x.status, 200); rev += 1; }
    return c.body.case_id;
  };

  // Genuine v4 database and authored cases.
  const db = fixture('v4');
  assert.equal(v4.installC02Schema(db), 4);
  seedOrder(db);
  const fresh = v4Case(db, 'Cracked fitting', []);
  const reviewed = v4Case(db, 'First defect text', ['Second defect text', 'Third defect text']);
  const v4Objects = objects(db), v4Cases = db.prepare('SELECT * FROM c02_remedy_cases ORDER BY id').all();
  const installedAt = db.prepare('SELECT installed_at FROM c02_schema').pluck().get();
  // Interrupted upgrades at each stage roll back to the exact v4 state.
  for (const stage of ['v5-created', 'v5-snapshots', 'v5-verified']) {
    assert.throws(() => installC02Schema(db, (x) => { if (x === stage) throw new Error('c70 injected ' + stage); }), /c70 injected/);
    assert.deepEqual(objects(db), v4Objects, 'rollback after ' + stage);
    assert.deepEqual(db.prepare('SELECT * FROM c02_remedy_cases ORDER BY id').all(), v4Cases);
  }
  // A drifted v4 definition and invalid case data refuse the upgrade without change.
  { const d = fixture('drift'); v4.installC02Schema(d); d.exec('CREATE INDEX c02_unreviewed ON c02_orders(state)'); const before = objects(d);
    assert.throws(() => installC02Schema(d), /Unexpected C02 schema object|drift/); assert.deepEqual(objects(d), before); d.close(); }
  { const d = fixture('invalid'); v4.installC02Schema(d); seedOrder(d);
    d.prepare(`INSERT INTO c02_remedy_cases(organisation_id,id,order_id,reported_defect,requested_outcome,private_notes,state,safety_concern,created_by,created_at,updated_at,revision)
      VALUES(?,'bad','order','Defect','Outcome','','open',0,?,'then','then',9007199254740992)`).run(O.org, O.uid);
    const before = objects(d);
    assert.throws(() => installC02Schema(d), /explicit migration review/); assert.deepEqual(objects(d), before); d.close(); }
  // Successful upgrade.
  const t0 = at();
  assert.equal(installC02Schema(db), 6);
  const t1 = at();
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  assert.equal(db.pragma('recursive_triggers', { simple: true }), 1);
  assert.equal(db.prepare('SELECT installed_at FROM c02_schema').pluck().get(), installedAt, 'original installation time preserved');
  const defs = v5Definitions();
  for (const sql of defs) {
    if (sql.startsWith('CREATE TABLE c02_schema ')) continue; // [v6 successor] version 6 redefines the marker as CHECK(version=6)
    const name = /^CREATE (?:TABLE|TRIGGER) (\w+)/.exec(sql)[1];
    assert.equal(db.prepare('SELECT sql FROM sqlite_schema WHERE name=?').pluck().get(name), sql, 'exact definition ' + name);
  }
  const table = db.prepare("SELECT sql FROM sqlite_schema WHERE name='c02_remedy_revisions'").pluck().get();
  assert.match(table, /\) STRICT$/);
  assert.match(table, /PRIMARY KEY\(organisation_id,case_id,revision\)/);
  assert.match(table, /FOREIGN KEY\(organisation_id,case_id\) REFERENCES c02_remedy_cases\(organisation_id,id\)/);
  assert.deepEqual(db.prepare('SELECT "table",[from],[to] FROM pragma_foreign_key_list(?) ORDER BY seq').all('c02_remedy_revisions').map(Object.values), [['c02_remedy_cases', 'organisation_id', 'organisation_id'], ['c02_remedy_cases', 'case_id', 'id']]);
  const hist = db.prepare('SELECT * FROM c02_remedy_revisions ORDER BY case_id').all();
  assert.equal(hist.length, 2, 'one snapshot per existing case');
  for (const h of hist) {
    const c = db.prepare('SELECT * FROM c02_remedy_cases WHERE id=?').get(h.case_id);
    assert.equal(h.revision, c.revision, 'snapshot at the actual case revision');
    assert.equal(h.recorded_by, 'system:c02-v5-migration');
    assert.ok(h.recorded_at >= t0 && h.recorded_at <= t1, 'actual recording time');
    assert.deepEqual([h.reported_defect, h.requested_outcome, h.private_notes], [c.reported_defect, c.requested_outcome, c.private_notes]);
  }
  assert.equal(db.prepare('SELECT revision FROM c02_remedy_revisions WHERE case_id=?').pluck().get(reviewed), 3);
  assert.equal(db.prepare("SELECT COUNT(*) FROM c02_remedy_revisions WHERE reported_defect IN ('First defect text','Second defect text')").pluck().get(), 0, 'missing earlier text is not invented');
  assert.equal(verifyC02Schema(db), 6);
  assert.equal(installC02Schema(db), 6, 'reinstall is a verified no-op');
  assert.equal(db.prepare('SELECT COUNT(*) FROM c02_remedy_revisions').pluck().get(), 2);

  // Direct writes to history, with the writer pragmas.
  const refused = (sql, ...args) => assert.throws(() => db.prepare(sql).run(...args), /immutable|conflicts with case history|constraint/i, sql);
  refused('UPDATE c02_remedy_revisions SET private_notes=? WHERE case_id=?', 'changed', fresh);
  refused('UPDATE c02_remedy_revisions SET recorded_by=? WHERE case_id=?', 'someone', fresh);
  refused('DELETE FROM c02_remedy_revisions WHERE case_id=?', fresh);
  refused('INSERT OR REPLACE INTO c02_remedy_revisions SELECT organisation_id,case_id,revision,recorded_by,recorded_at,reported_defect,requested_outcome,? FROM c02_remedy_revisions WHERE case_id=?', 'replaced', fresh);
  refused('INSERT INTO c02_remedy_revisions SELECT * FROM c02_remedy_revisions WHERE case_id=? ON CONFLICT DO UPDATE SET private_notes=?', fresh, 'upserted');
  refused('INSERT INTO c02_remedy_revisions SELECT organisation_id,case_id,revision+1,recorded_by,recorded_at,reported_defect,requested_outcome,private_notes FROM c02_remedy_revisions WHERE case_id=?', fresh);
  refused("INSERT INTO c02_remedy_revisions VALUES (?,?,0,'x','now','a','b','c')", O.org, fresh);
  refused("INSERT INTO c02_remedy_revisions VALUES (?,?,1,'x','now',?,'b','c')", O.org, fresh, 'x'.repeat(1001));
  refused("INSERT INTO c02_remedy_revisions VALUES ('other-org',?,2,'x','now','a','b','c')", fresh);
  refused('DELETE FROM c02_remedy_cases WHERE id=?', fresh);
  // Without the writer pragmas (an unrestricted external connection): history rows stay immutable.
  db.pragma('foreign_keys = OFF'); db.pragma('recursive_triggers = OFF');
  refused('UPDATE c02_remedy_revisions SET private_notes=? WHERE case_id=?', 'changed', fresh);
  refused('DELETE FROM c02_remedy_revisions WHERE case_id=?', fresh);
  refused('INSERT OR REPLACE INTO c02_remedy_revisions SELECT * FROM c02_remedy_revisions WHERE case_id=?', fresh);
  db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
  assert.deepEqual(db.prepare('SELECT * FROM c02_remedy_revisions ORDER BY case_id').all(), hist);
  // [v6 successor] Version 6 adds current-case guards: the direct text change (UPDATE or same-key REPLACE), which
  // version 5 accepted and only detected, is now refused.
  { const d = fixture('bypass'); v4.installC02Schema(d); seedOrder(d); v4Case(d, 'Bypass defect', []); installC02Schema(d);
    assert.throws(() => d.prepare("UPDATE c02_remedy_cases SET private_notes='silently changed'").run(), /revision is invalid|FOREIGN KEY/);
    assert.throws(() => d.prepare("UPDATE c02_remedy_cases SET private_notes='silently changed',revision=revision+1").run(), /FOREIGN KEY/);
    assert.equal(verifyC02Schema(d), 6);
    d.close(); }
  { const d = fixture('replace'); v4.installC02Schema(d); seedOrder(d); v4Case(d, 'Replace defect', []); installC02Schema(d);
    const row = d.prepare('SELECT * FROM c02_remedy_cases').get();
    assert.throws(() => d.prepare(`INSERT OR REPLACE INTO c02_remedy_cases VALUES (${Object.keys(row).map(() => '?').join(',')})`).run(...Object.values({ ...row, reported_defect: 'Replaced through REPLACE' })), /cannot be replaced/);
    assert.equal(d.prepare('SELECT reported_defect FROM c02_remedy_cases').pluck().get(), 'Replace defect', '[v6 successor] REPLACE on the current case is prevented');
    assert.equal(verifyC02Schema(d), 6);
    // A writer that changes the case and appends a matching row with an arbitrary actor is indistinguishable from the application.
    const r2 = d.prepare('SELECT * FROM c02_remedy_cases').get();
    d.transaction(() => { // [v6 successor] the deferred obligation requires both writes in one transaction
      d.prepare("UPDATE c02_remedy_cases SET reported_defect='Forged text',revision=revision+1").run();
      d.prepare("INSERT INTO c02_remedy_revisions VALUES (?,?,?,'forged-actor','2000-01-01',?,?,?)").run(r2.organisation_id, r2.id, r2.revision + 1, 'Forged text', r2.requested_outcome, r2.private_notes);
    })();
    assert.equal(verifyC02Schema(d), 6, 'consistent forged history passes verification (external writer, D1)');
    d.close(); }
  // Version 3 upgrades through 4 and 5 in one transaction.
  { const v3 = await legacyInstaller('OPRUN_C02_V3_TREE'); const d = fixture('v3'); v3.installC02Schema(d);
    assert.equal(d.prepare('SELECT version FROM c02_schema').pluck().get(), 3);
    assert.equal(installC02Schema(d), 6); assert.equal(verifyC02Schema(d), 6); d.close(); }
  // An installation from nothing reaches version 5 directly.
  { const d = fixture('new'); assert.equal(installC02Schema(d), 6); assert.equal(d.prepare("SELECT version FROM c02_schema").pluck().get(), 6); d.close(); }
  // Through the owner route, the migrated case shows the migration actor and the unavailable earlier history.
  db.close();
  { const live = open(s.dbPath); v4.installC02Schema(live); seedOrder(live); const id = v4Case(live, 'Route defect', ['Route defect revised']); installC02Schema(live); live.close();
    const r = await s.call('GET', `${REMEDY}/${id}`, { cookie: O.cookie });
    assert.equal(r.status, 200, r.text);
    assert.equal(r.json.earlier_history_unavailable, true);
    assert.deepEqual(r.json.history.map((h) => [h.revision, h.source, h.recorded_by]), [[2, 'migration', 'system:c02-v5-migration']]);
    const f = await s.call('GET', `${REMEDY}/${fresh}`, { cookie: O.cookie });
    assert.equal(f.status, 404, 'cases in other databases are not visible'); }
});

// ---------------------------------------------------------------- remedy authority and privacy
test('Remedy authority and privacy: owner-only routes revalidate membership, entitlement, session and tenant; stale revisions, concurrent reviews from two processes, conflicting fingerprints and replay never duplicate history; changed text appends, unchanged text and status changes do not; responses are no-store; private history never reaches exports, ordinary logs, audit metadata, receipts, staff views, search or AI receptionist knowledge; restore and replay keep exactly the same history', { timeout: 400000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c70-remedy@c70.example.test');
  const B = await tenant(s, 'c70-remedy-foreign@c70.example.test', { label: 'B', abn: '53004085616' });
  const SECRET = 'ZQX-PRIVATE-DEFECT-7731', NOTE = 'ZQX-PRIVATE-NOTE-4410', LATER = 'ZQX-PRIVATE-LATER-9902';
  const q = await A.accepted('Remedy order', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const { orderId } = await draftAndConfirm(A, q, [product(A, q)]);
  const admin = member(s.dbPath, A.o.org, 'admin', 'c70-admin@c70.example.test');
  const manager = member(s.dbPath, A.o.org, 'manager', 'c70-manager@c70.example.test');
  const worker = member(s.dbPath, A.o.org, 'worker', 'c70-worker@c70.example.test');
  const post = (body, actor = A.o, key = randomUUID()) => A.call('POST', REMEDY, body, actor, { 'Idempotency-Key': key }).then((r) => Object.assign(r, { key }));
  const read = (id, actor = A.o) => A.call('GET', `${REMEDY}/${id}`, undefined, actor);
  const history = (id) => A.db.prepare('SELECT revision,recorded_by,reported_defect,requested_outcome,private_notes FROM c02_remedy_revisions WHERE case_id=? ORDER BY revision').all(id);
  const text = { defect: SECRET + ' =HYPERLINK("x")', requestedOutcome: 'Replace the fitting', privateNotes: NOTE };
  // Non-owners and foreign tenants are refused before any write.
  for (const actor of [admin, manager, worker]) assert.equal((await post({ action: 'create', orderId, lineId: null, safetyConcern: false, ...text }, actor)).status, 403, actor.role);
  const foreignCreate = await post({ action: 'create', orderId, lineId: null, safetyConcern: false, ...text }, B.o);
  assert.ok([403, 404].includes(foreignCreate.status), 'foreign owner cannot create against another order');
  assert.doesNotMatch(foreignCreate.text, /ZQX|Synthetic Buyer A/);
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_remedy_cases').pluck().get(), 0);
  assert.equal((await post({ action: 'create', orderId, lineId: null, safetyConcern: true, ...text, organisationId: B.o.org })).status, 400, 'client tenant field refused');
  const created = await post({ action: 'create', orderId, lineId: q.lines[0].id, safetyConcern: true, ...text });
  assert.equal(created.status, 201, created.text);
  const id = created.json.case_id;
  assert.deepEqual(history(id).map((h) => [h.revision, h.recorded_by]), [[1, A.o.uid]], 'initial authored revision');
  // no-store on the case read; non-owners, foreign owners and signed-out callers see nothing.
  const raw = await fetch(s.base + `${REMEDY}/${id}`, { headers: { cookie: A.o.cookie } });
  assert.equal(raw.headers.get('cache-control'), 'no-store');
  for (const actor of [admin, manager, worker]) assert.equal((await read(id, actor)).status, 403);
  assert.equal((await read(id, B.o)).status, 404);
  assert.doesNotMatch((await read(id, B.o)).text, /ZQX/);
  assert.equal((await s.call('GET', `${REMEDY}/${id}`)).status, 401);
  // Unchanged text (after canonical trimming) advances the revision without history.
  const same = await post({ action: 'review', caseId: id, expectedRevision: 1, ...text, privateNotes: '  ' + NOTE + '  ' });
  assert.equal(same.status, 200, same.text);
  assert.equal(history(id).length, 1, 'unchanged text adds no history');
  // Stale revision and conflicting fingerprint.
  assert.equal((await post({ action: 'review', caseId: id, expectedRevision: 1, ...text, privateNotes: LATER })).json.code, 'C02_REMEDY_CHANGED');
  const reviewBody = { action: 'review', caseId: id, expectedRevision: 2, ...text, privateNotes: LATER };
  const key = randomUUID();
  // Two independent processes submit competing reviews at the same expected revision with different keys.
  const child = (body, k) => new Promise((resolve) => {
    const p = spawn(process.execPath, ['-e', `fetch(${JSON.stringify(s.base + REMEDY)},{method:'POST',headers:{origin:${JSON.stringify(s.base)},cookie:${JSON.stringify(A.o.cookie)},'content-type':'application/json','Idempotency-Key':${JSON.stringify(k)}},body:${JSON.stringify(JSON.stringify(body))}}).then(async r=>console.log(r.status))`], { stdio: ['ignore', 'pipe', 'inherit'] });
    let out = ''; p.stdout.on('data', (d) => { out += d; }); p.on('exit', () => resolve(Number(out.trim())));
  });
  const race = (await Promise.all([child(reviewBody, key), child({ ...reviewBody, privateNotes: LATER + ' competing' }, randomUUID())])).sort();
  assert.deepEqual(race, [200, 409], 'exactly one concurrent review wins');
  const h3 = history(id);
  assert.deepEqual(h3.map((h) => h.revision), [1, 3]);
  const winner = h3[1].private_notes;
  assert.ok([LATER, LATER + ' competing'].includes(winner));
  assert.equal(A.db.prepare('SELECT private_notes FROM c02_remedy_cases WHERE id=?').pluck().get(id), winner, 'current case equals latest history');
  // Whichever request won, its key holds a stored receipt: the winner's 200 or the loser's 409 refusal.
  const replay = await post(reviewBody, A.o, key);
  if (winner === LATER) assert.deepEqual(strip(replay.json), { case_id: id, state: 'reviewing', revision: 3 }, 'replay of the winner');
  else assert.equal(replay.json.code, 'C02_REMEDY_CHANGED', 'replay of the stored refusal');
  assert.equal((await post({ ...reviewBody, privateNotes: 'other text' }, A.o, key)).json.code, 'COMMAND_KEY_CONFLICT');
  assert.equal(history(id).length, 2, 'replay and conflicts add nothing');
  // Escalation and resolution are status-only.
  const esc = await post({ action: 'escalate', caseId: id, expectedRevision: 3 });
  assert.equal(esc.status, 200);
  const rev = await post({ action: 'review', caseId: id, expectedRevision: 4, ...text, privateNotes: winner });
  assert.equal(rev.json.state, 'escalated', 'review does not lower an escalated case');
  const res = await post({ action: 'resolve', caseId: id, expectedRevision: 5 });
  assert.equal(res.status, 200);
  assert.equal((await post({ action: 'review', caseId: id, expectedRevision: 6, ...text })).json.code, 'C02_REMEDY_CHANGED', 'resolved cases are closed');
  assert.equal(history(id).length, 2, 'status-only transitions preserve history');
  const view = (await read(id)).json;
  assert.deepEqual(view.history.map((h) => [h.revision, h.source]), [[1, 'authored'], [3, 'authored']]);
  assert.equal(view.earlier_history_unavailable, false);
  assert.equal(view.case.revision, 6);
  // Revalidation before replay: expired entitlement, expired session and revoked membership stop a replay.
  const replayKey = created.key, createBody = { action: 'create', orderId, lineId: q.lines[0].id, safetyConcern: true, ...text };
  A.db.prepare("UPDATE organisation_subscriptions SET status='expired',trial_ends_at='2000-01-01' WHERE organisation_id=?").run(A.o.org);
  assert.notEqual((await post(createBody, A.o, replayKey)).status, 201, 'expired entitlement stops replay');
  A.db.prepare("UPDATE organisation_subscriptions SET status='trialing',trial_ends_at=? WHERE organisation_id=?").run(new Date(Date.now() + 86400000 * 5).toISOString(), A.o.org);
  assert.equal((await post(createBody, A.o, replayKey)).status, 201, 'replay after restoring entitlement');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM c02_remedy_cases').pluck().get(), 1, 'replay never creates a second case');
  // Private text is absent from receipts, audit metadata, governance ledger, exports, search, staff views and logs.
  const blob = JSON.stringify([A.db.prepare('SELECT * FROM c02_commands').all(), A.db.prepare('SELECT * FROM audit_logs').all(), A.db.prepare('SELECT * FROM governance_ledger').all()]);
  assert.doesNotMatch(blob, /ZQX/);
  const full = await A.call('GET', '/api/saas/data-export?format=json');
  assert.equal(full.status, 200, full.text.slice(0, 200));
  assert.doesNotMatch(full.text, /ZQX/, 'full JSON export');
  for (const table of ['c02_remedy_cases', 'c02_orders', 'c02_lines', 'audit_logs', 'business_documents']) {
    const csv = await A.call('GET', `/api/saas/data-export?format=csv&table=${table}`);
    assert.equal(csv.status, 200);
    assert.doesNotMatch(csv.text, /ZQX/, table);
  }
  assert.equal((await A.call('GET', '/api/saas/data-export?format=csv&table=c02_remedy_revisions')).status, 400, 'no history export table');
  for (const actor of [A.o, admin, manager, worker]) {
    const r = await A.call('GET', '/api/saas/search?q=' + encodeURIComponent('ZQX'), undefined, actor);
    assert.doesNotMatch(r.text, /ZQX-PRIVATE/, 'search ' + actor.role);
  }
  for (const actor of [admin, manager]) assert.equal((await A.order(orderId, actor)).status, 403, 'staff cannot open the commercial order');
  const kb = await A.call('POST', '/api/saas/receptionist/knowledge/build', {});
  assert.equal(kb.status, 200, kb.text);
  assert.doesNotMatch(kb.text, /ZQX/, 'AI receptionist knowledge');
  assert.doesNotMatch(s.log(), /ZQX/, 'server log');
  // Restore and replay do not duplicate history.
  A.db.pragma('wal_checkpoint(TRUNCATE)');
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'c70-remedy-'));
  const target = await litestreamCopy(s.dbPath, dir);
  const R = open(target);
  try {
    assert.equal(verifyC02Schema(R), 6);
    assert.deepEqual(R.prepare('SELECT revision,recorded_by,reported_defect,requested_outcome,private_notes FROM c02_remedy_revisions WHERE case_id=? ORDER BY revision').all(id), history(id));
    assert.throws(() => validateC02Startup(R), /completed writer cutover/);
  } finally { R.close(); fs.rmSync(dir, { recursive: true, force: true }); }
  // Session expiry and membership revocation (last, because they end the owner session).
  A.db.prepare("UPDATE memberships SET status='revoked' WHERE organisation_id=? AND user_id=?").run(A.o.org, A.o.uid);
  assert.notEqual((await post(createBody, A.o, replayKey)).status, 201, 'revoked membership stops replay');
  assert.notEqual((await read(id)).status, 200);
  A.db.prepare("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?").run(A.o.org, A.o.uid);
  A.db.prepare("UPDATE user_sessions SET expires_at='2000-01-01T00:00:00.000Z' WHERE user_id=?").run(A.o.uid);
  assert.equal((await post(createBody, A.o, replayKey)).status, 401);
  assert.equal((await read(id)).status, 401);
});

// ---------------------------------------------------------------- finance and reporting
test('Finance and reporting: consolidated drafting, approval and local issue bill delivered quantities only; 90 cents of mixed-cost product evidence stays unposted with no expense or input tax from the sales GST flag; P&L profit and GST net tax are withheld in JSON and CSV for periods reaching the delivery; earlier periods and other tenants are unaffected; discount and repeat-invoice refusals remain, with safe actionable guidance; missing seller ABN is named without disclosing other data and is correctable', { timeout: 400000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c70-fin@c70.example.test', { stock: 2 });
  const B = await tenant(s, 'c70-fin-b@c70.example.test', { label: 'B', abn: '53004085616' });
  const C = await tenant(s, 'c70-fin-c@c70.example.test', { label: 'C', abn: '51824753556x' });
  const key = () => ({ 'Idempotency-Key': randomUUID() });
  const entries = (T) => T.db.prepare('SELECT COUNT(*) FROM organisation_finance_entries WHERE organisation_id=?').pluck().get(T.o.org);
  // Product order 0.8 kg: 0.4 kg delivered at 1.01/kg, a reservation-aware receipt at 1.25/kg, 0.4 kg delivered, 0.2 cancelled.
  const q = await A.accepted('Mixed cost order', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
  const { confirm } = await draftAndConfirm(A, q, [product(A, q)]);
  assert.equal(confirm.status, 200, confirm.text);
  const line = q.lines[0].id, job = confirm.json.work_order_id;
  const d1 = await A.cmd({ action: 'fulfil_product', lineId: line, expectedRevision: confirm.json.revision, quantity: '0.4' });
  assert.equal(d1.status, 200, d1.text);
  assert.ok((await A.call('POST', `/api/saas/stock/items/${A.item}/move`, { kind: 'in', qty: 1, unit_cost: 1.25 }, A.o, key())).status < 300);
  const d2 = await A.cmd({ action: 'fulfil_product', lineId: line, expectedRevision: d1.json.revision, quantity: '0.4' });
  assert.equal(d2.status, 200, d2.text);
  const c = await A.cmd({ action: 'cancel', lineId: line, expectedRevision: d2.json.revision, quantity: '0.2' });
  assert.equal(c.status, 200, c.text);
  assert.equal(c.json.state, 'partially_fulfilled_remainder_cancelled');
  const costs = A.db.prepare("SELECT m.unit_cost_cents,m.qty FROM c02_fulfilments f JOIN stock_moves m ON m.id=f.movement_id WHERE f.line_id=? ORDER BY m.rowid").all(line);
  assert.deepEqual(costs, [{ unit_cost_cents: 101, qty: -0.4 }, { unit_cost_cents: 125, qty: -0.4 }]);
  assert.equal(Math.round(costs.reduce((a, r) => a + r.unit_cost_cents * -r.qty, 0)), 90, '90 cents of cost evidence');
  const before = entries(A);
  // Staff without Finance cannot draft; a foreign owner cannot see the job.
  assert.equal((await B.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: c.json.revision }, B.o, key())).status, 404);
  const draft = await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: c.json.revision }, A.o, key());
  assert.equal(draft.status, 201, draft.text);
  const inv = draft.json.invoice_id;
  const fl = A.db.prepare('SELECT quantity,ex_cents,gst_cents FROM fin_lines WHERE document_id=?').all(inv);
  assert.deepEqual(fl, [{ quantity: 0.8, ex_cents: 800, gst_cents: 80 }], 'delivered quantity only');
  assert.equal((await A.call('POST', `/api/saas/finance/jobs/${job}/draft-invoice`, { revision: c.json.revision }, A.o, key())).status, 409, 'one consolidated draft');
  const docRev = () => A.db.prepare('SELECT revision FROM tenant_documents WHERE id=?').pluck().get(inv);
  assert.equal((await A.call('POST', `/api/saas/finance/documents/${inv}/approve`, { revision: docRev() }, A.o, key())).status, 200);
  const issued = await A.call('POST', `/api/saas/finance/documents/${inv}/issue`, { revision: docRev() }, A.o, key());
  assert.equal(issued.status, 200, issued.text);
  assert.equal(A.db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(inv), 'issued');
  assert.equal(entries(A), before, 'no expense or input-tax entry');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM communication_deliveries').pluck().get(), 0, 'no dispatch');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM job_payments WHERE organisation_id=?').pluck().get(A.o.org), 0, 'no payment');
  assert.deepEqual(A.db.prepare('SELECT materials_cents,completed_at FROM work_orders WHERE id=?').get(job), { materials_cents: 0, completed_at: null });
  // The sales GST flag does not change cost evidence or create purchase tax.
  A.db.prepare('UPDATE work_orders SET gst_applies=1-gst_applies WHERE id=?').run(job);
  assert.equal(entries(A), before);
  // Reports.
  const range = `from=2000-01-01&to=${shift(400)}`;
  const net = (r) => ('net_gst_cents' in r ? r.net_gst_cents : r.net_tax_cents);
  const gst = (await A.call('GET', `/api/saas/finance/reports/gst?${range}`)).json.report;
  assert.equal(gst.costing_status, 'purchase_tax_unresolved');
  assert.equal(gst.purchase_tax_complete, false);
  assert.equal(net(gst), null);
  assert.equal(gst['1A_gst_on_sales_cents'] ?? gst.tax_on_sales_cents, 80, 'recorded sales tax still shown');
  const csv = (await A.call('GET', `/api/saas/finance/reports/gst.csv?${range}`)).text;
  assert.match(csv, /purchase_tax_unresolved/);
  assert.doesNotMatch(csv, /Net tax,\s*-?\d/, 'no numeric net tax');
  const pl = (await A.call('GET', `/api/saas/finance/reports/pl?${range}`)).json.report;
  assert.equal(pl.profit_cents, null);
  assert.equal(pl.costing_status, 'purchase_tax_unresolved');
  const early = (await A.call('GET', '/api/saas/finance/reports/gst?from=2000-01-01&to=2000-12-31')).json.report;
  assert.equal(early.costing_status, undefined, 'earlier period unaffected');
  const other = (await B.call('GET', `/api/saas/finance/reports/gst?${range}`)).json.report;
  assert.equal(other.costing_status, undefined, 'other tenant unaffected');
  assert.equal(typeof net(other), 'number');
  // Fixed discount remains refused with guidance; nothing is prorated.
  const dq = await A.accepted('Discounted order', [{ description: 'Copper fittings', quantity: 0.5, unit_price: 10, discount: 1, tax_code: 'GST' }]);
  const dc = await draftAndConfirm(A, dq, [product(A, dq)]);
  assert.equal(dc.confirm.status, 200, dc.confirm.text);
  const dd = await A.cmd({ action: 'fulfil_product', lineId: dq.lines[0].id, expectedRevision: dc.confirm.json.revision, quantity: '0.5' });
  assert.equal(dd.status, 200, dd.text);
  const refused = await A.call('POST', `/api/saas/finance/jobs/${dc.confirm.json.work_order_id}/draft-invoice`, { revision: dd.json.revision }, A.o, key());
  assert.equal(refused.status, 409);
  assert.equal(refused.json.code, 'C02_FINANCE_RECONCILIATION_REQUIRED');
  assert.equal(refused.json.reason, 'fixed_discount');
  assert.match(refused.json.error, /verify the original discount/);
  assert.equal(A.db.prepare("SELECT COUNT(*) FROM tenant_documents WHERE organisation_id=? AND kind='invoice' AND work_order_id=?").pluck().get(A.o.org, dc.confirm.json.work_order_id), 0);
  // Missing seller ABN: named, safe, correctable.
  const cq = await C.accepted('ABN check order', [{ description: 'Copper fittings', quantity: 0.5, unit_price: 10, tax_code: 'GST' }]);
  const cc = await draftAndConfirm(C, cq, [product(C, cq)]);
  const cd = await C.cmd({ action: 'fulfil_product', lineId: cq.lines[0].id, expectedRevision: cc.confirm.json.revision, quantity: '0.5' });
  const cdraft = await C.call('POST', `/api/saas/finance/jobs/${cc.confirm.json.work_order_id}/draft-invoice`, { revision: cd.json.revision }, C.o, key());
  assert.equal(cdraft.status, 201, cdraft.text);
  const cinv = cdraft.json.invoice_id, crev = () => C.db.prepare('SELECT revision FROM tenant_documents WHERE id=?').pluck().get(cinv);
  const abandon = await C.call('POST', `/api/saas/finance/documents/${cinv}/cancel`, { reason: 'Abandon this draft' });
  assert.equal(abandon.status, 409, 'a consolidated draft cannot be abandoned through Finance (finding C5)');
  assert.equal(C.db.prepare('SELECT status FROM tenant_documents WHERE id=?').pluck().get(cinv), 'draft');
  assert.equal((await C.call('POST', `/api/saas/finance/documents/${cinv}/approve`, { revision: crev() }, C.o, key())).status, 200);
  const blocked = await C.call('POST', `/api/saas/finance/documents/${cinv}/issue`, { revision: crev() }, C.o, key());
  assert.equal(blocked.status, 409, blocked.text);
  assert.equal(blocked.json.code, 'C02_SELLER_ABN_REQUIRED');
  assert.match(blocked.json.error, /seller ABN/);
  assert.doesNotMatch(blocked.text, /Synthetic (Buyer|Supplies) [AB]|51824753556|53004085616|buyer-a@/, 'no other or foreign data');
  C.db.prepare('UPDATE organisations SET abn=? WHERE id=?').run('83914571673', C.o.org); // synthetic ABN corrected
  const retry = await C.call('POST', `/api/saas/finance/documents/${cinv}/issue`, { revision: crev() }, C.o, key());
  assert.equal(retry.status, 200, retry.text);
});

// ---------------------------------------------------------------- service paths
test('Service-path acceptance: product anchors stay out of work-order lists, worker eligibility and offers, media, calendar, allocation counts, completion, legacy invoicing, customer relinking, review requests, search job results and AI receptionist service knowledge, while customer and commercial history keep the product sale', { timeout: 300000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const A = await tenant(s, 'c70-svc@c70.example.test', { stock: 10 });
  const anchors = [];
  for (let i = 0; i < 3; i++) {
    const q = await A.accepted('Bulk copper delivery', [{ description: 'Copper fittings', quantity: 1, unit_price: 10, tax_code: 'GST' }]);
    const { confirm } = await draftAndConfirm(A, q, [product(A, q)]);
    assert.equal(confirm.status, 200, confirm.text);
    anchors.push({ job: confirm.json.work_order_id, quote: q.id });
  }
  const job = anchors[0].job;
  const list = (await A.call('GET', '/api/saas/work-orders')).json.jobs;
  assert.equal(list.some((j) => anchors.some((a) => a.job === j.id)), false, 'work-order list');
  assert.equal((await A.call('GET', `/api/saas/work-orders/${job}/eligible`)).status, 409, 'eligibility');
  assert.equal((await A.call('POST', `/api/saas/work-orders/${job}/offer`, {})).status, 409, 'offers');
  assert.equal(A.db.prepare('SELECT COUNT(*) FROM job_offers WHERE work_order_id=?').pluck().get(job), 0);
  assert.equal((await A.call('GET', `/api/saas/work-orders/${job}/media`)).status, 404, 'media');
  assert.equal((await A.call('POST', `/api/saas/work-orders/${job}/media-reason`, { stage: 'before', reason_code: 'not_applicable' })).status, 404, 'media reason');
  assert.equal((await A.call('PUT', `/api/saas/work-orders/${job}/customer`, { customer_id: null })).status, 409, 'customer relink');
  assert.ok((await A.call('POST', `/api/saas/pipeline/jobs/${job}/complete`, {})).status >= 400, 'service completion');
  assert.ok((await A.call('POST', `/api/saas/pipeline/jobs/${job}/invoice`, {})).status >= 400, 'legacy invoicing');
  assert.ok((await A.call('POST', `/api/saas/pipeline/jobs/${job}/review-request`, { channels: [] })).status >= 400, 'review request');
  assert.equal(A.db.prepare('SELECT completed_at FROM work_orders WHERE id=?').pluck().get(job), null);
  const cal = await A.call('GET', `/api/saas/calendar?from=2000-01-01&to=${shift(400)}`);
  assert.doesNotMatch(cal.text, new RegExp(anchors.map((a) => a.job).join('|')), 'calendar');
  const dash = (await A.call('GET', '/api/saas/dashboard')).json;
  assert.equal(dash.metrics?.jobs ?? 0, 0, 'allocation counts');
  const search = (await A.call('GET', '/api/saas/search?q=' + encodeURIComponent('Bulk copper'))).json.results;
  assert.equal(search.some((r) => r.type === 'job'), false, 'search job results');
  assert.equal(search.filter((r) => r.type === 'product_order').length, 3, 'search keeps product orders');
  const kb = await A.call('POST', '/api/saas/receptionist/knowledge/build', {});
  assert.equal(kb.status, 200, kb.text);
  assert.doesNotMatch(kb.text, /Bulk copper delivery/, 'AI service knowledge excludes product titles');
  // Customer history keeps the product sales, but presents them through the service-job list (finding E8).
  const cust = (await A.call('GET', `/api/saas/customers/${A.customer}`)).json;
  const shown = cust.jobs.filter((j) => anchors.some((a) => a.job === j.id));
  assert.equal(shown.length, 3, 'customer history includes the product anchors');
  assert.deepEqual([...new Set(shown.map((j) => j.status))], ['product_fulfilment']);
  // Finance keeps the job relationship.
  const hub = (await A.call('GET', '/api/saas/finance/hub')).json;
  assert.ok(JSON.stringify(hub).includes(job), 'Finance hub keeps the billing anchor');
});
