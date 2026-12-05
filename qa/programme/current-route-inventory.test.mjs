// Current successor from CP109. Historical route suites and exception scopes stay pinned.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const baseline='eb1b7b5025c1ccdc99748b8befecb30ea4c741dc';
const root=new URL('../../',import.meta.url);
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'});
const declarations=text=>[...text.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete|all|use)\(\s*(['"`])([^'"`]+)\2/g)]
  .map(([,method,,route])=>method+' '+route).sort();
test('ENG-01 preserves the complete CP109 literal route inventory and private module boundary',()=>{
  const before=git('ls-tree','-r','--name-only',baseline,'src').trim().split('\n').filter(p=>/\.m?js$/.test(p));
  const after=git('ls-files','src').trim().split('\n').filter(p=>/\.m?js$/.test(p));
  const expected=before.flatMap(file=>declarations(git('show',baseline+':'+file))).sort();
  const current=after.flatMap(file=>declarations(readFileSync(new URL(file,root),'utf8'))).sort();
  assert.equal(expected.length,816);
  // IND-06A owner-only booking site discovery and unallocated rescheduling.
  const approved = [
    'get /api/saas/pipeline/booking-sites',
    'post /api/saas/pipeline/bookings/:id/reschedule',
  ];
  assert.deepEqual(current,[...expected,...approved].sort());
  assert.doesNotMatch(readFileSync(new URL('src/server.js',root),'utf8'),/c03-requirement-registry|worker-identity/);
});
