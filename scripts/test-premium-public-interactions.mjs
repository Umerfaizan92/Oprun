import fs from 'node:fs';
import path from 'node:path';
import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const out = process.env.OPRUN_EVIDENCE;
assert.ok(out);

const server = await startServer({
  JOBS_DISABLED: '1',
  PLATFORM_RECEIPT_DISPATCH: '0'
});

let browser;
const results = [];

async function check(name, fn) {
  await fn();
  results.push({ name, result: 'PASS' });
  console.log('PASS:', name);
}

try {
  browser = await chromium.launch({ headless: true });

  for (const [device, width, height] of [
    ['desktop', 1440, 900],
    ['mobile', 390, 844]
  ]) {
    const ctx = await browser.newContext({
      viewport: { width, height },
      reducedMotion: 'reduce',
      serviceWorkers: 'block',
      isMobile: device === 'mobile',
      hasTouch: device === 'mobile'
    });

    try {
      const page = await ctx.newPage();
      const errors = [];
      let requests = 0;
      let release;
      let started;

      const responseGate = new Promise(r => {
        release = r;
      });

      const requestStarted = new Promise(r => {
        started = r;
      });

      page.on('pageerror', e => errors.push(e.message));

      await page.route('**/api/product-guide/answer', async route => {
        requests++;
        started();

        await responseGate;

        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            ok: true,
            text: 'Supported approval workflows wait for authorised review.',
            language: 'en',
            source: 'local-test-fixture'
          })
        });
      });

      await page.goto(server.base + '/', {
        waitUntil: 'domcontentloaded'
      });

      const input = page.locator('#ai-q');
      const submit = page.locator(
        '[data-ai-form] button[type="submit"]'
      );

      await check(device + ': AI busy-state protection', async () => {
        await input.fill('How do approvals work?');
        await submit.click();

        await requestStarted;

        assert.equal(await submit.isDisabled(), true);

        assert.equal(
          await page.locator('[data-ai-demo]')
            .getAttribute('aria-busy'),
          'true'
        );

        for (const b of await page.locator(
          '[data-ai-prompts] button'
        ).all()) {
          assert.equal(await b.isDisabled(), true);
        }

        await input.fill('My next question');

        await page.locator('[data-ai-form]').evaluate(form => {
          form.dispatchEvent(new Event('submit', {
            bubbles: true,
            cancelable: true
          }));
        });

        assert.equal(await input.inputValue(), 'My next question');
        assert.equal(requests, 1);

        release();

        await page.waitForFunction(() =>
          document.querySelector('[data-ai-state]')
            ?.textContent === 'Ready'
        );

        assert.equal(await submit.isEnabled(), true);
        assert.equal(await input.inputValue(), 'My next question');

        await page.screenshot({
          path: path.join(out, device + '-ai-guide.png')
        });
      });

      for (const key of ['missed', 'quote', 'finished']) {
        await check(device + ': approval gate ' + key, async () => {
          await page.locator(
            `[data-flow-tab="${key}"]`
          ).click();

          const panel = page.locator(
            `[data-flow-panel="${key}"]`
          );

          const approve = panel.locator('[data-flow-approve]');

          await page.waitForFunction(k => {
            const p = document.querySelector(
              `[data-flow-panel="${k}"]`
            );

            return p && !p.hidden &&
              !p.querySelector('[data-flow-approve]').disabled;
          }, key);

          assert.equal(
            await panel.locator('[data-waiting]').count(), 1
          );

          assert.equal(
            await panel.locator(
              '[data-kind="done"][data-on]'
            ).count(), 0
          );

          await approve.click();

          assert.equal(await approve.isDisabled(), true);

          assert.equal(
            await panel.locator('[data-waiting]').count(), 0
          );

          assert.equal(
            await panel.locator(
              '[data-kind="done"]:not([data-on])'
            ).count(), 0
          );

          await page.screenshot({
            path: path.join(out, `${device}-approval-${key}.png`)
          });

          await panel.locator('[data-flow-reset]').click();

          await page.waitForFunction(k => {
            const p = document.querySelector(
              `[data-flow-panel="${k}"]`
            );

            return !p.querySelector('[data-flow-approve]').disabled;
          }, key);

          assert.equal(
            await panel.locator(
              '[data-kind="done"][data-on]'
            ).count(), 0
          );
        });
      }

      await check(device + ': keyboard navigation', async () => {
        const first = page.locator('#flow-tab-missed');

        await first.click();
        await first.press('End');

        assert.equal(
          await page.locator('#flow-tab-finished')
            .getAttribute('aria-selected'), 'true'
        );

        await page.keyboard.press('Home');

        assert.equal(
          await first.getAttribute('aria-selected'), 'true'
        );

        await page.keyboard.press('ArrowRight');

        assert.equal(
          await page.locator('#flow-tab-quote')
            .getAttribute('aria-selected'), 'true'
        );

        assert.equal(
          await page.locator('[data-flow-tab][tabindex="0"]')
            .count(), 1
        );

        assert.equal(
          await page.locator('[data-flow-panel]:not([hidden])')
            .count(), 1
        );
      });

      await check(device + ': reduced-motion story', async () => {
        const story = page.locator('[data-story]');

        await story.scrollIntoViewIfNeeded();

        await story.evaluate(el => {
          el.dispatchEvent(new CustomEvent('sp:step', {
            detail: { step: 'call', index: 0 }
          }));
        });

        assert.equal(
          await story.locator('[data-feed]:not([data-state="shown"])')
            .count(), 0
        );
      });

      await check(device + ': browser integrity', async () => {
        assert.deepEqual(errors, []);

        assert.equal(await page.evaluate(() =>
          Math.max(
            0,
            document.documentElement.scrollWidth - innerWidth
          )
        ), 0);
      });

    } finally {
      await ctx.close();
    }
  }

  await check('IntersectionObserver unavailable: approval fallback', async () => {
    const ctx = await browser.newContext({
      reducedMotion: 'reduce',
      serviceWorkers: 'block'
    });

    try {
      await ctx.addInitScript(() => {
        delete window.IntersectionObserver;
      });

      const page = await ctx.newPage();

      await page.goto(server.base + '/', {
        waitUntil: 'domcontentloaded'
      });

      await page.waitForFunction(() =>
        !document.querySelector(
          '#flow-panel-missed [data-flow-approve]'
        ).disabled
      );

      await page.locator(
        '#flow-panel-missed [data-flow-approve]'
      ).click();

      assert.equal(
        await page.locator(
          '#flow-panel-missed [data-kind="done"][data-on]'
        ).count(), 1
      );

    } finally {
      await ctx.close();
    }
  });

  await check('Normal-motion hidden approval timer cancellation', async () => {
    const ctx = await browser.newContext({
      reducedMotion: 'no-preference',
      viewport: { width: 1440, height: 900 },
      serviceWorkers: 'block'
    });

    try {
      const page = await ctx.newPage();

      await page.goto(server.base + '/?static3d=1', {
        waitUntil: 'domcontentloaded'
      });

      await page.locator('#flow-tab-quote').click();
      await page.locator('#flow-tab-finished').click();

      await page.waitForTimeout(2600);

      assert.equal(
        await page.locator(
          '#flow-panel-quote [data-flow-approve]'
        ).isDisabled(), true
      );

      assert.equal(
        await page.locator(
          '#flow-panel-finished [data-flow-approve]'
        ).isEnabled(), true
      );

    } finally {
      await ctx.close();
    }
  });

  fs.writeFileSync(
    path.join(out, 'interaction-results.json'),
    JSON.stringify(results, null, 2)
  );

  console.log('INTERACTION CHECKS PASSED:', results.length);

} finally {
  if (browser) await browser.close();
  await server.stop();
}
