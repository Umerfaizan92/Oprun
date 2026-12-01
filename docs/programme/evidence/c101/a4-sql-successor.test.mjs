// CP101 reuses the CP100 synthetic fixture. Original independent probes are preserved.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createDb, verifyAuditChain, appendAuditLog } from '../../../../src/db.js';
import { installWorkerIdentityTestSchema, verifyWorkerIdentitySchema, workerIdentityTestWriter } from '../../../../src/worker-identity-schema.js';
import { createWorkerIdentityService } from '../../../../src/worker-identity.js';

const R = {};
const note = (k, v) => { R[k] = v; };
const refused = (f, re, key) => {
  let msg = null;
  try { f(); } catch (e) { msg = e.message; }
  if (key) note(key, msg === null ? 'ACCEPTED' : 'refused: ' + msg);
  assert.ok(msg !== null, `${key ?? 'operation'} was accepted`);
  if (re) assert.match(msg, re);
  return msg;
};
const ROLLBACK = 'c100 positive control rollback';
// Run f inside a trusted-writer transaction and roll it back; returns 'accepted' or the refusal message.
const control = (write, f) => { try { write(() => { f(); throw new Error(ROLLBACK); }); } catch (e) { return e.message === ROLLBACK ? 'accepted' : e.message; } };

function user(db, id, org, role) {
  db.prepare("INSERT INTO users(id,email,full_name,password_hash,password_salt,created_at,updated_at) VALUES(?,?,?,'x','x','now','now') ON CONFLICT DO NOTHING").run(id, id + '@example.test', id);
  db.prepare("INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES(?,?,?,'now')").run(org, id, role);
  db.prepare("INSERT INTO user_sessions(id,user_id,token_hash,expires_at,created_at,last_seen_at) VALUES(?,?,?,'2099-01-01T00:00:00.000Z','now','now') ON CONFLICT DO NOTHING").run(id, id, id);
}
const worker = (db, id, org, u) => db.prepare("INSERT INTO workers(id,organisation_id,user_id,full_name,created_at,updated_at) VALUES(?,?,?,'synthetic','now','now')").run(id, org, u ?? null);

// World: tenant t with owner, three manager reviewers and one requester per worker.
// Workers S (subject under test), P1, P2, P3, P4, Q. After build(): P1 confirmed X (distinct), P2 confirmed X
// (continuity via P1), P3 confirmed Y (distinct), P4 confirmed W (distinct). S has an admitted open case 'cS'.
function world({ extraWorkers = 0 } = {}) {
  const db = createDb(':memory:');
  installWorkerIdentityTestSchema(db, { isolatedTest: true });
  db.exec(`INSERT INTO organisations(id,name,slug,created_at,updated_at) VALUES('t','t','t','now','now'),('other','o','o','now','now')`);
  user(db, 'owner', 't', 'owner');
  for (const r of ['rv1', 'rv2', 'rv3']) user(db, r, 't', 'manager');
  const W = ['S', 'P1', 'P2', 'P3', 'P4', 'Q'];
  for (const w of W) { user(db, 'u' + w, 't', 'member'); worker(db, w, 't', 'u' + w); }
  for (let i = 0; i < extraWorkers; i++) worker(db, 'x' + String(i).padStart(3, '0'), 't');
  user(db, 'oowner', 'other', 'owner'); user(db, 'orv', 'other', 'manager'); user(db, 'uF', 'other', 'member'); worker(db, 'F', 'other', 'uF');
  let actor = 'owner', tenant = 't';
  const s = createWorkerIdentityService(db, { enabled: true, authenticatedContext: () => ({ session_id: actor, user_id: actor, organisation_id: tenant }),
    readiness: () => ({ writerCoverage: true, privacy: true, recovery: true }) });
  const as = (a, f, t = 't') => { const pa = actor, pt = tenant; actor = a; tenant = t; try { return f(); } finally { actor = pa; tenant = pt; } };
  const members = () => db.prepare("SELECT id FROM workers WHERE organisation_id='t' ORDER BY id").pluck().all();
  let seq = 0;
  const publish = (id = 'cap' + (seq + 1)) => as('owner', () => { const rev = s.closeRoster(); s.stage({ id, revision: rev, workers: members() }); s.publish({ id, expectedSequence: seq }); seq++; return rev; });
  const exp = Date.now() + 3_600_000;
  const head = w => db.prepare("SELECT * FROM wi_head WHERE tenant='t' AND subject=?").get(w);
  const caseRev = c => db.prepare("SELECT max(revision) n FROM wi_case_event WHERE tenant='t' AND case_id=?").get(c).n;
  // Review helper: open (case-bound when caseId given), record every roster member, optionally finalise.
  const review = ({ id, subject, rv = 'rv1', appt = 'g1', caseId = null, prior = null, support = [], unresolved = [], disposition = 'supported', outcome, finalise = true }) => as(rv, () => {
    s.openReview({ id, subject, appointment: appt, caseId, prior });
    for (const w of members()) s.recordDisposition({ review: id, worker: w, result: unresolved.includes(w) ? 'unresolved' : support.includes(w) ? 'supported' : 'refused' });
    if (finalise) return s.finalise({ review: id, disposition, outcome });
  });
  const open = (caseId, subject, rv = 'rv1', appt = 'g1') => { as('u' + subject, () => s.receive({ id: caseId, subject })); as(rv, () => s.transition({ caseId, expected: 1, expectedHead: null, action: 'admit', appointment: appt })); };
  const establish = (subject, caseId, action, target, support = [], rv = 'rv1', appt = 'g1') => {
    open(caseId, subject, rv, appt);
    review({ id: 'r-' + caseId, subject, rv, appt, caseId, support, outcome: { action, target } });
    return as(rv, () => s.transition({ caseId, expected: 2, expectedHead: null, action, target, appointment: appt, review: 'r-' + caseId }));
  };
  // Dispute subject's current identity through a new case (reviewer rv1 adjudicates the dispute).
  const dispute = (subject, caseId, rv = 'rv1', appt = 'g1') => {
    const h = head(subject);
    as('u' + subject, () => s.receive({ id: caseId, subject }));
    return as(rv, () => s.transition({ caseId, expected: 1, expectedHead: h.revision, action: 'dispute', target: h.identity, appointment: appt }));
  };
  const build = () => {
    publish();
    as('owner', () => { for (const [g, r] of [['g1', 'rv1'], ['g2', 'rv2'], ['g3', 'rv3']]) s.issueAppointment({ id: g, reviewer: r, expires: exp, reviewDue: exp }); });
    establish('P1', 'c1', 'distinct', 'X');
    establish('P2', 'c2', 'continuity', 'X', ['P1']);
    establish('P3', 'c3', 'distinct', 'Y');
    establish('P4', 'c4', 'distinct', 'W');
    open('cS', 'S');
    return api;
  };
  const api = { db, s, as, members, publish, head, caseRev, review, open, establish, dispute, build, write: workerIdentityTestWriter(db), exp };
  return api;
}

function snapshot(db) {
  return Object.fromEntries(['wi_case_review','wi_intent','wi_final','wi_decision','wi_head','wi_case_event',
    'wi_case_outcome','audit_logs'].map(table=>[table,db.prepare('SELECT * FROM '+table).all()]));
}

test('A4-11 successor: late binding and intent cannot convert an accounting decision',()=>{
  const w=world().build(),{db,write}=w;
  w.review({id:'open',subject:'S',finalise:false});
  const binding=(id,kind='INSERT',suffix='')=>db.exec(`${kind} INTO wi_case_review VALUES('t','${id}','cS',2) ${suffix}`);
  assert.equal(control(write,()=>binding('open')),'accepted');
  write(()=>{binding('open');db.exec("INSERT INTO wi_final VALUES('t','open')")});
  refused(()=>write(()=>binding('open','INSERT OR REPLACE')), /requires open review/);
  refused(()=>write(()=>binding('open','INSERT','ON CONFLICT DO UPDATE SET case_revision=2')), /requires open review/);
  refused(()=>write(()=>db.exec("INSERT INTO wi_case_review VALUES('other','open','cS',2)")), /FOREIGN KEY/);
  w.review({id:'accounting',subject:'S',support:['P1']});
  const before=snapshot(db);
  for(const [kind,suffix] of [['INSERT',''],['INSERT OR REPLACE',''],['INSERT','ON CONFLICT DO UPDATE SET case_revision=2']])
    refused(()=>write(()=>binding('accounting',kind,suffix)),/requires open review/);
  refused(()=>write(()=>db.exec("INSERT INTO wi_intent VALUES('t','accounting','continuity','X','P1',1)")),/requires undecided review/);
  refused(()=>w.as('rv1',()=>w.s.transition({caseId:'cS',expected:2,expectedHead:null,action:'continuity',target:'X',appointment:'g1',review:'accounting'})),/exact supported review/);
  assert.deepEqual(snapshot(db),before);
  assert.ok(verifyAuditChain(db,'t').ok);
  db.close();
});

test('outcome intent order is independently enforced even with a valid existing case binding',()=>{
  const w=world().build(),{db,write}=w;
  w.review({id:'prospective',subject:'S',caseId:'cS',support:['P1'],finalise:false});
  const intent=(id,tenant='t')=>db.prepare("INSERT INTO wi_intent VALUES(?,?,'continuity','X','P1',1)").run(tenant,id);
  assert.equal(control(write,()=>{db.exec("INSERT INTO wi_final VALUES('t','prospective')");intent('prospective')}),'accepted');
  w.review({id:'refusal',subject:'S',caseId:'cS',support:['P1'],disposition:'refused'});
  const before=snapshot(db);
  refused(()=>write(()=>intent('refusal')),/requires undecided review/);
  // Use an anchor-free shape to isolate the tenant-qualified FK.
  refused(()=>write(()=>db.exec("INSERT INTO wi_intent VALUES('other','refusal','distinct','new',NULL,NULL)")),/FOREIGN KEY/);
  assert.deepEqual(snapshot(db),before);
  w.as('rv1',()=>w.s.finalise({review:'prospective',disposition:'supported',outcome:{action:'continuity',target:'X'}}));
  refused(()=>write(()=>db.exec("UPDATE wi_intent SET target='Y' WHERE review='prospective'")),/immutable/);
  refused(()=>write(()=>db.exec("DELETE FROM wi_intent WHERE review='prospective'")),/immutable/);
  db.close();
});

test('A4-10/12 successor: chosen anchor cannot hide any conflicting supported peer',()=>{
  const w=world().build(),{db,write}=w;
  const attempt=(id,action,target,anchor=null)=>control(write,()=>{
    db.prepare("INSERT INTO wi_final VALUES('t',?)").run(id);
    db.prepare("INSERT INTO wi_intent VALUES('t',?,?,?,?,?)").run(id,action,target,anchor,anchor?w.head(anchor).revision:null);
  });
  for(const [id,support] of [['agreement',['P1','P2']],['contradiction',['P1','P3']],['unanchored',['P1','Q']],['distinct',[]]])
    w.review({id,subject:'S',caseId:'cS',support,finalise:false});
  assert.equal(attempt('agreement','continuity','X','P1'),'accepted');
  assert.equal(attempt('agreement','correct','X','P1'),'accepted');
  assert.match(attempt('agreement','continuity','X','P3'),/candidate evidence mismatch/);
  assert.equal(attempt('distinct','distinct','new'),'accepted');
  assert.equal(attempt('distinct','correct_distinct','new'),'accepted');
  assert.equal(attempt('distinct','reaffirm','X'),'accepted');
  assert.equal(attempt('agreement','reaffirm','X'),'accepted');
  assert.match(attempt('agreement','distinct','new'),/candidate evidence mismatch/);
  for(const id of ['contradiction','unanchored']) {
    for(const action of ['continuity','correct'])assert.match(attempt(id,action,'X','P1'),/candidate evidence mismatch/);
    assert.match(attempt(id,'reaffirm','X'),/candidate evidence mismatch/);
  }
  const before=snapshot(db);
  // A4-12 combined transaction must stop at the intent, before audit or decision writes.
  const rejected=control(write,()=>{
    db.exec("INSERT INTO wi_final VALUES('t','contradiction')");
    db.exec("INSERT INTO wi_intent VALUES('t','contradiction','continuity','X','P1',1)");
    appendAuditLog(db,{organisation_id:'t',user_id:'rv1',user_role:'manager',module:'worker_identity',
      action:'worker_identity.decision',entity_type:'worker_identity',entity_id:'contradiction',metadata:{}});
  });
  assert.match(rejected,/candidate evidence mismatch/);
  const review=db.prepare("SELECT * FROM wi_review WHERE id='contradiction'").get();
  const ap=db.prepare("SELECT * FROM wi_appointment WHERE id=?").get(review.appointment);
  refused(()=>write(()=>{
    db.exec("INSERT INTO wi_final VALUES('t','contradiction')");
    const event=appendAuditLog(db,{organisation_id:'t',user_id:review.reviewer,user_role:'manager',module:'worker_identity',
      action:'worker_identity.decision',entity_type:'worker_identity',entity_id:'contradiction',metadata:{}});
    db.prepare('INSERT INTO wi_decision VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').run('t',review.subject,1,review.id,
      review.publication,review.capture,review.requester,review.requester_generation,review.appointment,review.reviewer,
      review.reviewer_generation,ap.issuer,ap.issuer_generation,'supported',event.id);
  }),/decision requires intent/);
  assert.deepEqual(snapshot(db),before);
  w.dispute('P2','held-peer');
  assert.match(attempt('agreement','reaffirm','X'),/candidate evidence mismatch/);
  assert.equal(db.pragma('integrity_check',{simple:true}),'ok');
  assert.equal(db.pragma('foreign_key_check').length,0);
  db.close();
});

test('exact installer validates each SQL correction and fails closed on trigger drift',()=>{
  for(const trigger of ['wi_case_review_before_final','wi_intent_before_decision','wi_intent_anchor']){
    const w=world();
    assert.doesNotThrow(()=>verifyWorkerIdentitySchema(w.db));
    const row=w.db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND name=?").get(trigger);
    assert.match(row.sql,/BEFORE INSERT/);
    w.db.exec('DROP TRIGGER '+trigger);
    refused(()=>verifyWorkerIdentitySchema(w.db),/schema drift/);
    refused(()=>w.s.current(),/schema drift/);
    refused(()=>createWorkerIdentityService(w.db).current(),/disabled/);
    w.db.close();
  }
});
