import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync } from 'node:fs';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { createC02ProductAnchor } from '../../src/c02-billing-anchor.js';
import { createC02Draft } from '../../src/c02-commercial.js';
import { executeC02Command } from '../../src/c02-commands.js';
import { readC02BillingEvidence } from '../../src/c02-finance-readiness.js';
import { moveC02Stock, mutateC02ProductLine } from '../../src/c02-stock.js';
import { installC02Schema, validateC02Startup, verifyC02Schema } from '../../src/c02-schema.js';

const open = file => {
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  db.pragma('recursive_triggers = ON');
  return db;
};
const schema = db => db.prepare("SELECT name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name").all();
const legacy = readFileSync(new URL('../../src/c02-schema.sql', import.meta.url), 'utf8');
const makeFixture = async () => {
  const server = await startServer();
  const owner = await seedOwner(server);
  return { server, owner, db: open(server.dbPath) };
};

function order(db, owner, id) {
  const { org, uid } = owner;
  db.prepare("INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at) VALUES (?,?,'quote','buyer','Quote','accepted',?,'now','now')").run(id, org, uid);
  db.prepare("INSERT INTO c02_orders (organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES (?,?,?,'buyer','draft','now','now')").run(org, id, id);
  db.prepare(`INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,stock_item_id,description,qty_atoms,unit,unit_cents,discount_cents,
    ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,frozen_at)
    VALUES (?,?,?,0,'product','sku','Item',1000000,'kg',100,0,100,0,100,'AUD','FRE','test',0,0,'now')`).run(org, id, id);
  db.prepare("UPDATE c02_orders SET state='confirmed',accepted_quote_revision=1,confirmed_at='now' WHERE organisation_id=? AND id=?").run(org, id);
}

function customerAndStock(db, owner) {
  db.prepare("INSERT INTO tenant_customers (id,organisation_id,name,created_at,updated_at) VALUES ('buyer',?,'Buyer','now','now')").run(owner.org);
  db.prepare("INSERT INTO stock_items (id,organisation_id,name,unit,created_at,updated_at) VALUES ('sku',?,'SKU','kg','now','now')").run(owner.org);
  db.prepare("INSERT INTO c02_stock_profiles VALUES (?,'sku','kg',1000,?,'now')").run(owner.org, owner.uid);
}

test('C02 v2 rebuild preserves service associations and rolls back at every material stage', async () => {
  const { server, owner, db } = await makeFixture();
  try {
    db.exec(legacy);
    db.exec("INSERT INTO c02_schema VALUES ('c02',2,'original-install')");
    customerAndStock(db, owner);
    db.prepare("INSERT INTO work_orders (id,organisation_id,title,customer_id,start_at,price_cents,created_at,updated_at) VALUES ('service',?,'Service','buyer','2030-01-01',1234,'then','now')").run(owner.org);
    order(db, owner, 'service-order');
    db.prepare("UPDATE c02_orders SET billing_job_id='service',billing_anchor_kind='service' WHERE organisation_id=? AND id='service-order'").run(owner.org);
    db.prepare("INSERT INTO organisation_finance_entries (id,organisation_id,work_order_id,entry_type,category,occurred_on,created_at,updated_at) VALUES ('existing',?,'service','expense','Materials','2030-01-01','then','now')").run(owner.org);
    const before = schema(db);
    const originalJob = db.prepare('SELECT * FROM work_orders').all();
    const originalExpense = db.prepare('SELECT * FROM organisation_finance_entries').all();
    for (const stage of ['copied', 'replaced', 'objects', 'verified']) {
      assert.throws(() => installC02Schema(db, current => { if (current === stage) throw new Error('injected ' + stage); }), new RegExp('injected ' + stage));
      assert.deepEqual(schema(db), before);
      assert.deepEqual(db.prepare('SELECT * FROM work_orders').all(), originalJob);
      assert.deepEqual(db.prepare('SELECT * FROM organisation_finance_entries').all(), originalExpense);
      assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
      assert.equal(db.pragma('recursive_triggers', { simple: true }), 1);
    }
    db.exec('CREATE INDEX unknown_work_orders ON work_orders(start_at)');
    assert.throws(() => installC02Schema(db), /unexpected work-order dependency/);
    db.exec('DROP INDEX unknown_work_orders');
    assert.equal(installC02Schema(db), 3);
    const reopened = open(server.dbPath);
    try {
      assert.equal(verifyC02Schema(reopened), 3);
      assert.equal(reopened.prepare('SELECT installed_at FROM c02_schema').pluck().get(), 'original-install');
      assert.deepEqual(reopened.prepare('SELECT * FROM work_orders').all(), originalJob.map(row => ({ ...row, product_order_id: null })));
      assert.deepEqual(reopened.prepare('SELECT * FROM organisation_finance_entries').all(), originalExpense);
      assert.throws(() => validateC02Startup(reopened), /completed writer cutover/);
    } finally { reopened.close(); }
  } finally { db.close(); await server.stop(); }
});

test('independent clients create one reciprocal unscheduled anchor and replay it', async () => {
  const { server, owner, db } = await makeFixture();
  try {
    installC02Schema(db);
    customerAndStock(db, owner);
    order(db, owner, 'product');
    const failureKey = randomUUID();
    db.exec(`CREATE TEMP TRIGGER reject_anchor_assignment BEFORE UPDATE OF billing_job_id ON c02_orders
      BEGIN SELECT RAISE(ABORT,'injected anchor failure'); END;`);
    assert.throws(() => createC02ProductAnchor(db, { organisationId: owner.org, actorId: owner.uid, key: failureKey },
      { orderId:'product', expectedRevision:1 }, () => true), /injected anchor failure/);
    db.exec('DROP TRIGGER reject_anchor_assignment');
    assert.equal(db.prepare('SELECT count(*) FROM work_orders').pluck().get(), 0);
    assert.equal(db.prepare('SELECT count(*) FROM c02_commands WHERE command_key=?').pluck().get(failureKey), 0);
    const childCode = `
      import Database from 'better-sqlite3';
      import { createC02ProductAnchor } from './src/c02-billing-anchor.js';
      const [file, organisationId, actorId, key] = process.argv.slice(1);
      const db = new Database(file, { timeout: 5000 });
      db.pragma('foreign_keys = ON'); db.pragma('recursive_triggers = ON');
      console.log(JSON.stringify(createC02ProductAnchor(db, { organisationId, actorId, key },
        { orderId:'product', expectedRevision:1 }, context => context.role === 'owner')));
      db.close();
    `;
    const keys = [randomUUID(),randomUUID()];
    const results = await Promise.all(keys.map(async key => {
      const child = spawn(process.execPath, ['--input-type=module','-e',childCode,server.dbPath,owner.org,owner.uid,key]);
      let out='', err='';
      child.stdout.on('data', data => out+=data);
      child.stderr.on('data', data => err+=data);
      assert.equal((await once(child,'close'))[0],0,err);
      return JSON.parse(out);
    }));
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    const winner = results.findIndex(r=>r.status===201);
    const identity = { organisationId: owner.org, actorId: owner.uid, key: keys[winner] };
    const payload = { orderId:'product', expectedRevision:1 };
    assert.deepEqual(createC02ProductAnchor(db, identity, payload, () => true), results[winner]);
    assert.equal(createC02ProductAnchor(db, identity, payload, () => false).status, 404);
    const job = db.prepare("SELECT * FROM work_orders WHERE product_order_id='product'").get();
    assert.equal(job.id, results[winner].body.work_order_id);
    assert.equal(job.start_at, null);
    assert.equal(job.completed_at, null);
    assert.equal(job.required_workers, 0);
    assert.throws(() => db.prepare("UPDATE work_orders SET customer_id='other' WHERE id=?").run(job.id), /immutable/);
    assert.throws(() => db.prepare("UPDATE work_orders SET product_order_id=NULL WHERE id=?").run(job.id), /immutable/);
    assert.throws(() => db.prepare("UPDATE c02_orders SET billing_anchor_kind='service' WHERE id='product'").run(), /Frozen/);
    assert.throws(() => db.prepare("DELETE FROM work_orders WHERE id=?").run(job.id), /FOREIGN KEY/);
    assert.throws(() => db.prepare("INSERT INTO work_orders (id,organisation_id,title,product_order_id,customer_id,required_workers,created_at,updated_at) VALUES ('orphan',?,'orphan','product','buyer',0,'now','now')").run(owner.org), /FOREIGN KEY/);
    const run = (kind, payload, apply) => executeC02Command(db, {
      organisationId: owner.org, actorId: owner.uid, key: randomUUID(), kind, payload,
    }, { authorize: context => context.role === 'owner', apply });
    const move = (quantity, unitCost) => {
      const payload = { itemId:'sku', kind:'in', quantity, unitCost, jobId:null, note:null };
      return run('stock_move', payload, context => moveC02Stock(db, context, payload));
    };
    const line = (kind, expectedRevision, quantity) => {
      const payload = { lineId:'product', expectedRevision, quantity };
      return run(kind, payload, context => mutateC02ProductLine(db, context, kind, payload));
    };
    const billing = (ruleset = 'test') => db.transaction(() => readC02BillingEvidence(db, owner.org, 'product', ruleset))();
    assert.equal(move('1', 101).status, 201);
    assert.equal(line('hold', 2, '1').status, 200);
    assert.throws(billing, /C02_BILLING_EVIDENCE_REQUIRED/);
    assert.equal(line('fulfil_product', 3, '0.4').status, 200);
    assert.equal(move('1', 125).status, 201);
    assert.equal(line('fulfil_product', 4, '0.4').status, 200);
    assert.equal(line('cancel', 5, '0.2').body.state, 'partially_fulfilled_remainder_cancelled');
    assert.throws(() => billing('changed'), /C02_FINANCE_RECONCILIATION_REQUIRED/);
    const ready = billing();
    assert.equal(ready.product_cost_cents, 90);
    assert.equal(ready.billable[0].delivered_atoms, '800000');
    assert.deepEqual(billing(), ready);
    assert.equal(db.prepare('SELECT count(*) FROM organisation_finance_entries').pluck().get(), 0);
    assert.deepEqual(db.pragma('foreign_key_check'), []);
  } finally { db.close(); await server.stop(); }
});

test('approved v3 DDL still permits an identity-replacing statement and startup detects it', async () => {
  const { server, owner, db } = await makeFixture();
  try {
    installC02Schema(db);
    customerAndStock(db, owner);
    order(db, owner, 'product');
    const result = createC02ProductAnchor(db, { organisationId: owner.org, actorId: owner.uid, key: randomUUID() },
      { orderId:'product', expectedRevision:1 }, () => true);
    assert.equal(result.status, 201);
    const job = result.body.work_order_id;
    const rollback = new Error('discard synthetic replacement');
    assert.throws(() => db.transaction(() => {
      db.prepare(`INSERT OR REPLACE INTO work_orders
        (id,organisation_id,title,customer_id,start_at,created_at,updated_at)
        VALUES (?,?,'Replacement','buyer','2030-01-01','now','now')`).run(job, owner.org);
      assert.deepEqual(db.pragma('foreign_key_check'), []);
      assert.throws(() => verifyC02Schema(db), /reciprocal billing association/);
      throw rollback;
    }).immediate(), error => error === rollback);
    assert.equal(verifyC02Schema(db), 3);
  } finally { db.close(); await server.stop(); }
});

test('owner operational exports omit private remedy text and reject other tenants and staff', async () => {
  const { server, owner, db } = await makeFixture();
  try {
    const other = await seedOwner(server, { email:'c02-export-other@example.test' });
    installC02Schema(db);
    customerAndStock(db, owner);
    db.prepare(`INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at,issued_at,ruleset_id)
      VALUES ('draft-quote',?,'quote','buyer','Quote','accepted',?,'now','now','now','test')`).run(owner.org,owner.uid);
    const draft = (quoteRevision, key) => executeC02Command(db, {
      organisationId:owner.org, actorId:owner.uid, key, kind:'confirm',
      payload:{operation:'create_draft',quoteId:'draft-quote',quoteRevision},
    }, { authorize: context=>context.role==='owner',
      apply: context=>createC02Draft(db,context,{quoteId:'draft-quote',quoteRevision}) });
    assert.equal(draft(2,randomUUID()).body.code,'C02_QUOTE_REVIEW_REQUIRED');
    const key = randomUUID(), created = draft(1,key);
    assert.equal(created.status,201);
    assert.deepEqual(draft(1,key),created);
    assert.equal(draft(1,randomUUID()).body.code,'C02_QUOTE_ORDER_EXISTS');
    order(db, owner, '=product');
    db.prepare(`INSERT INTO c02_remedy_cases (organisation_id,id,order_id,reported_defect,requested_outcome,private_notes,state,
      safety_concern,created_by,created_at,updated_at,revision)
      VALUES (?,'remedy','=product','PRIVATE_DEFECT','PRIVATE_OUTCOME','PRIVATE_NOTE','open',1,?,'now','now',1)`).run(owner.org, owner.uid);
    const url = '/api/saas/data-export?table=c02_remedy_cases';
    const exported = await server.call('GET',url,{cookie:owner.cookie});
    assert.equal(exported.status,200,exported.text);
    assert.deepEqual(exported.json.tables.c02_remedy_cases.map(row=>row.id),['remedy']);
    assert.doesNotMatch(exported.text,/PRIVATE_|reported_defect|requested_outcome|private_notes|command_key|fingerprint/);
    assert.doesNotMatch((await server.call('GET',url,{cookie:other.cookie})).text,/remedy"/);
    const csv = await server.call('GET',url+'&format=csv',{cookie:owner.cookie});
    assert.equal(csv.status,200);
    assert.match(csv.text,/'=product/);
    assert.doesNotMatch(csv.text,/PRIVATE_/);
    db.prepare("UPDATE memberships SET role='admin' WHERE user_id=? AND organisation_id=?").run(owner.uid,owner.org);
    assert.equal((await server.call('GET',url,{cookie:owner.cookie})).status,403);
  } finally { db.close(); await server.stop(); }
});
