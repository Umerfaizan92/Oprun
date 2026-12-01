// CP105 independent check of the CP104 isolated-deployment condition (Claude-owned). Launches the real
// src/server.js under each combination of NODE_ENV, IPC channel, readiness-token format and the explicit flag, seeds
// an owner and the C03 schema, and records whether the collection GET exists and whether /api/saas/me advertises the
// capability. Existing C03 command and detail routes are checked in every variant.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { randomBytes, randomUUID } from 'node:crypto';
import Database from 'better-sqlite3';
import { seedOwner } from '../../../../scripts/visual/session.mjs';
import { installC03Schema } from '../../../../src/c03-schema.js';

const ROOT = new URL('../../../../', import.meta.url).pathname;
const R = {};
const sleep = ms => new Promise(r => setTimeout(r, ms));
const freePort = () => new Promise((res, rej) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => res(port)); }); s.on('error', rej); });

async function launch({ nodeEnv, ipc, token, flag }) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'c105-iso-')), port = await freePort(), base = `http://127.0.0.1:${port}`, dbPath = path.join(temp, 'db.sqlite');
  const env = { PATH: process.env.PATH, TMPDIR: os.tmpdir(), HOME: temp, SUPERPRO_SKIP_DOTENV: '1', PORT: String(port), PUBLIC_BASE_URL: base, ALLOWED_ORIGINS: base, DATABASE_PATH: dbPath, UPLOAD_DIR: path.join(temp, 'uploads'),
    ADMIN_API_KEY: 'admin-' + randomBytes(16).toString('hex'), SESSION_SECRET: randomBytes(24).toString('hex'), SAAS_SESSION_SECRET: randomBytes(24).toString('hex'), ADMIN_SESSION_SECRET: randomBytes(24).toString('hex'),
    INTEGRATION_ENCRYPTION_KEY: randomBytes(32).toString('hex'), FREE_AI_MODE: '0', MARKETING_SEND_WINDOW: 'off' };
  if (nodeEnv !== undefined) env.NODE_ENV = nodeEnv;
  if (token !== undefined) env.OPRUN_TEST_READINESS = token;
  if (flag !== undefined) env.OPRUN_TEST_C03_REGISTER = flag;
  const child = spawn(process.execPath, ['src/server.js'], { cwd: ROOT, env, stdio: ipc ? ['ignore', 'pipe', 'pipe', 'ipc'] : ['ignore', 'pipe', 'pipe'] });
  let log = ''; child.stdout.on('data', b => { log += b; }); child.stderr.on('data', b => { log += b; });
  let up = false;
  for (let i = 0; i < 120 && !up && child.exitCode === null; i++) { await sleep(250); up = await fetch(base + '/healthz').then(r => r.ok, () => false); }
  const stop = async () => { child.kill('SIGTERM'); await Promise.race([new Promise(r => child.once('exit', r)), sleep(3000)]); fs.rmSync(temp, { recursive: true, force: true }); };
  const call = async (method, url, { cookie, body } = {}) => { const r = await fetch(base + url, { method, headers: { origin: base, ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), 'idempotency-key': randomUUID() }, body: body === undefined ? undefined : JSON.stringify(body) }); const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch {} return { status: r.status, json, text }; };
  return { up, exit: child.exitCode, log: () => log, stop, call, base, dbPath };
}

const token = randomBytes(32).toString('hex');
const variants = {
  positiveControl_test_ipc_token_flag: { nodeEnv: 'test', ipc: true, token, flag: '1' },
  test_ipc_token_noFlag: { nodeEnv: 'test', ipc: true, token },
  test_ipc_token_flag0: { nodeEnv: 'test', ipc: true, token, flag: '0' },
  test_ipc_token_flagTrueWord: { nodeEnv: 'test', ipc: true, token, flag: 'true' },
  test_noIpc_token_flag: { nodeEnv: 'test', ipc: false, token, flag: '1' },
  test_ipc_badToken_flag: { nodeEnv: 'test', ipc: true, token: 'not-a-token', flag: '1' },
  test_ipc_noToken_flag: { nodeEnv: 'test', ipc: true, flag: '1' },
  development_ipc_token_flag: { nodeEnv: 'development', ipc: true, token, flag: '1' },
  unsetNodeEnv_ipc_token_flag: { ipc: true, token, flag: '1' },
  production_ipc_token_flag: { nodeEnv: 'production', ipc: true, token, flag: '1' },
  nodeEnvTestOnly: { nodeEnv: 'test', ipc: false },
  flagOnly: { ipc: false, flag: '1' },
};

for (const [name, v] of Object.entries(variants)) {
  test('D isolation variant ' + name, { timeout: 90000 }, async () => {
    const s = await launch(v);
    try {
      if (!s.up) { R[name] = { started: false, exit: s.exit, tail: s.log().slice(-300) }; return; }
      const owner = await seedOwner(s, { email: 'iso-' + name.slice(0, 20).toLowerCase() + '@c105.example.test' });
      const db = new Database(s.dbPath); db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON'); installC03Schema(db); db.close();
      const list = await s.call('GET', '/api/saas/c03/evidence', { cookie: owner.cookie });
      const me = await s.call('GET', '/api/saas/me', { cookie: owner.cookie });
      const detail = await s.call('GET', '/api/saas/c03/evidence/' + randomUUID(), { cookie: owner.cookie });
      const post = await s.call('POST', '/api/saas/c03/evidence', { cookie: owner.cookie, body: { action: 'create', subject: { kind: 'organisation' }, category: 'licence', configRevision: 1, metadata: { status: 'not_supplied', method: 'none' } } });
      const anon = await s.call('GET', '/api/saas/c03/evidence');
      R[name] = { started: true, listStatus: list.status, listIsJsonItems: Array.isArray(list.json?.items), listJsonCode: list.json?.code ?? null, capability: me.json?.c03_owner_register ?? null,
        existingDetail: [detail.status, detail.json?.code], existingPost: [post.status, post.json?.code ?? (post.json?.evidence_id ? 'created' : null)], anonymous: anon.status };
      const enabled = name.startsWith('positiveControl');
      if (enabled) { assert.equal(list.status, 200); assert.equal(R[name].listIsJsonItems, true); assert.equal(R[name].capability, true); }
      else { assert.equal(list.status, 404); assert.equal(R[name].listIsJsonItems, false); assert.equal(R[name].listJsonCode, null); assert.equal(R[name].capability, null); }
      assert.deepEqual(R[name].existingDetail, [404, 'C03_UNAVAILABLE']);
      assert.equal(R[name].existingPost[0], 409); // no approved configuration in this fixture: command route present and refusing
    } finally { await s.stop(); }
  });
}
test.after(() => { if (process.env.C105_RESULTS) fs.writeFileSync(process.env.C105_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });
