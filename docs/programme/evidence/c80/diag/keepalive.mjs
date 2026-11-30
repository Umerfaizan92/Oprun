// Diagnostic (not counted): the C01 restore cases block the test process's event loop with spawnSync while an idle
// keep-alive connection to the test server is open. Node's default server keepAliveTimeout is 5 s. This reproduces that
// shape against the real test server: one request, a synchronous block of B ms, then a second request.
import { spawnSync } from 'node:child_process';
import { startServer } from '/home/claude/cand526/scripts/test-server.mjs';
const s = await startServer();
const out = {};
try {
  for (const block of [3000, 4800, 5100, 5600, 7000]) {
    let fail = 0, errs = new Set();
    for (let i = 0; i < 6; i++) {
      await fetch(s.base + '/api/health').then((r) => r.arrayBuffer());
      spawnSync('sleep', [String(block / 1000)]);
      try { await fetch(s.base + '/api/health').then((r) => r.arrayBuffer()); } catch (e) { fail++; errs.add((e.cause?.code || e.cause?.message || e.message).slice(0, 60)); }
    }
    out[block + 'ms'] = { trials: 6, failures: fail, errors: [...errs] };
  }
} finally { await s.stop(); }
console.log(JSON.stringify(out));
