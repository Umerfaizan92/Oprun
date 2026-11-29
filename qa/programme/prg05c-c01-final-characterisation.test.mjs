// Claude PRG-05C-C01 final characterisation (Checkpoint 056). NOT part of the acceptance totals. Reproduces F1, the
// N1 requirement this review found unmet: "Historical activity and pack identifiers cannot be reassigned to
// different activities." A removed, manually configured (non-generated) pack identifier can be attached to a
// different, new activity through manual approval, without identity review; so can a current pack whose only
// activity is removed in the same approval. Generated pack identifiers are protected. Passes while F1 is present.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset. Synthetic local data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const R = '/api/saas/workspace-configuration';
const ex = (c) => ({ expected_revision: c.revision, expected_context: c.context });
const cfg = (...acts) => ({
  packs: [...new Map(acts.map(([, , p]) => [p, { key: p, label: p, industry: 'custom', provider_references: [] }])).values()],
  activities: acts.map(([key, label, pack_key]) => ({ key, label, pack_key })),
});

test('F1 characterisation: removed or released non-generated pack identifiers can be reassigned to a different activity', { timeout: 60000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'f1@c56.example.test' });
  const manual = async (configuration) => { const c = (await s.call('GET', R, { cookie: o.cookie })).json; return s.call('POST', R + '/approve', { cookie: o.cookie, body: { ...ex(c), configuration } }); };
  assert.equal((await manual(cfg(['plumbing', 'Plumbing', 'trade-pack']))).status, 201, 'revision 1: pack trade-pack belongs to Plumbing');
  assert.equal((await manual(cfg(['office', 'Office', 'office-pack']))).status, 201, 'revision 2: Plumbing and trade-pack removed');
  const reuse = await manual(cfg(['office', 'Office', 'office-pack'], ['dental', 'Dental surgery', 'trade-pack']));
  assert.equal(reuse.status, 201, 'F1: removed pack trade-pack reassigned to a different activity without review');
  const history = (await s.call('GET', R + '/revisions/1', { cookie: o.cookie })).json.configuration;
  assert.equal(history.activities[0].pack_key, 'trade-pack');
  assert.equal(history.activities[0].label, 'Plumbing');
  const swap = await manual(cfg(['retail', 'Retail', 'office-pack'], ['dental', 'Dental surgery', 'trade-pack']));
  assert.equal(swap.status, 201, 'F1: in one approval, office-pack moves from removed Office to new Retail without review');
  // Contrast: an existing activity cannot change pack, and generated packs cannot be reassigned.
  assert.equal((await manual(cfg(['retail', 'Retail', 'trade-pack'], ['dental', 'Dental surgery', 'trade-pack']))).status, 409);
});
