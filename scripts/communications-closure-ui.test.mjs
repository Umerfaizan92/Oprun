import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startServer} from './test-server.mjs';
import {seedOwner,ownerContext} from './visual/session.mjs';

test('Subscriber communications across workspace routes',async t=>{
  const server=await startServer();
  t.after(()=>server.stop());
  const owner=await seedOwner(server);
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const ctx=await ownerContext(browser,server,owner,{reducedMotion:'reduce'});
  const page=await ctx.newPage(),errors=[];
  page.setDefaultTimeout(14000);
  page.on('pageerror',e=>errors.push(e.message));
  await page.route('**/*',r=>r.request().url().startsWith(server.base+'/')?r.continue():r.abort());
  const views=[
    ['communications/inbox','unifiedinbox','.cx-channels'],
    ['communications/email','mail','.portal-mail-list'],
    ['communications/phone','dialer','button:visible'],
    ['communications/receptionist','receptionist','[data-rx-step]'],
    ['growth/campaigns','campaignstudio','.cx-panel'],
    ['growth/consent','consent','.cx-panel'],
    ['b08/connections','integrations','#integration-self-service-tab']
  ];
  await page.goto(server.base+'/saas/workspace.html#communications/inbox');
  for(const [route,name,ready] of views){
    await page.setViewportSize({width:1440,height:900});
    await page.evaluate(()=>{
      document.documentElement.dataset.theme='dark';
      window.scrollTo(0,0);
    });
    const view=page.locator('#'+name+'-view');
    await page.evaluate(r=>{location.hash=r},route);
    await view.waitFor();
    await view.locator(ready).first().waitFor();
    if(name==='integrations'){
      await view.locator(ready).click();
      await view.locator('#self-service-integration-grid [data-provider-card="meta"]').waitFor();
    }
    if(name==='unifiedinbox'){
      await view.getByRole('button',{name:'SMS',exact:true}).press('Enter');
      await view.locator('.cx-channels [aria-pressed=true]').filter({hasText:'SMS'}).waitFor();
    }
    if(name==='mail'){
      await page.waitForTimeout(450);
      await view.getByRole('tablist',{name:'Email folders'})
        .locator('[data-section-key=all]').press('ArrowRight');
      await t.test('Email folder keyboard focus',async()=>{
        await page.waitForTimeout(300);
        assert.deepEqual(await view.evaluate(v=>[v.querySelector('[aria-label="Email folders"] [aria-selected=true][data-section-key]')?.dataset.sectionKey,document.activeElement.dataset.sectionKey]),['received','received']);
      });
      await view.locator('.portal-mail-list').waitFor();
    }
    for(const width of [1440,768,390,320])for(const theme of ['dark','light']){
      await t.test(name+' '+width+' '+theme,async()=>{
        await page.setViewportSize({width,height:width===768?1024:900});
        await page.evaluate(async theme=>{
          document.documentElement.dataset.theme=theme;
          await document.fonts.ready;
          window.scrollTo(0,0);
        },theme);
        await page.waitForTimeout(400);
        const issues=await view.evaluate((root,theme)=>{
          const bad=[];
          if(document.documentElement.dataset.theme!==theme)bad.push('theme');
          if(document.documentElement.scrollWidth>innerWidth+1)bad.push('document overflow');
          const controls=[...root.querySelectorAll('button,input:not([type=hidden]),select,textarea')].filter(e=>e.checkVisibility()&&e.offsetWidth);
          if(!controls.length)bad.push('no controls');
          for(const c of controls){
            const r=c.getBoundingClientRect();
            if(c.closest('.context-section-tabs,.au-tabs,[role=tablist],.au-tablewrap'))continue;
            if(r.left < -2 || r.right>innerWidth+2)bad.push(c.outerHTML.slice(0,90));
            const n=c.nextElementSibling;
            if(!controls.includes(n))continue;
            const s=n.getBoundingClientRect();
            if(Math.min(s.right,r.right)-Math.max(s.left,r.left)>3 && Math.min(s.bottom,r.bottom)-Math.max(s.top,r.top)>3)bad.push('overlap '+JSON.stringify({
          first:c.outerHTML.slice(0,300),
          second:n.outerHTML.slice(0,300),
          parent:c.parentElement.outerHTML.slice(0,400)
        }));
          }
          return bad.slice(0,5);
        },theme);
        if(process.env.UI_SCREENSHOT_DIR && (name==='unifiedinbox'||name==='mail'||width===320||width===1440))
          await page.screenshot({path:process.env.UI_SCREENSHOT_DIR+'/'+name+'-'+width+'-'+theme+'.png',animations:'disabled'});
        assert.deepEqual(issues,[]);
      });
    }
  }
  assert.deepEqual(errors,[]);
});
