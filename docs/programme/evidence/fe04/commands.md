# FE-04 receipts

Node 22.22.0 and system Chromium. All browsers used isolated synthetic fixtures.

```sh
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 UI_CHROMIUM_PATH=/usr/bin/chromium
node22=/tmp/oprun-node22220/node_modules/node/bin/node
FE04_SCREENSHOTS=/dev/shm/fe04-results/screens "$node22" --test docs/programme/evidence/fe04/journey.test.mjs
"$node22" docs/programme/evidence/fe03a/matched.mjs
"$node22" docs/programme/evidence/fe02/browser.mjs /dev/shm/fe04-results/dock
"$node22" qa/programme/eng09-connected-workflow-browser.mjs
"$node22" qa/programme/c02-operational-browser.mjs
"$node22" --test scripts/breakpoints.test.mjs scripts/design-catalogue.test.mjs scripts/localization-dictionary.test.mjs scripts/mobile-workspace-fe03.test.mjs
"$node22" scripts/verify-manifest.mjs
"$node22" scripts/secret-scan.mjs
```

The three WEB-01 checks were independently run together on the accepted FE-03A checkout and reproduced 3 failures. Original navigation assertions and the accepted successors were left unchanged. The journey browser suite passed on the identical working runtime immediately before freeze. No quotation issuance endpoint was exercised. Failed-attempt logs preserve the rendering or fixture failures encountered before final verification.
