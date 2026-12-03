# BE-04 financial recovery candidate

Verified BE-03 starting ref `fec0d52d9ca92859cd090df3471714ef64504a3c`. Isolated branch `codex/be04-financial-recovery-20261203`. No conflicting reservation appeared in the inspected coordination records. Tested executable fixture commit `87e289740c149ac4bc3b2597101ed91f9580e0f3`. The publication commit containing this report adds documentation, verification receipts and checksums. The remote handover provides its exact verified SHA.

## Historical gate reconciliation

| Original requirement and probe | Accepted policy direction | Named successor |
| --- | --- | --- |
| SEC-02 C-3 included automated settlement of an exact-amount historical attempt without a credential version. | Current signing configuration cannot establish historical ownership. Unbound attempts stay unchanged pending independent evidence. | BE-03 SEC-02 successor refuses settlement on historically unbound Stripe and Square attempts. BE-04 execution on a historical checkout goes to reconciliation without changing the invoice. |
| Platform payment fallback test expected a different provider to be tried after a Stripe 500. | A provider error can conceal accepted external work. A durable hold fences another dispatch until the outcome can be established independently and approved. | BE-03 Stripe and Square hold and lost-client-response cases. BE-04 authenticated non-execution and failed approval persistence cases. |

Original source blobs are preserved byte-for-byte and the BE-03 original failures remain in place. No historical assertion was removed, disabled or replaced in a mandatory gate. Central still needs to approve the gate configuration for the successor where it intentionally differs.

[Historical source preservation](evidence/be04/historical-preservation.txt) · [BE-03 baseline historical probes](evidence/be03/historical-be02.tap) · [BE-03 historical failures](evidence/be03/historical-be03.tap)

## Evidence and hold policy

The isolated SQLite fixture accepts canonical Ed25519-signed provider statements using a synthetic independent verification-key directory. A statement binds provider, account, credential version, tenant, invoice, checkout and payment references where applicable, exact positive integer AUD cents, outcome, provenance, timestamp and event identity. A historical row needs a known checkout before a signed statement can establish an association for review. Operator assertions and unsigned artifacts establish no authority. Stale, future, malformed, foreign and misbound statements are refused. A conflicting authenticated statement blocks progress. An authenticated unresolved outcome remains held.

A trusted synthetic human investigator records a rationale against a particular evidence hash and invoice snapshot. A distinct authorised human approver must present the current revision and rationale. Approval rechecks evidence freshness and signature, signer and account status, credential version, invoice scope, amount and unchanged invoice state. The fixture uses a 15-minute freshness window. It is a test policy parameter pending operational review. An immediate transaction commits the decision and resulting state together. The durable command key returns the original receipt on a matching retry, rejects changed input and cannot overwrite the append-only history.

Only verified non-execution of an unsettled held invoice permits the synthetic released state. Verified execution proceeds to reconciliation. No decision path calls a provider or mutates invoice, refund, credit, allocation or settlement records. The fixture expressly refuses an application database with the platform invoices table and has no application entry point, route, startup installer or activation flag.

## Customer and operator recovery

The existing customer checkout route continues to report that a held payment requires billing reconciliation. Oprun Central retains its scoped BE-03 holds, history and custody status. This checkpoint does not connect synthetic approvals to those live interfaces. The original checkout URL is unavailable if the checkout response was lost before receipt persistence. Recreating a checkout would bypass the hold, and a manually entered URL cannot establish ownership. A future independently accepted, read-only provider lookup would need precise account version, checkout identity, URL lifetime, tenant-bound delivery and ownership proof. Until then the hold remains and operator evidence stays private.

## Verification and inventory

Focused verification passed 13/13 on each of Node 22.22.0 and 22.23.5. The final TAP receipts cover valid Stripe and Square evidence, wrong account and tenant, rotation and revocation, stale and conflicting evidence, missing proof, execution and non-execution, self and AI approval refusal, revision conflicts, concurrent SQLite approvals, replay after reopening, interrupted persistence, unchanged financial state and the named BE-03 and BE-02 regressions. Both runs used isolated synthetic fixtures. Full qualification remains blocked by 9,371,648 available durable bytes against 536,870,912 required. Hosted CI was idle.

```bash
TMPDIR=/dev/shm node --test scripts/{be04-financial-recovery,be03-provider-custody,be02-payment-reconciliation}.test.mjs
```

- Engineering files are `scripts/fixtures/be04-recovery.mjs` and `scripts/be04-financial-recovery.test.mjs`.
- Publication files are this report, the outstanding requirements register, the product capability matrix, `SHA256SUMS.txt` and the receipts under `docs/programme/evidence/be04/`.
- No application interfaces were changed. Production recovery activation needs independent acceptance and explicit Owner approval. External ledger provenance, restoration of lost references, real human identity and revocation qualification and hosted integrated verification remain open.

Recommended next bounded assignment is an isolated P1 and D1 privacy, retention and authentication evidence package. Inventory sensitive evidence and trusted writers, exercise direct-route and revocation boundaries with synthetic records and document legal-hold and financial-preservation policy gaps without inventing retention durations. Preserve D1, D2, P1, P1-C03-EXPORT, PRG08, O4, ACT-LT, V-10, V-11 and every existing qualification gate. Founder, AI Workforce and Showroom remain unpublished.
