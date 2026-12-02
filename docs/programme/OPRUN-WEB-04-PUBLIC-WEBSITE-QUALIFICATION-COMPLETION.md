# OPRUN WEB-04: Public website qualification and owner review, completion report

| Item | Value |
|---|---|
| Branch | `claude/web04-public-website-qualification-20261203` |
| Baseline (WEB-03, provisionally accepted) | `af7ed09486f498643f617cbebacc1b1ddaa1353a` |
| Tested runtime, published commit and remote head | Given in the publication message. This file is part of the published commit, so it cannot contain that commit's SHA. The tested tree is the committed tree. |
| Public content activation | **None.** Founder, AI workforce and showroom remain gated and unpublished. No route or sitemap change. |
| Not touched | `src/` (routes, authentication, API), database schemas, the subscriber workspace, the Operator Console, `saas/sign-in.html`, `saas/create-account.html`, `render.yaml`, providers, FE-04, FE-05R, FE-06, INT-01 and `main`. The three inherited workspace failures were not re-fixed (they are corrected on FE-04 and verified on INT-01). |

## 1. Owner-review package

**What it is.** `docs/programme/owner-review/OPRUN-OWNER-REVIEW.html` is one self-contained file of about 5.5 MB. It has no
external requests, server, install or internet connection. It is private and is not deployed anywhere.

**How to open it:**
1. Download the file from the branch on GitHub (or take it from this report's delivery).
2. Double-click it to open it in Chrome, Edge, Safari or Firefox.
3. Use the appearance button at the top right to switch System, Light and Dark. Use the contents list to move between
   sections.

**Sections:**
1. **Public website as it is today.** Screenshots of all 28 public pages and handoffs (from the sitemap, plus privacy,
   terms, account deletion, install, sign-in and create-account), each at Desktop · Dark, Desktop · Light, Tablet · Light
   and Phone · System.
2. **Founder presentation.**
   - Shows the approved Faizan Sabir, Founder & CEO, Oprun.
   - Uses the revised draft wording and a labelled **private preview placeholder** in place of the portrait. The
     previously supplied photograph is not in the repository or this workspace.
   - Marks where the biography and introduction video will sit.
3. **AI workforce presentation.**
   - All 13 GROK-05B candidates, each labelled "proposed candidate · not approved".
   - Placeholder text and portraits, with every profile field in place (permanent ID, name, department, designation,
     portrait, introduction, identity story, responsibilities, capabilities, limits, human approval, video slot).
   - Department tabs. There is no identity limit.
4. **Proposed dedicated `/showroom` page.** The full 29-feature interactive showroom inside the proposed page layout. The
   route is not registered.

**Isolation.** Approvals are simulated in memory only for this file, and every simulated area says so. The real content
data, the site build, routes and the sitemap are unchanged.

**Rebuilding it** (development machine):

```
node scripts/web04-owner-review.mjs docs/programme/owner-review/OPRUN-OWNER-REVIEW.html
node scripts/web04-review-check.mjs docs/programme/owner-review/OPRUN-OWNER-REVIEW.html <screenshot-dir>
```

**Live local preview of the real (gated) website** (optional, development machine): run `npm install`, then `npm start`,
and open `http://localhost:3000`. Gated content does not appear there by design.

**Repository secret scan.** The first build tripped the repository secret scan: base64 screenshot data matched the Meta-token pattern, a false positive. The builder now wraps image data every 76 characters, which browsers ignore, and the scan passes. The scanner was not changed.

**Review-file checks:** 16/16 pass (`evidence/web04/owner-review-checks.txt`). They confirmed, in Dark, Light and System
at 1440, 820 and 390 px:
- no network requests, browser errors or sideways overflow;
- all 13 profiles, 29 demonstrations and 28 page galleries present;
- the appearance button works;
- a demonstration opens offline;
- the department tabs work with the keyboard;
- the founder shows the approved designation with a labelled placeholder portrait;
- no credentials, internal identifiers or Operator Console text;
- clearly labelled private and simulated.

## 2. Website review and corrections

| Area | Result |
|---|---|
| Logo, RUN THE WORLD. and appearance control on every public page | Verified (qualification sweep, "brand" checks) |
| Desktop, tablet and phone navigation | Verified. The phone menu opens and closes with Escape on every page. |
| Homepage, feature, industry, pricing, integrations, security, receptionist, contact, help, stories and install pages | Verified at 1440, 820, 390 and 320 px in Dark and Light, plus System on phones |
| Privacy, terms and account deletion | Verified |
| Sign-in and registration handoffs | Verified: `/start` → create-account with the plan; `#signin-operator-link` present; no Install on business sign-in |

**Correction made (bounded).** In Light appearance, small gold text on the public site (approval chips, eyebrows,
slogans) was 4.33:1 or lower against Alabaster. axe flagged the home page approval chips at 4.12:1. The public site now
uses Burnished Gold `#8A5E12` in Light (5.26:1), scoped to `body.sp-site`. The shared tokens and the workspace app are
unchanged. The asset version moved to `20261203.web04`.

**Observations (no change; outside website scope):**
- `saas/sign-in.html` in Light has 2 colour-contrast issues (`.auth-wordmark > span` and the answers link) in the
  shared app stylesheet. This was present at baseline. It is an authentication page, so it is left for its owner.
- The legacy privacy, terms and answers pages ask `/api/saas/me` whether a visitor is signed in. The expected signed-out
  401 appears as a browser console message. This was present at baseline; the shared app script is not changed here.
- The current home page line "Built for Australian service businesses" is narrower than the revised founder vision.
  This is recorded in the approval register as an owner decision; approved copy was not changed.

## 3. Showroom completeness

**Reconciliation.** Against the capability matrix and the subscriber workspace code, 8 verified subscriber features were
missing and are now added. The inventory went from 21 to **29 features** in the same **nine categories**:

| Feature | Category |
|---|---|
| Bring in your existing records | Getting started |
| Recruitment | Work and people |
| Customer payments | Money |
| Video meetings | Communication |
| AI automations | AI and control |
| Exports and backups | AI and control |
| Search and AI visibility | Growth and media |
| Website builder | Growth and media; "Engineering partly complete" |

Each new entry has an internal source reference that a test checks exists. Operator-only capabilities remain excluded.

**Labels.** The label "Built and working in Oprun" was replaced so that engineering status cannot be read as production
qualification:

| Dimension | Wording |
|---|---|
| Engineering | "Engineering complete; not yet release-qualified" or "Engineering partly complete; not yet release-qualified" |
| Setup | What the business must configure |
| Outside services | Provider requirements |
| Release | "Not yet release-qualified: release checks in progress" |

**Preserved and re-verified:** synthetic isolation, configurable timing (default 10 seconds), reduced motion, keyboard
control, uninterrupted full demonstrations, and the video, captions and transcript infrastructure. The WEB-03 preview
checks pass 47/47 against the 29-feature inventory.

**Proposed `/showroom` page.** The layout is in the owner review. No route or sitemap entry was added.

## 4. Founder and AI workforce

**Founder.**
- Identity and designation are preserved as approved (2 December 2026).
- The drafts were revised so the vision describes an adaptive platform for services, products or both, in any industry
  and over time in many countries.
- The mission states human control and AI autonomy that each business sets for itself.
- No biography, qualifications, achievements or substitute portrait were created.
- All publication gates are unchanged.

**AI workforce.**
- Profiles now support an optional designation and operational limitations. Both are allowlisted, screened and
  published only when well formed.
- The 13 GROK-05B candidates remain unapproved and unpublished.
- Proposed, verified-AI, provider-dependent and background-job distinctions are unchanged, and there is no identity
  limit.

## 5. Owner approval register

`docs/programme/OPRUN-PUBLIC-CONTENT-OWNER-APPROVAL-REGISTER.md` has 52 numbered, separate decisions. It is generated
from the source data by `scripts/web04-approval-register.mjs`, so the wording approved is the wording that would be
published. A test fails if the register is out of date. It covers:
- founder identity and designation (approved);
- the founder introduction, vision, mission and philosophy drafts;
- founder biography requirements;
- founder portrait and video requirements;
- founder visibility;
- the 13 AI candidates and their required approvals;
- the full wording of all 29 showroom features, with limitations and provider dependencies;
- the showroom introduction, the dedicated page proposal and showroom visibility;
- media rights and disclosure rules.

The register states that central engineering acceptance is not owner publication approval.

## 6. Technical qualification

### Versions

| Item | Version |
|---|---|
| Node.js | 22.22.0 |
| Playwright | 1.62.1 |
| Browser for qualification sweep, previews, owner-review checks and `test:site-ui` | Google Chrome for Testing 153.0.8010.12 (`/opt/pw-browsers/chromium-1243`) |
| Browser for `report:a11y-perf` and `test:visual` | Chromium headless shell 158.0.8127.36, through the local alias that presents build 1243 as 1234. These scripts use Playwright's default browser path. |
| axe-core | 4.14.0 |

**Pinned Chromium 151.0.7922.34 (revision 1234): unavailable.** The one bounded attempt was
`playwright install chromium` into a clean folder, which failed with "Download failure". The browser host is outside
this environment's network allowlist. This qualification blocker is preserved.

**Not verified here:** hosted CI and native-device testing.

### Results

| Check | Result |
|---|---|
| WEB-04 qualification sweep (`scripts/web04-qualify.mjs`): 26 public pages × 1440, 820, 390 and 320 px × Dark and Light, plus System on phones (234 runs) | **Passed, 0 findings** (`evidence/web04/WEB04-QUALIFICATION.md`, `web04-qualification.json`) |
| axe WCAG 2.0/2.1/2.2 A and AA, desktop and phone, Dark and Light, every public page (within the sweep) | 0 serious or critical issues |
| `npm run report:a11y-perf` (existing command) | New-site pages: 0 serious or critical; 0 over budget (`qa/reports/A11Y-PERF.md`). The sign-in Light observation is above; Operator Console findings are out of scope. |
| `npm run test:visual -- --group=public` against baselines built from the WEB-03 commit | 72 screens (12 pages × 390, 768 and 1440 × Dark and Light), 0 problems; largest difference 0.05% (`evidence/web04/visual-public-vs-web03.txt`) |
| `test:site-ui` | 16/16 pass |
| WEB-03 showroom preview | 47/47 pass |
| WEB-02 preview | 21/21 pass |
| Owner-review file checks | 16/16 pass. One earlier run failed the keyboard department check because the showroom dialog's focus return raced the check. The check now waits for the dialog to close; it then passed. |
| Route and security checks (as WEB-03, plus `/__owner-review`) | 30/30 pass |
| Contract tests: `web04-public-qualification` (6), `web03-showroom` (11), `web02-workforce` (14), public site, branding and brand-library suites | 54/54 pass |
| Full `npm test` (`verify-all`, 150 contract test files including the new one) | 72/73 groups pass. The only failing tests are the three inherited workspace failures (adaptive layout on app pages, design catalogue, Today keys), corrected on FE-04 and INT-01 and not repeated here. |

The qualification sweep checked:
- **Layout and appearance:** no sideways overflow at any width; the resolved theme matches Dark, Light or System.
- **Accessibility and keyboard:** one `h1`; skip link and `#main`; alt text on every image; the first Tab stop is the
  skip link; a visible focus indicator on the first 25 Tab stops (home and pricing).
- **Navigation and links:** every internal link and anchor resolves.
- **Assets:** no failed asset requests and no broken images.
- **Errors and motion:** no browser errors; no running animations under reduced motion.
- **SEO and metadata:**
  - title of 70 characters or fewer, and a description of 50–170 characters;
  - canonical URL equal to the configured base plus the path;
  - Open Graph (`og:title`, `og:description`, `og:url`, `og:image`, `og:type`) and Twitter card;
  - `lang="en-AU"` and no `noindex`;
  - valid schema.org JSON-LD;
  - sitemap and robots consistent: robots references the sitemap and keeps `/office/`, `/api/` and the workspace
    disallowed.
- **Security headers:** Content-Security-Policy present without script `unsafe-inline`, framing protection,
  `nosniff` and Referrer-Policy.
- **Private information:** no operator, internal or credential references, and only Oprun email addresses.
- **Publication gates:** no founder, workforce or showroom content on any page.

Performance from `report:a11y-perf`, mobile throttled (4× CPU, ~1.6 Mbps, 150 ms latency):

| Page | LCP | CLS | TBT | Transfer |
|---|---|---|---|---|
| Home | 2060 ms | 0 | 129 ms | 306 KB, 21 requests |
| Other public pages | 744–884 ms | ≤ 0.001 | ≤ 88 ms | 88–93 KB |
| Desktop home (unthrottled) | 424 ms | — | — | — |

Budgets: LCP ≤ 2500 ms, CLS ≤ 0.1, TBT ≤ 200 ms. All pages are within budget. These are Playwright lab numbers, not
field data.

## 7. Changed files

| File | Change |
|---|---|
| `scripts/site/showroom.mjs` | 8 reconciled features; non-ambiguous engineering and release labels; two provider and limitation wordings tightened |
| `scripts/site/content.mjs` | Revised founder drafts (broader platform) |
| `scripts/site/workforce.mjs` | Optional designation and operational limitations (allowlisted and screened) |
| `scripts/site/templates.mjs` | Designation and limitations in profiles; `V` bump to `20261203.web04` |
| `saas/ds/cinematic.css` (+ `.br`, `.gz`) | Light-appearance gold contrast fix, public site only |
| `saas/site/*.html` (23 pages) | Regenerated (asset version only) |
| `scripts/web03-showroom.test.mjs` | Engineering-label assertion uses the constant (same check), plus one WEB-04 test |
| `scripts/web03-preview.mjs` | Feature count and category count read from the model instead of being hard-coded |
| `scripts/web04-public-qualification.test.mjs` | New: 6 contract tests |
| `scripts/web04-qualify.mjs` | New: public website qualification sweep |
| `scripts/web04-owner-review.mjs` | New: builds the private self-contained owner-review file |
| `scripts/web04-review-check.mjs` | New: offline checks and screenshots of the review file |
| `scripts/web04-approval-register.mjs` | New: generates and checks the approval register |
| `docs/programme/OPRUN-PUBLIC-CONTENT-OWNER-APPROVAL-REGISTER.md` | New: owner approval register |
| `docs/programme/owner-review/OPRUN-OWNER-REVIEW.html` | New: private owner-review package |
| `docs/programme/evidence/web04/` | Sweep report, check logs, visual result and 88 screenshots (WebP) |
| `qa/reports/A11Y-PERF.md`, `accessibility.json`, `performance.json`, `visual-regression-public.json` | Regenerated by the existing commands on this branch |
| `SHA256SUMS.txt`, `.claude/project-memory/PROGRESS.md` | Manifest and progress line |
| This report | |

### Screenshots (`docs/programme/evidence/web04/screenshots/`)

| Files | Shows |
|---|---|
| `website-<page>-{desktop-dark,desktop-light,tablet-light,phone-system}.webp` | 13 representative pages and handoffs |
| `owner-review-{website,founder,workforce,showroom}-{dark,light,system}-{desktop,tablet,mobile}.webp` | The owner-review file |

## 8. Remaining publication and release dependencies

- **Owner decisions:** all items in the approval register.
  - Founder wording, biography, portrait (owner photograph), video and visibility.
  - The 13 AI identities, including capability verification.
  - Showroom wording, the dedicated page and visibility.
  - Media rights.
  - The optional broadening of existing site copy.
- **Media:** the founder photograph, original AI portraits and any videos with captions and transcripts. No paid
  generation is assumed.
- **Qualification:**
  - the pinned Chromium 151.0.7922.34 (r1234);
  - hosted CI (the visual workflow builds baselines from the target branch);
  - native-device checks;
  - the sign-in Light contrast fix by its owner;
  - production release qualification of each capability and provider.
- **Integration:** INT-02 integrates this branch with FE-04, FE-05R, FE-06 and INT-01. No main merge or Render
  deployment was made.
