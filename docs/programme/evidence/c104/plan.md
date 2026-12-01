# CP104 implementation plan

Base CP103 0dee7f81c1bd7b2043d23acc4a03e1ce35e374e4. Slice C1 applies existing C03-09/10/13 and CP076-A01/A07/A09 privacy, scope and disclosure requirements. Local evidence identifiers C1-1 listing, C1-2 immutable editor/history, C1-3 isolated deployment and C1-4 accessibility/localisation identify this checkpoint only.

Expected changes: src/c03-evidence.js and src/server.js for one isolated owner GET, saas/workspace.html, saas/workspace-evidence.js, saas/workspace-evidence-copy.js and saas/workspace-evidence.css for the owner register within Workforce, qa/programme/c03-slice-c1.test.mjs for authenticated routes and browser coverage, and a separately named route successor if needed. Reuse command/detail routes and existing workers/configuration reads. No new schema. Use bounded signed tenant-bound keyset pagination without filters. Register the list only for the synthetic IPC test launcher; install Slice A schema in an empty running fixture after normal startup validation, as prior tests do. Never amend the fence.

Run focused routes, browser layouts, old and current tests on both Node releases and established verification if physical scratch is sufficient. Publish receipts, screenshots, checkpoint, programme records and manifest, then stop for CP105. Existing identity, registry, reviewer and activation gates remain open.
