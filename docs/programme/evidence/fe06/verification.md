# Verification receipts

Node 22.22.0 and system Chromium on synthetic loopback. Third-party requests were blocked. The baseline used the same executable harness in a detached worktree at b87629a22ff396d06003db14e97ab5efca233beb.

```sh
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1 UI_CHROMIUM_PATH=/usr/bin/chromium
node docs/programme/evidence/fe06/browser.mjs /dev/shm/fe06-results/control --control
node docs/programme/evidence/fe06/browser.mjs /dev/shm/fe06-results/final
node --test scripts/operator-executive.test.mjs scripts/console-page-merge.test.mjs scripts/agent-defaults.test.mjs
node scripts/verify-manifest.mjs
node scripts/secret-scan.mjs
```

The first browser attempt used an ambiguous selector shared by a section index button and its heading. The corrected probe targets the heading. See [initial failure](initial.log) and [exit receipts](exits.txt).
