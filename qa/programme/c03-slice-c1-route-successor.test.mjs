import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const baseline='0dee7f81c1bd7b2043d23acc4a03e1ce35e374e4';
const before=file=>execFileSync('git',['show',baseline+':'+file],{encoding:'utf8'});
const current=file=>readFileSync(new URL('../../'+file,import.meta.url),'utf8');
const routes=code=>[...code.matchAll(/\bapp\.(get|post|put|patch|delete)\(\s*(['"])(\/[^'"]+)\2/g)]
  .map(([,method,,path])=>method+' '+path).sort();

test('CP104 successor allows only the isolated owner evidence list on the audited route sources',()=>{
  const evidence='src/c03-evidence.js', server='src/server.js';
  assert.deepEqual(routes(current(evidence)),[...routes(before(evidence)),'get /api/saas/c03/evidence'].sort());
  assert.deepEqual(routes(current(server)),routes(before(server)));
  assert.match(current(evidence),/if\(enableRegister\)app.get\('\/api\/saas\/c03\/evidence'/);
  for(const guard of ["env.NODE_ENV==='test'","process.connected","typeof process.send==='function'","env.OPRUN_TEST_READINESS","env.OPRUN_TEST_C03_REGISTER==='1'"]){
    assert.ok(current(server).split('const enableC03Register=')[1]?.split(';')[0].includes(guard),guard);
  }
  assert.match(current(server),/enableRegister:enableC03Register,/);
  assert.match(current(server),/enableC03Register && req.saas.role==='owner' \?/);
  assert.equal(current('src/c03-schema.js'),before('src/c03-schema.js'));
  assert.equal(current('src/worker-identity.js'),before('src/worker-identity.js'));
});
