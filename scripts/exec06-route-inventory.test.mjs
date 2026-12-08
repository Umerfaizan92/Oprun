import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { installIsolationRoutes } from '../src/application-isolation.js';

const base = 'eb1b7b5025c1ccdc99748b8befecb30ea4c741dc';
const git = (...args) => execFileSync('git', args, { cwd:new URL('../',import.meta.url), encoding:'utf8' });
function declarations(text) {
  return [...text.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete|all|use)\(\s*(['"`])([^'"`]+)\2/g)]
    .map(([source,method,,route]) => [source.includes('\n'), method + ' ' + route]);
}
function inventory(entries, multiline) {
  return entries.filter(([across]) => across === multiline).map(([,route]) => route).sort();
}

test('exact successor inventory distinguishes the strict-only readiness from approved receipt recipient endpoints', () => {
  const before = git('ls-tree','-r','--name-only',base,'src').trim().split('\n').filter(file => /\.m?js$/.test(file));
  const after = git('ls-files','src').trim().split('\n').filter(file => /\.m?js$/.test(file));
  const original = before.flatMap(file => declarations(git('show',base+':'+file)));
  const current = after.flatMap(file => declarations(readFileSync(new URL('../'+file,import.meta.url),'utf8')));
  const originalSingle = inventory(original,false);
  assert.equal(originalSingle.length,816);
  assert.equal(inventory(original,true).length,28);
  assert.deepEqual(inventory(current,true),inventory(original,true));
  assert.deepEqual(inventory(current,false),[...originalSingle,
    'get /api/saas/pipeline/booking-sites',
    'post /api/saas/pipeline/bookings/:id/reschedule',
    'get /api/public/isolation-readiness',
    'get /api/saas/demo-module-guide',
    'get /api/saas/billing/receipt-recipient',
    'post /api/saas/billing/receipt-recipient',
    'get /api/operator/billing/receipt-recipient-verification/:id',
    'post /api/operator/billing/receipt-recipient-verification/:id/approve',
  ].sort());
  assert.doesNotMatch(readFileSync(new URL('../src/server.js',import.meta.url),'utf8'),/c03-requirement-registry|worker-identity/);
});
test('ordinary runtime registers no readiness route or strict middleware', () => {
  const observed = [];
  const app = { use() { observed.push('middleware'); }, get(path) { observed.push(path); } };
  installIsolationRoutes(app,{ policy:null });
  assert.deepEqual(observed,[]);
  installIsolationRoutes(app,{ policy:{ signup:false },root:'/synthetic',port:8080 });
  assert.deepEqual(observed,['middleware','/api/public/isolation-readiness']);
});
