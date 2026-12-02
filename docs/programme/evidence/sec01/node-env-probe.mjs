// SEC-01 probe: which NODE_ENV does a server started by scripts/test-server.mjs actually run with when a test asks for production?
import { readFileSync, readdirSync } from 'node:fs';
const { startServer } = await import(process.argv[2] + '/scripts/test-server.mjs');
const s = await startServer({ NODE_ENV: 'production' });
const pids = readdirSync('/proc').filter(p => /^\d+$/.test(p));
let seen = null;
for (const p of pids) { try { const env = readFileSync(`/proc/${p}/environ`, 'utf8').split('\0'); if (env.includes('DATABASE_PATH=' + s.dbPath)) seen = env.find(e => e.startsWith('NODE_ENV=')); } catch {} }
console.log(JSON.stringify({ tree: process.argv[2], requested: 'production', serverProcess: seen }));
await s.stop();
