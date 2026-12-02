# Focused verification

Node v22.22.0 and Chromium 156.0.8078.79 on synthetic loopback. The browser package is Playwright 1.62.1. Chrome here is the local system binary. CI uses the lockfile-pinned browser.

```sh
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 UI_CHROMIUM_PATH=/usr/bin/chromium
node22=/tmp/oprun-node22220/node_modules/node/bin/node
"$node22" docs/programme/evidence/fe03/browser.mjs /dev/shm/fe03-frozen/adaptive
"$node22" docs/programme/evidence/fe02/browser.mjs /dev/shm/fe03-frozen/dock
"$node22" --test scripts/mobile-workspace-fe03.test.mjs
"$node22" scripts/test-navigation-fe03-ui.mjs
"$node22" docs/programme/evidence/fe01b/check.mjs /dev/shm/fe03-final/appearance
"$node22" --test --test-concurrency=1 qa/programme/eng09-connected-workflow.test.mjs scripts/branding-update-logo.test.mjs
"$node22" qa/programme/eng09-connected-workflow-browser.mjs
"$node22" scripts/verify-manifest.mjs
"$node22" scripts/secret-scan.mjs
"$node22" docs/programme/evidence/fe03/performance.mjs
```

The FE-01B appearance check ran on the earlier FE-03 checkpoint `b7d627e9138e866dacb65323f14c3bd1abf0e94f`. The full original dock suite was rerun at the accepted FE-01B publication and passed 9/9. The broader navigation successor was rerun at c9b706319fa4ca7b1debb8f37c1c3eeaeffbdb9a after aligning its exact Finance heading with the accepted runtime. The earlier candidate returned 8/9 with the original Menu-only assertion still present. The mandatory current gate runs both a clean pinned original and the current full successor.
