import test from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {Worker} from 'node:worker_threads';
import Database from 'better-sqlite3';
import {installC02Schema,verifyC02Schema} from '../src/c02-schema.js';
import {startServer} from './test-server.mjs';
import {seedOwner} from './visual/session.mjs';
import {installSyntheticStockSites,syntheticStockSites} from './fixtures/ind03-stock-sites.mjs';

test('explicit stock pools and transfers reuse C02 reservations and exact Finance drafts',async t=>{
  const s=await startServer(); t.after(()=>s.stop());
  const owner=await seedOwner(s), other=await seedOwner(s,{email:'ind03-other@example.test'});
  const open=()=>{
    const db=new Database(s.dbPath);
    db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON'); return db;
  };
  const db=open();t.after(()=>db.close());
  installC02Schema(db);
  installSyntheticStockSites(db);
  const peer=open(); t.after(()=>peer.close());
  const locations=syntheticStockSites(db), peerLocations=syntheticStockSites(peer);
  const identity=(key=randomUUID(),who=owner)=>({organisationId:who.org,actorId:who.uid,key});
  const command=(payload,key,who)=>locations.command(identity(key,who),payload);
  const approve=label=>command({action:'approve_site',label,type:'warehouse'}).body.site_id;
  const A=approve('Warehouse'), B=approve('Retail stock');
  const foreignSite=command({action:'approve_site',label:'Other',type:'retail'},undefined,other).body.site_id;
  assert.equal(locations.view(owner.org,owner.uid,foreignSite),null);
  const call=async(status,method,url,body,key)=>{
    const r=await s.call(method,url,{cookie:owner.cookie,body,headers:key?{'Idempotency-Key':key}:{}});
    assert.equal(r.status,status,r.text);return r.json;
  };
  const stock='/api/saas/stock/items';
  const make=async name=>{
    const {id}=await call(201,'POST',stock,{name,sku:'SYNTH-01',unit:'each'});
    await call(201,'POST',stock+'/'+id+'/operations',{action:'enroll',unit:'each',quantumAtoms:1000000},randomUUID());
    return id;
  };
  const a=await make('Warehouse item'), b=await make('Retail item'), legacy=await make('Legacy item');
  const receive=(id,qty,key)=>call(201,'POST',stock+'/'+id+'/move',{kind:'in',qty},key);
  await receive(legacy,'1',randomUUID());
  assert.equal(command({action:'bind_empty_pool',site:A,item:legacy}).body.code,'C02_IND03_LEGACY_POOL_REQUIRES_RECONCILIATION');
  assert.equal(command({action:'bind_empty_pool',site:foreignSite,item:a}).status,409);
  for(const [item,site] of [[a,A],[b,B]]) assert.equal(command({action:'bind_empty_pool',site,item}).status,201);
  const receiptKey=randomUUID();
  assert.deepEqual(await receive(a,'5',receiptKey),await receive(a,'5',receiptKey));
  const transferable={action:'transfer',from:a,to:b,quantity:'2',reason:'Synthetic restock'};
  const transferKey=randomUUID(), moved=command(transferable,transferKey);
  assert.equal(moved.status,201);
  assert.deepEqual(peerLocations.command(identity(transferKey),transferable),moved);
  assert.equal(command({...transferable,quantity:'1'},transferKey).status,409);
  const view=(id)=>locations.view(owner.org,owner.uid,id)[0];
  const quantities=()=>[view(A),view(B)].map(r=>[r.ledger_atoms,r.held_atoms,r.available_atoms]);
  assert.deepEqual(quantities(),[['3000000','0','3000000'],['2000000','0','2000000']]);
  const before=quantities();
  db.exec(`CREATE TRIGGER reject_fixture_transfer BEFORE INSERT ON stock_moves WHEN NEW.item_id='${b}' AND NEW.kind='adjust'
    BEGIN SELECT RAISE(ABORT,'synthetic interrupted transfer'); END`);
  assert.throws(()=>command({...transferable,quantity:'1'}),/interrupted transfer/);
  db.exec('DROP TRIGGER reject_fixture_transfer');
  assert.deepEqual(quantities(),before);
  assert.throws(()=>db.exec("UPDATE stock_moves SET qty=0 WHERE id IN (SELECT source_move FROM ind03_transfers)"),/immutable/);
  assert.throws(()=>db.exec('DELETE FROM ind03_pools'),/immutable/);
  assert.equal(verifyC02Schema(db),7);

  const setup='/api/saas/workspace-configuration';
  db.prepare("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?").run(owner.org);
  const {session}=await call(200,'GET','/api/saas/onboarding/interview');
  await call(200,'PUT','/api/saas/onboarding/interview/answers/business_activities',
    {value:'products: Synthetic retail',state:'answered',revision:session.revision});
  const {proposal,current}=await call(200,'GET',setup+'/adaptive-proposal');
  const plan=await call(201,'POST',setup+'/adaptive-proposal/approve',{consent:true,proposal_token:proposal.proposal_token,
    expected_revision:current.revision,expected_context:current.context});
  const activity=plan.configuration.activities[0];
  const finance='/api/saas/finance';
  await call(200,'PUT',finance+'/settings',{gst_registered:true,prices_include_gst:false,
    accounting_basis:'accrual',bas_period:'quarterly',quote_valid_days:30,deposit_percent:0});
  const customer=(await call(201,'POST','/api/saas/customers',{name:'Fixture buyer'})).id;
  const pipeline='/api/saas/pipeline';
  const enquiry=(await call(201,'POST',pipeline+'/enquiries',{title:'Fixture enquiry',customer_id:customer})).id;
  const quoteId=(await call(201,'POST',pipeline+'/enquiries/'+enquiry+'/quote',{amount:20,gst_applies:true})).id;
  const doc=finance+'/documents/'+quoteId;
  await call(200,'PUT',doc,{lines:[{description:'Three units',quantity:3,unit_price:20,tax_code:'GST'}]});
  const {document:quote}=await call(200,'GET',doc);
  await call(200,'POST',doc+'/approve',{revision:quote.revision});
  await call(200,'POST',doc+'/issue',{});
  await call(200,'POST','/api/saas/business-hub/quote/'+quoteId+'/accept',{revision:quote.revision,evidence:'Synthetic approval'});
  const ops=(status,body,key=randomUUID())=>call(status,'POST',pipeline+'/commercial-operations',body,key);
  const order=await ops(201,{action:'draft',quoteId,quoteRevision:quote.revision});
  const lineId=quote.lines[0].id;
  const confirm={action:'confirm',orderId:order.order_id,expectedRevision:order.revision,quoteRevision:quote.revision,
    bindings:[{lineId,itemId:b,kind:'product',attribution:{revision:plan.revision,activityId:activity.key,packId:activity.pack_key}}]};
  await ops(409,confirm);
  assert.deepEqual(quantities(),before);
  confirm.bindings[0].itemId=a;
  const confirmed=await ops(200,confirm);
  assert.deepEqual(quantities(),[['3000000','3000000','0'],['2000000','0','2000000']]);
  assert.equal(command({...transferable,quantity:'1'}).body.code,'C02_STOCK_UNAVAILABLE');
  const fulfil={action:'fulfil_product',lineId,expectedRevision:confirmed.revision,quantity:'2'};
  const fulfilKey=randomUUID(), fulfilment=await ops(200,fulfil,fulfilKey);
  assert.deepEqual(await ops(200,fulfil,fulfilKey),fulfilment);
  const cancel=await ops(200,{action:'cancel',lineId,expectedRevision:fulfilment.revision,quantity:'1'});
  assert.deepEqual(quantities(),[['1000000','0','1000000'],['2000000','0','2000000']]);
  const bill=await call(201,'POST',finance+'/jobs/'+confirmed.work_order_id+'/draft-invoice',{revision:cancel.revision},randomUUID());
  const {document:invoice}=await call(200,'GET',finance+'/documents/'+bill.invoice_id);
  assert.equal(invoice.stored_status,'draft');
  assert.equal(invoice.issued_at,null);
  assert.equal(invoice.total_cents,4400);
  const module=new URL('./fixtures/ind03-stock-sites.mjs',import.meta.url).href;
  const transferInWorker=()=>new Promise((resolve,reject)=>{
    const worker=new Worker(`
      const {parentPort,workerData:d}=require('node:worker_threads');
      const Database=require('node:module').createRequire(d.module)('better-sqlite3');
      import(d.module).then(({syntheticStockSites})=>{
        const db=new Database(d.file);
        try {
          db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
          parentPort.postMessage(syntheticStockSites(db).command(d.identity,d.payload));
        } finally {db.close();}
      }).catch(error=>{throw error;});
    `,{eval:true,workerData:{module,file:s.dbPath,identity:identity(),payload:{...transferable,quantity:'1'}}});
    worker.once('error',reject);worker.once('message',resolve);
  });
  const concurrent=await Promise.all([transferInWorker(),transferInWorker()]);
  assert.deepEqual(concurrent.map(r=>r.status).sort(),[201,409]);
  assert.deepEqual(quantities(),[['0','0','0'],['3000000','0','3000000']]);
  assert.deepEqual(locations.aggregate(owner.org,owner.uid,'SYNTH-01'),
    {sku:'SYNTH-01',pool_count:2,ledger_atoms:'3000000',held_atoms:'0',available_atoms:'3000000'});

  db.prepare("UPDATE memberships SET role='employee' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  assert.equal(locations.view(owner.org,owner.uid,A),null);
  assert.equal(command(transferable,transferKey).status,404);
  db.prepare("UPDATE memberships SET status='suspended' WHERE organisation_id=? AND user_id=?").run(owner.org,owner.uid);
  assert.equal(command(transferable,transferKey).status,403);
});
