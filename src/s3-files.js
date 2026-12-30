import { applicationIsolation, isolationBlocked } from './application-isolation.js';
// Keeps uploaded files (job photos, documents, logos) safe in an S3 bucket so a redeploy never loses them.
// The database is protected separately (Litestream, see scripts/start.mjs). Nothing here ever deletes from the bucket.
import fs from 'node:fs';
import path from 'node:path';
import { randomUUID } from 'node:crypto';
import { backupBucket } from './backup-env.js';

export async function makeClient(env = process.env) {
  if (applicationIsolation()) throw isolationBlocked();
  const { S3Client } = await import('@aws-sdk/client-s3');
  return new S3Client({
    region: env.AWS_REGION || env.AWS_DEFAULT_REGION || env.BACKUP_S3_REGION || 'us-east-1',
    ...(env.BACKUP_S3_ENDPOINT ? { endpoint: env.BACKUP_S3_ENDPOINT, forcePathStyle: true } : {})
  });
}

const RESTORE_MARKER = '.superpro-s3-restore.pending';
const MARKER_LIMIT = 64 * 1024;
const unsafeMarker = () => new Error('Unsafe S3 restore marker.');
const safeMarkerStat = stat => stat.isFile() && stat.nlink === 1n &&
  (stat.mode & 0o022n) === 0n && (!process.getuid || stat.uid === BigInt(process.getuid()));
const sameMarker = (a, b) => safeMarkerStat(a) && safeMarkerStat(b) &&
  a.dev === b.dev && a.ino === b.ino && a.size === b.size &&
  a.mtimeNs === b.mtimeNs && a.ctimeNs === b.ctimeNs;

function assertMarkerCurrent(file, expected) {
  let current;
  try { current = fs.lstatSync(file, { bigint: true }); } catch { throw unsafeMarker(); }
  if (!sameMarker(expected, current)) throw unsafeMarker();
}

function readRestoreMarker(file) {
  let fd;
  try {
    fd = fs.openSync(file, fs.constants.O_RDONLY | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK);
  } catch (error) {
    if (error.code === 'ENOENT') return null;
    throw unsafeMarker();
  }
  try {
    const before = fs.fstatSync(fd, { bigint: true });
    if (!safeMarkerStat(before) || before.size <= 0n ||
        before.size > BigInt(MARKER_LIMIT)) throw unsafeMarker();
    const data = Buffer.alloc(Number(before.size));
    let offset = 0;
    while (offset < data.length) {
      const n = fs.readSync(fd, data, offset, data.length - offset, offset);
      if (!n) throw unsafeMarker();
      offset += n;
    }
    if (!sameMarker(before, fs.fstatSync(fd, { bigint: true }))) throw unsafeMarker();
    assertMarkerCurrent(file, before);
    let pending;
    try { pending = JSON.parse(data.toString('utf8')); } catch { throw unsafeMarker(); }
    if (!pending || typeof pending !== 'object' || Array.isArray(pending)) throw unsafeMarker();
    return { pending, stat: before };
  } finally { fs.closeSync(fd); }
}

function createRestoreMarker(file, value) {
  const data = Buffer.from(JSON.stringify(value));
  if (!data.length || data.length > MARKER_LIMIT) throw unsafeMarker();
  const fd = fs.openSync(file, fs.constants.O_WRONLY | fs.constants.O_CREAT |
    fs.constants.O_EXCL | fs.constants.O_NOFOLLOW | fs.constants.O_NONBLOCK, 0o600);
  try {
    fs.writeFileSync(fd, data);
    fs.fsyncSync(fd);
    const stat = fs.fstatSync(fd, { bigint: true });
    if (!safeMarkerStat(stat) || stat.size !== BigInt(data.length)) throw unsafeMarker();
    assertMarkerCurrent(file, stat);
    return stat;
  } finally { fs.closeSync(fd); }
}

const isRestoreInternal = (name) => name === RESTORE_MARKER || /^\.superpro-s3-restore-[0-9a-f-]+\.tmp$/.test(name);

function* walk(dir, base = dir) {
  let entries = [];
  try { entries = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
  for (const e of entries) {
    if (isRestoreInternal(e.name)) continue;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) yield* walk(full, base);
    else if (e.isFile()) yield { full, rel: path.relative(base, full).split(path.sep).join('/') };
  }
}
const signature = (file) => { const s = fs.statSync(file); return `${s.size}:${Math.floor(s.mtimeMs)}`; };
const cleanPrefix = (p) => String(p || 'super-pro/uploads').replace(/^\/+|\/+$/g, '') + '/';

// Restore only a fresh folder, or resume our own interrupted restore. Existing
// customer files are never overwritten. Local files are not proof of S3 durability.
export async function restoreUploads({ client, bucket, prefix, dir, seen = new Map(), log = console.log }) {
  if (applicationIsolation()) throw isolationBlocked();
  const { ListObjectsV2Command, GetObjectCommand } = await import('@aws-sdk/client-s3');
  const pre = cleanPrefix(prefix);
  fs.mkdirSync(dir, { recursive: true });
  const root = fs.realpathSync(dir);
  const marker = path.join(root, RESTORE_MARKER);
  const rootStat = fs.lstatSync(root, { bigint: true });
  const assertRestoreRoot = () => {
    const currentRoot = fs.lstatSync(root, { bigint: true });
    if (!currentRoot.isDirectory() || currentRoot.dev !== rootStat.dev ||
        currentRoot.ino !== rootStat.ino || fs.realpathSync(root) !== root) {
      throw new Error('S3 restore root changed.');
    }
  };
  assertRestoreRoot();
  const previous = readRestoreMarker(marker);
  if (previous) {
    const { pending } = previous;
    if (pending.version !== 1 || pending.bucket !== bucket || pending.prefix !== pre) throw new Error('Pending S3 restore belongs to a different backup source.');
  }
  const existing = [...walk(root)];
  if (existing.length && !previous) return { restored: 0, skipped: existing.length };
  assertRestoreRoot();
  const markerStat = previous?.stat || createRestoreMarker(marker, { version: 1, bucket, prefix: pre });
  const assertRestoreAuthority = () => {
    assertRestoreRoot();
    assertMarkerCurrent(marker, markerStat);
  };
  assertRestoreAuthority();
  const assertRestorePath = target => {
    let parent = root;
    for (const segment of path.relative(root, target).split(path.sep)) {
      parent = path.join(parent, segment);
      try { if (fs.lstatSync(parent).isSymbolicLink()) throw new Error('S3 restore refuses symbolic links.'); }
      catch (error) { if (error.code !== 'ENOENT') throw error; }
    }
  };
  let token, restored = 0, skipped = 0;
  const tokens = new Set();
  do {
    assertRestoreAuthority();
    const page = await client.send(new ListObjectsV2Command({ Bucket: bucket, Prefix: pre, ContinuationToken: token }));
    assertRestoreAuthority();
    for (const obj of page.Contents || []) {
      if (typeof obj.Key !== 'string' || !obj.Key.startsWith(pre)) continue;
      const rel = obj.Key.slice(pre.length);
      if (!rel || rel.endsWith('/') || rel.split('/').some(isRestoreInternal)) continue;
      const target = path.resolve(root, rel);
      if (!target.startsWith(root + path.sep)) continue;
      // Reject symlinks even inside root: a link could cross tenant directories.
      assertRestorePath(target);
      if (fs.existsSync(target)) { skipped += 1; continue; }
      assertRestoreAuthority();
      const got = await client.send(new GetObjectCommand({ Bucket: bucket, Key: obj.Key }));
      assertRestoreAuthority();
      const bytes = Buffer.from(await got.Body.transformToByteArray());
      // Revalidate after the awaited response, before creating any local file.
      assertRestoreAuthority();
      assertRestorePath(target);
      fs.mkdirSync(path.dirname(target), { recursive: true });
      assertRestorePath(target);
      const temporary = path.join(path.dirname(target), `.superpro-s3-restore-${randomUUID()}.tmp`);
      try {
        fs.writeFileSync(temporary, bytes, { flag: 'wx', mode: 0o600 });
        // A crash leaves only an ignored temporary file; the final name is atomic.
        // linkSync refuses to overwrite a file created since the check above.
        try { fs.linkSync(temporary, target); }
        catch (error) { if (error.code !== 'EEXIST') throw error; skipped += 1; continue; }
      } finally { try { fs.unlinkSync(temporary); } catch (error) { if (error.code !== 'ENOENT') throw error; } }
      seen.set(obj.Key, signature(target));
      restored += 1;
    }
    token = page.IsTruncated ? page.NextContinuationToken : undefined;
    if (page.IsTruncated && (!token || tokens.has(token))) throw new Error('S3 restore pagination did not advance.');
    if (token) tokens.add(token);
  } while (token);
  assertRestoreAuthority();
  fs.unlinkSync(marker);
  log(`[backup] restored ${restored} uploaded file(s) from s3://${bucket}/${pre}`);
  return { restored, skipped };
}

// Upload anything new or changed since the last pass.
// Server-side encryption for backup copies: SSE-KMS with BACKUP_S3_KMS_KEY_ID, otherwise AES-256.
// Skipped for custom S3-compatible endpoints (BACKUP_S3_ENDPOINT), which may not accept the header, and with BACKUP_S3_SSE=none.
export function backupEncryption(env = process.env) {
  // A custom endpoint may not accept the header, so it is sent there only when BACKUP_S3_SSE asks for it explicitly.
  if ((env.BACKUP_S3_ENDPOINT && !/^(AES256|aws:kms)$/i.test(String(env.BACKUP_S3_SSE || ''))) || /^none$/i.test(String(env.BACKUP_S3_SSE || ''))) return {};
  const kms = String(env.BACKUP_S3_KMS_KEY_ID || '').trim();
  return kms ? { ServerSideEncryption: 'aws:kms', SSEKMSKeyId: kms } : { ServerSideEncryption: 'AES256' };
}

export async function syncUploads({ client, bucket, prefix, dir, seen, log = console.log, encryption = {} }) {
  if (applicationIsolation()) throw isolationBlocked();
  const { PutObjectCommand } = await import('@aws-sdk/client-s3');
  const pre = cleanPrefix(prefix);
  let uploaded = 0, failed = 0;
  for (const f of walk(dir)) {
    const key = pre + f.rel;
    let sig; try { sig = signature(f.full); } catch { continue; }
    if (seen.get(key) === sig) continue;
    try {
      await client.send(new PutObjectCommand({ Bucket: bucket, Key: key, Body: fs.readFileSync(f.full), ...encryption }));
      seen.set(key, sig); uploaded += 1;
    } catch (err) { failed += 1; log(`[backup] could not upload ${f.rel}: ${err.message}`); }
  }
  return { uploaded, failed };
}

export function startUploadSync({ env = process.env, uploadRoot, log = console.log, intervalMs = 120000 }) {
  if (applicationIsolation()) return null;
  const bucket = backupBucket(env);
  if (!bucket || env.NODE_ENV === 'test') return null;
  const prefix = env.BACKUP_S3_UPLOADS_PREFIX || 'super-pro/uploads';
  const seen = new Map();
  let running = false, timer;
  // Phase 09: the reliability monitor reads this to report upload copy failures.
  const status = (globalThis.__superProUploadSync = { bucket, last_pass_at: null, last_ok_at: null, last_error: null, last_error_at: null, uploaded: 0, failed: 0 });
  const pass = async () => {
    if (running) return; running = true;
    status.last_pass_at = new Date().toISOString();
    try {
      const client = await makeClient(env);
      const r = await syncUploads({ client, bucket, prefix, dir: uploadRoot, seen, log, encryption: backupEncryption(env) });
      if (r.uploaded) log(`[backup] saved ${r.uploaded} uploaded file(s) to S3`);
      status.uploaded += r.uploaded; status.failed += r.failed;
      if (r.failed) { status.last_error = `${r.failed} file(s) could not be uploaded`; status.last_error_at = new Date().toISOString(); } else status.last_ok_at = new Date().toISOString();
    } catch (err) { log(`[backup] upload sync failed: ${err.message}`); status.last_error = err.message; status.last_error_at = new Date().toISOString(); } finally { running = false; }
  };
  // Only files restored by this invocation are known to be in S3. Existing local
  // files must be uploaded again after restart; never mark them durable by assumption.
  (async () => { try { const client = await makeClient(env); await restoreUploads({ client, bucket, prefix, dir: uploadRoot, seen, log }); } catch {} timer = setInterval(pass, intervalMs); timer.unref?.(); setTimeout(pass, 15000).unref?.(); })();
  return { stop: () => clearInterval(timer), pass };
}
