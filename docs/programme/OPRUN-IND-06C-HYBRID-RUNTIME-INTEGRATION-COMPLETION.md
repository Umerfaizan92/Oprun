# IND-06C hybrid operations runtime integration

| Checkpoint | Value |
|---|---|
| Accepted IND-06B baseline | `9979217dbaf3d0418fce6f3d56a3b0124e128519` |
| Tested runtime and focused tests | `74b78ab6ce713476f0756228c0f0f8dac5e497ea` |
| Isolated publication branch | `codex/ind06c-hybrid-runtime-integration-20261203` |

The application revalidates the service booking and job at binding, fulfilment and Finance drafting. The Stock workspace's existing pool selection continues to identify the product reservation. The Finance workspace shows the linked job and whether it still needs service completion. This is a bounded engineering candidate.

## Attribution and lifecycle

| Relationship | Runtime behaviour |
|---|---|
| Tenant, customer, quotation and booking | Resolve by the order's tenant, frozen quotation lineage and customer. Reject a foreign order, incompatible booking, wrong job or cancelled record. Existing C02 constraints preserve the bound booking and billing anchor. |
| Operating site and physical stock pool | A captured IND-06A site must match the frozen service line's activity, pack, revision and location ordinal. Historic bookings that never had a site keep quote/job attribution without a site backfill. The physical pool still comes from the C02 product line's stock-item binding. The job address supplies neither identity. |
| Reservation, fulfilment and movement | Read exact atom quantities from the C02 order line and reservation. A service anchor must still resolve when moving stock. The order links the delivery to the job via the booking. The legacy stock movement's job column remains empty, so this does not become a second materials charge. Ordinary job use against a product obligation is refused at the modified stock endpoint. |
| Completion and Finance | The Pipeline job and booking transition now runs with its audit under an immediate transaction and accepts a durable replay key. The existing C02 service command records completion evidence from the linked job. The Finance draft requires that link and delivered or cancelled quantities for all lines. The legacy Pipeline and ordinary Finance draft routes remain guarded. |
| Partial delivery and cancellation | Existing C02 partial stock fulfilment and cancellation of the undelivered remainder were exercised. Reservation balance reached zero and completed movement evidence remained. No reversal or charge for the cancelled quantity. |
| Amendments | Accepted quantities and sources remain frozen. No new substitution, partial service, added materials or additional work writer. Those cases need an explicit approved amendment and decision on previously accepted or completed obligations. |
| Authority | C02 owner controls and existing Finance permission checks remain in force. No new manager or workforce grants. Tests refused manager, employee, contractor, foreign tenant and revoked access on the covered commercial or Finance routes. Assigned worker job journeys and all other legacy writers remain unqualified. |

## Verification and limits

- The [baseline receipt](evidence/ind06c/baseline.tap) uses the accepted booking-binding implementation and reproduces its acceptance of a booking whose captured operating site disagrees with the frozen service line. The successors also verify that later scope drift blocks both movement and drafting.
- [Node 22.22.0](evidence/ind06c/v22.22.0.tap) and [Node 22.23.5](evidence/ind06c/v22.23.5.tap) each passed four focused tests, covering both new hybrid scenarios and the existing IND-06A and IND-06B runtime successors. The route fixtures install actual Pipeline, C02, Business Hub and Finance routes over the application SQLite schema. Authentication and entitlement adapters are synthetic.
- Product-first and service-first runs each reserved two units from a vehicle pool, delivered one unit, and cancelled one. The workshop operating site remained independent of the pool. Both runs produced one unissued draft for 7700 minor units, with one billed product unit at 2200 and a completed service line at 5500. The receipt verifies the C02 source mappings and the absence of a separate legacy material attachment.
- Tests cover premature drafts through Pipeline and Finance, invalid booking scope, duplicate fulfilment and completion, changed-payload refusal, and concurrent same-key draft replay with a single committed result. This is single-process, single-connection evidence. Independent SQLite connections, true concurrent cancellation and fulfilment, and production multi-instance operation remain unqualified.
- The synthetic supply-and-install transaction exercises the shared workflow, with a vehicle stock pool and premises service site. Separate repair, maintenance, mobile scheduling and mixed appointment browser journeys were not run.

## Qualification environment recovery

The [bounded preflight](evidence/ind06c/preflight.txt) found 2,260,992 bytes free on the writable durable filesystem, 4,883 sparse-excluded files and an existing 294 MiB dependency installation. Pinned Chromium revision 1234 launched as 151.0.7922.34. Browser startup is verified. Populated desktop and mobile workspace coverage requires the complete application checkout and runtime assets. Available volatile memory does not satisfy durable preflight.

Central recovery requires a writable durable checkout and build volume sized for the full repository and synthetic database/browser output. Retain at least 536,870,912 bytes of free durable scratch **after** synchronising the full tree and dependencies. Reserve additional temporary space for separate SQLite files, browser profiles and captures before launching qualification. Reuse the installed Node binaries, dependency tree and pinned Chromium where compatible. The complete checkout size was not measured, so reserve the materialised tree footprint separately from the 512 MiB scratch floor. Existing safe durable resources did not meet this requirement. No hosted CI was triggered.

## Dependency-ordered runtime completion register

| Order | Module and exact blocker | Decision and smallest next acceptance action |
|---|---|---|
| 1 | Qualification environment. Durable capacity and missing full runtime checkout. | Provide a qualifying writable volume and materialise the accepted tree. Run populated owner, manager, assigned worker and contractor journeys on pinned desktop/mobile Chromium with real local authentication. |
| 2 | IND-06A and IND-06B authority. No durable site or stock-location staff grants or policy for old unattributed records. | Approve grant and revocation semantics. Add exact site/job/pool scope to existing authorised routes and exercise reassignment or revocation during allocation and transfer. |
| 3 | IND-06A calendar and lifecycle. Working-hours/IANA-zone policy, commencement evidence, reassignment and cancellation semantics are open. | Add calendar validation and commencement evidence first. Then qualify offer invalidation, prior commitments and before/after-start cancellation atomically. |
| 4 | IND-06B stock history and recovery. Existing balances, discrepancies and legacy reservations lack independently reviewed opening attribution. | Approve a reconciliation contract and test authorisation, rollback and concurrent reservations before enabling historical binding. Preserve the in-transit, reversal, damage and valuation fences. |
| 5 | IND-06C commercial change and recovery. No approved treatment for substitutions, additional work/materials, partial services or failed installation after delivery. | Add an authorised expected-revision amendment or recovery command with immutable source records. Prove no duplicate charge, unsupported refund, silent price change or loss of completed work. |
| 6 | Runtime contention. Independent SQLite and actual multi-instance qualification are absent. | Exercise transfer/hold and cancel/fulfil ordering, simultaneous completions and Finance drafting with separate connections. Compare committed rows and audit histories after refusals. |

## Changed files and continuation

Runtime inventory includes `src/c02-service-link.js`, `src/c02-commercial.js`, `src/c02-stock.js`, `src/c02-finance-readiness.js`, `src/c02-owner-routes.js`, `src/pipeline.js`, `src/saas-platform.js` and `saas/workspace-finance-platform.js`. The successor is `scripts/ind06c-hybrid-runtime.test.mjs`. Publication adds this report, four receipts, both programme register updates and changed-file checksum entries. Unchanged checksum entries retain their accepted baseline values.

Resume from the verified publication after Central review. Prioritise ordinary runtime completion with environment recovery and scoped staff authority before IND-06D integration. Keep IND-06D activation, BE and IND security and financial restrictions, and all regulatory and release gates open.
