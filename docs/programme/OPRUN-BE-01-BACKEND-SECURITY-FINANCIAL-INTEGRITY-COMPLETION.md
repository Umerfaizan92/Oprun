# BE-01 backend security and financial integrity

## Provenance

Accepted and remotely verified INF-02 baseline `58802c731e640b40f9e5fcecde8b2dd64b6d7606`. Tested commit `ff7ac2b6f49ca5bbe39f01db88d806337d57ddf4`. Branch `codex/be01-backend-security-financial-integrity-20261203`. No conflicting BE-01 reservation was found in the checked refs and coordination records. The publication commit containing this report adds documentation, receipts and checksums. Its full SHA is recorded in the remote handover.

## Requirement dispositions

| Requirement | Disposition and evidence |
| --- | --- |
| S4-O2 duplicate quotations | Corrected for keyed enquiry-to-quote commands. The normal workspace form supplies a UUID and keeps it for a retry of unchanged values in the open form. Identical submissions with that key return one quote ID and the original exact-cent result. Intentional requoting remains available under a new key. Legacy callers sending no key remain compatible and can still duplicate a submission. |
| E19 legacy stock idempotency | Corrected for the keyed ordinary movement route used by the existing stock form. Live tenant and job checks stay in the request path. No-key calls retain legacy semantics. No changes to stock history, precision, enrolment, location policy, reservations or fulfilment. Cross-process workload and all-writer qualification remain open. |
| P1-C03-EXPORT | Corrected HTTP 500 in the reproduced fixture. The failure was triggered by an incompatible workspace configuration payload on a historical revision. Ordinary JSON and single-table CSV export remain available. The affected revision retains approval metadata and reports unsupported payload status while omitting raw configuration and metadata. Historical records are preserved. C03 evidence remains excluded and regulatory export completeness is unqualified. |
| S2-O2 differently sized additional payment | Open. Verified the current Stripe and Square paths require exact invoice amount before existing paid-attempt review. The SEC-02 historical probe records the existing behaviour. A follow-up should admit an independently bound positive minor-unit discrepancy into review only for already settled invoices, with a named successor for the SEC-02 observation and independent review. |
| S2-O3 discrepancy resolution | Open. Existing operator attention identifies the attempt. A resolution contract needs scoped authority, append-only dispositions, conflict/replay handling and provider reconciliation evidence. No payment, refund, credit or invoice changes were made here. |
| D1 authentication and trusted writers | Open. Existing server authentication, team grants, business membership, platform and subscriber separation, and route-level authorisation are preserved. Verify production writer inventory, revocation and audit scope before activation. |
| D2 purchase tax and valuation | Open. Requires reviewed accounting policy and specialist authority. Existing tax and currency calculations remain in force. |
| P1 privacy, deletion and retention | Open. The export correction is bounded. Review legal hold, anonymisation, record preservation and receipt retention before operational acceptance. No new retention durations or real deletion. |
| PRG08 reliability and security | Open. Preserve full dual-runtime qualification, provider reconciliation, independent backup custody, quarantined restore, tenant accounting, bounded streaming and telemetry gates from INF-01 and INF-02. |
| ACT-LT transaction availability | Open. Existing 3/4 CP102 outcome and timeout remain on record. No worker identity changes or benchmarks. |
| V-10 and V-11 | Open. Human review quality and real-route writer coverage need independent evidence. AI approvals and agency boundaries remain unchanged. |

The two command paths use SQLite receipts keyed by authenticated tenant, actor, operation and UUID. The normalised request hash covers the resource and inputs. The direct business effect and receipt are committed together. Key conflicts return 409. Existing server permission checks execute on every request. Receipt lookup does not grant access to another actor or tenant. Quotation notification and audit dispatch remain after the financial commit and are attempted only for the new request. The package does not provide an exactly-once guarantee for post-commit notification delivery. Stock audit is recorded with the stock movement. No raw command inputs are stored in receipts.

## Verification

- Baseline reproduction showed two HTTP 201 responses with distinct quote IDs for a single key, and stock rising from 3 to 6 when replaying the same keyed stock input. Independent CP105 diagnostic reproduced 500 for populated C03 and 200 on empty or absent C03 schema. Candidate diagnostic returned 200 in each case.
- Synthetic loopback tests cover overlapping quotation and stock HTTP requests, replay after a simulated lost response, key conflicts, malformed keys, foreign tenant refusal, unchanged affected-row counts, quote minor-unit totals, partial JSON and CSV export and private evidence exclusion. Overlapping requests were tested within one app instance. SQLite immediate transactions serialise receipt and write operations. A multi-instance workload was not qualified.
- Focused suites passed 22/22 with zero skips on Node 22.22.0 and 22.23.5. This included existing pipeline, formal quotation, access/export, workspace revision, platform payment and ENG-05 correction checks. Full verification was blocked by 9,371,648 free durable scratch bytes against the existing 536,870,912-byte requirement. Focused tests used isolated shared-memory fixtures. No hosted CI job was requested.

```bash
TMPDIR=/dev/shm node --test scripts/{be01-command-integrity,pipeline,one-quote-flow,saas-platform,workspace-configuration,platform-pay,eng05-corrections}.test.mjs
TMPDIR=/dev/shm node docs/programme/evidence/c105/export-probe.mjs "$PWD"
TMPDIR=/dev/shm node docs/programme/evidence/be01/duplicate-baseline-probe.mjs /dev/shm/inf02
```

## Changes and handover

- Runtime: saas/workspace-pipeline.js, src/pipeline.js, src/saas-platform.js, src/legacy-command-receipts.js and src/workspace-configuration.js.
- Regression: scripts/be01-command-integrity.test.mjs.
- Publication: this report, updated outstanding requirements and product capability matrix, SHA256SUMS.txt and evidence/be01 containing the two Node TAP files, two export probe receipts and baseline duplicate probe source and receipt.

Recommended next bounded assignment is payment discrepancy review and resolution using synthetic Stripe and Square fixtures, preserving settled invoices, adding immutable operator dispositions and keeping uncertain provider effects out of automatic retry. Carry all production qualification and activation blockers forward. Founder, AI Workforce and Showroom publication gates remain closed.

[SEC-02 independent acceptance](CLAUDE-SEC02-TARGETED-SECURITY-CLOSURE.md) · [SEC-04 independent acceptance](CLAUDE-SEC04-CONSOLIDATED-OPERATIONAL-ACCEPTANCE.md) · [PRG08 release gates](PRG08-PRODUCTION-READINESS-2026-11-28.md) · [INF-02 completion](OPRUN-INF-02-INFRASTRUCTURE-RELIABILITY-IMPLEMENTATION-COMPLETION.md)
