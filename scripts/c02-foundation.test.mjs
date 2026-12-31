import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { randomUUID } from 'node:crypto';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';
import { installC02Schema, validateC02Startup, verifyC02Schema } from '../src/c02-schema.js';
import { atomsToLegacyQuantity, legacyQuantityToAtoms, parseQuantityAtoms, sumQuantityAtoms } from '../src/c02-quantity.js';

import { C02BusinessConflict, executeC02Command } from '../src/c02-commands.js';
import { countC02Stock, moveC02Stock, mutateC02ProductLine } from '../src/c02-stock.js';
import { verifyAuditChain } from '../src/db.js';
import { executeC02Remedy } from '../src/c02-remedy.js';
import { resolveC02BillingAnchor } from '../src/c02-billing-anchor.js';
import { bindC02ServiceBooking, confirmC02Order, recordC02ServiceFulfilment } from '../src/c02-commercial.js';
import { resolveC02Attribution } from '../src/c02-attribution.js';

const configure = db => {
  db.pragma('foreign_keys = ON');
  db.pragma('recursive_triggers = ON');
};
const schema = db => db.prepare("SELECT name,type,sql FROM sqlite_schema WHERE name GLOB 'c02_*' ORDER BY name").all();

test('C02 quantities preserve explicit quanta and fail closed on legacy residue and overflow', () => {
  assert.equal(parseQuantityAtoms('2', { quantum: 1_000_000n }), 2_000_000n);
  assert.equal(parseQuantityAtoms('0.125', { quantum: 1_000n }), 125_000n);
  assert.equal(parseQuantityAtoms('3.004', { quantum: 1_000n }), 3_004_000n);
  assert.equal(parseQuantityAtoms('0.000001'), 1n);
  assert.equal(parseQuantityAtoms('0', { allowZero: true }), 0n);
  for (const value of ['0', '1e-3', '0.0000001', '10000000.000001', '+1', '-1', 'Infinity', ' 1', '1 ', '1.0000000', '1,2', 1]) {
    assert.throws(() => parseQuantityAtoms(value), RangeError);
  }
  assert.throws(() => parseQuantityAtoms('0.5', { quantum: 1_000_000n }), RangeError);
  assert.throws(() => parseQuantityAtoms('1', { quantum: 0n }), RangeError);
  const values = [0.1, 0.2, 1.2, -0.125, -0];
  const atoms = values.map(value => legacyQuantityToAtoms(value, 1_000n));
  assert.equal(sumQuantityAtoms(atoms), 1_375_000n);
  for (const [index, value] of values.entries()) assert.equal(atomsToLegacyQuantity(atoms[index]), value || 0);
  for (const value of [0.3 - 0.1, 0.0000001, Number.POSITIVE_INFINITY, 10_000_001]) {
    assert.throws(() => legacyQuantityToAtoms(value), RangeError);
  }
  assert.throws(() => sumQuantityAtoms([BigInt(Number.MAX_SAFE_INTEGER), 1n]), RangeError);
  assert.throws(() => sumQuantityAtoms([-BigInt(Number.MAX_SAFE_INTEGER), -1n]), RangeError);
});

test('C02 installer preserves legacy data, validates exact schema, and restores an empty extension', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'c02-stage-a-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'legacy.sqlite');
  const legacy = await startServer({ DATABASE_PATH: file });
  let tenant;
  try {
    ({ org: tenant } = await seedOwner({ ...legacy, dbPath: file }));
  } finally {
    await legacy.stop();
  }
  const db = new Database(file);
  try {
    configure(db);
    const organisations = db.prepare('SELECT * FROM organisations ORDER BY id').all();
    db.prepare("INSERT INTO stock_items(id,organisation_id,name,created_at,updated_at) VALUES ('legacy',?,'Legacy item','now','now')").run(tenant);
    db.prepare("INSERT INTO stock_moves(id,organisation_id,item_id,kind,qty,created_at) VALUES ('legacy-move',?,'legacy','in',?,'now')").run(tenant, 0.3 - 0.1);
    const stock = db.prepare('SELECT * FROM stock_moves').all();
    assert.equal(verifyC02Schema(db), undefined);
    assert.equal(installC02Schema(db), 7);
    const installed = schema(db);
    assert.equal(installed.filter(object => object.type === 'table').length, 17);
    assert.equal(installC02Schema(db), 7);
    assert.deepEqual(schema(db), installed);
    assert.deepEqual(db.prepare('SELECT * FROM organisations ORDER BY id').all(), organisations);
    assert.deepEqual(db.prepare('SELECT * FROM stock_moves').all(), stock);
    assert.equal(db.prepare('SELECT count(*) FROM c02_stock_profiles').pluck().get(), 0);

    const copy = join(folder, 'restored.sqlite');
    await db.backup(copy);
    const recovered = new Database(copy);
    try {
      configure(recovered);
      assert.equal(verifyC02Schema(recovered), 7);
      assert.deepEqual(schema(recovered), installed);
      assert.deepEqual(recovered.prepare('SELECT * FROM stock_moves').all(), stock);
      const prepare = recovered.prepare("INSERT INTO c02_stock_profiles VALUES (?,'legacy','each',1000000,'owner','now')");
      prepare.run(tenant);
      assert.throws(() => validateC02Startup(recovered), /completed writer cutover/);
      recovered.exec('DROP TRIGGER c02_line_frozen_update');
      assert.throws(() => validateC02Startup(recovered), /C02 schema drift/);
      assert.throws(() => installC02Schema(recovered), /C02 schema drift/);
    } finally {
      recovered.close();
    }
  } finally {
    db.close();
  }
  const restarted = await startServer({ DATABASE_PATH: file });
  try {
    assert.equal((await restarted.call('GET', '/healthz')).status, 200);
  } finally {
    await restarted.stop();
  }
});

test('C02 installation refuses disabled settings, partial objects and rolls back a failed migration', () => {
  const db = new Database(':memory:');
  try {
    db.pragma('foreign_keys = OFF');
    assert.throws(() => installC02Schema(db), /foreign_keys/);
    db.pragma('foreign_keys = ON');
    db.pragma('recursive_triggers = OFF');
    assert.throws(() => installC02Schema(db), /recursive_triggers/);
    configure(db);
    assert.throws(() => installC02Schema(db), /prerequisite schema missing/);
    db.exec(`
      CREATE TABLE organisations (id TEXT PRIMARY KEY);
      CREATE TABLE tenant_documents (organisation_id TEXT, id TEXT, revision INTEGER, work_order_id TEXT);
      CREATE TABLE tenant_customers (organisation_id TEXT, id TEXT);
      CREATE TABLE work_orders (organisation_id TEXT, id TEXT, customer_id TEXT);
      CREATE TABLE stock_items (organisation_id TEXT, id TEXT, unit TEXT);
      CREATE TABLE stock_moves (organisation_id TEXT, id TEXT, item_id TEXT, qty REAL);
      CREATE TABLE fin_lines (organisation_id TEXT, id TEXT, document_id TEXT);
      CREATE TABLE workspace_configuration_revisions (organisation_id TEXT, revision INTEGER);
    `);
    // Missing parent uniqueness causes a late FK check failure, after the DDL and marker.
    assert.throws(() => installC02Schema(db), /foreign key mismatch|legacy work_orders/);
    assert.deepEqual(schema(db), []);
    db.exec('CREATE TABLE c02_orders (id TEXT)');
    assert.throws(() => installC02Schema(db), /C02 schema drift/);
    assert.deepEqual(schema(db).map(object => object.name), ['c02_orders']);
  } finally {
    db.close();
  }
});

test('C02 guarded commands commit or roll back evidence, holdings and receipts together', async t => {
  const folder = mkdtempSync(join(tmpdir(), 'c02-stock-command-'));
  t.after(() => rmSync(folder, { recursive: true, force: true }));
  const file = join(folder, 'original.sqlite');
  const server = await startServer({ DATABASE_PATH: file });
  let owner;
  try { owner = await seedOwner({ ...server, dbPath: file }); }
  finally { await server.stop(); }
  const db = new Database(file);
  t.after(() => db.close());
  configure(db);
  installC02Schema(db);
  const org = owner.org, actor = owner.uid;
  db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,created_at,updated_at) VALUES ('customer',?,'Buyer','now','now')").run(org);
  db.prepare("INSERT INTO stock_items (id,organisation_id,name,unit,cost_cents,created_at,updated_at) VALUES ('sku',?,'Equipment','kg',100,'now','now')").run(org);
  db.prepare("INSERT INTO stock_moves (id,organisation_id,item_id,kind,qty,created_at) VALUES ('opening',?,'sku','in',2,'now')").run(org);
  db.prepare("INSERT INTO c02_stock_profiles VALUES (?,'sku','kg',1000,?,'now')").run(org, actor);

  for (const id of ['a', 'b']) {
    const quote = 'quote-' + id;
    db.prepare(`INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at)
      VALUES (?,?,'quote','customer','Quote','accepted',?,'now','now')`).run(quote, org, actor);
    db.prepare(`INSERT INTO c02_orders(organisation_id,id,quote_id,customer_id,state,created_at,updated_at)
      VALUES (?,?,?,'customer','draft','now','now')`).run(org, id, quote);
    db.prepare(`INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,stock_item_id,description,qty_atoms,unit,
      unit_cents,discount_cents,ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,frozen_at)
      VALUES (?,?,?,0,'product','sku','Equipment',2000000,'kg',100,0,200,0,200,'AUD','FRE','fixture',0,0,'now')`).run(org,id,id);
    db.prepare("UPDATE c02_orders SET state='confirmed',accepted_quote_revision=1,confirmed_at='now' WHERE organisation_id=? AND id=?").run(org,id);
    // Only the delivered fixture needs a billing anchor. Keep b unbound for the binding refusals below.
    if (id !== 'a') continue;
    db.transaction(() => {
      const jobId = 'product-job-' + id;
      db.prepare(`INSERT INTO work_orders (id,organisation_id,title,customer_id,required_workers,status,created_at,updated_at,product_order_id)
        VALUES (?,?,'Product','customer',0,'product_fulfilment','now','now',?)`).run(jobId, org, id);
      db.prepare("UPDATE c02_orders SET billing_job_id=?,billing_anchor_kind='product_fulfilment' WHERE organisation_id=? AND id=?")
        .run(jobId, org, id);
    })();
  }

  let visible = true;
  const run = (kind, payload, key = randomUUID(), apply) => executeC02Command(db, { organisationId: org, actorId: actor, kind, key, payload }, {
    authorize: ({ role }) => role === 'owner' && visible,
    apply: apply ?? (context => payload.itemId ? countC02Stock(db, context, kind, payload) : mutateC02ProductLine(db, context, kind, payload)),
  });
  const holdKey = randomUUID();
  const request = { lineId: 'a', expectedRevision: 1, quantity: '1.5' };
  const held = run('hold', request, holdKey);
  assert.equal(held.status, 200);
  assert.deepEqual(run('hold', { quantity: '1.5', lineId: 'a', expectedRevision: 1 }, holdKey), held);
  assert.equal(run('hold', { ...request, quantity: '1.4' }, holdKey).body.code, 'COMMAND_KEY_CONFLICT');
  visible = false;
  assert.equal(run('hold', request, holdKey).status, 404);
  visible = true;
  assert.equal(run('hold', { lineId: 'b', expectedRevision: 1, quantity: '1' }).body.code, 'C02_STOCK_UNAVAILABLE');

  // A durable refusal can follow local work without committing that work.
  const busyKey = randomUUID();
  const otherConnection = new Database(file);
  try {
    otherConnection.exec('BEGIN IMMEDIATE');
    db.pragma('busy_timeout = 1');
    assert.equal(run('hold', request, busyKey).status, 503);
    otherConnection.exec('ROLLBACK');
    assert.equal(db.prepare('SELECT 1 FROM c02_commands WHERE command_key=?').get(busyKey), undefined);
  } finally {
    otherConnection.close();
  }
  const refusalKey = randomUUID();
  assert.equal(run('hold', { fixture: 'rollback' }, refusalKey, () => {
    db.prepare('UPDATE c02_reservations SET held_atoms=0 WHERE organisation_id=?').run(org);
    throw new C02BusinessConflict('C02_FIXTURE_REFUSAL');
  }).status, 409);
  assert.equal(db.prepare('SELECT held_atoms FROM c02_reservations').pluck().get(), 1500000);
  assert.equal(run('hold', { fixture: 'changed' }, refusalKey).body.code, 'COMMAND_KEY_CONFLICT');
  const failureKey = randomUUID();
  assert.throws(() => run('hold', { fixture: 'fault' }, failureKey, () => {
    db.prepare('UPDATE c02_reservations SET held_atoms=0 WHERE organisation_id=?').run(org);
    throw new Error('injected');
  }), /injected/);
  assert.equal(db.prepare('SELECT 1 FROM c02_commands WHERE command_key=?').get(failureKey), undefined);
  assert.equal(db.prepare('SELECT held_atoms FROM c02_reservations').pluck().get(), 1500000);

  const first = run('stock_count', { itemId: 'sku', quantity: '1.2' });
  assert.equal(first.body.available_atoms, null);
  assert.equal(first.body.ledger_atoms, '2000000');
  const repeated = run('stock_count', { itemId: 'sku', quantity: '1.3' });
  assert.equal(repeated.body.observation_id, first.body.observation_id);
  assert.equal(repeated.body.counted_atoms, '1300000');
  assert.equal(db.prepare('SELECT counted_atoms FROM c02_stock_counts').pluck().get(), 1200000);
  assert.equal(run('fulfil_product', { lineId: 'a', expectedRevision: 2, quantity: '0.5' }).body.code, 'C02_STOCK_RECONCILIATION_REQUIRED');
  assert.equal(run('reconcile_stock', { itemId: 'sku', quantity: '1.4' }).status, 409);
  const restock = { itemId: 'sku', kind: 'in', quantity: '0.25', unitCost: 125, jobId: null, note: null };
  assert.equal(run('stock_move', restock, randomUUID(), context => moveC02Stock(db, context, restock)).body.available_atoms, null);
  assert.equal(db.prepare("SELECT cost_cents FROM stock_items WHERE id='sku'").pluck().get(), 125);

  assert.equal(run('reconcile_stock', { itemId: 'sku', quantity: '1.75' }).body.available_atoms, '250000');
  const deliveryKey = randomUUID();
  const delivery = { lineId: 'a', expectedRevision: 2, quantity: '0.75' };
  const fulfilled = run('fulfil_product', delivery, deliveryKey);
  assert.equal(fulfilled.body.state, 'partially_fulfilled');
  assert.deepEqual(run('fulfil_product', delivery, deliveryKey), fulfilled);
  const cancelled = run('cancel', { lineId: 'a', expectedRevision: 3, quantity: '1.25' });
  assert.equal(cancelled.body.state, 'partially_fulfilled_remainder_cancelled');
  assert.equal(cancelled.body.held_atoms, '0');
  assert.equal(db.prepare('SELECT SUM(qty) FROM stock_moves').pluck().get(), 1);
  assert.equal(db.prepare('SELECT count(*) FROM c02_fulfilments').pluck().get(), 1);
  const remedy = (payload, key = randomUUID()) => executeC02Remedy(db, { organisationId: org, actorId: actor, key }, payload);
  const safeCase = remedy({ action: 'create', orderId: 'a', lineId: 'a', defect: 'Defect fixture',
    requestedOutcome: 'Inspection fixture', privateNotes: 'private-case-marker', safetyConcern: true });
  assert.equal(safeCase.status, 201);
  const escalationKey = randomUUID();
  const escalation = { action: 'escalate', caseId: safeCase.body.case_id, expectedRevision: 1 };
  assert.equal(remedy(escalation, escalationKey).body.state, 'escalated');
  assert.equal(remedy(escalation, escalationKey).body.state, 'escalated');
  assert.equal(db.prepare("SELECT count(*) FROM audit_logs WHERE metadata_json LIKE '%private-case-marker%'").pluck().get(), 0);
  assert.equal(db.prepare("SELECT count(*) FROM c02_commands WHERE result_json LIKE '%private-case-marker%'").pluck().get(), 0);
  assert.equal(remedy({ action: 'create', orderId: 'b', lineId: 'a', defect: 'Mismatch',
    requestedOutcome: 'Check', privateNotes: '', safetyConcern: false }).status, 404);
  const configRevision = db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at)
    VALUES (?,?,1,?,?,'synthetic',?,'now')`);
  const configuration = {
    packs: [{ key: 'pack' }],
    activities: [{ key: 'activity', pack_key: 'pack', label: 'Equipment', operating_context: { declaration: {
      role: 'primary', model: 'hybrid', payer: 'unknown', scope: 'ordinary',
      locations: [{ code: 'Warehouse 12', mode: 'premises', state: 'reported', country: 'AU', region: 'WA' }],
    } } }],
  };
  const meta = JSON.stringify({ composition: { models: [{ activity_key: 'activity', model: 'hybrid' }] } });
  configRevision.run(org, 1, JSON.stringify(configuration), meta, actor);
  const selection = { revision: 1, activityId: 'activity', packId: 'pack', lineKind: 'product', locationOrdinal: 0 };
  const lookup = (tenant = org, input = selection) => db.transaction(() => resolveC02Attribution(db, tenant, input)).immediate();
  const snapshot = lookup();
  assert.deepEqual(snapshot, {
    approved_revision: 1, activity_id: 'activity', pack_id: 'pack', activity_model: 'hybrid',
    location_ordinal: 0, location_label: 'Warehouse 12', operating_country: 'AU', operating_region: 'WA', location_state: 'reported',
  });
  assert.throws(() => lookup('foreign-fixture'), /C02_ACTIVITY_UNAVAILABLE/);
  db.prepare("INSERT INTO stock_items(id,organisation_id,name,unit,created_at,updated_at) VALUES ('other',?,'Other','kg','now','now')").run(org);
  db.prepare("INSERT INTO c02_stock_profiles VALUES (?,'other','kg',1000,?,'now')").run(org, actor);
  db.prepare(`INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at,
    issued_at,ruleset_id,seller_json) VALUES ('multi-quote',?,'quote','customer','Order','accepted',?,'now','now','now','fixture',?)`)
    .run(org, actor, JSON.stringify({ currency: 'AUD', prices_include_gst: false, gst_registered: false }));
  db.prepare(`INSERT INTO c02_orders(organisation_id,id,quote_id,customer_id,state,created_at,updated_at)
    VALUES (?,'multi','multi-quote','customer','draft','now','now')`).run(org);
  const quoteLine = db.prepare(`INSERT INTO fin_lines
    (id,organisation_id,document_id,position,description,quantity,unit_cents,discount_cents,tax_code,ex_cents,gst_cents,inc_cents)
    VALUES (?,?,'multi-quote',?,'Line',0.5,100,0,'FRE',50,0,50)`);
  for (const [position, id] of ['multi-a','multi-b','install'].entries()) quoteLine.run(id, org, position);
  const command = { orderId: 'multi', expectedRevision: 1, quoteRevision: 1, bindings: [
    { lineId: 'multi-a', kind: 'product', itemId: 'sku', attribution: selection },
    { lineId: 'multi-b', kind: 'product', itemId: 'other', attribution: selection },
    { lineId: 'install', kind: 'service', attribution: selection },
  ] };
  const confirm = (key = randomUUID()) => run('confirm', command, key, context => confirmC02Order(db, context, command));
  const rejected = randomUUID();
  assert.equal(confirm(rejected).body.code, 'C02_STOCK_UNAVAILABLE');
  assert.equal(db.prepare("SELECT state FROM c02_orders WHERE id='multi'").pluck().get(), 'draft');
  assert.equal(db.prepare("SELECT COUNT(*) FROM c02_lines WHERE order_id='multi'").pluck().get(), 0);
  assert.equal(db.prepare("SELECT COUNT(*) FROM c02_reservations WHERE line_id='multi-a'").pluck().get(), 0);
  const supply = { ...restock, itemId: 'other', quantity: '1' };
  assert.equal(run('stock_move', supply, randomUUID(), context => moveC02Stock(db, context, supply)).status, 201);
  assert.equal(confirm(rejected).status, 409);
  const accepted = randomUUID();
  const confirmed = confirm(accepted);
  assert.equal(confirmed.body.state, 'reserved');
  assert.deepEqual(confirm(accepted), confirmed);
  assert.equal(db.prepare("SELECT SUM(held_atoms) FROM c02_reservations WHERE line_id LIKE 'multi-%'").pluck().get(), 1000000);
  assert.throws(() => db.prepare("UPDATE c02_lines SET description='changed' WHERE id='multi-a'").run(), /Frozen/);
  const service = { lineId: 'install', expectedRevision: confirmed.body.revision };
  assert.equal(run('fulfil_service', service, randomUUID(), context => recordC02ServiceFulfilment(db, context, service)).body.code, 'C02_SERVICE_EVIDENCE_REQUIRED');
  db.prepare(`INSERT INTO work_orders (id,organisation_id,title,start_at,customer_id,completed_at,created_at,updated_at)
    VALUES ('completed-service',?,'Installation','2030-01-01','customer','2030-01-02','now','now')`).run(org);
  db.prepare(`INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,status,source_id,work_order_id,created_by,created_at,updated_at)
    VALUES ('service-booking',?,'booking','customer','Installation','completed','multi-quote','completed-service',?,'now','now')`).run(org, actor);
  // Owner-approved mixed product-and-service order (CENTRAL-175): the service is fulfilled independently only through
  // the authorised bind_service command, which records the exact service billing anchor (74b78ab6). A bare booking
  // reference is not a billing relationship: fulfilment before binding is refused.
  assert.equal(run('fulfil_service', service, randomUUID(), context => recordC02ServiceFulfilment(db, context, service)).body.code, 'C02_SERVICE_EVIDENCE_REQUIRED');
  const bind = { orderId: 'multi', bookingId: 'service-booking', expectedRevision: service.expectedRevision };
  const bound = run('confirm', bind, randomUUID(), context => bindC02ServiceBooking(db, context, bind));
  assert.deepEqual(bound.body, { order_id: 'multi', booking_id: 'service-booking', work_order_id: 'completed-service', revision: bind.expectedRevision + 1 });
  assert.equal(run('confirm', { ...bind, expectedRevision: bound.body.revision }, randomUUID(), context => bindC02ServiceBooking(db, context, { ...bind, expectedRevision: bound.body.revision })).body.code, 'C02_SERVICE_EVIDENCE_REQUIRED', 'a second binding is refused');
  assert.equal(db.prepare("SELECT SUM(held_atoms) FROM c02_reservations WHERE line_id LIKE 'multi-%'").pluck().get(), 1000000, 'binding leaves product reservations intact');
  service.expectedRevision = bound.body.revision;
  const evidenceKey = randomUUID();
  const record = () => run('fulfil_service', service, evidenceKey, context => recordC02ServiceFulfilment(db, context, service));
  const recorded = record();
  assert.equal(recorded.body.state, 'partially_fulfilled');
  assert.deepEqual(record(), recorded);
  assert.equal(db.prepare("SELECT SUM(held_atoms) FROM c02_reservations WHERE line_id LIKE 'multi-%'").pluck().get(), 1000000);

  configRevision.run(org, 2, '{"activities":[],"packs":[]}', '{}', actor);
  configRevision.run(org, 3, JSON.stringify(configuration), meta, actor);
  assert.throws(() => lookup(), /C02_ACTIVITY_UNAVAILABLE/);
  assert.throws(() => lookup(org, { ...selection, revision: 3 }), /C02_ACTIVITY_UNAVAILABLE/);
  assert.equal(snapshot.approved_revision, 1);
  for (const id of ['job', 'job-without-customer']) {
    db.prepare(`INSERT INTO work_orders(id,organisation_id,title,start_at,customer_id,created_at,updated_at)
      VALUES (?,?,'Synthetic anchor','2030-01-01',?,'now','now')`).run(id, org, id === 'job' ? 'customer' : null);
  }
  const assign = db.prepare('UPDATE c02_orders SET billing_job_id=?,billing_anchor_kind=? WHERE organisation_id=? AND id=?');
  assert.throws(() => assign.run('job', null, org, 'b'), /CHECK constraint|classification/);
  assert.throws(() => assign.run('job-without-customer', 'product_fulfilment', org, 'b'), /Ineligible|classification/);
  assert.throws(() => assign.run('job', 'product_fulfilment', org, 'a'), /Frozen C02 order/);
  assert.throws(() => assign.run('job', 'product_fulfilment', org, 'b'), /classification/);
  assert.throws(() => assign.run('job', 'service', org, 'b'), /classification/);
  // 'multi' already carries the service anchor written by bind_service; it can never be reassigned.
  assert.throws(() => assign.run('job', 'service', org, 'multi'), /Frozen C02 order/);
  assert.deepEqual(resolveC02BillingAnchor(db, org, 'completed-service'), { order_id: 'multi', customer_id: 'customer', kind: 'service' });
  assert.equal(resolveC02BillingAnchor(db, org, 'job'), null);
  assert.equal(resolveC02BillingAnchor(db, 'foreign-fixture', 'completed-service'), null);
  assert.throws(() => assign.run('job', 'product_fulfilment', org, 'multi'), /Frozen C02 order|classification/);
  assert.throws(() => assign.run(null, null, org, 'multi'), /Frozen C02 order/);
  assert.equal(verifyAuditChain(db, org).ok, true);
  db.prepare("UPDATE memberships SET status='revoked' WHERE organisation_id=? AND user_id=?").run(org, actor);
  assert.equal(run('fulfil_product', delivery, deliveryKey).status, 403);
});

test('the existing stock adapter revalidates tenant, entitlement and session before replay', async () => {
  const server = await startServer();
  let db;
  try {
    const owner = await seedOwner(server);
    const other = await seedOwner(server, { email: 'other-stock@example.test' });
    // Populate only this disposable running harness. Real startup still fails
    // closed on a database with enrolments.
    db = new Database(server.dbPath);
    configure(db);
    installC02Schema(db);
    const item = randomUUID();
    db.prepare("INSERT INTO stock_items(id,organisation_id,name,unit,created_at,updated_at) VALUES (?,?,'Cable','m','now','now')").run(item, owner.org);
    db.prepare("INSERT INTO c02_stock_profiles VALUES (?,?,'m',1000,?,'now')").run(owner.org, item, owner.uid);
    const path = '/api/saas/stock/items/' + item + '/move';
    const commandKey = randomUUID();
    const body = { kind: 'in', qty: '1.125', unit_cost: 2 };
    const call = (cookie, data = body) => server.call('POST', path, { cookie, body: data, headers: { 'Idempotency-Key': commandKey } });
    const moved = await call(owner.cookie);
    assert.equal(moved.status, 201, moved.text);
    assert.equal(moved.json.available_atoms, '1125000');
    assert.deepEqual((await call(owner.cookie)).json, moved.json);
    const changed = await call(owner.cookie, { ...body, qty: '1.25' });
    assert.equal(changed.status, 409);
    assert.equal(changed.json.code, 'COMMAND_KEY_CONFLICT');
    assert.equal((await call(other.cookie)).status, 404);
    db.prepare("UPDATE memberships SET role='admin' WHERE organisation_id=? AND user_id=?").run(owner.org, owner.uid);
    db.prepare(`INSERT INTO staff_access_policies
      (organisation_id,user_id,membership_created_at,mode,grants_json,updated_by,updated_at)
      SELECT organisation_id,user_id,created_at,'custom','["stock.read","stock.create","stock.edit"]',user_id,'now'
      FROM memberships WHERE organisation_id=? AND user_id=?`).run(owner.org,owner.uid);
    // Enrolled stock remains owner-only under IND-06 authority.
    const demotedReplay = await call(owner.cookie);
    assert.equal(demotedReplay.status, 404, demotedReplay.text);
    assert.equal(demotedReplay.json.code, 'C02_TARGET_UNAVAILABLE');

    const demotedNew = await server.call('POST', path, {
      cookie: owner.cookie,
      body,
      headers: { 'Idempotency-Key': randomUUID() }
    });

    assert.equal(demotedNew.status, 404, demotedNew.text);
    assert.equal(demotedNew.json.code, 'C02_TARGET_UNAVAILABLE');

    assert.equal(db.prepare(
      'SELECT count(*) FROM stock_moves WHERE organisation_id=? AND item_id=?'
    ).pluck().get(owner.org,item), 1);

    db.prepare(`UPDATE staff_access_policies SET grants_json='["stock.read","stock.create"]' WHERE organisation_id=? AND user_id=?`).run(owner.org,owner.uid);
    assert.ok((await call(owner.cookie)).status >= 400);
    db.prepare("UPDATE memberships SET status='revoked' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
    assert.equal((await call(owner.cookie)).status, 401);
    db.prepare("UPDATE memberships SET status='active',role='owner' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
    db.prepare("UPDATE organisation_subscriptions SET trial_ends_at='2000-01-01T00:00:00Z' WHERE organisation_id=?").run(owner.org);
    assert.ok((await call(owner.cookie)).status >= 400);
    db.prepare("UPDATE organisation_subscriptions SET status='active',payment_status='paid' WHERE organisation_id=?").run(owner.org);
    db.prepare("UPDATE user_sessions SET expires_at='2000-01-01T00:00:00Z' WHERE user_id=?").run(owner.uid);
    assert.equal((await call(owner.cookie)).status, 401);
    assert.equal(db.prepare('SELECT count(*) FROM stock_moves WHERE organisation_id=? AND item_id=?').pluck().get(owner.org,item), 1);
  } finally {
    db?.close();
    await server.stop();
  }
});
