// Claude-owned exact-route successor for the proposed F6 exception (Checkpoint 078). The historical C02 route check
// (c02-route-preservation.test.mjs) and the historical O1 broad route assertion are unchanged and run on their accepted
// pins. On a C03-bearing tree they fail only because of the two C03 routes. This successor asserts the whole route
// inventory of src (all files, recursively, with multiplicity and the full declaration up to the handler) against the
// accepted C02 runtime e525cb8 (identical to the CP076 publication 5e991a9 in src): exactly two additions, nothing
// removed or changed, and owner-only middleware on both additions. Central approval is required (proposed F6).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const ROOT = new URL('../../', import.meta.url).pathname;
const BASE = 'e525cb8e4f9f59994247ba6eaf5220aae179f274';
const git = (...args) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 64 << 20 });
// One entry per app.<verb>(path, ...) declaration: verb, path literal and the middleware text before the handler.
function declarations(source) {
  const out = [];
  for (const m of source.matchAll(/\bapp\.(get|post|put|patch|delete|all)\(\s*((?:'[^']*'|"[^"]*"|`[^`]*`|[\w.+ ]+?))\s*,([^\n]*)/g)) {
    const rest = m[3];
    const handler = rest.search(/\(\s*req\b|async\s*\(|\bhandle\(|=>|\bwrap\(|\bfunction\b/);
    out.push(`${m[1]} ${m[2].trim()} :: ${(handler < 0 ? rest : rest.slice(0, handler)).replace(/\s+/g, '').slice(0, 200)}`);
  }
  return out;
}
const count = (list) => list.reduce((m, k) => m.set(k, (m.get(k) || 0) + 1), new Map());

test('F6 exact-route successor: relative to accepted C02 (e525cb8), src adds exactly POST /api/saas/c03/evidence and GET /api/saas/c03/evidence/:id once each with owner-only middleware, and removes or changes no declaration; C01 and C02 route sources are byte-identical', () => {
  const files = (ref) => git('ls-tree', '-r', '--name-only', ref, 'src').split('\n').filter((f) => /\.m?js$/.test(f));
  const before = count(files(BASE).flatMap((f) => declarations(git('show', `${BASE}:${f}`))));
  const nowFiles = [...fs.readdirSync(path.join(ROOT, 'src'), { recursive: true })].filter((f) => /\.m?js$/.test(f)).map((f) => 'src/' + f);
  const after = count(nowFiles.flatMap((f) => declarations(fs.readFileSync(path.join(ROOT, f), 'utf8'))));
  const added = [], removed = [];
  for (const [k, n] of after) for (let i = (before.get(k) || 0); i < n; i++) added.push(k);
  for (const [k, n] of before) for (let i = (after.get(k) || 0); i < n; i++) removed.push(k);
  assert.ok([...before.values()].reduce((a, b) => a + b, 0) > 800, 'whole inventory parsed');
  assert.deepEqual(removed, [], 'no declaration removed or changed');
  assert.deepEqual(added.sort(), ["get '/api/saas/c03/evidence/:id' :: ...owner,", "post '/api/saas/c03/evidence' :: ...owner,"]);
  const src = fs.readFileSync(path.join(ROOT, 'src/c03-evidence.js'), 'utf8');
  assert.match(src, /const owner=\[requireSaasUser,requireSaasRole\('owner'\)\];/);
  assert.equal(git('diff', BASE, '--', 'src/c02-owner-routes.js', 'src/finance/routes.js', 'src/workspace-configuration.js', 'src/workspace-activity-context.js',
    'src/onboarding-interview.js', 'src/onboarding-proposal.js', 'src/workspace-activation.js', 'saas/workspace-interview.js', 'saas/workspace-interview-copy.js'), '', 'C01 and C02 route sources unchanged');
  // Changed src files are only the declared C03 additions and exclusions.
  assert.deepEqual(git('diff', '--name-only', BASE, '--', 'src').trim().split('\n').sort(),
    ['src/automation/catalogue.js', 'src/c03-evidence.js', 'src/c03-schema-v1.sql', 'src/c03-schema.js', 'src/reliability/monitor.js', 'src/saas-platform.js', 'src/server.js', 'src/staff-access.js']);
});
