// Successor to the CP108 static registry isolation assertion. The old assertion scans
// a common name prefix, which now also matches the D2 library's own DDL locator.
import assert from 'node:assert/strict';
import { readFileSync,readdirSync } from 'node:fs';
import test from 'node:test';

test('C03-01/14 neither synthetic registry is imported by deployed code',()=>{
  for (const dir of ['src','scripts','saas']) {
    const root=new URL('../../'+dir+'/',import.meta.url);
    for (const name of readdirSync(root,{recursive:true})) {
      if (!/\.(?:m?js|html)$/.test(name)) continue;
      let source=readFileSync(new URL(name,root),'utf8');
      if (dir==='src' && name==='c03-requirement-registry.js') {
        source=source.replace("'./c03-requirement-registry.sql'","''")
          .replace('function createSyntheticRequirementRegistry(','function (');
      }
      if (dir==='src' && name==='c03-requirement-registry-d2.js') {
        source=source.replace("'./c03-requirement-registry-d2.sql'","''")
          .replace('function createDurableRequirementRegistry(','function (');
      }
      assert.doesNotMatch(source,/c03-requirement-registry|createSyntheticRequirementRegistry|createDurableRequirementRegistry/,name);
    }
  }
});
