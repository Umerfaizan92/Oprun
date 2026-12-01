# CP097 WI-17 writer inventory

Source line numbers refer to accepted application baseline 8703ca4. A Node 22 Acorn AST scan parsed 166 tracked src JavaScript modules and extracted SQL literals and template literals, including multiline SQL. It found 53 static DML hits against the identity-sensitive names below. The scan flagged 193 nonconstant prepare/exec arguments for follow-up, including schema introspection, generic SQL composition and DDL. That count is not a count of extra identity writers. Trigger instrumentation covers committed writes to the declared parent tables regardless of how SQL is constructed. Static call-path coverage and every dynamic writer have not been independently exercised.

| Path | Classification and coverage rationale |
| --- | --- |
| server.js:2673,3994; business-ops.js:36 | Registration and worker creation are material. The initial organisation, user and membership are created before a roster exists. Offshore creation contributes to the complete universe. |
| server.js:3942,4281,4327; team-accounts.js:63,103 | Status, linked user, work rights and privacy submission are material. Contact, scheduling and progress fields alone do not affect the roster. The existing team-removal worker SQL was executed by an independent synthetic DB connection. |
| business-ops.js:47 | Offshore acknowledgement is material where the optional worker columns exist. It is never used as proof of eligibility. |
| saas-platform.js:256,257,288; db.js:2009 | Erasure and document deletion are privacy/deletion boundaries. Legacy work-rights metadata and retention stamps conservatively stale the roster. No new verification or legal-hold writer. |
| saas-platform.js:860 | Contact and role label changes are non-material under the worker-ID roster and cannot establish identity continuity. |
| server.js:3889,4000,4047,4104,4236,4284,4287,4314 | Compliance and document mutations are material. Document writes advance the parent worker tenant clock. Worker deletion also advances the worker tenant clock if a cascaded child can no longer resolve its parent. No document content or route is added. |
| c03-evidence.js:129,131,138 | Subject, evidence identity and evidence revision writes are material once the accepted C03 schema exists at installation. Later schema changes require revalidation. |
| team-accounts.js:51,62,101,102 | Membership role/removal/admission are authority events. New users do not retroactively revive prior authority. |
| server.js:2734,2742,2749,3169,3173,3179; team-accounts.js:87,106 | Authentication and contact verification metadata are not identity matching inputs. Live session/account checks remain separate. |
| server.js:2799,2802 | Tenant and account deletion are P1 boundaries. Actual installed historical identity records can restrict deletion through foreign keys. There is no production installer or cleanup policy. |
| server.js:2971,3068,3572; finance/routes.js:93 | Branding, address presentation and timezone are non-material to the worker-ID roster. Organisation status is material and ends tenant authority periods. |
| module-rules.js:82,87; onboarding-proposal.js:152; workspace-activation.js:84 | Module preferences are non-material, not a source of identity authority. |
| preview-seed.js:19,41,44 | Preview-only tenant, account and membership creation. Private identity service is not installed by preview startup. |
| Database-driven account status, membership upsert and FK cascade | Material or privacy/deletion boundary, with account loss fanning out through all recorded periods. Trigger coverage and exact instrumentation are required on authorised connections. |

The runtime verifies the entire main-schema trigger list and all TEMP objects, as well as exact identity DDL and the clock guard, inside the identity write transaction. Missing/altered/added trigger definitions make the service unavailable. Ordinary application writes do not run the service. Attachments are refused. Baseline trigger fingerprint is enrolled by the authorised fresh test installer. Production enrollment of a trustworthy baseline and raw clock-access exclusion remain D1 work.

The static scan is reproducible by invoking Node 22 with `--expose-internals` and parsing tracked source with `internal/deps/acorn/acorn/dist/acorn`, traversing Literal/TemplateLiteral nodes and .prepare/.exec call arguments. Check all relevant unresolved nonconstant arguments, indirect migrations, import and restoration paths, and run every real writer in a fully wired implementation before assigning WI-17 complete.
