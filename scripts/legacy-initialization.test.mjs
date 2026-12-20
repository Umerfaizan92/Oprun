import test from 'node:test';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

test('Legacy console: automatic module initialization', {
  timeout: 300000
}, async () => {
  const server = await startServer({
    API_RATE_LIMIT_TEST: '50000'
  });

  let browser;

  const modules = [
    ['subscribers', '/api/admin/attention', '#attention-panel'],
    ['subpay', '/api/admin/platform-pay', '.subpay-card'],
    ['connections', '/api/admin/integration-readiness', '#connection-readiness .approval-card'],
    ['searchvisibility', '/api/admin/search-visibility', '#search-visibility-summary .approval-item'],
    ['aiquality', '/api/admin/ai-quality/runs', '#ai-quality-runs table'],
    ['help', null, '#help-view h2']
  ];

  const results = [];

  try {
    browser = await chromium.launch({ headless: true });

    for (const width of [390, 1440]) {
      for (const [view, endpoint, selector] of modules) {
        const ctx = await browser.newContext({
          viewport: { width, height: 900 },
          reducedMotion: 'reduce'
        });

        const label = `${view} ${width}px`;
        const errors = [];
        const writes = [];

        try {
          await ctx.addInitScript(key => {
            sessionStorage.setItem('fp-admin-key', key);
          }, server.adminKey);

          const page = await ctx.newPage();

          page.on('pageerror', e => errors.push(e.message));

          await page.route('**/api/**', async route => {
            const method = route.request().method();

            if (!['GET', 'HEAD', 'OPTIONS'].includes(method)) {
              writes.push(method + ' ' + route.request().url());
              await route.abort();
            } else {
              await route.continue();
            }
          });

          const response = endpoint
            ? page.waitForResponse(r =>
                new URL(r.url()).pathname === endpoint,
                { timeout: 15000 })
            : Promise.resolve(null);

          const [, apiResponse] = await Promise.all([
            page.goto(
              `${server.base}/office/legacy.html?view=${view}`
            ),
            response
          ]);

          if (apiResponse) {
            assert.equal(apiResponse.status(), 200);
          }

          await page.locator(`#${view}-view`).waitFor({
            state: 'visible'
          });

          await page.locator(selector).first().waitFor({
            state: 'visible',
            timeout: 15000
          });

          console.log("LAYOUT", label, JSON.stringify(await page.evaluate(() => ({ viewport: innerWidth, document: document.documentElement.scrollWidth, overflowing: [...document.querySelectorAll("main *")].filter(e => e.getBoundingClientRect().right > innerWidth + 1).map(e => ({ tag: e.tagName, id: e.id, class: String(e.className), width: Math.round(e.getBoundingClientRect().width), right: Math.round(e.getBoundingClientRect().right) })).slice(0, 20) }))));
          assert.equal(await page.evaluate(() =>
            document.documentElement.scrollWidth > innerWidth + 1
          ), false, 'page horizontal overflow');

          const tables = await page.locator(`#${view}-view .table-wrap`).evaluateAll(items => items.filter(e => e.getClientRects().length && e.scrollWidth > e.clientWidth + 1).map(e => { const max = e.scrollWidth - e.clientWidth; e.scrollLeft = max; const reached = Math.abs(e.scrollLeft - max) <= 1; e.scrollLeft = 0; return { max, reached }; }));
          console.log("TABLE SCROLL", label, JSON.stringify(tables));
          assert.ok(tables.every(t => t.reached), "table right edge must be reachable");
          assert.deepEqual(errors, []);
          assert.deepEqual(writes, []);

          results.push({ label, passed: true });
          console.log('PASS', label);
        } catch (e) {
          results.push({
            label,
            passed: false,
            error: e.message
          });
          console.log('FAIL', label, e.message);
        } finally {
          await ctx.close();
        }
      }
    }

    console.log(JSON.stringify(results, null, 2));
    assert.equal(results.length, 12);
    assert.deepEqual(results.filter(r => !r.passed), []);
  } finally {
    await browser?.close();
    await server.stop();
  }
});

test('Legacy console: authentication and route fallback', {
  timeout: 120000
}, async () => {
  const server = await startServer({ API_RATE_LIMIT_TEST: '50000' });
  let browser;

  try {
    browser = await chromium.launch({ headless: true });

    for (const key of [null, 'invalid-synthetic-key']) {
      const ctx = await browser.newContext();
      try {
        if (key) {
          await ctx.addInitScript(k => {
            if (location.pathname === '/office/legacy.html') sessionStorage.setItem('fp-admin-key', k);
          }, key);
        }

        const page = await ctx.newPage();
        await page.goto(`${server.base}/office/legacy.html`);
        await page.waitForURL('**/saas/operator-sign-in.html');
        assert.equal(await page.evaluate(() =>
          sessionStorage.getItem('fp-admin-key')
        ), null);

        console.log('PASS authentication refusal', key ? 'invalid key' : 'missing key');
      } finally {
        await ctx.close();
      }
    }

    for (const suffix of ['', '?view=dashboard', '?view=unknown']) {
      const ctx = await browser.newContext();
      try {
        await ctx.addInitScript(key => {
          sessionStorage.setItem('fp-admin-key', key);
        }, server.adminKey);

        const page = await ctx.newPage();
        await page.goto(`${server.base}/office/legacy.html${suffix}`);
        await page.locator('#subscribers-view').waitFor({ state: 'visible' });
        await page.locator('#attention-panel').waitFor({ state: 'visible' });

        console.log('PASS route fallback', suffix || 'default');
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser?.close();
    await server.stop();
  }
});
