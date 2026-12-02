// CP109 isolation probe (Claude-owned). Run under Node's permission model with read-only filesystem access to the
// repository, no write permission anywhere, no child processes or workers, and every network entry point replaced by
// a recorder. A complete draft/publish/supersede/withdraw/history cycle must succeed with zero network or write attempts.
import net from 'node:net'; import dns from 'node:dns'; import http from 'node:http'; import https from 'node:https'; import tls from 'node:tls';
const attempts = [];
const trap = name => (...a) => { attempts.push(name); throw new Error('network blocked: ' + name); };
net.connect = net.createConnection = trap('net.connect'); tls.connect = trap('tls.connect'); dns.lookup = trap('dns.lookup');
http.request = http.get = trap('http.request'); https.request = https.get = trap('https.request'); globalThis.fetch = trap('fetch');
const { createSyntheticRequirementRegistry } = await import(process.argv[2] + '/src/c03-requirement-registry.js');
const grants = { a: { actor: 'fixture-author', capability: 'author' }, v: { actor: 'fixture-reviewer', capability: 'publication_review' }, w: { actor: 'fixture-reviewer-two', capability: 'publication_review' } };
const r = createSyntheticRequirementRegistry(c => grants[c]);
const spec = { jurisdiction: { country: 'AU', subdivision: null, geographicScope: 'national' }, activity: 'fixture-a', operation: 'fixture-b', subject: 'organisation', workerRole: null, requirementCategory: 'fixture-c', evidenceCategory: 'insurance', origin: 'platform_policy', applicability: 'specified', effectiveOn: '2027-01-01', verificationMethod: 'none', authorityLimit: 'synthetic_only', retention: 'p1_pending', privacy: 'no_subscriber_data', source: { kind: 'synthetic', reference: 'https://registry.example.test/p', provision: 'fixture:1', publishedOn: null, retrievedOn: '2026-12-01', snapshot: 'Synthetic fixture: policy.' } };
r.draft('a', 'fixture-p', 0, spec); r.publish('v', 'fixture-p', 1); r.draft('a', 'fixture-p', 2, { ...spec, effectiveOn: '2027-06-01' }); r.publish('w', 'fixture-p', 3); r.withdraw('v', 'fixture-p', 4);
const h = r.history('v', 'fixture-p'); r.close();
const canWrite = process.permission.has('fs.write'), canSpawn = process.permission.has('child'), canWorker = process.permission.has('worker');
console.log(JSON.stringify({ node: process.version, permissionModel: true, fsWriteGranted: canWrite, childGranted: canSpawn, workerGranted: canWorker, events: h.map(x => x.event), networkAttempts: attempts }));
if (attempts.length || canWrite || h.length !== 5) process.exit(1);
