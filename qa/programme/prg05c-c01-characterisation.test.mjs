// Claude PRG-05C-C01 characterisation (Checkpoint 054). NOT part of the acceptance totals. Reproduces the two
// nonblocking observations recorded in docs/programme/CLAUDE-PRG05C-C01-ACCEPTANCE.md so a later allocation can
// turn them into requirements. Each test passes while the observed behaviour is present.
//   N1: a manually configured key in the generated namespace (activity-r<N>-<n>) that is later removed can be
//       issued again by the interview at revision N to a different activity.
//   N2: operating location labels accept phone-number-like and street-address-like text that activity labels refuse.
// Environment: NODE_ENV and OPRUN_TEST_STRIPE_COMPAT unset. Synthetic local data only.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const R = '/api/saas/workspace-configuration', IV = '/api/saas/onboarding/interview', AP = R + '/adaptive-proposal';
const ex = (c) => ({ expected_revision: c.revision, expected_context: c.context });

test('N1 and N2 characterisation', { timeout: 120000 }, async (t) => {
  const s = await startServer(); t.after(() => s.stop());
  const o = await seedOwner(s, { email: 'char@c54.example.test' });
  const call = (m, u, body) => s.call(m, u, { cookie: o.cookie, body });
  const manual = (claimed) => ({
    packs: [{ key: 'm', label: 'Manual', industry: 'custom' }, ...(claimed ? [{ key: claimed, label: 'Claimed manually', industry: 'custom' }] : [])],
    activities: [{ key: 'm', label: 'Manual', pack_key: 'm' }, ...(claimed ? [{ key: claimed, label: 'Claimed manually', pack_key: claimed }] : [])],
  });
  let c = (await call('GET', R)).json;
  let r = await call('POST', R + '/approve', { ...ex(c), configuration: manual('activity-r3-0') });
  assert.equal(r.status, 201);
  r = await call('POST', R + '/approve', { ...ex(r.json), configuration: manual() });
  assert.equal(r.status, 201);
  const { session } = (await call('GET', IV)).json;
  assert.equal((await call('PUT', IV + '/answers/business_activities', { value: 'services: Brand new activity', state: 'answered', revision: session.revision })).status, 200);
  const d = (await call('GET', AP)).json;
  r = await call('POST', AP + '/approve', { ...ex(d.current), consent: true, proposal_token: d.proposal.proposal_token });
  assert.equal(r.status, 201);
  const reissued = r.json.configuration.activities.find((a) => a.label === 'Brand new activity');
  const history = (await call('GET', R + '/revisions/1')).json.configuration.activities.find((a) => a.key === 'activity-r3-0');
  assert.equal(reissued.key, 'activity-r3-0', 'N1: generated key equals a removed historical key');
  assert.equal(history.label, 'Claimed manually', 'N1: the historical key belonged to a different activity');

  c = r.json;
  for (const code of ['0412 345 678', '12 Smith Street Perth']) {
    const p = await call('POST', R + '/operating-context/preview', { ...ex(c), activities: [{ key: 'm', declaration: { role: 'primary', model: 'services', payer: 'customer', scope: 'ordinary', locations: [{ code, mode: 'premises', state: 'reported', country: 'AU', region: 'WA' }] } }] });
    assert.equal(p.status, 200, `N2: location label ${JSON.stringify(code)} accepted`);
  }
  const { session: s2 } = (await call('GET', IV)).json;
  await call('PUT', IV + '/answers/business_activities', { value: 'services: Call 0412345678', state: 'answered', revision: s2.revision });
  assert.equal((await call('GET', AP)).json.proposal.can_approve, false, 'N2 contrast: activity labels refuse six or more consecutive digits');
});
