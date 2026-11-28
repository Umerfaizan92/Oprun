# PRG-05B independent acceptance (Checkpoint 043) — Claude

Reviewer: Claude (independent; did not write the implementation). Implementer: Codex.

| Item | Value |
|---|---|
| Branch | `codex/prg05b-workspace-activation-20261129`, remote head `38f11df02b929c5129cb218b100435075304b545` (exact match) |
| Tested candidate | `6e14a531094edd1a28f797eec3eed53ff04be574`, the final executable, not `4c07986` |
| Accepted baseline | `89a369b250c8cbcd334ac2edeef6f338657dcc78` (PRG-05A reacceptance) |
| Ancestry | `89a369b` → `4c07986` → `6e14a53` → `38f11df` (verified) |
| Review branch | `claude/prg05b-acceptance-20261129`, from `38f11df` |

`38f11df` adds only the Checkpoint 042 report, the handover and the manifest to `6e14a53`. No production runtime code was modified by this review.

## Disposition

**PRG-05B activation foundation: ACCEPTED.**

The 183-test mandatory matrix passes on Node 22.22.0 and 22.23.5 with zero failures, cancellations, skips and TODOs. So do my 6 new mandatory tests and 5 new browser checks. Both builds pass on Node 22.22.0 with the compatibility opt-in unset. I found no defect. The observations below are low severity or describe deliberate, conservative behaviour.

**What is implemented and accepted:**

1. Owner-consented activation of **Stock only**, from an approved adaptive plan.
2. **Navigation priority** for Stock, for users who already have Stock read access.
3. **Additive pipeline guidance stages.**
4. A **safe rollback** that writes a new immutable receipt.
5. Owner-only JSON and CSV export of activation history, startup integrity checks, and recovery.

**What is not implemented and is not classified as active:**

- Every other recommended module (shown as "Configure separately").
- Staff permissions, provider connections, regulated capabilities, and workflow automation or outbound templates (all shown as restrictions).
- Industry-specific operational capabilities (PRG-05C).

## 1. Provenance and preservation

**Changed files (89a369b..6e14a53):**

- Runtime:
  - `src/workspace-activation.js` (new);
  - `src/module-rules.js`: the `effectiveModules` recommended mode honours `activation_enabled: ['stock']` unless Stock is manually off;
  - `src/saas-platform.js`: export entry;
  - `src/server.js`: wiring and `workspace_activation_views` on `/api/saas/me`.
- Browser: `saas/workspace-interview.js`, `saas/workspace-interview-copy.js`, `saas/workspace-nav.js` (priority sort only), `saas/workspace.html` (cache versions).
- Tests: `scripts/workspace-activation.test.mjs` (new) and `scripts/test-onboarding-interview-ui.mjs`.
- Records: `SHA256SUMS.txt` and `CHECKPOINTS.md`.

**Preservation:**

- All of `qa/` is byte-identical to `89a369b`, so every PRG-02, PRG-03, PRG-04 and PRG-05A independent file and characterisation is preserved.
- The lockfile, `package.json`, `render.yaml`, the accepted payments, finance, queue, workspace configuration and schema, composition, ranking, interview, AI shim and diagnostics files are unchanged.
- **CP-261 clarification:** it is append-only, with zero lines removed, and correctly records `89a369b`, S1, N1 and N2.

## 2. Review findings and independent verification

My new mandatory tests are in `qa/programme/prg05b-independent.test.mjs`. They ran against real servers, including two processes sharing one SQLite file, and the original-tree checkouts.

| Area | Verified |
|---|---|
| **Consent and integrity** | Plan approval changes no setting, and the Stock API stays at 403 until activation. Activation needs a separate owner preview and `consent:true`. The receipt `result` deep-equals the displayed preview, and `GET` current equals the previewed `after`. Only Stock is added; unrelated keys in `modules_json` (a marker) are preserved. The Stock API returns 200 after activation. |
| **Races** | Two different selections (services and products workflows) for the same expected revision, approved concurrently on **two server processes**, give exactly one 201 and one 409, and one receipt. The same body approved concurrently gives 201 and an idempotent 200, both from Codex's suite and from my rollback race below. |
| **Replay** | The same body returns 200 `replayed:true` with no new receipt. It is refused (403) when the owner has been demoted, and refused on an expired session. Another tenant replaying A's exact body gets 409, and the response contains no A identifier, module or revision. After the owner reset modules, replaying an old approval returns the stored receipt **without re-applying**: Stock stays off and there is no new receipt. |
| **Authority** | Previews and approvals are owner-only. Manager, admin, worker and any custom-policy role get 403. Ownership is revalidated against the live session, membership and user inside a `BEGIN IMMEDIATE` transaction. |
| **Navigation and permissions** | Priority `['stock']` is shown to the owner, to a default manager and to a manager with an explicit custom `stock.read` grant (Stock API 200). It is not shown to a revoked manager (custom `[]`, API 403), a worker (API 403), a worker with a `stock.read` grant above the role ceiling (ineffective, API 403) or another tenant. Activation writes no staff policy. The server-side module gate and role checks still decide access, and navigation never substitutes for them. |
| **Subscription and entitlement** | An expired trial removes navigation priority, previews report `subscription_restricted`, and blocked previews cannot be applied (409). On a starter plan already at 50 active stock items, the preview reports `stock_capacity`, Stock stays inactive (API 403) and only the pipeline additions apply. Once below the limit, Stock is offered and enabled. No stock item is created or removed. |
| **Manual settings** | A custom setting with Stock switched off gives `manual_stock_setting` (Codex's suite). An owner resetting modules ("use recommended") supersedes the activation: history shows `superseded`, and Stock and navigation follow the owner's choice. |
| **Pipeline** | Canonical subsets gain exactly the previewed stages for services (`quotation, booking, execution, completion`) and products (`execution, completion, invoice`), with nothing removed or renamed. Legacy `null` and `[]` are unchanged (all 8 stages already effective). A conflicting order (`payment, enquiry`) or a custom stage (`site_visit`) gives `custom_pipeline_review` with no change. Mixed workflows require an explicit selection. A repeated activation proposes nothing, is `blocked` and returns 409. Existing work orders keep their title and stage. No background jobs, deliveries, integrations, payments or refunds are created. |
| **Rollback** | Covered cases:<br>• **Transaction failure** (an injected audit-insert failure) returns 500 `failed` and leaves settings, pipeline and receipts unchanged.<br>• **Concurrent rollback** on two processes gives 201 and an idempotent 200, with one new receipt `rollback_of: 1`.<br>• Stock returns to the original setting, and **added stages are retained** (`pipeline_rollback_separate`).<br>• Revoked staff policies are unchanged, and the revoked manager still gets 403.<br>• Priority is restored to the earlier state only where eligible.<br>• A rollback cannot be rolled back (409), and the old body replays only the stored receipt.<br>• The audit records `activation_applied:1` and `activation_rolled_back:2`.<br>• **With existing stock records**, Stock stays active (`stock_records_preserved`, Codex's suite).<br>• **Manual changes after activation** give 409 `manual_changes` (Codex's suite).<br>• **Restricted subscription:** rollback is blocked (409). |
| **Startup integrity** | The server **refuses to start** on a copy with an altered immutability trigger, a deleted audit-referenced receipt (with the trigger recreated), or a dropped history table. |
| **Upgrades** | A subscriber database created by **main `234f56d`**, and one with adaptive revisions created by the **original PRG-05A `2c206a3`** server, open with empty history and unchanged settings. Activation is then offered and applied. |
| **Export** | Owner-only JSON and CSV. Admin gets 403 for both. Another tenant gets `[]`. Neither format contains the preview token, `approval_json`, `account_before/after` or raw `modules_json` keys. |
| **Recovery** | Checksum-verified **Litestream v0.3.13** file replica and restore. The restored server keeps the identical receipt and `applied` state. **Idempotent replay survives restore** (200 `replayed`, no new receipt, no setting change), and the old expected revision is stale (409). Stock is still effective, nothing is dispatched (jobs, deliveries, integrations, payments, refunds), the integrity check is `ok` and the audit chain verifies. |
| **Localisation and UI** | My browser checks (`qa/programme/prg05b-browser-independent.mjs`) cover ur and ar at 390 and 1280px, driven by translated accessible names: current settings, the empty history, a mixed-workflow explanation, the regulated restriction, workflow selection, the proposed settings with enable, stages and navigation sections, refusal without consent, consent, apply, the "Applied" status and history, the Stock API at 200, rollback preview with the preserved-stages explanation, "Superseded" and "Restored from 1", the Stock API at 403 after rollback, and stages preserved. All are RTL with no sideways scroll and no page errors. ja falls back to English. Codex's onboarding and activation browser test (15 checks) also passes. |

**Status distinctions in the UI:**

| Status | How it is shown |
|---|---|
| Recommended | The plan's "Recommended modules" and the "Industry recommendations" mode |
| Approved | The plan's "Current revision n"; the activation panel appears only after plan approval |
| Active | "Active modules" under the current operational settings |
| Restricted | Regulated capabilities, staff access, provider verification and automations, under "Configure separately" |
| Unavailable | `subscription_restricted` or `stock_capacity`, plus "No eligible changes to apply" |
| Superseded | "Superseded" in history |
| Failed or blocked | "Activation failed" and "No eligible changes to apply" |

Unsupported modules are never shown as active.

### Observations (not blocking)

| ID | Severity | Finding |
|---|---|---|
| B1 | Low | Replaying an old approval after it was superseded returns 200 with `state: "applied"` and the stored receipt, while `GET` history shows `superseded`. No setting changes. The response could say "superseded" to avoid confusion. The UI never resubmits old tokens. |
| B2 | Low (UX) | An approve request refused with `activation_blocked` or `preview_changed` is shown with the generic 409 text ("The workspace or interview changed. Reload the proposal."). That is accurate but not specific. |
| B3 | Information (conservative design) | Rollback is refused after any later manual setting change (`manual_changes`) and while the subscription is restricted. Stock stays enabled while stock records exist. In each case the owner keeps the existing manual controls. |
| B4 | Information (existing behaviour) | Changing modules through the existing Modules settings replaces `modules_json` and drops the activation marker. The activation is then shown as superseded. Admins can still change modules there, which is unchanged existing behaviour. |
| B5 | Information (existing policy) | A worker cannot receive Stock navigation or API access even with an explicit `stock.read` grant, because the existing role ceiling limits Stock to senior roles. Activation correctly does not lift it. |

### Limitations

- **Gemini retry:** this review did not exercise the provider path. It is not touched by PRG-05B, and the PRG-05A limitation still stands.
- **Shared database:** coordination across processes was verified with two processes sharing one SQLite file.
- **Browser:** the preinstalled Chrome for Testing headless shell **158.0.8127.36** stood in for Playwright's pinned revision 1234, which cannot be downloaded here.
- **npm:** 10.9.9 here; Codex reported 11.19.1.
- **Data:** all evidence is synthetic and local.

## 3. Commands and results

### Environment

| Item | Version |
|---|---|
| Node | 22.22.0 (primary) and 22.23.5, both ABI 127 |
| npm | 10.9.9 |
| better-sqlite3 | 12.4.1 |
| Playwright | 1.62.1 with Chrome for Testing 158.0.8127.36 |
| Litestream | v0.3.13, binary SHA-256 `bbd8b9ba…6f957bb` (the repository installer verified the archive's pin) |
| Lockfile | identical to the installed tree |

Suites ran with `env -u NODE_ENV -u OPRUN_TEST_STRIPE_COMPAT SUPERPRO_SKIP_DOTENV=1 LITESTREAM_BIN=<v0.3.13>`. Original trees were exact detached checkouts: `234f56d` (`OPRUN_MAIN_TREE`), `2c206a3` (`OPRUN_PRG05A_ORIGINAL_TREE`) and `e8ee522` (`PRG04_ORIGINAL_TREE`). The builds ran from a clean `env -i` in a detached checkout of `6e14a53`, and I confirmed `NODE_ENV` and `OPRUN_*` were absent in the npm subprocesses. Generated `qa/reports` files were restored after each run.

### Mandatory matrix (183 tests) and new independent tests

All rows: 0 fail, 0 cancelled, 0 skipped, 0 todo, exit 0.

| Suite | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Activation, PRG-05A regression and reacceptance (10 files, with `OPRUN_PRG05A_ORIGINAL_TREE`) | 30/30 | 30/30 |
| Queue | 22/22 | 22/22 |
| Strict finance, closure, finance and currency | 53/53 | 53/53 |
| Foundation, operability and original adoption | 15/15 | 15/15 |
| Backend, security, tenant and onboarding | 59/59 | 59/59 |
| Restore and combined upgrade (executed, not skipped) | 4/4 | 4/4 |
| **Claude PRG-05B independent** (`qa/programme/prg05b-independent.test.mjs`) | 6/6 | 6/6 |

### Historical compatibility

These ran with `NODE_ENV=test OPRUN_TEST_STRIPE_COMPAT=1` and are regression evidence only.

| Suite | Node 22.22.0 | Node 22.23.5 | Exit |
|---|---|---|---|
| 26-test re-acceptance suite | 26/26 | 26/26 | 0 |
| Ten-file 135 set | 135/135 | 135/135 | 0 |

### Builds and static checks

| Command | Result | Exit |
|---|---|---|
| `npm test` (Node 22.22.0, clean, unset) | **73/73**; 137 contract files (11m56s) | **0** |
| `npm test -- --manifest` (Node 22.22.0, clean, unset) | **74/74**; manifest matches (11m51s) | **0** |
| `npm audit --omit=dev --json` | 0 vulnerabilities | 0 |
| `verify-manifest` | 999 files | 0 |
| `secret-scan` (review files staged) | passed | 0 |
| `memory/validate` | valid | 0 |

### Browser checks

| Command | Result | Exit |
|---|---|---|
| `npm run test:ui` | 37 checks passed | 0 |
| `npm run test:onboarding-ui` (onboarding and activation) | 15 checks passed | 0 |
| `npm run test:finance-ui` | 12 checks passed | 0 |
| `npm run test:reel-maker-ui` | passed | 0 |
| `npm run verify:modules` | 66 modules checked, 0 with problems | 0 |
| `qa/programme/prg05a-browser-independent.mjs` (preserved) | 6 checks passed, no observations | 0 |
| `qa/programme/prg05a-reacceptance-browser.mjs` (preserved) | 5 checks passed | 0 |
| `qa/programme/prg05b-browser-independent.mjs` (new) | 5 checks passed | 0 |

### Characterisation

`qa/programme/prg05a-reacceptance-characterisation.test.mjs` (S1, historical) passes 1/1 on Node 22.22.0 with exit 0. The false positives are unchanged, and S1 stays separately allocated.

### Test-harness corrections made during this review (not product defects)

1. My first "explicit read" case used a worker. Under the existing role ceiling a worker cannot hold `stock.read`, so the test now uses a manager with an explicit custom grant and asserts the ceiling separately for the worker.
2. A meaningless assertion in the rollback-failure step was replaced with an exact settings comparison.
3. The capacity test first expected a fully blocked preview. The plan's pipeline additions legitimately remain applicable, so the test now asserts that Stock is excluded and the Stock API stays closed.

The final files pass as recorded above.

## 4. Next action

The coordinator records the PRG-05B activation foundation as technically accepted. B1 and B2 can be allocated as optional polish. Broader operational activation (other modules, staff permissions, provider connections, automations) and PRG-05C remain separately allocated, as do PRG-07, PRG-08, PRG-09 and PRG-10–PRG-32. T-274 remains design-only.

No main merge, deployment, production migration, real provider operation, financial transaction, deletion, recovery upload, external communication or expenditure took place.
