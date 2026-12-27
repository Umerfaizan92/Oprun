import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const widths = [320, 390, 640, 768, 1440];
const themes = ['dark', 'light'];
const names = ['Alex Morgan', 'Alexandertheodore Morgan'];

test('NEW-05: responsive Command Centre greeting', {
  timeout: 300000
}, async () => {
  const server = await startServer();
  let browser;

  const results = [];
  const failures = [];

  try {
    browser = await chromium.launch({ headless: true });

    for (const [index, name] of names.entries()) {
      const owner = await seedOwner(server, {
        business: 'Synthetic Transport Logistics Pty Ltd',
        name,
        email: `transport-${index}@example.test`
      });

      for (const width of widths) {
        for (const theme of themes) {
          const label = `${width}px / ${theme} / ${name}`;

          const context = await ownerContext(
            browser,
            server,
            owner,
            {
              viewport: {
                width,
                height: width < 768 ? 844 : 900
              },
              colorScheme: theme,
              reducedMotion: 'reduce',
              deviceScaleFactor: 1,
              hasTouch: width <= 640
            }
          );

          try {
            const page = await context.newPage();
            const errors = [];

            page.on('pageerror', error => {
              errors.push(error.message);
            });

            const response = await page.goto(
              `${server.base}/saas/workspace.html#today/home`,
              { waitUntil: 'load' }
            );

            assert.equal(response.status(), 200);

            const hero = page.locator(
              '#lx-command-deck .cc3-mast'
            );

            await hero.waitFor({
              state: 'visible',
              timeout: 30000
            });

            await page.evaluate(() => document.fonts.ready);

            await page.waitForFunction(expected => {
              return document.documentElement.dataset.theme
                === expected;
            }, theme);

            await page.waitForFunction(() => {
              const image = document.querySelector(
                '#lx-command-deck .cc3-mast-art'
              );

              return image?.complete && image.naturalWidth > 0;
            });

            const result = await hero.evaluate(element => {
              const heading = element.querySelector('h2');
              const name = heading.querySelector('em');
              const copy = element.querySelector('.cc3-mast-copy');
              const image = element.querySelector('.cc3-mast-art');

              const heroRect = element.getBoundingClientRect();
              const headingRect = heading.getBoundingClientRect();

              const headingStyle = getComputedStyle(heading);
              const nameStyle = name ? getComputedStyle(name) : null;
              const imageStyle = getComputedStyle(image);

              const range = document.createRange();
              range.selectNodeContents(heading);

              const textRects = [...range.getClientRects()];

              const clipped = textRects.some(rect =>
                rect.left < heroRect.left - 2 ||
                rect.right > heroRect.right + 2 ||
                rect.top < heroRect.top - 2 ||
                rect.bottom > heroRect.bottom + 2
              );

              const actions = [...element.querySelectorAll(
                '.cc3-mast-actions button'
              )].map(button => ({
                label: button.textContent.trim(),
                visible: button.getClientRects().length > 0,
                height: button.getBoundingClientRect().height
              }));

              return {
                greeting: heading.textContent.trim(),
                subscriberName: name?.textContent.trim(),
                scene: element.dataset.scene,
                image: image.getAttribute('src'),
                imageLoaded: image.naturalWidth > 0,
                headingColor: headingStyle.color,
                headingFontSize: headingStyle.fontSize,
                nameColor: nameStyle?.color,
                nameBackground: nameStyle?.backgroundImage,
                imageOpacity: imageStyle.opacity,
                imageMask: imageStyle.maskImage,
                headingWidth: headingRect.width,
                heroWidth: heroRect.width,
                copyOverflow: copy.scrollWidth > copy.clientWidth + 2,
                clipped,
                horizontalOverflow:
                  document.documentElement.scrollWidth >
                  window.innerWidth + 2,
                actions
              };
            });

            result.label = label;
            result.pageErrors = errors;

            results.push(result);

            assert.equal(result.scene, 'transport');
            assert.match(result.image, /\/saas\/media\/earth-horizon-1600\.webp(?:\?.*)?$/);
            assert.equal(result.imageLoaded, true);
            assert.equal(
              result.subscriberName,
              name.split(' ')[0]
            );
            assert.equal(result.clipped, false);
            assert.equal(result.copyOverflow, false);
            assert.equal(result.horizontalOverflow, false);
            assert.equal(errors.length, 0);

            console.log('PASS:', label);

          } catch (error) {
            failures.push({
              label,
              error: error.message
            });

            console.log('FAIL:', label, error.message);

          } finally {
            await context.close();
          }
        }
      }
    }

  } finally {
    if (browser) await browser.close();
    await server.stop();
  }

  console.log(JSON.stringify({
    planned: 20,
    completed: results.length,
    passed: 20 - failures.length,
    failed: failures.length,
    results,
    failures
  }, null, 2));

  assert.equal(results.length, 20);
  assert.equal(failures.length, 0);
});