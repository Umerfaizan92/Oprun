# FE-05R focused verification

```sh
export PATH=/tmp/oprun-node22220/node_modules/node/bin:$PATH
export TMPDIR=/dev/shm PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright SUPERPRO_SKIP_DOTENV=1
export UI_SCREENSHOT_DIR=/dev/shm/fe05final-shots UI_SHOTS=/dev/shm/fe05final-comms
node --test --test-concurrency=1 scripts/localization-dictionary.test.mjs scripts/webphone.test.mjs scripts/comms.test.mjs scripts/channel-operations.test.mjs
node scripts/test-fe05r-final-ui.mjs
node scripts/test-comms-ui.mjs
node scripts/build-design-catalogue.mjs --check
node scripts/build-site.mjs --check
node scripts/update-manifest.mjs
node scripts/verify-manifest.mjs
node scripts/secret-scan.mjs
git diff --check
```

The existing communications suites use synthetic data and loopback provider stand-ins. The new browser test uses disposable tenant sessions and synthetic staff messages. No live call or credential was used. Phone error responses and a late Team Chat read were injected by the browser test. Full integration was not run. The durable overlay reported 42,102,784 bytes available against the established 536,870,912-byte minimum. Temporary shared memory was used for focused fixtures only.

The original browser failures record wrong test assumptions about the mobile proxy tabs and document-wide language tagging, plus a real translated Phone section-key collision and light-theme Team Chat contrast issue. The explicit Phone section IDs preserve section selection across translations. Light-theme Send text now contrasts with the existing burnished gold background.
