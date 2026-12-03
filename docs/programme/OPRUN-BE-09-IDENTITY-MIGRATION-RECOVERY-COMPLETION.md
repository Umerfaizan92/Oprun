# BE-09 identity migration and recovery

Accepted BE-08 remote base `9ef0d684932e4d91dc134137faf2ab886dcfe7f2`. Isolated branch `codex/be09-identity-migration-recovery-20261203`. No conflicting reservation appeared in the checked refs or coordination records. Tested commit `1a500b51a1aba351642aca926998f8974d21b21f`. The publication commit containing this report adds documentation and evidence. Its verified SHA is supplied in the remote handover.

## Staging scope and recovery contract

- The loopback HTTPS harness exercises browser registration and authentication endpoints using the BE-08 pinned verifier. Session cookies use Secure, HttpOnly, SameSite Strict and host-only prefix attributes. Successful sign-in replaces the existing browser session token and removes the earlier token. POST endpoints require the exact origin, JSON and a matching random CSRF value. These are fixture endpoints. The temporary self-signed certificate is allowed only by the isolated test browser.
- WebAuthn challenges are bound to account, purpose, session where applicable, generation and expiry. The server rejects a modified RP hash and consumes a failed challenge. Scope, role, revision and requester separation are checked for approval and the receipt retains the actor, credential and generation. Old sessions fail after replacement.
- A pending case gives no authority. Ed25519-signed synthetic evidence binds case, subject, realm, tenant, replacement scope, provenance and timestamp. The test harness supplies a separate proof authority and a case-specific rationale before each challenge. Invalid or unavailable proof stays pending. Each phase consumes a distinct verified WebAuthn approval. The investigator and approver must be different active human identities with the appropriate fixture duty. The final decision rechecks both roles, credential validity and identity generation. A transaction revokes old credentials and sessions and creates one short-lived single-use enrolment authority. Replay and competing calls cannot produce another grant. The immutable history records both actors, intent and ceremony IDs.
- Recovery administration is a synthetic control plane called by the rehearsal, with browser ceremonies via HTTPS. It has no production route or external proofing. A code, email, SMS, shared operator key or unsigned reference cannot replace the proof and two approvals. The final token is disclosed once to the test caller and is stored hashed. Lost token response leaves the fixture closed. Actual verified delivery and proofed lost-response handling need independent policy.
- The synthetic Founder enrols a second virtual device, operates in parallel with a separate synthetic legacy path, retires that path, then restores it after a simulated failure of the staged identity. The legacy path never yields an individual session or approval. Employee officer decisions stay individually attributable. This is a rehearsal of control sequencing. No actual Founder account, production legacy sign-in or emergency bypass is wired into it.

## Per-writer migration matrix

| Writer family | Migration prerequisite |
| --- | --- |
| Founder and scoped operator sensitive routes | Replace ambient key authority per route with individually verified identity, permitted action and fresh scoped step-up. Preserve legacy access until the Owner approves evidence, denial testing and rollback. Emergency access needs separately governed identity proofing and audit. |
| Subscriber owner and approved workforce/finance writers | Revalidate active membership and tenant at mutation, role, purpose and expected revision. Verify cross-tenant, stale-session and direct API refusal. Qualified human approval is additional to existing business controls. |
| AI recommendations and execution | Preserve provenance and proposed action scope. A separate human approval receipt is required where policy calls for one. Machine execution must revalidate scope and stay within allowed task boundaries. |
| Background and scheduled workers | Individually scoped service identities, current lease binding, trusted writer checks, idempotent replay and revocable grants. Do not use a human credential. |
| Provider callbacks | Authenticated provider, account/version binding and narrowly defined resource effect. Signed provider evidence is never human approval. Preserve checkout and reconciliation gates. |
| Maintenance, schema, backup and restore | Dedicated privileged roles, exact file/database custody, independently witnessed scope and restore evidence. Direct database access and writer cutover remain separate qualification. |

## Attended Owner and reviewer checklist

- With approved test identities, run enrolment, sign-in, step-up and logout on Android and iOS mobile browsers and Windows and macOS desktop browsers. Record exact browser and OS versions. Include fingerprint and face verification where supported, hardware keys, and a synced passkey across two approved devices.
- Test loss of one authenticator, old-session rejection, revocation of the lost credential and replacement using a surviving device. Test total-device-loss identity proofing, investigator/approver independence, challenge expiry, claimant delivery and refusal of recovery shortcuts.
- Rehearse Founder emergency access, parallel sign-in, failed cutover and rollback. Verify the legitimate Owner can retain and recover access before approving retirement. Have the reviewer retain timestamped redacted results and identify remaining failure modes.
- These are future attended gates. No actual devices, personal documents, external messages or live credentials were used. Unrelated development need not wait for the attended gate.

## Verification and remaining gates

```bash
npm ci --prefix scripts/fixtures/be08 --ignore-scripts
PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright TMPDIR=/dev/shm node --test scripts/{be09-identity-migration,be08-passkeys,be07-human-identity}.test.mjs
```

Focused checks passed 7/7 on Node 22.22.0 and 22.23.5. Pinned Chromium 151.0.7922.34 exercised the loopback TLS harness, alongside the BE-08 and BE-07 focused regressions. Tests cover challenge expiry and replay, wrong RP hash, CSRF and origin refusal, expired enrolment authority, foreign and self approval, revoked officer refusal, sequentialised competing fixture decisions, invalid proof, immutable lineage, old-session refusal and simulated rollback. The RP-hash test alters a browser assertion and demonstrates server refusal. Multi-process operation, real identity proofing and physical devices remain open. Durable scratch remained below 512 MiB. Full qualification and hosted CI were not run.

Engineering files are scripts/fixtures/be08/passkeys.mjs, scripts/fixtures/be09/http.mjs, scripts/fixtures/be09/recovery.mjs and scripts/be09-identity-migration.test.mjs. Publication adds this report and the two TAP receipts under evidence/be09, updates both programme registers and regenerates SHA256SUMS.txt.

Preserve BE-01 unkeyed and all-writer idempotency and qualified concurrency, BE-02/03 historical custody and uncertainty, BE-04 independent provider proof and production release, BE-05/06 legal-hold and complete export and streaming, BE-07/08 D1 human enrolment and trustee verification, and BE-09 attended cutover and operational rollback. Existing D1, D2, P1, P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10, V-11 and all activation dependencies remain open. Founder, AI Workforce and Showroom remain unpublished.

Recommended next assignment is a bounded synthetic service/product/hybrid industry-operations package. Reuse approved activity and location context and reconcile workflow gaps before any regulated activation or provider work.

[BE-07 writer inventory](OPRUN-BE-07-HUMAN-AUTHENTICATION-COMPLETION.md) · [BE-08 WebAuthn verifier](OPRUN-BE-08-WEBAUTHN-SECURE-RECOVERY-COMPLETION.md) · [BE-04 financial boundaries](OPRUN-BE-04-FINANCIAL-RECOVERY-COMPLETION.md)
