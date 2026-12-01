# CP094A pre-execution plan (written before any CP094A timing run)

## Probe

The probe is `../c93a/load.mjs`, unchanged. Its SHA-256 is `711311b2…66cb59fa`, which matches `c93a/probes.sha256`.

The run uses `C93_VARIANT=staged` with the CP093A values unchanged:

- 500-row chunks and a 4 ms yield;
- `busy_timeout=50`, `wal_autocheckpoint=1000` and 3 attempts.

## Cells

The run covers 8 cells, all 10,000 workers on WAL, in this fixed order:

1. 22.22.0: 10 writes/s NORMAL, 10/s FULL, 50/s NORMAL, 50/s FULL.
2. 22.23.5: the same four.

All cells run on `/tmp` (ext4, `/dev/vda`), strictly sequentially from `run-durable.sh`. No functional, storage or other benchmark workload runs until `runs/done` exists. Each cell has its own JSONL, stderr and exit file, and nothing is overwritten.

## Criteria (unchanged)

These are evaluated for each cell:

1. **Failures.** There are no identity-attributable unrelated-write failures. Every failure is reported. Any failure that overlaps recorded identity work (a lock or the mutation interval) counts as attributable.
2. **Added write.** Capture-phase unrelated-write p95 minus baseline p95 is no more than 25 ms.
3. **Lock hold.** Identity lock-hold p95 is no more than 50 ms, over all staging and publish transactions.
4. **Invalidations.** There are no invalidations with reason `unrelated_writer`. In the staged variant the fence reason is always `roster_revision`, and those are counted and reported separately.
5. **Verification.** The probe exits 0, which means every published version was reread with matching count and digest, and `integrity_check` returned `ok`.
6. **Samples.** There are at least 200 scheduled captures, and at least 200 successful writes in each phase.

Unresolved captures are reported, not forced.

**Overall pass rule:** all 8 cells must meet all criteria. Otherwise the 10,000-worker durable boundary is **not** accepted, and the CP092A 200-worker boundary remains the applicable one.

## Limits

The ext4 device sits behind a virtio write-back cache, so host power-loss durability is unverifiable. `medium-ext4.json` shows `fdatasync` p50 at 0.18 ms. These are disposable measurements, not production capacity.
