# CP089A · Disposable worker identity validation

## A. Provenance and preservation

This branch starts at CP088A `dce435e0f2e9e556c2cca00c4fa7132efd56c187`, with addendum `bbaccda9a010caf5a2ffdb1bf5a959709212401b`, V2 `843768ea252675c0efcfef159b9433d8703c54e1` and engineering baseline `8703ca4d5c7355559cb2ebe08c4e19a1c2877bc3` in its ancestry. The [independent review](CLAUDE-PRG05C-C03-WORKER-IDENTITY-ADDENDUM-ACCEPTANCE.md) defines the experimental scope in §E. All fixtures use fabricated identifiers. The application, installers, historical tests and independent evidence were preserved.

## B–C. Environment and central decisions

Node 22.22.0 used SQLite 3.50.4 and Node 22.23.5 used SQLite 3.54.1 through the built-in experimental module. The Linux x64 environment reported kernel 6.18.57, three logical AMD EPYC 9V74 processors and 10,452,459,520 bytes of memory. Table and policy tests used in-memory databases except the recovery test. File measurements used the tmpfs mounted at `/dev/shm`, with about 3.6 GiB free at preflight. The overlay was full and the initial sandbox invocation failed before a probe could start (exit 101, no space for a sandbox mount marker). The runs used the isolated shared-memory checkout. This environment does not model durable production disks. C-1 through C-5 were recorded before the probes in the [contract](evidence/c89a/contract.md).

## D. Validation matrix

| Item | Classification | Expected behaviour and observation | Remaining limitation |
| --- | --- | --- | --- |
| V-1 | Partially validated | Reciprocal birth FK refused incomplete commit, then rollback removed the provisional identity. Foreign worker, audit action/entity/actor/role/generation substitution and decision UPDATE/DELETE/REPLACE/UPSERT were refused. The valid birth projected the expected head. | Metadata substitution, immutable authority witnesses and adversarial projection writes remain outside this fixture. |
| V-2 | Partially validated | The disposable SQL whitelist admitted listed tuples and denied the generated negative cases. The fixture includes unchanged heads for intake/withdrawal, dispute, reaffirmation/correction and privacy suppression. The decision schema specifies requester/adjudicator inequality. | The transition harness exercises proposed tuples, without proving all case, head and related-identity predicates. Prior challenge resolver checks, exact anchor changes and supersession remain untested. |
| V-3 | Partially validated | Role and status reversal advanced authority periods, a no-op update did not, and same-value replacement and removal/readmission each advanced the generation. Earlier periods survived. | Separate account-wide status fan-out, complete appointment timing, replay and conflicting writers remain untested. |
| V-4 | Partially validated | Pinned versions returned original membership and version after churn in the policy fixture. An omitted candidate remained outstanding despite a reviewed display subset. Benchmarks recorded indexed point lookups for each storage model. | B2 whole-roster reconstruction, lawful erasure holes and full A/B1/B2 reproducibility under mixed churn remain untested. |
| V-5 | Partially validated | A synthetic five-identity footprint preserved other holds after single-case resolution and reverted an injected multihold transaction. | Component assignment, coordinator privilege enforcement, deadlines and independent writer ordering were not exercised. |
| V-6 | Partially validated | Local withdrawal took effect before separate-journal reconciliation. A file restored from before withdrawal remained fenced on missing completeness, unknown privacy, conflicting checkpoint, fork or restricted re-baseline. Applying the later withdrawal kept it denied. | Simple synthetic predicates and separate local files represent the journal and checkpoint. Intent/commit/seal crash windows, authenticated seals, independent custody and actual disaster operations remain deferred. |
| V-7 | Passed within disposable scope | Both runtimes produced 12 storage scenarios through 1,000 synthetic decision references, with table/index allocation and payload bytes, backup/restore and integrity checks. | Simplified integer fixtures. Review dispositions, deletion churn and externally durable backup costs are excluded. |
| V-8 | Partially validated | Indexed lookup plans and latency samples were captured at four sizes. A second connection wrote a separate synthetic tenant table on the shared database during capture with zero observed write failures. | New readers use the shared OS cache. Cross-tenant performance samples at 1 write/s are small and two-table load is a proxy for production. |
| V-9 | Passed within disposable scope | Same-connection data-version checks fenced a sorted read, hash and immediate write transaction. Across 480 scheduled captures per runtime at 0, 1 and 10 offered writes/s, every capture succeeded with at most three attempts. Three retries occurred on each runtime. | This load probe persists a digest only. It measures an optimistic capture fence, not the lock cost of writing a newly captured roster or a reviewed decision. |
| V-10 | Unmeasured | The synthetic fixture includes a returning duplicate with changed display label, a similar-looking distinct person, and an intentionally unresolved record. | Human recall, incorrect-link rate, review time and administrative workload remain unmeasured. |
| V-11 | Partially validated | Source inventory supplemented below. A synthetic projection changed on hire, archive/return, engagement, unlink, evidence, requirements and upload and remained stable on payroll-only edits. | No application write paths were executed. Exact writer coverage, privacy dependencies and freshness guarantees require a later review. |

The three test files passed eight distinct tests on each runtime (16 executions). The earlier policy-only selection also passed three on each runtime (six overlapping executions, retained separately). No experimental assertion failed. The initial sandbox failure is an environment failure, separate from test exits. See [evidence directory](evidence/c89a/).

## E–F. Storage and performance

Per model and runtime, the initial checkpoint contains one decision. The final checkpoint contains 1,000 decision references and 100 single-worker version changes, one every tenth decision. A writes a full copy each decision, B1 writes an initial capture plus a full capture per changed version, and B2 writes an initial capture plus changed rows. The final physical bytes below matched on both runtimes. The JSONL includes page counts, index-specific allocated bytes, logical record payload bytes, and growth from the first decision.

| Workers | A | B1 | B2 |
| ---: | ---: | ---: | ---: |
| 100 | 2,183,168 | 229,376 | 32,768 |
| 200 | 4,452,352 | 434,176 | 32,768 |
| 1,000 | 23,130,112 | 2,154,496 | 65,536 |
| 10,000 | 233,385,984 | 21,684,224 | 311,296 |

The storage probe measured 1,000 transaction durations, 200 prepared warm lookups and 20 reopened-connection lookups per scenario. Nearest-rank p50/p95/max times are milliseconds. At 10,000 records, p95 reopened lookup ranged from 0.052 to 0.134 ms across models and runtimes. At that size, SQLite backup took 632–657 ms for A, 44–60 ms for B1 and 0.35–0.50 ms for B2. Copying the backup back to a fresh database and running integrity and decision-count checks took about 15.5–16.4 s for A, 512–530 ms for B1 and 3.2–3.7 ms for B2. Physical measurements cover the main database after committed writes.

The WAL probe offered traffic on a second connection in a worker thread. Each of 12 rate/size scenarios per runtime had a 2.2 s baseline, followed by 40 captures attempted at least 56 ms apart. SQLite busy timeout was 20 ms per connection, with three preparation attempts per capture. The raw logs include offered rate, observed samples, failed writes, retries, preparation, lock-wait and held-lock distributions. Worst scenario p95 held lock was 0.255 ms on 22.22.0 and 0.073 ms on 22.23.5. Worst positive change in unrelated-write p95 was 0.080 ms across both runtimes. Worst scenario p95 preparation was 21.731 ms and 14.569 ms respectively. Rate-zero cases have no unrelated-write samples. The low sample counts and digest-only commit preclude using these numbers as pilot or production guarantees.

## G–H. Synthetic recovery and unmeasured targets

The recovery probe took a generation-one snapshot with active authority, then committed a generation-two local withdrawal and recorded it separately. The restored snapshot denied reliance until its later privacy and withdrawal frontier could be reconciled. A restrictive re-baseline never admitted historical authority in this fixture. Positive reliance after a fresh appointment and sealed reconciliation remains a future test.

For V-10, keep ground truth separate from the adjudicator view. Future authorised trials should measure correctly linked seeded duplicates divided by all presented seeded duplicates, and incorrect links divided by committed links, with unresolved/false split outcomes and sample uncertainty separately reported. Capture candidate completion, staff time, review staleness, abandonment and administrative cost separately. Approximately 300 committed links remains a future planning target. No human trial or automated identity matching was conducted.

Future pilot parameters stay provisional. The ceiling is 200 reviewable worker records per tenant, two concurrent active cases per tenant, one active assignment per adjudicator, four active staff review hours per week per tenant and 10% new positive assessment starts per rolling 30 days, rounded down with a minimum of one for a nonempty roster. Safety intake, disputes and authority withdrawals are exempt.

## I–K. Findings, recommendation and prerequisites

The additional mutation inventory extends [CP087A §7](PRG05C-C03-WORKER-IDENTITY-DESIGN-V2-ADDENDUM.md#7-read-only-mutation-inventory). In `src/c03-evidence.js:39–44,67–151`, evidence creation/revision would invalidate relevant opaque review inputs. In `src/server.js:3889,4047,4284–4287`, compliance inserts, review updates and onboarding resets would change applicable candidate material. Self-onboarding uploads at `src/server.js:4314` would advance a restricted evidence version without adding file bytes or paths to the roster. No worker legal-hold writer was identified. `src/db.js:2009` stamps retention and `src/saas-platform.js:243–256` reads hold status during privacy handling. This experiment added no hold writer.

B1 is recommended for the next disposable iteration. It offers direct reconstruction with substantially less duplication than A under repeated use of an unchanged roster. B2's smaller footprint merits comparison once whole-roster reconstruction, erasure and ordered recovery are exercised. The immediate next measurement should include inserting all rows for a genuinely new B1 version under contention, not just inserting its digest. Review-specific dispositions, lawful redaction and adverse writer coverage need separate experiments. D1, D2, P1, O4 and E19 remain open. PRG08 and P1 retain recovery custody, reconciliation and privacy decisions.

## L. Verification and changed files

Run the following commands with each explicit Node binary and `TMPDIR=/dev/shm`. Both runtimes returned exit 0 for the three test files and for the storage and load scripts.

```sh
node --disable-warning=ExperimentalWarning --test docs/programme/evidence/c89a/integrity.test.mjs
node --disable-warning=ExperimentalWarning --test docs/programme/evidence/c89a/policy.test.mjs
node --disable-warning=ExperimentalWarning --test docs/programme/evidence/c89a/transitions.test.mjs
node docs/programme/evidence/c89a/storage.mjs
node --disable-warning=ExperimentalWarning docs/programme/evidence/c89a/load.mjs
```

The publication adds this report, `contract.md`, `integrity.sql`, `integrity.test.mjs`, `policy.test.mjs`, `transitions.test.mjs`, `quality-fixture.json`, `storage.mjs` and `load.mjs` under the evidence directory, plus paired runtime logs for integrity, transitions, initial and expanded policy, storage and load. It updates `SHA256SUMS.txt`. The commit tree provides the exact file inventory. This checkpoint is submitted for independent acceptance of the recorded disposable results and limitations.
