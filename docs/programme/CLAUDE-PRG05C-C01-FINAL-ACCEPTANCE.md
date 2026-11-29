# PRG-05C-C01 N1–N5 corrections: final independent reacceptance (Checkpoint 056) — Claude

Reviewer: Claude (independent; did not write the implementation). Implementer: Codex, which keeps implementation ownership. Scope: N1–N5 only.

| Item | Value |
|---|---|
| Branch | `codex/prg05c-c01-refinements-20261129`, remote head `5b849450c32b3ba23dde2ca40230245c746e3e4f` (exact match) |
| Tested final candidate | `0d22405892a9d2fc0be63c7486db5b0037b3e44d` |
| Independent baseline | `b16ddc364e1fa468a4a80166402d066cb4d44589` (Checkpoint 054 acceptance; executable `5603ec1`) |
| Ancestry | `b16ddc3` → `0d22405` → `5b84945` (verified) |
| Review branch | `claude/prg05c-c01-final-acceptance-20261129`, from `5b84945` |

No runtime implementation was changed by this review.

## Disposition

**Overall: NOT ACCEPTED, because the mandatory N1 gate is not met.** There is one mandatory acceptance failure, **F1**: a removed or released *non-generated* pack identifier can be reassigned to a different activity through manual approval, with no identity review. Section 2 has the reproduction.

| Item | Disposition |
|---|---|
| **N1** permanent activity identity | **NOT ACCEPTED**. Every other N1 requirement passes (see section 2), including the original defect, which is closed. F1 must be corrected before C02. |
| **N2** location label privacy | **ACCEPTED** (heuristic; limits in O2) |
| **N3** registered jurisdiction before the first plan | **ACCEPTED** |
| **N4** recommendation and declaration separated | **ACCEPTED** |
| **N5** Add location capacity | **ACCEPTED** |

Apart from F1, every executable check passes on the exact candidate `0d22405` on Node 22.22.0 and 22.23.5:

- the 208-test matrix;
- my 4 new correction tests and 6 successor browser checks;
- all applicable browser suites;
- both builds, with one infrastructure rerun recorded in section 7;
- the tenant sweep, modules, site, smoke, preservation, design catalogue, manifest, secret scan, dependency audit and memory checks.

**Required correction (F1):** manual approval must treat a pack key as an issued identity. A historical pack key must not be attached to an activity it did not belong to. This covers both of these cases:

- a pack removed in an earlier revision;
- a pack whose only activity is removed in the same approval.

A pack that stays shared with its original, still-present activity is a separate design question (see I9).

## 1. Provenance and preservation

**Changed files (`b16ddc3..5b84945`, 12):**

- Runtime:
  - `src/workspace-activity-context.js`;
  - `src/workspace-composition.js`;
  - `src/workspace-configuration.js`.
- Browser:
  - `saas/workspace-interview.js`;
  - `saas/workspace-interview-copy.js`;
  - `saas/workspace.html`.
- Tests:
  - `scripts/workspace-c01-refinements.test.mjs` (new);
  - `scripts/test-onboarding-interview-ui.mjs`.
- Documents: `docs/programme/PRG05C-C01-CHECKPOINT-055.md`.
- Records: `SHA256SUMS.txt`, `.claude/project-memory/CHECKPOINTS.md` and `SESSION_HANDOVER.md`.

**Publication commit:** `0d22405..5b84945` changes only the report, the handover and one manifest line. The executable code is identical.

**Preserved unchanged:**

- **Independent tests and evidence:** all of `qa/` is byte-identical to `b16ddc3`, including my original C01 tests, browser suite and N1/N2 characterisation.
  - Characterisation SHA-256: `30257e9e…bedfb346`.
  - Original browser suite SHA-256: `0fb30b5e…4844d282`.
- **Research register:** `docs/programme/PRG06-PRG05C-CHECKPOINT-046.md` is unchanged (blob `0bd81e6d…`).
- **Prior report:** `docs/programme/CLAUDE-PRG05C-C01-ACCEPTANCE.md` is unchanged.
- **Historical revisions:** no code path rewrites revisions. The update and delete triggers still refuse changes.

**CP-264 clarification:** append-only, with zero removed lines in `CHECKPOINTS.md`.

## 2. N1 — permanent activity identity

**Baseline reproduction.** The original characterisation (`qa/programme/prg05c-c01-characterisation.test.mjs`, unchanged):

- **On baseline `b16ddc3`:** passes, so N1 is reproduced, on both runtimes.
- **On the candidate:** fails at its first step on both runtimes, because the manual claim of `activity-r3-0` now gets 409 `activity_identity_review`. That is the expected result for a closed defect.

**Implementation reviewed.** `activityHistory()` replays every immutable, tenant-local revision and derives three sets:

- **historical keys:** every activity and pack key ever seen;
- **issued keys:** activity keys;
- **ambiguous keys:** activity keys that reappear after a gap without an exact recorded rollback, or that change pack.

These sets are used as follows:

- **Interview generation** skips every historical key.
- **Manual approval** refuses:
  - new generated-pattern packs;
  - new generated-pattern activity keys;
  - previously issued activity keys;
  - pack changes for existing keys.
- **Every path refuses ambiguous keys:** adaptive approval, operating context preview and approval, manual approval and rollback.

**Independent verification** (`qa/programme/prg05c-c01-corrections-independent.test.mjs`, both runtimes):

| Requirement | Result |
|---|---|
| Generated identifiers exclude previously issued keys | Pass. This holds after removal, re-addition, rollback and restore, and after legacy histories from both baselines. |
| Manual approval cannot claim the reserved generated namespace | Pass. Activity and pack keys `activity-r1-0`, `activity-r2-0` and `activity-r99999-0` get 409; nothing is written. |
| Existing legitimate manual identifiers remain usable | Pass. `manual`, `branch-2` and pre-C01-style `activity-7` work, and renaming an existing manual key works. |
| Keyed renames and reordering preserve identity | Pass. |
| Removed activity identifiers cannot be manually or automatically reassigned | Pass for activity keys and generated packs (409 manually; the interview refuses revival; unkeyed re-addition gets an unused key). **Fail for non-generated pack keys (F1).** |
| Historical activity **and pack** identifiers cannot be reassigned to different activities | **Fail: F1.** |
| Unexplained pack reassignment requires review | Pass for an existing activity changing pack (409, and quarantined in legacy history). **Fail when a pack moves to a new activity (F1).** |
| Authorised rollback restores the exact identity; later approvals stay safe | Pass. The exact configuration is restored, it is not flagged, and later interview, context and manual approvals work. Keys removed by the rollback stay reserved. |
| Ambiguous historical gaps require review | Pass, on all paths. This was tested on real legacy data from both baselines (next row) and on synthetic immutable histories with a gap or a pack change. |
| Legacy histories | `177eec4` reused `activity-1` (Beta, then Gamma), and `b16ddc3` reissued a manually claimed `activity-r3-0`. Both are quarantined: adaptive approval, context preview, manual approval and rollback to the ambiguous revision all get 409. |
| Clean historical configurations remain recoverable | Pass. Rollback to a clean snapshot works, and the quarantined key stays reserved. Removing an interview-managed ambiguous activity in the interview, or approving a configuration without a manual one, also clears the review. |
| Concurrent approvals across two processes | Pass (201 and 409, with unique keys). |
| Tenant-local identity and isolation | Pass. One tenant's history neither reserves nor reveals another's keys. |
| Synthetic restore preserves reservations | Pass. After a checksum-verified Litestream v0.3.13 restore, history is byte-identical, the reserved key is refused and generation still skips issued keys. |
| No historical revision is rewritten | Pass. Rows are byte-for-byte, every revision endpoint matches, and `UPDATE` is refused. |

**F1 — mandatory failure: a removed or released non-generated pack identifier can be reassigned to a different activity**

- **Source:** the manual branch of `apply` in `src/workspace-configuration.js`. It checks only generated-pattern pack keys against the head (`generatedKey.test(pack.key) && !previousPacks.has(pack.key)`). `activityHistory()` reserves activity keys and flags ambiguity for activity keys only.
- **Reproduction** (`qa/programme/prg05c-c01-final-characterisation.test.mjs`, outside the totals, passes on both runtimes):
  1. Revision 1: `plumbing` (Plumbing) uses pack `trade-pack`.
  2. Revision 2: Plumbing and `trade-pack` are removed.
  3. Revision 3: a new activity `dental` (Dental surgery) with pack `trade-pack` gets **201**.
  4. In one approval, `office-pack` moves from the removed Office to a new activity Retail: **201**.
- **Expected:** 409 `activity_identity_review`, as for activity keys and generated packs.
- **Actual:** accepted with no review. The new revision shows `trade-pack` belonging to Dental surgery while revision 1 shows it belonging to Plumbing.
- **Impact:**
  - Packs carry the industry and provider references, and they key the composition's models and module recommendations. A reused pack makes historical and future meaning of the same pack identifier diverge.
  - The path is reachable through the owner-only manual configuration API, the same class of path as the original N1.
  - C01 stores no operational records against pack IDs. However, N1 is the stated gate before C02 links records to these identifiers.

**Explicit continuity vs semantic change (I10).** Identity follows keys explicitly. A manual relabel of an existing key ("Manual" to "Dental surgery") keeps the key, by design, because history cannot infer meaning from labels. Equally, legacy interview reuse is quarantined even when the reissued label is the same.

**History-scan complexity (O4).** Each proposal read, operating context preview and approval replays the whole history (`activityHistory`, plus the existing `managedActivities`). That costs O(revisions × activities) of JSON parsing. For approvals, the scan runs inside the database-wide `IMMEDIATE` write transaction. Measured locally with 48 activities per revision:

| Revisions | Proposal read | Manual approval |
|---|---|---|
| 100 | 25 ms | 12 ms |
| 1000 | 51 ms | 52 ms |
| 5000 | 243 ms | 230 ms |

The cost is roughly linear, and approvals hold the SQLite write lock for every tenant while the scan runs. Revisions are never pruned, and every interview, context or manual approval and every rollback adds one.

**Future dependency:** a persisted, tenant-local issued-key and pack-key reservation index, or a cached snapshot. This is not implemented, as instructed.

## 3. N2 — location label privacy

`privateLocationLabel()` adds checks for:

- 7 or more digits (with separators);
- a number followed by a street-type word;
- PO box and post office box;
- Arabic, Urdu and Hindi street words next to a number;
- credential indicators.

The existing character set already refuses `@`, `+`, `(`, `)` and `:`.

My test (both runtimes) checks the following:

- **Refused** with 400 `location_label_private`:
  - **30 labels.** These include phone numbers in several formats (`0412 345 678`, `(08) 9123 4567`, `+61…`, `1800-123-456`), emails, `Call: …`, numbered streets (`12 Smith Street`, `5A Hay St`, `221B Baker St`, `3/15 Market Way`, and similar), PO boxes in four spellings, `شارع 12`, `12 شارع`, `मार्ग 5`, `گلی 7`, `سڑک 9`, and Stripe, password, GitHub and AWS indicators.
  - The rejected value is not echoed in responses or in the server log.
  - No audit or governance-ledger record is written for a refusal.
- **Accepted:** 17 ordinary labels, such as `Branch 12`, `Store 0042`, `Warehouse 7`, `Bay 123456`, `Unit 4B`, `Site_09-A`, `مستودع ٣`, `فرع القاهرة`, `शाखा 2`, `गोदाम 14`, `گودام 4`, `لاہور برانچ` and full-width `Ｓｈｏｐ 2`.
- **Legacy labels:** `0412 345 678` and `12 Smith Street Perth`, written by the independent baseline, stay readable. Their revision stays byte-for-byte.
  - Editing *another* activity carries the legacy context forward unchanged.
  - Resubmitting the legacy label gets 400 until it is replaced. Replacing it works, and adaptive approval with legacy context works.
- **Capacity:** the server enforces it (9 locations get 400).

**O2 (information, heuristic limits; no comprehensive detection is claimed).** A scratch probe found:

- **Accepted (missed):** `Level 3 100 George`, `12 Smith`, `ops at example dot com`, `Flat 2 44 King`, `Suite 5 Tower 2`, `Highway 1 depot`.
- **Refused (false positives):** `041 234 56`, `Route 66 Way depot`, `Station 2 Place`, `Shop 12 Main St`, `Kiosk 1234567`.

## 4. N3–N5 — interface

My successor browser test is `qa/programme/prg05c-c01-browser-n5.mjs`, with 6 checks, run on both runtimes. It covers en at 1280, hi at 768, ur at 390 (RTL), ar at 390 (RTL) and a ja fallback:

- **N3:** before the first plan, the "Registered business jurisdiction" heading shows `AU-WA` with its translated reference status, apart from the "Operating jurisdictions" list, and there is no operating context editor. My server test confirms the proposal's first jurisdiction entry carries the registered jurisdiction and status before revision 1.
- **N4:**
  - the recommendation boundary text is shown;
  - for the same activity, "Interview recommendation" (with the primary marker kept) and "Owner declaration · Secondary · hybrid" appear separately;
  - the proposal API still recommends the declared-secondary activity first;
  - in the preview, "Descriptive readiness" comes before, and apart from, "Independent regulatory authorisation · Authorisation unverified".
  - My server test confirms that a declared primary, model and regulated scope change neither the models, the first-model recommendation nor the modules.
- **N5:**
  - Add is disabled at 8 clicks, and still disabled 400 ms after the asynchronous handler settles;
  - removing a location by **keyboard** (Enter) re-enables it;
  - adding the 8th by **keyboard** (Space) disables it again;
  - removing locations re-enables it.
- **Translated feedback:**
  - a private location label shows the translated `privateLocationLabel` message without echoing the value;
  - an ambiguous identity history shows the translated `identityReview` message (ar), and the approval API returns 409.
- **Original assertions kept:** exact preview, no request without consent, approval equal to the preview, history, and rollback with the context revision preserved.
- **Layout:** RTL, no sideways scroll and no page errors.

## 5. Preserved historical test evidence

These results are historical characterisation, not acceptance results.

| Historical file (unchanged) | On baseline `b16ddc3` | On candidate `0d22405` |
|---|---|---|
| `prg05c-c01-characterisation.test.mjs` (N1/N2) | 1/1 pass (defect reproduced), both runtimes | exit 1 at the N1 step (409, defect closed), both runtimes |
| `prg05c-c01-browser.mjs` (original C01 browser) | 5/5 pass, both runtimes | exit 1, both runtimes: `locator.click` timeout on a button that "resolved to `<button disabled …>Add operating location`… element is not enabled" |

**Cause of the candidate timeout:** an instrumented scratch copy (not committed) logged each click.

- Clicks 1–8 found the button enabled, with 0 to 7 rows.
- Click 9 found **8 rows and the button disabled**, then timed out.

The timeout is therefore caused specifically by the ninth click targeting the correctly disabled button. The permanent successor replaces that step with the corrected capacity assertions; the original file is unchanged.

## 6. Permanent invariants (I5–I8 preserved)

- **Authorisation:** owner declarations never establish regulatory authorisation; it is always `unverified`. Readiness and authorisation are shown separately.
- **Tenant scope:** all activity references remain tenant-scoped, and history replay is per tenant.
- **Stale previews:** incompatible pending previews are still invalidated (the C01 binding tests are in the 208 matrix).
- **Activation receipts:** historical receipts stay idempotent (the C01 upgrade, restore and replay test is in the 208 matrix).
- **No unexpected changes:** the whole-tenant row invariant from my C01 suite still passes. No operational record, permission, provider connection or module setting changes unexpectedly.

## 7. Commands and results

### Environment

| Item | Version |
|---|---|
| Node | 22.22.0 (primary; Render pin) and 22.23.5, both ABI 127 |
| npm | 10.9.9 (Codex reported 11.19.1) |
| Browser | Playwright 1.62.1 with Chrome for Testing 158.0.8127.36 headless shell, through `PLAYWRIGHT_BROWSERS_PATH` |
| Dependencies | the existing lockfile installation, shared through a `node_modules` link; lockfile byte-identical to `0d22405` |
| Litestream | v0.3.13, SHA-256 `bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb` |

**Concurrency:** everything ran **strictly sequentially**, one job at a time, with `--test-concurrency=1` for suites.

Fixture trees (detached checkouts):

| Variable | Checkout |
|---|---|
| `OPRUN_MAIN_TREE` | `234f56d` |
| `OPRUN_PRG05A_ORIGINAL_TREE` | `2c206a3` |
| `PRG04_ORIGINAL_TREE` | `e8ee522` |
| `OPRUN_PRG05B_FOUNDATION_TREE` | `6e14a53` |
| `OPRUN_C01_BASELINE_TREE` | `177eec4` |
| `OPRUN_C01_INDEPENDENT_BASELINE_TREE` | `b16ddc3` |
| `OPRUN_NO_RENDERER_TREE` | `0d22405`, with a test-only `ffmpeg-static` stub exporting null |

The matrix, builds and product checks ran in a detached checkout of exactly `0d22405`. My new tests ran from the review branch, whose executable code is identical (`git diff 0d22405 HEAD -- src saas scripts package*.json` is empty).

### Mandatory matrix (208 executions per runtime) and new independent tests

All rows: 0 fail, 0 cancelled, 0 skipped, 0 todo, exit 0, on the first run.

| Suite | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Adaptive (16 files, including Codex's refinements and C01 tests and my C01 suite) | 55/55 | 55/55 |
| Queue | 22/22 | 22/22 |
| Strict finance and closure | 53/53 | 53/53 |
| Foundation | 15/15 | 15/15 |
| Security, tenants and onboarding | 59/59 | 59/59 |
| Restore and combined upgrade | 4/4 | 4/4 |
| **Claude correction tests** (`prg05c-c01-corrections-independent.test.mjs`) | 4/4 | 4/4 |

**Overlap:** six onboarding tests run in both the adaptive and security groups. The matrix is therefore **202 unique tests** per runtime, and 206 with my 4.

### Builds and static checks (on `0d22405`, Node 22.22.0)

The builds ran from a clean `env -i` (`NODE_ENV` and `OPRUN_*` confirmed absent).

| Command | Result | Exit |
|---|---|---|
| `npm test` | **73/73**; 140 contract files | **0** |
| `npm test -- --manifest`, **first run** | **73/74**: `scripts/workorder-runtime-auth.test.mjs` crashed with `EADDRINUSE`. That test picks a random port (`34000 + random × 8000`) without checking it is free, and the file is unchanged by the candidate. | **1** |
| `npm test -- --manifest`, **rerun** (sequential, nothing else running) | **74/74**; 140 contract files; manifest matches | **0** |
| `node --test scripts/tenant-sweep.test.mjs` | 520 routes, 4555 requests, 0 leaks, 0 foreign rows changed, 0 server errors | 0 |
| `npm run verify:modules` | 66 modules, 0 problems | 0 |
| `npm run check:site` / `npm run smoke:test` | passed | 0 / 0 |
| `release-audit --base 234f56d…` | preservation passed; routes 829 → 832; element IDs 927 → 927 | 0 |
| `node --test scripts/design-catalogue.test.mjs`, then regeneration | 2/2; regeneration produced no diff | 0 |
| `verify-manifest` / `secret-scan` / `memory/validate` | 1018 files / 999 files / valid | 0 |
| `npm audit --omit=dev` | 0 vulnerabilities | 0 |

### Browser suites (sequential)

Each passed on its first run, except the historical C01 browser file on the candidate, which is shown in section 5.

| Command | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| `npm run test:onboarding-ui` | 20 | 20 |
| `npm run test:ui` | 37 | 37 |
| `npm run test:finance-ui` | 12 | 12 |
| `npm run test:reel-maker-ui` | passed | passed |
| `prg05a-browser-independent` | 6 | 6 |
| `prg05a-reacceptance-browser` | 5 | 5 |
| `prg05b-browser-independent` | 5 | 5 |
| `prg05b-broader-browser` | 4 | 4 |
| **`prg05c-c01-browser-n5` (new permanent successor)** | **6** | **6** |

**Litestream restore and activation replay** ran in the matrix (the restore group and my C01 upgrade test) and again in my correction suite.

### Failures and reruns

**Product and verification runs:**

- The only failure was the first manifest build (`EADDRINUSE`), an infrastructure collision in an unchanged test. The rerun passed.
- The historical files' candidate results are expected (section 5).

**My own test harness**, while I was developing it on Node 22.22.0, before the recorded runs. None of these were product defects:

1. A synthetic-history tenant was seeded into the wrong database file.
2. I expected the interview to remove a manually configured ambiguous activity. It correctly does not; manual removal or rollback recovers instead.
3. I first read the recommendation "primary" from a non-existent `primary` field. The interface marks the first model as primary.
4. I read panel text before it had loaded.

## 8. Findings summary

**Mandatory failure:**

- **F1** (section 2): removed or released non-generated pack identifiers can be reassigned to a different activity.

**Nonblocking observations:**

- **O1 (Low):**
  - A quarantined key cannot be confirmed as continuous, even by rollback to its original issuance. The only remedy is removal.
  - The interface has no manual configuration editor. If a quarantined activity is *manually configured* and no clean snapshot exists (for example, a legacy pack change in every revision), the owner cannot recover in the interface; only the manual API works.
  - The review message does not name the affected activity.
- **O2 (Information):** N2 heuristic limits (section 3).
- **O3 (Information, documented by Codex):** the interface resubmits every saved declaration. An owner with a legacy private label must therefore replace it before saving any operating context edit in the interface.
- **O4 (Low, scalability dependency):** the history scan cost and write-lock duration (section 2).

**Information:**

- **I9:** a current generated or manual pack may still be *shared* with a new manual activity while its original activity remains. This is the pre-existing multi-activity pack design, not treated here as reassignment; the coordinator should confirm it.
- **I10:** explicit key continuity versus semantic relabelling (section 2).

**Preserved:**

- I5–I8, C01 observations I1–I4 and the existing security findings.
- Release gates: C02–C11, PRG-06, PRG-08 (I1 and I3), S1 and production release approval remain open. T-274 remains design-only.

## 9. Next action

The central coordinator reviews this reacceptance. Codex keeps implementation ownership:

- **F1 must be corrected** and independently reaccepted before C02.
- **O1** is recommended alongside it.

No C02–C11 implementation, runtime correction, main merge, deployment, migration, provider operation, payment, deletion, external communication or expenditure took place.
