// Synthetic route fixture adapted from scripts/ind06c-hybrid-runtime.test.mjs.
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import express from 'express';
import {createDb} from '../../src/db.js';
import {installFinanceRoutes} from '../../src/finance/routes.js';
import {createFinance} from '../../src/finance/service.js';
import {installBusinessHub} from '../../src/business-hub.js';
import {installPipeline} from '../../src/pipeline.js';
import {installC02Schema} from '../../src/c02-schema.js';
import {initialiseWorkspaceConfigurationSchema} from '../../src/workspace-configuration-schema.js';
import {installC02OwnerRoutes} from '../../src/c02-owner-routes.js';
import {moveC02Stock} from '../../src/c02-stock.js';

test('supported service anchor permits one service-first fulfilment while stock and Finance stay fenced',async t=>{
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
  const fixtureErrors=[];
  app.use((error,_req,res,_next)=>{
    fixtureErrors.push(error);
    res.status(500).json({code:'FIXTURE_SERVER_ERROR'});
  });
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

  const completedKey=randomUUID();
  const completed=await check(200,complete,{},'owner',completedKey);
  assert.deepEqual(await check(200,complete,{},'owner',completedKey),completed);
  const fulfil={action:'fulfil_service',lineId:service.id,expectedRevision:confirmed.revision};
  assert.equal((await check(409,commercial,fulfil)).code,'C02_SERVICE_EVIDENCE_REQUIRED');
  const bindKey=randomUUID();
  const linked=await check(200,commercial,bind,'owner',bindKey);
  assert.deepEqual(await check(200,commercial,bind,'owner',bindKey),linked);
  const anchor=()=>db.prepare(`SELECT organisation_id,customer_id,quote_id,booking_id,billing_anchor_kind,billing_job_id
    FROM c02_orders WHERE id=?`).get(order);
  assert.deepEqual(anchor(),{organisation_id:'owner',customer_id:customer,quote_id:quote.id,
    booking_id:booking,billing_anchor_kind:'service',billing_job_id:job});
  const frozen=db.prepare(`SELECT organisation_id,approved_revision,activity_id,pack_id,location_ordinal
    FROM c02_lines WHERE order_id=? AND id=? AND frozen_at IS NOT NULL`).get(order,service.id);
  assert.deepEqual(frozen,{organisation_id:'owner',approved_revision:1,activity_id:'installation',
    pack_id:'installation',location_ordinal:0});
  const bookingRow=db.prepare('SELECT organisation_id,customer_id,source_id,work_order_id FROM tenant_documents WHERE id=?').get(booking);
  assert.deepEqual(bookingRow,{organisation_id:'owner',customer_id:customer,source_id:quote.id,work_order_id:job});
  const site=JSON.parse(originalSnapshot);
  assert.equal(site.location_label,'Workshop');
  for(const key of ['approved_revision','activity_id','pack_id','location_ordinal']) assert.equal(site[key],frozen[key]);

  const action={...fulfil,expectedRevision:linked.revision};
  const fulfilments=()=>db.prepare('SELECT kind,work_order_id FROM c02_fulfilments WHERE organisation_id=? AND line_id=?').all('owner',service.id);
  mutateSite(JSON.stringify({...site,location_ordinal:1}));
  await check(409,commercial,action);
  assert.deepEqual(fulfilments(),[]);
  mutateSite(originalSnapshot);
  await check(404,commercial,action,'foreign');

  const key=randomUUID();
  const stateTables=['c02_orders','c02_lines','c02_fulfilments','c02_reservations',
    'stock_items','stock_moves','work_orders','audit_logs','c02_commands','tenant_documents',
    'c02_invoice_links','user_notifications','security_notifications','verification_delivery_log'];
  const snapshot=()=>Object.fromEntries(stateTables.map(table=>[
    table,db.prepare('SELECT * FROM '+table+' ORDER BY rowid').all(),
  ]));
  const auditCount=()=>db.prepare("SELECT count(*) FROM audit_logs WHERE action='c02.fulfil_service'")
    .pluck().get();
  const before=snapshot();
  const auditsBefore=auditCount();
  const provisional=[];
  db.function('observe_service_receipt_boundary',(workOrder,revision,audits)=>{
    provisional.push({workOrder,revision,audits});
    return 1;
  });
  db.exec(`CREATE TEMP TRIGGER fail_service_receipt BEFORE INSERT ON c02_commands
    WHEN NEW.organisation_id='owner' AND NEW.kind='fulfil_service' AND NEW.command_key='${key}'
    BEGIN
      SELECT observe_service_receipt_boundary(
        (SELECT work_order_id FROM c02_fulfilments WHERE organisation_id=NEW.organisation_id
          AND command_key=NEW.command_key AND kind=NEW.kind),
        (SELECT revision FROM c02_orders WHERE organisation_id=NEW.organisation_id AND id='${order}'),
        (SELECT count(*) FROM audit_logs WHERE action='c02.fulfil_service'));
      SELECT RAISE(ABORT,'fixture service receipt write failure');
    END`);
  try {
    assert.deepEqual(await check(500,commercial,action,'owner',key),{code:'FIXTURE_SERVER_ERROR'});
    assert.equal(fixtureErrors.length,1);
    assert.equal(fixtureErrors[0].code,'SQLITE_CONSTRAINT_TRIGGER',fixtureErrors[0].message);
    assert.match(fixtureErrors[0].message,/fixture service receipt write failure/);
    assert.deepEqual(provisional,[{
      workOrder:job,revision:linked.revision+1,audits:auditsBefore+1,
    }]);
    assert.deepEqual(snapshot(),before);
  } finally {
    db.exec('DROP TRIGGER temp.fail_service_receipt');
  }

  const [first,replay]=await Promise.all([check(200,commercial,action,'owner',key),check(200,commercial,action,'owner',key)]);
  assert.deepEqual(first,replay);
  assert.equal(first.state,'partially_fulfilled');
  assert.equal(db.prepare('SELECT state FROM c02_orders WHERE id=?').pluck().get(order),'partially_fulfilled');
  assert.deepEqual(fulfilments(),[{kind:'fulfil_service',work_order_id:job}]);
  const receipt=db.prepare("SELECT result_json FROM c02_commands WHERE organisation_id=? AND kind='fulfil_service' AND command_key=?")
    .pluck().all('owner',key);
  assert.equal(receipt.length,1);
  const {ok,...responseBody}=first;
  assert.equal(ok,true);
  assert.deepEqual(JSON.parse(receipt[0]),responseBody);
  assert.equal((await check(409,commercial,{...action,expectedRevision:first.revision},'owner',key)).code,'COMMAND_KEY_CONFLICT');
  await check(404,commercial,action,'foreign',key);
  const committed=snapshot();
  assert.deepEqual(await check(200,commercial,action,'owner',key),first);
  assert.deepEqual(snapshot(),committed);
  assert.deepEqual(anchor(),{organisation_id:'owner',customer_id:customer,quote_id:quote.id,
    booking_id:booking,billing_anchor_kind:'service',billing_job_id:job});
  await check(409,commercial,action);
  assert.equal(db.prepare('SELECT held_atoms FROM c02_reservations WHERE line_id=?').pluck().get(product.id),2000000);
  assert.equal(db.prepare("SELECT count(*) FROM stock_moves WHERE kind='use'").pluck().get(),0);
  await check(409,bill,{revision:first.revision});
  await check(409,legacy,{});
  assert.equal(db.prepare("SELECT count(*) FROM tenant_documents WHERE kind='invoice'").pluck().get(),0);
});
