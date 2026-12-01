# Claude independent review: PRG-05C C03 worker identity V2 precision addendum (Checkpoint 088A)

Reviewer: Claude (independent). Author: Codex. Date: 1 December 2026 (UTC).

This is a focused documentation acceptance against the seven items in CP086A section I. It is not a repeat of the architecture review. No validation was executed. There was no runtime change, schema installation, migration, production data access, deployment, external operation or expenditure.

"Ready" below means **design readiness for disposable validation**. Nothing described here is implemented or tested behaviour.

## A. Provenance and preservation

| Item | Value |
| --- | --- |
| Exact reviewed commit | `bbaccda9a010caf5a2ffdb1bf5a959709212401b` (CP087A; remote head of `codex/prg05c-c03-licence-workforce-evidence-20261201`, verified with `git ls-remote`) |
| Ancestry | `8703ca4` (CP082), then `843768e` (V2), then `d5ddcdc` (CP086A), then `bbaccda` |
| Changes in `d5ddcdc..bbaccda` | `A docs/programme/PRG05C-C03-WORKER-IDENTITY-DESIGN-V2-ADDENDUM.md` and `M SHA256SUMS.txt` only |
| Review branch | `claude/prg05c-c03-worker-identity-addendum-review-20261201` (from `bbaccda`) |

**Preservation.** These are byte-identical between `d5ddcdc` and `bbaccda`:

- `src/`, `scripts/`, `qa/`, `saas/`, `server.js` and `render.yaml`;
- the original design and V2;
- both independent reviews (CP084A and CP086A);
- all of `docs/programme/evidence/`.

The accepted runtime, schemas, historical tests, original designs and independent evidence are therefore preserved.

**Citations spot-checked against the source:**

- `src/saas-platform.js:860` updates the role title and contact details;
- `src/db.js:2009` stamps `fair_work_retain_until` at startup;
- `src/server.js:4023–4110` covers compliance, document verification (`:4104`) and invite;
- `src/team-accounts.js:63` and `:103` are the worker status and link updates.

## B. Seven-item acceptance matrix

| Item | Addendum | Classification | Basis |
| --- | --- | --- | --- |
| **I-1** Allowed transitions | §1 | **Ready for disposable validation** | See below |
| **I-2** Membership incarnation and appointment continuity | §2 | **Requires a specific clarification** (C-1) | See below |
| **I-3** Workforce roster version | §3 | **Ready for disposable validation**; the lawful-use predicate is a **deferred dependency** (P1) | See below |
| **I-4** Recovery event classification | §4 | **Ready for disposable validation** for local semantics; the post-backup journal store is a **deferred dependency** (PRG08 and P1); one **specific clarification** (C-2) | See below |
| **I-5** Overlapping disputes | §5 | **Requires a specific clarification** (C-3) | See below |
| **I-6** Candidate snapshot storage | §6 and §8 | **Requires a specific clarification** (C-4) | See below |
| **I-7** Identity-relevant mutation inventory | §7 | **Requires a specific clarification** (C-5) | See below |

**I-1.** The transition table is closed: "all unlisted transitions are forbidden". It gives predecessor and result heads, case states, events and reasons, actors (R, A and S) and their separation, and the effect on holds.

- `reaffirm` returns a record to the *same* identity; `correct_link` moves it to a *different* one. This removes the CP086A ambiguity.
- A dispute's source counts as a current dependency for supersession.
- Withdrawing an admitted dispute leaves its holds in place.
- An unresolved intake creates no hold.

Every edge can be enumerated for testing.

**I-2.** Authority periods are keyed by `(tenant,user_id,incarnation_id)`:

- an insert opens a period;
- delete, replace and re-admission are distinct incarnations, even when `created_at` repeats;
- historical witnesses survive membership removal;
- appointments pin both periods;
- loss of authority invalidates permanently, while expiry and missed reviews deny at the time of use.

What is unclear is what happens *after* a closing `UPDATE` (C-1).

**I-3.** The roster version is a content-addressed canonical projection with no names or contact values. It covers the full lawful universe and treats the target and case heads as separate inputs. It is captured outside the lock and checked under a physical fence (`PRAGMA data_version` on the same connection, then exact head checks). Uncertainty leaves the case unresolved, and ordinary writes never depend on capture succeeding.

One risk needs measurement, not redesign. `data_version` changes on *any* commit in the shared database, including other tenants' commits. So the bounded snapshot retry can starve under multi-tenant write load. This becomes validation metric V-9.

The "lawful reviewability" input is a P1 predicate. A synthetic policy flag is used for validation.

**I-4.** The classification into granting, withdrawing and neutral events is clear and agrees with the central coordinator's recovery boundary:

- authority is withdrawn locally and immediately, with no seal and no remote dependency;
- granting events need intent then seal;
- for mixed events, the restrictive part commits first.

The addendum also correctly recognises that matching checkpoint and backup generations cannot certify current authority. So identity review starts fenced after *every* restore and is reconciled against a separately protected post-backup journal.

That journal's store, custody and retention are PRG08 and P1 decisions. The disaster exit is undefined (C-2).

**I-5.** The connected-component model has the right properties:

- canonical lock order that does not affect the merits;
- separate resolution only where it is safe;
- a single reviewed atomic batch for corrections that need a held target;
- surviving holds;
- a 10-business-day progress review with no automatic closure;
- holds kept, with a recorded reason, when no resolver exists.

The authority of the "scoped coordinator" is undefined (C-3).

**I-6.** Option A as control and option B as the candidate is the right experimental design, with correct digest semantics. The display rules are precise:

- sorting and filtering are display only, using fields already visible to the adjudicator;
- the screen shows total, displayed, filtered-out and unreviewed counts;
- finalisation checks every required candidate against the pinned universe;
- no hidden candidate can be attested as reviewed.

B's source of history is unspecified, and conflicts with I-3 (C-4).

**I-7.** The inventory is accurate for the paths it lists, but it omits several evidence writers (C-5).

## C. Remaining material clarifications

None of these is a material design blocker. Each is a specific, bounded clarification. Section E states a working assumption for each so that disposable validation can proceed, subject to central confirmation.

- **C-1 (I-2, §2): successor periods.** State that **every** closing `UPDATE` (a change of role, status, identity or inception) closes the current period **and opens a successor period** holding the new snapshot, eligible or not. Without this, an administrator-to-manager change has no defined current period, and "re-admission" is only defined for inserts.
  - *Validation assumption:* close and open happen in one trigger.
  - Also state that the incarnation triggers must have no constraint that can reject an otherwise valid `memberships` or `users` write, except storage failure. They are local and run on every write, so this is the availability guarantee for ordinary team management.

- **C-2 (I-4, §4): disaster exit.** If the post-backup journal is lost along with the primary database, §4 keeps identity review unavailable, and says "an epoch change cannot waive this requirement". There is no defined exit, so the result is permanent unavailability.
  - Specify a **fail-safe re-baseline**. This is an explicitly approved operation that only *withdraws* authority. It must:
    - permanently invalidate every appointment and every identity-derived C03 grant;
    - hold every identity whose relationship state was not sealed at or below the verified floor, then reaffirm through fresh review;
    - apply every recorded privacy suppression;
    - seal a new epoch.
  - Alternatively, accept permanent unavailability as the disaster outcome. Either way, PRG08 owns the approval.
  - *Validation assumption:* re-baseline as described, tested only as a disposable operation.

- **C-3 (I-5, §5): coordinator authority.** Define the "scoped coordinator" as an appointment decision kind (`coordinate`) under §2:
  - same eligibility, conflict and incarnation rules;
  - an owner may hold it;
  - it can assemble snapshots, schedule and assign, but **cannot decide or release holds**.
  State who receives escalation when the coordinator is conflicted (another eligible owner, or the case stays held).
  - *Validation assumption:* as above.

- **C-4 (I-6, §6 versus §3): option B's history source.** B needs "complete version history" and "deterministic replay to pinned root", but §3 defines the roster version as a content hash with **no durable local revision log**. Deltas captured by triggers would put identity triggers on the `workers` write path. A failing trigger aborts the ordinary write, which conflicts with §3's availability guarantee unless those triggers cannot fail. Specify one of:
  - **B1:** content-addressed captured projections, stored once per distinct roster version and shared by every decision that pins it, with no instrumentation of ordinary writes;
  - **B2:** a trigger-captured append-only roster change log, with a stated guarantee that it cannot fail an ordinary write except through storage exhaustion, and that coverage gaps fail identity review closed.
  - *Validation assumption:* compare A, B1 and B2.

- **C-5 (I-7, §7): missing writers.** Add these to the inventory:
  - **C03 evidence writes** (`src/c03-evidence.js`: create and revise), the most material evidence source for identity review;
  - **compliance requirement writes**: `src/server.js:3889` (seeding), `:4047` (status and evidence update), `:4284–4287` (self-onboarding delete and verify);
  - **worker self-onboarding upload**: `src/server.js:4314` (`worker_documents`).
  
  Also state that **no current writer sets `workers.legal_hold`**. Only `fair_work_retain_until` is stamped (`src/db.js:2009`, at startup), so lawful-use and hold changes have no runtime source today.

## D. Disposable validation readiness

Answers to the targeted questions:

| Question | Sufficiently precise? |
| --- | --- |
| Reaffirmation versus correction | Yes (same versus different identity, §1) |
| Concurrent disputes and outstanding holds | Yes, with C-3 |
| Membership removal and later re-admission | Yes, with C-1 |
| Historical attribution versus current authority | Yes (witnesses pin; live checks run inside the transaction and before replay) |
| Consistent roster snapshots | Yes (physical fence plus head checks). Starvation risk is measured as V-9. |
| Ordinary workforce availability | Yes, with C-1 and C-4 (local triggers must be non-failing; no external dependency) |
| Recovery reconciliation after later withdrawals | Yes for local semantics. Journal store deferred; exit via C-2. |
| Reproducible versioned roster history | Only after C-4 |
| Complete candidate accounting | Yes (counts and finalisation against the pinned universe) |
| Existing application mutation coverage | Yes after C-5 |

**Conclusion.** No material design blocker remains. With the C-1 to C-5 assumptions recorded in the validation specification, the addendum supports **decisive disposable tests**. A further general design revision is not needed.

## E. Proposed validation specification (for a separately authorised stage; not executed)

**Scope and constraints:**

- In-memory and temporary-file SQLite only.
- Minimal parent tables mirroring `organisations`, `users`, `memberships`, `workers`, `worker_documents`, `worker_compliance_requirements`, `audit_logs` and the C03 v3 tables, at the exact accepted definitions.
- No installer, no change to `src`, no route, no production data.
- Writer pragmas `foreign_keys` and `recursive_triggers` on.
- Node 22.22.0 and 22.23.5.

**Synthetic fixtures:**

- Tenants of 100, 1,000 and 10,000 records, plus a 200-record pilot tenant.
- Short and deep lineage, archived and inactive records, re-employment, shared identities.
- Same-name distinct people, and seeded distinct-name same people (known ground truth).
- Overlapping disputes forming multi-identity components.
- Members removed and re-admitted, same-value replacement and `INSERT OR REPLACE`, user deactivation.
- A tenant with no eligible adjudicator.
- Balanced cross-tenant write load, with churn at 1% of records per hour (minimum one write per hour).

**Validation items:**

- **V-1 Relational integrity.**
  - Composite tenant foreign keys reject cross-tenant references without disclosure.
  - Bidirectional deferred birth foreign keys reject orphans and reused births at commit, and roll back cleanly.
  - Exact audit binding rejects any substituted action, entity, actor, role, metadata or generation.
  - `UPDATE`, `DELETE`, `REPLACE` and conflicting `UPSERT` are refused on history.
  - Head projections stay at parity with the authoritative append.

- **V-2 Lifecycle.**
  - Every edge in §1 succeeds with the correct actors.
  - Every unlisted edge is refused, generated as the complement over (head, case state, event).
  - The R ≠ A rule is enforced, and for challenges A must differ from the earlier adjudicator.
  - Withdrawing an admitted dispute keeps its holds.
  - Supersession is refused while any source reference or hold remains.

- **V-3 Authority continuity.**
  - Remove and re-admit; same-value replacement; administrator to manager to administrator (C-1 successor periods); user deactivation and reactivation; promotion to owner.
  - In each case, appointments are permanently invalidated, historical witnesses stay attributable, and replay is denied.
  - Expiry and missed reviews deny at the time of use.
  - Incarnation triggers never reject a valid membership or user write (C-1), checked by fault-injection review of the trigger definitions.

- **V-4 Candidate snapshot reproducibility.**
  - Compare A, B1 and B2 (C-4).
  - Replay to the pinned root after churn.
  - Erased leaves are recorded as explicit gaps that leave cases unresolved.
  - Display filters never reduce the required set; finalisation refuses any unaccounted candidate.
  - Digest checks prove byte integrity only.

- **V-5 Overlapping cases.**
  - Components of two to five identities.
  - Separate resolution leaves unrelated holds in force.
  - An atomic batch either commits for every affected head or rolls back for all.
  - Canonical lock order prevents deadlock between independent writer processes.
  - The coordinator cannot decide or release holds (C-3).
  - A stalled component stays held with a reason recorded; nothing closes on a deadline.

- **V-6 Recovery consistency.**
  - Immediate local withdrawal during a simulated outage of the external store.
  - A crash between intent and commit, and between commit and seal, stays fenced.
  - Restoring a sealed backup taken before an unsealed withdrawal stays fenced until the journal frontier is replayed in order and suppression is verified.
  - A missing journal, a fork, or a stale or higher generation stays fenced.
  - The C-2 re-baseline only withdraws authority and seals a new epoch.

- **V-7 Comparative storage.**
  - Logical and physical bytes for checkpoints, deltas, captured projections, dispositions and indexes, under A, B1 and B2.
  - Growth per decision and per churn event, including the 1,000-decision stress case.
  - Backup and restore time.

- **V-8 Cross-tenant performance.**
  - Cold and warm p50 and p95 lookups, with query plans showing no scan of the whole history.
  - p95 identity write-lock time of at most 50 ms.
  - Added p95 write latency for unrelated tenants of at most 25 ms.
  - Zero unrelated write failures caused by identity work.
  - Busy rate and lock waits.

- **V-9 Snapshot capture under shared-database load.**
  - The success rate and retries of the `data_version`-fenced capture at each scale, under cross-tenant write rates of 0, 1 and 10 writes per second.
  - Starvation must surface as "unresolved", never as a forced decision.

- **V-10 Synthetic identity-review quality.**
  - Only where human trials are separately authorised, on the 200-record pilot fixture.
  - Measures: duplicate recall over all seeded duplicates presented, with unresolved cases counted in the denominator; incorrect-link rate; candidate accounting; false splits; active minutes; staleness and abandonment.
  - Sample size must be stated. Zero incorrect links in *n* links supports an upper 95% bound of about 3/*n* (the "rule of three"), so about 300 committed links are needed to show a rate below 1%.

- **V-11 Mutation coverage.** For each writer in §7 plus C-5, the effect on the roster version, freshness of evidence inputs and authority invalidation must match the inventory. An uncovered writer fails identity review closed.

**Required acceptance evidence:**

- immutable launcher scripts;
- TAP output for both runtimes;
- query plans;
- storage tables;
- latency distributions;
- fault-injection logs;
- an A, B1 and B2 comparison;
- an explicit list of any assumption (C-1 to C-5) that central has not yet confirmed.

Only measured values are reported, and unmeasured targets stay labelled as proposals.

**Pilot and benchmark parameters.** The parameters the central coordinator provisionally accepted are internally consistent:

- 200 records;
- two active cases per tenant and one active assignment per adjudicator;
- 4 hours a week, which is about 17 hours a month;
- 10% starts per 30 days, so 20 starts on a 200-record roster.

At the proposed 45-minute median, 20 starts need about 15 hours a month, which is within budget. 45 minutes over a complete 200-candidate review is about 13.5 seconds per candidate, which is plausible but needs measurement. Safety intake, disputes and withdrawals are exempt from the caps, as they should be. **No result is claimed.**

## F. Deferred dependencies

| Dependency | Scope |
| --- | --- |
| **P1** | Lawful-use and reviewability predicates; identity confirmation for workers without a login; release of reasons and reviewer details; retention of rosters, captures, intake records, links and witnesses; holds; deletion; backup retention; post-erasure suppression |
| **PRG08** | Checkpoint and journal store, custody, keys, operator roles, runbook, epoch and re-baseline approval (C-2) |
| **D1** | Trusted writer coverage, insert guards on all new tables (as with CP082 V3-1) |
| **O4** | Thresholds confirmed by V-7 to V-9 |
| **D2, E19** | Remain open; unaffected |

D1, D2, P1, O4 and E19 remain open. C03 remains open.

## G. Final recommendation

**Proceed to a separately authorised disposable schema-validation stage under the specification in section E.**

- I-1 and I-3 are ready.
- I-4 is ready for local semantics, with its infrastructure deferred.
- I-2, I-5, I-6 and I-7 each need one specific clarification: C-1, C-3, C-4 and C-5 respectively. C-2 also applies to I-4.

None is a material design blocker. Central should confirm the C-1 to C-5 working assumptions, either before the validation stage or as its first recorded decision. No general architecture rewrite is requested.

**Not authorised:** implementation, schema installation, production migration, production data access, deployment, external operations or expenditure.

## Changed-file inventory for this review (from `bbaccda`)

| Status | File |
| --- | --- |
| A | `docs/programme/CLAUDE-PRG05C-C03-WORKER-IDENTITY-ADDENDUM-ACCEPTANCE.md` |
| M | `.claude/project-memory/PROGRESS.md` (progress line through `npm run memory:task`) |
| M | `SHA256SUMS.txt` (`npm run manifest:update`) |
