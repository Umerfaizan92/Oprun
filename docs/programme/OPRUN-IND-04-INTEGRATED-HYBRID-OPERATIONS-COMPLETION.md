# IND-04 integrated hybrid operations

| Checkpoint | Commit or branch |
|---|---|
| Accepted IND-03 | `3e991ca85a1c7b55ff7ccfbc33e27144d6c3ef08` |
| Tested runtime and test sources | `d43b1ae870ccf3f71745df985d5d5633f019b543` |
| Isolated publication branch | `codex/ind04-integrated-hybrid-operations-20261203` |

The published report commit adds documentation, receipts and checksums to the tested tree. Repository programme records showed no overlapping IND-04 reservation. Production routes received a bounded Finance correction. Physical stock-pool metadata remains isolated.

## Defect and correction

Both baseline successor cases returned 201 for an ordinary invoice against a C02 job before its booking was explicitly bound. The legacy job-draft path likewise resolved the booking's quotation through the job without recognizing its C02 order. Finance now checks the existing tenant-, quote- and customer-qualified booking association before ordinary invoice or deposit creation, job draft generation and ordinary lifecycle actions guarded by the managed-document check. The persisted anchor is still required for actual consolidated billing. No storage mapping, interface or regulated activation was added.

## Lifecycle and attribution

| Stage | Disposition |
|---|---|
| Customer, enquiry, mixed quotation, acceptance and approved operating context | Existing authenticated routes exercised and historical activity revision checked. |
| Order, stock reservation and service booking | Existing C02 lines and booking bindings used. Two successor cases bind synthetic vehicle and workshop stock pools. The approved operating context and the stock location are separate. Customer destination does not establish stock ownership. |
| Product before service and service before product | Both paths refused a premature draft, then produced an unissued combined draft for exactly 7700 cents. Duplicate submission with a new key was refused. |
| Attribution | Tenant and quotation line join the order, reservation by order line and item, immutable fixture pool and SKU, fulfilment and movement, and Finance line. The order's booking and billing-job references identify the service job. The legacy stock movement job field is intentionally empty to avoid double-counting materials. Product quantity mapped to the draft was 1,000,000 atoms. |
| Completion authority | Existing IND-02 allocation and completion controls remain in place. Hybrid-specific manager and assigned worker journeys, revocation during completion and simultaneous writes remain unqualified. |

## Amendments, cancellation and command integrity

The existing remainder cancellation, stock dispute, immutable movement and historic amendment boundaries remain in force. Hybrid-specific qualification remains open for partial product fulfilment, partial service completion, damaged stock, failed installation, substitutions, added work, rescheduling, reassignment and cancellation before or after work starts. None of these paths gained fee, refund, tax, credit or write-off authority.

Focused tests retained foreign tenant and role refusal, historical configuration rejection, exact Finance totals and zero payment records. The two successors replay a completed service command and the Finance draft. New independent-connection and multi-instance concurrency evidence was not collected. Existing IND-03 independent SQLite connection evidence remains scoped to competing stock reservations. Further qualification must address race ordering between booking or order creation and Finance operations, as well as cancellation during fulfilment.

## Receipts and changed files

- [Baseline reproduction](evidence/ind04/baseline.tap) and initial attribution assertion failures for [22.22.0](evidence/ind04/attribution-initial-22.22.0.tap) and [22.23.5](evidence/ind04/attribution-initial-22.23.5.tap). The latter checks initially expected the legacy movement job column to be populated. Corrected assertions verify the existing C02 relationship through the billing order and stock movement.
- [Node 22.22.0](evidence/ind04/v22.22.0.tap) and [Node 22.23.5](evidence/ind04/v22.23.5.tap) passed 6/6 each.
- [Pinned Chromium receipt](evidence/ind04/browser.txt) verifies the existing quotation-to-Finance handoff at 1280px and 390px. Populated hybrid completion views and permission-filtered blocked handoff UI were not exercised in the browser.
- Runtime changes in `src/c02-billing-anchor.js` and `src/finance/service.js`. Successor cases in `qa/programme/eng09-connected-workflow.test.mjs`. Publication adds this report, six receipts, both programme register updates and the manifest update.
- Durable scratch had 9,007,104 bytes free against the 536,870,912-byte requirement. Full qualification and a fresh scan of all historical evidence bytes remain blocked. The sparse checkout preserves unchanged manifest entries. The revised entries are verified against changed bytes.

## Remaining operational work and handoff

Keep IND-01 ordinary workflow coverage limitations, IND-02 site scheduling and workforce gaps, and IND-03 historical stock reconciliation, migration and location-specific staff grants open. Qualify staff-scoped hybrid execution, amendments, cancellation, concurrent writes and the populated UI before production integration. Keep BE-01 through BE-09 and D1, D2, P1, P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10 and V-11 gates in force.

IND-05 can proceed independently as isolated eligibility, evidence and refusal controls. Regulated activation remains gated. The tested commit above is the engineering checkpoint. Resume any follow-up from the publication, with the unqualified hybrid recovery and permission cases as the first operational work.
