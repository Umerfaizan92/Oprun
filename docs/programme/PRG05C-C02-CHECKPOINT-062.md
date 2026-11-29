# Checkpoint 062 — C02 billing classification and reproducible durability

The independent baseline is `581198f6641c0c710ee0a3c4cb49afa2825a664b`. The previous tested executable is `d650654f1c74fcbd909a8d3ec072784009c52845`. This checkpoint continues published foundation `86ea508d6880e190196322814e4c104a31a26363` and the [approved CP060 design](PRG05C-C02-CHECKPOINT-060.md). [CP061 commands, fixture failures and reruns](PRG05C-C02-CHECKPOINT-061-VERIFICATION.md)

## Implemented scope

The [version 2 DDL](../../src/c02-schema.sql) retains all eleven C02 tables and the tenant-qualified unique job association. The approved column and pair constraint are installed together. An anchor requires an already confirmed order and a same-tenant job for the same customer. Product association additionally requires a nonempty set of frozen product-only lines and an eligible order state. Once associated, changing or clearing either field is forbidden. Direct inserts with a preassigned anchor are refused.

Version 2 installs only on an eligible, quiesced synthetic database with no existing C02 objects. A verified version 2 install is idempotent. The installer and startup guard refuse the exact version 1 definition and unexpected drift. Version 1 is preserved at `d650654f1c74fcbd909a8d3ec072784009c52845:src/c02-schema.sql`. No automatic upgrade or fixture rewrite is provided. The application still refuses all populated C02 databases on startup, including restored version 2 databases.

The shared stored-classification lookup takes the tenant and job identifier. It is used by the operator offer and eligible-worker endpoints, Pipeline job completion, allocation-triggered notifications, scheduled job reminders, and both job-derived invoice-draft entry points. Product anchors are refused at the service surfaces. C02-linked jobs are refused by the legacy job-derived invoice paths until the consolidated billing command exists. These are individual protections, with full guard coverage still outstanding.

## Outstanding stages and decisions

| Surface | Current evidence and remaining work |
|---|---|
| Billing anchor creation | The schema and resolver can represent the classification. No application command creates an anchor. `src/db.js` requires a work-order `start_at`. Existing service reminder and capacity selectors interpret it as a scheduled time. The two current job-derived invoice builders gate on service `completed_at`, and `syncJobFinance` gates costs on service completion or payment. Product fulfilment does not establish any of these service facts. The rollout needs an explicit representation for an unscheduled anchor and a product-aware billing and costing readiness contract. Decide whether to allow a null start for an explicitly scoped anchor or specify a different durable, non-service representation. |
| Service paths | The remaining server mutations, worker responses, automation and queue selectors, scheduling/capacity queries, service productivity reports and export visibility need complete tenant-qualified guard coverage. |
| Inventory and discrepancies | The writer inventory in [CP061](PRG05C-C02-CHECKPOINT-061.md) remains applicable. Legacy stock receipts, use, waste, count/adjustment, metadata, unit, archive, costing and low-stock reads still require cutover. Owner reconciliation and affected-order review remain internal only. |
| Commercial workflows and Finance | Confirmed orders are seeded in synthetic tests. Stable authoring, quote confirmation, multi-SKU reservation, service/hybrid transitions, consolidated invoice drafts, discount/deposit/progress reconciliation and direct Finance create, convert, edit and issue protections are pending. Existing payment and refund contracts remain in use. |
| Authorisation, remedy and export | There is no C02 runtime authorisation adapter, route, redacted export or UI. The owner-only remedy transaction remains internal. |
| Release | A production writer fence and recovery plan, PRG-08 P1 retention/deletion integration, full CP060/061 coverage and Claude's independent acceptance remain outstanding. |

## Permanent acceptance evidence

`scripts/c02-foundation.test.mjs` covers exact schema checks, atomic pair assignment, tenant lookup, customer mismatch and immutable classification. `qa/programme/c02-durability-acceptance.test.mjs` runs the historical version 1 fixture refusal, two-process reservation and delivery races, pre/post-commit process interruption, a checksum-verified file-only Litestream restore and receipt replay. It reproduces the bounded CP061 probes using an explicit Node binary and local database copies. It does not establish end-to-end operational acceptance, legacy-writer contention or invoice replay.
