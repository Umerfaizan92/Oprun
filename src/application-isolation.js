import fs from 'node:fs';
import path from 'node:path';
import { randomBytes } from 'node:crypto';
import { networkInterfaces } from 'node:os';
import { syncBuiltinESMExports } from 'node:module';
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import dns from 'node:dns';
import udp from 'node:dgram';
import child from 'node:child_process';
import workers from 'node:worker_threads';
import timers from 'node:timers';
import timerPromises from 'node:timers/promises';

const mode = 'application-v1';
const allowedSettings = new Set([
  'OPRUN_ISOLATION_MODE', 'OPRUN_ISOLATION_ID', 'OPRUN_TEST_READINESS', 'SUPERPRO_ISOLATED_PREVIEW',
  'SUPERPRO_SKIP_DOTENV', 'DATABASE_PATH', 'UPLOAD_DIR', 'PORT', 'NODE_ENV', 'PATH',
  'LANG', 'LC_ALL', 'TZ', 'PREVIEW_ALLOW_SIGNUP',
  'BACKUP_DISABLED', 'OBJECT_STORAGE_MODE', 'JOBS_DISABLED', 'SMS_VERIFICATION_ENABLED', 'FREE_AI_MODE',
]);
const fixedSettings = {
  BACKUP_DISABLED: '1', OBJECT_STORAGE_MODE: 'disk', JOBS_DISABLED: '1',
  SMS_VERIFICATION_ENABLED: '0', FREE_AI_MODE: '1', SUPERPRO_SKIP_DOTENV: '1',
};
const sessionSettings = ['ADMIN_API_KEY', 'SESSION_SECRET', 'SAAS_SESSION_SECRET', 'ADMIN_SESSION_SECRET', 'INTEGRATION_ENCRYPTION_KEY', 'PREVIEW_BUSINESS_PASSWORD'];
const fixedReads = new Set([
  '/', '/saas', '/saas/', '/saas/workspace', '/office/', '/office/sign-in',
  '/api/health', '/api/public/preview-status', '/api/public/isolation-readiness',
  '/api/saas/me', '/api/saas/access/me', '/api/saas/my-organisations', '/api/saas/legal',
  '/api/saas/registration/countries', '/api/saas/pipeline/booking', '/api/saas/work-orders', '/api/saas/stock',
]);
const workforceReads = new Set(['workforce-public-preview', 'workforce-portrait', 'workforce-intro', 'workforce-intro-captions', 'workspace-onboarding-video', 'workspace-onboarding-captions', 'workforce-video', 'workforce-captions']);
const demoMedia = /^\/saas\/(?:oprun-reel\.mp4|media\/demos\/(?:(?:command-centre|finance|oprun-overview|business-sign-in|oprun-brand)\.(?:webm|mp4|vtt)|feature-reel\.vtt))$/;
const workforceVideos = new Set(['workforce-intro', 'workspace-onboarding-video', 'workforce-video']);
const localWrites = new Set(['/api/saas/login', '/api/saas/logout', '/api/saas/legal/accept']);
const signupWrites = new Set(['/api/saas/registration/start', '/api/saas/registration/resend', '/api/saas/registration/verify']);
const staticAsset = /^\/(?:saas|office|assets)\/(?:[A-Za-z0-9_-]+\/)*[A-Za-z0-9_.-]+\.(?:html|js|css|woff2?|png|jpe?g|svg|ico|webp)$/;
const bundledAsset = /^\/saas\/__b\/[A-Za-z0-9_.-]+\.(?:js|css)$/;
const csp = "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self'; connect-src 'self'; media-src 'self' blob:; frame-src 'self'; frame-ancestors 'none'; form-action 'self'; object-src 'none'; base-uri 'self'";
let isolation = null;

export function isolationBlocked() {
  return Object.assign(new Error('External effects are disabled by application isolation.'), { code: 'APPLICATION_ISOLATION_BLOCKED', status: 403 });
}

export function applicationIsolation() {
  if (!isolation && process.env.OPRUN_ISOLATION_MODE !== undefined) throw isolationBlocked();
  return isolation;
}

function refuse(reason) {
  throw new Error('Application isolation startup refused: ' + reason);
}

function proveHostBoundary() {
  if (process.platform !== 'linux' || process.getuid?.() === 0) refuse('an ordinary Linux user is required.');
  try {
    const status = fs.readFileSync('/proc/self/status','utf8');
    const interfaces = Object.keys(networkInterfaces());
    const deviceLines = fs.readFileSync('/proc/net/dev','utf8').split('\n').slice(2).filter(line => line.trim());
    if (interfaces.length !== 1 || interfaces[0] !== 'lo' ||
        deviceLines.length !== 1 || !/^\s*lo:/.test(deviceLines[0]) ||
        !/^CapEff:\s+0+$/m.test(status)) throw new Error();
    const mount = fs.readFileSync('/proc/self/mountinfo','utf8').split('\n').find(line => line.split(' ')[4] === '/tmp');
    const type = fs.statfsSync('/tmp').type;
    if (!mount || ![0xef53, 0x58465342, 0x9123683e].includes(type)) throw new Error();
  } catch {
    refuse('loopback-only networking, dropped capabilities and a disk-backed /tmp mount are required.');
  }
}

function fenceExternalEffects() {
  const refuseEffect = () => { throw isolationBlocked(); };
  globalThis.fetch = async () => { throw isolationBlocked(); };
  for (const [module, methods] of [
    [net, ['connect','createConnection']], [tls, ['connect']],
    [http, ['get','request']], [https, ['get','request']], [http2, ['connect']],
    [udp, ['createSocket']], [child, ['exec','execFile','execFileSync','execSync','fork','spawn','spawnSync']],
    [workers, ['Worker']],
  ]) for (const method of methods) module[method] = refuseEffect;
  net.Socket.prototype.connect = refuseEffect;
  child.ChildProcess.prototype.spawn = refuseEffect;
  const lookupLiteral = dns.lookup;
  // DNS can initiate UDP independently of HTTP and TCP.
  for (const module of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) {
    for (const method of Object.getOwnPropertyNames(module).concat(['resolve','reverse'])) {
      if (!/^(?:lookup|resolve|reverse)/.test(method) || typeof module[method] !== 'function') continue;
      module[method] = module === dns.promises || module === dns.promises.Resolver.prototype
        ? globalThis.fetch : refuseEffect;
    }
  }
  // Node uses the lookup API for a listener host even when it is numeric.
  // The literal path does not consult a resolver.
  dns.lookup = (host,...args) => {
    if (host !== '127.0.0.1') throw isolationBlocked();
    return lookupLiteral(host,...args);
  };
  const listen = net.Server.prototype.listen;
  net.Server.prototype.listen = function listenLoopback(port, host, ...rest) {
    if (!Number.isInteger(port) || port < 0 || port > 65535 || host !== '127.0.0.1') throw isolationBlocked();
    return listen.call(this, port, host, ...rest);
  };
  const inertInterval = () => {
    const handle = timers.setTimeout(() => {}, 0);
    timers.clearTimeout(handle);
    return handle;
  };
  globalThis.setInterval = timers.setInterval = inertInterval;
  timerPromises.setInterval = async function* isolatedInterval() {};
  syncBuiltinESMExports();
}

// Called before loading application, storage or provider modules. A fresh
// identity deliberately cannot open a prior database or persisted credential store.
export function startApplicationIsolation() {
  const env = process.env;
  if (env.OPRUN_ISOLATION_MODE === undefined) return null;
  if (isolation) return isolation;
  const id = env.OPRUN_ISOLATION_ID;
  if (env.OPRUN_ISOLATION_MODE !== mode || env.SUPERPRO_ISOLATED_PREVIEW !== '1' ||
      env.NODE_ENV !== 'test' || !/^[a-f0-9]{32}$/.test(id || '')) refuse('explicit synthetic identity and test mode are required.');
  const unexpected = Object.keys(env).filter(key => !allowedSettings.has(key));
  const conflicts = Object.keys(fixedSettings).filter(key => env[key] !== undefined && env[key] !== fixedSettings[key]);
  if (unexpected.length || conflicts.length) {
    // Environment names from an untrusted launch are not written into logs.
    refuse('unapproved or conflicting settings are present.');
  }
  if (env.PREVIEW_ALLOW_SIGNUP !== undefined && !['0','1'].includes(env.PREVIEW_ALLOW_SIGNUP)) refuse('invalid synthetic signup setting.');
  if (!/^\d{1,5}$/.test(env.PORT || '') || Number(env.PORT) > 65535 ||
      (Number(env.PORT) === 0 && (env.PORT !== '0' || !process.connected || !/^[a-f0-9]{64}$/.test(env.OPRUN_TEST_READINESS || '')))) refuse('an approved loopback listener configuration is required.');
  const root = '/tmp/oprun-isolated-' + id;
  if (env.DATABASE_PATH !== root + '/synthetic.sqlite' || env.UPLOAD_DIR !== root + '/uploads') {
    refuse('database and uploads must use the fresh synthetic storage identity.');
  }
  proveHostBoundary();
  try {
    fs.mkdirSync(root, { mode: 0o700 });
    if (fs.realpathSync(root) !== root) throw new Error();
    for (const name of ['home','uploads','tmp']) fs.mkdirSync(path.join(root,name), { mode: 0o700 });
  } catch { refuse('could not create a fresh private synthetic storage directory.'); }
  fenceExternalEffects();
  Object.assign(env, fixedSettings, { HOME: root + '/home', TMPDIR: root + '/tmp' });
  for (const key of sessionSettings) env[key] = randomBytes(32).toString('hex');
  isolation = Object.freeze({ mode, signup: env.PREVIEW_ALLOW_SIGNUP === '1',
    databasePath: root + '/synthetic.sqlite', uploadRoot: root + '/uploads' });
  return isolation;
}


export function assertApplicationStorage(databasePath, uploadRoot) {
  const policy = applicationIsolation();
  if (!policy) return;
  if (databasePath !== policy.databasePath || uploadRoot !== undefined && uploadRoot !== policy.uploadRoot) {
    throw isolationBlocked();
  }
  for (const file of [databasePath, databasePath + '-wal', databasePath + '-shm', databasePath + '-journal']) {
    let info;
    try { info = fs.lstatSync(file); } catch (error) {
      if (error.code === 'ENOENT') continue;
      throw isolationBlocked();
    }
    if (!info.isFile() || info.uid !== process.getuid() || info.nlink !== 1) throw isolationBlocked();
  }
  for (const dir of [path.dirname(databasePath), policy.uploadRoot]) {
    if (fs.realpathSync(dir) !== dir || !fs.statSync(dir).isDirectory()) throw isolationBlocked();
  }
}

function assetExists(root, pathname) {
  if (!staticAsset.test(pathname) && !demoMedia.test(pathname) && pathname !== '/saas/media/signature/earth-1440.avif') return false;
  try {
    const filename = path.join(root, pathname);
    return fs.realpathSync(filename) === filename && fs.statSync(filename).isFile();
  } catch { return false; }
}

export function installIsolationRoutes(app, { root, port, policy }) {
  if (!policy) return;
  const origin = 'http://127.0.0.1:' + port;
  const authority = '127.0.0.1:' + port;
  app.use((req,res,next) => {
    res.setHeader('Content-Security-Policy',csp);
    res.setHeader('Cache-Control','no-store');
    res.setHeader('Referrer-Policy','no-referrer');
    const pathname = req.originalUrl.split('?')[0];
    const method = req.method;
    const read = method === 'GET' || method === 'HEAD';
    let workforce = false;
    if (pathname === '/api/saas/ai/threads' && req.originalUrl.includes('?')) {
      const query = new URLSearchParams(req.originalUrl.slice(pathname.length + 1));
      const views = query.getAll('view');
      const formats = query.getAll('format');
      const validFormat = formats.length === 0 ||
        (formats.length === 1 && formats[0] === 'mp4' && workforceVideos.has(views[0]));
      workforce = views.length === 1 && workforceReads.has(views[0]) && validFormat &&
        [...query.keys()].every(key => key === 'view' || key === 'agent' || key === 'format') &&
        query.getAll('agent').length <= 1;
    }
    const allowed = read && (fixedReads.has(pathname) || bundledAsset.test(pathname) || assetExists(root,pathname) || workforce) ||
      method === 'POST' && (localWrites.has(pathname) || policy.signup && signupWrites.has(pathname));
    if (!allowed || req.headers.host !== authority || (req.headers.origin && req.headers.origin !== origin)) {
      return res.status(403).json({ ok: false, code: 'APPLICATION_ISOLATION_BLOCKED' });
    }
    const setHeader = res.setHeader;
    res.setHeader = function isolatedHeader(name,value) {
      const header = String(name).toLowerCase();
      if (header === 'location') {
        let parsed;
        try { parsed = new URL(value,origin); } catch { throw isolationBlocked(); }
        if (parsed.origin !== origin || parsed.username || parsed.password) throw isolationBlocked();
      }
      if (header === 'content-security-policy') value = csp;
      if (header === 'cache-control') value = 'no-store';
      return setHeader.call(this,name,value);
    };
    next();
  });
  app.get('/api/public/isolation-readiness', (_req,res) => res.json({
    ok: true, policy: mode, storage: 'fresh_synthetic', transport: 'deny_outbound',
    worker: 'disabled', signup: policy.signup ? 'synthetic_codes' : 'disabled',
    host_preflight: 'loopback_only_private_scratch', hosted_isolation: 'unverified',
  }));
}

// This module is the server's first dependency. Finish the fence synchronously
// so sibling ESM dependencies cannot load dotenv or capture unfenced transports.
startApplicationIsolation();
