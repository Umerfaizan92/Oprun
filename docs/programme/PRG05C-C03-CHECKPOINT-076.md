# Checkpoint 076 · C02 engineering closure and C03 evidence foundation design

## Acceptance and provenance

C02 is engineering accepted and closed within its bounded scope, including B4 prevention and recovery and schema version 7. The implementation branch remains at `177243c776d65a29cb77297c1ff59f2f8784d03e`. The independent review branch `claude/prg05c-c02-v7-final-acceptance-20261130` points to its direct child `0901169648996c41f702e0b472a9c30bf316ea9f`. The C03 branch starts directly at that child, preserving all review artifacts by ancestry without a merge or rewrite. Runtime `e525cb8e4f9f59994247ba6eaf5220aae179f274` matches the review tree under `src/`, `saas/`, `scripts/` and dependency manifests. The 25-file review delta consists of four manifest/memory edits, one independent report, 15 `evidence/c75/` files and five reviewer tests. The populated-data startup fence in `src/server.js:535` and `src/c02-schema.js:307–315` remains active. Production activation remains unauthorised.

**F5 scope.** Central approves only these three independently reviewed successor files and their three-line headers plus literal changes. See [CP075 section K](CLAUDE-PRG05C-C02-V7-FINAL-ACCEPTANCE.md) and the preserved diffs.

| Successor under `qa/programme/` | Original line changes only | Exact reviewed diff |
|---|---|---|
| `c02-v6-migration-v7-successor.test.mjs` | 40–42 installer/verifier and 44 marker, 6 → 7 | [Migration diff](evidence/c75/c02-v6-migration-v7-successor.diff) |
| `c02-v4-acceptance-v7-successor.test.mjs` | 117, 120, 132 installer/verifier, 6 → 7 | [v4 acceptance diff](evidence/c75/c02-v4-acceptance-v7-successor.diff) |
| `c02-operational-invoice-v7-successor.test.mjs` | 166, 353, 412 restore verifier, 6 → 7 | [Invoice diff](evidence/c75/c02-operational-invoice-v7-successor.diff) |

F1–F4 keep their exact approved scopes. CP075 reports 14/14 successors per runtime. The intermittent Urdu 1280px PRG-05A browser failure and passing reruns remain in [CP075 evidence](evidence/c75/prg05a-reacceptance-failure-and-reruns.txt). Root cause remains unestablished.

**Release register.** D1 external writer authentication and fencing, D2 purchase-tax evidence and valuation, P1 retention/deletion/legal holds and O4 scalability remain open. E5 product-review communications remain deferred. Previous billing, deposits, invoice-level payment allocations, customer credit and historical tax remain excluded. E17 fixed-offset `Etc/GMT±N` admission and the initial registration timezone default remain onboarding/settings follow-ups. E18 timezone confirmation localisation remains open. E19 is a release-blocking legacy-stock data integrity dependency. The unenrolled route ignores the browser's key and CP075 observed two movements after a lost response and retry. Require durable command identity, authority-before-replay, exact payload binding and lost-response acceptance before unrestricted production release of affected operations. Preserve these independently of C03.

**Workstream.** Branch `codex/prg05c-c03-licence-workforce-evidence-20261201`, based on CP075 above. The programme memory and CP046/CP047 register were inspected. CP047 already reserves C03-01 through C03-15 for acceptance. This document appends design references under `CP076-A01` onward and keeps the existing IDs. No global task ID is allocated. Codex owns future implementation once authorised. Claude retains independent review.

## Research inventory and adjudication

Retrieved directly by Git object from each published research lineage, with no research branch merge. The upstream evidence codes are G (reviewed official guidance), E (official indexed evidence), O (official page opened in CP048) and X (denied direct retrieval). Guidance and search extracts bear their source-check date and do not establish a current statutory compilation, binding case applicability or provider authority.

| Preserved source | Commit | Use and status |
|---|---|---|
| `PRG06-PRG05C-CHECKPOINT-046.md` | `c441f7ad1a5c78dcac50a499c2ae393039547210` | Preliminary source register, AU-07 work rights public guidance, occupation/sector boundaries and C03 dependencies. Claims classified per underlying source. |
| `PRG06-CHECKPOINT-047.md` | `724ba3af3cba3f460fd215dee49eba5c3197cae5` | C03-01–15 design tests, AU-13 Fair Work records (G), WA-05 trades (E), AU-18 privacy (E). Thresholds, scope and employer regime need review. |
| `PRG06-CHECKPOINT-048.md` | `dd0c6229dd215867e8717c3df5c063ea77fe699c` | C04/C05 tax and consent scope. Sector and scheduled rules remain separate. |
| `PRG06-CHECKPOINT-049.md` | `8b01bbca6239424a0948e7481629fcb0985bb483` | Preliminary WA food/liquor, authorisation register, provider and international blockers. |
| `PRG06-CHECKPOINT-050.md` | `3c9e93a7e5db59b0949393126dc175c0c02b7a2b` | Existing provider capabilities and shared controls are source inventory only. |
| `PRG06-CHECKPOINT-051.md` | `01d4c96ed6c30a0db6c358d91ec96ca207c837f7` | Credential selection and limits, approval and security prerequisites. |
| `PRG06-CHECKPOINT-052.md` | `44e9951f362e50db722ef9d2f46a9c3c54153262` | OAuth ownership, storage pairing, financial/queue security gates and acceptance protocol. |
| `docs/programme/GROK-PRG06.md` | `9b024fb2c670f7634d0979880c815ae6840ab196` | User-supplied preservation copy. Original Git lineage and outstanding archive remain unverified. Its FACT/CODE/INFERENCE/UNKNOWN/REVIEW tags do not promote claims to approved rules. |

For reviewed official guidance, national-system time and wage record duties apply within the relevant employment regime and record class. The cited seven years is not a universal identity-document policy. WA occupational guidance supports an occupation- and class-specific lookup design. It does not establish a complete class matrix, exemptions, supervision rules or rights in other states. The Home Affairs source gives a permission-based work-rights verification pathway. Do not store passports, visa numbers or a default nationality requirement. Ahpra is a manual official lookup candidate for professions actually covered. Professional registration, work rights, Medicare eligibility, provider credentialing and location-specific practice authority remain distinct. Insurance coverage and exclusions require the policy period, insured party, activity, site and terms, with reviewer-backed interpretation. International jurisdiction packs, Australian state employment classifications, trade thresholds, relevant privacy exemptions and live registry arrangements remain unresolved. Retain source effective dates as evidence where known, and keep future commencement rules disabled before effective date. No CP046–052 content enables clinical, NDIS, licensed practice, trust accounting, AML, food/liquor or provider-dependent operations.

Official source entry points retained as provenance, with no live personal or provider checks performed. [Home Affairs](https://immi.homeaffairs.gov.au/visas/employing-and-sponsoring-someone/hire-someone-in-australia/) · [Fair Work](https://www.fairwork.gov.au/pay-and-wages/record-keeping) · [WA licensing](https://www.wa.gov.au/organisation/service-delivery/building-and-energy-licensing-and-registration) · [Ahpra register](https://www.ahpra.gov.au/Registration/Registers-of-Practitioners.aspx) · [OAIC cross-border guidance](https://www.oaic.gov.au/privacy/australian-privacy-principles/australian-privacy-principles-guidelines/chapter-8-app-8-cross-border-disclosure-of-personal-information)

## Existing application audit

Classification describes the pinned code and existing acceptance evidence. “Verified” below covers implementation behaviour, never legal compliance or a live provider. References resolve on the CP075 lineage.

| Capability | Class | Source and reuse |
|---|---|---|
| Organisation registration, ABN/ACN and business identity | Implemented but unverified live | `src/server.js:2324–2385,2543–2670` normalises, validates checksum, has Australian lookup and verification flows and writes `organisations` plus membership. Preserve international unverified identity and AU registration outcomes. Registry identity is not occupational authorisation. |
| Activity, jurisdiction, locations | Implemented and verified in C01 scope | `src/workspace-configuration.js:27–38,100–122,321–352`, `src/workspace-activity-context.js`, `src/workspace-configuration-schema.js:2–22`. Reuse stable activity IDs, revision-scoped operating location codes, immutable approved revisions and unresolved jurisdiction status. Registered address alone confers no coverage. |
| Staff, roles and contractors | Partial | `src/db.js:573,638,1518,1547`, `src/staff-access.js:31–89`; `src/business-ops.js:12–49` offshore workers/acknowledgement. Workers can represent individuals including contractors. B2B subcontractor evidence and explicit authority to act for a contractor business are missing. |
| Qualifications, licences, certifications, training | Partial | `src/db.js:663–684,1518–1545`; `src/workforce-compliance.js:122–201`; `src/server.js:4018–4103` stores skills, requirement and document review status, expiry and source references. It lacks immutable scoped issuer claims and independently distinguished attestation. |
| Work eligibility and allocation | Partial and conflicting for regulated reuse | `src/server.js:3899–3939,4160–4212,4340–4378` combines recorded declarations, documents, expiry, skills and recorded VEVO outcomes in offers and acceptance. Existing calendar-day and role assumptions need review. No full service-window, multi-scope, supervisor or requirement-revision check. Preserve C02 product-anchor exclusion and legacy ordinary work. |
| Insurance, coverage, renewal | Partial | `src/workforce-compliance.js:173–201` offers suggestions and `src/server.js:3900–3915` checks expiry. No scoped insurer coverage, conditions, review schedule or renewal evidence. |
| Upload, private files | Conflicting for sensitive reuse | Staff and invitation routes at `src/server.js:4217–4264,4304–4315` use Multer disk, declared MIME, size cap and tenant/worker association, with staff write-before-target-resolution. `src/document-attachments.js:16–104` existing commercial attachments have document-scoped authorization, file validation and selective object-storage serving. Neither path is approved sensitive evidence storage. |
| Audit and approvals | Implemented and verified for existing scope | `src/db.js:1422,1449,1836,2014–2055` workflow approval and chained audit. Reuse approval/audit vocabulary. Legacy mutable workforce status remains separate from C03 evidence. |
| AI, search, notifications | Partial | `src/workforce-compliance.js:122–137` deterministic skill suggestions. `src/saas-platform.js:965–986` existing assistant drafting and `src/business-ops.js:54–112` tenant search and reminders. Existing offer notification at `src/server.js:4188–4190` is operational. C03 privacy exclusions and evidence-specific drafts require new reviewed adapters. |
| Exports, deletion, legal hold | Partial | `src/saas-platform.js:150–253` owner allowlisted JSON/CSV and worker privacy requests, `src/server.js:2751–2814` account deletion workflow. P1 is unresolved for immutable C03 history, objects, backups and retention decisions. |
| Government licence and work-rights provider execution | Unsupported | `src/workforce-compliance.js:4–20,139–170` links and review labels, `src/server.js:3899–3939` recorded fields. No verified provider connector, credentials or contract. Existing marketing/identity/payment connectors do not confer authority. |

The audit identifies code paths and potential gaps. Legacy role checks in worker review routes are insufficient proof of scoped C03 reviewer authority. No legacy status is imported as scoped verified evidence. C03 introduces an evidence history for facts the existing worker-row, skill, document and onboarding tables cannot represent without overwriting provenance or broadening access. Organisation, member, worker, activity, place and approval authority stay in their existing domains.

## Evidence, privacy and verification contract

One stable evidence identity represents one tenant, subject, evidence category and approved scope. A worker or individual contractor references an existing tenant worker. An independent contractor company references a workspace-scoped counterpart identity validated against approved relationship evidence; registration of that counterpart remains manual/review-only until the authoritative mapping is approved. Organisation/activity/location evidence is hosted under the subscriber organisation. A subject may hold independent scoped entries across activities, jurisdictions and sites. One issuer record can support distinct scoped decisions. Each decision names exactly what was assessed. Oprun platform licences, provider permissions and operator authorisations remain in a separate future operator register and cannot satisfy subscriber rules.

Revisions record issuer, masked reference, issue/effective/expiry dates, restricted condition codes, provenance reference, verification method/source, reviewer and recorded timestamp. Effective and expiry dates are inclusive local dates in the named operating jurisdiction, interpreted using an approved jurisdiction calendar and timezone. Evidence that must cover work covers the entire scheduled interval; an unset timezone or ambiguous category triggers review. Expired is a computed result over unchanged revisions; it can be reported without automatically writing a revision. Revocation and contradiction append an explicit decision. Supersession retires the current identity through an explicit revision and links the replacement without hiding history. An owner declaration or upload cannot mark evidence verified. Official manual verification requires an approved reviewer, scoped official source and reproducible outcome, with raw personal identifiers kept out of metadata. Provider verification is future-only. “Not applicable” has a reviewer and reason and applies only to the named scope. Pending or unable to verify are separate from outright rejection.

| Principal | Scope |
|---|---|
| Owner | Manage scoped grants and policy. Submit and view within purpose. Official verification requires separately authorised reviewer capability and evidence. Own attestation stays declared. |
| Authorised administrator/reviewer | Active scoped evidence grant, subject and category scope, company-specific appointment. No implicit regulator authority or cross-tenant verification. Record reviewer evidence and recusal when subject/submitter conflict exists. |
| Manager/allocator | Only assigned work context, outcome, safe reason code, dates needed for scheduling and requirement revision. No evidence identifiers, source references, conditions text, verification trace or documents. |
| Worker/individual contractor | Read own permitted current metadata and challenge history; submit a declaration or correction request. Subject match via active membership and worker linkage. No peer or corporate evidence. |
| Contractor-company delegate | Explicit scoped delegation and identity proof, withheld pending central approval of counterpart access. No lookup by submitted external organisation ID. |
| Platform/support/AI | Ordinary operational interfaces, support, search, analytics and AI lack evidence read access. A separate audited, purpose-limited break-glass design would need approval. |

Minimise identifiers at collection. No passport, visa, government ID scans or complete licence numbers in initial scope. Restrict payloads, decision records and queries to dedicated service endpoints. Ordinary export omits the evidence dataset entirely. Future authorised subject export allows category, scoped status, effective/expiry date and own correction history, with stricter jurisdiction or order-specific suppression. No content references, signatures, object keys, private conditions, reviewer notes, hashes or identifiers in generic CSV/JSON, AI context, search, analytics, errors or logs. Record audit IDs, state transitions and redacted reason codes only. Dataset-specific retention basis, lawful retention, holds, access/export requests, deletion authority and backup propagation require P1 approval. Immutable revision protection is not a claim that evidence may be kept indefinitely.

## Storage and provider gates

`src/object-storage.js:21–58,71–108` provides tenant prefixes, per-object random keys, encrypted put (AES256 or KMS), short-lived signed URLs and source-level separation from the backup bucket. `src/file-safety.js:19–73` provides byte-sniffing, allowlists, caps and optional scanning. Existing workforce disk uploads mainly trust declared MIME. The code proves neither encryption configuration in production, separation of worker evidence keys, scan-before-read, single-use download grants, deletion or restoration of objects nor private storage coverage for legacy data. Do not reuse commercial endpoints or request production access. Initial slices are metadata-only. A later attachment gate requires issuer/subject binding before staging, quarantine, scan fail-closed and isolation, authenticated per-download checks, short expiry (no signed URL logging), private encryption policy, separate backup/restore proof, restricted export and authorised retention/erasure. Audit object creation, access attempts and releases without raw keys. P1 and D1 remain release dependencies.

Public official lookup examples are official WA occupational search and Ahpra profession register, to be used manually by authorised humans after verification of applicability and access terms. Home Affairs VEVO is a permission-based official organisation workflow, not an unrestricted public lookup. No evidence establishes Oprun registration or API authority. For any future integration, require approved purpose, contractual access, tenant-specific operator credentials, consent/authority, scoped outcomes, rate limits, revoke handling and human review. Insurer verification is manual or contract-dependent. Government registry integrations without supported registration and API terms remain unsupported or unknown. Existing ABN/ACN code is a business-identity path with no live integration tested here. No provider registration, individual checks, external messaging or expenditure.

## Requirement registry and workforce eligibility

A reviewed source locator records the exact instrument/section or register entry; its digest pins the source snapshot reviewed. A versioned requirement identifies activity taxonomy code, jurisdiction and service class, optional structure/location class and worker role, effective window, official source and source state. Origin is legal obligation, platform safety policy or optional preference. An approved legal requirement needs a reviewed pinned official source with known effective date, regulator scope and explicit restrictions/exemptions. Registry revisions use stable taxonomy for recognisable activities; the assessment binds the tenant's actual activity ID and location code within their exact approved C01 revision. Country and subdivision match explicitly. An unresolved site, overlapping or contradictory rule result produces manual review. Use relevance and precedence approved for the actual jurisdiction and date, never the strictest unrelated rule. Platform safety decisions must remain distinguishable from legislation.

A pure assessment takes tenant, worker or contractor subject, activity key, location key, lawfully required jurisdiction, business structure, role code, regulated operation, scheduled interval, requirement revisions, and evidence state as of assessment. It returns outcome, safe reason codes, scope, evaluated window, matched rule and evidence revisions, and whether review is required. Outcomes are eligible within verified scope, ineligible, evidence required, verification required, expired evidence, jurisdiction unresolved, manual review required and unsupported regulated operation. No universal legal guarantee. Legal conditions cannot be waived by business approval; a supervised operation requires a separately qualified present supervisor against the same window/scope. Recheck eligibility and actor authorization before offering, accepting and dispatching when a future cutover is approved, and make active revoked evidence cancel outstanding regulated authorization without rewriting previous decisions. No new allocation gate in this checkpoint. Ordinary work remains as currently accepted.

The owner UI plan extends Workforce and the C01 activity detail for register, requirements, missing/expiring evidence, review queue and restricted history. Worker view contains personal status and a safe challenge path. Offer surfaces receive the minimal explanation and approved requirement revision. Localise structured codes in English, Hindi, Urdu and Arabic plus English fallback, preserving RTL and compact layouts across widths. Dates, issuer names and case references remain immutable evidence, with localised display separate from storage. Human approval is explicit and audit-bound. AI can suggest categories, supply reasons for missing evidence, prepare draft checklists, candidate fields and expiry reminder drafts. Candidate extraction remains off until file and subprocessor readiness. No AI verification, fabricated evidence, work-rights decision, mandatory-rule override or outbound dispatch.

## Proposed persistence · review only

The DDL is the smallest proposed contract for metadata plus history, rules and replay. The added composite indexes support tenant-qualified worker and audit foreign keys. No C02 object or marker changes. Activity IDs and local place codes reside in configuration JSON. The transaction must resolve both in the pinned C01 revision, including rollback/supersession and cross-scope rejection. A place code is stable only within that revision. Changing or reusing a code requires explicit re-assessment rather than implicit inheritance. Code resolves identities using existing C01 helpers. This is an explicit service invariant, distinct from the SQL snapshot foreign key. Dates are checked for format/calendar under the authorisation transaction in addition to database order checks. `source_ref` is an opaque assessed public source/review reference, never a file key or token. Registry authoring and evidence grant authority are future reviewed adapters to the existing permission and approval model.

```sql
CREATE UNIQUE INDEX c03_worker_tenant ON workers(organisation_id,id);
CREATE UNIQUE INDEX c03_audit_tenant ON audit_logs(organisation_id,id);

CREATE TABLE c03_schema (
  component TEXT PRIMARY KEY CHECK(component='c03'),
  version INTEGER NOT NULL CHECK(version=1),
  installed_at TEXT NOT NULL
) STRICT;

CREATE TABLE c03_subjects (
  organisation_id TEXT NOT NULL REFERENCES organisations(id),
  subject_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('organisation','worker','external_business')),
  worker_id TEXT,
  PRIMARY KEY(organisation_id,subject_id),
  UNIQUE(organisation_id,worker_id),
  FOREIGN KEY(organisation_id,worker_id) REFERENCES workers(organisation_id,id),
  CHECK((kind='worker')=(worker_id IS NOT NULL)),
  CHECK((kind='organisation')=(subject_id=organisation_id))
) STRICT;

CREATE TABLE c03_evidence (
  organisation_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  subject_id TEXT NOT NULL,
  category TEXT NOT NULL CHECK(category IN ('business_identity','licence','professional_registration',
    'insurance','training','competency','work_eligibility','operating_condition')),
  config_revision INTEGER NOT NULL,
  activity_key TEXT,
  location_key TEXT,
  country_code TEXT,
  subdivision_code TEXT,
  PRIMARY KEY(organisation_id,evidence_id),
  FOREIGN KEY(organisation_id,subject_id) REFERENCES c03_subjects(organisation_id,subject_id),
  FOREIGN KEY(organisation_id,config_revision) REFERENCES workspace_configuration_revisions(organisation_id,revision),
  CHECK(location_key IS NULL OR activity_key IS NOT NULL),
  CHECK(subdivision_code IS NULL OR country_code IS NOT NULL)
) STRICT;

CREATE TABLE c03_evidence_revisions (
  organisation_id TEXT NOT NULL,
  evidence_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  based_on INTEGER,
  status TEXT NOT NULL CHECK(status IN ('not_supplied','declared','submitted','pending_verification','verified',
    'revoked','rejected','contradictory','unable_to_verify','not_applicable','superseded')),
  issuer TEXT CHECK(length(issuer)<=150),
  masked_reference TEXT CHECK(length(masked_reference)<=16),
  issued_on TEXT, effective_on TEXT, expires_on TEXT,
  condition_codes TEXT NOT NULL CHECK(CASE WHEN json_valid(condition_codes) THEN json_type(condition_codes)='array' ELSE 0 END),
  method TEXT NOT NULL CHECK(method IN ('none','self_declaration','owner_attestation','manual_official','manual_insurer','provider')),
  source_ref TEXT CHECK(length(source_ref)<=300),
  actor_id TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  reason_code TEXT NOT NULL,
  successor_id TEXT,
  audit_id TEXT NOT NULL,
  PRIMARY KEY(organisation_id,evidence_id,revision),
  UNIQUE(organisation_id,audit_id),
  FOREIGN KEY(organisation_id,evidence_id) REFERENCES c03_evidence(organisation_id,evidence_id),
  FOREIGN KEY(organisation_id,evidence_id,based_on) REFERENCES c03_evidence_revisions(organisation_id,evidence_id,revision),
  FOREIGN KEY(organisation_id,successor_id) REFERENCES c03_evidence(organisation_id,evidence_id),
  FOREIGN KEY(organisation_id,audit_id) REFERENCES audit_logs(organisation_id,id),
  CHECK((revision=1 AND based_on IS NULL) OR (revision>1 AND based_on IS NOT NULL AND based_on=revision-1)),
  CHECK(expires_on IS NULL OR effective_on IS NULL OR expires_on>=effective_on),
  CHECK(expires_on IS NULL OR issued_on IS NULL OR expires_on>=issued_on),
  CHECK(status<>'verified' OR (method IN ('manual_official','manual_insurer','provider')
    AND source_ref IS NOT NULL AND issuer IS NOT NULL AND effective_on IS NOT NULL)),
  CHECK((status='superseded')=(successor_id IS NOT NULL)),
  CHECK(successor_id IS NULL OR successor_id<>evidence_id)
) STRICT;

CREATE TABLE c03_commands (
  organisation_id TEXT NOT NULL,
  command_key TEXT NOT NULL,
  actor_id TEXT NOT NULL,
  fingerprint TEXT NOT NULL CHECK(length(fingerprint)=64),
  evidence_id TEXT NOT NULL,
  revision INTEGER NOT NULL,
  PRIMARY KEY(organisation_id,command_key),
  FOREIGN KEY(organisation_id,evidence_id,revision) REFERENCES c03_evidence_revisions(organisation_id,evidence_id,revision)
) STRICT;

CREATE TABLE c03_requirements (
  requirement_id TEXT NOT NULL,
  revision INTEGER NOT NULL CHECK(revision>0),
  origin TEXT NOT NULL CHECK(origin IN ('legal','platform','preference')),
  source_status TEXT NOT NULL CHECK(source_status IN ('preliminary','official_guidance','verified_text','unresolved','superseded')),
  publication_status TEXT NOT NULL CHECK(publication_status IN ('draft','approved','withdrawn')),
  official_url TEXT,
  source_locator TEXT,
  source_digest TEXT CHECK(length(source_digest)=64),
  checked_at TEXT,
  activity_code TEXT NOT NULL,
  country_code TEXT NOT NULL,
  subdivision_code TEXT,
  structure_code TEXT,
  location_class TEXT,
  worker_role TEXT,
  operation_code TEXT NOT NULL,
  effective_on TEXT,
  expires_on TEXT,
  required_category TEXT NOT NULL CHECK(required_category IN ('business_identity','licence','professional_registration',
    'insurance','training','competency','work_eligibility','operating_condition')),
  condition_codes TEXT NOT NULL CHECK(CASE WHEN json_valid(condition_codes) THEN json_type(condition_codes)='array' ELSE 0 END),
  reviewer_id TEXT,
  reviewed_at TEXT,
  PRIMARY KEY(requirement_id,revision),
  CHECK(expires_on IS NULL OR effective_on IS NULL OR expires_on>=effective_on),
  CHECK(publication_status<>'approved' OR (reviewer_id IS NOT NULL AND reviewed_at IS NOT NULL AND effective_on IS NOT NULL)),
  CHECK(origin<>'legal' OR publication_status<>'approved' OR
    (source_status='verified_text' AND official_url IS NOT NULL AND source_locator IS NOT NULL
      AND source_digest IS NOT NULL AND checked_at IS NOT NULL))
) STRICT;

CREATE INDEX c03_subject_evidence ON c03_evidence(organisation_id,subject_id,category);
CREATE INDEX c03_requirement_scope ON c03_requirements(country_code,activity_code,operation_code,subdivision_code,effective_on);

CREATE TRIGGER c03_evidence_revision_sequence BEFORE INSERT ON c03_evidence_revisions
WHEN NEW.revision<>(SELECT coalesce(max(revision),0)+1 FROM c03_evidence_revisions
  WHERE organisation_id=NEW.organisation_id AND evidence_id=NEW.evidence_id)
 OR EXISTS(SELECT 1 FROM c03_evidence_revisions WHERE organisation_id=NEW.organisation_id
  AND evidence_id=NEW.evidence_id AND status IN ('revoked','superseded'))
BEGIN SELECT RAISE(ABORT,'invalid evidence revision'); END;

CREATE TRIGGER c03_evidence_revision_audit BEFORE INSERT ON c03_evidence_revisions
WHEN NOT EXISTS(SELECT 1 FROM audit_logs a WHERE a.organisation_id=NEW.organisation_id AND a.id=NEW.audit_id
  AND a.entity_type='c03_evidence' AND a.entity_id=NEW.evidence_id AND a.user_id=NEW.actor_id
  AND a.action='c03.evidence_revised'
  AND CASE WHEN json_valid(a.metadata_json) THEN json_extract(a.metadata_json,'$.revision')=NEW.revision ELSE 0 END)
BEGIN SELECT RAISE(ABORT,'missing evidence audit association'); END;

CREATE TRIGGER c03_requirement_sequence BEFORE INSERT ON c03_requirements
WHEN NEW.revision<>(SELECT coalesce(max(revision),0)+1 FROM c03_requirements WHERE requirement_id=NEW.requirement_id)
BEGIN SELECT RAISE(ABORT,'invalid requirement revision'); END;
```

The exact additional immutability DDL for each named ledger object is generated by this deterministic installer template. Use the allowlist only, never request input. Trigger definitions enter the exact schema manifest alongside the SQL above. Require `recursive_triggers=ON` to protect REPLACE and `foreign_keys=ON` on every writer. No direct SQL writer is authorised by these checks.

```js
for (const table of ['c03_subjects','c03_evidence','c03_evidence_revisions','c03_commands','c03_requirements']) {
  for (const verb of ['UPDATE','DELETE']) {
    const name = table + '_no_' + verb.toLowerCase()
    db.exec(`CREATE TRIGGER ${name} BEFORE ${verb} ON ${table}
BEGIN SELECT RAISE(ABORT,'C03 history is immutable'); END;`)
  }
}
```

Application state policy is fail-closed. Initial `not_supplied|declared|submitted` only. Owner and worker may add a declaration/submission under current scope and cannot change an existing verified decision directly. The authorised reviewer may progress submission through pending to verified or unable/rejected/contradictory/not-applicable. A fresh authorised review can reopen a rejected, contradictory, unable or not-applicable decision through pending. A reviewer may append revocation, contradiction or supersession on previously verified evidence. Revocation and supersession are terminal for that identity. Replacement needs a new evidence identity and can follow a new review. Service must verify same subject/category for supersession and refuse any cycle or conflicting relationship while locked. SQL independently guards revision order and terminal states. When a challenge is unresolved, assessment receives a safe review outcome regardless of previously verified status. No discretionary approval may satisfy a legal rule.

Use one immediate transaction. Revalidate session, active actor membership, subject scope and grant before receipt lookup. Canonically hash version, action, tenant scope, actor, target, expected revision and reviewed payload. A conflicting request with the same key returns conflict, expired/grant-revoked actor sees a generic refusal. Validate pinned C01 scope, lifecycle, issuer method and authority, insert hash-chained redacted audit, immutable revision and receipt, commit. Retry after lost response returns the original identity and revision without new writes. A failed transaction leaves no receipt or partial audit. A restored database stays isolated until exact marker, definitions, both writer pragmas, foreign-key/integrity checks, audit/receipt joins and controlled synthetic restore/replay succeed. No backfill or status promotion. Migration proposal uses private quiesced writer transaction, rejects drift, verifies definition and existing domains before commit and after reopen. Any pre-commit failure rolls back all new objects. Post-commit fallback requires recovery review and an authorised checkpoint restore with explicit data-loss accounting, never silent table drops. Old executable compatibility and startup write fencing require D1 before activation. P1 decides whether audit retention can coexist with evidence foreign keys, and governs approved deletion/redaction with holds and backups. Production startup behaviour remains unchanged.

## Acceptance and delivery sequence

These are future acceptance requirements. Design review verifies model, threat boundaries, provenance, source mapping and synthetic DDL results only. Runtime acceptance must test real authenticated routes, scoped grants, database transactions, UI states and operational effects on approved synthetic fixtures.

| ID | Required evidence | Source |
|---|---|---|
| CP076-A01 | Foreign tenant, former worker, other worker and unscoped manager receive no evidence or existence hint. Owner export subject data require specific authority. | CP047 C03-09/10/13; staff access and export audit above |
| CP076-A02 | Concurrent reviewers share one expected revision winner; suspended actor denied before replay; mismatching fingerprint conflicts; lost acknowledgement replays once. | CP047 C03-11/12; existing C02 receipt pattern |
| CP076-A03 | Immutable revision, replacement and tenant-qualified reference checks; no supersession cycle; actor/audit association and restored replay preserved. | CP047 C03-12; CP075 immutable evidence |
| CP076-A04 | Earliest effective date, local expiry through job end, future requirement date and missing timezone produce expected outcome. | CP047 C03-04 and WA-05 |
| CP076-A05 | Wrong activity, holder, location, jurisdiction and overlapping rules never inherit unrelated eligibility. Hybrid premises cases stay distinct. | CP047 C03-03/15; C01 context contract |
| CP076-A06 | Revoked and contradictory evidence require review; unsupported regulated operation unavailable; unrelated ordinary work unchanged. | CP047 C03-01/02/05/06 |
| CP076-A07 | Upload or AI suggestion cannot verify; owner attestation remains declared; manual proof with wrong scope rejected. AI cannot discover raw evidence through tools, search or export. | CP046 AU-07; CP047 C03-07/09/14 |
| CP076-A08 | Allocator reads only minimum eligibility explanation and requirement revision; revoked evidence rechecked; no lawful override inferred from discretionary approval; supervision and role scoped. | CP047 C03-05/06/07/15 |
| CP076-A09 | No passport, visa, licence ID, object key or private conditions in ordinary audit, CSV/JSON, search or analytics. Check access revocation and explicit privacy requests with holds across restore. | CP047 AU-13/AU-18, C03-08/13; P1 |
| CP076-A10 | Exact schema refuses drift, upgrade/rollback and synthetic restore preserve existing C01 and C02 behaviour and fence, receipts and audit. No external calls. | CP047 C03-12/14; CP075 acceptance |

A. Approve metadata-only identities and references after schema, tenant and retention review. B. Add immutable review, receipts and evidence audit following capability/authorisation review. C. Add gated business and workforce interfaces and privacy checks in four languages plus fallback. D. Add registry authoring and two-person publication review using independently verified sources. E. Add pure eligibility assessment and shadow evaluation; only after real placement tests and regulatory sign-off consider controlled allocation enforcement. F. Consider secure attachments and manual/provider integrations after security, operator authority, provider contract and storage readiness. No regulated workflow is activated by early slices.

Open central decisions include exact DDL and access grants, authorisation separation and reviewer recusal, contractor-business counterpart source, lawful retention and audit relationship under P1, priority when legal and platform rules overlap, official source validation, timezone semantics and whether to persist assessment snapshots with future offers. No additional runtime, C02 release expansion, deletion, provider access, communication or production operations are included.

## Publication inventory

New report `docs/programme/PRG05C-C03-CHECKPOINT-076.md`, append-only programme memory updates in `CHECKPOINTS.md` and `PROGRESS.md`, and regenerated `SHA256SUMS.txt`. **Disposable probe.** `python3 /tmp/c76/probe.py` against SQLite 3.53.1 and minimal synthetic parent tables exited 0 after correcting a fixture. The first run exited 1 because the audit guard correctly rejected the skipped revision before the sequence guard. The corrected fixture supplied a matching synthetic audit row. It then exercised transactional DDL rollback, composite tenant boundaries, audit association, attestation refusal, adjacent revisions, immutable update/delete/replace and in-memory backup preserving the receipt association. This does not exercise authenticated application transitions or audit-chain authenticity. Existing runtime checks were not rerun because the runtime is byte-identical to accepted CP075.

The exact publication SHA is the commit containing this report and is reported after remote readback. The primary commit cannot include its own Git object ID.
