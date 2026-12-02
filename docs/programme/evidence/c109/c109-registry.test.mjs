// CP109 independent negative selection for the CP108 synthetic requirement registry (Claude-owned).
// Exercises the service through its public factory and the SQL guards on a separate connection loaded with the same DDL.
// Observations are written to C109_RESULTS. Nothing here touches an application database, the network or real sources.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { readFileSync, existsSync, writeFileSync, mkdtempSync, readdirSync } from 'node:fs';
import { join } from 'node:path';
import Database from 'better-sqlite3';
import { createSyntheticRequirementRegistry } from '../../../../src/c03-requirement-registry.js';

const ROOT = new URL('../../../../', import.meta.url);
const R = {}; const note = (k, v) => { R[k] = v; };
test.after(() => { if (process.env.C109_RESULTS) writeFileSync(process.env.C109_RESULTS, JSON.stringify({ node: process.version, results: R }, null, 1)); });

const A = { actor: 'fixture-author', capability: 'author' };
const A2 = { actor: 'fixture-author-two', capability: 'author' };
const V = { actor: 'fixture-reviewer', capability: 'publication_review' };
const V2 = { actor: 'fixture-reviewer-two', capability: 'publication_review' };
const id = 'fixture-requirement';
const base = {
  jurisdiction: { country: 'AU', subdivision: 'WA', geographicScope: 'subdivision' },
  activity: 'fixture-electrical', operation: 'fixture-installation', businessStructure: 'fixture-company', locationClass: 'fixture-site',
  subject: 'worker', workerRole: 'fixture-electrician', requirementCategory: 'fixture-licence', evidenceCategory: 'licence',
  origin: 'legal_obligation', applicability: 'specified', conditions: ['fixture-supervised'], effectiveOn: '2027-01-01', expiresOn: null,
  verificationMethod: 'none', authorityLimit: 'synthetic_only', retention: 'p1_pending', privacy: 'no_subscriber_data',
  source: { kind: 'synthetic', reference: 'https://registry.example.test/fixtures/electrical', provision: 'fixture:part-2.s-14', publishedOn: '2026-10-01', retrievedOn: '2026-11-15', snapshot: 'Synthetic fixture: Example licensing provision, part 2 section 14.' },
};
const sha = s => createHash('sha256').update(s).digest('hex');
const mutate = (o, f) => { const c = structuredClone(o); f(c); return c; };

// Trusted fixture resolver: a mutable grant table keyed by an opaque context; every call is recorded.
function fixture(t) {
  const grants = new Map([['a', A], ['a2', A2], ['v', V], ['v2', V2]]);
  const calls = [];
  const registry = createSyntheticRequirementRegistry((context, action) => { calls.push([context, action]); return grants.get(context); });
  t.after(() => { try { registry.close(); } catch {} });
  const rows = () => registry.history('v', id).length;
  return { registry, grants, calls, rows };
}
const denied = /registry authority denied/, independent = /registry independent review required/, conflict = /registry revision conflict/, invalid = /invalid synthetic requirement/;

test('B/C authority: per-operation re-resolution, capability separation, unauthorised and subscriber identities, revocation', t => {
  const { registry, grants, calls, rows } = fixture(t);
  const out = {};
  registry.draft('a', id, 0, base);
  registry.history('v', id);
  registry.publish('v', id, 1);
  registry.withdraw('v2', id, 2);
  out.resolverCalls = calls.map(c => c[1]);
  assert.deepEqual(out.resolverCalls, ['draft', 'history', 'published', 'withdrawn']);
  // Author-only and reviewer-only capabilities.
  const id2 = 'fixture-second';
  assert.throws(() => registry.draft('v', id2, 0, base), denied);
  registry.draft('a', id2, 0, base);
  assert.throws(() => registry.publish('a', id2, 1), denied);
  assert.throws(() => registry.publish('a2', id2, 1), denied);
  // Unauthorised resolver results: absent, malformed, extra fields (subscriber tenant), non-fixture actor, unknown capability, async.
  const bad = { none: undefined, nul: null, empty: {}, subscriber: { ...V, tenant: 'fixture-tenant' }, owner: { actor: 'owner@example.test', capability: 'publication_review' },
    uuid: { actor: '3f0e5a1c-2b7d-4c9e-8f6a-1d2c3b4a5e6f', capability: 'publication_review' }, admin: { actor: 'fixture-admin', capability: 'admin' },
    both: { actor: 'fixture-both', capability: ['author', 'publication_review'] }, promise: Promise.resolve(V), upper: { actor: 'fixture-Reviewer', capability: 'publication_review' } };
  out.unauthorised = {};
  for (const [k, g] of Object.entries(bad)) {
    grants.set(k, g);
    const res = {};
    for (const [op, fn] of [['history', () => registry.history(k, id2)], ['draft', () => registry.draft(k, id2, 1, base)], ['publish', () => registry.publish(k, id2, 1)]]) {
      try { fn(); res[op] = 'allowed'; } catch (e) { res[op] = e.message; }
    }
    out.unauthorised[k] = res;
    for (const v of Object.values(res)) assert.match(v, denied, k);
  }
  // Same actor on both sides of the publication decision, whatever the capability label.
  grants.set('self', { actor: A.actor, capability: 'publication_review' });
  assert.throws(() => registry.publish('self', id2, 1), independent);
  // Revocation between operations; then a stale capability re-granted under a different actor name.
  grants.delete('v');
  assert.throws(() => registry.publish('v', id2, 1), denied);
  grants.set('v', A); // capability changed from review to author
  assert.throws(() => registry.publish('v', id2, 1), denied);
  grants.set('v', V);
  assert.equal(registry.history('v', id2).length, 1, 'no refused operation appended a row');
  const published = registry.publish('v', id2, 1);
  // Withdrawal: never the publication actor; the original author may withdraw only if granted review.
  assert.throws(() => registry.withdraw('v', id2, 2), independent);
  assert.throws(() => registry.withdraw('a', id2, 2), denied);
  grants.set('a-review', { actor: A.actor, capability: 'publication_review' });
  const w = registry.withdraw('a-review', id2, 2);
  out.authorMayWithdrawWithReviewGrant = w.actor === A.actor;
  out.publishedBy = published.actor;
  // A resolver that throws aborts the operation without a row.
  grants.set('boom', null);
  const throwing = createSyntheticRequirementRegistry(() => { throw new Error('resolver offline'); });
  assert.throws(() => throwing.draft('x', id, 0, base), /resolver offline/);
  throwing.close();
  out.rowsAfter = rows();
  note('authority', out);
});

test('C separation of duties: exact reviewed draft, outdated revision, alternate sequences cannot bypass', t => {
  const { registry, grants, rows } = fixture(t);
  const out = {};
  registry.draft('a', id, 0, base);
  const second = mutate(base, s => { s.effectiveOn = '2027-07-01'; s.conditions = ['fixture-supervised', 'fixture-annual']; });
  registry.draft('a2', id, 1, second);
  // Reviewer approving revision 1 (outdated) must not publish revision 2's content.
  assert.throws(() => registry.publish('v', id, 1), conflict);
  assert.throws(() => registry.publish('v', id, 3), conflict);
  const p = registry.publish('v', id, 2);
  out.publishedExactDraft = JSON.stringify(p.specification) === JSON.stringify(registry.history('v', id)[1].specification);
  assert.equal(out.publishedExactDraft, true); assert.equal(p.predecessor, 2); assert.equal(p.supersedes, null);
  // Illegal sequences from a published head.
  assert.throws(() => registry.publish('v2', id, 3), independent, 'publish over a published head');
  // Draft queued on top of a published head: withdrawal of the live publication is refused (production decision).
  registry.draft('a', id, 3, mutate(second, s => { s.effectiveOn = '2028-01-01'; }));
  let queuedWithdrawal; try { registry.withdraw('v2', id, 4); queuedWithdrawal = 'allowed'; } catch (e) { queuedWithdrawal = e.message; }
  out.withdrawWhileDraftQueued = queuedWithdrawal;
  assert.match(queuedWithdrawal, independent);
  const p2 = registry.publish('v2', id, 4);
  assert.equal(p2.supersedes, 3);
  const w = registry.withdraw('v', id, 5);
  assert.throws(() => registry.withdraw('v2', id, 6), independent, 'double withdrawal');
  assert.throws(() => registry.publish('v2', id, 6), independent, 'republish a withdrawn head without a new draft');
  // Re-drafting after withdrawal: the next publication records the withdrawn publication as superseded.
  registry.draft('a', id, 6, base);
  const p3 = registry.publish('v2', id, 7);
  out.republishAfterWithdrawal = { supersedes: p3.supersedes, withdrawnRevision: w.revision, publishedRevisionBeforeWithdrawal: p2.revision };
  assert.equal(p3.supersedes, p2.revision);
  // First event cannot be a publication or withdrawal; unknown streams cannot be reviewed.
  assert.throws(() => registry.publish('v', 'fixture-new', 0), independent);
  assert.throws(() => registry.withdraw('v', 'fixture-new', 0), independent);
  // Author who drafted can never publish their own draft even when granted review under the same actor name.
  registry.draft('a', 'fixture-own', 0, base);
  grants.set('a-review', { actor: A.actor, capability: 'publication_review' });
  assert.throws(() => registry.publish('a-review', 'fixture-own', 1), independent);
  // Collusion boundary: two distinct fixture actors are all the ledger can require (documented, not a defect).
  out.events = registry.history('v', id).map(r => [r.revision, r.event, r.actor, r.predecessor, r.supersedes]);
  out.rows = rows();
  note('separation', out);
});

test('C re-entrant resolver cannot interleave a hidden append into a decision', t => {
  let registry, nested = null;
  const grants = new Map([['a', A], ['v', V]]);
  registry = createSyntheticRequirementRegistry((ctx, action) => {
    if (ctx === 'v-reenter' && action === 'published' && !nested) {
      try { nested = registry.draft('a', id, 1, mutate(base, s => { s.effectiveOn = '2030-01-01'; })).revision; } catch (e) { nested = 'nested refused: ' + e.message; }
      return V;
    }
    return grants.get(ctx);
  });
  t.after(() => registry.close());
  registry.draft('a', id, 0, base);
  let outer; try { registry.publish('v-reenter', id, 1); outer = 'published'; } catch (e) { outer = e.message; }
  const hist = registry.history('v', id).map(r => [r.revision, r.event, r.specification.effectiveOn]);
  note('reentrancy', { nested, outer, history: hist });
  // Whatever the nested call does, the outer decision must not publish anything other than the revision it named.
  assert.ok(!hist.some(([, e, eff]) => e === 'published' && eff === '2030-01-01'));
  if (outer === 'published') assert.deepEqual(hist.filter(h => h[1] === 'published').map(h => h[2]), ['2027-01-01']);
});

test('D immutable history: stable ids, adjacency, predecessors, expected-revision validation, readback is a copy', t => {
  const { registry } = fixture(t);
  for (const [rev, label] of [[-1, 'negative'], [1.5, 'fraction'], ['0', 'string'], [NaN, 'nan'], [Number.MAX_SAFE_INTEGER, 'max']]) assert.throws(() => registry.draft('a', id, rev, base), undefined, label);
  for (const bad of ['Fixture-x', 'tenant-1', 'fixture-', 'fixture-a/b', 'fixture-' + 'x'.repeat(64), '../fixture-x']) assert.throws(() => registry.draft('a', bad, 0, base), undefined, bad);
  const d1 = registry.draft('a', id, 0, base);
  const h1 = registry.history('v', id);
  h1[0].specification.source.snapshot = 'tampered'; h1[0].actor = 'fixture-x';
  const h2 = registry.history('v', id);
  assert.deepEqual(h2[0], d1, 'readback returns a fresh copy; caller mutation does not reach the ledger');
  registry.publish('v', id, 1);
  registry.draft('a', id, 2, mutate(base, s => { s.origin = 'platform_policy'; }));
  registry.publish('v2', id, 3);
  const h = registry.history('v', id);
  assert.deepEqual(h.map(r => [r.requirement_id, r.revision, r.predecessor]), [[id, 1, null], [id, 2, 1], [id, 3, 2], [id, 4, 3]]);
  assert.deepEqual(h[1].specification, h[0].specification); assert.equal(h[2].specification.origin, 'platform_policy'); assert.equal(h[1].specification.origin, 'legal_obligation');
  assert.deepEqual(registry.history('v', 'fixture-unknown'), []);
  note('history', { rows: h.map(r => ({ revision: r.revision, event: r.event, actor: r.actor, predecessor: r.predecessor, supersedes: r.supersedes, recordedAtIso: !Number.isNaN(Date.parse(r.recorded_at)) })) });
});

test('D structural SQL guards on a separate connection (service-independent), and what only the service enforces', t => {
  const db = new Database(':memory:'); t.after(() => db.close());
  db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
  db.exec(readFileSync(new URL('src/c03-requirement-registry.sql', ROOT), 'utf8'));
  const add = (...a) => db.prepare('INSERT INTO c03_registry_revisions (requirement_id,revision,predecessor,event,actor,recorded_at,supersedes,specification) VALUES (?,?,?,?,?,?,?,?)').run(...a);
  const S = '{"s":1}', T = '{"s":2}';
  const refused = {};
  const expectRefused = (label, ...a) => { try { add(...a); refused[label] = 'ACCEPTED'; } catch (e) { refused[label] = e.message; } assert.notEqual(refused[label], 'ACCEPTED', label); };
  expectRefused('revision0', id, 0, null, 'draft', 'fixture-a', 'x', null, S);
  expectRefused('firstWithdrawn', id, 1, null, 'withdrawn', 'fixture-v', 'x', null, S);
  expectRefused('nonObjectSpec', id, 1, null, 'draft', 'fixture-a', 'x', null, '[1]');
  expectRefused('invalidJson', id, 1, null, 'draft', 'fixture-a', 'x', null, 'not json');
  expectRefused('unknownEvent', id, 1, null, 'approved', 'fixture-a', 'x', null, S);
  add(id, 1, null, 'draft', 'fixture-a', 'x', null, S);
  expectRefused('draftWithSupersedes', id, 2, 1, 'draft', 'fixture-a', 'x', 1, S);
  expectRefused('predecessorGap', id, 2, null, 'draft', 'fixture-a', 'x', null, S);
  expectRefused('predecessorWrong', id, 3, 1, 'draft', 'fixture-a', 'x', null, S);
  expectRefused('withdrawDraft', id, 2, 1, 'withdrawn', 'fixture-v', 'x', null, S);
  expectRefused('publishSameActor', id, 2, 1, 'published', 'fixture-a', 'x', null, S);
  expectRefused('publishEditedSpec', id, 2, 1, 'published', 'fixture-v', 'x', null, T);
  expectRefused('publishFirstWithSupersedes', id, 2, 1, 'published', 'fixture-v', 'x', 1, S);
  add(id, 2, 1, 'published', 'fixture-v', 'x', null, S);
  expectRefused('withdrawByPublisher', id, 3, 2, 'withdrawn', 'fixture-v', 'x', null, S);
  expectRefused('withdrawEditedSpec', id, 3, 2, 'withdrawn', 'fixture-w', 'x', null, T);
  add(id, 3, 2, 'draft', 'fixture-a', 'x', null, T);
  expectRefused('publishSupersedesNull', id, 4, 3, 'published', 'fixture-v', 'x', null, T);
  expectRefused('publishSupersedesWrong', id, 4, 3, 'published', 'fixture-v', 'x', 1, T);
  // Cross-stream predecessor or supersedes reference.
  add('fixture-other', 1, null, 'draft', 'fixture-a', 'x', null, S);
  expectRefused('otherStreamSupersedesNumber', 'fixture-other', 2, 1, 'published', 'fixture-v', 'x', 2, S); // predecessor and supersedes are composite keys on (requirement_id, n): a foreign stream cannot be named at all
  add(id, 4, 3, 'published', 'fixture-v', 'x', 2, T);
  expectRefused('update', id, 4, 3, 'published', 'fixture-v', 'x', 2, T);
  for (const [k, sql] of [['updateSpec', "UPDATE c03_registry_revisions SET specification='{\"s\":9}' WHERE revision=1"], ['delete', 'DELETE FROM c03_registry_revisions WHERE revision=4'], ['replace', "REPLACE INTO c03_registry_revisions VALUES ('fixture-requirement',1,NULL,'draft','fixture-z','x',NULL,'{}')"], ['upsert', "INSERT INTO c03_registry_revisions VALUES ('fixture-requirement',1,NULL,'draft','fixture-z','x',NULL,'{}') ON CONFLICT DO UPDATE SET actor='fixture-z'"]]) {
    try { db.exec(sql); refused[k] = 'ACCEPTED'; } catch (e) { refused[k] = e.message; } assert.notEqual(refused[k], 'ACCEPTED', k);
  }
  // Service-only properties: the DDL deliberately has no capability column, no effective-date or schema check and no actor namespace.
  const serviceOnly = {};
  try { add('fixture-svc', 1, null, 'draft', 'subscriber-owner', 'not-a-date', null, '{}'); add('fixture-svc', 2, 1, 'published', 'tenant-admin', 'x', null, '{}'); serviceOnly.publishedWithoutEffectiveDateOrNamespace = 'accepted by DDL'; } catch (e) { serviceOnly.publishedWithoutEffectiveDateOrNamespace = e.message; }
  serviceOnly.capabilityColumn = db.prepare("SELECT count(*) n FROM pragma_table_info('c03_registry_revisions') WHERE name LIKE '%capab%'").get().n;
  serviceOnly.dropTrigger = (() => { try { db.exec('DROP TRIGGER c03_registry_no_update'); return 'possible for a connection holder (out of scope: no DBA protection)'; } catch (e) { return e.message; } })();
  assert.deepEqual(db.pragma('foreign_key_check'), []);
  note('sql', { refused, serviceOnly });
});

test('E source provenance: digest, exact snapshot, survival across publication/supersession/withdrawal, real sources refused', t => {
  const { registry } = fixture(t);
  const out = {};
  const d = registry.draft('a', id, 0, base);
  assert.equal(d.specification.source.digest, sha(base.source.snapshot));
  assert.equal(d.specification.source.snapshot, base.source.snapshot);
  registry.publish('v', id, 1);
  const s2 = mutate(base, s => { s.source.snapshot = 'Synthetic fixture: Amended provision, part 2 section 14A.'; s.source.retrievedOn = '2026-11-20'; s.source.provision = 'fixture:part-2.s-14a'; });
  registry.draft('a', id, 2, s2); registry.publish('v2', id, 3); registry.withdraw('v', id, 4);
  const h = registry.history('v', id);
  out.digests = h.map(r => [r.revision, r.event, r.specification.source.digest.slice(0, 12), r.specification.source.provision]);
  assert.deepEqual(h[1].specification.source, h[0].specification.source);
  assert.deepEqual(h[3].specification.source, h[2].specification.source); assert.deepEqual(h[4].specification.source, h[3].specification.source);
  assert.equal(h[3].specification.source.digest, sha(s2.source.snapshot)); assert.notEqual(h[3].specification.source.digest, h[1].specification.source.digest);
  // Caller-supplied digests, verification claims and real or look-alike sources are refused.
  const rejected = {
    suppliedDigest: s => { s.source.digest = sha('other'); },
    verifiedFlag: s => { s.source.verified = true; },
    officialKind: s => { s.source.kind = 'official'; },
    httpScheme: s => { s.source.reference = 'http://registry.example.test/fixtures/x'; },
    realHost: s => { s.source.reference = 'https://www.legislation.gov.au/C2004A00001'; },
    lookalikeHost: s => { s.source.reference = 'https://registry.example.test.evil.example/x'; },
    userinfo: s => { s.source.reference = 'https://registry.example.test@evil.example/x'; },
    query: s => { s.source.reference = 'https://registry.example.test/x?y=1'; },
    provisionFree: s => { s.source.provision = 'Section 14 of the Act'; },
    snapshotUnlabelled: s => { s.source.snapshot = 'The licence holder must...'; },
    snapshotMarkup: s => { s.source.snapshot = 'Synthetic fixture: <script>x</script>'; },
    snapshotNewline: s => { s.source.snapshot = 'Synthetic fixture: a\nb'; },
    snapshotTooLong: s => { s.source.snapshot = 'Synthetic fixture: ' + 'a'.repeat(501); },
    publishedAfterRetrieved: s => { s.source.publishedOn = '2026-12-01'; },
    retrievedMissing: s => { delete s.source.retrievedOn; },
    retrievedInvalid: s => { s.source.retrievedOn = '2026-11-31'; },
    sourceMissing: s => { delete s.source; },
  };
  out.rejected = {};
  for (const [k, f] of Object.entries(rejected)) { let r; try { registry.draft('a', 'fixture-src', 0, mutate(base, f)); r = 'ACCEPTED'; } catch (e) { r = e.message; } out.rejected[k] = r; assert.match(r, invalid, k); }
  // Observations: accepted inputs whose meaning is a production policy decision.
  const observed = {};
  for (const [k, f] of Object.entries({ retrievedInFuture: s => { s.source.retrievedOn = '2099-01-01'; }, publishedOnUnknown: s => { s.source.publishedOn = null; }, effectiveBeforeSourcePublication: s => { s.effectiveOn = '2001-01-01'; } })) {
    try { registry.draft('a', 'fixture-obs-' + k.toLowerCase(), 0, mutate(base, f)); observed[k] = 'accepted'; } catch (e) { observed[k] = e.message; }
  }
  out.observedAccepted = observed;
  note('source', out);
});

test('F scope representation: every dimension, explicit unresolved, malformed and contradictory inputs, no inference', t => {
  const { registry } = fixture(t);
  const out = { accepted: {}, rejected: {}, observed: {} };
  const ok = {
    national: s => { s.jurisdiction = { country: 'NZ', subdivision: null, geographicScope: 'national' }; },
    subdivision: s => { s.jurisdiction = { country: 'US', subdivision: 'CA', geographicScope: 'subdivision' }; },
    unresolved: s => { s.jurisdiction = { country: 'AU', subdivision: null, geographicScope: 'unresolved' }; s.applicability = 'unresolved'; s.effectiveOn = null; },
    organisation: s => { s.subject = 'organisation'; s.workerRole = null; },
    nullOptionalCodes: s => { s.businessStructure = null; s.locationClass = null; },
    omittedOptionalCodes: s => { delete s.businessStructure; delete s.locationClass; delete s.expiresOn; delete s.conditions; },
    platformPolicy: s => { s.origin = 'platform_policy'; },
    recommendedPractice: s => { s.origin = 'recommended_practice'; },
    twelveConditions: s => { s.conditions = Array.from({ length: 12 }, (_, i) => 'fixture-c' + i); },
  };
  for (const c of ['business_identity', 'licence', 'professional_registration', 'insurance', 'training', 'competency', 'work_eligibility', 'operating_condition']) ok['category_' + c] = s => { s.evidenceCategory = c; };
  let n = 0;
  for (const [k, f] of Object.entries(ok)) { const input = mutate(base, f); const r = registry.draft('a', 'fixture-scope-' + (n++), 0, input); out.accepted[k] = true;
    // No inference: the stored specification equals the input plus declared defaults and the computed digest, nothing else.
    const expectedSpec = { businessStructure: null, locationClass: null, workerRole: null, conditions: [], expiresOn: null, ...input, source: { ...input.source, digest: sha(input.source.snapshot) } };
    assert.deepEqual(r.specification, expectedSpec, k); }
  const bad = {
    countryUnknown: s => { s.jurisdiction.country = 'XX'; }, countryLower: s => { s.jurisdiction.country = 'au'; }, countryName: s => { s.jurisdiction.country = 'Australia'; },
    subdivisionLower: s => { s.jurisdiction.subdivision = 'wa'; }, nationalWithSubdivision: s => { s.jurisdiction.geographicScope = 'national'; },
    subdivisionScopeWithoutCode: s => { s.jurisdiction.subdivision = null; }, unresolvedScopeSpecifiedApplicability: s => { s.jurisdiction = { country: 'AU', subdivision: null, geographicScope: 'unresolved' }; },
    unresolvedScopeWithSubdivision: s => { s.jurisdiction.geographicScope = 'unresolved'; s.applicability = 'unresolved'; },
    organisationWithWorkerRole: s => { s.subject = 'organisation'; }, subjectCustomer: s => { s.subject = 'customer'; },
    activityUpper: s => { s.activity = 'Electrical'; }, activityFreeText: s => { s.operation = 'install wiring'; }, activityMissing: s => { delete s.activity; },
    requirementCategoryFree: s => { s.requirementCategory = 'Licence (class A)'; }, evidenceCategoryUnknown: s => { s.evidenceCategory = 'passport'; },
    originUnknown: s => { s.origin = 'law'; }, applicabilityInferred: s => { s.applicability = 'inferred'; }, conditionsThirteen: s => { s.conditions = Array.from({ length: 13 }, (_, i) => 'fixture-c' + i); },
    conditionObject: s => { s.conditions = [{ code: 'fixture-c' }]; }, extraScopeField: s => { s.jurisdiction.city = 'Perth'; }, inferenceHint: s => { s.inferFrom = 'occupation'; },
    qualificationField: s => { s.qualification = 'fixture-cert-iii'; }, locationId: s => { s.locationId = 'loc-1'; },
  };
  for (const [k, f] of Object.entries(bad)) { let r; try { registry.draft('a', 'fixture-bad', 0, mutate(base, f)); r = 'ACCEPTED'; } catch (e) { r = e.message; } out.rejected[k] = r; assert.match(r, invalid, k); }
  for (const [k, f] of Object.entries({ subdivisionNotInCountry: s => { s.jurisdiction.subdivision = 'ZZ9'; }, duplicateConditions: s => { s.conditions = ['fixture-a', 'fixture-a']; }, activityEqualsOperation: s => { s.operation = s.activity; } })) {
    try { registry.draft('a', 'fixture-obs-' + k.toLowerCase(), 0, mutate(base, f)); out.observed[k] = 'accepted'; } catch (e) { out.observed[k] = e.message; }
  }
  // The registry's evidence vocabulary equals the C03 evidence categories (duplicated literal, not imported).
  const evidenceSrc = readFileSync(new URL('src/c03-evidence.js', ROOT), 'utf8');
  const c03 = JSON.parse(evidenceSrc.match(/const categories = (\[[^\]]+\])/)[1].replace(/'/g, '"'));
  out.vocabularyEqualsC03 = JSON.stringify(c03) === JSON.stringify(Object.keys(ok).filter(k => k.startsWith('category_')).map(k => k.slice(9)));
  assert.equal(out.vocabularyEqualsC03, true);
  note('scope', out);
});

test('G effective dates, expiry, unresolved drafts, publication contract, supersession without mutation, withdrawal', t => {
  const { registry } = fixture(t);
  const out = { dates: {} };
  const cases = { leapValid: '2028-02-29', leapInvalid: '2027-02-29', month13: '2027-13-01', april31: '2027-04-31', year0999: '0999-01-01', unpadded: '2027-1-01', spaced: ' 2027-01-01', isoTime: '2027-01-01T00:00:00Z', slashes: '2027/01/01', empty: '' };
  for (const [k, v] of Object.entries(cases)) { let r; try { registry.draft('a', 'fixture-date-' + k.toLowerCase(), 0, mutate(base, s => { s.effectiveOn = v; })); r = 'accepted'; } catch (e) { r = e.message; } out.dates[k] = r; }
  assert.equal(out.dates.leapValid, 'accepted'); for (const k of Object.keys(cases).filter(k => k !== 'leapValid')) assert.match(out.dates[k], invalid, k);
  assert.ok(registry.draft('a', 'fixture-exp-equal', 0, mutate(base, s => { s.expiresOn = s.effectiveOn; })));
  assert.throws(() => registry.draft('a', 'fixture-exp-before', 0, mutate(base, s => { s.expiresOn = '2026-12-31'; })), invalid);
  assert.throws(() => registry.draft('a', 'fixture-exp-noeff', 0, mutate(base, s => { s.applicability = 'unresolved'; s.effectiveOn = null; s.expiresOn = '2030-01-01'; })), invalid);
  assert.throws(() => registry.draft('a', 'fixture-spec-noeff', 0, mutate(base, s => { s.effectiveOn = null; })), invalid, 'specified applicability needs a date');
  // Unresolved drafts may omit the date but cannot be published.
  registry.draft('a', 'fixture-unres', 0, mutate(base, s => { s.applicability = 'unresolved'; s.effectiveOn = null; }));
  assert.throws(() => registry.publish('v', 'fixture-unres', 1), /effective date required/);
  // Observation: unresolved applicability that carries a date is publishable (CP108 test asserts this deliberately).
  registry.draft('a', 'fixture-unres-dated', 0, mutate(base, s => { s.applicability = 'unresolved'; }));
  out.unresolvedWithDatePublishable = registry.publish('v', 'fixture-unres-dated', 1).event === 'published';
  // Supersession and withdrawal never rewrite earlier rows.
  registry.draft('a', id, 0, base); registry.publish('v', id, 1);
  const before = JSON.stringify(registry.history('v', id));
  registry.draft('a', id, 2, mutate(base, s => { s.effectiveOn = '2028-01-01'; })); registry.publish('v2', id, 3); registry.withdraw('v', id, 4);
  const after = registry.history('v', id);
  assert.equal(JSON.stringify(after.slice(0, 2)), before);
  out.chain = after.map(r => [r.revision, r.event, r.specification.effectiveOn, r.supersedes]);
  note('dates', out);
});

test('H privacy and authority boundaries: no tenant, worker, customer, attachment, credential, verification or export surface', t => {
  const { registry } = fixture(t);
  const out = { rejected: {} };
  const fields = { tenant: 'fixture-tenant', organisationId: 'org-1', workerId: 'w-1', customerId: 'c-1', evidenceId: 'e-1', email: 'a@b.test', attachment: 'file.pdf', providerToken: 'x', credential: 'x', verifiedBy: 'fixture-v', aiGenerated: true, exportable: true };
  for (const [k, v] of Object.entries(fields)) { let r; try { registry.draft('a', 'fixture-priv', 0, { ...base, [k]: v }); r = 'ACCEPTED'; } catch (e) { r = e.message; } out.rejected[k] = r; assert.match(r, invalid, k); }
  for (const [k, v] of Object.entries({ verificationMethod: 'provider_check', authorityLimit: 'operational', retention: 'seven_years', privacy: 'contains_worker_data' })) {
    let r; try { registry.draft('a', 'fixture-priv', 0, { ...base, [k]: v }); r = 'ACCEPTED'; } catch (e) { r = e.message; } out.rejected['marker_' + k] = r; assert.match(r, invalid, k);
  }
  out.api = Object.keys(registry).sort();
  assert.deepEqual(out.api, ['close', 'draft', 'history', 'publish', 'withdraw']);
  assert.equal(Object.isFrozen(registry), true);
  assert.throws(() => { registry.update = () => {}; });
  out.noEvaluatorOrExport = !['evaluate', 'applicable', 'eligible', 'export', 'verify', 'update', 'delete'].some(k => k in registry);
  note('privacy', out);
});

test('A isolation: private in-memory ledger, no handle or filename accepted, instances independent, closed ledger inert', t => {
  const out = {};
  const dir = mkdtempSync('/tmp/c109-iso-');
  const appPath = join(dir, 'application.db');
  const app = new Database(appPath); app.exec('CREATE TABLE application_marker (x)'); t.after(() => app.close());
  const r1 = createSyntheticRequirementRegistry(() => A, app, appPath, { filename: join(dir, 'other.db') });
  const r2 = createSyntheticRequirementRegistry(() => V);
  r1.draft('a', id, 0, base);
  out.instance2SeesInstance1 = r2.history('v', id).length;
  assert.equal(out.instance2SeesInstance1, 0);
  out.appTables = app.prepare("SELECT name FROM sqlite_schema ORDER BY name").pluck().all();
  assert.deepEqual(out.appTables, ['application_marker']);
  out.filesInDir = readdirSync(dir).sort();
  assert.deepEqual(out.filesInDir, ['application.db']);
  out.cwdHasNoRegistryFile = !existsSync('other.db') && !existsSync(':memory:');
  for (const bad of [undefined, null, 'fixture-a', {}, app]) assert.throws(() => createSyntheticRequirementRegistry(bad), TypeError);
  r1.close(); r2.close();
  assert.throws(() => r1.draft('a', id, 1, base)); assert.throws(() => r1.history('a', id));
  // No application module imports the registry (runtime and scripts); the registry imports only validators.
  const src = readFileSync(new URL('src/c03-requirement-registry.js', ROOT), 'utf8');
  out.registryImports = [...src.matchAll(/^import .* from '([^']+)'/gm)].map(m => m[1]);
  assert.deepEqual(out.registryImports, ['better-sqlite3', 'node:crypto', 'node:fs', 'zod', './workspace-activity-context.js', './country-profile.js']);
  note('isolation', out);
});
