# PRG-05C-C01 activity and jurisdiction foundation: independent acceptance (Checkpoint 054) — Claude

Reviewer: Claude (independent; did not write the implementation). Implementer: Codex, which keeps implementation ownership.

| Item | Value |
|---|---|
| Branch | `codex/prg05c-c01-activity-foundation-20261129`, remote head `bee74513da57eb4c8531084652049790bdfe969c` (exact match) |
| Tested final build candidate | `5603ec1eff5f316ce13361b81661fa59f4696062` |
| Accepted baseline | `177eec482dde12a8f80d8cf2a5c07dac98dac601` (PRG-05B broader acceptance; executable `096ad0d`) |
| Ancestry | `177eec4` → `e2b0aea` → `81fc6b6` → `5603ec1` → `bee7451` (verified) |
| Review branch | `claude/prg05c-c01-acceptance-20261129`, from `bee7451` |

No runtime implementation was changed by this review.

## Disposition

**PRG-05C-C01: ACCEPTED.** No mandatory acceptance failure was found.

- The accepted 199-test matrix passes on the exact candidate `5603ec1` on Node 22.22.0 and 22.23.5, with zero failures, cancellations, skips and TODOs.
- My 6 new mandatory C01 tests and 5 new C01 browser checks pass on both runtimes.
- Both builds pass on Node 22.22.0 with `NODE_ENV` and `OPRUN_TEST_STRIPE_COMPAT` unset.
- All historical browser suites, the 20 onboarding checks, module, tenant, site, smoke, preservation, manifest, secret, dependency and memory checks pass on the exact candidate.
- Every check passed on its first run. There were no reruns.

Five nonblocking observations (N1–N5) and four information notes (I5–I8) are recorded in section 9. **N1 should become a requirement before any later allocation (C02 or later) stores activity IDs on operational records.** No correction is required for C01 acceptance.

## 1. Provenance and preservation

**Changed files (`177eec4..bee7451`, 16):**

- Runtime:
  - `src/workspace-activity-context.js` (new);
  - `src/workspace-composition.js`;
  - `src/workspace-configuration.js`;
  - `src/onboarding-interview.js` (exports `hasCredential` only).
- Browser:
  - `saas/workspace-interview.js`;
  - `saas/workspace-interview-copy.js`;
  - `saas/workspace-redesign.css`;
  - `saas/workspace.html` (cache-busting versions only);
  - `saas/design-system.html` (regenerated catalogue).
- Tests:
  - `scripts/workspace-activity-context.test.mjs` (new);
  - `scripts/test-onboarding-interview-ui.mjs`.
- Documents:
  - `docs/programme/PRG05C-C01-CHECKPOINT-047.md`;
  - `docs/programme/PRG06-PRG05C-CHECKPOINT-046.md`.
- Records: `SHA256SUMS.txt`, `.claude/project-memory/CHECKPOINTS.md` and `SESSION_HANDOVER.md`.

**Publication commit:** `5603ec1..bee7451` changes only the Checkpoint 047 report, the handover and one manifest line. The executable code is identical.

**Preservation:**

- **Research register:**
  - `docs/programme/PRG06-PRG05C-CHECKPOINT-046.md` is blob `0bd81e6d6c2a4eca54cf697a069de4d491fe5754` in both `c441f7ad` and `bee7451`, so it is byte-for-byte identical.
  - The research commit was copied, not merged: `c441f7ad` is not an ancestor.
- **Engineering CP047 vs research CP047:** they are different documents.
  - The engineering Checkpoint 047 is `docs/programme/PRG05C-C01-CHECKPOINT-047.md` on the Codex branch.
  - The research Checkpoint 047 is `docs/programme/PRG06-CHECKPOINT-047.md` on `chatgpt/prg06-checkpoint047-20261129` (`724ba3a`). It is **not** an ancestor of `bee7451`, and its file is absent from the C01 branch.
- **Prior independent tests:** all of `qa/` is byte-identical to `177eec4`.
- **Unchanged configuration:** `package.json`, `package-lock.json` and `render.yaml` are unchanged, and the lockfile is byte-identical to the installed tree.
- **CP-263 clarification:**
  - It is append-only: the `CHECKPOINTS.md` diff has zero removed lines.
  - It places I1 (Media and archive boundaries) and I3 (renderer executability) under PRG-08.
  - It keeps the I2 (private content grants) and I4 (rollback, manual precedence and role ceilings) controls in force.
  - My broader-activation suite, which asserts I2 and I4, still passes inside the 199 matrix.

## 2. Stable activity identity

My test is `qa/programme/prg05c-c01-independent.test.mjs`, "Identity". It verifies the following on real servers:

- **Generated IDs are unique per tenant and per revision.** IDs take the form `activity-r<revision>-<n>`. They are tenant-local: two tenants can both hold `activity-r1-0` (see I6).
- **Reordering** keeps every ID and its context. No context transfers to another activity.
- **Keyed rename** (`services [activity-r2-0]: New name`) keeps the ID and the operating context.
- **Rejected references:** each leaves the proposal unapprovable (`needs_review`), gets a 400 on approval and writes nothing. The cases are:
  - swapping onto another activity's label;
  - a duplicate key, including a case-folded duplicate;
  - a malformed key;
  - a stale or unknown key;
  - a key that exists only in another tenant (nothing from that tenant is disclosed);
  - renaming a manually configured activity through the interview;
  - the same activity both keyed and unkeyed.
- **Removal and re-addition:** re-adding an activity creates a new ID without context, and the removed key cannot be revived.
- **Manual activities** keep their key and context through interview approvals and legacy manual approvals.
- **Rollback** copies the earlier configuration exactly. A later interview revision issues keys that never repeat any key in the tenant's history (but see N1 for manually chosen keys).
- **Concurrency across two processes:** concurrent adaptive approvals give 201 and 409, with unique IDs. Concurrent context approvals of one preview also give 201 and 409.
- **History** is byte-for-byte unchanged across all later approvals. Database `UPDATE` and `DELETE` on revisions are refused, and every revision endpoint returns its stored configuration. The audit chain verifies.
- **Existing subscribers** continue without context. The interview session row is untouched, so there is no forced re-onboarding or migration.

## 3. Operating context and jurisdiction

My test, "Operating context", verifies:

- **Accepted combinations:** primary and secondary roles; services, products and hybrid models; all six payer categories; and premises, mobile and online locations.
- **Normalisation:** country and region codes are normalised to upper case.
- **Registered vs operating jurisdiction:** the registered business jurisdiction (AU-WA) stays separate from per-location operating jurisdictions (for example AU-NSW and AU-VIC).
- **No inference:** an unknown site keeps a null country, even with an Arabic owner language, AUD currency and a business called "Cairo Trading Dubai LLC".
- **Unresolved declarations** give `research_required` and `review_required`. This applies to unknown or conflicting sites, no locations, an unknown role, and an unknown or conflicting model. It also applies to unreferenced or unsupported jurisdictions: `ZZ`, `AU-XYZ`, `US-CA` and `AE`, because only AU has reference metadata.
- **Refused declarations (400, writing nothing):**
  - two primaries;
  - 9 locations (8 is accepted);
  - duplicate labels by case or by NFKC normalisation;
  - duplicate or unknown activity edits;
  - a reported site without a country, or an unknown site with a country, or a conflicting site with a region;
  - a 3-letter or numeric country, or a punctuated or over-long region;
  - an invalid mode, payer or model;
  - an email address or markup in a label, or an over-long label;
  - Stripe, password or GitHub credential indicators (none is echoed back);
  - empty edits.
- **Recommendations and records unchanged:** a descriptive model that disagrees with the interview changes none of the following:
  - the approved composition;
  - the interview-driven recommendations;
  - approved navigation;
  - activation state;
  - the registered jurisdiction;
  - **any tenant row outside configuration history, audit and interview state.**

## 4. Regulatory default denial

My test, "Regulatory default denial", uses synthetic healthcare, NDIS, trust-account, financial-advice, dispatch and pharmacy activities. It verifies:

- **Every readiness state is reachable:** `ordinary_configuration`, `research_required`, `evidence_required`, `regulatory_verification_required`, `provider_approval_required` and `unsupported_capability`. **Authorisation is always `unverified`**, and packs still report `regulated_capability: unsupported`.
- **Forged fields are refused** (400 on both preview and approval). The forged fields tried were:
  - `verified`, `authorisation`, `readiness`, `licence_number` and `provider_authorisation` in the declaration;
  - an `operating_context` or `approved` field in the edit;
  - a licence or `verified` field on a location;
  - `clinical` or `verified` as the scope;
  - top-level `authorisation`, `readiness`, `regulated`, `modules` or `staff_grants`.
- **The manual `/approve` route** refuses any `operating_context`, whether marked verified or unverified.
- **Nothing operational changes** after approving all six states. This was checked against **every tenant row** (module settings, staff policies, integrations, jobs, payments and more), the **status of every subscriber read API** in the module inventory for an owner, a manager and a worker, and the manager's navigation views.
- **No regulated switch exists.** `ACTIVATION_SWITCHES` is still only `stock` and `media`, and the activation preview offers no clinical, NDIS, trust, claims, dispatch or financial module.

## 5. Revision and tenant security

My test, "Revision and tenant security", verifies:

- **Exact binding:** each of the following gets 409 — changed edits, a flipped token, a wrong revision, a wrong context, a changed registered jurisdiction between preview and approval, and a used preview. Missing consent, client-supplied configuration or an extra `proposal_token` gets 400. The approval equals the preview exactly.
- **Activation changes the context:** an activation changes module settings, which are part of the configuration context, so earlier previews become stale (409). See I8.
- **Cross-tenant:** another tenant gets 409 with A's revision, context or token, and nothing is disclosed. Because keys are tenant-local, B naming `activity-r1-0` edits only B's own activity and sees only B's labels. Tokens are tenant-bound.
- **Authority:**
  - admins get 403;
  - a demoted owner gets 403, because the owner is revalidated inside the immediate write transaction;
  - an expired session gets 401 or 403;
  - no refused attempt writes a revision.
- **Audit:** approvals record `source: operating_context`, and the chain verifies.
- **Activation receipt replay after a descriptive revision:**
  - The original receipt replays (200, `applied`, identical), nothing is applied twice, and module settings are unchanged.
  - A new preview offers nothing, so there is no duplicate activation.
  - Activation rollback still works on the descriptive plan and leaves the context alone. The old receipt then replays as `superseded`.
- **Rollback:**
  - Rolling back to the plan drops the context in a new revision.
  - Rolling forward restores it exactly.
  - The context revision row stays byte-for-byte unchanged.
  - A legacy manual approval without context keeps the saved context for the same key.
- **Exports:** owner-only (admin gets 403) and tenant-scoped. JSON and CSV carry the context, and exclude preview tokens, activation tokens, the other tenant and secret columns.

## 6. Compatibility and recovery

My test, "Upgrade", verifies:

- **Baseline database:** a database written by the **accepted baseline `177eec4`** contains:
  - an interview plan with the old keys `activity-0` and `activity-1`;
  - a Stock activation receipt;
  - a customer, a job and a stock item.
- **No schema or data migration:** starting and using the candidate leaves `sqlite_master` (tables, indexes, triggers) **identical**, so there is no DDL. The baseline revisions are not backfilled.
- **Legacy subscribers keep working:**
  - legacy unchanged answers remain approvable;
  - legacy IDs accept context and keyed renames (`services [activity-0]: …`);
  - the baseline revisions stay byte-for-byte unchanged;
  - the activation receipt replays `applied` with the original result;
  - every tenant row (customers, jobs, stock, payments, integrations, permissions, settings) is preserved.
- **Restore:** a **checksum-verified Litestream v0.3.13** replicate-and-restore gives:
  - byte-identical revision history;
  - the same stable IDs and context;
  - the activation receipt replaying `applied` once;
  - every tenant row restored, with nothing dispatched;
  - new context accepted;
  - integrity `ok` and a verified audit chain.

No production data or storage was accessed.

## 7. User interface and localisation

My browser script is `qa/programme/prg05c-c01-browser.mjs`, with 5 checks, run on both runtimes. It covers en at 1280, hi at 768 (tablet), ur at 390 and ar at 390 (phone, RTL), each verifying:

- the registered jurisdiction is shown apart from operating locations, along with the help text and the stable ID;
- every field is reachable by its translated label;
- the 8-location capacity (9 clicks give 8 rows), and removing locations works;
- country is disabled unless the state is reported;
- the **exact server preview** (primary, hybrid, mixed payers, provider approval, review required, authorisation unverified, AU-NSW, conflicting);
- **no request without consent**, and an approval that equals the preview;
- the history revision, then rollback from history in a new revision, with the context revision preserved;
- RTL for ur and ar, no sideways scroll, no page errors, and no approval claim in the visible English text.

Japanese falls back to English.

**Copy:** all 42 new keys exist and are translated in hi, ur and ar, and no key falls back to English in those languages. There are no approval claims; the help says the declarations "do not verify authorisation". See N4 for the recommendation distinction.

## 8. Commands and results

### Environment

| Item | Version |
|---|---|
| Node | 22.22.0 (primary; Render pin) and 22.23.5, both ABI 127 |
| npm | 10.9.9 (Codex reported 11.19.1) |
| better-sqlite3 | 12.4.1 |
| Browser | Playwright 1.62.1 driving Chrome for Testing 158.0.8127.36 headless shell, mapped through `PLAYWRIGHT_BROWSERS_PATH` (stands in for Playwright's pinned revision) |
| Dependencies | the existing lockfile installation, shared through a `node_modules` link; lockfile byte-identical to `5603ec1` |
| Litestream | v0.3.13, SHA-256 `bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb` |

Suites ran with `env -u NODE_ENV -u OPRUN_TEST_STRIPE_COMPAT SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=<v0.3.13>`.

Fixture trees (detached checkouts):

| Variable | Checkout |
|---|---|
| `OPRUN_MAIN_TREE` | `234f56d` |
| `OPRUN_PRG05A_ORIGINAL_TREE` | `2c206a3` |
| `PRG04_ORIGINAL_TREE` | `e8ee522` |
| `OPRUN_PRG05B_FOUNDATION_TREE` | `6e14a53` (foundation executable) |
| `OPRUN_C01_BASELINE_TREE` | `177eec4` |
| `OPRUN_NO_RENDERER_TREE` | `5603ec1`, with `node_modules` links to the installed packages except a test-only `ffmpeg-static` stub exporting null |

The 199 matrix, builds and product checks ran in a detached checkout of exactly `5603ec1`. My new tests ran from the review branch, whose executable code is identical to `5603ec1` (`git diff 5603ec1 bee7451 -- src saas scripts qa package*.json` is empty, apart from my added `qa/` files). Generated `qa/reports` files were restored after each run.

### Mandatory matrix (199 test executions per runtime) and new independent tests

All rows: 0 fail, 0 cancelled, 0 skipped, 0 todo, exit 0, on the first run.

| Suite | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Adaptive, C01 and broader (14 files, including Codex's C01 test and my PRG-05A, PRG-05A reacceptance, PRG-05B and broader suites) | 46/46 | 46/46 |
| Queue | 22/22 | 22/22 |
| Strict finance and closure | 53/53 | 53/53 |
| Foundation and original adoption | 15/15 | 15/15 |
| Security, tenants and onboarding | 59/59 | 59/59 |
| Restore and combined upgrade (executed, not skipped) | 4/4 | 4/4 |
| **Claude C01 independent** (`qa/programme/prg05c-c01-independent.test.mjs`) | 6/6 | 6/6 |

**Overlap:** the accepted grouping runs `onboarding-interview.test.mjs` (2 tests) and `onboarding-proposal.test.mjs` (4 tests) in both the adaptive and the security groups. The 199 executions are therefore **193 unique tests** per runtime, and 199 unique tests with my 6.

### Builds and static checks (all on `5603ec1`, Node 22.22.0)

The builds ran from a clean `env -i` (`NODE_ENV` and `OPRUN_*` confirmed absent, npm 10.9.9).

| Command | Result | Exit |
|---|---|---|
| `npm test` | **73/73**; 139 contract files (12m58s) | **0** |
| `npm test -- --manifest` | **74/74**; 139 contract files, manifest matches | **0** |
| `node --test scripts/tenant-sweep.test.mjs` | 520 routes, 4555 synthetic requests, 0 leaks, 0 changed foreign rows, 0 server errors | 0 |
| `npm run check:site` | public pages up to date (23) | 0 |
| `npm run smoke:test` | runtime smoke passed | 0 |
| `node scripts/release-audit.mjs --base 234f56d…` | preservation passed; routes 829 → 832 (+3, −0); pages, views, sections and scripts unchanged; element IDs 927 → 927 | 0 |
| `npm audit --omit=dev --json` | 0 vulnerabilities | 0 |
| `verify-manifest` | 1012 files | 0 |
| `secret-scan` | passed (993 files) | 0 |
| `memory/validate` | valid | 0 |

The preservation audit counts only literal route strings. The `path + '/operating-context/…'` routes, like the existing workspace-configuration routes, are not in its count, so they were verified live by my tests.

### Browser and module checks

All were run sequentially, each passing on its first run.

| Command | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| `npm run test:onboarding-ui` | 20 passed, exit 0 | 20 passed, exit 0 |
| `qa/programme/prg05a-browser-independent.mjs` | 6, exit 0 | 6, exit 0 |
| `qa/programme/prg05a-reacceptance-browser.mjs` | 5, exit 0 | 5, exit 0 |
| `qa/programme/prg05b-browser-independent.mjs` | 5, exit 0 | 5, exit 0 |
| `qa/programme/prg05b-broader-browser.mjs` | 4, exit 0 | 4, exit 0 |
| **`qa/programme/prg05c-c01-browser.mjs` (new)** | 5, exit 0 | 5, exit 0 |
| `npm run test:ui` | 37 passed, exit 0 | — |
| `npm run test:finance-ui` | 12 passed, exit 0 | — |
| `npm run test:reel-maker-ui` | passed, exit 0 | — |
| `npm run verify:modules` (66-entry sweep) | 66 modules, 0 problems, exit 0 | — |

**Characterisation** (`qa/programme/prg05c-c01-characterisation.test.mjs`, outside the totals) reproduces N1 and N2, 1/1. The historical compatibility suites (26 and 135) were not required by this assignment and were not rerun.

### Failures and reruns

**Product and verification runs:** none failed and none were rerun.

**My own test harness**, while I was developing it on Node 22.22.0, before the recorded runs. None of these were product defects:

1. A wrong interview table name.
2. The whole-tenant row invariant also needed to ignore:
   - the subscription `updated_at`, which the existing lifecycle check refreshes on ordinary requests;
   - interview answer events in the governance ledger.
3. My first security test reused a pre-activation context. Activation changes module settings, so that preview was correctly stale; the test now asserts the 409 and uses the current head.
4. I had assumed activity keys were global. They are tenant-local, and the test now asserts tenant-local isolation instead.
5. My export check matched the export's own explanatory note ("password hashes … excluded"). It now checks column names only.

## 9. Independent findings

**Mandatory acceptance failures:** none.

### Nonblocking observations

#### N1 (Low; release gate before activity IDs are referenced by operational records): a removed, manually chosen key in the generated namespace can be reissued

- **Source:** `src/workspace-composition.js`, the pack key generator. It excludes only keys present in the head configuration and the new proposal, not keys in earlier revisions.
- **Reproduction** (`qa/programme/prg05c-c01-characterisation.test.mjs`):
  1. At revision 1, the owner approves a manual configuration with key `activity-r3-0` ("Claimed manually").
  2. At revision 2, the owner removes it manually.
  3. At revision 3, the interview adds "Brand new activity".
- **Expected:** a key never used before in the tenant's history.
- **Actual:** `activity-r3-0` is reissued to the different activity.
- **Impact:** only reachable when an owner or a legacy client deliberately chooses a key in the reserved namespace. C01 stores no operational records against activity IDs, so there is no current data impact. Later allocations that link jobs, invoices or locations to activity IDs should exclude historical keys or reserve the namespace.

#### N2 (Low, privacy hygiene): location labels accept phone-number-like and address-like text

- **Source:** `locationCode` in `src/workspace-activity-context.js`. It allows letters, digits, spaces and `._-` up to 48 characters, plus the credential check.
- **Reproduction:** in the characterisation test, `0412 345 678` and `12 Smith Street Perth` are accepted (200). Activity labels refuse 6 or more consecutive digits and `@`.
- **Expected:** consistent with the help text ("Leave out addresses, personal records…").
- **Actual:** accepted, then stored and exported to the owner.
- **Impact:** owners could record personal contact or address details in descriptive context.

#### N3 (Low, UI): the registered jurisdiction is not in the proposal's jurisdiction list

- **Source:** `saas/workspace-interview.js` now lists `c.jurisdictions.slice(1)`.
- **Reproduction:** open Guided setup before the first approved plan.
- **Expected:** the registered jurisdiction and its reference status are visible somewhere in the proposal.
- **Actual:** it appears only in the operating context panel, which is shown only once an approved activity exists. The interview header still shows the country.
- **Impact:** less context before the first approval. There is no data effect.

#### N4 (Low, UX clarity): the difference between operating context and recommendations is not stated

- **Source:** `saas/workspace-interview.js` (the activity list) and `operatingContextHelp`.
- **Reproduction:** approve a context declaring an activity as secondary when the interview treats it as primary.
- **Expected:** owners can tell that recommendations follow the interview.
- **Actual:** the proposal's activity list shows the **declared** role in place of the recommendation-primary marker. The help text says declarations do not verify authorisation, but not that they leave recommendations unchanged. The rename hint explains only how to rename in the interview. The English labels "hybrid" and "unsupported" are lower case.
- **Impact:** possible confusion about why recommendations do not follow the declared role or model. Behaviour is correct: my tests confirm that recommendations, navigation and modules do not change.

#### N5 (Low, UI): the Add location button looks enabled at capacity

- **Source:** the shared `trigger()` helper re-enables its button in `finally`, after `addLocation` disables it at 8.
- **Reproduction:** a scratch Playwright probe added 8 locations; `isDisabled()` was `false`.
- **Expected:** disabled at 8.
- **Actual:** it stays enabled. Further clicks add nothing, so the capacity holds (verified at 9 clicks).
- **Impact:** a cosmetic, misleading affordance.

### Information

| ID | Note |
|---|---|
| I5 | **Readiness is owner-declared.** The owner chooses the scope, and the server only downgrades unresolved ordinary declarations to research. A regulated business declared as "ordinary" shows `ordinary_configuration`. Readiness is descriptive only and must not be used as gating evidence by later allocations; authorisation stays `unverified`. |
| I6 | **Activity IDs are tenant-local**, not global. Every lookup observed is tenant-scoped, and later allocations must keep that. |
| I7 | **A descriptive approval creates a configuration revision**, which becomes the activation `plan_revision`. Pending activation previews then go stale (by design), and historical receipts still replay correctly. |
| I8 | **Activation changes module settings, which are part of the configuration context**, so a pending operating context preview goes stale after an activation (409). |

### Existing release gates (unchanged)

- C02–C11, PRG-06 source verification, PRG-08 (I1 and I3), S1, production release approval and the other separately allocated programmes all remain open.
- T-274 remains design-only.
- The Gemini path was not exercised, and synthetic tests do not establish real provider or regulatory approval.

## 10. Clarification of earlier metadata (append-only)

- **Codex's 199-test matrix:** Codex ran it on `e2b0aea` and its browser checks on `81fc6b6`, with only the builds on `5603ec1`. **This review ran the full 199 matrix, all browser suites and all product checks on the exact final candidate `5603ec1`**.
- **Fixture:** Codex records the PRG-05B foundation fixture as `6e14a53`. This review used the same tree. My Checkpoint 045 report used `f6ae09f`, which has the same executable.
- **Clarification to CP-263 (Checkpoint 047 entry):** this review confirms its content. Nothing in CP-263 or the Checkpoint 047 entry was edited.

## 11. Next action

The central coordinator reviews this acceptance. Codex keeps implementation ownership, and N1–N5 are available for allocation; N1 is recommended before C02. No C02–C11 implementation, runtime correction, main merge, deployment, migration, provider operation, payment, deletion, external communication or expenditure took place.
