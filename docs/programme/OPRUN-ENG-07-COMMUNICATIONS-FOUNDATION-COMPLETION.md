# ENG-07 communications consent and approval foundation

The verified SEC-03 publication `9918d9a9c270f10f74b184091318827569999c82` on `claude/consolidated-engineering-acceptance-sec03` is the direct baseline. The accepted ENG-06 executable `80a3894eef168ec1c2d182be2768f48e7515349d` is an ancestor. The SEC-03 application, test and workflow trees match the accepted executable. ENG-01–ENG-06 remain accepted as engineering and SEC-01–SEC-03 are closed in that scope. [SEC-03](CLAUDE-SEC03-CONSOLIDATED-ENGINEERING-ACCEPTANCE.md)

Tested commit `ab90d080ba6cd24ee91efcaf0aefc889aef33566`. The commit carrying this report is the publication on `codex/accelerated-communications-foundation-07`. The branch is verified by GitHub readback at handover. [Changed files](evidence/eng07/changed-files.txt)

## Source and application assessment

| Source | Reviewed contribution |
| --- | --- |
| CP047 `724ba3af3b460fd215dee49eba5c3197cae5` | AU14 and AU15 research on commercial message sender and consent controls, opt-out and branded sender identity. |
| CP048 `dd0c6229dd215867e8717c3df5c063ea77fe699c` | C05 offline-draft scope, acceptance cases 01–20, distinct service and marketing purposes, suppression, human approval, and deferred telemarketing and recording restrictions. |
| CP049 `8b01bbca6239424a0948e7481629fcb0985bb483` | Readiness plan places C05 in offline controls and retains separate jurisdiction and provider gates. |
| CP050 `3c9e93a7e5db59b0949393126dc175c0c02b7a2b` | Existing integration inventory and pre-enable consent and provider-revocation investigation. |

The checkpoint copies were compared byte-for-byte against their preserved Git objects. The active tree already has marketing consent and suppression tables, campaigns, inbox approvals, scheduling and dispatch in `src/comms/service.js`, `src/comms/routes.js`, `src/channel-operations.js` and their server wiring. Those paths use the established consent and message vocabulary. ENG-07 adds only a private in-memory fixture with its own connection and no application adapters. The source research does not establish live legal applicability or provider permission. [Research archive acceptance](https://github.com/Umerfaizan92/Oprun/blob/f37f3555d5bdbc3a99bfadb71f6c473e244bc073/docs/programme/PRG06-FINAL-ARCHIVE-ACCEPTANCE.md)

## Traceability and fixture decisions

| C05 cases | Result |
| --- | --- |
| 01–05 | Explicit evidence source and opaque reference required for a grant. Inferred or missing evidence remains unknown. The lookup binds tenant, legal entity, contact, channel, sender, purpose and activity. Service and marketing are separate. This conservative fixture requires explicit evidence for either purpose. |
| 06–07 | Withdrawal blocks a previously approved draft. Entity-wide contact suppression or channel-specific suppression overrides all matching approvals and consent revisions. Suppression cannot be implicitly cleared. Both orders of overlapping requests and stale suppression writers are exercised on the single private writer. No concurrent production dispatcher is exercised. |
| 09–10 | Drafts bind a synthetic sender identity evidence reference. Actual sender verification and branded-ID registration remain provider and regulatory work. |
| 15–16 | AI and human drafts need a distinct authorised fixture approver. Approval binds the exact draft revision, content and delivery-context digest, and current consent revision. Revision changes and renewed consent require new approval. |
| 17–19 | Current caller authority is resolved before reads, writes and replay. Tenant and entity keys constrain reads, history and writes. No callback command or accepted callback consent source exists. Integration with revocable production sessions or delivery callbacks remains deferred. |
| 20 | The read-only assessment always returns `sendAuthorised: false`. The fixture has no destinations, provider credentials, dispatch methods, migration or startup registration. A static test checks tracked production source, schemas and deployment configuration. |
| 08 and 11–14 | Unauthenticated unsubscribe intake, DNCR checks, local call windows, stop-call integration and recording restrictions remain deferred. The isolated suppression operation models evidence only. |

Successful commands append immutable records carrying scope, actor, time, revision and command fingerprint. Exact authorised replays return the original record even after subsequent changes. Stale or changed commands cannot overwrite history. SQL rejects revision gaps, update, deletion, replacement and conflicting UPSERT on the trusted fixture writer. Fixture audit is not durable production custody or a proof of underlying legal authority.

## Verification

On Node 22.22.0 and 22.23.5, the foundation and accepted isolation successor passed 10/10 (eight C05 cases and two accepted successor checks), security 21/21 and harness 3/3. Manifest and secret scans passed. The initial development selection passed 8/8. The durable scratch preflight measured 43,630,592 bytes free against the 536,870,912-byte minimum. Full and manifest build profiles were not launched.

The existing CP108 historical assertion, ENG-06 11/12 result, accepted current successor, and SEC-03 observations are preserved. This package did not repeat full qualification below the durable scratch minimum or reuse earlier receipts as ENG-07 results. [Launcher and commit-bound evidence](evidence/eng07/)

## Deferred dependencies

Hosted CI, normal startup and deployment, provider verification and dispatch (including queue suppression rechecks), live contact and privacy handling, real sender and regulatory authority, authenticated roles at dispatch, authoritative source custody and recovery remain outside ENG-07. S2-O1–O3, S3-O1–O5, D1, programme D2, P1 and P1-C03-EXPORT, PRG08, O4, E19, ACT-LT, V-10, V-11 and other outstanding release gates are preserved. [Outstanding requirements](OPRUN-OUTSTANDING-REQUIREMENTS-REGISTER.md)
