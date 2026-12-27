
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


test('AUD-08: intentional section scrolling', {
  timeout: 300000
}, async () => {
  const browser = await chromium.launch({ headless: true });
  const results = [];
  const errors = [];

  try {
    for (const config of configurations) {
      const server = await startServer({ API_RATE_LIMIT_TEST: '50000' });
      let context;

      try {
        const owner = await seedOwner(server, {
          business: 'Synthetic Section Scroll Test'
        });

        context = await ownerContext(browser, server, owner, {
          viewport: {
            width: config.width,
            height: config.height
          },
          reducedMotion: config.motion,
          ...(config.width === 390
            ? { hasTouch: true, isMobile: true }
            : {})
        });

        const page = await context.newPage();
        page.setDefaultTimeout(15000);
        page.on('pageerror', error => errors.push(error.message));
          page.on('response', response => {
            if (response.status() === 429) {
              errors.push(`HTTP 429 ${new URL(response.url()).pathname}`);
            }
          });

        await page.goto(server.base + '/saas/workspace.html');
        await page.locator('#dashboard-view')
          .waitFor({ state: 'visible' });
        await settle(page);

        let selected = null;

        for (const item of routes) {
          await page.evaluate(path => {
            location.hash = path;
          }, item.path);

          await page.locator(`#${item.view}-view`)
            .waitFor({ state: 'visible' });
          await settle(page);

          selected = await page.evaluate(() => {
            const root = document.querySelector('.view:not([hidden])');
            if (!root) return null;

            for (const button of root.querySelectorAll('[data-section-link]')) {
              const panel = document.getElementById(button.dataset.sectionLink);
              if (!panel || !panel.getClientRects().length) continue;

              const top = panel.getBoundingClientRect().top;

              if (top > innerHeight + 100) {
                return {
                  id: panel.id,
                  label: button.textContent.trim(),
                  before: top
                };
              }
            }
            return null;
          });

          if (selected) break;
        }

        assert.ok(selected, 'A below-fold section must exist');

        const selector = `[data-section-link="${selected.id}"]`;

        if (config.width === 390) {
          const dockHandle = await page.waitForFunction(id => {
            const dock = document.getElementById('mobile-workspace-dock');
            for (const [i, source] of (dock?._sources || []).entries()) {
              const index = source.buttons.findIndex(
                button => button.dataset.sectionLink === id
              );
              if (index >= 0) {
                  const key = `section-${i}-${index}`;
                  const proxy = dock.querySelector(
                    `[data-dock-key="${key}"]`
                  );
                  const sourceButton = source.buttons[index];
                  if (proxy && proxy.getClientRects().length &&
                      sourceButton.isConnected &&
                      sourceButton.closest('.view:not([hidden])')) {
                    return key;
                  }
                }
            }
            return null;
          }, selected.id, { timeout: 15000 });

            const dockKey = await dockHandle.jsonValue();
            await dockHandle.dispose();

            assert.ok(dockKey, 'Mobile section proxy exists');
          await page.locator(`[data-dock-key="${dockKey}"]`).click();
        } else {
          await page.locator(selector).click();
        }

        await page.waitForFunction(id => {
          const panel = document.getElementById(id);
          if (!panel) return false;
          const rect = panel.getBoundingClientRect();
          return rect.top < innerHeight &&
            rect.bottom > 0 &&
            window.scrollY > 0;
        }, selected.id);

        const state = await page.evaluate(id => {
          const panel = document.getElementById(id);
          const button = document.querySelector(
            `[data-section-link="${id}"]`
          );
          return {
            top: panel.getBoundingClientRect().top,
            scroll: window.scrollY,
            focused: document.activeElement === panel,
            selected: button?.getAttribute('aria-current')
          };
        }, selected.id);

        assert.equal(state.selected, 'location');
        assert.equal(state.focused, true, 'Destination panel receives focus');
        assert.ok(state.scroll > 0, 'Intentional scrolling is preserved');

        const destination = routes.find(
          item => item.view !== 'dashboard' &&
            item.path !== new URL(page.url()).hash.slice(1).split('?')[0]
        );

        assert.ok(destination);

        const link = await prepareLink(
          page,
          destination,
          config.width
        );

        await link.click();
        await page.locator(`#${destination.view}-view`)
          .waitFor({ state: 'visible' });
        await settle(page);

        await page.waitForFunction(() => window.scrollY <= 2);

        results.push({
          width: config.width,
          motion: config.motion,
          section: selected.label,
          before: selected.before,
          after: state.top,
          sectionScroll: state.scroll,
          focused: state.focused,
          selected: state.selected,
          routeReset: await page.evaluate(() => window.scrollY)
        });

        console.log('AUD08 SECTION', JSON.stringify(results.at(-1)));

      } finally {
        if (context) await context.close();
        await server.stop();
      }
    }

    assert.equal(results.length, 4);
    assert.deepEqual(errors, []);
    console.log('AUD08 SECTION SUMMARY', JSON.stringify(results));

  } finally {
    await browser.close();
  }
});
