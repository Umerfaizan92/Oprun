// CENTRAL-275: an automation job may only act on a run that belongs to exactly the workspace the job is for.
import test from 'node:test';
import assert from 'node:assert/strict';
import { z } from 'zod';
import { createDb, appendAuditLog } from '../src/db.js';
import { createJobQueue } from '../src/job-queue.js';
import { createAutomationEngine } from '../src/automation/engine.js';
import { ACTIONS } from '../src/automation/catalogue.js';

test('a job for one workspace cannot execute another workspace\'s (or the platform\'s) run', async () => {
  const db = createDb(':memory:'), now = Date.parse('2026-11-02T01:00:00.000Z');
  const queue = createJobQueue({ db, clock: () => now, log: { error() {}, warn() {} } });
  const engine = createAutomationEngine({ db, queue, clock: () => now, deps: { appendAuditLog }, log: { warn() {} } });
  let effects = 0;
  ACTIONS.test_match = { scope: 'platform', label: 'Match', level: 1, effect: 'output', triggers: ['manual'], params: z.object({}).strict(), analyse: () => ({}), schema: z.object({}), preview: () => ({ description: 'm', expected_outcome: 'x' }), execute: () => { effects++; return { summary: 'ok' }; }, verify: () => ({ ok: true, detail: 'fine' }) };
  try {
    const wf = engine.createWorkflow({ scope: 'platform', name: 'Match', definition: { trigger: 'manual', action: 'test_match' }, actor: { id: 'founder', name: 'F', role: 'founder' } });
    const r = engine.startRun(engine.workflow(wf.id, 'platform', null), { trigger: 'manual', key: 'm1' });
    await r.promise; await engine.idle(); await new Promise((ok) => setTimeout(ok, 20));
    assert.equal(effects, 1);
    const run = engine.runRow(r.id); assert.equal(run.organisation_id, null);
    for (const org of ['org-other', 'ghost']) {
      queue.enqueue('automation.execute', { run_id: run.id }, { organisationId: org, idempotencyKey: 'cross:' + org, maxAttempts: 1 });
      let res; do { res = await queue.runOnce(); } while (res && res.error === undefined && res.status === 'succeeded' && false);
      const row = db.prepare('SELECT status,last_error FROM background_jobs WHERE idempotency_key=?').get('cross:' + org);
      assert.equal(row.status, 'dead', org); assert.match(row.last_error, /does not belong to the workspace/);
    }
    assert.equal(effects, 1, 'the action never ran for the wrong workspace');
  } finally { delete ACTIONS.test_match; }
});
