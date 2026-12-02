import { execFileSync } from 'node:child_process';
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
  for(let trial=1;trial<=Number(process.env.FE03A_TRIALS || 5);trial++)for(const width of [390,820,1440]){
    for(const screen of ['dashboard','finance']){
      const context=await ownerContext(browser,server,owner,{viewport:{width,height:width===390?844:900},
        colorScheme:screen==='dashboard'?'dark':'light',serviceWorkers:'block',reducedMotion:'reduce'});
      try {
        await context.route('**/*',route=>new URL(route.request().url()).origin===server.base?route.continue():route.abort());
        const page=await context.newPage();
        await page.addInitScript(()=>{
          window.lab={layoutShift:0,cls:0,longTaskMs:0,shifts:[],geometry:[]};
          let first=-Infinity,last=-Infinity,score=0;
          let signature='';
          new MutationObserver(()=>{
            const state=['#dashboard-view','.signature-overview','#sp-askbar','.gx-board','#mobile-workspace-dock'].map(selector=>{
              const node=document.querySelector(selector);
              return [selector,node?.getAttribute('class'),node?.hasAttribute('hidden'),node?.getAttribute('aria-busy')];
            });
            const key=JSON.stringify(state);
            if(key!==signature){signature=key;window.lab.geometry.push({at:Math.round(performance.now()),state});}
          }).observe(document,{childList:true,subtree:true,attributes:true,attributeFilter:['class','hidden','aria-busy']});
          new PerformanceObserver(list=>{for(const entry of list.getEntries())if(!entry.hadRecentInput){
            window.lab.layoutShift+=entry.value;
            if(entry.startTime-last>=1000 || entry.startTime-first>=5000){first=entry.startTime;score=0;}
            last=entry.startTime;
            window.lab.cls=Math.max(window.lab.cls,score+=entry.value);
            window.lab.shifts.push({at:Math.round(entry.startTime),value:entry.value,
              sources:entry.sources.map(({node,previousRect,currentRect})=>({id:node?.id||null,tag:node?.nodeName||null,
                previousY:previousRect.y,currentY:currentRect.y,previousHeight:previousRect.height,currentHeight:currentRect.height}))});
          }}).observe({type:'layout-shift',buffered:true});
          new PerformanceObserver(list=>{for(const entry of list.getEntries())window.lab.longTaskMs+=entry.duration;}).observe({type:'longtask',buffered:true});
        });
        await page.goto(server.base+'/saas/workspace.html#'+(screen==='dashboard'?'today/home':`money/sales?document=${quote}`),
          {waitUntil:'load'});
        if(screen==='dashboard')await page.locator('#dashboard-view').waitFor();
        else await page.locator('#finsales-view .fx-detail').getByText('Synthetic supply quotation',{exact:true}).waitFor();
        await page.evaluate(()=>document.fonts.ready);
        // Identical observation floor for both revisions, including late updates.
        await page.waitForFunction(()=>performance.now()>=2500);
        const sample=await page.evaluate(()=>{
          const nav=performance.getEntriesByType('navigation')[0];
          const resources=performance.getEntriesByType('resource');
          return {...window.lab,dockHeight:document.getElementById('mobile-workspace-dock')?.getBoundingClientRect().height||0,
            fontBytes:resources.filter(entry=>/\.woff2(?:[?#]|$)/.test(entry.name)).reduce((sum,entry)=>sum+entry.transferSize,0),navigationMs:Math.round(nav.loadEventEnd),fcpMs:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),
            resourceCount:resources.length,transferBytes:resources.reduce((total,item)=>total+item.transferSize,0)};
        });
                let handoffMs=null;
        if(width===390 && screen==='dashboard'){
          const nav=page.locator('#mobile-workspace-dock [data-dock-key="menu"]');
          await nav.waitFor();
          const start=performance.now();
          await nav.click();
          await page.locator('#business-navigation[aria-modal=true]').waitFor();
          handoffMs=Math.round(performance.now()-start);
        }
        samples.push({trial,width,screen,handoffMs,...sample});
      } finally {await context.close();}
    }
  }
  console.log(JSON.stringify({commit:execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),node:process.version,chromium:browser.version(),samples},null,2));
} finally {
  await browser?.close();
  await server.stop();
}
