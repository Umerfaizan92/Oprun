import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import Database from 'better-sqlite3';
import { installC02Schema } from '../../src/c02-schema.js';
import { startServer } from '../../scripts/test-server.mjs';
import { installSyntheticStockSites, syntheticStockSites } from '../../scripts/fixtures/ind03-stock-sites.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const config='/api/saas/workspace-configuration';
const pipeline='/api/saas/pipeline';
const finance='/api/saas/finance';

async function connectedFixture(t,label) {
  const server=await startServer();
  t.after(()=>server.stop());
  const owner=await seedOwner(server,{email:`owner-${label}@eng09.example.test`});
  const db=new Database(server.dbPath);
  t.after(()=>db.close());
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  db.prepare("UPDATE organisations SET country='AU',address_state='WA',abn='51824753556' WHERE id=?").run(owner.org);
  // Accepted synthetic installer on an already running, fresh empty test database.
  installC02Schema(db);
  const call=(m,path,body,headers={},actor=owner)=>server.call(m,path,{body,headers,cookie:actor.cookie});
  const check=async (status,...args)=>{
    const result=await call(...args);
    assert.equal(result.status,status,result.text.slice(0,1500));
    return result.json;
  };
  await check(200,'PUT',finance+'/settings',{gst_registered:true,prices_include_gst:false,
    accounting_basis:'accrual',bas_period:'quarterly',quote_valid_days:30,deposit_percent:0});
  return {server,owner,db,call,check};
}

async function createEnquiry(check) {
  const customer=(await check(201,'POST','/api/saas/customers',{name:'Synthetic Buyer'})).id;
  const enquiry=(await check(201,'POST',pipeline+'/enquiries',{title:'Synthetic enquiry',customer_id:customer})).id;
  return {customer,enquiry};
}

test('finance formalisation failure rolls back the quotation and enquiry transition',async t=>{
  const {owner,db,check}=await connectedFixture(t,'rollback');
  const {enquiry}=await createEnquiry(check);
  const path=`${pipeline}/enquiries/${enquiry}/quote`;
  db.exec(`CREATE TRIGGER eng09_abort_quote_line BEFORE INSERT ON fin_lines
    BEGIN SELECT RAISE(ABORT,'synthetic unavailable line write'); END`);
  try { await check(500,'POST',path,{amount:20,gst_applies:true}); }
  finally { db.exec('DROP TRIGGER eng09_abort_quote_line'); }
  const docs=db.prepare('SELECT kind,status FROM tenant_documents WHERE organisation_id=?').all(owner.org);
  assert.deepEqual(docs,[{kind:'enquiry',status:'open'}]);
  const result=await check(201,'POST',path,{amount:20,gst_applies:true});
  const {document}=await check(200,'GET',finance+'/documents/'+result.id);
  assert.ok(document.number);
  assert.equal(document.lines.length,1);
  assert.equal(document.total_cents,2200);
});

for (const model of ['service','product','hybrid','hybrid-product-first','hybrid-service-first']) {
  test(`${model} journey uses approved configuration, customer and enquiry through to unissued Finance draft`,async t=>{
    const {server,owner,db,call,check}=await connectedFixture(t,model);
    const product=model!=='service', service=model!=='product';
    const successor=model.startsWith('hybrid-');
    const value=[...(product?['products: Retail parts']:[]),...(service?['services: Installation']:[])].join('\n');
    const {session}=await check(200,'GET','/api/saas/onboarding/interview');
    await check(200,'PUT','/api/saas/onboarding/interview/answers/business_activities',{value,state:'answered',revision:session.revision});
    const approvePlan=async ()=>{
      const {proposal,current}=await check(200,'GET',config+'/adaptive-proposal');
      return check(201,'POST',config+'/adaptive-proposal/approve',{consent:true,expected_revision:current.revision,
        expected_context:current.context,proposal_token:proposal.proposal_token});
    };
    const initialPlan=await approvePlan();
    async function operatingRevision(previous,location) {
      const input={expected_revision:previous.revision,expected_context:previous.context,
        activities:previous.configuration.activities.map(activity=>({
          key:activity.key,declaration:{role:'secondary',model:activity.label==='Retail parts'?'products':'services',
            payer:'customer',scope:'ordinary',locations:[{code:location,mode:'premises',state:'reported',country:'AU',region:'WA'}]},
        }))};
      const {operating_token}=await check(200,'POST',config+'/operating-context/preview',input);
      return check(201,'POST',config+'/operating-context/approve',{...input,consent:true,operating_token});
    }
    const plan=await operatingRevision(initialPlan,'Synthetic branch');
    const {customer,enquiry}=await createEnquiry(check);
    let item, site;
    if(product){
      item=(await check(201,'POST','/api/saas/stock/items',{name:'Synthetic spare',sku:'HYBRID-PART',unit:'each',cost:2})).id;
      await check(201,'POST',`/api/saas/stock/items/${item}/operations`,{action:'enroll',unit:'each',quantumAtoms:1000000},
        {'Idempotency-Key':randomUUID()});
      if (successor) {
        installSyntheticStockSites(db);
        const sites=syntheticStockSites(db);
        const command=payload=>sites.command({organisationId:owner.org,actorId:owner.uid,key:randomUUID()},payload);
        const created=command({action:'approve_site',label:'Synthetic parts pool',type:model==='hybrid-product-first'?'vehicle':'workshop'});
        assert.equal(created.status,201);
        site=created.body.site_id;
        assert.equal(command({action:'bind_empty_pool',site,item}).status,201);
      }
      const move=await call('POST',`/api/saas/stock/items/${item}/move`,{kind:'in',qty:'3',unit_cost:2},
        {'Idempotency-Key':randomUUID()});
      assert.ok([200,201].includes(move.status),move.text);
    }
    const quoteId=(await check(201,'POST',`${pipeline}/enquiries/${enquiry}/quote`,{amount:20,gst_applies:true})).id;
    const quotePath=finance+'/documents/'+quoteId;
    const lines=[...(product?[{description:'Parts',quantity:1,unit_price:20,tax_code:'GST'}]:[]),
      ...(service?[{description:'Installation',quantity:1,unit_price:50,tax_code:'GST'}]:[])];
    await check(200,'PUT',quotePath,{lines});
    const {document:quote}=await check(200,'GET',quotePath);
    await check(200,'POST',quotePath+'/approve',{revision:quote.revision});
    await check(200,'POST',quotePath+'/issue',{});
    const accept='/api/saas/business-hub/quote/'+quoteId+'/accept';
    await check(409,'POST',accept,{revision:quote.revision+1,evidence:'Synthetic acceptance evidence'});
    await check(200,'POST',accept,{revision:quote.revision,evidence:'Synthetic acceptance evidence'});
    const ops=pipeline+'/commercial-operations';
    const c02=(status,payload,key=randomUUID())=>check(status,'POST',ops,payload,{'Idempotency-Key':key});
    const order=await c02(201,{action:'draft',quoteId,quoteRevision:quote.revision});
    const bindings=()=>quote.lines.map((line,i)=>{
      const kind=product&&i===0?'product':'service';
      const activity=plan.configuration.activities.find(a=>a.label===(kind==='product'?'Retail parts':'Installation'));
      assert.ok(activity,JSON.stringify(plan.configuration.activities));
      return {lineId:line.id,kind,...(kind==='product'?{itemId:item}:{}),
        attribution:{revision:plan.revision,activityId:activity.key,packId:activity.pack_key,locationOrdinal:0}};
    });
    const confirm={action:'confirm',orderId:order.order_id,expectedRevision:order.revision,
      quoteRevision:quote.revision,bindings:bindings()};
    const stale={...confirm,bindings:confirm.bindings.map(b=>({...b,attribution:{...b.attribution,revision:initialPlan.revision}}))};
    assert.equal((await c02(409,stale)).code,'C02_ACTIVITY_UNAVAILABLE');
    if(model==='hybrid'){
      const foreign=await seedOwner(server,{email:'other@eng09.example.test'});
      assert.equal((await call('GET',quotePath,undefined,{},foreign)).status,404);
      assert.equal((await call('POST',ops,confirm,{'Idempotency-Key':randomUUID()},foreign)).status,404);
      const role=db.prepare('UPDATE memberships SET role=? WHERE organisation_id=? AND user_id=?');
      role.run('employee',owner.org,owner.uid);
      try {await check(403,'POST',ops,confirm,{'Idempotency-Key':randomUUID()});}
      finally {role.run('owner',owner.org,owner.uid);}
    }
    const key=randomUUID();
    const confirmed=await c02(200,confirm,key);
    assert.deepEqual(await c02(200,confirm,key),confirmed);
    const later=await operatingRevision(plan,'Later branch');
    assert.ok(later.revision>plan.revision);
    const frozen=db.prepare('SELECT approved_revision,location_label FROM c02_lines WHERE organisation_id=? AND order_id=?')
      .all(owner.org,order.order_id);
    assert.deepEqual(frozen,lines.map(()=>({approved_revision:plan.revision,location_label:'Synthetic branch'})));
    let revision=confirmed.revision;
    let job=confirmed.work_order_id;
    if(service){
      if(product)assert.equal((await c02(409,{action:'fulfil_product',lineId:quote.lines[0].id,expectedRevision:revision,quantity:'1'})).code,'C02_BILLING_ANCHOR_REVIEW');
      const book=await check(201,'POST',`${pipeline}/quotes/${quoteId}/book`,{
        start_at:new Date(Date.now()+48*3600000).toISOString(),revision:quote.revision});
      job=book.work_order_id;
      const productFirst=model==='hybrid-product-first';
      const jobDraftPath=`${finance}/jobs/${job}/draft-invoice`;
      const completeJob=()=>check(200,'POST',`${pipeline}/jobs/${job}/complete`,{});
      const rejectDraft=()=>check(409,'POST',jobDraftPath,{revision},{'Idempotency-Key':randomUUID()});
      if (successor) {
        await check(409,'POST',finance+'/documents',{
          kind:'invoice', customer_id:customer, title:'Unbound ordinary draft', work_order_id:job, lines,
        });
        if (!productFirst) {
          await completeJob();
          await rejectDraft();
        }
      }
      revision=(await c02(200,{action:'bind_service',orderId:order.order_id,bookingId:book.id,expectedRevision:revision})).revision;
      if (productFirst) {
        revision=(await c02(200,{action:'fulfil_product',lineId:quote.lines[0].id,expectedRevision:revision,quantity:'1'})).revision;
        await rejectDraft();
      }
      if (!successor || productFirst) await completeJob();
      const complete={action:'fulfil_service',lineId:quote.lines.at(-1).id,expectedRevision:revision};
      const completionKey=randomUUID();
      const completion=await c02(200,complete,completionKey);
      revision=completion.revision;
      if (successor) {
        assert.deepEqual(await c02(200,complete,completionKey),completion);
        if (!productFirst) await rejectDraft();
      }
    } else {
      assert.ok(job);
      await check(409,'POST',`${pipeline}/jobs/${job}/complete`,{});
    }
    if(product && model!=='hybrid-product-first')revision=(await c02(200,{action:'fulfil_product',lineId:quote.lines[0].id,expectedRevision:revision,quantity:'1'})).revision;
    const draftPath=`${finance}/jobs/${job}/draft-invoice`;
    const draftHeaders={'Idempotency-Key':randomUUID()};
    const bill=await check(201,'POST',draftPath,{revision},draftHeaders);
    assert.deepEqual(await check(201,'POST',draftPath,{revision},draftHeaders),bill);
    const {document:invoice}=await check(200,'GET',`${finance}/documents/${bill.invoice_id}`);
    assert.equal(invoice.stored_status,'draft');
    assert.equal(invoice.issued_at,null);
    assert.equal(invoice.total_cents,(product?2200:0)+(service?5500:0));
    assert.equal(invoice.lines.length,lines.length);
    if (successor) {
      const mapped=db.prepare(`SELECT p.site,p.sku,r.item_id,r.held_atoms,o.billing_job_id,o.booking_id,
        m.work_order_id AS movement_job,m.item_id AS movement_item,i.billed_atoms
        FROM c02_invoice_lines i
        JOIN c02_orders o ON o.organisation_id=i.organisation_id AND o.id=i.order_id
        JOIN c02_reservations r ON r.organisation_id=i.organisation_id AND r.line_id=i.line_id
        JOIN ind03_pools p ON p.org=r.organisation_id AND p.item=r.item_id
        JOIN c02_fulfilments f ON f.organisation_id=i.organisation_id AND f.line_id=i.line_id
        JOIN stock_moves m ON m.organisation_id=f.organisation_id AND m.id=f.movement_id
        WHERE i.organisation_id=? AND i.invoice_id=? AND i.line_id=?`).get(owner.org,bill.invoice_id,quote.lines[0].id);
      assert.equal(mapped.site,site);
      assert.equal(mapped.sku,'HYBRID-PART');
      assert.equal(mapped.item_id,item);
      assert.equal(mapped.held_atoms,0);
      assert.equal(mapped.billing_job_id,job);
      assert.ok(mapped.booking_id);
      assert.equal(mapped.movement_job,null);
      assert.equal(mapped.movement_item,item);
      assert.equal(mapped.billed_atoms,1000000);
      await check(409,'POST',draftPath,{revision},{'Idempotency-Key':randomUUID()});
    }
    const preserved=db.prepare('SELECT source_id,customer_id,revision FROM tenant_documents WHERE id=?').get(quoteId);
    assert.deepEqual(preserved,{source_id:enquiry,customer_id:customer,revision:quote.revision});
    assert.equal(db.prepare('SELECT count(*) FROM job_payments WHERE organisation_id=?').pluck().get(owner.org),0);
  });
}
