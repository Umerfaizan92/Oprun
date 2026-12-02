# FE-02 — Signature navigation and mobile experience

Accepted base `bfc78ceabfb07f82fad02093b90eb8db6e284e0f` incorporates the FE-01B tested executable `2a86673d76d4f115599b463eac57a00ff1ba0de9`. FE-02 is on `codex/premium-frontend-navigation-02`. The [ownership record](evidence/fe02/ownership.md) records the reservations and the [complete inventory](evidence/fe02/changed-files.txt) records the publication diff. The runtime is confined to six authorised frontend files. The exact tested commit is `133c8256a6be999b0aca2f90bc82d2747e344fc8`. The publication SHA is the verified branch head containing this report and its evidence.

## Navigation and shared interactions

- The existing workspace rail, top-bar trigger, desktop and tablet overlay and contextual page controls remain the single route hierarchy. The mobile dock now has Home, Work, Call, AI and More. Available destinations come from the existing permission-filtered rail. Work prefers Enquiries, then Jobs or Bookings. More opens the same rail. Page sections keep the existing controls in a short scrollable row. The primary row uses safe areas, 48px targets, visible focus and current-page semantics. Keyboard hiding and reduced-motion behaviour reuse the shell.
- The Call panel uses a native modal with Escape, focus restoration, background isolation and an announced status. The existing rail carries its modal semantics, focus loop and inert background. Its pointer scrim stays out of sequential keyboard navigation. Mobile and tablet RTL drawer positioning follows the writing direction. Other shared states and widgets keep their existing implementations. This package introduces no new design system dependency or command palette.
- The browser checked all 62 catalogue items and their legacy aliases, merged links, route and deep-link behaviour, browser Back/Forward and the existing permission-filtered finance and communications surfaces. Role and tenant refusal were also checked against the service. The focused Node selection passed 8/8, and the existing connected browser check passed the desktop and mobile quotation handoff. Appearance, layout, RTL and zoom results are in the browser receipts. CSS zoom and keyboard emulation leave native zoom and device keyboard qualification open.

## Call scope and isolation

The Phone view already implements the dial pad, contacts and recents, with server-gated dial and phonebook reads and separate guarded outgoing calls, webphone and recording. Receptionist handling remains on the existing Receptionist route. The new Call button uses only authenticated `GET /api/saas/comms/dial` and reads the readiness booleans. It does not show phone numbers or contacts. It links to the canonical `#communications/phone` only when the existing server status is ready. Otherwise it explains that business calling is unavailable and points users to workspace administration. There is no simulated call, provider request, call mutation, or automatic fallback from the new panel. Actual inbound and outbound telephony, provider/consent qualification, voicemail and AI handover remain governed by the existing boundaries. The synthetic ready test stops at the link.

The modal aborts its current request and clears the Phone link at workspace invalidation, access changes, page exit or dismissal. A response must still match the open request and current session before it can update the modal. Workspace switching keeps the established server validation and reload. Draft-tracking snapshots remain in memory and are dropped at context invalidation or page exit. A retired save acknowledgement cannot set a new baseline. Existing revision conflict and backend authority paths remain in place. The browser exercised the unavailable state, a synthetic ready state, late response invalidation, staff refusal and foreign-workspace refusal.

## FE-01B observations

| ID | Disposition |
| --- | --- |
| FE01B-O1 | Named, keyboard-focusable Finance regions with visible focus. The browser scrolled an overflowing table with arrow keys, tabbed out, verified page geometry and found no Finance wrapper violation under the previously failing axe rule. Desktop and mobile quotation-to-Finance handoff used the existing financial paths. Full accessibility certification remains open. |
| FE01B-O2 | Deferred. The shared branding endpoint has colour storage but permits owner, admin and super_admin, and the FE-01B loader resets the preview after loading. A safe rollout needs ownership of the branding controller in `saas/app.js` for a dedicated owner-facing flow, an approved server authority policy for the colour field, and verified scoped reload and workspace switching. Existing logos and panel fallback remain. |
| FE01B-O3 | Repeated matched laboratory measurements at both heads, described below. No RUM, production budget, or device qualification claim. |

## Visual evidence

| Surface | Screenshot |
| --- | --- |
| Desktop, dark | [1440px workspace](evidence/fe02/screens/workspace-1440-dark.png) |
| Tablet, light | [820px workspace](evidence/fe02/screens/workspace-820-light.png) |
| Mobile, dark | [390px workspace](evidence/fe02/screens/mobile-dark.png) |
| Landscape, light | [700px workspace](evidence/fe02/screens/workspace-700-light.png) |
| Mobile Call | [Unavailable](evidence/fe02/screens/call-unavailable.png) · [Hindi](evidence/fe02/screens/call-hi.png) · [Urdu](evidence/fe02/screens/call-ur.png) · [Arabic](evidence/fe02/screens/call-ar.png) |
| Mobile Finance | [Scrollable Finance region](evidence/fe02/screens/finance-mobile.png) |

## Verification and historical disposition

The [command receipts](evidence/fe02/commands.md), [exit codes](evidence/fe02/exits.txt) and [browser results](evidence/fe02/screens/browser.json) cover Node 22.22.0 with local Chromium 156.0.8078.79. Browser requests stayed on loopback. Full verification, exact pinned-browser S4-O3 and native-device qualification remain open. Durable scratch had approximately 42 MiB. Focused fixtures ran in shared memory.

The unchanged [historical mobile test](../../scripts/mobile-workspace.test.mjs) passes 9/9 on FE-01B. On FE-02 it passes 8/9 because its original lead assertion requires the Menu-only dock and forbids primary links. The new browser successor checks the approved primary row, the existing drawer and sections, and all 62 routes and aliases. The historical test and its results are preserved. Integrated gate adoption of the successor is for central acceptance. The initial browser run exposed workspace locale preference being distinct from document language. A subsequent run targeted the first Finance wrapper instead of the overflowing wrapper. Their logs are preserved beside the passing receipts.

## Comparative laboratory evidence

Three fresh browser contexts per size and screen and per revision. Values are medians, FE-01B → FE-02. Latency values are milliseconds, transfer is bytes and CLS is unitless. Drawer handoff measures the scripted click through the dialog becoming visible. The [control](evidence/fe02/performance-fe01b-control.json) and [FE-02](evidence/fe02/performance-fe02.json) samples include the individual observations.

| Screen | Width | Load | FCP | Transfer | CLS | Long tasks | Drawer handoff |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| dashboard | 1440 | 519 → 496 | 496 → 336 | 408826 → 411842 | 0.000 → 0.000 | 119 → 60 | — |
| finance | 1440 | 397 → 485 | 268 → 300 | 452508 → 455592 | 0.019 → 0.020 | 123 → 135 | — |
| dashboard | 820 | 469 → 389 | 292 → 272 | 408827 → 411842 | 0.001 → 0.001 | 119 → 107 | — |
| finance | 820 | 399 → 411 | 296 → 232 | 452508 → 455591 | 0.036 → 0.037 | 94 → 133 | — |
| dashboard | 390 | 422 → 511 | 292 → 388 | 408827 → 421906 | 0.000 → 0.077 | 127 → 266 | 43 → 65 |
| finance | 390 | 422 → 518 | 292 → 372 | 452508 → 455592 | 0.040 → 0.106 | 144 → 72 | — |

These are loopback Chromium laboratory samples, including server and test-machine timing variance. The old FE-01 and FE-01B single samples remain preserved. At 390px, median first paint was 96 ms slower on the dashboard and 80 ms slower in Finance. Median layout shift also rose on both mobile screens. The extra dock row changes the shell geometry as the existing dock observer reports its height. The samples do not isolate that effect from the rest of startup. Mobile layout stability and startup profiling remain open for integrated qualification.

## Next package and release gates

FE-03, adaptive dashboard, onboarding, AI interaction and permitted subscriber agent presentation, is next for central authorisation. The [Signature amendment](OPRUN-SIGNATURE-CINEMATIC-MASTER-IMPLEMENTATION-AMENDMENT.md) remains the roadmap for original logo assets, AI identities and introductions, Oprun Central, Founder **Faizan Sabir**, public showroom and genuine product and agent demonstrations. GEM02-C01–C06, the programme dependencies and all release restrictions carry forward.
