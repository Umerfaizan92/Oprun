
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const mapping = JSON.parse(
  fs.readFileSync(
    new URL('../docs/navigation/MAPPING.json', import.meta.url),
    'utf8'
  )
);

const routes = mapping.business
  .flatMap(group => group.items)
  .filter(item => !item.merged);

const configurations = [
  { width: 1440, height: 900, motion: 'no-preference' },
  { width: 1440, height: 900, motion: 'reduce' },
  { width: 390, height: 844, motion: 'no-preference' },
  { width: 390, height: 844, motion: 'reduce' }
];

async function settle(page) {
  await page.waitForFunction(() =>
    ![...document.querySelectorAll('.view:not([hidden]) p')]
      .some(element =>
        element.getClientRects().length &&
        /^Loading/.test(element.textContent.trim())
      )
  ).catch(async error => { console.log("AUD08 LOADING TIMEOUT", await page.evaluate(() => ({ route: location.hash, loading: [...document.querySelectorAll(".view:not([hidden]) p")].filter(e => e.getClientRects().length && e.textContent.trim().startsWith("Loading")).map(e => e.textContent.trim()) }))); throw error; });
}

async function openMenu(page, width) {
  if (width <= 760) {
    const nav = page.locator('#business-navigation');
    if (await nav.getAttribute('data-drawer') !== 'true') {
      await page.locator(
        '#mobile-workspace-dock [data-dock-key=menu]'
      ).click();
    }
  } else {
    await page.locator('#business-navigation')
      .waitFor({ state: 'visible' });
  }
}

async function prepareLink(page, item, width) {
  await openMenu(page, width);

  const link = page.locator(
    `#business-navigation [data-nav-page="${item.view}"]`
  );

  const groupName = await link.evaluate(element =>
    element.closest('.navigation-group')
      .querySelector('[data-nav-group]').dataset.navGroup
  );

  const group = page.locator(
    `[data-nav-group="${groupName}"]`
  );

  if (await group.getAttribute('aria-expanded') !== 'true') {
    await group.click();
  }

  const parent = await link.evaluate(element =>
    element.closest('.navigation-subpages')
      ?.dataset.navParent || ''
  );

  if (parent && !await link.isVisible()) {
    await page.locator(
      `#business-navigation [data-nav-page="${parent}"]`
    ).click();

    await page.locator(`#${parent}-view`)
      .waitFor({ state: 'visible' });

    await settle(page);
    await openMenu(page, width);

    if (await group.getAttribute('aria-expanded') !== 'true') {
      await group.click();
    }
  }

  await link.waitFor({ state: 'visible' });
  return link;
}

test('AUD-08: workspace route scroll behaviour', {
  timeout: 900000
}, async () => {
  assert.equal(routes.length, 58, 'Active route inventory');

  let server;
  let browser;

  const results = [];
  const errors = [];

  try {
    browser = await chromium.launch({ headless: true });

    for (const config of configurations) {
      server = await startServer({ API_RATE_LIMIT_TEST: '50000' });
      const owner = await seedOwner(server, { business: "Synthetic Scroll Navigation Test" });
      const context = await ownerContext(
        browser,
        server,
        owner,
        {
          viewport: {
            width: config.width,
            height: config.height
          },
          reducedMotion: config.motion,
          ...(config.width === 390
            ? { hasTouch: true, isMobile: true }
            : {})
        }
      );

      try {
        const page = await context.newPage();

        page.setDefaultTimeout(15000);
          page.on("response", r => {
            if (r.status() >= 400) {
              console.log("AUD08 HTTP", config.width, config.motion,
                r.status(), r.request().method(),
                new URL(r.url()).pathname);
            }
            if (r.status() === 429) {
              errors.push({
                width: config.width,
                motion: config.motion,
                error: `HTTP 429 ${new URL(r.url()).pathname}`
              });
            }
          });

        page.on('pageerror', error => {
          errors.push({
            width: config.width,
            motion: config.motion,
            error: error.message
          });
        });

        await page.goto(
          server.base + '/saas/workspace.html'
        );

        await page.locator(
          '#business-navigation .navigation-page'
        ).first().waitFor({ state: 'attached' });

        await page.locator('#dashboard-view')
          .waitFor({ state: 'visible' });

        await settle(page);

        assert.equal(
          await page.locator(
            '#business-navigation .navigation-page'
          ).count(),
          58
        );

        for (const item of routes) {
          console.log("AUD08 START", config.width, config.motion, item.path);
          // Return to a consistent source page.
          const source = item.view === 'dashboard'
            ? routes.find(route => route.view !== 'dashboard')
            : routes.find(route => route.view === 'dashboard');

          assert.ok(source, 'Source route exists');

          await page.evaluate(path => {
            location.hash = path;
          }, source.path);

          await page.locator(`#${source.view}-view`)
            .waitFor({ state: 'visible' });

          await settle(page);

          const link = await prepareLink(
            page,
            item,
            config.width
          );

          // Establish a real scroll position where the
          // synthetic source page has sufficient content.
          const sourceState = await page.evaluate(() => {
            const root = document.scrollingElement;

            const available = Math.max(
              0,
              root.scrollHeight - root.clientHeight
            );

            window.scrollTo({
              top: Math.min(600, available),
              behavior: 'instant'
            });

            return {
              available,
              position: window.scrollY,
              cssBehaviour: getComputedStyle(root)
                .scrollBehavior
            };
          });

          // Capture the first frames of the destination
          // after its view-change event.
          await page.evaluate(target => {
            if (window.__aud08Cleanup) {
              window.__aud08Cleanup();
            }

            const state = {
              target,
              eventPosition: null,
              frames: [],
              done: false
            };

            window.__aud08Scroll = state;

            let frameId = 0;

            const handler = event => {
              if (event.detail?.view !== target) return;

              window.removeEventListener(
                'gds:viewchange',
                handler
              );

              state.eventPosition = window.scrollY;

              const started = performance.now();

              function sample(now) {
                const destination = document.getElementById(
                  `${target}-view`
                );

                state.frames.push({
                  ms: Math.round(now - started),
                  y: window.scrollY,
                  visible: Boolean(
                    destination &&
                    !destination.hidden &&
                    destination.getClientRects().length
                  )
                });

                if (now - started < 1200) {
                  frameId = requestAnimationFrame(sample);
                } else {
                  state.done = true;
                }
              }

              frameId = requestAnimationFrame(sample);
            };

            window.addEventListener(
              'gds:viewchange',
              handler
            );

            window.__aud08Cleanup = () => {
              window.removeEventListener(
                'gds:viewchange',
                handler
              );
              cancelAnimationFrame(frameId);
            };
          }, item.view);

          // Use the actual navigation control.
          await link.click();

          await page.locator(`#${item.view}-view`)
            .waitFor({ state: 'visible' });

          await settle(page);

          await page.waitForFunction(
            () => window.__aud08Scroll?.done === true
          );

          const measurement = await page.evaluate(() => ({
            ...window.__aud08Scroll,
            finalPosition: window.scrollY
          }));

          const visibleFrames = measurement.frames
            .filter(frame => frame.visible);

          const firstPosition = visibleFrames.length
            ? visibleFrames[0].y
            : null;

          const displacedFrames = visibleFrames
            .filter(frame => Math.abs(frame.y) > 2)
            .length;

          const result = {
            route: item.path,
            view: item.view,
            width: config.width,
            motion: config.motion,
            sourceAvailable: sourceState.available,
            sourcePosition: sourceState.position,
            cssBehaviour: sourceState.cssBehaviour,
            eventPosition: measurement.eventPosition,
            firstPosition,
            finalPosition: measurement.finalPosition,
            displacedFrames,
            frameCount: visibleFrames.length,
            settledPass:
              Math.abs(measurement.finalPosition) <= 2,
            initialPass:
              firstPosition !== null &&
              Math.abs(firstPosition) <= 2
          };

          results.push(result);

          console.log(
            'AUD08 ' + JSON.stringify(result)
          );
        }
      } finally {
        await context.close();
        await server.stop();
        server = null;
      }
    }

    const settledFailures = results.filter(
      result => !result.settledPass
    );

    const initialFailures = results.filter(
      result => !result.initialPass
    );

    const scrolledSources = results.filter(
      result => result.sourcePosition > 2
    );

    console.log('AUD08 SUMMARY ' + JSON.stringify({
      expected: 232,
      completed: results.length,
      scrolledSources: scrolledSources.length,
      unscrolledSources:
        results.length - scrolledSources.length,
      settledFailures: settledFailures.length,
      initialFailures: initialFailures.length,
      browserErrors: errors.length
    }));

    console.log(
      'AUD08 SETTLED FAILURES ' +
      JSON.stringify(settledFailures)
    );

    console.log(
      'AUD08 INITIAL FAILURES ' +
      JSON.stringify(initialFailures)
    );

    assert.equal(results.length, 232);
    assert.ok(scrolledSources.length > 0,
      'At least one genuinely scrolled source');
    assert.deepEqual(errors, [], 'Browser errors');

    assert.equal(
      settledFailures.length,
      0,
      'Every destination must settle at the top'
    );

    assert.equal(
      initialFailures.length,
      0,
      'Destination must open at the top'
    );

  } finally {
    if (browser) await browser.close();
    if (server) await server.stop();
  }
});
