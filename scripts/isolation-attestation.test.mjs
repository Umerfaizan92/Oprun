// CENTRAL-228: the signed isolation attestation accepts only trusted evidence for exactly the current release content.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { BOUND_FILES, GATE_ENV, GATE_FILES, ISOLATION_TEST, TRUST_ENV, anchorMentions, checkAttestation } from './qualification/isolation-attestation.mjs';

const sha256 = (b) => crypto.createHash('sha256').update(b).digest('hex');
const titles = ['first isolation property', 'second isolation property'];
const files = Object.fromEntries(BOUND_FILES.map((f) => [f, Buffer.from(f === ISOLATION_TEST
  ? titles.map((t) => `  test('${t}', async () => {});`).join('\n') : `contents of ${f}`)]));
const manifest = sha256('manifest');
const pair = () => crypto.generateKeyPairSync('ed25519');
const anchor = (publicKey) => publicKey.export({ type: 'spki', format: 'der' }).toString('base64');
const keyId = (publicKey) => sha256(publicKey.export({ type: 'spki', format: 'der' })).slice(0, 32);

function payload(overrides = {}) {
  return {
    schema: 2, commit: 'a'.repeat(40), tree: 'b'.repeat(40), manifest_sha256: manifest,
    bound_files: Object.fromEntries(BOUND_FILES.map((f) => [f, sha256(files[f])])), test_file: ISOLATION_TEST,
    passed_tests: [...titles], failed: 0, boundary: { network: 'loopback-only', capabilities: 'none', tmp: 'disk-backed' },
    recorded_at: new Date().toISOString(), ...overrides,
  };
}
function envelope(body, { privateKey, publicKey }) {
  const text = JSON.stringify(body);
  return { format: 'oprun-isolation-attestation/v2', key_id: keyId(publicKey), payload: text, signature: crypto.sign(null, Buffer.from(text), privateKey).toString('base64') };
}

test('accepts evidence signed by the trusted key for exactly this content', () => {
  const keys = pair();
  const a = checkAttestation(envelope(payload(), keys), { trust: anchor(keys.publicKey), manifestSha256: manifest, files });
  assert.deepEqual(a.passed_tests, titles);
});

test('rejects evidence when no trust anchor is configured', () => {
  const keys = pair();
  for (const trust of [undefined, '', '  ']) {
    assert.throws(() => checkAttestation(envelope(payload(), keys), { trust, manifestSha256: manifest, files }), /no trusted qualification key/);
  }
});

test('rejects evidence signed by another key, even with a matching key id claim', () => {
  const trusted = pair(), attacker = pair();
  const forged = envelope(payload(), attacker);
  assert.throws(() => checkAttestation(forged, { trust: anchor(trusted.publicKey), manifestSha256: manifest, files }), /untrusted key/);
  forged.key_id = keyId(trusted.publicKey);
  assert.throws(() => checkAttestation(forged, { trust: anchor(trusted.publicKey), manifestSha256: manifest, files }), /signature is invalid/);
});

test('rejects altered payloads, unsigned and legacy evidence', () => {
  const keys = pair(), trust = anchor(keys.publicKey);
  const altered = envelope(payload(), keys);
  altered.payload = altered.payload.replace(manifest, sha256('regenerated manifest'));
  assert.throws(() => checkAttestation(altered, { trust, manifestSha256: sha256('regenerated manifest'), files }), /signature is invalid/);
  assert.throws(() => checkAttestation({ ...payload(), format: undefined }, { trust, manifestSha256: manifest, files }), /signed v2 envelope/);
  assert.throws(() => checkAttestation(null, { trust, manifestSha256: manifest, files }), /signed v2 envelope/);
});

test('rejects stale evidence for other release content or other test sources and configuration', () => {
  const keys = pair(), trust = anchor(keys.publicKey), good = envelope(payload(), keys);
  assert.throws(() => checkAttestation(good, { trust, manifestSha256: sha256('next release'), files }), /different release content/);
  for (const file of ['render.yaml', 'package-lock.json', ISOLATION_TEST, 'src/application-isolation.js', 'scripts/qualification/current-mandatory-contract-files.txt']) {
    const changed = { ...files, [file]: Buffer.concat([files[file], Buffer.from('\n// changed')]) };
    assert.throws(() => checkAttestation(good, { trust, manifestSha256: manifest, files: changed }), new RegExp(`current ${file.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}`));
  }
  const missing = { ...files, 'render.yaml': null };
  assert.throws(() => checkAttestation(good, { trust, manifestSha256: manifest, files: missing }), /current render\.yaml/);
});

test('rejects signed evidence that does not show every declared test passing in the boundary', () => {
  const keys = pair(), trust = anchor(keys.publicKey), opts = { trust, manifestSha256: manifest, files };
  assert.throws(() => checkAttestation(envelope(payload({ passed_tests: [titles[0]] }), keys), opts), /every declared isolation test/);
  assert.throws(() => checkAttestation(envelope(payload({ failed: 1 }), keys), opts), /every declared isolation test/);
  assert.throws(() => checkAttestation(envelope(payload({ boundary: { network: 'host', capabilities: 'none', tmp: 'disk-backed' } }), keys), opts), /required boundary/);
  assert.throws(() => checkAttestation(envelope(payload({ recorded_at: new Date(Date.now() + 3600e3).toISOString() }), keys), opts), /recording time/);
});

test('the repository cannot supply its own trust anchor', (t) => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'anchor-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const write = (f, body) => { fs.mkdirSync(path.dirname(path.join(root, f)), { recursive: true }); fs.writeFileSync(path.join(root, f), body); };
  const listed = ['render.yaml', 'package.json', 'docs/phase-09/RUNBOOKS.md', 'scripts/qualification/isolation-attestation.mjs'];
  write('SHA256SUMS.txt', listed.map((f) => `${'0'.repeat(64)}  ${f}`).join('\n') + '\n');
  write('render.yaml', 'services: []\n');
  write('package.json', '{"scripts":{"test":"node scripts/verify-all.mjs"}}');
  write('docs/phase-09/RUNBOOKS.md', `set ${TRUST_ENV} in Render`);
  write('scripts/qualification/isolation-attestation.mjs', `export const TRUST_ENV = '${TRUST_ENV}';`);
  assert.deepEqual(anchorMentions(root), []);
  write('render.yaml', `envVars:\n  - key: ${TRUST_ENV}\n    value: attacker\n`);
  write('package.json', `{"scripts":{"test":"${TRUST_ENV}=x node scripts/verify-all.mjs"}}`);
  write('.npmrc', `${TRUST_ENV}=x`);
  assert.deepEqual(anchorMentions(root).sort(), ['.npmrc', 'package.json', 'render.yaml']);
  write('render.yaml', 'services: []\n'); write('package.json', '{}'); fs.rmSync(path.join(root, '.npmrc'));
  write('.env', `${GATE_ENV}=forged`);
  assert.deepEqual(anchorMentions(root), ['.env']);
});

test('every gate file is also bound into the signed evidence', () => {
  for (const file of GATE_FILES) assert.ok(BOUND_FILES.includes(file), file);
});
