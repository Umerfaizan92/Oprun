import assert from 'node:assert/strict';
import { readFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { startServer } from '../../../../scripts/test-server.mjs';
import { ownerContext, seedOwner } from '../../../../scripts/visual/session.mjs';

const output=process.argv[2];
assert.ok(output,'provide an output directory');
mkdirSync(output,{recursive:true});
const overlay=readFileSync(new URL('./candidate.css',import.meta.url),'utf8');
const axe=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');
const server=await startServer();
const results=[];
let browser;

async function capture({width,locale,system,preview,screen},owner,quote) {
  const context=await ownerContext(browser,server,owner,{viewport:{width,height:width===390?844:900},
    colorScheme:system,serviceWorkers:'block',reducedMotion:'reduce'});
  try {
    const page=await context.newPage();
    const errors=[];
    const blocked=[];
    page.on('pageerror',error=>errors.push(error.message));
    await context.route('**/*',async route=>{
      const url=new URL(route.request().url());
      if(url.origin!==server.base){blocked.push(url.origin);return route.abort();}
      return route.continue();
    });
    const route=screen==='finance'?'money/sales?document='+quote:'today/home';
    await page.goto(server.base+'/saas/workspace.html#'+route,{waitUntil:'load'});
    const view=page.locator(screen==='finance'?'#finsales-view':'#dashboard-view');
    await view.waitFor();
    if(screen==='finance')await view.locator('.fx-detail').getByText('Synthetic supply quotation',{exact:true}).waitFor();
    await page.evaluate(()=>document.fonts.ready);
    await page.waitForFunction(code=>document.documentElement.dataset.preferredLocale?.startsWith(code),locale);
    const baselineDefault=await page.locator('html').getAttribute('data-theme');
    if(preview)await page.evaluate(css=>{
      const sheet=new CSSStyleSheet();
      sheet.replaceSync(css);
      document.adoptedStyleSheets=[...document.adoptedStyleSheets,sheet];
      document.documentElement.dataset.fePreview='';
    },overlay);
    if(baselineDefault!==system)await page.locator('#workspace .theme-toggle').click();
    await page.evaluate(()=>document.fonts.ready);
    const mode=await page.locator('html').getAttribute('data-theme');
    if(preview){
      assert.equal(mode,system);
      const canvas=await page.locator('html').evaluate(node=>getComputedStyle(node).getPropertyValue('--sp-midnight').trim());
      assert.equal(canvas, system==='dark'?'#070b14':'#f7f6f2');
    }
    const name=[preview?'candidate':'baseline',screen,locale,width,mode].join('-');
    await page.screenshot({path:join(output,name+'.png'),animations:'disabled'});
    await page.keyboard.press('Tab');
    const observation=await page.evaluate(()=>{
      const nav=performance.getEntriesByType('navigation')[0];
      const resources=performance.getEntriesByType('resource');
      return {
        navigationMs:Math.round(nav.loadEventEnd), domContentLoadedMs:Math.round(nav.domContentLoadedEventEnd),
        fcpMs:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),
        resourceCount:resources.length, transferBytes:resources.reduce((total,item)=>total+item.transferSize,0),
        viewportWidth:innerWidth,scrollWidth:document.documentElement.scrollWidth,
        lang:document.documentElement.lang,locale:document.documentElement.dataset.preferredLocale,dir:getComputedStyle(document.documentElement).direction,
        keyboardFocus:document.activeElement?.tagName,
        interfaceFont:getComputedStyle(document.querySelector('#workspace')).fontFamily,
        headingFont:getComputedStyle(document.querySelector('#page-title')).fontFamily,
        loadedFonts:[...document.fonts].filter(f=>f.status==='loaded').map(f=>f.family),
      };
    });
    assert.equal(observation.dir,['ur','ar'].includes(locale)?'rtl':'ltr');
    await page.evaluate(axe);
    const axeViolations=await page.evaluate(async()=>{
      const scan=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa']}});
      return scan.violations.map(({id,impact,nodes})=>({id,impact,elements:nodes.length}));
    });
    if(preview){
      const toggle=page.locator('#workspace .theme-toggle');
      if(await toggle.isVisible()){
        await toggle.focus();
        await page.keyboard.press('Enter');
        assert.notEqual(await page.locator('html').getAttribute('data-theme'),mode);
        await toggle.click();
        assert.equal(await page.locator('html').getAttribute('data-theme'),mode);
      }
    }
    if(preview && locale==='en' && width===390 && screen==='dashboard'){
      const menu=page.locator('#mobile-workspace-dock [data-dock-key=menu]');
      const rail=page.locator('#business-navigation');
      await menu.focus();
      await page.keyboard.press('Enter');
      assert.equal(await rail.getAttribute('data-drawer'),'true');
      await page.screenshot({path:join(output,'candidate-navigation-en-390-dark.png'),animations:'disabled'});
      await page.keyboard.press('Escape');
      assert.equal(await rail.getAttribute('data-drawer'),'false');
    }
    results.push({name,baselineDefault,...observation,axeViolations,errors,blockedExternalOrigins:[...new Set(blocked)]});
  } finally { await context.close(); }
}

try {
  browser=await chromium.launch({executablePath:process.env.UI_CHROMIUM_PATH,args:['--no-sandbox']});
  for(const locale of ['en','hi','ur','ar']){
    const owner=await seedOwner(server,{business:'Harbour Studio · Synthetic',email:locale+'@fe01.example.test'});
    const request=(method,path,body)=>server.call(method,path,{cookie:owner.cookie,body});
    assert.equal((await request('PUT','/api/saas/preferences/language',{locale})).status,200);
    const customer=(await request('POST','/api/saas/customers',{name:'Synthetic buyer'})).json.id;
    const enquiry=(await request('POST','/api/saas/pipeline/enquiries',{title:'Synthetic supply quotation',customer_id:customer})).json.id;
    const result=await request('POST',`/api/saas/pipeline/enquiries/${enquiry}/quote`,{amount:250,gst_applies:false});
    assert.equal(result.status,201,result.text);
    const quote=result.json.id;
    const cases=locale==='en' ? [
      {width:1440,system:'dark',screen:'dashboard'},{width:390,system:'dark',screen:'dashboard'},
      {width:820,system:'light',screen:'finance'},{width:1440,system:'light',screen:'finance'},
      {width:390,system:'light',screen:'finance'},{width:820,system:'dark',screen:'dashboard'},
    ]:[{width:390,system:locale==='ur'?'dark':'light',screen:'dashboard'}];
    for(const item of cases){
      if(locale==='en')await capture({...item,locale,preview:false},owner,quote);
      await capture({...item,locale,preview:true},owner,quote);
    }
  }
} finally {
  writeFileSync(join(output,'measurements.json'),JSON.stringify({node:process.version,chromium:browser?.version(),results},null,2)+'\n');
  await browser?.close();
  await server.stop();
}
