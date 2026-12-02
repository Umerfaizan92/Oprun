# Claude SEC-01: consolidated independent security acceptance (ENG-01 and ENG-02)

| Item | Value |
|---|---|
| Accepted baseline (CP109) | `eb1b7b5025c1ccdc99748b8befecb30ea4c741dc` |
| ENG-01 publication | `a8fd64356eae53acdd76471d264d2f9a727e5c76` (`codex/accelerated-engineering-foundation-01`) |
| ENG-02 tested commit (integrated candidate) | `2206305320558ff3341121b0f28b6969a0263ef3` |
| ENG-02 publication | `cbdae1f9f80051897338509f8e35a41193e1cef6` (`codex/accelerated-integration-security-02`) |
| Review branch | `claude/consolidated-security-acceptance-sec01` |
| Evidence | `docs/programme/evidence/sec01/` |

## Summary

**ENG-02's security corrections hold.** CP051 findings F01 to F08 are corrected. Each correction was re-checked by
independent negative tests and by reproducing the original failures on the ENG-01 baseline. No release-blocking
production security defect was found.

**ENG-01 has one material defect: it disables the production-mode tests.**

- **What changed.** ENG-01 changed the shared test-server helper (`scripts/test-server.mjs`) so that it always starts
  the server with `NODE_ENV=test`. This applies even when a test explicitly asks for `production`.
- **Effect on the full gate.** The established full gate now fails deterministically: 72/73 and 73/74 on both Node
  versions.
- **Effect on accepted tests.** Accepted PRG05A production-mode security tests fail on the candidate and pass on CP109.
  Other production-only assertions now pass without testing anything.
- **Why it was missed.** Neither ENG-01 nor ENG-02 ran the full gate; both deferred it because `/tmp` was too small.

**Recommendation: one consolidated, bounded correction package (§E).** It contains one blocking verification-integrity
correction and three small engineering corrections. Accept F01 to F08 as corrected, subject to that package and a
single re-verification.

## A. Provenance

### Remote and ancestry

- **Remote heads:** `a8fd643` and `cbdae1f`, read with `git ls-remote`.
- **Ancestry:** `eb1b7b5 → 85dacb4 → 97ae7f3 → a8fd643 → 2206305 → cbdae1f`. Each step was confirmed with
  `merge-base --is-ancestor`.

### Tested versus published trees

`saas`, `src`, `scripts`, `qa`, `.github`, `render.yaml`, `package.json` and `package-lock.json` have identical tree
hashes at `2206305` and `cbdae1f`. The tested executable tree equals the publication.

### Changed files

**ENG-01** (`eb1b7b5..a8fd643`):
- modified: `.github/workflows/ci.yml` and `visual.yml`;
- modified: `scripts/test-server.mjs`, `test-ui.mjs`, `verify-all.mjs` and `visual/session.mjs`;
- modified: `src/server.js`;
- added: `scripts/engineering-check.mjs`, `scripts/engineering-harness.test.mjs` and
  `qa/programme/current-route-inventory.test.mjs`;
- added: four programme documents and 48 evidence files;
- modified: `PROGRESS.md` and `SHA256SUMS.txt`.

**ENG-02 runtime** (`a8fd643..2206305`):
- 11 files under `src/` (backup-env, integration-runtime, integration-security, integration-transports,
  integration-webhooks, message-delivery, oauth-apps, object-storage, payments, platform-pay, server);
- `scripts/verify-all.mjs` (the live payment fixture);
- the new test `scripts/eng02-integration-boundaries.test.mjs`;
- `SHA256SUMS.txt`.

**ENG-02 publication** (`2206305..cbdae1f`): the report and 41 evidence files only.

### Preservation

- No historical test or evidence file was deleted or modified.
- The CP109 route inventory is unchanged (`current-route-inventory` 3/3 on both runtimes).

### Receipts

Fresh commit-bound receipts were produced by `engineering-check.mjs` on the clean candidate worktree (`verify/receipt-*.json`
and `selection/receipt-harness-*.json`). Each records the commit, tree, lockfile digest, Node version, `/tmp` on ext4
(`0xef53`) and the Litestream digest.

### Earlier receipts

The earlier ENG-01 and ENG-02 receipts record that the full gate was blocked at preflight, with under 50 MiB free in
`/tmp`. Their focused runs used shared-memory scratch.

### CP051 and CP052

F01 to F08 were assessed against the ENG-02 dispositions. CP051 and CP052 research was not repeated.

## B. ENG-01 verification infrastructure

| Area | Finding |
|---|---|
| OS-assigned ports | **Sound.** The port-0 listener is created only when `NODE_ENV=test`, an IPC channel is connected, a 64-hex readiness token is present and `PORT=0`. It binds `127.0.0.1` and reports the port over IPC. Production keeps `app.listen(port)`. |
| Test-only startup | **Defect SEC01-E1** (§E): `test-server.mjs` spreads `extraEnv` first and then forces `NODE_ENV:'test'`. Before ENG-01, `extraEnv` could set `NODE_ENV`. Probe `node-env-probe.mjs`: a server requested with `NODE_ENV=production` runs with `NODE_ENV=test` on `a8fd643` and `2206305`, and with `production` on CP109 (both runtimes). |
| Durable scratch preflight | **Sound.** Full profiles require `/tmp`, refuse tmpfs and ramfs, and require 512 MiB. They passed here on ext4. |
| Browser and dependency pins | **Sound.** Playwright and Core are checked against the lockfile, and a launch probe runs. CI pins Node 22.22.0 only; Node 22.23.5 is not in CI (observation O-4). |
| Commit-bound receipts | **Sound.** Receipts are created with `wx`, require a clean worktree, and record start and end commit and outcome. |
| Route-inventory successor | **Sound.** Literal route declarations are compared with CP109 `eb1b7b5` (more than 800), and the registry and worker-identity modules are kept out of `server.js`. CI fetches that object by SHA from a review branch (observation O-5). |
| CI workflows and caching | **Plausible but not executed.** The browser cache is keyed on the lockfile, and receipts are uploaded as artifacts. Hosted CI has not run; this is outstanding. |
| Browser race correction (`97ae7f3`) | **Stronger.** The test now waits for the role-change request to return OK and for the saved value to be shown, instead of a UI-only wait. |
| Production behaviour | **Unaffected.** The only production-path change in `src/server.js` is gated by `NODE_ENV==='test'` plus IPC. |
| Historical assertions | **Weakened by SEC01-E1.** |

**Tests affected by SEC01-E1.**

| Test | On the candidate (`2206305`) | On CP109 (`b90bedd` tree) |
|---|---|---|
| `scripts/workspace-adaptive-corrections.test.mjs`, test 3 | Times out at 30 s on both runtimes, deterministic in isolation (`probes/adaptive-corrections-*`) | Passes 3/3 |
| `qa/programme/prg05a-independent.test.mjs` "PRG-05A AI ranking …" | Fails: `ai_available` false where production expects true | Passes |
| `qa/programme/prg05a-reacceptance-independent.test.mjs` "AI-01/AI-02 on production servers …" | Fails | Passes |

The "production without flag" rows of the PRG05A gating matrix still pass, but only because the server is in test
mode, so they no longer test production gating.

The `verify-all` Stripe fixture now redelivers the identical event rather than a new session (observation O-6).

## C. ENG-02 independent security acceptance

### Baseline reproduction

`scripts/eng02-integration-boundaries.test.mjs` was run against the ENG-01 source (`a8fd643`): 0/7 on both runtimes
(`probes/baseline-eng01-*`).

- **F01 to F05:** genuine assertion failures.
- **F06:** baseline settlement errors propagate unhandled.
- **F07:** fails only because the baseline lacks the new `defer` parameter. I proved the baseline defect
  independently: `f07-probe.mjs` makes the applied-marker write fail.

| Tree | After the failed marker write | After retry |
|---|---|---|
| Baseline | Effect committed without the marker (1 effect) | Effect applied a second time (2 effects) |
| ENG-02 | Returns 503 with 0 effects | Exactly 1 effect |

### Results on the candidate

`eng02-integration-boundaries` passes 7/7, and the SEC-01 negative selection (`sec01-negative.test.mjs`) passes 6/6,
on both runtimes.

| # | Area | Source | Assessment |
|---|---|---|---|
| 1 | **OAuth ownership, corrupt credentials, callback binding, refresh and revocation (F01)** | `oauth-apps.js` `stored/resolve`; `integration-security.js` `begin/consume/stillAuthorised`; `server.js` `oauthAppBinding`, `handleIntegrationOAuthCallback`, `loadIntegrationBundle`, `persistIntegrationBundle`; `integration-runtime.js` refresh | **Corrected.** A corrupt workspace app resolves to unavailable, not to the platform app. Exercised on a live server: rotating the app secret, or removing the app, between authorise and callback gives "sign-in configuration changed" *before* any token exchange. Demoting the owner, or starting a newer flow, gives "invalid … start again". 0 connections were saved and no secret appeared in the logs. A refresh cannot overwrite `oauth_app` or `oauth_app_binding`. Persistence is a compare-and-set on `settings_json`. Rotating a platform app changes the binding and forces reconnection. Historical unbound platform tokens remain a compatibility boundary. |
| 2 | **Platform versus subscriber transport (F02)** | `integration-transports.js` `environment` | **Corrected, one correction (C-4).** `null`, array, unparsable, empty-key and disconnected owned settings all give 409. SMTP and the platform Resend keys are cleared. Platform-only Telnyx identifiers (`TELNYX_VERIFY_PROFILE_ID`, `TELNYX_CONNECTION_ID`) are still inherited by an owned transport. They are used with the tenant's API key, so the provider should refuse them, but the owned environment mixes platform identifiers. Legacy shared transport is unchanged by design. |
| 3 | **Backup credential pairs and primary isolation (F03)** | `backup-env.js` `activePair`; `object-storage.js` `storageConfig` | **Corrected.** Identical cross-family copies are accepted. These are refused: conflicting secrets, conflicts within a family, a secret only, and fuzzy names when a bucket is set. Fuzzy discovery without a bucket stays diagnostic-only and writes nothing to the environment. Primary storage is refused when it shares the backup ID, shares the backup secret, or when backup credentials are ambiguous. |
| 4 | **PayPal provider, tenant, order and decline binding (F04)** | `payments.js` `recordPaypalDecline` and route | **Corrected.** Wrong provider, wrong tenant, wrong order, missing order and already-paid payments are all unmatched. A reused verified event ID with different content is a duplicate and cannot retarget. Admission, transition, audit and outcome share one transaction. A notification failure after commit leaves the decline in place and returns 200 (notification recovery is outstanding). |
| 5 | **Platform Stripe and Square settlement binding (F05)** | `platform-pay.js` `providerAttempt`, `settleAttempt` and routes; `billing-ops.js` `settle` compare-and-set | **Corrected, one correction (C-3).** These do not settle: ambiguous attempts, metadata naming another invoice, a string amount, an attempt bound to another invoice, the wrong live/test mode, a Connect account, the wrong Square location and an ambiguous Square order. Three concurrent deliveries settle once. An async failure after payment does not downgrade. **Gap:** a second, different verified paid attempt on an already-paid invoice correctly does not settle again, but leaves no review record (attempt stays `created`, no error). A real double payment would therefore be invisible in the app. |
| 6 | **Asynchronous webhook failure (F06)** | Platform routes `try/catch` → 503 | **Corrected.** Transient errors return a generic 503. Redelivery after a post-commit failure reconciles only the recorded reference, without settling or sending the receipt again. The accepted PRG03 subscriber Stripe handler is untouched. |
| 7 | **Receipt ownership, atomicity and duplicates (F07)** | `integration-webhooks.js` `applyReceipts`, `queueReceipt`; `message-delivery.js` deferred alerts | **Corrected.** Cross-tenant events are not routed. A same-ID event with a different state or message cannot retarget an applied or pending event. Effects and the applied marker commit together, and notifications are sent after commit. Post-commit notification delivery has no outbox (outstanding). |
| 8 | **Callback host trust and explicit authority (F08)** | `checkOauthRedirect` (production requires hosts); `ownHosts` (no request Host in production); callback and TikTok host checks; store default `authorised=()=>!production` | **Corrected, checked by code review.** The unit tests cover `checkOauthRedirect` and the store's default denial. The production `ownHosts` and callback branches cannot run under the test server (always `NODE_ENV=test`, see E1); this is observation O-1. Hosted callback configuration is outstanding. |

**PRG03 and PRG02.** The accepted subscriber Stripe refund path and queue modules are unchanged in this diff. The full
gate's suites, which include their contract tests, pass apart from the single E1 failure.

## D. Consolidated verification

### Full and manifest profiles

`node scripts/engineering-check.mjs full` and `manifest` ran on the clean detached candidate `2206305`, on durable
`/tmp` (ext4, about 25 GB free), with fresh absolute receipts. Runner: `run-verify.sh`.

| Profile | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| `full` (73) | **72/73**: only `workspace-adaptive-corrections` test 3 timed out (E1) | **72/73**: same |
| `manifest` (74) | **73/74**: same | **73/74**: same |
| `harness` profile, receipt | 3/3 passed | 3/3 passed |

The failure is not environmental. It reproduces in isolation on both runtimes and is absent on CP109.

The 22.22.0 runs overlapped my development tests, so I reran the test in isolation (`probes/adaptive-corrections-*`).
It failed the same way. The 22.23.5 full and manifest runs, which had no overlap, also failed the same way.

### Targeted selections

| Selection | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| `eng02-integration-boundaries` on the candidate | 7/7 | 7/7 |
| Same test on the ENG-01 baseline (`a8fd643`) | 0/7 (expected) | 0/7 (expected) |
| SEC-01 negative selection | 6/6 | 6/6 |
| PRG05A production-mode AI tests: candidate / CP109 | 0/2 / 2/2 | 0/2 / 2/2 |
| `workspace-adaptive-corrections`: candidate / CP109 | 2/3 (timeout) / 3/3 | 2/3 / 3/3 |

### Reused evidence

ENG-02's focused, live, PRG03 and queue selections are covered by the full gate's live and suites stages on the same
tested commit, so they were not repeated separately. No full build was run on ENG-01 alone: E1 originates there, and
`a8fd643` shows the same `NODE_ENV` override.

### Not executed

Hosted CI (GitHub Actions) was not run, because it needs repository Actions permissions and minutes. It is recorded as
outstanding.

## E. Findings and disposition

| ID | Finding | Classification |
|---|---|---|
| **SEC01-E1** | `scripts/test-server.mjs` forces `NODE_ENV=test` over a caller's `NODE_ENV` (ENG-01). Production-mode suites are silently converted, the established full gate fails deterministically (72/73, 73/74), accepted PRG05A production security tests fail, and production-only branches (including the F08 host trust) cannot be exercised. | **Engineering correction required. Blocks acceptance of ENG-01 and qualification of the ENG-02 candidate.** Not a production security defect. |
| **SEC01-E2** | The ENG-02 boundary test and the production-mode PRG05A AI suites are not in any automated gate (`verify-all`, `engineering-check` profiles or CI). | Engineering correction required |
| **SEC01-E3** | A second verified paid platform attempt on an already-settled invoice leaves no review record. | Engineering correction required (non-blocking for security) |
| **SEC01-E4** | An owned transport still inherits the platform's `TELNYX_VERIFY_PROFILE_ID` and `TELNYX_CONNECTION_ID`. | Engineering correction required (low) |
| O-1 | The production host-trust branches of F08 are verified by code review only. | Production qualification dependency |
| O-2 | Integration operations are serialised by an in-process map. The compare-and-set protects persistence across processes, but refresh-token rotation across several instances is unqualified. | Existing architecture dependency |
| O-3 | Hosted CI has not been executed. | Production qualification dependency |
| O-4 | CI pins Node 22.22.0 only. | Non-blocking observation |
| O-5 | The CI route baseline SHA `eb1b7b5` lives on a review branch. It must stay reachable, or a tag or main must contain it. | Non-blocking observation |
| O-6 | The `verify-all` platform-Stripe redelivery now replays the identical event instead of a second session. The "different session" case is covered by SEC-01 test 5. | Non-blocking observation |

### Consolidated correction specification (one bounded package, no separate cycles)

1. **C-1 (E1).** Let callers control `NODE_ENV` in `scripts/test-server.mjs`. Do not tie the test readiness listener
   in `src/server.js` to `NODE_ENV==='test'`. Gate it on the existing IPC channel, the 64-hex readiness token and
   `PORT=0`; a real production process has no IPC parent. Add a harness assertion equivalent to `node-env-probe.mjs`:
   a requested `production` server must run as `production`.
2. **C-2 (E2).** Add `scripts/eng02-integration-boundaries.test.mjs` to a gated profile (the `verify-all` contract
   suite or `engineering-check contracts`), and add the PRG05A production AI selections (both tests above) to an
   `engineering-check` profile run in CI. Do not change any existing assertion.
3. **C-3 (E3).** When a verified paid event binds to an attempt whose invoice is already paid under another reference,
   mark that attempt for review (for example `status='review'` with a generic reason) and raise operator attention. Do
   not settle and do not refund.
4. **C-4 (E4).** In the owned transport environment, clear `TELNYX_VERIFY_PROFILE_ID`, `TELNYX_CONNECTION_ID` and any
   other platform-only provider identifiers, or source them from the tenant bundle.

### Acceptance after the package

The package is accepted when both of these hold:
- the full profile passes 73/73 and the manifest profile 74/74 on both Node versions, with fresh receipts;
- the PRG05A AI pair (2/2), `workspace-adaptive-corrections` (3/3), `eng02-integration-boundaries` (7/7 plus C-3 and
  C-4 assertions) and `sec01-negative.test.mjs` (6/6) all pass.

Only a targeted check of these items is then needed, not another consolidated review.

## F. Outstanding dependencies (retained)

**ENG-02 dependencies:**
- historical OAuth token migration;
- legacy shared-transport authority;
- historical payment reconciliation;
- provider account-version custody;
- post-commit notification recovery (no outbox);
- production callback configuration;
- provider sandbox qualification;
- backup custody and restore;
- hosted CI qualification.

**Earlier dependencies (unchanged):**

| Item | Scope |
|---|---|
| P1 | Privacy, deletion and export safeguards |
| P1-C03-EXPORT | Export failure with C03 rows |
| D1 | Production authentication and trusted writers |
| D2 | Purchase tax and valuation |
| PRG08 | Recovery, custody, reconciliation and durability |
| O4 | Infrastructure qualification |
| E19 | Legacy stock idempotency |
| ACT-LT | Identity transaction availability |
| V-10 | Human review quality |
| V-11 | Complete real-route writer coverage |

**Also preserved:**
- V3-1, V3-2, H-1, L-1 and the instrumented-migration requirements;
- the CP105 refinements, and R-107-1 and R-107-2;
- the CP102 durable gate at 3/4;
- Slice D production decisions (CP109 §12);
- all previously recorded activation and release gates.

## G. Acceptance disposition

| Item | Disposition |
|---|---|
| ENG-01 infrastructure | **Not accepted until C-1 and C-2.** Ports, scratch, pins, receipts, route inventory and the race fix are otherwise sound. |
| ENG-02 F01 to F08 | **Corrected.** Accept subject to C-3, C-4 and package re-verification. |
| Release-blocking production security defects | **None found** |
| Full established verification on the integrated candidate | **Failed** (72/73, 73/74 on both runtimes), solely because of E1 |

**Recommendation: one consolidated bounded correction package (C-1 to C-4), then a targeted re-verification.**

No production deployment, merge to main, live provider operation, production data access, credential disclosure,
destructive migration or expenditure took place. All credentials used were synthetic.

## Changed files (this review)

**Added:**
- this report;
- `docs/programme/evidence/sec01/`:
  - the runners: `run-verify.sh` and `run-selection.sh`;
  - the tests and probes: `sec01-negative.test.mjs`, `node-env-probe.mjs` and `f07-probe.mjs`;
  - the result directories: `verify/`, `selection/` and `probes/` (including `dev-initial/`).

**Modified:**
- `.claude/project-memory/PROGRESS.md`, through `npm run memory:task -- progress`;
- `SHA256SUMS.txt`, through `npm run manifest:update`.

No Codex-owned implementation file was modified. The publication commit and verified remote head are reported in the
hand-off message.
