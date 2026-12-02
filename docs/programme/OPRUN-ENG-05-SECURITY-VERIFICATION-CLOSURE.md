# ENG-05 consolidated security and verification closure

## Provenance and scope

Remote SEC-01 review `773d3b04cee7b4f1064307fe642f6117a01d29b8` was read in full and adopted as the branch parent. The runtime baseline is the ENG-02 publication `cbdae1f9f80051897338509f8e35a41193e1cef6`. CP109 `eb1b7b5025c1ccdc99748b8befecb30ea4c741dc`, ENG-01 `a8fd64356eae53acdd76471d264d2f9a727e5c76` and ENG-02 tested commit `2206305320558ff3341121b0f28b6969a0263ef3` are ancestors in that order. The tested and published ENG-02 application trees match. SEC-01 contributes documentation, evidence, the manifest and programme progress only. ENG-03 and ENG-04 remain separate. Historical and independent tests are preserved. [SEC-01 review](CLAUDE-SEC01-CONSOLIDATED-SECURITY-ACCEPTANCE.md) · [Full changed-file inventory relative to SEC-01](evidence/eng05/changed-files.txt)

Tested commit `d154e08b34a7d00ab9ed9147f6e0ffb017960bb6`. The commit carrying this report is the publication on `codex/accelerated-security-closure-05`. The branch head is verified by remote readback at handover.

## Corrections

| Item | Implementation and effect |
| --- | --- |
| C-1 / E1 | `startServer` defaults to test and preserves caller `NODE_ENV`. OS-assigned loopback readiness requires exact `PORT=0`, connected IPC and a 64-hex token. Ordinary startup still uses the application listener. Positive tests exercise actual production callback host checks. Negative startup fixtures cover missing IPC, missing and malformed tokens, and a port value outside the harness contract. |
| C-2 / E2 | Required CI steps invoke commit-bound `security` and `production-ai` profiles alongside the existing harness and established full profile. Security includes the seven unchanged ENG-02 tests, the six unchanged SEC-01 tests, and the new correction tests. The AI profile selects the two unchanged independent PRG05A assertions. The established check inventories remain 73 and 74. |
| C-3 / E3 | Stripe and Square use their existing verified event and payment-attempt bindings. A verified payment for a different reference on a settled invoice marks the exact attempt `review` in a conditional write. The durable attempt supplies the operator's existing attention feed. The paid invoice, amount, settlement reference and first attempt are preserved. Duplicate and concurrent events cannot create a second review row or settle twice. No refund, credit or new payment is generated. Square requires a nonempty payment identity. |
| C-4 / E4 | Owned transport discards inherited Telnyx and enquiry SMS settings before applying the authorised subscriber SMS bundle, clearing Verify, connection, assistant and enquiry identifiers. Owned SMS retains explicit messaging profile and webhook key support. A named sender without an owned messaging profile is unavailable. Numeric senders can retain their provider-assigned profile. Platform and legacy transport boundaries retain their existing behaviour. |

New review records use the existing attempt identity and keep the existing settlement-reference representation. Historical ambiguous references and provider account-version custody remain reconciliation and release dependencies. The operator attention feed reflects durable review state through its existing access controls. No new production routes or manual review resolution workflow were introduced.

## Verification

The [launcher](evidence/eng05/verify.sh), context files, test logs and exit receipts preserve commands, versions and observed results. SEC-01's original reproduction and evidence are preserved. In the first ENG-05 run, the loopback Fetch client rewrote the supplied Host header. A native HTTP client confirmed the configured host, and the second run found that the legacy TikTok callback returns 503 when fixture credentials are absent. Updating the fixture expectation preserved the substantive distinction between an untrusted host and a trusted host with unavailable credentials. The third run passed the 15 focused tests.

On each of Node 22.22.0 and 22.23.5, the security profile passed 21/21 (ENG-02 7/7, unchanged SEC-01 6/6, ENG-05 8/8), the production AI pair 2/2, adaptive corrections 3/3, harness and route inventory 3/3, programme contracts 12/12, manifest and secret scan. The original SEC-01 process probe observed NODE_ENV=production on both runtimes. The established full preflight exited 2 with 43,683,840 bytes free at durable overlay-backed /tmp against the 536,870,912-byte minimum. Full and manifest profiles did not execute. Hosted CI was not run.

Full and manifest commands remain reproducible on both supported Node versions with the established dependencies, pinned Litestream and durable scratch:
```sh
OPRUN_RECEIPT=/absolute/fresh/full.json node scripts/engineering-check.mjs full
OPRUN_RECEIPT=/absolute/fresh/manifest.json node scripts/engineering-check.mjs manifest
```

## Remaining qualification

Central and targeted independent acceptance remain pending. Hosted CI qualification, historical OAuth token migration, legacy shared transport authority, provider account-version custody, historical reconciliation, notification recovery, production callback configuration, provider sandbox qualification, multi-instance refresh qualification, backup custody and restore remain open. Preserve P1, P1-C03-EXPORT, D1, programme D2, PRG08, O4, E19, ACT-LT, V-10, V-11 and all earlier release gates.
