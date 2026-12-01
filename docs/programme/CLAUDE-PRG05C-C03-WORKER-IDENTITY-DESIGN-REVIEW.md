# Claude independent review: PRG-05C C03 worker identity continuity design (Checkpoint 084A)

Reviewer: Claude (independent). Author: Codex. Date: 1 December 2026 (UTC). This is a documentation and architecture review only: no runtime, schema installer, migration, production data or external operation.

| Item | Value |
| --- | --- |
| Reviewed document | `docs/programme/PRG05C-C03-WORKER-IDENTITY-DESIGN.md` |
| Exact reviewed commit | `67f3ca517feff4c389877390e48a9c6b9f8f3ea4` (CP083A publication; remote head verified) |
| Accepted base | CP082 `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3` |
| What changed `8703ca4..67f3ca5` | The design document and `SHA256SUMS.txt` only |
| Review branch | `claude/prg05c-c03-worker-identity-design-20261201` |
| Supporting evidence | `docs/programme/evidence/c84/`: the extracted proposed SQL, a disposable in-memory probe and its output |

## Summary

**Recommendation: accept the architectural direction, but not the proposed schema.**

Accept these principles in the design:

- an opaque, tenant-scoped identity, kept separate from worker records, user accounts and evidence;
- every record unresolved by default;
- only independently adjudicated continuity or distinction;
- no matching, inference or government identifiers;
- fail-closed C03 review while identity is uncertain;
- append-only correction.

Do **not** accept the proposed schema as an implementation basis yet. The disposable probe and code review found blocking schema defects:

- continuity can anchor to a disputed or erased identity;
- a dispute loses the identity it disputes, so the identity-wide freeze the design promises cannot be enforced;
- the design's correction path fragments identities;
- actors are not tenant-qualified, and audit rows are not bound to the decision;
- there is no basis for the restore floor.

It also leaves the following authority and legal decisions open:

- who adjudicates, and how adjudicators are appointed and held accountable;
- how a worker challenges a decision;
- how the candidate set is defined;
- what retention and erasure rules apply under P1.

Section G sets out a bounded implementation sequence for central approval. The first step is a corrected schema probe; there is no runtime work until the decisions in section F are made.

## A. Findings by review area

### 1. Existing worker lifecycle and data relationships (accurate, with minor corrections)

I checked the design's description against `67f3ca5`.

**Confirmed:**

- There are exactly three worker-creation paths:
  - registration, inside the `src/server.js:2673` transaction (users, organisations, memberships, onboarding, subscription, workers);
  - `createWorkerWithCompliance` / `POST /api/saas/workers` (`src/server.js:3992–4020`);
  - the offshore route (`src/business-ops.js:32–39`).
  No other `INSERT INTO workers` exists in `src/`.
- Team removal deletes the membership, marks linked workers `inactive` and revokes pending invites (`src/team-accounts.js:60–66`).
- Invitation acceptance links a user and sets the worker to `onboarding` (`:95–108`).
- Worker erasure anonymises the row in place: name set to "Erased worker", contact details nulled, `user_id` cleared. It then deletes the documents and keeps the worker ID and job history (`src/saas-platform.js:236–264`), after the legal-hold and C03 subject checks.
- No route sets `status='archived'`. Several readers filter it (`src/server.js:2882`, `3660`; `src/saas-platform.js:714`), which confirms CP082's synthetic archive fixture.

**Corrections:**

- **A1-a (minor).** The cited range "`src/server.js:4110–4327`" for invitations and uploads also spans unrelated work-order allocation code (around line 4200). Cite the worker routes individually.
- **A1-b (missing relationship).** The design does not mention that erasure clears `workers.user_id`. That matters: after erasure, the only remaining tie between a person and the retained worker row is whatever the identity chain keeps. P1 must decide whether the chain survives.
- **A1-c (missing relationship).** The C03 `c03_worker_tenant` and `c03_audit_tenant` unique indexes exist only after the C03 schema is installed. The proposed foreign keys `workers(organisation_id,id)` and `audit_logs(organisation_id,id)` therefore depend on C03 being installed. The installer must verify this, or the dependency must be stated.

### 2. Separation of identity, employment records, user accounts and evidence (accepted)

Separating the opaque identity from worker rows, `users` and C03 evidence is sound and fits the current code:

- logins are reused across tenants;
- names repeat;
- erasure anonymises rows in place;
- compliance status is scoped to a single record.

The statement that a link grants no evidence access and does not reuse approvals automatically is correct and should become an acceptance test.

### 3. Proposed schema, relationships and revision lifecycle (blocking defects)

The probe (`evidence/c84/schema-probe.mjs`, output in `schema-probe-output.json`) ran the exact SQL from the design over minimal parent tables:

| ID | Probe result | Defect |
| --- | --- | --- |
| S-1 | **Accepted:** continuity to an identity whose only anchoring record is currently `disputed`. By reading the SQL, a record that was confirmed and later erased also still counts as an anchor. | The anchor check in `wi_review_sequence` looks at *any historical* revision of another worker, not that worker's *current* revision. |
| S-2 | **Refused:** re-confirming a disputed record to its own earlier identity when it is that identity's only anchor. **Accepted:** distinct with a fresh identity. | Correcting an unfounded dispute forces a new identity. This orphans the old identity and splits records that should stay together (identity fragmentation). |
| S-3 | `disputed` rows carry `identity_id IS NULL`. | It is not recorded which identity was disputed. The promised freeze of both affected chains and of reliance on the identity cannot be computed. Other records on the same identity stay confirmed. |
| S-4 | **Accepted:** `unresolved → disputed`, `disputed → disputed`, and `disputed → erased` with no reviewed decision. | The disposition lattice is under-constrained. |
| S-5 | **Accepted:** requester and adjudicator who belong to no tenant. | `requester_id` and `adjudicator_id` reference `users(id)` only. They are not tenant-qualified, and nothing records role or authority at decision time. |
| S-6 | **Accepted:** a decision whose `audit_id` points to an unrelated audit row. | Unlike the C03 precedent, no trigger checks the audit row's action, entity, actor, role, hash or metadata. |
| S-7 | **Accepted:** an orphan identity that no record is ever bound to. | There is no constraint that an identity is created by, and only by, its `confirmed_distinct` decision. |
| S-8 | No timestamp, generation or epoch column or table. | The design's decision-generation floor (section 10) has nothing to compare. |
| S-9 | Revision 1 must be `unresolved` and needs `requester_id`, `command_key`, `fingerprint` and `audit_id`. | Seeding existing records with explicit revision-1 rows needs a fabricated actor and audit. Treating absence as unresolved then forces a pointless explicit `unresolved` revision before any decision (section 9). |
| S-10 | No index on `(organisation_id, identity_id)`. | The trigger's identity lookups and the conflict union scan all reviews in the tenant (O4). |
| S-11 | `REFERENCES users(id)` and `organisations(id)` without delete actions. | Account and organisation deletion (`src/server.js:2779–2808`) will fail on foreign keys once reviews exist. This is the same P1 interaction as C03 grants, but the design does not state it. |
| S-12 | There is no adjudicator appointment, authority binding or invalidation structure. | C03 v3 shows the required pattern: appointment bound at insert, invalidated on membership or user change, revalidated on use. The design names a "separately granted, currently active continuity adjudicator", but the schema has only a nullable `adjudicator_id`. |

**Confirmed sound by the probe:**

- revisions are sequential;
- `confirmed → confirmed` without a dispute is refused;
- cross-tenant identity references are refused;
- the requester and adjudicator must differ;
- update and delete are refused.

**Proposed corrections:**

1. Every revision carries `identity_id` where one applies. A `disputed` revision must name the identity under dispute.
2. Add an identity-level state, either a view or append-only rows. An identity is *frozen* while any record whose current revision references it is `disputed`. C03 authority treats every record on a frozen identity as unresolved.
3. The anchor check uses the anchoring record's **current** revision, which must be `confirmed_continuity` or `confirmed_distinct` and not erased. It must also check that the identity is not frozen.
4. Add `reaffirmed`, or allow `confirmed_continuity` to the same identity after a dispute, with a new adjudication. A dispute can then be resolved without creating a new identity.
5. Restrict transitions:
   - `disputed` only from `confirmed_*`;
   - no repeated `disputed`;
   - `erased` only through the P1 path, with its own prerequisites.
6. Create each identity only in the same transaction as its `confirmed_distinct` decision. Bind `wi_identities.created_audit_id` to that decision's audit row, so orphans are impossible.
7. Make actors tenant-qualified: `(organisation_id, user_id)` referencing the C03-style membership-at-decision record or an adjudicator appointment table. Bind audit rows exactly, as `c03_evidence_revision_audit` does.
8. Add `(organisation_id, identity_id)` and `(organisation_id, worker_id, revision)` indexes, plus a decision-generation column (section 10).

### 4. Adjudicator appointment, qualifications, authority, accountability and conflicts (unresolved authority decision)

The design states the right constraints:

- neither the owner, the applicant nor a conflicted reviewer may authorise a link;
- a separately granted, active adjudicator is required, with a distinct requester;
- workers have a challenge path;
- evidence review is reasoned and bounded.

It does not decide:

- **Who appoints adjudicators.** If an owner appoints, the owner can choose a compliant adjudicator, which is weaker than the claimed independence. Platform (Oprun) staff are deliberately outside business memberships (`src/platform-identity.js`), so using them as adjudicators would be a new cross-boundary authority with its own privacy and liability consequences.
- **Qualifications.** No qualification is defined; "qualified independent distinction" (section K) is undefined.
- **Accountability.** Revocation, periodic review and audit visibility for adjudicators are not defined.
- **Conflicts.** The adjudicator should be excluded if they are the worker's linked user, the requester, a C03 reviewer with a recorded conflict for any record on the identity, or an author of relevant evidence.
- **Small tenants.** A tenant with one or two people cannot meet the independence requirement. The design must say this explicitly: such tenants keep every record unresolved, and C03 review stays unavailable for them.

Recommendation for central decision: use a **tenant-internal adjudicator appointment, modelled on C03 v3 grants**. It would be:

- appointed by an owner;
- held by an active administrator or manager;
- permanently invalidated by any authority change;
- excluded from records where they are a party;
- reviewed periodically.

The small-tenant limitation should be documented as accepted. External or Oprun adjudication is a separate future decision.

### 5. Candidate completeness and digest limitations (incomplete)

The design never defines the *candidate set*. Because matching on names, contact details and other attributes is (rightly) forbidden, the only principled complete set is **every non-erased worker record in the tenant**, archived and inactive records included where lawful. The digest has these limits:

- **It shows which IDs were listed, not that the set was complete.** A reviewer can submit a digest over an empty or partial list. The database cannot check completeness, so the application must compute the set itself and refuse client-supplied sets.
- **It is not evidence of review.** It does not show what was looked at or why. "Reasoned evidence review" needs a restricted record that cannot be recomputed from a digest.
- **It goes stale.** Any new record, or any revision on any candidate, changes the set. This invalidates pending distinct decisions in active tenants, so reviewers chase a moving head (see section 11).
- **It cannot be verified after erasure** unless the candidate list is kept in restricted storage. Keeping the list is itself personal information that P1 must govern.

**Correction:**

- Define the candidate set as an application-computed, tenant-wide set at a recorded tenant decision generation.
- Store the list in a restricted, P1-governed table, or accept that decisions cannot be re-verified later.
- Treat the digest as integrity protection only.

### 6. Confirmed continuity, confirmed distinct, unresolved and disputed (direction accepted; semantics need tightening)

- **Naming.** `confirmed_distinct` actually means "this record is a new person, distinct from all candidates, and gets a new identity". Name and document it as such.
- **Re-checks.** A later record that is confirmed distinct from a person does not re-check earlier distinct decisions. That is acceptable, but it should be stated.
- **Dispute scope.** Section E's rule that "a dispute freezes reliance" needs S-3 and correction 2 above. Today a dispute on one record does not affect other records linked to the same identity.
- **C03 interaction.** C03 conflict union across linked records is described, but the v3 objects (`c03_review_conflicts`, `c03_current_grant_authority`) are keyed to `subject_id`. The design must specify:
  - the replacement view (conflicts by identity, through current confirmed links);
  - invalidation of grants when a relevant identity revision changes, extending the v3 authority-event triggers to `wi_record_reviews` inserts;
  - and that a frozen or unresolved identity blocks *grant creation and inspection* (as stated) but not existing C03 history or receipts.

### 7. Correcting mistaken decisions (partly supported)

**False merge.**

- Append `disputed` on every affected record. This needs S-3: the identity must be named on the dispute.
- Then decide each record separately.
- A conflict's provenance is the original `subject_id`, so it re-attributes correctly when its subject is linked again. Conflicts recorded *through* the merged identity were made against a specific subject and are not lost.

**False split.**

- Needs S-2/correction 4, or a merge operation. The current SQL cannot link record B to A's identity if B was confirmed distinct with its own identity: the path is dispute, then continuity to A's identity, which is allowed only while A's current revision is confirmed. Workable once S-1 is fixed, but document it.
- B's orphaned identity remains. With correction 6 (an identity cannot exist without its decision) it stays as history, so record it as superseded.

**Records.** Both paths keep the earlier history immutable. This fits the Fair Work Ombudsman's guidance that employee records must not be altered except to correct an error (section H). Note that the identity chain is not itself an employee record.

### 8. Privacy, access, minimisation, retention, legal holds and erasure (direction accepted; P1 decisions open)

**Accepted:**

- no copying of evidence, no new government identifiers, no biometrics, AI inference or cross-tenant matching;
- generic responses outside the adjudication role.

**Gaps:**

- **No worker access path.** There is no way for a worker to see their own identity decisions. Section H explains why the legal basis depends on the facts. As internal policy, provide one through the existing privacy-request process.
- **No challenge intake for workers without a login.** The worker challenge path needs a requester. Workers often have no login, and after erasure `user_id` is null. The schema only allows `requester_id` to be a user with reason `link_disputed`. Add a structured `worker_challenge` reason recorded by staff on the worker's behalf, with challenge intake via the privacy request (`privacy_governance`).
- **Retention.** The design rightly refuses to assume indefinite retention. Section H separates what the law requires from Oprun's own retention policy.
- **Erasure.** "Lawful erasure" needs care. Australian privacy law currently has no general right to erasure (section H), so erasure here is either an Oprun policy commitment or a de-identification duty. P1 must decide whether the identity chain is kept, de-identified or deleted, and what C03 continuity is lost as a result. The design is honest that full erasure ends continuity. Make that an explicit accepted risk rather than an implicit one.

### 9. Migration without invented matches (accepted direction; mechanics need a decision)

"Absent row = unresolved" is preferable to seeded rows, because seeding needs a fabricated actor and audit (S-9).

**Correction:** let the first explicit revision be a decision (revision 1 may be `confirmed_*` when no prior row exists), recorded with a real actor. This keeps the history honest.

**Operational consequence to state plainly:** at cutover every existing worker is unresolved. Under section E, **C03 grant creation and inspection would therefore stop for the whole workforce** until each relevant record is adjudicated. See section 11 for the recommended approach.

### 10. Backup, restore and the decision-generation floor (incomplete)

Restore fencing and the floor are the right controls, but they are undefined:

- There is no generation column (S-8).
- A floor stored *inside* the database is replaced by the restore itself. The floor must be kept outside the restored file, for example as an append-only operator record next to the Litestream replica, with its own integrity check. It must state who may lower or override it.
- Restore must compare a per-tenant generation, monotonic across all identity decisions, with the external floor. Below the floor, it stays fenced (consistent with the existing C02 and C03 fences).
- How catch-up works, and how erasures done after the backup are re-applied, belong to P1. They should be explicit acceptance criteria: an erased person must not reappear after a restore.

### 11. Scalability and administrative workload (risk not addressed)

| Tenant size | Effect |
| --- | --- |
| 1–3 people | Independence cannot be satisfied. Records stay unresolved indefinitely, and C03 review never becomes available. |
| 10–50 workers | Workable if adjudication is done on demand. |
| Hundreds | A whole-workforce backlog: one tenant-wide candidate review per record, i.e. O(n²) record comparisons in total, plus digest churn from every hire. |

There are also O4 costs:

- trigger scans without indexes (S-10);
- per-grant identity conflict unions;
- lineage growth.

**Correction (recommended for central decision):** make identity adjudication **demand-driven and scoped to C03**:

- Only records that are the subject of a C03 grant or inspection request need a decision.
- Every other record stays unresolved without operational effect, because nothing outside C03 depends on it.
- Measure the cost with a synthetic O4 benchmark (for example 10,000 records and 1,000 decisions) before approval.

### 12. Acceptance criteria and dependencies

The section K table is a good start, but it does not cover:

- S-1 to S-12;
- the identity-level freeze;
- adjudicator authority invalidation;
- worker challenge intake without a login;
- the absent-row migration path;
- the external restore floor;
- C03 grant invalidation when an identity revision changes;
- small-tenant behaviour;
- O4 limits.

**Dependencies:**

- **P1** for retention, erasure, holds and backup retention.
- **D1**: the triggers cannot stop external writers. V3-1 shows the same gap on an insert-only event table, so identity tables need insert guards.
- **O4** for scaling.

D2 and E19 are unaffected.

## B. Unsupported assumptions

1. The design assumes "independent adjudication" can be achieved inside a tenant. That is unproven for small tenants and depends on who appoints (section 4).
2. It assumes a digest can stand for a complete candidate review (section 5).
3. It assumes a dispute freezes an identity. The schema cannot express that (S-3).
4. It assumes a restore floor exists. There is nothing to compare and no storage location outside the database (section 10).
5. Its "lawful erasure" and retention language implies legal duties that do not all exist in that form (section H).
6. Its "worker challenge path" assumes a worker login that often does not exist (section 8).

## C. Incomplete schema relationships

- Actors are not tenant-qualified (S-5).
- Audit association is unchecked (S-6).
- An identity is not bound to its creating decision (S-7).
- There is no generation (S-8), no adjudicator appointment (S-12) and no identity-level state (S-3).
- There is no link from identity decisions to C03 authority events or conflict views (section 6).
- It is unstated that the parent indexes come from the C03 installer (A1-c).
- Deletion behaviour for `users` and `organisations` references is unspecified (S-11).

## D. Unresolved authority decisions

1. Who appoints adjudicators, their qualifications, revocation, review cadence, and whether adjudicators from outside the tenant or from Oprun are ever allowed.
2. Who may raise a dispute, including on a worker's behalf, and who resolves it.
3. Whether owners may override. The design says no; confirm, and also confirm that there is no automatic clearance.
4. Whether a C03 grant may continue on an identity that is resolved but later frozen. The design says it becomes unusable; confirm this as a v3-style permanent invalidation.
5. Who may lower or override the restore floor.

## E. Proposed corrections (consolidated)

1. Apply schema corrections 1–8 in section A3.
2. Define the candidate set as tenant-wide and computed by the application, and store a restricted candidate list (section 5).
3. Add a `worker_challenge` reason, staff-recorded intake through the privacy-request process, and worker access to their own decisions (section 8).
4. Use demand-driven, C03-scoped adjudication, and accept the small-tenant limitation explicitly (sections 4 and 11).
5. Keep the restore floor outside the database, with fencing (section 10).
6. Specify the C03 integration: identity-based conflict view, grant invalidation on identity revisions, frozen and unresolved gating (section 6).
7. Correct the citations (A1-a) and add the missing relationships (A1-b, A1-c, S-11).
8. Separate legal obligations from Oprun policy throughout (section H).

## F. Outstanding decisions for central approval

- Adjudicator model (section D, item 1).
- The P1 package: retention and de-identification of the identity chain; legal holds; the backup floor and erasure re-application; organisation and user deletion interaction.
- Whether to adopt demand-driven, C03-scoped adjudication, which means accepting that small tenants and unadjudicated workers cannot receive C03 review.
- Worker access and challenge policy.
- D1 insert guards for the new tables.
- O4 budget and benchmark thresholds.

## G. Recommended bounded implementation sequence (for future central approval)

1. **Design revision (documentation only).** Codex revises CP083A with corrections E1–E8 and the decisions in section F. Independent review follows.
2. **Disposable schema probe.** A corrected schema in in-memory SQLite only, with:
   - tests for S-1 to S-12;
   - the identity freeze;
   - tenant-qualified actors;
   - exact audit binding;
   - generation;
   - an O4 synthetic benchmark.
   No installer, and no change to `src`.
3. **Private service behind a fence.** A private installer and service with no route and no runtime caller, mirroring C03 Slice B:
   - adjudicator appointments with v3-style authority invalidation;
   - decisions;
   - the identity freeze;
   - the external-floor restore probe;
   - D1 insert guards.
   Startup fences stay in place, with independent acceptance.
4. **C03 integration (private).** An identity-aware conflict view and grant invalidation, with v3 receipts and history preserved, and v3-to-v4 migration where absence means unresolved. Independent acceptance.
5. **Routes, user interface, worker access and challenge intake.** Only after P1 is approved. Includes privacy review, accessibility, and phone, iPad and laptop layouts.
6. **Production activation.** Requires separate central approval, the P1, D1 and O4 sign-offs, a migration rehearsal on a production-like copy, and a fenced rollout.

No step authorises production migration, deployment or external operations.

## H. Legal obligations versus Oprun internal policy

I am not a lawyer, and nothing here is legal advice. The Australian points below need confirmation by Oprun's legal adviser. Tenants in other countries may be under different regimes, including GDPR-style erasure rights.

**Established legal obligations (Australia):**

- **Fair Work employee records.** Employers must keep employee records for seven years ([Fair Work Ombudsman](https://www.fairwork.gov.au/pay-and-wages/paying-wages/record-keeping)). Those records must not be altered except to correct an error ([Fair Work fact sheet](https://www.fairwork.gov.au/tools-and-resources/fact-sheets/rights-and-obligations/record-keeping-pay-slips)). This supports append-only correction of employment records, which identity decisions must never rewrite. The existing code already describes its legal-hold note as "Needs legal review".
- **Australian Privacy Principles**, for entities they cover, from general knowledge of the Privacy Act 1988:
  - APP 3 (minimise collection) and APP 11.2 (destroy or de-identify personal information no longer needed, unless a law requires it to be kept);
  - APP 9 (an organisation must not adopt a government-related identifier as its own identifier), which supports the design's ban on using passport, visa or tax numbers as identity keys;
  - APPs 12 and 13 (access and correction).
- **Employee records exemption.** Private-sector employers' handling of employee records is generally exempt from the APPs. The exemption does not obviously cover contractors, offshore engagements or Oprun as a service provider. Applying it to Oprun's mixed workforce records is a legal question.
- **No general right to erasure.** There is no general right to erasure under current Australian law. The Tranche 2 exposure draft (Privacy Amendment (Personal Data Protection) Bill 2026, released 31 August 2026) proposes a right to erasure limited to large digital platforms ([McCullough Robertson](https://mccullough.com.au/2026/08/31/privacy-act-reforms-tranche-2-proposals/)). It leaves the employee-record and small-business exemptions unchanged ([Squire Patton Boggs](https://www.squirepattonboggs.com/insights/publications/privacy-reset-on-a-deadline-key-changes-and-practical-steps-for-businesses/)). The draft is not law.

**Oprun internal policy (sound, but policy, not law):**

- independent adjudication, distinct requesters and no owner override;
- no matching, fuzzy joins or AI inference;
- no biometrics;
- fail-closed C03 gating;
- erasure going further than de-identification;
- the restore floor;
- the 30-day response note in `saas-platform.js`, which is an internal target for private organisations rather than a statutory deadline for them.

The design should label these as policy.

## I. Architecture acceptance recommendation

- **Accept** the architectural direction (sections 2, 6 and 9 principles; fail-closed C03 gating; append-only correction; minimisation).
- **Do not accept** the proposed schema (S-1 to S-12), the candidate-digest semantics or the restore-floor mechanism in their current form.
- **Require** the section F decisions and a revised design before step G2.
- **Preserve** all accepted runtime code and the historical evidence through CP082. D1, D2, P1, O4 and E19 stay open, and C03 is not closed.

## Sources

- [Fair Work Ombudsman: record-keeping](https://www.fairwork.gov.au/pay-and-wages/paying-wages/record-keeping)
- [Fair Work Ombudsman: record-keeping and pay slips fact sheet](https://www.fairwork.gov.au/tools-and-resources/fact-sheets/rights-and-obligations/record-keeping-pay-slips)
- [McCullough Robertson: Privacy Act reforms, Tranche 2 proposals (31 August 2026)](https://mccullough.com.au/2026/08/31/privacy-act-reforms-tranche-2-proposals/)
- [Squire Patton Boggs: Privacy reset on a deadline (2026)](https://www.squirepattonboggs.com/insights/publications/privacy-reset-on-a-deadline-key-changes-and-practical-steps-for-businesses/)
