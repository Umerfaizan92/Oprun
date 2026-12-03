import assert from 'node:assert/strict';
import test from 'node:test';
import { createSyntheticEligibilityMonitor } from './fixtures/ind05-eligibility.mjs';

function fixture() {
  const scope = Object.fromEntries(['tenant','subject','activity','location','jurisdiction','operation']
    .map(field => [field, 'fixture-' + field]));
  const submittedAt = '2026-11-01T00:00:00.000Z';
  const at = '2026-12-01T00:00:00.000Z';
  const expiresAt = '2027-01-01T00:00:00.000Z';
  const requirement = {...scope,id:'fixture-rule',state:'published',revision:2,effectiveAt:submittedAt,expiresAt};
  const target = {...scope,requirement:requirement.id,requirementRevision:2};
  const evidence = {...target,id:'fixture-record',revision:3,state:'submitted',submittedAt,expiresAt,submittedBy:'fixture-submitter'};
  const decision = {...target,evidence:evidence.id,evidenceRevision:3,epoch:1,at,expiresAt};
  const verification = {...decision,actor:'fixture-reviewer',state:'verified',provenance:'fixture-provider-receipt',revision:4};
  const approval = {...decision,actor:'fixture-approver',state:'approved',rationale:'fixture-rationale',verificationRevision:4};
  const humans = [['reviewer','verify'],['approver','approve']].map(([id,permission])=>
    ({id:'fixture-'+id,tenant:scope.tenant,kind:'human',active:true,epoch:1,permissions:[permission]}));
  const snapshot = {scope,requirement,evidence,verification,approval,humans};
  const session = {tenant:scope.tenant,qualified:true};
  const monitor = createSyntheticEligibilityMonitor({
    clock:()=> '2026-12-03T00:00:00.000Z',
    authorize:(identity, targetScope)=>identity?.qualified===true && identity.tenant===targetScope.tenant,
    readSnapshot:()=>snapshot,
  });
  return {scope,session,snapshot,monitor};
}

const cases = [
  ['complete human review does not activate execution', () => {}, 'synthetic_review_complete'],
  ['withdrawn requirement', s => {s.requirement.state='withdrawn';}, 'requirement_unresolved'],
  ['missing evidence', s => {delete s.evidence;}, 'evidence_missing'],
  ['location mismatch', s => {s.evidence.location='fixture-foreign';}, 'evidence_out_of_scope'],
  ['changed requirement revision', s => {s.requirement.revision++;}, 'evidence_out_of_scope'],
  ['pending review', s => {delete s.verification;}, 'verification_pending'],
  ['expired evidence at exclusive boundary', s => {s.evidence.expiresAt='2026-12-03T00:00:00.000Z';}, 'evidence_expired'],
  ['withdrawn evidence', s => {s.evidence.state='withdrawn';}, 'evidence_withdrawn'],
  ['rejected evidence', s => {s.verification.state='rejected';}, 'verification_rejected'],
  ['missing attributable provenance', s => {delete s.verification.provenance;}, 'verification_invalid'],
  ['revoked verifier', s => {s.humans[0].active=false;}, 'verification_invalid'],
  ['stale evidence revision', s => {s.evidence.revision++;}, 'verification_invalid'],
  ['pending approval', s => {delete s.approval;}, 'approval_pending'],
  ['different tenant approver', s => {s.humans[1].tenant='fixture-other';}, 'approval_invalid'],
  ['self approval', s => {s.approval.actor=s.verification.actor;s.humans[0].permissions.push('approve');}, 'approval_invalid'],
  ['AI approval', s => {s.humans[1].kind='ai';}, 'approval_invalid'],
  ['superseded approval session', s => {s.humans[1].epoch++;}, 'approval_invalid'],
  ['superseded verification decision', s => {s.verification.revision++;}, 'approval_invalid'],
];

for (const [label, change, state] of cases) {
  test(label, () => {
    const {scope,session,snapshot,monitor}=fixture();
    change(snapshot);
    assert.deepEqual(monitor.inspect(session,scope), {
      allowed:false, reason:'regulated_activation_gated', evidenceState:state,
    });
  });
}

test('foreign and anonymous callers receive no evidence status', () => {
  const {scope,session,monitor}=fixture();
  const denied={allowed:false,reason:'unavailable'};
  assert.deepEqual(monitor.inspect(null,scope),denied);
  assert.deepEqual(monitor.inspect(session,{...scope,tenant:'fixture-other'}),denied);
  assert.deepEqual(monitor.inspect(session,{...scope,subject:'fixture-other'}),denied);
});

test('unavailable snapshot or authority fails closed', () => {
  const {scope,session}=fixture();
  const monitor=createSyntheticEligibilityMonitor({
    authorize:()=>true,
    readSnapshot:()=>{throw new Error('private backend detail');},
    clock:()=> '2026-12-03T00:00:00.000Z',
  });
  assert.deepEqual(monitor.inspect(session,scope),{allowed:false,reason:'unavailable'});
});
