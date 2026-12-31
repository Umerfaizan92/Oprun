// CENTRAL-263/264: individual Founder authentication, recovery and the safe retirement of shared-key human sign-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = '';
  for (const c of secret) bits += alphabet.indexOf(c).toString(2).padStart(5, '0');
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)));
  const counter = Buffer.alloc(8); counter.writeBigUInt64BE(BigInt(Math.floor(at / 30000)));
  const h = crypto.createHmac('sha1', key).update(counter).digest(), o = h[h.length - 1] & 15;
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0');
}

// A code from a time step the server still accepts (current ±1) that this test has not used yet.
function unusedCode(secret, used) {
  const now = Math.floor(Date.now() / 30000);
  for (const step of [now, now + 1, now - 1]) if (!used.has(step)) { used.add(step); return totp(secret, step * 30000 + 1000); }
  throw new Error('no unused step');
}
async function enrolled(s, clock) {
  const key = { 'x-admin-key': s.adminKey };
  const en = await s.call('POST', '/api/operator/founder-identity/enrol', { headers: key, body: { email: 'founder@oprun.example', name: 'Faizan Sabir', password: 'a-long-founder-passphrase' } });
  const conf = await s.call('POST', '/api/operator/founder-identity/confirm', { headers: key, body: { code: totp(en.json.secret, clock) } });
  return { key, en, conf };
}
const login = (s, code) => fetch(s.base + '/api/operator/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'founder@oprun.example', password: 'a-long-founder-passphrase', code }) });
const sessionOf = (r) => ({ 'x-platform-session': /sp_operator=([^;]+)/.exec(r.headers.get('set-cookie'))[1] });



test('Individual Founder: modern-to-legacy navigation', {
  timeout: 300000
}, async () => {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'founder-nav-clock-'));
  const clockFile = path.join(temp, 'clock');
  const clock = Math.floor(Date.now() / 30000) * 30000 + 1000;
  fs.writeFileSync(clockFile, String(clock));
  let s;
  let browser;

  try {
    s = await startServer({
      API_RATE_LIMIT_TEST: '50000',
      OPRUN_TEST_CLOCK_FILE: clockFile
    });
    const { en, conf } = await enrolled(s, clock);
    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);

    const li = await login(s, totp(en.json.secret, clock - 30000));
    assert.equal(li.status, 200);
    const token = sessionOf(li)['x-platform-session'];

    browser = await chromium.launch({ headless: true });

    const routes = [
      ['f03/legacy:subpay', 'subpay'],
      ['f03/legacy:subscribers', 'subscribers'],
      ['f06/legacy:searchvisibility', 'searchvisibility'],
      ['f07/legacy:connections', 'connections'],
      ['f01/legacy:aiquality', 'aiquality'],
      ['f09/legacy:help', 'help']
    ];

    for (const width of [390, 1440]) {
      const ctx = await browser.newContext({
        viewport: { width, height: 900 },
        reducedMotion: 'reduce'
      });

      try {
        await ctx.addCookies([{
          name: 'sp_operator',
          value: token,
          domain: new URL(s.base).hostname,
          path: '/api/operator',
          httpOnly: true,
          sameSite: 'Strict'
        }]);

        const page = await ctx.newPage();
        const errors = [];
        const forbidden = [];

        page.on('pageerror', e => errors.push(e.message));

        await page.route('**/api/**', async route => {
          const req = route.request();
          if (
            !['GET', 'HEAD', 'OPTIONS'].includes(req.method()) ||
            new URL(req.url()).pathname.startsWith('/api/admin/') ||
            req.headers()['x-admin-key']
          ) {
            forbidden.push(req.method() + ' ' + req.url());
            await route.abort();
            return;
          }
          await route.continue();
        });

        for (const [modern, legacy] of routes) {
          await page.goto(s.base + '/office/console.html#' + modern);

          const link = page.locator(
            '#console-content a[href="/office/legacy.html?view=' + legacy + '"]'
          );

          await link.waitFor({ state: 'visible' });
          await link.click();

          await page.waitForURL('**/office/legacy.html?view=' + legacy);

          await page.locator('#' + legacy + '-view').waitFor({
            state: 'visible'
          });

          assert.equal(await page.evaluate(() =>
            sessionStorage.getItem('fp-admin-key')
          ), null);

          assert.equal(await page.evaluate(() =>
            document.documentElement.scrollWidth > innerWidth + 1
          ), false);

          console.log('PASS navigation', legacy, width);
        }

        assert.deepEqual(errors, []);
        assert.deepEqual(forbidden, []);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser?.close();
    try {
      await s?.stop();
    } finally {
      fs.rmSync(temp, { recursive: true, force: true });
    }
  }
});
