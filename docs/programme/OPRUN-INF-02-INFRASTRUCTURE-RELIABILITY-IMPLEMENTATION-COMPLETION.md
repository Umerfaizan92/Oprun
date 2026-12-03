# INF-02 infrastructure reliability implementation

## Scope and commits

Accepted starting point and verified INF-01 remote head `f001c4212e0d301624bb2aeaa8b9b12ee9715b86`. The isolated branch is `codex/inf02-infrastructure-reliability-implementation-20261203`. No conflicting INF-02 reservation appeared in the inspected coordination records. Tested executable `cdf7be7cc6acdeceb6d7b575cd84fb39e5bf2036`. The publication commit is the documentation and manifest commit containing this report. The delivery receipt supplies its exact SHA and remote comparison.

## Implemented capability inventory

| Area | Delivered | Remaining gap |
| --- | --- | --- |
| Database | Operations-authorised system view timestamps a SQL availability probe, database file size and WAL bytes. A missing WAL beside a known file is zero. Unreadable measurements are unknown. Readiness returns unavailable when the queue probe fails. | The probe demonstrates SQL responsiveness only. Live integrity and write-contention measurement remain unknown. Use quarantined integrity checks and separate PRG08/O4 instrumentation. |
| Capacity | Reports total and available bytes for the database filesystem. Retains process RSS and heap. | Filesystem numbers may include shared space and do not identify dedicated mount ownership. Host CPU, memory limits, actual object usage and tenant attribution require separate evidence. |
| Queue | Keeps existing status counts and oldest due age. Adds the due timestamp and an operations-only expired or missing lease signal, with guidance to verify the execution record before retry. No added polling or worker effect. | A lease signal cannot distinguish safely retryable work from uncertain external execution. Provider reconciliation and real queue baselines remain open. |
| Backups | Shows local recorded snapshot freshness against the existing policy. Missing evidence remains unknown, old evidence is stale and a failed latest attempt is degraded. Keeps historic restore drill results and existing urgent alerts. Labels upload prefix and storage settings as configuration. | Independent backup age, remote monitoring, custody and latest production verified recovery remain open. |
| Snapshot verification | Binds the requested snapshot key to its manifest, checks SHA-256 and byte counts, rejects absent table evidence and truncated audit checks, cleans up quarantine files and suppresses raw restore exceptions in the response. | Manifest digest requires independent custody. The path still buffers snapshot data. Streaming downloads, aggregate scratch quotas and version-pinned custody verification require separate design and realistic volume tests. |
| Provider and storage | Existing API and role scopes retained. Console text distinguishes AI provider configuration from connectivity. | Credential expiry, host telemetry, independently verified provider readiness, per-tenant object accounting, retention reconciliation and expense remain open. No cross-tenant scan or inaccurate proxy was introduced. |

## Qualification host readiness

The recovered existing cloud checkout has 9,371,648 bytes of durable /tmp capacity against 536,870,912 required. The workspace uses the same overlay. Shared memory is confined to focused synthetic work. No alternate existing durable host was confirmed. GitHub billing usage read returned HTTP 403 for the current integration. The existing CI workflow targets main pushes and pull requests to main and retains verification artifacts for 14 days. No workflow was dispatched or PR opened.

Use an existing approved Linux host or an isolated hosted job after the Owner confirms included minutes, storage allowance and authorisation. Keep the 512 MiB preflight and allow additional space for dependencies, browsers and receipts. Use a fresh clean checkout of the exact candidate per Node version. Keep configuration synthetic and disable provider and deployment integration. Install with `INSTALL_LITESTREAM=1 npm ci` and `npm exec -- playwright install chromium`. Record a real launch of Playwright 1.62.1 with Chromium 151.0.7922.34 revision 1234. Run both 22.22.0 and 22.23.5, with unique absolute OPRUN_RECEIPT paths outside the checkout. Run `node scripts/engineering-check.mjs PROFILE` for harness, security, production-ai, full, manifest and browser, plus the remaining integration and interface checks from the existing CI workflow. Preserve output, failures, runtime and browser identity, free bytes and commit before artifact expiry.

## Verification and evidence

Focused synthetic command per supported Node version:

```bash
LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream TMPDIR=/dev/shm node --test scripts/{inf02-reliability,inf01-backup-monitoring,platform-health,platform-team,object-storage,job-queue,reliability,restore-drill}.test.mjs
PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright TMPDIR=/dev/shm node scripts/test-console-platform.mjs
```

The browser command used primary Node. Evidence includes the initial fixture failures. The first test double expected a returned body instead of capturing the response. The second round seeded invalid operator grants. A subsequent fixture edit introduced a JavaScript quoting error. The corrected fixture parameterises a valid billing role grant without operations access. Preserve raw results and the exact tested SHA in evidence/inf02.

## Recovery and Owner decisions

Approve or designate a qualification host, confirm CI allowance before a hosted attempt, and appoint custody and recovery reviewers. Authorise a separate read-only backup inventory and a quarantined drill before any production readiness claim. Use the PRG08 objectives in the [recovery runbook](OPRUN-INF-02-QUARANTINED-RECOVERY-RUNBOOK.md). Prioritise independent object custody, measured restore scope, safe streaming and tenant-scoped accounting before any migration decision. All earlier release gates and the Founder, AI Workforce and Showroom publication gates remain open or closed as previously recorded.

## Changed-file inventory

Runtime files are office/console-platform.js, src/job-queue.js, src/observability.js, src/platform-health.js and src/reliability/backup.js. The focused regression is scripts/inf02-reliability.test.mjs. The publication adds this report, the recovery runbook and evidence/inf02, updates the outstanding requirements register and capability matrix, and regenerates SHA256SUMS.txt. Use the base-to-publication comparison for every evidence filename.

The pinned browser check passed 16/16 at 1440px and 390px on Chromium 151.0.7922.34. Its receipt identifies the earlier runtime-equivalent commit. The diff from that commit to the final executable contains only the focused test fixture. No full profiles were attempted after the preflight observation.

The final focused selections passed 28/28 on each Node version with zero skips, including backup and restore, tenant and restricted-operator refusal, queue and object storage regression checks.
