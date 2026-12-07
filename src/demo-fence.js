// CENTRAL-149 synthetic demonstration profile: outbound effect fence.
//
// Preloaded with `node --import ./src/demo-fence.js src/server.js` by scripts/demo/launch.mjs only. It runs before any
// application module, so no provider client, mailer, SMS, payment or AI adapter can open a network connection, resolve
// a host name, start a child process or a worker. The server may only listen, and only on 127.0.0.1. Every refused
// attempt is counted and written to stderr by category (never with hosts, URLs or payloads) as evidence.
//
// This is separate from the strict application-v1 isolation (src/application-isolation.js), which stays unchanged.
import net from 'node:net';
import tls from 'node:tls';
import http from 'node:http';
import https from 'node:https';
import http2 from 'node:http2';
import dns from 'node:dns';
import udp from 'node:dgram';
import child from 'node:child_process';
import workers from 'node:worker_threads';
import { syncBuiltinESMExports } from 'node:module';

if (process.env.OPRUN_DEMO_PROFILE !== '1') {
  throw new Error('demo-fence: refused; this preload is only for the synthetic demonstration profile.');
}

const counts = Object.create(null);
function blocked(kind) {
  counts[kind] = (counts[kind] || 0) + 1;
  process.stderr.write(`[demo-fence] blocked ${kind} (total ${counts[kind]})\n`);
  return Object.assign(new Error('External effects are disabled in the synthetic demonstration profile.'),
    { code: 'DEMO_PROFILE_EXTERNAL_EFFECT_BLOCKED', status: 403 });
}
const refuse = (kind) => function demoFenceRefusal() { throw blocked(kind); };

globalThis.fetch = async function demoFenceFetch() { throw blocked('fetch'); };
for (const [module, label, methods] of [
  [net, 'net', ['connect', 'createConnection']],
  [tls, 'tls', ['connect']],
  [http, 'http', ['get', 'request']],
  [https, 'https', ['get', 'request']],
  [http2, 'http2', ['connect']],
  [udp, 'udp', ['createSocket']],
  [child, 'child_process', ['exec', 'execFile', 'execFileSync', 'execSync', 'fork', 'spawn', 'spawnSync']],
]) for (const method of methods) module[method] = refuse(`${label}.${method}`);
workers.Worker = refuse('worker_threads.Worker');
net.Socket.prototype.connect = refuse('net.Socket.connect');
child.ChildProcess.prototype.spawn = refuse('child_process.ChildProcess.spawn');

// DNS can send UDP on its own, independently of HTTP and TCP. Only the literal loopback address, which Node's own
// listen() passes through dns.lookup without any query, is let through.
const lookupLiteral = dns.lookup;
for (const target of [dns, dns.promises, dns.Resolver.prototype, dns.promises.Resolver.prototype]) {
  for (const name of Object.getOwnPropertyNames(target)) {
    if (!/^(?:lookup|resolve|reverse)/.test(name) || typeof target[name] !== 'function') continue;
    target[name] = target === dns.promises || target === dns.promises.Resolver.prototype
      ? async function demoFenceDns() { throw blocked('dns'); }
      : refuse('dns');
  }
}
dns.lookup = function demoFenceLookup(host, ...rest) {
  if (host !== '127.0.0.1') throw blocked('dns');
  return lookupLiteral.call(dns, host, ...rest);
};

// Listening is the only network operation allowed, and only on loopback. A call without a host (Express's
// app.listen(port)) is pinned to 127.0.0.1 instead of every interface.
const listen = net.Server.prototype.listen;
net.Server.prototype.listen = function demoFenceListen(...args) {
  if (typeof args[0] === 'object' && args[0] !== null) {
    const options = { ...args[0] };
    if (options.path !== undefined) throw blocked('listen.path');
    if (options.host !== undefined && options.host !== '127.0.0.1') throw blocked('listen.host');
    options.host = '127.0.0.1';
    return listen.call(this, options, ...args.slice(1));
  }
  const port = Number(args[0]);
  if (!Number.isInteger(port) || port < 0 || port > 65535) throw blocked('listen.port');
  if (typeof args[1] === 'string' && args[1] !== '127.0.0.1') throw blocked('listen.host');
  const rest = typeof args[1] === 'string' ? args.slice(2) : args.slice(1);
  return listen.call(this, port, '127.0.0.1', ...rest);
};

syncBuiltinESMExports();
globalThis.__oprunDemoFence = Object.freeze({ counts: () => ({ ...counts }) });
process.stderr.write('[demo-fence] active: outbound network, DNS, child processes and workers are refused; listen is loopback-only\n');
