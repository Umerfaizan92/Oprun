import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const server=await startServer();
let browser;

try {
  const owner=await seedOwner(server,{
    business:'Growth Context Qualification'
  });

  browser=await chromium.launch({headless:true});

  const ctx=await ownerContext(browser,server,owner,{
    viewport:{width:1440,height:900},
    reducedMotion:'reduce'
  });

  const page=await ctx.newPage();
  const errors=[];

  page.on('pageerror',e=>errors.push(e.message));
  page.setDefaultTimeout(30000);

  const mutations=[];

  await page.route('**/api/saas/growth/**',async route=>{
    const req=route.request();

    if(req.method()!=='GET'){
      mutations.push({
        method:req.method(),
        url:req.url()
      });
    }

    // Never permit a publication request in this suite.
    if(req.url().endsWith('/publish')){
      await route.abort();
      return;
    }

    await route.continue();
  });

  await page.goto(
    server.base+'/saas/workspace.html#growth/hub'
  );

  const view=page.locator('#growth-view');

  await view.waitFor({state:'visible'});

  const tab=async name=>{
    await view.locator(`[data-gr-tab="${name}"]`).click();
    await view.locator('#gr-'+name)
      .waitFor({state:'visible'});
  };

  await tab('about');

  const form=view.locator('#gr-about form');

  await form.locator('[name="niche"]')
    .fill('Synthetic local business');

  await form.locator('[name="audience"]')
    .fill('Local customers');

  await form.locator('[name="product"]')
    .fill('Synthetic services');

  await form.locator('[name="per_day"]').fill('1');

  const profileSaved=page.waitForResponse(r=>
    r.url().endsWith('/growth/profile')&&
    r.request().method()==='PUT'
  );

  await form.getByRole('button',{name:'Save',exact:true})
    .click();

  assert.equal((await profileSaved).ok(),true);

  console.log('PASS: business profile saved');

  await tab('calendar');

  const calendar=view.locator('#gr-calendar');

  await calendar.locator('[name="days"]').fill('2');

  const generated=page.waitForResponse(r=>
    r.url().endsWith('/calendar/generate')&&
    r.request().method()==='POST'
  );

  await calendar.getByRole('button',{
    name:/Create calendar|Rebuild drafts/
  }).click();

  assert.equal((await generated).ok(),true);

  const cards=calendar.locator('.gr-item');

  await cards.first().waitFor({state:'visible'});

  assert.equal(await cards.count(),2);

  console.log('PASS: populated calendar with two drafts');

  await cards.first().getByRole('button',{
    name:'Edit',exact:true
  }).click();

  const dialog=page.locator('dialog[open]').filter({
    has:page.getByRole('heading',{name:'Edit post'})
  });

  await dialog.waitFor({state:'visible'});

  await dialog.locator('[name="hook"]')
    .fill('Qualified synthetic post');

  const edited=page.waitForResponse(r=>
    r.url().includes('/growth/calendar/')&&
    r.request().method()==='PATCH'
  );

  await dialog.getByRole('button',{
    name:'Save',exact:true
  }).click();

  assert.equal((await edited).ok(),true);

  await calendar.getByText('Qualified synthetic post',{
    exact:true
  }).waitFor({state:'visible'});

  console.log('PASS: calendar editing and persistence response');

  const shots=process.env.UI_SCREENSHOT_DIR;
  if(shots)fs.mkdirSync(shots,{recursive:true});

  for(const width of [1440,820,390,320]){
    await page.setViewportSize({width,height:900});

    const overflow=await page.evaluate(()=>
      document.documentElement.scrollWidth-innerWidth
    );

    assert.ok(overflow<=1,
      `Populated calendar overflow at ${width}: ${overflow}`);

    if(shots){
      await page.screenshot({
        path:path.join(shots,`populated-calendar-${width}.png`),
        fullPage:true
      });
    }

    console.log('PASS: populated calendar layout',width);
  }

  await page.setViewportSize({width:1440,height:900});

  // Retain an old action and an open editor.
  await cards.first().getByRole('button',{
    name:'Edit',exact:true
  }).click();

  await dialog.waitFor({state:'visible'});

  await page.evaluate(()=>{
    window.__oldGrowthAction=[...document.querySelectorAll(
      '#gr-calendar .gr-item button'
    )].find(b=>b.textContent==='Skip');
  });

  const before=mutations.length;

  await page.evaluate(()=>{
    window.dispatchEvent(
      new Event('superpro:context-invalidated')
    );

    window.__oldGrowthAction.click();
  });

  await dialog.waitFor({state:'hidden'});

  await page.waitForTimeout(400);

  assert.equal(mutations.length,before);
  assert.equal(await cards.count(),0);

  console.log('PASS: stale mutation refused');
  console.log('PASS: stale editor closed and calendar cleared');

  // Re-enter the actual route.
  await page.reload();

  await view.waitFor({state:'visible'});
  await tab('calendar');

  await cards.first().waitFor({state:'visible'});

  assert.equal(await cards.count(),2);

  console.log('PASS: calendar recovered after reload');

  // Hold a real calendar response until context invalidation.
  let release, intercepted, delivered;

  const gate=new Promise(resolve=>release=resolve);
  const seen=new Promise(resolve=>intercepted=resolve);
  const finished=new Promise(resolve=>delivered=resolve);

  const delayed=async route=>{
    const response=await route.fetch();
    intercepted();

    await gate;

    try{
      await route.fulfill({response});
    }finally{
      delivered();
    }
  };

  await page.route(
    '**/api/saas/growth/calendar?limit=600',
    delayed
  );

  try{
    await tab('plan');
    await tab('calendar');

    await Promise.race([
      seen,
      new Promise((_,reject)=>setTimeout(
        ()=>reject(new Error('Calendar request not intercepted')),
        10000
      ))
    ]);

    await page.evaluate(()=>{
      window.dispatchEvent(
        new Event('superpro:context-invalidated')
      );
    });

    release();
    await finished;

    await page.waitForTimeout(500);

    assert.equal(await cards.count(),0);

    assert.equal(
      await calendar.getAttribute('aria-busy'),
      null
    );

    console.log('PASS: delayed calendar response discarded');

  }finally{
    release();

    await page.unroute(
      '**/api/saas/growth/calendar?limit=600',
      delayed
    );
  }

  assert.equal(
    mutations.filter(m=>m.url.endsWith('/publish')).length,
    0
  );

  assert.deepEqual(errors,[]);

  console.log('PASS: zero publication requests');
  console.log('PASS: no browser JavaScript errors');

}finally{
  await browser?.close();
  await server.stop();
}
