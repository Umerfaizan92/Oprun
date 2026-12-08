import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import path from 'node:path';
import test from 'node:test';
import {chromium} from 'playwright';
import {startServer} from './test-server.mjs';
import {ownerContext, seedOwner} from './visual/session.mjs';

test('live public guides play with captions and platform character proposals remain restricted', {timeout:120000}, async t => {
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
        let player;
        if (selector === '.lx-brand-film') {
          player = page.getByLabel(label, { exact:true });
        } else {
          const guide = page.locator(selector).filter({hasText:label});
          await guide.locator('summary').click();
          player = guide.locator('video');
        }
        assert.equal(await player.evaluate(video => video.paused && !video.autoplay && !video.loop && video.preload === 'none'), true);
        await player.evaluate(video => video.play());
        await player.evaluate(video => new Promise(resolve => {
          if (video.textTracks[0].activeCues?.length) return resolve();
          video.textTracks[0].addEventListener('cuechange', resolve, {once:true});
        }));
        await page.waitForFunction(() => [...document.querySelectorAll('video')].some(video =>
          video.currentTime > 0.1 && video.getVideoPlaybackQuality().totalVideoFrames > 0));
        assert.ok(await player.evaluate(video => video.textTracks[0].activeCues.length > 0));
        assert.equal(await page.evaluate(() => Math.max(0, document.documentElement.scrollWidth - innerWidth)), 0);
        if (out) await player.screenshot({ path:path.join(out, file + '-' + width + '.png') });
        await player.evaluate(video => video.pause());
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
    const video=setup.locator('video');
    assert.equal(await video.evaluate(el=>el.paused && !el.autoplay),true);
    await video.evaluate(el=>el.play());
    await page.waitForFunction(()=>document.querySelector('#workspace-onboarding-guide video').currentTime>0.1);
    await video.evaluate(el=>el.pause());
    if(out) await video.screenshot({path:path.join(out,'workspace-onboarding-guide.png')});
  } finally {await subscriber.close()}
});
