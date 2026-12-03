# INF-01 infrastructure, storage, recovery and scalability

## Handover

Baseline and verified INT-04 remote ref `e078472bdcb6c3ce446c364e3010458e0c9101f4`. The isolated branch `codex/inf01-infrastructure-reliability-20261203` was recovered clean at that commit. No conflicting reservation was found in the branch and coordination records inspected. Tested executable `75d233f16447cc26ee3d8f979461f3390e8f5475`. This report and its receipts are published in the documentation-only commit containing this file.

Release qualification remains open. The package changes only the existing operations-authorised backup report. Absent bucket information or disk mode now yields an unknown separation result. Shared S3 bucket names yield false and different names yield true. This compares configuration labels only. Storage warnings, tenant permissions and provider behaviour are unchanged.

## Current inventory

| Area | Evidence and what it establishes | Unavailable or unverified |
| --- | --- | --- |
| Render | Read-only workspace inventory returned two non-suspended web services named Oprun and Oprun AI in Singapore. Each reports one 0.5 CPU / 512 MB instance, 10 GB at /var/data and main as its branch. Oprun AI reports automatic deployment and a health check. Oprun reports automatic deployment off and no explicit health check in that response. Four additional free services were suspended. The repository blueprint declares persistent disk and /healthz. | Running build provenance, load, disk usage, alerts, actual DB and service-role mapping. A configured service is not an uptime observation. Confirm service identity and configuration drift before any operational action. |
| Database | src/db.js selects DATABASE_PATH, then the persistent mount when available, and configures SQLite WAL and a 5-second busy timeout. Existing transaction and idempotency paths must survive migration. WAL readers can coexist, but writer transactions serialize. | Peak writer waits, WAL growth, checkpoint stalls, disk headroom and tenant-size distribution. |
| Jobs | src/job-queue.js, package scripts and the deployment blueprint supply queue and process entry points. The inspected Render list showed web services. | Separate worker or cron deployment, queue age, lease recovery, scheduler ownership and delivery success. Scheduled features in source do not establish successful execution. |
| Files | docs/infrastructure/STORAGE.md and src/object-storage.js support disk and private S3, tenant-scoped object keys, separate credentials and short-lived signed links. Application storage also covers uploads and media references. | Bucket existence, storage mode in live processes, bytes by tenant, media retention and whether all asset classes are recoverable. |
| Backups | src/reliability/backup.js records snapshots, configuration backups and restore checks. Litestream has a file-replica drill. infra/aws contains proposed IAM and lifecycle policies. | Recent offsite object, replica lag, applied lifecycle and encryption, independent account/key custody, upload coverage and measured live recovery. |
| Ownership | DATABASE_PATH and UPLOAD_DIR are platform deployment settings. Backup routing uses BACKUP_S3_BUCKET and BACKUP_S3_* with legacy AWS aliases under src/backup-env.js. Primary storage has its own OBJECT_STORAGE_* credentials. Provider credentials belong to the platform or the authorised subscriber according to the existing integration policy. | Active key ages, binding, rotation proof, effective policy and revocation or failover drills. No values collected. |

## Database and storage scaling

SQLite remains a candidate for a controlled single-writer pilot after recovery and workload qualification. Increasing read traffic does not establish write headroom. Track p95 and p99 write latency, busy errors, WAL growth/checkpoint time, queue age, RSS and disk reserve during realistic quote acceptance, stock updates, concurrent calls to internal APIs and Finance writes. Stage beyond a single writer when sustained load violates the approved latency or availability objectives, when maintenance windows become impractical, or when independent database availability is required.

Evaluate Render Postgres for managed operations near the web service and AWS RDS for independent account custody and configurable availability architecture. Confirm actual region, plan, PITR retention, failover, maintenance, network and transfer charges before choosing. Neither is a drop-in replacement for better-sqlite3. Use a typed persistence boundary, migration rehearsals on synthetic datasets, engine-specific transaction tests, exact-cent and quantity reconciliation, foreign-key and tenant ownership checks, audit-chain verification and repeatable recorded cutover/rollback. Retain an immutable source snapshot and reconcile changes before promoting either system. No production migration was undertaken.

Keep binary data outside the relational database over time. AWS S3 fits the existing adapter and can support private tenant prefixes, lifecycle tiers and scoped custody. Compare compatible object storage with signing, checksum, encryption, retention, audit and restore tests before substituting it. Separate primary and backup accounts or equivalent independent custody. Reconcile metadata, object keys, object checksums, retention obligations and deletion records during any copy. Keep the local disk for bounded staging where needed. Review compute used by encoding, download and verification before splitting into dedicated workers.

The Owner reports an existing 5 TB Google One subscription. Treat that as personal Drive capacity shared with eligible consumer storage uses. It does not provide database hosting, SQLite-safe mounted blocks for concurrent writes, S3-compatible replication, application tenant controls or proven independent backup custody. An owner-controlled Drive archive could hold individually approved encrypted offline exports only after a privacy and custody review, independent key escrow and successful retrieval drill. Confirm access recovery, contractual terms, retention, upload/download limits and data location. Use purpose-built storage for production primary data and the authoritative backup chain.

## Backup and disaster recovery gaps

| Gate | Evidence and next proof |
| --- | --- |
| Freshness | Query offsite backup object metadata and replica lag with a separately authorised read-only role. Correlate last successful snapshot, age and failed attempts with alert records. Current freshness is unknown. |
| Custody and key recovery | Verify separate account and roles, deny unauthorised deletion, recover keys through independent custody, verify encryption on sampled objects and document emergency access. |
| Files and generated media | An upload-prefix setting alone cannot prove coverage. Inventory each object class, private disk and media pipeline, then reconcile references with a versioned manifest of restored objects and checksums. |
| Retention and corruption | Compare applied lifecycle/versioning, deletion holds and privacy constraints with approved policy. Drill missing objects, corrupt bytes, audit breaks and mismatched counts. |
| Restore integrity | Local Litestream restore exercised by the focused test covers integrity, audit chain and matching counts. It does not establish real backup lag, access, survival after account loss, or that production tenant and finance invariants survive. Use a quarantined authorised restore to check tenant/refusal paths, ledger sums, exact cents, invoice and payment linkage, stock, privacy and asset references. |
| RPO/RTO | Candidate targets for Owner discussion are 15 minutes / 4 hours for transactional data and 24 hours / 24 hours for recoverable media. Measure last committed event versus recovered event and wall time to read-only verification and safe writer promotion separately. Never publish a target as achieved before a timed drill. |

## Oprun Central monitoring

Keep /api/operator/system, /api/operator/jobs, operations-authorised platform backups and existing alerts. The scoped correction above changes one reported signal with no changes to warnings or authorisation.

- Database and disk need measured write latency, busy counts, WAL and filesystem consumption alongside connectivity and successful integrity checks. Add headroom alerts only after baseline sampling.
- Backups need separate configuration, successful copy, freshness, integrity and independent restore indicators.
- Queue reporting needs oldest pending work, failure, lease age and safe recovery counts. Report uncertain external execution separately from safe internal retries.
- CPU and memory need host telemetry, peak RSS, restart counts and correlated queue/database saturation.
- Provider configuration indicators need authorisation-aware health evidence, sample age and expiry or rotation state without displaying secrets.
- Incident visibility needs severity, age, escalation, owner and resolution receipt. Current inventory cannot verify open incident status.
- Subscriber resource consumption and expense require scoped counts and provider invoice reconciliation. AI request counts alone cannot identify unit economics. Keep spend out of subscriber-facing and unauthorised operator screens.

## Reproducible qualification

Recovered durable /tmp and /workspace share the overlay. Recorded available space was 9,273,344 bytes against the 536,870,912-byte full preflight. Shared memory was used only for focused synthetic fixtures. No full profile was started.

Existing GitHub workflow CI uses Ubuntu, primary Node 22.22.0, npm cache, pinned Chromium installer, security and AI profiles, full and browser checks and 14-day receipts. Its triggers target main and pull requests to main. No push workflow receipts were found for INT-04 in the read-only query. Private repository included minutes, artifact storage and remaining allowance were unavailable. Verify actual plan/allowance and approval before queueing a hosted run. Avoid opening a PR merely to run jobs. Prefer an existing approved durable Linux host or included hosted qualification on an isolated ref after authorised CI trigger reconciliation. Use a fresh isolated checkout and at least 2 GiB free durable /tmp after tool setup for practical headroom, while retaining the existing 512 MiB minimum. Never clean other users' data for space.

On each of 22.22.0 and 22.23.5 use a clean checkout of the same candidate SHA. Run `INSTALL_LITESTREAM=1 npm ci`, `npm exec -- playwright install chromium` and record a real Chromium launch. Require lockfile Playwright 1.62.1 and Chromium 151.0.7922.34 revision 1234. With unique absolute OPRUN_RECEIPT per profile outside the checkout, run `node scripts/engineering-check.mjs PROFILE` for harness, security, production-ai, full, manifest and browser, then the remaining mandatory recovered-interface and integration checks from .github/workflows/ci.yml. Retain stdout, exit codes, browser identity, SHA, disk receipt, applicable failure logs and safe screenshots off the runner before expiry. Record any skip and its reason. No hosted or dual-runtime full qualification was claimed.

## Capacity and cost planning

Use the accompanying CSV. Model assumptions per tenant are five staff accounts, three DAU, 0.3 peak concurrent active sessions, 300 API requests per day with a 10% write share, 50 MB relational data, 1 GB retained objects, 200 AI requests, 100 billable communication units and two rendered media jobs per month. Units are planning inputs. Actual volumes, retention, token size, recording minutes, SMS segments, egress, job burstiness and peak concentration require metering. At 1,000 tenants the illustrative database alone is 50 GB before overhead, beyond the observed 10 GB disk. This is a sizing signal, not a write-throughput limit.

Monthly cost example in USD uses hypothetical infrastructure tier allowances, $0.03 per GB-month primary, one backup copy of equivalent size at $0.03 per GB-month including DB, $0.02 per AI request, $0.025 per communication unit and $0.75 per render. It omits egress, API calls, WAL and versions beyond one copy, taxes, support, licensing, payment fees and staff. These are editable scenario inputs, not vendor rates or subscription pricing. Replace with measured provider units and bills before commercial decisions. Price storage and egress by region and add peak, failover, media and retention allowances. Require tenant limits, bounded queue retries, idempotency, approval and reconciliation before increasing provider volume.

## Priorities and Owner decisions

1. Confirm hosted CI allowance or designate an existing durable qualification host. Qualify the integrated candidate on both runtimes with pinned browser evidence.
2. Establish read-only evidence of service identity, backup age and independent custody. Approve recovery targets, backup custody, retention, region, key recovery owners and the quarantined restore runbook.
3. Approve the controlled practical pilot scope after release gates are considered. Baseline load, usage and spend, then select the DB and storage migration trigger. Any vendor or paid tier choice requires separate approval.
4. Authorise any operational monitoring rollout and thresholds through normal change control. Keep existing urgent warnings visible and preserve frontend observations for practical testing.

## Inventory and verification

- src/platform-health.js and scripts/inf01-backup-monitoring.test.mjs cover the scoped monitoring correction.
- This report, both programme registers and docs/programme/evidence/inf01 record the evidence, sizing model and verification. The inventory is verified with `git diff --name-status e078472bdcb6c3ce446c364e3010458e0c9101f4 HEAD`.
- Focused commit-bound TAP lists the isolated monitoring cases, Founder/tenant platform access, object storage tests, reliability tests and the file-backed Litestream restore. Shared-memory execution does not establish durability through host failure.
- All existing production, security, financial and regulatory gates remain open. Founder, AI Workforce and Showroom publication gates are retained. Frontend observations remain recorded without reopening completed packages.

### Sources

[INT-04 baseline](OPRUN-INT-04-TARGETED-FRONTEND-COMPLETION.md) · [Reliability dependency map](OPRUN-LONG-TERM-RELIABILITY-DEPENDENCY-MAP.md) · [Release gates](PRG08-PRODUCTION-READINESS-2026-11-28.md) · [Storage architecture](../infrastructure/STORAGE.md) · [Migration plan](../infrastructure/DATABASE_MIGRATION_PLAN.md) · [Hosted CI source](../../.github/workflows/ci.yml)
