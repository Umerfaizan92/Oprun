# INF-01 verification

Tested executable 75d233f16447cc26ee3d8f979461f3390e8f5475. Each TAP file starts with the Git SHA and Node version. Both runs passed 16/16 with zero skips.

```bash
LITESTREAM_BIN=/tmp/oprun-restore-tool/litestream TMPDIR=/dev/shm node --test scripts/{inf01-backup-monitoring,platform-health,object-storage,reliability,restore-drill}.test.mjs
```

The prepared dependency cache was reused. A separate real Playwright launch on Node 22.22.0 using the cached revision 1234 returned Chromium 151.0.7922.34. No graphical or full integrated suite ran. The checkout recovery probe observed 9,273,344 free bytes on durable /tmp. The required minimum is 536,870,912 bytes.

The manifest and secret scanner run against the complete local publication tree. The publication SHA is reported externally after the remote ref comparison to avoid a self-referential commit.
