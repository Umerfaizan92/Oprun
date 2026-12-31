#!/usr/bin/env node
// CENTRAL-227/228 Decision 01: the application-isolation contract tests need a host boundary (loopback-only networking,
// no effective capabilities, disk-backed /tmp) that Render's build machine cannot provide. Where the boundary exists
// they run as part of the contract suite. Elsewhere the suite accepts only a signed attestation recorded inside that
// boundary for the exact release content:
//   - the payload names the SHA-256 of SHA256SUMS.txt (every release file must still match it, and no release file may
//     be missing from it) and the exact bytes of the mandatory test sources, the code under test, this gate and the
//     build configuration;
//   - it is signed with an Ed25519 qualification key that never leaves the qualification machine, and the build trusts
//     only the public key pinned outside the repository in OPRUN_ISOLATION_ATTESTATION_PUBKEY (Render environment).
// Regenerating the manifest, editing the JSON or committing different content therefore cannot produce valid evidence.
// Missing, unsigned, forged, stale or mismatched evidence, or no configured trust anchor, fails the build. Nothing is
// skipped silently.
//
//   node scripts/qualification/isolation-attestation.mjs keygen                      (once; prints the public trust anchor)
//   node scripts/qualification/isolation-attestation.mjs record <disk-backed dir>    (on a clean, committed candidate)
//   OPRUN_ISOLATION_ATTESTATION_PUBKEY=... node scripts/qualification/isolation-attestation.mjs verify
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawnSync } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ISOLATION_TEST = 'scripts/application-isolation.test.mjs';
// SECURITY-2375: all contracts requiring the same host boundary, not just the
// original application isolation file. These exact files must run in full.
export const ISOLATION_TESTS = Object.freeze([
  ISOLATION_TEST,
  'scripts/appointment-delivery-integrity.test.mjs',
  'scripts/seo-audit.test.mjs',
  'scripts/seo-platform.test.mjs',
]);
export const ATTESTATION = 'scripts/qualification/isolation-attestation.json';
const DISK_TYPES = [0xef53, 0x58465342, 0x9123683e]; // ext2/3/4, XFS, Btrfs (as src/application-isolation.js)
const sha256 = (data) => crypto.createHash('sha256').update(data).digest('hex');

/** True only inside the boundary the isolation tests require (same conditions as src/application-isolation.js). */
export function sandboxPresent() {
  try {
    if (process.platform !== 'linux' || process.getuid?.() === 0) return false;
    const names = Object.keys(os.networkInterfaces());
    const devices = fs.readFileSync('/proc/net/dev', 'utf8').split('\n').slice(2).filter((l) => l.trim());
    const caps = fs.readFileSync('/proc/self/status', 'utf8');
    const mount = fs.readFileSync('/proc/self/mountinfo', 'utf8').split('\n').find((l) => l.split(' ')[4] === '/tmp');
    return names.length === 1 && names[0] === 'lo' && devices.length === 1 && /^\s*lo:/.test(devices[0]) &&
      /^CapEff:\s+0+$/m.test(caps) && Boolean(mount) && DISK_TYPES.includes(fs.statfsSync('/tmp').type);
  } catch { return false; }
}

/** Titles of the top-level tests declared in the isolation test file. */
export function declaredTests(source) {
  return [...source.matchAll(/^\s*test\(\s*(['"`])((?:(?!\1).)+)\1/gm)].map((m) => m[2]).sort();
}

/** Every file listed in SHA256SUMS.txt must match it. Returns the manifest digest. */
export function manifestDigest(root) {
  const text = fs.readFileSync(path.join(root, 'SHA256SUMS.txt'), 'utf8');
  const bad = [];
  for (const line of text.split(/\r?\n/)) {
    if (!line.trim()) continue;
    const m = line.match(/^([a-f0-9]{64})\s+\*?(.+)$/i);
    const file = m && path.join(root, m[2]);
    if (!m || !fs.existsSync(file) || sha256(fs.readFileSync(file)) !== m[1].toLowerCase()) bad.push(m ? m[2] : line.slice(0, 80));
  }
  if (bad.length) throw new Error(`release files do not match SHA256SUMS.txt (${bad.slice(0, 5).join(', ')}${bad.length > 5 ? ', …' : ''})`);
  // A release file added without updating the manifest would otherwise escape the binding (same list as update-manifest).
  const listed = new Set(text.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.replace(/^[a-f0-9]{64}\s+\*?/i, '')));
  const excluded = /^(\.claude\/project-memory\/|qa\/reports\/|scripts\/qualification\/isolation-attestation\.json$)/;
  let tracked;
  try { tracked = execFileSync('git', ['ls-files', '--cached', '--others', '--exclude-standard'], { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }); }
  catch { throw new Error('git metadata is required to prove that no release file is missing from SHA256SUMS.txt'); }
  const present = tracked
    .split('\n').filter((f) => f && f !== 'SHA256SUMS.txt' && !excluded.test(f) && fs.existsSync(path.join(root, f)));
  const unlisted = present.filter((f) => !listed.has(f));
  if (unlisted.length) throw new Error(`release files are not in SHA256SUMS.txt (${unlisted.slice(0, 5).join(', ')}${unlisted.length > 5 ? ', …' : ''})`);
  return sha256(text);
}

// Files whose exact bytes the evidence names in addition to the manifest digest: the mandatory test sources, the code under
// test, the gate itself and the build configuration. Each one is also covered by SHA256SUMS.txt.
export const BOUND_FILES = [
  ...ISOLATION_TESTS, 'src/application-isolation.js', 'src/seo/test-transport.js', 'src/public-http.js', 'scripts/comms-loopback.mjs', 'scripts/qualification/isolation-attestation.mjs', 'scripts/verify-all.mjs', 'scripts/test-server.mjs',
  'scripts/qualification/runner.mjs', 'scripts/qualification/mandatory-contract-files.txt',
  'scripts/qualification/current-mandatory-contract-files.txt', 'scripts/qualification/exec08-mandatory-contract-files.txt',
  'package.json', 'package-lock.json', 'render.yaml',
];
// The trust anchor lives outside the repository (Render service environment), so a commit cannot replace it.
export const TRUST_ENV = 'OPRUN_ISOLATION_ATTESTATION_PUBKEY';
// Pinned SHA-256 sums of GATE_FILES, also held only in the Render service environment; the dashboard build command checks
// them before and after dependency installation, before any candidate code runs.
export const GATE_ENV = 'OPRUN_GATE_SUMS';
export const GATE_FILES = [
  'scripts/verify-all.mjs', 'scripts/test-server.mjs', 'scripts/qualification/runner.mjs', 'scripts/qualification/isolation-attestation.mjs',
  'scripts/qualification/mandatory-contract-files.txt', 'scripts/qualification/current-mandatory-contract-files.txt',
  'scripts/qualification/exec08-mandatory-contract-files.txt',
];
export const DEFAULT_KEY = path.join(os.homedir(), '.oprun-qualification', 'isolation-ed25519.pem');

const keyId = (publicKey) => sha256(publicKey.export({ type: 'spki', format: 'der' })).slice(0, 32);
function trustedKey(value) {
  if (!value || !String(value).trim()) throw new Error(`no trusted qualification key is configured (${TRUST_ENV}); unsigned or self-asserted isolation evidence is not accepted`);
  try { return crypto.createPublicKey({ key: Buffer.from(String(value).trim(), 'base64'), format: 'der', type: 'spki' }); }
  catch { throw new Error(`${TRUST_ENV} is not a valid public key`); }
}

/**
 * Pure check of a signed isolation attestation envelope. `files` maps each BOUND_FILES path to its current bytes.
 * Throws on missing, forged, stale or mismatched evidence; returns the signed payload.
 */
export function checkAttestation(envelope, { trust, manifestSha256, files, now = Date.now() }) {
  const publicKey = trustedKey(trust);
  if (!envelope || envelope.format !== 'oprun-isolation-attestation/v2' || typeof envelope.payload !== 'string' || typeof envelope.signature !== 'string') {
    throw new Error('isolation attestation is not a signed v2 envelope');
  }
  if (envelope.key_id !== keyId(publicKey)) throw new Error('isolation attestation was signed by an untrusted key');
  if (!crypto.verify(null, Buffer.from(envelope.payload, 'utf8'), publicKey, Buffer.from(envelope.signature, 'base64'))) {
    throw new Error('isolation attestation signature is invalid (forged or altered evidence)');
  }
  const a = JSON.parse(envelope.payload);
  if (a.manifest_sha256 !== manifestSha256) throw new Error('isolation attestation was recorded for different release content (stale or mismatched manifest digest)');
  for (const file of BOUND_FILES) {
    if (!files[file] || a.bound_files?.[file] !== sha256(files[file])) throw new Error(`isolation attestation does not match the current ${file}`);
  }
  // Authenticate the exact file inventory and each file's complete TAP result.
  // A signed old single-file envelope, a partial result, a skip or a duplicate
  // cannot substitute for the newly required isolated contracts.
  const expectedFiles = [...ISOLATION_TESTS];
  const results = a.file_results;
  const badCoverage = () => { throw new Error('isolation attestation does not show every declared isolation test passing'); };
  if (a.test_file !== ISOLATION_TEST ||
      JSON.stringify(a.test_files) !== JSON.stringify(expectedFiles) ||
      !Array.isArray(results) || results.length !== expectedFiles.length ||
      a.failed !== 0 || !Array.isArray(a.passed_tests)) badCoverage();
  const expectedTitles = [];
  for (const [i, file] of expectedFiles.entries()) {
    const declared = declaredTests(files[file].toString('utf8'));
    const result = results[i];
    if (!declared.length || new Set(declared).size !== declared.length ||
        !result || result.file !== file || !Array.isArray(result.passed_tests) ||
        JSON.stringify([...result.passed_tests].sort()) !== JSON.stringify(declared) ||
        result.tests !== declared.length || result.failed !== 0 ||
        result.cancelled !== 0 || result.skipped !== 0 || result.todo !== 0 ||
        typeof result.tap_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(result.tap_sha256)) badCoverage();
    expectedTitles.push(...declared);
  }
  if (JSON.stringify([...a.passed_tests].sort()) !== JSON.stringify(expectedTitles.sort()) ||
      typeof a.tap_sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(a.tap_sha256)) badCoverage();
  if (!a.boundary || a.boundary.network !== 'loopback-only' || a.boundary.capabilities !== 'none' || a.boundary.tmp !== 'disk-backed') {
    throw new Error('isolation attestation does not record the required boundary');
  }
  const at = Date.parse(a.recorded_at);
  if (!Number.isFinite(at) || at > now + 5 * 60000) throw new Error('isolation attestation has an invalid recording time');
  return a;
}

export function readBoundFiles(root) {
  return Object.fromEntries(BOUND_FILES.map((f) => [f, fs.existsSync(path.join(root, f)) ? fs.readFileSync(path.join(root, f)) : null]));
}

// Files allowed to name the trust anchor variable. Any other release file naming it (render.yaml envVars, package.json
// scripts, .npmrc, .env files, code) could make the repository supply its own key, so the build refuses.
export const ANCHOR_MENTIONS_ALLOWED = new Set(['scripts/qualification/isolation-attestation.mjs', 'scripts/isolation-attestation.test.mjs', 'docs/phase-09/RUNBOOKS.md']);
export function anchorMentions(root) {
  const text = fs.readFileSync(path.join(root, 'SHA256SUMS.txt'), 'utf8');
  const listed = text.split(/\r?\n/).filter((l) => l.trim()).map((l) => l.replace(/^[a-f0-9]{64}\s+\*?/i, ''));
  const candidates = [...listed, '.npmrc', '.env', '.env.local', '.env.production', '.yarnrc', '.yarnrc.yml'];
  return [...new Set(candidates)].filter((f) => !ANCHOR_MENTIONS_ALLOWED.has(f) && fs.existsSync(path.join(root, f)) &&
    fs.statSync(path.join(root, f)).isFile() && [TRUST_ENV, GATE_ENV].some((name) => fs.readFileSync(path.join(root, f)).includes(name)));
}

/** Throws unless a trusted, signed attestation exists for exactly this release content. */
export function verifyAttestation(root, { trust = process.env[TRUST_ENV] } = {}) {
  trustedKey(trust);
  const mentions = anchorMentions(root);
  if (mentions.length) throw new Error(`${TRUST_ENV} and ${GATE_ENV} must come only from the service environment, but release files name them: ${mentions.slice(0, 5).join(', ')}`);
  const file = path.join(root, ATTESTATION);
  if (!fs.existsSync(file)) throw new Error(`no isolation attestation (${ATTESTATION}); record it in the isolation boundary for this candidate`);
  let envelope;
  try { envelope = JSON.parse(fs.readFileSync(file, 'utf8')); } catch { throw new Error('isolation attestation is not valid JSON'); }
  return checkAttestation(envelope, { trust, manifestSha256: manifestDigest(root), files: readBoundFiles(root) });
}

function keygen(keyFile = DEFAULT_KEY) {
  if (fs.existsSync(keyFile)) throw new Error(`A qualification key already exists at ${keyFile}; it is never overwritten.`);
  fs.mkdirSync(path.dirname(keyFile), { recursive: true, mode: 0o700 });
  const { privateKey, publicKey } = crypto.generateKeyPairSync('ed25519');
  fs.writeFileSync(keyFile, privateKey.export({ type: 'pkcs8', format: 'pem' }), { mode: 0o600, flag: 'wx' });
  console.log(`Private key written to ${keyFile} (mode 600, never commit or copy it).`);
  console.log(`Public trust anchor for ${TRUST_ENV} (key id ${keyId(publicKey)}):`);
  console.log(publicKey.export({ type: 'spki', format: 'der' }).toString('base64'));
}

// A per-file successful process and complete TAP summary are required. Exported
// for negative regression tests; no production transport or boundary is changed.
export function checkIsolatedTap(file, source, tap, status, signal = null) {
  const passed = [...tap.matchAll(/^ok \d+ - (.+)$/gm)].map((m) => m[1].trim()).sort();
  const failed = [...tap.matchAll(/^not ok \d+ - /gm)].length;
  const declared = declaredTests(source);
  const summary = (k) => Number(tap.match(new RegExp(`^# ${k} (\\d+)$`, 'm'))?.[1] ?? NaN);
  if (status !== 0 || signal || failed || !declared.length ||
      new Set(declared).size !== declared.length ||
      JSON.stringify(passed) !== JSON.stringify(declared) ||
      summary('tests') !== declared.length || summary('pass') !== declared.length ||
      ['fail', 'cancelled', 'skipped', 'todo'].some((k) => summary(k) !== 0)) {
    process.stdout.write(tap.split('\n').slice(-40).join('\n') + '\n');
    throw new Error(`Isolation tests did not all pass in the boundary (${file}); no attestation written.`);
  }
  return { file, tests: declared.length, passed_tests: passed, failed: 0,
    cancelled: 0, skipped: 0, todo: 0, tap_sha256: sha256(tap) };
}

function record(root, scratch, keyFile = process.env.OPRUN_QUALIFICATION_KEY || DEFAULT_KEY) {
  if (process.getuid() === 0) throw new Error('Record as an ordinary user, not root.');
  if (!scratch) throw new Error('Provide a disk-backed scratch directory for the sandbox /tmp.');
  const stat = fs.statSync(keyFile);
  if ((stat.mode & 0o077) !== 0 || stat.uid !== process.getuid()) throw new Error('The qualification key must be owned by this user with mode 600.');
  const privateKey = crypto.createPrivateKey(fs.readFileSync(keyFile));
  const dirty = execFileSync('git', ['status', '--porcelain', '--untracked-files=all'], { cwd: root, encoding: 'utf8' })
    .split('\n').filter((l) => l.trim() && !l.endsWith(ATTESTATION));
  if (dirty.length) throw new Error('Commit the candidate first: the working tree has changes.');
  const digest = manifestDigest(root);
  const mentions = anchorMentions(root);
  if (mentions.length) throw new Error(`Release files name ${TRUST_ENV}: ${mentions.join(', ')}`);
  const files = readBoundFiles(root);
  const missing = BOUND_FILES.filter((f) => !files[f]);
  if (missing.length) throw new Error(`Bound files are missing: ${missing.join(', ')}`);
  const tmp = fs.mkdtempSync(path.join(path.resolve(scratch), 'isolation-tmp-'));
  if (!DISK_TYPES.includes(fs.statfsSync(tmp).type)) throw new Error('The scratch directory is not on a disk-backed file system.');
  // bwrap as an ordinary user: new network namespace (loopback only), no capabilities, /tmp bound to the scratch disk.
  const boundary = (...cmd) => spawnSync('bwrap', ['--unshare-net', '--cap-drop', 'ALL', '--ro-bind', '/', '/', '--dev', '/dev', '--proc', '/proc', '--bind', tmp, '/tmp',
    '--chdir', root, '--clearenv', '--setenv', 'PATH', '/usr/bin:/bin', '--setenv', 'HOME', '/tmp', '--setenv', 'TMPDIR', '/tmp', '--setenv', 'NODE_ENV', 'test', '--setenv', 'SUPERPRO_SKIP_DOTENV', '1',
    '--', process.execPath, ...cmd], { encoding: 'utf8', maxBuffer: 64 << 20 });
  const fileResults = [], transcripts = [];
  try {
    // Independent proof that the boundary holds, before and in addition to the tests' own startup refusal.
    const probe = boundary('--input-type=module', '-e', `import('${pathToFileURL(fileURLToPath(import.meta.url)).href}').then((m) => process.exit(m.sandboxPresent() ? 0 : 3))`);
    if (probe.status !== 0) throw new Error('The isolation boundary could not be established (bwrap probe failed); no attestation written.');
    for (const file of ISOLATION_TESTS) {
      console.log(`Qualifying isolated contract: ${file}`);
      const r = boundary('--test', '--test-concurrency=1', '--test-reporter=tap', file);
      const tap = (r.stdout || '') + (r.stderr || '');
      fileResults.push(checkIsolatedTap(file, files[file].toString('utf8'), tap, r.status, r.signal));
      transcripts.push(tap);
      console.log(`  PASS ${fileResults.at(-1).tests} tests; no skips, cancellations or todos`);
    }
  } finally { fs.rmSync(tmp, { recursive: true, force: true }); }
  const passedTests = fileResults.flatMap((r) => r.passed_tests).sort();
  const tap = transcripts.join('\n');
  // Nothing may change between the checks and the run.
  const after = readBoundFiles(root);
  if (manifestDigest(root) !== digest || BOUND_FILES.some((f) => !after[f] || !after[f].equals(files[f]))) {
    throw new Error('Release content changed during qualification; no attestation written.');
  }
  const git = (...a) => execFileSync('git', a, { cwd: root, encoding: 'utf8' }).trim();
  const payload = JSON.stringify({
    schema: 2, purpose: 'all mandatory host-isolated contract files passed inside the required boundary for this exact release content',
    commit: git('rev-parse', 'HEAD'), tree: git('rev-parse', 'HEAD^{tree}'), manifest_sha256: digest,
    bound_files: Object.fromEntries(BOUND_FILES.map((f) => [f, sha256(files[f])])),
    test_file: ISOLATION_TEST, test_files: [...ISOLATION_TESTS], file_results: fileResults, passed_tests: passedTests, failed: 0,
    boundary: { network: 'loopback-only', capabilities: 'none', tmp: 'disk-backed', runner: 'bwrap --unshare-net (ordinary user)' },
    node: process.version, tap_sha256: sha256(tap), recorded_at: new Date().toISOString(),
  });
  const publicKey = crypto.createPublicKey(privateKey);
  const envelope = { format: 'oprun-isolation-attestation/v2', key_id: keyId(publicKey), payload, signature: crypto.sign(null, Buffer.from(payload, 'utf8'), privateKey).toString('base64') };
  fs.writeFileSync(path.join(root, ATTESTATION), JSON.stringify(envelope, null, 2) + '\n');
  console.log(`Signed isolation attestation written for ${git('rev-parse', 'HEAD')} (manifest ${digest.slice(0, 12)}, key ${envelope.key_id.slice(0, 12)}): ${passedTests.length} tests passed.`);
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = process.cwd();
  try {
    if (process.argv[2] === 'keygen') keygen(process.argv[3]);
    else if (process.argv[2] === 'pins') console.log(GATE_FILES.map((f) => `${sha256(fs.readFileSync(path.join(root, f)))}  ${f}`).join(';'));
    else if (process.argv[2] === 'record') record(root, process.argv[3]);
    else if (process.argv[2] === 'verify') { const a = verifyAttestation(root); console.log(`Isolation attestation valid: ${a.passed_tests.length} tests, signed for ${a.commit}, manifest ${a.manifest_sha256.slice(0, 12)}.`); }
    else throw new Error('Usage: isolation-attestation.mjs keygen [key file] | record <scratch dir> | verify | pins');
  } catch (e) { console.error('Isolation attestation: ' + e.message); process.exit(1); }
}
