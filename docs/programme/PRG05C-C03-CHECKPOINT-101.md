# CP101 · A4 SQL integrity correction

## A. Provenance and preservation

The correction branch starts at CP100 `d83fde9c2ed61601c340b26da5a9f12cb577a8d5`, after CP099 publication `94fc3ce388658e96fa349261ebed798aced491d2` and its tested runtime `bd36fd2de8ee2e8b0e1f99286e081fddbd2286e0`. The plan was published before implementation at `79497f9ccb8b125e4013d79459350bcffed7a7b4`. [Plan](evidence/c101/plan.md) · [CP100 review](CLAUDE-PRG05C-C03-CHECKPOINT-099-FINAL-ENGINEERING-ACCEPTANCE.md)

## B. Changed files

The sole runtime change is `src/worker-identity-schema.sql`. The separately named `docs/programme/evidence/c101/a4-sql-successor.test.mjs` copies the CP100 synthetic fixture helpers and adds four assertion tests specific to the correction. It changes the characterization from observations to explicit refusals, adds unaffected-state assertions, and uses the same supported writer and application service. Original CP100 probes, historical assertions, `src/worker-identity.js`, the installer and activation configuration are preserved. Other changes are the plan, report, verification receipts under `docs/programme/evidence/c101/`, programme memory and manifest. The commit diff from CP100 gives the exact file inventory.

## C. A4-SQL-01 · Binding order

The tenant-qualified `wi_case_review_before_final` guard refuses a case association when a matching final marker already exists. An open review can be bound normally. Raw trusted tests refuse late insertion after finalisation and after an accounting-only decision, including through REPLACE and UPSERT. A cross-tenant attempt with no matching parent is denied by the composite foreign key. Earlier immutable case bindings remain protected.

## D. A4-SQL-02 · Intent order

The tenant-qualified `wi_intent_before_decision` guard refuses a new intent after a corresponding decision. The positive SQL control finalises a case-bound review and writes an intent before decision creation. The negative control attempts an intent after an already bound but refused decision, isolating the order check from the case-binding guard. Cross-tenant association and intent update/delete are also refused.

## E. A4-SQL-03 · Supported-peer agreement

The existing `wi_intent_anchor` guard checks every supported peer other than the subject for continuity, correction to existing and reaffirmation. Each peer needs a current confirmed head for the exact target. A restricted peer or retired identity does not satisfy the predicate. A valid chosen anchor cannot hide an unlinked peer or one confirming another identity. The prior chosen-anchor and distinct-outcome predicates remain, as do the service's hold, authority and privacy checks.

The successor independently exercises SQL positive controls for agreeing continuity and correction, reaffirmation with agreeing support or no peer support, and distinct/correction-to-new with no peer match. It refuses two identities in the same supported set, an unanchored peer, a disputed peer, and invalid selected anchor evidence. A forged supported decision without an intent is refused and rolls back its attempted audit write. The unchanged CP100 tests supply the complete service lifecycle positive controls, including real correction and reaffirmation.

## F. Actual-service late-binding refusal

The preserved A4-11 path creates a legitimate accounting-only decision, then tries to add the exact late rows that previously conferred lifecycle authority. Both SQL writes are refused. The actual service is invoked afterwards and refuses the lifecycle operation with the original decision. The successor verifies equality of decision, finalisation, intent, case, relationship, outcome and audit rows before and after refusal. The audit chain still verifies. A4-12 likewise fails before the mismatched intent can support a decision.

## G. Schema verification

The expected DDL is read directly from the SQL source by the unchanged installer. Fresh isolated installation validates the trigger definitions. Dropping each of the three directly affected trigger definitions separately makes exact verification and identity operations fail closed. The default-disabled service remains unavailable. Transaction rollback, SQLite integrity and foreign-key checks passed in the focused suite. No production migration or automatic installation was added.

## H. Regression results

| Selection | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| Existing private identity, unchanged identity F7 and new successor | 18/18, exit 0 | 18/18, exit 0 |
| CP100 A2–A4, unchanged | 19/19, exit 0 | 19/19, exit 0 |
| CP100 corrected-contract independent successor, unchanged | 11/11, exit 0 | 11/11, exit 0 |
| CP100 baseline A4-10 to A4-12 reproductions | 3/3, exit 0 | 3/3, exit 0 |
| Current pinned C02/C03 selection | 27/27, exit 0 | 27/27, exit 0 |
| Established plain and manifest-inclusive runners | Both exit 1 at scratch creation | Both exit 1 at scratch creation |

Both full commands, `node scripts/verify-all.mjs` and its `--manifest` form, stopped before checking the required 73/73 and 74/74 gates. The standalone checksum and secret checks passed. Receipts retain original exit status and output with trailing whitespace normalised. [Receipts](evidence/c101/verification/)

The initial SQL fixture used a foreign-tenant intent with an invalid anchor, so the anchor guard fired before the expected FK. The rerun uses an anchor-free shape to isolate the foreign key. The initial independent successor run used the wrong scratch variable and attempted to use full `/tmp`. It is preserved together with the passing run using `C100_ROOT=/dev/shm`. Neither correction changed the accepted runtime or the independent probe.

The original CP100 observation tests remain unchanged. The baseline rerun of A4-10 through A4-12 records the previously accepted late-binding and peer-agreement bypasses. The same tests on the corrected runtime record both refusals. The separately named CP101 successor supplies the new assertions, including the actual-service refusal and unchanged-state checks, while preserving the original observations on their pin.

Verification uses Node 22.22.0 and 22.23.5 via the exact binaries under `/tmp/oprun-node22220/node_modules/node/bin/node` and `/tmp/oprun-node22/node_modules/node/bin/node`. Focused `node --test` selections were the existing identity tests, unchanged F7 identity successor and CP101 successor, then the unchanged CP100 A2–A4 and corrected-contract suites separately. The current selection used the C02 v4 and v6 migration v7 successors, operational invoice v7 successor, C02 v7 independent and C03 Slice A, with pinned historical paths and the existing Litestream executable. CP100's checksum clarification remains applicable: the pinned hash is for the archive, and the extracted binary has its own hash.

## I. Bounded durable regression

The corrected runtime's durable regression is **unmeasured**. Preflight and both full runner attempts identified zero available bytes and `ENOSPC` on the required `/tmp` filesystem. No tmpfs timing was substituted. CP100's comparison values remain 10.56–11.79 ms identity-call p95 and 18.43–18.74 ms added ordinary-write p95 within its measured scope. Independent acceptance must rerun one sequential durable main run per runtime at 200 workers, 10 offered unrelated writes/s, WAL NORMAL and 50 ms busy timeout, including the material roster race and complete integrity checks. Thresholds and sample counts are retained.

## J. Remaining dependencies

A1–A3 and A4 service-level acceptance remain as recorded by CP100. D1, D2, P1, PRG08, O4, E19, V-10 and V-11 remain open. V3-1, V3-2, H-1, L-1 and the instrumented migration procedure remain on the programme register. Representative claims continue to fail closed. The private service stays disabled by default.

## K. Tested and published commits

Tested runtime `8194202167174eeed49a52274353af42a0cab622`. The publication adds this report and verification evidence to that runtime. The remote branch head is verified separately. [Verification evidence](evidence/c101/)
