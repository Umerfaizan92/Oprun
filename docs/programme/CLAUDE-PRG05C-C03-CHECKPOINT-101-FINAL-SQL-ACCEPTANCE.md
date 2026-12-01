# CLAUDE PRG05C-C03 Checkpoint 102: Final Independent A4-SQL Acceptance and Engineering Closure

Reviewer: Claude (independent). Owner: Faizan. Date: 2026-12-01 (UTC).
Review branch: `claude/prg05c-c03-worker-identity-review-102`. Reviewed publication: `dc72d66d7de47457912f30437afdf8446128357b`.
Evidence: `docs/programme/evidence/c102/`.

## Summary

**A4-SQL corrections.** All three CP101 SQL corrections are accepted.
- The CP100 late-binding path is now refused at the database.
- The actual service then refuses the lifecycle, and every record stays unchanged.
- The CP100 peer-agreement path is refused at the database.
- Every positive path still works, both in raw SQL and through the actual service.

**Full verification.** 73/73 without the manifest and 74/74 with it, on both runtimes.

**Durable gate.** The pre-declared rule (every criterion in all 4 runs) was **not met in 1 run**:
- `race10` on 22.22.0 had two failures of the ordinary material-change writer. Each happened during an identity call
  that held the lock for more than 50 ms: `closeRoster` 73.3 ms and `stage` 70.5 ms.
- I then wrote an addendum and ran a pre-declared diagnostic, 12 runs in total. It reproduced **the same event on the
  CP100-accepted runtime** (100.2 ms and 68.9 ms holds, 2 attributable racer failures). It did not reproduce on CP101
  in 6 runs, and it is not caused by garbage collection (largest pause 12.7 ms).
- So this is an intermittent property of the already-accepted publisher on this host, not a CP101 regression. The
  CP101 triggers are not on the publisher path.

**Recommendation (section K).** Close the bounded, disabled-by-default private worker identity engineering assignment,
**subject to central acceptance of that recorded gate deviation**. Record the lock-hold tail as a new explicit
activation blocker under PRG08 and O4. No further CP101 correction is supported by the evidence.

No Codex-owned implementation file was modified. All tests and scripts are Claude-owned under `evidence/c102/`, and
the CP100 and CP101 tests are preserved unchanged. No timeout, threshold or durability setting was changed. No tmpfs
measurement was used.

## A. Provenance and preservation

Recorded in `evidence/c102/provenance.txt`.

| Item | Commit | Verified |
|---|---|---|
| CP100 review | `d83fde9c2ed61601c340b26da5a9f12cb577a8d5` | Base of the CP101 branch |
| CP101 plan | `79497f9ccb8b125e4013d79459350bcffed7a7b4` | Adds only `evidence/c101/plan.md` and its checksum. Committed 20:44, before the implementation at 20:47 (+08:00) |
| CP101 tested runtime | `8194202167174eeed49a52274353af42a0cab622` | Changes `src/worker-identity-schema.sql` and adds `evidence/c101/a4-sql-successor.test.mjs`. `src`, `qa`, `scripts`, `saas`, `render.yaml`, `package.json` and the lockfile are tree-identical to the publication |
| CP101 publication | `dc72d66d7de47457912f30437afdf8446128357b` | Exact remote head of `codex/prg05c-c03-worker-identity-sql-correction-101`. Ancestry d83fde9 → 79497f9 → 8194202 → dc72d66 is linear |

**Changed files, `d83fde9..dc72d66`** (complete):
- `src/worker-identity-schema.sql` (M), which is **the sole runtime change**;
- `docs/programme/PRG05C-C03-CHECKPOINT-101.md` (A);
- 46 added files under `docs/programme/evidence/c101/`;
- `.claude/project-memory/PROGRESS.md` and `SHA256SUMS.txt` (M).

**Preserved byte-for-byte since CP100:** the installer and service `src/worker-identity-schema.js` and
`src/worker-identity.js`, all of `qa/`, the c98, c99 and c100 evidence, `scripts/`, `saas/`, `render.yaml`, and the
package files. The installer, service and accepted adapter hashes match CP100's `probes.sha256`.

**Isolation:**
- Nothing outside the identity modules and identity QA imports them.
- No migration, startup installation, route or activation switch was added.

**Checksum and secret scanning:** passed inside both `--manifest` verifications, and again at publication (section M).

## B. Environment

Recorded in `evidence/c102/preflight.txt`.

**Runtimes and tools:**
- Node 22.22.0 and 22.23.5.
- `better-sqlite3` 12.4.1 bundles **SQLite 3.50.4**, which the service uses. `node:sqlite` reports 3.50.4 and 3.54.1
  respectively, but is not used.
- Playwright 1.62.1, with Chromium 1243 at `/opt/pw-browsers`.

**Litestream.** The CP100 clarification is preserved:
- The pinned `eb75a3de…818ba0` (`scripts/install-litestream.mjs:10`) is the hash of the **archive**, and it matches.
- `bin/litestream` is byte-identical to the binary extracted from it; the binary's own hash is `bbd8b9ba…`.

**Capacity:**
- Durable scratch `/tmp` is on ext4 `/dev/vda` (virtio, write-back cache), with 26.6 GB available before
  verification. The `ENOSPC` that CP101 reported did not occur here.
- Nothing was deleted.

**Environmental failure, preserved separately:**
- The first plain run on 22.23.5 failed 72/73: `scripts/workorder-runtime-auth.test.mjs` hit `EADDRINUSE`
  (`verify/plain-22235-initial-eaddrinuse.txt`).
- That test picks a random port in 34000–42000 (line 10), inside the host's ephemeral range 32768–60999, so it can
  collide with a concurrently opened client socket. The test dates from 2026-11-26 and is unrelated to identity.
- CP100 saw the same failure once. This time nothing of mine was running alongside it.
- The repeat run passed 73/73.

## C. A4-SQL-01: case-binding order (`wi_case_review_before_final`). **Accepted.**

`evidence/c102/sql-acceptance.test.mjs` test SQL-01. Both runtimes produced identical results.

**Valid binding before finalisation:**
- Accepted as a raw positive control on an open review.
- The service binds `cS` at revision 2 at `openReview`.

**Refused with `identity case binding requires open review`.** Every path was refused in each of three states:
1. after finalisation only (no decision yet, which isolates "final" from "decided");
2. after a refused decision;
3. after an accounting-only supported decision.

The paths tried were: INSERT, INSERT OR REPLACE, REPLACE, INSERT OR IGNORE (RAISE(ABORT) is not suppressed),
UPSERT DO NOTHING, UPSERT DO UPDATE, and INSERT … SELECT.

**Tenant-qualified:**
- With `t/fin` and `t/acc` finalised, the service still binds open reviews with the same ids in tenant `other`.
- With `other/tw` finalised, an open `t/tw` can be bound.
- The finalised `other/tw` cannot be re-bound.

**Historical bindings preserved:** UPDATE, DELETE and REPLACE of an existing binding are refused (`identity history
immutable`).

**CP100 A4-11 reproduced on its original runtime** (`historical/cp100-a2a3a4-on-cp099-runtime-*.json`):
- The late binding and late intent were accepted.
- The service consumed the accounting-only decision (`accepted: revision 3`).

On CP101, the identical unchanged test records both late rows as refused, and the service step is not reached.

## D. A4-SQL-02: outcome-intent order (`wi_intent_before_decision`). **Accepted.**

Test SQL-02.

**Accepted:**
- A valid intent after finalisation and before any decision.
- An intent before finalisation is refused, but by the pre-existing foreign key to `wi_final`.

**Refused with `identity outcome intent requires undecided review`:** every insert after a decision on a case-bound
review that has a refused decision. The paths tried were INSERT, INSERT OR REPLACE, INSERT OR IGNORE, UPSERT
DO NOTHING, and an anchor-free shape. No row was written.

**Isolation:** the identical row on an undecided twin review, with the same binding, finalisation and anchor
evidence, is accepted. Only the decision order differs, so no foreign key or other guard masks the new trigger.

**Exact tenant and review association:**
- An undecided `other/kr` accepts an intent although `t/kr` is decided.
- A cross-tenant intent for a `t` review fails its foreign key.

**Immutable history:** UPDATE, DELETE and REPLACE of a service-written intent are refused, with or without the trusted
writer.

## E. A4-SQL-03: supported-peer agreement (strengthened `wi_intent_anchor`). **Accepted.**

Test SQL-03. Each scenario runs in a fresh fixture with a valid chosen anchor P1 (confirmed on X).

For continuity to X, correction to X, and reaffirmation of X:
- the same-fixture control, where only P1 is supported, is **accepted**;
- adding the offending supported peer is refused with **`identity candidate evidence mismatch`**.

| Offending supported peer | Result |
|---|---|
| Peer of another identity (P3, confirmed Y) | Refused for all three actions |
| Unlinked peer (Q, no relationship) | Refused for all three actions |
| Disputed peer (P2 disputed on X) | Refused for all three actions |
| Privacy-restricted peer (P2, restriction applied after recording) | Refused for all three actions |
| Peer whose former identity W was retired (P4 now on V) | Refused for all three actions |

**Retired target:**
- A confirmed head on a retired identity cannot exist: `wi_retire_scope` refuses retiring X while P1 confirms it.
- Reaffirming the retired W, with a supported peer on another identity, is refused.

**SQL positive controls, all accepted:**
- distinct with no peer, and with only the subject's self-support;
- continuity with agreeing peers (P1 and P2);
- reaffirmation with agreeing support, and with no peer;
- correction to an existing identity (anchor P2);
- correction to a new identity.

Distinct with a supported peer is refused.

**Actual-service positive lifecycle** (test SQL-03b), all accepted end to end with the audit chain, integrity and
foreign keys intact:
- continuity;
- reaffirmation with agreeing support, and with no peer;
- correction to existing;
- correction to new;
- distinct.

**CP100 A4-12 reproduced:**
- The raw final plus intent (P1 anchor with a P3 peer) is now refused at the intent, with the state unchanged.
- The service's own finalisation is refused (`not a usable target`).

The CP101 SQL clause also refuses privacy-restricted peers and a retired target. These are already service rules; the
accepted disposition semantics were not expanded.

## F. Actual-service refusal and unchanged-state evidence. **Accepted.**

Test F.
- The service legitimately creates an accounting-only supported decision `acc`.
- Each of these, attempted through the trusted writer, is refused by the new guards: a late binding; a late intent; an
  intent then a binding; a binding then an intent.
- A raw case outcome is refused (`outcome intent mismatch`).
- The **actual service** `transition` using `acc` is then refused (`exact supported review required`), and a replay
  with an outcome is refused.

A snapshot of 13 tables is **identical before and after**: `wi_review`, `wi_case_review`, `wi_final`, `wi_intent`,
`wi_decision`, `wi_case`, `wi_case_event`, `wi_link`, `wi_hold`, `wi_release`, `wi_case_outcome`, `wi_identity` and
`audit_logs`.
- S has no relationship.
- The audit chain verifies, and integrity and foreign keys pass.
- A legitimate case-bound decision then still completes the same case, so the refusals cause no collateral damage.

## G. Schema integrity. **Accepted.**

Test G.
- A fresh isolated install verifies exactly.
- The live definitions of `wi_case_review_before_final`, `wi_intent_before_decision` and `wi_intent_anchor` are
  byte-equal to the SQL source.
- For each of the three triggers, both **missing** and **altered** (WHEN clause replaced by `0`) cause schema
  verification and the service to fail closed (`identity schema drift`). Ordinary application writes continue.
- Installation is refused inside a transaction and without the isolated flag, leaving no partial schema.
- Integrity and foreign keys pass. A default-constructed service reports `disabled`.
- No production migration, startup installation, public route or activation switch exists (A).

## H. Focused regression results

All runs are on durable `/tmp` with the pinned historical trees.

| Selection | 22.22.0 | 22.23.5 | Kind |
|---|---|---|---|
| CP101 focused: identity tests + F7 identity successor + `c101/a4-sql-successor` | **18/18** | **18/18** | Correction verification (the four CP101 tests assert refusals) |
| CP100 A2–A4 on CP101 | **19/19** | **19/19** | Mixed. A4-11 and A4-12 are **characterisation only** (they record observations), so their passing proves nothing by itself |
| CP100 A2–A4 on the CP099 runtime (`historical/`) | 19/19 | 19/19 | Characterisation baseline: records the CP100 bypasses (accepted) |
| CP100 corrected-contract successor | **11/11** | **11/11** | Regression |
| CP100 A1 concurrency (OS processes) | **7/7** | **7/7** | Regression |
| Current C02/C03 selection | **27/27** | **27/27** | Regression |
| CP102 SQL acceptance (`sql-acceptance.test.mjs`) | **6/6** | **6/6** | Correction verification (asserted refusals with positive controls) |

**Characterisation versus correction.** Between the two runtimes, the CP100 observations differ only in:
- `A4.sql.lateBinding`: the late binding is now refused;
- `A4.sql.peerAgreement`: the disagreeing-peer intent is now refused;
- in `A4.sql`, `continuityWithDisagreeingSupportedPeer` (now refused) and `intentForAccountingOnlyReview` (now refused
  by the new order trigger rather than the foreign key).

The CP102 SQL acceptance test is the proof of correction; the characterisation passes are not counted as proof.

**CP101 successor assertions reviewed.** They are sound for late binding (including REPLACE and UPSERT), intent
order (isolated by a refused case-bound decision), peer contradiction, unlinked and disputed peers, and trigger drift.
They do not cover privacy-restricted or retired-identity peers, nor tenant over-blocking. CP102 adds those.

**Initial failures preserved** (`probes/dev-initial/`). The first CP102 run was 5/6: my privacy scenario restricted
before recording dispositions, and tenant-wide privacy then blocked review. The restriction now follows recording.
I also replaced a weak tenant probe that used a non-existent id with a same-id cross-tenant probe. Neither change
weakened an assertion.

## I. Full established verification

Run in the clean detached worktree at `dc72d66`, with `TMPDIR=/tmp` (`verify/`).

| Runtime | `verify-all.mjs` | `--manifest` |
|---|---|---|
| 22.22.0 | **73/73** | **74/74** |
| 22.23.5 | **73/73** (repeat; initial 72/73 environmental `EADDRINUSE`, see B) | **74/74** |

No preview test, contract test or manifest check was bypassed. `qa/reports/tenant-sweep.json` was restored and the
worktree is clean.

## J. Final bounded durable regression

The plan (`gate-plan.md`) was written before any timing run. It used the unchanged accepted adapter
(`evidence/c98/gate-adapter.mjs`, byte-identical to CP100's) against the CP101 service.

**Conditions:** 200 workers, 10 offered unrelated writes/s, WAL `synchronous=NORMAL` (experimental), the existing
50 ms busy timeout, durable `/tmp`, strictly sequential.

**Runs:** one main run per runtime, plus the 10/s material race per runtime. The eight-run programme was not repeated.

| Run | Node | Published | Identity p95 (ms) | Identity max (ms) | Added write p95 (ms) | Unrelated-writer failures | Stale refusals | Racer failures (attributable) | Verdict |
|---|---|---|---|---|---|---|---|---|---|
| main r1 | 22.22.0 | 200/200 | 9.71 | 21.29 | 8.48 | 0 | 0 | — | PASS |
| main r1 | 22.23.5 | 200/200 | 9.50 | 21.06 | 18.42 | 0 | 0 | — | PASS |
| race 10/s | 22.22.0 | 200/200 | 10.52 | **73.28** | 18.60 | 0 | 6 `roster_revision` | **2 (2)** | **FAIL** (`noAttributableRacerFailures`) |
| race 10/s | 22.23.5 | 200/200 | 10.53 | 22.27 | 18.48 | 0 | 2 `roster_revision` | 0 | PASS |

**Results across all 4 runs:**
- Every other criterion held: identity p95 at most 50 ms; added write p95 at most 25 ms; zero unrelated-writer
  failures; zero `unrelated_writer` invalidations.
- End-of-run verification passed with exit 0: count, digest, exact roster, contiguous sequence, current rule, foreign
  keys, integrity, exact schema.
- Samples were 200 captures, 200 baseline writes and 200 capture-phase writes.
- Stale refusal was exercised on both runtimes.
- As planned, the verdict is **3 of 4 PASS**, and the failure is preserved (`gate-evaluation-as-planned.json`).

**Failure analysis** (`gate/race10/22220.jsonl`):
- Two isolated spikes 409 ms apart: `closeRoster` 73.3 ms (72.4 ms of it inside the transaction's work) and `stage`
  70.5 ms. The usual figures are 5–10 ms and 3–5 ms.
- Each overlapped one racer `UPDATE workers SET status` that then failed with `database is locked` after the 50 ms
  busy timeout.
- The WAL salt was unchanged (no checkpoint), and no other call exceeded 22 ms.

**Pre-declared diagnostic** (`gate-plan-addendum.md`, written before any further run; `run-diagnostic.sh`,
`evaluate-diagnostic.py`, `gate-diagnostic.json`):
- 3 race runs per runtime on CP101, and the same on the **CP100-accepted runtime** (`d83fde9`, CP099 src),
  interleaved, with `--trace-gc`.

| Runtime | Runs | Calls > 50 ms | Attributable racer failures | Largest GC pause |
|---|---|---|---|---|
| CP101, 22.22.0 | 3 | 0 | 0 | 8.1 ms |
| CP101, 22.23.5 | 3 | 0 | 0 | 12.7 ms |
| CP100, 22.22.0 | 3 | 0 | 0 | 10.4 ms |
| CP100, 22.23.5 | 3 | **2 (100.2, 68.9 ms)** | **2** | 10.1 ms |

Under the pre-declared interpretation, this tail is **a property of the accepted engineered publisher on this host,
not a CP101 regression**:
- It reproduces on the accepted runtime.
- It does not recur on CP101.
- It is not garbage collection.
- The CP101 triggers fire only on `wi_case_review` and `wi_intent` inserts, which the publisher never performs.

It is an intermittent event, seen in 2 of the 16 CP102 race runs (4 planned and 12 diagnostic), in which a single identity transaction exceeds the 50 ms busy
timeout and an ordinary writer that arrives during it fails. CP098 and CP100 did not observe it in their 6 race runs,
and CP100's maximum hold was 33.3 ms.

**Comparison with CP100:**
- Identity p95 is 9.50–10.53 ms against 10.56–11.79 ms.
- Added write p95 is 8.48–18.60 ms against 18.43–18.74 ms.

## K. Consolidated engineering closure recommendation

| Item | Disposition |
|---|---|
| A4-SQL-01 case-binding order | **Accepted** |
| A4-SQL-02 outcome-intent order | **Accepted** |
| A4-SQL-03 supported-peer agreement | **Accepted** |
| Actual-service accounting-only refusal | **Accepted** (refused; 13 tables unchanged; audit chain verifies) |
| Full established verification | **Passed**: 73/73 and 74/74 on both runtimes (one environmental repeat) |
| Corrected bounded durable regression | **Not fully met under the pre-declared rule.** 3 of 4 runs pass. One race run fails the zero-attributable-failure criterion because of a pre-existing intermittent lock-hold tail, reproduced on the CP100-accepted runtime. Every integrity, latency-percentile and invalidation criterion passed in every run |

The evidence identifies **no material regression in CP101** and no further SQL correction. A1–A3 and A4 service
enforcement remain accepted, and A4-SQL is now accepted.

**Recommendation:** close the bounded, disabled-by-default private worker identity engineering assignment, **subject
to central acceptance of the recorded durable-gate deviation**. Record that deviation as a new explicit activation
blocker:
- **ACT-LT.** An identity transaction's lock hold can intermittently exceed the 50 ms busy timeout. It was observed
  at 68.9–100.2 ms in 2 of the 16 CP102 race runs, on both the CP100 and CP101 runtimes, causing an ordinary concurrent write to fail.
- Before any activation, it must be qualified and bounded under PRG08 (durability qualification) and O4 (real media
  and capacity). Possible approaches are reducing per-transaction work, or making the ordinary-writer retry and
  timeout policy explicit.
- This is an activation and operational-availability item, not an identity-integrity defect. It does not affect the
  disabled service.

If central treats the planned pass rule as binding for closure, the appropriate next step is a bounded tail
qualification of the **accepted publisher**, not a CP101 correction, because CP101 does not cause it.

Accepted limitations remain as recorded in CP100 B1–B6. The misleading omitted-intent message (CP100 B2) is unchanged.

## L. Remaining activation dependencies

Kept open:

| Item | Scope |
|---|---|
| D1 | Production authentication, absolute session age, privileges, trusted-writer boundary |
| D2 | Purchase tax and valuation |
| P1 | Privacy, account and organisation deletion, retention, staging cleanup |
| PRG08 | Recovery, independent custody, reconciliation, durability qualification, **now including ACT-LT** |
| O4 | Larger-workforce and real-media qualification |
| E19 | Legacy stock idempotency |
| V-10 | Human review quality, unmeasured |
| V-11 | Complete real-route writer coverage |

V3-1, V3-2, H-1, L-1 and the instrumented migration procedure are preserved. Representative claims remain unsupported
and fail closed.

The 200-worker boundary applies only to the bounded identity-review service. Ordinary workforce operations were
unaffected in every functional test; ACT-LT concerns concurrent writes only while an identity transaction runs.

There is no production capacity claim, no activation and no operational reliance.

## M. Exact changed-file inventory

No Codex-owned implementation file, historical test, or CP098–CP101 evidence file was modified.

**Added:**
- `docs/programme/CLAUDE-PRG05C-C03-CHECKPOINT-101-FINAL-SQL-ACCEPTANCE.md`, this report.
- `docs/programme/evidence/c102/`:
  - records: `preflight.txt`, `provenance.txt`, `probes.sha256`;
  - tests: `fixture-c102.mjs` (verbatim CP100 world builder) and `sql-acceptance.test.mjs`;
  - verification: `run-verify.sh` and `verify/`, including `plain-22235-initial-eaddrinuse.*`;
  - selection: `run-selection.sh`, `repro/`, `selection/`, `historical/`;
  - `probes/`, including `dev-initial/`;
  - gate: `gate-plan.md`, `gate-plan-addendum.md`, `run-gate.sh`, `run-diagnostic.sh`, `evaluate-gate.py`,
    `evaluate-diagnostic.py`, `gate-evaluation-as-planned.json`, `gate-evaluation.json`, `gate-diagnostic.json`, and
    `gate/` (`runs/`, `race10/`, `diagnostic/`).

**Modified:**
- `SHA256SUMS.txt`, through `npm run manifest:update`.
- `.claude/project-memory/PROGRESS.md`, through `npm run memory:task -- progress`.

**Not committed:** `node_modules` (symlink) and `bin/litestream` are git-ignored.
