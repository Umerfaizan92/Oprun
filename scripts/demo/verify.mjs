// CENTRAL-149 synthetic demonstration profile: live verification.
//
//   node scripts/demo/verify.mjs <demo-root>        (reads <demo-root>/access.json and seed-summary.json)
//
// Runs every check through the access gate (the same path a phone uses), so it also proves the gate. Prints a JSON
// evidence record with each check, and exits non-zero if any check fails. Secrets are never printed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { client } from './seed.mjs';

function gateClient(base, code) {
  const c = client(base);
  return { ...c, async enter() {
    const r = await fetch(base + '/__demo/enter', { method: 'POST', redirect: 'manual', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'code=' + encodeURIComponent(code) });
    const line = (r.headers.getSetCookie?.() || []).find((l) => l.startsWith('oprun_demo_gate='));
    if (line) { const [pair] = line.split(';'); c.jar.set('oprun_demo_gate', pair.slice('oprun_demo_gate='.length)); }
    return { status: r.status, location: r.headers.get('location'), cookie: line || '' };
  } };
}

export async function verifyDemo(demoRoot, { base: baseOverride } = {}) {
  const access = JSON.parse(fs.readFileSync(path.join(demoRoot, 'access.json'), 'utf8'));
  const seed = JSON.parse(fs.readFileSync(path.join(demoRoot, 'seed-summary.json'), 'utf8'));
  const base = baseOverride || access.url;
  const checks = [];
  const check = async (name, fn) => {
    try { const detail = await fn(); checks.push({ name, ok: true, ...(detail !== undefined && { detail }) }); }
    catch (e) { checks.push({ name, ok: false, error: e.message }); }
  };
  const assert = (cond, msg) => { if (!cond) throw new Error(msg); };
  const raw = (url, init = {}) => fetch(base + url, { redirect: 'manual', ...init });

  // ---- gate ----
  await check('gate: page without access cookie shows the access form (401)', async () => {
    const r = await raw('/saas/sign-in.html'); const t = await r.text();
    assert(r.status === 401 && t.includes('Demo access code') && !t.includes('fp_session'), `status ${r.status}`);
  });
  await check('gate: API without access cookie is refused by the gate (401)', async () => {
    const r = await raw('/api/saas/me'); const j = await r.json();
    assert(r.status === 401 && j.error === 'Demo access code required.', `status ${r.status}`);
  });
  await check('gate: wrong access code is refused (401) and sets no cookie', async () => {
    const r = await raw('/__demo/enter', { method: 'POST', headers: { 'content-type': 'application/x-www-form-urlencoded' }, body: 'code=WRONG-WRONG-WRONG-WRONG' });
    assert(r.status === 401 && !(r.headers.getSetCookie?.() || []).length, `status ${r.status}`);
  });
  await check('gate: forged access cookie is refused (401)', async () => {
    const r = await raw('/api/saas/me', { headers: { cookie: `oprun_demo_gate=${Date.now() + 3600000}.${'A'.repeat(43)}` } });
    assert(r.status === 401, `status ${r.status}`);
  });
  const sessions = {};
  for (const [who, email] of Object.entries(access.accounts)) {
    const c = gateClient(base, access.access_code);
    sessions[who] = c;
  }
  await check('gate: correct access code sets an HttpOnly Secure SameSite cookie and opens sign-in', async () => {
    const r = await sessions.alpha_owner.enter();
    assert(r.status === 303 && r.location === '/saas/sign-in.html', `status ${r.status}`);
    assert(/HttpOnly/.test(r.cookie) && /Secure/.test(r.cookie) && /SameSite=Lax/.test(r.cookie), 'cookie flags');
    for (const k of ['alpha_employee', 'beta_owner']) await sessions[k].enter();
    const anon = gateClient(base, access.access_code); await anon.enter(); sessions.anon = anon;
  });
  await check('gate: pages carry the permanent SYNTHETIC DEMO label', async () => {
    const r = await sessions.anon.call('GET', '/saas/sign-in.html');
    assert(r.status === 200 && r.text.includes('SYNTHETIC DEMO') && r.text.includes('signin-operator-link'), `status ${r.status}`);
  });
  await check('gate: inbound provider webhooks are refused (403)', async () => {
    const r = await sessions.anon.call('POST', '/api/webhooks/payments/stripe/x', {});
    assert(r.status === 403, `status ${r.status}`);
  });

  // ---- authentication and permissions ----
  await check('auth: business API without a business session is refused (401)', async () => {
    const r = await sessions.anon.call('GET', '/api/saas/payments'); assert(r.status === 401, `status ${r.status}`);
  });
  await check('auth: wrong business password is refused (401)', async () => {
    const r = await sessions.anon.call('POST', '/api/saas/login', { email: access.accounts.beta_owner, password: 'not-the-password-xxxxxxx' });
    assert(r.status === 401, `status ${r.status}`);
  });
  const me = {};
  for (const [who, c] of Object.entries(sessions)) {
    if (who === 'anon') continue;
    await check(`auth: ${who} signs in through the gate`, async () => {
      const r = await c.call('POST', '/api/saas/login', { email: access.accounts[who], password: access.business_password });
      assert(r.status === 200, `status ${r.status}`);
      const m = await c.call('GET', '/api/saas/me'); assert(m.status === 200, `me ${m.status}`);
      me[who] = { ...m.json.user, organisation_id: m.json.organisation?.id };
      return { role: m.json.user?.role, organisation: m.json.organisation?.name };
    });
  }
  const A = sessions.alpha_owner, E = sessions.alpha_employee, B = sessions.beta_owner;
  const orgOf = (who) => me[who]?.organisation_id;

  // ---- business workflow and simulated payments ----
  await check('workflow: Alpha owner sees its jobs at every stage', async () => {
    const r = await A.call('GET', '/api/saas/finance/jobs'); assert(r.status === 200, `status ${r.status}`);
    const stages = [...new Set(r.json.jobs.map((j) => j.stage))].sort();
    assert(r.json.jobs.length === seed.alpha.filter((j) => j.work_order_id).length, `jobs ${r.json.jobs.length}`);
    return { jobs: r.json.jobs.length, stages };
  });
  await check('payments: Alpha owner sees the simulated payments and totals', async () => {
    const r = await A.call('GET', '/api/saas/payments'); assert(r.status === 200, `status ${r.status}`);
    const paid = r.json.payments.filter((p) => p.status === 'paid');
    assert(paid.length >= seed.alpha.filter((j) => j.payment_id).length, `paid ${paid.length}`); // later runs add verification payments
    const o = await A.call('GET', '/api/saas/payments/overview');
    assert(o.status === 200 && o.json.totals.paid_30d_cents > 0, 'overview');
    return { paid_payments: paid.length, paid_30d_cents: o.json.totals.paid_30d_cents, unpaid_count: o.json.totals.unpaid_count };
  });
  const invoiced = seed.alpha.find((j) => j.stage === 'invoiced');
  await check('payments: Beta owner cannot pay an Alpha job (404)', async () => {
    const r = await B.call('POST', '/api/saas/payments/record', { work_order_id: invoiced.work_order_id, amount: 1, method: 'other', note: 'cross-tenant attempt' });
    assert(r.status === 404, `status ${r.status}`);
  });
  await check('payments: Alpha employee cannot record or view payments (403)', async () => {
    const w = await E.call('POST', '/api/saas/payments/record', { work_order_id: invoiced.work_order_id, amount: 1, method: 'other' });
    const r = await E.call('GET', '/api/saas/payments');
    const f = await E.call('GET', '/api/saas/finance/jobs');
    assert(w.status === 403 && r.status === 403 && f.status === 403, `record ${w.status}, list ${r.status}, finance ${f.status}`);
  });
  await check('payments: card/PayPal requests cannot reach a provider (refused, nothing sent)', async () => {
    const r = await A.call('POST', '/api/saas/payments/requests', { work_order_id: invoiced.work_order_id, provider: 'stripe' });
    assert(r.status !== 201, `status ${r.status}`);
    return { status: r.status, error: r.json?.error };
  });
  await check('payments: Alpha owner records a simulated payment through the normal route (201)', async () => {
    const r = await A.call('POST', '/api/saas/payments/record', { work_order_id: invoiced.work_order_id, amount: 10, method: 'card_terminal', note: 'SIMULATED verification payment - no money moved' });
    assert(r.status === 201 && r.json.payment.status === 'paid', `status ${r.status}`);
    const rc = await A.call('GET', `/api/saas/payments/${r.json.payment.id}/receipt-data`);
    assert(rc.status === 200 && rc.json.receipt.receipt_no, 'receipt');
    return { receipt_no: rc.json.receipt.receipt_no };
  });

  // ---- tenant isolation ----
  await check('isolation: Beta owner sees only Beta jobs and customers', async () => {
    const j = await B.call('GET', '/api/saas/finance/jobs'); const c = await B.call('GET', '/api/saas/customers');
    assert(j.status === 200 && c.status === 200, `jobs ${j.status} customers ${c.status}`);
    const titles = j.json.jobs.map((x) => x.title).join('|') + JSON.stringify(c.json);
    for (const a of seed.alpha) assert(!titles.includes(a.title) && !titles.includes(a.customer_id), 'Alpha data visible to Beta');
    assert(j.json.jobs.length === seed.beta.filter((x) => x.work_order_id).length, 'beta job count');
    return { beta_jobs: j.json.jobs.length };
  });
  await check('isolation: Alpha owner cannot open a Beta customer, payment receipt or quote trail (404)', async () => {
    const bc = seed.beta[0];
    const c = await A.call('GET', `/api/saas/customers/${bc.customer_id}`);
    const p = await A.call('GET', `/api/saas/payments/${bc.payment_id}/receipt-data`);
    const t = await A.call('GET', `/api/saas/pipeline/trail/${bc.enquiry_id}`);
    assert(c.status === 404 && p.status === 404 && [403, 404].includes(t.status), `customer ${c.status}, receipt ${p.status}, trail ${t.status}`);
  });
  await check('isolation: Alpha session selecting the Beta workspace by header is refused (403)', async () => {
    const r = await A.call('GET', '/api/saas/finance/jobs', undefined, { 'X-Organisation-Id': orgOf('beta_owner') });
    assert(orgOf('beta_owner') && r.status === 403, `status ${r.status}`);
  });

  // ---- Founder Console ----
  await check('founder: operator routes refuse business sessions and missing keys (401)', async () => {
    const r = await A.call('GET', '/api/operator/system');
    const w = await sessions.anon.call('GET', '/api/operator/system', undefined, { 'x-admin-key': 'f'.repeat(64) });
    assert(r.status === 401 && w.status === 401, `session ${r.status}, wrong key ${w.status}`);
  });
  await check('founder: synthetic Founder Console sign-in and platform views work', async () => {
    const l = await sessions.anon.call('POST', '/api/operator/login', { key: access.admin_key });
    assert(l.status === 200 && /^sps\./.test(l.json.token), `login ${l.status}`);
    const out = {};
    for (const route of ['/api/operator/system', '/api/operator/platform/revenue', '/api/operator/jobs']) {
      const r = await sessions.anon.call('GET', route, undefined, { 'x-admin-key': l.json.token });
      out[route] = r.status;
    }
    assert(Object.values(out).every((s) => s === 200), JSON.stringify(out));
    const page = await sessions.anon.call('GET', '/office/console.html');
    assert(page.status === 200, `console page ${page.status}`);
    return out;
  });

  // ---- zero external side effects ----
  await check('effects: server log shows the outbound fence active; blocked attempts counted', async () => {
    const log = fs.readFileSync(path.join(demoRoot, 'server.log'), 'utf8');
    assert(log.includes('[demo-fence] active'), 'fence not active');
    const blocked = (log.match(/\[demo-fence\] blocked [^\s]+/g) || []).reduce((m, l) => { const k = l.split(' ').pop(); m[k] = (m[k] || 0) + 1; return m; }, {});
    return { blocked_attempts_by_kind: blocked };
  });

  return { base_is_tunnel: /trycloudflare\.com$/.test(new URL(base).host), passed: checks.filter((c) => c.ok).length, failed: checks.filter((c) => !c.ok).length, checks };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = process.argv[2];
  if (!dir) { console.error('usage: node scripts/demo/verify.mjs <demo-root> [--local]'); process.exit(2); }
  const access = JSON.parse(fs.readFileSync(path.join(dir, 'access.json'), 'utf8'));
  const result = await verifyDemo(dir, process.argv.includes('--local') ? { base: access.local_gate } : {});
  console.log(JSON.stringify(result, null, 2));
  process.exit(result.failed ? 1 : 0);
}
