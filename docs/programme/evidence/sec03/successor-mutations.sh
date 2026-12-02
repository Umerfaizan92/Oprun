#!/usr/bin/env bash
# SEC-03 mutation check of the CP108 isolation successor. Runs ONLY in the scratch worktree /tmp/sec03-mut (detached 80a3894),
# applies one unauthorised reference at a time, runs the successor's repository scan, then resets that scratch worktree.
set -u
W=/tmp/sec03-mut; N=${1:-/home/claude/node2222/node_modules/.bin/node}
cd $W; [ "$(git rev-parse HEAD)" = 80a3894eef168ec1c2d182be2768f48e7515349d ] || exit 9
scan(){ $N --test --test-name-pattern='^C03-01/14' qa/programme/c03-registry-isolation-d2-successor.test.mjs >/tmp/sec03-scan.log 2>&1; grep -qE '^# fail 0' /tmp/sec03-scan.log && echo pass || echo FAIL; }
reset(){ git reset -q --hard; git clean -fdq; }
echo "baseline $(scan)"
m(){ name=$1; shift; "$@"; echo "$name $(scan)"; reset; }
m M01-server-import bash -c "echo \"import { createDurableRequirementRegistry } from './c03-requirement-registry-d2.js';\" >> src/server.js"
m M02-startup-ddl bash -c "echo \"db.exec('CREATE TABLE IF NOT EXISTS c04_fixture_records(x TEXT)');\" >> src/db.js"
m M03-package-script bash -c "sed -i 's#\"test\": \"node scripts/verify-all.mjs\"#\"test\": \"node scripts/verify-all.mjs\", \"registry\": \"node src/c03-requirement-registry-d2.js\"#' package.json"
m M04-render-start bash -c "printf '# startCommand: node src/finance/c04-foundation.js\n' >> render.yaml"
m M05-ci-wiring bash -c "printf '      - run: node -e \"import(\\\"./src/c03-requirement-registry.js\\\")\"\n' >> .github/workflows/ci.yml"
m M06-cross-library bash -c "echo \"import '../c03-requirement-registry-d2.js';\" >> src/finance/c04-foundation.js"
m M07-moved-library git mv src/c03-requirement-registry-d2.js src/registry-d2-moved.js
m M08-duplicate-self bash -c "grep -m1 \"const ddl = readFileSync\" src/c03-requirement-registry.js >> src/c03-requirement-registry.js"
m M09-frontend-reference bash -c "echo \"<script>fetch('/api/registry_state')</script>\" >> saas/workspace.html"
m M10-new-tracked-script bash -c "echo \"import('../src/finance/c04-foundation.js')\" > scripts/new-tool.mjs && git add scripts/new-tool.mjs"
m M11-dockerfile bash -c "printf 'FROM node:22\nCMD [\"node\",\"src/c03-requirement-registry-d2.js\"]\n' > Dockerfile && git add Dockerfile"
m M12-finance-call bash -c "echo \"export const ledger=createSyntheticCommerceFoundation;\" >> src/finance/c04-foundation.js"
m M13-untracked-file bash -c "echo \"import('../src/c03-requirement-registry-d2.js')\" > scripts/untracked-tool.mjs"
m M14-string-concatenation bash -c "echo \"await import('./c03-requirement-' + 'registry-d2.js');\" >> src/server.js"
