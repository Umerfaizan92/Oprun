# ENG-01 completion

## Provenance and scope

Accepted CP109 resolved to `eb1b7b5025c1ccdc99748b8befecb30ea4c741dc` at the independent remote branch. CP108 publication is an ancestor. C03 Slice D1 is closed within its isolated synthetic scope. ENG-01 branched from CP109.

Tested commit `97ae7f3b61620ca42220e346ec049bb9eb0ae282`. The publication commit is the commit containing this report on `codex/accelerated-engineering-foundation-01`. The procedure compares the local publication commit with a remote ref readback. [CP109](CLAUDE-PRG05C-C03-SLICE-D1-ACCEPTANCE-109.md)

## Delivered

- The shared test launcher, established live stage and primary browser suite now reserve a loopback port inside the child using the OS. IPC readiness requires a matching random challenge. An occupied explicit fixture port is correctly reported. Shutdown waits for the child and removes only its own scratch. The test-only branch in `src/server.js` establishes the correct local public origin before application construction. Deployment listeners, providers, routes, schemas, authorisation and business logic are preserved.
- The engineering runner checks durable scratch, clean worktree provenance, exact Node versions, SQLite dependency readiness, fixture pins and pinned browser launch. It starts with a bounded environment and preserves a fresh receipt with the commit, tree, lock digest, runtimes, command and result. Captured logs remain outside the test workspace. The full profiles require real durable `/tmp`; preview checks remain in place.
- The browser profile validates the installed Playwright and Playwright Core lock versions and launches their Chromium before running the existing assertions. Main functional contexts and shared owner fixtures block service workers. Dedicated PWA and installation checks retain their original paths.
- CI preserves its existing triggers and runner tiers. It pins Node 22.22.0 in the affected jobs, retains npm download caching, adds browser caching by lock and platform, installs each visual branch's browser revision and uploads receipts. No deployment workflow was added or enabled. The lockfile and both Render blueprints are preserved. Workflow syntax was parsed locally. Hosted CI execution and cache utilisation remain unverified.
- A separate current successor compares the literal route declaration multiset against CP109 and checks that the private registry and worker-identity modules remain outside the server boundary. Historical tests and exception scopes remain intact. Dynamically assembled routes were outside this static comparison; relevant route behaviour was exercised in the live and browser tests.
- Existing dependency installs can be reused for successive local runs after checking lockfile, ABI and platform. Hosted test jobs retain lockfile-based `npm ci` from a warm cache. No dependency or tool revision was upgraded.

[Protocol V2.1](OPRUN-ACCELERATED-DEVELOPMENT-PROTOCOL-V2.1.md) · [Outstanding requirements](OPRUN-OUTSTANDING-REQUIREMENTS-REGISTER.md) · [Reliability dependency map](OPRUN-LONG-TERM-RELIABILITY-DEPENDENCY-MAP.md)

## Consolidated self-review and verification

The review checked port-zero gating, binds to loopback, same-origin defaults for fixture overrides, child provenance and shutdown, authorised scope, scratch refusal and cleanup, dependency and browser pins, workflow triggers, and exact changed-file boundaries. No production route or feature was added or activated.

| Selection | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| Harness and current route declarations | 3/3 | 3/3 |
| C01/C02/C03 selected contracts | 12/12 | 12/12 |
| Established live integration stage | 54/54 | 54/54 |
| CP064-pinned C02 migration selection | 5/5 | 5/5 |
| Responsive browser suite with Playwright 1.62.1 | 37/37 | 37/37 |
| Full and manifest-inclusive full builds | Both blocked at preflight | Both blocked at preflight |

Standalone syntax verification passed 7/7 and programme memory validation passed. Missing fixture and missing browser preflight probes exited 2 with actionable diagnostics. The initial live and browser development runs passed their application assertions. The initial browser run crossed the test commit boundary and the runner correctly marked its result `commit-changed`. It is preserved as development evidence and excluded from the frozen results. On the first frozen candidate, Node 22.23.5 timed out on the second staff-role change. The old test accepted a status message emitted before the member list was refreshed. ENG-01 waits for each role PATCH to succeed and for the selected role to be rendered from persisted state before issuing the next action. The original timeout is preserved. The final standalone checksum manifest and secret scanning passed.

Durable `/tmp` had 48,046,080 bytes free against the 536,870,912-byte full preflight threshold. Full verification therefore did not execute in this environment. CP109 full-build results remain baseline evidence. The focused run used isolated shared-memory scratch. The unsafe preview storage substitution was not used. Release verification remains open on adequate durable scratch. Existing fixed-port tests that deliberately exercise collision or security conditions and other specialised legacy launchers remain available.

[Verification receipts and exact commands](evidence/eng01/) · [Exact changed files](evidence/eng01/changed-files.txt)

Stop for central acceptance.
