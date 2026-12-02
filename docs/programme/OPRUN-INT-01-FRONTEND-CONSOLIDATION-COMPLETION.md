# INT-01 — Controlled frontend consolidation

FE-06 baseline `a8b72133c3c3fd0172ba4b1dbe14d0e52864bb0b`. Exact integrated and tested executable `dfabcbeb82d19f06a49b8ee42b1fa0b8c078bf59`. Branch `codex/integrated-frontend-int01-20261203`. The verified remote head containing this report identifies the publication.

## Ancestry and resolution

The exact remote WEB-01 commit `c128da364ba5ec6844fe742a965547e03b3f7e70` is an ancestor of exact WEB-02 `4cfb9897f8b4e0872d08327dd749adf0973bb91e`. The two frontend lines share `b2e24496c6658048c4b24a8ec709f6b688a25242`. The merge has exactly two parents, FE-06 first and WEB-02 second. No other worktree or branch was merged.

Git auto-merged the checksum manifest. There were no unresolved source conflicts. Regenerated the design-system compression, public pages, workspace catalogue and checksum manifest with the established scripts. The accepted WEB-02 asset and template tree was byte-identical after regeneration. The FE-06 backend, Operator Console and subscriber client sources outside the public assets compare byte-identical. Original orbital asset, subscriber and operator appearance preferences, public appearance preference, route and SEO contracts, and Founder and AI workforce publication gates carry forward.

[Ancestry and environment](evidence/int01/context.txt) · [Merge inventory](evidence/int01/automerge.txt) · [Complete publication inventory](evidence/int01/changed-files.txt)

## Verification

Node 22.22.0. The browser verification gate could not launch pinned Chromium. Focused browser tests used Playwright 1.62.1 and system Chromium 156.0.8078.79. Full primary verification was attempted through its normal engineering gate. The gate stopped before executing tests because durable /tmp had 43,626,496 bytes free against 536,870,912 required. No full PASS or pinned-browser qualification is claimed.

The unchanged WEB01-F01 stylesheet order, WEB01-F02 generated catalogue and WEB01-F03 Today localisation assertions passed. The public build check, Founder and workforce publication assertions, responsive dock and related historical successor tests are in the focused frontend selection. System configuration, payment and tenant controls were exercised by focused security, production AI, payment and isolation tests. The CP108 historical synthetic registry substring assertion still detects D2's authorised self-reference. It and the separately approved successor remain distinct. No assertion was weakened. The full contract file glob still includes the historical Menu-only dock assertion, whose accepted FE-01B pin and FE-03 successor remain preserved.

| Selection | Observed result |
| --- | --- |
| Full primary runtime | Preflight exit 2. No groups ran |
| Pinned browser engineering gate | Preflight exit 2 |
| Frontend, publication gates and current dock successor | 51/51 |
| Tenant isolation and payment selection | 48/48 |
| Mandatory security | 21/21 |
| Production AI | 2/2 |
| Harness and route inventory | 3/3 |
| Historical contracts | 11/12. Preserved CP108 literal assertion |
| C03 isolation successor | 2/2 |
| Connected business journeys | 4/4 including rollback and retired context |
| Public browser | Initial reveal check failed after 14 passes. Exact WEB-02 control and serial INT-01 rerun both passed 16/16 on the same system Chromium |
| Operator, subscriber and mobile browser | Founder and scoped Operator access, denied tenant members, desktop/mobile Finance handoff, Call readiness and Finance keyboard scrolling, adaptive RTL and four languages passed |
| Public generation, manifest and secret scans | Passed |

The public reveal retry changed no test, runtime or timeout. The first failure is retained as an intermittent observation. [Commands](evidence/int01/commands.md) · [Exact exits](evidence/int01/exits.txt) · [First reveal failure](evidence/int01/site-browser.log) · [Public rerun](evidence/int01/site-browser-rerun.log)

## Performance and release status

Five isolated runs per workspace route and width. Medians are FE-04 → INT-01 under the same harness and browser.

| Width | Route | FCP ms | CLS | Transfer bytes | Long task ms |
| ---: | --- | --- | --- | --- | --- |
| 390 | dashboard | 300 → 344 | 0.017 → 0.017 | 433524 → 433527 | 136 → 65 |
| 390 | finance | 292 → 384 | 0.083 → 0.0 | 462331 → 462334 | 56 → 145 |
| 820 | dashboard | 348 → 340 | 0.018 → 0.018 | 433525 → 433527 | 70 → 134 |
| 820 | finance | 368 → 292 | 0.009 → 0.009 | 462330 → 462333 | 158 → 90 |
| 1440 | dashboard | 312 → 328 | 0.01 → 0.01 | 433525 → 433528 | 180 → 130 |
| 1440 | finance | 432 → 372 | 0.005 → 0.005 | 462331 → 462334 | 182 → 189 |

In a separate serial comparison with FE-06, the mobile Operator provider heading appeared at 226 ms versus 211 ms. The parallel observation is retained separately. Mobile Finance median CLS reached 0.000 in this sample, while mobile first paint rose to 384 ms from 292 ms and desktop/tablet Finance first paint improved. Shared-runner variance and identical affected client source prevent attributing these measurements to a source-level regression. Keep the existing performance findings open.

[Workspace traces](evidence/int01/performance.json) · [Operator serial samples](evidence/int01/console-serial.json)

FE04-P01 Finance median CLS preferred target 0.05, FE04-P02 tablet/desktop Finance first paint, and FE06-P01 mobile provider-heading appearance remain tracked. All release and activation gates remain open, including hosted CI, pinned-browser S4-O3, authentication, tenant safeguards, financial reconciliation, provider and regulatory dependencies, custody and restore, D1, programme D2, P1 and P1-C03-EXPORT, PRG08, O4, E19, ACT-LT, V-10 and V-11. Founder and AI workforce approvals remain separate from frontend integration. FE-05, WEB-03 and WEB-04 remain pending.
