import { withAiUsage, bindWorkspace } from './ai-usage.js';
import { applicationIsolation, isolationBlocked } from './application-isolation.js';
// Durable background jobs in the existing database: retries with back-off, idempotency keys, leases so a crashed
// run is picked up again, a dead-letter state after the last attempt, and counts the Founder Console can show.
// Payloads must never contain secrets or message bodies with personal data beyond what the handler needs.
import crypto from 'node:crypto';

const iso = (ms = Date.now()) => new Date(ms).toISOString();
const RECEIPT_JOB = 'platform.receipt_deliver';
const STATUSES = ['queued', 'running', 'succeeded', 'failed', 'dead', 'cancelled'];

// CENTRAL-273: with platformJobs set (the server does), tenant jobs run bound to their own workspace, a job without a
// workspace runs only if its type is an explicitly listed platform-global job, and a payload that names a different
// workspace than the job is refused. Refused jobs fail and retry, then move to dead letters; nothing is sent.
export function createJobQueue({ db, log = console, workerId = 'w-' + crypto.randomBytes(4).toString('hex'), clock = () => Date.now(), platformJobs = null } = {}) {
  // platformJobs: an array of job types, or { type: (payload, job) => boolean } to validate each null-workspace job.
  const platformGlobal = platformJobs ? new Map(Array.isArray(platformJobs) ? platformJobs.map((t) => [t, null]) : Object.entries(platformJobs)) : null;
  const payloadWorkspace = (p) => { const v = p?.organisation_id ?? p?.organisationId ?? p?.owner; return v === undefined ? undefined : v === 'platform' || v === null ? null : String(v); };
  db.exec(`CREATE TABLE IF NOT EXISTS background_jobs(
    id TEXT PRIMARY KEY,
    type TEXT NOT NULL,
    organisation_id TEXT,
    payload_json TEXT NOT NULL DEFAULT '{}',
    idempotency_key TEXT UNIQUE,
    status TEXT NOT NULL DEFAULT 'queued' CHECK (status IN ('queued','running','succeeded','failed','dead','cancelled')),
    attempts INTEGER NOT NULL DEFAULT 0,
    max_attempts INTEGER NOT NULL DEFAULT 5 CHECK (max_attempts BETWEEN 1 AND 25),
    run_at TEXT NOT NULL,
    locked_by TEXT,
    locked_until TEXT,
    last_error TEXT,
    result_json TEXT,
    created_at TEXT NOT NULL,
    updated_at TEXT NOT NULL,
    finished_at TEXT
  );
  CREATE INDEX IF NOT EXISTS background_jobs_due ON background_jobs(status, run_at);
  CREATE INDEX IF NOT EXISTS background_jobs_org ON background_jobs(organisation_id, created_at);
  CREATE INDEX IF NOT EXISTS background_jobs_type ON background_jobs(type, status);`);

  const isolated = Boolean(applicationIsolation());
  const handlers = new Map();
  let timer = null, busy = false, receiptWorker;

  function registerReceiptWorker(worker) {
    if (isolated) throw isolationBlocked();
    if (timer || receiptWorker || typeof worker?.poll !== 'function' || typeof worker?.run !== 'function') {
      throw new Error('Managed receipt worker must be registered once before queue startup.');
    }
    receiptWorker = worker;
  }

  const types = () => [...handlers.keys(), ...(receiptWorker ? [RECEIPT_JOB] : [])];
  function ordinaryJob(row) {
    if (!row) return row;
    // Keep the generic queue contract unchanged after managed metadata is installed.
    const { receipt_revision, ...job } = row;
    return job;
  }

  function register(type, handler, { maxAttempts = 5, timeoutMs = 60000, baseDelayMs = 30000 } = {}) {
    if (type === RECEIPT_JOB) throw new Error('Use the managed receipt worker.');
    if (!/^[a-z][a-z0-9_.-]{2,80}$/.test(type)) throw new Error('Invalid job type: ' + type);
    handlers.set(type, { handler, maxAttempts, timeoutMs, baseDelayMs });
  }

  // Idempotency keys are stored in one table-wide UNIQUE column (kept as is: changing it needs a table rebuild). A
  // repeated key is a duplicate only when the existing job has the same type and the same tenant scope (null = the
  // platform). A key held by another tenant, type or scope is refused with IDEMPOTENCY_KEY_CONFLICT and nothing about
  // the other job is returned, so a collision can never hand one tenant's job (payload, result, error) to another.
  function enqueue(type, payload = {}, { organisationId = null, idempotencyKey = null, runAt = null, maxAttempts = null } = {}) {
    if (isolated) throw isolationBlocked();
    if (type === RECEIPT_JOB) throw new Error('Receipt jobs require the atomic settlement adapter.');
    const h = handlers.get(type);
    const now = iso(clock()), id = crypto.randomUUID(), org = organisationId ?? null;
    const row = { id, type, organisation_id: org, payload_json: JSON.stringify(payload ?? {}), idempotency_key: idempotencyKey, max_attempts: Math.min(25, Math.max(1, maxAttempts || h?.maxAttempts || 5)), run_at: runAt || now, created_at: now, updated_at: now };
    return db.transaction(() => {
      const inserted = db.prepare(`INSERT INTO background_jobs (id,type,organisation_id,payload_json,idempotency_key,max_attempts,run_at,created_at,updated_at)
        VALUES (@id,@type,@organisation_id,@payload_json,@idempotency_key,@max_attempts,@run_at,@created_at,@updated_at) ON CONFLICT(idempotency_key) DO NOTHING`).run(row);
      if (inserted.changes) return { duplicate: false, job: ordinaryJob(db.prepare('SELECT * FROM background_jobs WHERE id=?').get(id)) };
      const job = db.prepare('SELECT * FROM background_jobs WHERE idempotency_key=? AND type=? AND organisation_id IS ?').get(idempotencyKey, type, org);
      if (job) return { duplicate: true, job: ordinaryJob(job) };
      log.warn?.(`[jobs] idempotency key conflict refused for ${type} (${org ? 'tenant' : 'platform'} scope)`);
      throw Object.assign(new Error('This idempotency key is already used by a different job.'), { code: 'IDEMPOTENCY_KEY_CONFLICT', status: 409 });
    })();
  }

  // One job is claimed atomically; a "running" job whose lease ran out (the process died) becomes claimable again.
  function claim() {
    if (isolated) return null;
    const now = iso(clock());
    const types = [...handlers.keys()];
    if (!types.length) return null;
    const marks = types.map(() => '?').join(',');
    return db.transaction(() => {
      const next = db.prepare(`SELECT id,type FROM background_jobs WHERE type IN (${marks}) AND run_at<=? AND (status IN ('queued','failed') OR (status='running' AND locked_until<?)) ORDER BY run_at, created_at LIMIT 1`).get(...types, now, now);
      if (!next) return null;
      const lease = iso(clock() + (handlers.get(next.type).timeoutMs + 30000));
      db.prepare(`UPDATE background_jobs SET status='running',attempts=attempts+1,locked_by=?,locked_until=?,updated_at=? WHERE id=?`).run(workerId, lease, now, next.id);
      return ordinaryJob(db.prepare('SELECT * FROM background_jobs WHERE id=?').get(next.id));
    })();
  }

  function withTimeout(promise, ms) {
    let t; return Promise.race([promise, new Promise((_, reject) => { t = setTimeout(() => reject(new Error(`timed out after ${ms} ms`)), ms); })]).finally(() => clearTimeout(t));
  }

  async function runOnce() {
    if (isolated) return null;
    if (receiptWorker) {
      try {
        const receipt = await withTimeout(receiptWorker.run(), 60_000);
        if (receipt) return receipt;
      } catch {
        log.error('[jobs] managed receipt execution failed');
      }
    }
    const job = claim();
    if (!job) return null;
    const h = handlers.get(job.type);
    let payload = {}; try { payload = JSON.parse(job.payload_json); } catch { /* treated as empty */ }
    try {
      const ctx = { actor: 'scheduled_job', source: 'job:' + job.type, req: null };
      if (platformGlobal) {
        if (!job.organisation_id && (!platformGlobal.has(job.type) || (platformGlobal.get(job.type) && !platformGlobal.get(job.type)(payload, job)))) throw new Error('A tenant job without a workspace was refused.');
        const named = payloadWorkspace(payload);
        if (named !== undefined && named !== (job.organisation_id || null)) throw new Error('The job payload names a different workspace, so the job was refused.');
      }
      const run = (fn) => (platformGlobal ? bindWorkspace(db, job.organisation_id || null, ctx, fn) : withAiUsage({ organisation_id: job.organisation_id || null, ...ctx }, fn));
      const result = await withTimeout(run(() => Promise.resolve().then(() => h.handler(payload, { job, organisationId: job.organisation_id }))), h.timeoutMs);
      const now = iso(clock());
      db.prepare(`UPDATE background_jobs SET status='succeeded',result_json=?,last_error=NULL,locked_by=NULL,locked_until=NULL,finished_at=?,updated_at=? WHERE id=?`).run(JSON.stringify(result ?? null).slice(0, 4000), now, now, job.id);
      return { id: job.id, status: 'succeeded' };
    } catch (err) {
      const now = clock(), message = String(err?.message || err).slice(0, 500);
      const dead = job.attempts >= job.max_attempts;
      // Exponential back-off with a little jitter, capped at six hours.
      const delay = Math.min(6 * 3600000, h.baseDelayMs * 2 ** (job.attempts - 1)) + Math.floor(Math.random() * 1000);
      db.prepare(`UPDATE background_jobs SET status=?,last_error=?,run_at=?,locked_by=NULL,locked_until=NULL,finished_at=?,updated_at=? WHERE id=?`)
        .run(dead ? 'dead' : 'failed', message, dead ? job.run_at : iso(now + delay), dead ? iso(now) : null, iso(now), job.id);
      (dead ? log.error : log.warn).call(log, `[jobs] ${job.type} ${job.id} ${dead ? 'moved to dead letters' : 'will retry'} after attempt ${job.attempts}/${job.max_attempts}: ${message}`);
      return { id: job.id, status: dead ? 'dead' : 'failed', error: message };
    }
  }

  async function drain(limit = 50) { const out = []; for (let i = 0; i < limit; i++) { const r = await runOnce(); if (!r) break; out.push(r); } return out; }

  function start({ intervalMs = 5000 } = {}) {
    if (isolated || timer) return;
    const tick = async () => {
      if (busy) return;
      busy = true;
      try {
        if (receiptWorker) {
          try { await receiptWorker.poll(); }
          catch { log.error('[jobs] managed receipt recovery failed'); }
        }
        await drain(20);
      } catch (e) { log.error('[jobs] runner error:', e.message); }
      finally { busy = false; }
    };
    timer = setInterval(tick, intervalMs);
    timer.unref?.();
    if (receiptWorker) void tick();
  }
  function stop() { clearInterval(timer); timer = null; }

  function retry(id) {
    if (isolated) return false;
    const r = db.prepare(`UPDATE background_jobs SET status='queued',attempts=0,run_at=?,last_error=NULL,finished_at=NULL,updated_at=? WHERE id=? AND type!=? AND status IN ('dead','failed','cancelled')`).run(iso(clock()), iso(clock()), id, RECEIPT_JOB);
    return r.changes > 0;
  }
  function cancel(id) {
    if (isolated) return false;
    const r = db.prepare(`UPDATE background_jobs SET status='cancelled',finished_at=?,updated_at=? WHERE id=? AND type!=? AND status IN ('queued','failed')`).run(iso(clock()), iso(clock()), id, RECEIPT_JOB);
    return r.changes > 0;
  }
  function stats({ lease = false, publicView = false } = {}) {
    const scope = publicView ? `type!='${RECEIPT_JOB}'` : '1=1';
    const counts = Object.fromEntries(STATUSES.map((s) => [s, 0]));
    for (const r of db.prepare(`SELECT status,COUNT(*) n FROM background_jobs WHERE ${scope} GROUP BY status`).all()) counts[r.status] = r.n;
    const observed = clock();
    const oldest = db.prepare(`SELECT MIN(run_at) at FROM background_jobs WHERE ${scope} AND status IN ('queued','failed') AND run_at<=?`).get(iso(observed)).at;
    const leaseSignal = lease ? { expired_or_missing_lease: Boolean(db.prepare(
      `SELECT 1 FROM background_jobs WHERE ${scope} AND status='running' AND (locked_until<? OR locked_until IS NULL) LIMIT 1`
    ).get(iso(observed))) } : {};
    return { counts, oldest_due_at: oldest, oldest_due_seconds: oldest ? Math.max(0, Math.round((observed - Date.parse(oldest)) / 1000)) : 0, ...leaseSignal, registered: (publicView ? [...handlers.keys()] : types()).sort(), worker: workerId };
  }
  function list({ status = null, limit = 100 } = {}) {
    const rows = status && STATUSES.includes(status)
      ? db.prepare('SELECT id,type,organisation_id,status,attempts,max_attempts,run_at,last_error,created_at,finished_at FROM background_jobs WHERE status=? AND type!=? ORDER BY updated_at DESC LIMIT ?').all(status, RECEIPT_JOB, limit)
      : db.prepare('SELECT id,type,organisation_id,status,attempts,max_attempts,run_at,last_error,created_at,finished_at FROM background_jobs WHERE type!=? ORDER BY updated_at DESC LIMIT ?').all(RECEIPT_JOB, limit);
    return rows;
  }
  return { register, registerReceiptWorker, enqueue, claim, runOnce, drain, start, stop, retry, cancel, stats, list, types };
}

// Founder Console routes, behind the platform "operations" permission.
export function installJobRoutes(app, { platform, queue, audit = () => {} }) {
  const guard = (action) => [platform.identity, platform.permit('operations', action)];
  app.get('/api/operator/jobs', ...guard('read'), (req, res) => {
    res.json({ ok: true, stats: queue.stats({ publicView: true }), jobs: queue.list({ status: String(req.query.status || '') || null, limit: 100 }) });
  });
  app.post('/api/operator/jobs/:id/retry', ...guard('edit'), (req, res) => {
    if (!queue.retry(req.params.id)) return res.status(409).json({ ok: false, error: 'Only failed, dead or cancelled jobs can be retried.' });
    audit(req, 'jobs.retried', req.params.id); res.json({ ok: true });
  });
  app.post('/api/operator/jobs/:id/cancel', ...guard('edit'), (req, res) => {
    if (!queue.cancel(req.params.id)) return res.status(409).json({ ok: false, error: 'Only queued or failed jobs can be cancelled.' });
    audit(req, 'jobs.cancelled', req.params.id); res.json({ ok: true });
  });
}
