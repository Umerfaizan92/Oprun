// Claude-owned version 7 successor of c02-v4-acceptance.test.mjs (Checkpoint 075). The historical file is unchanged and runs on its
// pinned version 6 executable. This copy changes only the version 6 literals asserted by installC02Schema,
// verifyC02Schema and the c02_schema marker to 7; every other line is byte-identical. Requires central approval (F5).
import assert from 'node:assert/strict';
import { pathToFileURL } from 'node:url';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { createFinance } from '../../src/finance/service.js';
import { executeC02Command } from '../../src/c02-commands.js';
import { enrollC02Stock, moveC02Stock, mutateC02ProductLine } from '../../src/c02-stock.js';
import { createC02ProductAnchor } from '../../src/c02-billing-anchor.js';
import { installC02Schema, validateC02Startup, verifyC02Schema } from '../../src/c02-schema.js';

const open = file => {
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  db.pragma('recursive_triggers = ON');
  return db;
};
const schema = db => db.prepare("SELECT name,sql FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name").all();
const makeFixture = async () => {
  const server = await startServer();
  const owner = await seedOwner(server);
  return { server, owner, db: open(server.dbPath) };
};

function order(db, owner, id, kind = 'product', ruleset = 'test', freeze = true) {
  const { org, uid } = owner;
  db.prepare("INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at) VALUES (?,?,'quote','buyer','Quote','accepted',?,'now','now')").run(id, org, uid);
  db.prepare("INSERT INTO c02_orders (organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES (?,?,?,'buyer','draft','now','now')").run(org, id, id);
  db.prepare(`INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,stock_item_id,description,qty_atoms,unit,unit_cents,discount_cents,
    ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,frozen_at)
    VALUES (?,?,?,0,?,?,'Item',1000000,'kg',100,0,100,0,100,'AUD','FRE',?,0,0,?)`)
    .run(org,id,id,kind === 'service' ? 'service' : 'product',kind === 'service' ? null : 'sku',ruleset,freeze ? 'now' : null);
  if (kind === 'hybrid') {
    db.prepare(`INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,description,qty_atoms,unit,unit_cents,
      discount_cents,ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,frozen_at)
      VALUES (?,?,?,1,'service','Install',1000000,'each',100,0,100,0,100,'AUD','FRE',?,0,0,'now')`).run(org,id+'-service',id,ruleset);
  }
  if (!freeze) return;
  db.prepare("UPDATE c02_orders SET state='confirmed',accepted_quote_revision=1,confirmed_at='now' WHERE organisation_id=? AND id=?").run(org, id);
}

function customerAndStock(db, owner) {
  db.prepare("INSERT INTO tenant_customers (id,organisation_id,name,created_at,updated_at) VALUES ('buyer',?,'Buyer','now','now')").run(owner.org);
  db.prepare("INSERT INTO stock_items (id,organisation_id,name,unit,created_at,updated_at) VALUES ('sku',?,'SKU','kg','now','now')").run(owner.org);
  db.prepare("INSERT INTO c02_stock_profiles VALUES (?,'sku','kg',1000,?,'now')").run(owner.org, owner.uid);
}

function serviceJob(db, owner, id) {
  db.prepare("INSERT INTO work_orders (id,organisation_id,title,customer_id,start_at,created_at,updated_at) VALUES (?,?,'Service','buyer','2030-01-01','then','now')").run(id,owner.org);
}
function assignService(db, owner, id, workOrderId) {
  db.prepare("UPDATE c02_orders SET billing_job_id=?,billing_anchor_kind='service' WHERE organisation_id=? AND id=?").run(workOrderId,owner.org,id);
}
function anchor(db, owner, id) {
  return createC02ProductAnchor(db, { organisationId:owner.org, actorId:owner.uid, key:randomUUID() },
    { orderId:id, expectedRevision:1 }, context=>context.role==='owner');
}
function replaceRow(db, owner, jobId) {
  db.prepare(`INSERT OR REPLACE INTO work_orders (id,organisation_id,title,customer_id,start_at,created_at,updated_at)
    VALUES (?,?,'Replacement','buyer','2030-01-01','now','now')`).run(jobId,owner.org);
}

test('historical v3 defects reproduce and anomalous associations refuse upgrade', async () => {
  const historical = process.env.OPRUN_C02_V3_TREE;
  assert.ok(historical, 'Set OPRUN_C02_V3_TREE to the exact CP064 executable checkout');
  const { execFileSync } = await import('node:child_process');
  assert.equal(execFileSync('git',['-C',historical,'rev-parse','HEAD'],{encoding:'utf8'}).trim(),
    'be97ef7f7571632f95c662f25c3398bdeb6dfb87');
  const v3 = await import(pathToFileURL(historical+'/src/c02-schema.js'));
  const {server,owner,db} = await makeFixture();
  try {
    assert.equal(v3.installC02Schema(db),3);
    customerAndStock(db,owner);
    order(db,owner,'product');
    const job = anchor(db,owner,'product').body.work_order_id;
    const rollback = new Error('rollback historical fixture');
    assert.throws(()=>db.transaction(()=>{
      replaceRow(db,owner,job);
      assert.deepEqual(db.pragma('foreign_key_check'),[]);
      assert.throws(()=>installC02Schema(db),/own immediate transaction/);
      throw rollback;
    }).immediate(),error=>error===rollback);
    order(db,owner,'incorrect-product');
    serviceJob(db,owner,'regular');
    assignService(db,owner,'incorrect-product','regular');
    const before=schema(db);
    assert.equal(v3.verifyC02Schema(db),3);
    assert.throws(()=>installC02Schema(db),/explicit review/);
    assert.deepEqual(schema(db),before);
    assert.equal(db.prepare("SELECT billing_job_id FROM c02_orders WHERE id='incorrect-product'").pluck().get(),'regular');
  } finally { db.close(); await server.stop(); }
});

test('v3 upgrade preserves valid anchors and rolls back independently at three stages', async () => {
  const v3 = await import(pathToFileURL(process.env.OPRUN_C02_V3_TREE+'/src/c02-schema.js'));
  const {server,owner,db} = await makeFixture();
  try {
    v3.installC02Schema(db);
    customerAndStock(db,owner);
    order(db,owner,'product');
    anchor(db,owner,'product');
    order(db,owner,'service','service');
    serviceJob(db,owner,'regular');
    assignService(db,owner,'service','regular');
    const before=schema(db), orders=db.prepare('SELECT * FROM c02_orders ORDER BY id').all();
    const jobs=db.prepare('SELECT * FROM work_orders ORDER BY id').all();
    const marker=db.prepare('SELECT installed_at FROM c02_schema').pluck().get();
    for (const stage of ['v4-removed','v4-installed','v4-verified']) {
      assert.throws(()=>installC02Schema(db, current=>{if(current===stage)throw new Error('injected '+stage);}),/injected/);
      assert.deepEqual(schema(db),before);
      assert.deepEqual(db.prepare('SELECT * FROM work_orders ORDER BY id').all(),jobs);
      assert.equal(db.pragma('recursive_triggers',{simple:true}),1);
      assert.equal(db.pragma('foreign_keys',{simple:true}),1);
    }
    assert.equal(installC02Schema(db),7);
    const reopened=open(server.dbPath);
    try {
      assert.equal(verifyC02Schema(reopened),7);
      assert.deepEqual(reopened.prepare('SELECT * FROM c02_orders ORDER BY id').all(),orders);
      assert.deepEqual(reopened.prepare('SELECT * FROM work_orders ORDER BY id').all(),jobs);
      assert.equal(reopened.prepare('SELECT installed_at FROM c02_schema').pluck().get(),marker);
      assert.throws(()=>validateC02Startup(reopened),/writer cutover/);
    } finally {reopened.close();}
  } finally {db.close(); await server.stop();}
});

test('v4 rejects replacement and linked identity edits while preserving service and product bindings', async () => {
  const {server,owner,db}=await makeFixture();
  try {
    assert.equal(installC02Schema(db),7);
    customerAndStock(db,owner);
    order(db,owner,'product');
    serviceJob(db,owner,'regular');
    assert.throws(()=>assignService(db,owner,'product','regular'),/classification/);
    const product=anchor(db,owner,'product').body.work_order_id;
    order(db,owner,'service','service');
    assignService(db,owner,'service','regular');
    order(db,owner,'hybrid','hybrid');
    serviceJob(db,owner,'hybrid-job');
    assert.equal(anchor(db,owner,'hybrid').status,409);
    assignService(db,owner,'hybrid','hybrid-job');
    assert.equal(anchor(db,owner,'service').status,409);
    order(db,owner,'draft','service','test',false);
    serviceJob(db,owner,'spare');
    assert.throws(()=>assignService(db,owner,'draft','spare'),/classification|Ineligible/);
    assert.throws(()=>db.prepare("UPDATE c02_lines SET order_id='product',position=8 WHERE id='draft'").run(),/closed to new lines/);
    assert.throws(()=>db.prepare("UPDATE c02_lines SET order_id='service',position=8 WHERE id='draft'").run(),/closed to new lines/);
    assert.throws(()=>db.prepare("UPDATE c02_lines SET order_id='hybrid',position=8 WHERE id='draft'").run(),/closed to new lines/);
    const jobs=db.prepare('SELECT * FROM work_orders ORDER BY id').all();
    for(const id of [product,'regular']){
      assert.throws(()=>replaceRow(db,owner,id),/identity is immutable/);
      assert.throws(()=>db.prepare('DELETE FROM work_orders WHERE id=?').run(id),/identity is immutable/);
      assert.throws(()=>db.prepare("UPDATE work_orders SET customer_id='foreign' WHERE id=?").run(id),/identity is immutable/);
      assert.throws(()=>db.prepare("UPDATE work_orders SET id='changed' WHERE id=?").run(id),/identity is immutable/);
      assert.throws(()=>db.prepare("UPDATE work_orders SET organisation_id='foreign' WHERE id=?").run(id),/identity is immutable/);
      assert.throws(()=>db.prepare(`INSERT INTO work_orders (id,organisation_id,title,start_at,created_at,updated_at)
        VALUES (?,?,'Replacement','2030-01-01','now','now') ON CONFLICT(id) DO UPDATE SET customer_id='foreign'`)
        .run(id,owner.org),/identity is immutable/);
    }
    assert.throws(()=>db.prepare("UPDATE c02_lines SET kind='product',stock_item_id='sku' WHERE id='service'").run(),/Frozen C02 line/);
    assert.throws(()=>db.prepare("DELETE FROM c02_lines WHERE id='service'").run(),/Frozen C02 line/);
    assert.throws(()=>db.prepare("UPDATE c02_orders SET customer_id='foreign' WHERE id='product'").run(),/Frozen C02 order/);
    assert.deepEqual(db.prepare('SELECT * FROM work_orders ORDER BY id').all(),jobs);
    assert.deepEqual(db.pragma('foreign_key_check'),[]);
  } finally {db.close(); await server.stop();}
});

test('consolidated partial product invoice uses one draft and one immutable line mapping', async () => {
  const {server,owner,db}=await makeFixture();
  try {
    installC02Schema(db);
    customerAndStock(db,owner);
    const finance=createFinance({db});
    order(db,owner,'product','product',finance.orgRules(owner.org).id);
    const owned=context=>context.role==='owner';
    const identity=key=>({organisationId:owner.org,actorId:owner.uid,key});
    assert.equal(anchor(db,owner,'product').status,201);
    const run=(kind,payload,apply)=>executeC02Command(db,{...identity(randomUUID()),kind,payload},{authorize:owned,apply});
    const receipt=(unitCost)=>{
      const payload={itemId:'sku',kind:'in',quantity:'1',unitCost,jobId:null,note:null};
      return run('stock_move',payload,context=>moveC02Stock(db,context,payload));
    };
    const line=(kind,expectedRevision,quantity)=>{
      const payload={lineId:'product',expectedRevision,quantity};
      return run(kind,payload,context=>mutateC02ProductLine(db,context,kind,payload));
    };
    assert.equal(receipt(101).status,201);
    assert.equal(line('hold',2,'1').status,200);
    assert.equal(line('fulfil_product',3,'0.4').status,200);
    assert.equal(receipt(125).status,201);
    assert.equal(line('fulfil_product',4,'0.4').status,200);
    assert.equal(line('cancel',5,'0.2').status,200);
    const request={orderId:'product',expectedRevision:6};
    const key=randomUUID();
    const draft=finance.draftC02Invoice(identity(key),request,owned);
    assert.equal(draft.status,201,JSON.stringify(draft));
    assert.deepEqual(finance.draftC02Invoice(identity(key),request,owned),draft);
    assert.equal(finance.draftC02Invoice(identity(key),request,()=>false).status,404);
    assert.equal(finance.draftC02Invoice(identity(randomUUID()),request,owned).body.code,'C02_FINANCE_RECONCILIATION_REQUIRED');
    const document=finance.get(owner.org,draft.body.invoice_id);
    assert.equal(document.total_cents,80);
    assert.equal(document.status,'draft');
    assert.equal(db.prepare('SELECT billed_atoms FROM c02_invoice_lines').pluck().get(),800000);
    assert.equal(db.prepare("SELECT COUNT(*) FROM tenant_documents WHERE kind='invoice'").pluck().get(),1);
    assert.equal(finance.update(owner.org,document.id,owner.uid,{title:'Bypass'}).status,409);
    assert.equal(db.prepare('SELECT COUNT(*) FROM organisation_finance_entries').pluck().get(),0);
  } finally {db.close(); await server.stop();}
});


test('owner stock enrolment verifies legacy movement precision before storing a profile', async () => {
  const {server,owner,db}=await makeFixture();
  try {
    installC02Schema(db);
    db.prepare("INSERT INTO stock_items (id,organisation_id,name,unit,created_at,updated_at) VALUES ('legacy',?,'Legacy','kg','now','now')").run(owner.org);
    db.prepare("INSERT INTO stock_moves (id,organisation_id,item_id,kind,qty,created_at) VALUES ('legacy-move',?,'legacy','in',1.125,'now')").run(owner.org);
    const enroll=quantumAtoms=>{
      const payload={operation:'enroll',itemId:'legacy',unit:'kg',quantumAtoms};
      return executeC02Command(db,{organisationId:owner.org,actorId:owner.uid,key:randomUUID(),kind:'stock_move',payload},
        {authorize:()=>true,apply:context=>enrollC02Stock(db,context,payload)});
    };
    assert.equal(enroll(1000000).body.code,'C02_STOCK_PRECISION_REVIEW');
    assert.equal(enroll(1000).body.ledger_atoms,'1125000');
    assert.equal(db.prepare('SELECT qty FROM stock_moves').pluck().get(),1.125);
    assert.equal(enroll(1000).body.code,'C02_STOCK_ALREADY_ENROLLED');
  } finally {db.close(); await server.stop();}
});
