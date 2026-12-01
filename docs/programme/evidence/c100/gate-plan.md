# CP100 pre-execution plan: corrected engineered-service durable gate

Written before any CP100 timing run. It repeats the CP098 measurement method on the CP099 runtime.

## Service and adapter

- Service under test: CP099 `src/worker-identity-schema.sql`, `src/worker-identity-schema.js`, `src/worker-identity.js`
  at publication `94fc3ce` (src tree-equal to tested runtime `bd36fd2`). Hashes are recorded in `probes.sha256`.
- Adapter: the **unchanged** CP098 adapter `docs/programme/evidence/c98/gate-adapter.mjs`, executed in place from the
  CP100 worktree, so its `../../../../src` imports resolve to the CP099 runtime. It uses only
  `openWorkerIdentityScratch`, `createWorkerIdentityService`, `closeRoster`, `stage` and `publish`; every publication is
  decided by the service and its SQLite guards (now including the CP099 A2 roster guards). The A4 intent changes are
  not on the publisher path. No adapter, service, timeout or threshold change.
- Connection settings exactly as CP098: WAL from `createDb`, existing `busy_timeout=50`, `synchronous=NORMAL`
  (experimental, not a production selection), `wal_autocheckpoint=1000`.
- Workload exactly as CP098: 200 workers; separate unrelated-writer process offering 10 writes/s to
  `organisations.timezone`; a material `workers.status` change before each capture; at least 200 scheduled captures
  and 200 successful unrelated writes per phase; end-of-run verification of count, digest, exact roster, contiguous
  sequence, current rule, `foreign_key_check`, `integrity_check` and exact schema and instrumentation.
- Lock-hold measure: whole service-call duration (conservative), as CP098.

## Runs (strictly sequential, after full verification has finished, nothing else running)

Durable scratch only: `/tmp` on ext4 `/dev/vda`. No tmpfs run is made or substituted.

1. Main: 3 sequential isolated runs per runtime, interleaved 22.22.0 then 22.23.5 (r1..r3). Output `gate/runs/`.
2. Race: the previously effective CP098 supplementary race, racer at 10 material `workers.status` updates/s
   (adapter argument `RACE 100`), one run per runtime. Output `gate/race10/`. The CP098 2/s race (not exercised in
   CP098) is not repeated.

## Criteria (unchanged from CP098)

Per run: identity lock-hold p95 <= 50 ms; capture-phase minus baseline unrelated-write p95 <= 25 ms; zero unrelated-write
failures overlapping an identity call or material change; zero `unrelated_writer` invalidations; adapter exit 0
(all verification held); samples >= 200 captures and >= 200 writes per phase.
Race runs additionally: at least one stale refusal (else "not exercised"), every stale refusal `roster_revision`, no
attributable racer failure, no stale capture current.

Pass rule: all 8 runs meet all criteria. Any failure is preserved, not re-run away. Results are compared with CP098
(identity-call p95 7.36–8.44 ms; added ordinary-write p95 −0.03–18.57 ms, main runs 8.42–18.57 ms).

## Limits

Virtio write-back cache: power-loss durability unverified. Not production capacity. No durability mode selected.
No larger-workforce run.
