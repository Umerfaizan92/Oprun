# Quarantined recovery runbook

Applies to synthetic exercises. Actual backup access and recovery require separate authorisation, a named incident owner and a second reviewer. Use the approved PRG08 targets. Recent database RPO is one minute, older snapshot RPO 24 hours, uploads RPO two minutes, database RTO one hour and full-service RTO four hours. Freshness alert windows of 26 hours for daily snapshots and eight days for restore exercises are monitoring thresholds. INF-01 planning alternatives do not change the targets.

## Prepare

1. Record incident or drill ID, dataset classification, build SHA, database schema revision, source cutoff and target deadlines. Allocate a private encrypted durable scratch volume with quota sufficient for compressed and expanded artifacts plus copy and WAL. Give the runner a clean credential scope with write access to quarantine only.
2. Block egress and all workers, webhooks, notifications, payments and provider calls. Never use production mounts, credentials, destinations or an application connection. Stage only the authorised object versions through a short-lived read-only backup role. Confirm bucket owner, retention, key access and independent custody through a separate reviewer. Omit identities, object keys and secret material from shared receipts.
3. Capture bytes, cryptographic digest, backup timestamp, expected tables and exact metadata from an independently protected manifest. If a required object is absent, forbidden, malformed, corrupt or mismatched, record that check as failed. Stop any promotion. Do not infer a verified copy from an object name, ETag or environment setting.

## Restore and reconcile

1. Restore into a new output path using the selected snapshot, or the verified Litestream generation at the agreed cutoff. Open read-only first. Capture SQLite integrity and foreign-key checks, expected schema and table results, audit chain result, coverage and any legacy or truncated portion. Keep failed and incomplete results visible.
2. Compare stable tenant and membership counts to the reference at the same cutoff. Test positive access and negative cross-tenant and wrong-role access against an isolated clone with synthetic credentials. Check tenant IDs and exact ownership associations before marking tenancy verified.
3. Compare invoice, payment, refund, credit and ledger totals by tenant, currency and status in integer minor units. Reconcile invoice-to-attempt and refund links, idempotency markers and pending external effects. Sample individual historical receipts. Never replay uncertain payments or messages during the drill.
4. Reconcile stock quantities, reservations, fulfilments and remedies using stored precision. Check order, location and historical configuration linkage.
5. Reconcile private upload and media references against an authorised object inventory. Validate tenant key prefix, object version, content size and SHA-256. Test missing and corrupted objects and wrong-scope refusal. Record per-class coverage and withheld objects explicitly. Provider-hosted references require separate custody evidence.
6. Capture timestamps for source cutoff, handoff, usable DB, completed validation and hypothetical service recovery. Report data gap and elapsed times separately against PRG08. Any skipped mandatory check leaves the corresponding recovery gate open. A synthetic success has synthetic scope.

## Evidence and closure

Keep a private receipt with dataset scope, build SHA, object verification outcomes, timestamps, exact reconciliation checks, redacted counts, unresolved exceptions and reviewer signatures. The isolated verification command in the INF-02 report is reusable for synthetic evidence. Existing application snapshot verification records integrity, checksums, audit checks and row counts. It cannot certify independent custody, finance, stock and media reconciliation, or production recovery targets. Follow approved retention and disposal procedures for quarantine artifacts. This runbook does not authorise production promotion.

[PRG08 production readiness and recovery targets](PRG08-PRODUCTION-READINESS-2026-11-28.md)
