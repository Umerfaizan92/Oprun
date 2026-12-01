# Claude independent review: PRG-05C C03 worker identity design V2 (Checkpoint 086A)

Reviewer: Claude (independent). Author: Codex. Date: 1 December 2026 (UTC).

This is a documentation and architecture review only. It made no runtime change, schema installation, probe execution, migration, production data access, deployment or external operation. Every correction referred to below is a **design proposal**: none is implemented or tested.

## Recommendation summary

**Make one targeted design revision (a precision addendum), then proceed to disposable schema validation.**

V2 resolves most of the CP084A findings in its design. The candidate-review, appointment, privacy-intake and recovery models are substantially more mature. But seven items are too imprecise to support decisive disposable tests (section I): the transition table, membership incarnation, roster version, seal classification, case overlap, snapshot storage and the identity-relevant write list.

The addendum should be small. It needs independent checking against section I only, not another architectural review.

Commercially, the 1,000 and 10,000-record human-review targets are not credible under V2's own rules (section H). I recommend a pilot limit, and either defined reviewer aids or explicit acceptance of an activation limit.

## A. Provenance and preservation

| Item | Value |
| --- | --- |
| Exact reviewed commit | `843768ea252675c0efcfef159b9433d8703c54e1` (CP085A; remote head of `codex/prg05c-c03-licence-workforce-evidence-20261201`, verified with `git ls-remote`) |
| Ancestry | `8703ca4` (CP082), then `67f3ca5` (CP083A), then `a552589` (CP084A), then `843768e` |
| Changes in `a552589..843768e` | `A docs/programme/PRG05C-C03-WORKER-IDENTITY-DESIGN-V2.md` and `M SHA256SUMS.txt` only |
| Changes in `8703ca4..843768e` | The two design documents, the CP084A review and its three evidence files, `.claude/project-memory/PROGRESS.md` and `SHA256SUMS.txt` |
| Review branch | `claude/prg05c-c03-worker-identity-v2-review-20261201` (from `843768e`) |

**Preservation.** These are byte-identical between `a552589` and `843768e`:

- `src/`, `scripts/`, `qa/`, `saas/`, `server.js` and `render.yaml`;
- the original design (`PRG05C-C03-WORKER-IDENTITY-DESIGN.md`);
- the CP084A review and `docs/programme/evidence/` (all earlier evidence, including c78, c80, c82 and c84).

No runtime, schema or historical test changed after the accepted CP082 baseline.

**Citations re-checked.** V2 fixes the CP084A citation note A1-a. The invite handler is at `src/server.js:4110` and the staff upload handler at `:4231`, both confirmed.

## B. S-1 to S-12 disposition matrix

Classification applies to the **proposed design resolution** only.

| Finding | V2 proposal | Classification | Remaining gap |
| --- | --- | --- | --- |
| S-1 Historical anchors | The anchor's current confirmed head plus a usable, unheld, unsuperseded identity, checked at commit | **Adequately addressed in design**; requires disposable schema validation | "Still lawfully usable" for archived anchors needs a defined predicate (P1) |
| S-2 Sole-anchor fragmentation | `reaffirmed` returns to the exact prior identity under its own case | **Adequately addressed in design**; requires disposable schema validation | Its boundary with "corrected relationship (affirm prior link)" is ambiguous (section C) |
| S-3 Dispute loses its identity | Explicit disputed source identity, plus case holds on every affected identity; several holds keep it suspended | **Partially addressed** | Overlapping cases that hold each other's targets have no progress rule (section C, item 4) |
| S-4 Open transition lattice | Entry conditions in a prose table; erasure terminal | **Partially addressed** | There is no formal (from, to, kind, prerequisites) table, so validation cannot enumerate refused transitions |
| S-5 Actors not tenant-qualified | `wi_actor_context` authority witnesses, live checks, distinct actors | **Partially addressed** | "Exact tenant membership incarnation" has no definition in the current schema: `memberships` is keyed by `(organisation_id,user_id)` with no incarnation identifier. C03 v3 only approximated it with `created_at`. |
| S-6 Unrelated audit | Exact binding of action, entity, actor, role, canonical metadata and generation to the event; chain link checked | **Adequately addressed in design**; requires disposable schema validation | A valid-looking hash proves nothing about who wrote it (D1) |
| S-7 Orphan identity | Bidirectional deferred composite foreign keys between an identity and its birth decision | **Adequately addressed in design**; requires disposable schema validation | Deferred composite foreign keys under STRICT tables must be proven in SQLite, including rollback |
| S-8 No restore floor | Tenant generation, external checkpoint, pending-intent fence | **Partially addressed**; dependent on PRG08 and P1 | Which events need a seal is undefined, and storage and custody are deferred (section G) |
| S-9 Fabricated seed rows | No row means unresolved; revision 1 is the first real decision | **Adequately addressed in design** | None at design level |
| S-10 Missing indexes | Index list; query plans to be checked | **Partially addressed**; dependent on O4 | Snapshot storage growth and the database-wide write lock are not addressed (section H) |
| S-11 Deletion blocked | Restrictive references, with an explicit refusal before any write until P1 decides | **Dependent on another programme** (P1) | Acceptable as an interim rule |
| S-12 No appointment | Scoped, reviewed appointment with permanent invalidation | **Adequately addressed in design**; requires disposable schema validation | Expiry and missed review are time-based, so they are checked when used, not by a trigger. The incarnation definition (S-5) is a prerequisite. |

## C. Identity lifecycle assessment

**Sound:**

- unresolved means no row;
- continuity needs a current anchor that is not the target;
- distinct creates a new identity atomically and claims no permanent distinction;
- a dispute is opened once per current link, and repeated intake joins the existing case;
- case holds cover every affected identity;
- `reaffirmed` resolves a sole anchor;
- corrections are per-worker inside a reviewed batch, with no partial merge;
- superseded identities are kept and never reused or redirected;
- archival stays a property of the worker row;
- resolving an identity dispute never clears a C03 conflict.

**Representation.** The lifecycle can represent multiple concurrent disputes (cases plus holds), corrections of false merges and false splits, and separate historical employment records (per-record decisions and evidence).

**Remaining ambiguous transitions:**

1. **`reaffirmed` versus "corrected relationship: affirm the prior link".** Both return a disputed record to its prior identity. Define one disposition for each path, its reason codes and which case states each one closes.
2. **The meaning of "current links" when superseding.** It is not stated whether a record whose head is `disputed`, naming the identity as its source, counts as a current link. If it does not, an identity could be superseded while its dispute is still open.
3. **Disputes about unresolved records.** Case intake with no prior link is allowed, but its effect on the target's head and on C03 gating is not stated. The record is already unresolved, so is any hold placed?
4. **Overlapping cases.** Case 1 holds I1 and I2; case 2 holds I2 and I3. A correction under case 1 that targets I2 is blocked while case 2 holds it ("a target under an unrelated hold is unavailable"), and the reverse can also happen. A rule is needed, for example: merge cases, resolve in a fixed order, or escalate after a time limit. Otherwise both cases stay stuck indefinitely.
5. **Re-assessing a `confirmed_distinct` record.** When later evidence suggests the record matches a newer record, the only route is a dispute and then a correction. Confirm this, and confirm that the newer record cannot simply link to the distinct record's identity while that identity is unheld. The latter is permitted by the continuity rule, and is intended.
6. **Withdrawal or lapse of a case without a decision.** Can a case be closed as withdrawn or inadmissible, and does that release holds without a fresh review?
7. **Erasure.** Erasure of one record on a multi-record identity needs a defined effect on the other records' links, and on whether the identity can still anchor new links (S-1, "lawfully usable").

## D. Adjudicator authority assessment

Measured against the central coordinator's provisional internal policies (owner appointment of an administrator or manager, a distinct requester, recorded competence, 90-day scope review, annual reassessment, expiry when reviews are missed, permanent invalidation, no owner override):

- **Independence.** This is internal *separation of duties*, not independence: the adjudicator is the owner's appointee and usually their employee. The design describes it accurately ("limited internal authority"). Documents and the user interface should never call it independent adjudication. The conflict exclusions are appropriate: the worker's linked login, the requester, evidence authors, interested representatives and reviewers with a recorded conflict. Relationships the system cannot see rely on a structured declaration (as SB-8 noted for C03).
- **Accountability.**
  - The 90-day scope review needs a named reviewer, presumably an owner, but not the appointee. It also needs a recorded outcome: confirm, narrow, revoke.
  - "Recorded competence" needs defined content: what training, provided by whom (Oprun material or the tenant's own), and what evidence is recorded. Otherwise the record is a checkbox.
  - Adjudicator decisions should be visible to owners in a restricted decision log, without exposing candidate personal details beyond the owner's existing access.
- **Role boundaries.**
  - Owners initiate, appoint and withdraw, but never decide; this is correct.
  - The requester may be the owner.
  - The minimum viable tenant is therefore two eligible people: an owner, and an administrator or manager who is not the worker or a party to the case.
- **Privacy.** An adjudicator gains access to the whole tenant roster and to referenced evidence. That is a material widening of access for a manager. It needs purpose limitation, logging of each access, and evidence access only through existing source permissions (as V2 states). P1 must also accept it.
- **Small businesses.** Making the action unavailable when no eligible adjudicator exists is correct and fail-safe. This is a deliberate product limitation: sole traders and two-person businesses without a manager cannot use C03 review for unresolved workers. It should be shown in the product, not discovered by surprise.
- **External adjudication** stays a future option requiring separate approval. Nothing in V2 approves it.

## E. Candidate review and workload

| Aspect | Assessment |
| --- | --- |
| Completeness | Correct definition: the whole tenant's lawfully reviewable roster, including inactive and archived records, excluding the target, computed by the application and pinned to a roster version and generation. A known inaccessible material candidate leaves the case incomplete. |
| Restricted access | Paged display; no export, search or AI; evidence only under source permissions. Appropriate. |
| Evidence relevance | Applicant leads are evidence, not matches. Good. Relevance criteria for evidence (which documents can show continuity) are not defined and need a P1 or legal view. |
| Workload | Not addressed at scale. With no narrowing, a complete review over N records means looking at N candidates. Section H shows this is impractical above a few hundred records. |
| Concurrent workforce changes | A stale-snapshot refusal and reviewed refresh are sound. The **roster version is undefined**: "derived from committed workforce changes or maintained as local transactional metadata". This must be specified (section I). Any trigger that maintains it must never cause an ordinary worker write to fail. |
| Historical records | Archived and inactive records included. Correct. |
| Lawfully inaccessible information | Treated as incomplete, which is correct. It needs a recorded reason category so that a body of permanently unresolvable cases is visible. |
| Snapshot retention | P1-controlled. Storage cost is significant (section H). |

**Digest integrity versus review quality.** V2 states this correctly: the digest authenticates the bytes of the snapshot and nothing more. The snapshot records what *was presented*. An adjudicator's attestation is a claim, not evidence of the care taken in reviewing. Review quality can only be estimated by measurement (section H: seeded duplicate recall) and by the challenge path.

**Practical operating limits (recommended, without weakening privacy or quality):**

1. **Pilot ceiling.** Enable identity adjudication only for tenants with at most about 200 reviewable worker records until measured.
2. **Reviewer aids, not matching.** Allow the adjudicator to sort and filter the *displayed* complete set by fields they can already see (name, engagement dates, role). The system must still enumerate the full set, record which records were shown, and require attestation over the whole set. Any filter must not hide the remainder. Sorting by name is a display order, not an automatic match. This needs explicit central approval, because V2 says names must never "narrow the set".
3. **Default dispositions with review.** A candidate that has not been individually examined must not be recorded as "examined". Use "not material: other identity" only where the adjudicator recorded it. Otherwise the case stays unresolved.
4. **Leave cases unresolved** rather than force a decision whenever time limits are exceeded.

## F. Worker privacy and challenges

**Sound:**

- authenticated and staff-recorded intake, with the worker recorded as privacy requester and the staff member as recorder;
- an authorised representative path;
- no new government identifiers, and no duplicate proof files;
- old login or contact details do not prove continuity;
- redaction of unrelated subjects, candidate rosters, private evidence and reviewer details;
- accessible, assisted intake;
- restricted logging;
- an independent resolver for admitted challenges;
- the 30-day note correctly described as an internal target.

**Gaps and outstanding P1 decisions:**

1. **The identity-confirmation procedure for people without a login is undefined.** "Approved, proportionate" needs concrete acceptable methods: for example, matching existing record details in an interview, or using a contact channel already on file. It also needs a ceiling on what may be asked. Staff-recorded intake creates an impersonation risk, so the recorder should not also confirm the identity alone where the case is contested.
2. **Releasable reasons.** Define which parts of a decision are given to the worker. Reviewer identity is redacted "where required", but whether a worker may know who decided their case is a policy question with accountability trade-offs.
3. **Response timeframes and exemptions** depend on which law applies (section J).
4. **Retention of confirmation outcomes and intake records.** The table in section 7 of V2 marks this as needing a legal decision.
5. **Challenges on behalf of erased or deceased workers**, and by representatives without a login.
6. **Accessibility commitments.** Screen reader, keyboard, language and mobile support are planned, not specified. They belong in the later route stage.

## G. Recovery architecture

**Consistency.**

- One tenant-local generation, per-identity head generations, a C03 pin on relationship revision, identity and head generation, and permanent grant withdrawal. This is consistent with the C03 v3 pattern.
- The external checkpoint with a pending-intent, commit and seal handoff is essentially a two-phase commit with an external store. It is correct in principle, but complex.

**The key gap is seal classification.** V2 makes safety-critical commits wait for a durable external intent. It does not classify which events are safety-critical.

- If authority-*reducing* events required a seal, ordinary team management would come to depend on the external checkpoint being available. That would breach the requirement that ordinary operations never depend on the identity capability. These events are appointment invalidations triggered by membership changes, holds and disputes.
- **Recommendation.** Only authority-*granting* events need intent and seal: confirmed continuity, confirmed distinct, reaffirmation, correction, hold resolution and appointment issue. Authority-reducing events commit unsealed and advance the generation.
- A restore to a state before an unsealed reduction also restores the matching membership state. A restored file whose generation exceeds the floor without a matching seal is fenced as an "unmatched higher generation", so the outcome stays fail-closed. This needs validation in the disposable probe.

**Availability.**

- When the checkpoint is unavailable, only authority-granting identity decisions should stop.
- A crash between intent and commit leaves the capability fenced until a recorded reconciliation. That needs an operator runbook and authority (PRG08).

**Operating complexity.** There are producer and verifier roles, key rotation, a recovery operator who cannot lower the floor, and replay of later erasures before data becomes accessible. That is a meaningful operational burden for one capability. It should be shared with the restore fences C02 and C03 already need, not built separately.

**Storage.** Checkpoint records are small. Candidate snapshots are the storage driver (section H).

**Recovery authority and retention.** Who holds recovery-operator authority, how keys are kept, and how long checkpoints and disposition proofs are retained must be decided under PRG08 and P1. No infrastructure is selected here.

**Disaster recovery.** If the checkpoint store itself is lost, the fail-closed result is that identity review stays fenced for affected tenants until an approved epoch change. Ordinary operations continue. State this explicitly as an accepted disaster-recovery outcome.

**Decisions to resolve under PRG08 and P1:** checkpoint store and custody, key management, operator roles and runbook, checkpoint and proof retention, epoch-change approval, and integration with the existing Litestream restore fences.

## H. Scalability and commercial feasibility

**No benchmark has been run, and no measured result is reported here.** The arithmetic below is computed from V2's own figures.

**Technical targets.**

- **Lookup times** (p95 of 25, 40 and 80 ms) are generous for indexed SQLite and should be easy to meet. Tighten them after the first measurement rather than accepting them as given.
- **Write-lock targets** (75, 100 and 250 ms) and full enumeration (up to 5 s) need care. SQLite's write lock covers the **whole database, across every tenant**, not just one tenant.
  - A 250 ms identity write lock delays every tenant's writes.
  - Enumeration and digest calculation must happen *outside* the immediate transaction. The commit path should only compare the roster version and heads.
  - Add a target for the **cross-tenant write-latency impact**, for example the p95 of unrelated writes during identity commits.
- **Storage.** At 256 bytes per candidate membership, one distinct decision at 10,000 records stores about 2.5 MB of snapshot. 1,000 such decisions (the stress case) is about 2.5 GB in one tenant, before indexes. This needs to be benchmarked explicitly. Consider snapshots as a pinned roster version plus a retained roster history (store changes, not copies), subject to P1.
- **Churn.** "Moderate churn" needs a definition, for example hires and changes per hour as a share of the roster.

**Human workload.** The proposed median review times are 20, 45 and 120 minutes for a complete distinct-identity review.

| Records | Time | Time per candidate | Assessment |
| ---: | ---: | ---: | --- |
| 100 | 20 min | about 12 s | Plausible |
| 1,000 | 45 min | about 2.7 s | Implausible under V2's own rule that names must not narrow the set, without reviewer aids |
| 10,000 | 120 min | about 0.7 s | Not a genuine review |

These targets are not commercially practical at 1,000 and 10,000 records as V2 is currently specified. The options are: reviewer aids as in section E, item 2, a pilot ceiling, or accepting the cost, which is impractical.

**Recommended benchmark refinements:**

1. **Review quality.** Seed synthetic fixtures with known duplicate persons, including same-name distinct people and distinct-name same people. Measure **recall** (duplicates found) and the **false-link rate**, not just time.
2. **Staff time.** Record active staff time, candidates actually opened, dispositions recorded, refresh count and abandonment rate per case.
3. **Cross-tenant impact.** Measure the effect on unrelated tenants' write latency under identity commits.
4. **Snapshot storage.** Measure growth with and without a change-only roster history.
5. **Pilot limits.** At most about 200 records per tenant, a capped number of open cases per adjudicator, and a capped share of the workforce assessed per month. Review against measured recall and time before raising any limit.
6. **Failure response.** Keep V2's rule: a missed target triggers a scope review, never a relaxation of review quality or privacy.

## I. Schema readiness

The relational specification is **close to, but not yet precise enough for,** decisive disposable validation. A precision addendum should define:

1. **A formal transition table.** For each disposition: allowed predecessor heads, case and hold prerequisites, required actors (requester, adjudicator, recorder), reason codes, the effect on holds and identity heads, and the event kind. This resolves S-4 and the ambiguities in section C, items 1, 2, 3, 6 and 7.
2. **Membership incarnation.** An exact, schema-level definition that survives delete and re-insert and same-value replacement. For example: an append-only authority-incarnation table maintained by the same triggers that C03 v3 uses on `memberships` and `users`, or a documented use of `created_at` together with v3-style invalidation events. This is a prerequisite for S-5 and S-12.
3. **Roster version.** Its source, which writes advance it (creation, archival or status change, erasure, organisation-scoped imports), how it is maintained (a trigger on `workers` is the only route that needs no change to ordinary workflows), and a guarantee that its absence or failure never blocks ordinary worker writes.
4. **Seal classification.** Which event kinds need an external intent and seal (section G).
5. **A rule for overlapping cases** (section C, item 4).
6. **The candidate snapshot storage model.** Full membership per decision, or a version plus history, with the retention hooks.
7. **The list of identity-relevant writes.** Every application path that must append identity or authority events (memberships, users, workers, erasure), mirroring the CP081 analysis of mutation paths, and confirmation that each is trigger-based or uses a single writer.

**Contracts that are adequate for validation as written:**

- birth bidirectional foreign keys;
- the audit-binding fields;
- the index list;
- the head projections and their parity rule;
- the prohibition of update, delete, replace and conflicting upsert;
- the C03 integration boundary.

**Authority contracts still open:** the content of competence evidence, the reviewer of the 90-day scope review, and the confirmation methods for identity intake.

Nothing here installs or implements a schema.

## J. Remaining decisions and dependencies

**Open dependencies:** D1 (authenticated writers, insert guards), D2, P1, O4 and E19, together with PRG08 (recovery infrastructure).

| Category | Items |
| --- | --- |
| Established legal requirements (Australia; applicability needs confirming per engagement) | Fair Work employee-record retention for prescribed records, and the rule against altering them except to correct errors. Australian Privacy Principles for covered entities. These were recorded from earlier research in CP084A. **This review does not re-establish their current applicability**, which needs legal advice per section 7 of V2. |
| Draft legislation | The Privacy Amendment (Personal Data Protection) Bill 2026, released as an exposure draft on 31 August 2026. The Government indicated it intends to introduce legislation before the end of 2026. Among other things, the draft would add a duty to destroy or de-identify personal information that is no longer needed, and a right to erasure against large digital platforms. I found no confirmation that it has been enacted; treat it as draft. |
| Internal Oprun policy | The adjudicator appointment model (provisionally approved by central), the 90-day and annual review cycles, no owner override, no matching or AI inference, the fail-closed C03 gating, the 30-day response target, the pilot limits. |
| Proposed architecture | The V2 schema contract, the lifecycle, the recovery checkpoint, the benchmark targets. |
| Matters requiring legal advice | Which law applies per engagement (employee, contractor, offshore, service provider). Employee-record and small-business exemptions. Retention and de-identification of the identity chain, candidate snapshots, and intake and confirmation records. Identity-confirmation proportionality. Release of reasons and reviewer identity to workers. Backup retention and erasure replay. Tenants in other countries. |

## K. Architecture acceptance recommendation

- **Direction:** remains accepted.
- **V2:** an **adequate design response** to S-1, S-2, S-6, S-7, S-9 and S-12, with S-3, S-4, S-5, S-8 and S-10 partially addressed and S-11 dependent on P1. None of these is implemented or tested.
- **Recommendation: one more targeted design revision.** A precision addendum covering section I items 1–7, the seal classification (section G), a decision on reviewer aids (section E) and the pilot limits (section H).
- **After that addendum is independently checked,** proceed to a separately authorised **disposable schema-validation stage**: in-memory SQLite only, no installer, no change to `src`. That stage should test the S-1 to S-12 acceptance criteria in V2 section 11, overlapping-case progress, the classification of seal-required events, the deferred-foreign-key birth rule, and an O4 synthetic benchmark that includes cross-tenant lock impact, snapshot storage and seeded-duplicate recall.
- **Not authorised:** runtime change, schema installation, production migration, production data access, deployment, external operations or expenditure. C03 remains open.

## Changed-file inventory for this review (from `843768e`)

| Status | File |
| --- | --- |
| A | `docs/programme/CLAUDE-PRG05C-C03-WORKER-IDENTITY-DESIGN-V2-REVIEW.md` |
| M | `.claude/project-memory/PROGRESS.md` (progress line through `npm run memory:task`) |
| M | `SHA256SUMS.txt` (`npm run manifest:update`) |

The exact publication commit is recorded in the handover and in the final report after remote readback.

## Sources

- [Allens: A new era for privacy (September 2026)](https://www.allens.com.au/insights-news/insights/2026/09/a-new-era-for-privacy-what-the-proposed-privacy-act-reforms-mean-in-practice/)
- [Thomson Geer: Australia's privacy laws to change again](https://www.thomsons.com.au/insights/australias-privacy-laws-to-change-again-what-proposed-reforms-would-mean-for-business-and-government)
- [Attorney-General's Department: exposure draft bill 2026](https://consultations.ag.gov.au/rights-and-protections/privacy-reform/user_uploads/exposure-draft-bill-2026.pdf)
