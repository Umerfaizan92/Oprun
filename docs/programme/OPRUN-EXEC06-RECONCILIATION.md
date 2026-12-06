# EXEC-06 corrective reconciliation

Baseline: d6ac534dbf2dbe827ef24d5e73f38b7a85cb88f3. Tree: b40a6e68e4389c93536851344e52d9c748a4bca7. Corrective allocation: CENTRAL-116. Independent disposition: CENTRAL-114.

| Finding | Implementation and qualification |
| --- | --- |
| C114-F01 / EX5-F06 / OD-CONSENT-01 | The actual voice path records a scoped refusal and keeps transfer and non-recording fallback available. Recording, transcription and captured media intake are disabled when reviewed caller-language consent cannot be established. `exec06-strict-consent` exercises both previously failing paths. The repository contains no approved caller-language wording catalogue or authoritative caller selection linkage for a positive activation. |
| C114-F02 / R-2 / OD-PAY-01 | Additional distinct authenticated payments enter durable restricted review, including exact-amount payments. Historical discrepancy cases are preserved. Custody and console visibility are restricted. No automatic refund or settlement path is introduced. `exec06-payment-operability` and the receipt/payment successors cover durability and replay. |
| C114-F03 / R-1 | Restricted payment custody reports disabled, ready, incomplete or authorised re-save required. Before release, require ready for every enabled Stripe or Square configuration. Coordinate approved verification or re-save under the current integration key and account binding. Recheck readiness without displaying keys. Legacy fallback ciphertext and already stranded historical authorisations require separate review. No live settings changed. |
| C114-F04 | Historical receipt assertions #112 and #130 remain unchanged. The `platform-receipt-closure` successor verifies explicit authorisation before sender validation and queuing, including verified-owner refusal. Claude independently verified drift, suspension, revocation and ambiguous-authorisation refusal. |
| C114-F05 | Owner proposal plus authenticated exact-recipient confirmation, owner revocation, binding drift refusal and audited state supported by `exec06-receipt-recipient`. Capture and dispatch defaults remain unchanged. |
| C114-F06 | Historical 818-route assertion remains unchanged. Exact successor checks the isolated readiness declaration and its conditional registration. The only additional ordinary runtime routes are this allocation's authenticated recipient GET and POST, explicitly enumerated in the successor. |
| C114-F07 | The 168-file historical list stays intact. Current mandatory selection includes both isolation and scoped authority plus the four EXEC-06 test files. INT-03 at afecc7e is the sign-in appearance-before-platform authority. |
| C114-F08 | Independent browser gap remains pending exact pinned Chromium qualification. |
| C114-F09 | Hosted isolation, original ISO/STG definitions and original EXEC-04C fixture remain outstanding. |
| IND-06 suspension observation / OD-OA-13 | The same suspension transaction creates grant revocations across memberships. The existing authority suite adds independent writer, reactivation and fresh grant assertions. |

EX5-F01 through EX5-F09 remain distinct from C114-F01 through C114-F09. CENTRAL-116 confirms EX5-F06 against C114-F01. The authoritative definitions and mapping for EX5-F01–F05 and EX5-F07–F09 are outstanding. No ordinal equivalence is inferred. Historical tests, failures, accepted successors and gate dispositions remain reviewable.

Programme and review coordination remains on the isolated EXEC-06 branch. Preserve CENTRAL-111 receipts and the CENTRAL-114 independent archive and source evidence. Production and hosted isolation remain HOLD.
