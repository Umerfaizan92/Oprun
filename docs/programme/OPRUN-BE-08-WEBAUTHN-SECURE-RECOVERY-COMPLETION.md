# BE-08 WebAuthn and secure recovery

Accepted BE-07 remote base `253636f5f23c70d590671a019dc1cac60e80dd08`. Isolated branch `codex/be08-webauthn-secure-recovery-20261203`. No conflicting reservation appeared in checked refs and coordination records. Tested fixture commit `451ce0449ef3e2299aed5b1cac7ef6efc38b78c3`. The publication commit containing this report adds documentation, test receipts and the checksum manifest. The remote handover supplies its verified SHA.

## Dependency and security inventory

The staging fixture uses `@simplewebauthn/server@14.1.0`, MIT, from the SimpleWebAuthn project. The registry reports Node >=22 and package metadata modified on 2026-11-06. The fixture has its own manifest and lockfile. Root application dependencies and startup are unchanged. The registry and lockfile agree on the pinned tarball integrity:

```text
sha512-HPRRBR4Vzr45+RVvbmf6JuCfGdYYcSs4Pnnnp9YSY2IABa4JKnG+wxybczoB7rmdLCOMS/mbBa2ZL/Bcz58UlA==
```

Clean lockfile install used npm ci with scripts disabled. The npm advisory feed returned zero vulnerabilities for the fixture dependency tree at this checkpoint. This is point-in-time coverage of that feed. Monitor upstream releases, GHSA and npm advisories. Review dependency and lockfile changes, verify licence and provenance, and require the pinned-browser and dual-runtime regressions before upgrades. Requalify immediately if a relevant verifier advisory appears. [Upstream](https://github.com/MasterKale/SimpleWebAuthn) · [Audit receipt](evidence/be08/npm-audit.json)

## Executable behaviour

| Area | Verified in isolated staging | Remaining gate |
| --- | --- | --- |
| Enrolment and identity | Server-seeded synthetic realm and tenant, one-use bootstrap bound to account, standard browser create/get, multiple authenticators, verifier-enforced user verification. Later enrolment requires a fresh session. | Real ownership proofing, approved RP and origins, session/HTTP deployment policy, multi-device recovery and physical authenticator qualification. |
| Authentication | Server-issued one-use SQLite challenges bound to purpose, account and generation, and to the authenticated session for privileged operations. Verifier uses exact localhost RP and configured loopback origin. Session tokens are random and stored hashed. | Transport and persistence qualification in the actual isolated application staging stack. Current browser harness uses intercepted loopback pages with direct server-library calls. |
| Browser refusals | Signature alteration, wrong origin, expired and replayed challenge, foreign subject and credential substitution, and missing UV all fail. Browser refuses an invalid RP request. Delayed assertion after revocation fails and new challenges exclude the revoked key. | RP mismatch was exercised as browser refusal. A separately crafted server-side negative RP-hash assertion and physical devices remain unqualified. |
| Counters and synchronisation | Retains verifier-returned counter, device type and backup state. Uses upstream verification, including its supported zero-counter behaviour, and rechecks stored counter before commit. It does not assume every authenticator increments. | Actual synchronised-device rollover and physical authenticator compatibility remain unverified. |
| Recovery | Authentication on an independent surviving virtual authenticator allows revocation of the lost one, invalidates old sessions and permits replacement through a fresh session. Last/self credential revocation is refused. A hashed, scoped, one-use recovery referral records pending proof and grants no session or credential. | All-devices-lost proofing and privileged dual-control recovery remain pending. No contact code, machine key, shared key or operator assertion can promote the referral. |
| Human approval | A new verified browser assertion, scoped to the action and revision, requires a fresh individually authenticated session. Commit rechecks role, tenant, realm, requester separation, expiry and revision. Immutable actor and credential evidence and a unique action receipt prevent duplicate effects. | Actual route integration, operational evidence retention and managed step-up policy require independent acceptance. BE-04 remains separate, including its two-person financial recovery contract. |
| Founder staging and rollback | The synthetic Founder uses a controlled bootstrap, rejects unrelated/shared authority, adds a second authenticator and recovers from loss of one. Suspending the staged identity invalidates its session and disables its sign-in. | No actual Founder or existing legacy authentication was exercised in this fixture. The legacy application path remains intact by isolation. Staged dual access and operational rollback still require Owner-approved proofing and independent rehearsal. |

## Writers and governance

Carry forward the BE-07 writer inventory. Individual human approvals are candidates for operator billing decisions, sensitive role changes and owner-authorised finance/workforce actions after qualification and per-route review. Queue, scheduler, provider, storage and backup writers require separate narrow service principals and auditable scopes. AI may recommend but has no individual human approval principal. The fixture adds no production route, startup wiring or enabled authentication mode.

## Verification and changed files

Node 22.22.0 and 22.23.5 each passed 6/6 focused checks with Playwright 1.62.1 and pinned Chromium 151.0.7922.34, revision 1234. The browser subtest exercises virtual authenticator registration, authentication, recovery, revocation, human approval and fixture suspension. BE-07 regressions remain intact. Initial browser harness failures and corrected receipts are preserved. Virtual validation does not qualify physical devices or production sign-in. Durable scratch remains 9,371,648 bytes against 536,870,912 required. Hosted CI and full qualification were not run.

```bash
npm ci --prefix scripts/fixtures/be08 --ignore-scripts
PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright TMPDIR=/dev/shm node --test scripts/{be08-passkeys,be07-human-identity}.test.mjs
```

Engineering files are scripts/be08-passkeys.test.mjs and scripts/fixtures/be08/passkeys.mjs, package.json and package-lock.json. Publication adds this report and receipts under evidence/be08, updates the outstanding requirements register and capability matrix, and regenerates SHA256SUMS.txt.

Next bounded assignment is attended staging of proofed recovery and individually attributable operator cutover, including separate investigator and approver, physical and synchronised devices, approved RP/origin and emergency and rollback drills. D1, D2, P1, P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10, V-11 and all existing gates remain open. Founder, AI Workforce and Showroom remain unpublished. No regulated or financial recovery workflow was activated.

[BE-07 identity and writer inventory](OPRUN-BE-07-HUMAN-AUTHENTICATION-COMPLETION.md) · [BE-04 constraints](OPRUN-BE-04-FINANCIAL-RECOVERY-COMPLETION.md) · [BE-08 receipts](evidence/be08/)
