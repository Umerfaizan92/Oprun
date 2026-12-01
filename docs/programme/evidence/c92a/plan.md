# CP092A pre-execution plan (written before any CP092A load run)

## Probes

- **Gate probe:** `../c91a/load.mjs`, unchanged. Its SHA-256 is `3ff8ea2f…604c6a`, which matches `c91a/probes.sha256`. Its busy timeout (50 ms), auto-checkpoint (1,000 pages), retry bound (3 attempts) and verification are not modified.
- **Instrumented probe:** `load-instrumented.mjs`. It is a copy of the gate probe whose only additions are timestamps, SQLite error fields, the per-attempt lock intervals and the WAL header salt read after each commit (see `load-instrumented.diff`). It is used only for offered and observed rates, checkpoint behaviour and failure attribution. It never decides the gate.

## Run order

All runs are strictly sequential, from a single launcher (`run-cells.sh` driven by `run-all.sh`), with no other benchmark workload running. A fresh `mktemp` directory is created under the stated root and removed by the probe. Each run has its own JSONL, stderr and exit receipt. A failed or nonzero run is retained and never overwritten.

| Group | Probe | Root | Cells |
| --- | --- | --- | --- |
| G: durable gate | gate | `/tmp` (ext4, `/dev/vda`) | `200:10:NORMAL` × 3 replicates per runtime, interleaved 22.22.0 then 22.23.5 |
| T: tmpfs control | gate | `/dev/shm` | `200:10:NORMAL` × 1 per runtime |
| I: rate and checkpoint trace | instrumented | `/tmp` | `200:10:NORMAL` × 1 per runtime |
| C: contention | instrumented | `/dev/shm`, then `/tmp` | `10000:10:FULL` and `10000:50:NORMAL` × 1 per runtime per root |

Runtimes: `/home/claude/node2222/node_modules/.bin/node` (22.22.0, SQLite 3.50.4) and `/opt/node22/bin/node` (22.23.5, SQLite 3.54.1).

## Gate criteria (unchanged from CP090A §H and CP091A §J)

These are evaluated for each group G replicate.

1. Identity lock-hold p95 is no more than 50 ms.
2. Capture-phase unrelated-write p95 minus baseline p95 is no more than 25 ms.
3. There are no unrelated-write failures.
4. The probe exits 0. Exit 0 means every committed version reread matches its count and digest, and `PRAGMA integrity_check` returns `ok`.
5. There are at least 200 scheduled captures and at least 200 successful writes in each phase.

Unresolved captures are reported, not forced.

**The gate passes only if every replicate on both runtimes meets every criterion.** Any failure is retained and reported, and no architecture acceptance follows from it.

## Limits

- The ext4 device sits behind a virtio write-back cache whose host durability cannot be verified. Its fsync latency is characterised in `medium-ext4.json`.
- Results are disposable evidence, not production capacity.
