// Claude-owned independent successor (CP098) for the historical F7 inventory test in
// c03-v3-hardening-independent.test.mjs ("Current inventory successor (proposed for SB-9) ..."), which is unchanged and
// still passes on its accepted pin 8703ca4. On the CP097 candidate that historical test stops at its first changed-file
// assertion, so its later boundary assertions never run. This successor runs every F7 assertion. The exact documented
// differences from F7 are:
//   D1. Both changed-file lists additionally contain exactly the three CP097 runtime files
//       src/worker-identity-schema.js, src/worker-identity-schema.sql and src/worker-identity.js.
//   D2. The C03-table reader set additionally contains worker-identity-schema.js, and only because its instrumentation
//       map names c03_subjects, c03_evidence and c03_evidence_revisions as AFTER-trigger targets. Its SQL file and the
//       service module name no C03 table.
//   D3. The non-C03 "uses c03" set additionally contains worker-identity-schema.js for the same reason.
// Added identity boundary assertions: the three files are imported only by each other and by the focused identity test
// (no runtime, startup, route or script importer); no route declaration mentions worker identity; the service has no
// HTTP, environment, provider, fetch, eligibility or AI surface; nothing outside the identity modules writes wi_* tables.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { spawnSync } from 'node:child_process';

const ROOT = new URL('../../', import.meta.url).pathname;
const IDENTITY = ['src/worker-identity-schema.js', 'src/worker-identity-schema.sql', 'src/worker-identity.js'];

test('F7 identity successor (CP098): F7 inventory and fail-closed C03 boundary with exactly the three CP097 identity files added; identity modules unimported by runtime, routes and scripts', { timeout: 120000 }, () => {
  const git = (...a) => spawnSync('git', a, { cwd: ROOT, encoding: 'utf8' });
  for (const c of ['42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb', '5478d385f0d8b2637c3b2ad9c44e86e5edeb0882', '8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3'])
    if (git('cat-file', '-e', c).status !== 0) throw new Error(c + ' not available');
  const files = (dir) => fs.readdirSync(path.join(ROOT, dir), { recursive: true }).filter((f) => /\.(m?js)$/.test(f)).map((f) => path.join(dir, f));
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const decl = (text) => [...text.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete|all|use)\(\s*(['"`])([^'"`]+)\2/g)].map((m) => m[1] + ' ' + m[3]);
  const at = (rev) => decl(git('ls-tree', '-r', '--name-only', rev, 'src').stdout.split('\n').filter((f) => /\.m?js$/.test(f)).map((f) => git('show', `${rev}:${f}`).stdout).join('\n')).sort();
  const now = decl(files('src').map(read).join('\n')).sort();
  // F7 assertions, unchanged
  assert.deepEqual(now, at('42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb'), 'identical route multiset');
  assert.ok(now.length > 800, 'route inventory size ' + now.length);
  assert.deepEqual(now, at('8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3'), 'identical route multiset to the accepted baseline');
  // D1
  const changedA = git('diff', '--name-only', '42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb', 'HEAD', '--', 'src', 'saas', 'server.js').stdout.trim().split('\n').filter(Boolean).sort();
  assert.deepEqual(changedA, ['src/c03-evidence.js', 'src/c03-review.js', 'src/c03-schema-v2.sql', 'src/c03-schema-v3.sql', 'src/c03-schema.js', ...IDENTITY].sort());
  const changedB = git('diff', '--name-only', '5478d385f0d8b2637c3b2ad9c44e86e5edeb0882', 'HEAD', '--', 'src', 'saas', 'server.js').stdout.trim().split('\n').filter(Boolean).sort();
  assert.deepEqual(changedB, ['src/c03-review.js', 'src/c03-schema-v3.sql', 'src/c03-schema.js', ...IDENTITY].sort());
  const sinceBaseline = git('diff', '--name-status', '8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3', 'HEAD', '--', 'src', 'saas', 'server.js', 'scripts', 'render.yaml', 'package.json', 'package-lock.json').stdout.trim().split('\n').filter(Boolean).sort();
  assert.deepEqual(sinceBaseline, IDENTITY.map((f) => 'A\t' + f), 'only the three identity files are added since the accepted baseline');
  // D2
  const readers = files('src').filter((f) => /c03_(subjects|evidence|commands|review|grant_authority|current_grant)/.test(read(f))).map((f) => path.basename(f)).sort();
  assert.deepEqual(readers, ['c03-evidence.js', 'c03-review.js', 'c03-schema.js', 'worker-identity-schema.js']);
  const idSchema = read('src/worker-identity-schema.js');
  const c03Mentions = [...idSchema.matchAll(/c03_\w+/g)].map((m) => m[0]);
  assert.deepEqual([...new Set(c03Mentions)].sort(), ['c03_evidence', 'c03_evidence_revisions', 'c03_subjects'], 'only the instrumentation map');
  assert.match(idSchema, /startsWith\('c03_'\)\) continue;/, 'optional C03 tables are skipped only when absent');
  assert.match(idSchema, /c03_subjects: \['organisation_id',null\],\n  c03_evidence: \['organisation_id',null\],\n  c03_evidence_revisions: \['organisation_id',null\],/);
  assert.doesNotMatch(read('src/worker-identity-schema.sql'), /c03/i);
  assert.doesNotMatch(read('src/worker-identity.js'), /c03/i);
  // D3
  const uses = files('src').filter((f) => !/\/c03-/.test(f) && /c03/i.test(read(f))).map((f) => f.replace(/^src\//, '')).sort();
  assert.deepEqual(uses, ['automation/catalogue.js', 'reliability/monitor.js', 'saas-platform.js', 'server.js', 'staff-access.js', 'worker-identity-schema.js']);
  // F7 assertions, unchanged
  const importers = [...files('src'), ...files('scripts')].filter((f) => /c03-review/.test(read(f)));
  assert.deepEqual(importers, [], 'no runtime or script importer of the review service');
  const v3 = read('src/c03-schema-v3.sql'), svc = read('src/c03-review.js');
  assert.doesNotMatch(v3, /verified|decision|outcome|exempt|https?:|provider|attachment|eligib|override|clear/i);
  assert.doesNotMatch(svc, /verified|decision|outcome|exempt|https?:|provider|attachment|fetch\(|eligib|override|clear/i);
  assert.equal((svc.match(/reviewAvailability:'source_applicability_required'/g) || []).length, 1);
  for (const f of files('src').filter((x) => /(^|\/)(ai|assistant|allocation|eligib|scheduling)/i.test(x))) assert.doesNotMatch(read(f), /c03/i, f);
  // Added identity boundary assertions
  const all = [...files('src'), ...files('scripts'), ...files('saas'), 'server.js'].filter((f) => fs.existsSync(path.join(ROOT, f)));
  const identityImporters = all.filter((f) => /worker-identity/.test(read(f))).sort();
  assert.deepEqual(identityImporters, ['src/worker-identity-schema.js', 'src/worker-identity.js'], 'no runtime, startup, route, saas or script importer');
  const qaImporters = files('qa').filter((f) => /worker-identity(-schema)?\.js/.test(read(f))).sort();
  assert.ok(qaImporters.includes('qa/programme/worker-identity.test.mjs'));
  assert.deepEqual(now.filter((d) => /identity/i.test(d)), ['post /api/operator/workspace-identity'], 'no worker identity route (the operator workspace-identity route predates the baseline)');
  const service = read('src/worker-identity.js').replace(/\/\/[^\n]*/g, ''); // code only, comments removed
  assert.doesNotMatch(service, /process\.env|https?:\/\/|\bfetch\(|\bapp\.(get|post|put|patch|delete|all|use)\b|\bexpress\b|\breq\.|\bres\.|eligib(?!lePublication\b)|openai|anthropic/i); // eligiblePublication is publication currency, not operational eligibility
  const wiWriters = files('src').filter((f) => /\b(INSERT|UPDATE|DELETE|REPLACE)\b[^;`'"]{0,40}\bwi_/i.test(read(f))).sort();
  assert.deepEqual(wiWriters, ['src/worker-identity-schema.js', 'src/worker-identity.js'], 'wi_* written only by the identity modules');
});
