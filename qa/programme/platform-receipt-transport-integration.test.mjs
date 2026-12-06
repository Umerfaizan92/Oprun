import assert from 'node:assert/strict';
import { fork } from 'node:child_process';
import { once } from 'node:events';
import { fileURLToPath } from 'node:url';
import test from 'node:test';
import { createManagedReceiptSealer } from '../../src/platform-receipt-transport.js';
import { createManagedPlatformReceiptMailer, sendBrandedEmail } from '../../src/mailer.js';
import { resendOutboundKey } from '../../src/resend-outbound.js';
import { startServer } from '../../scripts/test-server.mjs';
import { mailFixture, providerId, receiptEnv } from './fixtures/platform-receipt-mail-integration.mjs';
import { invoice, open, organisation } from './fixtures/platform-receipt-settlement.mjs';

const hour = 3_600_000;
const childFile = fileURLToPath(new URL('./fixtures/platform-receipt-mail-integration.mjs', import.meta.url));
const syntheticProof = request => ({ ...request, id: 'exact-loopback-proof', verified: true, safeUntil: request.preparedAt + 4 * hour });

test('actual shared worker POSTs the pinned platform receipt over loopback and records acceptance only', async t => {
  const f = await mailFixture(t, { capability: syntheticProof });
  assert.equal(f.result.reason, 'receipt_pending');
  const before = f.financial();
  assert.equal((await f.jobQueue.runOnce()).status, 'managed');
  const [call] = f.calls;
  const submitted = JSON.parse(call.body);
  assert.equal(call.path, '/emails');
  assert.equal(call.method, 'POST');
  assert.equal(call.correctCredential, true);
  assert.equal(call.fallbackCredential, false);
  assert.match(call.key, /^oprun-receipt:/);
  assert.deepEqual(submitted.to, ['owner-tenant-a@example.test']);
  assert.equal(submitted.from, 'receipts@example.test');
  assert.match(submitted.text, /Stripe integration-fixture/);
  assert.equal(f.history().at(-1).state, 'accepted');
  const [outcome] = f.row('platform_receipt_transport_outcomes');
  assert.equal(outcome.outcome, 'accepted');
  assert.equal(outcome.provider_reference, providerId);
  assert.equal(outcome.capability_id, 'exact-loopback-proof');
  assert.equal(f.row('platform_receipt_dispatches')[0].sealed_payload.includes('owner-tenant-a@example.test'), false);
  assert.doesNotMatch(JSON.stringify([f.row('background_jobs'), outcome, f.log]), /@example|re_synthetic|re_legacy/);
  assert.equal(await f.jobQueue.runOnce(), null);
  assert.equal(f.calls.length, 1);
  assert.deepEqual(f.financial(), before);
  assert.deepEqual(f.effects, { inline: 0, audit: 1 });
  assert.equal(await f.billing.settle('invoice-a', { reference: 'Stripe integration-fixture' }), null);
});

for (const [label, fixtureOptions, reason] of [
  ['missing billing owner', { owner: false }, 'recipient_unavailable'],
  ['unverified billing owner', { verified: false }, 'recipient_unavailable'],
  ['ambiguous billing owners', { ambiguous: true }, 'recipient_unavailable'],
  ['legacy or tenant key with no dedicated platform credential', { setup: env => {
    delete env.PLATFORM_RECEIPT_RESEND_API_KEY;
    env.RESEND_OUTBOUND_API_KEY = 're_subscriberCredentialNeverUseInPlatform';
  } }, 'sender_unavailable'],
  ['legacy sender only', { setup: env => { delete env.PLATFORM_RECEIPT_FROM; } }, 'sender_unavailable'],
  ['missing exact sealing key even when a session key exists', { setup: env => {
    env.SESSION_SECRET = env.INTEGRATION_ENCRYPTION_KEY;
    delete env.INTEGRATION_ENCRYPTION_KEY;
  } }, 'sender_unavailable'],
]) {
  test(`${label} is blocked before shared work without reversing settlement`, async t => {
    const f = await mailFixture(t, fixtureOptions);
    assert.equal(f.result.reason, 'receipt_blocked');
    assert.equal(f.row('platform_receipt_intents')[0].blocked_reason, reason);
    assert.equal(f.row('platform_invoices').find(row => row.id === 'invoice-a').status, 'paid');
    assert.equal(await f.jobQueue.runOnce(), null);
    assert.deepEqual(f.calls, []);
    assert.deepEqual(f.row('background_jobs'), []);
    assert.equal(f.effects.inline, 0);
  });
}

for (const [label, mutate] of [
  ['changed current recipient', f => f.db.prepare("UPDATE users SET email='new@example.test' WHERE id='owner-tenant-a'").run()],
  ['wrong account', f => { f.env.PLATFORM_RECEIPT_RESEND_ACCOUNT_ID = 'another-account'; }],
  ['revoked credential', f => { f.env.PLATFORM_RECEIPT_RESEND_ENABLED = '0'; }],
  ['changed key with unchanged declared version', f => { f.env.PLATFORM_RECEIPT_RESEND_API_KEY = 're_differentSyntheticKeyForTheTest'; }],
  ['changed credential version', f => { f.env.PLATFORM_RECEIPT_RESEND_CREDENTIAL_VERSION = 'fixture-v2'; }],
  ['different sender', f => { f.env.PLATFORM_RECEIPT_FROM = 'replacement@example.test'; }],
  ['changed sealing key', f => { f.env.INTEGRATION_ENCRYPTION_KEY = 'different-fixture-only-sealing-material'; }],
]) {
  test(`${label} refuses a captured job before submission`, async t => {
    const f = await mailFixture(t);
    mutate(f);
    await f.jobQueue.runOnce();
    assert.equal(f.history().at(-1).state, 'blocked');
    assert.equal(f.row('background_jobs')[0].attempts, 0);
    assert.deepEqual(f.calls, []);
  });
}

test('wrong resolved endpoint and non-loopback test overrides are refused', async t => {
  const f = await mailFixture(t, { enabled: false });
  assert.throws(() => createManagedPlatformReceiptMailer({ env: receiptEnv(), loopbackEndpoint: 'https://example.test/emails' }),
    /must be loopback/);
  const otherPort = new URL(f.endpoint);
  otherPort.port = String(Number(otherPort.port) === 1 ? 2 : 1);
  const wrong = f.reconnect({ endpoint: otherPort.href, enabled: true });
  await wrong.jobQueue.runOnce();
  assert.equal(f.history().at(-1).state, 'blocked');
  assert.deepEqual(f.calls, []);
});

test('custody authenticates bytes and exact receipt context without trying fallback secrets', () => {
  const env = receiptEnv();
  const sealer = createManagedReceiptSealer(env);
  const blob = sealer.seal('synthetic-payload', 'scope-one');
  assert.equal(sealer.unseal(blob, 'scope-one'), 'synthetic-payload');
  assert.throws(() => sealer.unseal(blob, 'scope-two'), /could not be authenticated/);
  const envelope = JSON.parse(blob.toString());
  const bytes = Buffer.from(envelope.data, 'base64url');
  bytes[0] ^= 1;
  assert.throws(() => sealer.unseal(Buffer.from(JSON.stringify({ ...envelope, data: bytes.toString('base64url') })), 'scope-one'),
    /could not be authenticated/);
  env.ADMIN_SESSION_SECRET = env.INTEGRATION_ENCRYPTION_KEY;
  delete env.INTEGRATION_ENCRYPTION_KEY;
  assert.throws(() => sealer.unseal(blob, 'scope-one'), /could not be authenticated/);
});

test('disabled dispatch and disabled worker processing leave eligible actual jobs dormant', async t => {
  for (const settings of [{ enabled: false }, { processingEnabled: false }]) {
    const f = await mailFixture(t, settings);
    assert.equal(f.result.reason, 'receipt_pending');
    assert.deepEqual(await f.managed.poll(), { adopted: 0, recovered: 0 });
    assert.equal(await f.jobQueue.runOnce(), null);
    assert.equal(f.row('background_jobs')[0].attempts, 0);
    assert.deepEqual(f.history(), []);
    assert.deepEqual(f.row('platform_receipt_dispatches'), []);
    assert.deepEqual(f.calls, []);
  }
});

test('the running application uses the dedicated binding for capture while provider dispatch cannot be activated', async t => {
  const server = await startServer({ ...receiptEnv(), PLATFORM_RECEIPT_CAPTURE: '1', PLATFORM_RECEIPT_WORKER: '0' });
  t.after(() => server.stop());
  const db = open(server.dbPath);
  try {
    organisation(db, 'tenant-a');
    invoice(db);
    const result = await server.call('POST', '/api/admin/invoices/invoice-a/paid', {
      headers: { 'x-admin-key': server.adminKey }, body: { reference: 'operator synthetic settlement' },
    });
    assert.equal(result.status, 200, result.text);
    assert.equal(result.json.email, 'receipt_pending');
    assert.equal(db.prepare('SELECT count(*) FROM platform_receipt_pending_work').pluck().get(), 1);
    assert.equal(db.prepare("SELECT attempts FROM background_jobs WHERE type='platform.receipt_deliver'").pluck().get(), 0);
    assert.equal(db.prepare('SELECT count(*) FROM platform_receipt_queue_events').pluck().get(), 0);
    assert.equal(db.prepare('SELECT count(*) FROM lifecycle_emails').pluck().get(), 0);
  } finally { db.close(); }
  await assert.rejects(startServer({ ...receiptEnv(), PLATFORM_RECEIPT_CAPTURE: '1', PLATFORM_RECEIPT_DISPATCH: '1' }),
    /dispatch is not available/);
});

test('legacy mail keeps its separate fallback and missing-key behavior', async () => {
  assert.equal(resendOutboundKey({ RESEND_API_KEY: 'legacy-fixture' }), 'legacy-fixture');
  assert.equal(resendOutboundKey({ RESEND_OUTBOUND_API_KEY: 'outbound-fixture', RESEND_API_KEY: 'legacy-fixture' }), 'outbound-fixture');
  assert.deepEqual(await sendBrandedEmail({ PLATFORM_RECEIPT_RESEND_API_KEY: 'receipt-only' }, {
    to: 'owner@example.test', subject: 'Legacy', rendered: { text: 'Legacy', html: '<p>Legacy</p>' },
  }), { sent: false, reason: 'email_not_configured' });
});

test('explicit permanent rejection is terminal and provider error text is never persisted', async t => {
  const f = await mailFixture(t, { reply: ({ respond }) => respond(422, {
    statusCode: 422, name: 'validation_error', message: 'private owner@example.test',
  }) });
  await f.jobQueue.runOnce();
  assert.equal(f.history().at(-1).state, 'terminal_failed');
  assert.equal(f.row('platform_receipt_transport_outcomes')[0].outcome, 'permanent_rejection');
  assert.doesNotMatch(JSON.stringify([f.row('background_jobs'), f.row('platform_receipt_transport_outcomes'), f.log]), /private|owner@/);
});

test('verified rate limiting respects backoff and the five-submission budget using identical provider payload bytes', async t => {
  const f = await mailFixture(t, {
    capability: request => ({ ...syntheticProof(request), safeUntil: request.preparedAt + 24 * hour }),
    reply: ({ respond }) => respond(429, { statusCode: 429, name: 'rate_limit_exceeded' }, { 'retry-after': '3600' }),
  });
  const before = f.financial();
  for (let n = 1; n <= 5; n++) {
    await f.jobQueue.runOnce();
    const job = f.row('background_jobs')[0];
    assert.equal(job.attempts, n);
    if (n < 5) {
      const due = Date.parse(job.run_at);
      assert.equal(due - f.clock(), hour);
      assert.equal(await f.jobQueue.runOnce(), null);
      f.set(due);
    } else assert.equal(f.history().at(-1).reason, 'submission_budget_exhausted');
  }
  assert.equal(f.calls.length, 5);
  assert.ok(f.calls.every(call => call.key === f.calls[0].key && call.body === f.calls[0].body));
  assert.deepEqual(f.financial(), before);
});

for (const [label, reply] of [
  ['HTTP 500', ({ respond }) => respond(500, { statusCode: 500, name: 'validation_error' })],
  ['HTTP 408', ({ respond }) => respond(408, { statusCode: 408, name: 'validation_error' })],
  ['timeout', () => {}],
  ['lost acknowledgement', ({ disconnect }) => disconnect()],
]) {
  test(`${label} without exact capability holds rather than resubmitting`, async t => {
    const f = await mailFixture(t, { reply, timeoutMs: 250 });
    await f.jobQueue.runOnce();
    assert.equal(f.history().at(-1).state, 'reconciliation_hold');
    assert.equal(f.row('platform_receipt_transport_outcomes')[0].outcome, 'uncertain');
    assert.equal(f.calls.length, 1);
    assert.equal(f.calls[0].key, undefined);
    assert.equal(await f.jobQueue.runOnce(), null);
  });
}

test('verified synthetic same-key recovery after lost acknowledgement reuses the frozen request', async t => {
  const external = new Map();
  const f = await mailFixture(t, { capability: syntheticProof, reply({ call, respond, disconnect }) {
    if (external.has(call.key)) return respond(200, { id: providerId });
    external.set(call.key, call.body);
    disconnect();
  } });
  const before = f.financial();
  await f.jobQueue.runOnce();
  assert.equal(f.history().at(-1).state, 'retry_wait');
  f.set(f.row('background_jobs')[0].run_at);
  f.env.PUBLIC_BASE_URL = 'https://unrelated.example.test';
  await f.reconnect().jobQueue.runOnce();
  assert.equal(f.history().at(-1).state, 'accepted');
  assert.equal(external.size, 1);
  assert.equal(f.calls[0].body, f.calls[1].body);
  assert.equal(f.calls[0].key, f.calls[1].key);
  assert.deepEqual(f.financial(), before);
});

test('persistence fault after provider acceptance preserves the marker and recovers safely with synthetic exact-key evidence', async t => {
  const ids = new Set();
  const f = await mailFixture(t, { capability: syntheticProof, reply({ call, respond }) {
    ids.add(call.key);
    respond(200, { id: providerId });
  } });
  f.db.exec(`CREATE TEMP TRIGGER fail_provider_outcome BEFORE INSERT ON platform_receipt_transport_outcomes
    BEGIN SELECT RAISE(ABORT,'private persistence error'); END;`);
  await f.jobQueue.runOnce();
  const marker = f.history().at(-1);
  assert.equal(marker.state, 'submitting');
  assert.deepEqual(f.row('platform_receipt_transport_outcomes'), []);
  assert.doesNotMatch(f.log.join(' '), /private/);
  f.set(marker.lease_until);
  const restarted = f.reconnect();
  assert.equal((await restarted.managed.poll()).recovered, 1);
  f.set(f.row('background_jobs')[0].run_at);
  await restarted.jobQueue.runOnce();
  assert.equal(f.history().at(-1).state, 'accepted');
  assert.equal(f.calls.length, 2);
  assert.equal(ids.size, 1);
  assert.equal(f.calls[0].key, f.calls[1].key);
});

test('expired or mismatched capability does not permit an unsafe repeat', async t => {
  for (const capability of [
    request => ({ ...syntheticProof(request), safeUntil: request.preparedAt + 20_000 }),
    request => ({ ...syntheticProof(request), accountId: 'wrong-account' }),
  ]) {
    const f = await mailFixture(t, { capability, reply: ({ disconnect }) => disconnect() });
    await f.jobQueue.runOnce();
    assert.equal(f.history().at(-1).state, 'reconciliation_hold');
    assert.equal(await f.jobQueue.runOnce(), null);
    assert.equal(f.calls.length, 1);
  }
});

test('conflicting provider scope cannot be accepted or retried even with verified synthetic capability', async t => {
  const f = await mailFixture(t, { capability: syntheticProof,
    reply: ({ respond }) => respond(200, { id: providerId, accountId: 'unrelated-account' }) });
  await f.jobQueue.runOnce();
  assert.equal(f.history().at(-1).state, 'reconciliation_hold');
  assert.equal(f.row('platform_receipt_transport_outcomes')[0].outcome, 'conflicting_evidence');
  assert.equal(f.row('platform_receipt_transport_outcomes')[0].provider_reference, null);
});

test('a late acknowledgement cannot overwrite recovery after the original lease expires', { timeout: 10000 }, async t => {
  const response = Promise.withResolvers();
  const f = await mailFixture(t, { timeoutMs: 4000, async reply({ respond }) { await response.promise; respond(); } });
  const processing = f.jobQueue.runOnce();
  try {
    await f.firstRequest;
    const submitting = f.history().at(-1);
    f.set(submitting.lease_until);
    assert.equal((await f.reconnect().managed.poll()).recovered, 1);
  } finally { response.resolve(); await processing; }
  assert.equal(f.history().at(-1).state, 'reconciliation_hold');
  assert.deepEqual(f.row('platform_receipt_transport_outcomes').map(e => e.outcome), ['interrupted_submission']);
  assert.equal(f.calls.length, 1);
});

test('actual killed mail worker leaves a submitting marker and expires into reconciliation hold on restart', {
  skip: process.platform === 'win32', timeout: 12000,
}, async t => {
  const f = await mailFixture(t, { enabled: false, reply: () => {} });
  const before = f.financial();
  const child = fork(childFile, ['managed-receipt-mail-child'], { stdio: ['ignore', 'ignore', 'inherit', 'ipc'] });
  const exited = once(child, 'exit');
  try {
    child.send({ filename: f.filename, now: f.clock(), env: f.env, endpoint: f.endpoint });
    await f.firstRequest;
    const marker = f.history().at(-1);
    assert.equal(marker.state, 'submitting');
    assert.equal(child.kill('SIGKILL'), true);
    assert.deepEqual(await exited, [null, 'SIGKILL']);
    f.set(marker.lease_until);
    assert.equal((await f.reconnect().managed.poll()).recovered, 1);
    assert.equal(f.history().at(-1).state, 'reconciliation_hold');
    assert.equal(f.calls.length, 1);
    assert.deepEqual(f.financial(), before);
  } finally {
    if (child.exitCode === null && child.signalCode === null) child.kill('SIGKILL');
    await exited;
  }
});

test('the 24-hour window ends without a submission even with exact configured mail authority', async t => {
  const f = await mailFixture(t);
  f.set(f.clock() + 24 * hour);
  await f.managed.poll();
  assert.equal(f.history().at(-1).reason, 'window_expired');
  assert.equal(f.row('background_jobs')[0].attempts, 0);
  assert.deepEqual(f.calls, []);
});
