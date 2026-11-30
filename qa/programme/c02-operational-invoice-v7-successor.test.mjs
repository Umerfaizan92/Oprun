// Claude-owned version 7 successor of c02-operational-invoice.test.mjs (Checkpoint 075). The historical file is unchanged and runs on its
// pinned version 6 executable. This copy changes only the version 6 literals asserted by installC02Schema,
// verifyC02Schema and the c02_schema marker to 7; every other line is byte-identical. Requires central approval (F5).
import {linkC02Correction,recordC02ServiceFulfilment} from '../../src/c02-commercial.js';
import {spawn,spawnSync} from 'node:child_process';
import {once} from 'node:events';
import {existsSync, readFileSync, writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {setTimeout as sleep} from 'node:timers/promises';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';
import { createFinance } from '../../src/finance/service.js';
import { executeC02Command } from '../../src/c02-commands.js';
import { moveC02Stock, mutateC02ProductLine } from '../../src/c02-stock.js';
import { createC02ProductAnchor } from '../../src/c02-billing-anchor.js';
import { installC02Schema, verifyC02Schema } from '../../src/c02-schema.js';

const open = file => {
  const db = new Database(file);
  db.pragma('foreign_keys = ON');
  db.pragma('recursive_triggers = ON');
  return db;
};
const makeFixture = async () => {
  const server = await startServer();
  const owner = await seedOwner(server);
  return { server, owner, db: open(server.dbPath) };
};

function order(db, owner, id, kind = 'product', ruleset = 'test', freeze = true, discount = 0) {
  const { org, uid } = owner;
  db.prepare("INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,status,created_by,created_at,updated_at) VALUES (?,?,'quote','buyer','Quote','accepted',?,'now','now')").run(id, org, uid);
  db.prepare("INSERT INTO c02_orders (organisation_id,id,quote_id,customer_id,state,created_at,updated_at) VALUES (?,?,?,'buyer','draft','now','now')").run(org, id, id);
  db.prepare(`INSERT INTO c02_lines (organisation_id,id,order_id,position,kind,stock_item_id,description,qty_atoms,unit,unit_cents,discount_cents,
    ex_cents,gst_cents,inc_cents,currency,tax_code,ruleset_id,prices_include_gst,seller_gst_registered,frozen_at)
    VALUES (?,?,?,0,?,?,'Item',1000000,'kg',100,?,?,0,?,'AUD','FRE',?,0,0,?)`)
    .run(org,id,id,kind === 'service' ? 'service' : 'product',kind === 'service' ? null : 'sku',discount,100-discount,100-discount,ruleset,freeze ? 'now' : null);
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
async function contend(server, owner, operation, requests) {
  const when = String(Date.now()+700);
  const worker = `
    import Database from 'better-sqlite3';
    import {createFinance} from './src/finance/service.js';
    import {executeC02Command} from './src/c02-commands.js';
    import {linkC02Correction} from './src/c02-commercial.js';
    const [file,organisationId,actorId,operation,requests,when]=process.argv.slice(1);
    const request=JSON.parse(requests);
    const {key,payload}=request;
    const identity={organisationId,actorId,key};
    const owned=c=>c.role==='owner';
    const db=new Database(file,{timeout:5000});
    db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
    const finance=createFinance({db});
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,Number(when)-Date.now())));
    const result=operation==='correction'
      ? executeC02Command(db,{...identity,kind:'link_correction',payload},
        {authorize:owned,apply:ctx=>linkC02Correction(db,ctx,payload)})
      : request.phase==='abandon'
        ? finance.abandonC02Invoice(identity,payload,owned)
        : finance.transitionC02Invoice(identity,{...payload,phase:request.phase},owned);
    console.log(JSON.stringify(result));
    db.close();
  `;
  return Promise.all(requests.map(async request=>{
    const proc=spawn(process.execPath,['--input-type=module','-e',worker,server.dbPath,owner.org,owner.uid,operation,JSON.stringify(request),when]);
    let output='', error='';
    proc.stdout.on('data',chunk=>output+=chunk);
    proc.stderr.on('data',chunk=>error+=chunk);
    assert.equal((await once(proc,'close'))[0],0,error);
    return JSON.parse(output);
  }));
}
test('parallel consolidated invoice commands and populated Litestream restore replay the winning draft', async () => {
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

    const keys=[randomUUID(),randomUUID()];
    const worker=`
      import Database from 'better-sqlite3';
      import {createFinance} from './src/finance/service.js';
      const [file,organisationId,actorId,key,when]=process.argv.slice(1);
      const db=new Database(file,{timeout:5000});
      db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
      const finance=createFinance({db});
      await new Promise(resolve=>setTimeout(resolve,Math.max(0,Number(when)-Date.now())));
      const result=finance.draftC02Invoice({organisationId,actorId,key},{orderId:'product',expectedRevision:6},c=>c.role==='owner');
      console.log(JSON.stringify(result));
      db.close();
    `;
    const when=String(Date.now()+500);
    const results=await Promise.all(keys.map(async key=>{
      const proc=spawn(process.execPath,['--input-type=module','-e',worker,server.dbPath,owner.org,owner.uid,key,when]);
      let output='', error='';
      proc.stdout.on('data', chunk=>output+=chunk);
      proc.stderr.on('data', chunk=>error+=chunk);
      assert.equal((await once(proc,'close'))[0],0,error);
      return JSON.parse(output);
    }));
    assert.deepEqual(results.map(r=>r.status).sort(),[201,409]);
    const winningIndex=results.findIndex(r=>r.status===201);
    const winner=results[winningIndex];
    const config=join(server.temp,'replica.yml'), target=join(server.temp,'restored.sqlite'), replica=join(server.temp,'replica');
    const bin=process.env.LITESTREAM_BIN;
    assert.ok(bin, 'LITESTREAM_BIN is required');
    assert.equal(createHash('sha256').update(readFileSync(bin)).digest('hex'),
      'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb');
    writeFileSync(config,`dbs:\n  - path: ${server.dbPath}\n    replicas:\n      - type: file\n        path: ${replica}\n`);
    const proc=spawn(bin,['replicate','-config',config],{stdio:'ignore'});
    const exited=once(proc,'exit');
    try {
      for(let i=0;i<80 && !existsSync(target);i++){
        await sleep(250);
        spawnSync(bin,['restore','-if-replica-exists','-o',target,'file://'+replica]);
      }
      assert.ok(existsSync(target));
    } finally {proc.kill('SIGTERM'); await exited;}
    const restored=open(target);
    try {
      assert.equal(verifyC02Schema(restored),7);
      const reopenedFinance=createFinance({db:restored});
      assert.deepEqual(reopenedFinance.draftC02Invoice(identity(keys[winningIndex]),{orderId:'product',expectedRevision:6},owned),winner);
      assert.equal(restored.prepare("SELECT COUNT(*) FROM tenant_documents WHERE kind='invoice'").pluck().get(),1);
      assert.equal(restored.prepare('SELECT billed_atoms FROM c02_invoice_lines').pluck().get(),800000);
      assert.equal(restored.prepare("SELECT COUNT(*) FROM stock_moves WHERE kind='use'").pluck().get(),2);
      assert.equal(restored.prepare('SELECT COUNT(*) FROM organisation_finance_entries').pluck().get(),0);
      assert.equal(reopenedFinance.profitAndLoss(owner.org,'2000-01-01','2100-01-01').profit_cents,null);
      restored.prepare("UPDATE work_orders SET gst_applies=1 WHERE product_order_id='product'").run();
      assert.equal(reopenedFinance.profitAndLoss(owner.org,'2000-01-01','2100-01-01').profit_cents,null);
      reopenedFinance.saveSettings(owner.org,{gst_registered:0},owner.uid);
      const phase = (name,key) => reopenedFinance.transitionC02Invoice(identity(key),
        {invoiceId:winner.body.invoice_id,expectedRevision:1,phase:name},owned);
      assert.equal(reopenedFinance.approve(owner.org,winner.body.invoice_id,owner.uid,1).status,409);
      assert.equal(phase('approve',randomUUID()).body.status,'approved');
      const issueKey=randomUUID(), issued=phase('issue',issueKey);
      assert.equal(issued.body.status,'issued',JSON.stringify(issued));
      assert.deepEqual(phase('issue',issueKey),issued);
      assert.equal(restored.prepare('SELECT COUNT(*) FROM organisation_finance_entries').pluck().get(),0);
      const report=reopenedFinance.profitAndLoss(owner.org,'2000-01-01','2100-01-01');
      assert.equal(report.profit_cents,null);
      assert.equal(report.costing_status,'purchase_tax_unresolved');

    } finally {restored.close();}
  } finally {db.close(); await server.stop();}
});

test('hybrid billing waits for independent product and service evidence',async()=>{
 const {server,owner,db}=await makeFixture();
 try {
  installC02Schema(db);
  customerAndStock(db,owner);
  const finance=createFinance({db}), org=owner.org;
  order(db,owner,'hybrid','hybrid',finance.orgRules(org).id);
  serviceJob(db,owner,'service');
  assignService(db,owner,'hybrid','service');
  db.prepare(`INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,status,source_id,work_order_id,created_by,created_at,updated_at)
    VALUES ('booking',?,'booking','buyer','Install','completed','hybrid','service',?,'now','now')`).run(org,owner.uid);
  db.prepare("UPDATE c02_orders SET booking_id='booking' WHERE id='hybrid'").run();
  const owned=c=>c.role==='owner';
  const identity=()=>({organisationId:org,actorId:owner.uid,key:randomUUID()});
  const run=(kind,payload,apply)=>executeC02Command(db,{...identity(),kind,payload},{authorize:owned,apply});
  const receive={itemId:'sku',kind:'in',quantity:'1',unitCost:101,jobId:null,note:null};
  assert.equal(run('stock_move',receive,c=>moveC02Stock(db,c,receive)).status,201);
  const product=(kind,revision,quantity)=>{
    const payload={lineId:'hybrid',expectedRevision:revision,quantity};
    return run(kind,payload,c=>mutateC02ProductLine(db,c,kind,payload));
  };
  const service=(revision)=>{
    const payload={lineId:'hybrid-service',expectedRevision:revision};
    return run('fulfil_service',payload,c=>recordC02ServiceFulfilment(db,c,payload));
  };
  const draft=revision=>finance.draftC02Invoice(identity(),{orderId:'hybrid',expectedRevision:revision},owned);
  assert.equal(product('hold',1,'1').status,200);
  assert.equal(product('fulfil_product',2,'0.4').status,200);
  assert.equal(service(3).body.code,'C02_SERVICE_EVIDENCE_REQUIRED');
  assert.equal(draft(3).body.code,'C02_BILLING_EVIDENCE_REQUIRED');
  db.prepare("UPDATE work_orders SET completed_at='2030-01-02' WHERE id='service'").run();
  assert.equal(service(3).status,200);
  assert.equal(draft(4).body.code,'C02_BILLING_EVIDENCE_REQUIRED');
  assert.equal(product('fulfil_product',4,'0.6').body.state,'fulfilled');
  const result=draft(5);
  assert.equal(result.status,201,JSON.stringify(result));
  assert.equal(finance.get(org,result.body.invoice_id).total_cents,200);
  assert.equal(db.prepare('SELECT count(*) FROM c02_invoice_lines').pluck().get(),2);
  assert.equal(db.prepare("SELECT count(*) FROM stock_moves WHERE work_order_id='service'").pluck().get(),0);
 } finally {db.close(); await server.stop();}
});

test('authenticated Finance routes draft, approve and issue a service invoice and recheck replay authority', async () => {
  const {server,owner,db}=await makeFixture();
  try {
    installC02Schema(db);
    customerAndStock(db,owner);
    const finance=createFinance({db}), org=owner.org;
    finance.saveSettings(org,{gst_registered:0},owner.uid);
    order(db,owner,'service-only','service',finance.orgRules(org).id);
    serviceJob(db,owner,'service-job');
    assignService(db,owner,'service-only','service-job');
    db.prepare(`INSERT INTO tenant_documents(id,organisation_id,kind,customer_id,title,status,source_id,work_order_id,created_by,created_at,updated_at)
      VALUES ('booking',?,'booking','buyer','Install','completed','service-only','service-job',?,'now','now')`).run(org,owner.uid);
    db.prepare("UPDATE c02_orders SET booking_id='booking' WHERE id='service-only'").run();
    db.prepare("UPDATE work_orders SET completed_at='2030-01-02' WHERE id='service-job'").run();
    const payload={lineId:'service-only',expectedRevision:1};
    const evidence=executeC02Command(db,{organisationId:org,actorId:owner.uid,key:randomUUID(),kind:'fulfil_service',payload},
      {authorize:c=>c.role==='owner',apply:c=>recordC02ServiceFulfilment(db,c,payload)});
    assert.equal(evidence.body.state,'fulfilled');
    const post=(path, revision, key, cookie=owner.cookie)=>server.call('POST',path,
      {cookie,headers:{'Idempotency-Key':key},body:{revision}});
    const draftPath='/api/saas/finance/jobs/service-job/draft-invoice';
    const draft=await post(draftPath,2,randomUUID());
    assert.equal(draft.status,201,draft.text);
    const base='/api/saas/finance/documents/'+draft.json.invoice_id;
    const issueKey=randomUUID();
    assert.equal((await post(base+'/approve',1,randomUUID())).json.status,'approved');
    const issued=await post(base+'/issue',1,issueKey);
    assert.equal(issued.json.status,'issued',issued.text);
    assert.deepEqual((await post(base+'/issue',1,issueKey)).json,issued.json);
    const other=await seedOwner(server,{email:'other-c02-invoice@example.test'});
    assert.equal((await post(base+'/issue',1,issueKey,other.cookie)).status,404);
    db.prepare("UPDATE memberships SET status='revoked' WHERE organisation_id=? AND user_id=?").run(org,owner.uid);
    assert.equal((await post(base+'/issue',1,issueKey)).status,401);
    assert.equal(db.prepare("SELECT COUNT(*) FROM tenant_documents WHERE kind='invoice'").pluck().get(),1);
    assert.equal(db.prepare('SELECT COUNT(*) FROM organisation_finance_entries').pluck().get(),0);
    assert.equal(db.prepare('SELECT COUNT(*) FROM job_payments').pluck().get(),0);
  } finally {db.close(); await server.stop();}
});

test('owner inventory and remedy adapters preserve tenant scope and keep private case text local', async () => {
  const {server,owner,db}=await makeFixture();
  try {
    installC02Schema(db);
    customerAndStock(db,owner);
    order(db,owner,'product');
    const post=(path,body,key=randomUUID(),cookie=owner.cookie)=>server.call('POST',path,
      {cookie,headers:{'Idempotency-Key':key},body});
    const action='/api/saas/stock/items/sku/operations';
    const observed=await post(action,{action:'observe',quantity:'0'});
    assert.equal(observed.status,200,observed.text);
    const review=await server.call('GET',action,{cookie:owner.cookie});
    assert.equal(review.status,200,review.text);
    assert.equal(review.json.stock.available_atoms,'0');
    const cases='/api/saas/stock/remedy-cases';
    const created=await post(cases,{action:'create',orderId:'product',lineId:'product',defect:'Private defect',
      requestedOutcome:'Private outcome',privateNotes:'Private review',safetyConcern:true});
    assert.equal(created.status,201,created.text);
    const id=created.json.case_id,key=randomUUID();
    assert.doesNotMatch(created.text,/Private/);
    const escalated=await post(cases,{action:'escalate',caseId:id,expectedRevision:1},key);
    assert.equal(escalated.json.state,'escalated');
    assert.deepEqual((await post(cases,{action:'escalate',caseId:id,expectedRevision:1},key)).json,escalated.json);
    const ownerView=await server.call('GET',cases+'/'+id,{cookie:owner.cookie});
    assert.equal(ownerView.json.case.private_notes,'Private review');
    assert.equal(ownerView.status,200);
    const foreign=await seedOwner(server,{email:'other-c02-remedy@example.test'});
    assert.equal((await server.call('GET',cases+'/'+id,{cookie:foreign.cookie})).status,404);
    assert.equal((await post(cases,{action:'escalate',caseId:id,expectedRevision:1},key,foreign.cookie)).status,404);
    const data=await server.call('GET','/api/saas/data-export?table=c02_remedy_cases',{cookie:owner.cookie});
    assert.doesNotMatch(data.text,/Private/);
    assert.equal(db.prepare('SELECT COUNT(*) FROM job_payments').pluck().get(),0);
  } finally {db.close(); await server.stop();}
});

test('v6 fixed discount, abandoned draft, and preserved historical mappings through authenticated routes',async()=>{
  const {server,owner,db}=await makeFixture();
  try {
    installC02Schema(db);
    customerAndStock(db,owner);
    const finance=createFinance({db}), org=owner.org;
    finance.saveSettings(org,{gst_registered:0},owner.uid);
    order(db,owner,'discounted','product',finance.orgRules(org).id,true,20);
    const anchored=anchor(db,owner,'discounted');
    assert.equal(anchored.status,201);
    const jobId=anchored.body.work_order_id;
    const stock={itemId:'sku',kind:'in',quantity:'1',unitCost:100,jobId:null,note:null};
    const command=(kind,payload,apply)=>executeC02Command(db,{organisationId:org,actorId:owner.uid,key:randomUUID(),kind,payload},
      {authorize:ctx=>ctx.role==='owner',apply});
    assert.equal(command('stock_move',stock,ctx=>moveC02Stock(db,ctx,stock)).status,201);
    for(const [kind,expectedRevision,quantity] of [['hold',2,'1'],['fulfil_product',3,'0.8'],['cancel',4,'0.2']]){
      const payload={lineId:'discounted',expectedRevision,quantity};
      assert.equal(command(kind,payload,ctx=>mutateC02ProductLine(db,ctx,kind,payload)).status,200);
    }
    const post=(path,body,key=randomUUID())=>server.call('POST',path,{cookie:owner.cookie,body,headers:{'Idempotency-Key':key}});
    const draftPath=`/api/saas/finance/jobs/${jobId}/draft-invoice`;
    const review={action:'reconcile_invoice',revision:5,reason:'Owner reviewed discounted partial delivery',
      allocations:[{line_id:'discounted',discount_minor:10}],reviewed_total_minor:70};
    assert.equal((await post(draftPath,{revision:5})).status,409);
    assert.equal((await post(draftPath,{...review,reviewed_total_minor:71})).status,409);
    const actual=await post(draftPath,review);
    assert.equal(actual.status,201,actual.text);
    const invoice=actual.json.invoice_id, path=`/api/saas/finance/documents/${invoice}`;
    const key=randomUUID(), cancel={action:'abandon_draft',revision:1,order_revision:5,reason:'Prepare revised draft'};
    assert.equal((await post(path+'/cancel',{reason:cancel.reason})).status,409);
    const abandoned=await post(path+'/cancel',cancel,key);
    assert.equal(abandoned.status,200,abandoned.text);
    assert.deepEqual((await post(path+'/cancel',cancel,key)).json,abandoned.json);
    assert.equal(db.prepare('SELECT state FROM c02_invoice_links WHERE invoice_id=?').pluck().get(invoice),'cancelled');
    assert.equal(db.prepare('SELECT billed_atoms FROM c02_invoice_lines WHERE invoice_id=?').pluck().get(invoice),800000);
    assert.equal(db.prepare('SELECT COUNT(*) FROM c02_reconciliation_allocations').pluck().get(),1);
    const restoredFile=join(server.temp,'abandoned-backup.sqlite');
    await db.backup(restoredFile);
    const restored=open(restoredFile);
    try {
      const replay=createFinance({db:restored}).abandonC02Invoice({organisationId:org,actorId:owner.uid,key},
        {invoiceId:invoice,expectedRevision:1,expectedOrderRevision:5,reason:cancel.reason},()=>true);
      assert.equal(replay.status,200);
      assert.equal(replay.body.order_revision,6);
      assert.equal(verifyC02Schema(restored),7);
    } finally { restored.close(); }
    let newDraft=await post(draftPath,{...review,revision:6});
    assert.equal(newDraft.status,201,newDraft.text);
    const [cancelRace,approveRace]=await contend(server,owner,'finance',[
      {phase:'abandon',key:randomUUID(),payload:{invoiceId:newDraft.json.invoice_id,expectedRevision:1,expectedOrderRevision:6,reason:'Concurrent review'}},
      {phase:'approve',key:randomUUID(),payload:{invoiceId:newDraft.json.invoice_id,expectedRevision:1}},
    ]);
    if (cancelRace.status===200) assert.equal(approveRace.status,404);
    else assert.deepEqual([cancelRace.status,approveRace.status],[409,200]);
    const orderRevision=cancelRace.status===200?7:6;
    if (cancelRace.status===200) {
      newDraft=await post(draftPath,{...review,revision:orderRevision});
      assert.equal(newDraft.status,201,newDraft.text);
      assert.equal((await post(`/api/saas/finance/documents/${newDraft.json.invoice_id}/approve`,{revision:1})).status,200);
    }
    const newPath=`/api/saas/finance/documents/${newDraft.json.invoice_id}`;
    assert.equal((await post(newPath+'/cancel',{...cancel,order_revision:orderRevision})).status,409);
    assert.equal((await post(newPath+'/issue',{revision:1})).status,200);
    assert.throws(()=>db.prepare(`INSERT INTO c02_reconciliation_allocations
      (organisation_id,reconciliation_id,order_id,ordinal,source_line_id,kind,discount_minor)
      SELECT organisation_id,id,order_id,2,'discounted','fixed_discount',1 FROM c02_reconciliations WHERE resolved_invoice_id=?`)
      .run(newDraft.json.invoice_id),/current draft/);

    assert.equal(db.prepare("SELECT COUNT(*) FROM stock_moves WHERE kind='use'").pluck().get(),1);
    assert.equal(db.prepare('SELECT COUNT(*) FROM organisation_finance_entries').pluck().get(),0);
  } finally { db.close(); await server.stop(); }
});

test('v6 links compatible independently frozen correction lines and replays the receipt without stock effects',async()=>{
  const {server,owner,db}=await makeFixture();
  try {
    installC02Schema(db);
    customerAndStock(db,owner);
    order(db,owner,'original');
    order(db,owner,'next','product','test',false);
    db.prepare("UPDATE tenant_documents SET issued_at='issued',acceptance_evidence='Accepted review' WHERE organisation_id=?").run(owner.org);
    db.prepare("UPDATE c02_lines SET cancelled_atoms=1000000 WHERE id='original'").run();
    db.prepare("UPDATE c02_orders SET state='cancelled' WHERE id='original'").run();
    db.prepare("UPDATE c02_lines SET frozen_at='later' WHERE id='next'").run();
    db.prepare("UPDATE c02_orders SET state='confirmed',accepted_quote_revision=1,confirmed_at='z-later' WHERE id='next'").run();
    const request={action:'link_correction',orderId:'original',replacementId:'next',expectedRevision:1,replacementRevision:1,
      reason:'Replace cancelled line',mappings:[{originalLineId:'original',replacementLineId:'next',atoms:1000000}]};
    const path='/api/saas/pipeline/commercial-operations';
    const send=(body,key=randomUUID())=>server.call('POST',path,{cookie:owner.cookie,body,headers:{'Idempotency-Key':key}});
    const key=randomUUID();
    const [winning,replayed]=await contend(server,owner,'correction',[{key,payload:request},{key,payload:request}]);
    assert.equal(winning.status,201,JSON.stringify(winning));
    assert.deepEqual(replayed,winning);
    const first=await send(request,key);
    assert.equal(first.status,201,first.text);
    assert.deepEqual(first.json,{ok:true,...winning.body,data:winning.body});
    const restoredFile=join(server.temp,'correction-backup.sqlite');
    await db.backup(restoredFile);
    const restored=open(restoredFile);
    try {
      const restoredResult=executeC02Command(restored,{organisationId:owner.org,actorId:owner.uid,key,kind:'link_correction',payload:request},
        {authorize:()=>true,apply:()=>assert.fail('receipt replay must not apply')});
      assert.deepEqual(restoredResult,winning);
      assert.equal(verifyC02Schema(restored),7);
    } finally { restored.close(); }
    assert.equal((await send({...request,expectedRevision:2,replacementRevision:2})).status,409);
    assert.equal(db.prepare('SELECT COUNT(*) FROM c02_order_correction_lines').pluck().get(),1);
    assert.equal(db.prepare('SELECT COUNT(*) FROM stock_moves').pluck().get(),0);
    assert.equal(db.prepare('SELECT COUNT(*) FROM c02_fulfilments').pluck().get(),0);
  } finally { db.close(); await server.stop(); }
});
