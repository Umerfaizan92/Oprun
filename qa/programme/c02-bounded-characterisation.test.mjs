// Claude PRG-05C-C02 characterisation (Checkpoint 067). NOT part of the acceptance totals. Each test reproduces a
// finding recorded in docs/programme/CLAUDE-PRG05C-C02-BOUNDED-ACCEPTANCE.md and passes while it is present.
//   B1  No application route produces a quote that C02 draft ingress accepts (accepted and issued).
//   B2  Product fulfilment is allowed before a billing anchor; the anchor is then refused, so the order cannot be billed.
//   D1  A connection with the writer pragmas off can REPLACE a product anchor (external writer fencing dependency).
//   E1  The GST report carries no unresolved-costing status while P&L withholds profit.
//   E2  Product anchors appear as "jobs" in workspace search and in AI receptionist history and knowledge queries.
//   E3  Product-line command receipts return revision as a string; the route requires a number.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset. Synthetic local data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import Database from 'better-sqlite3';
import { installC02Schema } from '../../src/c02-schema.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const OPS = '/api/saas/pipeline/commercial-operations';

test('C02 characterisation: B1, B2, D1, E1, E2 and E3', { timeout: 240000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'c67-char@c67.example.test' });
  const db = new Database(s.dbPath); db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
  t.after(() => db.close());
  const call = (m, u, body, headers = {}) => s.call(m, u, { cookie: o.cookie, body, headers });
  const cmd = (body) => call('POST', OPS, body, { 'Idempotency-Key': randomUUID() });
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn='51824753556' WHERE id=?").run(o.org);
  await call('PUT', '/api/saas/finance/settings', { gst_registered: true, prices_include_gst: false, accounting_basis: 'accrual', bas_period: 'quarterly', quote_valid_days: 30, deposit_percent: 0 });
  const { session } = (await call('GET', '/api/saas/onboarding/interview')).json;
  await call('PUT', '/api/saas/onboarding/interview/answers/business_activities', { value: 'products: Retail parts', state: 'answered', revision: session.revision });
  const d = (await call('GET', '/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan = (await call('POST', '/api/saas/workspace-configuration/adaptive-proposal/approve', { consent: true, expected_revision: d.current.revision, expected_context: d.current.context, proposal_token: d.proposal.proposal_token })).json;
  const act = plan.configuration.activities[0];
  const customer = (await call('POST', '/api/saas/customers', { name: 'Characterisation Buyer' })).json.id;
  const item = (await call('POST', '/api/saas/stock/items', { name: 'Brass valve', unit: 'each', cost: 2 })).json.id;
  await call('POST', `/api/saas/stock/items/${item}/move`, { kind: 'in', qty: 10, unit_cost: 2 });
  installC02Schema(db);
  assert.equal((await call('POST', `/api/saas/stock/items/${item}/operations`, { action: 'enroll', unit: 'each', quantumAtoms: 1000000 }, { 'Idempotency-Key': randomUUID() })).status, 201);
  const newQuote = async (title) => {
    const q = await call('POST', '/api/saas/finance/documents', { kind: 'quote', title, customer_id: customer, lines: [{ description: 'Brass valve', quantity: 1, unit_price: 20, tax_code: 'GST' }] });
    return q.json.document.id;
  };

  // B1: approve -> accept leaves the quote unissued; approve -> issue makes it "sent", which cannot be accepted.
  const q1 = await newQuote('Accepted but not issued');
  await call('POST', `/api/saas/finance/documents/${q1}/approve`, { revision: 1 });
  assert.equal((await call('POST', `/api/saas/business-hub/quote/${q1}/accept`, { revision: 1, evidence: 'Customer accepted by phone today' })).status, 200);
  assert.deepEqual(db.prepare('SELECT status,issued_at FROM tenant_documents WHERE id=?').get(q1), { status: 'accepted', issued_at: null });
  assert.equal((await cmd({ action: 'draft', quoteId: q1, quoteRevision: 1 })).json.code, 'C02_QUOTE_REVIEW_REQUIRED', 'B1: accepted quote refused');
  const q2 = await newQuote('Issued but not acceptable');
  await call('POST', `/api/saas/finance/documents/${q2}/approve`, { revision: 1 });
  await call('POST', `/api/saas/finance/documents/${q2}/issue`, {});
  assert.equal((await call('POST', `/api/saas/business-hub/quote/${q2}/accept`, { revision: 1, evidence: 'Customer accepted by phone today' })).status, 409, 'B1: an issued quote cannot be accepted');
  assert.equal((await cmd({ action: 'draft', quoteId: q2, quoteRevision: 1 })).json.code, 'C02_QUOTE_REVIEW_REQUIRED', 'B1: issued quote refused');

  // B2 and E3: fulfil before anchoring, then the anchor is refused and nothing can bill the order.
  db.prepare("UPDATE tenant_documents SET status='accepted' WHERE id=?").run(q2); // seeded state, as in the acceptance suite
  const draft = await cmd({ action: 'draft', quoteId: q2, quoteRevision: 1 });
  const line = db.prepare('SELECT id FROM fin_lines WHERE document_id=?').get(q2).id;
  const confirm = await cmd({ action: 'confirm', orderId: draft.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: line, itemId: item, kind: 'product', attribution: { revision: plan.revision, activityId: act.key, packId: act.pack_key } }] });
  assert.equal(typeof confirm.json.revision, 'number');
  const fulfil = await cmd({ action: 'fulfil_product', lineId: line, expectedRevision: confirm.json.revision, quantity: '1' });
  assert.equal(fulfil.status, 200, 'B2: fulfilment accepted without a billing anchor');
  assert.equal(typeof fulfil.json.revision, 'string', 'E3: revision returned as a string');
  assert.equal((await cmd({ action: 'fulfil_product', lineId: line, expectedRevision: fulfil.json.revision, quantity: '0' })).json.code, 'C02_INVALID_COMMAND', 'E3: echoing the receipt revision is rejected');
  const anchor = await cmd({ action: 'anchor', orderId: draft.json.order_id, expectedRevision: Number(fulfil.json.revision) });
  assert.deepEqual([anchor.status, anchor.json.code], [409, 'C02_BILLING_ANCHOR_INELIGIBLE'], 'B2: anchor refused after fulfilment');
  assert.equal(db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').get(draft.json.order_id).billing_job_id, null, 'B2: no job, so no Finance draft entry point');

  // A billed product anchor for the remaining checks.
  const q3 = await newQuote('Anchored order');
  await call('POST', `/api/saas/finance/documents/${q3}/approve`, { revision: 1 });
  await call('POST', `/api/saas/finance/documents/${q3}/issue`, {});
  db.prepare("UPDATE tenant_documents SET status='accepted' WHERE id=?").run(q3);
  const d3 = await cmd({ action: 'draft', quoteId: q3, quoteRevision: 1 });
  const l3 = db.prepare('SELECT id FROM fin_lines WHERE document_id=?').get(q3).id;
  const c3 = await cmd({ action: 'confirm', orderId: d3.json.order_id, expectedRevision: 1, quoteRevision: 1, bindings: [{ lineId: l3, itemId: item, kind: 'product', attribution: { revision: plan.revision, activityId: act.key, packId: act.pack_key } }] });
  const a3 = await cmd({ action: 'anchor', orderId: d3.json.order_id, expectedRevision: c3.json.revision });
  assert.equal(a3.status, 201);
  const job = a3.json.work_order_id;
  const order3 = db.prepare('SELECT revision FROM c02_orders WHERE id=?').get(d3.json.order_id).revision;
  assert.equal((await cmd({ action: 'fulfil_product', lineId: l3, expectedRevision: order3, quantity: '1' })).status, 200);

  // E1: P&L withholds profit; the GST report has no unresolved status.
  const pl = (await call('GET', '/api/saas/finance/reports/pl?from=2000-01-01&to=2100-01-01')).json.report;
  const gst = (await call('GET', '/api/saas/finance/reports/gst?from=2000-01-01&to=2100-01-01')).json.report;
  assert.equal(pl.costing_status, 'purchase_tax_unresolved');
  assert.equal(JSON.stringify(gst).includes('purchase_tax_unresolved'), false, 'E1: GST report does not disclose unresolved purchase tax');

  // E2: workspace search lists the product anchor as a job; AI receptionist queries select it too.
  const search = (await call('GET', '/api/saas/search?q=Anchored')).json.results;
  assert.ok(search.some((r) => r.type === 'job' && r.id === job), 'E2: product anchor in job search');
  const internal = fs.readFileSync(new URL('../../src/comms/receptionist-internal.js', import.meta.url), 'utf8');
  const knowledge = fs.readFileSync(new URL('../../src/comms/receptionist-knowledge.js', import.meta.url), 'utf8');
  const history = db.prepare("SELECT title FROM work_orders WHERE organisation_id=? AND customer_id=? AND status<>'cancelled' ORDER BY COALESCE(start_at,created_at) DESC LIMIT 3").all(o.org, customer);
  assert.ok(internal.includes("SELECT title,start_at,created_at FROM work_orders WHERE organisation_id=? AND customer_id=? AND status<>'cancelled'") && history.some((r) => r.title === 'Anchored order'), 'E2: caller history query selects the product anchor');
  assert.ok(knowledge.includes("SELECT title,address,estimated_hours FROM work_orders WHERE organisation_id=? AND created_at>=? AND status<>'cancelled'"), 'E2: knowledge query has no product exclusion');

  // D1: without recursive_triggers, REPLACE removes the product discriminator.
  const external = new Database(s.dbPath);
  try {
    external.pragma('foreign_keys = OFF');
    assert.equal(external.pragma('recursive_triggers', { simple: true }), 0);
    external.prepare(`INSERT OR REPLACE INTO work_orders (id,organisation_id,title,customer_id,start_at,created_at,updated_at) VALUES (?,?,'Replaced',?,'2030-01-01','now','now')`).run(job, o.org, customer);
  } finally { external.close(); }
  assert.equal(db.prepare('SELECT product_order_id FROM work_orders WHERE id=?').get(job).product_order_id, null, 'D1: external writer bypass');
});
