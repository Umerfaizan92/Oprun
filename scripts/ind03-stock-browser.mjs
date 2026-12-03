import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {chromium} from 'playwright';
import Database from 'better-sqlite3';
import {installC02Schema} from '../src/c02-schema.js';
import {startServer} from './test-server.mjs';
import {ownerContext,seedOwner} from './visual/session.mjs';
import {installSyntheticStockSites,syntheticStockSites} from './fixtures/ind03-stock-sites.mjs';

const s=await startServer();
let db,browser;
try{
  const owner=await seedOwner(s);
  db=new Database(s.dbPath);
  db.pragma('foreign_keys=ON');db.pragma('recursive_triggers=ON');
  installC02Schema(db);installSyntheticStockSites(db);
  const sites=syntheticStockSites(db);
  const command=payload=>{
    const r=sites.command({organisationId:owner.org,actorId:owner.uid,key:randomUUID()},payload);
    assert.equal(r.status,201,JSON.stringify(r));return r.body;
  };
  const post=async(url,body)=>{
    const r=await s.call('POST',url,{cookie:owner.cookie,body,headers:{'Idempotency-Key':randomUUID()}});
    assert.equal(r.status,201,r.text);return r.json;
  };
  const labels=['Warehouse fixture pool','Retail fixture pool'];
  for(const [index,label] of labels.entries()){
    const site=command({action:'approve_site',label,type:index?'retail':'warehouse'}).site_id;
    const prefix='/api/saas/stock/items';
    const {id}=await post(prefix,{name:label,sku:'SYNTHETIC-01',unit:'each'});
    await post(prefix+'/'+id+'/operations',{action:'enroll',unit:'each',quantumAtoms:1000000});
    command({action:'bind_empty_pool',item:id,site});
    await post(prefix+'/'+id+'/move',{kind:'in',qty:index+1});
  }
  browser=await chromium.launch();
  assert.equal(browser.version(),'151.0.7922.34');
  for(const width of [1280,390]){
    const context=await ownerContext(browser,s,owner,{viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
    try{
      const page=await context.newPage();
      await page.goto(s.base+'/saas/workspace.html#customers/stock');
      for(const label of labels)await page.getByText(label,{exact:true}).first().waitFor({timeout:10_000});
      console.log(width+'px existing stock workspace displays both synthetic catalogue rows');
    }finally{await context.close();}
  }
}finally{db?.close();await browser?.close();await s.stop();}
