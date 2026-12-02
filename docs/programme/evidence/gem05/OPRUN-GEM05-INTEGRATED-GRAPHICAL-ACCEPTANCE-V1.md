# OPRUN-GEM05-INTEGRATED-GRAPHICAL-ACCEPTANCE-V1

| Review Metadata | Value |
| --- | --- |
| Document ID | `OPRUN-GEM05-INTEGRATED-GRAPHICAL-ACCEPTANCE-V1` |
| Role | Independent Design, Product Experience & Architecture Reviewer (Gemini Pro) |
| Repository | `Umerfaizan92/Oprun` |
| Integrated Branch | `codex/integrated-frontend-int02-20261203` (merge commit `589dde31807ff0a9f271965a832f7eb5e54d2616`) |
| Provisionally Accepted Publication | `3a7c5cfbbe95f25329d161b7034becd3f3742106` (tested runtime `95cd4f6e38861093ed35a5865642cec49092ce8c`) |
| Archive Provenance | `OPRUN-INT02-INDEPENDENT-GRAPHICAL-REVIEW.zip` (`17,343,284` bytes, SHA-256 `f52d150a9180b77f1322df2d071847230ba49220f5883fec9b675ba831c14bff`, 106 entries) |
| Review Classification | **Read-Only Independent Integrated Graphical Acceptance Report** |
| Owner-Review Readiness Verdict | **Conditionally Ready for Private Owner Review** (all 4 Major visual/layout defects in Section 4 must be resolved before any public activation; zero repository changes, deployment, or expenditure performed) |

---

## 1. Exact Screenshot Filenames Inspected, Provenance & Limitations

### 1.1 Supporting Documents & Provenance Metadata Inspected
* `README.md` (14,528 bytes — 7-group catalogue of 87 PNGs + 1 JSON)
* `SCREENSHOT-INDEX.csv` (27,017 bytes — exact viewport vs. PNG dimensions and provenance)
* `docs/programme/OPRUN-INT-02-FINAL-FRONTEND-INTEGRATION-COMPLETION.md` (5,751 bytes)
* `docs/programme/evidence/int02/REVIEW.md` (2,278 bytes)
* `docs/programme/evidence/int02/screens/central/observations.json` (1,627 bytes — Chromium `151.0.7922.34`, Node `v22.22.0`, 9 samples at `1440px`, `820px`, `390px`, `0` console errors, `0` external requests)

### 1.2 Exact PNG Screenshots Visually Inspected Across All 7 Representative Groups (34 PNGs)
1. **Group A — Public Website & Brand Identity (9 PNGs):**
   * `home-1440-dark.png` (`1440 × 900`, System Dark, English)
   * `home-768-light.png` (`768 × 900`, System Light, English)
   * `home-360-dark.png` (`360 × 900`, System Dark, English)
   * `feature-customers-1440-dark.png` (`1440 × 900`, System Dark, English)
   * `feature-customers-768-light.png` (`768 × 900`, System Light, English)
   * `feature-customers-360-dark.png` (`360 × 900`, System Dark, English)
   * `compact-preview-768.png` (`768 × 900`, System Light, English)
   * `compact-preview-360.png` (`360 × 900`, System Dark, English)
   * `private/owner-review-website-system-mobile.png` (`390 × 844`, System Light, English — showing embedded Desktop Dark, Desktop Light, Tablet Light, and Mobile Light homepage captures)
2. **Group B — Private Founder, AI Workforce & Showroom (11 PNGs):**
   * `private/owner-review-founder-dark-desktop.png` (`1440 × 900`, Dark, English)
   * `private/owner-review-founder-light-tablet.png` (`820 × 1180`, Light, English)
   * `private/owner-review-founder-system-mobile.png` (`390 × 844`, System Light, English)
   * `private/owner-review-workforce-dark-desktop.png` (`1440 × 900`, Dark, English)
   * `private/owner-review-workforce-light-tablet.png` (`820 × 1180`, Light, English)
   * `private/owner-review-workforce-system-mobile.png` (`390 × 844`, System Light, English)
   * `private/owner-review-showroom-dark-desktop.png` (`1440 × 900`, Dark, English)
   * `private/owner-review-showroom-light-tablet.png` (`820 × 1180`, Light, English)
   * `private/owner-review-showroom-system-mobile.png` (`390 × 844`, System Light, English)
   * `showroom/dark-demo-desktop.png` (`1440 × 900`, System Dark, English)
   * `showroom/light-demo-mobile.png` (`390 × 844`, System Light, English)
3. **Group C — Registration, Sign-In & Adaptive Onboarding (4 PNGs):**
   * `register-1440-dark.png` (`1440 × 900`, System Dark, English)
   * `sign-in-768-light.png` (`768 × 900`, System Light, English)
   * `sign-in-360-dark.png` (`360 × 900`, System Dark, English)
   * `workspace-onboarding.png` (`1280 × 900`, System Dark, English)
4. **Group D — Subscriber Core Operations (6 PNGs):**
   * `workspace-dashboard.png` (`1280 × 900`, System Dark, English)
   * `workspace-customers.png` (`1280 × 900`, System Dark, English)
   * `workspace-enquiries.png` (`1280 × 900`, System Dark, English)
   * `workspace-jobs.png` (`1280 × 900`, System Dark, English)
   * `workspace-products.png` (`1280 × 900`, System Dark, English)
   * `workspace-finance.png` (`1280 × 900`, System Dark, English)
5. **Group E — Communications, Growth & Media Studio (5 PNGs):**
   * `workspace-inbox.png` (`1280 × 900`, System Dark, English)
   * `workspace-growth.png` (`1280 × 900`, System Dark, English)
   * `workspace-studio.png` (`1280 × 900`, System Dark, English)
   * `workspace-subscriber-website.png` (`1280 × 900`, System Dark, English)
   * `phone-en-390.png` (`390 × 900`, System Dark, English)
6. **Group F — Oprun Central (4 PNGs):**
   * `central/central-1440.png` (`1440 × 900`, System Dark, English)
   * `central/central-820.png` (`820 × 900`, System Light, English)
   * `central/central-390.png` (`390 × 900`, System Dark, English)
   * `central/agents-mobile.png` (`390 × 900`, System Light, English)
7. **Group G — Multilingual & RTL Presentation (6 PNGs — including English mobile baseline):**
   * `phone-hi-820.png` (`820 × 900`, Light, Hindi)
   * `phone-ur-1440.png` (`1440 × 900`, Dark, Urdu RTL)
   * `team-chat-en-390.png` (`390 × 900`, System Dark, English)
   * `team-chat-hi-820.png` (`820 × 900`, Light, Hindi)
   * `team-chat-ur-1440.png` (`1440 × 900`, Dark, Urdu RTL)
   * `team-chat-ar-390.png` (`390 × 900`, System Light, Arabic RTL)

### 1.3 Provenance & Inspection Limitations
* **Representative Selection Boundary:** 34 representative uncompressed PNGs covering all 7 groups were visually inspected directly; the remaining 53 PNGs in the 87-file archive are redundant theme/viewport permutations (`*-light-desktop`, `*-dark-mobile`, etc.) already represented across the inspected matrix.
* **Static Visual Evidence Only:** Static screenshots confirm visual layout, typography, palette contrast, RTL mirroring, and placeholder governance copy under synthetic fixtures (`Chromium 151.0.7922.34`, reduced motion enabled). They do **not** establish live interactive behaviour, WCAG keyboard/screen-reader compliance, backend API authorization, real-user performance telemetry, or production readiness.
* **Empty/Default Fixture Views:** Subscriber workspace captures (`workspace-*`) show unseeded default empty states (`0` records / `$0.00`) rather than populated multi-row data tables.
* **Full Suite Preflight Limitation:** Per `OPRUN-INT-02-FINAL-FRONTEND-INTEGRATION-COMPLETION.md`, the full integrated test suite was blocked by disk space (`41.6 MB` free vs `536.9 MB` required), so verification rests on focused browser/contract suites (`67/67`, `47/47`, `21/21`, `17/17`, `16/16`, `12/12`).

---

## 2. Graphical Acceptance Assessment by Product Area (1–18)

| # | Product Area | Inspected Evidence | Graphical Verdict | Assessment Summary |
| --- | --- | --- | --- | --- |
| 1 | **Premium Public Homepage** | `home-1440-dark.png`, `home-768-light.png`, `home-360-dark.png`, `compact-preview-768.png`, `compact-preview-360.png`, `owner-review-website-system-mobile.png` | **Conditional** | Strong `Bodoni Moda` + `Manrope` editorial hierarchy, `RUN THE WORLD. / Run your world. You approve.` framing, and fixed inline mobile story previews; marred by white corners on the orbital galaxy hero poster (`GEM05-MAJ-01`) and hidden wordmark at `360px` (`GEM05-MAJ-02`). |
| 2 | **Public Feature & Industry Pages** | `feature-customers-1440-dark.png`, `feature-customers-768-light.png`, `feature-customers-360-dark.png` | **Accepted** | Clean breadcrumb, asymmetric hero stage with gold briefcase icon, responsive 4-column to 1-column card stack, and high contrast in both Dark and Light themes. |
| 3 | **Registration & Sign-In** | `register-1440-dark.png`, `sign-in-768-light.png`, `sign-in-360-dark.png` | **Conditional** | Crisp split registration and centered sign-in forms with clear Operator sign-in separation; `sign-in-768-light.png` fails to switch to Light theme (`GEM05-MAJ-03`), and unapproved `24/7` floating badges appear (`GEM05-MIN-02`). |
| 4 | **Adaptive Onboarding** | `workspace-onboarding.png` | **Accepted (Minor overlap)** | Clean 23-step guided business interview with voice/text options, explicit privacy guardrail, and `Mark unknown` / `Mark conflicting` controls; bottom-left `Office chat` pill slightly touches `Speak` button (`GEM05-MAJ-04`). |
| 5 | **Subscriber Dashboard** | `workspace-dashboard.png` | **Accepted** | Executive `Good day, Alex.` greeting, 5 clear operational KPI rows, quick-action priority pills, and an exemplary 6-dimension capability status panel (`Role`, `Subscription`, `Owner configuration`, `Provider connection`, `Regulated operations`, `Platform activation`). |
| 6 | **Customers & Enquiries** | `workspace-customers.png`, `workspace-enquiries.png` | **Accepted** | Consistent search/filter split layout, clean empty states, and clear human-approval reminders on pipeline progression. |
| 7 | **Jobs & Products** | `workspace-jobs.png`, `workspace-products.png` | **Accepted** | Clear `Human approval retained` and `Eligibility engine` badges on Jobs; clean 4-card stock summary (`Items tracked`, `Stock value`, `Running low`, `Not moving`) and helpful `"Not every business needs this section"` empty-state copy on Stock & Supplies. |
| 8 | **Finance** | `workspace-finance.png` | **Accepted (Minor overlap)** | Cohesive 6-card financial summary (`Income`, `Job costs`, `Overheads`, `Profit`, `Still owed`, `GST estimate`) with tabular numerals and `Owner and admin only` badge; bottom floating launchers cover lower chart rows (`GEM05-MAJ-04`). |
| 9 | **Unified Inbox** | `workspace-inbox.png` | **Accepted (Minor overlap)** | Well-structured channel (`All`, `Email`, `SMS`, `WhatsApp`, `Calls and voicemail`, `Website forms`, `Social`) and status filters with explicit approval banner; floating launchers cover bottom `Show`/`Search` controls (`GEM05-MAJ-04`). |
| 10 | **Phone & Mobile Call** | `phone-en-390.png`, `phone-hi-820.png`, `phone-ur-1440.png` | **Conditional** | Preserves prominent gold `Call` tab in `Home \| Work \| Call \| AI \| More` mobile dock; however, `phone-en-390.png` renders a redundant floating `Recents` pill over footer links (`GEM05-MAJ-05`), and Hindi/Urdu views leave setup body copy in English (`GEM05-MAJ-06`). |
| 11 | **Team Chat** | `team-chat-en-390.png`, `team-chat-hi-820.png`, `team-chat-ur-1440.png`, `team-chat-ar-390.png` | **Conditional** | Clean staff-only chat drawer with role badges (`owner`), timestamps, and RTL mirroring in Urdu/Arabic; input placeholder (`Message your team...`) and `Send` button remain untranslated in Hindi, Urdu, and Arabic (`GEM05-MAJ-06`), and `team-chat-hi-820.png` lacks a visible close/clear gap over footer links. |
| 12 | **Marketing & Growth** | `workspace-growth.png` | **Accepted** | Clear 30-day content planner empty state, explicit channel connection pills, and strict pre-publish human approval banner. |
| 13 | **Media Studio** | `workspace-studio.png` | **Accepted** | Clean `Library`, `Reels`, `Editor`, `AI video` tabs, file-type filters (`All`, `Videos`, `Photos`, `Audio`), and `200 MB` upload dropzone. |
| 14 | **Subscriber Website & SEO** | `workspace-subscriber-website.png` | **Accepted (Minor clip)** | Clear 7-step website readiness checklist and honest domain hosting notice; rightmost `SEO · Reports` tab clips slightly at `1280px` (`GEM05-MIN-04`). |
| 15 | **Oprun Central** | `central-1440.png`, `central-820.png`, `central-390.png`, `agents-mobile.png` | **Conditional** | Strong operational separation, clear `Needs attention: Urgent` backup alert, KPI cards, and honest deterministic reporting job roster (`13 Active`); footer displays marketing `"Run the world"` banner (`GEM05-MAJ-07`) and mobile/tablet header drops Oprun orbital icon. |
| 16 | **Private Founder Presentation** | `owner-review-founder-dark-desktop.png`, `owner-review-founder-light-tablet.png`, `owner-review-founder-system-mobile.png` | **Accepted** | Dignified editorial layout for **Faizan Sabir** (`Founder & CEO, Oprun`), explicit `PRIVATE PREVIEW PLACEHOLDER` for portrait, zero fabricated bio/video claims, and clear `VISION`, `MISSION`, and `RUN THE WORLD.` pillars. |
| 17 | **Private AI Workforce Presentation** | `owner-review-workforce-dark-desktop.png`, `owner-review-workforce-light-tablet.png`, `owner-review-workforce-system-mobile.png` | **Conditional** | Excellent governance framing (`PROPOSED CANDIDATE · NOT APPROVED`, `AI identity · illustrated portrait`) across desktop and tablet; at `390px` mobile, the wrapped `.sp-tabs` pill border clips `"Front office"` and `"Operations"` (`GEM05-MAJ-08`). |
| 18 | **Private Interactive Showroom** | `owner-review-showroom-{dark-desktop,light-tablet,system-mobile}.png`, `dark-demo-desktop.png`, `light-demo-mobile.png` | **Accepted** | High-craft synthetic demonstration stage with `Off/Manual` + `5/10/15/20s` timing controls, 9 category filter pills, and rich full-demonstration modal explicitly noting engineering/release status and absence of recorded video. |

---

## 3. Prioritised Findings Register (Critical, Major, Minor & Optional)

### Critical Findings
* **None (0 Critical Engineering/Visual Defects).** All unapproved Founder, AI Workforce, and Showroom items remain gated from public routes (`noindex` offline owner review), and no subscriber PII or unactivated regulatory claims leak into Oprun Central or public pages.

### Major Findings (Confirmed Visual & Consistency Defects)

1. **`GEM05-MAJ-01` — White Triangular Corner Artefacts on Orbital Galaxy Hero Poster**
   * **Evidence:** `home-1440-dark.png`, `home-768-light.png`, `home-360-dark.png`.
   * **Description:** Inside the `#070B14` Obsidian film stage (`.sp-cine__stage`), the square `1:1` orbital galaxy image has four opaque white (`#FFFFFF`) corners outside its rounded-square border, producing harsh white triangles against the dark stage in all three viewports.
   * **Recommended Bounded Correction:** Supply a transparent-alpha orbital galaxy SVG/WebP asset (matching the dark/transparent background of `/saas/oprun-icon.svg`) or apply a circular radial mask so the galaxy blends seamlessly into `#070B14`.
   * **Measurable Acceptance Criteria:** Zero `#FFFFFF` corner pixels outside the orbital galaxy emblem across `1440px`, `768px`, and `360px` homepage captures in Dark and Light themes.

2. **`GEM05-MAJ-02` — Oprun Wordmark Hidden on Narrow Phones (`360px`)**
   * **Evidence:** `home-360-dark.png`, `feature-customers-360-dark.png`, `compact-preview-360.png`.
   * **Description:** Below `360px`, `.sp-brand__lockup` (`Oprun`) is hidden, leaving only the icon on the left side of the public header.
   * **Recommended Bounded Correction:** Keep the `Oprun` wordmark visible down to `320px` (hiding only `.sp-brand__slogan` below `720px`) by reducing horizontal padding on the appearance icon button (`36px`) and primary CTA (`0.6rem` inline padding).
   * **Measurable Acceptance Criteria:** Both the orbital galaxy icon and `Oprun` wordmark are visible with zero wrapping or horizontal overflow at `360 × 900` and `320 × 568`.

3. **`GEM05-MAJ-03` — Sign-In Page Ignores System Light Appearance**
   * **Evidence:** `sign-in-768-light.png`.
   * **Description:** Captured under `System Light` appearance, `sign-in-768-light.png` renders in dark Obsidian/Graphite rather than the Alabaster/Ivory Light theme seen in `home-768-light.png`.
   * **Recommended Bounded Correction:** Bind `sign-in.html` to the same `oprun-appearance` `<head>` script and `[data-theme="light"]` token overrides used by `index.html` and `register.html`.
   * **Measurable Acceptance Criteria:** `sign-in-768-light.png` renders on `#F7F6F2` Alabaster canvas with `#FFFFFF` card surface and WCAG 2.2 AA contrast.

4. **`GEM05-MAJ-04` — Desktop Floating Bottom Launchers (`Office chat` & `Ask Oprun`) Overlap Lower Form & Filter Controls**
   * **Evidence:** `workspace-onboarding.png`, `workspace-finance.png`, `workspace-inbox.png`, `workspace-growth.png`.
   * **Description:** Fixed bottom-left (`Office chat`) and bottom-right (`Ask Oprun`) pills overlap interactive controls at the bottom of the `900px` viewport—specifically obscuring `Show` and `Search` in `workspace-inbox.png` and touching `Speak` in `workspace-onboarding.png`.
   * **Recommended Bounded Correction:** Add `padding-bottom: 5.5rem` to `.content-wrap` on desktop workspace pages so the bottom of every scrolled form/list clears both floating launchers with $\ge 16\text{px}$ vertical margin.
   * **Measurable Acceptance Criteria:** Zero bounding-box intersection between `.sc-launch` / `.copilot-launch` and any interactive `<input>`, `<select>`, or `<button>` when scrolled to page bottom at `1280 × 900`.

5. **`GEM05-MAJ-05` — Duplicate Floating `Recents` Pill Overlaps Footer Links on Mobile Phone View**
   * **Evidence:** `phone-en-390.png`, `team-chat-ar-390.png`.
   * **Description:** On `390px` mobile Phone views, a floating gold `Recents` pill hovers above the bottom dock and overlaps `.app-footer` links (`Trust Center`, `Connected services`, and subscription status text), while `Recents` is already highlighted in the sub-dock bar directly below.
   * **Recommended Bounded Correction:** Remove the redundant floating `Recents` overlay on mobile viewports where the bottom contextual sub-dock is displayed, and add bottom clearance on `.app-footer`.
   * **Measurable Acceptance Criteria:** Zero overlapping text or buttons above the mobile bottom dock at `390 × 900` in English and Arabic.

6. **`GEM05-MAJ-06` — Incomplete String Localisation in Hindi, Urdu & Arabic Phone and Team Chat Views**
   * **Evidence:** `phone-hi-820.png`, `phone-ur-1440.png`, `team-chat-hi-820.png`, `team-chat-ur-1440.png`, `team-chat-ar-390.png`.
   * **Description:** Primary card body copy (`"Calls go from this device..."`), `"Connect number"` CTA, and Team Chat input placeholder (`"Message your team..."`) / `"Send"` button remain in English on Hindi, Urdu, and Arabic screens, and `"Harbour Plumbing"` truncates in LTR order inside the RTL header.
   * **Recommended Bounded Correction:** Add dictionary keys for Phone setup copy and Team Chat composer controls in `saas/locale/{hi,ur,ar}.js`, tag any unreviewed fallback nodes with `lang="en"`, and set `dir="auto"` on tenant organisation names.
   * **Measurable Acceptance Criteria:** Zero untranslated UI chrome strings in Phone and Team Chat across `hi`, `ur`, and `ar` captures.

7. **`GEM05-MAJ-07` — Oprun Central Console Renders Public Marketing Slogan Footer & Drops Mobile Logo**
   * **Evidence:** `central-1440.png`, `central-820.png`, `central-390.png`, `agents-mobile.png`.
   * **Description:** `central-1440.png` displays a large `"OPRUN CENTRAL / Run the world"` marketing hero banner at the bottom of the operator dashboard, while `central-820.png` and `central-390.png` hide the Oprun orbital logo when the navigation rail collapses.
   * **Recommended Bounded Correction:** Replace the marketing `"Run the world"` banner in `office/console.html` with a compact operational build/environment footer, and keep the `32px` Oprun orbital mark visible next to `≡ Menu` on `<= 1024px`.
   * **Measurable Acceptance Criteria:** Zero marketing slogan banners inside `/office/console.html`; Oprun orbital mark visible across `1440px`, `820px`, and `390px`.

8. **`GEM05-MAJ-08` — Multi-Line Pill Radius Clips Department Tab Labels on Mobile AI Workforce Preview**
   * **Evidence:** `owner-review-workforce-system-mobile.png`.
   * **Description:** At `390px`, the wrapped `.sp-tabs` filter container applies `border-radius: 999px` across a 4-line block, slicing off the left characters of `"Front office"` (`"ont office"`) and `"Operations"` (`"erations"`).
   * **Recommended Bounded Correction:** Use `flex-wrap: nowrap; overflow-x: auto` on `.sp-tabs` below `700px` (or set `border-radius: 16px` when wrapped) so tab text is never clipped.
   * **Measurable Acceptance Criteria:** All 5 department tab labels (`Front office 2`, `Communications 3`, `Growth and media 4`, `Operations 3`, `People 1`) render 100% unclipped at `390 × 844`.

### Minor Findings

* **`GEM05-MIN-01` — Sticky Topbar Clips Top of Scrolled Story Heading at `360px`:** In `compact-preview-360.png`, `"One Tuesday, handled"` is partially tucked under the sticky header; add `scroll-margin-top: 5.5rem` on `.sp-story`.
* **`GEM05-MIN-02` — Unapproved Commercial Pricing & `"24/7"` Floating Widget on Public/Auth Pages:** `home-1440-dark.png`, `register-1440-dark.png`, and `sign-in-*.png` display hardcoded `A$49`–`A$149 + GST`, `"Built for Australian service businesses"`, and a `"24/7"` floating help pill; retain behind owner commercial/content approval (`GEM03-C08`).
* **`GEM05-MIN-03` — Duplicate Sub-Navigation Pill Row in Subscriber Workspace:** `workspace-onboarding.png`, `workspace-jobs.png`, `workspace-finance.png`, and `workspace-inbox.png` repeat the active page name in two consecutive pill bars; collapse redundant single-child parent strips.
* **`GEM05-MIN-04` — Topbar Ellipsis Truncation on Desktop (`1280px`) & Website SEO Tab Clipping:** `"English (Australi…"`, `"Harbour Plumbing…"`, and `"SEO · Report"` truncate despite open horizontal space; widen label containers or use concise labels (`"English (AU)"`, `"Reports"`).
* **`GEM05-MIN-05` — Duplicate Heading Inside Proposed `/showroom` Preview & Tight `<h1>` Margin in Owner Review:** `owner-review-showroom-*.png` repeats `"See every part of Oprun at work"` / `"See Oprun at work"` consecutively, and `owner-review-{founder,workforce}-*.png` has `< 4px` clearance between `<h1>` and the notice box; deduplicate the showroom heading and add `margin-bottom: 0.75rem` on review `<h1>`s.

### Optional Enhancements
* **`GEM05-OPT-01` — Business-Model Filter on `/showroom`:** Add a `Service` / `Product` / `Hybrid` / `Mobile` filter alongside the 9 functional categories in `owner-review-showroom-*` so owners can preview industry-relevant features immediately.
* **`GEM05-OPT-02` — Populated Fixture Seed for Subscriber Core Operations QA:** Seed synthetic customers, jobs, and invoices in the INT-03 screenshot capture script so populated table/list densities are visually verified alongside empty states.

---

## 4. Consolidated Acceptance Matrix & Owner-Review Readiness Verdict

### 4.1 Owner-Review Readiness Determination
* **Private Owner Review (`OPRUN-OWNER-REVIEW.html`):** **Ready for private owner inspection**, provided the Owner is informed of `GEM05-MAJ-08` (mobile department tab pill clipping at `390px`) and `GEM05-MIN-05` (duplicate showroom intro heading). All unapproved Founder, AI Workforce, and Showroom items remain safely gated from public routes.
* **Public Website & Integrated Release Activation:** **Not yet ready for public activation.** Codex must resolve `GEM05-MAJ-01` through `GEM05-MAJ-08`, obtain explicit Owner sign-off in `OPRUN-PUBLIC-CONTENT-OWNER-APPROVAL-REGISTER.md` (including Founder portrait/copy, AI candidate approvals, and commercial pricing/positioning), and clear the open full-suite disk preflight and release gates (`D1`, `D2`, `P1`, `PRG08`, `O4`, `ACT-LT`, `V-10`, `V-11`).

### 4.2 Measurable Acceptance Criteria for Next Bounded Polish Increment
1. **Orbital Poster (`GEM05-MAJ-01`):** `0` white corner pixels around the galaxy emblem on `home-{1440,768,360}`.
2. **Mobile Header (`GEM05-MAJ-02`):** `Oprun` wordmark visible at `360px` and `320px` with `0` horizontal overflow.
3. **Sign-In Theme Parity (`GEM05-MAJ-03`):** `sign-in-768-light` renders in Light theme (`#F7F6F2` / `#FFFFFF`) with `0` WCAG AA contrast violations.
4. **Floating Overlay Clearance (`GEM05-MAJ-04`, `GEM05-MAJ-05`):** `0` overlap between bottom floating pills (`Office chat`, `Ask Oprun`, mobile `Recents`) and underlying form inputs, submit buttons, or footer links across `390px` and `1280px`.
5. **Multilingual Completeness (`GEM05-MAJ-06`):** `100%` of Phone setup card strings and Team Chat input/button labels localised in `hi`, `ur`, and `ar` with `dir="auto"` tenant names.
6. **Oprun Central Branding (`GEM05-MAJ-07`):** Marketing `"Run the world"` banner removed from `/office/console.html`; orbital logo visible across `1440px`, `820px`, and `390px`.
7. **Mobile Pill Tabs (`GEM05-MAJ-08`):** `0` clipped characters on `.sp-tabs` department filters at `390px`.

---

*End of `OPRUN-GEM05-INTEGRATED-GRAPHICAL-ACCEPTANCE-V1`. Read-only independent graphical review complete; stopped for central coordination.*