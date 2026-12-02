import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const server = await startServer();
let browser;
try {
  const owner = await seedOwner(server);
  browser = await chromium.launch();
  console.log(process.version, browser.version());
  for (const [mode, system, width] of [['system', 'dark', 390], ['light', 'dark', 820], ['dark', 'light', 1440]]) {
    const context = await ownerContext(browser, server, owner);
    const page = await context.newPage();
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.emulateMedia({ colorScheme: system, reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(theme => localStorage.setItem('foai-theme', theme), mode);
    let fail = true;
    await page.route('**/api/saas/comms/unified?*', async route => {
      if (fail) {
        await route.fulfill({ status: 503, json: { error: 'internal diagnostic marker' } });
      } else await route.continue();
    });
    await page.goto(server.base + '/saas/workspace.html#communications/inbox');
    const inbox = page.locator('#unifiedinbox-view');
    await inbox.getByText('This view could not be loaded.').waitFor();
    assert.equal(await inbox.getByText('internal diagnostic marker').count(), 0);
    fail = false;
    await inbox.getByRole('button', { name: 'Try again' }).click();
    await inbox.getByText('No conversations here yet.', { exact: false }).waitFor();
    const links = inbox.getByRole('navigation', { name: 'Related tools' });
    assert.match(await links.getByRole('link', { name: 'Phone' }).getAttribute('href'), /communications\/phone/);
    const theme = mode === 'system' ? system : mode;
    await page.waitForFunction(expected => document.documentElement.dataset.theme === expected, theme);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    if (process.env.UI_SCREENSHOT_DIR) {
      fs.mkdirSync(process.env.UI_SCREENSHOT_DIR, { recursive: true });
      await page.screenshot({ path: path.join(process.env.UI_SCREENSHOT_DIR, `inbox-${mode}-${width}.png`) });
    }
    if (mode === 'system') {
      let resume;
      const gate = new Promise(resolve => { resume = resolve; });
      await page.route('**/api/saas/comms/unified?*', async route => {
        await gate;
        await route.fulfill({ json: { counts: {}, items: [{ type: 'conversation', contact: 'Retired context marker' }] } });
      });
      const pending = page.waitForRequest('**/api/saas/comms/unified?*');
      await inbox.getByRole('button', { name: 'Refresh' }).click();
      await pending;
      await page.evaluate(() => window.dispatchEvent(new Event('superpro:context-invalidated')));
      assert.equal(await inbox.locator('[data-cx-body]').count(), 0);
      const settled = page.waitForResponse('**/api/saas/comms/unified?*');
      resume();
      await settled;
      await page.waitForFunction(() => !document.querySelector('#unifiedinbox-view').hasAttribute('aria-busy'));
      assert.equal(await inbox.getByText('Retired context marker').count(), 0);
      console.log('PASS retired workspace response stays private');
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${mode}, ${width}px: failed read, deliberate retry, scoped links, theme and reflow`);
    await context.close();
  }
} finally {
  await browser?.close();
  await server.stop();
}
