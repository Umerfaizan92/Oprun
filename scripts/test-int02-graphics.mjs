import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { ownerContext, seedOwner } from './visual/session.mjs';
import { page as layout, showroomMarkup } from './site/templates.mjs';
import { showroomModel, SHOWROOM_FEATURES, SHOWROOM_SETTINGS } from './site/showroom.mjs';

const server = await startServer();
let browser;
const output = process.argv[2];
const shot = (page, name) => page.screenshot({ path: path.join(output, name + '.png') });
fs.mkdirSync(output, { recursive: true });
try {
  browser = await chromium.launch();
  console.log(process.version, browser.version());
  const axe = fs.readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  for (const [width, appearance] of [[360,'dark'],[768,'light'],[1440,'dark']]) {
    const context = await browser.newContext({ viewport:{ width,height:900 }, colorScheme:appearance, reducedMotion:'reduce', serviceWorkers:'block' });
    await context.route('**/*', route => new URL(route.request().url()).origin === server.base ? route.continue() : route.abort());
    const page = await context.newPage();
    await page.goto(server.base + '/');
    const geometry = await page.evaluate(() => {
      const compact = document.querySelector('.sp-story__compact');
      const style = getComputedStyle(document.querySelector('.sp-film'));
      return { compact: compact.getBoundingClientRect().width > 0, fit: document.documentElement.scrollWidth <= innerWidth + 1,
        poster: style.backgroundImage, video: document.querySelector('.sp-film__video').paused };
    });
    assert.equal(geometry.compact, width < 960);
    assert.ok(geometry.fit && geometry.video);
    assert.match(geometry.poster, /oprun-icon-512\.png/);
    const nav = page.locator('[data-nav-toggle]');
    if (await nav.isVisible()) {
      await nav.focus();
      await page.keyboard.press('Enter');
      assert.equal(await nav.getAttribute('aria-expanded'), 'true');
      assert.ok(await page.evaluate(() => document.activeElement.closest('#sp-nav-links') !== null));
      await page.keyboard.press('Escape');
      assert.equal(await nav.getAttribute('aria-expanded'), 'false');
      assert.ok(await nav.evaluate(node => node === document.activeElement));
    }
    await shot(page, `home-${width}-${appearance}`);
    if (width < 960) {
      await page.locator('.sp-story__compact').first().scrollIntoViewIfNeeded();
      await shot(page, `compact-preview-${width}`);
    }
    for (const [url, key] of [['/features/customers','feature-customers'],['/saas/sign-in.html','sign-in'],['/saas/create-account.html','register']]) {
      await page.goto(server.base + url);
      await page.locator('main').waitFor();
      await shot(page, `${key}-${width}-${appearance}`);
      if (key === 'sign-in' && appearance === 'light') {
        await page.evaluate(axe);
        const contrast = await page.evaluate(async () => (await axe.run({ runOnly:['color-contrast'] })).violations.flatMap(v => v.nodes.map(n => n.target.join(' '))));
        console.log('Sign-in contrast findings', JSON.stringify(contrast));
        assert.ok(!contrast.some(selector => /auth-wordmark|signin-feature-note/.test(selector)));
      }
    }
    console.log('PASS public geometry, reduced-motion poster and navigation', width);
    await context.close();
  }
  const approval = { approved:true, date:'synthetic', by:'synthetic' };
  const model = showroomModel(SHOWROOM_FEATURES, { ...SHOWROOM_SETTINGS, approvals:{ contentApproved:approval, publicVisibilityApproved:approval } });
  const context = await browser.newContext({ serviceWorkers:'block' });
  const page = await context.newPage();
  await page.route('**/__int02-private', route => route.fulfill({ contentType:'text/html', body:layout({ path:'/__int02-private', title:'Synthetic INT-02', description:'Private test', scripts:['/saas/ds/showroom.js'], body:showroomMarkup(model) }) }));
  await page.clock.install();
  await page.goto(server.base + '/__int02-private');
  const timer = page.locator('[data-show-seconds]'), stage = page.locator('[data-showroom]'), counter = page.locator('[data-show-counter]');
  assert.equal(await timer.inputValue(), '10');
  await timer.selectOption('manual');
  assert.equal(await stage.getAttribute('data-state'), 'manual');
  const original = await counter.textContent();
  await page.clock.fastForward(25000);
  assert.equal(await counter.textContent(), original);
  await page.locator('[data-show-next]').click();
  assert.notEqual(await counter.textContent(), original);
  await timer.selectOption('15');
  assert.equal(await stage.getAttribute('data-seconds'), '15');
  console.log('PASS private Showroom Off / Manual and timer restoration');
  await context.close();

  const owner = await seedOwner(server);
  for (const [route, key, view] of [['today','dashboard','dashboard'],['setup/settings','onboarding','onboarding'],['customers/directory','customers','customers'],['work/enquiries','enquiries','enquiries'],['work/jobs','jobs','jobs'],['work/stock','products','stock'],['money/ledger','finance','finance'],['communications/inbox','inbox','unifiedinbox'],['growth/hub','growth','growth'],['growth/media','studio','video'],['website/home','subscriber-website','websitehub']]) {
    const ownerBrowser = await ownerContext(browser,server,owner,{ viewport:{ width:1280,height:900 }, colorScheme:'dark', reducedMotion:'reduce' });
    await ownerBrowser.route('**/*', req => new URL(req.request().url()).origin === server.base ? req.continue() : req.abort());
    const workspace = await ownerBrowser.newPage();
    try {
      await workspace.goto(server.base + '/saas/workspace.html#' + route);
      await workspace.locator(`#${view}-view`).waitFor({timeout:5000});
      await shot(workspace, 'workspace-' + key);
      console.log('Captured', key, workspace.url().split('#').at(-1));
    } catch (error) {
      console.log('Capture unavailable', key, workspace.url().split('#').at(-1), error.name);
    } finally { await ownerBrowser.close(); }
  }
} finally {
  await browser?.close();
  await server.stop();
}
