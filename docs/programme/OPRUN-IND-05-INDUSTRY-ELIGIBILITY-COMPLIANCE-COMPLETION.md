# IND-05 industry eligibility and compliance

| Checkpoint | Value |
|---|---|
| Accepted IND-04 publication | `cb2a6103e4fa44e123101a870290296b764feae0` |
| Accepted IND-04 runtime | `d43b1ae870ccf3f71745df985d5d5633f019b543` |
| Tested IND-05 source | `e38bd3726589d8f24696f3bbb714fca69adfeff4` |
| Publication branch | `codex/ind05-industry-eligibility-compliance-20261203` |

This candidate adds an executable, read-only synthetic eligibility monitor and tests. The production service, industry directory, C03 private evidence, requirement registry and operational routes retain their previous behaviour. Regulated activation remains gated even when the fixture records a complete review.

## Authority and lifecycle

The existing industry directory supplies discovery hints. C03 evidence review provides scoped grants and recusal, and its inspection response retains a source-applicability requirement. The isolated C03 registry models publication and withdrawal with synthetic provenance and does not verify real licences. IND-05 exercises the decision boundary downstream of those interfaces using synthetic snapshots. No production adapters, persistence, scheduling, communications or operator UI are added.

| Stage | Disposition |
|---|---|
| Scope | Exact tenant, subject, activity, location, jurisdiction and operation. An unrecognised or unauthorised request receives a generic unavailable response. |
| Requirement | Current published revision and effective window required for review completion. Missing, expired and withdrawn rules cannot qualify. |
| Evidence | Exact rule and evidence revisions, subject and scope. Missing, pending, withdrawn and expired evidence produces distinct authorised monitoring states. |
| Verification | Current authorised human separate from submitter. Provenance reference and time window required. Rejection and withdrawal are explicit. Fixture provenance identifiers represent trusted inputs and do not authenticate outside evidence. |
| Approval | Separate active human, exact scope and version, current permission epoch, chronological decision, rationale reference and expiry. AI and revoked or stale grants cannot qualify. |
| Refusal | Every invocation refuses regulated operation, including complete synthetic reviews and reader failures. Snapshot status is visible only to the authorised scope. |

Before runtime integration, qualify a server-derived C01 scope, a consistent read of all applicable current rules, C03 private evidence and revocations, authoritative provenance admission, BE human identity and grant attribution, immutable review records, and the writer-level refusal contract. The fixture covers one requirement, uses injected authority, and does not qualify an all-requirements determination or a production verification lifecycle. Production monitoring and alert ownership, freshness schedules and access must be reviewed separately.

## Industry dispositions

| Domain | Production activation decision still required |
|---|---|
| Health and clinical | Jurisdiction-specific clinical authority, practitioner registration, sensitive records and governance. |
| Disability and NDIS | Service and provider applicability, worker screening and incident obligations. |
| Real estate and trust accounting | Activity and licence scope, custody and trust accounting controls. |
| Licensed trades | Work class, location, responsible practitioner and permits. |
| Food and hospitality | Premises and activity approvals, food safety and any alcohol requirements. |
| Education and childcare | Provider and premises scope, staff checks and safeguarding. |
| Legal and accounting | Professional authority, engagement scope, confidentiality and protected records. |
| International | Jurisdiction and cross-border applicability, privacy, records and provider readiness. |

These are review dependencies. Ordinary operations remain subject to existing permissions and do not establish regulated eligibility.

## Consolidated IND-01 through IND-04 dependencies

1. Verify ordinary operational coverage and activity/location binding for each business model.
2. Qualify site schedules, manager and assigned workforce authority, revocation and multi-instance command handling.
3. Establish independent stock-location approvals, reconcile legacy pools and movements, and qualify location-scoped staff grants and migration.
4. Extend hybrid amendment, cancellation, substitution, partial completion and staff UI qualification. Verify concurrent stock, booking and Finance ordering before broader integration.

All existing BE, regulatory, production, financial, privacy, infrastructure and full qualification gates remain open where previously recorded.

## Verification and checkpoint

Node [22.22.0](evidence/ind05/v22.22.0.tap) and [22.23.5](evidence/ind05/v22.23.5.tap) passed 20/20 each. Cases include expired and withdrawn evidence, superseded rules, scope mismatch, revoked verifier, AI or self approval, evidence and permission revisions, tenant refusal and source failure. The full durable scratch preflight could not pass on the available filesystem. No browser or integrated production-route qualification was performed. The sparse checkout retains existing checksums and verifies changed entries only.

Engineering inventory is `scripts/fixtures/ind05-eligibility.mjs` and `scripts/ind05-eligibility.test.mjs`. Publication adds this report, two TAP receipts, updates to the outstanding requirements register and capability matrix, and changed manifest entries.

Resume from the verified publication branch. The next bounded work is trusted C01/C03 snapshot adapter verification with multiple applicable rules and revocation ordering. Keep the writer fail-closed and require separate approval before any regulated activation.
