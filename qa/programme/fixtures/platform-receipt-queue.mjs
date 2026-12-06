import assert from 'node:assert/strict';
import { isMainThread, parentPort, workerData } from 'node:worker_threads';
import { createPlatformReceiptQueue, installPlatformReceiptQueueSchema } from '../../../src/platform-receipt-queue.js';
import Database from 'better-sqlite3';

function open(filename) {
  const db = new Database(filename, { timeout: 5000 });
  db.pragma('foreign_keys = ON');
  return db;
}

export async function setupQueue(db) {
  const { command, seed, service } = await import('./platform-receipts.mjs');
  seed(db);
  const result = service(db).settle(command);
  db.exec(`ALTER TABLE synthetic_jobs ADD COLUMN revision INTEGER NOT NULL DEFAULT 1;
    ALTER TABLE synthetic_jobs ADD COLUMN state TEXT NOT NULL DEFAULT 'queued';`);
  installPlatformReceiptQueueSchema(db);
  return { intentId: result.intentId, organisationId: command.organisationId,
    jobId: 'job-' + result.intentId, generation: 1 };
}

export function worker(db, clock, options = {}) {
  const read = db.prepare(`SELECT id, organisation_id AS organisationId, kind AS type, payload, revision
    FROM synthetic_jobs WHERE id=? AND organisation_id=?`);
  const update = db.prepare('UPDATE synthetic_jobs SET revision=?, state=? WHERE id=? AND organisation_id=? AND revision=?');
  return createPlatformReceiptQueue({
    db, clock, authorize: options.authorize ?? (() => true), canSubmit: options.canSubmit ?? (() => true),
    adapter: {
      readJob(identity) {
        assert.equal(db.inTransaction, true);
        const row = read.get(identity.jobId, identity.organisationId);
        if (row) return { ...row, payload: JSON.parse(row.payload) };
      },
      persistTransition(identity, expectedRevision, event) {
        assert.equal(db.inTransaction, true);
        const changed = update.run(event.revision, event.state, identity.jobId, identity.organisationId, expectedRevision).changes;
        options.afterUpdate?.(event);
        return changed === 1;
      },
    },
  });
}

if (!isMainThread && workerData?.receiptQueue) {
  const { filename, now, request, gate } = workerData;
  const db = open(filename);
  try {
    if (!gate) db.pragma('busy_timeout = 0');
    const queue = worker(db, () => now, { afterUpdate() {
      if (!gate) return;
      const shared = new Int32Array(gate);
      parentPort.postMessage({ holding: true });
      if (Atomics.wait(shared, 0, 0, 8000) === 'timed-out') throw Error('Fixture lock barrier expired.');
    } });
    parentPort.postMessage({ result: queue.claim(request) });
  } catch (error) {
    parentPort.postMessage({ error: error.code ?? error.message });
  } finally {
    db.close();
  }
}

if (process.send && process.argv[2] === 'receipt-queue-child') {
  const [, , , filename, serialized, timestamp, boundary] = process.argv;
  const db = open(filename);
  const queue = worker(db, () => Number(timestamp));
  const claim = queue.claim(JSON.parse(serialized)).claim;
  const result = boundary === 'submitting' ? queue.beginSubmission(claim) : { claim, revision: claim.expectedRevision };
  // Hold the process at a committed boundary until the test terminates it.
  process.send(result);
  setInterval(() => {}, 1000);
}
