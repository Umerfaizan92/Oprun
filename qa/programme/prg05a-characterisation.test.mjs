// Claude PRG-05A characterisation (Checkpoint 039). NOT acceptance evidence. Each test asserts the CURRENT
// behaviour of a demonstrated defect or documented limitation, so it passes on candidate 2c206a3 and is expected to
// fail once the behaviour is corrected. Run with NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readWorkspaceRanking } from '../../src/workspace-composition.js';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const IV = '/api/saas/onboarding/interview';
const WS = '/api/saas/workspace-configuration';
const AP = WS + '/adaptive-proposal';

async function harness(t) {
  const s = await startServer();
  t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'char@prg05a.example.test' });
  const call = (m, u, b) => s.call(m, u, { cookie: o.cookie, body: b });
  let session = (await call('GET', IV)).json.session;
  const save = async (k, v, state = 'answered') => {
    const r = await call('PUT', `${IV}/answers/${k}`, { value: v, state, revision: session.revision });
    if (r.status === 200) session = r.json.session;
    return r;
  };
  const plan = async () => (await call('GET', AP)).json;
  const approve = async (p) => call('POST', AP + '/approve', { expected_revision: p.current.revision, expected_context: p.current.context, proposal_token: p.proposal.proposal_token, consent: true });
  return { call, save, plan, approve };
}

test('D1-A current behaviour: an activity removed by a corrected interview answer stays in the approved workspace plan', { timeout: 120000 }, async (t) => {
  const h = await harness(t);
  assert.equal((await h.save('business_activities', 'services: Plumbing repairs\nproducts: Retail supplies')).status, 200);
  assert.equal((await h.approve(await h.plan())).status, 201);
  assert.equal((await h.save('business_activities', 'services: Plumbing repairs')).status, 200, 'owner corrects the answer to one activity');
  const p = await h.plan();
  assert.equal(p.proposal.composition.models.length, 1, 'the composition reflects the corrected answer');
  assert.deepEqual(p.proposal.configuration.activities.map((a) => a.label), ['Plumbing repairs', 'Retail supplies'], 'the configuration still carries the removed activity');
  const r = await h.approve(p);
  assert.equal(r.status, 201);
  assert.deepEqual(r.json.configuration.activities.map((a) => a.label), ['Plumbing repairs', 'Retail supplies'], 'DEFECT: the approved plan keeps an activity the owner removed');
});

test('D1-B current behaviour: once the approved plan holds 24 packs, every new activity is refused until the owner rolls back', { timeout: 120000 }, async (t) => {
  const h = await harness(t);
  for (const [round, n] of [[0, 12], [1, 12]]) {
    assert.equal((await h.save('business_activities', Array.from({ length: n }, (_, i) => `services: Activity ${round}-${i}`).join('\n'))).status, 200);
    assert.equal((await h.approve(await h.plan())).status, 201, `round ${round} approved`);
  }
  assert.equal((await h.save('business_activities', 'services: Brand new activity')).status, 200);
  const blocked = await h.plan();
  assert.equal(blocked.proposal.configuration.packs.length, 24);
  assert.ok(blocked.proposal.composition.unresolved.some((u) => u.key === 'business_activities'));
  const refused = await h.approve(blocked);
  assert.equal(refused.status, 400, 'DEFECT: a single new activity cannot be approved');
  // The only escape is rolling back to a revision with fewer packs.
  const head = (await h.call('GET', WS)).json;
  assert.equal((await h.call('POST', WS + '/rollback', { expected_revision: head.revision, expected_context: head.context, target_revision: 1 })).status, 201);
  assert.equal((await h.approve(await h.plan())).status, 201, 'after rollback the new activity can be approved');
});

test('O1 current behaviour: an AI reply with an empty priority list is accepted as an AI review', () => {
  assert.deepEqual(readWorkspaceRanking({ text: '{"priorities":[]}' }, ['stock', 'meetings']), [], 'the UI then shows "AI priority:" with no modules');
});

test('L1 limitation: credential detection covers Stripe, webhook, AWS access-key and PEM forms only', { timeout: 120000 }, async (t) => {
  const h = await harness(t);
  const j = (...p) => p.join('');
  // Accepted today (not detected):
  for (const value of [
    j('gh', 'p_', 'A1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6Q7r8'), // GitHub token
    j('AI', 'za', 'SyA1b2C3d4E5f6G7h8I9j0K1l2M3n4O5p6'), // Google API key
    j('xo', 'xb-', '1234567890-abcdefghij'), // Slack bot token
    'admin password is Hunter2Hunter2', // plain password
    j('key', 'sk', '_live_', 'a1B2c3D4e5F6g7H8'), // Stripe key without a word boundary
    j('sk', '_live_', 'a1B2c3'), // short Stripe-style key
  ]) assert.equal((await h.save('tools', value)).status, 200, 'not detected');
  // Refused today:
  assert.equal((await h.save('tools', j('sk', '_live_', 'a1B2c3D4e5F6g7H8'))).status, 400);
});

test('L2 current behaviour: the Arabic comma (U+060C) typed on Urdu and Arabic keyboards is not accepted as a separator', { timeout: 120000 }, async (t) => {
  const h = await harness(t);
  assert.equal((await h.save('sensitive_requirements', 'personal-data, health-data')).status, 200, 'ASCII comma accepted');
  assert.equal((await h.save('sensitive_requirements', 'personal-data، health-data')).status, 400, 'DEFECT: Arabic comma refused');
  assert.equal((await h.save('operating_jurisdictions', 'AU-WA، NZ')).status, 200);
  assert.equal((await h.save('business_activities', 'services:، Plumbing repairs')).status, 200, 'the Urdu hint places an Arabic comma after the prefix');
  const p = await h.plan();
  assert.deepEqual(p.proposal.composition.jurisdictions.filter((j) => j.country !== 'AU' || j.region !== null).map((j) => j.status), ['unknown'], 'DEFECT: two codes collapse into one unknown entry');
  assert.deepEqual(p.proposal.configuration.activities.map((a) => a.label), ['، Plumbing repairs'], 'DEFECT: the separator is kept in the activity label');
});
