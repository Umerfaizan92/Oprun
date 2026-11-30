# Checkpoint 073 · B4 prevention and withdrawal design

C01 remains at `581198f6641c0c710ee0a3c4cb49afa2825a664b`. The implementation branch advanced by a fast-forward from `284802c88f4b299ea725c7042673f551f40cb545` to Claude's exact review `e749efb9e99ca9b710fa3b901bea17971080578f`. The CP072 reviewer files and historical assertions were preserved byte-for-byte. The historical reproduction runs the unchanged reviewer C5 case against `121979b1c90c277d9572202ae63ae6e2bc406844`.

## B4 · preventive guard

The Finance invariant must hold across all write paths that advance the reconciled order revision. In the correction command's immediate transaction, C02 checks the tenant-qualified active invoice connections of both orders before inserting anything or advancing either revision. Linked unissued invoices cause `409 C02_CORRECTION_UNISSUED_INVOICE`. The existing savepoint and outer receipt transaction apply, so the refusal records a deterministic command outcome and leaves order, stock, line, invoice and reconciliation evidence untouched. Issued original invoices remain intact and eligible for an otherwise legitimate ordinary correction.

## B4 · recovery requires an exact schema amendment

The exact v6 `c02_invoice_link_update` trigger admits only linked-to-cancelled updates. It also requires that the link's revision advance exactly one and that the actual cancelled document revision match it. Approval withdrawal must advance the document revision to prevent a request from a prior approval becoming eligible after reapproval. Advancing the document alone leaves its linked revision stale. Advance both and the exact v6 trigger rejects the transaction. Leaving both revisions unchanged creates an approval/reapproval ABA window. This is a change to the recognised schema contract. The existing v6 definitions and validator remain intact pending central approval of the following narrowly scoped amendment.

### Proposed exact trigger

Preserve the current guard for identities and cancellations. Add one allowed transition for an audited withdrawal. The recording command must append the hash-chained evidence before updating either record, using the same authorised immediate transaction and existing immutable command receipt. The command action is `withdraw_approval` in a strictly tagged `draft_invoice` payload, distinct from existing draft, approve and issue fingerprints. The trigger reads only evidence tied to the exact link and adjacent revisions. The audit mechanism cannot authenticate unrestricted external database writers.

```sql
CREATE TRIGGER c02_invoice_link_update BEFORE UPDATE ON c02_invoice_links
WHEN OLD.state<>'linked'
  OR NEW.organisation_id IS NOT OLD.organisation_id
  OR NEW.order_id IS NOT OLD.order_id
  OR NEW.invoice_id IS NOT OLD.invoice_id
  OR NEW.linked_at IS NOT OLD.linked_at
  OR NEW.invoice_revision<>OLD.invoice_revision+1
  OR NOT EXISTS(
    SELECT 1 FROM tenant_documents d
    WHERE d.organisation_id=OLD.organisation_id AND d.id=OLD.invoice_id
      AND d.kind='invoice' AND d.issued_at IS NULL AND d.revision=NEW.invoice_revision
      AND ((NEW.state='cancelled' AND d.status='cancelled')
        OR (NEW.state='linked' AND d.status='draft'
          AND d.approved_revision IS NULL AND d.approved_by IS NULL
          AND EXISTS(
            SELECT 1 FROM audit_logs a
            WHERE a.organisation_id=OLD.organisation_id AND a.entity_type='invoice'
              AND a.entity_id=OLD.invoice_id AND a.action='finance.c02_approval_withdrawn'
              AND a.event_hash IS NOT NULL
              AND json_extract(a.metadata_json,'$.order_id')=OLD.order_id
              AND json_extract(a.metadata_json,'$.previous_document_revision')=OLD.invoice_revision
              AND json_extract(a.metadata_json,'$.document_revision')=NEW.invoice_revision
          )))
  )
BEGIN SELECT RAISE(ABORT,'C02 invoice link cannot be changed'); END;
```

Require the exact v6 schema, refuse unexpected drift, replace the single trigger inside a private immediate schema transaction, then run exact schema, foreign key and integrity verification before commit and after reopening. The proposed validator identifies the old and amended contract by exact trigger SQL. The version marker and install timestamp can remain v6 if central approves this explicit revision policy. An old executable will refuse the amended trigger as drift. If central requires a distinct marker revision instead, authorise it separately. No runtime command or migration for this amendment is active.

The proposed command uses the existing Finance document action route and current application authority. It checks the active owner, session, tenant, Finance entitlement and receipt visibility. It requires both current revisions and the reciprocal tenant, work-order and customer association. It tests actual issuance evidence, status, child documents, any payment rows and work-order issued/paid evidence independently. It never compares the historical reconciliation revision to the current order revision and never checks the current sales rules as a precondition to withdrawing. It records the original approval actor and revision, and the authoritative matching `finance.invoice_approved` audit event identifier and timestamp, alongside withdrawal actor, actual time, reason and command identity. A missing or contradictory approval trail requires explicit review. The order revision remains unchanged because withdrawal affects only the document lifecycle. It updates the actual document and link revisions together, clears the live approval pointer, leaves all invoice lines and reconciliation allocations untouched and commits the audit and withdrawal receipt together. Replay revalidates authority. Abandonment then uses the updated revisions and unchanged C5 rules. Issued relationships and their allocation capacity remain untouched.

Before implementing, disposable acceptance must prove the revised trigger accepts only cancellation and a properly evidenced linked-to-linked withdrawal, including no unapproved linked updates and no revision rollback. The runtime acceptance must exercise stale approval recovery after correction or settings change, lost acknowledgement, audit linkage and replay after Litestream restore, and separate-process withdrawal/issuance, withdrawal/abandonment and duplicate withdrawal races. The owner UI should use the existing B3 request lifecycle and present abandonment only once withdrawal actually commits.

## Bounded refinements

- **E13.** Finance settings let an active owner confirm or correct the configured IANA time zone using the existing settings route. The confirmation is audited. The existing registration behaviour remains unchanged, including the Perth default where the registration path supplied no timezone. The screen labels a configured zone separately from one confirmed by an owner. Timezone-aware quote issue, acceptance and customer links continue to use local calendar dates with UTC fallback for invalid legacy data. Automation workflow cadence and facts also consume the organisation timezone, so owner changes affect future local periods. Existing timestamps, scheduled job instants and frozen commercial evidence are left intact. Other components with their own explicit or legacy default timezone remain unchanged.
- **E14.** Existing correction, fixed-discount and draft abandonment controls have English, Hindi, Urdu and Arabic translations. Inputs accept plain decimal notation with Arabic, Persian or Devanagari digits and the Arabic decimal separator. Grouping separators are refused. Quantities convert exactly to atoms. Currency uses whole or fractional major units according to the currency, with nonzero third decimal digits refused under the existing hundredths ledger. No financial calculation changed. Approval withdrawal controls are pending the schema decision.
- **E15.** The movement and owner stock forms retain an ambiguous key, retire it on a definitive structured refusal or successful response, and prevent concurrent submission in the same form. Legacy unenrolled stock does not gain durable receipt semantics from this UI change.
- **E16.** A booked, expired, withdrawn, superseded or accepted-but-unissued quotation receives a specific review reason when it is visible to the authenticated tenant. Already valid acceptance remains valid after the original offer date elapses. A reviewed-total mismatch retains the Finance refusal code and provides its own safe reason and guidance.

## F4 and CP071 clarification

F4 is approved only for Claude's original version-specific assertions and the precise differences in `docs/programme/evidence/c72/bounded-v6-successor.diff` and `docs/programme/evidence/c72/v5ind-successor.diff`. The exact successors are `c02-bounded-v6-successor.test.mjs` and `c02-v5-independent-v6-successor.test.mjs`. F1, F2 and F3 remain bounded to their earlier dispositions. CP067's assertion of the old defective behaviour failing against corrected CP068 remains historical evidence.

Append-only clarification to CP071. The quotation's frozen `prices_include_gst` basis remains authoritative. Current GST registration and currency are checked against the applicable frozen evidence.

## Release status

The populated-schema startup fence is still in place. Future readiness must distinguish an authorised recoverable approved, unissued invoice with a stale reconciliation revision from an inconsistent or corrupt billing identity, issuance or payment history. Neither authorises automatic withdrawal, abandonment, reclassification or repair. D1 external writer fencing, D2 purchase-tax valuation, P1 retention and deletion, O4 scalability and E5 deferral remain. B4 recovery and its independent acceptance are outstanding. No production migration, activation, live financial operation or deployment was performed.
