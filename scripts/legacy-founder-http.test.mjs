// CENTRAL-263/264: individual Founder authentication, recovery and the safe retirement of shared-key human sign-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { startServer } from './test-server.mjs';
import { seedOwner } from "./visual/session.mjs";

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


test('Legacy endpoints require an individual Founder session', async () => {
  const s = await startServer();
  try {
    const { key, en, conf } = await enrolled(s);
    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);

    const li = await login(s, totp(en.json.secret, Date.now() - 30000));
    assert.equal(li.status, 200);

    const ses = sessionOf(li);
    const cookie = { cookie: 'sp_operator=' + ses['x-platform-session'] };

    const owner = await seedOwner(s);
    const paths = [
      `subscribers/${owner.org}/profile`,
      `subscribers/${owner.org}/followups`,
      'subscribers',
      'subscription-plans',
      'addons',
      'attention',
      'invoices',
      'platform-pay',
      'channel-connections',
      'integration-readiness',
      'search-visibility',
      'ai-quality/runs'
    ];

    for (const path of paths) {
      const url = '/api/operator/legacy/' + path;

      assert.equal((await s.call('GET', url)).status, 401, path + ': anonymous');
      assert.equal((await s.call('GET', url, { headers: key })).status, 403, path + ': shared key');
      assert.equal((await s.call('GET', url, { headers: cookie })).status, 200, path + ': Founder cookie');
      assert.equal((await s.call('GET', url, { headers: ses })).status, 200, path + ': Founder header');

      console.log('PASS:', path, 'all four authorization cases');
    }

    for (const headers of [cookie, ses]) {
      const denied = await s.call("POST", "/api/operator/legacy/followups/test-id/send", { headers, body: { confirm_again: true } });
      assert.equal(denied.status, 404);
      assert.equal(denied.json.error, "Legacy operation unavailable.");
    }
    console.log("PASS: direct follow-up sending refused for both Founder credential types");

    for (const headers of [cookie, ses]) {
      for (const [method, path] of [["POST","subscribers/test-id/plan"],["POST","subscribers/test-id/payment"],["POST","addons/test-id/activate"],["POST","addons/test-id/decline"],["POST","addons/test-id/cancel"],["POST","reminders"],["POST","reminders/test-id/done"],["POST","invoices/prepare"],["POST","invoices/test-id/adjust"],["POST","invoices/test-id/approve"],["POST","invoices/test-id/paid"],["POST","invoices/test-id/void"],["PUT","platform-pay/stripe"],["PUT","platform-pay-order"],["POST","platform-pay/stripe/test"],["POST","ai-quality/check"],["POST","search-visibility/indexnow"]]) {
        const denied = await s.call(method, "/api/operator/legacy/" + path, { headers, body: {} });
        assert.equal(denied.status, 404, method + " " + path);
        assert.equal(denied.json.error, "Legacy operation unavailable.", path);
        console.log("PASS: restricted operation", method, path);
      }
    }

    const logout = await s.call('POST', '/api/operator/logout', { headers: ses });
    assert.equal(logout.status, 200);

    for (const path of paths) {
      assert.equal((await s.call('GET', '/api/operator/legacy/' + path, { headers: cookie })).status, 401);
    }

    console.log('PASS: revoked session refused across all twelve endpoints');
  } finally {
    await s.stop();
  }
});
