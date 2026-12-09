// CENTRAL-271: synthetic test workspaces are enforced by the database and gated to the individual Founder.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import express from 'express';
import Database from 'better-sqlite3';
import { installTestMode } from '../src/test-mode.js';

const db = new Database(':memory:');
db.pragma('foreign_keys = ON');
db.exec(`CREATE TABLE organisations(id TEXT PRIMARY KEY,name TEXT,display_name TEXT,slug TEXT,created_at TEXT,updated_at TEXT);
  CREATE TABLE organisation_subscriptions(organisation_id TEXT PRIMARY KEY REFERENCES organisations(id),plan_id TEXT,status TEXT,payment_status TEXT,trial_ends_at TEXT,created_at TEXT,updated_at TEXT);
  CREATE TABLE users(id TEXT PRIMARY KEY,email TEXT UNIQUE,full_name TEXT,password_hash TEXT,password_salt TEXT,email_verified INTEGER,phone_verified INTEGER,created_at TEXT,updated_at TEXT);
  CREATE TABLE memberships(organisation_id TEXT REFERENCES organisations(id),user_id TEXT REFERENCES users(id),role TEXT,created_at TEXT);
  CREATE TABLE user_sessions(id TEXT PRIMARY KEY,user_id TEXT REFERENCES users(id) ON DELETE CASCADE,token_hash TEXT);
  CREATE TABLE customers(id TEXT PRIMARY KEY,organisation_id TEXT REFERENCES organisations(id),name TEXT,email TEXT,phone TEXT,email_verified INTEGER);
  CREATE TABLE organisation_integrations(id TEXT PRIMARY KEY,organisation_id TEXT,provider TEXT,secret TEXT);
  CREATE TABLE platform_invoices(id TEXT PRIMARY KEY,organisation_id TEXT,total_cents INTEGER);
  INSERT INTO organisations(id,name) VALUES ('org-real','Real Co');
  INSERT INTO users(id,email) VALUES ('u-real','owner@realco.com.au');`);
const env = {}, audit = [];
let role = 'founder', codeOk = true;
const platformIdentity = {
  identity: (req, _res, next) => { req.platform = { id: 'founder-1', role }; next(); },
  isIndividualFounder: (req) => req.platform.role === 'founder',
  founderStepUp: (req) => (codeOk && req.body?.code === '123456' ? { id: 'founder-1' } : null),
  log: (...a) => audit.push(a),
};
const app = express(); app.use(express.json());
installTestMode(app, { db, env, platformIdentity, hashPassword: (p, s) => crypto.scryptSync(p, s, 32).toString('hex') });
const server = app.listen(0); const base = `http://127.0.0.1:${server.address().port}`;
const call = (method, path, body) => fetch(base + path, { method, headers: { 'content-type': 'application/json' }, body: body ? JSON.stringify(body) : undefined }).then(async (r) => ({ status: r.status, body: await r.json() }));
test.after(() => server.close());

test('test workspaces are off unless enabled, and Founder-only with a fresh code', async () => {
  assert.equal((await call('GET', '/api/operator/test-mode')).status, 404);
  env.OPRUN_PRODUCTION_TEST_MODE = '1';
  role = 'finance'; assert.equal((await call('GET', '/api/operator/test-mode')).status, 403); role = 'founder';
  assert.equal((await call('POST', '/api/operator/test-mode/workspaces', { name: 'Demo', code: '000000' })).status, 401);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM organisations').get().n, 1, 'nothing was created without the code');
});

test('a provisioned workspace is synthetic and the database keeps it that way', async () => {
  const r = await call('POST', '/api/operator/test-mode/workspaces', { name: 'Demo', code: '123456', purpose: 'Release rehearsal' });
  assert.equal(r.status, 201); const org = r.body.organisation_id;
  assert.match(r.body.sign_in.email, /@oprun-test\.invalid$/);
  assert.ok((await call('GET', '/api/operator/test-mode')).body.workspaces.some((w) => w.id === org && w.members === 1));
  const add = (id, email, phone, o = org) => db.prepare('INSERT INTO customers(id,organisation_id,name,email,phone,email_verified) VALUES (?,?,?,?,?,1)').run(id, o, 'C', email, phone);
  add('c1', 'buyer@example.com', '+1 202 555 0123');
  assert.throws(() => add('c2', 'someone@gmail.com', null), /synthetic contact/);
  assert.throws(() => add('c3', null, '+61 412 345 678'), /synthetic contact/);
  assert.throws(() => db.prepare('UPDATE customers SET email=? WHERE id=?').run('real@outlook.com', 'c1'), /synthetic contact/);
  add('c4', 'real@gmail.com', '+61412345678', 'org-real');
  assert.throws(() => db.prepare("INSERT INTO organisation_integrations VALUES ('i1',?,'stripe','x')").run(org), /provider credentials/);
  assert.throws(() => db.prepare("INSERT INTO platform_invoices VALUES ('p1',?,4900)").run(org), /invoices/);
  db.prepare("INSERT INTO platform_invoices VALUES ('p2','org-real',4900)").run();
  assert.throws(() => db.prepare("INSERT INTO memberships VALUES (?,'u-real','staff',NULL)").run(org), /cannot share/);
  const testUser = db.prepare('SELECT user_id FROM memberships WHERE organisation_id=?').get(org).user_id;
  assert.throws(() => db.prepare("INSERT INTO memberships VALUES ('org-real',?,'staff',NULL)").run(testUser), /cannot share/);
  assert.throws(() => db.prepare("UPDATE users SET email='me@gmail.com' WHERE id=?").run(testUser), /synthetic address/);
  db.prepare("INSERT INTO user_sessions VALUES ('s1',?,'h1')").run(testUser);
  assert.equal((await call('POST', `/api/operator/test-mode/workspaces/${org}/revoke`, { code: '123456' })).body.sessions_ended, 1);
  assert.equal((await call('POST', '/api/operator/test-mode/workspaces/org-real/cleanup', { code: '123456' })).status, 404, 'a real workspace can never be cleaned up here');
  const c = await call('POST', `/api/operator/test-mode/workspaces/${org}/cleanup`, { code: '123456' });
  assert.equal(c.status, 200);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM organisations WHERE id=?').get(org).n, 0);
  assert.equal(db.prepare('SELECT COUNT(*) n FROM users WHERE id=?').get(testUser).n, 0);
  assert.equal(db.prepare("SELECT COUNT(*) n FROM customers WHERE organisation_id='org-real'").get().n, 1, 'real records are untouched');
  assert.equal(db.prepare("SELECT COUNT(*) n FROM users WHERE id='u-real'").get().n, 1);
  assert.deepEqual(audit.map((a) => a[1]), ['test_mode.workspace_created', 'test_mode.access_revoked', 'test_mode.workspace_removed']);
});
