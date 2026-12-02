import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from '../../scripts/test-server.mjs';
import { ownerContext, seedOwner } from '../../scripts/visual/session.mjs';

const server=await startServer();
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.UI_CHROMIUM_PATH,args:['--no-sandbox']});
  const owner=await seedOwner(server,{email:'browser@eng09.example.test'});
  const post=async(path,body)=>{
    const result=await server.call('POST',path,{cookie:owner.cookie,body});
    assert.equal(result.status,201,result.text);
    return result.json.id;
  };
  const customer=await post('/api/saas/customers',{name:'Synthetic browser buyer'});
  const enquiry=await post('/api/saas/pipeline/enquiries',{title:'Synthetic browser quotation',customer_id:customer});
  const quote=await post(`/api/saas/pipeline/enquiries/${enquiry}/quote`,{amount:20,gst_applies:false});
  for (const width of [1280,390]) {
    const context=await ownerContext(browser,server,owner,{viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
    try {
      const page=await context.newPage();
      const errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(server.base+'/saas/workspace.html#work/quotes');
      const link=page.getByRole('link',{name:'Open quotation in Finance',exact:true});
      await link.waitFor({timeout:10000});
      assert.equal(await link.getAttribute('href'),'#money/sales?document='+quote);
      await link.click();
      await page.locator('#finsales-view .fx-detail').getByText('Synthetic browser quotation',{exact:true}).waitFor({timeout:10000});
      assert.equal(await page.locator('#finsales-view .fx-detail').getByRole('button',{name:'Approve',exact:true}).count(),1);
      assert.deepEqual(errors,[]);
      console.log(`${width}px quotation handoff passed`);
    } finally {await context.close();}
  }
} finally {
  await browser?.close();
  await server.stop();
}
