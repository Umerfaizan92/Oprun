// CENTRAL-149 synthetic demonstration profile: business data.
//
// Fills the two synthetic workspaces created by src/preview-seed.js through the application's own HTTP routes (the
// same enquiry -> quote -> booking -> completion -> invoice -> payment workflow a business uses), so every record has
// its normal audit trail. All people, addresses and amounts are invented; e-mail domains are reserved (.invalid/.test).
// Payments are recorded as simulated in-app payments: no provider is called and no money moves.

export function client(base, origin = base) {
  const jar = new Map();
  async function call(method, url, body, headers = {}) {
    const cookie = [...jar].map(([k, v]) => `${k}=${v}`).join('; ');
    const r = await fetch(base + url, { method, redirect: 'manual', headers: { origin, ...(cookie ? { cookie } : {}),
      ...(body !== undefined ? { 'content-type': 'application/json' } : {}), ...headers },
    body: body === undefined ? undefined : JSON.stringify(body) });
    for (const line of r.headers.getSetCookie?.() || []) {
      const [pair] = line.split(';'); const i = pair.indexOf('=');
      if (i > 0) jar.set(pair.slice(0, i).trim(), pair.slice(i + 1).trim());
    }
    const text = await r.text(); let json = null; try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { status: r.status, json, text };
  }
  return { call, jar };
}

function expect(r, statuses, what) {
  if (!statuses.includes(r.status)) throw new Error(`${what} failed with HTTP ${r.status}: ${String(r.text).slice(0, 300)}`);
  return r;
}

export async function signIn(base, email, password, origin = base) {
  const c = client(base, origin);
  expect(await c.call('POST', '/api/saas/login', { email, password }), [200], `sign-in ${email}`);
  return c;
}

const DAY = 86400000;
const at = (days, hour = 9) => { const d = new Date(Date.now() + days * DAY); d.setUTCHours(hour, 0, 0, 0); return d.toISOString(); };

// Each job runs as far as `stage`: quote | booked | completed | invoiced | part_paid | paid.
const ALPHA_JOBS = [
  { customer: { name: 'Harbour View Cafe', email: 'accounts@harbourview.example.test', phone: '0400 100 201', address: '12 Esplanade, Sampleton' }, title: 'Commercial kitchen deep clean', amount: 1480, stage: 'paid', method: 'card_terminal' },
  { customer: { name: 'Jordan Ellis', email: 'jordan.ellis@example.test', phone: '0400 100 202', address: '4 Wattle Street, Sampleton' }, title: 'End of lease clean, 3 bedroom', amount: 620, stage: 'paid', method: 'bank_transfer' },
  { customer: { name: 'Northside Dental Studio', email: 'office@northside-dental.example.test', phone: '0400 100 203', address: '88 Main Road, Exampleville' }, title: 'Monthly surgery sanitation', amount: 2150, stage: 'part_paid', method: 'bank_transfer', part: 1000 },
  { customer: { name: 'Priya Nandakumar', email: 'priya.n@example.test', phone: '0400 100 204', address: '27 Fern Court, Sampleton' }, title: 'Carpet steam clean, 5 rooms', amount: 540, stage: 'invoiced' },
  { customer: { name: 'Greenleaf Childcare', email: 'admin@greenleaf.example.test', phone: '0400 100 205', address: '3 Park Lane, Exampleville' }, title: 'Weekend full-site clean', amount: 1890, stage: 'completed' },
  { customer: { name: 'Marcus Webb', email: 'marcus.webb@example.test', phone: '0400 100 206', address: '9 Ocean Parade, Sampleton' }, title: 'Window cleaning, two storey', amount: 380, stage: 'booked', start: 2 },
  { customer: { name: 'Coastline Physio', email: 'hello@coastline-physio.example.test', phone: '0400 100 207', address: '51 Beach Road, Exampleville' }, title: 'After-hours clinic clean', amount: 760, stage: 'booked', start: 4 },
  { customer: { name: 'Aisha Rahman', email: 'aisha.r@example.test', phone: '0400 100 208', address: '6 Banksia Close, Sampleton' }, title: 'Oven and range hood detail', amount: 260, stage: 'quote' },
];
const BETA_JOBS = [
  { customer: { name: 'Beta Only Warehouse', email: 'ops@beta-warehouse.example.test', phone: '0400 200 301', address: '1 Freight Way, Otherton' }, title: 'Warehouse floor scrub (Beta workspace)', amount: 3100, stage: 'paid', method: 'bank_transfer' },
  { customer: { name: 'Beta Only Gym', email: 'frontdesk@beta-gym.example.test', phone: '0400 200 302', address: '20 Fitness Ave, Otherton' }, title: 'Changeroom sanitation (Beta workspace)', amount: 940, stage: 'invoiced' },
];

async function runJob(c, job, index) {
  const r = expect(await c.call('POST', '/api/saas/pipeline/enquiries', { title: job.title, details: `Synthetic demo enquiry ${index + 1}.`, customer: job.customer }), [201], 'enquiry');
  const enquiryId = r.json.id;
  const q = expect(await c.call('POST', `/api/saas/pipeline/enquiries/${enquiryId}/quote`, { amount: job.amount, title: job.title }), [201], 'quote');
  const quoteId = q.json.id;
  const out = { title: job.title, stage: job.stage, enquiry_id: enquiryId, customer_id: r.json.customer_id, quote_id: quoteId };
  if (job.stage === 'quote') return out;
  expect(await c.call('POST', `/api/saas/business-hub/quote/${quoteId}/approve`, { revision: 1 }), [200, 201], 'quote approval');
  expect(await c.call('POST', `/api/saas/business-hub/quote/${quoteId}/accept`, { revision: 1, evidence: 'Synthetic demo: accepted by phone' }), [200, 201], 'quote acceptance');
  const done = !['booked'].includes(job.stage);
  const b = expect(await c.call('POST', `/api/saas/pipeline/quotes/${quoteId}/book`, { start_at: at(done ? -(index + 2) : job.start || 3), revision: 1, estimated_hours: 3 }), [201], 'booking');
  const jobId = out.work_order_id = b.json.work_order_id;
  if (!done) return out;
  expect(await c.call('POST', `/api/saas/pipeline/jobs/${jobId}/complete`, {}), [200, 201], 'completion');
  if (job.stage === 'completed') return out;
  const inv = expect(await c.call('POST', `/api/saas/pipeline/jobs/${jobId}/invoice`, {}), [200, 201], 'invoice');
  const invoiceId = out.invoice_id = inv.json.id;
  expect(await c.call('POST', `/api/saas/business-hub/invoice/${invoiceId}/approve`, { revision: 1 }), [200, 201], 'invoice approval');
  expect(await c.call('POST', `/api/saas/pipeline/invoices/${invoiceId}/issue`, {}), [200], 'invoice issue');
  if (job.stage === 'invoiced') return out;
  const owing = inv.json.total_cents / 100;
  const amount = job.stage === 'part_paid' ? job.part : owing;
  const p = expect(await c.call('POST', '/api/saas/payments/record', { work_order_id: jobId, amount, method: job.method, note: 'SIMULATED demo payment - no money moved' }), [201], 'simulated payment');
  out.payment_id = p.json.payment?.id; out.paid = amount;
  return out;
}

export async function seedDemo({ base, password, origin = base }) {
  const summary = {};
  for (const [label, jobs] of [['alpha', ALPHA_JOBS], ['beta', BETA_JOBS]]) {
    const c = await signIn(base, `owner.${label}@preview.invalid`, password, origin);
    summary[label] = [];
    for (const [i, job] of jobs.entries()) summary[label].push(await runJob(c, job, i));
  }
  return summary;
}
