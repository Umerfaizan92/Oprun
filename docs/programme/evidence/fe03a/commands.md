# FE-03A verification

Control checkout is detached at accepted FE-03 publication 9ebf0a686ab948fa843db225be7b6c70616c1337. The identical matched runner was copied to the isolated control checkout. Do not regenerate earlier evidence. Node 22.22.0, system Chromium 156.0.8078.79 and Playwright 1.62.1 are available locally. All browser fixtures are synthetic loopback, block service workers and refuse external origins.

```sh
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 UI_CHROMIUM_PATH=/usr/bin/chromium
node22=/tmp/oprun-node22220/node_modules/node/bin/node
out=/dev/shm/fe03a-final
"$node22" docs/programme/evidence/fe03a/matched.mjs
"$node22" docs/programme/evidence/fe03a/browser.mjs "$out/adaptive"
"$node22" --test scripts/mobile-workspace-fe03.test.mjs
"$node22" docs/programme/evidence/fe02/browser.mjs "$out/dock"
"$node22" qa/programme/eng09-connected-workflow-browser.mjs
"$node22" scripts/verify-manifest.mjs
"$node22" scripts/secret-scan.mjs
```

The two-run diagnostic pilot was run with FE03A_TRIALS=2. It used the first uncommitted early-mount candidate, so its embedded commit identifies the baseline parent. It is retained as a failed design attempt, with equivalent pilot code subsequently captured at 96358ba1a5534f2e8a6d293c0e816fc5c242bc56.
