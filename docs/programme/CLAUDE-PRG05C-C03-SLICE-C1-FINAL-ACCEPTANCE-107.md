# Claude CP107: final targeted C03 Slice C1 acceptance

| Item | Value |
|---|---|
| Reviewer | Claude (independent of the Codex implementation) |
| Subject | CP106 correction of C1-UI-01 (owner evidence register pagination recovery) |
| CP105 baseline | `0ac618a7d05fb86f246b10c1ef4e584272b7d5a0` |
| CP106 plan | `412920c2ab3d5fd96eb479119346572243fc40be` |
| CP106 tested runtime | `0dabd7a4873f5f0913bc5f8a3dafeea4ac8ab88d` |
| CP106 publication | `1ae879935bdd45432bcc534d4700bec89afd9fcf` (`codex/prg05c-c03-slice-c1-pagination-correction-106`) |
| Review branch | `claude/prg05c-c03-slice-c1-final-acceptance-107` |
| Evidence | `docs/programme/evidence/c107/` |

## Summary

C1-UI-01 is corrected. On the historical runtime the unchanged CP105 test reproduces the defect exactly. On the
corrected runtime, a genuinely stale cursor makes the register recover in place on page 1 and page 2. The recovery
discards the rejected cursor, requests the first page without a cursor, shows a dedicated message, and continues with a
newly issued cursor. Workforce stays open and the page does not reload.

Other results:

- **Recovery is bounded.** Each failed navigation makes one automatic attempt. Retry works and never loops.
- **Unchanged paths.** Authority refusals still take the unavailable path. Metadata-validation and stale-revision
  messages are unchanged.
- **Private state.** No stale evidence reappears, and no recovery request starts, across logout, workspace change, real
  owner-authority loss and leaving Workforce. This holds for both a delayed invalid response and a delayed recovery
  response.
- **Localisation.** The message is correct in all four languages and the English fallback, with RTL preserved.
- **Verification.** Targeted regression passed on both runtimes: 9/9, 8/8 and 4/4, plus Claude's 5/5. Full
  verification passed on both runtimes: 73/73 and 74/74.

**Recommendation: final closure of Slice C1** within its isolated owner-only scope. Reviewer-facing functionality stays
deferred and normal deployment stays disabled.

## A. Provenance

Record: `provenance.txt`.

### Remote and ancestry

- **Remote head:** `git ls-remote` gives `1ae8799…` for `codex/prg05c-c03-slice-c1-pagination-correction-106`.
- **Ancestry:** `0ac618a → 412920c → bc7da52 → 0dabd7a → 1ae8799`. Each step was confirmed with
  `git merge-base --is-ancestor`.

| Commit | Time (+08:00) | Content |
|---|---|---|
| `412920c` | 06:18 | Plan only (`evidence/c106/plan.md`, `SHA256SUMS.txt`) |
| `bc7da52` | 06:21 | Runtime change |
| `0dabd7a` | 06:22 | Test fix only |
| `1ae8799` | 06:33 | Evidence and report |

The plan was committed before any runtime change. Commit order is the evidence used here; push times are not
recorded in git.

### Runtime and publication trees

`saas`, `src`, `scripts`, `qa`, `render.yaml` and `package.json` have identical tree hashes at `0dabd7a` and
`1ae8799`, so the tested runtime equals the publication.

### Changed files

Changed files, `0ac618a..1ae8799`:

- `saas/workspace-evidence.js` (M)
- `saas/workspace-evidence-copy.js` (M)
- `docs/programme/PRG05C-C03-CHECKPOINT-106.md` (A)
- `.claude/project-memory/PROGRESS.md` (M)
- `SHA256SUMS.txt` (M)
- 31 files under `docs/programme/evidence/c106/`

The runtime changes are limited to the two `saas/workspace-evidence*.js` files.

### Unchanged since `0ac618a`

The diffs are empty for:

- `src/`, `scripts/` and `qa/`;
- `render.yaml`, `package.json` and `package-lock.json`;
- every stylesheet;
- `saas/design-system.html` and `saas/ds/`;
- `saas/workspace.html` and `saas/workspace-evidence.css`;
- CP104 evidence, CP105 evidence and the CP105 report.

This means the backend, schema, authorisation, routes, stylesheets, design catalogue and deployment are unchanged.

### Copy diff

Record: `static-copy-and-logic.txt`. The copy change adds exactly one key, `paginationRecovered`. The existing
`invalid`, `failed`, `retry`, `stale` and `unavailable` translations are byte-identical.

### Manifest and secret scanning

Both pass on the publication: manifest 74/74 is in G, and secret scanning is part of `verify-all`. Both pass again on
this review commit (J).

## B. Original defect and corrected behaviour

### Historical reproduction

The unchanged `c105-browser.test.mjs` "H states and recovery" test was run on the historical runtime (`0ac618a`,
CP104 runtime), on both Node versions. Evidence: `historical/c105-states-on-cp104-runtime-*.{tap,json}`.

The recorded observations are identical to CP105.

**From page 1:**
- the alert reads "Check the evidence fields and dates.";
- "First page" is disabled;
- "Next page" stays enabled and fails again with the same message;
- only re-entering Workforce recovers.

**From page 2:** the same misleading message appears, and "First page" is enabled.

**The test still exits non-zero.** On this run it fails at a later, unrelated step: it reads the detail heading
immediately after "Reload latest". The Claude probe `c107-stale-reload.test.mjs` waits for the reload instead, and
shows "Revision 2" with the concurrent issuer on both trees and both runtimes, with no editor value saved. The
immediate read saw "Revision 1" in three of four runs; the reload settled in 169 to 623 ms. This is a timing race in
the historical test, not an application regression, and it does not affect the pagination observations, which are
asserted earlier.

### Supersession

The same unchanged test was run on the corrected runtime. It fails at the point where it clicks "First page" after a
page-2 invalid cursor. "First page" is disabled because the register has already recovered to page 1. This is the
expected supersession of the CP104 assertions, and the test file is left unchanged.

### Corrected behaviour

Test: `c107-recovery.test.mjs` "B", run with a real server and real Chromium.

**Genuine stale cursor.** The stale cursor was issued by the real C03 evidence service running in a separate OS
process on the same database. It has the same evidence ID but a different per-process HMAC key, which is exactly what
survives a server restart. It was substituted into the browser's own "Next page" request, and the real server refused
it with `400 C03_INVALID_PAGE`.

| Check | Page 1 | Page 2 |
|---|---|---|
| Requests after the click | rejected cursor, then one cursor-free request | same |
| Rows shown | 10, equal to the API's fresh first page | same |
| Message | "The list position expired. Showing the first page." (`role=alert`) | same |
| Metadata message present | no | no |
| Retry button | absent | absent |
| "First page" | disabled | disabled |
| "Next page" | enabled | enabled |
| URL and document | unchanged; Workforce visible; no reload (window marker kept) | same |
| Next navigation | uses the fresh first-page `nextCursor`; message cleared | same |
| Page errors | none | none |

Both Node versions give identical results.

## C. Recovery and retry

The recovery request fails in different ways in `c107-recovery.test.mjs` "C". The stale request itself is a real
server refusal of a tampered cursor. Each failed navigation produces exactly two requests: the rejected cursor, then
one cursor-free recovery. Nothing further happens after a 2.5 s wait.

| Recovery failure | Result |
|---|---|
| 500 | "The request failed. Try again.", 0 rows, Retry shown. Retry makes 1 cursor-free request and shows 10 rows. |
| 500 `C03_RETRY` | Same |
| Network abort | Same |
| 400 `C03_INVALID_PAGE` again | Same |
| 403 | "Evidence is unavailable.", no Retry, 0 rows (the existing unavailable path) |
| Three consecutive Retry failures, then success | Each Retry makes exactly 1 cursor-free request. The first three end with Retry shown again; the fourth shows 10 rows. Total list requests: 7. |

The unchanged paths keep their original behaviour:

- **Metadata validation:** "Check the evidence fields and dates.", with no Retry.
- **Stale revision command:** "The record or configuration changed. Reload it before editing again.", with "Reload
  latest" and no Retry.

Screenshots are in `screens/c107-22235/recovery-*.png`.

## D. Private state

The test, `c107-recovery.test.mjs` "D", runs on both Node versions. It covers four boundaries, each crossed while the
response is held, for two kinds of held response:

- **Boundaries:** logout through the real `#logout` button; a workspace change; real owner-authority loss, made by
  demoting the membership in the database and then running the focus access refresh; and leaving Workforce.
- **Held responses:** the invalid-cursor response, and the recovery response.

All 8 combinations give the same result:

- 0 evidence rows;
- no recovery message;
- no page errors;
- 0 list requests started after the boundary.

A delayed invalid response therefore never starts an unauthorised recovery request. The total requests were
`[initial, cursor]` for a delayed invalid response and `[initial, cursor, recovery]` for a delayed recovery response.

The CP106 successor covers the same boundaries with synthetic role and workspace changes (F). This probe adds real
server-side owner demotion and real logout.

## E. Localisation

Evidence: `c107-recovery.test.mjs` "E" (real server refusal, both runtimes) and `screens/c107-22235/recovered-*.png`.

| Locale | Message shown | `dir` | Rows | Overflow |
|---|---|---|---|---|
| en | The list position expired. Showing the first page. | ltr | 10 | 0 |
| hi | सूची में आपकी पिछली स्थिति की समय-सीमा समाप्त हो गई। पहला पृष्ठ दिखाया जा रहा है। | ltr | 10 | 0 |
| ur | فہرست میں آپ کی پچھلی جگہ کی میعاد ختم ہو گئی۔ پہلا صفحہ دکھایا جا رہا ہے۔ | rtl | 10 | 0 |
| ar | انتهت صلاحية موضعك في القائمة. تُعرض الآن الصفحة الأولى. | rtl | 10 | 0 |
| ja (fallback) | English text | ltr | 10 | 0 |

I reviewed the screenshots. The Arabic and Urdu registers align to the right, and their buttons run right to left.
The existing metadata-validation translations are byte-identical (A). The document `lang` stays `en` in every locale;
this is pre-existing and unchanged by CP106.

## F. Targeted regression

All suites ran on Node 22.22.0 and 22.23.5, with durable `/tmp`, after full verification. Runner: `run-selection.sh`.

| Selection | 22.22.0 | 22.23.5 |
|---|---|---|
| CP106 successor `evidence/c106/pagination.test.mjs` | 9/9 | 9/9 |
| CP104 focused (route successor, Slice C1, breakpoints, design catalogue) | 8/8 | 8/8 |
| Applicable unchanged CP105 browser tests: locale matrix, keyboard, authority loss and late responses, normal deployment | 4/4 | 4/4 |
| Claude `c107-recovery.test.mjs` | 5/5 | 5/5 |
| Claude `c107-stale-reload.test.mjs`, on the CP104 and CP106 trees | 1/1 + 1/1 | 1/1 + 1/1 |
| Historical: CP105 "states and recovery" on the CP104 runtime | defect reproduced (B) | defect reproduced (B) |
| Same test on the CP106 runtime | expected supersession (B) | expected supersession (B) |

### Review of the successor's assertions

**Covered by the successor:**
- page 1 and page 2 recovery, with the recovery copy, 10 rows, "First page" disabled, the request sequence
  `[rejected, cursor-free]`, and a new cursor for the next page;
- failed recovery with exactly one cursor-free request, a working Retry, and the metadata message preserved;
- five stale-result boundaries;
- Hindi, Urdu, Arabic and fallback copy, with `dir`.

**Limits of the successor:**
- its stale cursor is a malformed string, not a correctly formatted cursor with a wrong signature;
- its failed recovery covers only a second `C03_INVALID_PAGE` response;
- its role and workspace changes are client-side only.

The Claude-owned test fills each of these gaps (B to E). The CP105 access-control matrix, module sweep and historical
inventory were not repeated, because no regression evidence called for them.

### Harness notes

Preserved, not deleted:

- **`probes/dev-initial/`:** the development runs of my own test. They contain test-assumption errors: the hash route
  normalises `#workforce` to `#people/workers`, and the substitution route needed `times: 1`.
- **`probes/initial-harness/`:** two further harness errors, both corrected and then rerun on both runtimes.
  - One 22.23.5 run of "C" recorded no requests. The workspace service worker had begun controlling the page, so
    `page.route` could not see its `/api` fetches; Playwright documents this. Contexts now use
    `serviceWorkers: 'block'`.
  - The first stale probe omitted the C03 SQLite pragmas.

## G. Full verification

Verification ran on the clean detached worktree `/home/claude/c107v` at `1ae8799`, on durable `/tmp` (ext4, about 25.8
GB free). No tmpfs was substituted and no file was deleted. Runners: `run-verify.sh` and `run-verify-repeat.sh`. The
order is in `verify/order.txt`.

| Runtime | `verify-all.mjs` | `--manifest` |
|---|---|---|
| 22.22.0 | **73/73** (repeat) | **74/74** |
| 22.23.5 | **73/73** | **74/74** |

### Environmental failure on the first plain 22.22.0 run

The first plain 22.22.0 run scored 72/73. Its only failure was in `scripts/workorder-runtime-auth.test.mjs`:
`listen EADDRINUSE 0.0.0.0:38760`. That test picks a random port in 34000 to 42000, which lies inside the Linux
ephemeral range, and my development browser run was active at the same time. This is the known environmental collision
(CP105), not an application failure.

The output is preserved as `verify/plain-22220-initial-eaddrinuse.*`. The repeat ran with nothing else active and
passed 73/73.

After each run, `qa/reports/tenant-sweep.json` was restored in the worktree (`verify/status-*.txt`).

## H. Closure recommendation

| Disposition | Result |
|---|---|
| C1-UI-01 | **Corrected.** The defect was reproduced on the historical runtime and is absent on the corrected runtime. |
| Automatic recovery | **Accepted:** page 1 and page 2, real stale cursor, cursor-free first page, new cursor, dedicated message, in place |
| Bounded retry | **Accepted:** one automatic attempt per failed navigation; Retry is cursor-free and does not loop; unavailable and validation paths are unchanged |
| Private-state protection | **Accepted:** 8 combinations, with no rows, no message and no request after the boundary |
| Localisation | **Accepted:** en, hi, ur, ar and fallback, RTL preserved, existing translations unchanged |
| Targeted regression | **Passed** on both runtimes |
| Full verification | **Passed:** 73/73 and 74/74 on both runtimes; one documented environmental repeat |

**Recommendation: final closure of C03 Slice C1** (owner evidence register) within its isolated, owner-only,
test-enabled scope. No further general architecture or security review is recommended. Reviewer-facing functionality
stays deferred. Normal deployment stays disabled until the activation dependencies in I are met.

**Non-blocking refinements** (added to CP105's deferred list):

- **R-107-1.** After a failed recovery, the copy "No evidence recorded yet." appears below "The request failed. Try
  again.". This is the same contradictory-copy pattern CP105 recorded for authority loss. See
  `screens/c107-22235/recovery-recovery500.png`.
- **R-107-2.** The document `lang` attribute does not follow the selected locale. This is pre-existing.

## I. Remaining dependencies

All dependencies are preserved and none is changed by this review.

- **P1-C03-EXPORT** remains registered and **open under P1**, in the CP106 checkpoint and `PROGRESS.md`. The ordinary
  tenant export returns 500 when C03 rows exist. This predates CP104, and an authorised export solution is required
  before normal C03 deployment. CP106 did not touch this path.
- **Kept open:** D1, D2, P1, PRG08, O4, E19, ACT-LT, V-10 and V-11.
- **Preserved:** V3-1, V3-2, H-1, L-1 and the instrumented-migration requirements.
- **Deferred refinements:** CP105's deferred graphical and localisation refinements remain deferred, with R-107-1 and
  R-107-2 added.
- **CP102 durable gate:** still 3/4, under the recorded disabled-engineering exception.
- **Separate work:** reviewer-facing Slice C, Slice D, Slice E and Slice F remain separate.
- **Not reopened:** worker identity engineering. No identity benchmarking was performed.

**Not done:** no application change, new route, activation, deployment, migration, merge to main, production data
access, reviewer verification, operational eligibility, external operation or expenditure.

## J. Exact changed-file inventory (this review)

**Added:**
- `docs/programme/CLAUDE-PRG05C-C03-SLICE-C1-FINAL-ACCEPTANCE-107.md`
- `docs/programme/evidence/c107/`:
  - `preflight.txt`, `provenance.txt` and `static-copy-and-logic.txt`;
  - the runners: `run-verify.sh`, `run-verify-repeat.sh`, `run-selection.sh`, `run-stale-diagnostic.sh` and
    `run-final-probes.sh`;
  - the Claude-owned tests: `c107-recovery.test.mjs` and `c107-stale-reload.test.mjs`;
  - the result directories: `verify/`, `selection/`, `historical/`, `probes/` (including `dev-initial/` and
    `initial-harness/`) and `screens/`.

**Modified:**
- `.claude/project-memory/PROGRESS.md`, through `npm run memory:task -- progress`;
- `SHA256SUMS.txt`, through `npm run manifest:update`.

No Codex-owned implementation file, historical test or evidence file was modified or deleted.
