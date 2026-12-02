# Claude SEC-03: consolidated engineering acceptance (ENG-03, ENG-04 Boundary A, CP108 successor, ENG-06)

| Item | Value |
|---|---|
| ENG-06 tested candidate | `80a3894eef168ec1c2d182be2768f48e7515349d` |
| ENG-06 publication (authoritative, coordination update) | `09244631ec636c780cd8bf2157fbc5e24dc31944` (`codex/accelerated-consolidated-integration-06`) |
| Earlier ENG-06 publication | `ea81620ac0596529121e1dc1d62c87c43bf02de1` |
| Integration merge | `24c3443ed6af1a6ec5aea2199d598959bbc2d735` |
| Accepted SEC-02 | `c69024bc856c4c5fe1839e79dd1e41d26b4896eb` |
| Review branch | `claude/consolidated-engineering-acceptance-sec03` (based on `0924463`) |
| Evidence | `docs/programme/evidence/sec03/` |

## Summary

**Accepted:** ENG-03, ENG-04 Boundary A, the CP108 isolation successor (for current integrated verification) and the
ENG-06 candidate.

**Verification on `80a3894`, both Node versions** (fresh commit-bound receipts, durable ext4 `/tmp`):

| Check | Node 22.22.0 and 22.23.5 |
|---|---|
| Full | 73/73 |
| Manifest | 74/74 |
| Security | 21/21 |
| Production AI | 2/2 |
| Harness and route inventory | 3/3 |
| Adaptive corrections | 3/3 |
| Foundations and Finance | 46/46 |
| SEC-03 independent probes | 6/6 |

**Not a clean pass:** the unchanged `contracts` profile returns **11/12 (raw)**. Its only failure is the preserved
CP108 static assertion. No material defect was demonstrated, so no correction cycle is requested. Five non-blocking
observations are recorded in the outstanding requirements register.

## 1. Integration provenance

Record: `evidence/sec03/provenance.txt`.

### Remote and ancestry

- **Remote head:** `0924463…`, read with `git ls-remote`.
- **Coordination update:** `0924463` adds one commit over `ea81620`, merging SEC-02 `c69024b`. It changes only
  documentation, evidence, the register, the reliability map, `PROGRESS.md` and `SHA256SUMS.txt`.
- **Executable equivalence:** `saas`, `src`, `scripts`, `qa`, `.github`, `render.yaml`, `package.json` and
  `package-lock.json` have identical tree hashes at `80a3894`, `ea81620` and `0924463`. The tested executable is
  unchanged, so the verification started on `80a3894` was not restarted.
- **Input ancestry:**
  - ENG-03 (`eaf0cb0 → 2c3b442 → e2c1d89`) descends from `cbdae1f`;
  - ENG-04 (`1436ada → dfba510 → a112dd0 → b33ad1f → 58eeaf7`) descends from ENG-03;
  - the merge `24c3443` has parents ENG-05 `8910fc4` and ENG-04 `58eeaf7`, with merge base `cbdae1f`;
  - then `80a3894`, then `ea81620`, then `0924463`.

### ENG-03 integrated once

The ENG-03 commits are reachable only through ENG-04 and are not in the ENG-05 lineage.

### Merge correctness

- **Conflicts:** only `PROGRESS.md` and `SHA256SUMS.txt` changed on both sides.
- **Union:** every other file in the merge result is blob-identical to the side that changed it.
- **`PROGRESS.md`:** keeps every line from both sides. `SHA256SUMS.txt` was regenerated and passes the manifest check.

### Runtime changes since ENG-05

The only executable-path changes are additions:
- `src/c03-requirement-registry-d2.{js,sql}`;
- `src/finance/c04-foundation.{js,sql}`;
- `scripts/c04-foundation.test.mjs`;
- `qa/programme/c03-registry-d2.test.mjs` and `qa/programme/c03-registry-isolation-d2-successor.test.mjs`.

`80a3894` refined only the successor test. No accepted runtime file was modified.

### Preservation

- **GEM-01 V2 specification:** 32,100 bytes, SHA-256 `e82e9896…ac969`, unchanged since `dfba510`.
- **CP108 assertion file:** byte-identical since `eb65a46`.
- **Evidence trees:** `eng01`, `eng02`, `eng03`, `eng04`, `eng05`, `sec01`, `c108` and `c109` match their origin
  commits.
- **SEC-02:** the report and evidence equal `c69024b`. They are already in ENG-06, so no further documentation merge
  was needed.

## 2. ENG-03: isolated C04 commerce foundation (`src/finance/c04-foundation.{js,sql}`)

Probe: `sec03-d2-probes` test 6.

| Check | Result |
|---|---|
| Tenant and legal-entity isolation | Tenant, entity, actor and role come only from the trusted resolver claim (`owner` or `accountant`). A read from another entity or tenant returns `null`, and an `employee` role is denied. |
| Synthetic authority and expected revision | Profiles require `expectedRevision` equal to the head and a strictly later `effectiveOn`. Stale and back-dated profiles are refused. |
| Immutable snapshots | Each snapshot embeds the active profile revision and contents. A later profile with a different rate leaves the stored snapshot at 1000 bps. A document cannot be snapshotted twice. SQL triggers block `UPDATE` and `DELETE`. |
| Precision and rounding | Integer minor units use BigInt with a per-line half-up rounding. Exclusive 5¢ at 10% gives 1¢; inclusive 11¢ gives 1¢; inclusive 5¢ gives 0¢. AUD, JPY and KWD minor digits are recorded, and amounts above the safe integer range are refused. |
| Fail-closed treatment | Unresolved registration, an unresolved or unevidenced line, or a snapshot naming the wrong profile revision for its date gives "tax review required" or a conflict. A currency mismatch is refused. |
| Mixed and composite supplies | A single supply with mixed classifications needs review. A mixed supply with a review reference is accepted. A composite supply with mixed classifications is a conflict. |
| Idempotency | The same key and same command replays the same record. The same key with a different actor or content is a "command conflict". |
| Purchase evidence | `amountBasis`, `taxTreatment` and `valuation` are the literal `unresolved`. A resolved purchase is refused. Adjustments are `review_only`. |
| No production surface | Jurisdictions use the `fixture-*` namespace only; there are no tax rules or authority claims. The private in-memory database exposes only `execute`, `preview`, `read` and `close`. There is no Finance, invoice issuance, payment or lodgement code, and the mutation probes show no import is possible (§4). |

**Disposition: Accepted**, as isolated synthetic engineering. Programme D2 (purchase tax and valuation) is preserved.
Observation S3-O4: an unresolved accounting basis still produces a `reviewed_fixture` snapshot.

## 3. ENG-04: durable C03 Slice D2 Boundary A (`src/c03-requirement-registry-d2.{js,sql}`)

ENG-04's own suite (`qa/programme/c03-registry-d2.test.mjs`, inside "foundations" 46/46) covers ND2-01 to ND2-12 and
GEM-F07 and GEM-F10. I reviewed the GEM-F01 to GEM-F10 dispositions in the ENG-04 report against the code, and added
independent probes (`sec03-d2-probes` tests 1 to 5, both runtimes).

| Priority | Independent result |
|---|---|
| **Non-resurrection** | Coverage is the latest `published` or `withdrawn` event. After withdrawal: publishing without a draft is refused; withdrawing again is refused; a direct SQL "publish" of the superseded revision-1 draft is refused. |
| **Withdrawal and republication linkage** | After withdrawal (revision 5), a draft citing no withdrawal, or the old publication (4), is refused. A draft citing 5 is accepted, and republication records `replaces_withdrawn=5`, `supersedes=null`. |
| **Atomic queued-draft abandonment** | Withdrawing with a queued draft writes `abandoned` (`abandoned_by_withdrawal`, `paired_withdrawal=5`) and `withdrawn` in one transaction. Direct SQL rejects a withdrawal over a queued draft; an orphan paired abandonment (deferred FK); and a paired withdrawal by another actor or at another time. The exact pair is accepted. |
| **Dedicated ownership and reopening** | Reopening with the exact ticket works. These are refused: a world-readable file, a hard link, a replaced inode, the wrong ledger identity, a symlinked ledger in another owned directory, and a directory outside the `/tmp/oprun-registry-d2-*` pattern. |
| **Mandatory recovery fencing** | A missing verifier is refused at construction. A verifier returning `false`, returning `'true'` or throwing is refused. Every call receives `{id, stream, head, fingerprint}`, where the fingerprint is a 64-hex history digest. |
| **Official source rejection** | `kind:'official'`, a government URL, a look-alike host, `http` and a caller digest are refused by the service. Direct SQL with `kind:'official'` is refused by the trigger even with a permissive validator. |
| **Source and specification binding** | Publication must equal the draft's exact canonical specification text, source digest and replacement reference. Reformatted JSON and a digest mismatch are refused in SQL. |
| **Reviewer competence and separation** | These are refused: expired, inactive or missing competence; a missing no-conflict declaration; a custodian write (custodians may read); publication by anyone who drafted *any* revision in the stream; withdrawal by the publisher; and a stale expected revision. A re-entrant resolver cannot interleave an operation ("already running"). |
| **Direct SQL** | `UPDATE`, `DELETE`, `REPLACE`, `UPSERT` and a second identity row are refused (ENG-04 ND2-07). A connection that has not registered `registry_valid_spec` cannot append at all ("no such function"). |
| **Concurrent, stale and interrupted transactions** | ENG-04 tests cover independent-process writers on one expected revision and an interrupted writer. Immediate transactions and the deferred FK leave no partial pair. Stale commands give a conflict. |

**Trusted writer versus database administrator.** The ledger protects against the trusted synthetic writer, meaning
the service and any connection holding the file. It does not protect against unrestricted database administration:
dropping triggers, or registering a permissive validator to append a non-canonical *draft* (observation S3-O2).
Publication and withdrawal still bind exactly to existing rows.

**Disposition: Accepted** (Boundary A, isolated synthetic, scratch-owned). **Production registry activation is not
authorised.** Platform authority, custody, restore and applicability remain deferred under D1 and PRG08.

## 4. CP108 historical successor

### The original assertion

`evidence/c108/registry.test.mjs` is unchanged. Its fifth test, "the synthetic registry is not imported by deployed
source or scripts", still fails, because its substring scan matches the D2 library's authorised reference to its own
SQL file.

| Run | Result | Evidence |
|---|---|---|
| The file alone | 4/5 on both runtimes | `selection/cp108-original-raw-*` |
| The `contracts` profile | 11/12 on both runtimes | `verify/contracts-*` |

The historical result is preserved.

### Successor (`qa/programme/c03-registry-isolation-d2-successor.test.mjs`)

**What it scans.** Every tracked deployed text file:
- `src/`, `saas/`, `scripts/` and `.github/`;
- `render*.yaml`, `Dockerfile*` and `Procfile`;
- `package.json`.

**Boundary terms:**
- the three library names and the factory names;
- the D1, D2 and C04 table names.

**What it allows.** Each library may contain exactly one self-DDL line, exactly one factory declaration, and its own
table names. The fixture-only SQL and the C04 test are excluded.

**Mutation check.** I ran `successor-mutations.sh` on both runtimes in a scratch worktree at `80a3894`. Each run
applied one change, scanned, then reset:

| Mutation | Successor result |
|---|---|
| None (baseline) | Passes |
| Import in `server.js` | Rejected |
| Startup DDL in `db.js` | Rejected |
| npm script | Rejected |
| `render.yaml` start command | Rejected |
| CI wiring | Rejected |
| Cross-library import (C04 → D2) | Rejected |
| Moved library file | Rejected |
| Duplicate self-reference | Rejected |
| Frontend reference to a registry table | Rejected |
| New tracked script | Rejected |
| `Dockerfile` | Rejected |
| Additional factory reference in its own library | Rejected |
| An untracked file | Not detected (S3-O1) |
| A string-concatenated dynamic import | Not detected (S3-O1) |

Its own negative-fixture test also passes inside foundations (46/46).

**Disposition: the successor is valid and accepted for current integrated verification**, covering both registry
libraries and the C04 foundation. The original assertion, its 11/12 receipts and its evidence are retained unchanged.

## 5. Consolidated verification

**Capacity:** checked before execution (`preflight.txt`): `/dev/vda` ext4 with 24,816,701,440 bytes free.

**Setup:** every profile ran with `engineering-check.mjs` and fresh absolute receipts on the clean detached `80a3894`.
Every receipt records commit `80a3894`, a clean tree and scratch `0xef53`.

| Selection | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| full (unchanged 73-check inventory) | **73/73** | **73/73** |
| manifest (unchanged 74-check inventory) | **74/74** | **74/74** |
| security | 21/21 | 21/21 |
| production-ai | 2/2 | 2/2 |
| harness and route inventory | 3/3 | 3/3 |
| contracts (raw, unchanged) | **11/12**, only CP108 test 5 | **11/12**, only CP108 test 5 |
| contracts with the CP108 static check replaced by the accepted successor | 11/11 plus successor pass | 11/11 plus successor pass |
| adaptive corrections | 3/3 | 3/3 |
| foundations and Finance (C04, Finance, payment currency, D2, successor) | 46/46 | 46/46 |
| SEC-03 probes (D2 and C04) | 6/6 | 6/6 |
| successor mutation check | 12 rejected, 2 documented limitations | same |

Manifest integrity and secret scanning are both inside the passing manifest profile. Both were also run before
publication (§8). No environmental failure occurred.

**Initial runs.** My first probe and mutation runs passed and are preserved in `probes/dev-initial/`.

## 6. Acceptance decisions

| Item | Disposition |
|---|---|
| ENG-03 | **Accepted**, isolated synthetic C04 foundation. Programme D2 is preserved. |
| ENG-04 Boundary A | **Accepted**, isolated synthetic scratch-owned ledger. Production activation is not authorised. |
| CP108 historical successor | **Accepted** for current integrated verification. The original assertion and 11/12 result are retained. |
| ENG-06 consolidated candidate `80a3894` (publication `0924463`) | **Accepted** as engineering |
| Full dual-runtime qualification | **Qualified:** full 73/73 and manifest 74/74 on both runtimes. The raw `contracts` profile is 11/12 for the historical CP108 assertion only. |
| Preservation of SEC-02 acceptance | **Preserved:** the report and evidence in ENG-06 equal `c69024b`, and the executable is unchanged. |

**Engineering acceptance versus release.** This is engineering acceptance. It is not a production release, activation
or deployment authorisation.

## 7. Remaining blockers and dependencies

**Open:**
- hosted CI (not executed);
- P1 and P1-C03-EXPORT;
- D1 (production authentication and trusted writers);
- programme D2 (purchase tax and valuation);
- PRG08, O4, E19, ACT-LT, V-10 and V-11.

**ENG-02 and ENG-05 dependencies:**
- historical OAuth migration;
- shared transport authority;
- provider account-version custody;
- historical payment reconciliation;
- notification recovery;
- callback configuration;
- sandbox and multi-instance refresh qualification;
- backup custody and restore.

**ENG-04 dependencies:** platform authority, custody, restore and applicability.

**Deferred observations:** S2-O1 to S2-O3.

**New non-blocking observations** (recorded in `OPRUN-OUTSTANDING-REQUIREMENTS-REGISTER.md`):

| ID | Observation |
|---|---|
| S3-O1 | The static successor misses an untracked file and a concatenated dynamic import. |
| S3-O2 | Trusted-writer validator boundary. |
| S3-O3 | Author cancellation requires any draft in the stream by that author. |
| S3-O4 | C04 does not fail closed on an unresolved accounting basis. |
| S3-O5 | D2 accepts years below 1000 (`s3-o5-year-probe`). |

## 8. Publication and changed files

**Added:**
- this report;
- `docs/programme/evidence/sec03/`:
  - `preflight.txt` and `provenance.txt`;
  - the runners: `run-verify.sh`, `run-selection.sh` and `successor-mutations.sh`;
  - the probes: `sec03-d2-probes.test.mjs` and `s3-o5-year-probe.mjs`;
  - the result directories: `verify/` (with receipts), `selection/` and `probes/` (including `dev-initial/`).

**Modified:**
- `docs/programme/OPRUN-OUTSTANDING-REQUIREMENTS-REGISTER.md` (SEC-03 observations section appended);
- `.claude/project-memory/PROGRESS.md`, through `npm run memory:task -- progress`;
- `SHA256SUMS.txt`, through `npm run manifest:update`.

No executable path was changed. The publication commit and verified remote head are reported in the hand-off message.
No implementation change, feature, main merge, deployment, activation, live provider, credential, production data,
expenditure or destructive migration took place.
