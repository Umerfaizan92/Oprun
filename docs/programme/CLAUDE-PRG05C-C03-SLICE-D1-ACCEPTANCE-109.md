# Claude CP109: independent C03 Slice D1 registry foundation acceptance

| Item | Value |
|---|---|
| Reviewer | Claude (independent of the Codex implementation) |
| Subject | CP108 synthetic licence and evidence requirement registry foundation |
| CP107 baseline | `b90bedd35093ba1ab069c959f6c5feecb8042d32` |
| CP108 plan | `ff4adc0df707d7afd8e00d8312711254988b518d` |
| CP108 tested runtime | `d32044c7fc60c9e131c28359ac584cac166f8c26` |
| CP108 publication | `eb65a467524eae3b3e5ec6225b5d46cd8d0b0db6` (`codex/prg05c-c03-slice-d-registry-foundation-108`) |
| Review branch | `claude/prg05c-c03-slice-d1-registry-acceptance-109` |
| Evidence | `docs/programme/evidence/c109/` |

This review assesses an isolated synthetic engineering ledger. It does not assess the registry as an operational
regulatory authority. Nothing here is legal certification or regulatory verification.

## Summary

The registry is correctly isolated:

- It is a private in-memory SQLite ledger that cannot be given an application handle or filename.
- Nothing in the application imports it, and it has no route, installer or migration.
- It opens no file and makes no network request.

Authority is re-resolved on every operation:

- Authoring and publication review are separate capabilities.
- Publication requires a different actor approving the exact draft revision.
- Withdrawal requires an actor other than the publisher.
- No alternate command sequence bypasses these rules.

History is append-only and adjacent:

- The SQL guards enforce the structural rules even without the service.
- Capability, effective-date and namespace rules are enforced by the service only.

Source and scope:

- Source snapshots are retained exactly and their SHA-256 digests are correct.
- Real and look-alike sources are refused.
- Scope, date and privacy validation behave as declared.

Verification: CP108's selections reproduce on both runtimes (5/5, 2/2, 5/5, 3/3 and 1/1), and Claude's negative
selection passes 10/10. Full established verification passes on both runtimes: 73/73 and 74/74.

**No material engineering defect was found.** **Recommendation: accept and close Slice D1 within its isolated
synthetic engineering scope.** Two evidence-hygiene findings and a set of production-design observations are recorded
separately.

## 1. Provenance and preservation

Record: `evidence/c109/provenance.txt`.

### Remote and ancestry

- **Remote head:** `eb65a46…`, read with `git ls-remote`.
- **Ancestry:** `b90bedd → ff4adc0 → d32044c → eb65a46`. Each step was confirmed with `merge-base --is-ancestor`.

| Commit | Time (+08:00) | Content |
|---|---|---|
| `ff4adc0` | 08:38 | Plan only (`c108/plan.md`, `SHA256SUMS.txt`) |
| `d32044c` | 08:41 | The two registry source files plus the CP108 test |
| `eb65a46` | 08:42 | Report and evidence |

### Runtime and publication trees

`saas`, `src`, `scripts`, `qa`, `render.yaml`, `package.json` and `package-lock.json` have identical tree hashes at
`d32044c` and `eb65a46`.

### Changed files

The changes since `b90bedd` are:

- added: `src/c03-requirement-registry.js` and `src/c03-requirement-registry.sql`;
- added: the CP108 report and 27 files under `docs/programme/evidence/c108/`;
- modified: `PROGRESS.md` and `SHA256SUMS.txt`.

No other file was modified or deleted.

### Preservation

Unchanged since `b90bedd`:

- `saas/`, `scripts/` and `qa/`;
- `render.yaml`, `package.json` and `package-lock.json`;
- the rest of `src/`;
- CP104 to CP107 evidence;
- the CP107 report, CP076 and CP103.

Nothing references the registry outside its own file, the CP108 evidence and the records.

### Manifest and secret scanning

Both pass on the publication (the `--manifest` runs and the secret scan inside `verify-all`) and on this review commit
(§15).

### PRG06 archive receipts

Record: `archive-receipts.txt`. These are read-only checks; no research was repeated.

- **Archive branch:** the remote head is `f37f3555…`, which descends from `897106ea…`.
- **Archive ZIP:** `OPRUN-PRG06-FINAL-RESEARCH.zip` has the same blob at both commits. Its SHA-256 is
  `6631bc35…ed46edfc`, as CP108 reported. The ZIP integrity test passes, with 19 entries.
- **Research records:** the seven PRG06 CP046 to CP052 commits cited by CP108 exist and have the expected subjects.

### Zero research-derived rules

CP108 seeded no research-derived rules:

- the DDL contains no `INSERT INTO`;
- the module has no seed data, and its only insert is the parameterised append statement;
- a fresh registry starts empty, which the negative selection confirms.

### Evidence-hygiene findings (non-blocking)

| ID | Finding |
|---|---|
| **F-109-1** | `evidence/c108/preservation.txt` is empty (0 bytes), and `archive-check.txt` lists only per-file "OK" lines. The SHA-256 and ZIP-test receipt therefore exists only in prose. CP109 re-derived it, and it matches. |
| **F-109-2** | CP108's launcher set `TMPDIR=/dev/shm`, and the full build was deferred because `/tmp` had under 50 MiB free. CP109 reran every selection and full verification on durable ext4 `/tmp`, with no shared-memory substitution. |

## 2. Registry isolation (A)

Sources inspected: `src/c03-requirement-registry.{js,sql}`. Probes: `c109-registry.test.mjs` "A" and
`c109-sandbox-probe.mjs`.

- **Factory:** the factory always runs `new Database(':memory:')` and takes only `authorize`.
  - Passing an application handle, a path or a `{filename}` object as extra arguments has no effect. The application
    database kept only its own table, and no file was created.
  - A non-function `authorize` throws `TypeError`.
- **Separate instances:** a second instance cannot see the first instance's data.
- **Encapsulation:** the returned object is frozen, exposes only `draft`, `publish`, `withdraw`, `history` and
  `close`, and never exposes the connection. A closed registry is inert.
- **Imports:** the module imports `better-sqlite3`, `node:crypto`, `node:fs` (to read its own DDL), `zod` and two pure
  validators. `onboarding-interview.js` is reached transitively. None of these opens a database or the network.
- **Not wired in:** there is no server import, route, activation flag, installer or migration.
- **Sandbox probe:** I ran the probe under Node's permission model with read-only filesystem access and no write, child
  process or worker permission, and with every network entry point trapped. A full draft, publish, supersede and
  withdraw cycle succeeded with 0 network attempts on both runtimes.
  - Caveat: `--allow-addons` is required for SQLite, so native code is outside the permission model. The "no file
    created" result rests on probe A as well.
- **No tenant evidence access or effects:** there is no access to tenant evidence and no eligibility, allocation or
  operational effect.
- **Fixture boundaries only:** the `fixture-` actor namespace and the `registry.example.test` source restriction are
  boundaries of the synthetic fixture. They are not production authentication and not legal verification.

**Disposition A: Accepted.**

## 3. Authority and separation of duties (B, C)

Tests: `c109-registry.test.mjs` "B/C", "C" and "C re-entrant".

**Re-resolution.** Every operation calls the resolver exactly once, inside the immediate transaction. The actions are
`draft`, `published`, `withdrawn` and `history`.

**Capability rules.**
- An author cannot publish or withdraw.
- A reviewer cannot draft.
- These resolver results are all refused on `history`, `draft` and `publish`:
  - absent, `null` or `{}`;
  - an extra `tenant` field (subscriber);
  - a non-`fixture-` actor, an e-mail address or a UUID;
  - an `admin` capability or an array of capabilities;
  - a Promise;
  - an uppercase actor.
- Revocation, and changing a capability to `author`, take effect on the very next operation.
- A refused or throwing resolver appends nothing.

**Separation.**
- The same actor name cannot publish its own draft, even with a review grant.
- The publisher cannot withdraw.
- A reviewer approving revision 1 after a second draft gets a revision conflict, so publication always copies the exact
  reviewed draft.
- These sequences are refused:
  - publishing from a published head;
  - withdrawing a draft;
  - withdrawing twice;
  - republishing a withdrawn head;
  - publishing or withdrawing as a stream's first event.

**Re-entrancy.** A re-entrant resolver that appends a draft while a publication is being decided causes the outer
operation to fail with a conflict. Both the nested and the outer writes roll back, so nothing hidden persists.

**Trusted-resolver assumption.** The resolver is trusted test code. The ledger can require only two distinct fixture
actor names. It cannot detect collusion or prove identity. This is the D1 boundary and is not production
authentication.

**Observed and accepted:** the draft's author can withdraw a publication if the resolver grants them review. Separation
is enforced against the publisher, as specified.

**Dispositions: B (synthetic authority) Accepted. C (separation of duties) Accepted.**

## 4. Immutable requirement history (D)

**Service behaviour.**
- Requirement IDs must match `fixture-[a-z0-9-]`, with traversal, uppercase and over-length IDs refused.
- Expected revisions must be non-negative safe integers (rejected: `-1`, `1.5`, `'0'`, `NaN`, `MAX_SAFE_INTEGER`).
- Revisions are adjacent, each predecessor equals revision − 1, and `supersedes` names the previous publication.
- History readback is a fresh copy, so mutating a returned record does not reach the ledger.

**Structural SQL guards.** These were exercised on a separate connection loaded with the same DDL, with no service
involved. All of the following are refused:

- revision 0, or a gap or wrong predecessor;
- a non-object or invalid JSON specification;
- an unknown event, or a first event that is not a draft;
- a draft with `supersedes`;
- publishing by the draft's actor, or with an edited specification;
- `supersedes` that is missing or wrong;
- withdrawing a draft, withdrawing by the publisher, or withdrawing with an edited specification;
- `UPDATE`, `DELETE`, `REPLACE` and `UPSERT`.

The predecessor and supersession references are composite foreign keys on `(requirement_id, n)`, so another stream
cannot be referenced at all.

**Enforced by the service only.** The DDL accepted a published row with no effective date, a non-`fixture` actor and a
non-ISO `recorded_at`. It has no capability column. A connection holder could drop a trigger, but protection against a
database administrator is out of scope.

**Disposition D: Accepted.**

## 5. Source provenance (E)

- **Digest:** the digest equals SHA-256 of the exact retained snapshot.
- **Preservation:** the snapshot, locator, dates and digest are carried unchanged into the publication and withdrawal
  rows. A superseding draft gets its own new digest.
- **Refused inputs:**
  - a caller-supplied digest or a `verified` flag;
  - `kind:'official'`;
  - `http`, real-government, look-alike, user-info or query-string references;
  - free-text provisions;
  - unlabelled, markup, multi-line or over-length snapshots;
  - a publication date after the retrieval date;
  - a missing or invalid retrieval date;
  - a missing source.
- **What a match proves:** a matching checksum establishes snapshot integrity only. It does not establish legal
  validity, current applicability or regulatory authority. No external retrieval was performed.
- **Observed and accepted:** a future retrieval date (`2099-01-01`), an unknown publication date (`null`), and an
  effective date before the source's publication date are all accepted. These are production policy questions (§12).

**Disposition E: Accepted.**

## 6. Scope and applicability representation (F)

**Representable:**
- national, subdivision and unresolved scope;
- organisation and worker subjects;
- business structure, location class and worker role, with optional codes as `null` or omitted;
- 0 to 12 structured conditions;
- all eight evidence categories;
- the three origins (synthetic legal obligation, platform policy and recommended practice);
- explicitly unresolved applicability.

**Validators:** the registry reuses `activityKey` and `isCountryCode`. Its evidence vocabulary equals the C03
`categories` array, but as a duplicated literal rather than an import. It is identical today.

**Refused (23 cases):**
- an unknown, lowercase or named country;
- a lowercase subdivision;
- national scope with a subdivision;
- subdivision scope without a code;
- unresolved scope with specified applicability, or with a subdivision;
- an organisation with a worker role;
- a `customer` subject;
- free-text or uppercase codes, or a missing activity;
- an unknown evidence category, origin or applicability;
- 13 conditions, or an object condition;
- extra scope, inference, qualification or location-ID fields.

**No inference:** each stored specification equals the input plus the declared defaults and the computed digest,
exactly. Nothing is derived from occupation, location, qualification or evidence.

**Observed and accepted:**
- a subdivision code is not checked against its country (`AU` with `ZZ9`);
- duplicate conditions are accepted;
- the activity may equal the operation.

**Disposition F: Accepted**, as representation only. There is no tenant bridge or rule evaluator.

## 7. Effective dates and withdrawal (G)

**Date validation.**
- Calendar validation accepts `2028-02-29`.
- It rejects `2027-02-29`, month 13, `04-31`, year 0999, unpadded dates, dates with spaces, ISO time strings, slashes
  and empty strings.
- Expiry may equal the effective date, but not precede it, and cannot be set without an effective date.
- Specified applicability requires a date. An unresolved draft may omit it but cannot be published ("effective date
  required").

**History is never rewritten.** Supersession and withdrawal append rows; the earlier rows read back byte-identical.

**Ambiguities left to production design (not engineering defects):**

- **G-1. Withdrawal while a draft is queued.** Withdrawal is possible only from a published head. With a draft queued
  above a live publication, the live publication cannot be withdrawn until the draft is published. This is the
  emergency-withdrawal decision CP108 already flagged.
- **G-2. Republication after withdrawal.** The new publication's `supersedes` points to the already-withdrawn
  publication. A future reader must interpret withdrawal before supersession.
- **G-3. Publishable unresolved applicability.** A requirement with unresolved applicability that carries an effective
  date can be published. CP108's test asserts this deliberately. It is inert today because there is no reader.

**Disposition G: Accepted**, with G-1 to G-3 recorded for production design.

## 8. Privacy and authority boundaries (H)

- **Refused fields:** tenant, organisation, worker, customer and evidence identifiers, e-mail addresses, attachments,
  provider tokens, credentials, `verifiedBy`, AI-generated flags and export flags.
- **Fixed markers:** `verificationMethod`, `authorityLimit`, `retention` and `privacy` accept only their literal values.
- **No surfaces:** there is no evaluate, applicable, eligible, export, verify, update or delete method.
- **Subscribers:** the subscriber shape (an extra `tenant` field) is denied, and subscribers cannot rewrite
  requirements.
- **Markers are not policy:** retention and privacy markers are representational metadata, not an implemented
  retention policy.
- **Dependencies preserved:** P1 and the production audit dependency remain open.

**Disposition H: Accepted.**

## 9. Requirement coverage

Mapping against C03-01 to C03-15 (CP047) and the relevant CP076 identifiers. A data field alone is not counted as
completion.

| Class | Requirements | Basis |
|---|---|---|
| **A. Implemented synthetic engineering** | CP076-A03 (immutable revision, no supersession cycle, actor association), C03-12 (immutable revision; restore excluded), the C03-14 negative (no live provider or communication) | §2 and §4 |
| **B. Preserved existing behaviour** | C03-01, C03-09, C03-10, C03-11 (application unchanged; C1 successor 1/1, Slice A 3/3), C03-07 (evidence categories unchanged) | §10 |
| **C. Partially represented** | C03-03 / CP076-A05 (class, location and holder are *representable*; no non-inheritance evaluation); C03-04 / CP076-A04 (dates validated; no job-time or timezone outcome); C03-15 (location class and conditions represented; no site-specific permission); C03-08 and C03-13 (markers only, no policy); CP076-A10 (exact private schema and no external calls; no upgrade, rollback or restore); C03-12 restore | §6 to §8 |
| **D. Deferred operational** | C03-02, C03-05 and C03-06; CP076-A01, A02, A06, A07, A08 and A09 (tenant, reviewer, allocator, export and audit behaviour) | CP108 §E; future slices |
| **E. Unsupported regulatory claims** | None is made. No rule is seeded, every source is synthetic, and there are no legal-validity, applicability or authority claims. | §1 and §5 |

## 10. Independent verification

All runs used Node 22.22.0 and 22.23.5 on durable `/tmp`, after full verification. Runner: `run-selection.sh`. The
CP108 commands and filters were reused exactly.

| Selection | 22.22.0 | 22.23.5 |
|---|---|---|
| CP108 registry (`evidence/c108/registry.test.mjs`) | 5/5 | 5/5 |
| C01 pack identity (`^(F1:\|I9:)`) | 2/2 | 2/2 |
| C02 invoice, remedy, inventory and correction (five name filters) | 5/5 | 5/5 |
| C03 Slice A behavioural (`^CP077-A`) | 3/3 | 3/3 |
| Current Slice C1 route successor | 1/1 | 1/1 |
| Claude `c109-registry.test.mjs` | 10/10 | 10/10 |
| Claude `c109-sandbox-probe.mjs` (permission model) | pass | pass |

The observations from both runtimes are byte-identical.

**CP108's assertions.** I read them. They cover provenance and digest, a supersession chain, separate capabilities,
same-actor refusal, revocation, malformed inputs, exact DDL objects, the SQL guards and the absence of imports. The
Claude selection adds the gaps listed in §3 to §8: per-operation call recording, outdated-revision publication,
queued-draft withdrawal, republication semantics, re-entrancy, many more source, scope and date negatives, an
application-handle isolation check, and the permission-model sandbox.

**Initial runs.** The first development run passed 10/10. It is preserved in `probes/dev-initial/`. One assertion
label was then corrected (`otherStreamSupersedesNumber`).

**Interruption.** The cloud environment restarted after full verification had finished and before selection began. The
selection was then run in full. The note is in `verify/order.txt.note`.

## 11. Full established verification

Verification ran on the clean detached worktree `/home/claude/c109v` at `eb65a46`, on durable `/tmp` (ext4
`/dev/vda`, about 25.5 GB free; see `preflight.txt`). No shared memory was substituted. Runner: `run-verify.sh`.

| Runtime | `verify-all.mjs` | `--manifest` |
|---|---|---|
| 22.22.0 | **73/73** | **74/74** |
| 22.23.5 | **73/73** | **74/74** |

There were no environmental failures. `qa/reports/tenant-sweep.json` was restored afterwards (`verify/status-after.txt`
is empty).

## 12. Remaining Slice D architecture decisions

Recommended next bounded increment: **D2, a centrally approved specification, not code.** It should settle the
decisions below, and then a single isolated implementation slice should add a durable, still unactivated, ledger behind
the D1 authentication boundary.

| Decision | Recommendation | Central approval needed before implementation |
|---|---|---|
| Authenticated publication roles | Platform operator roles held outside tenant memberships, bound to D1 authentication | **Yes** (D1) |
| Independent two-person review | Keep separation from the author and from the publisher. Add separation from the *original* author across intermediate drafts if required, and record a reviewer attestation | **Yes** |
| Authoritative source review standards | Who may admit a real source, the evidence of review, and specialist or legal sign-off | **Yes** (legal) |
| Source snapshot custody | Content-addressed, immutable storage with custody receipts (PRG08), with the digest re-verified on read | **Yes** (PRG08) |
| Scope taxonomy and precedence | An approved country and subdivision list, subdivision-in-country validation, deduplicated conditions, and precedence and overlap rules (CP076-A05) | **Yes** |
| Effective-date policy | Timezone and job-time semantics, future retrieval dates, retroactive effect, and whether unresolved applicability may be published (G-3) | **Yes** |
| Emergency withdrawal with queued drafts | Allow withdrawal of the latest *publication* regardless of queued drafts, and define the queued draft's fate (G-1, G-2) | **Yes** |
| Immutable audit and restoration | An audit trail that survives restore, and upgrade or rollback of the schema (CP076-A10) | **Yes** (PRG08, O4) |
| Production privacy and retention | Replace the `p1_pending` marker with the P1 policy | **Yes** (P1) |
| Separation from subscriber evidence authority | Keep the registry and tenant evidence in separate stores; any applicability adapter to be read-only, pinned to the configuration revision, and centrally approved | **Yes** |

None of these were implemented in CP109, and no new experimental architecture programme is proposed.

## 13. Preserved dependencies

These stay open:

| Item | Scope |
|---|---|
| D1 | Production authentication and trusted writers |
| D2 | Purchase tax and valuation |
| P1 | Privacy, deletion and retention |
| P1-C03-EXPORT | Export failure with C03 rows |
| PRG08 | Recovery, custody, reconciliation and durability |
| O4 | Infrastructure qualification |
| E19 | Legacy stock idempotency |
| ACT-LT | Identity transaction availability |
| V-10 | Human review quality |
| V-11 | Complete real-route writer coverage |

Also preserved:

- V3-1, V3-2, H-1, L-1 and the instrumented-migration requirements;
- the CP105 refinements, and R-107-1 and R-107-2;
- the CP102 durable gate at 3/4;
- Master Owner Requirements preservation, which remains separate;
- reviewer-facing Slice C, Slice E and Slice F, which remain separate.

Accepted Slice C1 and worker identity engineering are not reopened.

## 14. Acceptance disposition

| Disposition | Result |
|---|---|
| A. Registry isolation | **Accepted** |
| B. Synthetic authority | **Accepted** (fixture boundary only; not production authentication) |
| C. Separation of duties | **Accepted** |
| D. Immutable history | **Accepted** (structural guards in SQL; capability, date and namespace checks in the service) |
| E. Source integrity | **Accepted** (integrity only; no legal validity) |
| F. Scope representation | **Accepted** (representation only) |
| G. Effective dates and withdrawal | **Accepted**, with G-1 to G-3 for production design |
| H. Privacy boundaries | **Accepted** (markers are not policy) |
| I. Regression and full verification | **Passed**: CP108 selections and Claude 10/10 on both runtimes; 73/73 and 74/74 on both |

**Material engineering defects:** none.

**Evidence hygiene:** F-109-1 and F-109-2. Neither requires a code change.

**Deferred production requirements:** §9 classes C and D, G-1 to G-3, and §12.

**Recommendation 1: accept and close Slice D1 within its isolated synthetic engineering scope.**

No application change, production publication, migration, activation, deployment, merge to main, production data
access, legal certification, regulatory verification, operational eligibility, provider call, external communication
or expenditure took place.

## 15. Exact changed-file inventory and publication

**Added:**
- `docs/programme/CLAUDE-PRG05C-C03-SLICE-D1-ACCEPTANCE-109.md`
- `docs/programme/evidence/c109/`:
  - `preflight.txt`, `provenance.txt` and `archive-receipts.txt`;
  - the runners: `run-verify.sh` and `run-selection.sh`;
  - the Claude-owned tests: `c109-registry.test.mjs` and `c109-sandbox-probe.mjs`;
  - the result directories: `verify/`, `selection/` and `probes/` (including `dev-initial/`).

**Modified:**
- `.claude/project-memory/PROGRESS.md`, through `npm run memory:task -- progress`;
- `SHA256SUMS.txt`, through `npm run manifest:update`.

No Codex-owned implementation file, CP108 test or evidence file, or historical file was modified or deleted.

The publication commit and the verified remote head are reported in the hand-off message after push and `git
ls-remote`. A commit cannot contain its own hash.
