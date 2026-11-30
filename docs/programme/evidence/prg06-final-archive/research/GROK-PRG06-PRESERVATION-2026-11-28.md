# PRG-06 preservation clarification — 28 November 2026

Status: evidence note only. Does not rewrite `GROK-PRG06.md`.
Owner: Grok. No GitHub write was attempted in this batch.

## Original report

| Copy | Result |
|---|---|
| `/tmp/oprun-prg06/docs/programme/GROK-PRG06.md` | Present. SHA-256 `472c86bb41d965add348a55c810f33dfc9a21fbd2efeab42428abd5018fd2c26`. 350 lines. |
| `/workspace/artifacts/GROK-PRG06.md` | Same SHA-256. |

The original findings were not edited.

## Branch and commits

| Object | Where | Evidence |
|---|---|---|
| Branch `grok/prg06-industry-research-20261128` | Local only | `git rev-parse --abbrev-ref HEAD` returned that name. |
| Same branch on GitHub | Not found | `GET /repos/Umerfaizan92/Oprun/branches/grok/prg06-industry-research-20261128` returned 404 Branch not found. |
| Commit `27a7e0f72dae4fb0cc5766cda8e4c5af543d3335` | Local only | `git cat-file -t` returned `commit`. Parent is `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd`. Message: `Record PRG-06 official-source industry research.` Only path: `docs/programme/GROK-PRG06.md`. |
| That commit on GitHub | Not found | `GET /repos/Umerfaizan92/Oprun/commits/27a7e0f72dae4fb0cc5766cda8e4c5af543d3335` returned 422 No commit found. |
| Base `234f56d9818da0590d5dabf1a4fa7b7a8139a7dd` | Local and GitHub | GitHub returned that SHA and the message `[skip render] Stabilize public website browser tests for streaming film`. Local parent matches. |

Publication claim: the research branch and commit `27a7e0f` are not on GitHub. Earlier push and branch-creation calls returned 403. This batch did not retry a write.

## Other programme files seen, not owned here

Read-only listing of `docs/programme` on `codex/programme-audit-20261128` at `fc8c43365a7187b3f5da5a2e494fec502109968b` showed:

- `INITIAL-CHECKPOINT-2026-11-28.md`
- `PAYMENT-AUDIT-2026-11-28.md` — ChatGPT, PRG-03 / T-271 Stripe refund precision. No industry research assignment.
- `RENDER-CHECKPOINT-2026-11-28.md` — ChatGPT, Render read-only inspection. No research assignment.

No conflict with PRG06-R01 or PRG06-R02. Those files were not edited.

## Next action

Continue at PRG06-R03. Do not push until write access is shown by a successful read-only permission change. ChatGPT may copy the local files onto a branch from `234f56d` if it has write access. It must not treat `27a7e0f` as a remote SHA.
