# PRG-05C-C01 F1 pack identity: final independent acceptance (Checkpoint 058) — Claude

Reviewer: Claude (independent; did not write the implementation). Implementer: Codex, which keeps implementation ownership. Scope: F1, O1 recovery guidance and regression only; N2–N5 were already accepted.

| Item | Value |
|---|---|
| Branch | `codex/prg05c-c01-pack-identity-closure-20261129`, remote head `b7658a9f90130af33313685bcfb20e305c1ff6f2` (exact match) |
| Tested final executable | `aed7fcf2a2c6d99be1da849e550ec7a18e5af269` |
| Previous defective executable | `0d22405892a9d2fc0be63c7486db5b0037b3e44d` |
| Independent baseline | `47763406350fd203f3d97567afa41775df9d3488` (Checkpoint 056 report) |
| Ancestry | `4776340` → `a091668` → `aed7fcf` → `b7658a9` (verified) |
| Review branch | `claude/prg05c-c01-pack-identity-acceptance-20261129`, from `b7658a9` |

No runtime implementation was changed by this review.

## Disposition

**F1: ACCEPTED. O1 recovery guidance: ACCEPTED. Regression: no regressions found.**

- **No mandatory failure:** every applicable check passes on the exact executable `aed7fcf` on Node 22.22.0 and 22.23.5. This covers:
  - the 215-execution matrix;
  - my 4 new F1 acceptance tests and 6 O1 guidance browser checks;
  - all applicable browser suites, including the permanent N5 successor;
  - both builds;
  - the tenant sweep, modules, site, smoke, preservation, design catalogue, manifest, secret scan, dependency audit and memory checks.
- **Historical F1 characterisation:** it reproduces both defects on `0d22405` and is rejected by the corrected executable.
- **Recommendation:** formally close PRG-05C-C01 and treat it as ready for **central C02 allocation**. This review does not begin C02.

The non-blocking items are recorded in section 8:

- **U1:** an unsupported legitimate restructuring, kept separate from identity integrity.
- **O1-S:** the remaining support dependency.
- The preserved limitations O2–O4.

## 1. Provenance and preservation

**Changed files (`4776340..b7658a9`, 10):**

- Runtime: `src/workspace-configuration.js`.
- Browser:
  - `saas/workspace-interview.js`;
  - `saas/workspace-interview-copy.js`;
  - `saas/workspace.html`.
- Tests:
  - `scripts/workspace-pack-identity.test.mjs` (new);
  - `scripts/test-onboarding-interview-ui.mjs`.
- Documents: `docs/programme/PRG05C-C01-CHECKPOINT-057.md`.
- Records: `SHA256SUMS.txt`, `.claude/project-memory/CHECKPOINTS.md` and `SESSION_HANDOVER.md`.

**Publication commit:** `aed7fcf..b7658a9` changes only the receipt, the handover and one manifest line. The executable code is identical.

**Preserved:**

- **Independent tests and evidence:** all of `qa/` is byte-identical to `4776340`. That includes every earlier independent test, characterisation (the F1 characterisation SHA-256 is `1dc66eda…a530e9136`, the same on both trees), the original C01 browser suite and the permanent N5 successor.
- **Reports:** all `docs/programme/CLAUDE-*.md` reports are unchanged.
- **Research register:** `PRG06-PRG05C-CHECKPOINT-046.md` is byte-identical.
- **CP-265 clarification:** append-only, with zero removed lines.
- **Routes:** no route was added or removed (asserted by my O1 test against `0d22405`).
- **Schema:** there is no schema change, migration or history index.

## 2. Baseline reproduction

The unchanged `qa/programme/prg05c-c01-final-characterisation.test.mjs` gives:

| Tree | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Defective `0d22405` (review tree `4776340`, executable-identical) | 1/1 pass: both F1 defects reproduced (removed pack reassigned; same-approval swap) | 1/1 pass |
| Corrected `aed7fcf` | exit 1: the expected rejection, 409 at "removed pack trade-pack reassigned" | exit 1, same |

The historical file stops at its first scenario. My new tests verify the same-approval swap rejection separately (409 `activity_identity_review`, identity `{kind:'pack', key:'office-pack'}`).

## 3. Implementation reviewed

`activityHistory()` now also derives the following for each tenant:

- **issued packs:** every pack key that has ever appeared;
- **pack anchors:** the first nonempty activity group bound to each pack, never replaced;
- **present packs:** the packs in the head configuration;
- **ambiguous packs:** recorded whenever a revision (other than an exact, byte-identical recorded rollback) shows either:
  - an issued pack reappearing after being absent;
  - a nonempty pack whose members share no activity with its anchor.

`affectedIdentity()` applies these sets, together with the existing activity checks, to the adaptive, operating-context (preview **and** approval, on the head before the token is evaluated), manual and rollback paths. Rollback checks only ambiguity, because an exact snapshot cannot newly reassign anything. A refusal returns 409 `activity_identity_review` with `identity: {kind, key}`.

## 4. F1 — permanent pack identity

My new test is `qa/programme/prg05c-c01-pack-identity-independent.test.mjs` ("F1", both runtimes).

**Every refusal is checked for atomicity.** It must be 409 with the code, `ok:false`, no `configuration` or `revision` (so no misleading success receipt), and an identity that carries no label. It must also leave **unchanged** all of:

- the revision rows;
- `workspace.*` audit records;
- activation receipts;
- `modules_json`;
- staff access policies;
- integrations.

| Requirement | Result |
|---|---|
| Removed historical manual pack reassigned later | 409 (`trade-pack`) |
| Same-approval reassignment | 409 (`office-pack`), both directly and after first adding a legitimate sharer |
| A retired pack re-added empty | 409 |
| Removed generated pack claimed by a new activity | 409 |
| New activities cannot claim retired packs | 409 in every case tested |
| Legitimate current packs | Relabelling a current pack, creating a fresh pack with a new identity, and sharing a current pack while its original remains all give 201 |
| Keyed renames and reordering | Activity and pack identity preserved |
| Exact authorised rollback | Restores the revision 1 configuration exactly |
| Approvals after rollback | Reassignment (a same-approval swap) gets 409; sharing while the original stays gives 201 |
| No historical revision rewritten | Rows byte-for-byte; audit chain verifies |
| Paths covered | Manual, adaptive, operating-context preview and approval, and rollback (the last three with legacy ambiguity, section 6). See I11 for what happens on the adaptive path after a manual sharer. |

## 5. I9 — shared pack continuity

My test, "I9", covers the following (✓ = 201, ✗ = 409 `activity_identity_review` naming the pack):

| Sequence | Result |
|---|---|
| Pack `p` created with no activities, kept empty across revisions | ✓ |
| First legitimate binding `p={a}` | ✓; this becomes the anchor |
| Later sharer `b` added | ✓ |
| Final original `a` removed while `b` remains | ✗ |
| Staged sharing (`c` added), then both originals removed in one step | ✗ |
| A later sharer removed instead | ✓ |
| Multiple originals `q={d,e}`: one removed while the other remains | ✓ |
| Later sharer `f` added | ✓ |
| Final original `e` removed while `f` remains | ✗ |
| Temporarily empty current pack `r` (`g` removed, `r` kept) | ✓ |
| Empty `r` rebound to unrelated `h` | ✗ |
| Empty `r` rebound to its original `g` by manual approval | ✗, because `g` is an issued activity key |
| Empty `r` rebound to `g` by exact rollback | ✓ |
| Rollback to a snapshot before `p`'s first binding | ✓, `p` empty again |
| After that rollback, binding `p` to an unrelated `z` | ✗; the anchor was not reset |
| After that rollback, the later sharer `b` alone | ✗ |
| A fresh pack `p-fresh` with a new identity | ✓ |

**No ordinary approval or rollback sequence reset an anchor.** Legitimate multi-activity sharing works, and a business can always establish a fresh pack under a new identity. The one restructuring this design leaves unsupported is **U1** (section 8); it is not an integrity failure.

## 6. Legacy histories, quarantine and recovery

My test, "Legacy histories", uses databases written by the **exact defective executable `0d22405`**, which accepted all of these scenarios:

1. **retired:** pack reassigned in a later revision;
2. **swap:** same-approval reassignment;
3. **staged:** `p={a}`, then `{a,b}`, then `{b}`;
4. **empty:** `p={a}`, then `p` empty, then `p={c}`;
5. **rollback:** F1 reuse, then a rollback to the original, then a rollback to the reuse;
6. a clean tenant using the same pack key.

On the corrected executable:

- **Detected:** every scenario reports `identity_review: true` and `identity: {kind:'pack', key}`.
- **Quarantine on all paths:** each of these gets 409 with no effect:
  - adaptive approval;
  - context preview;
  - context approval (with a token);
  - manual approval keeping the configuration;
  - **rollback to every earlier revision that contains the ambiguous pack** (rollback cannot bypass).
- **Records preserved:** rows are byte-for-byte unchanged.
- **Clean snapshots recover** (retired and rollback scenarios): the rollback succeeds and the review clears. The ambiguous pack **stays reserved** (409 on re-use), and a fresh pack works.
- **No clean snapshot** (swap, staged and empty scenarios): every earlier snapshot still contains the pack, even if empty. Only a manual approval without the pack recovers, which is the support path O1-S.
- **Tenant isolation:** the clean tenant using the same key is unaffected.
- **Two processes:** concurrent adaptive approvals give 201 and 409, and concurrent manual approvals give 201 and 409.
- **Restore:** a checksum-verified Litestream v0.3.13 restore keeps the history byte-identical, the ambiguity (identity reported, quarantine 409) and the reservations (re-use 409). Integrity is `ok` and the audit chain verifies.

## 7. O1 — owner recovery guidance

**Responses and logs** (my test "O1"):

- A refusal names only the tenant-local identifier (`{kind:'pack', key:'trade'}`).
- The response contains none of the activity labels (including a private-looking one), the pack label, earlier labels, the other tenant's activity or key, or either organisation ID.
- The server log contains neither the private label nor the other tenant's label.
- The error text describes all three options: interview removal, rollback to a revision without the identity, and support for manually configured entries.

**Copy:**

- `identityReview`, `identityPack` and `identityActivity` are translated in hi, ur and ar.
- The identifier slot is present in each.
- The English text covers removal, clean rollback and support.
- The interface wraps the identifier in Unicode isolation marks (U+2068 and U+2069) and falls back to English.

**Browser** (`qa/programme/prg05c-c01-pack-identity-browser.mjs`, 6 checks, run on both runtimes):

- en at 1280, hi at 768, ur at 390 (RTL), ar at 390 (RTL) and ja (English fallback) each show the translated guidance and "Affected pack ID ⁨trade⁩" for a synthetic legacy history, with **no labels**. The approval API returns 409 with the same identity.
- In ar at 390, an ambiguous activity whose pack stays continuous is named as an activity ID.
- There is no sideways scroll and there are no page errors.

**No bypass introduced:** no route was added, and there is no general manual editor and no override or bypass code.

**O1-S (remaining support dependency).** A quarantined, manually configured identity with no clean snapshot (the swap, staged and empty scenarios) can be recovered only by a manual configuration approval without the affected entry. The interface has no manual editor, so the owner must contact support, as the guidance says. This review verified that recovery path through the API.

## 8. Findings

**Mandatory failures:** none.

### Nonblocking

| ID | Severity | Finding |
|---|---|---|
| U1 | Unsupported restructuring (not an integrity failure) | A shared pack's final original activity cannot be removed while later sharers remain. Because activities cannot change pack, the later sharers cannot move to a fresh pack either. The owner must remove them too and recreate them under new keys with a fresh pack, which loses their identity and operating context. **Source:** `packConflicts`, together with the existing pack-change refusal. |
| O1-S | Low (support dependency) | Section 7. |
| I11 | Information (pre-existing) | A manual approval writes no interview composition, so the interview stops managing existing activities. In particular, the interview does not remove an activity that is shared with a manual sharer, and so it does not produce a pack conflict on the adaptive path. Adaptive-path pack quarantine is therefore exercised through legacy history (section 6). |
| O2, O3 | Information | Preserved: N2 heuristic limits; legacy labels must be replaced before saving an edit in the interface. |
| O4 | Scalability dependency (PRG-11/PRG-16) | Preserved. The replay now also builds pack sets: still O(revisions × activities), inside the write transaction for approvals. |

### Permanent invariants

- **Preserved:** N2–N5, I5–I10 and C01 I1–I4. Owner-declared readiness never establishes authorisation.
- **Tenant scope:** activity and pack identifiers are tenant-scoped; one tenant's history never affects another.
- **Stale previews:** incompatible pending previews are still invalidated.
- **Activation receipts:** historical receipts stay idempotent (the C01 replay and restore tests are in the matrix).
- **No unexpected changes:** no operational record, permission, provider connection or module setting changed on any refusal (asserted per refusal) or approval (the whole-tenant invariant in the matrix).

## 9. Commands and results

### Environment

| Item | Version |
|---|---|
| Node | 22.22.0 (primary; Render pin) and 22.23.5, both ABI 127 |
| npm | 10.9.9 (Codex reported 11.19.1) |
| Browser | Playwright 1.62.1 with Chrome for Testing 158.0.8127.36 headless shell, through `PLAYWRIGHT_BROWSERS_PATH` |
| Dependencies | the existing lockfile installation, shared through a `node_modules` link; lockfile byte-identical to `aed7fcf` |
| Litestream | v0.3.13, SHA-256 `bbd8b9baa5bd9ae35318bececace384247b71fed4269a3e3cb8a8ac3f6c957bb` |

**Concurrency:** everything ran strictly sequentially, with `--test-concurrency=1`.

Fixture trees (detached checkouts):

| Variable | Checkout |
|---|---|
| `OPRUN_MAIN_TREE` | `234f56d` |
| `OPRUN_PRG05A_ORIGINAL_TREE` | `2c206a3` |
| `PRG04_ORIGINAL_TREE` | `e8ee522` |
| `OPRUN_PRG05B_FOUNDATION_TREE` | `6e14a53` |
| `OPRUN_C01_BASELINE_TREE` | `177eec4` |
| `OPRUN_C01_INDEPENDENT_BASELINE_TREE` | `b16ddc3` |
| `OPRUN_C01_DEFECTIVE_TREE` | `0d22405` |
| `OPRUN_NO_RENDERER_TREE` | `aed7fcf`, with a test-only `ffmpeg-static` stub exporting null |

The matrix, builds and product checks ran in a detached checkout of exactly `aed7fcf`. My new tests ran from the review branch, whose executable code is identical.

### Mandatory matrix (215 executions per runtime) and new tests

All rows: 0 fail, 0 cancelled, 0 skipped, 0 todo, exit 0, on the first run.

| Suite | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| Adaptive (18 files, including Codex's pack identity, refinements and C01 tests and my C01 and correction suites) | 62/62 | 62/62 |
| Queue | 22/22 | 22/22 |
| Strict finance and closure | 53/53 | 53/53 |
| Foundation | 15/15 | 15/15 |
| Security, tenants and onboarding | 59/59 | 59/59 |
| Restore and combined upgrade | 4/4 | 4/4 |
| **Claude F1 acceptance** (`prg05c-c01-pack-identity-independent.test.mjs`) | 4/4 | 4/4 |

**Overlap:** six onboarding tests run in two groups, so the 215 executions are **209 unique tests** per runtime, and 213 with my 4.

### Builds and static checks (on `aed7fcf`, Node 22.22.0)

The builds ran from a clean `env -i` (`NODE_ENV` and `OPRUN_*` confirmed absent).

| Command | Result | Exit |
|---|---|---|
| `npm test` | **73/73**; 141 contract files (13m12s) | **0** |
| `npm test -- --manifest` | **74/74**; 141 contract files; manifest matches (13m12s) | **0** |
| `node --test scripts/tenant-sweep.test.mjs` | 520 routes, 4555 requests, 0 leaks, 0 foreign rows changed, 0 server errors | 0 |
| `npm run verify:modules` | 66 modules, 0 problems | 0 |
| `npm run check:site` / `npm run smoke:test` | passed | 0 / 0 |
| `release-audit --base 234f56d…` | preservation passed; routes 829 → 832; element IDs 927 → 927 | 0 |
| `node --test scripts/design-catalogue.test.mjs`, then regeneration | 2/2; regeneration produced no diff | 0 |
| `verify-manifest` / `secret-scan` / `memory/validate` | 1024 files / 1005 files / valid | 0 |
| `npm audit --omit=dev` | 0 vulnerabilities | 0 |

**Litestream restore and historical activation receipt replay** ran inside the matrix (the restore group, my C01 upgrade and restore test, and my N1 correction suite) and again in my F1 legacy test.

### Browser suites (sequential)

| Command | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| `npm run test:onboarding-ui` | 24 | 24 |
| `npm run test:ui` | 37 | 37 |
| `npm run test:finance-ui` | 12 | 12 |
| `npm run test:reel-maker-ui` | passed | **first run exit 1**; 3 reruns passed (see below) |
| `prg05a-browser-independent` | 6 | 6 |
| `prg05a-reacceptance-browser` | 5 | 5 |
| `prg05b-browser-independent` | 5 | 5 |
| `prg05b-broader-browser` | 4 | 4 |
| `prg05c-c01-browser-n5` (permanent successor, unchanged) | 6 | 6 |
| **`prg05c-c01-pack-identity-browser` (new, O1)** | **6** | **6** |

### Historical characterisation (outside the totals)

| Run | Node 22.22.0 | Node 22.23.5 |
|---|---|---|
| F1 characterisation on the defective tree | 1/1, exit 0 | 1/1, exit 0 |
| F1 characterisation on the candidate | exit 1 (expected 409) | exit 1 (expected 409) |

### Failures and reruns

**`test:reel-maker-ui`, Node 22.23.5.** The first run exited 1 with a Playwright strict-mode violation: `getByText('Making your reel…')` matched both the `#rm-status` line and a newly rendered job card ("Making your reel… · 1:1"). This is a timing race in the test's non-exact selector. `scripts/test-reel-maker-ui.mjs` and the Reel Maker code are unchanged by the candidate, and the same suite passed on Node 22.22.0. Three sequential reruns on Node 22.23.5 passed. The first-run output and all three rerun outputs are kept in the evidence directory.

**My own test harness**, while I was developing it on Node 22.22.0, before the recorded runs. None of these were product defects:

1. A missing `async` on one test callback (a syntax error).
2. I expected the interview to remove an activity after a manual approval; it does not (I11).
3. I marked a snapshot as "clean" although it still contained the ambiguous pack while empty. The candidate correctly refuses it.
4. One browser check read the wrong status element, and another history had a pack sharing an activity's key, which correctly reports the pack first.

## 10. Next action

The central coordinator reviews this acceptance. **Recommendation:** formally close PRG-05C-C01 and treat it as ready for central C02 allocation; U1 and O1-S can be recorded as product decisions for later allocations. Codex keeps implementation ownership.

No C02–C11 implementation, runtime correction, main merge, deployment, migration, provider operation, payment, deletion, external communication or expenditure took place.
