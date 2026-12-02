# Focused verification commands

The test server used disposable SQLite databases and synthetic sessions. Communications delivery tests used a loopback substitute. Studio used generated colour and motion patterns. Preview data and files stayed in the isolated fixture.

```sh
export PATH=/tmp/oprun-node22220/node_modules/node/bin:$PATH
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1
export PLAYWRIGHT_BROWSERS_PATH=/tmp/oprun-playwright
export UI_SCREENSHOT_DIR=/dev/shm/fe05r-shots UI_SHOTS=/dev/shm/fe05r-shots
node --test --test-concurrency=1 scripts/comms.test.mjs scripts/channel-operations.test.mjs scripts/growth-media-publish.test.mjs scripts/tenant-isolation.test.mjs scripts/integration-tenant.test.mjs scripts/mobile-workspace-fe03.test.mjs
node scripts/test-comms-ui.mjs
node scripts/test-channel-operations-ui.mjs
node scripts/test-seo-ui.mjs
node scripts/test-media-studio-ui.mjs
node scripts/test-fe05r-presentation.mjs
node scripts/build-design-catalogue.mjs --check
node scripts/build-site.mjs --check
node scripts/update-manifest.mjs
node scripts/verify-manifest.mjs
node scripts/secret-scan.mjs
git diff --check
```

Full qualification requires the existing 512 MiB durable minimum. Shared memory was confined to focused fixtures. The diagnostic Studio run used a temporary copy that printed every axe result in lieu of stopping on the first one. Only the original suite is used for the Studio disposition.
