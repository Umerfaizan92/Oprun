// CENTRAL-149 synthetic demonstration profile: access gate.
//
// The only listener the HTTPS tunnel reaches. Nothing passes to the demo server until the visitor enters the per-launch
// demo access code; the gate then sets a signed, HttpOnly, Secure cookie that expires after 12 hours. Wrong codes are
// rate limited per client and in total. The gate also refuses inbound provider webhooks, adds a small permanent
// "SYNTHETIC DEMO" label to every page, and never logs codes, cookies or request bodies.
import http from 'node:http';
import crypto from 'node:crypto';

const COOKIE = 'oprun_demo_gate';
const TTL_MS = 12 * 60 * 60 * 1000;
const FAIL_WINDOW_MS = 15 * 60 * 1000;
const FAIL_LIMIT_PER_CLIENT = 8;
const FAIL_LIMIT_TOTAL = 200;
const BLOCKED_PATHS = /^\/api\/(?:webhooks|tiktok|telnyx|voice|twilio|inbound|meta|whatsapp)(?:\/|$)/i;

const BANNER_CSS = `.oprun-demo-label{position:fixed;right:0;top:0;z-index:2147483647;pointer-events:none;
font:700 9px/1.2 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;letter-spacing:.04em;color:#1a1300;background:#e6b455;
border-radius:0 0 0 8px;padding:2px 7px;white-space:nowrap;box-shadow:0 1px 3px rgba(0,0,0,.3);opacity:.9}
@media print{.oprun-demo-label{display:none}}`;
const BANNER_HTML = '<link rel="stylesheet" href="/__demo/label.css"><div class="oprun-demo-label" role="note" title="Synthetic data only: no real money, customers or messages">SYNTHETIC DEMO</div>';

const page = (message = '', status = 200) => ({ status, body: `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1"><meta name="robots" content="noindex,nofollow">
<title>OPRUN synthetic demo · access</title><link rel="stylesheet" href="/__demo/gate.css"></head><body><main>
<h1>OPRUN</h1><p class="sub">Private synthetic demonstration</p>
<form method="post" action="/__demo/enter" autocomplete="off">
<label for="code">Demo access code</label>
<input id="code" name="code" inputmode="text" autocapitalize="characters" spellcheck="false" required maxlength="64" autofocus>
<button type="submit">Enter demo</button></form>
${message ? `<p class="msg" role="alert">${message}</p>` : ''}
<p class="note">Synthetic data only. Payments are simulated. No email, SMS, payment or other provider is connected.</p>
</main></body></html>` });
const GATE_CSS = `*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:#070b14;color:#edf1f8;
font:16px/1.5 system-ui,-apple-system,Segoe UI,Roboto,sans-serif;padding:20px}main{width:100%;max-width:380px}
h1{margin:0;font-size:28px;letter-spacing:.12em;color:#e6b455}.sub{margin:4px 0 24px;color:#c9ced8}
label{display:block;font-weight:600;margin-bottom:6px}input{width:100%;font:inherit;font-size:18px;padding:12px;border-radius:10px;
border:1px solid #3a4458;background:#0e1524;color:#edf1f8;letter-spacing:.08em}button{margin-top:14px;width:100%;font:inherit;
font-weight:700;padding:12px;border:0;border-radius:10px;background:#e6b455;color:#1a1300}.msg{color:#ffb4a8}
.note{margin-top:24px;font-size:13px;color:#9aa3b2}`;

function normaliseCode(value) { return String(value || '').toUpperCase().replace(/[^A-Z0-9]/g, ''); }
function safeEqual(a, b) { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && crypto.timingSafeEqual(x, y); }
function cookieValue(req, name) {
  const row = String(req.headers.cookie || '').split(';').map((v) => v.trim()).find((v) => v.startsWith(`${name}=`));
  return row ? row.slice(name.length + 1) : '';
}
// Removes the gate cookie before the request reaches the application.
function stripGateCookie(header) {
  const kept = String(header || '').split(';').map((v) => v.trim()).filter((v) => v && !v.startsWith(`${COOKIE}=`));
  return kept.length ? kept.join('; ') : undefined;
}

export function createGate({ upstreamPort, accessCode, secret, now = () => Date.now(), log = () => {} }) {
  const expected = normaliseCode(accessCode);
  if (expected.length < 16) throw new Error('The demo access code is too short.');
  if (!Buffer.isBuffer(secret) || secret.length < 32) throw new Error('A 32-byte gate secret is required.');
  const sign = (exp) => crypto.createHmac('sha256', secret).update(`gate:${exp}`).digest('base64url');
  const issue = () => { const exp = now() + TTL_MS; return `${exp}.${sign(exp)}`; };
  const valid = (token) => {
    const m = /^(\d{10,15})\.([A-Za-z0-9_-]{43})$/.exec(String(token || ''));
    return Boolean(m && Number(m[1]) > now() && safeEqual(sign(m[1]), m[2]));
  };
  const failures = new Map();
  let totalFailures = [];
  const clientOf = (req) => String(req.headers['cf-connecting-ip'] || req.socket.remoteAddress || 'unknown');
  const limited = (client) => {
    const t = now();
    totalFailures = totalFailures.filter((x) => t - x < FAIL_WINDOW_MS);
    const mine = (failures.get(client) || []).filter((x) => t - x < FAIL_WINDOW_MS);
    failures.set(client, mine);
    return mine.length >= FAIL_LIMIT_PER_CLIENT || totalFailures.length >= FAIL_LIMIT_TOTAL;
  };
  const fail = (client) => { const t = now(); failures.set(client, [...(failures.get(client) || []), t]); totalFailures.push(t); };
  const stats = { entered: 0, refused_codes: 0, rate_limited: 0, unauthenticated: 0, blocked_paths: 0, proxied: 0 };

  const send = (res, status, body, type = 'text/html; charset=utf-8', extra = {}) => {
    res.writeHead(status, { 'content-type': type, 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
      'x-robots-tag': 'noindex, nofollow', 'x-frame-options': 'DENY', 'x-content-type-options': 'nosniff',
      'content-security-policy': "default-src 'none'; style-src 'self'; form-action 'self'; frame-ancestors 'none'; base-uri 'none'", ...extra });
    res.end(body);
  };
  const enter = (res) => {
    stats.entered += 1;
    res.writeHead(303, { location: '/saas/sign-in.html', 'cache-control': 'no-store', 'referrer-policy': 'no-referrer',
      'set-cookie': `${COOKIE}=${issue()}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${TTL_MS / 1000}` });
    res.end();
  };

  function proxy(req, res) {
    stats.proxied += 1;
    const headers = { ...req.headers, 'accept-encoding': 'identity' };
    const cookie = stripGateCookie(req.headers.cookie);
    if (cookie) headers.cookie = cookie; else delete headers.cookie;
    headers['x-forwarded-proto'] = 'https';
    const upstream = http.request({ host: '127.0.0.1', port: upstreamPort, method: req.method, path: req.url, headers }, (up) => {
      const type = String(up.headers['content-type'] || '');
      const outHeaders = { ...up.headers };
      if (!/^text\/html/i.test(type) || req.method === 'HEAD') { res.writeHead(up.statusCode, outHeaders); up.pipe(res); return; }
      const chunks = [];
      up.on('data', (c) => chunks.push(c));
      up.on('end', () => {
        let html = Buffer.concat(chunks).toString('utf8');
        html = /<body[^>]*>/i.test(html) ? html.replace(/<body[^>]*>/i, (m) => m + BANNER_HTML) : html;
        delete outHeaders['transfer-encoding'];
        outHeaders['content-length'] = Buffer.byteLength(html);
        res.writeHead(up.statusCode, outHeaders);
        res.end(html);
      });
    });
    upstream.on('error', () => { if (!res.headersSent) send(res, 502, 'The demo server is not responding.', 'text/plain; charset=utf-8'); else res.destroy(); });
    req.pipe(upstream);
  }

  const server = http.createServer((req, res) => {
    const url = new URL(req.url, 'http://gate.invalid');
    const client = clientOf(req);
    if (url.pathname === '/__demo/gate.css') return send(res, 200, GATE_CSS, 'text/css; charset=utf-8');
    if (url.pathname === '/__demo/label.css') return send(res, 200, BANNER_CSS, 'text/css; charset=utf-8');
    if (url.pathname === '/__demo/enter' && req.method === 'POST') {
      if (limited(client)) { stats.rate_limited += 1; return send(res, 429, page('Too many attempts. Wait 15 minutes and try again.', 429).body); }
      let body = '';
      req.setEncoding('utf8');
      req.on('data', (c) => { body += c; if (body.length > 2048) req.destroy(); });
      req.on('end', () => {
        const code = normaliseCode(new URLSearchParams(body).get('code'));
        if (code && safeEqual(code, expected)) return enter(res);
        fail(client); stats.refused_codes += 1; log('gate: refused access code');
        return send(res, 401, page('That access code is not right.', 401).body);
      });
      return undefined;
    }
    if (url.pathname === '/__demo/leave') {
      res.writeHead(303, { location: '/', 'cache-control': 'no-store', 'set-cookie': `${COOKIE}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0` });
      return res.end();
    }
    if (!valid(cookieValue(req, COOKIE))) {
      stats.unauthenticated += 1;
      if (url.pathname.startsWith('/api/')) return send(res, 401, JSON.stringify({ ok: false, error: 'Demo access code required.' }), 'application/json');
      return send(res, 401, page().body);
    }
    if (BLOCKED_PATHS.test(url.pathname)) {
      stats.blocked_paths += 1;
      return send(res, 403, JSON.stringify({ ok: false, error: 'Provider callbacks are disabled in the synthetic demo.' }), 'application/json');
    }
    return proxy(req, res);
  });
  server.headersTimeout = 30000;
  server.requestTimeout = 120000;
  return { server, stats, COOKIE };
}
