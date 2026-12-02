// Starts the real server on an OS-assigned loopback port with a throwaway database and synthetic secrets, for live security tests.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { randomBytes } from 'node:crypto';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
export async function startServer(extraEnv = {}) {
  const port = Number(extraEnv.PORT ?? 0);
  if(!Number.isInteger(port)||port<0||port>65535)throw new TypeError('invalid test port');
  const fixedBase = port ? `http://127.0.0.1:${port}` : null;
  const temp = fs.mkdtempSync(path.join(os.tmpdir(), 'sp-tenant-'));
  const database = extraEnv.DATABASE_PATH ?? path.join(temp, 'db.sqlite');
  const readiness = randomBytes(32).toString('hex');
  const adminKey = 'admin-' + randomBytes(16).toString('hex');
  const child = spawn(process.execPath, ['src/server.js'], {
    cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe', 'ipc'],
    env: {
      PATH: process.env.PATH, TMPDIR: os.tmpdir(), HOME: temp, ...(fixedBase ? { PUBLIC_BASE_URL: fixedBase, ALLOWED_ORIGINS: fixedBase } : {}),
      DATABASE_PATH: database, UPLOAD_DIR: path.join(temp, 'uploads'), ADMIN_API_KEY: adminKey,
      SESSION_SECRET: randomBytes(24).toString('hex'), SAAS_SESSION_SECRET: randomBytes(24).toString('hex'), ADMIN_SESSION_SECRET: randomBytes(24).toString('hex'),
      INTEGRATION_ENCRYPTION_KEY: randomBytes(32).toString('hex'), FREE_AI_MODE: '0', MARKETING_SEND_WINDOW: 'off', NODE_ENV: 'test',
      ...(process.env.OPRUN_TEST_STRIPE_COMPAT === '1' ? { OPRUN_TEST_STRIPE_COMPAT: '1' } : {}), ...extraEnv,
      PORT:String(port), OPRUN_TEST_READINESS:readiness, SUPERPRO_SKIP_DOTENV:'1',
    }
  });
  let log = '';
  const collect = b => { log += b; };
  child.stdout.on('data',collect);
  child.stderr.on('data',collect);
  const stopped = new Promise(resolve=>child.once('close',resolve));
  let cleanup;
  const stop = () => cleanup ??= (async()=>{
    child.kill('SIGTERM');
    const force=setTimeout(()=>child.kill('SIGKILL'),3000);
    try {await stopped;} finally {clearTimeout(force);}
    fs.rmSync(temp,{recursive:true,force:true});
  })();
  let timer;
  let selectedPort;
  try {
    selectedPort=await new Promise((resolve,reject)=>{
      timer=setTimeout(()=>reject(new Error('test server readiness timed out')),22500);
      child.once('error',reject);
      child.once('close',()=>reject(new Error('server exited')));
      child.on('message',message=>{
        if(message?.type==='oprun-test-listening'&&message.readiness===readiness&&
           Number.isInteger(message.port)&&message.port>0&&message.port<=65535&&(!port||port===message.port)){
          resolve(message.port);
        }
      });
    });
  } catch(cause) {
    await stop();
    const error=new Error(cause.message+':\n'+log.slice(-1500),{cause});
    if (/Error: listen EADDRINUSE:/.test(log)) error.code='EADDRINUSE';
    throw error;
  } finally {clearTimeout(timer);}
  const base=`http://127.0.0.1:${selectedPort}`;
  const call = async (method, url, { cookie, body, headers = {} } = {}) => {
    const r = await fetch(base + url, { method, redirect: 'manual', headers: { origin: base, ...(cookie ? { cookie } : {}), ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers, connection:'close' }, body: body === undefined ? undefined : JSON.stringify(body) });
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, json, text };
  };
  return { base, call, stop, dbPath:database, adminKey, temp, log: () => log };
}
