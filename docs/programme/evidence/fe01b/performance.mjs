import { chromium } from 'playwright';
import { startServer } from '../../../../scripts/test-server.mjs';
import { ownerContext,seedOwner } from '../../../../scripts/visual/session.mjs';
const server=await startServer();
let browser;
try {
  browser=await chromium.launch({executablePath:process.env.UI_CHROMIUM_PATH,args:['--no-sandbox']});
  const owner=await seedOwner(server,{email:'perf@fe01b.example.test'});
  const post=async(path,body)=>(await server.call('POST',path,{cookie:owner.cookie,body})).json.id;
  const customer=await post('/api/saas/customers',{name:'Synthetic buyer'});
  const enquiry=await post('/api/saas/pipeline/enquiries',{title:'Synthetic supply quotation',customer_id:customer});
  const quote=await post(`/api/saas/pipeline/enquiries/${enquiry}/quote`,{amount:250,gst_applies:false});
  const samples=[];
  for(const width of [1440,820,390]){
    for(const screen of ['dashboard','finance']){
      const context=await ownerContext(browser,server,owner,{viewport:{width,height:width===390?844:900},
        colorScheme:screen==='dashboard'?'dark':'light',serviceWorkers:'block',reducedMotion:'reduce'});
      try {
        await context.route('**/*',route=>new URL(route.request().url()).origin===server.base?route.continue():route.abort());
        const page=await context.newPage();
        await page.goto(server.base+'/saas/workspace.html#'+(screen==='dashboard'?'today/home':`money/sales?document=${quote}`),
          {waitUntil:'load'});
        if(screen==='dashboard')await page.locator('#dashboard-view').waitFor();
        else await page.locator('#finsales-view .fx-detail').getByText('Synthetic supply quotation',{exact:true}).waitFor();
        await page.evaluate(()=>document.fonts.ready);
        const sample=await page.evaluate(()=>{
          const nav=performance.getEntriesByType('navigation')[0];
          const resources=performance.getEntriesByType('resource');
          return {navigationMs:Math.round(nav.loadEventEnd),fcpMs:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),
            resourceCount:resources.length,transferBytes:resources.reduce((total,item)=>total+item.transferSize,0)};
        });
        samples.push({width,screen,...sample});
      } finally {await context.close();}
    }
  }
  console.log(JSON.stringify({node:process.version,chromium:browser.version(),samples},null,2));
} finally {
  await browser?.close();
  await server.stop();
}
