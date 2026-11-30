# Checkpoint 069 · C02 remedy history and reacceptance preparation

The base is publication `61a650a6e7b6cecd0cb7f09c0a601445875f7d88`, with executable `130e7ecdbdb755cbfc4c4e82f7f8c0470587b1da`, independent reviewer `9439df7b1e92f06e25235b3df2b6efe1c1d34726` and accepted baseline `581198f6641c0c710ee0a3c4cb49afa2825a664b`. CP068 recorded 243 executions, 237 unique tests, 242 passes and one approved historical failure per runtime. It also recorded eight focused tests and five browser checks per runtime, 73/73 standard and 74/74 manifest build checks, and 66 module checks. These counts overlap. The stale quote-link error contract failed initially and was corrected. The intervening launcher exited 127 and its overwritten output is unavailable. See the unmodified CP068 receipt.

## E6 implementation

Exact table and trigger DDL is in `src/c02-remedy-v5.sql`. The installer runs in its existing private immediate transaction. It validates the exact v4 definitions, checks integrity and foreign keys, and validates case keys, safe revision numbers and bounded text. It replaces the version marker, creates the history objects, inserts one snapshot per existing case at its existing revision with actual recording time and actor `system:c02-v5-migration`, preserves the original installation timestamp, then verifies exact definitions, foreign keys and current text consistency before committing. Installation uses the existing migration connection fence and reenables both writer pragmas. Unknown or drifted definitions and invalid data abort. Earlier supported schema upgrade paths finish through v4 and v5 in the same transaction.

The immutable update and delete triggers reject changes to recorded text. The additional insert trigger rejects revisions at or behind existing history and requires the new row to match the tenant, current case revision and text. This also rejects conflicting replacements and UPSERT attempts. Creation and changed review text append inside the command transaction. Review with unchanged canonical text, escalation and resolution advance the case revision without adding text history. Receipt replay returns the original result without appending. A migration snapshot at a revision greater than one signals that earlier text is unavailable.

The existing owner-only, no-store case endpoint returns history, actor and time after revalidating read authority on the tenant. Authored and migrated rows are labeled in the existing case UI in English, Hindi, Urdu and Arabic. Exports use the existing allowlist, which omits the history table and private text. Command receipts and ordinary audit metadata contain only operational identifiers and state.

The new case reference uses SQLite's default NO ACTION. A case with history cannot disappear while its records remain. Organisation deletion must account for the chain of cases, orders and history. Restored backups contain the private text and require the same access and retention controls. PRG-08 P1 owns deletion, legal holds and retention policy. This change defines no legal holding period or automatic deletion.

## C2 proposal · durable commercial correction

Existing cancellation can release only an affected order's unfulfilled reservations. A new independently approved and accepted quote can then support an ordinary new order. For a durable correction link, propose two append-only tables:

- `c02_order_corrections(organisation_id TEXT NOT NULL, original_order_id TEXT NOT NULL, replacement_order_id TEXT NOT NULL, reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500), recorded_by TEXT NOT NULL, recorded_at TEXT NOT NULL, PRIMARY KEY(organisation_id,original_order_id), UNIQUE(organisation_id,replacement_order_id), CHECK(original_order_id<>replacement_order_id)) STRICT`. Both order IDs reference `c02_orders(organisation_id,id)`. The original and replacement quote IDs come from those immutable orders and must be distinct. This deliberately allows one direct replacement per original in this proposal.
- `c02_order_correction_lines(organisation_id TEXT NOT NULL, original_order_id TEXT NOT NULL, original_line_id TEXT NOT NULL, replacement_line_id TEXT NOT NULL, corrected_atoms INTEGER NOT NULL CHECK(corrected_atoms>0), PRIMARY KEY(organisation_id,original_order_id,original_line_id), UNIQUE(organisation_id,replacement_line_id)) STRICT`. Tenant-qualified references bind the correction and both lines. An insert trigger checks original and replacement line ownership through the parent correction row. The quantity must fit the original cancelled, undelivered remainder, use the same stock unit where applicable, and fit the replacement line. Existing fulfilment and reservation records supply the evidence for these checks. Service evidence and activity identity stay with the original line.

Prohibit reuse and cycles with a recursive existence check under an immediate transaction before inserting the link. Freeze both relationships with insert conflict, update and delete guards. Revalidate tenant, owner and both expected revisions before mutation or receipt replay. Any remaining reservation release must use existing guarded transitions and keep its evidence on the original. Issued invoices, recognised service, stock movements and payments stay attached to their original orders. Record the link, line mapping, actor, actual timestamp and receipt in one transaction. After restore, revalidate both references and cumulative corrected atoms, then use the existing receipt to prevent duplicate effects. A repeated or split replacement of one source line requires a separate allocation design. No runtime correction tables were added.

## C3 proposal · reconciliation contracts

| Conflict | Classification and decision |
| --- | --- |
| Stale draft or changed seller settings before issuance | A. Refresh and review the exact draft. Correct current business or Finance settings through existing authorised paths, then retry with a new key. |
| Existing consolidated invoice | A. Retrieve and review the existing document and immutable mappings. Preserve issued evidence and use the existing explicit adjustment workflow where permitted. |
| Prior deposit, progress invoice or conflicting prior billing | B. Require an approved allocation against the exact issued document, billing line, payment and original commercial line. A cash receipt alone establishes no allocation. |
| Fixed commercial discount with a partial quantity | B. Require explicit supported minor-unit discount evidence and approval. Preserve the original negotiated discount and cap total allocations. |
| Changed historic ruleset or missing purchase evidence | C. Require C04 review of ruleset, effective date and valuation. Preserve posted tax and the recorded 90-cent cost evidence. |
| Missing, foreign, contradictory or ambiguous evidence | D. Refuse the operation. |

Propose an immutable reconciliation header keyed by `(organisation_id,id)` with `order_id`, expected order revision, authorising actor, actual timestamp, reason and exact evidence hash. Propose immutable child allocations keyed by `(organisation_id,reconciliation_id,ordinal)` with `source_line_id`, `prior_invoice_id`, `prior_invoice_line_id`, optional `prior_payment_id`, billed atoms, allocated minor units, discount minor units, currency, ruleset ID and effective date. All entity references must be tenant-qualified. Include a unique source-document allocation key and require each line to bind through an existing source mapping, or separately verified historical evidence. A prior payment ID may be used only when associated with that issued invoice in the same tenant and currency. Reject cumulative allocations beyond original quantities, evidenced paid amounts or available discount. Use existing currency rounding and original scale, with any residue recorded as explicit evidence before approval.

The command must take an immediate transaction, check authority, revisions, immutable prior documents, and prior mappings; rederive remaining quantities and amounts; record explicit approval, allocations, immutable new invoice mappings and command receipt together; verify replay on the restored state. Existing issuance checks still apply. Until separately approved, C02 refuses these allocations. This proposal adds no credits, refunds, payments, tax adjustments or C04 runtime behavior.

## Service-path review and future startup

The work-order source inventory is in [the source review](PRG05C-C02-CHECKPOINT-069-SERVICE-INVENTORY.md). Service campaign segmentation now excludes product anchors for both recency and service titles. Preserve separation in receptionist context, job search, reminders and queued actions. Keep existing Finance and commercial-history access.

Continue to refuse app startup with populated C02 data. A future version 5 readiness gate must prove exact definitions and writer pragmas, valid accepted quotation revisions and snapshots, reciprocal associations, reservation and fulfilment parity, no stranded orders, private case/history consistency, complete authority and service-path coverage, explicit incomplete cost and GST reporting, and synthetic restore and replay. Central review, D1 external writer fencing, D2 purchase valuation, P1 retention and deletion, and O4 scalability remain required. This checkpoint does not activate C02.

### Proposed C3 allocation schema

This schema is a proposal for independent financial design review. It intentionally stores integer minor units and exact line quantities. `c02_fin_payment_tenant_key` would be checked against the actual Finance migration before adoption. Tenant and derived order ownership are revalidated in the receipt transaction.

```sql
CREATE UNIQUE INDEX c02_fin_payment_tenant_key ON job_payments(organisation_id,id);
CREATE TABLE c02_reconciliations (
  organisation_id TEXT NOT NULL,
  id TEXT NOT NULL,
  order_id TEXT NOT NULL,
  expected_order_revision INTEGER NOT NULL CHECK(expected_order_revision>0),
  resolved_invoice_id TEXT NOT NULL,
  recorded_by TEXT NOT NULL,
  recorded_at TEXT NOT NULL,
  reason TEXT NOT NULL CHECK(length(trim(reason)) BETWEEN 1 AND 500),
  evidence_hash TEXT NOT NULL CHECK(length(evidence_hash)=64),
  PRIMARY KEY(organisation_id,id),
  UNIQUE(organisation_id,resolved_invoice_id),
  FOREIGN KEY(organisation_id,order_id) REFERENCES c02_orders(organisation_id,id),
  FOREIGN KEY(organisation_id,resolved_invoice_id) REFERENCES tenant_documents(organisation_id,id)
) STRICT;
CREATE TABLE c02_reconciliation_allocations (
  organisation_id TEXT NOT NULL,
  reconciliation_id TEXT NOT NULL,
  ordinal INTEGER NOT NULL CHECK(ordinal>0),
  source_line_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK(kind IN ('previous_billing','deposit','fixed_discount')),
  prior_invoice_id TEXT,
  prior_invoice_line_id TEXT,
  prior_payment_id TEXT,
  evidence_key TEXT NOT NULL,
  allocated_atoms INTEGER NOT NULL CHECK(allocated_atoms>=0),
  amount_minor INTEGER NOT NULL CHECK(amount_minor>=0),
  discount_minor INTEGER NOT NULL CHECK(discount_minor>=0),
  currency TEXT NOT NULL CHECK(currency GLOB '[A-Z][A-Z][A-Z]'),
  ruleset_id TEXT NOT NULL,
  effective_date TEXT NOT NULL,
  PRIMARY KEY(organisation_id,reconciliation_id,ordinal),
  UNIQUE(organisation_id,evidence_key),
  FOREIGN KEY(organisation_id,reconciliation_id) REFERENCES c02_reconciliations(organisation_id,id),
  FOREIGN KEY(organisation_id,source_line_id) REFERENCES c02_lines(organisation_id,id),
  FOREIGN KEY(organisation_id,prior_invoice_id) REFERENCES tenant_documents(organisation_id,id),
  FOREIGN KEY(organisation_id,prior_invoice_id,prior_invoice_line_id) REFERENCES fin_lines(organisation_id,document_id,id),
  FOREIGN KEY(organisation_id,prior_payment_id) REFERENCES job_payments(organisation_id,id),
  CHECK((kind='previous_billing' AND prior_invoice_id IS NOT NULL AND prior_invoice_line_id IS NOT NULL AND allocated_atoms>0)
     OR (kind='deposit' AND prior_invoice_id IS NOT NULL AND prior_payment_id IS NOT NULL AND allocated_atoms=0 AND amount_minor>0)
     OR (kind='fixed_discount' AND prior_invoice_id IS NULL AND prior_invoice_line_id IS NULL
        AND prior_payment_id IS NULL AND discount_minor>0))
) STRICT;
```

Each evidence key represents an exact independently approved allocation and includes the original source line, kind, exact financial evidence identity and a stable allocation ordinal. The transaction enforces line-to-order ownership, issued-document kind, posted payment association, currency, and cumulative caps with tenant-qualified reads. It writes immutable mappings and receipts with the reconciliation records. Insert conflict, update and delete protections are required on both tables. Repeated correction of settled or previously allocated evidence needs another explicitly approved contract. Finance currently reports payment facts via `job_payments` and `moneyOn` in `src/finance/service.js:165–175`. The existing C02 refusal boundaries are `src/c02-finance-readiness.js:55–67`. Verify schema, reference order and replay on a disposable restored database before approving implementation.
