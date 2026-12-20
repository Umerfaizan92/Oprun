import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';

test('AUD-05: disabled receipt availability respects billing authorization', async () => {
  const s = await startServer({ PLATFORM_RECEIPT_CAPTURE: '0', PLATFORM_RECEIPT_DISPATCH: '0' });
  let db;
  try {
    db = new Database(s.dbPath);
    function session(role, grants, expired = false) {
      const id = randomUUID();
      const token = randomUUID();
      const now = new Date().toISOString();
      db.prepare(`INSERT INTO platform_users
        (id,email,name,password_hash,salt,totp_secret,role,grants_json,status,created_at)
        VALUES (?,?,?,?,?,?,?,?,?,?)`)
        .run(id, id + '@example.test', role, 'x', 'x', 'x',
          role, JSON.stringify(grants), 'active', now);
      db.prepare('INSERT INTO platform_sessions VALUES (?,?,?,?)')
        .run(createHash('sha256').update(token).digest('hex'), id,
          new Date(Date.now() + (expired ? -3600000 : 3600000)).toISOString(), now);
      return { id, token };
    }

    const billing = session('billing', ['billing.read']);
    const support = session('support', ['support.read']);
    const maintenance = session('maintenance', ['operations.read']);
    const expired = session('billing', ['billing.read'], true);

    async function get(headers = {}) {
      const r = await fetch(s.base + '/api/operator/billing/receipt-availability', { headers });
      return { status: r.status, data: await r.json(), cache: r.headers.get('cache-control') };
    }

    assert.equal((await get()).status, 401);
    assert.equal((await get({ 'x-platform-session': 'invalid' })).status, 401);
    assert.equal((await get({ 'x-platform-session': expired.token })).status, 401);
    assert.equal((await get({ 'x-platform-session': support.token })).status, 403);
    assert.equal((await get({ 'x-platform-session': maintenance.token })).status, 403);

    const individual = session('founder', ['*']);
    const individualResult = await get({ Cookie: 'sp_operator=' + individual.token });
    assert.equal(individualResult.status, 200);
    assert.deepEqual(individualResult.data, { ok: true, enabled: false });

    assert.equal((await get({ Cookie: 'sp_operator=' + support.token })).status, 403);
    assert.equal((await get({ Cookie: 'sp_operator=' + expired.token })).status, 401);
    assert.equal((await get({ Cookie: 'fp_session=' + billing.token })).status, 401);

    const allowed = await get({ 'x-platform-session': billing.token });
    assert.equal(allowed.status, 200);
    assert.deepEqual(allowed.data, { ok: true, enabled: false });
    assert.match(allowed.cache || '', /no-store/);

    const founder = await get({ 'x-admin-key': s.adminKey });
    assert.equal(founder.status, 200);
    assert.deepEqual(founder.data, { ok: true, enabled: false });

    db.prepare('DELETE FROM platform_sessions WHERE user_id=?').run(billing.id);
    assert.equal((await get({ 'x-platform-session': billing.token })).status, 401);

    console.log('PASS anonymous, invalid, expired, restricted, billing, Founder and revoked sessions');
  } finally {
    db?.close();
    await s.stop();
  }
});
