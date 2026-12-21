import test from 'node:test';
import assert from 'node:assert/strict';
import { legacyFounderOperationAllowed as allowed } from '../src/legacy-founder-access.js';

test('Approved legacy operations are recognized', () => {
  const cases = [
    ['GET', '/subscribers'],
    ['GET', '/subscription-plans'],
    ['GET', '/subscribers/test-id/profile'],
    ['GET', '/subscribers/test-id/followups'],
    ['GET', '/addons'],
    ['GET', '/attention'],
    ['GET', '/invoices'],
    ['GET', '/platform-pay'],
    ['GET', '/channel-connections'],
    ['GET', '/integration-readiness'],
    ['GET', '/search-visibility'],
    ['GET', '/ai-quality/runs'],
    ['POST', '/subscribers/test-id/followups'],
    ['POST', '/followups/test-id/discard'],
    ['PATCH', '/followups/test-id']
  ];
  for (const [method, path] of cases) {
    assert.equal(allowed(method, path), true, `${method} ${path}`);
  }
});

test('Unapproved methods, paths and actions are refused', () => {
  const cases = [
    ['POST', '/subscribers/test-id/plan'],
    ['POST', '/invoices/test-id/approve'],
    ['POST', '/invoices/test-id/paid'],
    ['POST', '/addons/test-id/activate'],
    ['PUT', '/platform-pay/stripe'],
    ['POST', '/subscribers/test-id/payment'],
    ['POST', '/reminders'],
    ['POST', '/reminders/test-id/done'],
    ['POST', '/invoices/prepare'],
    ['POST', '/invoices/test-id/adjust'],
    ['POST', '/invoices/test-id/void'],
    ['PUT', '/platform-pay-order'],
    ['POST', '/platform-pay/stripe/test'],
    ['POST', '/ai-quality/check'],
    ['POST', '/search-visibility/indexnow'],
    ['GET', '/dashboard'],
    ['GET', '/customers'],
    ['GET', '/staff'],
    ['GET', '/expenses'],
    ['GET', '/media'],
    ['DELETE', '/subscribers/test-id'],
    ['POST', '/invoices/test-id/payments'],
    ['POST', '/invoices/test-id/mark-sent'],
    ['POST', '/invoices/test-id/delete'],
    ['POST', '/addons/test-id/delete'],
    ['PUT', '/platform-pay/unknown'],
    ['POST', '/pay-links/test-id'],
    ['POST', '/search-visibility/snapshot'],
    ['GET', '/subscribers/../staff'],
    ['GET', '/subscribers/%2e%2e/profile'],
    ['GET', '/subscribers/'],
    ['GET', '/SUBSCRIBERS'],
    ['HEAD', '/subscribers'],
    ['OPTIONS', '/subscribers'],
    ['TRACE', '/subscribers']
  ];
  for (const [method, path] of cases) {
    assert.equal(allowed(method, path), false, `${method} ${path}`);
  }
});

import { createLegacyRouteRegistry } from '../src/legacy-founder-access.js';

function wrappedHandler(handler) {
  const requireAdmin = () => {};
  const registry = createLegacyRouteRegistry(requireAdmin);
  let registered;

  registry.capture('get', '/api/admin/subscribers', [
    requireAdmin, handler
  ]);

  registry.install({
    get: (...args) => { registered = args; }
  }, {
    identity: () => {},
    isIndividualFounder: () => true,
    log: () => {}
  });

  assert.equal(registered[0], '/api/operator/legacy/subscribers');
  return registered.at(-1);
}

test('Legacy synchronous exceptions reach error middleware', async () => {
  const failure = new Error('Synthetic synchronous failure');
  const errors = [];
  const handler = wrappedHandler(() => { throw failure; });

  await handler({}, {}, error => errors.push(error));
  assert.deepEqual(errors, [failure]);
});

test('Legacy asynchronous rejections reach error middleware', async () => {
  const failure = new Error('Synthetic asynchronous failure');
  const errors = [];
  const handler = wrappedHandler(async () => { throw failure; });

  await handler({}, {}, error => errors.push(error));
  assert.deepEqual(errors, [failure]);
});

test('Successful legacy handlers preserve request and response', async () => {
  const req = { synthetic: true };
  const res = {};
  const errors = [];

  const handler = wrappedHandler(async (request, response) => {
    assert.equal(request, req);
    assert.equal(response, res);
    response.completed = true;
  });

  await handler(req, res, error => errors.push(error));
  assert.equal(res.completed, true);
  assert.deepEqual(errors, []);
});

test('Individual Founder follow-up sending remains restricted', () => {
  assert.equal(allowed('POST', '/followups/test-id/send'), false);
  assert.equal(allowed('POST', '/followups/test-id/discard'), true);
  assert.equal(allowed('PATCH', '/followups/test-id'), true);
  assert.equal(allowed('POST', '/subscribers/test-id/followups'), true);
});
