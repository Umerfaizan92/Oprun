// CENTRAL-271: a business account's authenticator code is accepted once per purpose. The release gate's 5p sequence
// (verify, refused disable with a wrong password, then disable with the same live code) keeps working unchanged.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { startServer } from './test-server.mjs';

const b32 = (s) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const ch of s.toUpperCase()) bits += A.indexOf(ch).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))); };
const totp = (secret, at = Date.now()) => { const h = createHmac('sha1', b32(secret)).update(Buffer.from(BigInt(Math.floor(at / 30000)).toString(16).padStart(16, '0'), 'hex')).digest(), o = h[19] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0'); };

test('business authenticator codes cannot be replayed', async () => {
  const s = await startServer({ SAAS_VERIFICATION_TEST_MODE: '1' });
  try {
    const { call, base } = s, password = 'Replay-check-2026!';
    const start = await call('POST', '/api/saas/registration/start', { body: { business_name: 'Replay Check Pty Ltd', identifier_type: 'ABN', business_identifier: '33051775556', state: 'WA', postcode: '6000', full_name: 'Sam Owner', email: 'replay.owner@example.com', phone: '0411222667', password, confirm_password: password, plan_id: 'starter', accept_terms: true, terms_version: '2026-09' } });
    assert.ok([200, 202].includes(start.status), start.text);
    const codes = start.json.delivery?.test_codes || {};
    assert.ok((await call('POST', '/api/saas/registration/verify', { body: { pending_id: start.json.pending_id, email_code: codes.email, sms_code: codes.sms } })).status < 300);
    const login = (extra = {}) => fetch(base + '/api/saas/login', { method: 'POST', headers: { origin: base, 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify({ email: 'replay.owner@example.com', password, ...extra }) });
    const r = await login(); assert.equal(r.status, 200);
    const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    const setup = await call('POST', '/api/saas/mfa/setup', { cookie: c }); assert.equal(setup.status, 200, setup.text);
    const x = totp(setup.json.secret);
    assert.equal((await call('POST', '/api/saas/mfa/verify', { cookie: c, body: { code: x } })).status, 200);
    assert.equal((await call('POST', '/api/saas/mfa/verify', { cookie: c, body: { code: x } })).status, 400, 'the same code cannot confirm twice');
    assert.equal((await login({ mfa_code: x })).status, 200, 'sign-in accepts the live code once');
    assert.notEqual((await login({ mfa_code: x })).status, 200, 'a replayed sign-in code is refused');
    assert.equal((await call('POST', '/api/saas/mfa/disable', { cookie: c, body: { password: 'wrong-password-123', code: x } })).status, 401);
    assert.equal((await call('POST', '/api/saas/mfa/disable', { cookie: c, body: { password, code: x } })).status, 200, 'release gate 5p sequence still passes');
  } finally { await s.stop(); }
});
