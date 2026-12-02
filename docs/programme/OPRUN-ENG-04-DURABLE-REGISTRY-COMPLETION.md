# ENG-04 durable platform requirement registry

ENG-04 implements C03 Slice D2 Boundary A as an isolated synthetic fixture. The authorised baseline is `e2c1d892cfc5c2886800e9b8774e4f3caa100374`. CP109 `eb1b7b5025c1ccdc99748b8befecb30ea4c741dc`, ENG-01 `a8fd64356eae53acdd76471d264d2f9a727e5c76` and ENG-02 `cbdae1f9f80051897338509f8e35a41193e1cef6` precede it. The branch continues the previously published blocker `1436ada5ee06ad43278ea182b366d6f284fccaa5`. SEC-01 and ENG-05 remain on separate branches.

The Gemini-returned document supplied through the central coordinator is preserved unchanged at `dfba5103a2497d524ef32fbbc305f49ee6cdbc75`. Its 32,100 bytes were compared with the attachment after fetching the remote commit. SHA-256 is `e82e9896c48364ff3cf0c235aa1c52fb11312094c1608bcdd48bf86d7d3ac969`. Sections A–J, proposed SQL and ND2-01–ND2-12 are present. [Preserved specification](GEM-01-C03-SLICE-D2-ARCH-SPEC-V2.md) · [Provenance receipt](evidence/eng04/source.txt)

Tested executable `b33ad1f6179adf10d21b1bdb6d180c334ca5ca1c`. The commit carrying this report is the publication on `codex/accelerated-durable-registry-04`. [Changed files](evidence/eng04/changed-files.txt)

## Engineering refinements

| Item | Implemented Boundary A contract |
| --- | --- |
| GEM-F01 | The latest publication or withdrawal determines coverage. Withdrawal ends coverage even if earlier publications were never explicitly withdrawn. A queued draft preserves current coverage until publication or withdrawal. |
| GEM-F02 | The factory creates a private scratch directory under `/tmp` and a dedicated ledger. Reopening requires its fixture ticket, directory and file ownership, device and inode, random ledger identity and exact SQLite schema. It validates an existing file before opening it for writing and refuses caller paths or connections. |
| GEM-F03 | Every state read and mutation requires an affirmative synthetic recovery verifier result bound to ledger, stream, head and full ordered-history digest. No missing callback or database marker grants access. Ticket and witness are test fixtures. |
| GEM-F04 | Only `synthetic` source records using the reserved fixture namespace are accepted. The factory has no official-custody hook. A digest identifies captured synthetic bytes. |
| GEM-F05 | Strict canonical scope, date or timestamp validation rejects malformed or missing fields. Optional values require explicit nulls. Instrument mode requires an instrument and transition code. Unresolved drafts cannot publish. No date applicability evaluator is wired. |
| GEM-F06 | A fresh post-withdrawal draft and its amendments must cite the exact latest withdrawal event. Publication binds the draft rather than the old publication, and records a supersession only when coverage was active. |
| GEM-F07 | Publish, abandon and withdraw preserve the exact targeted canonical specification, source snapshot digest and replacement reference as separate immutable events. |
| GEM-F08 | The synthetic resolver rechecks current platform capability on every operation. Review records bind actor, session epoch, active time-limited competence, explicit no-conflict declaration and attestation. SQL checks event roles, lineage, references and reviewer evidence shape. The trusted service validates the witness and canonical payload. |
| GEM-F09 | Withdrawal must come from a competent reviewer distinct from the publisher. A contributing author may cancel an open draft with an author reason. A stand-alone reviewer abandonment requires an independent reviewer and attestation. Automatic paired abandonment inherits the independent withdrawal decision. A future emergency suspension should restrict use without creating or restoring coverage and requires separate approval. |
| GEM-F10 | Immediate writes check the expected head or active publication. Queued abandonment and withdrawal share one transaction, with a deferred same-stream FK and matching decision attribution. Tests cover stale commands, independent writers, second-append rollback and subprocess interruption. |

Database protections apply on the isolated trusted writer. They do not authenticate arbitrary connections or protect against unrestricted database administration. Restore fencing is exercised with synthetic witnesses. External verification, real restore custody and production reconciliation remain unqualified.

## ND2 acceptance

| Cases | Exercised outcome |
| --- | --- |
| ND2-01–05 | Tenant roles and payload identifiers refused. Role matrix, original and intermediate contributors, same-publisher withdrawal, invalid attestation and expired or revoked competence refused. Direct SQL independently checks author separation and same-publisher refusal. |
| ND2-06–07 | Unresolved and incomplete specifications refused for publication, with direct SQL cases for null and malformed enums. UPDATE, DELETE, REPLACE and UPSERT leave the historical row unchanged. |
| ND2-08–09 | Stale or impossible withdrawal and incorrect republication references refused. Withdrawal of a superseding publication leaves both older coverage and the queued draft inactive. A correctly referenced independently reviewed republication restores coverage. |
| ND2-10–12 | Official and non-fixture sources, missing or denying recovery verification, and application handles, paths and foreign schema attachment are refused. Dedicated file close and reopen preserves publication history. |

## Verification and qualification

The first development run exposed an arity mismatch in the direct SQL test stub. Its result and corrected reruns are retained. The final registry suite includes nine fixture tests and one current isolation successor.

On both Node 22.22.0 and 22.23.5, the D2 and current isolation selection passed 10/10, harness 3/3, manifest and secret scans. The unchanged contracts profile returned 11/12 on both runtimes. Its sole failure was the CP108 static inventory assertion detailed below.

The original CP108 static test remains byte-identical. Its substring scan matches the permitted D2 library's own DDL locator. The separately named successor permits each library's exact self-reference and checks deployment code for either registry. This current disposition is submitted for independent acceptance. Historical F1–F7 and all earlier evidence are preserved.

Full verification did not start. The established preflight exited 2 with 43,630,592 bytes available on durable overlay-backed `/tmp`, below 536,870,912 required. Small registry tests used actual temporary SQLite files in `/tmp`. Shared memory was used for unrelated focused harness scratch only. Full and manifest profiles remain open on both Node versions. [Initial launcher](evidence/eng04/verify-initial.sh) · [Final launcher](evidence/eng04/verify-final.sh)

D1, programme D2, P1 and P1-C03-EXPORT, PRG08, O4, ACT-LT, E19, V-10, V-11, V3-1, V3-2, H-1, L-1 and existing release dependencies remain open. Operator authentication, official source admission, specialist verification, external custody, production recovery, tenant applicability adapters, reviewer routes and operational workforce eligibility remain deferred.
