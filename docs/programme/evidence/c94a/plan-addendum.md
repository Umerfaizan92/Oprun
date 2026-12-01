# CP094A diagnostic addendum

This addendum was written after the gate result and before the diagnostic runs.

## The gate result

The pre-declared gate **failed**. In the cell `22220-50-FULL-staged`:

- there were 45 identity-attributable write failures;
- added write p95 was 33.4 ms.

That verdict is final, and nothing below can change it.

## Diagnostic runs

The purpose is to show whether the failure follows the runtime or the medium's fsync latency.

- **Probe:** the same unchanged probe and settings.
- **Cells:** `10000:50:FULL` staged, 3 replicates per runtime, interleaved as 22.22.0 then 22.23.5. Runs are strictly sequential.
- **Medium checks:** a `medium.mjs` fsync characterisation runs before every replicate.
- **Output:** results go to `diag/` and are reported separately, as diagnostics only. They are not gate evidence and do not replace the failed cell.
