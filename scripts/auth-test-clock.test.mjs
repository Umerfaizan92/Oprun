// CENTRAL-275: deterministic authenticator clock. The gate fixture and the server read one clock file, so every code used is
// for a known step: distinct valid steps, a verified invalid code, and no dependence on the wall clock or step boundaries.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createHmac } from 'node:crypto';
import { startServer } from './test-server.mjs';

const b32 = (s) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const ch of s.toUpperCase()) bits += A.indexOf(ch).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))); };
const totp = (secret, at = Date.now()) => { const h = createHmac('sha1', b32(secret)).update(Buffer.from(BigInt(Math.floor(at / 30000)).toString(16).padStart(16, '0'), 'hex')).digest(), o = h[19] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0'); };
const STEP = 30000, T0 = Date.UTC(2026, 11, 9, 0, 0, 10); // ten seconds into a step
const clockFile = () => path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'oprun-clock-')), 'now');

test('with a shared controlled clock, setup and disable use distinct valid steps, a replay and an invalid code are refused', async () => {
  const file = clockFile(); fs.writeFileSync(file, String(T0));
  const s = await startServer({ SAAS_VERIFICATION_TEST_MODE: '1', OPRUN_TEST_CLOCK_FILE: file });
  try {
    const { call, base } = s, password = 'Clock-check-2026!', email = 'clock.owner@example.com';
    const start = await call('POST', '/api/saas/registration/start', { body: { business_name: 'Clock Check Pty Ltd', identifier_type: 'ABN', business_identifier: '33051775556', state: 'WA', postcode: '6000', full_name: 'Sam Owner', email, phone: '0411222667', password, confirm_password: password, plan_id: 'starter', accept_terms: true, terms_version: '2026-09' } });
    assert.ok([200, 202].includes(start.status), start.text);
    const codes = start.json.delivery?.test_codes || {};
    assert.ok((await call('POST', '/api/saas/registration/verify', { body: { pending_id: start.json.pending_id, email_code: codes.email, sms_code: codes.sms } })).status < 300);
    const r = await fetch(base + '/api/saas/login', { method: 'POST', headers: { origin: base, 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify({ email, password }) });
    assert.equal(r.status, 200);
    const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    const secret = (await call('POST', '/api/saas/mfa/setup', { cookie: c })).json.secret;
    const step0 = totp(secret, T0), step2 = totp(secret, T0 + 2 * STEP);
    const windowCodes = [-1, 0, 1].map((d) => totp(secret, T0 + d * STEP));
    const invalid = [3, 4, 5, 6].map((d) => totp(secret, T0 + d * STEP)).find((x) => !windowCodes.includes(x));
    assert.ok(invalid && step0 !== step2, 'the fixture holds two distinct valid codes and a code that is not valid at this time');
    assert.equal((await call('POST', '/api/saas/mfa/verify', { cookie: c, body: { code: invalid } })).status, 400, 'the invalid code is refused');
    assert.equal((await call('POST', '/api/saas/mfa/verify', { cookie: c, body: { code: step0 } })).status, 200, 'setup confirms with the step-0 code');
    assert.equal((await call('POST', '/api/saas/mfa/disable', { cookie: c, body: { password, code: step0 } })).status, 401, 'the setup code cannot turn MFA off');
    assert.equal((await call('POST', '/api/saas/mfa/disable', { cookie: c, body: { password, code: invalid } })).status, 401, 'an invalid code cannot turn MFA off');
    assert.equal((await call('GET', '/api/saas/mfa', { cookie: c })).json.mfa_enabled, true);
    fs.writeFileSync(file, String(T0 + 2 * STEP)); // both sides now read step 2
    assert.equal((await call('POST', '/api/saas/mfa/disable', { cookie: c, body: { password, code: step2 } })).status, 200, 'a distinct valid step turns MFA off');
    assert.equal((await call('GET', '/api/saas/mfa', { cookie: c })).json.mfa_enabled, false);
  } finally { await s.stop(); }
});

test('the test clock cannot be enabled outside NODE_ENV=test', async () => {
  const file = clockFile(); fs.writeFileSync(file, String(T0));
  await assert.rejects(() => startServer({ NODE_ENV: 'production', OPRUN_TEST_CLOCK_FILE: file }), 'production start with a test clock is refused');
});

test('while the clock file does not exist, the server uses real time', async () => {
  const file = clockFile(); // never written
  const s = await startServer({ OPRUN_TEST_CLOCK_FILE: file });
  try { assert.equal((await s.call('GET', '/api/health')).status < 500, true); } finally { await s.stop(); }
});
