# CP104 — C03 Slice C1 owner evidence register

## A. Provenance and plan

| Evidence | Commit |
| --- | --- |
| CP103 consolidation and branch base | `0dee7f81c1bd7b2043d23acc4a03e1ce35e374e4` |
| CP102 independent identity acceptance, ancestor of CP103 | `69281f87b2ed3ee06aaca67363d77307d9a69e82` |
| Plan pushed before runtime changes | `bc89279574f8ce7e091cce56f63b22003584215d` |
| First runtime candidate | `982b01dea51c9fb7edb7cd62159182d1cefc7a79` |
| Test-only owner capability correction | `1d10b48d19c0e28903274fa94172eb6b01328531` |
| Final frozen runtime and tests | `668d749895b1cfef5d333d8d0ca5868b9eb1e371` |

Branch `codex/prg05c-c03-slice-c-owner-evidence-register-104`. Use the publication commit containing this report for review provenance and the pinned runtime above for verification. [Implementation plan](evidence/c104/plan.md) · [CP103](PRG05C-C03-CHECKPOINT-103.md) · [CP076](PRG05C-C03-CHECKPOINT-076.md) · [Slice A acceptance](CLAUDE-PRG05C-C03-SLICE-A-ACCEPTANCE.md) · [V3 acceptance](CLAUDE-PRG05C-C03-V3-HARDENING-ACCEPTANCE.md)

## B. Backend and list contract

`createC03EvidenceService(db).execute` and `.read` remain behind their original owner routes. The conditional collection GET adds `.list` with the existing owner middleware and the same in-transaction active workspace authorisation and exact schema readiness check. The tenant and actor come from the authenticated server session. The existing entitlement and session checks apply.

The list accepts `limit` of 1–50 with default 20 and optional `cursor` only. Immutable evidence UUIDs order the keyset. The signed cursor binds the version, tenant and last evidence UUID to the current server process. Tampered and foreign cursors receive the same invalid-page response. A server restart invalidates outstanding cursors, so a fresh list is required. Pagination is an ordered traversal of live records. It is not a snapshot across requests. The UI requests ten records at a time. Response fields are `items` and `nextCursor`. Each item contains the opaque evidence ID, category, subject kind, current status and revision. No totals, search, worker filters or bulk exports. The collection route sets `Cache-Control: no-store`.

## C. Interface and privacy

The Workforce view hosts the owner register. The current approved C01 configuration populates the activity and location selectors. The worker picker offers active worker records. The accepted service enforces scope, archived/inactive worker creation restrictions and all lifecycle rules independently. Existing `not_supplied`, `declared` and `submitted` labels describe unverified metadata. Dates are supplied by the owner. History reads use the existing detail GET and explicit revision. The editor passes the displayed revision as `expectedRevision`. Conflicts require a deliberate reload. A lost acknowledgement retains the UUID and exact JSON in page memory for deliberate retry. An authority change clears private UI state.

The summaries exclude conditions, issuer, masked reference, dates and worker identifiers. Private details use text nodes and the existing bounded metadata contract. The register has no local-storage, export, general search, AI or analytics integration. Existing server-side audit events contain revision, status and reason only. The browser exercised English, Hindi, Urdu and Arabic plus English fallback, with RTL on Arabic and Urdu. [English desktop history](evidence/c104/screenshots/en.png) · [Hindi tablet](evidence/c104/screenshots/hi.png) · [Urdu mobile](evidence/c104/screenshots/ur.png) · [Arabic mobile](evidence/c104/screenshots/ar.png) · [English fallback](evidence/c104/screenshots/ja.png)

## D. Isolated deployment boundary

The authenticated owner session advertises a test-only capability. The Workforce page requires this capability before it requests a list. The new collection GET exists only in the IPC test child with `NODE_ENV=test`, connected IPC, the established readiness token format and the explicit test flag. The test starts the real app on a fresh disposable database, then uses the existing private Slice A installer after normal startup checks. An ordinary test server without the flag returns 404 even when the disposable database has the empty schema. A populated evidence database is refused by the existing startup validator. The patch adds no installer, startup migration or changes to C02, C03 or worker identity schema and lifecycle code.

## E. Regression and historical inventory

The separately owned CP104 successor compares CP103 declarations in the two changed backend files and requires exactly one added isolated collection GET. Existing C03 POST and detail GET are preserved. The flags and schema/identity sources are checked. F6, F7 and the independent identity successor remain preserved on their earlier pins. The deliberate extra route and owner UI source files are historical inventory differences requiring independent disposition. CP104 does not extend the centrally approved F6 or F7 exceptions.

## F. Verification


The first executable was tested with Node 22.22.0 and 22.23.5, system Chromium, IPv4 loopback and disposable SQLite data. The environment had two allocated CPU cores, 8 GiB memory and no free overlay blocks under `/tmp`. Environment and launcher files are preserved under `evidence/c104/`. Run the launchers from the frozen worktree with equivalent local fixture paths. [Environment](evidence/c104/environment.txt) · [Focused and regression launcher](evidence/c104/run.sh) · [Shared-memory build launcher](evidence/c104/full-shm.sh)

| Selection | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| CP104 focused API, browser and route successor | 4/4 | 4/4 |
| Accepted Slice A behavioural selection | 3/3 | 3/3 |
| C01/C02/C03 and identity regression initial invocation | 38/46 | 38/46 |
| Same regression with pinned fixture paths supplied | 45/46 | 45/46 |
| Pinned F6, F7 and F7 identity successor | 3/3 | 3/3 |
| Pinned C02 six-route successor | 1/1 | 1/1 |
| Historical O1 on the CP075 pin | 0/1 | 0/1 |
| Standalone manifest and secret scan | exit 0 each | exit 0 each |
| Standard and manifest builds using default `/tmp` | exit 1 at scratch creation | exit 1 at scratch creation |

The two CP104 development failures were assertion issues. The disabled-route test attempted to parse an HTML 404 as JSON. A later structural check read only the first line of the multiline isolation condition. The corrected frozen run passes both checks. The browser lost-response test commits the first POST on the server, drops its acknowledgement, then verifies that the retry sends the same idempotency key and payload. It confirms one revision-1 creation by exercising the subsequent edit and reading revision 1 again. Browser page exceptions were absent. The injected connection abort is expected.

The initial larger regression omitted historical fixture paths and failed eight assertions per runtime. The corrected invocation leaves only the historical broad O1 exact-route assertion failing. The O1 behavioural portion runs before that assertion. The pinned CP075 baseline reproduces the approved historical route difference, and its six-route successor passes. For CP104 the collection GET is the additional difference. Keep the historical output separate from current route acceptance. These counts repeat the same test identities on different runtimes. The three Slice A selections exclude the pinned historical inventory assertion.

The first module sweep could not launch Chromium until the installed browser path was supplied. The rerun checked all 66 modules and exposed an actual Workforce regression in the first candidate. Opening Workforce in the normal owner session produced a 404 for the unavailable collection GET. The corrected candidate advertises a capability only on the authenticated isolated owner session. The collection GET retains its independent server-side owner authorisation. The normal UI skips the request entirely.

The owner capability executable repeated the focused group (4/4 on each runtime), the three Slice A behavioural tests (3/3 each), and the larger regression (45/46 each, with the same O1 historical failure). The standalone manifest and secret scans passed for both runtimes. The corrected module sweep checked all 66 modules with zero problems, including Workforce at desktop and mobile widths. The site check passed. [Corrected receipts](evidence/c104/final/) · [Module output](evidence/c104/final/22.22.0-modules.txt)

The shared-memory full plain builds on the owner-capability candidate completed at **72/73** on both runtimes. The failed aggregate contained two CP104 stylesheet assertions and the synthetic preview storage assertion. The final source restores `ds/layout.css` as the last linked sheet and regenerates the catalogue. Superseded manifest attempts were interrupted after the stylesheet failure was identified. The final candidate's default-scratch full commands were attempted on both runtimes. The environment blocker is `ENOSPC` in `mkdtemp('/tmp/superpro-verify-XXXXXX')`. The unmodified preview assertion cannot use `/dev/shm` because isolated preview storage must resolve under `/tmp`. No 73/73 or 74/74 result is claimed for the final candidate. The final targeted suite passed 8/8 per runtime, covering the four CP104 tests and four stylesheet/breakpoint and catalogue assertions. The final standalone checksum and secret scans passed. The final module sweep again passed all 66 checks. The final wider selection again passed 45/46 per runtime with only the historical O1 assertion failing. Slice A behavioural checks passed 3/3 on each runtime. [Final runtime receipts](evidence/c104/release/)

## G. Remaining requirements

CP105 must independently review the isolated list, workspace capability and separately named CP104 successor. Recheck the exact current executable with both Node runtimes. Keep F1–F7 within their prior approved scopes. The original CP077 command and authorization assertions remain available on their historical pins. Regular deployment remains fenced pending separate startup, retention and authorised writer decisions.

D1, D2, P1, PRG08, O4, E19, ACT-LT, V-10 and V-11 remain open. The CP102 strict durable gate remains 3/4 under its disabled-engineering exception. V3-1, V3-2, H-1, L-1 and instrumented migration remain registered. Representative claims are unsupported. Reviewer-facing Slice C, the Slice D licence registry, Slice E shadow eligibility and Slice F attachments and providers remain separate. There was no identity performance testing in CP104.

## H. Changed files and publication

- Backend `src/c03-evidence.js`, `src/server.js`.
- Workspace and generated catalogue `saas/design-system.html`, `saas/workspace.html`, `saas/workspace-evidence.js`, `saas/workspace-evidence-copy.js`, `saas/workspace-evidence.css`.
- Tests `qa/programme/c03-slice-c1.test.mjs`, `qa/programme/c03-slice-c1-route-successor.test.mjs`.
- Programme records `.claude/project-memory/PROGRESS.md`, this report and `SHA256SUMS.txt`.
- Plan, historical and current evidence, launchers, screenshots and receipts under `docs/programme/evidence/c104/`. The accompanying `changed-files.txt` enumerates every file.

The report's containing commit is the publication commit. The branch head and exact publication SHA are to be verified with `git ls-remote origin refs/heads/codex/prg05c-c03-slice-c-owner-evidence-register-104` after push. Compare it to `git rev-parse HEAD` and verify publication-only files against the frozen runtime. Stop for CP105 without opening another slice.
