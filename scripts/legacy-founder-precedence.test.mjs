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



test('Individual identity takes precedence over stored administrator credentials', {
  timeout: 180000
}, async () => {
  const s = await startServer({ API_RATE_LIMIT_TEST: '50000' });
  let browser;

  try {
    const { en, conf } = await enrolled(s);
    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);

    const li = await login(s, totp(en.json.secret, Date.now() - 30000));
    assert.equal(li.status, 200);

    const founder = sessionOf(li);
    const identities = [
      ['founder', founder['x-platform-session']]
    ];

    for (const role of ['admin', 'billing', 'support', 'marketing', 'maintenance', 'custom']) {
      const email = role + '@oprun.example';
      const password = 'synthetic-staff-passphrase';

      const created = await s.call('POST', '/api/operator/staff', {
        headers: founder,
        body: {
          email, password, role,
          name: 'Test ' + role,
          grants: ['overview.read']
        }
      });

      assert.equal(created.status, 201);

      const signed = await fetch(s.base + '/api/operator/staff/login', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          email, password,
          code: totp(created.json.totp_secret)
        })
      });

      assert.equal(signed.status, 200);
      identities.push([role, sessionOf(signed)['x-platform-session']]);
    }

    browser = await chromium.launch({ headless: true });

    for (const [role, token] of identities) {
      for (const legacy of [false, true]) {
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

          await ctx.addInitScript(key => {
            sessionStorage.setItem('fp-admin-key', key);
          }, s.adminKey);

          const page = await ctx.newPage();
          const forbidden = [];
          const errors = [];

          page.on('pageerror', e => errors.push(e.message));

          await page.route('**/api/**', async route => {
            const req = route.request();
            const path = new URL(req.url()).pathname;

            if (
              req.headers()['x-admin-key'] ||
              path.startsWith('/api/admin/') ||
              !['GET', 'HEAD', 'OPTIONS'].includes(req.method()) ||
              (role !== 'founder' && path.startsWith('/api/operator/legacy/'))
            ) {
              forbidden.push(req.method() + ' ' + path);
              await route.abort();
              return;
            }

            await route.continue();
          });

          await page.goto(s.base + (legacy
            ? '/office/legacy.html?view=help'
            : '/office/console.html'));

          if (legacy && role === 'founder') {
            await page.locator('#help-view').waitFor({ state: 'visible' });
          } else {
            await page.waitForURL('**/office/console.html**');
            await page.locator('#console-role').waitFor({ state: 'visible' });

            await page.waitForFunction(() =>
              document.querySelector('#console-role')?.textContent.trim()
            );
          }

          assert.equal(await page.evaluate(() =>
            sessionStorage.getItem('fp-admin-key')
          ), null);

          const principal = await page.evaluate(async () => {
            const r = await fetch('/api/operator/me');
            return (await r.json()).user;
          });

          assert.equal(principal.role, role);
          assert.notEqual(principal.id, 'founder');

          assert.deepEqual(forbidden, []);
          assert.deepEqual(errors, []);

          console.log('PASS precedence', role, legacy ? 'legacy' : 'modern');
        } finally {
          await ctx.close();
        }
      }
    }
  } finally {
    await browser?.close();
    await s.stop();
  }
});
