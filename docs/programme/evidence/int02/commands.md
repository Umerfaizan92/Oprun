# INT-02 focused verification

Run from the integrated checkout with cached Playwright 1.62.1 and its pinned Chromium revision 1234.

```sh
export PATH=/tmp/oprun-node22220/node_modules/node/bin:$PATH
export TMPDIR=/dev/shm PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright SUPERPRO_SKIP_DOTENV=1
node --test --test-concurrency=1 scripts/public-site.test.mjs scripts/public-site-v2.test.mjs scripts/web02-workforce.test.mjs scripts/web03-showroom.test.mjs scripts/web04-public-qualification.test.mjs scripts/design-catalogue.test.mjs scripts/localization-dictionary.test.mjs scripts/mobile-workspace-fe03.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs qa/programme/eng09-connected-workflow.test.mjs
node qa/programme/eng09-connected-workflow-browser.mjs
node scripts/engineering-check.mjs security
node scripts/engineering-check.mjs production-ai
node scripts/test-site-ui.mjs
UI_SCREENSHOT_DIR=docs/programme/evidence/int02/screens node scripts/test-fe05r-final-ui.mjs
node scripts/test-int02-graphics.mjs docs/programme/evidence/int02/screens
node docs/programme/evidence/fe06/browser.mjs docs/programme/evidence/int02/screens/central
node scripts/web03-preview.mjs docs/programme/evidence/int02/screens/showroom
FE03A_TRIALS=3 node docs/programme/evidence/fe03a/matched.mjs
node scripts/build-site.mjs --check
node scripts/build-design-catalogue.mjs --check
node scripts/update-manifest.mjs
node scripts/verify-manifest.mjs
node scripts/secret-scan.mjs
```

Run the matched performance command serially on the FE-05R baseline first and then the candidate. Use synthetic owner fixtures and local application servers only. The performance JSON includes the measured executable, browser and sample conditions. Full integrated qualification requires 536,870,912 bytes on the established durable scratch allocation. The initial workspace and /tmp check found 41,603,072 bytes available on their shared overlay. The temporary checks use shared memory only.

Additional focused checks on Node 22.22.0 used:

```sh
node scripts/test-onboarding-interview-ui.mjs
node scripts/test-receptionist-ui.mjs
node scripts/test-media-studio-ui.mjs
node scripts/test-seo-ui.mjs
node scripts/web04-owner-review.mjs /dev/shm/int02-owner-review.html
node scripts/web04-review-check.mjs /dev/shm/int02-owner-review.html docs/programme/evidence/int02/screens/private
node scripts/engineering-check.mjs full
```

The final command stopped at the established durable preflight. Node 22.23.5 ran `node --test scripts/web03-showroom.test.mjs scripts/web04-public-qualification.test.mjs`. Reveal probes used the existing 500px scroll increments and observation window from `scripts/test-site-ui.mjs`. The serial probe recorded the text and geometry of any outstanding element.
