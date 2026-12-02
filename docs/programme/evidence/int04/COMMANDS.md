# INT-04 verification instructions

Use Node 22.22.0, Playwright 1.62.1 and Chromium 151.0.7922.34 (pinned revision 1234). The local fixtures used `TMPDIR=/dev/shm`, `PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright` and `SUPERPRO_SKIP_DOTENV=1`. All callers and messages are synthetic. The webphone check runs against its existing loopback Telnyx and SDK stand-ins.

```sh
node scripts/build-design-catalogue.mjs
node scripts/test-int04-phone-jobs.mjs /path/to/screens --baseline
node scripts/test-int04-phone-jobs.mjs /path/to/screens
INT04_LOCALE=hi node scripts/test-int04-phone-jobs.mjs /path/to/screens/hi
INT04_LOCALE=ur node scripts/test-int04-phone-jobs.mjs /path/to/screens/ur
INT04_LOCALE=en node scripts/test-int04-phone-jobs.mjs /path/to/screens/en
node scripts/test-fe05r-final-ui.mjs
node scripts/test-webphone-ui.mjs
node --test --test-concurrency=1 scripts/localization-dictionary.test.mjs scripts/mobile-workspace-fe03.test.mjs scripts/public-site.test.mjs scripts/web02-workforce.test.mjs scripts/web03-showroom.test.mjs qa/programme/eng09-connected-workflow.test.mjs
node --test --test-concurrency=1 scripts/tenant-isolation.test.mjs scripts/growth-publishing-security.test.mjs scripts/growth-schedule.test.mjs scripts/studio-projects.test.mjs scripts/comms.test.mjs
FE03A_TRIALS=2 node docs/programme/evidence/fe03a/matched.mjs
node scripts/build-design-catalogue.mjs --check
node scripts/build-site.mjs --check
node scripts/update-manifest.mjs
node scripts/verify-manifest.mjs
node scripts/secret-scan.mjs
```

Use the accepted baseline checkout with the new test harness copied into it for `--baseline`. Compare performance serially across the control and candidate after other application runs have stopped. The original before-run assertion counted buttons only. The dock has both links and buttons, so the corrected test checks all five actual controls. The failing first-run receipt is retained. Durable storage remained below the 512 MiB qualification threshold (9,400,320 bytes available on the checked overlay). The full suite was not invoked.
