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
async function sharedLogin(s) {
  return s.call('POST', '/api/operator/login', {
    body: { key: s.adminKey }
  });
}

test('Retirement permanently invalidates earlier historical sessions', async () => {
  const s = await startServer();

  try {
    const machine = { 'x-admin-key': s.adminKey };

    const original = await sharedLogin(s);
    assert.equal(original.status, 200);
    assert.match(original.json.token, /^sps\./);

    const historical = {
      'x-admin-key': original.json.token
    };

    const access = headers => s.call(
      'GET', '/api/operator/me', { headers }
    );

    assert.equal((await access(historical)).status, 200);

    const { en, conf } = await enrolled(s);
    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);

    const signedIn = await login(
      s, totp(en.json.secret, Date.now() - 30000)
    );

    assert.equal(signedIn.status, 200);
    const individual = sessionOf(signedIn);

    const retire = await s.call(
      'POST',
      '/api/operator/founder-identity/retire-shared-key',
      {
        headers: individual,
        body: {
          code: totp(en.json.secret, Date.now() + 30000)
        }
      }
    );

    assert.equal(retire.status, 200);
    assert.equal((await access(historical)).status, 401);
    assert.equal((await sharedLogin(s)).status, 410);
    assert.equal((await access(individual)).status, 200);
    assert.equal((await access(machine)).status, 200);

    await new Promise(resolve => setTimeout(
      resolve, 30000 - Date.now() % 30000 + 1000
    ));

    const reinstate = await s.call(
      'POST',
      '/api/operator/founder-identity/reinstate-shared-key',
      {
        headers: individual,
        body: {
          code: totp(en.json.secret, Date.now() + 30000)
        }
      }
    );

    assert.equal(reinstate.status, 200);

    const fresh = await sharedLogin(s);
    assert.equal(fresh.status, 200);

    assert.equal((await access({
      'x-admin-key': fresh.json.token
    })).status, 200);

    assert.equal((await access(individual)).status, 200);
    assert.equal((await access(machine)).status, 200);

    assert.equal(
      (await access(historical)).status,
      401,
      'Retired historical sessions must never reactivate'
    );
  } finally {
    await s.stop();
  }
});test('Historical authentication fails closed when settings are unavailable', async () => {
  const s = await startServer();
  let database;

  try {
    const { default: Database } = await import('better-sqlite3');
    database = new Database(s.dbPath);

    const original = await sharedLogin(s);
    assert.equal(original.status, 200);

    const historical = {
      'x-admin-key': original.json.token
    };

    const machine = {
      'x-admin-key': s.adminKey
    };

    const access = headers => s.call(
      'GET', '/api/operator/me', { headers }
    );

    assert.equal((await access(historical)).status, 200);

    database.exec(
      'ALTER TABLE platform_settings RENAME TO platform_settings_test_unavailable'
    );

    try {
      assert.equal((await access(historical)).status, 401);

      const denied = await sharedLogin(s);
      assert.equal(denied.status, 503);
      assert.equal(denied.json.ok, false);
      assert.equal(denied.json.token, undefined);

      assert.equal((await access(machine)).status, 200);
    } finally {
      database.exec(
        'ALTER TABLE platform_settings_test_unavailable RENAME TO platform_settings'
      );
    }

    assert.equal((await access(historical)).status, 200);
  } finally {
    database?.close();
    await s.stop();
  }
});test('Migration invalidates pre-upgrade sessions and preserves generation across restarts', async () => {
  const { default: Database } = await import('better-sqlite3');
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');

  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'oprun-shared-migration-')
  );

  const config = {
    DATABASE_PATH: path.join(directory, 'migration.sqlite'),
    ADMIN_API_KEY: crypto.randomBytes(32).toString('hex'),
    ADMIN_SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    SAAS_SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    INTEGRATION_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex')
  };

  let s;
  let database;

  const authenticate = () => s.call(
    'POST', '/api/operator/login',
    { body: { key: config.ADMIN_API_KEY } }
  );

  const access = token => s.call(
    'GET', '/api/operator/me',
    { headers: { 'x-admin-key': token } }
  );

  try {
    s = await startServer(config);

    const original = await authenticate();
    assert.equal(original.status, 200);
    assert.equal((await access(original.json.token)).status, 200);

    await s.stop();
    s = null;

    database = new Database(config.DATABASE_PATH);

    database.prepare(`
      INSERT INTO platform_settings
        (key, value, updated_by, updated_at)
      VALUES (?, ?, ?, ?)
    `).run(
      'shared_key_human_login',
      'enabled',
      'synthetic-pre-upgrade',
      new Date().toISOString()
    );

    database.close();
    database = null;

    s = await startServer(config);

    assert.equal((await access(original.json.token)).status, 401);

    database = new Database(config.DATABASE_PATH);

    const generation = database.prepare(`
      SELECT value FROM platform_settings
      WHERE key = 'shared_key_session_generation'
    `).get()?.value;

    assert.match(generation, /^[0-9a-f]{64}$/);

    database.close();
    database = null;

    const fresh = await authenticate();
    assert.equal(fresh.status, 200);
    assert.equal((await access(fresh.json.token)).status, 200);

    await s.stop();
    s = null;

    s = await startServer(config);

    assert.equal((await access(original.json.token)).status, 401);
    assert.equal((await access(fresh.json.token)).status, 200);

    database = new Database(config.DATABASE_PATH);

    const preserved = database.prepare(`
      SELECT value FROM platform_settings
      WHERE key = 'shared_key_session_generation'
    `).get()?.value;

    assert.equal(preserved, generation);
  } finally {
    database?.close();
    await s?.stop();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});test('Missing or corrupted session generations fail closed', async () => {
  const { default: Database } = await import('better-sqlite3');
  const s = await startServer();
  let database;

  try {
    database = new Database(s.dbPath);

    const set = database.prepare(`
      INSERT INTO platform_settings
        (key, value, updated_by, updated_at)
      VALUES (?, ?, 'synthetic-test', ?)
      ON CONFLICT(key) DO UPDATE SET value=excluded.value
    `);

    const original = await sharedLogin(s);
    assert.equal(original.status, 200);

    const access = token => s.call(
      'GET', '/api/operator/me',
      { headers: { 'x-admin-key': token } }
    );

    set.run(
      'shared_key_human_login',
      'enabled',
      new Date().toISOString()
    );

    for (const generation of [null, '', 'corrupted']) {
      if (generation === null) {
        database.prepare(`
          DELETE FROM platform_settings
          WHERE key='shared_key_session_generation'
        `).run();
      } else {
        set.run(
          'shared_key_session_generation',
          generation,
          new Date().toISOString()
        );
      }

      assert.equal(
        (await access(original.json.token)).status, 401
      );

      const denied = await sharedLogin(s);
      assert.equal(denied.status, 503);
      assert.equal(denied.json.token, undefined);
      assert.equal((await access(s.adminKey)).status, 200);
    }

    set.run(
      'shared_key_session_generation',
      crypto.randomBytes(32).toString('hex'),
      new Date().toISOString()
    );

    const fresh = await sharedLogin(s);
    assert.equal(fresh.status, 200);
    assert.equal((await access(fresh.json.token)).status, 200);
    assert.equal((await access(original.json.token)).status, 401);
  } finally {
    database?.close();
    await s.stop();
  }
});test('Emergency override transitions never reactivate earlier sessions', async () => {
  const fs = await import('node:fs');
  const os = await import('node:os');
  const path = await import('node:path');
  const { default: Database } = await import('better-sqlite3');

  const directory = fs.mkdtempSync(
    path.join(os.tmpdir(), 'oprun-break-glass-')
  );

  const config = {
    DATABASE_PATH: path.join(directory, 'recovery.sqlite'),
    ADMIN_API_KEY: crypto.randomBytes(32).toString('hex'),
    ADMIN_SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    SAAS_SESSION_SECRET: crypto.randomBytes(32).toString('hex'),
    INTEGRATION_ENCRYPTION_KEY: crypto.randomBytes(32).toString('hex')
  };

  let s;
  let database;

  const restart = async mode => {
    await s?.stop();
    s = null;
    s = await startServer({
      ...config,
      OPERATOR_SHARED_KEY_BREAK_GLASS: mode
    });
  };

  const authenticate = () => s.call(
    'POST', '/api/operator/login',
    { body: { key: config.ADMIN_API_KEY } }
  );

  const access = token => s.call(
    'GET', '/api/operator/me',
    { headers: { 'x-admin-key': token } }
  );

  try {
    await restart('0');

    const original = await authenticate();
    assert.equal(original.status, 200);
    assert.equal((await access(original.json.token)).status, 200);

    await s.stop();
    s = null;

    database = new Database(config.DATABASE_PATH);

    database.prepare(`
      INSERT INTO platform_settings
        (key, value, updated_by, updated_at)
      VALUES (?, ?, ?, ?)
    `).run(
      'shared_key_human_login',
      'retired',
      'synthetic-pre-upgrade',
      new Date().toISOString()
    );

    database.close();
    database = null;

    await restart('1');

    assert.equal((await access(original.json.token)).status, 401);

    const emergency = await authenticate();
    assert.equal(emergency.status, 200);
    assert.equal((await access(emergency.json.token)).status, 200);

    await restart('0');

    assert.equal((await authenticate()).status, 410);
    assert.equal((await access(emergency.json.token)).status, 401);
    assert.equal((await access(config.ADMIN_API_KEY)).status, 200);

    await restart('1');

    assert.equal((await access(original.json.token)).status, 401);
    assert.equal((await access(emergency.json.token)).status, 401);

    const fresh = await authenticate();
    assert.equal(fresh.status, 200);
    assert.equal((await access(fresh.json.token)).status, 200);
    assert.equal((await access(config.ADMIN_API_KEY)).status, 200);
  } finally {
    database?.close();
    await s?.stop();
    fs.rmSync(directory, { recursive: true, force: true });
  }
});test('Retirement rolls back when session generation rotation fails', async () => {
  const { default: Database } = await import('better-sqlite3');
  const s = await startServer();
  let database;

  try {
    const original = await sharedLogin(s);
    assert.equal(original.status, 200);

    const { en, conf } = await enrolled(s);
    assert.equal(en.status, 201);
    assert.equal(conf.status, 200);

    const signedIn = await login(
      s, totp(en.json.secret, Date.now() - 30000)
    );

    assert.equal(signedIn.status, 200);
    const individual = sessionOf(signedIn);

    database = new Database(s.dbPath);

    const settings = () => database.prepare(`
      SELECT key, value FROM platform_settings
      WHERE key IN (
        'shared_key_human_login',
        'shared_key_session_generation'
      )
      ORDER BY key
    `).all();

    const before = settings();

    database.exec(`
      CREATE TRIGGER synthetic_generation_failure
      BEFORE INSERT ON platform_settings
      WHEN NEW.key = 'shared_key_session_generation'
      BEGIN
        SELECT RAISE(ABORT, 'Synthetic generation failure');
      END;
    `);

    try {
      const failed = await s.call(
        'POST',
        '/api/operator/founder-identity/retire-shared-key',
        {
          headers: individual,
          body: {
            code: totp(en.json.secret, Date.now() + 30000)
          }
        }
      );

      assert.equal(failed.status, 500);
      assert.deepEqual(settings(), before);

      const historical = await s.call(
        'GET', '/api/operator/me',
        {
          headers: {
            'x-admin-key': original.json.token
          }
        }
      );

      assert.equal(historical.status, 200);

      assert.equal((await s.call(
        'GET', '/api/operator/me',
        { headers: individual }
      )).status, 200);

      assert.equal((await sharedLogin(s)).status, 200);
    } finally {
      database.exec(
        'DROP TRIGGER synthetic_generation_failure'
      );
    }
  } finally {
    database?.close();
    await s.stop();
  }
});test('Emergency access preserves MFA and rejects replayed codes', async () => {
  const secret = 'JBSWY3DPEHPK3PXPJBSWY3DPEHPK3PXP';

  const s = await startServer({
    OPERATOR_TOTP_SECRET: secret,
    OPERATOR_SHARED_KEY_BREAK_GLASS: '1'
  });

  const { default: Database } = await import('better-sqlite3');
  let database;

  try {
    database = new Database(s.dbPath);

    database.prepare(`
      INSERT INTO platform_settings
        (key, value, updated_by, updated_at)
      VALUES (?, ?, ?, ?)
    `).run(
      'shared_key_human_login',
      'retired',
      'synthetic-test',
      new Date().toISOString()
    );

    const authenticate = code => s.call(
      'POST',
      '/api/operator/login',
      { body: { key: s.adminKey, code } }
    );

    const missing = await authenticate('');
    assert.equal(missing.status, 401);
    assert.equal(missing.json.code_required, true);
    assert.equal(missing.json.token, undefined);

    const malformed = await authenticate('invalid');
    assert.equal(malformed.status, 401);
    assert.equal(malformed.json.token, undefined);

    const code = totp(secret);
    const valid = await authenticate(code);

    assert.equal(valid.status, 200);
    assert.equal(valid.json.mfa, true);
    assert.ok(valid.json.token);

    const replay = await authenticate(code);
    assert.equal(replay.status, 401);
    assert.equal(replay.json.token, undefined);

    const access = await s.call(
      'GET',
      '/api/operator/me',
      {
        headers: {
          'x-admin-key': valid.json.token
        }
      }
    );

    assert.equal(access.status, 200);

    const rawKey = await s.call(
      'GET',
      '/api/operator/me',
      { headers: { 'x-admin-key': s.adminKey } }
    );

    assert.equal(rawKey.status, 401);
  } finally {
    database?.close();
    await s.stop();
  }
});test('Emergency configuration mismatch fails closed', async () => {
  const { default: Database } = await import('better-sqlite3');
  const s = await startServer({
    OPERATOR_SHARED_KEY_BREAK_GLASS: '0'
  });

  let database;

  try {
    const original = await sharedLogin(s);
    assert.equal(original.status, 200);

    database = new Database(s.dbPath);

    const updateMode = database.prepare(`
      UPDATE platform_settings
      SET value = ?
      WHERE key = 'shared_key_break_glass_mode'
    `);

    const access = token => s.call(
      'GET',
      '/api/operator/me',
      { headers: { 'x-admin-key': token } }
    );

    for (const mode of ['enabled', 'invalid', '']) {
      assert.equal(updateMode.run(mode).changes, 1);

      assert.equal(
        (await access(original.json.token)).status,
        401
      );

      const denied = await sharedLogin(s);

      assert.equal(denied.status, 503);
      assert.equal(
        denied.json.error_code,
        'OPERATOR_AUTH_UNAVAILABLE'
      );
      assert.equal(denied.json.token, undefined);

      assert.equal(
        (await access(s.adminKey)).status,
        200
      );
    }

    updateMode.run('disabled');

    assert.equal((await sharedLogin(s)).status, 200);
  } finally {
    database?.close();
    await s.stop();
  }
});test('Founder status accurately reports shared authentication availability', async () => {
  const { default: Database } = await import('better-sqlite3');
  const s = await startServer();
  let database;

  try {
    const status = () => s.call(
      'GET',
      '/api/operator/founder-identity',
      { headers: { 'x-admin-key': s.adminKey } }
    );

    const initial = await status();

    assert.equal(initial.status, 200);
    assert.equal(initial.json.shared_key_human_login, 'enabled');
    assert.equal(initial.json.break_glass_active, false);

    database = new Database(s.dbPath);

    const write = database.prepare(`
      INSERT INTO platform_settings
        (key, value, updated_by, updated_at)
      VALUES (?, ?, ?, ?)
      ON CONFLICT(key) DO UPDATE SET value = excluded.value
    `);

    const set = (key, value) => write.run(
      key,
      value,
      'synthetic-test',
      new Date().toISOString()
    );

    set(
      'shared_key_session_generation',
      crypto.randomBytes(32).toString('hex')
    );

    set('shared_key_human_login', 'retired');

    const retired = await status();

    assert.equal(retired.status, 200);
    assert.equal(retired.json.shared_key_human_login, 'retired');
    assert.equal(retired.json.break_glass_active, false);

    set('shared_key_human_login', 'invalid');

    const invalid = await status();

    assert.equal(invalid.status, 200);
    assert.equal(invalid.json.shared_key_human_login, 'unavailable');

    set('shared_key_human_login', 'enabled');
    set('shared_key_break_glass_mode', 'enabled');

    const mismatch = await status();

    assert.equal(mismatch.status, 200);
    assert.equal(mismatch.json.shared_key_human_login, 'unavailable');
    assert.equal(mismatch.json.break_glass_active, false);

    set('shared_key_break_glass_mode', 'disabled');

    const restored = await status();

    assert.equal(restored.status, 200);
    assert.equal(restored.json.shared_key_human_login, 'enabled');
  } finally {
    database?.close();
    await s.stop();
  }
});