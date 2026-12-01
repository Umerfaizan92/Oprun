import test from 'node:test';
import assert from 'node:assert/strict';
import { DatabaseSync } from 'node:sqlite';

test('synthetic copies execute C-5 statements and detect unavailable instrumentation',()=>{
  const db=new DatabaseSync(':memory:');
  db.exec(`CREATE TABLE epoch(revision INTEGER); INSERT INTO epoch VALUES(0);
    CREATE TABLE worker_documents(id,document_name,stored_path,mime_type,size_bytes,verification_status,updated_at);
    INSERT INTO worker_documents(id) VALUES('doc');
    CREATE TABLE worker_compliance_requirements(worker_id,category,status,evidence_reference,evidence_note,issue_date,expiry_date,
      verification_method,verified_by_user_id,verified_at,last_checked_at,updated_at,id,requirement_code,organisation_id,label,required,official_source_name,official_source_url,condition_note,metadata_json,created_at);
    INSERT INTO worker_compliance_requirements(worker_id,category,id) VALUES('w','identity','q');
    CREATE TABLE c03_evidence(a,b,c,d,e,f,g,h,i,j);
    CREATE TABLE c03_evidence_revisions(a,b,c,d,e,f,g,h,i,j,k,l,m,n,o,p,q);
    CREATE TABLE workers(id,status,approved_for_scheduling,updated_at,organisation_id,user_id);
    INSERT INTO workers VALUES('w','active',1,'old','t','u');
    CREATE TABLE memberships(organisation_id,user_id,role,created_at);
    INSERT INTO memberships VALUES('t','u','manager','old');
    CREATE TABLE users(id,active);
    INSERT INTO users VALUES('u',1);`);
  const sources=[
    ['worker_documents','UPDATE'],['worker_compliance_requirements','UPDATE'],
    ['worker_compliance_requirements','DELETE'],['worker_compliance_requirements','INSERT'],['c03_evidence','INSERT'],['c03_evidence_revisions','INSERT'],
    ['workers','UPDATE'],['memberships','UPDATE'],['users','UPDATE'],
  ];
  const names=sources.map(([table,operation])=>table+'_'+operation);
  for(const [i,[table,operation]] of sources.entries())
    db.exec(`CREATE TRIGGER ${names[i]} AFTER ${operation} ON ${table}
      BEGIN UPDATE epoch SET revision=revision+1; END;`);
  const observed=()=>db.prepare('SELECT revision FROM epoch').get().revision;
  const operations=[
    ["UPDATE worker_documents SET document_name=?,stored_path=?,mime_type=?,size_bytes=?,verification_status='review_required',updated_at=? WHERE id=?",
      ['synthetic','fake-path','example/test',1,'now','doc']],
    ['UPDATE worker_compliance_requirements SET status=?,evidence_reference=?,evidence_note=?,issue_date=?,expiry_date=?,verification_method=COALESCE(?,verification_method),verified_by_user_id=?,verified_at=?,last_checked_at=?,updated_at=? WHERE id=?',
      ['review_required',null,null,null,null,null,null,null,'now','now','q']],
    ["DELETE FROM worker_compliance_requirements WHERE worker_id=? AND category IN ('identity','work_rights')",['w']],
    [`INSERT OR IGNORE INTO worker_compliance_requirements
      (id,organisation_id,worker_id,requirement_code,category,label,required,status,verification_method,official_source_name,official_source_url,condition_note,metadata_json,created_at,updated_at)
      VALUES (?,?,?,?,?,?,1,'pending',?,?,?,?,?, ?,?)`,
      ['q2','t','w','worker_terms_acceptance','declaration','synthetic','authorised_review',null,null,null,'{}','now','now']],
    ["UPDATE worker_compliance_requirements SET status='verified',evidence_reference='worker self-acknowledgement',evidence_note='Accepted through secure limited-access onboarding link',verified_at=?,last_checked_at=?,updated_at=? WHERE worker_id=? AND requirement_code IN ('worker_terms_acceptance','worker_privacy_acknowledgement')",
      ['now','now','now','w']],
    ['INSERT INTO c03_evidence VALUES (?,?,?,?,?,?,?,?,?,?)',Array(10).fill('synthetic')],
    ['INSERT INTO c03_evidence_revisions VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)',Array(17).fill('synthetic')],
    ["UPDATE workers SET status='inactive',approved_for_scheduling=0,updated_at=? WHERE organisation_id=? AND user_id=?",['now','t','u']],
    ['UPDATE memberships SET role=? WHERE organisation_id=? AND user_id=?',['admin','t','u']],
    ['UPDATE users SET active=? WHERE id=?',[0,'u']],
  ];
  for(const [sql,params] of operations){
    const prior=observed();
    assert.equal(db.prepare(sql).run(...params).changes,1);
    assert.equal(observed(),prior+1);
  }
  const ready=()=>names.every(name=>db.prepare("SELECT 1 FROM sqlite_schema WHERE type='trigger' AND name=?").get(name));
  assert.equal(ready(),true);
  const prior=observed();
  db.exec('DROP TRIGGER workers_UPDATE');
  assert.equal(db.prepare("UPDATE workers SET status='active' WHERE id='w'").run().changes,1);
  assert.equal(observed(),prior);
  assert.equal(ready(),false);
  db.close();
});
