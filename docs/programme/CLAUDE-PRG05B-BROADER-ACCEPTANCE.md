# PRG-05B broader operational activation: independent acceptance (Checkpoint 045) — Claude

Reviewer: Claude (independent; did not write the implementation). Implementer: Codex.

| Item | Value |
|---|---|
| Branch | `codex/prg05b-broader-activation-20261129`, remote head `0a047c3d222c37a5e13c797b6f31c859530f48b4` (exact match) |
| Tested final executable | `096ad0d455cc1a03ad96be141299f6c9a6b8d1bd` (not the preceding `7e24d29`) |
| Accepted baseline | `f6ae09fbf9eb4893ba0e5f12e6346fa0594b0bb5` (PRG-05B foundation acceptance) |
| Ancestry | `f6ae09f` → `7e24d29` → `096ad0d` → `0a047c3` (verified) |
| Review branch | `claude/prg05b-broader-acceptance-20261129`, from `0a047c3` |

`0a047c3` adds only the Checkpoint 044 report, the handover and the manifest to `096ad0d`. No production runtime code was modified by this review.

## Disposition

**PRG-05B broader operational activation: ACCEPTED.**

The 191-test mandatory matrix passes on Node 22.22.0 and 22.23.5 with zero failures, cancellations, skips and TODOs, and so do my 6 new mandatory tests and 4 new browser checks. Both builds pass on Node 22.22.0 with the compatibility opt-in unset. All product, module, site, smoke and preservation checks were **repeated on the final `096ad0d`** and pass. I found no defect. The observations are informational.

### Capability classification

Not every module is automatically configurable. The categories are:

| Class | Capabilities | What activation does |
|---|---|---|
| **Automatically activated** (owner consent; additive module switch only) | **Stock** (`stock`) and **Media Studio** (`media`, view `video`) | Adds the switch to `activation_enabled`. Media needs the explicit broader selection, the local renderer and media capacity. Neither generates, renders, exports, calls AI, publishes or spends. |
| **Navigation priority only** | CRM and customers, Enquiries, Quotes (service and hybrid; needs customers **and** jobs read), Bookings (service and hybrid), Jobs and work orders, Invoices, Ledger (`finance`), Financial reports (`finreports`) | Reorders existing views for users who already pass the role, grant and module checks. It changes no API outcome. |
| **Existing functional modules** (unchanged by activation) | Dashboard, business setup, approvals, files and archive, help and support, payments records, finance documents (`finsales`), and the other "active" inventory rows | Already available to eligible users. Activation neither enables nor restricts them. |
| **Manual configuration** | Hiring, website management, branding and settings, SEO audits, the Content Studio and Website Builder editors, bank reconciliation, finance settings and compliance, and the **Media Studio provider configuration and its later switch review** | Shown as prerequisites with links (`people/hiring`, `website/home`, `growth/media`, `money/settings`, `setup/settings`). |
| **Separately authorised operations** | Provider connections (receptionist, inbox and email channels, social and integrations, Google and SEO sources); campaigns and growth publishing; card payments and refunds; plan changes; automations; regulated workforce and offshore eligibility; all founder and operator operations | Not touched by activation. They keep their own owner, provider, approval or operator authority. |
| **Not implemented** | Automatic activation of other modules, staff permissions, provider connections, automations or regulated capabilities; automated registrar provisioning; a standalone storefront or product system; **PRG-05C** industry-specific capabilities | Never shown as active. |

## 1. Provenance and preservation

**All 14 changed files (f6ae09f..0a047c3):**

- Runtime:
  - `src/workspace-activation-capabilities.js` (new registry);
  - `src/workspace-activation.js`;
  - `src/module-rules.js` (`ACTIVATION_SWITCHES` = `stock`, `media`, honoured in recommended mode unless manually off);
  - `src/server.js` (`localRenderer` = `ffmpegPath(env)`).
- Browser: `saas/workspace-interview.js`, `saas/workspace-interview-copy.js`, `saas/workspace.html`.
- Tests: `scripts/workspace-broader-activation.test.mjs` (new) and `scripts/test-onboarding-interview-ui.mjs`.
- Docs: `docs/programme/PRG05B-CAPABILITY-INVENTORY-044.md` and `docs/programme/PRG05B-BROADER-ACTIVATION-CHECKPOINT-044.md`.
- Records: `SHA256SUMS.txt`, `CHECKPOINTS.md` and `SESSION_HANDOVER.md`.

**Preservation:**

- All of `qa/` is byte-identical to `f6ae09f`, which covers every independent PRG-02 to PRG-05B test, characterisation and browser script.
- `package.json`, `package-lock.json` and `render.yaml` are unchanged, as are the accepted payments, finance, queue, export, workspace configuration and schema, composition, ranking, interview, AI shim, diagnostics, staff access and entitlements files, the foundation activation test and my foundation report.
- **CP-262 clarification:** it is append-only, with zero lines removed.
- **Final refinement (7e24d29..096ad0d):**
  - renderer availability is now evaluated before manual and capacity reasons;
  - navigation is added only when there is no reason;
  - the capability state order is unavailable, then restricted, then active, then recommended;
  - `video` priority is re-checked against the current renderer on preview, rollback and `/api/saas/me`;
  - the Media prerequisite link points to `growth/media`.

  I verified these on real servers (below).

## 2. Capability inventory reconciliation

My test (`qa/programme/prg05b-broader-independent.test.mjs`, "Inventory") checks the following:

- **Rows match the harness.** The inventory's 46 subscriber and 20 founder rows match `scripts/verify-modules.mjs` exactly, by name and order, and every row lists the same read APIs.
- **Aliases are not separate capabilities.** Several rows share one view: Jobs, Work orders and Worker allocation all use `jobs`; the payments rows share `finpayments`; the reports rows share `finreports`. The registry has **10 unique entries**, all real navigation views with real access features. Only **2** of them are module switches.
- **Only one inventory row is "automatic".** Among the 46 rows, only Content studio is classified automatic; Stock is listed separately.
- **Every listed subscriber read API answers on a live server.** All of them, as an owner, with no 404 and no 5xx.
- **Founder operations stay isolated.** Every founder API refuses both a subscriber owner and an anonymous caller (≥ 400).

**Observation I1 (information).** The Media module gate covers `/api/saas/(ai-video|reels|studio-exports)`. The inventory row for Content studio also lists `/api/saas/media` and `/api/saas/video-renders`, which are existing archive and upload surfaces and are **not** gated by the switch. Activation therefore opens the gated studio routes only. I verified that those three routes go from 403 to 200.

## 3. Independent verification

These are mandatory tests, all on real servers.

| Area | Verified |
|---|---|
| **Media Studio**, on a test tree whose bundled `ffmpeg-static` is stubbed to null so the renderer is controlled only by `FFMPEG_PATH` | **Renderer:** with no renderer, the plan enables Stock only, Media is `unavailable` with `local_renderer_required` and a support prerequisite, and there is no `video` priority. If the renderer **appears** between preview and approval, the approval gets 409 `preview_changed`; if it **disappears**, the approval gets 409 `preview_changed` with `local_renderer_required`.<br>**Capacity:** media at the starter limit gives `media_capacity` and `restricted`, and only Stock is enabled.<br>**Apply:** the preview equals the receipt, `activation_enabled` is `['stock','media']` once each, and unrelated keys are preserved. The gated routes `studio-exports`, `reels` and `ai-video` go from 403 to 200, and `video` priority appears. If the renderer is removed later, Media stays enabled but `video` priority is withdrawn live. A repeat offers nothing and returns `blocked`.<br>**Manual and existing settings:** manual `media:false` gives `manual_media_setting` (Stock only); custom mode gives `manual_media_setting` (nothing enabled); with all modules on, Media is already `active`.<br>**No effects:** no studio exports, AI video jobs, usage events, media, deliveries, integrations, payments or refunds are created, and the loopback AI provider receives **0 requests**. Existing customer records are preserved. |
| **Navigation and access** | Per-role views with services and products plus Stock and Media:<br>• owner: all 10;<br>• admin: all except `video`;<br>• manager: customers, enquiries, quotes, bookings, jobs and stock (no finance views, no `video`);<br>• worker: bookings and jobs;<br>• custom manager with `customers.read` only: customers and enquiries (**no quotes**);<br>• custom manager with `customers.read` + `jobs.read`: customers, enquiries, quotes, bookings and jobs;<br>• revoked manager: none;<br>• worker with an over-ceiling `finance`/`customers` grant: bookings and jobs only.<br>Across **13 APIs × 8 actors**, activation changes no status, except `stock` and `studio-exports` for roles that already pass the existing gates. There is no financial access through priority or an over-ceiling grant. A manual module change, an expired subscription or a stale session withdraws priority or access. |
| **Consent, integrity, B1** | Concurrent approval on **two server processes** gives 201 and an idempotent 200, with one receipt. The B1 replay states are `applied`, then **`superseded` after rollback and after a manual change**, always with the original receipt and never applied twice. A demoted owner gets 403. Another tenant gets 409 with no receipt and no identifiers. The audit chain verifies. Codex's suite and my foundation suite cover the injected transaction failure and cross-process races. |
| **B2** | Refusals carry specific codes (`preview_changed`, `activation_changed`, `activation_blocked` plus issue codes) and no tenant, token or settings data. **Every issue, prerequisite and refusal code has non-empty, translated guidance in en, hi, ur and ar**, and other languages fall back to English. The UI maps each refusal code to its own message and appends the translated issues. |
| **Pipeline and combined rollback** | Pipeline guidance is unchanged (the foundation suite cases are still in the 191 matrix).<br>Combined rollback with no stock records: Stock off, **Media retained** (`media_rollback_separate`), `activation_enabled` = `['media']`, added stages preserved (`pipeline_rollback_separate`), revoked policies unchanged, existing job title and stage preserved.<br>With a stock record, `stock_records_preserved` applies and nothing is disabled.<br>After an owner's manual module change, rollback gets 409 and the **manual settings are unchanged**. A later re-activation does not duplicate switches. |
| **Upgrade and recovery** | The **foundation server (`f6ae09f`)** wrote a Stock-only receipt. The broader server opens that database, reads the receipt unchanged, replays the old approval as `applied` (200, no new receipt), then applies a broader Media activation on top.<br>CSV export excludes tokens, `approval_json`, `account_before` and raw settings.<br>A **checksum-verified Litestream v0.3.13** restore keeps both receipts (`applied` and `superseded`). Both replays are idempotent after restore with the correct states. Stock and Media stay open, customer and stock records are preserved, nothing is dispatched, the integrity check is `ok` and the audit chain verifies. |
| **Browser** (`qa/programme/prg05b-broader-browser.mjs`) | ar 390, ur 1280 and hi 390: the broader checkbox, translated capability states and reasons, the Media provider prerequisite (`#growth/media`) and the finance settings prerequisite (`#money/settings`). Apply opens Media Studio and Stock. Rollback shows the translated Media-retained explanation, keeps Media Studio and reverses Stock. No sideways scroll, RTL where expected, no page errors. ja falls back to English. |

### Observations (not blocking)

| ID | Severity | Finding |
|---|---|---|
| I1 | Information | The Media switch gates `ai-video`, `reels` and `studio-exports`. `/api/saas/media` and `/api/saas/video-renders`, listed under Content studio, are existing surfaces outside the switch. |
| I2 | Information (existing policy) | `content` is an existing private channel feature, owner-only by default. Admins and managers therefore receive no `video` priority or Media API access unless explicitly granted, and activation preserves this. |
| I3 | Low | Renderer availability is the existence of the `FFMPEG_PATH` file or the bundled `ffmpeg-static` binary. Executability is not checked, so a broken binary counts as "available" until a render is attempted. Render requests keep their own error handling. With the bundled package installed, the renderer is normally always available. |
| I4 | Information (preserved) | B3, B4 and B5 still hold: conservative rollback, manual module changes supersede the activation, and role ceilings apply. |

## 4. Browser timeouts

Codex reported that the first PRG-05A and PRG-05B independent browser runs timed out during concurrent verification on the superseded checkpoint, and that sequential reruns passed.

On `096ad0d`:

- I ran all browser checks **sequentially** first, and every one passed on the **first attempt** with no retries.
- I then ran the two scripts **concurrently** together with a backend suite on this 2-vCPU machine. Both passed in 36 s.
- No timeout was reproduced, and no product assertion failed in any run.

The reported timeouts are therefore consistent with infrastructure contention, not a product defect.

## 5. Commands and results

### Environment

| Item | Version |
|---|---|
| Node | 22.22.0 (primary) and 22.23.5, both ABI 127 |
| npm | 10.9.9 |
| better-sqlite3 | 12.4.1 |
| Playwright | 1.62.1 with Chrome for Testing headless shell 158.0.8127.36 |
| Litestream | v0.3.13, binary SHA-256 `bbd8b9ba…6f957bb` |
| Lockfile | identical to the installed tree |

Suites ran with `env -u NODE_ENV -u OPRUN_TEST_STRIPE_COMPAT SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=<v0.3.13>`.

Exact checkouts used:

| Variable | Checkout |
|---|---|
| `OPRUN_MAIN_TREE` | `234f56d` |
| `OPRUN_PRG05A_ORIGINAL_TREE` | `2c206a3` |
| `PRG04_ORIGINAL_TREE` | `e8ee522` |
| `OPRUN_PRG05B_FOUNDATION_TREE` | `f6ae09f` |
| `OPRUN_NO_RENDERER_TREE` | `096ad0d`, detached, with `node_modules` links to the installed packages except a test-only `ffmpeg-static` stub exporting null; the product and shared install are unmodified |

The builds ran from a clean `env -i` in a detached checkout of `096ad0d`, and I confirmed `NODE_ENV` and `OPRUN_*` were absent in the npm subprocesses. Generated `qa/reports` files were restored after each run.

### Mandatory matrix (191 tests) and new independent tests

All rows: 0 fail, 0 cancelled, 0 skipped, 0 todo, exit 0.

| Suite | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Adaptive, activation and broader (12 files, including my PRG-05A, PRG-05A reacceptance and PRG-05B suites and Codex's broader tests) | 38/38 | 38/38 |
| Queue | 22/22 | 22/22 |
| Strict finance, closure, finance and currency | 53/53 | 53/53 |
| Foundation, operability and original adoption | 15/15 | 15/15 |
| Backend, security, tenant and onboarding | 59/59 | 59/59 |
| Restore and combined upgrade (executed, not skipped) | 4/4 | 4/4 |
| **Claude broader independent** (`qa/programme/prg05b-broader-independent.test.mjs`) | 6/6 | 6/6 |

### Historical compatibility

These ran with `NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1` and are regression evidence only.

| Suite | Node 22.22.0 | Node 22.23.5 | Exit |
|---|---|---|---|
| 26-test re-acceptance suite | 26/26 | 26/26 | 0 |
| Ten-file 135 set | 135/135 | 135/135 | 0 |

### Builds and static checks (all on `096ad0d`)

| Command | Result | Exit |
|---|---|---|
| `npm test` (Node 22.22.0, clean, unset) | **73/73**; 138 contract files (13m00s) | **0** |
| `npm test -- --manifest` (Node 22.22.0, clean, unset) | **74/74**; manifest matches (12m54s) | **0** |
| `npm run check:site` | public pages up to date (23) | 0 |
| `npm run smoke:test` | runtime smoke passed | 0 |
| `node scripts/release-audit.mjs --base 234f56d…` | **preservation passed**; routes 829 → 832 (+3, −0); element IDs 927 → 927 | 0 |
| `npm audit --omit=dev --json` | 0 vulnerabilities | 0 |
| `verify-manifest` | 1006 files | 0 |
| `secret-scan` (review files staged) | passed | 0 |
| `memory/validate` | valid | 0 |

### Browser and module checks

These are on `096ad0d` or the identical executable tree, run sequentially, and each passed on its first run.

| Command | Result | Exit |
|---|---|---|
| `npm run test:ui` | 37 checks passed | 0 |
| `npm run test:onboarding-ui` (onboarding and broader activation) | 16 checks passed | 0 |
| `npm run test:finance-ui` | 12 checks passed | 0 |
| `npm run test:reel-maker-ui` | passed | 0 |
| `npm run verify:modules` (full 66-entry sweep) | 66 modules checked, 0 with problems | 0 |
| `qa/programme/prg05a-browser-independent.mjs` | 6 checks passed | 0 |
| `qa/programme/prg05a-reacceptance-browser.mjs` | 5 checks passed | 0 |
| `qa/programme/prg05b-browser-independent.mjs` | 5 checks passed | 0 |
| `qa/programme/prg05b-broader-browser.mjs` (new) | 4 checks passed | 0 |
| Concurrent reproduction attempt (PRG-05A and PRG-05B scripts plus a backend suite) | both passed (36 s) | 0 |

S1 (`qa/programme/prg05a-reacceptance-characterisation.test.mjs`) still reproduces (1/1) and stays separately allocated.

### Test-harness corrections made during this review (not product defects)

1. My harness arrays were created with `vm` and failed strict equality across realms. They are now normalised through JSON.
2. My `tenant_media` seed used wrong column names. It is now corrected to the real schema.
3. My expected admin and manager views first included `video`. Under the existing private `content` feature they correctly do not, and the expectation now says so.

The final files pass as recorded above.

## 6. Limitations

- **Gemini path:** not exercised by this review. It is unaffected by PRG-05B, and the PRG-05A limitation still stands.
- **Renderer unavailability:** tested with a test-only stubbed package tree. In production, the bundled binary normally makes the renderer available (see I3).
- **Cross-process coordination:** verified with two processes sharing one SQLite file.
- **Browser and npm:** Chrome for Testing 158 stood in for Playwright's pinned revision, and npm was 10.9.9 (Codex reported 11.19.1).
- **Data:** all evidence is synthetic and local. No real provider or AI service was contacted.

## 7. Next action

The coordinator records PRG-05B broader operational activation as technically accepted, with the classification above. I1 (documenting the Media gate scope) and I3 (an optional executability check) can be considered as polish. PRG-05C, PRG-06, PRG-07, PRG-08, PRG-09 and PRG-10–PRG-32 remain separately allocated. T-274 remains design-only.

No main merge, deployment, production migration, real provider operation, financial transaction, deletion, recovery upload, external communication or expenditure took place.
