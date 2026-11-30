# Claude independent review: PRG-05C C03 Slice A acceptance and Slice B design review (Checkpoint 078)

Reviewer: Claude (independent). Implementer: Codex. Date: 30 November 2026 (UTC).

## Summary

**Recommendation: accept C03 Slice A engineering within its bounded scope**, subject to central acceptance. Every mandatory bounded Slice A requirement passed. No defect blocks Slice A. This is not a C03 closure. Slice B (reviewer grants and verification) is not implemented and needs central architecture approval first.

- F6 is proposed. It scopes two historical whole-tree route assertions on C03-bearing trees. Each fails only because of the two approved C03 routes. Its successor is `qa/programme/c03-route-f6-successor.test.mjs`.
- C02 version 7 is unchanged. The shared authentication refactor does not weaken C02.
- The non-blocking findings are listed in sections B to I. Most fall under the open D1 and P1 dependencies.
- Section K lists corrections to the CP077 reviewer-grant proposal. Section L gives corrected draft DDL, checked only in disposable in-memory probes.

| Item | Value |
| --- | --- |
| Implementation branch | `codex/prg05c-c03-licence-workforce-evidence-20261201` |
| Remote head (verified) | `8fa22fcb9b9531d85d4e290eee87066e31a50d38` |
| Exact tested executable | `42f2a75decbac7312ae50a4ed7e7cda85bc1d9eb` |
| CP076 design | `5e991a92ed9e8af582b7d84df8c1f3968489c8ba` |
| Accepted C02 | `e525cb8e4f9f59994247ba6eaf5220aae179f274` |
| CP075 review | `0901169648996c41f702e0b472a9c30bf316ea9f` |
| Review branch | `claude/prg05c-c03-slice-a-acceptance-20261201` (from `8fa22fc`) |

## Requirement classification

| # | Requirement | Classification | Evidence |
| --- | --- | --- | --- |
| 1 | Provenance, inventory and C02 preservation | Accepted | A; F6 successor test |
| 2 | Exact schema, refusal of mutation and cross-tenant references, writer pragmas | Accepted (D1 open) | B; independent test 2 |
| 3 | Subjects and scope binding | Accepted | C; test 3 |
| 4 | Lifecycle limited to not_supplied, declared and submitted | Accepted | D; test 4 |
| 5 | Owner-only authority, no-store, no existence disclosure | Accepted | E; test 5 |
| 6 | Private-field validation without echo | Accepted (heuristic limits recorded) | E; test 6 |
| 7 | Receipts, replay and OS-process contention | Accepted | F; test 7 |
| 8 | Audit association and rollback | Accepted (D1 open) | F; test 8 |
| 9 | Visibility exclusions | Accepted (one owner-only disclosure noted) | G; test 9 |
| 10 | Retention and deletion guards | Accepted for Slice A; P1 remains a release dependency | H; test 10 |
| 11 | Migration, startup fences and restore | Accepted | I; test 11 |
| 12 | F6 disposition | Proposed; needs central approval | J |
| 13 | Slice B reviewer-grant design | Reviewed and corrected; not implemented | K, L |
| 14 | Reviewer independence, conflict and recusal | Design findings given | K |
| 15 | Verification sources and lifecycle design | Design findings given; most categories deferred | K |
| 16 | Final matrix on Node 22.22.0 and 22.23.5 | Accepted (see M) | M |
| — | D1, D2, P1, O4, E19 | Release dependency (open) | O |
| — | C03 closure | Not claimed | — |

## A. Provenance

- The remote head is `8fa22fc`, verified with `git ls-remote`. The tested executable `42f2a75` differs from `8fa22fc` only in the CP077 receipt, `SHA256SUMS.txt`, `CHECKPOINTS.md` and `PROGRESS.md`. No runtime file changes after the tested executable.
- The changes from CP075 (`0901169`) to `42f2a75` are listed in section N. Runtime changes are limited to `src/server.js`, `src/saas-platform.js`, `src/staff-access.js`, `src/automation/catalogue.js`, `src/reliability/monitor.js` and the three new `src/c03-*` files.
- No file under `src/c02-*`, `src/finance` or `saas/` changed. The 145 reviewer, evidence and C02 files compared are byte-identical from `0901169` to `8fa22fc`. Preserved reviewer files (CP072 and CP075 reports, v7 successors and evidence) are unchanged.
- The shared authentication refactor (`authorizeC02Request` split into `authorizeActiveWorkspaceSession` plus C02 feature checks) is semantically equivalent. C02 still checks the active session, entitlement and its workforce-independent feature gates, in the same order. The C02 focus and v7 reviewer tests pass on the executable (section M).
- The F6 successor test verifies these points relative to accepted C02 `e525cb8`:
  - exactly the two C03 route declarations are added, each once, with owner-only middleware;
  - no declaration is removed or changed;
  - the C01 and C02 route sources are byte-identical;
  - the set of changed `src` files is exactly the eight listed above.

## B. Schema

Accepted:

- Five tables: `c03_schema`, `c03_subjects`, `c03_evidence`, `c03_evidence_revisions` and `c03_commands`.
- Two tenant-qualified parent indexes: `c03_worker_tenant` and `c03_audit_tenant`.
- The sequence trigger, the audit-association trigger and no-update and no-delete triggers on four tables.
- A separate version 1 marker. C02 stays at version 7 and verifies unchanged.
- No requirement registry, grant, attachment, object key, storage, provider, allocation, offer, eligibility or verification structure.

With the writer pragmas (`foreign_keys`, `recursive_triggers`) set, the schema refuses all of the following:

- direct UPDATE, DELETE, INSERT OR REPLACE and UPSERT;
- cross-tenant worker, configuration-revision and audit references;
- cross-kind subject aliasing.

`requireC03Writer` refuses a connection without the pragmas.

Non-blocking findings:

- **B-1.** `c03_schema` has no immutability trigger. Any change to the marker (version, a second row or deletion) makes `verifyC03Schema` fail closed at startup. Hardening is recommended; it is not required.
- **B-2 (D1).** A writer that skips the pragmas can REPLACE receipt and identity rows. This is the known D1 external-writer gap. The application writer is protected.

## C. Subject and scope

Accepted:

- **Organisation subjects.** An organisation subject is the tenant itself.
- **Worker subjects.**
  - A worker subject is the exact tenant-qualified worker row (`subject_id = 'worker:' || worker_id`), for active employees and individual contractors.
  - Archived, inactive and foreign workers are refused.
  - External businesses are refused.
  - Cross-kind aliasing is refused by CHECK and FK.
- **C01 binding.**
  - Scope binds the exact latest configuration revision, a declared activity key and an optional location.
  - Each of these is refused: a stale revision; unknown, foreign and removed activities (activity keys are tenant-local, so the foreign case uses a key that exists only in the other tenant); a location without an activity; conflicting input.
  - After a rollback, a reused or changed location, or a changed jurisdiction, stored rows keep their original scope.
  - Unresolved jurisdiction is stored as `unresolved` and never inferred.
- **Corrections and reassessment.** A correction keeps the original scope. A reassessment needs a new evidence identity. A correction against an archived worker identity is still refused.

## D. Lifecycle and verification boundary

Accepted:

- The only statuses are `not_supplied`, `declared` and `submitted`.
- The sequence trigger and adjacency checks give these rules:
  - `not_supplied` carries no metadata;
  - a declared item can be corrected or submitted;
  - a submitted item can only be corrected as submitted;
  - there is no downgrade.
- These values are refused at both the schema and the route: `verified`, `revoked`, `superseded`, `not_applicable`, `manual_official`, `manual_insurer`, provider methods and verification-like fields.
- A declaration or attestation never verifies anything.
- `submitted` means the owner says a statement exists. It implies no upload and has no attachment field.

## E. Owner authority and privacy

Accepted:

- **Who is allowed.** Only an active owner with a current session in an unlocked tenant can read or write.
- **Who is refused.** All of these are refused without private data and without existence disclosure; a foreign evidence identity gives the same generic answer as a missing one:
  - administrators, managers, staff, workers and contractors;
  - the platform operator (the operator login does not yield a business session);
  - suspended, invited and revoked members;
  - expired sessions and locked tenants;
  - foreign owners and a manipulated tenant selector.
- **Responses and routes.**
  - Reads of historical revisions need current authority.
  - Responses carry `Cache-Control: no-store`.
  - No worker-facing route exists.

Private-field validation:

- **Deterministic checks.** The strict zod schemas deterministically refuse:
  - unexpected properties;
  - full identifiers, and masked references that do not match `^\*{4}[A-Z0-9]{2,4}$`;
  - URLs, signed URLs, paths and object keys;
  - unknown condition and reason codes;
  - invalid calendar dates and contradictory ranges.
- **No echo.** Refused values are not echoed in responses or server logs.
- **Heuristic limits (non-blocking):**
  - **E-1.** The issuer field is a free-text name. Its credential and domain checks are heuristic: letters-only identifiers and personal names are accepted.
  - **E-2.** The typographic apostrophe (U+2019) is refused, so a name such as "O’Brien Registry" must use the ASCII apostrophe.
  - **E-3.** Issuer text is not Unicode-normalised, so NFC and NFD forms of the same name are stored as different strings.

## F. Receipts, audit and concurrency

**Receipts.** Accepted:

- **Fingerprint.** Fingerprint v1 binds the version, tenant, actor, subject, action, evidence identity, expected revision and the canonical (zod-parsed) payload. Key case and payload key order canonicalise.
- **Replay.**
  - A duplicate replays the original result, not the latest state. This holds after later revisions, configuration changes and worker archival.
  - These are refused: a conflicting payload under the same key, another actor, and a malformed key.
  - The same key in another tenant is independent.
  - Authority is revalidated before receipt lookup, so a demoted former owner cannot replay.
  - A lost acknowledgement replays.
- **Atomicity.** The subject, evidence, revision, audit and receipt rows commit together.
- **OS-process contention.** In independent OS processes:
  - two adjacent revisions give 200 and 409;
  - a duplicate key gives 200 and 200 with one write;
  - two creates both give 201, as two distinct identities.

**Audit.** Accepted:

- Each revision has exactly one hash-chained owner audit row. The row must match the tenant, id, entity, actor, action `c03.evidence_revised`, module `c03`, role `owner`, a 64-character hash and the JSON revision.
- Metadata holds only `{revision, status, reason_code}`; no private value reaches the audit log.
- Missing, foreign, unrelated and contradictory audit references are refused.
- Failures injected at each of five points (after the audit, subject, evidence, revision and receipt writes) roll everything back. The route maps them to a generic 500 `C03_RETRY`.

Non-blocking finding:

- **F-1 (D1).** The SQL trigger checks only the hash's length and shape. A valid-looking forged hash is accepted by SQL and caught only by chain verification. This is D1, as for C02.

## G. Visibility exclusions

Accepted. C03 evidence and its audit rows are excluded from all of these:

- ordinary JSON and CSV export, and general audit export;
- live activity and team activity;
- the governance overview and automation event aggregates;
- the reliability audit count;
- general search;
- workforce, compliance and job-allocation responses, which are otherwise unchanged.

No C03 table is in the export allowlist. Outside the C03 modules, only `server.js` and `saas-platform.js` read the C03 tables, and only for the retention guards. C03 confers no eligibility.

Non-blocking finding:

- **G-1.** The governance overview filters C03 rows, but the next listed row's `prev_hash` still names a hidden predecessor. The owner, who can already read C03, can therefore infer that a hidden event exists. Nothing private is disclosed.

Test note: the review's first visibility assertion used a bare `c03` substring. That substring also occurs at random inside hexadecimal identifiers and hashes, so the assertion failed intermittently on unrelated rows. It was corrected to a delimited token before the final run. The failure was in the test, not the product.

## H. Retention

Accepted for Slice A:

- **Account deletion.**
  - Deletion start refuses with 409 before any verification request when C03 subjects exist.
  - The completion path rechecks inside its transaction, before session or tenant deletion.
- **Worker erasure.**
  - Erasure refuses with 409 before anonymisation or document deletion when the worker is a C03 subject.
  - The check runs after legal-hold handling.
- **Unreferenced records.** Unreferenced workers and accounts keep their previous behaviour.
- **Referenced rows.** Referenced audit and worker rows cannot be deleted, even by a writer that bypasses the retention trigger (FK).

Only synthetic fixtures were used. No real deletion was executed.

Non-blocking findings:

- **H-1.** While C03 data exists, the scheduled completion path logs and retries on every cycle. This is safe but noisy. P1 must define the operator path.
- **H-2.** In the test environment, starting deletion for an unreferenced tenant returns 503 because no email provider is configured. This is pre-existing behaviour and unchanged.

P1 remains the release dependency. It covers the retention period, erasure of C03 data, legal hold over evidence and historical actor retention.

## I. Migration, startup and restore

Accepted:

- **Installer.**
  - The installer is private, exact and idempotent. It runs in an immediate transaction with `foreign_key_check` and `integrity_check`.
  - Each of these leaves nothing behind: a parent-schema mismatch, drift, a trigger change, an unknown version, two markers, incompatible parents, and failures injected at `before-create`, `created` and `before-verify`.
  - It is never run at startup and backfills nothing.
- **Startup fences.**
  - An empty installed C03 schema starts.
  - Populated C03 refuses startup ("C03 populated data requires approved writer cutover").
  - Populated C02 still refuses startup. This was checked with a valid quote and customer `c02_orders` row created through the routes.
  - Both populated-schema startup fences are preserved.
- **Restore.**
  - A SQLite online backup and a pinned Litestream v0.3.13 restore (SHA-256 `bbd8b9ba…57bb`) keep history and receipts identical.
  - The original replay returns the original result without writes.
  - The restored database is fenced.

No production storage was accessed.

## J. F6 disposition

Observed facts:

- On every C03-bearing tree, two historical whole-tree route assertions fail. Each fails only because of the two approved C03 routes (`POST /api/saas/c03/evidence`, `GET /api/saas/c03/evidence/:id`):
  - the C02 exact-route check (`qa/programme/c02-route-preservation.test.mjs`);
  - the broad O1 route assertion in `qa/programme/prg05c-c01-pack-identity-independent.test.mjs`.
- On their pins (CP075 `0901169`, runtime of accepted C02 `e525cb8`), the C02 exact-route check passes. O1 reproduces only the approved F1 six-route history.
- The CP077 adaptive selection `--test-name-pattern=^(?!O1:)` still selects the O1 title through its parent, so the adaptive group records 1 failure on each runtime. Selecting it out with `--test-skip-pattern='^O1:'` is selection, not acceptance.

**Proposed F6:**

- **Scope.** These two historical whole-tree assertions, on C03-bearing trees only. The assertions stay unmodified and keep running on their pins as historical evidence.
- **Successor on C03-bearing trees.** `qa/programme/c03-route-f6-successor.test.mjs`, which checks, relative to accepted `e525cb8`:
  - exactly two added declarations, each once, with owner-only middleware;
  - no removal or change of any other declaration;
  - byte-identical C01 and C02 route sources;
  - an exact changed-`src` inventory.
- **Approval.** F6 does not broaden F1 to F5. Central approval is required.

## K. Slice B findings (design review; no implementation)

These corrections apply to the CP077 reviewer-grant proposal.

1. **Organisation-subject evidence.** It cannot be internally verified, because review by the subscriber's own staff is self-review. Grants should cover worker subjects only until an external reviewer model is approved.
2. **Owners as reviewers.** An owner must not be a reviewer. This separates authority from review and prevents reciprocal grants between co-owners. Reviewers are active administrators or managers, and never the worker subject's linked user.
3. **Grant extension.** CP077 says a caller "cannot extend their own grant", which implies others may. Corrected: no extension at all. A revision may only shorten or revoke. Revocation is terminal, and `effective_at` is immutable. Longer authority needs a new grant.
4. **Grant references.** Grants should reference `users`, not memberships. Membership rows may be erased, and grant history must survive them (P1).
5. **Overlapping grants.** At most one active, unexpired grant per exact tuple (tenant, reviewer, subject, category, jurisdiction, method).
6. **Decisions.** Each decision binds the exact evidence revision and grant revision, and rechecks at decision time all of the following:
   - the grant's latest revision is active and in scope;
   - the evidence revision is the latest and is `submitted`;
   - jurisdiction is declared, not unresolved;
   - the reviewer is not any revision author, the subject's linked user, the granter, an owner or inactive;
   - there is an explicit conflict declaration.
   A revocation decision needs a prior verification.
7. **Authority before replay.** As in Slice A, authority is checked before receipt lookup. A revoked grant denies future decisions and their replay.
8. **Categories (requirement 15).** Only categories with a public official register can safely reach a verified outcome without storage or a provider: `business_identity`, `licence` and `professional_registration`, each jurisdiction-specific. The following must stay deferred:
   - `work_eligibility`: VEVO needs passport data or an approved provider;
   - insurance: needs insurer confirmation or attachments;
   - training and competency: need documents;
   - `operating_condition`.
   `manual_insurer` and provider methods stay out of Slice B.
9. **Lifecycle (requirement 15).** Use separate immutable decisions, not status edits:
   - **Outcomes:** `verified_in_scope`, `unable_to_verify`, `rejected`, `contradictory`, `not_applicable` and `verification_revoked`.
   - **Supersession:** a new evidence identity.
   - **Challenge:** a challenge triggers re-review by a different eligible reviewer.
   - **Owner limits:** an owner can only downgrade (revoke or challenge) and never override an outcome.
   - **Verification scope:** "verified" means only "matched a named public register entry at a recorded time". It is never eligibility or a licence to operate.
10. **Reviewer independence and recusal (requirement 14).**
    - Each decision records `conflict_declared_none = 1`.
    - A reviewer with any conflict recuses by not deciding, and the case escalates to a separately granted reviewer.
    - There is no owner override and no self-grant: `reviewer_user_id <> granted_by`, enforced in the schema.

## L. Corrected draft DDL

The draft is in `docs/programme/evidence/c78/c03-slice-b-grant-draft.sql`. It is not installed in the application. `qa/programme/c03-slice-b-grant-design-review.test.mjs` exercises it in disposable in-memory SQLite probes over the real `src/c03-schema-v1.sql` and minimal parent tables.

The draft defines:

- `c03_review_grants`:
  - categories limited to the three register-backed categories;
  - method `manual_official` only;
  - no self-grant;
  - FKs to `users`, `c03_subjects` and the audit log.
- `c03_review_grant_revisions`:
  - `active` or `revoked`;
  - canonical UTC timestamps;
  - `expires_at` after `effective_at`, with a lifetime of at most 366 days;
  - bounded reason codes and an adjacency check.
- Insert triggers:
  - the granter is an active owner;
  - the reviewer is an active administrator or manager, and not the subject's linked user;
  - the subject is not an organisation;
  - the audit rows match exactly;
  - revisions may only shorten or revoke, are recorded within 300 s of now, and are never recorded by the reviewer;
  - an overlap trigger allows one active grant per tuple.
- `c03_evidence_reviews` with the decision trigger described in K.6, and immutability triggers on all three tables.

The probes pass four times out of four on Node 22.22.0, and in the final matrix on both runtimes. An earlier intermittent probe failure came from computing two expiry timestamps separately, so the revoke revision appeared to extend the grant by milliseconds. The probe now reuses one value and also checks that a revocation which extends the expiry is refused.

**Open for central decision:** the external-reviewer model for organisation subjects, the jurisdiction-specific register list, P1 actor retention, and how a decision interacts with the C02 fences.

## M. Results and limitations

The final verification ran strictly in sequence from one immutable launcher (`docs/programme/evidence/c78/final.sh`). It used Node 22.22.0 (`/home/claude/node2222`) and Node 22.23.5 (`/opt/node22/bin`) on the exact executable `42f2a75`.

Environment:

- The parent `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` were unset, and `SUPERPRO_SKIP_DOTENV=1` was set.
- The `env -i` builds used npm 10.9.9, the version bundled with that Node. CP077 used npm 11.19.1.
- Fixture trees came from the same environment file. Only synthetic data was used.

**CP077 counted matrix.** Reconciled by TAP identity (`reconcile.json`):

| Runtime | Executions | Pass | Fail | Distinct titles |
| --- | ---: | ---: | ---: | ---: |
| Node 22.22.0 | 240 | 239 | 1 | 234 |
| Node 22.23.5 | 240 | 239 | 1 | 234 |

This reproduces CP077 exactly:

- **Group counts on each runtime:** adaptive 87/86/1, backend 59, finance 53, foundation 15, queue 22, restore 4.
- **The one failure:** the historical broad O1 title, selected through its parent by `^(?!O1:)`. It fails only because of the two C03 routes (section J).
- **Identity across runtimes:** the test identities (file and title) are identical on the two runtimes.
- **Repeated titles:** the six repeated titles come from files that occur in two groups (`onboarding-interview`, `onboarding-proposal`).

| Check (each runtime unless noted) | Result |
| --- | --- |
| Scoped O1 skip (`--test-skip-pattern=^O1:`) | 3/3 |
| Codex focus: `c03-slice-a`, `c02-cp074`, `workspace-activity-context` | 11/11 |
| C02 focus: cp068 operational, foundation, durability | 7/7 |
| Historical C02 route check on the current tree | 0/1; differs only by the two C03 routes (F6) |
| Historical C02 route check on CP075 pin | 1/1 |
| Historical O1 on CP075 pin | 0/1; only the approved F1 six C02 routes |
| Historical O1 on the current tree | 0/1; F1 six routes plus the two C03 routes (F6) |
| Claude `c03-slice-a-independent` | 10/10 |
| Claude `c03-route-f6-successor` | 1/1 |
| Claude `c03-slice-b-grant-design-review` (disposable probes) | 2/2 |
| Claude v7 independent and the three F5 successors (C02 preserved) | 23/23 |
| N5 and O1 browsers | 6 and 6 passed |
| `npm test` plain / `--manifest` (`env -i`) | 73/73, 74/74 |
| `verify:modules`, `check:site`, `smoke:test` | 66 modules 0 problems; pass; pass |
| `verify:manifest` (executable), `security:secrets`, `memory:validate` | 1150 files; 1131 files clean; pass |
| `test:ui`, `test:finance-ui`, `test:onboarding-ui` | 37, 12, 24 (UI and onboarding on both runtimes) |
| Preservation audit `--base 234f56d`, tenant sweep, design catalogue | pass, 1/1, pass |
| `npm audit --omit=dev` | 0 vulnerabilities |
| PRG-05A/B browsers (independent, reacceptance, broader) | 6, 5, 5, 4 passed |

Combined, the Claude independent tests come to 36/36 on each runtime. 14 of their titles overlap the matrix, through the v7 successors.

Limitations:

- **Urdu onboarding finding.** It did not reproduce in this run. It stays intermittent with its root cause unresolved, and is preserved, not closed.
- **Test-file scope.** The Claude C03 tests run from the review tree. Its runtime is byte-identical to `42f2a75`, checked by the F6 successor's changed-file inventory and by `git diff 42f2a75 8fa22fc`.
- **Not tested.**
  - Concurrency was tested with local OS processes only, not multi-host.
  - Litestream was tested only against the pinned local binary and a file replica.
  - No production data, storage or providers were used.
- **Heuristic validation.** The issuer checks are heuristic (E-1 to E-3).
- **Slice B DDL.** The Slice B DDL is a probed draft, not a reviewed migration.

## N. Changed-file inventory

Implementation, CP075 `0901169` to the tested executable `42f2a75`:

| Status | File |
| --- | --- |
| M | `.claude/project-memory/CHECKPOINTS.md` |
| M | `.claude/project-memory/PROGRESS.md` |
| M | `SHA256SUMS.txt` |
| A | `docs/programme/PRG05C-C03-CHECKPOINT-076.md` |
| A | `docs/programme/PRG05C-C03-CHECKPOINT-077.md` |
| A | `qa/programme/c03-slice-a.test.mjs` |
| M | `src/automation/catalogue.js` |
| A | `src/c03-evidence.js` |
| A | `src/c03-schema-v1.sql` |
| A | `src/c03-schema.js` |
| M | `src/reliability/monitor.js` |
| M | `src/saas-platform.js` |
| M | `src/server.js` |
| M | `src/staff-access.js` |

From `42f2a75` to `8fa22fc`, only documentation and memory changed: the CP077 receipt, `SHA256SUMS.txt`, `CHECKPOINTS.md` and `PROGRESS.md`.

This review (from `8fa22fc`) adds review and test files only, with no runtime change:

- `docs/programme/CLAUDE-PRG05C-C03-SLICE-A-ACCEPTANCE.md`
- `qa/programme/c03-slice-a-independent.test.mjs`
- `qa/programme/c03-route-f6-successor.test.mjs`
- `qa/programme/c03-slice-b-grant-design-review.test.mjs`
- `docs/programme/evidence/c78/` (draft DDL, launcher, logs, reconciliation)
- memory and manifest updates

## O. Blockers and dependencies

- **Slice A blockers:** none.
- **Release dependencies (open):**
  - D1: external writer authentication and fencing (B-2, F-1);
  - D2: purchase tax and inventory valuation;
  - P1: retention, deletion, legal holds and actor retention (H-1);
  - O4: scalability;
  - E19: legacy stock idempotency.
- **Preserved follow-ups:** E5, E17, E18, the initial-registration timezone follow-ups, the unsupported financial-operation exclusions, and the intermittent Urdu desktop onboarding browser finding (root cause unresolved).
- **Both populated-schema startup fences remain active.**
- **Needs central approval:** acceptance of Slice A, F6, and the Slice B architecture (section K) before any Slice B implementation.
- **Not authorised:** runtime correction, C04 to C11, a main merge, production migration, deployment, activation, live providers, payment, deletion, external communication or expenditure.
