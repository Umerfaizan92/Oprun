import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('NEW-04: first-visit browser baseline', {
  timeout: 180000
}, async () => {
  const server = await startServer({
    API_RATE_LIMIT_TEST: '50000'
  });
  let browser;
  try {
    browser = await chromium.launch({ headless: true });
    const owner = await seedOwner(server);
    for (const [width, height] of [
      [320, 568],
      [390, 844],
      [844, 390],
      [1440, 900]
    ]) {
      const context = await browser.newContext({
        viewport: { width, height },
        serviceWorkers: 'block',
        reducedMotion: 'reduce',
        hasTouch: width < 900
      });
      try {
        await context.addCookies([{
          name: 'fp_session',
          value: owner.token,
          url: server.base
        }]);
        const page = await context.newPage();
        const errors = [];
        page.on('pageerror', e => errors.push(e.message));
        const response = await page.goto(
          server.base + '/saas/workspace.html#today/home'
        );
        assert.equal(response.status(), 200);
        await page.locator('.sp-tour-card').waitFor({
          state: 'visible', timeout: 20000
        });
        await page.waitForTimeout(5000);
        const inspect = () => page.evaluate(() => {
          const bounds = selector => {
            const el = document.querySelector(selector);
            if (!el) return null;
            const r = el.getBoundingClientRect();
            return {
              top: Math.round(r.top),
              bottom: Math.round(r.bottom),
              left: Math.round(r.left),
              right: Math.round(r.right),
              inViewport: r.top >= 0 &&
                r.bottom <= innerHeight &&
                r.left >= 0 && r.right <= innerWidth
            };
          };
          return {
            tour: !!document.querySelector('.gds-tour-active'),
            release: !!document.querySelector('#superpro-release-dialog[open]'),
            tourCard: bounds('.sp-tour-card'),
            tourNext: bounds('.sp-tour-next'),
            releaseButton: bounds('[data-release-ok]')
          };
        });
        console.log(JSON.stringify({
          viewport: `${width}x${height}`,
          phase: 'during-tour',
          ...await inspect()
        }));
        assert.equal((await inspect()).release,false);
        assert.equal((await inspect()).tourNext.inViewport,true);
        await page.locator('.sp-tour-skip').click();
        await page.waitForTimeout(6000);
        console.log(JSON.stringify({
          viewport: `${width}x${height}`,
          phase: 'after-tour',
          ...await inspect(),
          errors
        }));
        assert.equal((await inspect()).release,false);
        assert.equal((await inspect()).tour,false);
        assert.deepEqual(errors,[]);
      } finally {
        await context.close();
      }
    }
  } finally {
    await browser?.close();
    await server.stop();
  }
});
