# CP098 gate addendum: race not exercised

This addendum was written after the race runs and before the supplementary runs.

## What happened

The two plan race runs (`gate/race/`) met criteria 1–6. However, they produced **no stale refusal**:

- the racer issued 39 material `workers.status` updates at 2/s;
- none landed in the roughly 20 ms window between `closeRoster()` and `publish()`.

The plan's race criterion ("every stale refusal is `roster_revision`") is therefore only vacuously met, so the stale-refusal race is recorded as **not exercised** by those runs. The runs are kept unchanged.

## Supplementary race

| Setting | Value |
| --- | --- |
| Rate | 10 material updates/s instead of 2/s |
| Cell | Otherwise the identical cell, with the same unrelated writer at 10/s and the same adapter logic |
| Runs | One run per runtime, on `/tmp` (ext4), sequential |
| Output | `gate/race10/` |

The only adapter change is the racer interval, set by a new optional argument whose default stays 500 ms. The plan runs are unaffected.

## Criteria for these runs

These are criteria 1–6, plus:

1. **Stale refusals occur.** At least one refusal must happen, otherwise the run reports "not exercised".
2. **Classification.** Every stale refusal is `roster_revision`.
3. **Current rule.** No stale capture becomes current, as already checked by the end-of-run current rule.

Unresolved captures, meaning three stale attempts in a row, are reported and not forced. Racer write failures are reported. A racer failure that overlaps an identity call counts as identity-attributable.
