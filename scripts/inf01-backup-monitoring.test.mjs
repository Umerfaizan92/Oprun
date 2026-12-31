import { test } from 'node:test';
import assert from 'node:assert/strict';
import { installPlatformHealth } from '../src/platform-health.js';
import { createBackups } from '../src/reliability/backup.js';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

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

// All local backup fixtures use synthetic data; no live database or provider is contacted.
function localFixture(t) {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), 'inf01-local-backup-'));
  t.after(() => fs.rmSync(root, { recursive: true, force: true }));
  const base = path.join(root, 'backups');
  const clock = () => Date.parse('2026-12-29T12:34:56.000Z');
  const db = { exec() {}, prepare() { return { run() {}, all() { return []; }, get() { return null; } }; } };
  const env = { BACKUP_DISABLED: '1', BACKUP_SNAPSHOT_DIR: base, SYNTHETIC_SETTING: 'first' };
  const backups = createBackups({ db, env, clock });
  const key = 'super-pro/config/2026-12-29/2026-12-29T12-34-56-000Z.json';
  return { root, base, env, backups, key, file: path.join(base, key) };
}

test('local backups are private, atomic and never replace an existing object', async (t) => {
  const { base, env, backups, key, file } = localFixture(t);
  const first = await backups.configBackup();
  assert.equal(first.ok, true, first.error);
  assert.equal(first.key, key);
  const bytes = fs.readFileSync(file);
  assert.equal(fs.statSync(file).mode & 0o777, 0o600);
  assert.equal(fs.statSync(base).mode & 0o777, 0o700);
  assert.equal(fs.statSync(path.dirname(file)).mode & 0o777, 0o700);
  assert.deepEqual(await backups.get(key), bytes);
  env.SYNTHETIC_SETTING = 'second';
  assert.equal((await backups.configBackup()).ok, false, 'same key must not overwrite');
  assert.deepEqual(fs.readFileSync(file), bytes);
  assert.deepEqual(fs.readdirSync(path.dirname(file)), [path.basename(file)]);
  assert.equal((await backups.inventory()).configs.length, 1);
});

test('local backup writes refuse unsafe destinations and preserve unrelated files', async (t) => {
  const { root, base, env, backups, key, file } = localFixture(t);
  const outside = path.join(root, 'outside');
  fs.mkdirSync(outside, { mode: 0o700 });
  const sentinel = path.join(outside, 'protected.json');
  fs.writeFileSync(sentinel, 'unchanged');
  fs.mkdirSync(path.dirname(file), { recursive: true, mode: 0o700 });
  for (const kind of ['symlink', 'hardlink']) {
    if (kind === 'symlink') fs.symlinkSync(sentinel, file);
    else fs.linkSync(sentinel, file);
    const before = fs.lstatSync(file).ino;
    assert.equal((await backups.configBackup()).ok, false, kind);
    assert.equal(fs.lstatSync(file).ino, before);
    assert.equal(fs.readFileSync(sentinel, 'utf8'), 'unchanged');
    assert.deepEqual(fs.readdirSync(path.dirname(file)), [path.basename(file)]);
    fs.unlinkSync(file);
  }
  const originalRoot = env.BACKUP_SNAPSHOT_DIR;
  const alias = path.join(root, 'alias');
  fs.symlinkSync(outside, alias);
  env.BACKUP_SNAPSHOT_DIR = alias;
  assert.equal((await backups.configBackup()).ok, false, 'linked root');
  env.BACKUP_SNAPSHOT_DIR = originalRoot;
  env.BACKUP_S3_CONFIG_PREFIX = '../outside';
  assert.equal((await backups.configBackup()).ok, false, 'escaping prefix');
  delete env.BACKUP_S3_CONFIG_PREFIX;
  const parent = path.join(base, 'super-pro', 'config');
  fs.renameSync(parent, parent + '-saved');
  fs.symlinkSync(outside, parent);
  assert.equal((await backups.configBackup()).ok, false, 'linked intermediate directory');
  fs.unlinkSync(parent);
  fs.renameSync(parent + '-saved', parent);
  fs.chmodSync(base, 0o777);
  assert.equal((await backups.configBackup()).ok, false, 'shared writable root');
  fs.chmodSync(base, 0o700);
  assert.deepEqual(fs.readdirSync(outside), ['protected.json']);
  assert.equal(fs.readFileSync(sentinel, 'utf8'), 'unchanged');
  assert.equal(fs.existsSync(path.join(base, key)), false);
});

test('local backup reads and inventory refuse unsafe files and changing content', async (t) => {
  const { root, base, backups } = localFixture(t);
  const prefix = 'super-pro/snapshots/2026/12/29';
  const dir = path.join(base, prefix);
  fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
  const good = path.join(dir, 'good.sqlite.gz');
  fs.writeFileSync(good, 'synthetic', { mode: 0o600 });
  const outside = path.join(root, 'protected');
  fs.writeFileSync(outside, 'unchanged');
  for (const key of ['../protected', outside, 'super-pro//snapshots/file', 'super-pro/../protected']) {
    await assert.rejects(backups.get(key), /Unsafe local backup/);
  }
  assert.equal((await backups.get(prefix + '/good.sqlite.gz')).toString(), 'synthetic');
  await assert.rejects(backups.get(prefix + '/good.sqlite.gz', { maxBytes: 2 }), /Unsafe local backup/);
  fs.symlinkSync(outside, path.join(dir, 'linked.sqlite.gz'));
  fs.linkSync(outside, path.join(dir, 'hard.sqlite.gz'));
  fs.mkdirSync(path.join(dir, 'directory.sqlite.gz'));
  fs.writeFileSync(path.join(dir, 'shared.sqlite.gz'), 'shared');
  fs.chmodSync(path.join(dir, 'shared.sqlite.gz'), 0o666);
  if (process.platform !== 'win32') execFileSync('mkfifo', [path.join(dir, 'fifo.sqlite.gz')]);
  for (const name of fs.readdirSync(dir).filter(name => name !== 'good.sqlite.gz')) {
    await assert.rejects(backups.get(prefix + '/' + name));
  }
  const manifest = path.join(dir, 'oversize.manifest.json');
  fs.writeFileSync(manifest, '{}');
  fs.truncateSync(manifest, 16 * 1024 * 1024 + 1);
  await assert.rejects(backups.get(prefix + '/oversize.manifest.json'), /Unsafe local backup/);
  const temp = fs.mkdtempSync(path.join(dir, '.oprun-backup-write-'));
  fs.writeFileSync(path.join(temp, 'partial.sqlite.gz'), 'partial');
  const inventory = await backups.inventory();
  assert.deepEqual(inventory.snapshots.map(item => item.key), [prefix + '/good.sqlite.gz']);
  const read = fs.readSync;
  const mutation = t.mock.method(fs, 'readSync', (...args) => {
    const n = read(...args);
    fs.truncateSync(good, 1);
    return n;
  });
  try { await assert.rejects(backups.get(prefix + '/good.sqlite.gz'), /Unsafe local backup/); }
  finally { mutation.mock.restore(); }
  assert.equal(fs.readFileSync(outside, 'utf8'), 'unchanged');
});

test('a failed local backup write never publishes a partial object', async (t) => {
  const { backups, file } = localFixture(t);
  const write = fs.writeFileSync;
  const failure = t.mock.method(fs, 'writeFileSync', (target, ...args) => {
    if (typeof target === 'number') throw new Error('synthetic write failure');
    return write(target, ...args);
  });
  try {
    assert.equal((await backups.configBackup()).ok, false);
    assert.equal(fs.existsSync(file), false);
    assert.deepEqual(fs.readdirSync(path.dirname(file)), []);
  } finally { failure.mock.restore(); }
  assert.equal((await backups.configBackup()).ok, true);
});
