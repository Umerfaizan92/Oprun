import Database from 'better-sqlite3';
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


test('Conflicting platform credentials cannot override individual authentication', async () => {
  const s = await startServer();
  try {
    const { en } = await enrolled(s);
    const li = await login(s, totp(en.json.secret, Date.now() - 30000));
    assert.equal(li.status, 200);

    const ses = sessionOf(li);
    const token = ses['x-platform-session'];
    const key = { 'x-admin-key': s.adminKey };

    const me = '/api/operator/me';
    const legacy = '/api/operator/legacy/subscribers';

    assert.equal((await s.call('GET', me, { headers: ses })).status, 200);
    assert.equal((await s.call('GET', me, { headers: key })).status, 200);

    async function conflict(label, headers) {
      for (const path of [me, legacy]) {
        const r = await s.call('GET', path, { headers });
        assert.equal(r.status, 403, label + ': ' + path);
        assert.equal(r.json.code, 'PLATFORM_CREDENTIAL_CONFLICT');
      }
      console.log('PASS:', label);
    }

    await conflict('valid session header and administrator key', { ...key, ...ses });
    await conflict('valid session cookie and administrator key', { ...key, cookie: 'sp_operator=' + token });
    await conflict('invalid session header and administrator key', { ...key, 'x-platform-session': 'invalid-token' });
    await conflict('invalid session cookie and administrator key', { ...key, cookie: 'sp_operator=invalid-token' });


    const db = new Database(s.dbPath);
    try {
      const result = db.prepare('UPDATE platform_sessions SET expires_at=? WHERE token_hash=?').run(
        '2000-01-01T00:00:00.000Z',
        crypto.createHash('sha256').update(token).digest('hex')
      );
      assert.equal(result.changes, 1);
    } finally { db.close(); }

    await conflict('expired session header and administrator key', { ...key, ...ses });
    await conflict('expired session cookie and administrator key', { ...key, cookie: 'sp_operator=' + token });

    assert.equal((await s.call('GET', me, { headers: ses })).status, 401);

    const cleanup = new Database(s.dbPath);
    try {
      cleanup.prepare('DELETE FROM platform_sessions WHERE token_hash=?').run(
        crypto.createHash('sha256').update(token).digest('hex')
      );
    } finally { cleanup.close(); }


    await conflict('revoked session header and administrator key', { ...key, ...ses });
    await conflict('revoked session cookie and administrator key', { ...key, cookie: 'sp_operator=' + token });

    const missing = await s.call('GET', me);
    assert.equal(missing.status, 401);
    assert.equal(missing.json.code, 'PLATFORM_SESSION_MISSING');

    const revoked = await s.call('GET', me, { headers: ses });
    assert.equal(revoked.status, 401);
    assert.equal(revoked.json.code, 'PLATFORM_SESSION_INVALID');

    assert.equal((await s.call('GET', me, { headers: key })).status, 200);
    console.log('PASS: session classification and machine compatibility');
  } finally {
    await s.stop();
  }
});
