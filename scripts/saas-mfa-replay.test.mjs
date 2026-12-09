// CENTRAL-271/273: a business account's authenticator code is accepted once per authenticator and 30-second step,
// whatever it is used for. Using it to sign in, confirm setup, turn MFA off or accept a team invitation consumes it for
// every other purpose too. Each consumption keeps its purpose.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto, { createHmac } from 'node:crypto';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';

const b32 = (s) => { const A = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'; let bits = ''; for (const ch of s.toUpperCase()) bits += A.indexOf(ch).toString(2).padStart(5, '0'); return Buffer.from(bits.match(/.{8}/g).map((x) => parseInt(x, 2))); };
const totp = (secret, at = Date.now()) => { const h = createHmac('sha1', b32(secret)).update(Buffer.from(BigInt(Math.floor(at / 30000)).toString(16).padStart(16, '0'), 'hex')).digest(), o = h[19] & 15; return String(((h.readUInt32BE(o) & 0x7fffffff) % 1000000)).padStart(6, '0'); };
// Waits so that `at` and the following step are both inside the accepted window for the rest of the test.
const freshStep = async () => { const left = 30000 - (Date.now() % 30000); if (left < 12000) await new Promise((r) => setTimeout(r, left + 200)); return Date.now(); };

test('one authenticator code is accepted once across sign-in, MFA setup, MFA disable and team invitations', async () => {
  const s = await startServer({ SAAS_VERIFICATION_TEST_MODE: '1' });
  try {
    const { call, base } = s, password = 'Replay-check-2026!', email = 'replay.owner@example.com';
    const start = await call('POST', '/api/saas/registration/start', { body: { business_name: 'Replay Check Pty Ltd', identifier_type: 'ABN', business_identifier: '33051775556', state: 'WA', postcode: '6000', full_name: 'Sam Owner', email, phone: '0411222667', password, confirm_password: password, plan_id: 'starter', accept_terms: true, terms_version: '2026-09' } });
    assert.ok([200, 202].includes(start.status), start.text);
    const codes = start.json.delivery?.test_codes || {};
    assert.ok((await call('POST', '/api/saas/registration/verify', { body: { pending_id: start.json.pending_id, email_code: codes.email, sms_code: codes.sms } })).status < 300);
    const login = (extra = {}) => fetch(base + '/api/saas/login', { method: 'POST', headers: { origin: base, 'content-type': 'application/json', connection: 'close' }, body: JSON.stringify({ email, password, ...extra }) });
    const r = await login(); assert.equal(r.status, 200);
    const c = r.headers.getSetCookie().map((x) => x.split(';')[0]).join('; ');
    const setup = await call('POST', '/api/saas/mfa/setup', { cookie: c }); assert.equal(setup.status, 200, setup.text);
    const secret = setup.json.secret, at = await freshStep(), x = totp(secret, at), next = totp(secret, at + 30000);

    // Setup confirmation consumes the code; it cannot then sign in, turn MFA off or accept an invitation.
    assert.equal((await call('POST', '/api/saas/mfa/verify', { cookie: c, body: { code: x } })).status, 200);
    assert.equal((await call('POST', '/api/saas/mfa/verify', { cookie: c, body: { code: x } })).status, 400, 'same purpose replay');
    assert.equal((await login({ mfa_code: x })).status, 401, 'cross-purpose replay: setup code reused to sign in');
    assert.equal((await call('POST', '/api/saas/mfa/disable', { cookie: c, body: { password: 'wrong-password-123', code: x } })).status, 401, 'wrong password');
    assert.equal((await call('POST', '/api/saas/mfa/disable', { cookie: c, body: { password, code: x } })).status, 401, 'cross-purpose replay: setup code reused to disable');

    // Team invitation for this existing account into a second business.
    const db = new Database(s.dbPath); db.pragma('busy_timeout = 5000');
    const now = new Date().toISOString(), orgB = crypto.randomUUID(), worker = crypto.randomUUID(), token = crypto.randomBytes(32).toString('base64url');
    db.prepare(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES (?,?,?,?,?)`).run(orgB, 'Second Business', 'second-' + orgB.slice(0, 8), now, now);
    db.prepare(`INSERT INTO workers(id,organisation_id,full_name,email,created_at,updated_at) VALUES (?,?,?,?,?,?)`).run(worker, orgB, 'Sam Owner', email, now, now);
    db.prepare(`INSERT INTO team_account_invites(id,organisation_id,worker_id,invited_email,role,token_hash,created_by,expires_at,created_at) VALUES (?,?,?,?,?,?,?,?,?)`)
      .run(crypto.randomUUID(), orgB, worker, email, 'employee', crypto.createHash('sha256').update(token).digest('hex'), 'test', new Date(Date.now() + 3600000).toISOString(), now);
    const accept = (code) => call('POST', '/api/saas/team-accounts/accept', { body: { token, email, password, mfa_code: code, consent: true } });
    assert.equal((await accept(x)).status, 401, 'cross-purpose replay: setup code reused for a team invitation');

    // The next step's code works once, for one purpose only.
    assert.equal((await login({ mfa_code: next })).status, 200, 'sign-in with a fresh code');
    assert.equal((await accept(next)).status, 401, 'cross-purpose replay: sign-in code reused for a team invitation');
    assert.equal((await call('POST', '/api/saas/mfa/disable', { cookie: c, body: { password, code: next } })).status, 401, 'cross-purpose replay: sign-in code reused to disable');
    const purposes = db.prepare(`SELECT purpose FROM auth_totp_steps ORDER BY used_at`).all().map((p) => p.purpose);
    assert.deepEqual(purposes, ['saas-mfa-verify', 'saas-login'], 'each consumption keeps the purpose it was used for');
    db.close();
  } finally { await s.stop(); }
});
