// CENTRAL-304 (F-V1): the standalone OPRUN CENTRAL pages have a working Appearance control and raise no script error.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

test('Appearance control works on Security and access and AI and messaging usage without script errors', async () => {
  const s = await startServer();
  const b = await chromium.launch({ headless: true, ...(process.env.UI_CHROMIUM_PATH ? { executablePath: process.env.UI_CHROMIUM_PATH, args: ['--no-sandbox', '--disable-dev-shm-usage'] } : {}) });
  try {
    const p = await (await b.newContext({ viewport: { width: 390, height: 800 }, colorScheme: 'light' })).newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
    await p.goto(s.base + '/saas/operator-sign-in.html'); await p.locator('#operator-form input[name=key]').fill(s.adminKey);
    await Promise.all([p.waitForURL(s.base + '/office/'), p.locator('#operator-form button[type=submit]').click()]);
    for (const u of ['/office/central-security.html', '/office/central-ai-usage.html']) {
      await p.goto(s.base + u); await p.locator('#console-theme').waitFor({ state: 'visible' });
      assert.equal(await p.locator('#console-theme').getAttribute('aria-label'), 'Appearance', u);
      await p.locator('#console-theme').click(); assert.equal(await p.locator('#central-appearance').evaluate((d) => d.open), true, u);
      await p.locator('#central-appearance input[value=dark]').check();
      assert.equal(await p.evaluate(() => document.documentElement.dataset.theme), 'dark', u);
      await p.keyboard.press('Escape'); assert.equal(await p.locator('#central-appearance').evaluate((d) => d.open), false, u);
      await p.evaluate(() => localStorage.removeItem('foai-theme'));
    }
    assert.deepEqual(errs, []);
  } finally { await b.close(); await s.stop(); }
});
