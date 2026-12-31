// CENTRAL-263/264: individual Founder authentication, recovery and the safe retirement of shared-key human sign-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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
async function enrolled(s) {
  const key = { 'x-admin-key': s.adminKey };
  const en = await s.call('POST', '/api/operator/founder-identity/enrol', { headers: key, body: { email: 'founder@oprun.example', name: 'Faizan Sabir', password: 'a-long-founder-passphrase' } });
  const conf = await s.call('POST', '/api/operator/founder-identity/confirm', { headers: key, body: { code: totp(en.json.secret) } });
  return { key, en, conf };
}
const login = (s, code) => fetch(s.base + '/api/operator/staff/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ email: 'founder@oprun.example', password: 'a-long-founder-passphrase', code }) });
const sessionOf = (r) => ({ 'x-platform-session': /sp_operator=([^;]+)/.exec(r.headers.get('set-cookie'))[1] });



test('Individual Founder: secure browser logout', {
  timeout: 180000
}, async () => {
  const s = await startServer();
  let browser;

  try {
    const { en, conf } = await enrolled(s);
    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);

    browser = await chromium.launch({ headless: true });

    const cases = [
      ['/office/console.html', '#console-logout', -30000],
      ['/office/legacy.html?view=help', '#logout', 30000]
    ];

    for (const [path, selector, offset] of cases) {
      const li = await login(s, totp(en.json.secret, Date.now() + offset));
      assert.equal(li.status, 200);

      const token = sessionOf(li)['x-platform-session'];
      const ctx = await browser.newContext({
        viewport: { width: 1440, height: 900 }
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
        await page.goto(s.base + path);

        const logout = page.locator(selector);
        await logout.waitFor({ state: 'visible' });

        const endpoint = '**/api/operator/logout';

        await page.route(endpoint, route => route.fulfill({
          status: 503,
          contentType: 'application/json',
          body: JSON.stringify({ error: 'Synthetic logout failure' })
        }));

        const failed = page.waitForResponse(r =>
          new URL(r.url()).pathname === '/api/operator/logout'
        );

        await logout.click();
        assert.equal((await failed).status(), 503);
        await page.getByText('Sign-out failed. Please try again.', {
          exact: true
        }).first().waitFor({ state: 'visible' });

        assert.ok(page.url().includes(path));

        const headers = { 'x-platform-session': token };
        assert.equal((await s.call('GET', '/api/operator/me', {
          headers
        })).status, 200);

        await page.unroute(endpoint);

        const success = page.waitForResponse(r =>
          new URL(r.url()).pathname === '/api/operator/logout'
        );

        await logout.click();
        assert.equal((await success).status(), 200);
        await page.waitForURL('**/saas/operator-sign-in.html');

        assert.equal((await s.call('GET', '/api/operator/me', {
          headers
        })).status, 401);

        assert.equal((await s.call('GET', '/api/operator/legacy/subscribers', {
          headers
        })).status, 401);

        assert.equal((await ctx.cookies()).some(c =>
          c.name === 'sp_operator'
        ), false);

        console.log('PASS logout failure, retry and revocation', path);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser?.close();
    await s.stop();
  }
});
