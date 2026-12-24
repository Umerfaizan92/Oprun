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
  const configurations=[
    {width:1440,height:900,theme:'dark',name:'desktop-dark'},
    {width:1440,height:900,theme:'light',name:'desktop-light'},
    {width:768,height:1024,theme:'dark',name:'tablet-dark'},
    {width:768,height:1024,theme:'light',name:'tablet-light'},
    {width:390,height:844,theme:'dark',name:'mobile-dark'},
    {width:390,height:844,theme:'light',name:'mobile-light'},
    {width:320,height:640,theme:'dark',name:'compact-dark'},
    {width:320,height:640,theme:'light',name:'compact-light'}
  ];

  for(const config of configurations){
    const {width,height,theme,name}=config;

    const context=await ownerContext(browser,s,owner,{
      viewport:{width,height},
      serviceWorkers:'block',
      reducedMotion:'reduce'
    });

    try{
      const page=await context.newPage();
      const errors=[];
      page.on('pageerror',e=>errors.push(e.message));

      await page.goto(s.base+'/saas/workspace.html#customers/stock');

      for(const label of labels)
        await page.getByText(label,{exact:true}).first()
          .waitFor({timeout:15000});

      const appearance=page.locator(
        '.appearance-segmented [data-appearance="'+theme+'"]:visible'
      ).first();

      if(await appearance.count()){
        if(await appearance.getAttribute('aria-checked')!=='true')
          await appearance.click();
      }else{
        if(await page.locator('html').getAttribute('data-theme')!==theme){
          await page.locator('#workspace .theme-toggle:visible').first().click();

          const dialog=page.locator('dialog.workspace-appearance[open]');
          await dialog.locator('input[name="appearance"][value="'+theme+'"]').check();
          await dialog.getByRole('button',{name:'Done',exact:true}).click();
        }
      }

      await page.waitForFunction(
        value=>document.documentElement.dataset.theme===value,theme
      );

      const cards=page.locator('#stock-list .stock-product-card');

      assert.equal(await cards.count(),2);

      await page.locator('#stock-search').fill(labels[0]);
      await page.waitForFunction(()=>
        document.querySelectorAll('#stock-list .stock-product-card').length===1
      );

      await page.locator('#stock-search').fill('');

      await page.waitForFunction(()=>
        document.querySelectorAll('#stock-list .stock-product-card').length===2
      );

      await page.locator('#stock-filter').selectOption('out');
      assert.equal(await cards.count(),0);

      await page.locator('#stock-filter').selectOption('all');
      assert.equal(await cards.count(),2);

      const card=cards.filter({hasText:labels[0]});
      const history=card.getByRole('button',{name:'Movement history',exact:true});

      assert.ok((await history.boundingBox()).height>=44);

      await page.screenshot({
        path:process.env.OPRUN_EVIDENCE+'/'+name+'-catalogue.png'
      });

      const response=page.waitForResponse(r=>
        r.url().includes('/api/saas/stock/items/') &&
        r.url().endsWith('/moves') &&
        r.request().method()==='GET'
      );

      await history.click();

      assert.equal((await response).status(),200);

      const dialog=page.locator('dialog.stock-history-dialog[open]');

      await dialog.getByText('Stock received',{exact:true})
        .waitFor({timeout:10000});

      assert.ok(await dialog.getByText('1 each',{exact:true}).count());

      const geometry=await page.evaluate(()=>{
        const d=document.querySelector('dialog.stock-history-dialog[open]');
        const r=d.getBoundingClientRect();

        return {
          pageOverflow:document.documentElement.scrollWidth-innerWidth,
          dialogOverflow:d.scrollWidth-d.clientWidth,
          left:r.left,
          right:r.right,
          width:innerWidth
        };
      });

      assert.ok(geometry.pageOverflow<=1,JSON.stringify(geometry));
      assert.ok(geometry.dialogOverflow<=1,JSON.stringify(geometry));
      assert.ok(geometry.left>=-1,JSON.stringify(geometry));
      assert.ok(geometry.right<=geometry.width+1,JSON.stringify(geometry));

      await page.screenshot({
        path:process.env.OPRUN_EVIDENCE+'/'+name+'-history.png'
      });

      await dialog.getByRole('button',{name:'Close',exact:true}).click();
      assert.equal(await dialog.count(),0);

      assert.deepEqual(errors,[]);

      console.log('PASS:',name,JSON.stringify(geometry));

    }finally{
      await context.close();
    }
  }
}finally{db?.close();await browser?.close();await s.stop();}
