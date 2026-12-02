# FE-01 premium frontend foundation

Verified baseline `7c9cd0c359c99adaf445cdb78b999e1221233886` on `claude/consolidated-operational-acceptance-sec04`. The accepted ENG-09 application, frontend and verification files match the SEC-04 baseline. No conflicting frontend reservation surfaced in the inspected branch inventory and programme register. This is an owner-review proposal. Application runtime, routes, IDs, schema and security boundaries remain at the baseline. [SEC-04](CLAUDE-SEC04-CONSOLIDATED-OPERATIONAL-ACCEPTANCE.md)

## Architecture preservation and file boundaries

The existing [GEM-02 source handover](handover/OPRUN-GEM02-FRONTEND-REVIEW-PACKAGE.txt) was verified and retained. The **complete original returned GEM-02 V1**, **complete original returned GEM-02 V2**, and **complete central GEM02-C01–C06 conditions** were unavailable in the inspected repository, remote branch names, workspace attachments and accessible Drive and Pages searches. No versions or conditions were reconstructed. The reversible visual direction follows the explicit FE-01 brief and does not claim conformance to missing originals.

| File | Baseline owner and future seam |
| --- | --- |
| `saas/ds/tokens.css` | Existing local Bodoni Moda 500/600 and Manrope variable assets, dark palette and semantic tokens. Put approved colour and typography values here. Check existing font redistribution notices before a release. |
| `saas/ds/retheme.css` | Bridge from tokens to legacy variables and component fallbacks. Restrict approved changes to semantic aliases and scoped component overrides. |
| `saas/ds/layout.css` | Base layout and reduced motion. Use for shared layout semantics. |
| `saas/workspace-mobile.css` | Workspace card and toolbar behaviour at 760 px, with an additional rule at 360 px. |
| `saas/navigation-shell.css` | Rail and drawer transition at 1024 px, with existing keyboard and modal attributes in `saas/navigation-shell.js`. |
| `saas/app.js` | Current global appearance handling defaults to dark. The existing button persists a non-sensitive appearance value. System is proposed as the initial default, and users should be able to choose System, Light or Dark explicitly. A production change here needs additional ownership approval. |

The baseline uses 520, 700 and 760 px refinements and a 1024 px navigation transition. FE-01 samples 390, 820 and 1440 px while retaining those breakpoints. Before rollout, test immediately either side of each transition. Where the inclusive 1024 px rules overlap, verify the exact winning cascade before adopting shared breakpoint definitions. The candidate uses logical block-side borders and padding. The application retains its own direction handling.

## Owner-review previews

The screenshots come from an actual authenticated test application with an isolated synthetic owner, customer and draft quotation. Each candidate is produced by a review-only stylesheet adopted inside the isolated browser after the application loads. The capture selects the theme matching the emulated system preference after load and exercises manual selection using the existing appearance button. No production asset includes this overlay. No new asset, remote font or sensitive storage is introduced. [Candidate CSS](evidence/fe01/candidate.css) · [Capture harness](evidence/fe01/capture.mjs)

| Screen | Desktop 1440 px | Tablet 820 px | Mobile 390 px |
| --- | --- | --- | --- |
| Dark dashboard | [Desktop](evidence/fe01/screens/candidate-dashboard-en-1440-dark.png) | [Tablet](evidence/fe01/screens/candidate-dashboard-en-820-dark.png) | [Mobile](evidence/fe01/screens/candidate-dashboard-en-390-dark.png) |
| Light quotation in Finance | [Desktop](evidence/fe01/screens/candidate-finance-en-1440-light.png) | [Tablet](evidence/fe01/screens/candidate-finance-en-820-light.png) | [Mobile](evidence/fe01/screens/candidate-finance-en-390-light.png) |

[Keyboard-opened mobile navigation](evidence/fe01/screens/candidate-navigation-en-390-dark.png) · [Hindi](evidence/fe01/screens/candidate-dashboard-hi-390-light.png) · [Urdu](evidence/fe01/screens/candidate-dashboard-ur-390-dark.png) · [Arabic](evidence/fe01/screens/candidate-dashboard-ar-390-light.png) · [Baseline captures](evidence/fe01/screens/)

The proposed direction retains the existing dark Obsidian and Champagne treatment, adds warmer Alabaster and Ivory surfaces and Burnished Gold actions in light mode, and gives selected headings a restrained Bodoni display treatment. Manrope remains the Latin interface face. The preview prefers local system Noto fallbacks for Devanagari and Arabic-script text. Availability varies across platforms. The existing app leaves the root language as English for untranslated surfaces and marks translated descendants in their own language.

## Baseline and focused verification

Node v22.22.0, Chromium 156.0.8078.79. Six baseline and nine candidate samples plus a keyboard navigation screenshot. Baseline navigation load 351–931 ms, FCP 236–812 ms, 40–45 resources and 420,863–451,599 bytes transferred. Baseline default was dark in all fresh contexts, including light-system contexts. Manual light was selected for the matching baseline Finance captures.

All samples fit the viewport with zero uncaught page errors and no external-origin requests. English and Hindi reported LTR, Urdu and Arabic RTL. Keyboard Enter exercised appearance selection and opened mobile navigation. Escape closed the drawer. axe reported one serious finding on the 390 px Finance scroll region in both baseline and candidate (`scrollable-region-focusable`). This remains open for the approved implementation. Other sampled states reported zero violations for the selected axe rules. The run is a focused check with the recorded system Chromium. [Command](evidence/fe01/run.txt)

Performance measurements are individual cold browser contexts on an isolated synthetic server. The same process may retain server-side asset bundles. They are comparative observations for the measured screens, with no release budget implied. axe and keyboard checks cover the recorded viewport and states only. Full regression and SEC-04 qualification were outside this visual review.

The first capture attempted to mark the root too early and targeted the unbundled stylesheet. The next attempt applied the correct bundle but waited for a root language state the app intentionally leaves English. The original harness failures and subsequent corrections are preserved. The final harness reads the applied locale preference and checks direction separately. [Initial output](evidence/fe01/initial.txt) · [Second output](evidence/fe01/rerun.txt) · [Measurements](evidence/fe01/measurements.json)

## Owner decisions and rollout

1. Review the palette, display-heading density and light/dark treatment in the screenshots. Select or revise the visual direction before broader changes.
2. Supply the missing originals and reconcile GEM02-C01–C06 against the accepted tree. Confirm ownership for any changes beyond the five proposed stylesheets, especially appearance settings and asset packaging.
3. After approval, implement tokens and bridge styles first, then navigation and workspace layouts. Retain route aliases, IDs, backend permission checks and existing workflows. Qualify keyboard focus and reduced motion, actual fonts and bidirectional rendering across supported device platforms, plus repeatable performance samples before imposing budgets.

The commit carrying this report is the FE-01 publication on `codex/premium-frontend-foundation-01`. [Changed-file inventory](evidence/fe01/changed-files.txt)
