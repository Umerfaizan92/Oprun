# Assignment 2374.11 local checkpoint

Worktree OPRUN-LEARN-2374 continues commit 7823c1cfd9edefb051e0c51408e1002ef69acb75 with the sole-participant rejoin correction preserved. The checkpoint covers the remaining functional modules and security safeguards. Production remains on hold.

## Meetings

Run one application process. The live room registry, admission queue, peer secrets, signalling, transcription rounds and individual consent exist only in that process. Restarting drops these and resets transcription. Meeting metadata, attendance and saved lines persist in SQLite. A crashed process can leave incomplete attendance timestamps. Multiple replicas cannot exchange room state. A shared database or sticky routing alone cannot coordinate different participants. The browser mesh supports up to six participants. Browser-to-browser media can require TURN. No live TURN, NAT, carrier, multi-instance or production capacity qualification was performed.

Custom policies need meetings.read plus the applicable join, create, manage, invite or transcript action. Creation and hosting are limited to owner, admin, manager, director and super_admin. An organiser who loses that authority cannot continue managing through an old peer. Management controls admission, termination and the transcription switch. Guest links also require invite permission. Saved transcript access requires management authority or staff attendance and transcript permission. Deletion requires management and transcript permission. Guest links allow requesting admission only. Admitted guests can see live captions and can opt in for themselves.

Each consenting browser must support on-device recognition. No cloud fallback is selected. The server checks the declared local mode, current transcription round and a peer-bound consent credential. It cannot attest to a third-party browser implementation. Withdrawal stops local capture immediately and invalidates the server credential when received. Prior lines remain until deleted. Participants should avoid capturing bystanders or other speakers through an open microphone. Browser qualification uses fake devices and a simulated recognizer. It does not test real language packs or transcription accuracy.

Zoom and built-in invitations use subscriber transports. The synthetic test preloads comms-loopback, uses encrypted tenant credentials and checks provider acceptance and refusal. Acceptance does not establish delivery to a handset or inbox.

## Applicant privacy

The optional AI choice is stored separately. Older applications lack opt-in. The applicant message, availability, suburb and role title can be sent to generate a draft for human review. The summary cannot change disposition. File removal precedes row deletion. If removal is incomplete, retry using the retained row. Filesystem operations cannot be rolled back with SQLite. DOCX checks cover bounded ZIP structure, checksums and the main OOXML parts. Unsupported packages include encrypted or ZIP64 archives and some nonstandard Word variants. This is not a malware scanner.

## Data and support

Custom imports require migration.read and migration.import as well as the existing entity role. Preview and commit cover workers, work orders and finance entries. Commit reanalyses inside an immediate transaction. The migration.export action cannot override the subscriber-owner requirement. JSON and single-table CSV cover the explicit EXPORTS allowlist in src/saas-platform.js. Exclusions include file contents, private workforce evidence, secrets, complete finance and stock ledgers, provider data and backups. Applicant records and meeting transcripts are outside this export.

Public case tracking uses the X-Case-Access header. Attachments use the access_token form field. An authenticated reporter in the originating organisation can also access their own case. Case email alone cannot authorise either operation. The private key is shown once. Approval and revocation use conditional writes with audit inside the transaction. Operator reads check the requesting operator, expiry, scope and revocation in the same transaction as the data read and audit.

## Reproduction

Run the commands separately from the isolated worktree. The local environment used Node 22.22.1, npm 9.2.0, better-sqlite3 12.4.1 with SQLite 3.50.4, Playwright 1.62.1, Chromium 151.0.7922.34 and axe-core 4.14.0 on Ubuntu 26.04.1 LTS under WSL2 x86_64. The worktree reused the existing development node_modules via a symlink. The lockfile promotes the existing saxes parser and its xmlchars dependency to runtime use. No dependency installation was required.

The SHA-256 of package-lock.json is `f3ace3e9b9fc980d4784a7cc141c14b06da49a9e1eed556fa224af0ad2f3bb8f`.

- node --test --test-concurrency=1 scripts/meetings*.test.mjs
- node scripts/test-meetings-ui.mjs
- node scripts/test-2374-responsive.mjs
- node scripts/qualification-2374.mjs
- node scripts/saas-platform.test.mjs
- node --test scripts/support-concurrency.test.mjs
- node --test --test-name-pattern='support requires|ordinary business identity|AUD-03' scripts/two-portal-security.test.mjs scripts/billing-ops.test.mjs

The support concurrency test uses two independent SQLite connections in worker threads with synthetic route identities. The portal test separately checks identity enforcement.

## Subscription, mobile and security review

The prior 3/3 targeted results cover expired-trial attention, separation of subscriber and platform identities with tenant-specific complimentary access, and scoped support access. Founder-only commercial controls remain behind the operator guard. The subscription policy, add-ons, billing operations and entitlements source files are unchanged. A separate in-memory test applied the existing AI gate to hiring advert generation and applicant summaries. An expired trial and an exhausted monthly allowance were denied. An active trial in a different tenant retained access. These checks used no live payment, provider or refund operation.

The responsive test covers the public application, applicant dialogs with and without opt-in, private support key lookup, the meetings page and in-call consent controls at 320, 390, 820 and 1440 CSS pixels. It exercises touch and keyboard input, minimum 44-pixel targets for the selected controls, horizontal overflow, error feedback and scoped axe WCAG A/AA checks. It verifies that withdrawal aborts the active simulated recognizer and that late results generate no transcript request. The application card follows the selected theme, and the case tracking disclosure and key visibility control have larger touch targets.

The earlier mobile evidence covers public guide fallback, association behavior without signing identifiers, private offline cache exclusions and browser layouts. Automated Chromium checks do not establish full accessibility conformance. Native builds, physical devices and store acceptance remain outstanding.

## Evidence and remaining work

The local evidence root is `~/OPRUN-QUALIFICATION`.

- `AUD-LEARN-2374-chUGuj` preserves the original Zoom HTTP 409 and WebRTC frame progression failures, rejoin regression and mobile readiness results.
- `AUD-2374-continuation-UwdKEL` contains the corrected meetings backend 4/4, three-party Chromium playback and guest rejoin, governance, hiring, migration, support concurrency and billing results.
- `AUD-2374.11-nHEnhh` records the final environment, scoped review, browser results, entitlement checks, candidate patch, checkpoint identifiers and SHA-256 inventories. The earlier evidence directories remain separate and unchanged.

The frame check now waits for live, playing tracks and decoded frames before comparing both video time and frame count. Meeting credentials are rechecked against active membership, role, session and permissions. The support race tests cover conflicting decisions, immediate revocation, expiry and audit attribution. The recruitment deletion test checks failure reporting with an unexpected document location and verifies successful retry. These are bounded local results. A verified integrity manifest does not renew the separate signed production isolation attestation.

**Learn is BLOCKED — authoritative requirements unavailable.** The original Learn and PRO-06/PRO-07 records were not recovered. Existing onboarding and NEW-04 qualification are preserved separately. No Learn implementation or acceptance is inferred.
