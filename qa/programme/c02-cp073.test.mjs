import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import Database from 'better-sqlite3';
import { quoteLocalDate, organisationTimezone } from '../../src/quote-acceptance.js';
import { installC02Schema } from '../../src/c02-schema.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

test('B4 refuses correction on drafts and approved invoices, then allows it after issue without changing financial evidence', async t => {
  const server = await startServer();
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
  installC02Schema(db);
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
  assert.equal(wrongTotal.json.reason,'reviewed_total_mismatch');
  assert.match(wrongTotal.json.error,/differs from the calculated/);
  const draft=await call('POST',draftPath,reviewed);
  assert.equal(draft.status,201,draft.text);
  const invoice=finance+'/documents/'+draft.json.invoice_id;
  const payload={action:'link_correction',orderId:original.order_id,replacementId:replacement.order_id,
    expectedRevision:cancelled.json.revision,replacementRevision:replacement.revision,reason:'Replace cancelled quantity',
    mappings:[{originalLineId:original.lineId,replacementLineId:replacement.lineId,atoms:1000000}]};
  const tables=['c02_order_corrections','c02_orders','stock_moves','c02_fulfilments','tenant_documents',
    'c02_invoice_lines','c02_reconciliations','c02_reconciliation_allocations','job_payments','audit_logs'];
  const snapshot=()=>Object.fromEntries(tables.map(table=>[table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all()]));
  async function refuseLink() {
    const before=snapshot(), key=randomUUID();
    const refusal=await cmd(payload,key);
    assert.equal(refusal.status,409,refusal.text);
    assert.equal(refusal.json.code,'C02_CORRECTION_UNISSUED_INVOICE');
    assert.match(refusal.json.error,/Issue it first/);
    assert.deepEqual(snapshot(),before);
    assert.deepEqual((await cmd(payload,key)).json,refusal.json);
    return key;
  }
  await refuseLink();
  assert.equal((await call('POST',invoice+'/approve',{revision:1})).status,200);
  const refusalKey=await refuseLink();
  const beforeProbe=snapshot();
  const tryAdvance=db.transaction(()=>{
    db.prepare("UPDATE tenant_documents SET revision=2,status='draft',approved_by=NULL,approved_revision=NULL WHERE id=?").run(draft.json.invoice_id);
    db.prepare('UPDATE c02_invoice_links SET invoice_revision=2 WHERE invoice_id=?').run(draft.json.invoice_id);
  });
  assert.throws(()=>tryAdvance.immediate(),/C02 invoice link cannot be changed/);
  assert.deepEqual(snapshot(),beforeProbe);
  const run=promisify(execFile);
  const worker=`
    import Database from 'better-sqlite3';
    import {createFinance} from './src/finance/service.js';
    import {linkC02Correction} from './src/c02-commercial.js';
    import {executeC02Command} from './src/c02-commands.js';
    const [file,organisationId,actorId,key,phase,argument,instant]=process.argv.slice(1);
    const db=new Database(file,{timeout:5000});
    db.pragma('foreign_keys=ON');
    db.pragma('recursive_triggers=ON');
    const authorized=ctx=>ctx.role==='owner';
    const identity={organisationId,actorId,key};
    await new Promise(resolve=>setTimeout(resolve,Math.max(0,Number(instant)-Date.now())));
    const r=phase==='issue'
      ? createFinance({db}).transitionC02Invoice(identity,{invoiceId:argument,expectedRevision:1,phase},authorized)
      : executeC02Command(db,{...identity,kind:'link_correction',payload:JSON.parse(argument)},
        {authorize:authorized,apply:ctx=>linkC02Correction(db,ctx,JSON.parse(argument))});
    console.log(JSON.stringify(r));
    db.close();
  `;
  const at=String(Date.now()+500);
  const compete=async(phase,argument)=>JSON.parse((await run(process.execPath,['--input-type=module','-e',worker,
    server.dbPath,owner.org,owner.uid,randomUUID(),phase,argument,at])).stdout);
  const [issue,link]=await Promise.all([compete('issue',draft.json.invoice_id),compete('link',JSON.stringify(payload))]);
  assert.equal(issue.status,200,JSON.stringify(issue));
  assert.ok([201,409].includes(link.status),JSON.stringify(link));
  assert.equal((await cmd(payload,refusalKey)).json.code,'C02_CORRECTION_UNISSUED_INVOICE');
  const issuedBefore=snapshot();
  if (link.status===409) {
    assert.equal(link.body.code,'C02_CORRECTION_UNISSUED_INVOICE');
    const linked=await cmd(payload);
    assert.equal(linked.status,201,linked.text);
  }
  const issuedAfter=snapshot();
  assert.equal(issuedAfter.c02_order_corrections.length,1);
  for (const table of ['stock_moves','c02_fulfilments','c02_invoice_lines','c02_reconciliations','c02_reconciliation_allocations','job_payments'])
    assert.deepEqual(issuedAfter[table],beforeProbe[table],table);
  assert.deepEqual(issuedAfter.tenant_documents,issuedBefore.tenant_documents);
  const booked=await quote('Booked quotation',1);
  // An existing legacy booking is represented by the booked state. Guidance
  // must reflect the positive booking evidence even if issue evidence is absent.
  db.prepare("UPDATE tenant_documents SET status='booked' WHERE id=?").run(booked.id);
  const blocked=await cmd({action:'draft',quoteId:booked.id,quoteRevision:booked.revision});
  assert.equal(blocked.status,409);
  assert.equal(blocked.json.reason,'already_booked');
});

test('E13 owner confirms an IANA time zone without rewriting another tenant or historic documents', async t => {
  const s=await startServer();
  t.after(()=>s.stop());
  const owner=await seedOwner(s,{email:'zone@cp073.example.test'});
  const second=await seedOwner(s,{email:'other-zone@cp073.example.test'});
  const path='/api/saas/finance/settings';
  const get=cookie=>s.call('GET',path,{cookie});
  const put=(timezone)=>s.call('PUT',path,{cookie:owner.cookie,body:{action:'confirm_organisation_timezone',timezone}});
  assert.equal((await get(owner.cookie)).json.organisation_timezone.owner_confirmed,false);
  assert.equal((await put('+10:00')).status,400);
  assert.equal((await put('Australia/NotATimezone')).status,400);
  const other=(await get(second.cookie)).json.organisation_timezone;
  for (const zone of ['Australia/Perth','Australia/Sydney','Australia/Brisbane','Australia/Adelaide','Australia/Darwin','Australia/Hobart','Pacific/Auckland','America/New_York']) {
    const saved=await put(zone);
    assert.equal(saved.status,200,saved.text);
    assert.deepEqual(saved.json.organisation_timezone,{configured:organisationTimezone(zone),owner_confirmed:true});
  }
  assert.deepEqual((await get(second.cookie)).json.organisation_timezone,other);
  const local=(timezone,instant)=>quoteLocalDate({prepare:()=>({get:()=>({timezone})})},owner.org,Date.parse(instant));
  // At 13:30 UTC in Australian summer, Sydney and Hobart have crossed
  // midnight; Brisbane, Adelaide, Darwin and Perth have not.
  for(const zone of ['Sydney','Hobart']) assert.equal(local('Australia/'+zone,'2026-01-25T13:29:00Z'),'2026-01-26');
  for(const zone of ['Perth','Brisbane','Darwin','Adelaide']) assert.equal(local('Australia/'+zone,'2026-01-25T13:29:00Z'),'2026-01-25');
  assert.equal(local('Australia/Sydney','2026-06-25T13:29:00Z'),'2026-06-25');
  assert.equal(local('Australia/Adelaide','2026-01-25T13:31:00Z'),'2026-01-26');
  assert.equal(local('Pacific/Auckland','2026-01-25T11:01:00Z'),'2026-01-26');
  assert.equal(local('America/New_York','2026-01-25T04:59:00Z'),'2026-01-24');
  assert.equal(local('America/New_York','2026-01-25T05:00:00Z'),'2026-01-25');
});
