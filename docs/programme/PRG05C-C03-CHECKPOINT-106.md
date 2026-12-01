# CP106 — Owner evidence pagination recovery

## Provenance

| Item | Commit |
| --- | --- |
| CP104 runtime | `668d749895b1cfef5d333d8d0ca5868b9eb1e371` |
| CP104 publication | `1040fa7fe002fc6579e0460ddf304157775ed9e7` |
| CP105 independent baseline and branch parent | `0ac618a7d05fb86f246b10c1ef4e584272b7d5a0` |
| Plan published before runtime changes | `412920c2ab3d5fd96eb479119346572243fc40be` |
| Frozen verification candidate | `0dabd7a4873f5f0913bc5f8a3dafeea4ac8ab88d` |

[Plan](evidence/c106/plan.md) · [CP105 report](CLAUDE-PRG05C-C03-SLICE-C1-ACCEPTANCE-105.md) · [Unchanged CP105 reproduction](evidence/c105/c105-browser.test.mjs) · [CP104 report](PRG05C-C03-CHECKPOINT-104.md)

## C1-UI-01 reproduction and correction

The unchanged independent reproduction ran against the pinned CP104 runtime on both Node versions. An invalid cursor on page one showed the evidence-fields error, left Next page enabled with the rejected cursor, and disabled First page. On page two it showed the same misleading error while First page remained available. The original observation JSON and TAP output are preserved below.

A list request using a cursor that receives HTTP 400 with code `C03_INVALID_PAGE` now clears the rows and both cursor positions before issuing one first-page request. A successful recovery announces “The list position expired. Showing the first page.” and uses the newly returned cursor for subsequent navigation. If the first-page request fails, a separate Retry control makes a deliberate cursor-free request. A first-page refusal cannot enter the automatic recovery branch again. An authority refusal uses the established unavailable path. Metadata validation copy and save handling are unchanged.

The recovery stays within the original request generation. Both the rejection and the recovery response are checked against the current view and owner session before updating private state. The successor tests delay responses across logout, workspace replacement, owner role loss and leaving Workforce. They also delay the invalid navigation response until after leaving and check that it cannot start another request.

The dedicated copy key has English, Hindi, Urdu and Arabic entries and inherits English fallback and the existing RTL conventions. The successor exercises all five language cases using the actual browser interface. [Successor](evidence/c106/pagination.test.mjs)

## Verification

The historical reproduction uses the unchanged CP105 browser test copied into a detached checkout of CP104. The current selection retains the independent locale and viewport matrix, keyboard checks, access and late-response tests, and normal-deployment isolation. The historical state-and-recovery test intentionally asserts the old result. Its focused correction successor is separately named.

| Selection | Node 22.22.0 | Node 22.23.5 |
| --- | --- | --- |
| Pinned CP104 defect reproduction | 1/1 | 1/1 |
| CP106 browser successor | 9/9 | 9/9 |
| CP104 focused, stylesheet order and catalogue consistency | 8/8 | 8/8 |
| Applicable unmodified CP105 browser selection | 4/4 | 4/4 |

The first two successor cases deliver a stale cursor in the browser, let the actual server reject it with HTTP 400, verify that the automatic recovery request has no cursor, and confirm that the next navigation uses a different cursor. The failure case rejects both the stale request and the automatic first-page request, then confirms a user-triggered retry. The evidence includes the executable launcher, TAP outputs and exit receipts. [Verification evidence](evidence/c106/verification/) · [Historical outputs](evidence/c106/original/)

The initial reproduction on the CP105 continuation encountered an unrelated revision-read timing assertion on Node 22.23.5. The pinned CP104 rerun completed on both versions and reproduced the cursor defect. Initial successor runs expected the wrong logout destination. The harness now expects the existing redirect to the site root. Runtime logout behaviour is unchanged.

A complete CP105 baseline verification of 73/73 and 74/74 on both Node releases is accepted as recorded. CP106 did not repeat those full builds. The available overlay capacity at `/tmp` was approximately 52 MiB and was insufficient to provision safe scratch for the full runs. The focused browser fixtures used `/dev/shm`. That location cannot replace the durable `/tmp` requirement in the preview security check. Preview storage policy was preserved.

## Programme register

**P1-C03-EXPORT, open under P1.** The ordinary tenant data export returns HTTP 500 with populated C03 records in isolated fixtures. CP105 reproduced it on CP103 and CP104 and observed no sensitive evidence leakage. It predates CP104 and requires an authorised export solution before normal C03 deployment. CP106 leaves this path untouched.

CP105’s deferred interface refinements remain recorded. They include initial loading and errors, overlapping unavailable and empty copy after authority loss, RTL alignment of mixed-direction values, browser-local date input display and global mobile overlays.

D1, D2, P1, PRG08, O4, E19, ACT-LT, V-10 and V-11 remain open. V3-1, V3-2, H-1, L-1 and instrumented migration remain registered. Existing deployment fences and deferred identity, reviewer and eligibility boundaries are preserved.

## Publication and exact inventory

The publication is the commit containing this report on `codex/prg05c-c03-slice-c1-pagination-correction-106`. The publication-only diff from the frozen candidate contains documentation, evidence, programme memory and manifest entries. The remote ref is checked against the local publication commit after pushing.

Runtime changes are limited to `saas/workspace-evidence.js` and `saas/workspace-evidence-copy.js`. The stylesheet and catalogue, original CP104 and CP105 tests, screenshots and reports, backend, authorisation, schema, routes and deployment files are preserved. [Exact file inventory](evidence/c106/changed-files.txt)

Stop for targeted independent CP107 acceptance.
