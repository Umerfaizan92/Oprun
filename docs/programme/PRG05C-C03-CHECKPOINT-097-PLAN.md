# CP097 engineering plan

Base is independent CP096A 554bdace46a17fe9456430d84730280c58b769a6. Application preservation baseline is 8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3.

Proposed changes are src/worker-identity-schema.sql, src/worker-identity-schema.js, src/worker-identity.js, qa/programme/worker-identity.test.mjs, docs/programme/PRG05C-C03-CHECKPOINT-097-PLAN.md, docs/programme/PRG05C-C03-CHECKPOINT-097.md, docs/programme/evidence/c97/writers.md, .claude/project-memory/PROGRESS.md and SHA256SUMS.txt. The installer is additive, explicit and isolated-test-only. Existing C02/C03 installers, fences and routes remain untouched.

| Layer | Guarantees |
| --- | --- |
| Trusted service | Server context and clock, authority and privacy checks, full-roster bound, capture verification under write lock, case and component predicates and audit attribution. |
| SQLite | Tenant-qualified keys, monotonic revisions, closure, immutable history and finalisation, exact typed associations and structural guards. |
| Deployment | D1 raw-access exclusion and authenticated production caller integration remain open. |

Implement schema/fence and roster publication first, then authority, candidate accounting, lifecycle and overlap. Writer inventory starts from CP096A G. Cover material worker/relationship writes, account and membership authority, privacy/deletion, compliance/evidence, tenant status, non-material setup and synthetic preview. Include TEMP and all clock-writing triggers. Ordinary writes continue with identity review unavailable on uncertain coverage.

Test explicit installation and rollback, exact-schema drift, disabled availability, publication P1–P6 and PB1–PB3, 200/201, actor and tenant isolation, typed decisions, authority loss, review immutability, lifecycle and component transitions. Use exact Node 22.22.0 and 22.23.5, accepted C02/C03 and established verification where available. Run the actual-service durable gate only where durable scratch capacity is sufficient. Retain failures and report incomplete coverage explicitly. D1, D2, P1, PRG08, O4, E19, V-10, B2, V3-1, V3-2, H-1 and L-1 remain recorded dependencies or deferred work as applicable.
