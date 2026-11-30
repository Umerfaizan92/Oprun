// Diagnostic (not counted): how often does the test harness's freePort() choice get taken by an ordinary outbound
// loopback connection before a server could bind it? Mirrors scripts/test-server.mjs freePort exactly.
import net from 'node:net';
import http from 'node:http';
const freePort = () => new Promise((resolve, reject) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const { port } = s.address(); s.close(() => resolve(port)); }); s.on('error', reject); });
const target = http.createServer((q, r) => r.end('ok')); await new Promise((r) => target.listen(0, '127.0.0.1', r));
const tp = target.address().port, agent = new http.Agent({ keepAlive: false });
const trials = Number(process.argv[2] || 300), perTrial = Number(process.argv[3] || 300);
let taken = 0, bindFail = 0;
for (let i = 0; i < trials; i++) {
  const port = await freePort();
  const locals = await Promise.all(Array.from({ length: perTrial }, () => new Promise((res) => { const q = http.get({ host: '127.0.0.1', port: tp, agent }, (r) => { const lp = q.socket?.localPort; r.resume(); r.on('end', () => res(lp)); }); q.on('error', () => res(null)); })));
  if (locals.includes(port)) taken++;
  await new Promise((res) => { const s = net.createServer(); s.once('error', (e) => { if (e.code === 'EADDRINUSE') bindFail++; res(); }); s.listen(port, '127.0.0.1', () => s.close(res)); });
}
console.log(JSON.stringify({ trials, outbound_connections_per_trial: perTrial, port_used_as_client_local_port: taken, later_bind_eaddrinuse: bindFail }));
target.close();
