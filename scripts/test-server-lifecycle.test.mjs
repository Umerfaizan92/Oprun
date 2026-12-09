// CENTRAL-261: a test server must not outlive the harness that started it. Orphaned servers from timed-out or killed
// runs accumulated, exhausted memory and made later browser suites time out at random points.
import test from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import path from 'node:path';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const alive = pid => { try { process.kill(pid, 0); return true; } catch { return false; } };

test('a test server exits when its harness is killed abruptly', async () => {
  // The harness starts a real test server, reports the base URL, then waits to be killed.
  const harness = spawn(process.execPath, ['--input-type=module', '-e', `
    import { startServer } from './scripts/test-server.mjs';
    const s = await startServer();
    process.stdout.write(s.base + '\\n');
    setInterval(() => {}, 1000);
  `], { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] });
  const base = await new Promise((resolve, reject) => {
    let out = '';
    const timer = setTimeout(() => reject(new Error('harness did not start a server')), 30000);
    harness.stdout.on('data', chunk => { out += chunk; const line = out.split('\n')[0]; if (out.includes('\n')) { clearTimeout(timer); resolve(line.trim()); } });
    harness.once('exit', () => { clearTimeout(timer); reject(new Error('harness exited early')); });
  });
  assert.match(base, /^http:\/\/127\.0\.0\.1:\d+$/);
  assert.equal((await fetch(base + '/api/health').catch(() => null)) !== null, true, 'server answers while its harness runs');

  harness.kill('SIGKILL');
  await new Promise(resolve => harness.once('exit', resolve));

  // The server notices the closed IPC channel and stops listening; poll rather than sleep a fixed time.
  let stillServing = true;
  for (let i = 0; i < 50 && stillServing; i++) {
    await new Promise(resolve => setTimeout(resolve, 200));
    stillServing = (await fetch(base + '/api/health', { signal: AbortSignal.timeout(1000) }).catch(() => null)) !== null;
  }
  assert.equal(stillServing, false, 'the orphaned test server must stop within ten seconds');
  assert.equal(alive(harness.pid), false);
});
