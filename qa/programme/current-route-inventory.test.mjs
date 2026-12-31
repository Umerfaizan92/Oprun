// Current successor from CP109. Historical route suites and exception scopes stay pinned.
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import test from 'node:test';

const baseline='eb1b7b5025c1ccdc99748b8befecb30ea4c741dc';
const root=new URL('../../',import.meta.url);
const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8'});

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

const declarations = (text,file) => [
  ...[...text.matchAll(/\b(?:app|router)\.(get|post|put|patch|delete|all|use)\(\s*(['"`])([^'"`]+)\2/g)]
    .map(([declaration,method,,route])=>({
      route:method+' '+route,
      multiline:declaration.includes('\n'),
    })),
  ...wrappedDeclarations(text,file)
    .map(([multiline,route])=>({route,multiline})),
];

const inventory=(routes,multiline)=>routes.filter(item=>item.multiline===multiline).map(item=>item.route).sort();
test('ENG-01 preserves the complete CP109 literal route inventory and private module boundary',()=>{
  const before=git('ls-tree','-r','--name-only',baseline,'src').trim().split('\n').filter(p=>/\.m?js$/.test(p));
  const after=git('ls-files','src').trim().split('\n').filter(p=>/\.m?js$/.test(p));
  const expected=before.flatMap(file=>declarations(git('show',baseline+':'+file),file));
  const current=after.flatMap(file=>declarations(readFileSync(new URL(file,root),'utf8'),file));
  const singleLine=inventory(expected,false);
  const multiline=inventory(expected,true);
  assert.equal(singleLine.length,816);
  assert.equal(multiline.length,28);
  // IND-06A owner-only booking site discovery and unallocated rescheduling.
  const approved = [
    'get /api/operator/ai-usage',
    'get /api/operator/billing/receipt-availability',
    'get /api/operator/billing/receipt-recipient-verification/:id',
    'get /api/operator/commercial',
    'get /api/operator/founder-identity',
    'get /api/operator/me/sessions',
    'get /api/operator/passkeys',
    'get /api/operator/referrals',
    'get /api/operator/staff/invitations',
    'get /api/operator/test-mode',
    'get /api/public/isolation-readiness',
    'get /api/saas/ai-usage',
    'get /api/saas/billing/receipt-recipient',
    'get /api/saas/comms/phonebook/:id/transcript',
    'get /api/saas/demo-module-guide',
    'get /api/saas/pipeline/booking-sites',
    'get /api/saas/referrals/me',
    'get /api/saas/referrals/me/qr.svg',
    'get /r/:token',
    'post /api/meetings/call/consent',
    'post /api/operator/ai-usage/reconcile/:id',
    'post /api/operator/billing/receipt-recipient-verification/:id/approve',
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
    'post /api/operator/referrals/:id/clear-review',
    'post /api/operator/referrals/:id/reverse',
    'post /api/operator/staff/:id/revoke-sessions',
    'post /api/operator/staff/invitations',
    'post /api/operator/staff/invitations/:id/revoke',
    'post /api/operator/staff/invitations/accept',
    'post /api/operator/staff/invitations/confirm',
    'post /api/operator/test-mode/workspaces',
    'post /api/operator/test-mode/workspaces/:id/cleanup',
    'post /api/operator/test-mode/workspaces/:id/revoke',
    'post /api/saas/appointments/:id/reminder-approve',
    'post /api/saas/appointments/:id/reminder-preview',
    'post /api/saas/billing/receipt-recipient',
    'post /api/saas/comms/unified/threads/:id/read',
    'post /api/saas/pipeline/bookings/:id/reschedule',
    'put /api/operator/ai-usage/budgets',
    'put /api/operator/ai-usage/commercial-approval/:operation',
    'put /api/operator/ai-usage/rates',
    'put /api/saas/ai-usage/members/:userId',
    // Founder media publication hold: additional protective middleware.
    'use /saas',
  ];
  // Preserve the whole-file extractor's existing multiline coverage too.
  assert.deepEqual(inventory(current,true),multiline);
  assert.deepEqual(inventory(current,false),[...singleLine,...approved].sort());
  assert.doesNotMatch(readFileSync(new URL('src/server.js',root),'utf8'),/c03-requirement-registry|worker-identity/);
});
