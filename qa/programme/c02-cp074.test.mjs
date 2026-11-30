import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import { execFile, spawn, spawnSync } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import { createFinance } from '../../src/finance/service.js';
import { verifyAuditChain } from '../../src/db.js';
import { pathToFileURL } from 'node:url';
import { join } from 'node:path';
import { existsSync, readFileSync } from 'node:fs';
import { once } from 'node:events';
import { setTimeout as sleep } from 'node:timers/promises';
import { installC02Schema, verifyC02Schema, validateC02Startup } from '../../src/c02-schema.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

async function fixture(t, historical) {
  const server = await (historical?.startServer || startServer)();
  t.after(() => server.stop());
  const owner = await seedOwner(server, { email:'b4@cp073.example.test' });
  const db = new Database(server.dbPath);
  t.after(() => db.close());
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  const call = (method,path,body,key=randomUUID()) => server.call(method,path,{cookie:owner.cookie,body,headers:{'Idempotency-Key':key}});
  const cmd = (body,key) => call('POST','/api/saas/pipeline/commercial-operations',body,key);
  const finance='/api/saas/finance';
  db.prepare("UPDATE organisations SET country='AU',abn='51824753556' WHERE id=?").run(owner.org);
  assert.equal((await call('PUT',finance+'/settings',{gst_registered:true,prices_include_gst:false,accounting_basis:'accrual',
    bas_period:'quarterly',quote_valid_days:30,deposit_percent:0})).status,200);
  const {session}=(await call('GET','/api/saas/onboarding/interview')).json;
  await call('PUT','/api/saas/onboarding/interview/answers/business_activities',{value:'products: Retail parts',state:'answered',revision:session.revision});
  const {current,proposal}=(await call('GET','/api/saas/workspace-configuration/adaptive-proposal')).json;
  const plan=(await call('POST','/api/saas/workspace-configuration/adaptive-proposal/approve',{consent:true,
    expected_revision:current.revision,expected_context:current.context,proposal_token:proposal.proposal_token})).json;
  const activity=plan.configuration.activities.find(entry=>entry.label==='Retail parts');
  const customer=(await call('POST','/api/saas/customers',{name:'Copper buyer'})).json.id;
  const item=(await call('POST','/api/saas/stock/items',{name:'Copper fittings',unit:'kg',cost:2})).json.id;
  const stockPath='/api/saas/stock/items/'+item;
  assert.equal((await call('POST',stockPath+'/move',{kind:'in',qty:5,unit_cost:2})).status,201);
  assert.equal((historical?.installC02Schema || installC02Schema)(db),historical ? 6 : 7);
  assert.equal((await call('POST',stockPath+'/operations',{action:'enroll',unit:'kg',quantumAtoms:1000000})).status,201);
  async function quote(title,quantity,discount=0) {
    const r=await call('POST',finance+'/documents',{kind:'quote',title,customer_id:customer,
      lines:[{description:'Copper fittings',quantity,unit_price:10,discount,tax_code:'GST'}]});
    assert.equal(r.status,201,r.text);
    return r.json.document;
  }
  async function order(title,quantity,discount=0) {
    const q=await quote(title,quantity,discount);
    const url=finance+'/documents/'+q.id;
    assert.equal((await call('POST',url+'/approve',{revision:q.revision})).status,200);
    assert.equal((await call('POST',url+'/issue',{})).status,200);
    assert.equal((await call('POST','/api/saas/business-hub/quote/'+q.id+'/accept',{revision:q.revision,evidence:'Accepted after review'})).status,200);
    const draft=await cmd({action:'draft',quoteId:q.id,quoteRevision:q.revision});
    assert.equal(draft.status,201,draft.text);
    const lineId=q.lines[0].id;
    const confirmed=await cmd({action:'confirm',orderId:draft.json.order_id,expectedRevision:draft.json.revision,quoteRevision:q.revision,
      bindings:[{lineId,itemId:item,kind:'product',attribution:{revision:plan.revision,activityId:activity.key,packId:activity.pack_key}}]});
    assert.equal(confirmed.status,200,confirmed.text);
    return {...confirmed.json,order_id:draft.json.order_id,lineId};
  }
  const original=await order('Discounted original',2,2);
  const delivered=await cmd({action:'fulfil_product',lineId:original.lineId,expectedRevision:original.revision,quantity:'1'});
  assert.equal(delivered.status,200,delivered.text);
  const cancelled=await cmd({action:'cancel',lineId:original.lineId,expectedRevision:delivered.json.revision,quantity:'1'});
  assert.equal(cancelled.status,200,cancelled.text);
  const replacement=await order('Independent replacement',1);
  const draftPath=finance+'/jobs/'+original.work_order_id+'/draft-invoice';
  const reviewed={action:'reconcile_invoice',revision:cancelled.json.revision,reason:'Half delivered, half discount',
    allocations:[{line_id:original.lineId,discount_minor:100}],reviewed_total_minor:990};
  const wrongTotal=await call('POST',draftPath,{...reviewed,reviewed_total_minor:991});
  assert.equal(wrongTotal.status,409);
  assert.equal(wrongTotal.json.reason,historical ? 'fixed_discount' : 'reviewed_total_mismatch');
  if (!historical) assert.match(wrongTotal.json.error,/differs from the calculated/);
  const draft=await call('POST',draftPath,reviewed);
  assert.equal(draft.status,201,draft.text);
  const invoiceId=draft.json.invoice_id;
  const invoice=finance+'/documents/'+invoiceId;
  const payload={action:'link_correction',orderId:original.order_id,replacementId:replacement.order_id,
    expectedRevision:cancelled.json.revision,replacementRevision:replacement.revision,reason:'Replace cancelled quantity',
    mappings:[{originalLineId:original.lineId,replacementLineId:replacement.lineId,atoms:1000000}]};
  return {server,db,owner,call,cmd,invoice,invoiceId,payload,draftPath,reviewed,jobId:original.work_order_id,orderId:original.order_id};
}

async function restoreWithLitestream(source, directory) {
  const bin=process.env.LITESTREAM_BIN;
  assert.ok(bin && existsSync(bin),'Set LITESTREAM_BIN to the pinned Litestream v0.3.13 binary');
  assert.equal(createHash('sha256').update(readFileSync(bin)).digest('hex'),
    'bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb');
  const target=join(directory,'c74-litestream.sqlite');
  const replica='file://'+join(directory,'c74-replica');
  const replicator=spawn(bin,['replicate',source,replica],{stdio:'ignore'});
  const exit=once(replicator,'exit');
  try {
    for (let tries=0;tries<60;tries++) {
      await sleep(250);
      const result=spawnSync(bin,['restore','-if-replica-exists','-o',target,replica],{encoding:'utf8'});
      if (result.status===0 && existsSync(target)) return target;
    }
    assert.fail('Pinned Litestream did not restore the synthetic database');
  } finally {
    replicator.kill('SIGTERM');
    await exit;
  }
}

const auditCount = db => db.prepare("SELECT COUNT(*) FROM audit_logs WHERE action='finance.c02_approval_withdrawn'").pluck().get();
const document = (db,id) => db.prepare('SELECT status,revision,approved_revision,approved_by FROM tenant_documents WHERE id=?').get(id);
const link = (db,id) => db.prepare('SELECT * FROM c02_invoice_links WHERE invoice_id=?').get(id);

test('v7 withdrawal is atomic, preserves evidence, prevents stale issue requests and replays through the owner route', async t => {
  const {db,owner,call,cmd,invoice,invoiceId,payload}=await fixture(t);
  assert.equal((await cmd(payload)).json.code,'C02_CORRECTION_UNISSUED_INVOICE');
  assert.equal((await call('POST',invoice+'/approve',{revision:1})).status,200);
  assert.equal((await cmd(payload)).json.code,'C02_CORRECTION_UNISSUED_INVOICE');
  const motion={action:'withdraw_approval',revision:1,order_revision:payload.expectedRevision,reason:'Return to draft for review'};
  const approval=db.prepare("SELECT * FROM audit_logs WHERE action='finance.invoice_approved' AND entity_id=?").get(invoiceId);
  const baseline=document(db,invoiceId);
  const unsupported=db.transaction(()=>{
    db.prepare("UPDATE tenant_documents SET status='draft',approved_revision=NULL,approved_by=NULL,revision=2 WHERE id=?").run(invoiceId);
    db.prepare('UPDATE c02_invoice_links SET invoice_revision=2 WHERE invoice_id=?').run(invoiceId);
  });
  assert.throws(()=>unsupported.immediate(),/C02 invoice link cannot be changed/);
  assert.deepEqual(document(db,invoiceId),baseline);
  for (const [table, condition, timing] of [
    ['audit_logs',"NEW.action='finance.c02_approval_withdrawn'",'AFTER INSERT'],
    ['tenant_documents',"NEW.status='draft' AND OLD.status='approved'",'AFTER UPDATE'],
    ['c02_invoice_links',"NEW.state='linked'",'AFTER UPDATE'],
    ['c02_commands',"NEW.kind='draft_invoice'",'BEFORE INSERT'],
  ]) {
    const key=randomUUID();
    db.exec(`CREATE TEMP TRIGGER inject ${timing} ON ${table} WHEN ${condition} BEGIN SELECT RAISE(ABORT,'synthetic withdrawal fault'); END`);
    // TMP triggers are connection-local. Exercise the real command on this writer.
    try {
      assert.throws(()=>createFinance({db}).withdrawC02InvoiceApproval({organisationId:owner.org,actorId:owner.uid,key},{
        invoiceId,expectedRevision:1,expectedOrderRevision:motion.order_revision,reason:motion.reason,
      },()=>true),/synthetic withdrawal fault/);
    } finally {db.exec('DROP TRIGGER inject');}
    assert.deepEqual(document(db,invoiceId),baseline);
    assert.equal(link(db,invoiceId).invoice_revision,1);
    assert.equal(auditCount(db),0);
    assert.equal(db.prepare('SELECT count(*) FROM c02_commands WHERE command_key=?').pluck().get(key),0);
  }
  const key=randomUUID();
  const result=await call('POST',invoice+'/cancel',motion,key);
  assert.equal(result.status,200,result.text);
  assert.deepEqual(document(db,invoiceId),{status:'draft',revision:2,approved_revision:null,approved_by:null});
  assert.equal(link(db,invoiceId).invoice_revision,2);
  assert.equal(result.json.order_revision,motion.order_revision);
  assert.deepEqual((await call('POST',invoice+'/cancel',motion,key)).json,result.json);
  assert.equal((await call('POST',invoice+'/cancel',{...motion,reason:'Changed reason'},key)).status,409);
  const evidence=JSON.parse(db.prepare("SELECT metadata_json FROM audit_logs WHERE action='finance.c02_approval_withdrawn'").pluck().get());
  assert.equal(evidence.approval_event_id,approval.id);
  assert.equal(evidence.approval_timestamp,approval.created_at);
  assert.equal(evidence.approval_actor,owner.uid);
  assert.equal(evidence.command_key,key);
  assert.equal(evidence.reason,motion.reason);
  assert.equal(auditCount(db),1);
  assert.equal(verifyAuditChain(db,owner.org).ok,true);
  db.prepare("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  try {
    const refused=await call('POST',invoice+'/cancel',motion,key);
    assert.ok([401,403,404].includes(refused.status),refused.text);
  } finally {
    db.prepare("UPDATE memberships SET status='active' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  }
  assert.equal(auditCount(db),1);
  assert.equal((await call('POST',invoice+'/approve',{revision:2})).status,200);
  assert.equal((await call('POST',invoice+'/issue',{revision:1})).status,409);
  const second=await call('POST',invoice+'/cancel',{...motion,revision:2});
  assert.equal(second.status,200,second.text);
  assert.equal(link(db,invoiceId).invoice_revision,3);
  assert.equal(new Set(db.prepare("SELECT json_extract(metadata_json,'$.approval_event_id') FROM audit_logs WHERE action='finance.c02_approval_withdrawn'").pluck().all()).size,2);
  assert.equal((await call('POST',invoice+'/approve',{revision:3})).status,200);
  assert.equal((await call('POST',invoice+'/issue',{revision:3})).status,200);
  const issued=await call('POST',invoice+'/cancel',{...motion,revision:3});
  assert.equal(issued.status,409,issued.text);
  assert.equal((await cmd(payload)).status,201);
});

test('pinned v6 B4 stale approval migrates without data changes and can be withdrawn, abandoned and redrafted', async t => {
  const tree=process.env.OPRUN_C02_DEFECTIVE_V6_TREE;
  assert.ok(tree,'Set OPRUN_C02_DEFECTIVE_V6_TREE to exact historical executable 121979b');
  const load=relative=>import(pathToFileURL(join(tree,relative)).href);
  const historical={...(await load('scripts/test-server.mjs')),...(await load('src/c02-schema.js'))};
  const {db,owner,server,call,cmd,invoice,invoiceId,payload,reviewed,orderId}=await fixture(t,historical);
  assert.equal((await call('POST',invoice+'/approve',{revision:1})).status,200);
  assert.equal((await cmd(payload)).status,201);
  assert.equal((await call('POST',invoice+'/issue',{revision:1})).json.code,'C02_FINANCE_RECONCILIATION_REQUIRED');
  const recoveryFile=join(server.temp,'v7-recovery.sqlite');
  await db.backup(recoveryFile);
  const copy=new Database(recoveryFile);
  t.after(()=>copy.close());
  copy.pragma('foreign_keys=ON');
  copy.pragma('recursive_triggers=ON');
  const schema=()=>copy.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c02_*' ORDER BY name").all();
  const snapshot=()=>Object.fromEntries(schema().filter(row=>row.name!=='c02_schema' && row.sql.startsWith('CREATE TABLE')).map(row=>[
    row.name,copy.prepare('SELECT * FROM '+row.name+' ORDER BY rowid').all(),
  ]));
  const before=snapshot(), v6=schema(), installed=copy.prepare('SELECT installed_at FROM c02_schema').pluck().get();
  for (const stage of ['v7-before-replacement','v7-replaced','v7-before-verification']) {
    assert.throws(()=>installC02Schema(copy,name=>{if(name===stage) throw Error(stage);}),new RegExp(stage));
    assert.deepEqual(schema(),v6);
    assert.deepEqual(snapshot(),before);
  }
  assert.equal(installC02Schema(copy),7);
  assert.equal(copy.prepare('SELECT installed_at FROM c02_schema').pluck().get(),installed);
  assert.deepEqual(snapshot(),before);
  assert.equal(verifyC02Schema(copy),7);
  assert.throws(()=>historical.verifyC02Schema(copy),/C02 schema drift/);
  assert.throws(()=>validateC02Startup(copy),/completed writer cutover/);
  const finance=createFinance({db:copy});
  const auth=context=>context.role==='owner';
  const identity=()=>({organisationId:owner.org,actorId:owner.uid,key:randomUUID()});
  const current=payload.expectedRevision+1;
  const withdrawalIdentity=identity();
  const withdrawalRequest={invoiceId,expectedRevision:1,expectedOrderRevision:current,reason:'Recover historical stale approval'};
  const withdrawal=finance.withdrawC02InvoiceApproval(withdrawalIdentity,withdrawalRequest,auth);
  assert.equal(withdrawal.status,200,JSON.stringify(withdrawal));
  assert.equal(copy.prepare('SELECT expected_order_revision FROM c02_reconciliations WHERE resolved_invoice_id=?').pluck().get(invoiceId),payload.expectedRevision);
  assert.equal(finance.transitionC02Invoice(identity(),{invoiceId,expectedRevision:2,phase:'approve'},auth).status,409);
  const abandon=finance.abandonC02Invoice(identity(),{invoiceId,expectedRevision:2,expectedOrderRevision:current,reason:'Abandon stale consolidated draft'},auth);
  assert.equal(abandon.status,200,JSON.stringify(abandon));
  assert.equal(link(copy,invoiceId).state,'cancelled');
  const replacement=finance.draftC02Invoice(identity(),{orderId,expectedRevision:current+1,reconciliation:{
    reason:reviewed.reason,allocations:reviewed.allocations,reviewed_total_minor:reviewed.reviewed_total_minor,
  }},auth);
  assert.equal(replacement.status,201,JSON.stringify(replacement));
  const replacementId=replacement.body.invoice_id;
  assert.equal(finance.transitionC02Invoice(identity(),{invoiceId:replacementId,expectedRevision:1,phase:'approve'},auth).status,200);
  assert.equal(finance.transitionC02Invoice(identity(),{invoiceId:replacementId,expectedRevision:1,phase:'issue'},auth).status,200);
  const restoredFile=await restoreWithLitestream(recoveryFile,server.temp);
  const restored=new Database(restoredFile);
  try {
    restored.pragma('foreign_keys=ON');
    restored.pragma('recursive_triggers=ON');
    assert.equal(verifyC02Schema(restored),7);
    assert.throws(()=>validateC02Startup(restored),/completed writer cutover/);
    assert.equal(verifyAuditChain(restored,owner.org).ok,true);
    const restoreFinance=createFinance({db:restored});
    assert.deepEqual(restoreFinance.withdrawC02InvoiceApproval(withdrawalIdentity,withdrawalRequest,auth),withdrawal);
    assert.equal(auditCount(restored),1);
    assert.equal(link(restored,invoiceId).state,'cancelled');
    assert.equal(document(restored,replacementId).status,'issued');
  } finally {
    restored.close();
  }

});

test('independent SQLite processes serialize withdrawal against issue and duplicate withdrawal', async t => {
  const run=promisify(execFile);
  const worker=`
    import Database from 'better-sqlite3';
    import {createFinance} from './src/finance/service.js';
    import {linkC02Correction} from './src/c02-commercial.js';
    import {executeC02Command} from './src/c02-commands.js';
    const [file,org,actor,key,phase,raw,at]=process.argv.slice(1);
    const db=new Database(file,{timeout:5000});
    db.pragma('foreign_keys=ON');
    db.pragma('recursive_triggers=ON');
    const finance=createFinance({db});
    const identity={organisationId:org,actorId:actor,key};
    const auth=ctx=>ctx.role==='owner', data=JSON.parse(raw);
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,Number(at)-Date.now())));
    const result=phase==='withdraw' ? finance.withdrawC02InvoiceApproval(identity,data,auth)
      : phase==='abandon' ? finance.abandonC02Invoice(identity,data,auth)
      : phase==='draft' ? finance.draftC02Invoice(identity,data,auth)
      : phase==='correction' ? executeC02Command(db,{...identity,kind:'link_correction',payload:data},
        {authorize:auth,apply:ctx=>linkC02Correction(db,ctx,data)})
      : finance.transitionC02Invoice(identity,{...data,phase},auth);
    console.log(JSON.stringify(result));
    db.close();
  `;
  const race=async({server,owner},...operations)=>{
    const at=String(Date.now()+500);
    return Promise.all(operations.map(async([phase,data])=>{
      const key=randomUUID();
      const {stdout}=await run(process.execPath,['--input-type=module','-e',worker,server.dbPath,
        owner.org,owner.uid,key,phase,JSON.stringify(data),at]);
      return {key,phase,...JSON.parse(stdout)};
    }));
  };
  for (const competitor of ['issue','withdraw','abandon','approve']) {
    const {server,db,owner,invoice,invoiceId,call,payload}=await fixture(t);
    assert.equal((await call('POST',invoice+'/approve',{revision:1})).status,200);
    const data={invoiceId,expectedRevision:1,expectedOrderRevision:payload.expectedRevision,reason:'Concurrent owner review'};
    const outcomes=await race({server,owner},['withdraw',data],[competitor,data]);
    const winners=outcomes.filter(result=>result.status===200);
    assert.equal(winners.length,1,JSON.stringify(outcomes));
    if (winners[0].phase==='withdraw') {
      assert.equal(document(db,invoiceId).status,'draft');
      assert.equal(auditCount(db),1);
      assert.equal(link(db,invoiceId).invoice_revision,2);
      const replay=await call('POST',invoice+'/cancel',{action:'withdraw_approval',revision:1,
        order_revision:data.expectedOrderRevision,reason:data.reason},winners[0].key);
      assert.equal(replay.status,200,replay.text);
      assert.equal(auditCount(db),1);
    } else {
      assert.equal(document(db,invoiceId).status,'issued');
      assert.equal(auditCount(db),0);
      assert.equal(link(db,invoiceId).invoice_revision,1);
    }
  }
  const draftData=({orderId,reviewed},expectedRevision)=>({orderId,expectedRevision,reconciliation:{
    reason:reviewed.reason,allocations:reviewed.allocations,reviewed_total_minor:reviewed.reviewed_total_minor,
  }});
  const abandonment=await fixture(t);
  const expected=abandonment.payload.expectedRevision;
  const [cancel,newDraft]=await race(abandonment,
    ['abandon',{invoiceId:abandonment.invoiceId,expectedRevision:1,expectedOrderRevision:expected,reason:'Concurrent replacement draft'}],
    ['draft',draftData(abandonment,expected+1)]);
  assert.equal(cancel.status,200);
  assert.ok([201,409].includes(newDraft.status),JSON.stringify(newDraft));
  assert.equal(link(abandonment.db,abandonment.invoiceId).state,'cancelled');
  assert.equal(abandonment.db.prepare("SELECT count(*) FROM c02_invoice_links WHERE order_id=? AND state='linked'").pluck().get(abandonment.orderId),
    newDraft.status===201 ? 1 : 0);

  const correction=await fixture(t);
  const revision=correction.payload.expectedRevision;
  const abandoned=await correction.call('POST',correction.invoice+'/cancel',{
    action:'abandon_draft',revision:1,order_revision:revision,reason:'Open the order for correction',
  });
  assert.equal(abandoned.status,200,abandoned.text);
  const [linking,drafting]=await race(correction,
    ['correction',{...correction.payload,expectedRevision:revision+1}],
    ['draft',draftData(correction,revision+1)]);
  assert.deepEqual([linking.status,drafting.status].sort(),[201,409]);

});

test('withdrawal refuses contradictory and missing history and recovers without reverting changed sales settings', async t => {
  const {server,db,owner,invoice,invoiceId,call,payload}=await fixture(t);
  const other=await seedOwner(server,{email:'another@cp074.example.test'});
  const motion={action:'withdraw_approval',revision:1,order_revision:payload.expectedRevision,reason:'Review changed tax settings'};
  assert.equal((await server.call('POST',invoice+'/cancel',{cookie:other.cookie,body:motion,headers:{'Idempotency-Key':randomUUID()}})).status,404);
  assert.equal((await call('POST',invoice+'/approve',{revision:1})).status,200);
  db.prepare("UPDATE tenant_documents SET number='contradictory' WHERE id=?").run(invoiceId);
  assert.equal((await call('POST',invoice+'/cancel',motion)).json.code,'C02_APPROVAL_WITHDRAWAL_REVIEW');
  db.prepare("UPDATE tenant_documents SET number=NULL,approved_by='missing' WHERE id=?").run(invoiceId);
  assert.equal((await call('POST',invoice+'/cancel',motion)).json.code,'C02_APPROVAL_EVIDENCE_REVIEW');
  db.prepare("UPDATE tenant_documents SET approved_by=? WHERE id=?").run(owner.uid,invoiceId);
  const billingJob=db.prepare('SELECT work_order_id FROM tenant_documents WHERE id=?').pluck().get(invoiceId);
  db.prepare('UPDATE work_orders SET paid_cents=1 WHERE id=?').run(billingJob);
  assert.equal((await call('POST',invoice+'/cancel',motion)).json.code,'C02_APPROVAL_WITHDRAWAL_REVIEW');
  db.prepare("UPDATE work_orders SET paid_cents=0,due_at='contradictory' WHERE id=?").run(billingJob);
  assert.equal((await call('POST',invoice+'/cancel',motion)).json.code,'C02_APPROVAL_WITHDRAWAL_REVIEW');
  db.prepare('UPDATE work_orders SET due_at=NULL WHERE id=?').run(billingJob);
  assert.equal((await call('PUT','/api/saas/finance/settings',{gst_registered:false,prices_include_gst:false,accounting_basis:'accrual',
    bas_period:'quarterly',quote_valid_days:30,deposit_percent:0})).status,200);
  const blocked=await call('POST',invoice+'/issue',{revision:1});
  assert.equal(blocked.status,409,blocked.text);
  const withdrawn=await call('POST',invoice+'/cancel',motion);
  assert.equal(withdrawn.status,200,withdrawn.text);
  assert.equal((await call('POST',invoice+'/cancel',{...motion,action:'abandon_draft',revision:2})).status,200);
  assert.equal(db.prepare('SELECT gst_registered FROM fin_settings WHERE organisation_id=?').pluck().get(owner.org),0);
});

test('changed applicable ruleset does not block withdrawal or abandonment',async t=>{
  const {db,owner,invoice,invoiceId,call,payload}=await fixture(t);
  assert.equal((await call('POST',invoice+'/approve',{revision:1})).status,200);
  const finance=createFinance({db});
  const originalRule=finance.orgRules(owner.org).id;
  db.prepare("UPDATE organisations SET country='NZ' WHERE id=?").run(owner.org);
  assert.notEqual(finance.orgRules(owner.org).id,originalRule);
  assert.equal((await call('POST',invoice+'/issue',{revision:1})).status,409);
  const motion={action:'withdraw_approval',revision:1,order_revision:payload.expectedRevision,reason:'Review changed ruleset'};
  assert.equal((await call('POST',invoice+'/cancel',motion)).status,200);
  assert.equal((await call('POST',invoice+'/cancel',{...motion,action:'abandon_draft',revision:2})).status,200);
  assert.equal(link(db,invoiceId).state,'cancelled');
  assert.equal(db.prepare('SELECT country FROM organisations WHERE id=?').pluck().get(owner.org),'NZ');
});
