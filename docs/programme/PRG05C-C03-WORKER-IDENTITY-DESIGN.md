# PRG-05C C03 worker identity continuity design

**CP083A · Design for central review.** This review uses accepted CP082 `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3`. The proposed schema has no installer or runtime caller.

Use an opaque identity scoped to the tenant and retain separate worker records for each employment or contractor relationship. When independently reviewed continuity is established, authorised staff may read relevant historical compliance evidence in its original record and assess whether it applies to the new engagement. A link grants neither access to restricted sources nor automatic reuse of an expired, disputed or role-specific approval.

## A. Existing lifecycle and mutation paths

| Surface | Existing behaviour and continuity gap |
| --- | --- |
| Registration and workforce creation | Registration inserts an owner worker in `src/server.js:2673`. Ordinary employee, contractor and subcontractor creation is in `src/server.js:3993–4020`; it generates a new worker ID and role-dependent compliance records. Offshore contractor creation in `src/business-ops.js:32–39` also creates a distinct worker ID from tenant-scoped inputs. These rows represent work relationships. |
| Linked users and invitations | `src/team-accounts.js:21–34,68–108` issues and verifies invitations, checks both tenant membership and the worker link, creates or reuses a user account, and associates it with the selected worker in the admission transaction. The link proves which login has access to that row. Existing-account reuse, a contact address, or a previously issued invite does not prove person continuity for another work relationship. Owner role changes and removal are separate at lines 44–66. |
| Onboarding and compliance | Worker invite and uploads at `src/server.js:4110–4327` update the selected record and its evidence. Eligibility recomputation at lines 3900–3949, the optional work-rights update in `src/saas-platform.js:277–296` and acknowledgement in `src/business-ops.js:41–50` remain scoped to a worker record. The design does not reuse compliance status as identity proof. |
| Inactivity, archival and re-employment | `src/team-accounts.js:62–65` removes the team membership and marks linked workers inactive. CP082 used an authorised synthetic archive update because no archive route was available in its fixture. Re-entry through either creation route can generate another ID. Existing record history and eligibility are distinct concerns. |
| Worker erasure and organisation deletion | `src/saas-platform.js:225–264` checks scoped authority, retention/legal hold and the C03 subject fence before erasure/anonymisation and document handling. `src/server.js:2779–2808` uses separate organisation/account erasure rules. Current C03 subject and grant references already require a P1 retention decision. |
| Duplicates and tenant boundaries | Worker IDs are independent and records are organisation-scoped. Creation accepts repeated names and does not provide a person match. Contact/profile edits and account links can change. `src/c03-schema-v1.sql` binds evidence to the tenant's exact worker row using a composite FK. The v3/v4 conflict projection follows that worker subject, not a login, employment type or contact attribute. |

## B. W-1 reproduction

CP082's unchanged independent test 3 creates a worker, records a structured reviewer recusal, archives that worker in a disposable database, and creates another worker record with the same test-person label through the existing worker route. The new record receives a different subject and the same reviewer receives a grant with HTTP 201. The original subject's conflict remains. The synthetic fixture stipulates that both records represent the same person. The application cannot establish that claim from the label. This is the exact historical W-1 observation, preserved in the CP082 pin. It remains a release dependency. See the CP082 independent results and section E. [CP082 report](CLAUDE-PRG05C-C03-V3-HARDENING-ACCEPTANCE.md)

## C. Model and trust boundaries

A tenant-specific opaque identity represents an explicitly established continuity decision. Each existing worker record keeps its original ID, relationships and evidence. A separate append-only review chain maps a record to an identity or withholds a link. Approval changes only the identity relationship. It does not merge jobs, payroll, employment history, documents, users or financial records.

New and migrated records start unresolved. Confirmed continuity binds a record to a reviewed existing identity. Confirmed distinct creates a separate identity with an explicitly reviewed negative decision over the applicable candidate set. A dispute freezes reliance without overwriting the earlier mapping. Archival remains a worker-row property and never clears a conflict. Lawful erasure is a separate P1-controlled terminal operation with explicit checks on what may be retained.

Neither the owner, the applicant, nor a conflicted reviewer can unilaterally authorise a link or distinct determination. Require a separately granted, currently active continuity adjudicator and a distinct tenant requester, a worker challenge path, and a reasoned bounded evidence review. The eventual authority model requires central approval. Consent and declarations alone are insufficient. No cross-tenant linking, contact matching, fuzzy joins, AI inference, new government identifiers, passports, biometrics or copy of document contents.

## D. Proposed exact schema

The following SQLite is a proposal. The parent index is already present in C03; validate its definition and the tenant-qualified audit parent before enabling an installer. The lineage is immutable for ordinary operations. An authorised P1 erasure procedure, if approved, must use a separately reviewed and fenced maintenance transaction with a verified pre/post policy rather than treating these triggers as a legal prohibition. No production installer or caller is proposed here.

```sql
CREATE TABLE wi_identities (
  organisation_id TEXT NOT NULL REFERENCES organisations(id),
  identity_id TEXT NOT NULL CHECK(length(identity_id)=36),
  created_audit_id TEXT NOT NULL,
  PRIMARY KEY (organisation_id,identity_id),
  UNIQUE (organisation_id,created_audit_id),
  FOREIGN KEY (organisation_id,created_audit_id)
    REFERENCES audit_logs(organisation_id,id)
) STRICT;

CREATE TABLE wi_record_reviews (
  organisation_id TEXT NOT NULL,
  worker_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision BETWEEN 1 AND 9007199254740991),
  previous_revision INTEGER,
  disposition TEXT NOT NULL CHECK(disposition IN
    ('unresolved','confirmed_continuity','confirmed_distinct','disputed','erased')),
  identity_id TEXT,
  requester_id TEXT NOT NULL REFERENCES users(id),
  adjudicator_id TEXT REFERENCES users(id),
  reason_code TEXT NOT NULL CHECK(reason_code IN
    ('initial_unresolved','reviewed_continuity','reviewed_distinct','link_disputed','erasure_authorised')),
  candidate_digest TEXT CHECK(length(candidate_digest)=64 AND candidate_digest NOT GLOB '*[^0-9a-f]*'),
  command_key TEXT NOT NULL CHECK(length(command_key)=36),
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64 AND fingerprint NOT GLOB '*[^0-9a-f]*'),
  audit_id TEXT NOT NULL,
  PRIMARY KEY (organisation_id,worker_id,revision),
  UNIQUE (organisation_id,command_key),
  UNIQUE (organisation_id,audit_id),
  FOREIGN KEY (organisation_id,worker_id) REFERENCES workers(organisation_id,id),
  FOREIGN KEY (organisation_id,identity_id) REFERENCES wi_identities(organisation_id,identity_id),
  FOREIGN KEY (organisation_id,worker_id,previous_revision)
    REFERENCES wi_record_reviews(organisation_id,worker_id,revision),
  FOREIGN KEY (organisation_id,audit_id) REFERENCES audit_logs(organisation_id,id),
  CHECK((revision=1 AND previous_revision IS NULL) OR
    (revision>1 AND previous_revision IS NOT NULL AND previous_revision=revision-1)),
  CHECK(adjudicator_id IS NULL OR adjudicator_id<>requester_id),
  CHECK((disposition='unresolved' AND identity_id IS NULL AND adjudicator_id IS NULL AND candidate_digest IS NULL AND reason_code='initial_unresolved')
     OR (disposition='confirmed_continuity' AND identity_id IS NOT NULL AND adjudicator_id IS NOT NULL AND candidate_digest IS NOT NULL AND reason_code='reviewed_continuity')
     OR (disposition='confirmed_distinct' AND identity_id IS NOT NULL AND adjudicator_id IS NOT NULL AND candidate_digest IS NOT NULL AND reason_code='reviewed_distinct')
     OR (disposition='disputed' AND identity_id IS NULL AND adjudicator_id IS NULL AND candidate_digest IS NULL AND reason_code='link_disputed')
     OR (disposition='erased' AND identity_id IS NULL AND adjudicator_id IS NOT NULL AND candidate_digest IS NULL AND reason_code='erasure_authorised'))
) STRICT;

CREATE TRIGGER wi_review_sequence BEFORE INSERT ON wi_record_reviews
WHEN NEW.revision<>(SELECT coalesce(max(revision),0)+1 FROM wi_record_reviews
  WHERE organisation_id=NEW.organisation_id AND worker_id=NEW.worker_id)
  OR (NEW.revision=1 AND NEW.disposition<>'unresolved')
  OR (NEW.revision>1 AND NEW.disposition='unresolved')
  OR EXISTS(SELECT 1 FROM wi_record_reviews WHERE organisation_id=NEW.organisation_id
    AND worker_id=NEW.worker_id AND disposition='erased')
  OR (NEW.disposition IN ('confirmed_distinct','confirmed_continuity')
    AND NOT EXISTS(SELECT 1 FROM wi_record_reviews WHERE organisation_id=NEW.organisation_id
      AND worker_id=NEW.worker_id AND revision=NEW.previous_revision AND disposition IN ('unresolved','disputed')))
  OR (NEW.disposition='confirmed_distinct' AND EXISTS(SELECT 1 FROM wi_record_reviews
    WHERE organisation_id=NEW.organisation_id AND identity_id=NEW.identity_id))
  OR (NEW.disposition='confirmed_continuity' AND NOT EXISTS(SELECT 1 FROM wi_record_reviews
    WHERE organisation_id=NEW.organisation_id AND identity_id=NEW.identity_id
      AND worker_id<>NEW.worker_id AND disposition IN ('confirmed_continuity','confirmed_distinct')))
BEGIN SELECT RAISE(ABORT,'Worker identity sequence refused'); END;

CREATE TRIGGER wi_identities_no_update BEFORE UPDATE ON wi_identities
BEGIN SELECT RAISE(ABORT,'Worker identity history is immutable'); END;
CREATE TRIGGER wi_identities_no_delete BEFORE DELETE ON wi_identities
BEGIN SELECT RAISE(ABORT,'Worker identity history is immutable'); END;
CREATE TRIGGER wi_reviews_no_update BEFORE UPDATE ON wi_record_reviews
BEGIN SELECT RAISE(ABORT,'Worker identity history is immutable'); END;
CREATE TRIGGER wi_reviews_no_delete BEFORE DELETE ON wi_record_reviews
BEGIN SELECT RAISE(ABORT,'Worker identity history is immutable'); END;
```

The candidate digest commits to a sorted tenant-local set of internal record IDs and their exact review revisions, plus the reviewed relationship disposition. Never hash personal attributes into this value. The audited command associates the exact tenant, record, revision, actor, reason and candidate digest. For distinct decisions the audit must commit to the relevant scope searched, including archived records where lawful, and its reviewed snapshot. No text describing the underlying personal evidence goes in general logs or receipts. Where a reviewer could not evaluate a material candidate, keep the case unresolved. The application must authenticate the audit actor and evaluate the underlying evidence. The database constraints enforce relationship shape and sequencing.

## E–G. Linking, mistakes and conflict continuity

- **Unresolved, disputed and erased.** No grant creation, inspection, outcome or replay conferring new authority for the affected record. Give a generic review-required response and restrict candidate and conflict details to the continuity adjudication role. An erased state is available only after P1 authorises what, if anything, can lawfully survive. Complete erasure may require removing even the proposed relationship metadata.
- **Confirmed continuity.** The reviewer may be considered only after taking the union of unresolved conflicts on all linked record subjects in the tenant. This includes archived and inactive records and links previously relied upon that are still disputed. Future grant records would pin the exact continuity revision, recheck on read and replay, and become unusable when the link becomes disputed or its authority changes.
- **Confirmed distinct.** A reviewed distinction is explicit, scoped and provenance-bound. If new contradictory information arrives, mark disputed and invalidate positive authority. Same tenant and specific identities are always required. A shared name or login must neither force a merge nor manufacture a distinction.
- **False merge.** Freeze both affected chains, preserve their previous decisions, and require independent correction. No automatic conflict clearance. If the adjudication proves a mistaken link, append the corrected relation and keep any conflict whose provenance still applies. If provenance is disputed, withhold scoped review pending central conflict-resolution approval.
- **False split and archive/re-create.** No default bypass on creation, workstation access, rehire or team admission. A true split either stays unresolved or is linked by independently reviewed continuity evidence. As long as identity is uncertain, block the target case rather than attributing another person's conflict. Previously adjudicated decisions remain auditable.

## H–J. Privacy, migration, restore and concurrency

- Collect only opaque IDs, structured reasons, restricted audit pointers and the minimum decision provenance. References to existing sensitive evidence stay behind separate source authority. Do not copy evidence into identity records, analytics, search, ordinary exports, automation payloads or model context.
- P1 must define expiry, holds, authority, appeals, lawful erasure and backup retention. Where privacy requires deletion of all bridging information, a future application cannot truthfully maintain person-level conflict continuity by covert hashes or permanent aliases. Keep live reviews disabled for the affected cohort, or for the tenant when erasure prevents identifying that cohort, until central and P1 approve the residual risk or a lawful control. Do not infer indefinite retention.
- Migrate without matching. Seed each existing record unresolved, or treat an absent review row as unresolved until a lawful synthetic rollout, with no manufactured historical timestamp, actor or matching assertion. Preserve all existing worker, C03 evidence and conflict rows. Report duplicate or uncertain candidates as review-required only. Run exact schema and tenant FK checks, no startup migration.
- Authority checks, candidate-head checks, revisions, grants, receipt delivery and audit append use one immediate transaction. Lock both the target record and the candidate revision set through SQLite writer serialization. Revalidate a distinct determination if the candidate set changes. Different reviewer actions against the same head must lose on expected revision. A durable key returns exactly the original immutable decision only after permission and freshness checks. Conflicting fingerprints fail.
- Restore checks the exact schema, audit chain, every composite association, immutable history and the current configuration/grant-identity revisions. Comparisons to a known cutover checkpoint and a retained decision-generation floor must prevent promoting an older restored positive result after disputes or lawful erasure. Until catch-up and hold disposition are approved, restore remains fenced. No existing backup or source is changed by the probe.

## K–L. Acceptance and remaining decisions

| Test | Expected outcome |
| --- | --- |
| Same person re-employed after archive and independently linked | Prior record remains; conflict follows the link; no automatic clearance. |
| Unresolved duplicate, same-name unrelated person, or shared email | Unresolved stays withheld. A qualified independent distinction can allow the unrelated record without inheriting another person's conflict. |
| Competing links, late contradictory evidence, stale receipt, replaced reviewer | Exactly one compatible decision, fail-closed after dispute or authority turnover, with history intact. |
| Another tenant's worker, identity or audit row | Composite FK/authority refusal without disclosure. |
| Erasure with or without hold, restored backup older than disposition | Hold blocks erasure; lawful erasure follows approved policy; restore cannot recreate a live authority or silently re-identify the person. |
| Archive/re-create with unchanged identity evidence | No new grant before continuity resolution. |
| Reversal of a false merge or false split | Append a correction; independently attribute prior conflicts; keep review withheld if attribution remains uncertain. |

Open decisions include authorised adjudicator grants, how to document genuine continuity without extra sensitive collection, lawful retention/holds and P1 erasure, D1 external writers and O4 lineage scaling. D2 and E19 remain open in their existing scope. A capability that cannot enforce these decisions stays inactive. A future disposable schema probe should check structural sequencing and tenant isolation. Functional acceptance requires separate tests of adjudicator authority, historical evidence access and re-employment.
