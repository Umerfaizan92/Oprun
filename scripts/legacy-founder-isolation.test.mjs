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


import Database from 'better-sqlite3';

test('Legacy Founder access enforces role, expiry and origin boundaries', async () => {
  const s = await startServer();
  try {
    const { key, en, conf } = await enrolled(s);
    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);
    const li = await login(s, totp(en.json.secret, Date.now() - 30000));
    assert.equal(li.status, 200);
    const ses = sessionOf(li);
    const cookie = { cookie: 'sp_operator=' + ses['x-platform-session'] };
    const url = '/api/operator/legacy/subscribers';
    const mutation = '/api/operator/legacy/subscribers/test-id/followups';

    for (const role of ['admin','billing','support','marketing','maintenance','custom']) {
      const email = role + '@oprun.example';
      const password = 'synthetic-staff-passphrase';
      const created = await s.call('POST', '/api/operator/staff', {
        headers: ses,
        body: { email, name: 'Test ' + role, password, role, grants: ['overview.read'] }
      });
      assert.equal(created.status, 201, role);
      const signed = await s.call('POST', '/api/operator/staff/login', {
        body: { email, password, code: totp(created.json.totp_secret) }
      });
      assert.equal(signed.status, 200, role);

      const db = new Database(s.dbPath);
      const token = crypto.randomBytes(32).toString('hex');
      try {
        db.prepare('INSERT INTO platform_sessions VALUES (?,?,?,?)').run(
          crypto.createHash('sha256').update(token).digest('hex'),
          created.json.id,
          new Date(Date.now() + 3600000).toISOString(),
          new Date().toISOString()
        );
      } finally { db.close(); }

      const headers = { 'x-platform-session': token };
      assert.equal((await s.call('GET', '/api/operator/me', { headers })).status, 200);
      assert.equal((await s.call('GET', url, { headers })).status, 403, role);
      assert.equal((await s.call('POST', mutation, { headers, body: {} })).status, 403, role);
      console.log('PASS: restricted role', role);
    }

    assert.equal((await s.call('GET', url, {
      headers: { 'x-platform-session': 'invalid-session' }
    })).status, 401);

    for (const origin of [undefined, 'https://untrusted.example']) {
      const headers = { ...cookie, ...(origin ? { origin } : {}) };
      const r = await fetch(s.base + mutation, {
        method: 'POST',
        headers: { ...headers, 'content-type': 'application/json' },
        body: JSON.stringify({})
      });
      const raw = await r.text();
      assert.equal(r.status, 403);
      if (origin) {
        assert.match(raw, /Origin not allowed|Same-origin request required/i);
      } else {
        assert.match(JSON.parse(raw).error, /same-origin/i);
      }
      console.log('PASS: refused origin', origin || 'missing');
    }

    const validOrigin = await s.call('POST', mutation, {
      headers: { ...cookie, origin: s.base }, body: { topic: 123 }
    });
    assert.equal(validOrigin.status, 400);
    console.log('PASS: same-origin request reaches input validation');

    const db = new Database(s.dbPath);
    try {
      db.prepare('UPDATE platform_sessions SET expires_at=? WHERE token_hash=?').run(
        '2000-01-01T00:00:00.000Z',
        crypto.createHash('sha256').update(ses['x-platform-session']).digest('hex')
      );
    } finally { db.close(); }

    assert.equal((await s.call('GET', url, { headers: cookie })).status, 401);
    assert.equal((await s.call('GET', url, { headers: ses })).status, 401);
    assert.equal((await s.call('GET', '/api/admin/subscribers', { headers: key })).status, 200);

    console.log('PASS: expired session refused; existing administrator access preserved');
  } finally { await s.stop(); }
});
