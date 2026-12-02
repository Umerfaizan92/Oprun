# Focused INT-03 verification

Node 22.22.0, Playwright 1.62.1 and Chromium 151.0.7922.34 (revision 1234). The isolated local fixtures used `TMPDIR=/dev/shm`, `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright` and `SUPERPRO_SKIP_DOTENV=1`. Node came from `/tmp/oprun-node22220/node_modules/node/bin`.

```sh
node scripts/build-design-catalogue.mjs
node scripts/build-ds.mjs
node scripts/build-site.mjs
node --test --test-concurrency=1 scripts/public-site.test.mjs scripts/web02-workforce.test.mjs scripts/web03-showroom.test.mjs scripts/web04-public-qualification.test.mjs scripts/mobile-workspace-fe03.test.mjs scripts/localization-dictionary.test.mjs qa/programme/eng09-connected-workflow.test.mjs
node scripts/test-int03-review.mjs docs/programme/evidence/int03/screens
node scripts/test-fe05r-final-ui.mjs
node scripts/test-site-ui.mjs
node docs/programme/evidence/fe06/browser.mjs docs/programme/evidence/int03/screens/central
node scripts/web04-owner-review.mjs /dev/shm/int03-owner-review.html /dev/shm/int03-private-intermediate
node scripts/test-int03-private-review.mjs /dev/shm/int03-owner-review.html docs/programme/evidence/int03/screens
FE03A_TRIALS=2 node docs/programme/evidence/fe03a/matched.mjs
node scripts/build-design-catalogue.mjs --check
node scripts/build-site.mjs --check
node scripts/update-manifest.mjs
node scripts/verify-manifest.mjs
node scripts/secret-scan.mjs
```

The historical locale contract initially rejected the new unscoped key `int03.chat`. The key was given a descriptive name and the original suite passed on rerun. Previous durable-scratch blocker carried forward. No full-suite preflight or unrelated full run was repeated.
