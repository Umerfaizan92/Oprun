import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, readdirSync } from 'node:fs';
import Database from 'better-sqlite3';
import { createSyntheticRequirementRegistry } from '../../../../src/c03-requirement-registry.js';

const author={actor:'fixture-author',capability:'author'};
const reviewer={actor:'fixture-reviewer',capability:'publication_review'};
const id='fixture-trade';
const spec={
  jurisdiction:{country:'AU',subdivision:'WA',geographicScope:'subdivision'},
  activity:'fixture-repair',operation:'fixture-operation',locationClass:'fixture-premises',
  subject:'worker',workerRole:'fixture-worker',requirementCategory:'fixture-condition',
  evidenceCategory:'licence',origin:'legal_obligation',applicability:'specified',
  conditions:['fixture-supervision'],effectiveOn:'2027-01-01',verificationMethod:'none',
  authorityLimit:'synthetic_only',retention:'p1_pending',privacy:'no_subscriber_data',
  source:{kind:'synthetic',reference:'https://registry.example.test/fixtures/trade',
    provision:'fixture:section-1',publishedOn:'2026-11-30',retrievedOn:'2026-12-02',
    snapshot:'Synthetic fixture: Example source snapshot.'},
};

function fixture(t) {
  const grants=new Map([['author',author],['reviewer',reviewer]]);
  const registry=createSyntheticRequirementRegistry(context=>grants.get(context));
  t.after(()=>registry.close());
  return {registry,grants};
}

test('C03-03/04/12/15 synthetic provenance and revision history survive explicit supersession and withdrawal',t=>{
  const {registry}=fixture(t);
  const one=registry.draft('author',id,0,spec);
  assert.equal(one.specification.source.digest,createHash('sha256').update(spec.source.snapshot).digest('hex'));
  assert.deepEqual(one.specification.source,{...spec.source,digest:one.specification.source.digest});
  assert.equal(one.specification.effectiveOn,'2027-01-01');
  const two=registry.publish('reviewer',id,1);
  assert.deepEqual(two.specification,one.specification);
  assert.equal(two.predecessor,1);
  assert.equal(two.supersedes,null);
  assert.throws(()=>registry.draft('author',id,1,spec),/revision conflict/);
  const three=registry.draft('author',id,2,{...spec,subject:'organisation',workerRole:null,
    origin:'recommended_practice',applicability:'unresolved',effectiveOn:'2028-01-01',
    jurisdiction:{country:'AU',subdivision:null,geographicScope:'unresolved'}});
  assert.equal(three.specification.applicability,'unresolved');
  const four=registry.publish('reviewer',id,3);
  assert.equal(four.supersedes,2);
  assert.equal(four.specification.subject,'organisation');
  assert.equal(four.specification.applicability,'unresolved');
  assert.throws(()=>registry.withdraw('reviewer',id,4),/independent review/);
  const other=createSyntheticRequirementRegistry(()=>reviewer);
  assert.deepEqual(other.history(null,id),[]);
  other.close();
  assert.deepEqual(registry.history('reviewer',id),[one,two,three,four]);
});

test('C03-09/10/11 platform capabilities are renewed per operation and independent',t=>{
  const {registry,grants}=fixture(t);
  registry.draft('author',id,0,spec);
  const subscriber={actor:'fixture-owner',capability:'publication_review',tenant:'fixture-tenant'};
  assert.throws(()=>registry.history(subscriber,id),/authority denied/);
  assert.throws(()=>registry.publish(subscriber,id,1),/authority denied/);
  assert.throws(()=>registry.publish('author',id,1),/authority denied/);
  grants.set('same',{...reviewer,actor:author.actor});
  assert.throws(()=>registry.publish('same',id,1),/independent review/);
  assert.throws(()=>registry.draft('reviewer',id,1,spec),/authority denied/);
  grants.delete('reviewer');
  assert.throws(()=>registry.publish('reviewer',id,1),/authority denied/);
  grants.set('reviewer',reviewer);
  const published=registry.publish('reviewer',id,1);
  grants.set('second',{...reviewer,actor:'fixture-second-reviewer'});
  const withdrawn=registry.withdraw('second',id,2);
  assert.equal(withdrawn.event,'withdrawn');
  assert.deepEqual(withdrawn.specification,published.specification);
  assert.equal(withdrawn.predecessor,published.revision);
  assert.throws(()=>registry.publish('reviewer',id,3),/independent review/);
});

test('C03-03/04/07/08/13/14/15 rejects live sources, tenant data, malformed scope and calendar dates',t=>{
  const {registry}=fixture(t);
  for(const payload of [
    {...spec,source:{...spec.source,reference:'https://government.example/licences'}},
    {...spec,source:{...spec.source,retrievedOn:'2026-11-01'}},
    {...spec,tenant:'fixture-tenant'},
    {...spec,evidenceId:'fixture-evidence'},
    {...spec,subject:'organisation'},
    {...spec,jurisdiction:{...spec.jurisdiction,subdivision:null}},
    {...spec,effectiveOn:'2027-02-29'},
    {...spec,expiresOn:'2026-01-01'},
    {...spec,verificationMethod:'manual_official'},
    {...spec,source:{...spec.source,verified:true}},
    {...spec,retention:'seven_years'},
  ]) assert.throws(()=>registry.draft('author',id,0,payload),/invalid synthetic requirement/);
  const draft=registry.draft('author',id,0,{...spec,applicability:'unresolved',effectiveOn:null});
  assert.equal(draft.specification.effectiveOn,null);
  assert.throws(()=>registry.publish('reviewer',id,1),/effective date required/);
  assert.equal(registry.history('author',id).length,1);
  assert.deepEqual(Object.keys(registry).sort(),['close','draft','history','publish','withdraw']);
});

test('CP076-A03/A10 exact private SQLite objects, version, relational links and immutable history',t=>{
  const db=new Database(':memory:');
  t.after(()=>db.close());
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  db.exec(readFileSync(new URL('../../../../src/c03-requirement-registry.sql',import.meta.url),'utf8'));
  assert.deepEqual(db.prepare("SELECT name FROM sqlite_schema WHERE sql IS NOT NULL ORDER BY name").pluck().all(),
    ['c03_registry_append','c03_registry_no_delete','c03_registry_no_update','c03_registry_revisions']);
  assert.equal(db.pragma('user_version',{simple:true}),1);
  const add=db.prepare('INSERT INTO c03_registry_revisions VALUES (?,?,?,?,?,?,?,?)');
  add.run(id,1,null,'draft',author.actor,'synthetic',null,'{}');
  assert.throws(()=>add.run(id,3,1,'draft',author.actor,'synthetic',null,'{}'),/revision/);
  assert.throws(()=>add.run(id,2,1,'published',author.actor,'synthetic',null,'{}'),/revision/);
  assert.throws(()=>add.run(id,2,1,'published',reviewer.actor,'synthetic',null,'{"edited":1}'),/revision/);
  assert.throws(()=>add.run('fixture-other',1,null,'published',reviewer.actor,'synthetic',null,'{}'),/revision/);
  add.run(id,2,1,'published',reviewer.actor,'synthetic',null,'{}');
  assert.throws(()=>db.exec("UPDATE c03_registry_revisions SET actor='fixture-change'"),/immutable/);
  assert.throws(()=>db.exec('DELETE FROM c03_registry_revisions'),/immutable/);
  for(const prefix of ['INSERT OR REPLACE','INSERT']) {
    assert.throws(()=>db.prepare(prefix+' INTO c03_registry_revisions VALUES (?,?,?,?,?,?,?,?)'+
      (prefix==='INSERT'?' ON CONFLICT(requirement_id,revision) DO UPDATE SET actor=excluded.actor':''))
      .run(id,2,1,'draft',author.actor,'synthetic',null,'{}'),/revision|immutable/);
  }
  assert.deepEqual(db.pragma('foreign_key_check'),[]);
  assert.equal(db.pragma('integrity_check',{simple:true}),'ok');
});

test('C03-01/14 the synthetic registry is not imported by deployed source or scripts',()=>{
  for(const dir of ['src','scripts','saas']){
    const root=new URL('../../../../'+dir+'/',import.meta.url);
    for(const name of readdirSync(root,{recursive:true})){
      if(!/\.(?:m?js|html)$/.test(name)||name==='c03-requirement-registry.js')continue;
      assert.doesNotMatch(readFileSync(new URL(name,root),'utf8'),/c03-requirement-registry|createSyntheticRequirementRegistry/,name);
    }
  }
});
