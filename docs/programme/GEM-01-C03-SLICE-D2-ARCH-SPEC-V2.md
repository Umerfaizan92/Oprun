GEM-01 Corrected Consolidated Architecture Specification: C03 Slice D2 Durable Requirement Registry
| Specification Metadata | Value |
|---|---|
| Document ID | GEM-01-C03-SLICE-D2-ARCH-SPEC-V2 |
| Accepted Source Baseline | eb1b7b5025c1ccdc99748b8befecb30ea4c741dc (OPRUN-GEM01-TECHNICAL-REVIEW-PACKAGE.txt, 12 files verified) |
| Protocol | Accelerated Development Protocol V2.1 (Documentation & Specification Only) |
| Primary Target | C03 Slice D2 (Durable Platform Requirement Registry — distinct from programme dependency D2 purchase tax and valuation) |
| Operational Status | Specification only; no application code modified; production activation and deployment prohibited |
A. Corrected Baseline Inventory
All completed engineering and accepted baselines are preserved intact without replacement schemas, reopened closures, or repeated research:
| Component / Slice | Accepted Baseline & Status | Preserved Artefacts & Verified Guarantees |
|---|---|---|
| C01 Workspace & Activity Context | Preserved (e525cb8 / eb1b7b5) | src/workspace-configuration.js, src/workspace-activity-context.js, src/workspace-configuration-schema.js. Immutable approved configuration revisions (workspace_configuration_revisions), tenant-local activity_key and location_key, explicit unresolved jurisdiction state, and isCountryCode validation. |
| C02 Commerce & Schema v7 | Accepted & Closed (0901169) | Schema v7, B4 prevention/recovery, active populated-schema startup fence (src/server.js:535, src/c02-schema.js:307–315), and shared authorizeActiveWorkspaceSession authentication. |
| C03 Slice A (Owner Evidence Metadata) | Accepted (42f2a75 / CP078) | src/c03-evidence.js, src/c03-schema.js, src/c03-schema-v1.sql. Owner-only command (POST /api/saas/c03/evidence), single-record read (GET /api/saas/c03/evidence/:id), Cache-Control: no-store, idempotency receipts (c03_commands), hash-chained audit (c03.evidence_revised), lifecycle restricted to not_supplied, declared, submitted, and populated-schema startup fence. |
| C03 Slice B & v3 Hardening | Accepted (e170d39 / CP082) | src/c03-review.js, src/c03-schema-v2.sql, src/c03-schema-v3.sql (10 tables, 2 views, 32 triggers, 2 indexes). Private createC03ReviewService(db, authorize), permanent authority invalidation (c03_grant_authority_events), tenant-wide subject conflict projection (c03_review_conflicts), and C01 scopeStatus continuity (current_scope, historical_or_changed, removed_scope, unresolved_applicability). |
| C03 Slice C1 (Owner Evidence Register) | Accepted & Closed (b90bedd / CP107) | Implemented and independently accepted at CP107. Preserved without reimplementation: existing accepted C1 route, signed cursor, minimal response projection, localisation, authority-loss protection, and pagination recovery. |
| Worker Identity Bounded Engineering | Accepted & Closed (Disabled) (dc72d66 / CP102) | Implemented and independently accepted through CP102 (src/worker-identity*, A1–A3, A4 service enforcement, A4-SQL-01..03 guards). Preserved intact without replacement schemas. Bounded to 200 workers; gated from activation by open blocker ACT-LT. |
| C03 Slice D1 (Synthetic Registry) | Accepted & Closed (eb1b7b5 / CP109) | src/c03-requirement-registry.js, src/c03-requirement-registry.sql (c03_registry_revisions STRICT table, user_version=1). Isolated in-memory SQLite fixture ledger with two-person separation (author vs publication_review), SHA-256 snapshot digests, and append-only triggers. |
| Historical Test Dispositions | Preserved (F1–F7) | F1–F5 (C02 routes/v7 successors), F6 (qa/programme/c03-route-f6-successor.test.mjs on CP078 pin), F7 (qa/programme/c03-v3-hardening-independent.test.mjs test 8 static inventory successor), plus C1 route successor. Verified at 73/73 plain and 74/74 manifest on Node 22.22.0 and 22.23.5. |
| PRG06 Research Archive | Verified (f37f3555 / 897106ea) | OPRUN-PRG06-FINAL-RESEARCH.zip (SHA-256 6631bc35…ed46edfc, 19 entries) and CP046–CP052 preserved as planning provenance only; zero rules seeded. |
Corrected ACT-LT Evidence Record
 * Strict Durable Qualification (3/4): In the pre-declared four-run CP102 durable gate (200 workers, 10/s material race, 50 ms busy timeout, ext4 /tmp), 3 of 4 runs passed. The single failed gate run (race10 on Node 22.22.0) recorded a maximum identity lock hold of approximately 73.28 ms (closeRoster 73.3 ms, stage 70.5 ms) with 2 attributable racer failures (UPDATE workers SET status failing with database is locked).
 * Historical Diagnostic Evidence (Separate from Gate): In the separate 12-run diagnostic series comparing CP101 against the CP100-accepted runtime, the CP100-accepted runtime (22.23.5) exhibited 2 calls exceeding 50 ms at approximately 68.9 ms and 100.2 ms with 2 attributable racer failures, confirming an intermittent property of the already-accepted publisher rather than a CP101 SQL regression.
 * Disposition: ACT-LT remains an open mandatory activation blocker under PRG08 and O4. Accepted disabled worker identity engineering is not reopened.
B. Final Architecture Decisions (C03 Slice D2)
| Decision ID | Domain | Architectural Rule |
|---|---|---|
| SD2-01 | Namespace & Isolation | C03 Slice D2 is an isolated durable SQLite ledger (c03-requirement-registry-d2) held strictly separate from tenant databases and application startup. It exposes no subscriber routes, automatic migrations, or operational eligibility effects. |
| SD2-02 | Platform Operator Roles | Defines three mutually exclusive platform capabilities held outside tenant memberships: registry_author, registry_reviewer, and registry_custodian. Tenant owners, managers, and subscriber sessions are rejected prior to transaction start. |
| SD2-03 | Candidate-Specific & Original-Author Separation | Publication requires a registry_reviewer who is distinct from the immediate draft actor, distinct from the original stream author (revision 1), and distinct from every prior contributor who authored or amended any draft revision in that requirement_id lineage. |
| SD2-04 | Reviewer Competence & Attestation | Every published, withdrawn, or abandoned transition requires a structured reviewer attestation code, conflict-free declaration (conflict_declared_none = 1), and an active competence/accreditation witness reference valid at decision time. |
| SD2-05 | Source Integrity vs. Legal Validity | A SHA-256 snapshot digest proves byte-level integrity of the captured source snapshot only. Legal validity, statutory commencement, and regulatory authority require separate authoritative source admission metadata (review_evidence_ref, specialist_signoff_ref, jurisdiction_scope_verified = 1). Synthetic fixtures use kind = 'synthetic' and cannot be promoted to official rules. |
| SD2-06 | Content-Addressed Source Custody | Official source snapshots are stored in content-addressed, immutable custody storage governed by PRG08 custody receipts (custody_receipt_id, snapshot_sha256). Readers re-verify the snapshot digest against the pinned receipt; missing or mismatched custody objects fail closed. |
| SD2-07 | Append-Only Lifecycle & Non-Mutation of Drafts | Existing rows in c03_registry_revisions are strictly immutable (UPDATE, DELETE, REPLACE, and UPSERT prohibited). Drafts are never mutated in place to mark them abandoned; abandonment is recorded strictly via an append-only abandoned lifecycle event referencing the superseded/abandoned draft revision. |
| SD2-08 | Emergency Withdrawal & Queued Drafts | Emergency withdrawal operates on the stream's latest published revision regardless of whether an unreviewed draft sits at the stream head. When a queued draft sits above the target published revision, withdrawal executes atomically in one immediate transaction that appends both an abandoned event for the queued draft (reason_code = 'abandoned_by_withdrawal') and a withdrawn event for the active published revision. |
| SD2-09 | Explicit Republication & Replacement | A withdrawn revision can never be directly re-published or un-withdrawn. Restoring coverage after withdrawal requires authoring a fresh draft revision (predecessor = latest_revision) that explicitly declares replaces_withdrawn_revision, followed by independent two-person review and publication. |
| SD2-10 | Jurisdiction & Regulator Extensibility | ISO-3166-1 country codes and subdivision codes are baseline geographic filters, not complete regulatory jurisdiction definitions. The specification models an extensible structured scope (country_code, subdivision_code, local_authority_code, regulator_code, instrument_scope_code) without inventing or seeding regulatory rules. |
| SD2-11 | Non-Universal Temporal Semantics | Registry specifications avoid imposing a single hardcoded inclusive-date or whole-service-window rule across all requirements. Instead, each requirement declares an explicit temporal_mode (calendar_date_range, utc_timestamp_window, instrument_commencement_rule, or unresolved_temporal) alongside optional effective_on, expires_on, and transitional_rule_code, leaving domain-specific evaluation to future centrally approved adapters. |
| SD2-12 | Deterministic Applicability Boundary | Requirements with applicability = 'unresolved' or temporal_mode = 'unresolved_temporal' can exist as drafts for tracking but are strictly barred from publication. Unresolved applicability never produces an operative eligibility outcome. |
C. C03 Slice D2 Implementation Contract
1. Boundary Separation (A–F)
Implementation strictly separates six boundaries so that Boundary A never implicitly unlocks or exposes Boundaries B–F:
| Boundary | Scope | Isolation & Activation Gate |
|---|---|---|
| A. Durable Registry Engineering (In-Scope) | Isolated SQLite persistence (src/c03-requirement-registry-d2.sql) and service module (src/c03-requirement-registry-d2.js) exercised via synthetic fixtures (fixture-* namespace, [https://registry.example.test/](https://registry.example.test/)... locators, zero real rules). | Proceeds first as a private, unimported library with no routes, startup installers, or production DB handles. |
| B. Real Operator Authentication & Writer Authority | Binding platform operator sessions, hardware/MFA assurance, and trusted SQLite writer fencing. | Blocked on D1; mocked only via trusted synthetic authorize callback in Boundary A. |
| C. Official Source Custody & Specialist Approval | Real regulator/statutory snapshot ingestion, PRG08 object-store custody receipts, and legal/specialist sign-off workflows. | Blocked on PRG08 and legal governance; Boundary A enforces schema shapes with synthetic custody receipts only. |
| D. External Recovery Journal & Restore Qualification | Off-database append-only platform audit journal, external epoch/generation checkpoints, and restore floor enforcement. | Blocked on PRG08 and O4; Boundary A defines the checkpoint-verification hook interface (verifyRestoreFloor) without live infrastructure. |
| E. Tenant-Facing Read-Only Applicability | Pure read-only projection mapping published registry snapshots against pinned C01 workspace configuration revisions. | Deferred to Slice E; Boundary A exposes no tenant-facing read endpoints or adapter. |
| F. Operational Workforce Eligibility | Live job-offer, scheduling, or dispatch gating based on requirement evaluation. | Deferred beyond Slice E/F; requires separate regulatory and central authorisation. |
2. Service Factory & Method Contract (src/c03-requirement-registry-d2.js)
export function createDurableRequirementRegistry(options)

 * options Contract (Strict):
   * db: Caller-supplied better-sqlite3 connection (must pass requireRegistryWriter(db) verifying foreign_keys = ON, recursive_triggers = ON, and exact schema manifest/version). Does not auto-create production paths or open network sockets.
   * authorize: Required function (context, action) => { actor, capability, competenceRef, sessionEpoch } validated via strict Zod schema.
   * verifyCustody: Optional pure verifier (custodyReceiptId, snapshotSha256) => boolean (defaults to fail-closed for source.kind === 'official' unless explicitly supplied by an authorised harness).
   * verifyRestoreFloor: Optional pure verifier (streamId, latestRevision) => boolean (defaults to fail-closed if a restore-fenced marker is present on the DB).
 * Frozen Exported API:
   * draft(context, requirementId, expectedRevision, input) — Requires capability: 'registry_author'. Appends event = 'draft'.
   * abandonDraft(context, requirementId, expectedRevision, reasonCode) — Requires capability: 'registry_author' (original/contributing author) or 'registry_reviewer'. Appends event = 'abandoned' when head is draft.
   * publish(context, requirementId, expectedRevision, attestation) — Requires capability: 'registry_reviewer'. Appends event = 'published' when head is draft and all separation, source, temporal, and applicability guards pass.
   * withdraw(context, requirementId, expectedPublishedRevision, attestation) — Requires capability: 'registry_reviewer'. Operates on latest_published_revision regardless of queued drafts; if a draft sits at head, atomically appends abandoned (abandoned_by_withdrawal) at head + 1 and withdrawn at head + 2; otherwise appends withdrawn at head + 1.
   * history(context, requirementId) — Requires any valid platform registry capability (registry_author, registry_reviewer, or registry_custodian). Returns deep-cloned immutable revision stream ordered by revision ASC.
   * currentProjection(context, query) — Read-only projection returning derived stream state (latestRevision, activePublishedRevision, pendingDraftRevision, lifecycleState, withdrawnRevision) for read-only inspection without mutating state.
   * close() — Closes the connection if owned by fixture; otherwise detaches prepared statements cleanly.
D. Lifecycle and State-Transition Rules
Every revision in a requirement_id stream is an immutable append-only event (draft, abandoned, published, withdrawn). Derived stream state is computed strictly from the event sequence:
| Current Stream State | Triggering Event | Required Preconditions | Resulting Stream State & Linkage |
|---|---|---|---|
| Empty (revision = 0) | draft | expectedRevision === 0; capability === 'registry_author'; valid specification; replaces_withdrawn_revision IS NULL. | Draft Pending (rev 1, predecessor = NULL, supersedes = NULL). |
| Draft Pending (head.event = 'draft') | draft (amendment) | expectedRevision === head.revision; capability === 'registry_author'; preserves stream replaces_withdrawn_revision rules. | Draft Pending (rev N+1, predecessor = N, supersedes = NULL). |
| Draft Pending (head.event = 'draft') | abandoned | expectedRevision === head.revision; capability IN ('registry_author', 'registry_reviewer'); valid reasonCode. | Reverts to prior committed state (Empty, Published Active, or Withdrawn Terminal) at rev N+1 (predecessor = N, target_revision = N). |
| Draft Pending (head.event = 'draft') | published | expectedRevision === head.revision; capability === 'registry_reviewer'; actor not in any prior draft revision of this stream; applicability === 'specified'; temporal_mode !== 'unresolved_temporal'; valid attestation; if source.kind === 'official', custody & specialist sign-off verified. | Published Active (rev N+1, predecessor = N, supersedes = prior_active_published_revision OR NULL). |
| Published Active (head.event = 'published') | draft (superseding) | expectedRevision === head.revision; capability === 'registry_author'. | Published Active + Queued Draft (rev N+1, predecessor = N, supersedes = NULL). Prior publication remains active until new draft publishes or is withdrawn. |
| Published Active (head.event = 'published') | withdrawn | expectedPublishedRevision === head.revision; capability === 'registry_reviewer'; actor !== head.actor (cannot withdraw own publication); valid attestation. | Withdrawn Terminal (rev N+1, predecessor = N, target_revision = N). |
| Published Active + Queued Draft (head.event = 'draft', prior published exists) | withdrawn | expectedPublishedRevision === latest_published.revision; capability === 'registry_reviewer'; actor !== latest_published.actor; valid attestation. | Withdrawn Terminal via two atomic appends in one transaction: rev N+1 (event = 'abandoned', target_revision = N, reason_code = 'abandoned_by_withdrawal') followed by rev N+2 (event = 'withdrawn', target_revision = latest_published.revision). |
| Withdrawn Terminal (latest terminal event = 'withdrawn') | draft (republication) | expectedRevision === head.revision; capability === 'registry_author'; specification explicitly sets replacesWithdrawnRevision = latest_withdrawn.revision. | Draft Pending (Post-Withdrawal) (rev N+1, predecessor = N). Prior withdrawn revision remains terminal; active coverage resumes only upon independent publication of the new draft. |
| Any State | published / withdrawn directly on withdrawn or abandoned without valid predecessor | Always refused by both service and SQL trigger. | Refused (ABORT / Error); zero rows written. |
E. Schema and Service Invariants
1. Standalone SQLite Schema (src/c03-requirement-registry-d2.sql)
-- C03 Slice D2 Durable Requirement Registry Schema v2
-- Standalone platform ledger. Never installed into subscriber/tenant application databases.
CREATE TABLE c03_registry_revisions (
  requirement_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision > 0),
  predecessor INTEGER,
  event TEXT NOT NULL CHECK(event IN ('draft', 'abandoned', 'published', 'withdrawn')),
  actor TEXT NOT NULL,
  actor_capability TEXT NOT NULL CHECK(actor_capability IN ('registry_author', 'registry_reviewer', 'registry_custodian')),
  recorded_at TEXT NOT NULL,
  target_revision INTEGER,
  supersedes INTEGER,
  replaces_withdrawn INTEGER,
  source_kind TEXT NOT NULL CHECK(source_kind IN ('synthetic', 'official')),
  snapshot_sha256 TEXT NOT NULL CHECK(length(snapshot_sha256) = 64),
  custody_receipt_id TEXT,
  attestation_code TEXT,
  reason_code TEXT,
  specification TEXT NOT NULL CHECK(json_valid(specification) AND json_type(specification) = 'object'),
  PRIMARY KEY(requirement_id, revision),
  FOREIGN KEY(requirement_id, predecessor) REFERENCES c03_registry_revisions(requirement_id, revision),
  FOREIGN KEY(requirement_id, target_revision) REFERENCES c03_registry_revisions(requirement_id, revision),
  FOREIGN KEY(requirement_id, supersedes) REFERENCES c03_registry_revisions(requirement_id, revision),
  FOREIGN KEY(requirement_id, replaces_withdrawn) REFERENCES c03_registry_revisions(requirement_id, revision),
  CHECK((revision = 1 AND predecessor IS NULL) OR (revision > 1 AND predecessor = revision - 1)),
  CHECK(event = 'published' OR supersedes IS NULL),
  CHECK(supersedes IS NULL OR supersedes < predecessor),
  CHECK(event <> 'abandoned' OR (target_revision = predecessor AND reason_code IS NOT NULL)),
  CHECK(event <> 'withdrawn' OR (target_revision IS NOT NULL AND target_revision <= predecessor AND attestation_code IS NOT NULL)),
  CHECK(event <> 'published' OR (target_revision = predecessor AND attestation_code IS NOT NULL)),
  CHECK(source_kind <> 'official' OR custody_receipt_id IS NOT NULL)
) STRICT;

CREATE INDEX c03_registry_event_lookup
  ON c03_registry_revisions(requirement_id, event, revision);

CREATE TRIGGER c03_registry_d2_append BEFORE INSERT ON c03_registry_revisions
WHEN
  -- 1. Strict contiguous revision sequence
  NEW.revision <> 1 + coalesce((SELECT max(revision) FROM c03_registry_revisions WHERE requirement_id = NEW.requirement_id), 0)
  -- 2. Draft rules: predecessor cannot be an open draft unless amending; post-withdrawal draft must cite withdrawn revision
  OR (NEW.event = 'draft' AND NEW.replaces_withdrawn IS NOT NULL AND NOT EXISTS (
    SELECT 1 FROM c03_registry_revisions w
    WHERE w.requirement_id = NEW.requirement_id AND w.revision = NEW.replaces_withdrawn AND w.event = 'withdrawn'
  ))
  -- 3. Abandon rules: target must be immediately preceding draft with identical specification
  OR (NEW.event = 'abandoned' AND NOT EXISTS (
    SELECT 1 FROM c03_registry_revisions d
    WHERE d.requirement_id = NEW.requirement_id AND d.revision = NEW.predecessor
      AND d.event = 'draft' AND d.specification = NEW.specification
  ))
  -- 4. Publish rules: predecessor must be draft; reviewer cannot be any prior draft author in stream; specification unchanged; applicability specified
  OR (NEW.event = 'published' AND (
    NOT EXISTS (
      SELECT 1 FROM c03_registry_revisions d
      WHERE d.requirement_id = NEW.requirement_id AND d.revision = NEW.predecessor
        AND d.event = 'draft' AND d.specification = NEW.specification
    )
    OR EXISTS (
      SELECT 1 FROM c03_registry_revisions prior_d
      WHERE prior_d.requirement_id = NEW.requirement_id AND prior_d.event = 'draft' AND prior_d.actor = NEW.actor
    )
    OR json_extract(NEW.specification, '$.applicability') <> 'specified'
    OR json_extract(NEW.specification, '$.temporalMode') = 'unresolved_temporal'
    OR NEW.supersedes IS NOT (
      SELECT max(p.revision) FROM c03_registry_revisions p
      WHERE p.requirement_id = NEW.requirement_id AND p.event = 'published'
        AND NOT EXISTS (
          SELECT 1 FROM c03_registry_revisions w
          WHERE w.requirement_id = NEW.requirement_id AND w.event = 'withdrawn' AND w.target_revision = p.revision
        )
    )
  ))
  -- 5. Withdraw rules: target must be latest un-withdrawn publication; actor cannot be that publication's actor; specification matches target
  OR (NEW.event = 'withdrawn' AND (
    NEW.target_revision IS NOT (
      SELECT max(p.revision) FROM c03_registry_revisions p
      WHERE p.requirement_id = NEW.requirement_id AND p.event = 'published'
        AND NOT EXISTS (
          SELECT 1 FROM c03_registry_revisions w
          WHERE w.requirement_id = NEW.requirement_id AND w.event = 'withdrawn' AND w.target_revision = p.revision
        )
    )
    OR NOT EXISTS (
      SELECT 1 FROM c03_registry_revisions pub
      WHERE pub.requirement_id = NEW.requirement_id AND pub.revision = NEW.target_revision
        AND pub.event = 'published' AND pub.actor <> NEW.actor AND pub.specification = NEW.specification
    )
  ))
BEGIN
  SELECT raise(ABORT, 'invalid c03 slice d2 requirement revision');
END;

CREATE TRIGGER c03_registry_d2_no_update BEFORE UPDATE ON c03_registry_revisions
BEGIN
  SELECT raise(ABORT, 'immutable c03 slice d2 requirement revision');
END;

CREATE TRIGGER c03_registry_d2_no_delete BEFORE DELETE ON c03_registry_revisions
BEGIN
  SELECT raise(ABORT, 'immutable c03 slice d2 requirement revision');
END;

PRAGMA user_version = 2;

2. Service-Level Invariants
 * Transaction & Pragma Invariant: Every write executes inside db.transaction(...).immediate on a connection verified to have foreign_keys = ON, recursive_triggers = ON, and user_version = 2.
 * Authority Re-Resolution: authorize(context, action) is invoked once inside the immediate transaction before any read or write. Throwing or malformed grants abort with zero writes.
 * Extensible Jurisdiction & Temporal Schema (Zod):
   * jurisdiction: { country: isCountryCode, subdivision: /^[A-Z0-9]{1,8}$/ | null, localAuthorityCode: activityKey | null, regulatorCode: activityKey | null, instrumentScopeCode: activityKey | null, geographicScope: 'national' | 'subdivision' | 'local_authority' | 'regulator_specific' | 'unresolved' }.
   * temporalMode: 'calendar_date_range' | 'utc_timestamp_window' | 'instrument_commencement_rule' | 'unresolved_temporal', with optional effectiveOn, expiresOn, and transitionalRuleCode. No universal inclusive-date or whole-service-window assumption is hardcoded into the schema.
 * Restore Fence Invariant: If a restore-fenced state is active or verifyRestoreFloor returns false, all mutations and current projections fail closed until reconciled against the external recovery checkpoint floor.
F. Authority and Privacy Boundaries
 * Zero Subscriber Authority or Data: Subscriber owners, administrators, managers, and workers cannot hold platform registry capabilities. Tenant IDs, worker IDs, customer IDs, evidence IDs, emails, attachments, and provider tokens are strictly rejected by strict Zod schemas.
 * Distinction Between Integrity and Legal Authority: Retaining a valid snapshot_sha256 proves only that the stored snapshot matches the bytes recorded at retrievedOn. It never certifies statutory applicability, current legal force, or regulator endorsement.
 * Retention & Privacy Markers (P1 Dependency): Every specification carries privacy: 'no_subscriber_data' and a structured retentionPolicy marker (p1_pending in Boundary A synthetic fixtures; replaced by P1-approved platform_rule_permanent / superseded_archive classes prior to production custody).
 * No Implicit Eligibility or Operational Side Effects: Slice D2 has zero foreign keys or runtime imports connecting to workers, c03_evidence, c03_review_grants, job offers, or scheduling tables. Unresolved applicability (applicability = 'unresolved') is unpublishable and can never evaluate to eligible.
G. Negative Acceptance Tests (Mandatory Suite)
Every negative test below must fail closed with zero rows inserted and zero audit/state side effects:
| Test ID | Negative Scenario | Expected Outcome |
|---|---|---|
| ND2-01 | Subscriber owner, tenant admin, or payload containing tenantId / workerId / evidenceId attempts any registry call. | Refused (registry authority denied / schema rejection); 0 rows written. |
| ND2-02 | registry_author attempts publish or withdraw; registry_reviewer attempts draft; registry_custodian attempts draft, publish, or withdraw. | Refused (registry authority denied); 0 rows written. |
| ND2-03 | Reviewer publishes a draft where that reviewer authored revision 1 (original_author) or an intermediate draft revision (contributor), even though another author wrote the final draft revision. | Refused by both service and c03_registry_d2_append SQL trigger; 0 rows written. |
| ND2-04 | Publisher attempts to withdraw their own published revision. | Refused by both service and SQL trigger; 0 rows written. |
| ND2-05 | Reviewer attempts publish or withdraw without a valid attestation_code or with a revoked/expired competence witness. | Refused; 0 rows written. |
| ND2-06 | Author attempts to publish a requirement with applicability = 'unresolved' or temporalMode = 'unresolved_temporal'. | Refused by both service and SQL trigger; 0 rows written. |
| ND2-07 | Direct SQL UPDATE, DELETE, INSERT OR REPLACE, or UPSERT attempted on c03_registry_revisions (including attempting to mutate a draft's status to abandoned). | Refused by SQL immutability/append triggers (ABORT); existing rows byte-identical. |
| ND2-08 | Emergency withdraw called with a stale expectedPublishedRevision or against a stream with no active published revision (e.g., draft-only or already-withdrawn stream). | Refused; 0 rows written; queued draft state unchanged. |
| ND2-09 | Author attempts to publish a new draft after a withdrawn event without declaring replacesWithdrawnRevision, or attempts to directly publish a withdrawn revision. | Refused by both service and SQL trigger; 0 rows written. |
| ND2-10 | Official source (source.kind = 'official') drafted or published without custody_receipt_id, with a mismatched snapshot_sha256, or with a synthetic registry.example.test URL. | Refused; 0 rows written. |
| ND2-11 | Restore-fenced registry connection attempts draft, publish, withdraw, or currentProjection when verifyRestoreFloor fails. | Refused (registry restore fenced); 0 rows written. |
| ND2-12 | Caller passes an application database path or handle expecting auto-migration or table creation inside server.js startup. | Refused (requireRegistryWriter fails closed; no startup installer or route exists). |
H. Deferred Dependencies & Preserved C03 Roadmap
1. Preserved C03 Roadmap
 * C03 Slice A (Owner Evidence Metadata): Closed & accepted (CP078).
 * C03 Slice B & v3 Hardening (Internal Review Foundation): Closed & accepted (CP082).
 * C03 Slice C1 (Owner Evidence Register): Closed & accepted (CP107).
 * Worker Identity Bounded Engineering: Closed & accepted while disabled (CP102); gated by ACT-LT.
 * C03 Slice D1 (Synthetic Registry): Closed & accepted (CP109).
 * C03 Slice D2 (Durable Platform Requirement Registry): Pending (next bounded engineering increment under Boundary A).
 * Reviewer-Facing Functionality: Pending (requires source applicability and central authorisation).
 * C03 Slice E (Shadow Eligibility Assessment): Pending (read-only evaluation; zero operational effect).
 * C03 Slice F (Attachments & External Providers): Pending (blocked on P1, D1, PRG08, and provider contracts).
 * Operational Workforce Eligibility: Separately gated (requires completed Slice E shadow trials, regulatory sign-off, and explicit central activation approval).
2. Retained Programme Dependencies
 * D1: Production operator/tenant authentication, absolute session age, and trusted SQLite writer fencing.
 * D2 (Programme Dependency — Purchase Tax & Valuation): Separate finance/tax gate; distinct from C03 Slice D2.
 * P1: Privacy, lawful retention schedules, erasure/de-identification, legal holds, and P1-C03-EXPORT.
 * PRG08: Recovery checkpoints, external intent/seal handoff, content-addressed snapshot custody, and durability qualification.
 * O4: Real-media concurrency and scale qualification (100 / 1,000 / 10,000 workers).
 * ACT-LT: Intermittent identity transaction lock-hold tail (73.28 ms in CP101 strict race; 68.9 ms / 100.2 ms in CP100 historical diagnostic; 3/4 strict durable gate) blocking Worker Identity activation.
 * E19, V-10, V-11, V3-1, V3-2, H-1, L-1: All preserved open on the programme register.
I. Exact Recommended Engineering Scope (Next Bounded Increment)
Upon central acceptance of this specification, authorise only Boundary A of C03 Slice D2 as a single bounded engineering increment:
 * New Files Only:
   * src/c03-requirement-registry-d2.sql (standalone schema user_version = 2 per Section E.1).
   * src/c03-requirement-registry-d2.js (isolated service factory createDurableRequirementRegistry per Section C.2).
   * Focused unit and negative acceptance tests under docs/programme/evidence/ (or qa/programme/ per repository convention) covering all lifecycle transitions (Section D) and negative assertions ND2-01 through ND2-12 (Section G).
 * Verification Strategy (Accelerated Development Protocol V2.1):
   * Routine Engineering: Run focused Slice D2 tests and static isolation checks on the primary Node runtime (Node 22.22.0).
   * Milestone / Integration Gate: Run compatibility checks across existing C03 regressions and verify that F1–F7 historical assertions and SHA256SUMS.txt remain valid.
   * Release / Acceptance Boundary: Full dual-runtime verification (Node 22.22.0 and Node 22.23.5) and independent security acceptance are reserved for formal checkpoint closure rather than repeated on minor intermediate edits.
J. Explicit Exclusions
The following are explicitly excluded and prohibited in this specification and in the authorised Boundary A increment:
 * No Reimplementation of Accepted Slices: Zero changes to src/c03-evidence.js, src/c03-review.js, src/c03-schema*, src/c03-requirement-registry.js (Slice D1), src/worker-identity*, or accepted Slice C1 routes and UI.
 * No Real Regulatory Rules or Seed Data: Zero statutory, licensing, or policy rules seeded into SQL or JS; synthetic fixtures (fixture-*, registry.example.test) only.
 * No Production Wiring: Zero imports in src/server.js, zero HTTP routes, zero startup installers, zero automatic migrations, and zero environment flags enabling production registry writes.
 * No Subscriber Data or Cross-Tenant Links: Zero access to organisations, memberships, workers, c03_subjects, or c03_evidence.
 * No External Calls or Deployment: Zero network calls, live provider integrations, production credentials, main-branch merges, deployments, or production activations.
End of GEM-01 Corrected Consolidated Architecture Specification. Stopped for central acceptance.
