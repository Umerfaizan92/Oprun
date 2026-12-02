# Oprun accelerated development protocol V2.1

## Ownership

| Role | Primary responsibility |
| --- | --- |
| Central ChatGPT | Programme governance, architecture, scope and activation decisions |
| Codex | Primary engineering, implementation ownership and consolidated self-review |
| Claude | Critical independent security and release acceptance |
| Gemini Pro | Technical specifications, architecture analysis, routine review, UX and compatibility |
| Grok Pro | Targeted research and technology intelligence |
| ChatGPT Work | Documentation and continuity |
| Automated CI | Repeatable verification and execution evidence |

Give each implementation scope one owner. Bundle related work under a frozen baseline and fix routine defects within the authorised scope. Request independent review at meaningful security and release boundaries. Escalate a material authority, data, financial or activation decision with evidence. Continue unaffected work.

## Verification by risk

- Routine engineering uses Node 22.22.0, matching current Render production and staging build pins. Use the nearest affected checks and a relevant integration test. Keep original failures, reruns and any fixture pins.
- Consolidated milestones recheck related acceptance surfaces and Node 22.23.5 compatibility. Release qualification requires the established full and manifest gates on both versions, applicable browser and operational checks, and independent acceptance.
- Use separate clean worktrees for tested revisions. Record the full Git commit, tree, command, runtime, fixture revisions, dependency lock digest and exit status. Publish evidence separately from the tested executable if evidence would change its manifest. Compare the publication-only diff and read back the remote ref.
- Keep historical reproductions on their original pins. A current successor defines the intended invariant and its comparison baseline. Changes to earlier exception scopes require an explicit decision. Preserve F1–F7 and CP104–CP109 independent tests.
- Treat preflight blocks, harness defects, test failures and unavailable environments as separate results. Stable fixture settings and preserved logs take precedence over retries.

## Reproducible commands

Install with `npm ci` from the existing lockfile. Reuse an existing compatible installation across repeated runs in the same checkout. For a shared local worktree dependency installation, verify the lockfile digest, platform and Node ABI first. CI reuses npm's download cache, then runs the lockfile installation in each checkout. The Playwright cache key includes platform, architecture and lockfile. Install chromium through the local package with `npm exec -- playwright install chromium`. Set `PLAYWRIGHT_BROWSERS_PATH` to that cache before running the browser profile.

Use `OPRUN_RECEIPT=/absolute/new-file.json node scripts/engineering-check.mjs PROFILE` from a clean checkout. Capture stdout and stderr separately. Scratch defaults to the OS temporary directory. Set `OPRUN_TEST_SCRATCH` for focused runs where needed.

| Profile | Intended scope |
| --- | --- |
| `harness` | Child startup, teardown and current route inventory |
| `contracts` | C01 context, C02 foundation and C03 registry |
| `live` | Established live application stage with synthetic integrations |
| `c02-v3` | C02 historical migration successor. Requires `OPRUN_C02_V3_TREE` as a clean CP064 checkout with its compatible dependencies. |
| `browser` | Pinned Chromium preflight and responsive UI regression |
| `full`, `manifest` | Established builds with a durable real `/tmp` and at least 512 MiB available at preflight |

The full scratch floor is a preflight threshold. It does not guarantee enough space for every checkout or concurrent run. Never redirect full preview scratch to shared memory. Use an absolute checksum-pinned `LITESTREAM_BIN` where required and preserve each suite's specific archive-versus-binary checksum policy. For other historical suites, obtain their exact checkout and fixture variables from their checkpoint evidence. A missing pin is an environmental block.

Normal functional browser contexts block service workers for determinism. Existing dedicated service-worker and mobile installation checks remain release controls. Run release UI suites from the existing CI workflows. CI retains its existing main/PR triggers and runner tiers. The parallel Node 22.23.5 and full-manifest qualification commands are executed on an authorised milestone worktree with the same profiles. Production deployment remains a separate decision.
