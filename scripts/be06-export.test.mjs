import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtempSync, readFileSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { exportSynthetic, fixtureSchema } from './fixtures/be06-export.mjs';

function fixture(t) {
  const scratch=mkdtempSync(join(tmpdir(),'be06-test-'));
  t.after(()=>rmSync(scratch,{recursive:true,force:true}));
  const source=join(scratch,'fixture.sqlite');
  const db=new Database(source);
  t.after(()=>db.close());
  db.pragma('journal_mode=WAL');
  db.exec(fixtureSchema);
  db.exec(`INSERT INTO fixture_customers VALUES ('fixture-local',1,'Customer before','PRIVATE'),('fixture-foreign',1,'FOREIGN','SECRET');
    INSERT INTO fixture_jobs VALUES ('fixture-local',1,1,50),('fixture-local',2,1,25),('fixture-foreign',1,1,10);`);
  const args={scratch,source,tenant:'fixture-local',authorize:tenant=>tenant==='fixture-local',pageSize:1};
  return {db,args,files:()=>readdirSync(scratch).filter(f=>f.startsWith('be06-export-'))};
}

test('stable snapshot preserves tenant-qualified links, counts and checksum during WAL writes', t=>{
  const f=fixture(t);
  let changed=false;
  const result=exportSynthetic({...f.args,onPage(){
    if(changed) return;
    changed=true;
    f.db.exec("UPDATE fixture_customers SET name='Customer after' WHERE tenant='fixture-local'; INSERT INTO fixture_jobs VALUES ('fixture-local',3,1,99)");
  }});
  try {
    const text=readFileSync(result.file,'utf8');
    const lines=text.trimEnd().split('\n');
    const {manifest}=JSON.parse(lines.pop());
    assert.deepEqual(manifest.counts,{customers:1,jobs:2});
    assert.equal(manifest.complete,false);
    assert.equal(manifest.selected_projection_complete,true);
    assert.equal(manifest.record_sha256,createHash('sha256').update(lines.join('\n')+'\n').digest('hex'));
    assert.match(text,/Customer before/);
    assert.doesNotMatch(text,/Customer after|FOREIGN|PRIVATE|SECRET/);
    const records=lines.map(line=>JSON.parse(line));
    assert.deepEqual(records.slice(1).map(({row})=>[row.id,row.customer_id]),[[1,1],[2,1]]);
    assert.equal(f.db.prepare("SELECT COUNT(*) n FROM fixture_jobs WHERE tenant='fixture-local'").get().n,3);
  } finally { result.dispose(); }
  assert.deepEqual(f.files(),[]);
});

test('unauthorised, revoked, expired, cancelled, interrupted and oversized exports clean up', t=>{
  const f=fixture(t);
  for(const session of [null,{owner:false},{owner:true,expired:true},{owner:true,revoked:true},{owner:true,tenant:'fixture-foreign'}]) {
    assert.throws(()=>exportSynthetic({...f.args,authorize:tenant=>session?.owner===true &&
      !session.expired && !session.revoked && session.tenant===tenant}),/not authorised/);
  }
  let allowed=true;
  assert.throws(()=>exportSynthetic({...f.args,authorize:()=>allowed,onPage(){allowed=false;}}),/not authorised/);
  const controller=new AbortController();
  assert.throws(()=>exportSynthetic({...f.args,signal:controller.signal,onPage(){controller.abort();}}),/cancelled/);
  assert.throws(()=>exportSynthetic({...f.args,onPage(){throw new Error('synthetic interruption');}}),/synthetic interruption/);
  assert.throws(()=>exportSynthetic({...f.args,maxBytes:32}),/storage limit/);
  assert.deepEqual(f.files(),[]);
  assert.equal(f.db.pragma('wal_checkpoint(TRUNCATE)')[0].busy,0);
});
