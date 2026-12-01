# WI-06 and WI-17 implementation-phase writer checklist

This checklist consolidates CP094A §J with prior verbatim statement coverage in CP091A. CP095A does not execute application routes or modify their writers. For each path, confirm the current line reference, classify the fields changed, prove the local roster/authority revision changes only when required, exercise all supported transaction and bulk variants, and check that ambiguous instrumentation denies identity review while ordinary writes still work.

| Domain | Remaining CP094A source inventory | Required implementation evidence |
| --- | --- | --- |
| Registration and workforce | `src/server.js:2673,3942,3994`; `src/business-ops.js:36`; `src/saas-platform.js:860` | Confirm tenant scope, insert, link, unlink, status, archival, re-entry and employment/contractor changes. Scheduling-only and unrelated payroll fields do not move the identity revision. |
| Membership | `src/team-accounts.js:51,62,102` | Role change, removal and invite acceptance. Reused IDs must not revive a closed authority incarnation. Test member updates, delete/reinsert and any replace/upsert path. |
| Account | `src/server.js:2734–2749,2802,3169–3179`; `src/team-accounts.js:87,101,106` | Material identity and account status effects fan out across affected tenants. Password reset, MFA, login tracking and other authentication metadata do not become identity links. Validate actual lifecycle and deletion paths under P1. |
| Compliance and documents | `src/server.js:3889,4000,4047,4104,4236,4284–4287,4314` | Requirement setup, updates and reset/reseed, document setup, application and self-service uploads, review and removal. Preserve opaque revisions and exclude paths and content. |
| C03 evidence | `src/c03-evidence.js:129–142`, especially `c03_subjects` | Confirm subject creation, evidence identity and revision affect only the relevant lawful scope. Exercise all writes including replay. |
| Privacy and retention | `src/saas-platform.js:218–264`, especially `:257`; `src/db.js:2009` | Restrictions, unresolved status and approved suppression must disable positive reliance. Existing hold fields do not imply an authorised hold writer. Erasure and retention remain P1. |

Check the exact expected schema and trigger set for every covered table. Test missing, changed, and extra trigger definitions, runtime privilege boundaries, interrupted changes, and integrations that can write outside the approved paths. The fixture checks two tables only and does not demonstrate real writer coverage.
