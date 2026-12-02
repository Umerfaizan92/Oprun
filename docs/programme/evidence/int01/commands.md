# Integration commands

The merge commit has FE-06 as first parent and WEB-02 as second parent. WEB-01 is a WEB-02 ancestor. Detached WEB-02 control used the same system browser binary.

```sh
node scripts/build-ds.mjs
node scripts/build-site.mjs
node scripts/build-design-catalogue.mjs
node scripts/update-manifest.mjs
export TMPDIR=/dev/shm OPRUN_TEST_SCRATCH=/dev/shm SUPERPRO_SKIP_DOTENV=1
export UI_CHROMIUM_PATH=/usr/bin/chromium PLAYWRIGHT_CHROMIUM_EXECUTABLE=/usr/bin/chromium
node scripts/engineering-check.mjs full
node scripts/engineering-check.mjs browser
node scripts/engineering-check.mjs security
node scripts/engineering-check.mjs production-ai
node scripts/engineering-check.mjs harness
node scripts/engineering-check.mjs contracts
node --test --test-concurrency=1 scripts/breakpoints.test.mjs scripts/design-catalogue.test.mjs scripts/localization-dictionary.test.mjs scripts/public-site.test.mjs scripts/public-site-v2.test.mjs scripts/web02-workforce.test.mjs scripts/mobile-workspace-fe03.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/programme-payment-currency.test.mjs
node --test qa/programme/c03-registry-isolation-d2-successor.test.mjs
node scripts/build-site.mjs --check
node scripts/verify-manifest.mjs
node scripts/secret-scan.mjs
node scripts/test-site-ui.mjs
node docs/programme/evidence/fe06/browser.mjs /dev/shm/int01-results/console
node docs/programme/evidence/fe02/browser.mjs /dev/shm/int01-results/dock
node qa/programme/eng09-connected-workflow-browser.mjs
FE04_SCREENSHOTS=/dev/shm/int01-results/journey node --test docs/programme/evidence/fe04/journey.test.mjs
node docs/programme/evidence/fe03a/browser.mjs /dev/shm/int01-results/adaptive
node docs/programme/evidence/fe03a/matched.mjs
```

All commands used Node 22.22.0. The gate treats shared memory as focused scratch only and independently enforces durable /tmp for full verification. The full and browser preflight receipts are preserved. The initial registry successor command used the wrong directory and was corrected to qa/programme. All external-provider credentials were absent from the fixture servers.
