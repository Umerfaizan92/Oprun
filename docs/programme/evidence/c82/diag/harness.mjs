// Diagnostic (not counted): CP081 harness behaviour on the frozen executable's scripts/test-server.mjs.
import dc from 'node:diagnostics_channel';
import net from 'node:net';
import { spawnSync } from 'node:child_process';
import { startServer } from '/home/claude/cande17/scripts/test-server.mjs';
let requests = 0, connects = 0;
dc.subscribe('undici:request:create', () => { requests++; });
dc.subscribe('undici:client:connected', () => { connects++; });
const out = {};
const s = await startServer();
try {
  // s.call: one request and one new connection per call, even across 7 s event-loop stalls.
  let fail = 0; requests = 0; connects = 0;
  for (let i = 0; i < 6; i++) { await s.call('GET', '/api/health'); spawnSync('sleep', ['7']); try { await s.call('GET', '/api/health'); } catch { fail++; } }
  out.call_after_7s_stall = { trials: 6, failures: fail, requests, connections: connects };
  // Raw fetch by a test (not routed through s.call) keeps the old keep-alive behaviour.
  fail = 0; requests = 0; connects = 0; const errs = new Set();
  for (let i = 0; i < 6; i++) { await fetch(s.base + '/api/health').then((r) => r.arrayBuffer()); spawnSync('sleep', ['7']); try { await fetch(s.base + '/api/health').then((r) => r.arrayBuffer()); } catch (e) { fail++; errs.add(e.cause?.code || e.message); } }
  out.raw_fetch_after_7s_stall = { trials: 6, failures: fail, errors: [...errs], requests, connections: connects };
} finally { await s.stop(); }
// Explicit port already in use: no retry, the failure is reported.
const hold = net.createServer(); await new Promise((r) => hold.listen(0, r));
const t0 = Date.now();
try { await startServer({ PORT: String(hold.address().port) }); out.explicit_port = 'unexpected start'; }
catch (e) { out.explicit_port = { code: e.code, eaddrinuse: /EADDRINUSE/.test(e.message), ms: Date.now() - t0 }; }
hold.close();
console.log(JSON.stringify(out));
