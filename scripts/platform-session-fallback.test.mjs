import Database from 'better-sqlite3';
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




test('Invalid individual sessions cannot fall back to stored administrator credentials', {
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

    const ses = sessionOf(li);
    const token = ses['x-platform-session'];

    const second = await login(s, totp(en.json.secret, Date.now() + 30000));
    assert.equal(second.status, 200);
    const revoked = sessionOf(second);

    assert.equal((await s.call('POST', '/api/operator/logout', {
      headers: revoked, body: {}
    })).status, 200);

    const db = new Database(s.dbPath);
    try {
      const result = db.prepare('UPDATE platform_sessions SET expires_at=? WHERE token_hash=?').run(
        '2000-01-01T00:00:00.000Z',
        crypto.createHash('sha256').update(token).digest('hex')
      );
      assert.equal(result.changes, 1);
    } finally { db.close(); }


    browser = await chromium.launch({ headless: true });

    for (const [label, value] of [
      ['invalid', 'invalid-token'],
      ['revoked', revoked['x-platform-session']],
      ['expired', token]
    ]) {
      for (const width of [390, 1440]) {
        for (const legacy of [false, true]) {
          const ctx = await browser.newContext({
            viewport: { width, height: 900 }
          });

          try {
            await ctx.addCookies([{
              name: 'sp_operator',
              value,
              domain: new URL(s.base).hostname,
              path: '/api/operator',
              httpOnly: true,
              sameSite: 'Strict'
            }]);

            await ctx.addInitScript(key => {
              if (location.pathname.startsWith('/office/')) {
                sessionStorage.setItem('fp-admin-key', key);
              }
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
                path.startsWith('/api/operator/legacy/') ||
                !['GET', 'HEAD', 'OPTIONS'].includes(req.method())
              ) {
                forbidden.push(req.method() + ' ' + path);
                await route.abort();
                return;
              }

              await route.continue();
            });

            await page.goto(s.base + (legacy
              ? '/office/legacy.html?view=subscribers'
              : '/office/console.html'));

            await page.waitForURL('**/saas/operator-sign-in.html**');

            assert.equal(await page.evaluate(() =>
              sessionStorage.getItem('fp-admin-key')
            ), null);

            assert.deepEqual(forbidden, []);
            assert.deepEqual(errors, []);

            console.log('PASS fallback refusal', label, width,
              legacy ? 'legacy' : 'modern');
          } finally {
            await ctx.close();
          }
        }
      }
    }
  } finally {
    await browser?.close();
    await s.stop();
  }
});
