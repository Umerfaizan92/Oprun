# CP096A pre-execution plan for the corrected 200-worker durable regression

This plan was written before any CP096A timing run.

## Mechanism

The run uses CP095A's `../c95a/publication.mjs`, unchanged. Its SHA-256 is `b913993f…5780f2`, which matches `c95a/probes.sha256`.

The disposable adapter `adapter.mjs` imports `install()`, `publish()`, `open()` and `digest()`, and adds only the following:

- an unrelated writer, a separate process using CP092A semantics, which updates a non-roster table `other`;
- a synthetic material roster change before each capture: a new immutable revision of all 200 rows, with the tenant clock advanced;
- a read of the clock, roster and sequence in one read transaction;
- staging of `capture` plus 200 `staged` rows in one `BEGIN IMMEDIATE` transaction;
- `publish()` called with the observed sequence;
- timing through a pass-through Proxy on `exec` that timestamps `BEGIN IMMEDIATE`, `COMMIT` and `ROLLBACK` and changes no SQL.

**Every publication is decided only by `publish()`.** No check is skipped or weakened.

**After the run, the adapter verifies:**

- every publication's sequence is contiguous;
- the served rows match the count, the capture digest and the exact historical roster;
- `current` equals the latest sequence;
- `integrity_check` returns `ok`.

**Settings:**

- `busy_timeout=50`, from the unchanged `open()`;
- WAL, from `install()`;
- `wal_autocheckpoint=1000`;
- `synchronous=NORMAL`;
- 3 attempts and a 4 ms back-off, as in CP093A;
- 10 offered unrelated writes/s, with captures spaced 100 ms apart.

## Runs (strictly sequential, nothing else running)

1. **Adapter validation (not gate evidence):** one run on 22.23.5, `/dev/shm`, 200:10:NORMAL. Output goes to `validation/`.
2. **Gate:** 200:10:NORMAL on `/tmp` (ext4, `/dev/vda`), 3 replicates per runtime, interleaved as 22.22.0 then 22.23.5. Output goes to `runs/`.

## Criteria (unchanged)

These are evaluated for each gate replicate:

1. **Lock hold.** Identity lock-hold p95 (stage and publish transactions) is no more than 50 ms. The synthetic roster-change transaction is reported separately and counted in failure attribution.
2. **Added write.** Capture-phase unrelated-write p95 minus baseline p95 is no more than 25 ms.
3. **Failures.** There are no unrelated-write failures that overlap identity or roster-change transactions.
4. **Invalidations.** There are no invalidations classified `unrelated_writer`, meaning a stale publication with the clock and sequence both unchanged.
5. **Verification.** Exit 0, which means the count, digest, exact-roster, sequence, current and integrity checks all held.
6. **Samples.** There are at least 200 scheduled captures, and at least 200 successful writes per phase.

Unresolved captures are reported, not forced.

**Pass rule:** all 6 replicates must pass all criteria. Otherwise the corrected-mechanism regression fails, and that failure is preserved.

## Limits

The ext4 device sits behind a virtio write-back cache, so host power-loss durability is unverified. These are not production-capacity figures, and no durability mode is selected.
