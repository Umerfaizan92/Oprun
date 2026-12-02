# Claude SEC-02: targeted independent security closure (ENG-05)

| Item | Value |
|---|---|
| SEC-01 review | `773d3b04cee7b4f1064307fe642f6117a01d29b8` |
| ENG-05 tested commit | `d154e08b34a7d00ab9ed9147f6e0ffb017960bb6` |
| ENG-05 publication | `8910fc4987fdef8aa2e95b7b790e5e764e2c9f2e` (`codex/accelerated-security-closure-05`) |
| Review branch | `claude/targeted-security-closure-sec02` |
| Evidence | `docs/programme/evidence/sec02/` |

## Summary

**C-1 to C-4 are accepted.** The previously blocked established verification now passes on the ENG-05 tested commit
on both Node versions:

- full 73/73;
- manifest 74/74;
- security 21/21;
- production AI 2/2;
- adaptive corrections 3/3;
- harness and route inventory 3/3.

Every run has a fresh commit-bound receipt and used durable ext4 `/tmp`.

No material defect was demonstrated, so no further correction cycle is requested. Three non-blocking observations are
recorded.

**ENG-01, ENG-02 and ENG-05 are finally accepted as engineering.** That acceptance is not a production release
authorisation (§7).

## 1. Provenance

Record: `evidence/sec02/provenance.txt`.

- **Remote head:** `8910fc4…`, read with `git ls-remote`.
- **Ancestry:** `773d3b0 → d154e08 → 8910fc4`. There is one runtime commit and one publication commit.
- **Tested versus published trees:** `saas`, `src`, `scripts`, `qa`, `.github`, `render.yaml`, `package.json` and
  `package-lock.json` have identical tree hashes at `d154e08` and `8910fc4`.
- **Changed files since SEC-01:**
  - `src/server.js`, `src/platform-pay.js` and `src/integration-transports.js`;
  - `scripts/test-server.mjs` and `scripts/engineering-check.mjs`;
  - `.github/workflows/ci.yml`;
  - the new `scripts/eng05-corrections.test.mjs`;
  - `SHA256SUMS.txt` and `PROGRESS.md`;
  - the ENG-05 report and 35 evidence files.
- **Preserved assertion sources** (0 changed files each since SEC-01):
  - `eng02-integration-boundaries.test.mjs`;
  - `evidence/sec01/` (including `sec01-negative.test.mjs`);
  - both PRG05A files;
  - `workspace-adaptive-corrections.test.mjs`;
  - `verify-all.mjs`;
  - `engineering-harness.test.mjs`;
  - `current-route-inventory.test.mjs`.
- **Separation from ENG-03 and ENG-04:** neither `e2c1d89` (ENG-03) nor `1436ada` (ENG-04) is an ancestor of
  `d154e08`.

## 2. Targeted correction acceptance

### C-1: production-mode verification — **Accepted**

**What changed.**
- `scripts/test-server.mjs` now sets `NODE_ENV:'test'` *before* the caller's `extraEnv`, so the caller's value wins.
- In `src/server.js`, the harness readiness check is now `PORT==='0'`, plus `process.connected`, plus a 64-hex
  `OPRUN_TEST_READINESS`. It no longer depends on `NODE_ENV`.
- A process with no IPC parent (ordinary production startup) uses `app.listen(port)` as before.

**Verified.**
- **NODE_ENV:** probe `sec02-probes` C-1 shows a requested `production` server runs with `NODE_ENV=production`, and
  the default still runs with `test` (both runtimes).
- **Production behaviour genuinely exercised:** production AI passes 2/2, and the adaptive-corrections test 3, which
  failed in SEC-01, passes 3/3.
- **F08 runs for real:** ENG-05 test 1 exercises the production callback-host checks on a production-mode server. An
  untrusted Host gives `400 Untrusted callback host.` on both the workspace callback and the legacy TikTok callback.
  The configured host passes the host check: 303 on the workspace callback, and 503 on TikTok because the fixture has
  no TikTok credentials.
- **Invalid harness configuration:** a missing IPC channel, a missing token, a malformed token and the non-canonical
  port `00` all start ordinarily with no readiness message (ENG-05 tests 2 to 5).
- **Preserved initial failures** (`evidence/eng05/initial.txt` and `rerun.txt`):
  - **First run:** Fetch rewrote the supplied Host header, so the "trusted" request was really untrusted. The test now
    uses the native `http` client.
  - **Second run:** the trusted TikTok callback returned 503 (credentials missing) where the fixture expected another
    code.

  The final expectations keep the substantive distinction: an untrusted host is refused before any credential
  handling, and a trusted host proceeds. No security assertion was weakened.

### C-2: automated verification — **Accepted**

**Security profile:** `scripts/engineering-check.mjs security` runs:
- ENG-02 `eng02-integration-boundaries` (7, unchanged);
- ENG-05 `eng05-corrections` (8);
- SEC-01 `sec01-negative` (6, unchanged).

**Production AI profile:** `production-ai` selects the two unchanged PRG05A assertions.

**CI:** `ci.yml` adds both profiles as required steps before the established full profile, each with a receipt.

**Inventories preserved:** `verify-all.mjs` is unchanged; full has 73 checks and manifest 74.

**Failure propagation:** a failing profile sets the receipt outcome to `failed` and exits non-zero, which fails the CI
step and job. This is the same mechanism under which SEC-01's failed full runs exited 1.

### C-3: additional payment reconciliation — **Accepted**

**Mechanism.** `settleAttempt` keeps the existing verified binding:
- for Stripe: signature, mode, account, attempt, invoice and amount;
- for Square: signature, location, unambiguous order, amount and now a non-empty payment ID.

When the invoice is already paid under a different reference, it conditionally sets that exact attempt to `review`,
with the error "Additional verified payment requires reconciliation". The write uses
`WHERE … status NOT IN ('paid','review')`, so the state is a single row. Duplicate or concurrent deliveries cannot
create a second review, and `review` and `paid` attempts are never changed again.

**Verified by ENG-05 tests 7 and 8** (Stripe and Square, concurrent): one settlement, one review, and the amount and
reference unchanged.

**Verified by SEC-02 probe C-3** (both runtimes):
- **Operator settlement, then provider payment:** when an invoice was settled by bank transfer and the original Stripe
  checkout then completes, the attempt goes to `review`. The invoice stays `paid` with `Bank transfer 42` and 1000
  cents.
- **Redelivery and later failure:** a redelivery and a later `async_payment_failed` leave the review unchanged.
- **Square empty ID:** a whitespace-only Square payment ID is refused; a valid one settles.
- **No extra settlement:** there were exactly 2 settlements across all cases, and no refund, credit or settlement path
  was added.

**Still refused** (`sec01-negative` test 5, inside the security profile): wrong-provider, wrong-account, wrong-mode,
ambiguous and contradictory events.

**Access control.** Attention items reach only the operator: `GET /api/admin/attention` (behind `requireAdmin`) and
the operator digest, both through `billingOps.extraAttention`. No subscriber route exposes them.

### C-4: Telnyx ownership isolation — **Accepted**

**Mechanism.** For an owned transport, `environment()` drops every inherited `TELNYX_*` and `ENQUIRY_SMS_*` value from
the base, then applies only the subscriber's own key, sender, messaging profile and public key.

**Sender rule.** A named sender requires an owned messaging profile. A numeric E.164 sender may use the
provider-assigned profile.

**Verified.**
- **SMS-owned workspace** (ENG-05 test 6): the platform Verify profile, voice connection, AI assistant, messaging
  profile, public key and enquiry sender are all absent.
- **Email-only owned workspace** (SEC-02 probe C-4): no `TELNYX_*` or `ENQUIRY_SMS_*` value is inherited, and the
  owner's Resend key is used.

**Unchanged.** Platform and legacy workspaces still receive the base environment unchanged. Legacy shared-transport
policy was not reopened.

## 3. Full verification

**Capacity:** checked before execution (`preflight.txt`): `/tmp` is ext4 on `/dev/vda` with 24,947,126,272 bytes
free.

**Setup:** every profile ran on the clean detached tested commit `d154e08` with `engineering-check.mjs` and fresh
absolute `OPRUN_RECEIPT` paths. Every receipt reports the commit `d154e08`, a clean worktree, scratch filesystem
`0xef53` (ext4) and outcome `passed`. The durable scratch preflight was not bypassed.

| Profile | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| full | **73/73** | **73/73** |
| manifest | **74/74** | **74/74** |
| security | **21/21** | **21/21** |
| production-ai | **2/2** | **2/2** |
| harness and route inventory | **3/3** | **3/3** |
| adaptive corrections (also inside full) | **3/3** | **3/3** |
| SEC-02 independent probes | 3/3 | 3/3 |

**Initial probe failure.** The first SEC-02 probe run failed one test on both runtimes. This was my own fixture error:
an `INSERT` without a column list. It is preserved in `probes/initial/` and was rerun after the fix.

**No environmental failures** occurred. **Hosted CI** has not been executed and remains outstanding.

## 4. Observations (non-blocking, no correction cycle)

| ID | Observation | Classification |
|---|---|---|
| S2-O1 | `startServer({PORT:<free port>})` now always fails with "test server readiness timed out", after 22.5 s, because readiness requires `PORT=0`. No current test relies on a fixed free port; the existing fixed-port tests expect failure on an occupied port. | Non-blocking observation |
| S2-O2 | A second verified payment of a *different* amount on a paid invoice fails the amount binding, so it creates no review record. Only exact-amount duplicates are surfaced. | Existing dependency: historical payment reconciliation |
| S2-O3 | A `review` attempt has no resolution workflow, so it stays in the operator's attention list until handled outside the app. ENG-05 states this. | Existing dependency: reconciliation |

## 5. Acceptance decision

| Item | Disposition |
|---|---|
| C-1 | **Accepted** |
| C-2 | **Accepted** |
| C-3 | **Accepted** |
| C-4 | **Accepted** |
| Full regression qualification | **Qualified** at `d154e08` on Node 22.22.0 and 22.23.5 (local durable environment). Hosted CI outstanding. |
| ENG-01 final acceptance | **Accepted.** E1 is corrected, and the harness, receipts, pins and route inventory are qualified. |
| ENG-02 final acceptance | **Accepted.** F01 to F08 remain accepted within the SEC-01 tested scope. |
| ENG-05 final acceptance | **Accepted** |

## 6. Remaining release dependencies

**ENG dependencies:**
- hosted CI qualification;
- historical OAuth token migration;
- legacy shared-transport authority;
- historical payment reconciliation (including S2-O2 and S2-O3);
- provider account-version custody;
- post-commit notification recovery;
- production callback configuration;
- provider sandbox qualification;
- multi-instance refresh qualification;
- backup custody and restore.

**Earlier dependencies (unchanged):**

| Item | Scope |
|---|---|
| P1 | Privacy, deletion and export safeguards |
| P1-C03-EXPORT | Export failure with C03 rows |
| D1 | Production authentication and trusted writers |
| D2 | Purchase tax and valuation |
| PRG08 | Recovery, custody, reconciliation and durability |
| O4 | Infrastructure qualification |
| E19 | Legacy stock idempotency |
| ACT-LT | Identity transaction availability |
| V-10 | Human review quality |
| V-11 | Complete real-route writer coverage |

**Also preserved:**
- V3-1, V3-2, H-1, L-1 and the instrumented-migration requirements;
- the CP105 refinements, and R-107-1 and R-107-2;
- the CP102 durable gate at 3/4;
- Slice D production decisions (CP109);
- all earlier activation and release gates.

Accepted C03 and C04 work was not reopened.

## 7. Engineering acceptance versus release authorisation

This review accepts the engineering corrections and the local verification evidence only. It does not authorise:
- production release, deployment or a main merge;
- provider activation, live payments or refunds;
- any use of production data or credentials.

Those remain gated by §6 and by the owner's release approval.

No application change, merge, deployment, production data access, live provider operation, real payment or refund,
credential, expenditure or destructive migration took place.

## 8. Changed files (this review)

**Added:**
- this report;
- `docs/programme/evidence/sec02/`:
  - `preflight.txt` and `provenance.txt`;
  - the runners: `run-verify.sh` and `run-probes.sh`;
  - the probe test: `sec02-probes.test.mjs`;
  - the result directories: `verify/` (with receipts), `selection/` and `probes/` (including `initial/`).

**Modified:**
- `.claude/project-memory/PROGRESS.md`, through `npm run memory:task -- progress`;
- `SHA256SUMS.txt`, through `npm run manifest:update`.

The publication commit and verified remote head are reported in the hand-off message.
