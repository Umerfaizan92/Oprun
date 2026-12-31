// Proposed successor to the CP108 static isolation assertion.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import test from 'node:test';

const root=new URL('../../',import.meta.url);
const boundary=/c03-requirement-registry|createSyntheticRequirementRegistry|createDurableRequirementRegistry|c04-foundation|createSyntheticCommerceFoundation|\bc03_registry_revisions\b|\bregistry_(?:events|identity|state)\b|\bc04_fixture_records\b/;
const libraries={
  'src/c03-requirement-registry.js':{
    self:"const ddl = readFileSync(new URL('./c03-requirement-registry.sql', import.meta.url), 'utf8');",
    factory:'export function createSyntheticRequirementRegistry(authorize) {',
    tables:/\bc03_registry_revisions\b/g,
  },
  'src/c03-requirement-registry-d2.js':{
    self:"const ddl = readFileSync(new URL('./c03-requirement-registry-d2.sql', import.meta.url),'utf8');",
    factory:'export function createDurableRequirementRegistry(options) {',
    tables:/\bregistry_(?:events|identity|state)\b/g,
  },
  'src/finance/c04-foundation.js':{
    self:"const schema=readFileSync(new URL('./c04-foundation.sql',import.meta.url),'utf8');",
    factory:'export function createSyntheticCommerceFoundation(authorize) {',
    tables:/\bc04_fixture_records\b/g,
  },
};
const fixtureOnly=new Set([
  'src/c03-requirement-registry.sql','src/c03-requirement-registry-d2.sql',
  'src/finance/c04-foundation.sql','scripts/c04-foundation.test.mjs',
]);

const defensiveTestPath='scripts/exec06-route-inventory.test.mjs';
const defensiveAssertion="  assert.doesNotMatch(readFileSync(new URL('../src/server.js',import.meta.url),'utf8'),/c03-requirement-registry|worker-identity/);";

function verifyIsolation(path,source) {
  if(path===defensiveTestPath){
    const lines=source.split('\n');
    const matches=lines.filter(line=>line===defensiveAssertion);
    assert.equal(matches.length,1,path);
    lines.splice(lines.indexOf(defensiveAssertion),1);
    source=lines.join('\n');
  }
  const library=libraries[path];
  if (library) {
    const lines=source.split('\n');
    for (const exact of [library.self,library.factory]) {
      assert.equal(lines.filter(line=>line===exact).length,1,path);
      lines.splice(lines.indexOf(exact),1);
    }
    source=lines.join('\n').replace(library.tables,'');
  }
  assert.doesNotMatch(source,boundary,path);
}

test('C03-01/14 and C04 isolated foundations have no deployed references',()=>{
  const tracked=execFileSync('git',['ls-files','-z'],{cwd:fileURLToPath(root),encoding:'utf8'}).split('\0');
  const deployed=/^(?:src\/|saas\/|scripts\/|\.github\/|render(?:\.staging)?\.ya?ml$|Dockerfile[^/]*$|docker-compose[^/]*$|Procfile$|package\.json$)/;
  const textFile=/\.(?:m?[jt]s|cjs|html|ya?ml|sql|json|sh)$|(?:^|\/)(?:Dockerfile[^/]*|Procfile)$/;
  for(const path of tracked){
    if(!deployed.test(path)||!textFile.test(path)||fixtureOnly.has(path)) continue;
    verifyIsolation(path,readFileSync(new URL(path,root),'utf8'));
  }
});

test('isolation scan rejects imports, installers and deployment wiring outside exact library allowances',()=>{
  for (const [path,source] of [
    ['src/server.js',"import './c03-requirement-registry.js'"],
    ['src/server.js',"await import('./c03-requirement-registry-d2.js')"],
    ['src/db.js',"db.exec('CREATE TABLE registry_events (id TEXT)')"],
    ['src/schema.sql','CREATE TABLE c03_registry_revisions (id TEXT)'],
    ['.github/workflows/deploy.yml','run: node src/c03-requirement-registry-d2.js'],
    ['render.yaml','startCommand: node src/finance/c04-foundation.js'],
    ['src/finance/service.js','createSyntheticCommerceFoundation()'],
  ]) assert.throws(()=>verifyIsolation(path,source),{name:'AssertionError'});

  for (const [path,library] of Object.entries(libraries)) {
    const own=library.self+'\n'+library.factory+'\n}';
    assert.doesNotThrow(()=>verifyIsolation(path,own));
    assert.throws(()=>verifyIsolation('src/server.js',own),{name:'AssertionError'});
    assert.throws(()=>verifyIsolation(path,own+'\n'+library.self),{name:'AssertionError'});
    assert.throws(()=>verifyIsolation(path,own.replace('new URL','new OtherURL')),{name:'AssertionError'});
    assert.throws(()=>verifyIsolation(path,own+'\nimport "./c03-requirement-registry-d2.js"'),{name:'AssertionError'});
  }
});

test('defensive assertion allowance is exact and cannot conceal deployment wiring',()=>{
  assert.doesNotThrow(
    ()=>verifyIsolation(defensiveTestPath,defensiveAssertion)
  );

  for(const source of [
    defensiveAssertion+'\n'+defensiveAssertion,
    defensiveAssertion+'\nimport "./c03-requirement-registry-d2.js"',
    defensiveAssertion+'\ncreateDurableRequirementRegistry()',
    defensiveAssertion.replace('doesNotMatch','match'),
    defensiveAssertion.replace('worker-identity','other')
  ]){
    assert.throws(
      ()=>verifyIsolation(defensiveTestPath,source),
      {name:'AssertionError'}
    );
  }

  assert.throws(
    ()=>verifyIsolation('src/server.js',defensiveAssertion),
    {name:'AssertionError'}
  );
});
