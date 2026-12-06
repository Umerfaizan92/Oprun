import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { copyFileSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { checkSelection, checkWebAuthnFixture, createEvidence, runQualification } from '../../scripts/qualification/runner.mjs';

function workspace(t) {
  const root = createEvidence(tmpdir());
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test('mandatory inventory matches the pinned candidate and rejects omitted or absent tests', t => {
  const required = readFileSync(new URL('../../scripts/qualification/mandatory-contract-files.txt', import.meta.url), 'utf8').trim().split('\n');
  const root = workspace(t);
  assert.equal(required.length, 168);
  assert.ok(required.includes('scripts/eng05-corrections.test.mjs'));
  assert.throws(() => checkSelection(required.slice(1), required, root), /Mandatory contract files omitted/);
  assert.throws(() => checkSelection(required, required, root), /Missing selected test file/);
  assert.throws(() => checkSelection(['fixture', 'fixture'], [], root), /Duplicate/);
  writeFileSync(join(root, 'fixture'), '');
  assert.doesNotThrow(() => checkSelection(['fixture'], ['fixture'], root));
});

test('WebAuthn requires the pinned version at the fixture-local path', t => {
  const root = workspace(t);
  const fixture = join(root, 'scripts/fixtures/be08');
  const name = 'node_modules/@simplewebauthn/server';
  mkdirSync(fixture, { recursive: true });
  copyFileSync(new URL('../../scripts/fixtures/be08/package-lock.json', import.meta.url), join(fixture, 'package-lock.json'));
  mkdirSync(join(root, name), { recursive: true });
  writeFileSync(join(root, name, 'package.json'), '{"version":"14.1.0"}');
  assert.throws(() => checkWebAuthnFixture(root), /fixture-local/);
  mkdirSync(join(fixture, name), { recursive: true });
  const installed = join(fixture, name, 'package.json');
  writeFileSync(installed, '{"version":"14.0.0"}');
  assert.throws(() => checkWebAuthnFixture(root), /mismatched/);
  writeFileSync(installed, '{"version":"14.1.0"}');
  assert.doesNotThrow(() => checkWebAuthnFixture(root));
});

test('raw streams and per-file summaries survive assertion failures', async t => {
  const cwd = workspace(t);
  const evidence = createEvidence(cwd);
  const selected = ['positive.test.mjs', 'negative.test.mjs'];
  writeFileSync(join(cwd, selected[0]), "import test from 'node:test'; test('pass', () => console.log('full stdout'));");
  writeFileSync(join(cwd, selected[1]), "import test from 'node:test'; test('fail', () => { console.error('complete stderr'); throw Error('synthetic failure'); });");
  const result = await runQualification({ args: ['--test', ...selected], cwd, env: {}, evidence, timeoutMs: 5000, selected });
  assert.equal(result.outcome, 'failed');
  assert.equal(result.status, 1);
  assert.deepEqual(result.coverage.omitted, []);
  assert.equal(result.coverage.files.length, 2);
  assert.equal(result.coverage.aggregate.counts.failed, 1);
  assert.match(readFileSync(result.stdout, 'utf8'), /full stdout/);
  // Node's TAP wraps test-process stderr as diagnostics and preserves the bytes in the TAP stream.
  assert.match(readFileSync(result.stdout, 'utf8') + readFileSync(result.stderr, 'utf8'), /complete stderr/);
  assert.equal(JSON.parse(readFileSync(join(evidence, 'result.json'), 'utf8')).outcome, 'failed');
});

test('file omission cannot be replaced by a successful aggregate result', async t => {
  const cwd = workspace(t);
  const evidence = createEvidence(cwd);
  const file = 'present.test.mjs';
  writeFileSync(join(cwd, file), "import test from 'node:test'; test('present', () => {});");
  const result = await runQualification({ args: ['--test', file], cwd, env: {}, evidence,
    timeoutMs: 5000, selected: [file, 'omitted.test.mjs'] });
  assert.equal(result.status, 0);
  assert.equal(result.outcome, 'omitted-tests');
  assert.deepEqual(result.coverage.omitted, ['omitted.test.mjs']);
});

test('timeout retains completed files and identifies unfinished files', async t => {
  const cwd = workspace(t);
  const evidence = createEvidence(cwd);
  const selected = ['first.test.mjs', 'unfinished.test.mjs'];
  writeFileSync(join(cwd, selected[0]), "import test from 'node:test'; test('first', () => {});");
  writeFileSync(join(cwd, selected[1]), "import test from 'node:test'; test('unfinished', () => new Promise(() => setInterval(() => {}, 1000)));");
  const result = await runQualification({ args: ['--test', '--test-concurrency=1', ...selected],
    cwd, env: {}, evidence, timeoutMs: 1500, selected });
  assert.equal(result.outcome, 'timeout');
  assert.equal(result.timedOut, true);
  assert.equal(result.coverage.aggregate, undefined);
  assert.deepEqual(result.coverage.omitted, ['unfinished.test.mjs']);
});

test('historical tenant-sweep report and existing output cannot be overwritten', async t => {
  const cwd = workspace(t);
  const baseline = join(cwd, 'qa/reports/tenant-sweep.json');
  const selection = 'scripts/tenant-sweep.test.mjs';
  mkdirSync(join(cwd, 'scripts'), { recursive: true });
  mkdirSync(join(cwd, 'qa/reports'), { recursive: true });
  writeFileSync(baseline, 'historical');
  writeFileSync(join(cwd, selection), `import test from 'node:test'; import { writeFileSync } from 'node:fs';
    test('legacy output', () => writeFileSync(${JSON.stringify(baseline)}, 'generated'));`);
  const invoke = evidence => runQualification({ args: ['--test', selection],
    cwd, env: {}, evidence, timeoutMs: 5000, selected: [selection] });
  const successful = await invoke(createEvidence(cwd));
  assert.equal(successful.outcome, 'passed');
  assert.equal(readFileSync(successful.generatedReport, 'utf8'), 'generated');
  assert.equal(readFileSync(baseline, 'utf8'), 'historical');
  const second = createEvidence(cwd);
  writeFileSync(join(second, 'tenant-sweep.json'), 'preserved');
  const failure = await invoke(second);
  assert.equal(failure.outcome, 'failed');
  assert.equal(readFileSync(failure.generatedReport, 'utf8'), 'preserved');
  assert.equal(readFileSync(baseline, 'utf8'), 'historical');
});


test('engineering entrypoint records a missing prerequisite and refuses receipt overwrite', t => {
  const root = workspace(t);
  const cwd = fileURLToPath(new URL('../..', import.meta.url));
  const receipt = join(root, 'receipt.json');
  const env = { PATH: process.env.PATH, OPRUN_RECEIPT: receipt,
    OPRUN_QUALIFICATION_DIR: join(root, 'missing-parent') };
  const invoke = () => spawnSync(process.execPath, ['scripts/engineering-check.mjs', 'security'],
    { cwd, env, encoding: 'utf8', timeout: 5000 });
  const missing = invoke();
  assert.equal(missing.status, 2, missing.stderr);
  const first = readFileSync(receipt, 'utf8');
  const recorded = JSON.parse(first);
  assert.equal(recorded.outcome, 'missing-prerequisite');
  assert.match(recorded.error, /missing-parent/);
  assert.ok(recorded.args.includes('scripts/eng05-corrections.test.mjs'));
  const collision = invoke();
  assert.notEqual(collision.status, 0);
  assert.match(collision.stderr, /EEXIST/);
  assert.equal(readFileSync(receipt, 'utf8'), first);
});

test('verify-all rejects an unknown stage before executing any checks', () => {
  const cwd = fileURLToPath(new URL('../..', import.meta.url));
  const result = spawnSync(process.execPath, ['scripts/verify-all.mjs', '--only=typo'],
    { cwd, env: { PATH: process.env.PATH }, encoding: 'utf8', timeout: 5000 });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /Unknown verification stage: typo/);
  assert.doesNotMatch(result.stdout, /CHECKS PASSED/);
});

test('legacy top-level assertions require both a completion marker and the exact file event', async t => {
  const cwd = new URL('../../',import.meta.url).pathname;
  const dir = workspace(t);
  const file = 'scripts/suggestions.test.mjs';
  const result = await runQualification({ args:['--test',file], cwd, env:{}, evidence:createEvidence(dir),
    timeoutMs:10000, selected:[file] });
  assert.equal(result.outcome,'passed');
  assert.equal(result.coverage.files[0].attribution,'legacy-script-terminal-marker-and-file-pass');
  assert.deepEqual(result.coverage.omitted,[]);
});

test('a legacy wrapper without the exact terminal marker remains omitted', async () => {
  const { default: report } = await import('../../scripts/qualification/summary-reporter.mjs');
  const file = new URL('../../scripts/suggestions.test.mjs',import.meta.url).pathname;
  const aggregate = { type:'test:summary',data:{success:true,counts:{tests:1}} };
  const wrapper = { type:'test:pass',data:{file,name:file,nesting:0,details:{duration_ms:1}} };
  const other = { type:'test:stdout',data:{file:file+'.other',message:'OPRUN_QUALIFICATION_SCRIPT_COMPLETE\n'} };
  const records = [];
  for await (const line of report([other,wrapper,aggregate])) records.push(JSON.parse(line));
  assert.deepEqual(records,[aggregate.data]);
});

test('legacy marker must survive coalesced and split stdout events', async () => {
  const { default: report } = await import('../../scripts/qualification/summary-reporter.mjs');
  const file = new URL('../../scripts/suggestions.test.mjs',import.meta.url).pathname;
  const events = [
    { type:'test:stdout',data:{file,message:'Subclass assertions passed\nOPRUN_QUALIFICATION_'} },
    { type:'test:stdout',data:{file,message:'SCRIPT_COMPLETE\nAnother stdout line\n'} },
    { type:'test:pass',data:{file,name:file,nesting:0,details:{duration_ms:1}} },
    { type:'test:summary',data:{success:true,counts:{tests:1}} },
  ];
  const records = [];
  for await (const line of report(events)) records.push(JSON.parse(line));
  assert.equal(records[0].file,file);
  assert.equal(records[0].attribution,'legacy-script-terminal-marker-and-file-pass');
});
