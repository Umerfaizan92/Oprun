# ENG-06 consolidated engineering integration

ENG-06 prepares a candidate for central acceptance under Protocol V2.1. SEC-02 is accepted for ENG-05. Combined-candidate and release qualification remain open.

## Provenance and merge

| Input | Verified publication | Tested executable |
| --- | --- | --- |
| ENG-02 common baseline | `cbdae1f9f80051897338509f8e35a41193e1cef6` | `2206305320558ff3341121b0f28b6969a0263ef3` |
| ENG-03 | `e2c1d892cfc5c2886800e9b8774e4f3caa100374` | `2c3b4420829bb4e4316497103f907187bf247a3c` |
| ENG-04 | `58eeaf7a000af24cd7b5c5765cb668b80ed0d948` | `b33ad1f6179adf10d21b1bdb6d180c334ca5ca1c` |
| ENG-05 | `8910fc4987fdef8aa2e95b7b790e5e764e2c9f2e` | `d154e08b34a7d00ab9ed9147f6e0ffb017960bb6` |

`24c3443ed6af1a6ec5aea2199d598959bbc2d735` merges ENG-04 directly into ENG-05. ENG-03 is already an ancestor of ENG-04 and was integrated once. GEM-01 preservation `dfba5103a2497d524ef32fbbc305f49ee6cdbc75` is in that ancestry. The original attachment checksum remains `e82e9896c48364ff3cf0c235aa1c52fb11312094c1608bcdd48bf86d7d3ac969`. Input branches were resolved remotely and each tested executable matched the corresponding publication across application and verification paths.

| Conflict | Resolution |
| --- | --- |
| `.claude/project-memory/PROGRESS.md` | Preserved both branches' entries, including the SEC-01 failure and ENG-03 disposition. |
| `SHA256SUMS.txt` | Regenerated from the integrated tree. |
| Runtime | No overlapping divergent runtime changes. Blob-by-blob comparison verified the union of the input trees. |

The only code-shaped ENG-06 refinement is a test. Original reports, SEC-01 evidence, historical failures and the GEM-01 specification are carried forward. The programme register and reliability map record the provisional dispositions and remaining blockers. [Input inventories and runtime comparison](evidence/eng06/) · [Changed files](evidence/eng06/changed-files.txt)

## CP108 isolation disposition

The CP108 assertion is byte-identical. Its substring scan matches D2's authorised reference to its own SQL file, so the historical ENG-04 contracts result remains 11/12. The proposed successor checks tracked source, application SQL, scripts, workflow and deployment configuration. It permits exact declaration and local DDL references for each isolated library and its own internal table vocabulary. Negative fixtures cover both registry imports, direct startup SQL, deployment wiring, application Finance calls, a moved self-reference and additional self-references. It also checks the C04 foundation. This static guard supplements the functional isolation tests and runtime comparison. It has no independent acceptance yet.

## Verification

Tested candidate `80a3894eef168ec1c2d182be2768f48e7515349d` on Node 22.22.0. The commit carrying this report is the publication on `codex/accelerated-consolidated-integration-06`. The branch publication is verified by remote readback at handover.

Security 21/21 (ENG-02 7/7, SEC-01 6/6, ENG-05 8/8), production AI 2/2, adaptive corrections 3/3, harness and route inventory 3/3, and foundations and Finance 46/46 including the two isolation successor checks. Manifest and secret scans passed. The unchanged contracts profile returned 11/12 with only the preserved CP108 static assertion failing. The successor passed separately. The tested durable scratch receipt records 43,630,592 bytes free against the 536,870,912-byte minimum.

Durable `/tmp` was below the 512 MiB minimum. Full 73-check and 74-check qualification was not attempted. Node 22.23.5 integration qualification and hosted CI remain outstanding. Exact commands, runtime, available bytes, commit receipts and exit codes are in the evidence. [Verification launcher](evidence/eng06/verify.sh)

## Remaining gates

Independent acceptance of the CP108 successor and separate release acceptance remain pending. ENG-04 platform authority, custody, restore and applicability remain deferred. ENG-05 hosted CI, historical OAuth migration, shared transport authority, provider account-version custody, historical payment reconciliation, notification recovery, callback configuration, sandbox and multi-instance refresh qualification, backup custody and restoration remain open. D1, programme D2, P1 and P1-C03-EXPORT, PRG08, O4, E19, ACT-LT, V-10, V-11 and all earlier activation and release dependencies are preserved. [Outstanding requirements](OPRUN-OUTSTANDING-REQUIREMENTS-REGISTER.md) · [Reliability dependencies](OPRUN-LONG-TERM-RELIABILITY-DEPENDENCY-MAP.md)

## SEC-02 central coordination update

The central coordinator finally accepts ENG-01, ENG-02 and ENG-05 as engineering. SEC-02 publication `c69024bc856c4c5fe1839e79dd1e41d26b4896eb` was verified against `claude/targeted-security-closure-sec02` and merged into ENG-06. It leaves the integrated executable and historical CP108 assertion unchanged. The report, independent probes, receipts and initial failures are preserved byte-for-byte. [SEC-02 report](CLAUDE-SEC02-TARGETED-SECURITY-CLOSURE.md) · [Evidence](evidence/sec02/)

On the exact ENG-05 executable `d154e08b34a7d00ab9ed9147f6e0ffb017960bb6`, both Node 22.22.0 and 22.23.5 passed full 73/73, manifest 74/74, security 21/21, production AI 2/2, adaptive 3/3, harness and route inventory 3/3 and independent probes 3/3. These results belong to ENG-05. The integration receipts above remain the ENG-06 evidence. S2-O1 through S2-O3 are recorded in the outstanding requirements register and deferred.

At this update the durable `/tmp` preflight measured 43,630,592 bytes free against 536,870,912 required. No full verification was launched. Hosted CI, full dual-runtime qualification of ENG-06, independent review of the proposed CP108 successor and all production activation gates remain open. [Coordination receipt](evidence/eng06/sec02-coordination.txt)
