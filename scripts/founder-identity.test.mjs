// CENTRAL-263/264: individual Founder authentication, recovery and the safe retirement of shared-key human sign-in.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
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

// The operator sign-in limiter (12 attempts per 15 minutes per address) stays on; each test uses its own server.
test('Founder enrols an individual account and retires shared-key human sign-in; machine access is unchanged', async () => {
  const s = await startServer();
  try {
    const key = { 'x-admin-key': s.adminKey };
    const st0 = await s.call('GET', '/api/operator/founder-identity', { headers: key });
    assert.equal(st0.json.shared_key_human_login, 'enabled'); assert.equal(st0.json.individual_founder, null);
    assert.equal((await s.call('POST', '/api/operator/founder-identity/enrol', { headers: key, body: { email: 'founder@oprun.example', name: 'Faizan Sabir', password: 'short' } })).status, 400);
    const en = await s.call('POST', '/api/operator/founder-identity/enrol', { headers: key, body: { email: 'founder@oprun.example', name: 'Faizan Sabir', password: 'a-long-founder-passphrase' } });
    assert.equal(en.status, 201); assert.match(en.json.otpauth_uri, /^otpauth:\/\/totp\/OPRUN%20CENTRAL/);
    assert.equal((await login(s, totp(en.json.secret))).status, 401, 'inactive until the authenticator is confirmed');
    assert.equal((await s.call('POST', '/api/operator/founder-identity/confirm', { headers: key, body: { code: '000000' } })).status, 401);
    const conf = await s.call('POST', '/api/operator/founder-identity/confirm', { headers: key, body: { code: totp(en.json.secret) } });
    assert.equal(conf.status, 200); assert.equal(conf.json.recovery_codes.length, 10);
    const li = await login(s, totp(en.json.secret, Date.now() - 30000)); // the current code was spent confirming
    assert.equal(li.status, 200);
    const ses = sessionOf(li);
    const me = await s.call('GET', '/api/operator/me', { headers: ses });
    assert.equal(me.json.user.role, 'founder'); assert.notEqual(me.json.user.id, 'founder', 'an individual identity, not the shared one');
    assert.equal((await s.call('POST', '/api/operator/founder-identity/retire-shared-key', { headers: key, body: { code: totp(en.json.secret, Date.now() + 30000) } })).status, 403, 'needs the individual session');
    const fresh = totp(en.json.secret, Date.now() + 30000);
    const ret = await s.call('POST', '/api/operator/founder-identity/retire-shared-key', { headers: ses, body: { code: fresh } });
    assert.equal(ret.status, 200); assert.equal(ret.json.machine_access, 'unchanged');
    assert.equal((await s.call('POST', '/api/operator/founder-identity/reinstate-shared-key', { headers: ses, body: { code: fresh } })).status, 401, 'a used code cannot be replayed');
    const shared = await fetch(s.base + '/api/operator/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: s.adminKey, code: '123456' }) });
    assert.equal(shared.status, 410, 'shared-key human sign-in is retired');
    assert.equal((await s.call('GET', '/api/operator/ai-usage', { headers: key })).status, 200, 'machine use of the key is unchanged');
    assert.equal((await s.call('GET', '/api/operator/founder-identity', { headers: ses })).json.shared_key_human_login, 'retired');
    const staff = await s.call('GET', '/api/operator/staff', { headers: ses });
    const row = staff.json.users.find((u) => u.role === 'founder');
    const put = await s.call('PUT', `/api/operator/staff/${row.id}`, { headers: ses, body: { revision: row.revision, status: 'suspended', grants: [] } });
    assert.notEqual(put.status, 200, 'the staff editor cannot suspend the Founder account');
    assert.equal((await s.call('GET', '/api/operator/founder-identity')).status, 401, 'no access without an operator identity');
  } finally { await s.stop(); }
});

test('a lost authenticator is recovered with a single-use code, old sessions end, and shared-key sign-in can be reinstated', async () => {
  const s = await startServer();
  try {
    const { conf, en } = await enrolled(s);
    const ses = sessionOf(await login(s, totp(en.json.secret, Date.now() - 30000))); // the current code was spent confirming
    const body = (recovery_code) => ({ body: { email: 'founder@oprun.example', password: 'a-long-founder-passphrase', recovery_code } });
    assert.equal((await s.call('POST', '/api/operator/recover', body('AAAAA-BBBBB-CCCCC-DDDDD'))).status, 401);
    const rec = await s.call('POST', '/api/operator/recover', body(conf.json.recovery_codes[0]));
    assert.equal(rec.status, 200); assert.equal(rec.json.recovery_codes_remaining, 9);
    assert.equal((await s.call('POST', '/api/operator/recover', body(conf.json.recovery_codes[0]))).status, 401, 'each recovery code works once');
    const used = new Set();
    const done = await s.call('POST', '/api/operator/recover/confirm', { body: { email: 'founder@oprun.example', password: 'a-long-founder-passphrase', code: unusedCode(rec.json.secret, used) } });
    assert.equal(done.status, 200);
    assert.equal((await s.call('GET', '/api/operator/me', { headers: ses })).status, 401, 'earlier sessions were revoked');
    const ses2 = sessionOf(await login(s, unusedCode(rec.json.secret, used)));
    assert.equal((await s.call('POST', '/api/operator/founder-identity/retire-shared-key', { headers: ses2, body: { code: unusedCode(rec.json.secret, used) } })).status, 200);
    await new Promise((r) => setTimeout(r, 30000 - (Date.now() % 30000) + 1000)); // all three accepted steps are spent; wait for a new one
    const back = await s.call('POST', '/api/operator/founder-identity/reinstate-shared-key', { headers: ses2, body: { code: unusedCode(rec.json.secret, used) } });
    assert.equal(back.status, 200, 'rollback: the Founder can reopen shared-key sign-in');
    assert.notEqual((await fetch(s.base + '/api/operator/login', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ key: s.adminKey }) })).status, 410);
  } finally { await s.stop(); }
});
