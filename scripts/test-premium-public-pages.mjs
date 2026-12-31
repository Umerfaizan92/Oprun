import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const out = process.env.OPRUN_EVIDENCE;
assert.ok(out);

const routes = [
  '/',
  '/account-deletion',
  '/contact',
  '/features',
  '/features/ai',
  '/features/communications',
  '/features/customers',
  '/features/growth',
  '/features/money',
  '/features/people',
  '/for',
  '/for/agencies',
  '/for/cleaning',
  '/for/clinics',
  '/for/retail',
  '/for/trades',
  '/help',
  '/install',
  '/integrations',
  '/pricing',
  '/receptionist',
  '/security',
  '/stories'
];

assert.equal(routes.length, 23);

const server = await startServer({
  JOBS_DISABLED: '1',
  PLATFORM_RECEIPT_DISPATCH: '0'
});

const results = [];
let browser;

try {
  browser = await chromium.launch({
    headless: true
  });

  for (const [device, width, height] of [
    ['desktop', 1440, 900],
    ['tablet', 768, 1024],
    ['mobile', 390, 844]
  ]) {
    for (const theme of ['dark', 'light']) {

      const context = await browser.newContext({
        viewport: { width, height },
        colorScheme: theme,
        reducedMotion: 'reduce',
        serviceWorkers: 'block',
        isMobile: device === 'mobile',
        hasTouch: device !== 'desktop'
      });

      try {
        for (const route of routes) {
          const page = await context.newPage();

          const errors = [];
          const failed = [];
          const httpErrors = [];

          page.on('pageerror', e => {
            errors.push(e.message);
          });

          page.on('requestfailed', r => {
            failed.push({
              url: r.url(),
              error: r.failure()?.errorText
            });
          });

          page.on('response', r => {
            if (r.status() >= 400) {
              httpErrors.push({
                url: r.url(),
                status: r.status()
              });
            }
          });

          try {
            const response = await page.goto(
              server.base + route,
              { waitUntil: 'domcontentloaded' }
            );

            assert.equal(response.status(), 200);

            await page.locator('main').waitFor({
              state: 'visible'
            });

            await page.evaluate(() =>
              document.fonts.ready
            );

            for (let attempt = 0; attempt < 3; attempt++) {
              const actual = await page.locator('html')
                .getAttribute('data-theme');

              if (actual === theme) break;

              await page.locator(
                '[data-appearance-toggle]'
              ).first().click();

              await page.waitForTimeout(100);
            }

            assert.equal(
              await page.locator('html')
                .getAttribute('data-theme'),
              theme
            );

            await page.evaluate(async () => {
              const step = Math.max(
                400,
                innerHeight * .8
              );

              for (
                let y = 0;
                y < document.body.scrollHeight;
                y += step
              ) {
                scrollTo(0, y);
                await new Promise(r =>
                  setTimeout(r, 60)
                );
              }

              scrollTo(0, 0);
            });

            await page.waitForTimeout(250);

            const metrics = await page.evaluate(() => {
              const visible = el => {
                const r = el.getBoundingClientRect();
                const s = getComputedStyle(el);

                return r.width > 0 &&
                  r.height > 0 &&
                  s.visibility !== 'hidden' &&
                  s.display !== 'none';
              };

              const images = [...document.images];

              const unnamed = [
                ...document.querySelectorAll(
                  'button, a[href]'
                )
              ].filter(el => {
                if (!visible(el)) return false;

                return !(
                  el.innerText?.trim() ||
                  el.getAttribute('aria-label') ||
                  el.getAttribute('aria-labelledby') ||
                  el.getAttribute('title') ||
                  el.querySelector('img[alt]:not([alt=""])')
                );
              }).map(el =>
                el.outerHTML.slice(0, 250)
              );

              const ids = [
                ...document.querySelectorAll('[id]')
              ].map(el => el.id);

              return {
                title: document.title,
                theme: document.documentElement.dataset.theme,
                height: document.body.scrollHeight,
                overflow: Math.max(
                  0,
                  document.documentElement.scrollWidth -
                  innerWidth
                ),
                h1: document.querySelectorAll('main h1').length,
                brokenImages: images.filter(img =>
                  img.complete && img.naturalWidth === 0
                ).map(img => img.currentSrc || img.src),
                missingAlt: images.filter(img =>
                  !img.hasAttribute('alt')
                ).map(img => img.src),
                unnamedControls: unnamed,
                duplicateIds: [...new Set(
                  ids.filter((id, i) =>
                    ids.indexOf(id) !== i
                  )
                )],
                lcpMs: Math.round(
                  performance.getEntriesByType('paint')
                    .find(e =>
                      e.name === 'first-contentful-paint'
                    )?.startTime || 0
                )
              };
            });

            const slug = route === '/'
              ? 'home'
              : route.slice(1).replaceAll('/', '-');

            await page.screenshot({
              path: path.join(
                out,
                `${slug}-${device}-${theme}.png`
              ),
              fullPage: true,
              animations: 'disabled'
            });

            const result = {
              route,
              device,
              width,
              height,
              ...metrics,
              fcpMs: metrics.lcpMs,
              errors,
              failed,
              httpErrors
            };

            delete result.lcpMs;

            results.push(result);

            console.log(JSON.stringify(result));

          } catch (error) {
            results.push({
              route,
              device,
              theme,
              qualificationError: error.message,
              errors,
              failed,
              httpErrors
            });

            console.log(
              'FAIL:',
              route,
              device,
              theme,
              error.message
            );

          } finally {
            await page.close();

            fs.writeFileSync(
              path.join(out, 'all-page-results.json'),
              JSON.stringify(results, null, 2)
            );
          }
        }

      } finally {
        await context.close();
      }
    }
  }

  const defects = results.filter(r =>
    r.qualificationError ||
    r.overflow !== 0 ||
    r.h1 !== 1 ||
    r.brokenImages?.length ||
    r.missingAlt?.length ||
    r.unnamedControls?.length ||
    r.duplicateIds?.length ||
    r.errors?.length ||
    r.failed?.length ||
    r.httpErrors?.length
  );

  fs.writeFileSync(
    path.join(out, 'graphical-defects.json'),
    JSON.stringify(defects, null, 2)
  );

  console.log('=== QUALIFICATION SUMMARY ===');
  console.log('EXPECTED:', 138);
  console.log('COMPLETED:', results.length);
  console.log('CLEAN:', results.length - defects.length);
  console.log('REQUIRING REVIEW:', defects.length);

  assert.equal(results.length, 138);

} finally {
  if (browser) await browser.close();
  await server.stop();
}
