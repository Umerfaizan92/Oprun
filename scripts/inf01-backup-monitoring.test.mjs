import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installPlatformHealth } from '../src/platform-health.js';

test('backup monitoring distinguishes separate, shared and unconfirmed bucket configuration', () => {
  for (const [mode, primary, backup, expected] of [
    ['disk', '', 'backup', null],
    ['disk', 'primary', 'backup', null],
    ['s3', '', 'backup', null],
    ['s3', 'primary', '', null],
    ['s3', 'shared', 'shared', false],
    ['s3', 'primary', 'backup', true]
  ]) {
    const routes = new Map();
    const env = { RENDER: '1', OBJECT_STORAGE_MODE: mode, OBJECT_STORAGE_BUCKET: primary, BACKUP_S3_BUCKET: backup };
    installPlatformHealth({ get: (path, ...handlers) => routes.set(path, handlers) }, {
      env,
      db: { prepare: () => ({ all: () => [] }) },
      platform: { identity() {}, permit() { return () => {}; } }
    });
    routes.get('/api/operator/platform/backups').at(-1)({}, {
      json(result) {
        assert.equal(result.primary_files.separate_from_backup, expected);
        assert.equal(result.primary_files.ready, false);
        assert.equal(result.restore_drill.recorded, false);
      }
    });
  }
});
