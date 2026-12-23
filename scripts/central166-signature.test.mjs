import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import test from 'node:test';
import { join } from 'node:path';
import { chromium } from 'playwright';
import { PUBLIC_ROUTES } from '../src/public-site.js';
import { startServer } from './test-server.mjs';
import { ownerContext, seedOwner } from './visual/session.mjs';

test('Signature homepage videos and live workspace overview controls', {timeout:120000}, async t => {
  const server = await startServer({JOBS_DISABLED:'1', PLATFORM_RECEIPT_DISPATCH:'0'});
  t.after(()=>server.stop());
  const browser = await chromium.launch();
  t.after(()=>browser.close());
  assert.equal(browser.version(),'151.0.7922.34');
  for (const [route] of PUBLIC_ROUTES) {
    const r=await server.call('GET',route);
    assert.equal(r.status,200,route);
    const css = r.text.match(/href="([^"]+)"[^>]*data-bundle="\d+ stylesheets"/)?.[1]
      || r.text.match(/href="([^"]*lux-site\.css[^"]*)"/)?.[1];
    assert.ok(css,route+' includes the signature stylesheet or its bundle');
    const style=await server.call('GET',css);
    assert.equal(style.status,200,css);
    assert.match(style.text,/\.sp-hero--cinematic/,route);
  }
  const owner=await seedOwner(server,{email:'signature-review@example.test'});
  const out=process.env.OPRUN_CENTRAL166_OUTPUT;
  if (out) await mkdir(out,{recursive:true});
  const measurements=[];
  const dismiss=async page=>page.evaluate(()=>{
    document.querySelectorAll('dialog[open]').forEach(d=>d.close());
    document.querySelector('[data-tour-skip]')?.click();
  });
  async function snap(page,surface,width,theme) {
    const result=await page.evaluate(()=>{
      const nav=performance.getEntriesByType('navigation')[0];
      const fcp=performance.getEntriesByName('first-contentful-paint')[0];
      return {fcpMs:fcp?.startTime ?? null,ttfbMs:nav.responseStart,
        horizontalOverflowPx:Math.max(0,document.documentElement.scrollWidth-innerWidth)};
    });
    assert.equal(result.horizontalOverflowPx,0,surface+' '+width);
    measurements.push({surface,width,theme,...result});
    if(out) await page.screenshot({path:join(out,`${surface}-${width}-${theme}.png`),animations:'disabled'});
  }
  for (const [width,height,colorScheme] of [[1440,900,'dark'],[820,1080,'light'],[390,844,'dark']]) {
    const ctx=await ownerContext(browser,server,owner,{viewport:{width,height},colorScheme,reducedMotion:'reduce'});
    try {
      const page=await ctx.newPage();
      await page.goto(server.base+'/',{waitUntil:'load'});
      await page.locator('.lx-hero-devices img').first().waitFor();
      assert.ok(await page.locator('.lx-hero-devices img').first().evaluate(img=>img.complete&&img.naturalWidth>0));
      // NEW-01: Signature Dark is the default regardless of device preference.
      assert.equal(await page.locator('html').getAttribute('data-theme'),'dark');
      assert.equal(await page.locator('html').getAttribute('data-appearance'),'dark');

      // Preserve explicit light-mode qualification through the real control.
      if (colorScheme === 'light') {
        const appearance = page.locator('[data-appearance-toggle]:visible').first();

        await appearance.click();
        await page.waitForFunction(() =>
          document.documentElement.dataset.appearance === 'system' &&
          document.documentElement.dataset.theme === 'light'
        );

        await appearance.click();
        await page.waitForFunction(() =>
          document.documentElement.dataset.appearance === 'light' &&
          document.documentElement.dataset.theme === 'light'
        );
      }

      assert.equal(await page.locator('html').getAttribute('data-theme'),colorScheme);
      // be55e033 retired the homepage film element; no video may download on homepage load.
      assert.equal(await page.locator('video:not([preload="none"])').count(),0,'every homepage video waits for the visitor');
      assert.equal(await page.evaluate(()=>performance.getEntriesByType('resource').some(e=>/\.(mp4|webm)(\?|$)/.test(e.name))),false);
      await snap(page,'homepage',width,colorScheme);
      await page.getByRole('link',{name:'Watch a walkthrough'}).click();
      assert.match(page.url(),/#product$/);
      if (width===390) {
        for (const subject of ['Command Centre','Finance']) {
          const tour=page.locator('.lx-recorded-tour').filter({hasText:subject+' walkthrough'});
          await tour.locator('summary').click();
          const player=tour.locator('video');
          assert.equal(await player.evaluate(v=>v.paused&&!v.autoplay),true);
          await player.evaluate(v=>v.play());
          await player.evaluate(v=>new Promise((resolve,reject)=>{
            const timer=setTimeout(()=>reject(new Error('No playback progress')),10000);
            if(v.currentTime>0.15){clearTimeout(timer);resolve();return}
            v.addEventListener('timeupdate',()=>{clearTimeout(timer);resolve()},{once:true});
          }));
          await player.evaluate(v=>v.pause());
          const url=await player.locator('track').getAttribute('src');
          const caption=await page.request.get(server.base+url);
          assert.match(await caption.text(),/^WEBVTT/);
        }
      }
      if (width===390) {
        for (const auth of ['sign-in','create-account','verify-account','recover-account','operator-sign-in']) {
          await page.goto(server.base+'/saas/'+auth+'.html');
          await page.locator('body.lx-auth').waitFor();
          assert.equal(await page.locator('html').getAttribute('data-theme'),colorScheme,auth);
          await snap(page,auth,width,colorScheme);
        }
      }
      await page.goto(server.base+'/saas/workspace.html#today/home');
      await dismiss(page);
      await page.locator('#lx-command-deck .lx-hero').waitFor();
      await snap(page,'command-centre',width,colorScheme);
      await page.evaluate(()=>location.hash='#money/ledger');
      await page.locator('#lx-finance-hero .lx-hero').waitFor();
      assert.equal(await page.locator('#lx-finance-hero + .fin-tabs').count(),1);
      await snap(page,'finance',width,colorScheme);
      await page.evaluate(()=>location.hash='#money/payments');
      await page.locator('#lx-finance-deck').waitFor({state:'hidden'});
      await page.evaluate(()=>window.dispatchEvent(new Event('superpro:context-invalidated')));
      assert.equal(await page.locator('#lx-command-deck, #lx-finance-deck, #lx-finance-hero').count(),0);
      const consoleContext=await browser.newContext({viewport:{width,height},colorScheme,reducedMotion:'reduce'});
      try {
        await consoleContext.addInitScript(key=>sessionStorage.setItem('fp-admin-key',key),server.adminKey);
        const consolePage=await consoleContext.newPage();
        await consolePage.goto(server.base+'/office/');
        await consolePage.locator('.console-header').waitFor();
        await consolePage.locator('#console-content [data-navigation-route], #console-content .portal-panel, #console-content .cp-view').first().waitFor();
        const expectedArt=width<641?'central-640.webp':'central-1440.webp';
        assert.ok(await consolePage.locator('.console-header').evaluate((el,asset)=>getComputedStyle(el).backgroundImage.includes(asset),expectedArt));
        await snap(consolePage,'operator-console',width,colorScheme);
      } finally {await consoleContext.close()}
    } finally {await ctx.close()}
  }
  if(out) await writeFile(join(out,'measurements.json'),JSON.stringify(measurements,null,2)+'\n');
});
