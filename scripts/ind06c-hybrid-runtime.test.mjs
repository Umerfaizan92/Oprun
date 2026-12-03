import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import express from 'express';
import {createDb} from '../src/db.js';
import {installFinanceRoutes} from '../src/finance/routes.js';
import {createFinance} from '../src/finance/service.js';
import {installBusinessHub} from '../src/business-hub.js';
import {installPipeline} from '../src/pipeline.js';
import {installC02Schema} from '../src/c02-schema.js';
import {initialiseWorkspaceConfigurationSchema} from '../src/workspace-configuration-schema.js';
import {installC02OwnerRoutes} from '../src/c02-owner-routes.js';
import {moveC02Stock} from '../src/c02-stock.js';

for (const productFirst of [true,false]) test(`hybrid runtime: ${productFirst?'product first':'service first'}`,async t=>{
  const db=createDb(':memory:');
  const app=express(), now=new Date().toISOString();
  app.use(express.json());
  const staffAccess={can:req=>req.saas.role==='owner'}, saasAudit=()=>{};
  const requireSaasUser=(req,res,next)=>{
    req.saas=db.prepare("SELECT * FROM memberships WHERE user_id=? AND status='active'").get(req.get('x-fixture-actor'));
    return req.saas ? next() : res.sendStatus(401);
  };
  const requireSaasRole=(...roles)=>(req,res,next)=>roles.includes(req.saas.role)?next():res.sendStatus(403);
  installBusinessHub(app,{db,requireSaasUser,requireSaasRole,staffAccess,saasAudit});
  installPipeline(app,{db,requireSaasUser,staffAccess,saasAudit});
  const finance=createFinance({db});
  db.exec("ALTER TABLE organisations ADD COLUMN modules_json TEXT; ALTER TABLE onboarding_profiles ADD COLUMN pipeline_stages_json TEXT;");
  initialiseWorkspaceConfigurationSchema(db);
  installC02Schema(db);
  for (const actor of ['owner','foreign']) {
    db.prepare('INSERT INTO organisations (id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)').run(actor,actor,actor,now,now);
    db.prepare('INSERT INTO users (id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES (?,?,?,?,?,?,?)')
      .run(actor,actor+'@example.test',actor,'fixture','fixture',now,now);
    db.prepare("INSERT INTO memberships (organisation_id,user_id,role,status,created_at) VALUES (?,?,'owner','active',?)").run(actor,actor,now);
  }
  installC02OwnerRoutes(app,{db,requireSaasUser,requireSaasRole,
    authorizeC02Owner:(req,context)=>req.saas.role==='owner' && context.role==='owner' && req.saas.user_id===context.actorId});
  installFinanceRoutes(app,{db,finance,requireSaasUser,requireSaasRole,authorizeC02Finance:(req,context)=>
    req.saas.role==='owner' && context.role==='owner' && req.saas.user_id===context.actorId});
  const server=app.listen(0,'127.0.0.1');
  await new Promise(resolve=>server.once('listening',resolve));
  t.after(()=>{server.closeAllConnections();server.close();db.close();});
  const base='http://127.0.0.1:'+server.address().port+'/api/saas';
  const locations='/stock/locations';
  async function call(path,body,actor='owner',key=randomUUID()) {
    const response=await fetch(base+path,{method:body?'POST':'GET',headers:{'x-fixture-actor':actor,
      'content-type':'application/json','Idempotency-Key':key},body:body&&JSON.stringify(body)});
    const text=await response.text();
    return {status:response.status,body:response.headers.get('content-type')?.includes('json')?JSON.parse(text):text};
  }
  async function createItem(name) {
    const id=randomUUID();
    db.prepare("INSERT INTO stock_items(id,organisation_id,name,sku,unit,created_at,updated_at) VALUES (?,'owner',?,'SKU-1','each',?,?)")
      .run(id,name,now,now);
    assert.equal((await call('/stock/items/'+id+'/operations',{action:'enroll',unit:'each',quantumAtoms:1000000})).status,201);
    return id;
  }
  async function check(status,path,body,actor,key) {
    const response=await call(path,body,actor,key);
    assert.equal(response.status,status,JSON.stringify(response.body));
    return response.body;
  }
  const item=await createItem('Fixture parts');
  const {site_id:pool}=await check(201,locations,{action:'approve_site',label:'Vehicle stock',type:'vehicle'});
  await check(201,locations,{action:'bind_empty_pool',site:pool,item});
  db.transaction(()=>moveC02Stock(db,{organisationId:'owner',actorId:'owner'},
    {itemId:item,kind:'in',quantity:'2',unitCost:null,jobId:null,note:null}))();
  const customer=randomUUID();
  db.prepare("INSERT INTO tenant_customers (id,organisation_id,name,created_at,updated_at) VALUES (?,'owner','Fixture buyer',?,?)").run(customer,now,now);
  db.exec("UPDATE organisations SET country='AU',address_state='WA',abn='51824753556' WHERE id='owner'");
  finance.saveSettings('owner',{gst_registered:1,prices_include_gst:0},'owner');
  const prepared=finance.create('owner','owner',{kind:'quote',customer_id:customer,title:'Supply and install',
    lines:[{description:'Part',quantity:2,unit_cents:2000,tax_code:'GST'},{description:'Installation',quantity:1,unit_cents:5000,tax_code:'GST'}]});
  assert.ok(prepared.ok,JSON.stringify(prepared));
  const quote=prepared.document;
  assert.ok(finance.approve('owner',quote.id,'owner',quote.revision).ok);
  assert.ok(finance.issue('owner',quote.id,'owner').ok);
  db.prepare("UPDATE tenant_documents SET status='accepted' WHERE id=?").run(quote.id);
  const attribution={revision:1,activityId:'installation',packId:'installation',locationOrdinal:0};
  const activity={key:'installation',pack_key:'installation',operating_context:{review:'owner_reviewed',declaration:{
    role:'primary',model:'hybrid',payer:'customer',scope:'ordinary',locations:[
      {code:'Workshop',mode:'premises',state:'reported',country:'AU',region:'WA'},
      {code:'Mobile west',mode:'mobile',state:'reported',country:'AU',region:'WA'},
    ]}}};
  db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at)
    VALUES ('owner',1,1,?,?,'fixture','owner',?)`).run(
    JSON.stringify({activities:[activity],packs:[{key:'installation'}]}),
    JSON.stringify({composition:{models:[{activity_key:'installation',model:'hybrid'}]}}),now);
  const commercial='/pipeline/commercial-operations';
  const draft=await check(201,commercial,{action:'draft',quoteId:quote.id,quoteRevision:quote.revision});
  const order=draft.order_id, [product,service]=quote.lines;
  const confirmed=await check(200,commercial,{action:'confirm',orderId:order,expectedRevision:draft.revision,quoteRevision:quote.revision,bindings:[
    {lineId:product.id,kind:'product',itemId:item,attribution},
    {lineId:service.id,kind:'service',attribution},
  ]});
  const {id:booking,work_order_id:job}=await check(201,'/pipeline/quotes/'+quote.id+'/book',
    {revision:quote.revision,start_at:'2090-08-01T08:00:00+08:00',operating_site:attribution});
  const bill='/finance/jobs/'+job+'/draft-invoice';
  const legacy='/pipeline/jobs/'+job+'/invoice';
  const complete='/pipeline/jobs/'+job+'/complete';
  await check(409,bill,{revision:confirmed.revision});
  await check(409,legacy,{});
  const bind={action:'bind_service',orderId:order,bookingId:booking,expectedRevision:confirmed.revision};
  const originalSnapshot=db.prepare('SELECT operating_site_json FROM tenant_documents WHERE id=?').pluck().get(booking);
  // Simulate an incompatible historic booking record created by a different writer.
  const mutateSite=value=>db.prepare('UPDATE tenant_documents SET operating_site_json=? WHERE id=?').run(value,booking);
  mutateSite(JSON.stringify({...JSON.parse(originalSnapshot),location_ordinal:1}));
  await check(409,commercial,bind);
  assert.equal(db.prepare('SELECT billing_job_id FROM c02_orders WHERE id=?').pluck().get(order),null);
  mutateSite(originalSnapshot);
  await check(404,commercial,bind,'foreign');
  await check(409,commercial,{...bind,bookingId:randomUUID()});
  const linked=await check(200,commercial,bind);
  mutateSite(JSON.stringify({...JSON.parse(originalSnapshot),location_ordinal:1}));
  const rejected=await check(409,commercial,{action:'fulfil_product',lineId:product.id,expectedRevision:linked.revision,quantity:'1'});
  assert.equal(rejected.code,'C02_BILLING_ANCHOR_REVIEW');
  assert.equal(db.prepare("SELECT count(*) FROM stock_moves WHERE kind='use'").pluck().get(),0);
  assert.equal(db.prepare('SELECT held_atoms FROM c02_reservations WHERE line_id=?').pluck().get(product.id),2000000);
  mutateSite(originalSnapshot);
  const view=await check(200,'/pipeline/commercial-orders/'+order);
  assert.equal(view.service_job.work_order_id,job);
  assert.equal(view.lines[0].stock_location.id,pool);
  assert.equal(JSON.parse(originalSnapshot).location_label,'Workshop');
  const finish=async revision=>{
    const key=randomUUID();
    const first=await check(200,complete,{},'owner',key);
    assert.deepEqual(await check(200,complete,{},'owner',key),first);
    await check(409,complete,{});
    return check(200,commercial,{action:'fulfil_service',lineId:service.id,expectedRevision:revision});
  };
  const deliver=async revision=>{
    const key=randomUUID();
    const action={action:'fulfil_product',lineId:product.id,expectedRevision:revision,quantity:'1'};
    const first=await check(200,commercial,action,'owner',key);
    assert.deepEqual(await check(200,commercial,action,'owner',key),first);
    await check(409,commercial,{...action,quantity:'2'},'owner',key);
    await check(409,commercial,action);
    return first;
  };
  const first=await (productFirst?deliver:finish)(linked.revision);
  await check(409,bill,{revision:first.revision});
  const second=await (productFirst?finish:deliver)(first.revision);
  await check(409,bill,{revision:second.revision});
  const remainder=await check(200,commercial,{action:'cancel',lineId:product.id,expectedRevision:second.revision,quantity:'1'});
  mutateSite(JSON.stringify({...JSON.parse(originalSnapshot),location_ordinal:1}));
  assert.equal((await check(409,bill,{revision:remainder.revision})).code,'C02_BILLING_EVIDENCE_REQUIRED');
  assert.equal(db.prepare("SELECT count(*) FROM tenant_documents WHERE kind='invoice'").pluck().get(),0);
  mutateSite(originalSnapshot);
  const key=randomUUID();
  const [result,replay]=await Promise.all([
    check(201,bill,{revision:remainder.revision},'owner',key),
    check(201,bill,{revision:remainder.revision},'owner',key),
  ]);
  assert.deepEqual(result,replay);
  await check(409,bill,{revision:remainder.revision});
  await check(409,legacy,{});
  const {document}=await check(200,'/finance/documents/'+result.invoice_id);
  assert.equal(document.total_cents,7700);
  assert.equal(document.issued_at,null);
  assert.equal(document.stored_status,'draft');
  assert.equal(document.work_order_id,job);
  const source=db.prepare(`SELECT i.line_id,i.billed_atoms,f.movement_id,f.work_order_id,
      m.work_order_id AS legacy_job,m.item_id
    FROM c02_invoice_lines i JOIN c02_fulfilments f ON f.organisation_id=i.organisation_id AND f.line_id=i.line_id
    LEFT JOIN stock_moves m ON m.organisation_id=f.organisation_id AND m.id=f.movement_id
    WHERE i.organisation_id='owner' AND i.invoice_id=?`).all(result.invoice_id);
  assert.equal(source.length,2);
  assert.equal(source.find(row=>row.line_id===product.id).item_id,item);
  assert.equal(source.find(row=>row.line_id===product.id).legacy_job,null);
  assert.equal(source.find(row=>row.line_id===product.id).billed_atoms,1000000);
  assert.equal(source.find(row=>row.line_id===service.id).work_order_id,job);
  assert.equal(db.prepare('SELECT held_atoms FROM c02_reservations WHERE line_id=?').pluck().get(product.id),0);
  assert.equal(db.prepare("SELECT count(*) FROM stock_moves WHERE kind='use'").pluck().get(),1);
  for (const role of ['manager','employee','contractor']) {
    db.prepare("UPDATE memberships SET role=? WHERE user_id='owner'").run(role);
    await check(403,commercial,bind);
    await check(403,bill,{revision:remainder.revision},'owner',key);
  }
  db.exec("UPDATE memberships SET status='suspended' WHERE user_id='owner'");
  await check(401,bill,{revision:remainder.revision},'owner',key);
});
