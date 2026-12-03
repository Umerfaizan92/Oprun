# IND-03 multi-location inventory completion

IND-03 delivers an isolated stock-location foundation over C02 v7. Production location selection and location-scoped staff operations remain open. Submit this candidate for central review of the isolated work.

| Checkpoint | Value |
|---|---|
| Accepted IND-02 parent | `38e315d2d6fea3ee59df063f0a0a07a496752e6a` |
| Branch | `codex/ind03-multilocation-inventory-20261203` |
| Tested fixture and application tree | `d742d8bc058a9f94a6961b0ed72ceceb4a931ea0` |
| Publication | Commit containing this report on the isolated branch |

## Stock-location architecture and compatibility

The accepted ledger and reservation calculations key stock by organisation and item. An approved operating site or a customer address does not identify a physical stock pool in that model. This is a missing capability. No regression in the original aggregate workflow was established.

The isolated fixture registers explicit tenant-owned physical locations with stable identifiers for warehouse, retail, workshop, distribution, vehicle and other storage. It maps a distinct, clean C02 stock item to each location pool for a SKU. Existing ledger balances and movement history remain authoritative. Receipt, transfer and availability use the existing quantity codec, exact integer atoms and matching units and quantum. Availability deducts existing reservations. An unresolved discrepancy makes availability unknown for the affected pool and mapped aggregate. Unmapped and historical inventory stays outside that aggregate.

Before any production migration, establish who can approve stock sites, reconcile existing items and reservations to evidenced physical balances, and verify readers against explicit historical mappings. Existing items with nonzero balances, movements or commercial history cannot be automatically enrolled by the fixture. Require approved reconciliation and a repeatable rollback rehearsal before wiring new routes. Never infer locations from addresses or move historical stock records to a default site.

## Movement and commercial lifecycle

| Operation | Disposition |
|---|---|
| Receipt and issue | Existing ledger reused. Synthetic receipt feeds a bound pool and normal C02 fulfilment issues reserved stock. |
| Transfer | Isolated atomic paired adjustments enforce tenant, source and destination, reason, units and available stock. Durable receipt replay returns the original result. Injected failure between legs rolls back both legs. |
| Damaged stock, recount and reconciliation | Existing unresolved C02 discrepancy fences remain in force on both sides of transfer. New damage and recount workflows were outside this fixture. |
| In-transit and cancellation | Transfer is immediate. In-transit state and transfer reversal remain open. |
| Reservation and picking | Existing C02 item selection addresses a specific bound pool. Other pools do not make a local reservation succeed. A dedicated picking or site selection interface remains open. |
| Completion | Existing partial fulfilment, replay protection and cancellation of the unfulfilled remainder exercised. Existing immutable mappings preserved. |
| Finance | Actual unissued draft verified at 4400 minor units for the fulfilled quantity. No invoice issuance, payment, valuation or purchase-tax authority. |
| Hybrid | ENG-09 regression passed. Site-bound stock-to-job linkage and combined draft gating for partly completed hybrid work remain IND-04 dependencies. |

## Permissions

| Actor or scope | Disposition |
|---|---|
| Active tenant owner | May approve fixture locations, enrol clean pools and transfer through the isolated service. |
| Foreign tenant or revoked actor | Rejected. |
| Managers, inventory employees, warehouse and retail staff, assigned fulfilment workers | Location-specific grants and corresponding routes require separate verified implementation. Existing C02 permissions are unchanged. |
| AI and platform operators | No authority added. |

## Verification receipts

- Original [fixture failure](evidence/ind03/initial.tap) preserved. The test initially used an error prefix outside the C02 refusal contract. The corrected [fixture run](evidence/ind03/fixture-second.tap) passed.
- [Node 22.22.0](evidence/ind03/v22.22.0.tap) and [Node 22.23.5](evidence/ind03/v22.23.5.tap) passed 5/5 each. The selection includes independent SQLite connections competing for the last available unit, lost-response replay, insufficient stock, partial fulfilment, cancellation, tenant and revoked-actor refusal, exact draft arithmetic and the accepted ENG-09 workflows. These are synthetic checks. Multi-instance production operation remains unqualified.
- Pinned Chromium 151.0.7922.34 [browser receipt](evidence/ind03/browser.txt) covers the existing populated stock view at 1280px and 390px. It verifies display of both catalogue rows. Location filters, transfer controls and staff-scoped UI require runtime integration.
- Durable scratch had 9,007,104 bytes available against the 536,870,912-byte preflight minimum. Full qualification remained blocked. Focused fixtures used isolated temporary storage.

## Changed files and continuation

Engineering changes are limited to `scripts/fixtures/ind03-stock-sites.mjs`, `scripts/ind03-stock-sites.test.mjs` and `scripts/ind03-stock-browser.mjs`. Publication adds this report and five evidence receipts, appends IND-03 entries to both programme registers and refreshes the repository checksum manifest.

The tested engineering commit is the durable checkpoint for continuation. The next bounded assignment is IND-04 hybrid operations, starting with explicit stock-pool-to-order-and-job bindings and draft gating until the requisite service and product work is complete. Production stock migration and location-scoped staff access need independent qualification first. All IND-02 scheduling gaps and BE-01 through BE-09, D1, D2, P1, P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10 and V-11 gates remain open as previously recorded. Founder, AI Workforce and Showroom remain unpublished.
