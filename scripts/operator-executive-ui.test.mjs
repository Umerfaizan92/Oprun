import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567';
  let bits = '';
  for (const c of secret) {
    bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  }
  const key = Buffer.from(
    bits.match(/.{8}/g).map(b => parseInt(b, 2))
  );
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = crypto.createHmac('sha1', key).update(counter).digest();
  const o = h[h.length - 1] & 15;
  return String(
    (h.readUInt32BE(o) & 0x7fffffff) % 1000000
  ).padStart(6, '0');
}

test('AUD-02/03: Founder Executive Dashboard browser qualification', async () => {
  const s = await startServer({ API_RATE_LIMIT_TEST: '50000' });
  let db;
  let browser;

  try {
    db = new Database(s.dbPath);
    browser = await chromium.launch({ headless: true });

    const now = Date.now();
    const iso = ms => new Date(ms).toISOString();
    const DAY = 86400000;

    const key = { 'x-admin-key': s.adminKey };
    const email = 'executive-founder@example.test';
    const password = 'synthetic-founder-passphrase-26';

    const en = await s.call(
      'POST',
      '/api/operator/founder-identity/enrol',
      {
        headers: key,
        body: { email, name: 'Synthetic Founder', password }
      }
    );

    assert.ok(en.json.secret);

    await s.call(
      'POST',
      '/api/operator/founder-identity/confirm',
      {
        headers: key,
        body: { code: totp(en.json.secret) }
      }
    );

    const login = await fetch(
      s.base + '/api/operator/staff/login',
      {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email,
          password,
          code: totp(en.json.secret, Date.now() - 30000)
        })
      }
    );

    assert.equal(login.status, 200);

    const session = /sp_operator=([^;]+)/.exec(
      login.headers.get('set-cookie')
    )[1];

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

    const insertAlert = db.prepare(`
      INSERT INTO reliability_alerts
      (id,component,severity,title,detail,status,
       opened_at,last_seen_at)
      VALUES (?,?,?,?,?,?,?,?)
    `);

    for (const [severity, status] of [
      ['critical', 'open'],
      ['warning', 'acknowledged'],
      ['critical', 'resolved']
    ]) {
      insertAlert.run(
        crypto.randomUUID(),
        'synthetic-test',
        severity,
        'Synthetic alert',
        'Synthetic evidence only',
        status,
        iso(now),
        iso(now)
      );
    }

    for (const width of [320, 390, 820, 1440]) {
      for (const theme of ['light', 'dark']) {
        const ctx = await browser.newContext({
          viewport: { width, height: 900 },
          colorScheme: theme,
          reducedMotion: 'reduce'
        });

        try {
          await ctx.addCookies([{
            name: 'sp_operator',
            value: session,
            url: s.base
          }]);

          await ctx.addInitScript(value => {
            localStorage.setItem('foai-theme', value);
          }, theme);

          const page = await ctx.newPage();
          const errors = [];

          page.on('pageerror', e => errors.push(e.message));

          await page.goto(s.base + '/office/console.html');

          const dashboard = page.locator('[data-executive]');
          await dashboard.waitFor();

          const tile = label => dashboard.locator('.ex-tile')
            .filter({
              has: page.locator('.ex-label', { hasText: label })
            });

          const expired = tile('Expired trials');
          const upcoming = tile('Trials ending');
          const reliability = tile('Reliability alerts');

          assert.equal(
            await expired.locator('.ex-value').innerText(), '1'
          );
          assert.equal(
            await upcoming.locator('.ex-value').innerText(), '1'
          );
          assert.equal(
            await reliability.locator('.ex-value').innerText(), '2'
          );

          assert.match(
            await reliability.locator('.ex-sub').innerText(),
            /1 critical.*1 warning/
          );

          assert.ok(await expired.evaluate(
            e => e.classList.contains('ex-warning')
          ));

          assert.ok(await reliability.evaluate(
            e => e.classList.contains('ex-critical')
          ));

          for (const key of [
            'reliability-critical',
            'reliability-warning',
            'trials-expired'
          ]) {
            await dashboard.locator(
              `[data-attention="${key}"]`
            ).waitFor();
          }

          assert.equal(await page.evaluate(
            () => document.documentElement.scrollWidth > innerWidth + 1
          ), false, 'dashboard horizontal overflow');

          await page.waitForFunction(t => document.documentElement.dataset.theme === t, theme);
          assert.equal(await page.locator("html").getAttribute("data-theme"), theme);
          const axeSource = (await import("node:fs")).readFileSync(new URL("../node_modules/axe-core/axe.min.js", import.meta.url), "utf8");
          const contrast = await page.evaluate(async source => { if (!window.axe) (0, eval)(source); const r = await window.axe.run("[data-executive]", { runOnly: ["color-contrast"] }); return { violations: r.violations.map(v => ({ id: v.id, nodes: v.nodes.map(n => ({ target: n.target, summary: n.failureSummary })) })), incomplete: r.incomplete.reduce((n, v) => n + v.nodes.length, 0) }; }, axeSource);
          console.log("APPEARANCE", width, theme, JSON.stringify(contrast));
          await expired.click();
          await page.waitForURL('**/#f02/subscribers').catch(
            async () => page.waitForURL('**#f02/subscribers')
          );

          await page.locator('#console-content')
            .getByText('Expired synthetic trial', { exact: false })
            .first().waitFor();

          await page.goto(s.base + '/office/console.html');
          await dashboard.waitFor();

          await reliability.click();

          await page.locator(
            '#console-content .rl-banner'
          ).waitFor();

          assert.ok(page.url().endsWith('#f07/platform/reliability'));

          assert.deepEqual(errors, []);

          console.log(`PASS ${width}px ${theme}`);
        } finally {
          await ctx.close();
        }
      }
    }
  } finally {
    if (browser) await browser.close();
    if (db) db.close();
    await s.stop();
  }
});