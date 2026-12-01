// Disposable characterisation of the scratch medium: fdatasync latency and sustained fsync'd throughput.
import { openSync, writeSync, fdatasyncSync, fsyncSync, closeSync, mkdtempSync, rmSync, statfsSync } from 'node:fs';
import { join } from 'node:path';
const root = mkdtempSync(join(process.argv[2], 'c92-medium-'));
const q = (a, p) => { const s = a.toSorted((x, y) => x - y); return s[Math.ceil(p * s.length) - 1]; };
try {
  const before = statfsSync(root);
  const fd = openSync(join(root, 'sync.bin'), 'w');
  const page = Buffer.alloc(4096, 7); const lat = [];
  for (let i = 0; i < 1000; i++) { writeSync(fd, page, 0, page.length, (i % 256) * 4096); const t = performance.now(); fdatasyncSync(fd); lat.push(performance.now() - t); }
  closeSync(fd);
  const big = openSync(join(root, 'bulk.bin'), 'w'); const chunk = Buffer.alloc(8 << 20, 3); const t0 = performance.now();
  for (let i = 0; i < 128; i++) writeSync(big, chunk); fsyncSync(big); const secs = (performance.now() - t0) / 1000; closeSync(big);
  console.log(JSON.stringify({ node: process.version, root: process.argv[2], freeBytesBefore: before.bavail * before.bsize, blockSize: before.bsize,
    fdatasync4k: { n: lat.length, p50: q(lat, .5), p95: q(lat, .95), p99: q(lat, .99), max: q(lat, 1) },
    sustained1GiB: { bytes: 128 * (8 << 20), seconds: secs, MiBps: 1024 / secs } }));
} finally { rmSync(root, { recursive: true, force: true }); }
