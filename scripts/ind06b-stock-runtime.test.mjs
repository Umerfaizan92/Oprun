import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import test from 'node:test';
import express from 'express';
import {createDb} from '../src/db.js';
import {createFinance} from '../src/finance/service.js';
import {installBusinessHub} from '../src/business-hub.js';
import {installPipeline} from '../src/pipeline.js';
import {installC02Schema,verifyC02Schema} from '../src/c02-schema.js';
import {initialiseWorkspaceConfigurationSchema} from '../src/workspace-configuration-schema.js';
import {installC02OwnerRoutes} from '../src/c02-owner-routes.js';
import {installStockSites} from '../src/stock-sites.js';
import {readC02Stock,moveC02Stock} from '../src/c02-stock.js';

test('C02 runtime locations preserve history and commit transfers exactly once',async t=>{
  const db=createDb(':memory:');
  const app=express(), now=new Date().toISOString();
  app.use(express.json());
  const staffAccess={can:()=>true}, saasAudit=()=>{};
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
  const a=await createItem('Warehouse item'), b=await createItem('Vehicle item'), legacy=await createItem('Historic item');
  function receive(id,quantity) {
    return db.transaction(()=>moveC02Stock(db,{organisationId:'owner',actorId:'owner'},
      {itemId:id,kind:'in',quantity,unitCost:null,jobId:null,note:null}))();
  }
  receive(legacy,'1');
  const oldRows=db.prepare('SELECT * FROM stock_moves').all();
  const baselineSchema=db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c02_*' ORDER BY name").all();
  const initial=await call(locations);
  assert.equal(initial.status,200,JSON.stringify(initial.body));
  assert.deepEqual(initial.body.sites,[]);
  db.exec('CREATE TABLE ind03_pools (conflict INTEGER)');
  assert.throws(()=>installStockSites(db),/already exists/);
  assert.equal(db.prepare("SELECT count(*) FROM sqlite_schema WHERE name='ind03_sites'").pluck().get(),0);
  db.exec('DROP TABLE ind03_pools');
  const site=async(label,type,actor='owner')=>{
    const result=await call(locations,{action:'approve_site',label,type},actor);
    assert.equal(result.status,201,JSON.stringify(result.body));
    return result.body.site_id;
  };
  const warehouse=await site('Warehouse','warehouse'), vehicle=await site('Service vehicle','vehicle');
  const foreign=await site('Foreign','retail','foreign');
  installStockSites(db);
  assert.equal(verifyC02Schema(db),7);
  assert.deepEqual(db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c02_*' ORDER BY name").all(),baselineSchema);
  assert.deepEqual(db.prepare('SELECT * FROM stock_moves').all(),oldRows);
  const bind=(item,site)=>call(locations,{action:'bind_empty_pool',item,site});
  assert.equal((await bind(legacy,warehouse)).body.code,'C02_IND03_LEGACY_POOL_REQUIRES_RECONCILIATION');
  assert.equal((await bind(a,foreign)).status,409);
  assert.equal((await bind(a,warehouse)).status,201);
  assert.equal((await bind(b,vehicle)).status,201);
  assert.deepEqual((await call(locations)).body.sites.map(site=>site.id).sort(),[warehouse,vehicle].sort());
  receive(a,'5');
  const transfer={action:'transfer',from:a,to:b,quantity:'2',reason:'Move stock to the vehicle'};
  const key=randomUUID();
  const [first,second]=await Promise.all([call(locations,transfer,'owner',key),call(locations,transfer,'owner',key)]);
  assert.equal(first.status,201,JSON.stringify(first.body));
  assert.deepEqual(first,second);
  const quantities=()=>[a,b].map(id=>readC02Stock(db,'owner',id).ledger_atoms);
  assert.deepEqual(quantities(),['3000000','2000000']);
  assert.equal((await call(locations,{...transfer,quantity:'1'},'owner',key)).status,409);
  const history=db.prepare('SELECT * FROM stock_moves ORDER BY id').all();
  db.exec(`CREATE TRIGGER fixture_abort BEFORE INSERT ON stock_moves WHEN NEW.item_id='${b}' AND NEW.kind='adjust'
    BEGIN SELECT RAISE(ABORT,'fixture aborted second leg'); END`);
  app.use((_error,_req,res,_next)=>res.status(500).json({error:'Fixture movement failed'}));
  assert.equal((await call(locations,{...transfer,quantity:'1'})).status,500);
  db.exec('DROP TRIGGER fixture_abort');
  assert.deepEqual(db.prepare('SELECT * FROM stock_moves ORDER BY id').all(),history);
  assert.equal((await call('/stock/items/'+b+'/operations')).body.location.id,vehicle);
  const customer=randomUUID();
  db.prepare("INSERT INTO tenant_customers (id,organisation_id,name,created_at,updated_at) VALUES (?,'owner','Fixture buyer',?,?)").run(customer,now,now);
  db.exec("UPDATE organisations SET country='AU',address_state='WA',abn='51824753556' WHERE id='owner'");
  finance.saveSettings('owner',{gst_registered:1,prices_include_gst:0},'owner');
  const prepared=finance.create('owner','owner',{kind:'quote',customer_id:customer,title:'Fixture product sale',
    lines:[{description:'Vehicle stock',quantity:2,unit_cents:2000,tax_code:'GST'}]});
  assert.ok(prepared.ok,JSON.stringify(prepared));
  const quote=prepared.document;
  assert.ok(finance.approve('owner',quote.id,'owner',quote.revision).ok);
  const sent=finance.issue('owner',quote.id,'owner');
  assert.ok(sent.ok,JSON.stringify(sent));
  db.prepare("UPDATE tenant_documents SET status='accepted' WHERE id=?").run(quote.id);
  db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at)
    VALUES ('owner',1,1,?,?,'fixture','owner',?)`).run(
    JSON.stringify({activities:[{key:'retail',pack_key:'retail'}],packs:[{key:'retail'}]}),
    JSON.stringify({composition:{models:[{activity_key:'retail',model:'products'}]}}),now);
  const commercial='/pipeline/commercial-operations';
  const draft=await call(commercial,{action:'draft',quoteId:quote.id,quoteRevision:quote.revision});
  assert.equal(draft.status,201,JSON.stringify(draft.body));
  const order=draft.body.order_id, line=quote.lines[0].id;
  const confirm=await call(commercial,{action:'confirm',orderId:order,expectedRevision:draft.body.revision,
    quoteRevision:quote.revision,bindings:[{lineId:line,kind:'product',itemId:b,
      attribution:{revision:1,activityId:'retail',packId:'retail'}}]});
  assert.equal(confirm.status,200,JSON.stringify(confirm.body));
  assert.equal((await call(locations,{...transfer,from:b,to:a,quantity:'1'})).body.code,'C02_STOCK_UNAVAILABLE');
  assert.equal((await call('/stock/items/'+b+'/operations',{action:'observe',quantity:'1'})).body.reconciliation_required,true);
  assert.equal((await call(locations,transfer)).body.code,'C02_STOCK_RECONCILIATION_REQUIRED');
  assert.equal((await call('/stock/items/'+b+'/operations',{action:'recount',quantity:'2'})).body.reconciliation_required,false);
  const orderView=await call('/pipeline/commercial-orders/'+order);
  assert.equal(orderView.body.lines[0].stock_location.id,vehicle);
  const fulfilment=await call(commercial,{action:'fulfil_product',lineId:line,expectedRevision:confirm.body.revision,quantity:'1'});
  assert.equal(fulfilment.status,200,JSON.stringify(fulfilment.body));
  const cancelled=await call(commercial,{action:'cancel',lineId:line,expectedRevision:fulfilment.body.revision,quantity:'1'});
  assert.equal(cancelled.status,200,JSON.stringify(cancelled.body));
  const bill=finance.draftC02Invoice({organisationId:'owner',actorId:'owner',key:randomUUID()},
    {orderId:order,expectedRevision:cancelled.body.revision},()=>true);
  assert.equal(bill.status,201,JSON.stringify(bill.body));
  const invoice=finance.get('owner',bill.body.invoice_id);
  assert.equal(invoice.total_cents,2200);
  assert.equal(invoice.issued_at,null);
  assert.equal(invoice.stored_status,'draft');
  db.exec("UPDATE memberships SET role='manager' WHERE user_id='owner'");
  assert.equal((await call(locations,transfer,'owner',key)).status,403);
  assert.equal((await call(locations)).status,403);
  assert.deepEqual(quantities(),['3000000','1000000']);
  assert.equal(db.prepare('SELECT count(*) FROM ind03_transfers').pluck().get(),1);
  assert.equal(finance.list('owner',{kind:'invoice'}).length,1);
});
