# FE-02 command receipts

On the tested checkout, using the available Node 22.22.0 binary. Playwright 1.62.1 launched system Chromium 156.0.8078.79. Service workers were blocked for the focused synthetic contexts.

```sh
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 UI_CHROMIUM_PATH=/usr/bin/chromium
node22=/tmp/oprun-node22220/node_modules/node/bin/node
out=/dev/shm/fe02-final
"$node22" docs/programme/evidence/fe02/browser.mjs "$out/screens"
"$node22" docs/programme/evidence/fe01b/check.mjs "$out/appearance"
"$node22" qa/programme/eng09-connected-workflow-browser.mjs
"$node22" --test --test-concurrency=1 scripts/navigation-save-state.test.mjs qa/programme/eng09-connected-workflow.test.mjs scripts/branding-update-logo.test.mjs
"$node22" --test scripts/mobile-workspace.test.mjs
"$node22" scripts/verify-manifest.mjs
"$node22" scripts/secret-scan.mjs
"$node22" docs/programme/evidence/fe02/performance.mjs
```

The detached control checkout was at `bfc78ceabfb07f82fad02093b90eb8db6e284e0f`. Ran the historical test there with the same command and copied the identical performance harness into the control checkout for its samples. No control runtime files were edited. The historical test on FE-02 is reported separately with its expected old-design assertion failure.
