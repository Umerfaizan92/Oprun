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


import { seedOwner } from './visual/session.mjs';

test('Founder follow-up draft lifecycle', { timeout: 180000 }, async () => {
  const s = await startServer({ API_RATE_LIMIT_TEST: '50000' });
  let browser;
  try {
    const { en, conf } = await enrolled(s);
    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);
    const li = await login(s, totp(en.json.secret, Date.now() - 30000));
    assert.equal(li.status, 200);
    const token = sessionOf(li)['x-platform-session'];
    browser = await chromium.launch({ headless: true });

    for (const width of [390, 1440]) {
      const owner = await seedOwner(s, {
        business: `Synthetic Followup ${width}`,
        email: `followup${width}@example.test`
      });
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
          const path = new URL(req.url()).pathname;
          const read = ['GET', 'HEAD', 'OPTIONS'].includes(req.method());
          const permitted =
            (req.method() === 'POST' &&
              path === `/api/operator/legacy/subscribers/${owner.org}/followups`) ||
            (req.method() === 'PATCH' &&
              /^\/api\/operator\/legacy\/followups\/[^/]+$/.test(path)) ||
            (req.method() === 'POST' &&
              /^\/api\/operator\/legacy\/followups\/[^/]+\/discard$/.test(path));
          if (path.startsWith('/api/admin/') ||
              req.headers()['x-admin-key'] ||
              (!read && !permitted)) {
            forbidden.push(`${req.method()} ${path}`);
            return route.abort();
          }
          await route.continue();
        });

        const open = async () => {
          await page.goto(`${s.base}/office/legacy.html?view=subscribers`);
          await page.locator(`[data-row="${owner.org}"] td`).first().click();
          await page.locator(`[data-manage="${owner.org}"] [data-open-profile]`).click();
          await page.locator('#fu-box').waitFor({ state: 'visible' });
        };

        await open();
        await page.locator('.fu-draft[data-topic=""]').click();
        const card = page.locator('.fu-card').first();
        await card.waitFor({state:"visible"});
        assert.match(await card.locator("small").innerText(), /Draft from a template/);
        assert.match(await page.locator("#fu-box .muted").innerText(), /External AI generation and email sending are temporarily unavailable/);
        await card.waitFor({ state: 'visible' });
        assert.equal(await card.locator('.fu-send').isDisabled(), true);

        const subject = `Verified draft ${width}`;
        const body = `Synthetic follow-up persistence test at ${width} pixels.`;
        await card.locator('input').fill(subject);
        await card.locator('textarea').fill(body);

        const [saved] = await Promise.all([
          page.waitForResponse(r => r.request().method() === 'PATCH' &&
            new URL(r.url()).pathname.startsWith('/api/operator/legacy/followups/')),
          card.locator('.fu-save').click()
        ]);
        assert.equal(saved.status(), 200);

        await open();
        await card.waitFor({ state: 'visible' });
        assert.equal(await card.locator('input').inputValue(), subject);
        assert.equal(await card.locator('textarea').inputValue(), body);
        assert.equal(await card.locator('.fu-send').isDisabled(), true);

        const [discarded] = await Promise.all([
          page.waitForResponse(r => r.request().method() === 'POST' &&
            new URL(r.url()).pathname.endsWith('/discard')),
          card.locator('.fu-discard').click()
        ]);
        assert.equal(discarded.status(), 200);
        await card.waitFor({ state: 'detached' });

        const list = await s.call('GET',
          `/api/operator/legacy/subscribers/${owner.org}/followups`,
          { headers: { 'x-platform-session': token } });
        assert.equal(list.status, 200);
        assert.equal(list.json.followups.some(f =>
          f.subject === subject && f.status === 'draft'), false);

        assert.deepEqual(forbidden, []);
        assert.deepEqual(errors, []);
        console.log(`PASS ${width}px: create, edit, save, reload, persistence, send restriction and discard`);
      } finally {
        await ctx.close();
      }
    }
  } finally {
    await browser?.close();
    await s.stop();
  }
});
