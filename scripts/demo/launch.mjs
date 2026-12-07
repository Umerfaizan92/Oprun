// CENTRAL-149 synthetic demonstration profile launcher.
//
//   node scripts/demo/launch.mjs [--relay-url <private dev tunnel URL>] [--screenshots <dir>] [--server-port 38149] [--gate-port 38150]
//   (laptop-only by default; --public-quick-tunnel [--cloudflared <path>] is the superseded CENTRAL-149 public option)
//
// Starts, on this computer only:
//   1. a fresh synthetic OPRUN server (isolated preview mode, clean environment, outbound fence preloaded, loopback only,
//      new random secrets, storage in a new private /tmp directory that is erased with --erase or at the next reboot);
//   2. the access gate on 127.0.0.1. In private relay mode (--relay-url) it admits only requests forwarded by the
//      owner's private Microsoft Dev Tunnel (no anonymous access; the Microsoft/GitHub sign-in is the authentication)
//      and shows the access card and screenshots only through that tunnel. Without --relay-url it is laptop-only.
//   3. (superseded, opt-in only) --public-quick-tunnel: the CENTRAL-149 Cloudflare quick tunnel with a demo access code.
//      CENTRAL-150/151 withdrew it: do not use it for remote access.
// It then fills the two synthetic workspaces through the normal business workflow and writes the private access card
// (mode 0600) inside the demo directory. Nothing is read from .env, the shell environment or any production system.
// Stop with Ctrl+C (or SIGTERM): the server, gate and tunnel all stop. Add --erase to delete the synthetic data on stop.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import crypto from 'node:crypto';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { createGate } from './gate.mjs';
import { seedDemo } from './seed.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name, fallback) => { const i = args.indexOf(name); return i >= 0 && args[i + 1] ? args[i + 1] : fallback; };
const serverPort = Number(option('--server-port', '38149'));
const gatePort = Number(option('--gate-port', '38150'));
// Private relay mode (CENTRAL-151): --relay-url https://<tunnel>-<port>.<region>.devtunnels.ms
// A private Microsoft Dev Tunnel (hosted separately with `devtunnel host`) forwards to the gate; only the account that
// created the tunnel can pass it. The gate admits only requests forwarded for that host and shows the access card to them.
const relayUrl = option('--relay-url', null);
if (relayUrl && !/^https:\/\/[a-z0-9-]+\.[a-z0-9]+\.devtunnels\.ms$/.test(relayUrl)) {
  console.error('[demo] --relay-url must be the https://...devtunnels.ms address of a private dev tunnel.'); process.exit(2);
}
// A public quick tunnel is never started unless explicitly requested (CENTRAL-150: no unrestricted public endpoint).
const useTunnel = flag('--public-quick-tunnel') && !relayUrl;
const screenshotsDir = option('--screenshots', null);
const cloudflared = option('--cloudflared', path.join(os.homedir(), 'oprun-engineering', 'tools', 'cloudflared', 'cloudflared'));
const MIN_FREE_BYTES = 2 * 1024 ** 3 + 512 * 1024 ** 2; // owner's 2 GiB safety floor plus room for this demo
const log = (m) => process.stdout.write(`[demo] ${m}\n`);

// Disk safety: refuse to start when the disk is near the owner's 2 GiB threshold. Synthetic storage must live under /tmp
// (isolated preview rule); on this laptop /tmp is a small memory-backed tmpfs, so it only needs room for the demo itself.
const free = (dir) => { const s = fs.statfsSync(dir); return s.bavail * s.bsize; };
// Under WSL the Linux disk is a virtual disk file stored on Windows C:, so its own free space is misleading: the
// owner's threshold applies to C: itself when it is mounted.
for (const dir of fs.existsSync('/mnt/c') ? ['/mnt/c', root] : [root]) {
  if (free(dir) < MIN_FREE_BYTES) { console.error(`[demo] refused: less than 2.5 GiB free on ${dir === '/mnt/c' ? 'Windows C:' : 'the disk'}.`); process.exit(2); }
}
if (free('/tmp') < 256 * 1024 ** 2) { console.error('[demo] refused: less than 256 MiB free in /tmp.'); process.exit(2); }

const ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
const groups = (n, size = 5) => Array.from({ length: n }, () => Array.from({ length: size }, () => ALPHABET[crypto.randomInt(ALPHABET.length)]).join('')).join('-');
const hex = () => crypto.randomBytes(32).toString('hex');
const id = crypto.randomBytes(8).toString('hex');
const demoRoot = `/tmp/oprun-demo-${id}`;
fs.mkdirSync(demoRoot, { mode: 0o700 });
for (const d of ['home', 'tmp', 'uploads']) fs.mkdirSync(path.join(demoRoot, d), { mode: 0o700 });
const secrets = {
  access_code: groups(4),
  business_password: `Demo-${groups(4, 4)}`,
  admin_key: hex(),
};
const children = [];
let stopping = false;
function stop(code = 0) {
  if (stopping) return; stopping = true;
  for (const c of children) { try { c.kill('SIGTERM'); } catch { /* already stopped */ } }
  if (flag('--erase')) fs.rmSync(demoRoot, { recursive: true, force: true });
  setTimeout(() => process.exit(code), 500).unref();
}
process.on('SIGINT', () => stop(0));
process.on('SIGTERM', () => stop(0));

// 1. Gate (loopback only).
const gateLog = fs.createWriteStream(path.join(demoRoot, 'gate.log'), { mode: 0o600 });
const card = { business_password: secrets.business_password, admin_key: secrets.admin_key,
  accounts: { alpha_owner: 'owner.alpha@preview.invalid', alpha_employee: 'employee.alpha@preview.invalid', beta_owner: 'owner.beta@preview.invalid' } };
const gate = createGate({ upstreamPort: serverPort, accessCode: secrets.access_code, secret: crypto.randomBytes(32), log: (m) => gateLog.write(`${new Date().toISOString()} ${m}\n`),
  relayHost: relayUrl ? new URL(relayUrl).host : null, card, screenshotsDir });
await new Promise((resolve, reject) => { gate.server.once('error', reject); gate.server.listen(gatePort, '127.0.0.1', resolve); });
log(`gate listening on 127.0.0.1:${gatePort}`);

// 2. Tunnel to the gate only.
let publicUrl = relayUrl;
if (useTunnel) {
  if (!fs.existsSync(cloudflared)) { console.error(`[demo] cloudflared not found at ${cloudflared}. Omit --public-quick-tunnel for laptop-only access.`); stop(2); }
  const tunnelLog = fs.openSync(path.join(demoRoot, 'tunnel.log'), 'a', 0o600);
  const t = spawn(cloudflared, ['tunnel', '--no-autoupdate', '--url', `http://127.0.0.1:${gatePort}`], {
    env: { PATH: process.env.PATH, HOME: path.join(demoRoot, 'home') }, stdio: ['ignore', tunnelLog, 'pipe'] });
  children.push(t);
  publicUrl = await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('the tunnel did not report an address within 60 seconds')), 60000);
    let buf = '';
    t.stderr.on('data', (c) => { buf += c; fs.appendFileSync(path.join(demoRoot, 'tunnel.log'), c);
      const m = /https:\/\/[a-z0-9-]+\.trycloudflare\.com/.exec(buf); if (m) { clearTimeout(timer); resolve(m[0]); } });
    t.on('exit', (code) => { clearTimeout(timer); reject(new Error(`the tunnel stopped (exit ${code})`)); });
  }).catch((e) => { console.error(`[demo] ${e.message}`); stop(3); });
  t.stderr.on('data', (c) => fs.appendFileSync(path.join(demoRoot, 'tunnel.log'), c));
  t.on('exit', (code) => { if (!stopping) { console.error(`[demo] tunnel stopped (exit ${code}); stopping the demo.`); stop(4); } });
  log(`tunnel address ${publicUrl}`);
}

// 3. Server: clean environment, fence preloaded, fresh synthetic storage.
const localGate = `http://127.0.0.1:${gatePort}`, localServer = `http://127.0.0.1:${serverPort}`;
const serverEnv = {
  PATH: process.env.PATH, LANG: 'C.UTF-8', TZ: 'UTC', HOME: path.join(demoRoot, 'home'), TMPDIR: path.join(demoRoot, 'tmp'),
  OPRUN_DEMO_PROFILE: '1', SUPERPRO_ISOLATED_PREVIEW: '1', SUPERPRO_SKIP_DOTENV: '1', PREVIEW_ALLOW_SIGNUP: '0',
  DATABASE_PATH: path.join(demoRoot, 'synthetic.sqlite'), UPLOAD_DIR: path.join(demoRoot, 'uploads'), PORT: String(serverPort),
  PUBLIC_BASE_URL: publicUrl || localGate, ALLOWED_ORIGINS: [publicUrl, localGate, localServer].filter(Boolean).join(','),
  PREVIEW_BUSINESS_PASSWORD: secrets.business_password, ADMIN_API_KEY: secrets.admin_key,
  SESSION_SECRET: hex(), SAAS_SESSION_SECRET: hex(), ADMIN_SESSION_SECRET: hex(), INTEGRATION_ENCRYPTION_KEY: hex(),
  BACKUP_DISABLED: '1', OBJECT_STORAGE_MODE: 'disk', JOBS_DISABLED: '1', SMS_VERIFICATION_ENABLED: '0', FREE_AI_MODE: '1',
};
const serverLog = fs.openSync(path.join(demoRoot, 'server.log'), 'a', 0o600);
const server = spawn(process.execPath, ['--import', './src/demo-fence.js', 'src/server.js'], { cwd: root, env: serverEnv, stdio: ['ignore', serverLog, serverLog] });
children.push(server);
server.on('exit', (code) => { if (!stopping) { console.error(`[demo] server stopped (exit ${code}); see ${demoRoot}/server.log`); stop(5); } });
const deadline = Date.now() + 90000;
for (;;) {
  try { const r = await fetch(`${localServer}/healthz`); if (r.ok) break; } catch { /* starting */ }
  if (Date.now() > deadline) { console.error('[demo] server did not become healthy in 90 seconds.'); stop(6); break; }
  await new Promise((r) => setTimeout(r, 500));
}
log(`server healthy on ${localServer} (loopback only)`);

// 4. Synthetic business data through the normal workflow.
const summary = await seedDemo({ base: localServer, password: secrets.business_password, origin: localServer });
fs.writeFileSync(path.join(demoRoot, 'seed-summary.json'), JSON.stringify(summary, null, 2), { mode: 0o600 });
log(`seeded ${summary.alpha.length} Alpha and ${summary.beta.length} Beta jobs`);

// 5. Private access card (synthetic, per-launch values; invalid after this demo stops).
const base = publicUrl || localGate;
if (relayUrl) log(`private relay mode: credentials are shown only through the private tunnel at ${base}/__demo/card`);
const access = {
  demo_id: id, started_at: new Date().toISOString(), commit: process.env.OPRUN_DEMO_COMMIT || null,
  url: base, local_gate: localGate, local_server: localServer, demo_root: demoRoot, pids: { launcher: process.pid, server: server.pid, tunnel: children[0] !== server ? children[0].pid : null },
  ...secrets,
  accounts: { alpha_owner: 'owner.alpha@preview.invalid', alpha_employee: 'employee.alpha@preview.invalid', beta_owner: 'owner.beta@preview.invalid' },
};
fs.writeFileSync(path.join(demoRoot, 'access.json'), JSON.stringify(access, null, 2), { mode: 0o600 });
fs.writeFileSync(path.join(demoRoot, 'ACCESS.txt'), [
  'OPRUN SYNTHETIC DEMO - PRIVATE ACCESS CARD (per launch; stops working when the demo stops)',
  '',
  `1. Open on your phone:        ${base}`,
  `2. Demo access code:          ${secrets.access_code}`,
  `3. Business sign-in password: ${secrets.business_password}`,
  '   Alpha owner:     owner.alpha@preview.invalid',
  '   Alpha employee:  employee.alpha@preview.invalid',
  '   Beta owner:      owner.beta@preview.invalid',
  `4. Founder Console:           ${base}/office/console.html   (Operator sign-in)`,
  `   Synthetic admin key:       ${secrets.admin_key}`,
  '',
  'Synthetic data only. Payments are simulated. Outbound network, e-mail, SMS, payment and AI providers are blocked.',
  '',
].join('\n'), { mode: 0o600 });
log(`ready: ${base}`);
log(`private access card: ${demoRoot}/ACCESS.txt`);
setInterval(() => fs.writeFileSync(path.join(demoRoot, 'gate-stats.json'), JSON.stringify(gate.stats)), 10000).unref();
