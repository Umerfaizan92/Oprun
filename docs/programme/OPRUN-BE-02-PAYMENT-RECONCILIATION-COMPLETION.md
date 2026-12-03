# BE-02 payment discrepancy review and financial reconciliation

Accepted BE-01 baseline `11455cb2d4ce5904208d029b2a30dbf7f4fe7b27` was verified against its remote ref. Work is isolated on `codex/be02-payment-reconciliation-20261203`. No conflicting BE-02 reservation appeared in the checked coordination records and refs. Tested runtime `cb9a6a9b9feb84725b7e62a344c433d65e517b64`. The publication commit adds documentation, evidence and the checksum manifest. The remote handover supplies its verified SHA.

| Requirement | Disposition |
| --- | --- |
| S2-O2 | Corrected for newly bound Stripe and Square platform checkout attempts. The original synthetic SEC-02 reproduction shows the exact-amount attempt paid and the differently sized additional attempt left created with no attention item. The named BE-02 successor exercises newly bound attempts. |
| S2-O3 | Implemented a review-only workflow for the new discrepancy cases. Oprun Central Revenue surfaces pending cases, original references, amounts and immutable decisions. Billing read grants view access and billing edit grants decision access. Successful decisions preserve the underlying settlement. Existing historical review flags still require separately authorised reconciliation. |

## Invariants and operating boundaries

- New Stripe and Square attempts store the invoice tenant and a fingerprint of the encrypted provider configuration used to create checkout. Differently sized payments require the existing signed webhook, unique provider checkout match, expected account configuration, invoice association, currency, a distinct provider payment ID and positive safe integer minor units. Stripe excludes Connect events and checks mode. Square checks location. Ordinary settlement retains exact amount matching. When a newly bound attempt fails its tenant or account-version check, even its exact-amount event is refused.
- Historic attempts have no credential-version evidence. Their established exact-amount path is preserved. They cannot enter the new amount-discrepancy workflow. Events following credential replacement require manual custody reconciliation. The system cannot reconstruct custody from a new credential version.
- Review creation reads the still-settled invoice and eligible attempt under an immediate SQLite transaction. The immutable record binds invoice, tenant, original payment reference, expected and received AUD cents, provider payment and checkout references, time and reason. One record per attempt and provider payment identity prevents redelivery from duplicating review. Ambiguous multiple associations remain fail-closed.
- A reviewer acknowledges, investigates, records uncertainty or resolves with no action. The current reviewer is the most recent recorded decision actor. Decisions use expected revisions and actor-scoped UUID replay receipts and preserve all earlier events. Direct updates, deletes and replacements are blocked by SQLite triggers. The system records actor, time and rationale. It exposes no subscriber or AI write access.
- Decisions invoke no settlement, provider, refund, allocation, transfer or credit command. Existing payments and invoices remain unchanged. If a provider returns a checkout but recording its local receipt fails, this invocation does not try another provider. A broader provider-uncertainty policy, retries across process loss and manual reconciliation of historical attempts remain open.
- The operator list is bounded to 50, prioritising unresolved cases. A durable case may be fetched by ID. Broader case pagination and reviewer delegation are deferred. The console preserves the command key on an unchanged in-place retry.

## Verification

The original SEC-02 C-3 probe and assertions remain byte-for-byte unchanged and passed on the baseline and candidate. The baseline receipt captures the historical differently sized attempt remaining created. The successor uses fake Stripe and Square transport responses and authenticated synthetic events, tests ordinary exact settlement, distinct amounts, invalid amounts, wrong currency, wrong account or location, tenant mismatch, replays, conflicting decisions and billing grant denial. It checks persisted invoice, refund and credit records for changes and exercises immutable decision history. Request overlaps were exercised within one application instance. Multi-instance operational qualification remains open.

- Node 22.22.0 and 22.23.5 focused selection passed 16/16 on each runtime. The selection includes the BE-02 successor, accepted platform payment and ENG-05 corrections and current route inventory.
- Pinned Chromium console regression passed 16/16 at 1440px and 390px. This checks the existing Revenue view loading and UI regressions. Decision controls with populated records were exercised through the API, not through a browser workflow.
- Two initial SQL fixture and placeholder failures are recorded. Full qualification remains blocked by 9,371,648 durable scratch bytes against the existing 536,870,912-byte minimum. Focused fixtures are isolated on shared memory. Hosted CI was not triggered.

```bash
TMPDIR=/dev/shm node --test scripts/{be02-payment-reconciliation,platform-pay,eng05-corrections}.test.mjs qa/programme/current-route-inventory.test.mjs
TMPDIR=/dev/shm node --test --test-name-pattern='C-3:' docs/programme/evidence/sec02/sec02-probes.test.mjs
PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright TMPDIR=/dev/shm node scripts/test-console-platform.mjs
```

## Changed files and handover

- Runtime and presentation: src/platform-pay.js, src/platform-payment-review.js, src/server.js, office/console-platform.js.
- Synthetic successor: scripts/be02-payment-reconciliation.test.mjs.
- Programme: this report, outstanding requirements register, capability matrix, SHA256SUMS.txt and evidence/be02 containing baseline, initial failures, candidate, two runtime and browser receipts.

Keep BE-01 unkeyed and all-writer command qualification, post-commit notification reliability, tenant export completeness, P1 and legal holds, D1, D2, ACT-LT, V-10, V-11, PRG08 and O4 open. Preserve every existing activation gate. Founder, AI Workforce and Showroom remain unpublished.

Recommended next bounded assignment is provider credential-version custody and historical attempt reconciliation, using synthetic rotation and uncertainty fixtures. Any financial remedy requires a separately scoped and authorised command and independent acceptance.

[SEC-02 acceptance](CLAUDE-SEC02-TARGETED-SECURITY-CLOSURE.md) · [BE-01 dispositions](OPRUN-BE-01-BACKEND-SECURITY-FINANCIAL-INTEGRITY-COMPLETION.md)
