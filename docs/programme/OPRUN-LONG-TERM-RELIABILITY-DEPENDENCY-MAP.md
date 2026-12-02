# Oprun long-term reliability dependency map

Engineering dependencies are sequenced below. ENG-01 implements test infrastructure only.

| Capability | Existing foothold | Prerequisite and release evidence |
| --- | --- | --- |
| Confidential credentials and rotation | `integration-runtime.js`, `integration-security.js` and the PRG08 integration plan | D1 authenticated writer and operator roles → inventory and separate key ownership → audited rotation, revocation and rollback rehearsal. Keep provider and encryption keys out of evidence. |
| Platform versus subscriber credentials | `integration-transports.js`, `oauth-apps.js`, CP051 | Explicit ownership and selection policy → tenant/context binding → fail-closed proof for corrupt, missing and revoked own-app configuration. |
| OAuth lifecycle | `oauth-apps.js`, callback paths in `src/server.js`, CP052 | Pin app, scope and resource versions → tenant/actor callback and refresh tests → provider and revocation qualification. |
| API compatibility and deprecation | Integration adapter inventory and test contracts | Record supported API versions and capabilities → scheduled compatibility checks, expiry alerts and narrow fallback policy → deprecation and rollback proof. |
| Provider failure isolation | `integration-health.js`, `integration-webhooks.js`, `reliability/monitor.js` | Scoped credentials and quotas → per-provider timeouts, budgeted retries and degradation → synthetic outage and replay tests before sandbox evidence. |
| Durable queues and idempotency | `job-queue.js`, `automation/engine.js`, T-274 | Tenant/type/idempotency contract → safe runner concurrency and leases → crash, duplicate and scheduler separation evidence. Confirm T-048 before multiple workers. |
| Database integrity and migrations | C01/C02/C03 schema tests, `db.js`, audit chain | D1 ownership and exact schema contracts → instrumented migration rehearsal with rollback, version pin and constraint checks → restore and data preservation proof. |
| Independent backups and restore | `reliability/backup.js`, `scripts/restore-drill.mjs`, PRG08 | Independent bucket/credentials, encryption, custody and retention → versioned backup and tested restore → measured recovery, reconciliation and rollback exercise. P1 governs privacy and recovery restrictions. |
| Storage capacity and scaling | Persistent-disk config, `diagnostics.js`, O4 and ACT-LT | Storage budgets and performance isolation → growth/load and lock-duration evidence on representative media → reviewed scaling and maintenance limits. |
| Monitoring, alerts and incident response | `reliability/monitor.js`, health diagnostics, T-060 | Redacted signals with role-based runbooks → alert delivery and escalation evidence → assigned incident, containment and recovery exercises. |
| Dependencies and vulnerabilities | Lockfile, secret scan, security workflow | Reproducible Node and dependency inputs → audit, triage and reviewed upgrade/rollback → recorded exception owners and deadlines. |
| AI cost and usage | Agent policies, billing operations and entitlements | Tenant budgets, model/provider attribution and human approval → idempotent charging, caps, alerts and provider failover evidence → audited commercial reconciliation. |
| Staging and controlled release | Render staging/production blueprints and PRG08 | Frozen runtime and independent acceptance → isolated staging with sample accounts, test providers and no real data → explicit release hold points, rollback and recovery rehearsal. |

Critical path is trusted custody and writer authority, then migration and verified restore, then isolated provider/staging acceptance, then an independent release decision. D2, E19, O4, ACT-LT and applicable licensing and privacy gates qualify the relevant surfaces independently. Production rollback needs an executable pin and a verified database recovery/reconciliation plan for its exact schema. A code rollback alone cannot reverse committed provider effects.

[PRG08 release qualification](PRG08-PRODUCTION-READINESS-2026-11-28.md) · [Integration checks](PRG08-INTEGRATION-VERIFICATION-2026-11-28.md) · [P1](PRG08-ACCOUNT-DELETION-P1-2026-11-28.md) · [Scoped queue design](T274-SCOPED-KEY-DESIGN-2026-11-28.md)

## ENG-06 integration qualification

| Boundary | Remaining sequence |
| --- | --- |
| Integrated engineering | Focused synthetic verification and accepted SEC-02 evidence for ENG-05 → independent disposition of the CP108 successor and full dual-runtime qualification of ENG-06, plus hosted CI with at least 512 MiB durable scratch → separate release decision. |
| Isolated C03 registry | D1 platform operator and writer authority → PRG08 custody, restore and authoritative source controls → legal applicability and approved tenant adapters. P1, O4 and existing workforce activation gates remain open. |
| Isolated C04 foundation | Approved tax and accountant authority → programme D2 purchase tax and valuation, currency and ledger decisions → approved finance integration and recovery. |
| Integration security | Preserve ENG-05 operator review and owned transport boundaries. Qualify historical token migration, shared transport authority, provider account-version custody, callback configuration, refund and settlement reconciliation, notification recovery, multi-instance refresh and provider sandbox use before release. |
