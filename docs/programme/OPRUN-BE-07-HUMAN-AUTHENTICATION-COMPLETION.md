# BE-07 human authentication and trusted writers

Accepted BE-06 remote base `c8083c238d58e6624d2f697b5ecaaca8ffd7a352`. Isolated branch `codex/be07-human-authentication-20261203`. No conflicting reservation appeared in checked refs and coordination records. Tested fixture `af16df24314b97ba281848890c8d2ae8abce403f`. The commit containing this documentation and manifest is the publication commit named in the remote handover.

## Identity architecture and current boundary

| Principal | Existing evidence | Required target |
| --- | --- | --- |
| Founder and executives | src/server.js operator sign-in checks shared admin secret and TOTP where enforced and issues an expiring operator token. requireAdmin accepts that token and retains the configured legacy key path where MFA is not required. Token revocations are recorded. This boundary is not proof of individual Founder attribution. | Named human identities, separate Founder-specific authority and individually revocable sessions. Emergency access is separately governed and attributable. |
| Oprun Central management and employees | src/platform-identity.js has individual platform accounts, sessions, permission grants and platform audit. Founder authentication is a separate delegated guard. | Explicit department grants, phishing-resistant step-up, temporary expiry and individual offboarding on every writer. |
| Subscriber owners, employees and contractors | requireSaasUser resolves an expiring session cookie, active user and active server-side membership. src/staff-access.js and route-level checks refine permissions. | Distinct tenant membership and roles with immediate generation-based withdrawal. Subscriber authority cannot become platform authority. |
| AI agents | workspace approvals and automation code carry recommendation context and approval metadata. | Separate job/AI principal and provenance. Recommendation, draft and later independently attributable human decision are distinct. |
| Background and service principals | Job queue, scheduled server operations and integration adapters run inside privileged application or infrastructure contexts. | Named service principals, narrow task/tenant bounds and revocable credentials. A machine credential never authenticates a human approval. |
| External providers | SDK and webhook paths use provider credentials and account/tenant association. BE-03/04 retain unresolved custody boundaries. | Provider identity scoped to account, version and permitted callback effect. Provider authentication gives no human or subscriber authority. |

## Trusted-writer inventory

This is a source inventory of observed writer families. Complete route, infrastructure and live service inventory remains D1 and V-11 work.

| Writer and source | Identity, authority and scope | Revocation and attribution gap |
| --- | --- | --- |
| SaaS routes, src/server.js, src/saas-platform.js and src/pipeline.js | Cookie session and active membership constrain tenant writes. Owner and staff guards serve different routes. | Logout/session expiry and membership state matter. Review direct routes and every service entry against mutation-time authority. |
| Finance and stock, src/finance/routes.js, src/c02-commands.js, src/legacy-command-receipts.js | Route-authorised tenant identity and role with scoped commands and audit records. | Preserve accepted idempotency. Verify every legacy and administrative entry point and human attribution separately. |
| Operator services, src/platform-identity.js, src/operator-console.js and src/platform-pay.js | Platform session, named grants and scoped billing/custody authority. Some admin writers still use requireAdmin. | Platform audit can name an individual account. Shared Founder authority and legacy admin endpoints need explicit per-writer migration. |
| Workforce and C03 evidence, src/c03-evidence.js and C03 schema modules | Private owner and approved configuration boundaries. Isolated writer controls and startup fences. | Trusted writer census and production writer cutover remain gated. Preserve V-10, V-11 and ACT-LT. |
| AI and automation, src/automation and approval routes | Service runtime produces recommendations, drafts and job effects subject to existing approvals. | Map machine identity, task owner and exact human approval receipt to each effect. Ambient process identity is insufficient. |
| Worker queue and schedules, src/job-queue.js and src/server.js | Background workers claim jobs with application credentials. Schedulers can initiate backup, reconciliation and account lifecycle writes. | Qualify service account, tenant binding, lease validity, initiator attribution, credential revocation and shutdown. Time-triggered actions need independent authority records. |
| Provider callbacks, src/payments.js, src/platform-pay.js and communications adapters | Provider authentication and version/account/resource binding authorise narrowly defined callbacks. | Preserve independent receipt evidence and key rotation. A signed callback is service evidence only. |
| Database maintenance and startup, src/db.js and schema installers | Process filesystem access and database connection control schema and writes. | Privileged SQL and direct file access bypass HTTP guards. Enumerate deployment/runtime identities, constrain writable access, record approved migration identity and preflight. |
| Backup and restore, src/reliability/backup.js and scripts/restore-database.mjs | Process or storage credentials can create copies and a restore operator can write a database file. | Require independent custody, role and restore receipts plus quarantine and session/queue reconciliation. |
| Administrative scripts and home-grown integrations | Local filesystem administrator or runtime secrets may allow direct reads, writes or provider access. | Enumerate packages, bootstrap and service commands by launch identity and audit support. Unqualified direct paths stay outside trusted-writer acceptance. |

## Executable synthetic foundation and approval contract

The dedicated SQLite fixture models individual human accounts and realm/tenant binding, administrator step-up to invite employees, single-use invitations, fixed least-privilege employee enrolment and individual suspension. Invitation consumption rechecks issuer authority. Sessions carry a revocable generation and expire after a short fixture interval. Proofs are single-use, time-bound and bound to person, credential, purpose and challenge or command. High-entropy tokens and hashes use standard Node crypto primitives. Application identity databases are refused.

The proof adapter is deliberately a test seam. It consumes a synthetic user-verification receipt from a trusted fixture registry. The baseline has no WebAuthn verifier dependency. No actual authenticator attestation, relying-party or origin validation, phishing-resistant factor or delivery channel was qualified. Use a maintained WebAuthn server library and browser WebAuthn APIs in the next assignment. Require one-time challenges, exact expected origin and RP ID, user verification, replay-safe registration/authentication and clear handling of counters and multi-device passkeys. Integrate secure recovery and verified contact channels only after independent review. Email or SMS verification alone cannot enrol or elevate a Founder.

A recovery code requires fresh synthetic step-up to issue. A code is stored only as a hash, is scoped to the individual and session generation at issue, expires and can be consumed once. Redemption records a referral and grants no credential or session. The fixture does not guarantee per-device management or production recovery.

Approval checks the current session, active role, realm and tenant, different requester, expected revision, deadline, scope and fresh synthetic step-up bound to the specific command. The receipt is immutable and records actor, revision, scope, rationale and proof ID. Exact replay returns the original committed result only with current authority. Changed input, invalid revisions, revoked users, machine and AI principals fail closed. Approval and proof consumption share one transaction. The fixture does not modify BE-04's separate verified-evidence and two-person rules.

## Founder migration and employee lifecycle

1. Establish ownership through an Owner-approved controlled procedure with independently documented identity verification and two authorised witnesses. Capture an encrypted enrolment receipt. Confirm current legacy recovery and maintenance access before attempting cutover.
2. In staging, qualify new individual accounts, trusted origin and RP ID, user-verifying passkeys and a second independently held authenticator. Test loss of one device, revoked credentials, emergency access and revocation. Verified contacts may assist recovery under policy. They grant no privileged authority.
3. Run both access methods under a time-bounded staged rollout. Preserve verified Owner access while migrating each operator writer. Measure audit attribution and denied direct paths. Keep machine bootstrap and recovery tokens outside human sign-in and constrain them to narrow, separately audited operations.
4. After the Owner and independent reviewer approve the cutover, phase out legacy human key authority, verify old-session invalidation and test rollback. No removal, rotation or real enrolment is authorised in BE-07.
5. Employees use authorised single-use invitations bound to intended realm, tenant, department and fixed least privilege. Role assignment and elevation require explicit review. Define temporary expiry outside fixture values, current session and device revocation at suspension/termination, and an append-only identity trace. Limit human workforce visibility to authorised roles.

## Verification and publication

Focused tests passed **15/15** on both Node 22.22.0 and 22.23.5. Tests exercise synthetic cross-tenant and platform separation, role escalation, stale and revoked authority, credential substitution, single-use enrolment, replay, expiry, recovery misuse, machine and AI refusal, self-approval and permission changes committed by a second SQLite connection. The second connection changes permission before resubmission. Production concurrency and real WebAuthn were not exercised. Existing platform-team, direct work-order and BE-04 fixture regressions also passed.

```bash
TMPDIR=/dev/shm node --test scripts/{be07-human-identity,platform-team,workorder-runtime-auth,be04-financial-recovery}.test.mjs
```

- Engineering files are scripts/fixtures/be07-human-identity.mjs and scripts/be07-human-identity.test.mjs.
- Publication adds this report and the two TAP receipts under evidence/be07, updates the outstanding requirements register and capability matrix, and regenerates SHA256SUMS.txt.
- The durable /tmp preflight still had 9,371,648 available bytes against 536,870,912 required. Full qualification was not run.

Next bounded assignment is the maintained WebAuthn verifier integration in isolated staging with synthetic authenticator/browser coverage. Obtain Owner approval for identity proofing, factors and emergency recovery policy, and independent approval of actual authentication, denial and rollback evidence before any production change. D1, D2, P1, P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10, V-11 and all existing release gates remain open. Founder, AI Workforce and Showroom remain unpublished.

[BE-04 financial recovery constraints](OPRUN-BE-04-FINANCIAL-RECOVERY-COMPLETION.md) · [Verification receipts](evidence/be07/)
