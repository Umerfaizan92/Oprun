import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

test('AUD-03: billing attention browser qualification', async () => {
  const s = await startServer({
    API_RATE_LIMIT_TEST: '50000'
  });

  let db;
  let browser;
  const results = [];

  try {
    db = new Database(s.dbPath);
    browser = await chromium.launch({ headless: true });

    const now = Date.now();
    const DAY = 86400000;
    const iso = ms => new Date(ms).toISOString();

    for (const [name, expiry] of [
      ['Expired synthetic trial', now - DAY],
      ['Upcoming synthetic trial', now + DAY]
    ]) {
      const id = crypto.randomUUID();

      db.prepare(`
        INSERT INTO organisations
        (id,name,slug,created_at,updated_at)
        VALUES (?,?,?,?,?)
      `).run(id, name, id, iso(now), iso(now));

      db.prepare(`
        INSERT INTO organisation_subscriptions
        (organisation_id,plan_id,status,payment_status,
         trial_ends_at,created_at,updated_at)
        VALUES (?,?,?,?,?,?,?)
      `).run(
        id, 'starter', 'trialing', 'unpaid',
        iso(expiry), iso(now), iso(now)
      );
    }

    const subscriptions = () => db.prepare(`
      SELECT * FROM organisation_subscriptions
      ORDER BY organisation_id
    `).all();

    const before = subscriptions();

    for (const route of [
      '/office/legacy.html'
    ]) {
      for (const width of [320, 390, 820, 1440]) {
        for (const theme of ['light', 'dark']) {
          const ctx = await browser.newContext({
            viewport: { width, height: 900 },
            colorScheme: theme,
            reducedMotion: 'reduce'
          });

          const label = `${route} ${width}px ${theme}`;

          try {
            await ctx.addInitScript(({ key, theme }) => {
              sessionStorage.setItem('fp-admin-key', key);
              localStorage.setItem('foai-theme', theme);
            }, { key: s.adminKey, theme });

            const page = await ctx.newPage();
            page.on("response", r => { if (r.status() >= 400 || r.url().includes("/api/admin/")) console.log("HTTP", r.status(), r.url()); });
            page.on("pageerror", e => console.log("PAGE ERROR", e.message));
            page.on("framenavigated", f => { if (f === page.mainFrame()) console.log("NAVIGATION", f.url()); });
            const errors = [];

            page.on('pageerror', e => errors.push(e.message));

            await page.goto(
              s.base + route + '?view=subscribers'
            );

            const panel = page.locator('#attention-panel');

            await panel.waitFor({
              state: 'visible',
              timeout: 15000
            });

            const expired = panel.locator('li.att-info')
              .filter({ hasText: 'Expired synthetic trial' });

            const upcoming = panel.locator('li.att-action')
              .filter({ hasText: 'Upcoming synthetic trial' });

            assert.equal(await expired.count(), 1);
            assert.equal(await upcoming.count(), 1);

            assert.match(
              await expired.innerText(),
              /trial has expired but remains recorded as trialing/
            );

            assert.match(
              await upcoming.innerText(),
              /trial ends/
            );

            assert.match(
              await panel.innerText(),
              /daily summary of action items/
            );

            const layout = await page.evaluate(() => ({
              viewport: innerWidth,
              documentWidth: document.documentElement.scrollWidth,
              theme: document.documentElement.getAttribute('data-theme'),
              elements: [...document.querySelectorAll('body *')]
                .filter(el => {
                  const r = el.getBoundingClientRect();
                  return r.width > 0 && r.height > 0 &&
                    r.right > innerWidth + 1;
                })
                .map(el => {
                  const r = el.getBoundingClientRect();
                  const c = getComputedStyle(el);
                  return {
                    tag: el.tagName,
                    id: el.id,
                    class: el.getAttribute('class'),
                    width: Math.round(r.width),
                    right: Math.round(r.right),
                    minWidth: c.minWidth,
                    grid: c.gridTemplateColumns,
                    overflowX: c.overflowX,
                    whiteSpace: c.whiteSpace
                  };
                })
                .sort((a, b) => b.right - a.right)
                .slice(0, 20)
            }));

            if (layout.documentWidth > layout.viewport + 1) {
              console.log('OVERFLOW', JSON.stringify(layout));
            }

            assert.equal(await page.evaluate(
              () => document.documentElement.scrollWidth >
                innerWidth + 1
            ), false, 'page horizontal overflow');

            await expired.getByRole('button', {
              name: 'Open',
              exact: true
            }).click();

            const profile = page.locator('#profile-panel');

            await profile.waitFor({
              state: 'visible',
              timeout: 15000
            });

            assert.equal(
              await profile.locator('h2').innerText(),
              'Expired synthetic trial'
            );

            await profile.locator('#profile-close').click();
            assert.equal(await profile.count(), 0);

            assert.deepEqual(errors, []);
            assert.deepEqual(subscriptions(), before);

            results.push({ label, passed: true });
            console.log(`PASS ${label}`);
          } catch (e) {
            results.push({
              label,
              passed: false,
              error: e.message
            });

            console.log(`FAIL ${label}: ${e.message}`);
          } finally {
            await ctx.close();
          }
        }
      }
    }

    const failed = results.filter(r => !r.passed);

    console.log(JSON.stringify({
      configurations: results.length,
      passed: results.length - failed.length,
      failed: failed.length,
      failures: failed
    }, null, 2));

    assert.equal(results.length, 8);
    assert.deepEqual(failed, []);
  } finally {
    if (browser) await browser.close();
    if (db) db.close();
    await s.stop();
  }
});