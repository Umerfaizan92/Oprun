# CP102 pre-execution plan: final bounded durable regression

Written before any CP102 timing run.

- Service: CP101 runtime at publication `dc72d66` (src tree-identical to tested runtime `8194202`). The only runtime
  change since CP100 is `src/worker-identity-schema.sql` (three trigger clauses). Hashes in `probes.sha256`.
- Adapter: the unchanged accepted adapter `docs/programme/evidence/c98/gate-adapter.mjs` (the one CP100 ran), executed in
  place from the CP102 worktree so its imports resolve to the CP101 service. Publisher path only
  (`closeRoster`, `stage`, `publish`); every decision is made by the service and its SQL guards.
- Settings as CP100: WAL from `createDb`, existing `busy_timeout=50`, `synchronous=NORMAL` (experimental only),
  `wal_autocheckpoint=1000`; 200 workers; separate unrelated writer offering 10 writes/s; material `workers.status`
  change before each capture; >= 200 scheduled captures and >= 200 successful unrelated writes per phase; end-of-run
  verification of count, digest, exact roster, contiguous sequence, current rule, foreign keys, integrity, exact schema.
- Runs, strictly sequential on durable `/tmp` (ext4 `/dev/vda`), after full verification and the functional selection,
  nothing else running: one main run per runtime (`gate/runs/22220-r1`, `gate/runs/22235-r1`) and the previously
  effective material race at 10 updates/s per runtime (`gate/race10/`). The eight-run programme is not repeated; no
  tmpfs run; no 10,000-worker run.
- Criteria unchanged: identity-call p95 <= 50 ms; added ordinary-write p95 <= 25 ms; zero attributable failures; zero
  `unrelated_writer` invalidations; adapter exit 0 (all verification held); sample counts. Race: at least one stale
  refusal, all `roster_revision`, no attributable racer failure. Pass rule: all 4 runs meet all criteria; failures are
  preserved, not re-run away. Comparison: CP100 identity p95 10.56–11.79 ms, added write p95 18.43–18.74 ms.
- No timeout, threshold or durability setting change. Virtio write-back cache: power-loss durability unverified; no
  production capacity claim.
