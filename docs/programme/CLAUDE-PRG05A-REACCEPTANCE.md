# PRG-05A final independent reacceptance (Checkpoint 041) — Claude

Reviewer: Claude (independent; did not write the corrections). Implementer: Codex.

| Item | Value |
|---|---|
| Correction branch | `codex/prg05a-corrections-20261128`, remote head `025d35e8112c5d632f4dcc2885875b9ec1c32bc6` (exact match) |
| Tested corrected candidate | `fe065b76465fae8fe5d2399ad3039d89bad40b7e` |
| Original candidate | `2c206a39fff174d59c8db74280201cf2f9794aa4` |
| Previous independent acceptance | `bb201014e36014a60881fb2f30412f803da09812` |
| Ancestry | `bb20101` → `b07c418` → `fe065b7` → `025d35e` (verified) |
| Review branch | `claude/prg05a-reacceptance-20261128`, from `025d35e` |

`025d35e` adds only the Checkpoint 040 report, the handover and the manifest to `fe065b7`. No production runtime code was modified by this review.

## Disposition

**PRG-05A: ACCEPTED.**

The previous conditions D1-A and L2 are corrected, and so are D1-B, AI-01/O1, AI-02/O2, SEC-01/L1 and LOC-01/L3. All were verified with independent positive tests on real servers, including:

- an upgrade from revisions written by the original `2c206a3` server;
- production-mode servers sharing SQLite, with loopback AI stand-ins;
- Urdu and Arabic browser runs on desktop and phone.

The 174-test mandatory matrix passes on Node 22.22.0 and 22.23.5 with zero failures, cancellations, skips and TODOs, and so do my 7 new mandatory tests. Both builds pass on Node 22.22.0 with the compatibility opt-in unset.

One new low-severity observation (S1, fail-closed false positives in the credential heuristic) does not block acceptance.

**Scope.** PRG-05B (activation) and PRG-05C (industry capabilities) remain unimplemented. The approved revision is still a descriptive plan, and the tests show that live modules, pipelines, permissions, provider connections and operational records are unchanged.

## 1. Provenance and preservation

**Changed files (bb20101..fe065b7):**

- Runtime:
  - `src/workspace-composition.js`, `src/workspace-configuration.js`, `src/onboarding-interview.js`;
  - `src/workspace-ranking-limit.js` (new);
  - `src/ai-provider-shim.js`: an optional `signal` and `allowFallback`, with defaults unchanged for every other caller;
  - `src/server.js`: ranking wiring only.
- Browser: `saas/workspace-interview.js`, `saas/workspace-interview-copy.js` (new), `saas/workspace.html`.
- Tests: `scripts/workspace-adaptive-corrections.test.mjs` (new) and `scripts/test-onboarding-interview-ui.mjs`.
- Records: `SHA256SUMS.txt` and `CHECKPOINTS.md`.

**Preservation:**

- All of `qa/` is byte-identical to `bb20101`. That includes my three PRG-05A evidence files (`prg05a-independent.test.mjs`, `prg05a-characterisation.test.mjs` and `prg05a-browser-independent.mjs`), every earlier programme's evidence, and all `docs/programme` reports apart from Codex's new report.
- The lockfile, `package.json`, `render.yaml`, the accepted payments, finance, queue, export, schema and diagnostics files, the question catalogue, the locale dictionaries and the earlier adaptive and localisation tests are all unchanged.
- **CP-260 clarification:** it is append-only, with zero lines removed. It correctly records `bb20101` and maps AI-01 to O1, AI-02 to O2, SEC-01 to L1 and LOC-01 to L3, while keeping D1-A, D1-B and L2.

## 2. Verification of the corrections

All rows below are mandatory independent tests (`qa/programme/prg05a-reacceptance-independent.test.mjs`) unless marked as browser checks.

| Correction | Result | What I verified |
|---|---|---|
| **D1-A, D1-B: consent integrity** | Corrected | **Plan identity:** after every approval, the saved `configuration` and `metadata.composition` deep-equal the displayed proposal, and the saved activities equal exactly those shown as added, retained or changed. Removed activities are listed and not saved. The token is stable across reads.<br>**Removal, correction and model change:** add, change (services → hybrid) and remove each work.<br>**Manual activities:** a manually approved activity (`Showroom`) is retained by every later interview change. A manual approval resets attribution, so earlier interview activities are shown as retained, not removed.<br>**Mixed:** removing an interview-managed activity keeps the manual one.<br>**Unknown and conflicting** remove nothing, and approval returns 400. **Skipped** removes only interview-managed activities.<br>**Rollback** inherits the target's attribution, and a later correction removes only what that revision attributed.<br>**Capacity:** 24 interview-managed activities are replaced by 12 new ones and approved (D1-B fixed).<br>**Tokens:** a stale token gets 409, another tenant's token gets 409, another tenant's revision read gets 404, and two concurrent approvals give 201 and 409.<br>**Live rows:** every tenant-scoped live and operational row, including a work order for the removed activity, is unchanged throughout. The audit chain verifies. |
| **D1 upgrade (provenance inference)** | Corrected | The real **original `2c206a3` server** wrote three revisions: a manual Showroom, an adaptive revision with Plumbing, Retail and "Showroom" typed into the interview, and an adaptive revision that retained Retail (the old D1-A). The corrected server opened the same database. It marks Retail **removed**, keeps Showroom **retained** (an inferred attribution never removes a manual activity, even when the owner once typed it into the interview), saves exactly the shown plan, and writes explicit `managed_activities` without `showroom`. |
| **L2: multilingual input** | Corrected | **Accepted:** U+060C, ASCII commas, mixed separators, NBSP and U+3000 in category lists. Jurisdictions split on `،`, `,`, CR/LF and U+2028. Activity prefixes accept `services:،`, `products :`+NBSP and `hybrid:`+U+3000, and leading separators are stripped. **Internal punctuation is kept**, for example `Plumbing, gas & hot-water repairs`, `Bathroom fittings، taps` and `Kitchen installs (design + build)`.<br>**Still refused** (`interview_categories`): U+061B, unknown codes, `none` combined with a code, empty codes and free text. Malformed activities (`servicez:`, a separator only, a missing prefix) need review and approval returns 400. GB and ZZ never show `reference_available`, and regulated capabilities stay `restricted`. |
| **AI-01: empty ranking** | Corrected | On a production server, `{"priorities":[]}` falls back to `workspace_rules` with the deterministic modules. Malformed, unknown, duplicate, extra-field and HTTP 500 output still fall back, as covered by my preserved suite. By code review (`saas/workspace-interview.js` line 212), the interface shows the rules label on fallback and "None recorded." for an empty list, so it never shows an empty "AI priority" heading. The AI path is not offered in test-mode browser runs, so this point is not browser-tested. |
| **AI-02: quotas and deadline** | Corrected | Tested on **two production-mode server processes sharing one SQLite file**, with a loopback primary stand-in and a configured loopback **secondary**:<br>• **Quotas:** 12 admitted attempts per user, then 429 `ranking_limit`. 20 per tenant across two owners and both processes, then 429. Exactly 20 tenant dispatches reached the provider. Another tenant is unaffected.<br>• **One in flight per tenant across processes:** a second process gets 429 `ranking_busy` with Retry-After between 1 and 10 while another tenant is admitted, and nothing is dispatched twice.<br>• **Failed attempts** (HTTP 500) consume quota.<br>• **Retry-After** header equals `retry_after` in the body on every 429 and is absent on success.<br>• **Deadline:** a hanging provider is abandoned within the 8 s deadline (measured 7.5–10.5 s), the response falls back, and the lease is released immediately.<br>• **No secondary-provider call** in any case, including failure and timeout.<br>• **No sensitive data:** counters hold only SHA-256 scope keys and timing. Server output holds no answers or provider keys, and 429 bodies carry no identifiers.<br>• **Unit test with a mocked clock:** a 10 s lease, recovery after expiry, a stale release that does not free a newer reservation, the window reset after an hour, and pruning of expired rows on each admission (bounded cleanup).<br>• Ownership and proposal revalidation are covered by my preserved Checkpoint 039 suite, which still passes. |
| **SEC-01: credentials** | Corrected | Refused (`interview_credential`) in three different answers: GitHub `ghp_`/`github_pat_`, Google `AIza` and `ya29.`, Slack `xoxb-`, Stripe `sk_`/`rk_` (including without a word boundary and short keys), `whsec_`, AWS `AKIA`, PEM private keys, and explicit `password:`, `password is …`, `api key =`, `client secret: "…"` and `access token=` assignments.<br>The submitted text is not echoed in the response, the stored interview, audit logs, the governance ledger or server output.<br>Legitimate phrases are accepted: "Password reset support…", "API key management consulting", "We never store passwords…", "The password is changed monthly", "Aizawa trading partners".<br>**The documented limitation stands:** arbitrary passwords and every secret format cannot be reliably detected. |
| **LOC-01: localisation** | Corrected | **Catalogue:** `saas/workspace-interview-copy.js` has identical keys and placeholders in en, hi, ur and ar, and the long strings are translated. It covers answer states, proposal sections, change labels (added, retained, changed, removed), consent, validation, privacy and credential feedback, retry wait, history, rollback, restricted capabilities and model or status labels. Other languages fall back to English.<br>**Browser** (`qa/programme/prg05a-reacceptance-browser.mjs`): ur and ar at 390 and 1280px, driven entirely by translated accessible names. That covers the Mark unknown and Mark conflicting buttons, the privacy notice, translated **credential feedback in the save status without echoing the secret and without advancing**, the panel, the restricted-capability text, a **mixed-direction activity name in `dir="auto"`**, the "Added" and "Removed from plan" labels, the consent checkbox, approval, the history detail matching the approved plan, rollback and the "Restored from 1" label. The page is RTL with no sideways scroll and no page errors. ja falls back to the English controls. Canonical codes (`services:`, `AU-WA`, category codes) stay in Latin script. |

### Observations (not blocking)

| ID | Severity | Finding | Reproduction |
|---|---|---|---|
| S1 | Low (fail-closed usability) | The explicit-assignment heuristic refuses some ordinary business wording as credentials: "Trade secret: proprietary methods…", "Our secret: excellent customer service", "secret = ingredients from local farms" and "API key: provided by the client portal". The owner sees the translated "leave out passwords and credentials" message and must rephrase. Nothing leaks. | `qa/programme/prg05a-reacceptance-characterisation.test.mjs` (asserts the current behaviour; not acceptance evidence) |
| N1 | Information (design) | A manual approval resets interview attribution, so activities the interview added earlier become manual. The interview then shows them as retained and never removes them. The behaviour is visible and documented by Codex, and it is consistent with "never silently remove manual activities". | D1 test |
| N2 | Cosmetic (for PRG-09) | In RTL, the "approved workspace shortcuts" links align left while their bullets sit on the right. | screenshot `re-ar-390-approved.png` |

### Limitations

- **Local deadline only:** the 8 s deadline is a local abort. It bounds how long the client waits and how long the lease is held. It cannot guarantee that the provider stops processing or does not bill a request it already received.
- **Shared database needed:** quota and lease coordination require every server process to share the SQLite database.
- **Gemini retry by code review only:** the adapter retries once without thinking on HTTP 400 or `INVALID_ARGUMENT`, reusing the same abort signal. It is selected by the Google hostname, so a loopback stand-in cannot exercise it.

## 3. Commands and results

### Environment

| Item | Version |
|---|---|
| Node | 22.22.0 (primary) and 22.23.5, both ABI 127 |
| npm | 10.9.9 |
| better-sqlite3 | 12.4.1 |
| Playwright | 1.62.1, using the preinstalled Chrome for Testing headless shell **158.0.8127.36** mapped to Playwright's revision directory (the pinned build cannot be downloaded here) |
| Lockfile | identical to the installed tree |
| Litestream | v0.3.13, checksum-verified |

Suites ran with `env -u NODE_ENV -u OPRUN_TEST_STRIPE_COMPAT SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=<v0.3.13>`. The builds ran from a clean `env -i` in a detached checkout of `fe065b7`, and I confirmed `NODE_ENV` and `OPRUN_*` were absent in the npm subprocesses. These exact detached original trees were used: `2c206a3` (original PRG-05A), `e8ee522` (PRG-04 adoption) and `234f56d` (main upgrade). Generated `qa/reports` files were restored after each run.

### Mandatory matrix (174 tests) and new independent tests

All rows: 0 fail, 0 cancelled, 0 skipped, 0 todo, exit 0.

| Suite | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Adaptive, corrections, onboarding, localisation and my preserved PRG-05A suite (8 files) | 21/21 | 21/21 |
| Queue | 22/22 | 22/22 |
| Strict finance, closure, finance and currency | 53/53 | 53/53 |
| Foundation, operability and original adoption | 15/15 | 15/15 |
| Backend, security, tenant and onboarding | 59/59 | 59/59 |
| Restore and combined upgrade (with `LITESTREAM_BIN` and `OPRUN_MAIN_TREE`; executed, not skipped) | 4/4 | 4/4 |
| **Claude reacceptance** (`OPRUN_PRG05A_ORIGINAL_TREE=<2c206a3>`), final file | 7/7 | 7/7 |

### Historical compatibility

These ran with `NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1` and are regression evidence only.

| Suite | Node 22.22.0 | Node 22.23.5 | Exit |
|---|---|---|---|
| 26-test re-acceptance suite | 26/26 | 26/26 | 0 |
| Ten-file 135 set | 135/135 | 135/135 | 0 |

### Builds and static checks

| Command | Result | Exit |
|---|---|---|
| `npm test` (Node 22.22.0, clean, unset) | **73/73**; 136 contract files (11m56s) | **0** |
| `npm test -- --manifest` (Node 22.22.0, clean, unset) | **74/74**; manifest matches (11m42s) | **0** |
| `npm audit --omit=dev --json` | 0 vulnerabilities | 0 |
| `verify-manifest` | 992 files | 0 |
| `secret-scan` (review files staged) | passed | 0 |
| `memory/validate` | valid | 0 |

### Browser checks (on `fe065b7` and the identical executable tree)

| Command | Result | Exit |
|---|---|---|
| `npm run test:ui` | 37 checks passed | 0 |
| `npm run test:onboarding-ui` | 11 checks passed | 0 |
| `npm run test:finance-ui` | 12 checks passed | 0 |
| `npm run test:reel-maker-ui` | passed | 0 |
| `npm run verify:modules` | 66 modules checked, 0 with problems | 0 |
| `qa/programme/prg05a-browser-independent.mjs` (preserved) | 6 checks passed; **no observations printed** (D1-A and the English-only panel are gone) | 0 |
| `qa/programme/prg05a-reacceptance-browser.mjs` (new) | 5 checks passed | 0 |

### Historical characterisations

These use the unchanged `qa/programme/prg05a-characterisation.test.mjs` and are not counted.

| Tree | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Original (`2c206a3` executable, at `bb20101`) | 5 pass, 0 fail, exit 0 | 5 pass, 0 fail, exit 0 |
| Corrected (`fe065b7` executable, at `025d35e`) | 0 pass, 5 fail, exit 1 | 0 pass, 5 fail, exit 1 |

Every corrected-tree failure is the corrected behaviour:

| Test | Corrected behaviour |
|---|---|
| D1-A | The removed activity is no longer saved |
| D1-B | 1 pack instead of 24; the old ones were replaced |
| O1 | An empty ranking returns null |
| L1 | A formerly undetected token gets 400 |
| L2 | The Arabic comma is accepted (200) |

The new `prg05a-reacceptance-characterisation.test.mjs` (S1) passes 1/1 on the corrected tree, which documents the current false positives.

### Test-harness corrections made during this review (not product defects)

1. A quota-count assertion in my unit test was wrong. A busy refusal is not counted, so ten more admissions were needed to reach 12. Corrected.
2. My browser credential check first matched the always-visible privacy notice. It now asserts on the save status element and that the question did not advance.
3. A literal PEM header in my test tripped the repository secret scan. It is now assembled from parts.
4. An exit-code display in my shell loop was masked by a command substitution. I recaptured the exit codes directly.

The final files pass as recorded above.

## 4. Implemented compared with not implemented

**Implemented and accepted (PRG-05A):**

- The interview, with states, multilingual separators, credential and category checks, and translations in en, hi, ur and ar with English fallback.
- Deterministic composition with explicit interview provenance and visible change labels.
- An owner-consented immutable plan in which the displayed, hashed and saved plan are the same.
- Audited rollback.
- Optional production-only AI ordering, with per-user and per-tenant quotas, a cross-process lease, an 8 s local deadline and no fallback.

**Not implemented:**

- PRG-05B activation of plans into live settings.
- PRG-05C industry-specific capabilities.
- Regulatory, licensing, subsidy or billing decisions.
- Provider eligibility verification.

## 5. Next action

The coordinator records PRG-05A as technically accepted. S1 (narrowing the assignment heuristic) and N2 (RTL list alignment) can be allocated as optional polish; N2 belongs with PRG-09. PRG-07, PRG-08, PRG-09 and PRG-10–PRG-32 remain separately allocated.

No main merge, production deployment, migration, real provider operation, financial transaction, deletion, recovery upload, external communication or expenditure took place.
