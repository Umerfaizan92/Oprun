#!/usr/bin/env bash
set -u
export TMPDIR=/dev/shm SUPERPRO_SKIP_DOTENV=1
dir=/dev/shm/c104-logs
version="$1"
if [[ "$version" == 22.22.0 ]]; then b=/tmp/oprun-node22220/node_modules/node/bin; else b=/tmp/oprun-node22/node_modules/node/bin; fi
export PATH="$b:$PATH"
pin(){
  local label="$1" root="$2"
  shift 2
  (cd "$root" && git rev-parse HEAD && node --test "$@") > "$dir/$version-$label.log" 2>&1
  printf '%s %s exit=%s\n' "$version" "$label" "$?" >> "$dir/$version-history.receipt"
}
pin F6 /dev/shm/oprun-cp079/cp078 qa/programme/c03-route-f6-successor.test.mjs
pin F7 /dev/shm/cp083/pin --test-name-pattern='Current inventory successor' qa/programme/c03-v3-hardening-independent.test.mjs
pin identity-F7 /dev/shm/c104-cp103 qa/programme/c03-f7-identity-successor.test.mjs
