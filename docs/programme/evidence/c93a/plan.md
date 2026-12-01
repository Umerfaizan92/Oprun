# CP093A pre-execution plan

Base f99be1026424de53e1bcb8a73a0bde918c5ac039. Follow CP092A I–J. Disposable fixtures only. Run sequential 10,000-worker cells on Node 22.22.0 and 22.23.5, WAL NORMAL and FULL at 10 and 50 writes/s, where storage permits. Compare unchanged traced baseline with roster-scoped revision and chunk staging. Use the same 50 ms busy timeout and at most three attempts. Require 200 scheduled captures and 200 successful writes per phase. Report zero attributable failures, added p95 ≤25 ms, hold p95 ≤50 ms, zero unrelated fence invalidations, and complete count/digest verification separately.

WI-01–03 planned negatives: ended requester/adjudicator/issuer period, inactive accounts, expiry and overdue review at exact boundaries, appointment update/delete/replace, requester and authority-period substitutions, self-adjudication. Verify preserved decisions and positive control.

WI-04 planned negatives: missing or stale predecessor, duplicate, wrong case, reaffirmation on a different identity, correction to the same identity or invalid anchor, held or referenced supersession. Derive state from stored rows.

Next exercise overlapping holds and dispositions, B2 equality, suppression and interrupted recovery, then equivalent retention and mutation coverage as capacity permits. No V category closes. D1, D2, P1, O4 and E19 remain open.
