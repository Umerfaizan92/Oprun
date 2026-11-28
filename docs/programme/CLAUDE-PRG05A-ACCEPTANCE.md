# PRG-05A independent acceptance (Checkpoint 039) — Claude

Reviewer: Claude (independent; did not write the implementation). Implementer: Codex.

| Item | Value |
|---|---|
| Branch | `codex/prg05-adaptive-workspaces-20261128`, remote head `dcb74f54057916d86a1a4aec048f42a863c0f66d` (exact match) |
| Tested candidate | `2c206a39fff174d59c8db74280201cf2f9794aa4` |
| Accepted baseline | `de807801ee1781a6db9fba0f57a099a5a4dd5154` (combined backend acceptance) |
| Ancestry | `de80780` → `fbbee89` → `2c206a3` → `dcb74f5` (verified) |
| Review branch | `claude/prg05a-acceptance-20261128`, from `dcb74f5` |

`dcb74f5` adds only documentation, the handover and the manifest to `2c206a3`. No production runtime code was modified by this review.

**Scope.** This review covers PRG-05A only: the interview, composition, recommendations and approved workspace plans. **PRG-05B (activation) and PRG-05C (verified industry capabilities) are not implemented.** The approved revision is a descriptive plan with owner shortcuts. It does not change live modules, pipelines, permissions or provider connections, and the tests below confirm this.

## Disposition

**PRG-05A: CONDITIONALLY ACCEPTED.**

All mandatory PRG-05 and combined-backend suites pass on Node 22.22.0 and 22.23.5 with zero failures, cancellations, skips and TODOs. Both builds pass on Node 22.22.0 with the compatibility opt-in unset. Security, authority, tenant isolation, AI containment, revision integrity and preservation of live settings hold under independent tests.

Conditions before PRG-05A is closed:

- **D1-A (Medium):** the approved plan can contain activities the owner removed and that the proposal screen did not show.
- **L2 (Medium, localisation):** the Arabic comma is not accepted as a separator in Urdu and Arabic.

Both are bounded fixes. Neither affects live settings, money or tenant data.

## 1. Provenance

**Changed files (de80780..2c206a3):**

- Runtime: `src/onboarding-interview.js`, `src/onboarding-questions.js`, `src/server.js` (AI wiring), `src/workspace-configuration.js`, `src/workspace-composition.js` (new).
- Browser: `saas/workspace-interview.js`, `saas/workspace.html`, `saas/locale-core.js`, `saas/locale/{hi,ur,ar}.js`.
- Tests: `scripts/workspace-adaptive.test.mjs` (new), `scripts/localization.test.mjs`, `scripts/test-onboarding-interview-ui.mjs`.
- Records: `SHA256SUMS.txt`, and `CHECKPOINTS.md` and `DECISIONS.md` (append-only, zero lines removed).

**Preservation:**

- The accepted payments, finance, queue, export, workspace-schema, `verify-all`, `test-server`, package, lockfile and `render.yaml` files are byte-identical to `de80780`.
- All of `qa/` is unchanged, so every earlier independent suite and report is preserved.
- The D-095 collision (my M1) is clarified by an appended note that keeps both original rows.

**Localisation test:** the change does **not** weaken legacy coverage. Every dictionary must still contain exactly the legacy keys. The 14 new keys are required in en, hi, ur and ar, and every other language must fall back to the English text.

## 2. Review findings

### Interview and data integrity

These hold, verified by tests:

- **Answer states:** answered, unknown, skipped and conflicting. Text is allowed only for answered. A required question cannot be skipped. An unknown required question stays in `missing_required`.
- **Correction history** keeps the last five changes, including state changes.
- **Concurrent writes** use an optimistic revision: one of two writes wins and the other gets 409.
- **Legacy sessions** without `state` read as answered, and the cursor and revision resume.
- **Authority:** staff cannot read or answer. Admin and manager may answer (an unchanged legacy rule) but cannot see, rank, approve or roll back plans. Other tenants are isolated.
- **Sensitive requirements** accept category codes only.
- **Credentials:** Stripe secret and restricted keys, `whsec_`, AWS `AKIA` and PEM private keys are refused.
- **Raw-answer exclusion:**
  - free-text answers never appear in revision metadata, revision configuration, audit logs, the governance ledger, the tenant export or AI requests;
  - activity labels appear only in the approved configuration, by design;
  - sensitive codes and jurisdictions are not audited.
- **Exposure:** interview answers go to the interview API (owner, admin, manager) and the proposal endpoints (owner only). They are not in the data export and are not sent to any AI provider by PRG-05A.

### Workspace composition

These hold:

- **Deterministic:** the same answers give the same composition and token, and two tenants with the same answers get identical compositions.
- **Shared modules are deduplicated,** and each recommendation names its supporting activities.
- **Mixed models** are flagged `workflow_composition` (needs review), with separate workflow templates and no change to the live pipeline.
- **Missing and uncertain information** is listed.
- **Integrations** are always `requires_verification`, and `regulated_capabilities` is always `restricted`.
- **Jurisdictions:** unknown countries, unknown regions and free text never show `reference_available`. No regulatory or licensing decision is invented.
- **Malformed activity input needs review and blocks approval.** This covers a missing prefix, email addresses, six or more digits, markup, case and NFKC duplicates, and more than 12 lines.

### AI security

The ranking route was tested on a **real production-mode server** against a loopback OpenAI-compatible stand-in. No real provider was contacted.

- **Gating:** AI is offered only with `NODE_ENV=production`, `OPRUN_ADAPTIVE_WORKSPACE_AI=1` and a configured provider. Test mode, a missing flag, `true` instead of `1`, and no provider all give `ai_available:false`, a 409 on `/rank` and zero provider requests.
- **Who and how:** owner only (staff and manager get 403). Consent and the current token are required. Extra fields are refused, and another tenant's token gets 409.
- **What is sent:** the request carries only the module codes from the current proposal and their business-model names. It has no history and no interview text, labels, jurisdictions, sensitive codes, organisation or user IDs.
- **Bad output:** malformed text, extra fields, unknown or unlisted codes, duplicates, empty text and HTTP 500 all fall back to `workspace_rules`.
- **Rechecks:** ownership is rechecked after the provider replies (a demoted owner gets 403). An interview change during the call makes the ranking stale (409).
- **No side effects:** ranking creates no revision, writes no audit or ledger event and changes no live tenant row. Approval keeps the deterministic order. AI output cannot approve, grant, connect or enable anything.

### Approval and revision integrity

These hold:

- The server rebuilds the proposal on every request.
- The token is a SHA-256 of the organisation, head revision, context hash, interview revision and plan. It is not secret, but the server always recomputes it.
- A stale or forged token gets 409, and the same token approved twice gets 409. A token from another tenant is refused (409). A client-supplied `configuration` alongside a proposal is refused (400).
- Of two concurrent approvals, one gets 201 and the other 409 (Codex's test).
- Expected revision and context are enforced. Active ownership is rechecked inside a `BEGIN IMMEDIATE` transaction, and an admin gets 403.
- History cannot be updated or deleted. Rollback appends a revision with `restored_from` and is audited as `workspace.configuration_rolled_back`.
- Approval and rollback leave **every** tenant-scoped row unchanged outside the plan, interview and audit stores. That covers the organisation (`modules_json`), profile and pipeline, memberships, staff access policies (including a revoked policy) and provider connections. Only timestamp-only lifecycle columns are excluded from the comparison.

### Defects and observations

| ID | Severity | Finding | Reproduction |
|---|---|---|---|
| **D1-A** | **Medium; condition** | **The approved plan diverges from the proposal the owner saw.** `buildWorkspaceComposition` starts from the previous approved configuration and only appends packs. An activity the owner removes from the interview stays in `configuration.packs/activities`, but the proposal screen lists only current activities. Example: the owner approves "Plumbing repairs" and "Retail supplies", corrects the answer to "Plumbing repairs", sees one activity and approves. Revision 2 still stores and shows "Retail supplies". There is no live effect, but owner consent and the plan no longer match. | `qa/programme/prg05a-characterisation.test.mjs` D1-A; browser observation in `prg05a-browser-independent.mjs` (en, 1280) |
| D1-B | Low (consequence of D1-A) | Because packs never leave, once the approved head holds 24 packs every new activity is refused ("Review the business activity entries") until the owner rolls back to an earlier revision. | characterisation D1-B |
| **L2** | **Medium; condition** | The Arabic comma (U+060C), which Urdu and Arabic keyboards type, is not a separator:<br>• `personal-data، health-data` gets 400;<br>• `AU-WA، NZ` collapses to one "unknown" jurisdiction;<br>• following the Urdu hint's punctuation (`services:، …`) keeps the comma in the activity label. | characterisation L2 |
| O1 | Low | `{"priorities":[]}` from the AI is accepted as an AI review. The UI then shows "AI priority:" with no modules. | characterisation O1 |
| O2 | Low | `/adaptive-proposal/rank` has no rate limiter, so each owner click can make one provider call. It is owner-only and production-only. | `src/workspace-configuration.js` |
| L1 | Limitation (documented by Codex) | Credential detection does not cover GitHub, Google API or Slack tokens, plain passwords, a Stripe key with no preceding word boundary, or short keys. | characterisation L1 |
| L3 | Limitation (localisation) | The new proposal panel, history and rollback controls are English in every language. The new **"Mark unknown" and "Mark conflicting" answer buttons** are also English in Urdu and Arabic. The activity prefixes `services:`, `products:` and `hybrid:` must be typed in English (the hints say so). | browser screenshots `prg05a-ar-390.png`; browser run |

## 3. Localisation and user experience

**Translations:** the en, hi, ur and ar question and hint text for all seven new questions is accurate. It keeps `AU-WA`, `NZ`, the activity prefixes and the category codes in Latin script. Other languages (for example `ja`) fall back to English.

**Browser checks** (`qa/programme/prg05a-browser-independent.mjs`, on the preinstalled Chromium):

- Urdu and Arabic at 1280px and 390px:
  - new questions rendered in the selected language;
  - `#ob-interview` and `<html>` are `dir=rtl`;
  - no sideways scroll;
  - a new answer saved in the browser, then a reload resumes at the next question in RTL.
- Japanese falls back to English.
- English desktop: proposal, consent, approval and revision history all work.
- Codex's browser test separately covers Hindi, phone approval, history and rollback.

PRG-09 graphical redesign was not attempted.

## 4. New independent tests

| File | Type | Tests |
|---|---|---|
| `qa/programme/prg05a-independent.test.mjs` | Mandatory | 2 tests: AI ranking on a production-mode server; interview, composition and approval integrity |
| `qa/programme/prg05a-characterisation.test.mjs` | **Not acceptance evidence** | 5 tests asserting the current behaviour of D1-A, D1-B, O1, L1 and L2; they will fail once corrected |
| `qa/programme/prg05a-browser-independent.mjs` | Browser script | 6 checks, with observations printed |

## 5. Commands and results

### Environment

| Item | Version |
|---|---|
| Node | 22.22.0 (primary) and 22.23.5, both ABI 127 |
| npm | 10.9.9 |
| better-sqlite3 | 12.4.1 |
| Playwright | 1.62.1 |
| Lockfile | identical to the installed tree |
| Litestream | v0.3.13, checksum-verified (binary `bbd8b9ba…`) |

Suites ran with `env -u NODE_ENV -u OPRUN_TEST_STRIPE_COMPAT SUPERPRO_SKIP_DOTENV=1` unless stated otherwise. The builds ran from a clean `env -i` in a detached checkout of `2c206a3`, and I confirmed `NODE_ENV` and `OPRUN_*` were absent in the npm subprocesses. The original trees were exact detached checkouts: `e8ee522` for PRG-04 adoption and `234f56d` for the main-baseline upgrade. Generated `qa/reports` files were restored after each run.

### Mandatory suites

All rows: 0 fail, 0 cancelled, 0 skipped, 0 todo, exit 0.

| Suite | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Adaptive and onboarding (`workspace-adaptive`, `onboarding-questions`, `onboarding-interview`, `onboarding-proposal`) | 12/12 | 12/12 |
| Localisation (`localization`, `onboarding-questions`) | 7/7 | 7/7 |
| **Claude PRG-05A independent** | 2/2 (three consecutive passes after the fix below) | 2/2 |
| Queue | 22/22 | 22/22 |
| Strict financial (3 files) | 24/24 | 24/24 |
| Finance and currency | 29/29 | 29/29 |
| Foundation, operability and original adoption (`PRG04_ORIGINAL_TREE`) | 15/15 | 15/15 |
| Backend (8 files) | 59/59 | 59/59 |
| Restore and combined upgrade (`restore-drill`, `combined-backend-restore`, `combined-acceptance-independent`, with `LITESTREAM_BIN` and `OPRUN_MAIN_TREE`) | 4/4, executed, not skipped | 4/4 |

### Historical compatibility

These ran with `NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1` and are regression evidence only.

| Suite | Node 22.22.0 | Node 22.23.5 | Exit |
|---|---|---|---|
| 26-test re-acceptance suite | 26/26 | 26/26 | 0 |
| Ten-file 135 set | 135/135 | 135/135 | 0 |

### Builds and static checks

| Command | Result | Exit |
|---|---|---|
| `npm test` (Node 22.22.0, clean, unset) | **73/73**; 135 contract files pass (11m55s) | **0** |
| `npm test -- --manifest` (Node 22.22.0, clean, unset) | **74/74**; manifest matches (11m50s) | **0** |
| `npm audit --omit=dev --json` | 0 vulnerabilities | 0 |
| `verify-manifest` | 984 files | 0 |
| `secret-scan` (review files staged) | passed | 0 |
| `memory/validate` | valid | 0 |

### Browser checks

| Command | Result | Exit |
|---|---|---|
| `npm run test:ui` | 37 checks passed | 0 |
| `npm run test:onboarding-ui` | 6 checks passed | 0 |
| `npm run test:finance-ui` | 12 checks passed | 0 |
| `npm run test:reel-maker-ui` | passed | 0 |
| `npm run verify:modules` | 66 modules checked, 0 with problems | 0 |
| `node qa/programme/prg05a-browser-independent.mjs` | 6 checks passed, observations printed | 0 |

### Test-harness correction (not a product defect)

I made two corrections to my own integrity test:

1. The first full run ordered audit rows by their UUID `id`. I corrected it to `rowid`, and the test then passed three consecutive runs on 22.22.0 and once on 22.23.5.
2. An early revision seeded the revoked staff policy inside a try/catch, and the insert omitted required columns, so it failed silently. The final file inserts a valid `custom` policy with every grant revoked, asserts that it exists before approval, and compares it after approval and rollback. The final file passes 2/2 on 22.22.0 and 22.23.5 (`final-prg05a-*` runs).

### Characterisations (classified; not counted)

| File | Result | Classification |
|---|---|---|
| Claude PRG-05A characterisation | 5/5 pass on both runtimes | Current defects and limitations |
| PRG-04 original review | 8 pass, 2 fail | Obsolete expectations, as before |
| PRG-04 L1/L2 characterisation | 2/2 pass | Limits **not** resolved |
| PRG-03 G1–G3 and H1–H3 | 0 pass, 3 fail each | Defects corrected on the mandatory paths |

## 6. Implemented compared with proposed

**Implemented (PRG-05A):**

- An extended interview with answer states, credential and category checks, and the four translated languages.
- Deterministic multi-activity composition, with recommendations, workflow templates, unresolved items and descriptive jurisdiction and integration status.
- An owner-consented immutable plan revision, with history and audited rollback.
- Optional production-only AI ordering of the proposal's own module codes.

**Not implemented (PRG-05B and PRG-05C):**

- Activation of plans into live modules, pipelines, permissions or providers.
- Industry-specific operational capabilities.
- Regulatory, licensing, subsidy or billing decisions.
- Provider eligibility verification.

## 7. Limitations

- Browsers ran on the preinstalled Chromium (headless shell 158) mapped to Playwright's revision, because the pinned build could not be downloaded.
- npm was 10.9.9.
- All evidence is synthetic and local. No real AI provider was used, and the AI path was exercised only against a loopback stand-in.

## 8. Next action

The coordinator allocates D1-A and L2 to Codex:

- **D1-A:** compose the configuration from the current activities only, or show retained activities explicitly and let the owner remove them. Adding the D1-B and O1 corrections is suggested.
- **L2:** accept U+060C as a separator, and strip leading punctuation from activity labels.

Claude then re-runs the mandatory suites and the characterisation on the next head. PRG-07, PRG-08 runtime corrections, PRG-09 and later programmes remain separately allocated.

No main merge, deployment, production migration, provider operation, financial transaction, deletion, recovery upload, external communication or expenditure took place.
