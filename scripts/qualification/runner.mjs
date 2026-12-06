import { spawn } from 'node:child_process';
import { closeSync, mkdtempSync, openSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { dirname, isAbsolute, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));

export function createEvidence(root) {
  if (!isAbsolute(root)) throw new Error('Qualification evidence root must be absolute.');
  return mkdtempSync(join(root, 'oprun-qualification-'));
}

export function checkSelection(selected, required, cwd) {
  const unique = new Set(selected);
  if (unique.size !== selected.length) throw new Error('Duplicate qualification selection.');
  const missing = required.filter(file => !unique.has(file));
  if (missing.length) throw new Error('Mandatory contract files omitted: ' + missing.join(', '));
  for (const file of selected) {
    if (!statSync(resolve(cwd, file), { throwIfNoEntry: false })?.isFile()) {
      throw new Error('Missing selected test file: ' + file);
    }
  }
}

export function checkWebAuthnFixture(cwd) {
  const fixture = join(cwd, 'scripts/fixtures/be08');
  const name = '@simplewebauthn/server';
  const lock = JSON.parse(readFileSync(join(fixture, 'package-lock.json'), 'utf8'));
  const expected = lock.packages['node_modules/' + name]?.version;
  const installed = join(fixture, 'node_modules', name, 'package.json');
  if (!expected || !statSync(installed, { throwIfNoEntry: false })?.isFile() ||
      JSON.parse(readFileSync(installed, 'utf8')).version !== expected) {
    throw new Error('Missing or mismatched fixture-local WebAuthn dependency. Provision with npm ci --prefix scripts/fixtures/be08 --ignore-scripts.');
  }
}

function readSummaries(file, selected, cwd) {
  const expected = new Set(selected.map(name => resolve(cwd, name)));
  const completed = new Map();
  let aggregate;
  let malformed = false;
  for (const line of readFileSync(file, 'utf8').split('\n').filter(Boolean)) {
    try {
      const value = JSON.parse(line);
      if (typeof value.success !== 'boolean' || !Number.isInteger(value.counts?.tests)) {
        malformed = true;
      } else if (value.file) {
        const path = resolve(cwd, value.file);
        if (completed.has(path) || !expected.has(path)) malformed = true;
        completed.set(path, value);
      } else {
        if (aggregate) malformed = true;
        aggregate = value;
      }
    } catch {
      malformed = true;
    }
  }
  const omitted = selected.filter(name => !completed.has(resolve(cwd, name)));
  const empty = selected.filter(name => {
    const counts = completed.get(resolve(cwd, name))?.counts;
    return counts && counts.passed + counts.failed + counts.cancelled === 0;
  });
  return { aggregate, files: [...completed.values()], omitted, empty, malformed };
}

export async function runQualification({ args, cwd, env, evidence, timeoutMs, selected = [], metadata = {} }) {
  const stdout = join(evidence, 'stdout.log');
  const stderr = join(evidence, 'stderr.log');
  const summary = join(evidence, 'summaries.ndjson');
  const report = join(evidence, 'result.json');
  const redirectsSweep = selected.includes('scripts/tenant-sweep.test.mjs');
  const sweep = join(evidence, 'tenant-sweep.json');
  const testOptions = selected.length ? [
    '--test-reporter=tap', '--test-reporter-destination=stdout',
    '--test-reporter=' + join(here, 'summary-reporter.mjs'), '--test-reporter-destination=' + summary,
    ...(redirectsSweep ? ['--import=' + join(here, 'tenant-sweep-output.mjs')] : []),
  ] : [];
  if (selected.length && args[0] !== '--test') throw new Error('Selected files require the Node test runner.');
  const argv = selected.length ? [args[0], ...testOptions, ...args.slice(1)] : args;
  const started = Date.now();
  const identity = { ...metadata, node: process.version, executable: process.execPath, cwd, argv, selected, timeoutMs,
    started: new Date(started).toISOString(), stdout, stderr };
  writeFileSync(join(evidence, 'invocation.json'), JSON.stringify(identity, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  let result;
  const out = openSync(stdout, 'wx', 0o600);
  try {
    const err = openSync(stderr, 'wx', 0o600);
    try {
      result = await new Promise(resolveResult => {
        const group = process.platform !== 'win32';
        const child = spawn(process.execPath, argv, {
          cwd, env: { ...env, ...(redirectsSweep ? { OPRUN_TENANT_SWEEP_OUTPUT: sweep } : {}) },
          stdio: ['ignore', out, err], detached: group,
        });
        let timedOut = false;
        let spawnError;
        const timeout = setTimeout(() => {
          timedOut = true;
          if (!child.pid) return;
          try {
            if (group) process.kill(-child.pid, 'SIGKILL');
            else child.kill('SIGKILL');
          } catch (error) {
            if (error.code !== 'ESRCH') spawnError = error.message;
          }
        }, timeoutMs);
        child.once('error', error => { spawnError = error.message; });
        child.once('close', (status, signal) => {
          clearTimeout(timeout);
          resolveResult({ status, signal, timedOut, spawnError });
        });
      });
    } finally {
      closeSync(err);
    }
  } finally {
    closeSync(out);
  }
  const coverage = selected.length
    ? (statSync(summary, { throwIfNoEntry: false })?.isFile()
      ? readSummaries(summary, selected, cwd)
      : { files: [], omitted: selected, empty: [], malformed: false })
    : null;
  const incomplete = coverage && (!coverage.aggregate || coverage.omitted.length || coverage.empty.length || coverage.malformed);
  const outcome = result.timedOut ? 'timeout' : result.spawnError ? 'execution-error' :
    result.status !== 0 || coverage?.aggregate?.success === false || coverage?.files.some(file => !file.success) ? 'failed' :
    incomplete ? 'omitted-tests' :
    redirectsSweep && !statSync(sweep, { throwIfNoEntry: false })?.isFile() ? 'missing-generated-report' : 'passed';
  const finished = Date.now();
  const evidenceResult = { ...identity, ...result, coverage, outcome, finished: new Date(finished).toISOString(),
    durationMs: finished - started, ...(redirectsSweep ? { generatedReport: sweep } : {}) };
  writeFileSync(report, JSON.stringify(evidenceResult, null, 2) + '\n', { flag: 'wx', mode: 0o600 });
  return evidenceResult;
}
