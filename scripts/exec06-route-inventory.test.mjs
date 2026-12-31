import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';
import { installIsolationRoutes } from '../src/application-isolation.js';

const base = 'eb1b7b5025c1ccdc99748b8befecb30ea4c741dc';
const git = (...args) => execFileSync('git', args, { cwd:new URL('../',import.meta.url), encoding:'utf8' });
const centralAdditions = [
  // CENTRAL-263/264/277 AI usage, commercial summary and reconciliation. Subscriber routes need a signed-in workspace user (summary: owner/admin/manager/super_admin/director; member caps: owner/admin/super_admin). Operator routes need a platform identity plus the billing permission (edit for budgets, rates and reconciliation).
  'get /api/operator/ai-usage',
  'get /api/operator/commercial',
  'get /api/saas/ai-usage',
  'post /api/operator/ai-usage/reconcile/:id',
  // CENTRAL-301: Founder-only commercial approval of restricted OPRUN-funded services (voice). Individual Founder session, rate required first.
  'put /api/operator/ai-usage/commercial-approval/:operation',
  'put /api/operator/ai-usage/budgets',
  'put /api/operator/ai-usage/rates',
  'put /api/saas/ai-usage/members/:userId',
  // CENTRAL-264 referrals. Subscriber routes need a signed-in workspace user. Operator routes need a platform identity plus marketing (list, clear-review: approve) or billing edit (reverse). GET /r/:token is the public referral link, rate limited and token-verified; it exposes no workspace data.
  'get /api/operator/referrals',
  'get /api/saas/referrals/me',
  'get /api/saas/referrals/me/qr.svg',
  'get /r/:token',
  'post /api/operator/referrals/:id/clear-review',
  'post /api/operator/referrals/:id/reverse',
  // CENTRAL-271 synthetic test workspaces: platform identity plus the Founder-only test-mode gate (off unless enabled, individual Founder, fresh code).
  'get /api/operator/test-mode',
  'post /api/operator/test-mode/workspaces',
  'post /api/operator/test-mode/workspaces/:id/cleanup',
  'post /api/operator/test-mode/workspaces/:id/revoke',
  // CENTRAL-269 individual operator identities. Authenticated routes need the platform identity (Founder-only for founder-identity and staff invitations). Passkey sign-in, account recovery and invitation accept/confirm are intentionally pre-authentication: rate limited, and each verifies a secret, passkey assertion or invitation token inside the handler.
  'get /api/operator/founder-identity',
  'get /api/operator/me/sessions',
  'get /api/operator/passkeys',
  'get /api/operator/staff/invitations',
  'post /api/operator/founder-identity/confirm',
  'post /api/operator/founder-identity/enrol',
  'post /api/operator/founder-identity/reinstate-shared-key',
  'post /api/operator/founder-identity/retire-shared-key',
  'post /api/operator/me/recovery-codes',
  'post /api/operator/me/sessions/revoke-others',
  'post /api/operator/passkeys/:id/remove',
  'post /api/operator/passkeys/login',
  'post /api/operator/passkeys/login/options',
  'post /api/operator/passkeys/register',
  'post /api/operator/passkeys/register/options',
  'post /api/operator/recover',
  'post /api/operator/recover/confirm',
  'post /api/operator/staff/:id/revoke-sessions',
  'post /api/operator/staff/invitations',
  'post /api/operator/staff/invitations/:id/revoke',
  'post /api/operator/staff/invitations/accept',
  'post /api/operator/staff/invitations/confirm',
];

const localRouteFiles = new Set([
  'src/addons.js',
  'src/billing-ops.js',
  'src/followups.js',
  'src/platform-pay.js',
  'src/subscribers.js',
]);

function wrappedDeclarations(text, file) {
  const routes = [
    ...text.matchAll(
      /\bregisterLegacyRoute\(\s*[^,]+,\s*[^,]+,\s*(['"])(get|post|put|patch|delete|all|use)\1\s*,\s*(['"])([^'"]+)\3/g
    )
  ];

  if (localRouteFiles.has(file)) {
    routes.push(...text.matchAll(
      /\bregister\(\s*(['"])(get|post|put|patch|delete|all|use)\1\s*,\s*(['"])(\/api\/admin\/[^'"]+)\3/g
    ));
  }

  return routes.map(m => [
    m[0].includes('\n'), m[2] + ' ' + m[4]
  ]);
}

function declarations(text, file) {
  return [
    ...[...text.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete|all|use)\(\s*(['"`])([^'"`]+)\2/g)]
      .map(([source,method,,route]) => [
        source.includes('\n'), method + ' ' + route
      ]),
    ...wrappedDeclarations(text, file),
  ];
}

function inventory(entries, multiline) {
  return entries.filter(([across]) => across === multiline).map(([,route]) => route).sort();
}

test('exact successor inventory distinguishes the strict-only readiness from approved receipt recipient endpoints', () => {
  const before = git('ls-tree','-r','--name-only',base,'src').trim().split('\n').filter(file => /\.m?js$/.test(file));
  const after = git('ls-files','src').trim().split('\n').filter(file => /\.m?js$/.test(file));
  const original = before.flatMap(file => declarations(git('show',base+':'+file),file));
  const current = after.flatMap(file => declarations(readFileSync(new URL('../'+file,import.meta.url),'utf8'),file));
  const originalSingle = inventory(original,false);
  assert.equal(originalSingle.length,816);
  assert.equal(inventory(original,true).length,28);
  assert.deepEqual(inventory(current,true),inventory(original,true));
  assert.deepEqual(inventory(current,false),[...originalSingle,
    'get /api/saas/pipeline/booking-sites',
    'post /api/saas/pipeline/bookings/:id/reschedule',
    'get /api/public/isolation-readiness',
    'get /api/saas/demo-module-guide',
    'get /api/saas/billing/receipt-recipient',
    'post /api/saas/billing/receipt-recipient',
    'get /api/operator/billing/receipt-recipient-verification/:id',
    'post /api/operator/billing/receipt-recipient-verification/:id/approve',
    // Later locally qualified successor routes.
    'get /api/operator/billing/receipt-availability',
    'get /api/saas/comms/phonebook/:id/transcript',
    'post /api/meetings/call/consent',
    'post /api/saas/appointments/:id/reminder-approve',
    'post /api/saas/appointments/:id/reminder-preview',
    'post /api/saas/comms/unified/threads/:id/read',
    ...centralAdditions,
    // Founder media publication hold: additional protective middleware.
    'use /saas',
  ].sort());
  assert.doesNotMatch(readFileSync(new URL('../src/server.js',import.meta.url),'utf8'),/c03-requirement-registry|worker-identity/);
});
test('ordinary runtime registers no readiness route or strict middleware', () => {
  const observed = [];
  const app = { use() { observed.push('middleware'); }, get(path) { observed.push(path); } };
  installIsolationRoutes(app,{ policy:null });
  assert.deepEqual(observed,[]);
  installIsolationRoutes(app,{ policy:{ signup:false },root:'/synthetic',port:8080 });
  assert.deepEqual(observed,['middleware','/api/public/isolation-readiness']);
});
