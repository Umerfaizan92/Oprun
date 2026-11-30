// Starts the real server on a free port with a throwaway database and synthetic secrets, for live security tests.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import net from 'node:net';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, () => { const { port } = s.address(); s.close(() => resolve(port)); }); s.on('error', reject); });

export async function startServer(extraEnv = {}) {
  for (let attempt = 0; ; attempt++) {
    try { return await launch(extraEnv); }
    catch (error) {
      if (extraEnv.PORT !== undefined || error.code !== 'EADDRINUSE' || attempt >= 2) throw error;
    }
  }
}

async function launch(extraEnv) {
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-tenant-'));
  const port = extraEnv.PORT === undefined ? await freePort() : Number(extraEnv.PORT), base = `http://127.0.0.1:${port}`, dbPath = path.join(temp, 'db.sqlite');
  const readiness = randomBytes(32).toString('hex');
  const adminKey = 'admin-' + randomBytes(16).toString('hex');
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: {
      PATH: process.env.PATH, TMPDIR: os.tmpdir(), HOME: temp, SUPERPRO_SKIP_DOTENV: '1', PORT: String(port), NODE_ENV: 'test', OPRUN_TEST_READINESS: readiness, PUBLIC_BASE_URL: base, ALLOWED_ORIGINS: base,
      DATABASE_PATH: dbPath, UPLOAD_DIR: path.join(temp, 'uploads'), ADMIN_API_KEY: adminKey,
      SESSION_SECRET: randomBytes(24).toString('hex'), SAAS_SESSION_SECRET: randomBytes(24).toString('hex'), ADMIN_SESSION_SECRET: randomBytes(24).toString('hex'),
      INTEGRATION_ENCRYPTION_KEY: randomBytes(32).toString('hex'), FREE_AI_MODE: '0', MARKETING_SEND_WINDOW: 'off',
      ...(process.env.OPRUN_TEST_STRIPE_COMPAT === '1' ? { OPRUN_TEST_STRIPE_COMPAT: '1' } : {}), ...extraEnv
    }
  });
  let log = ''; child.stdout.on('data', (b) => { log += b; }); child.stderr.on('data', (b) => { log += b; });
  let up = false;
  child.on('message', message => {
    if (message?.type === 'oprun-test-listening' && message.readiness === readiness && message.port === port) up = true;
  });
  for (let i = 0; i < 150 && !up; i++) {
    if (child.exitCode !== null || child.signalCode !== null) {
      fs.rmSync(temp, {recursive:true,force:true});
      const error = new Error('server exited:\n' + log.slice(-1500));
      if (/Error: listen EADDRINUSE:/.test(log)) error.code = 'EADDRINUSE';
      throw error;
    }
    await sleep(150);
  }
  if (!up || child.exitCode !== null || child.signalCode !== null) {
    child.kill('SIGTERM');
    throw new Error('server not healthy:\n' + log.slice(-1500));
  }
  const call = async (method, url, { cookie, body, headers = {} } = {}) => {
    const r = await fetch(base + url, { method, redirect: 'manual', headers: { origin: base, ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers, connection:'close' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, json, text };
  };
  const stop = async () => { child.kill('SIGTERM'); await Promise.race([new Promise((r) => child.once('exit', r)), sleep(3000)]); fs.rmSync(temp, { recursive: true, force: true }); };
  return { base, call, stop, dbPath, adminKey, temp, log: () => log };
}

