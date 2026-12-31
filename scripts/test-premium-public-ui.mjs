import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const out = process.env.OPRUN_EVIDENCE;
assert.ok(out, 'Evidence directory required');
fs.mkdirSync(out, { recursive: true });

const server = await startServer({
  JOBS_DISABLED: '1',
  PLATFORM_RECEIPT_DISPATCH: '0'
});

let browser;
const results = [];

try {
  browser = await chromium.launch({
    headless: true
  });

  const viewports = [
    ['desktop', 1440, 900],
    ['tablet', 768, 1024],
    ['mobile', 390, 844]
  ];

  for (const [device, width, height] of viewports) {
    for (const theme of ['dark', 'light']) {
      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: 'light',
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
        isMobile: device === 'mobile',
        hasTouch: device !== 'desktop'
      });

      try {
        const page = await context.newPage();
        const errors = [];
        const failed = [];

        page.on('pageerror', e => errors.push(e.message));
        page.on('requestfailed', r => {
          failed.push({
            url: r.url(),
            reason: r.failure()?.errorText
          });
        });

        await page.addInitScript(() => {
          window.oprunLcp = null;
          new PerformanceObserver(list => {
            window.oprunLcp =
              list.getEntries().at(-1)?.startTime ?? null;
          }).observe({
            type: 'largest-contentful-paint',
            buffered: true
          });
        });

        const response = await page.goto(
          server.base + '/',
          { waitUntil: 'load' }
        );

        assert.equal(response.status(), 200);

        await page.waitForFunction(() =>
          document.documentElement.dataset.theme === 'dark'
        );

        if (theme === 'light') {
          const toggle = page.locator(
            '[data-appearance-toggle]:visible'
          ).first();

          await toggle.click();

          await page.waitForFunction(() =>
            document.documentElement.dataset.appearance === 'system'
          );

          await toggle.click();

          await page.waitForFunction(() =>
            document.documentElement.dataset.appearance === 'light' &&
            document.documentElement.dataset.theme === 'light'
          );
        }

        await page.evaluate(async () => {
          await document.fonts.ready;
        });

        const paint = await page.evaluate(() => ({
          fcpMs: performance.getEntriesByName(
            'first-contentful-paint'
          )[0]?.startTime ?? null,
          lcpMs: window.oprunLcp,
          ttfbMs: performance.getEntriesByType(
            'navigation'
          )[0]?.responseStart ?? null
        }));

        await page.screenshot({
          path: path.join(out, `${device}-${theme}-viewport.png`)
        });

        await page.evaluate(async () => {
          for (
            let y = 0;
            y < document.documentElement.scrollHeight;
            y += 650
          ) {
            scrollTo(0, y);
            await new Promise(r => setTimeout(r, 80));
          }
          scrollTo(0, 0);
        });

        await page.waitForTimeout(800);

        const metrics = await page.evaluate(() => ({
          theme: document.documentElement.dataset.theme,
          width: innerWidth,
          pageHeight: document.documentElement.scrollHeight,
          overflow: Math.max(
            0,
            document.documentElement.scrollWidth - innerWidth
          ),
          sections: document.querySelectorAll('main section').length,
          brokenImages: [...document.images]
            .filter(i => i.complete && !i.naturalWidth)
            .map(i => i.currentSrc || i.src),
          resources: performance.getEntriesByType('resource').length,
          encodedBytes: performance.getEntriesByType('resource')
            .reduce((sum, r) => sum + r.encodedBodySize, 0)
        }));

        await page.screenshot({
          path: path.join(out, `${device}-${theme}-full.png`),
          fullPage: true
        });

        const result = {
          device, width, height, theme,
          ...paint, ...metrics,
          errors, failed
        };

        results.push(result);
        console.log(JSON.stringify(result));

        fs.writeFileSync(
          path.join(out, 'visual-results.json'),
          JSON.stringify(results, null, 2)
        );

      } finally {
        await context.close();
      }
    }
  }

  console.log('CAPTURED:', results.length, 'configurations');

  for (const r of results) {
    assert.equal(r.overflow, 0, `${r.device} ${r.theme}: overflow`);
    assert.deepEqual(r.brokenImages, []);
    assert.deepEqual(r.errors, []);
  }

  console.log('PUBLIC BASELINE CHECKS PASSED');

} finally {
  if (browser) await browser.close();
  await server.stop();
}
