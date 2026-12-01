# CP098 pre-execution plan: actual engineered-service durable regression

This plan was written before any CP098 gate run.

## Service under test

The CP097 runtime is unchanged: `src/worker-identity-schema.sql`, `src/worker-identity-schema.js` and `src/worker-identity.js` at `94a4ed3`, which is tree-equal in `src/` to `bc4a675`. `probes.sha256` records the hashes of these files and of the adapter.

**Adapter.** The adapter is `gate-adapter.mjs` and uses only the exported API:

- `openWorkerIdentityScratch(ROOT, {isolatedTest:true})`;
- `createWorkerIdentityService(db, {enabled:true, authenticatedContext, readiness})`;
- `closeRoster()`, `stage()` and `publish()`.

**What decides publication.** The service and its SQLite guards decide every publication: the closed-roster count and digest, staged membership, exact live roster, revision, predecessor sequence, the order and immutability triggers, and the exact-schema and instrumentation check inside each transaction. The adapter neither skips nor weakens any check.

**Adapter additions:**

- `synchronous=NORMAL` and `wal_autocheckpoint=1000` on the service connection. WAL and `busy_timeout=50` come unchanged from `createDb` and `openWorkerIdentityScratch`.
- **An unrelated writer** in a separate OS process, with CP092A semantics: 10 writes/s, and 200 successful writes in each of the baseline and capture phases. It updates `organisations.timezone` for the tenant, a column the identity tracking trigger must ignore.
- **A material roster change** before each capture: an ordinary `UPDATE workers SET status=...`, which the tracking trigger must count.
- **Timing.** The identity lock-hold measure is the whole service-call duration, a conservative upper bound.
- **End-of-run verification:**
  - a contiguous sequence;
  - for each publication: staged count equal to 200, staged digest equal to the closed digest, and the closed roster equal to the staged set;
  - the current rule;
  - `foreign_key_check`, `integrity_check` and the exact identity schema and instrumentation.

## Runs (strictly sequential, nothing else running)

1. **Adapter validation (not gate evidence):** 22.23.5 on `/dev/shm`, 200 workers, 10 writes/s. Output goes to `gate/validation/`.
2. **Gate:** 200 workers, 10 writes/s, WAL `NORMAL`, on `/tmp` (ext4, `/dev/vda`). There are 3 replicates per runtime, interleaved as 22.22.0 then 22.23.5. Output goes to `gate/runs/`.
3. **Material race (gate):** the same cell plus a separate racer process issuing material `workers.status` updates at 2/s during the capture phase. One run per runtime, output to `gate/race/`.

## Criteria (unchanged)

These are evaluated for every gate and race run:

1. **Lock hold.** Identity lock-hold p95 is no more than 50 ms, over every `closeRoster`, `stage` and `publish` call.
2. **Added write.** Capture-phase unrelated-write p95 minus baseline p95 is no more than 25 ms.
3. **Failures.** There are no unrelated-write failures that overlap an identity call or a material change.
4. **Invalidations.** There are no invalidations classified `unrelated_writer`, meaning a stale refusal with the clock and sequence both unchanged.
5. **Verification.** The adapter exits 0, so every verification above held.
6. **Samples.** There are at least 200 scheduled captures, and at least 200 successful writes per phase.

**Race runs** must also show that every stale refusal is classified `roster_revision`, and that no stale publication becomes current. Unresolved captures are reported, not forced.

**Pass rule:** all 8 gate and race runs must meet all criteria. Otherwise the engineered-service durable regression fails, and the failure is preserved.

## Limits

The ext4 device sits behind a virtio write-back cache, so power-loss durability is unverified. These are not production-capacity figures, and no production durability mode is selected. The 10,000-worker programme is not repeated.
