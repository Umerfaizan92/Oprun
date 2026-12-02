# FE-01B — Oprun Signature visual foundation

FE-01B is ready for central acceptance. The foundation implements System, Light and Dark appearance, the approved palette and responsive workspace refinements. The amended product requirements and future package ownership are recorded in the [Signature amendment](OPRUN-SIGNATURE-CINEMATIC-MASTER-IMPLEMENTATION-AMENDMENT.md).

## Provenance and ownership

| Checkpoint | Commit |
| --- | --- |
| Accepted engineering | `7c9cd0c359c99adaf445cdb78b999e1221233886` |
| Accepted executable | `81e1a3095bec6099f4a5c695291d3753e81b4700` |
| FE-01 preview and last recovered verification | `d125d61ed584e613038cd6b12f7c9f7e8862dbf5` |
| FE-01B runtime | `f5897353f81f53469acd1f460842e775fda5e5cc` |
| Exact tested executable | `2a86673d76d4f115599b463eac57a00ff1ba0de9` |

The isolated FE-01B worktree contained four unstaged frontend files and no FE-01B verification receipt. Codex recovered those edits and worked on `codex/premium-frontend-implementation-01b`. The runtime diff is confined to `saas/app.js` for appearance and the five approved CSS files. See the [complete changed-file inventory](evidence/fe01b/changed-files.txt). The report publication adds documentation, measurement tooling and evidence to the tested executable. The pushed branch head identifies the exact publication commit.

## Implemented foundation

- System mode follows the current OS preference and subsequent OS changes. Manual Light and Dark survive reload and preserve existing explicit choices. Browser storage holds the appearance choice. Theme selection runs before the authenticated workspace is shown. The initial unauthenticated shell retains its authored styling.
- Semantic Obsidian, Graphite, Gold, Silver and Alabaster tokens support legible controls across both themes. The typography uses existing local assets and multilingual fallbacks. Separate redistribution licensing for the local fonts remains unverified. No external font requests were introduced.
- The appearance dialog uses keyboard-operable native controls, visible focus, Escape dismissal and focus restoration. The shell aligns drawer behaviour with the 1024px boundary and accommodates narrow landscape layouts.
- Existing authorised logo and business-name behaviour is preserved. The scoped accent renderer applies an accessible foreground and surface contrast check to a branding-panel control and falls back when the value is unsuitable. The workspace has no corresponding custom accent input, so this is a foundation verified against a synthetic panel. An operational owner-facing accent control needs `saas/workspace.html` ownership and separate tenant-scoped persistence and reload verification.

## Original brand assets

The live homepage referenced `saas/oprun-icon.svg` and `saas/oprun-mark.svg`. Direct retrieval matched the tracked bytes. The tracked mark also matches `saas/oprun-logo.svg`. The original assets are preserved.

| Asset | SHA-256 |
| --- | --- |
| `saas/oprun-icon.svg` | `98950bb729bfe1ab915624f057c5404c8e7fc4bef38aa237d16b9122c4666971` |
| `saas/oprun-mark.svg` | `60e5d0c263515ce5ff57ec85a687843495dba3d4eee6c17bd9a0e2f436f253d6` |
| Tracked favicon | `c4b0e1fed729f887c2dc9c6cea59979ab9872d774e248c9eda6613a1418ae816` |

Layered originals and the planned derived assets remain outstanding for WEB-01.

## Application evidence

| View | Dark dashboard | Light Finance |
| --- | --- | --- |
| Desktop 1440px | [Dark](evidence/fe01b/screens/dashboard-1440-dark.png) | [Light](evidence/fe01b/screens/finance-1440-light.png) |
| Tablet 820px | [Dark](evidence/fe01b/screens/dashboard-820-dark.png) | [Light](evidence/fe01b/screens/finance-820-light.png) |
| Mobile 390px | [Dark](evidence/fe01b/screens/dashboard-390-dark.png) | [Light](evidence/fe01b/screens/finance-390-light.png) |
| Landscape 844px | [Dark](evidence/fe01b/screens/dashboard-844-dark.png) | [Light](evidence/fe01b/screens/finance-844-light.png) |

[English](evidence/fe01b/screens/appearance-en-390.png), [Hindi](evidence/fe01b/screens/appearance-hi-390.png), [Urdu](evidence/fe01b/screens/appearance-ur-390.png) and [Arabic](evidence/fe01b/screens/appearance-ar-390.png) capture the localised appearance dialog. The [FE-01 baseline](evidence/fe01/) includes the original screenshots and timings.

## Verification and limits

Node 22.22.0, Chromium 156.0.8078.79 and Playwright 1.62.1 ran [the focused launcher](evidence/fe01b/verify.sh) on the exact tested commit. [Environment and tree](evidence/fe01b/context.txt), [exit receipts](evidence/fe01b/exits.txt) and [browser measurements](evidence/fe01b/screens/measurements.json) are preserved.

- Passed System and manual appearance, reload and OS changes, keyboard operation, locale and RTL checks, all 17 requested widths plus 760/761px, landscape and a 125% CSS zoom sample. The exercised screens had no page exceptions or external resource origins. Browser emulation leaves native device and virtual-keyboard qualification open.
- Connected-workflow and branding tests passed 5/5. The actual quotation handoff passed at 1280px and 390px. Manifest verification and secret scanning passed. Initial accent-field timeout and manifest mismatch are preserved in [initial results](evidence/fe01b/initial/). The accent check now models the available renderer directly, and the manifest was regenerated before freezing the tested commit.
- The pre-existing mobile Finance scroll region still raises axe `scrollable-region-focusable`. The bounded follow-up needs ownership of `saas/workspace-finance-platform.js` to give the overflowing table wrapper keyboard focus and an accessible name, then verify scrolling and focus. These focused checks leave full WCAG 2.2 AA qualification open.
- The environment had about 41.6 MiB available under durable `/tmp`. Focused browser fixtures used shared memory. Full qualification was outside this tranche. Exact pinned-browser qualification S4-O3 remains open.

### Comparative laboratory samples

Single fresh browser contexts per screen and width. Each cell shows FE-01 baseline → FE-01B, in milliseconds for navigation/load and FCP, and bytes for transfer. These samples show variance and do not establish a performance budget or real-user result. See the [raw samples](evidence/fe01b/performance.json) and [runner](evidence/fe01b/performance.mjs).

| Screen | Width | Load | FCP | Transfer |
| --- | ---: | ---: | ---: | ---: |
| Dashboard | 1440 | 931 → 1084 | 812 → 968 | 421655 → 418889 |
| Finance | 1440 | 424 → 450 | 248 → 304 | 451599 → 452509 |
| Dashboard | 820 | 415 → 460 | 256 → 304 | 420863 → 408827 |
| Finance | 820 | 503 → 501 | 344 → 328 | 451599 → 452509 |
| Dashboard | 390 | 372 → 446 | 252 → 348 | 420863 → 408827 |
| Finance | 390 | 351 → 443 | 236 → 280 | 450807 → 452509 |

Media, memory, interaction latency and real-device performance remain future measurements.

## Remaining packages

FE-02 is the next incomplete package, pending central acceptance. It covers accessible shared components and prominent authorised mobile Call navigation with an honest unavailable state. The amendment preserves the full FE and WEB sequence, the initial source-derived AI workforce inventory and the future registry, introductions, demonstration and claims registers. Founder requirements use **Faizan Sabir** with the proposed designation **Founder & CEO, Oprun**. Neither photograph was available, and no Founder profile or media was published. The original GEM-02 V1/V2 and original Master Owner Requirements remain separate recovery dependencies. All activation and release gates remain open.
