import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import Database from 'better-sqlite3';
import { startServer } from './test-server.mjs';
import { seedOwner } from './visual/session.mjs';

test('Secure logout remains available during API exhaustion', async () => {
  const server = await startServer({
    API_RATE_LIMIT_TEST: '30'
  });

  let db;

  try {
    const actor = await seedOwner(server, {
      email: 'logout-actor@example.test'
    });

    const other = await seedOwner(server, {
      email: 'logout-other@example.test'
    });

    db = new Database(server.dbPath);
    db.pragma('busy_timeout = 5000');

    const hash = token =>
      createHash('sha256').update(token).digest('hex');

    const exists = token => Boolean(
      db.prepare(
        'SELECT 1 FROM user_sessions WHERE token_hash=?'
      ).get(hash(token))
    );

    const request = (path, method = 'GET', cookie) =>
      fetch(server.base + path, {
        method,
        headers: {
          ...(cookie ? { cookie } : {}),
          ...(method === 'POST'
            ? { 'content-type': 'application/json' }
            : {})
        },
        ...(method === 'POST' ? { body: '{}' } : {})
      });

    assert.equal(
      (await request('/api/saas/me', 'GET', actor.cookie)).status,
      200
    );

    assert.equal(
      (await request('/api/saas/me', 'GET', other.cookie)).status,
      200
    );

    assert.ok(exists(actor.token));
    assert.ok(exists(other.token));

    let exhausted = false;

    for (let i = 0; i < 40; i++) {
      const response = await request('/api/operator/me');
      await response.text();

      if (response.status === 429) {
        exhausted = true;
        break;
      }

      assert.equal(response.status, 401);
    }

    assert.ok(exhausted);

    console.log('PASS ordinary API allowance exhausted');

    const logout = await request(
      '/api/saas/logout', 'POST', actor.cookie
    );

    console.log('LOGOUT_STATUS=' + logout.status);
    console.log('ACTOR_SESSION_EXISTS=' + exists(actor.token));
    console.log('OTHER_SESSION_EXISTS=' + exists(other.token));

    assert.equal(logout.status, 200);
    assert.equal((await logout.json()).ok, true);

    assert.match(
      logout.headers.get('set-cookie') || '',
      /Max-Age=0/i
    );

    assert.equal(exists(actor.token), false);
    assert.equal(exists(other.token), true);

    console.log('PASS exact session revoked');

    const ordinary = await request('/api/operator/me');

    assert.equal(ordinary.status, 429);

    console.log('PASS ordinary rate limiting preserved');

    const replay = await request(
      '/api/saas/logout', 'POST', actor.cookie
    );

    assert.ok([200, 401, 429].includes(replay.status));
    assert.equal(exists(actor.token), false);
    assert.equal(exists(other.token), true);

    console.log('PASS revoked session remains deleted');

  } finally {
    if (db) db.close();
    await server.stop();
  }
});

test('Logout preserves origin, membership and session isolation boundaries', async () => {
  const server = await startServer({
    API_RATE_LIMIT_TEST: '500'
  });

  let db;

  try {
    const actor = await seedOwner(server, {
      email: 'logout-boundary@example.test'
    });

    const other = await seedOwner(server, {
      email: 'logout-unrelated@example.test'
    });

    db = new Database(server.dbPath);
    db.pragma('busy_timeout = 5000');

    const hash = token =>
      createHash('sha256').update(token).digest('hex');

    const exists = token => Boolean(
      db.prepare(
        'SELECT 1 FROM user_sessions WHERE token_hash=?'
      ).get(hash(token))
    );

    const logout = (cookie, headers = {}, body = {}) =>
      fetch(server.base + '/api/saas/logout', {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          ...(cookie ? { cookie } : {}),
          ...headers
        },
        body: JSON.stringify(body)
      });

    const me = cookie =>
      fetch(server.base + '/api/saas/me', {
        headers: { cookie }
      });

    assert.equal((await me(actor.cookie)).status, 200);
    assert.equal((await me(other.cookie)).status, 200);

    for (const headers of [
      { origin: 'https://unrelated.example.test' },
      { origin: 'null' },
      { 'sec-fetch-site': 'cross-site' },
      { 'sec-fetch-site': 'same-site' }
    ]) {
      const response = await logout(actor.cookie, headers);

      assert.equal(response.status, 403);
      assert.ok(exists(actor.token));
      assert.ok(exists(other.token));
    }

    console.log('PASS cross-origin logout refused without session mutation');

    const anonymous = await logout(undefined, {}, {
      token: other.token,
      user_id: other.uid,
      organisation_id: other.org
    });

    assert.equal(anonymous.status, 200);
    assert.ok(exists(other.token));

    console.log('PASS anonymous request cannot revoke another session');

    const revoked = db.prepare(
      "UPDATE memberships SET status='revoked' WHERE user_id=? AND organisation_id=?"
    ).run(actor.uid, actor.org);

    assert.equal(revoked.changes, 1);

    assert.ok([401, 403].includes(
      (await me(actor.cookie)).status
    ));

    assert.ok(exists(actor.token));

    const response = await logout(actor.cookie, {
      origin: new URL(server.base).origin,
      'sec-fetch-site': 'same-origin',
      'X-Organisation-Id': actor.org
    }, {
      token: other.token,
      user_id: other.uid,
      organisation_id: other.org
    });

    assert.equal(response.status, 200);
    assert.equal((await response.json()).ok, true);

    assert.match(
      response.headers.get('cache-control') || '',
      /no-store/i
    );

    const cookie = response.headers.get('set-cookie') || '';

    assert.match(cookie, /Max-Age=0/i);
    assert.match(cookie, /HttpOnly/i);
    assert.match(cookie, /SameSite=Strict/i);

    assert.equal(exists(actor.token), false);
    assert.ok(exists(other.token));

    console.log('PASS revoked membership can terminate exact session');

    assert.equal((await me(actor.cookie)).status, 401);
    assert.equal((await me(other.cookie)).status, 200);

    console.log('PASS old cookie replay refused; unrelated access retained');

    const concurrent = await Promise.all([
      logout(other.cookie),
      logout(other.cookie)
    ]);

    for (const result of concurrent) {
      assert.equal(result.status, 200);
    }

    assert.equal(exists(other.token), false);
    assert.equal((await me(other.cookie)).status, 401);

    console.log('PASS concurrent logout is idempotent');

    let limited = false;

    for (let i = 0; i < 125; i++) {
      const result = await logout();

      if (result.status === 429) {
        const body = await result.json();

        assert.equal(
          body.error_code,
          'LOGOUT_RATE_LIMIT'
        );

        limited = true;
        break;
      }

      assert.equal(result.status, 200);
      await result.text();
    }

    assert.ok(limited);

    console.log('PASS dedicated logout abuse limit enforced');

    const ordinary = await fetch(
      server.base + '/api/operator/me'
    );

    assert.equal(ordinary.status, 401);

    console.log('PASS logout abuse budget does not exhaust ordinary API budget');

  } finally {
    if (db) db.close();
    await server.stop();
  }
});
