import test from 'node:test';
import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {startServer} from './test-server.mjs';
import {seedOwner,ownerContext} from './visual/session.mjs';

test('Notification delivery lifecycle and stale response protection',async()=>{
  const server=await startServer();
  let browser,context;
  let release;

  try{
    const owner=await seedOwner(server);
    browser=await chromium.launch({headless:true});
    context=await ownerContext(browser,server,owner,{
      viewport:{width:390,height:844}
    });

    const page=await context.newPage();
    const errors=[];
    page.on('pageerror',e=>errors.push(e.message));
    page.setDefaultTimeout(15000);

    await page.goto(server.base+'/saas/workspace.html');
    await page.locator('#workspace').waitFor({state:'visible'});

    await page.evaluate(()=>{
      document.querySelectorAll('dialog[open]').forEach(d=>d.close());
      document.querySelector('[data-tour-skip]')?.click();
    });

    await page.locator('[aria-label="Notifications"]').click();

    const dialog=page.locator('#superpro-platform-notices');
    const tab=dialog.locator('[data-delivery-tab]');
    const box=dialog.locator('.delivery-activity');

    await dialog.waitFor({state:'visible'});
    await tab.waitFor({state:'visible'});

    await tab.click();
    await dialog.getByRole('heading',{
      name:'Delivery & follow-ups',exact:true
    }).waitFor();

    await box.locator('.pn-empty,.pn-delivery').first().waitFor();
    assert.equal(await box.locator('[role="alert"]').count(),0);

    console.log('PASS: actual delivery API renders successfully');

    await dialog.locator('[data-alert-tab]').click();

    let requests=0;
    let mode='hold';
    let started;
    const pending=new Promise(r=>{started=r});
    const gate=new Promise(r=>{release=r});

    await page.route('**/api/saas/message-delivery',async route=>{
      requests++;

      if(mode==='hold'){
        started();
        await gate;
      }

      if(mode==='error'){
        await route.fulfill({
          status:503,
          contentType:'application/json',
          body:JSON.stringify({error:'Synthetic temporary failure'})
        });
        return;
      }

      await route.fulfill({
        status:200,
        contentType:'application/json',
        body:JSON.stringify({
          deliveries:[{
            id:'synthetic-delivery',
            channel:'email',
            subject:'STALE RESPONSE SENTINEL',
            recipient:'customer@example.test',
            status:'accepted',
            created_at:new Date().toISOString()
          }],
          follow_ups:false,
          receipt_configuration:{email:false}
        })
      });
    });

    await tab.click();
    await pending;

    await tab.click();
    assert.equal(requests,1);

    console.log('PASS: overlapping delivery request prevented');

    await dialog.locator('[data-alert-tab]').click();
    const responsePromise=page.waitForResponse(
      r=>r.url().endsWith('/api/saas/message-delivery')
    );
    release();
    const response=await responsePromise;
    assert.equal(response.status(),200);
    await response.finished();
    await page.evaluate(()=>new Promise(resolve=>
      requestAnimationFrame(()=>requestAnimationFrame(resolve))
    ));

    assert.equal(await box.textContent(),'');
    assert.equal(await box.isVisible(),false);

    console.log('PASS: stale response cannot restore closed delivery tab');

    mode='error';
    await tab.click();
    await box.locator('[role="alert"]').waitFor();

    assert.match(await box.textContent(),/Synthetic temporary failure/);
    assert.equal(await box.getByRole('heading',{
      name:'Delivery & follow-ups'
    }).count(),1);

    console.log('PASS: API failure retains heading and retry control');

    mode='success';
    await box.locator('[data-delivery-retry]').click();
    await box.getByText('STALE RESPONSE SENTINEL',{
      exact:true
    }).waitFor();

    console.log('PASS: retry restores delivery activity');

    await page.evaluate(()=>{
      window.dispatchEvent(new Event('superpro:context-invalidated'));
    });

    await dialog.waitFor({state:'hidden'});
    assert.equal(await box.textContent(),'');
    assert.equal(await box.isVisible(),false);

    const before=requests;

    await page.evaluate(()=>{
      window.SuperProPlatformNotices.open();
      window.SuperProPlatformNotices.load();
    });

    assert.equal(await dialog.isVisible(),false);
    assert.equal(requests,before);

    console.log('PASS: retired workspace cannot reopen notifications');

    assert.deepEqual(errors,[]);
    console.log('PASS: no uncaught browser errors');

  }finally{
    release?.();
    await context?.close();
    await browser?.close();
    await server.stop();
  }
});
