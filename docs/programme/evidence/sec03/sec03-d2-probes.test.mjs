// SEC-03 independent probes (Claude-owned) for ENG-04 Boundary A and ENG-03 C04, beyond the ENG-04/ENG-03 test files.
// Synthetic only: private scratch ledgers under /tmp/oprun-registry-d2-*, in-memory C04, no application database.
import test from 'node:test';
import assert from 'node:assert/strict';
import { chmodSync, copyFileSync, linkSync, mkdtempSync, renameSync, rmSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createDurableRequirementRegistry } from '../../../../src/c03-requirement-registry-d2.js';
import { createSyntheticCommerceFoundation } from '../../../../src/finance/c04-foundation.js';

const R = {}; const note = (k, v) => { R[k] = v; };
test.after(() => { if (process.env.SEC03_RESULTS) writeFileSync(process.env.SEC03_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });
const W = { code: 'fixture-attested', conflictDeclaredNone: true };
const comp = { reference: 'fixture-competence', expiresAt: '2099-01-01T00:00:00.000Z', active: true };
const A = { actor: 'fixture-author', capability: 'registry_author', sessionEpoch: 'fixture-session' };
const A2 = { ...A, actor: 'fixture-author-two' };
const V = { actor: 'fixture-reviewer', capability: 'registry_reviewer', sessionEpoch: 'fixture-session', competence: comp };
const V2 = { ...V, actor: 'fixture-reviewer-two' }, V3 = { ...V, actor: 'fixture-reviewer-three' };
const id = 'fixture-stream';
const spec = (over = {}) => ({
  jurisdiction: { country: 'AU', subdivision: null, localAuthorityCode: null, regulatorCode: null, instrumentScopeCode: null, geographicScope: 'national' },
  activity: 'fixture_activity', operation: 'fixture_operation', businessStructure: null, locationClass: null, workerRole: null,
  subject: 'organisation', requirementCategory: 'fixture_requirement', evidenceCategory: 'licence', origin: 'platform_policy',
  applicability: 'specified', conditions: [], temporalMode: 'calendar_date_range', effectiveOn: '2026-01-01', expiresOn: null,
  transitionalRuleCode: null, verificationMethod: 'none', authorityLimit: 'synthetic_only', retentionPolicy: 'p1_pending', privacy: 'no_subscriber_data',
  replacesWithdrawnRevision: null,
  source: { kind: 'synthetic', reference: 'https://registry.example.test/source', provision: 'fixture:source', publishedOn: null, retrievedOn: '2026-01-01', snapshot: 'Synthetic fixture: original.', custodyReceiptId: null },
  ...over,
});
function ledger(t, extra = {}) {
  const api = createDurableRequirementRegistry({ authorize: c => c, verifyRestoreFloor: () => true, ...extra });
  t.after(() => { try { api.close(); } catch {} rmSync(api.ticket.directory, { recursive: true, force: true }); });
  return api;
}
const tryIt = f => { try { const r = f(); return r?.revision ?? r ?? 'ok'; } catch (e) { return 'refused: ' + e.message.split('\n')[0].slice(0, 90); } };

test('D2 non-resurrection and exact withdrawal/republication linkage', t => {
  const api = ledger(t); const out = {};
  api.draft(A, id, 0, spec()); api.publish(V, id, 1, W);                                  // 1 draft, 2 published
  api.draft(A, id, 2, spec({ effectiveOn: '2027-01-01' })); api.publish(V2, id, 3, W);     // 3 draft, 4 published (supersedes 2)
  out.afterSupersession = api.currentProjection(V, id);
  api.withdraw(V3, id, 4, W);                                                              // 5 withdrawn
  out.afterWithdrawal = api.currentProjection(V, id);
  out.publishWithoutDraft = tryIt(() => api.publish(V2, id, 5, W));
  out.withdrawAgain = tryIt(() => api.withdraw(V, id, 5, W));
  out.draftWithoutLinkage = tryIt(() => api.draft(A, id, 5, spec()));
  out.draftLinkedToOldPublication = tryIt(() => api.draft(A, id, 5, spec({ replacesWithdrawnRevision: 4 })));
  out.draftLinked = tryIt(() => api.draft(A, id, 5, spec({ replacesWithdrawnRevision: 5 })));
  out.republish = tryIt(() => api.publish(V2, id, 6, W));
  const h = api.history(V, id);
  out.chain = h.map(r => [r.revision, r.event, r.target, r.supersedes, r.replaces_withdrawn]);
  out.final = api.currentProjection(V, id);
  // Direct SQL: a reviewer-shaped row that re-publishes the superseded draft (revision 1) is refused.
  const db = new Database(join(api.ticket.directory, 'ledger.sqlite')); t.after(() => db.close());
  db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON'); db.function('registry_valid_spec', { varargs: true }, () => 1);
  const d1 = h[0], last = h.at(-1);
  out.sqlResurrectOldDraft = tryIt(() => db.prepare('INSERT INTO registry_events VALUES (@stream,@revision,@predecessor,@event,@actor,@capability,@session_epoch,@recorded_at,@target,@supersedes,@replaces_withdrawn,@paired_withdrawal,@specification,@source_sha,@reason,@attestation,@competence,@competence_expires,@conflict_declared_none)')
    .run({ ...d1, specification: JSON.stringify(d1.specification), revision: last.revision + 1, predecessor: last.revision, event: 'published', target: 1, supersedes: last.revision, actor: V3.actor, capability: 'registry_reviewer', attestation: W.code, competence: comp.reference, competence_expires: comp.expiresAt, conflict_declared_none: 1 }));
  note('linkage', out);
  assert.deepEqual(out.afterSupersession, { latestRevision: 4, activePublishedRevision: 4, pendingDraftRevision: null, withdrawnRevision: null, lifecycleState: 'published' });
  assert.equal(out.afterWithdrawal.lifecycleState, 'withdrawn'); assert.equal(out.afterWithdrawal.activePublishedRevision, null);
  for (const k of ['publishWithoutDraft', 'withdrawAgain', 'draftWithoutLinkage', 'draftLinkedToOldPublication', 'sqlResurrectOldDraft']) assert.match(String(out[k]), /refused/, k);
  assert.equal(out.draftLinked, 6); assert.equal(out.republish, 7);
  assert.deepEqual(out.chain.at(-1), [7, 'published', 6, null, 5]);
});

test('D2 queued draft: withdrawal abandons atomically; direct SQL cannot split the pair', t => {
  const api = ledger(t); const out = {};
  api.draft(A, id, 0, spec()); api.publish(V, id, 1, W); api.draft(A2, id, 2, spec({ effectiveOn: '2027-01-01' }));
  out.withdraw = api.withdraw(V2, id, 2, W).revision;
  out.chain = api.history(V, id).map(r => [r.revision, r.event, r.reason, r.paired_withdrawal, r.actor]);
  const api2 = ledger(t);
  api2.draft(A, id, 0, spec()); api2.publish(V, id, 1, W); api2.draft(A2, id, 2, spec({ effectiveOn: '2027-01-01' }));
  const db = new Database(join(api2.ticket.directory, 'ledger.sqlite')); t.after(() => db.close());
  db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON'); db.function('registry_valid_spec', { varargs: true }, () => 1);
  const ins = db.prepare('INSERT INTO registry_events VALUES (@stream,@revision,@predecessor,@event,@actor,@capability,@session_epoch,@recorded_at,@target,@supersedes,@replaces_withdrawn,@paired_withdrawal,@specification,@source_sha,@reason,@attestation,@competence,@competence_expires,@conflict_declared_none)');
  const [d, p, q] = api2.history(V, id); const now = new Date().toISOString();
  const rev = { actor: V2.actor, capability: 'registry_reviewer', session_epoch: 'fixture-session', recorded_at: now, attestation: W.code, competence: comp.reference, competence_expires: comp.expiresAt, conflict_declared_none: 1 };
  const abandon = { ...q, ...rev, specification: JSON.stringify(q.specification), revision: 4, predecessor: 3, event: 'abandoned', target: 3, reason: 'abandoned_by_withdrawal', paired_withdrawal: 5 };
  const withdraw = { ...p, ...rev, specification: JSON.stringify(p.specification), revision: 5, predecessor: 4, event: 'withdrawn', target: 2, reason: null, paired_withdrawal: null, supersedes: null };
  out.sqlWithdrawOverQueuedDraft = tryIt(() => ins.run({ ...withdraw, revision: 4, predecessor: 3 }));
  out.sqlOrphanAbandonment = tryIt(() => db.transaction(() => ins.run(abandon))());
  out.sqlPairedOtherActor = tryIt(() => db.transaction(() => { ins.run(abandon); ins.run({ ...withdraw, actor: V3.actor }); })());
  out.sqlPairedOtherTime = tryIt(() => db.transaction(() => { ins.run(abandon); ins.run({ ...withdraw, recorded_at: new Date(Date.now() + 1000).toISOString() }); })());
  out.sqlPairedExact = tryIt(() => db.transaction(() => { ins.run(abandon); ins.run(withdraw); })());
  note('queued', out);
  assert.deepEqual(out.chain.slice(3).map(r => r.slice(0, 4)), [[4, 'abandoned', 'abandoned_by_withdrawal', 5], [5, 'withdrawn', null, null]]);
  for (const k of ['sqlWithdrawOverQueuedDraft', 'sqlOrphanAbandonment', 'sqlPairedOtherActor', 'sqlPairedOtherTime']) assert.match(String(out[k]), /refused/, k);
  assert.equal(out.sqlPairedExact, 'ok');
});

test('D2 reviewer competence, separation, custodian and re-entrancy', t => {
  let api; const out = {};
  api = ledger(t, { authorize: (c, action) => { if (c === 'reenter') { out.reentry = tryIt(() => api.currentProjection(V, id)); return V2; } return c; } });
  api.draft(A, id, 0, spec());
  out.expiredCompetence = tryIt(() => api.publish({ ...V, competence: { ...comp, expiresAt: '2020-01-01T00:00:00.000Z' } }, id, 1, W));
  out.inactiveCompetence = tryIt(() => api.publish({ ...V, competence: { ...comp, active: false } }, id, 1, W));
  out.noCompetence = tryIt(() => api.publish({ ...V, competence: undefined }, id, 1, W));
  out.noConflictDeclaration = tryIt(() => api.publish(V, id, 1, { code: 'fixture-attested', conflictDeclaredNone: false }));
  out.custodianPublish = tryIt(() => api.publish({ ...V, capability: 'registry_custodian' }, id, 1, W));
  out.custodianRead = tryIt(() => api.currentProjection({ ...A, capability: 'registry_custodian' }, id).latestRevision);
  // A reviewer who drafted an earlier revision in the stream can never publish it, even after someone else re-drafts.
  const drafterReviewer = { ...V, actor: 'fixture-dual' };
  api.abandonDraft(A, id, 1, { reason: 'author_cancelled' });
  api.draft({ ...A, actor: 'fixture-dual' }, id, 2, spec()); api.abandonDraft(V2, id, 3, { reason: 'review_declined', attestation: W }); api.draft(A2, id, 4, spec());
  out.formerDrafterPublishes = tryIt(() => api.publish(drafterReviewer, id, 5, W));
  out.stalePublish = tryIt(() => api.publish(V2, id, 4, W));
  out.reentrantPublish = tryIt(() => api.publish('reenter', id, 5, W));
  out.publisherWithdraws = tryIt(() => api.withdraw(V2, id, 6, W));
  out.history = api.history(V, id).map(r => [r.revision, r.event, r.actor]);
  note('authority', out);
  for (const k of ['expiredCompetence', 'inactiveCompetence', 'noCompetence', 'noConflictDeclaration', 'custodianPublish', 'formerDrafterPublishes', 'stalePublish', 'publisherWithdraws']) assert.match(String(out[k]), /refused/, k);
  assert.equal(out.custodianRead, 1); assert.match(String(out.reentry), /already running/); assert.equal(out.reentrantPublish, 6);
});

test('D2 ownership, reopening and mandatory recovery fencing', t => {
  const out = {};
  const api = ledger(t); api.draft(A, id, 0, spec()); const ticket = api.ticket; api.close();
  const reopen = (tk, floor = () => true) => tryIt(() => { const r = createDurableRequirementRegistry({ authorize: c => c, verifyRestoreFloor: floor, ticket: tk }); const p = r.currentProjection(V, id).latestRevision; r.close(); return p; });
  out.exactReopen = reopen(ticket);
  const file = join(ticket.directory, 'ledger.sqlite');
  chmodSync(file, 0o644); out.worldReadable = reopen(ticket); chmodSync(file, 0o600);
  linkSync(file, file + '.link'); out.hardLinked = reopen(ticket); rmSync(file + '.link');
  copyFileSync(file, file + '.copy'); renameSync(file, file + '.orig'); renameSync(file + '.copy', file); out.replacedInode = reopen(ticket); rmSync(file); renameSync(file + '.orig', file);
  out.wrongIdentity = reopen({ ...ticket, id: '00000000-0000-4000-8000-000000000000' });
  const other = mkdtempSync('/tmp/oprun-registry-d2-'); t.after(() => rmSync(other, { recursive: true, force: true }));
  symlinkSync(file, join(other, 'ledger.sqlite')); out.symlinkedLedger = reopen({ ...ticket, directory: other });
  out.foreignDirectory = tryIt(() => createDurableRequirementRegistry({ authorize: c => c, verifyRestoreFloor: () => true, ticket: { ...ticket, directory: '/var/tmp/x' } }));
  out.missingFence = tryIt(() => createDurableRequirementRegistry({ authorize: c => c }));
  const seen = [];
  out.fenceFalse = reopen(ticket, () => false); out.fenceString = reopen(ticket, () => 'true'); out.fenceThrows = reopen(ticket, () => { throw new Error('witness offline'); });
  out.fenceArgs = reopen(ticket, a => { seen.push(a); return true; }); out.fenceSaw = seen.map(s => ({ ...s, fingerprint: s.fingerprint?.length }));
  out.afterTampering = reopen(ticket);
  note('ownership', out);
  assert.equal(out.exactReopen, 1); assert.equal(out.afterTampering, 1);
  for (const k of ['worldReadable', 'hardLinked', 'replacedInode', 'wrongIdentity', 'symlinkedLedger', 'foreignDirectory', 'missingFence', 'fenceFalse', 'fenceString', 'fenceThrows']) assert.match(String(out[k]), /refused/, k);
});

test('D2 official and look-alike sources, non-canonical specification and the trusted-writer SQL boundary', t => {
  const api = ledger(t); const out = { service: {} };
  for (const [k, s] of Object.entries({ official: { kind: 'official' }, govUrl: { reference: 'https://www.legislation.gov.au/x' }, lookalike: { reference: 'https://registry.example.test.evil.example/x' }, http: { reference: 'http://registry.example.test/x' }, digestField: { digest: 'a'.repeat(64) } }))
    out.service[k] = tryIt(() => api.draft(A, 'fixture-src-' + k.toLowerCase(), 0, spec({ source: { ...spec().source, ...s } })));
  api.draft(A, id, 0, spec());
  const file = join(api.ticket.directory, 'ledger.sqlite');
  const [d] = api.history(V, id); const now = new Date().toISOString();
  const row = { ...d, specification: JSON.stringify(d.specification), revision: 2, predecessor: 1, event: 'published', target: 1, actor: V.actor, capability: 'registry_reviewer', recorded_at: now, attestation: W.code, competence: comp.reference, competence_expires: comp.expiresAt, conflict_declared_none: 1 };
  const sql = fn => { const db = new Database(file); try { db.pragma('foreign_keys=ON'); if (fn) db.function('registry_valid_spec', { varargs: true }, fn); return tryIt(() => db.prepare('INSERT INTO registry_events VALUES (@stream,@revision,@predecessor,@event,@actor,@capability,@session_epoch,@recorded_at,@target,@supersedes,@replaces_withdrawn,@paired_withdrawal,@specification,@source_sha,@reason,@attestation,@competence,@competence_expires,@conflict_declared_none)').run({ ...row, ...(fn?.over || {}) })); } finally { db.close(); } };
  out.sqlWithoutValidator = sql(null);
  const permissive = () => 1;
  permissive.over = { specification: JSON.stringify({ ...d.specification, source: { ...d.specification.source, kind: 'official' } }) };
  out.sqlOfficialWithPermissiveValidator = sql(permissive);
  const reformat = () => 1; reformat.over = { specification: JSON.stringify(d.specification, null, 1) };
  out.sqlReformattedSpecPermissiveValidator = sql(reformat);
  const sha = () => 1; sha.over = { source_sha: 'b'.repeat(64) };
  out.sqlDigestMismatchPermissiveValidator = sql(sha);
  note('sources', out);
  for (const v of Object.values(out.service)) assert.match(String(v), /refused/);
  assert.match(String(out.sqlWithoutValidator), /refused: no such function/);
  for (const k of ['sqlOfficialWithPermissiveValidator', 'sqlReformattedSpecPermissiveValidator', 'sqlDigestMismatchPermissiveValidator']) assert.match(String(out[k]), /refused/, k);
});

test('C04: tenant and entity isolation, idempotency, fail-closed tax review, rounding and immutable snapshots', t => {
  const grants = { o: { tenant: 'fixture-t1', entity: 'fixture-e1', actor: 'fixture-owner', role: 'owner' }, a: { tenant: 'fixture-t1', entity: 'fixture-e1', actor: 'fixture-acct', role: 'accountant' }, e2: { tenant: 'fixture-t1', entity: 'fixture-e2', actor: 'fixture-owner', role: 'owner' }, t2: { tenant: 'fixture-t2', entity: 'fixture-e1', actor: 'fixture-owner', role: 'owner' }, sub: { tenant: 'fixture-t1', entity: 'fixture-e1', actor: 'fixture-x', role: 'employee' } };
  const c = createSyntheticCommerceFoundation(ctx => grants[ctx]); t.after(() => c.close());
  const prof = (rev, eff, over = {}) => ({ kind: 'profile', data: { expectedRevision: rev, effectiveOn: eff, jurisdiction: 'fixture-au', registration: 'registered', accountingBasis: 'accrual', entityEvidence: 'fixture-ev1', registrationEvidence: 'fixture-ev2', reviewEvidence: 'fixture-ev3', currency: 'AUD', rateBps: 1000, ...over } });
  const snap = (doc, lines, over = {}) => ({ kind: 'snapshot', data: { document: doc, date: '2027-03-01', currency: 'AUD', profileRevision: 1, supply: 'single', supplyReview: null, lines, ...over } });
  const L = (id, amt, basis = 'exclusive', cls = 'taxable') => ({ id, classification: cls, evidence: 'fixture-evl', amountMinor: amt, priceBasis: basis });
  const out = {};
  out.profile = tryIt(() => c.execute('o', 'fixture-cmd-1', prof(0, '2027-01-01')));
  out.replaySame = tryIt(() => c.execute('o', 'fixture-cmd-1', prof(0, '2027-01-01')));
  out.replayOtherActorSameKey = tryIt(() => c.execute('a', 'fixture-cmd-1', prof(0, '2027-01-01')));
  out.staleProfile = tryIt(() => c.execute('o', 'fixture-cmd-2', prof(0, '2027-02-01')));
  out.backdatedProfile = tryIt(() => c.execute('o', 'fixture-cmd-3', prof(1, '2026-12-01')));
  out.otherEntityRead = c.read('e2', 'profile', 'fixture-e1'); out.otherTenantRead = c.read('t2', 'profile', 'fixture-e1');
  out.subscriberRole = tryIt(() => c.read('sub', 'profile', 'fixture-e1'));
  // Rounding: 10% exclusive on 5 cents -> 0.5 -> 1 (half up); inclusive 11 cents -> 1; inclusive 5 cents -> 0.4545 -> 0.
  const s = c.execute('o', 'fixture-cmd-4', snap('fixture-doc-1', [L('fixture-l1', 5), L('fixture-l2', 11, 'inclusive'), L('fixture-l3', 5, 'inclusive')]));
  out.rounding = s.contents.lines.map(l => [l.amountMinor, l.priceBasis, l.taxMinor, l.grossMinor]).concat([['total', s.contents.taxMinor, s.contents.grossMinor]]);
  out.snapshotProfileCopy = s.contents.profile.revision;
  c.execute('o', 'fixture-cmd-5', prof(1, '2027-06-01', { rateBps: 2000 }));
  out.snapshotAfterProfileChange = c.read('o', 'snapshot', 'fixture-doc-1').contents.profile.rateBps;
  out.resnapshot = tryIt(() => c.execute('o', 'fixture-cmd-6', snap('fixture-doc-1', [L('fixture-l1', 5)])));
  out.wrongProfileRevisionForDate = tryIt(() => c.execute('o', 'fixture-cmd-7', snap('fixture-doc-2', [L('fixture-l1', 5)], { date: '2027-07-01', profileRevision: 1 })));
  out.unresolvedLine = tryIt(() => c.execute('o', 'fixture-cmd-8', snap('fixture-doc-3', [L('fixture-l1', 5, 'exclusive', 'unresolved')])));
  out.missingEvidence = tryIt(() => c.execute('o', 'fixture-cmd-9', snap('fixture-doc-4', [{ ...L('fixture-l1', 5), evidence: null }])));
  out.mixedSingle = tryIt(() => c.execute('o', 'fixture-cmd-10', snap('fixture-doc-5', [L('fixture-l1', 5), L('fixture-l2', 5, 'exclusive', 'gst_free')])));
  out.mixedReviewed = tryIt(() => c.execute('o', 'fixture-cmd-11', snap('fixture-doc-6', [L('fixture-l1', 5), L('fixture-l2', 5, 'exclusive', 'gst_free')], { supply: 'mixed', supplyReview: 'fixture-rev' })).contents.status);
  out.compositeConflict = tryIt(() => c.execute('o', 'fixture-cmd-12', snap('fixture-doc-7', [L('fixture-l1', 5), L('fixture-l2', 5, 'exclusive', 'gst_free')], { supply: 'composite', supplyReview: 'fixture-rev' })));
  out.currencyConflict = tryIt(() => c.execute('o', 'fixture-cmd-13', snap('fixture-doc-8', [L('fixture-l1', 5)], { currency: 'JPY' })));
  out.unresolvedAccountingBasis = tryIt(() => { c.execute('o', 'fixture-cmd-14', prof(2, '2027-09-01', { accountingBasis: 'unresolved' })); return c.execute('o', 'fixture-cmd-15', snap('fixture-doc-9', [L('fixture-l1', 100)], { date: '2027-10-01', profileRevision: 3 })).contents.status; });
  out.purchaseResolved = tryIt(() => c.execute('o', 'fixture-cmd-16', { kind: 'purchase', data: { movement: 'fixture-m1', supplier: 'fixture-s', sourceDocument: 'fixture-sd', sourceLine: 'fixture-sl', currency: 'AUD', date: '2027-01-02', recordedCostMinor: 100, quantityAtoms: 1, quantityScale: 0, unit: 'fixture-unit', amountBasis: 'exclusive', taxTreatment: 'unresolved', valuation: 'unresolved' } }));
  out.api = Object.keys(c).sort();
  note('c04', out);
  assert.equal(out.profile, 1); assert.equal(out.replaySame, 1);
  for (const k of ['replayOtherActorSameKey', 'staleProfile', 'backdatedProfile', 'subscriberRole', 'resnapshot', 'wrongProfileRevisionForDate', 'unresolvedLine', 'missingEvidence', 'mixedSingle', 'compositeConflict', 'currencyConflict', 'purchaseResolved']) assert.match(String(out[k]), /refused/, k);
  assert.equal(out.otherEntityRead, null); assert.equal(out.otherTenantRead, null);
  assert.deepEqual(out.rounding, [[5, 'exclusive', 1, 6], [11, 'inclusive', 1, 11], [5, 'inclusive', 0, 5], ['total', 2, 22]]);
  assert.equal(out.snapshotAfterProfileChange, 1000); assert.equal(out.mixedReviewed, 'reviewed_fixture');
  assert.deepEqual(out.api, ['close', 'execute', 'preview', 'read']);
});
