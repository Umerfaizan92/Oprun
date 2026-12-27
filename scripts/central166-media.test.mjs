import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {chromium} from 'playwright';
import {startServer} from './test-server.mjs';
import {ownerContext, seedOwner} from './visual/session.mjs';

test('Public media remains withheld and platform character proposals remain restricted', {timeout:120000}, async t => {
  const server=await startServer({JOBS_DISABLED:'1', PLATFORM_RECEIPT_DISPATCH:'0'});
  t.after(()=>server.stop());
  const browser=await chromium.launch();
  t.after(()=>browser.close());
  const out=process.env.OPRUN_CENTRAL166_OUTPUT;
  if(out) await mkdir(out,{recursive:true});
  const owner=await seedOwner(server,{email:'media-review@example.test'});
  const preview='/api/saas/ai/threads?view=workforce-public-preview';
  assert.equal((await server.call('GET',preview,{cookie:owner.cookie})).status,404);
  const denied=await server.call('GET','/api/operator/agents',{cookie:owner.cookie});
  assert.ok([401,403].includes(denied.status));
  for (const [width,height] of [[1440,900],[390,844]]) {
    const ctx=await browser.newContext({viewport:{width,height},reducedMotion:'reduce'});
    try {
      const page=await ctx.newPage();
      await page.goto(server.base + '/');
      assert.equal(await page.locator('.lx-recorded-tour').filter({hasText:'Feature reel'}).count(), 0, 'CENTRAL-201: the reel with the retired mark is not offered');
      assert.equal(await page.locator('source[src="/saas/oprun-reel.mp4"]').count(), 0);
      for (const [url, selector, label, file] of [
        ['/', '.lx-brand-film', 'OPRUN — Run the World', 'brand'],
        ['/', '.lx-recorded-tour', 'OPRUN product overview', 'overview'],
        ['/', '.lx-recorded-tour', 'Command Centre walkthrough', 'command-centre'],
        ['/', '.lx-recorded-tour', 'Finance walkthrough', 'finance'],
        ['/saas/sign-in.html', '.signin-guide', 'Business Sign-in guide', 'sign-in'],
      ]) {
        await page.goto(server.base + url);
        assert.equal(await page.locator('video').count(),0,url);
        assert.equal(await page.locator('video source, video track').count(),0);
        assert.equal(await page.evaluate(() =>
          performance.getEntriesByType('resource').some(e =>
            /\\.(mp4|webm|vtt)(\\?|$)/i.test(e.name))),false);
        assert.equal(await page.evaluate(() =>
          Math.max(0,document.documentElement.scrollWidth-innerWidth)),0);
        if(out) await page.screenshot({
          path:path.join(out,file+'-'+width+'.png')
        });
      }
    } finally {await ctx.close()}
  }
  const operator=await browser.newContext({viewport:{width:1440,height:900}});
  try {
    await operator.addInitScript(key=>sessionStorage.setItem('fp-admin-key',key),server.adminKey);
    const page=await operator.newPage();
    await page.goto(server.base+'/office/#f07/agents/list');
    const disclosure=page.getByText('Review fictional AI character proposals',{exact:true});
    await disclosure.click();
    const cards=page.locator('details').filter({has:disclosure}).locator('li.as-card');
    assert.equal(await cards.count(),13);
    assert.ok(await cards.filter({hasText:'Vera Lin'}).isVisible());
    if(out) await page.locator('details').filter({has:disclosure}).screenshot({path:path.join(out,'operator-workforce.png')});
  } finally {await operator.close()}
  const subscriber=await ownerContext(browser,server,owner,{viewport:{width:1440,height:900}});
  try {
    const page=await subscriber.newPage();
    await page.goto(server.base+'/saas/workspace.html#today/home');
    await page.evaluate(()=>{
      document.querySelectorAll('dialog[open]').forEach(d=>d.close());
      document.querySelector('[data-tour-skip]')?.click();
    });
    await page.locator('#lx-command-deck [data-lx-proxy=workforce]').click();
    await page.locator('.workforce-review .workforce-profile').last().waitFor();
    assert.equal(await page.locator('.workforce-review .workforce-profile').count(),13);
    await page.evaluate(()=>{location.hash=window.SuperProNav.pathFor('onboarding');});
    const setup=page.locator('#workspace-onboarding-guide');
    await setup.locator('summary').click();
    assert.equal(await setup.locator('video').count(),0);
    assert.equal(await setup.locator('li').count(),4);
    assert.ok(await setup.getByText(
      'Complete your business profile and contact details.'
    ).isVisible());
    assert.ok(await setup.getByText(
      'Review approval settings before saving changes.'
    ).isVisible());
    if(out) await setup.screenshot({
      path:path.join(out,'workspace-onboarding-guide.png')
    });
  } finally {await subscriber.close()}
});
