# IND-06B inventory runtime integration

| Checkpoint | Value |
|---|---|
| Accepted IND-06A base | `3e3919403468d7e41f39d930202936dd8272956e` |
| Tested runtime and successor | `dd6f5f26c95241d776d044e9d88cf4548750d6ee` |
| Isolated publication branch | `codex/ind06b-inventory-runtime-integration-20261203` |

The runtime mounts owner stock-location commands on the existing C02 authority boundary and presents them in the existing Stock workspace. This is a bounded candidate for Central acceptance. No production activation or live stock movements were performed.

## Identity and historical compatibility

A stable, tenant-owned physical location is explicitly created as a warehouse, retail premises, workshop, distribution facility, vehicle or other storage. These identifiers are independent of C01 operating sites and customer addresses. Each pool binds an existing C02 enrolled item to one location and SKU. A tenant SKU represents the transferable product across pools and uses distinct item IDs for each ledger. A location cannot have two pools for the same SKU. Transfers require the bound SKU and compatible units and quantum. Differing recorded unit costs require review.

| Historical condition | Disposition |
|---|---|
| New or existing unused item | Owner must enrol the item into C02, assign a SKU and explicitly bind it to a stock location. |
| Stock movements, reservation or commercial history, including zero net stock | Binding refuses with a reconciliation requirement. No movement is relabelled or opening balance invented. |
| Unresolved counts | Binding refuses where count history exists. Existing C02 observes and recounts within bound pools. Transfer refuses when either pool has unavailable stock due to reconciliation. |
| Additive schema migration | Location metadata installs transactionally on first authorised use with exact C02 v7. Repeating installation preserves existing data. An injected schema collision rolled back the new tables. Existing C02 definitions and historical movements were compared byte-for-byte in the route test. |
| Historical reassignment | No operational review approval path was implemented. Existing items remain in the legacy ledger until opening balances, reservations, ownership and independent review can be reconciled. |

## Lifecycle and authority

| Operation | Disposition |
|---|---|
| Create a location and bind a pool | Existing authenticated owner route, plan entitlements, stock permissions and durable C02 receipt. Application displays location identity separately from the stock-item name. |
| Receive, count and recount | Existing C02 controls remain the writer. Bound pools require owner authority for ordinary adjustments and receipts. Stock displays on-hand, reserved and available quantities, or a reconciliation state. |
| Transfer | One immediate C02 command writes paired movements and immutable attribution. Both sides require matching SKU, unit, quantum and cost and unambiguous available stock. The command requires a reason. Replay returns the previous response. |
| Reservation and fulfilment | Existing C02 order lines use an item ID belonging to the selected pool. The workspace identifies the pool in the product selector and order detail. The same item supplies all quantities for that line. Legacy unbound items retain existing semantics and are labelled as having no assigned location. |
| Service use and write-offs | The legacy job-material and waste actions refuse bound pools. Product fulfilment retains its existing C02 financial source mapping. This avoids introducing a second material charge. |
| Permissions | Owners use existing tenant and C02 stock authority. Staff without location grants cannot use bound pools through the modified listing, selection, movement and edit endpoints. No new staff, AI or regulated authority. A full application writer and reporting review remains open. |

## Verification

- [Baseline receipt](evidence/ind06b/baseline.tap) records the missing locations route. The [initial candidate receipt](evidence/ind06b/initial.tap) records a test expecting 201 from an existing count route that returns 200.
- [Node 22.22.0](evidence/ind06b/v22.22.0.tap) and [Node 22.23.5](evidence/ind06b/v22.23.5.tap) passed workspace and Platform syntax checks and the focused successor. It exercises actual Express C02, Pipeline and Business Hub route installers with the application SQLite schema. Authentication and entitlement adapters are synthetic.
- HTTP commands verify historical refusal, tenant isolation, concurrent same-key replay on one process, changed payload refusal, unreserved balance limits, rollback after a second-leg failure, discrepancy refusal and revoked owner access. There is no new independent-connection or multi-instance evidence.
- The product test seeds a synthetic approved activity and accepted quotation. It reserves from the vehicle pool through C02, records one item of partial fulfilment, cancels the remainder, and calls the actual Finance service to produce an unissued draft of 2200 minor units. No invoice issue or payment is performed.
- Durable scratch remained under the 512 MiB minimum. The sparse checkout supports the focused routes but did not support a full server and pinned Chromium owner and staff desktop/mobile journey. The manifest check verifies changed entries only.

## Remaining requirements and acceptance actions

| Affected module | Blocker and next acceptance action |
|---|---|
| Stock reconciliation and historical enrolment | Approve a business reconciliation and audit policy for historical balances, reservations and unresolved counts. Implement explicit reviewed opening attribution and test against pre-existing synthetic ledgers without changing their history. |
| Site-specific workforce and inventory grants | Define durable location grants, expiry and revocation. Apply to subscriber routes and read models, then test with real application sessions across roles and locations. |
| Transfer and adjustment concurrency | Qualify transfer versus reservation and adjustment versus fulfilment using independent SQLite connections. Verify committed quantities, revision refusals and replay before considering multi-instance claims. |
| Inventory recovery and D2 | In-transit stock, reversal, damage and differing costs need approved movement and valuation policy. Keep those paths closed and verify policy and audit entries independently. |
| Workspace and authority qualification | Restore durable test capacity, run the full authenticated runtime, exercise populated desktop/mobile location, receipt, order and movement-history controls, and audit remaining writers and reports. |
| Service and hybrid integration | Keep all IND-06A service blockers open. Define and verify location-aware reservations for service materials and exact hybrid billing before adding any direct job-material action. |

## Changed files and checkpoint

Runtime files are `src/stock-sites.js`, `src/c02-owner-routes.js`, `src/saas-platform.js`, `saas/workspace-stock.js` and `saas/workspace-finance-platform.js`. The historical IND-03 fixture import remains available through a shim over the shared service. Verification adds one successor and four receipts. Publication also adds this report, updates both programme registers and refreshes changed checksum entries.

Resume from the verified publication after Central review. The next bounded assignment is IND-06C hybrid integration, beginning with one existing reservation-to-job linkage and the combined unissued draft gate. Preserve IND-06A's open service follow-ups, historical stock reconciliation, and all BE, IND, compliance and production release gates.
