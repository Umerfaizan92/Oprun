import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startServer} from './test-server.mjs';
import {seedOwner,ownerContext} from './visual/session.mjs';
import {createRequire} from 'node:module';
const require=createRequire(import.meta.url);

test('Owner connections directory',async t=>{
  const server=await startServer();
  t.after(()=>server.stop());
  const owner=await seedOwner(server);
  const browser=await chromium.launch({headless:true});
  t.after(()=>browser.close());
  const ctx=await ownerContext(browser,server,owner,{reducedMotion:'reduce'});
  const page=await ctx.newPage(), errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  await page.route('**/*',r=>r.request().url().startsWith(server.base+'/')?r.continue():r.abort());
  page.setDefaultTimeout(15000);
  await page.goto(server.base+'/saas/workspace.html#setup/connections');
  await page.getByRole('tab',{name:'Your business connections',exact:true}).click();
  const box=page.locator('#connection-status-list'),rows=box.locator('[data-cl-provider]:visible');
  await box.locator('[data-cl-provider=receptionist_phone]').waitFor();
  assert.equal(await rows.count(),12);
  for(const width of [1440,820,390,320])for(const theme of ['dark','light']){
    await t.test(theme+' '+width,async()=>{
      await page.setViewportSize({width,height:width===820?1080:960});
      await page.evaluate(theme=>document.documentElement.dataset.theme=theme,theme);
      await page.evaluate(()=>document.fonts.ready);
      await box.evaluate(el=>el.scrollIntoView({block:'start'}));
      await page.waitForTimeout(360);
      if(process.env.UI_SCREENSHOT_DIR)await page.screenshot({path:process.env.UI_SCREENSHOT_DIR+'/centre-'+width+'-'+theme+'.png',animations:'disabled'});
      assert.equal(await page.locator('html').getAttribute('data-theme'),theme);
      const wide=await box.evaluate(el=>[document.documentElement,el,...el.querySelectorAll('.cl-row,button,select')].filter(e=>e.clientWidth&&e.scrollWidth>e.clientWidth+2).map(e=>e.className));
      assert.deepEqual(wide,[]);
      if(width===320){
        if(!await page.evaluate(()=>Boolean(window.axe)))await page.evaluate(require('node:fs').readFileSync(require.resolve('axe-core/axe.min.js'),'utf8'));
        const issues=await box.evaluate(async el=>(await axe.run(el,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']}})).violations.filter(v=>['critical','serious'].includes(v.impact)).map(v=>[v.id,v.nodes[0].target]));
        assert.deepEqual(issues,[]);
      }
    });
  }
  await box.getByLabel('Find a service').fill('Telnyx');
  assert.equal(await rows.count(),2);
  await box.getByLabel('Category').selectOption('Social');
  assert.equal(await rows.count(),0);
  await box.getByRole('button',{name:'Clear filters'}).click();
  await box.getByLabel('Health').selectOption('setup');
  assert.equal(await rows.count(),12);
  await box.getByLabel('Find a service').fill('Gmail');
  assert.equal(await rows.count(),1);
  await box.getByRole('button',{name:'Details: Gmail'}).click();
  await page.locator('[data-provider-card=gmail]').waitFor();
  await page.evaluate(()=>window.dispatchEvent(new Event('superpro:context-invalidated')));
  assert.equal(await page.locator('[data-provider-card]').count(),0);
  assert.equal(await box.count(),0);
  assert.deepEqual(errors,[]);
});
