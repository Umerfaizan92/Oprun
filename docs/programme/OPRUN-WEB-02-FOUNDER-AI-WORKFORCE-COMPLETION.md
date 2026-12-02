# OPRUN WEB-02: Founder and AI Workforce Experience, completion report

| Item | Value |
|---|---|
| Branch | `claude/web02-founder-ai-workforce-20261202` |
| Baseline (WEB-01, provisionally accepted) | `c128da364ba5ec6844fe742a965547e03b3f7e70` |
| Tested and published commits | Given in the publication message; this file is part of that commit, so it cannot contain its own SHA |
| Public readiness | **Not publicly ready.** The Founder and the AI workforce are built and gated. Neither is published, because the approvals and media listed in section 5 are missing. |
| Not touched | Backend routes and API (`src/` unchanged), the database, the workspace app, sign-in and sign-up, `render.yaml`, providers, FE-04, FE-05, FE-06, WEB-03, WEB-04 and `main` |

## 1. Owner approval recorded

The owner's founder approval was relayed by central coordination on 2 December 2026. It is recorded in `FOUNDER.approvals`
in `scripts/site/content.mjs` as `{ approved: true, date: '2026-12-02', by }`:

| Item | Status |
|---|---|
| Full name: Faizan Sabir | Approved, 2 December 2026 (`identityApproved`) |
| Designation: Founder & CEO, Oprun | Approved, 2 December 2026 (`designationApproved`); no longer pending |
| Brand slogan: RUN THE WORLD. | Recorded |
| Portrait (from the owner-supplied photograph) | Pending (`portraitApproved`) |
| Introduction, vision, mission and philosophy | Drafted for owner approval (`contentApproved` pending) |
| Biography | Pending (`biographyApproved`); not drafted, because it needs facts supplied by the owner |
| Introduction video | Pending (`videoApproved`, plus media rights, captions and transcript) |
| Public visibility | Pending (`publicVisibilityApproved`) |

Draft copy for the owner to review is held in `FOUNDER.drafts`. The draft introduction, mission and philosophy were
written in WEB-02. The vision is the line already proposed in the Signature Cinematic amendment.

Drafts are never read by the publication gate; only text the owner moves into `FOUNDER.approved` can publish. The drafts
state no achievements, qualifications, history or location.

## 2. What was built

### Publication gates (`scripts/site/workforce.mjs`)

These are pure functions. They read no database and no network, and nothing reaches the public site unless every gate
passes.

**Founder (`evaluateFounder`).** Publication needs all of the following:
- the official name Faizan Sabir and company Oprun;
- the approved designation;
- the separate approvals `identityApproved`, `designationApproved`, `portraitApproved`, `contentApproved` and
  `publicVisibilityApproved`;
- approved introduction, vision, mission and philosophy;
- a local `/saas/` portrait with alt text and dimensions, confirmed as derived from the owner-supplied photograph.

The biography and video are optional. Each publishes only with its own approval; without approval it is held back and
reported, not published.

**AI identities (`evaluateWorkforce`, `publicWorkforce`).** There is no maximum number of identities, and departments are
grouped in registry order. Each identity needs:
- a permanent ID;
- a classification;
- the four separate approvals: identity, content, portrait rights and public visibility;
- name, department, role, biography, introduction and the human-approval requirement;
- responsibilities and capabilities;
- an original portrait with AI disclosure, alt text and dimensions.

Rules by classification:

| Classification | Public label | Rule |
|---|---|---|
| `verified_ai` | Available | Must be operationally active, and every capability needs verification evidence. The evidence is never published. |
| `provider_dependent` | Needs a connected service | Must name the service it depends on. |
| `configured_inactive` | Not switched on | Labelled as inactive. |
| `proposed` | Proposed | Its capabilities appear only as "Planned abilities (not available yet)". |
| `background_job` | — | Never publishable as an AI identity. |

**Introduction videos.** A video needs media rights, a local file, `.vtt` captions and a transcript. Otherwise it is held
back and the profile can still publish without it.

**Claim and privacy screens.** Public text that claims 24-hour availability, autonomous execution, regulatory
authorisation or professional qualifications is refused. So is text containing emails, phone numbers, internal IDs or
credentials.

**Allowlist.** Only listed public fields are copied into a public profile. Internal notes, costs, models, subscriber data
and capability evidence are dropped.

**Reporting.** `missingPublicationItems()` reports exactly what each record is missing (see
`evidence/web02/publication-status.json`).

### Registry (`scripts/site/content.mjs`)

- The 13 standard platform definitions are imported from `src/agents/defaults.js`, the existing single source. They are
  scheduled read-only report jobs, so they are registered as `background_job` and can never appear as AI employees.
- `product-guide` is the one candidate AI identity found. It is the live product guide behind
  `/api/product-guide/answer` and the "Ask it a question" demo. It is registered as `verified_ai` and stays unpublished
  until it has an approved name, portrait, biography, introduction and approvals.
- GROK-05B identity reconciliation and GEM-03 AI Workforce architecture documents are not in the repository or on any
  remote branch. The classification therefore follows the Signature Cinematic amendment's AI identity section and the
  code (`src/agents/defaults.js`).

### Presentation

- **Templates** (`scripts/site/templates.mjs`): `founderMarkup()` and `workforceMarkup()`, rendered on the home page only
  from gated profiles. They are exported for the synthetic preview.
- **Founder layout:**
  - a cinematic portrait frame with a "Founder" label, which keeps the human Founder distinct from the AI identities;
  - the name, and the designation with the company;
  - the introduction and optional biography;
  - vision, mission and RUN THE WORLD. pillars;
  - an optional video with a transcript;
  - the closing line "OPRUN — RUN THE WORLD."
- **AI workforce layout:**
  - department tabs with ARIA roles that work with click, arrow keys, Home and End (`saas/ds/workforce.js`, loaded only
    when two or more departments are published);
  - one panel per department;
  - profile cards with an "AI identity · illustrated portrait" disclosure, a status label, the role and department, and
    an introduction;
  - an expandable full profile with the biography, responsibilities, abilities (verified or planned) and the approval
    requirement;
  - an optional video with native controls (pause), no autoplay, a captions `<track>` and a transcript. Starting one
    introduction video pauses any other.
- **Styles:** in `saas/ds/cinematic.css`, using tokens only, so System, Light and Dark all work. There is no new
  animation and no new breakpoint width. Touch targets are at least 44 px.
- **Asset version:** `V` moved to `20261202.web02`.

**Routing.** No public routes were added and `src/public-site.js` is unchanged. While nothing is approved, `/founder` and
`/ai-workforce` return 404 and the sitemap lists neither. Dedicated pages are a later step once content is approved.

## 3. Changed files

| File | Change |
|---|---|
| `scripts/site/workforce.mjs` | New: gates, classifications, allowlist, claim and privacy screens, missing-item report |
| `scripts/site/content.mjs` | Founder record with the 2 December 2026 approval, separate pending gates and drafts; workforce registry |
| `scripts/site/templates.mjs` | Founder and workforce markup, gated home sections, `V` bump |
| `saas/ds/cinematic.css` (+ `.br`, `.gz`) | Founder and workforce styles |
| `saas/ds/workforce.js` (+ `.br`, `.gz`) | New: department tabs and single-video playback |
| `saas/site/*.html` (23 pages) | Regenerated (asset version only; no founder or workforce content) |
| `scripts/web02-workforce.test.mjs` | New: 13 contract tests (run by `npm test`) |
| `scripts/web02-preview.mjs` | New: synthetic preview with browser checks; writes nothing into `saas/site/` |
| `docs/programme/evidence/web02/` | Synthetic preview screenshots and `publication-status.json` |
| `SHA256SUMS.txt`, `.claude/project-memory/PROGRESS.md` | Manifest and progress line |
| This report | |

## 4. Verification (Node 22.22.0, Chromium 158.0.8127.36)

| Check | Result |
|---|---|
| `scripts/web02-workforce.test.mjs` (approval record, drafts never publish, every gate, missing or incomplete data, background jobs, claims, private data, allowlist, classifications, 60 profiles across departments, video rules, escaping, built pages contain no founder or workforce content) | 13/13 pass |
| Public site, branding and brand-library suites | 23/23 pass |
| `breakpoints.test.mjs` | Breakpoint test passes. "Adaptive layout on every app page" fails as at the WEB-01 baseline (`saas/workspace.html`, not WEB-02). |
| `npm run test:site-ui` (real browser) | 16/16 pass |
| WEB-01 sweep: 7 public pages × 4 viewports × Dark and Light, appearance cycle, reduced motion | All pass |
| Synthetic preview (`scripts/web02-preview.mjs`): 4 viewports × Dark and Light with no overflow or errors; department tabs (arrow keys, wrap, Home, End, panels); Enter opens a profile; status labels; proposed abilities never shown as available; video paused with controls and captions; transcript; one video at a time; reduced motion | 21/21 pass |
| Route and security checks (see below) | 27/27 pass |
| Full `npm test` (`verify-all`, 148 contract test files including the new one) | 72/73 groups pass. The only failing tests are the same 3 workspace failures documented in the WEB-01 report (`breakpoints` adaptive layout, design catalogue, Today keys), unchanged from baseline and outside WEB-02. |

The route and security checks confirmed:
- sign-in keeps `#signin-operator-link` and shows no Install option;
- `/start` still redirects to sign-up with the plan;
- the sign-up page, all public routes, privacy, terms, sitemap and robots return 200;
- `/founder`, `/ai-workforce` and the preview path return 404;
- the sitemap lists no founder or workforce page;
- the content security policy keeps `script-src 'self'` with no `unsafe-inline`;
- the home page publishes no founder or AI profile;
- `/api/agents` is refused to signed-out visitors.

### Screenshots

The screenshots are in `docs/programme/evidence/web02/` and every file name starts with `synthetic-preview-`. Each shows
a red "SYNTHETIC PREVIEW" banner and abstract placeholder art labelled "Owner photograph required" or "Not a real
identity". They are not real founder or workforce information. The founder preview uses the approved name and designation
with the draft copy marked "[Draft for owner approval]".

| Shot | Shows |
|---|---|
| `…-dark-founder-desktop/tablet/mobile.png`, `…-light-founder-*.png` | Founder layout |
| `…-dark-workforce-*.png`, `…-light-workforce-*.png` | Department tabs and profile cards |
| `…-dark-workforce-profile-open-desktop.png` | Expanded full profile |

## 5. Remaining owner approvals and media requirements

**Founder (Faizan Sabir, Founder & CEO, Oprun):**
1. The original owner-supplied photograph, uploaded securely.
2. A professional derivative of it as a local `/saas/` image, with recognisable likeness, sensitive metadata removed,
   responsive crops (4:5 recommended), alt text, and confirmation that it is derived from the original. Then
   `portraitApproved`.
3. Review of the draft introduction, vision, mission and philosophy. Move the approved wording into `FOUNDER.approved`
   and set `contentApproved`.
4. Optional: a biography from owner-supplied facts, with `biographyApproved`.
5. Optional: an introduction video with media rights, `.vtt` captions and a transcript, with `videoApproved`.
6. `publicVisibilityApproved`.

**AI workforce:**
1. Each public AI identity needs:
   - a permanent ID and classification;
   - an approved unique name, department, role, biography, introduction, responsibilities and human-approval wording;
   - capabilities, each with verification evidence for `verified_ai`;
   - an original AI portrait with provenance, usage rights and AI disclosure;
   - the four approvals (identity, content, portrait rights, public visibility);
   - optionally a 15–30 second introduction video with rights, captions and a transcript.
2. `product-guide` (the live product guide) is the only current candidate. It needs all of the items above.
3. The 13 standard platform jobs are background jobs and will not be shown as AI identities. Any future public identity
   built around them requires a genuine AI capability first.
4. The GROK-05B and GEM-03 source documents were not available here. When provided, reconcile them into the registry
   without changing the gates.

**Publication.** Adding dedicated `/founder` or `/ai-workforce` pages (routes in `src/public-site.js` and sitemap
entries) needs approval once content exists. Until then the sections can only render on the home page, and only after
their gates pass.

## 6. Limitations

- The pinned Playwright browser is not installed; tests ran on Chromium 158 (S4-O3 is still open). Hosted CI was not
  run, and `report:a11y-perf` and `test:visual` were not run.
- No paid media was generated and no provider was activated. The synthetic preview art was drawn locally in the preview
  folder and is not committed as an asset.
- The 3 workspace test failures from the WEB-01 baseline remain for their owner.
- No main merge and no Render deployment.
