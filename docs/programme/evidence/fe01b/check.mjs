import assert from 'node:assert/strict';
import {mkdirSync,readFileSync,writeFileSync} from 'node:fs';
import {join} from 'node:path';
import {createRequire} from 'node:module';
import {runInNewContext} from 'node:vm';
import {chromium} from 'playwright';
import {startServer} from '../../../../scripts/test-server.mjs';
import {seedOwner,ownerContext} from '../../../../scripts/visual/session.mjs';

const out=process.argv[2];
mkdirSync(out,{recursive:true});
const server=await startServer();
let browser;
const results=[];
const axe=readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'),'utf8');
try {
  browser=await chromium.launch({executablePath:process.env.UI_CHROMIUM_PATH,args:['--no-sandbox']});
  const owner=await seedOwner(server,{email:'synthetic@fe01b.example.test',business:'Synthetic Harbour Studio'});
  const api=async(method,path,body)=>{
    const result=await server.call(method,path,{cookie:owner.cookie,body});
    assert.ok(result.status<300,result.text);
    return result.json;
  };
  const customer=(await api('POST','/api/saas/customers',{name:'Synthetic buyer'})).id;
  const enquiry=(await api('POST','/api/saas/pipeline/enquiries',{title:'Synthetic supply quotation',customer_id:customer})).id;
  const quote=(await api('POST',`/api/saas/pipeline/enquiries/${enquiry}/quote`,{amount:250,gst_applies:false})).id;
  const context=await ownerContext(browser,server,owner,{viewport:{width:1440,height:900},colorScheme:'light',
    serviceWorkers:'block',reducedMotion:'reduce'});
  const external=[];
  await context.route('**/*',route=>{
    const origin=new URL(route.request().url()).origin;
    if(origin===server.base)return route.continue();
    external.push(origin);
    return route.abort();
  });
  const page=await context.newPage();
  const errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  const path=server.base+'/saas/workspace.html';
  await page.goto(path+'#today/home');
  await page.locator('#dashboard-view').waitFor();
  const theme=()=>page.locator('html').getAttribute('data-theme');
  assert.equal(await theme(),'light');
  assert.equal(await page.evaluate(()=>localStorage.getItem('foai-theme')),null);
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');
  const button=page.locator('#workspace .theme-toggle');
  const dialog=page.locator('.workspace-appearance');
  const choose=async(mode,keyboard=false)=>{
    if(keyboard){
      await button.focus();
      await page.keyboard.press('Enter');
    }else await button.click();
    await dialog.waitFor();
    await dialog.locator(`input[value="${mode}"]`).check();
    await page.keyboard.press('Escape');
    await dialog.waitFor({state:'hidden'});
  };
  await choose('light',true);
  assert.equal(await theme(),'light');
  assert.equal(await page.evaluate(()=>document.activeElement?.classList.contains('theme-toggle')),true);
  await page.reload();
  await page.locator('#dashboard-view').waitFor();
  assert.equal(await theme(),'light');
  await choose('dark');
  await page.emulateMedia({colorScheme:'light'});
  assert.equal(await theme(),'dark');
  await choose('system');
  assert.equal(await theme(),'light');
  await page.emulateMedia({colorScheme:'dark'});
  await page.waitForFunction(()=>document.documentElement.dataset.theme==='dark');

  for(const width of [320,360,390,412,699,700,701,760,761,768,820,1023,1024,1025,1280,1439,1440,1441,1920]){
    await page.setViewportSize({width,height:900});
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const size=await page.evaluate(()=>({viewport:innerWidth,scroll:document.documentElement.scrollWidth,drawer:matchMedia('(max-width: 1024px)').matches}));
    assert.ok(size.scroll<=width+1,JSON.stringify(size));
    results.push({check:'responsive',...size});
  }

  for(const [width,height] of [[1440,900],[820,900],[390,844],[844,390]]){
    await page.setViewportSize({width,height});
    await page.evaluate(()=>scrollTo(0,0));
    await page.screenshot({path:join(out,`dashboard-${width}-dark.png`)});
    await page.goto(path+`#money/sales?document=${quote}`);
    await page.locator('#finsales-view .fx-detail').getByText('Synthetic supply quotation',{exact:true}).waitFor();
    await choose('light');
    await page.screenshot({path:join(out,`finance-${width}-light.png`)});
    results.push(await page.evaluate(()=>{
      const nav=performance.getEntriesByType('navigation')[0];
      const resources=performance.getEntriesByType('resource');
      return {check:'finance',width:innerWidth,height:innerHeight,scroll:document.documentElement.scrollWidth,
        mode:document.documentElement.dataset.theme,loadMs:Math.round(nav.loadEventEnd),
        fcpMs:Math.round(performance.getEntriesByName('first-contentful-paint')[0]?.startTime||0),
        bytes:resources.reduce((sum,entry)=>sum+entry.transferSize,0)};
    }));
    await choose('dark');
    await page.goto(path+'#today/home');
    await page.locator('#dashboard-view').waitFor();
  }
  await page.setViewportSize({width:390,height:844});
  await page.evaluate(()=>document.documentElement.style.zoom='125%');
  assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),'125% CSS zoom reflow');
  await page.evaluate(()=>document.documentElement.style.removeProperty('zoom'));

  for(const locale of ['en','hi','ur','ar']){
    await api('PUT','/api/saas/preferences/language',{locale});
    await page.reload();
    await page.locator('#dashboard-view').waitFor();
    await page.waitForFunction(code=>document.documentElement.dataset.preferredLocale?.startsWith(code),locale);
    const dir=await page.locator('html').getAttribute('dir');
    assert.equal(dir,['ur','ar'].includes(locale)?'rtl':'ltr');
    await button.click();
    await dialog.waitFor();
    assert.equal(await dialog.getAttribute('lang'),locale);
    await page.screenshot({path:join(out,`appearance-${locale}-390.png`)});
    await page.keyboard.press('Escape');
    results.push({check:'locale',locale,direction:dir});
  }
  // The accepted settings markup has no colour input. Exercise the scoped
  // renderer in isolation without adding a production branding control.
  const app=readFileSync(new URL('../../../../saas/app.js',import.meta.url),'utf8');
  const start=app.indexOf('function applyBrandColours(');
  const end=app.indexOf("$('#branding-primary-color')?.addEventListener",start);
  assert.ok(start>=0 && end>start);
  const properties=new Map();
  const panel={style:{
    setProperty:(name,value)=>properties.set(name,value),
    removeProperty:name=>properties.delete(name),
  }};
  const scope={
    PLATFORM_DEFAULT_PRIMARY:'#f59e0b',
    $:selector=>{assert.equal(selector,'#workspace-branding-settings');return panel;},
    document:{documentElement:{dataset:{theme:'dark'}}},
  };
  const apply=runInNewContext(app.slice(start,end)+'\napplyBrandColours',scope);
  apply('#ffffff');
  assert.equal(properties.get('--workspace-preview-accent'),'#ffffff');
  assert.equal(properties.get('--workspace-preview-on-accent'),'#17120a');
  apply('#0f1522');
  assert.equal(properties.size,0);
  apply('url(example)');
  assert.equal(properties.size,0);
  await api('PUT','/api/saas/preferences/language',{locale:'en'});
  await page.goto(path+`#money/sales?document=${quote}`);
  await page.reload();
  await page.locator('#finsales-view .fx-detail').getByText('Synthetic supply quotation',{exact:true}).waitFor();
  await choose('light');
  await page.evaluate(axe);
  const accessibility=await page.evaluate(async()=>{
    const report=await window.axe.run({runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']}});
    return report.violations.map(({id,impact,nodes})=>({id,impact,nodes:nodes.map(({target})=>target)}));
  });
  results.push({check:'mobile-finance-accessibility',accessibility});
  assert.deepEqual(errors,[]);
  assert.deepEqual(external,[]);
  console.log('Appearance, navigation handoff, responsive geometry and locale checks passed.');
} finally {
  writeFileSync(join(out,'measurements.json'),JSON.stringify({node:process.version,chromium:browser?.version(),results},null,2)+'\n');
  await browser?.close();
  await server.stop();
}
