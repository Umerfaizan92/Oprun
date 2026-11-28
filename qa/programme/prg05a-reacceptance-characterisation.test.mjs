// Claude PRG-05A reacceptance characterisation (Checkpoint 041). NOT acceptance evidence. Asserts the CURRENT
// behaviour of the SEC-01 assignment heuristic on ordinary business wording: these answers are refused as possible
// credentials (fail-closed false positives). Expected to fail once the heuristic is narrowed. Run with NODE_ENV and
// OPRUN_TEST_STRIPE_COMPAT unset.
import test from 'node:test';
import assert from 'node:assert/strict';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

test('S1 current behaviour: ordinary business text containing "secret:" or "API key:" is refused as a credential', { timeout: 120000 }, async (t) => {
  const s = await startServer();
  t.after(() => s.stop());
  const o = await seedOwner(s, { email: 's1@prg05a-char.example.test' });
  let session = (await s.call('GET', '/api/saas/onboarding/interview', { cookie: o.cookie })).json.session;
  for (const text of [
    'Trade secret: proprietary methods for drain cleaning',
    'Our secret: excellent customer service',
    'secret = ingredients from local farms',
    'API key: provided by the client portal',
  ]) {
    const r = await s.call('PUT', '/api/saas/onboarding/interview/answers/help_wanted', { cookie: o.cookie, body: { value: text, state: 'answered', revision: session.revision } });
    assert.equal(r.status, 400, `refused today: ${text}`);
    assert.equal(r.json.code, 'interview_credential');
    session = (await s.call('GET', '/api/saas/onboarding/interview', { cookie: o.cookie })).json.session;
  }
});
