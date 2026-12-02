# OPRUN WEB-03: Interactive Product Showroom, completion report

| Item | Value |
|---|---|
| Branch | `claude/web03-interactive-showroom-20261203` |
| Baseline (WEB-02, provisionally accepted) | `4cfb9897f8b4e0872d08327dd749adf0973bb91e` |
| Tested and published commits | Given in the publication message; this file is part of that commit, so it cannot contain its own SHA |
| Public readiness | **Built and gated, not published.** The showroom appears only after the owner approves its content and its public visibility (two separate approvals). |
| Not touched | `src/` (no routes or API changes), the database, the workspace app, the Operator Console, sign-in and sign-up, `render.yaml`, providers, FE-04, FE-05, FE-06, WEB-04 and `main`. The three inherited workspace test failures were not touched; they are corrected on FE-04. |

## 1. Workforce reconciliation (GROK-05B)

The 13 GROK-05B candidate identities are recorded in `PUBLIC_WORKFORCE` (`scripts/site/content.mjs`):

| Candidate | Area |
|---|---|
| Adrian Cole | Product guidance |
| Mira Ellison | Receptionist |
| Nia Okonkwo | Communications drafting |
| Rowan Peck | Channel analysis and editing |
| Leila Nasir | Media Studio planning |
| Jules Hart | Website content |
| Soren Vale | Growth |
| Priya Raman | Search guidance |
| Ellis Ward | Account notes |
| Hamish Crowe | Recruitment content |
| Quinn Adler | Operations drafting |
| Vera Lin | Draft review |
| Tomas Reed | Captions and translation |

How they are recorded:
- Each is classified `proposed`, with `reconciliation: { status: 'unapproved candidate', identityApproval: 'pending', capabilityVerification: 'pending' }`.
- None has approvals or capability evidence.
- The candidate name is stored as `candidateName`, not as the public `name`, so it cannot pass the WEB-02 gate even by mistake.
- The WEB-02 `product-guide` candidate is reconciled into Adrian Cole (Product guidance).
- The 13 standard platform reporting jobs remain `background_job`.

A new contract test (`scripts/web02-workforce.test.mjs`) holds all of this.

## 2. Capability inventory (`scripts/site/showroom.mjs`)

**Coverage.** There are 21 subscriber-facing features in 9 categories, with no demonstration limit:
- Getting started: adaptive onboarding, business interviews, service/product/hybrid workspaces.
- Customers and sales: customers, enquiries, quotations, bookings.
- Work and people: jobs, workforce.
- Products: products and inventory, fulfilment.
- Money: finance and invoices.
- Communication: communications, AI receptionist.
- AI and control: AI office assistance, approvals, reporting.
- Growth and media: marketing and growth, Media Studio.
- Connections and mobile: integration readiness, mobile business management.

**Sources.** Each entry restates functionality that exists in this tree and the boundaries recorded in
`OPRUN-PRODUCT-CAPABILITY-MATRIX.md`. Each carries an internal `source` (files and routes), which a test checks exists and
which is never published. Two wordings were narrowed to what the code proves:
- approval reset on edit is described for the email centre only (`src/mail-centre.js`);
- payment is described as "records the payment and the receipt" (`src/payments.js`).

**Operator Console excluded.** No Operator Console capability is included. A test refuses `operator`, `/office/`,
`/api/`, `console`, `workspace_id` and `tenant` in the showroom markup. Operator-only integration readiness
(`/api/admin/integration-readiness`) is not used. "Integration readiness" means the subscriber's own self-service
connections.

**Four separate dimensions for every feature:**

| Dimension | What it shows |
|---|---|
| Engineering | "Built and working in Oprun" or "Partly built". Fulfilment is "Partly built". |
| Setup | What the business must configure. |
| Outside services | Provider dependence, for example your own Stripe or PayPal account, a calling service, or social accounts. |
| Release | "Release checks in progress" for every feature, because production qualification is a separate release decision. Nothing claims production readiness. |

**Limitations** come from the matrix and existing site copy. Examples:
- the receptionist is an add-on, and a setting does not by itself allow recording or bookings;
- bulk email stays off;
- work-rights checks are recorded but offers are not yet blocked automatically;
- stock valuation is still being built;
- AI answers can be wrong.

**Gates.** `SHOWROOM_SETTINGS.approvals.contentApproved` and `publicVisibilityApproved` are both pending, so nothing renders
on the public site. Each feature is also validated:
- required fields;
- an allowed category, engineering state and actors;
- a safe same-site link;
- video rights, captions and transcript when a video is present;
- the shared WEB-02 claim and privacy screens (24-hour, autonomous, regulatory and qualification claims; emails, phone
  numbers, internal IDs, credentials).

Invalid entries are dropped and reported. The preview time defaults to 10 seconds, with 5, 15 and 20 offered.

## 3. Showroom experience

**Markup.** `showroomMarkup()` in `scripts/site/templates.mjs` builds:
- category filter buttons with counts;
- a cinematic preview stage (an obsidian screen in every appearance), with one slide per feature showing a "Synthetic
  preview" of the first three workflow steps;
- Previous, Pause/Play/Replay and Next controls, a counter, the preview-time selector, a progress bar and indicator
  dots;
- a live region that announces changes;
- an index of every feature with "Open demonstration" and its existing feature-page link;
- a modal dialog holding each full demonstration.

**Full demonstration (a separate experience from the rotating preview).** Each contains:
- title and description;
- a step-by-step synthetic workflow (Previous and Next step, "Waits for your approval" markers), labelled "Synthetic
  demonstration · made-up example, not real customer data or recorded activity";
- "What is built", the four-dimension status, limitations and the feature-page link;
- a video with native controls, a captions track and a transcript when one is approved. Otherwise the demonstration
  says that a recorded video has not been approved yet.

**Behaviour** (`saas/ds/showroom.js`):
- Rotation advances every chosen number of seconds through one pass of the visible features, then stops and offers
  Replay. This keeps to the owner's "no looping animation" rule.
- Pointing at the previews or moving keyboard focus into them holds rotation. An explicit Play overrides that hold
  until the pointer or focus leaves (WCAG 2.2.2).
- Rotation pauses while the tab is hidden.
- Reduced motion: the previews start paused, never rotate by themselves, and run no animations. Manual browsing still
  works.
- An open full demonstration holds rotation completely. The rotation timer cannot change the dialog. On close (Escape,
  the Close button or the backdrop), focus returns to the button that opened it and any video is paused.
- Keyboard: every control is a real button or select; arrow keys move between previews; Escape closes the dialog.
- The script makes no network requests and uses no storage or cookies. Nothing plays audio by itself.
- Without JavaScript, the stage stays hidden and the index with feature-page links remains.

**Styles.** In `saas/ds/cinematic.css`, using tokens only, so System, Light and Dark all work. Only agreed breakpoints
are used, and touch targets are at least 44 px. Obsolete WEB-01 placeholder rules for the showroom were removed (they
targeted classes no markup uses any more).

**Asset version.** `V` moved to `20261203.web03`.

## 4. Changed files

| File | Change |
|---|---|
| `scripts/site/showroom.mjs` | New: inventory, status dimensions, gates, validation |
| `scripts/site/templates.mjs` | Showroom markup, gated home section, script loading, `V` bump |
| `scripts/site/content.mjs` | GROK-05B candidates; showroom pointer |
| `scripts/site/workforce.mjs` | Exports the shared claim and privacy screen (`screenPublicText`) |
| `saas/ds/showroom.js` (+ `.br`, `.gz`) | New: rotation, controls, filters, dialog, step-through |
| `saas/ds/cinematic.css` (+ `.br`, `.gz`) | Showroom styles; obsolete placeholder rules removed |
| `saas/site/*.html` (23 pages) | Regenerated (asset version only; no showroom content) |
| `scripts/web03-showroom.test.mjs` | New: 10 contract tests |
| `scripts/web02-workforce.test.mjs` | The reconciled candidate ID in one existing test (`product-guide` → `adrian-cole`, same assertions), plus a new GROK-05B test |
| `scripts/web03-preview.mjs` | New: synthetic preview with 47 browser checks; writes nothing to `saas/site/` |
| `docs/programme/evidence/web03/` | Synthetic preview screenshots and the check log |
| `SHA256SUMS.txt`, `.claude/project-memory/PROGRESS.md` | Manifest and progress line |
| This report | |

## 5. Verification

### Browsers and versions

| Item | Version |
|---|---|
| Browser for every browser check | Google Chrome for Testing **153.0.8010.12** (`/opt/pw-browsers/chromium-1243`, set with `PLAYWRIGHT_CHROMIUM_EXECUTABLE`) |
| Playwright | 1.62.1 |
| Node | 22.22.0 |

**Correction to the WEB-01 and WEB-02 reports.** Their browser checks used this same 153.0.8010.12 executable.
158.0.8127.36 is the headless shell behind the `/tmp/c105-pw` alias, which those runs did not launch.

**Still required.** The pinned Playwright browser build is not installed here, so qualification on it (S4-O3) and hosted
CI remain to be done. `report:a11y-perf` and `test:visual` were not run.

### Results

| Check | Result |
|---|---|
| `scripts/web03-showroom.test.mjs` | 10/10 pass |
| `scripts/web02-workforce.test.mjs` (with the GROK-05B test) | 14/14 pass |
| Public site, branding and brand-library suites | 23/23 pass |
| `scripts/web03-preview.mjs` (synthetic, real browser) | 47/47 pass (`evidence/web03/preview-checks.txt`) |
| `scripts/web02-preview.mjs` (WEB-02 still intact) | 21/21 pass |
| `npm run test:site-ui` | 16/16 pass |
| WEB-01 sweep: 7 public pages × 4 viewports × Dark and Light, appearance cycle, reduced motion | All pass |
| Route and security checks | 29/29 pass |
| Full `npm test` (`verify-all`, 149 contract test files including the new one) | 72/73 groups pass. The only failing tests are the three inherited workspace failures (adaptive layout on app pages, design catalogue, Today keys), which are corrected on FE-04 and were not repeated here. |

The 47 preview checks covered:
- 4 viewports × Dark and Light with no overflow or errors;
- the dialog fitting every screen;
- the 10-second default, a chosen 5 seconds, Pause, 60 seconds with no change, and Resume;
- hover holding the previews without changing the Pause button;
- a full demonstration staying open on its step for 2 simulated minutes with rotation held, focus moving to its title,
  and Escape returning focus to the button that opened it;
- keyboard control with Enter, ArrowRight and ArrowLeft;
- indicator dots and screen-reader announcements;
- category filters;
- one pass, stop, Replay, and no restart by itself;
- the video with no autoplay, controls, a captions track and a transcript;
- the "no video approved" note;
- no data or API requests (only static icons and the synthetic media);
- no browser errors;
- reduced motion: starts paused, never auto-rotates, runs no animations, and manual Next still works.

The route and security checks covered:
- sign-in keeps `#signin-operator-link` and shows no Install option;
- `/start` still redirects to sign-up with the plan;
- all public routes, privacy, terms, sitemap and robots return 200;
- `/founder`, `/ai-workforce`, `/showroom` and both preview paths return 404;
- the sitemap lists none of them;
- the content security policy keeps `script-src 'self'` with no `unsafe-inline`;
- the home page publishes no founder, AI profile or showroom;
- `/api/agents` is refused to signed-out visitors.

### Screenshots

The screenshots are in `docs/programme/evidence/web03/` and every file name starts with `synthetic-preview-`. They are a
synthetic preview with both approvals simulated in memory, and every slide and demonstration is labelled synthetic:

| Shot | Shows |
|---|---|
| `…-{dark,light}-showroom-{desktop,tablet,mobile}.png` | Preview stage |
| `…-{dark,light}-demo-{desktop,tablet,mobile}.png` | A full demonstration at step 3 |
| `…-{dark,light}-index-desktop.png` | Feature index |

## 6. Outstanding approvals and media requirements

**Showroom:**
1. Owner approval of the showroom content (`contentApproved`): all 21 entries, their limitations and status wording.
2. Owner approval of public visibility (`publicVisibilityApproved`).
3. Optional recorded videos per feature. Each needs media rights, a local file, `.vtt` captions and a transcript. Without
   them, the clearly labelled synthetic interactive demonstrations are used.
4. A dedicated `/showroom` page, if wanted, needs a route in `src/public-site.js` and a sitemap entry after approval.
   Today the section is designed for the home page.

**Founder (unchanged from WEB-02):** name and designation are approved. Still needed: portrait from the owner-supplied
photograph, wording, biography, video and public visibility, each a separate approval.

**AI workforce:** the 13 GROK-05B candidates each need:
- identity approval (an approved public name);
- capability verification with evidence;
- an original portrait with rights and AI disclosure;
- content and public-visibility approvals.

The 13 platform reporting jobs stay background jobs.

**Release:** production qualification of each capability, including provider qualification, remains a separate release
decision. The showroom says "Release checks in progress" until then.

No main merge, Render deployment, paid media generation, provider activation or production change was made.
