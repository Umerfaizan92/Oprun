# CP102 gate addendum: race10/22220 failure, pre-declared diagnostic

Written after the four planned runs and before any further timing run. The four planned runs and
`gate-evaluation-as-planned.json` are preserved unchanged and remain the gate verdict.

## What happened

Planned result: 3 of 4 runs PASS. `gate/race10/22220` FAILED one criterion, `noAttributableRacerFailures`:
the material-change racer (an ordinary application `UPDATE workers SET status=...` on its own connection with the
existing 50 ms busy timeout) received `database is locked` twice. Each failure overlaps one identity call whose lock hold
exceeded the busy timeout: `closeRoster` 73.3 ms (work 72.4 ms) and, 409 ms later, `stage` 70.5 ms (work 63.3 ms).
Every other call in that run and in the other three runs held <= 22.3 ms; the WAL salt did not change around either
spike (no checkpoint). All other criteria passed in all four runs (lock p95 9.50–10.53 ms, added write p95
8.48–18.60 ms, zero unrelated-writer failures, zero unrelated invalidations, full verification exit 0, stale refusal
exercised, roster_revision only).

## Diagnostic (does not replace or re-run away the failure)

Question: is the >50 ms tail reproducible, and is it specific to the CP101 SQL change (whose triggers are not on the
publisher path) or present equally on the CP100-accepted runtime?

- D1: CP101 runtime (`/home/claude/c102`, dc72d66), unchanged adapter, `RACE 100`, 3 sequential runs per runtime,
  identity process started with `--trace-gc` (stdout GC lines are separated from the JSON result line before evaluation).
- D2: CP100-accepted runtime (`/home/claude/c100`, d83fde9, src = CP099 runtime), identical cell, 3 sequential runs per
  runtime, `--trace-gc`.
- Output: `gate/diagnostic/{cp101,cp100}/{22220,22235}-dN.*`; evaluation `evaluate-diagnostic.py` (CP098 criteria
  logic, reads the JSON line). Report: per run max hold, number of calls > 50 ms, racer failures, attributable
  failures, and GC pauses >= 40 ms.
- Interpretation fixed in advance: if >50 ms holds/racer failures occur on both runtimes at comparable rates, the tail is
  a property of the accepted engineered publisher on this host (not a CP101 regression) and is recorded as a limitation
  against activation (busy-timeout headroom), not as an A4-SQL failure. If they occur only on CP101, it is treated as a
  CP101 regression. If none recur, the planned failure stands as an unreproduced intermittent event.
