# ENG-03 ordinary business tax and commerce foundation

Baseline `cbdae1f9f80051897338509f8e35a41193e1cef6`. The [scope commit](evidence/eng03/scope.md) preceded implementation. The frozen tested commit is `2c3b4420829bb4e4316497103f907187bf247a3c`. The commit carrying this report is the publication on `codex/accelerated-commerce-foundation-03`. The [changed-file inventory](evidence/eng03/changed-files.txt) spans the baseline through publication.

## Source requirements and financial boundaries

- CP048 (`dd0c6229dd215867e8717c3df5c063ea77fe699c`) defines C04-01–18. The accepted archive (`f37f3555d5bdbc3a99bfadb71f6c473e244bc073`) preserves R06 tax invoice and mixed supply research and R09 limits on carrying tax rules across jurisdictions. Its claims remain research inputs. The fixture does not encode thresholds, jurisdictional rates, retention periods or rules for particular products.
- CP066 preserves observed purchase cost separately from GST, recoverability and valuation. Existing Finance retains issued ruleset and party snapshots, C02 issuance checks and incomplete-cost reporting. The established payment precision contract retains its ledger and provider conversion conventions. None of these paths changed.
- The ENG-01 outstanding register and CP103 keep release gates open. SEC-01 and GEM-01 retain their existing file and review boundaries.

## Implemented and tested in isolation

| Requirement | Foundation |
| --- | --- |
| C04-01–04, 14–15, 18 | Tenant and entity scoped profiles capture dated registration, jurisdiction, currency, accounting basis and evidence references. Adjacent revisions require a current expected revision and a later effective date. A synthetic authority resolver controls owner and authorised accountant access per action and before command replay. |
| C04-04–07 | Supply lines distinguish taxable, GST-free, input-taxed, outside-scope and unresolved. Missing line evidence, unresolved registration and incomplete mixed or composite review prevent snapshot creation. A composite fixture requires one agreed treatment. |
| C04-09–10 | Preview selects the profile effective on the supplied date. Snapshots freeze that exact profile and the reviewed inputs and outputs. Integer arithmetic uses currency-native minor units and explicit line-level half-up fixture rounding. Currency and profile changes leave original snapshots intact. |
| C04-11 and D2 | Review-only credit or adjustment evidence references an original snapshot in the same tenant, entity and currency. Purchase evidence records the supplier, source document and line, movement, quantity scale, stated currency and observed cost. Amount basis, tax and valuation remain explicitly unresolved. |
| C04-13 and 17 | The immediate transaction records command identity and immutable evidence together. Exact authorised replays return the original result and changed commands under the same key conflict. SQL guards protect history from update, deletion and replacement on the fixture connection. |

The module opens only a fresh in-memory database. It has no application route, startup registration or connection to Finance. Existing totals and issued documents are preserved. The fixture neither posts cost or input tax nor grants tax invoice, accounting, settlement, refund or lodgement authority.

## Deferred requirements and decisions

- C04-08 healthcare and third-party applicability needs separate approval. C04-12 payment and refund reconciliation stays within SEC-01 and existing payment ownership.
- C04-14 production accountant appointment, authentication and permission design and C04-15 ordinary export policy are open. Provenance identifiers and classifications are synthetic assertions. Production source applicability, composite treatment, jurisdiction selection, date semantics, rounding scope and reassessment rules require approval.
- C04-16 requires a separately approved schema, historical invoice association, legacy mapping, restore and reconciliation design. The in-memory ledger makes no persistence or restore claim. No legacy invoice classification is inferred.
- D2 needs authoritative purchase classification and recoverability, accepted valuation, lot, FX and rounding policies and approved ledger integration. Existing observed product cost and incomplete-cost reporting retain their meaning.
- D1, D2, P1, P1-C03-EXPORT, PRG08, O4, E19, ACT-LT and V-10/V-11 remain open. ENG-01 hosted CI qualification and independent SEC-01 review are preserved. No production release gate is closed by this package.

## Verification

The [launcher](evidence/eng03/verify.sh) records exact commands. The evidence directory contains per-runtime exit receipts and output. An [initial focused run](evidence/eng03/initial.txt) caught an INSERT placeholder mismatch before the tested commit. The corrected [focused rerun](evidence/eng03/rerun.txt) passed all six cases.

Both Node 22.22.0 and 22.23.5 passed the financial and currency selection (41/41, including the six added cases), programme contracts (12/12), harness (3/3), live verifier selection (54/54), checksum and secret scan. These are separate selections. The full run preflight exited 2 with 43,999,232 bytes available at durable /tmp against 536,870,912 required. Full plain and manifest builds were not executed.

Full verification in a qualified environment requires the established durable scratch and pinned fixtures. On each supported Node runtime, run:
```sh
OPRUN_RECEIPT=/absolute/new/full.json node scripts/engineering-check.mjs full
OPRUN_RECEIPT=/absolute/new/manifest.json node scripts/engineering-check.mjs manifest
```
