// CENTRAL-149 synthetic demonstration profile: outbound fence, access gate, and a complete launch verified end to end
// (business workflow, simulated payments, tenant isolation, permissions, Founder Console, zero external effects).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import net from 'node:net';
import http from 'node:http';
import crypto from 'node:crypto';
import { spawn, spawnSync } from 'node:child_process';
import { createGate } from './demo/gate.mjs';
import { verifyDemo } from './demo/verify.mjs';

const freePort = () => new Promise((resolve) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => resolve(p)); }); });

test('demo fence refuses to load outside the demo profile', () => {
  const r = spawnSync(process.execPath, ['--import', './src/demo-fence.js', '-e', '0'], { env: { PATH: process.env.PATH }, encoding: 'utf8' });
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /only for the synthetic demonstration profile/);
});

test('demo fence blocks every outbound effect and pins listening to loopback', () => {
  const probe = `
    import net from 'node:net'; import https from 'node:https'; import http from 'node:http'; import dns from 'node:dns';
    import child from 'node:child_process'; import { Worker } from 'node:worker_threads'; import dgram from 'node:dgram';
    import { request } from 'node:https';
    const out = {};
    const tryIt = async (k, fn) => { try { await fn(); out[k] = 'allowed'; } catch (e) { out[k] = e.code || e.message; } };
    await tryIt('fetch', () => fetch('https://example.com'));
    await tryIt('net', () => net.connect(443, 'example.com'));
    await tryIt('https', () => https.request('https://example.com'));
    await tryIt('https_named_import', () => request('https://example.com'));
    await tryIt('http_loopback', () => http.get('http://127.0.0.1:9'));
    await tryIt('dns_lookup', () => new Promise((res, rej) => { try { dns.lookup('example.com', (e) => e ? rej(e) : res()); } catch (e) { rej(e); } }));
    await tryIt('dns_promises', () => dns.promises.resolve4('example.com'));
    await tryIt('udp', () => dgram.createSocket('udp4'));
    await tryIt('spawn', () => child.spawn('true'));
    await tryIt('execSync', () => child.execSync('true'));
    await tryIt('worker', () => new Worker('0', { eval: true }));
    await tryIt('listen_all', () => net.createServer().listen(0, '0.0.0.0'));
    const s = http.createServer(); await new Promise((r) => s.listen(0, r));
    out.default_listen = s.address().address; s.close();
    console.log(JSON.stringify(out));`;
  const r = spawnSync(process.execPath, ['--import', './src/demo-fence.js', '--input-type=module', '-e', probe], { env: { PATH: process.env.PATH, OPRUN_DEMO_PROFILE: '1' }, encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  const out = JSON.parse(r.stdout.trim().split('\n').pop());
  const { default_listen, ...attempts } = out;
  for (const [k, v] of Object.entries(attempts)) assert.equal(v, 'DEMO_PROFILE_EXTERNAL_EFFECT_BLOCKED', `${k} was ${v}`);
  assert.equal(default_listen, '127.0.0.1');
  assert.match(r.stderr, /\[demo-fence\] blocked fetch/);
});

test('access gate: code, signed cookie, rate limit, webhook refusal, label and cookie stripping', async (t) => {
  const seen = [];
  const upstream = http.createServer((req, res) => {
    seen.push({ url: req.url, cookie: req.headers.cookie || '' });
    if (req.url.startsWith('/page')) { res.writeHead(200, { 'content-type': 'text/html' }); res.end('<html><body class="x"><p>app</p></body></html>'); return; }
    res.writeHead(200, { 'content-type': 'application/json' }); res.end('{"ok":true}');
  });
  await new Promise((r) => upstream.listen(0, '127.0.0.1', r));
  let clock = Date.now();
  const code = 'ABCDE-FGHJK-MNPQR-STUVW';
  const { server, stats } = createGate({ upstreamPort: upstream.address().port, accessCode: code, secret: crypto.randomBytes(32), now: () => clock });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  t.after(() => { server.close(); upstream.close(); });
  const base = `http://127.0.0.1:${server.address().port}`;
  const post = (c, headers = {}) => fetch(base + '/__demo/enter', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded', ...headers }, body: 'code=' + encodeURIComponent(c) });

  let r = await fetch(base + '/page'); assert.equal(r.status, 401); assert.match(await r.text(), /Demo access code/);
  r = await fetch(base + '/api/x'); assert.equal(r.status, 401);
  assert.equal(seen.length, 0, 'nothing reaches the server before the code');

  r = await post('abcde fghjk mnpqr stuvw'); // typed in lower case with spaces on a phone keyboard
  assert.equal(r.status, 303);
  const set = r.headers.getSetCookie()[0];
  assert.match(set, /HttpOnly/); assert.match(set, /Secure/); assert.match(set, /SameSite=Lax/);
  const gateCookie = set.split(';')[0];

  r = await fetch(base + '/page', { headers: { cookie: `${gateCookie}; fp_session=abc` } });
  const html = await r.text();
  assert.equal(r.status, 200); assert.match(html, /<body class="x"><link rel="stylesheet" href="\/__demo\/label.css"><div class="oprun-demo-label"/);
  assert.equal(seen.at(-1).cookie, 'fp_session=abc', 'gate cookie is not forwarded');

  r = await fetch(base + '/api/webhooks/payments/stripe/org', { method: 'POST', headers: { cookie: gateCookie } }); assert.equal(r.status, 403);
  const tampered = gateCookie.replace(/.$/, (c) => (c === 'A' ? 'B' : 'A'));
  r = await fetch(base + '/api/x', { headers: { cookie: tampered } }); assert.equal(r.status, 401);
  clock += 13 * 60 * 60 * 1000; // past the 12-hour lifetime
  r = await fetch(base + '/api/x', { headers: { cookie: gateCookie } }); assert.equal(r.status, 401);

  for (let i = 0; i < 8; i += 1) assert.equal((await post('WRONG-CODE-' + i, { 'cf-connecting-ip': '203.0.113.9' })).status, 401);
  assert.equal((await post(code, { 'cf-connecting-ip': '203.0.113.9' })).status, 429, 'locked out even with the right code');
  assert.equal((await post(code, { 'cf-connecting-ip': '198.51.100.7' })).status, 303, 'other clients unaffected');
  assert.ok(stats.rate_limited >= 1 && stats.blocked_paths === 1);
});

test('complete demo launch: workflow, simulated payments, isolation, permissions, Founder Console, no external effects', { timeout: 240000 }, async (t) => {
  const [serverPort, gatePort] = [await freePort(), await freePort()];
  const before = new Set(fs.readdirSync('/tmp').filter((n) => n.startsWith('oprun-demo-')));
  const env = Object.fromEntries(Object.entries(process.env).filter(([k]) => /^(PATH|HOME|TMPDIR)$/.test(k)));
  // Provider-looking settings in the launching shell must never reach the demo server.
  Object.assign(env, { STRIPE_SECRET_KEY: 'sk_live_should_not_leak', RESEND_API_KEY: 're_should_not_leak', AWS_ACCESS_KEY_ID: 'AKIA_SHOULD_NOT_LEAK' });
  const launcher = spawn(process.execPath, ['scripts/demo/launch.mjs', '--no-tunnel', '--erase', '--server-port', String(serverPort), '--gate-port', String(gatePort)], { env, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '';
  launcher.stdout.on('data', (c) => { out += c; }); launcher.stderr.on('data', (c) => { out += c; });
  t.after(() => launcher.kill('SIGTERM'));
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('demo not ready: ' + out)), 180000);
    launcher.stdout.on('data', () => { if (out.includes('[demo] ready:')) { clearTimeout(timer); resolve(); } });
    launcher.on('exit', (c) => { clearTimeout(timer); reject(new Error(`launcher exited ${c}: ${out}`)); });
  });
  const dir = '/tmp/' + fs.readdirSync('/tmp').find((n) => n.startsWith('oprun-demo-') && !before.has(n));
  assert.equal(fs.statSync(dir).mode & 0o777, 0o700);
  assert.equal(fs.statSync(dir + '/access.json').mode & 0o777, 0o600);
  const result = await verifyDemo(dir);
  const failed = result.checks.filter((c) => !c.ok);
  assert.deepEqual(failed, [], JSON.stringify(failed, null, 2));
  assert.ok(result.passed >= 24);
  const environ = fs.readFileSync(`/proc/${JSON.parse(fs.readFileSync(dir + '/access.json', 'utf8')).pids.server}/environ`, 'utf8');
  assert.doesNotMatch(environ, /STRIPE_SECRET_KEY|RESEND_API_KEY|AWS_ACCESS_KEY_ID/);
  assert.match(environ, /OPRUN_DEMO_PROFILE=1/);
  launcher.kill('SIGTERM');
  await new Promise((r) => launcher.once('exit', r));
  await new Promise((r) => setTimeout(r, 300));
  assert.equal(fs.existsSync(dir), false, '--erase removes the synthetic data on stop');
});
