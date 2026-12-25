import { createLegacyCommandRunner, validLegacyCommandKey } from './legacy-command-receipts.js';
// Phase 04: the subscriber business pipeline, Enquiry → Quote → Booking → Allocation → Completion → Invoice → Payment.
// It connects the tenant business documents (tenant_documents: enquiry, quote, booking, invoice) to the existing jobs
// (work_orders: worker offers and allocation, completion, job price, invoice dates, payments). Every query is scoped to
// the signed-in organisation; nothing here trusts an organisation id from the client.
import { operationalSiteSelection as siteChoice, resolveOperationalBookingSite } from './ind06-operational-authority.js';
import { C02BusinessConflict } from './c02-commands.js';
import { createWorkspaceRevisionHistory } from './workspace-identity-history.js';
import { isC02ManagedDocument, requiresC02JobBilling, resolveC02BillingAnchor } from './c02-billing-anchor.js';
import crypto from 'node:crypto';
import { z } from 'zod';

const iso = () => new Date().toISOString();
const DAY = 86400000;
const GST_RATE = 0.1;

export function gstFor(exCents, applies) { return applies ? Math.round(exCents * GST_RATE) : 0; }

export function installPipeline(app, { db, requireSaasUser, saasAudit, staffAccess, operationalAuthority, syncJobFinance, events = { emit() {} }, leadSources = { current: null }, quoteHooks = {} }) {
  const cols = new Set(db.prepare('PRAGMA table_info(tenant_documents)').all().map((c) => c.name));
  for (const [name, type] of [['source_id', 'TEXT'], ['work_order_id', 'TEXT'], ['gst_applies', 'INTEGER NOT NULL DEFAULT 1'], ['gst_cents', 'INTEGER NOT NULL DEFAULT 0'], ['issued_at', 'TEXT'], ['due_at', 'TEXT'], ['paid_at', 'TEXT'], ['channel', 'TEXT'], ['reference', 'TEXT'], ['estimated_hours', 'REAL'], ['operating_site_json', 'TEXT']]) {
    if (!cols.has(name)) db.exec(`ALTER TABLE tenant_documents ADD COLUMN ${name} ${type}`);
  }
  db.exec('CREATE INDEX IF NOT EXISTS tenant_documents_source ON tenant_documents(organisation_id,source_id)');
  db.exec('CREATE INDEX IF NOT EXISTS tenant_documents_job ON tenant_documents(organisation_id,work_order_id)');
  // T-143: every enquiry has a short reference (ENQ-1001…) unique within its business. The customer sees the same
  // reference in every message, so both sides quote one number. Existing enquiries are numbered once, oldest first.
  db.exec('CREATE UNIQUE INDEX IF NOT EXISTS tenant_documents_reference ON tenant_documents(organisation_id,reference) WHERE reference IS NOT NULL');
  const nextReference = (org) => {
    const n = db.prepare("SELECT MAX(CAST(SUBSTR(reference,5) AS INTEGER)) n FROM tenant_documents WHERE organisation_id=? AND kind='enquiry' AND reference LIKE 'ENQ-%'").get(org)?.n;
    return `ENQ-${Math.max(1000, Number(n) || 1000) + 1}`;
  };
  db.transaction(() => {
    const missing = db.prepare("SELECT id,organisation_id FROM tenant_documents WHERE kind='enquiry' AND reference IS NULL ORDER BY created_at,id").all();
    for (const r of missing) db.prepare('UPDATE tenant_documents SET reference=? WHERE id=?').run(nextReference(r.organisation_id), r.id);
  })();

  const fail = (res, status, error) => res.status(status).json({ ok: false, error });
  const can = (feature, action) => (req, res, next) => (staffAccess.can(req, feature, action) ? next() : fail(res, 403, 'This business action is not authorised for your account.'));
  const doc = (org, id, kind) => db.prepare('SELECT * FROM tenant_documents WHERE id=? AND organisation_id=?' + (kind ? ' AND kind=?' : '')).get(...[id, org, kind].filter(Boolean));
  const job = (org, id) => (id ? db.prepare('SELECT * FROM work_orders WHERE id=? AND organisation_id=?').get(id, org) : null);
  const customer = (org, id) => (id ? db.prepare('SELECT id,name,email,phone,address FROM tenant_customers WHERE id=? AND organisation_id=?').get(id, org) : null);
  const termsDays = (org) => { try { return db.prepare('SELECT terms_days FROM payment_settings WHERE organisation_id=?').get(org)?.terms_days || 7; } catch { return 7; } };
  const total = (d) => d.amount_cents + (d.gst_cents || 0);
  const setStatus = (org, id, status) => db.prepare('UPDATE tenant_documents SET status=?,updated_at=? WHERE id=? AND organisation_id=?').run(status, iso(), id, org);

  /** Creates the job (work order) for a booking so it can be offered to workers. Used by both booking routes. */
  function createJobForBooking(org, userId, quote, bookingId, { start_at, address, estimated_hours, required_workers } = {}) {
    const cust = customer(org, quote.customer_id);
    const id = crypto.randomUUID(), now = iso();
    db.prepare(`INSERT INTO work_orders (id,organisation_id,title,address,start_at,estimated_hours,required_workers,required_level,required_skills,customer_id,price_cents,gst_applies,created_at,updated_at) VALUES (?,?,?,?,?,?,?,1,'[]',?,?,?,?,?)`)
      .run(id, org, quote.title, address || cust?.address || null, start_at, estimated_hours || null, required_workers || 1, cust?.id || null, total(quote), quote.gst_applies === 0 ? 0 : 1, now, now);
    db.prepare('UPDATE tenant_documents SET work_order_id=?,updated_at=? WHERE id=? AND organisation_id=?').run(id, now, bookingId, org);
    // The enquiry the quote came from is now booked work.
    if (quote.source_id) db.prepare(`UPDATE tenant_documents SET status='booked',updated_at=? WHERE id=? AND organisation_id=? AND kind='enquiry' AND status IN ('open','draft','quoted')`).run(now, quote.source_id, org);
    return id;
  }

  /** Brings an invoice's status in line with the job's real payments (paid, part paid). Payments themselves never change here. */
  function refreshInvoice(org, inv) {
    if (inv.kind !== 'invoice' || !inv.work_order_id || !['issued', 'part_paid', 'paid'].includes(inv.status)) return inv;
    const j = job(org, inv.work_order_id); if (!j) return inv;
    // Phase 08: issued adjustment notes reduce what this invoice asks for.
    let credited = 0; try { credited = db.prepare("SELECT COALESCE(SUM(amount_cents+gst_cents),0) n FROM tenant_documents WHERE organisation_id=? AND kind='credit_note' AND parent_id=? AND status='issued'").get(org, inv.id).n; } catch { /* no credit notes yet */ }
    const due = total(inv) - credited, paid = j.paid_cents || 0;
    const status = paid >= due && due > 0 ? 'paid' : paid > 0 ? 'part_paid' : 'issued';
    if (status !== inv.status) {
      db.prepare('UPDATE tenant_documents SET status=?,paid_at=?,updated_at=? WHERE id=? AND organisation_id=?').run(status, status === 'paid' ? (j.paid_at || iso()) : null, iso(), inv.id, org);
      return { ...inv, status, paid_at: status === 'paid' ? (j.paid_at || iso()) : null };
    }
    return inv;
  }

  /** The enquiry reference a quote, booking or invoice belongs to, so every record in a chain shows the same number. */
  function enquiryReference(org, d) {
    let x = d, hops = 0;
    while (x && x.kind !== 'enquiry' && x.source_id && hops++ < 6) x = doc(org, x.source_id);
    return x?.kind === 'enquiry' ? x.reference || null : null;
  }
  // T-144: the latest customer link sent for a record and the customer's review, when those tables exist.
  const linkState = (org, d) => { try { const l = db.prepare("SELECT kind,channels,sent_at,expires_at,used_at,outcome FROM customer_links WHERE organisation_id=? AND document_id=? ORDER BY sent_at DESC LIMIT 1").get(org, d.id); return l || null; } catch { return null; } };
  const reviewFor = (org, jobId) => { try { return db.prepare('SELECT rating,comment,created_at FROM tenant_customer_reviews WHERE organisation_id=? AND work_order_id=? ORDER BY created_at DESC LIMIT 1').get(org, jobId) || null; } catch { return null; } };
  function view(org, d) {
    const j = job(org, d.work_order_id);
    const offers = j ? db.prepare(`SELECT status,COUNT(*) n FROM job_offers WHERE work_order_id=? AND organisation_id=? GROUP BY status`).all(j.id, org) : [];
    return {
      id: d.id, kind: d.kind, reference: d.reference || enquiryReference(org, d), title: d.title, body: d.body, status: d.status, revision: d.revision, channel: d.channel || null,
      customer: customer(org, d.customer_id), source_id: d.source_id || null, work_order_id: d.work_order_id || null,
      amount_cents: d.amount_cents, gst_applies: d.gst_applies !== 0, gst_cents: d.gst_cents || 0, total_cents: total(d),
      start_at: d.start_at, issued_at: d.issued_at || null, due_at: d.due_at || null, paid_at: d.paid_at || null,
      acceptance_evidence: d.acceptance_evidence || null, estimated_hours: d.estimated_hours ?? null, created_at: d.created_at, updated_at: d.updated_at,
      can_reschedule: d.kind==='booking' && reschedulable(org,d,j),
      operating_site: d.operating_site_json ? JSON.parse(d.operating_site_json) : null,
      links: linkState(org, d), review: d.work_order_id && d.kind === 'booking' ? reviewFor(org, d.work_order_id) : null,
      job: j ? { id: j.id, title: j.title, status: j.status, start_at: j.start_at, address: j.address, completed_at: j.completed_at, price_cents: j.price_cents, paid_cents: j.paid_cents, owing_cents: Math.max(0, j.price_cents + (j.late_fee_cents || 0) - j.paid_cents), invoice_issued_at: j.invoice_issued_at, due_at: j.due_at, offers: Object.fromEntries(offers.map((o) => [o.status, o.n])) } : null
    };
  }

  // AUD-17C.2: independent commercial and operational authority.
  const pipelineReadView = (org, d, ownerReview) => {
    const record = view(org,d);
    if (ownerReview) return record;

    // Invoice routes independently require finance.read.
    // Retain only the financial fields needed by existing
    // invoice and payment workflows.
    const financialJob = d.kind==='invoice' && record.job
      ? {
          id:record.job.id,
          price_cents:record.job.price_cents,
          paid_cents:record.job.paid_cents,
          owing_cents:record.job.owing_cents,
          invoice_issued_at:record.job.invoice_issued_at,
          due_at:record.job.due_at
        }
      : null;

    return {
      ...record,
      job: financialJob,
      work_order_id: financialJob?.id ?? null,
      operating_site: null,
      review: null,
      can_reschedule: false,
      source_id: d.kind==='invoice' ? null : record.source_id,
      issued_at: d.kind==='invoice' ? record.issued_at : null,
      due_at: d.kind==='invoice' ? record.due_at : null,
      paid_at: d.kind==='invoice' ? record.paid_at : null,
      operational_history_available: false
    };
  };

  // ---------- read ----------
  app.get('/api/saas/pipeline/:kind(enquiry|quote|booking|invoice)', requireSaasUser, (req, res, next) => can({ enquiry: 'customers', quote: 'customers', booking: 'jobs', invoice: 'finance' }[req.params.kind], 'read')(req, res, next), (req, res) => {
    const org = req.saas.organisation_id;
    const read = ownerReview => db.prepare('SELECT * FROM tenant_documents WHERE organisation_id=? AND kind=? ORDER BY created_at DESC LIMIT 200')
      .all(org,req.params.kind)
      .map(r => pipelineReadView(org,refreshInvoice(org,r),ownerReview));
    const records = req.params.kind === 'booking'
      ? operationalAuthority
        ? operationalAuthority.bookingList(req,()=>read(true))
        : []
      : operationalAuthority
        ? operationalAuthority.withCurrentOwner(req,read)
        : read(false);
    res.json({ ok: true, records });
  });

  // The whole chain a record belongs to, from enquiry to payments, in order. Also the record's activity history.
  app.get('/api/saas/pipeline/trail/:id', requireSaasUser, can('customers', 'read'), (req, res) => {
    const org = req.saas.organisation_id;
    const read = ownerReview => {
      const financeRead = ownerReview ||
        staffAccess.can(req,'finance','read');
      const permitted = x => !!x && (
        ['enquiry','quote'].includes(x.kind) ||
        (x.kind==='booking' && ownerReview) ||
        (x.kind==='invoice' && financeRead)
      );

      let d = doc(org, req.params.id);
      if (!permitted(d)) return null;

      const ancestors = new Set([d.id]);
      while (d.source_id) {
        const up = doc(org,d.source_id);
        if (!permitted(up) || ancestors.has(up.id)) break;
        ancestors.add(up.id);
        d=up;
      }

      const chain = [], visited = new Set();
      const walk = x => {
        if (!permitted(x) || visited.has(x.id)) return;
        visited.add(x.id);
        chain.push(pipelineReadView(
          org,refreshInvoice(org,x),ownerReview));
        for (const c of db.prepare(
          'SELECT * FROM tenant_documents WHERE organisation_id=? AND source_id=? ORDER BY created_at'
        ).all(org,x.id)) walk(c);
      };
      walk(d);
      if (!chain.length) return null;
      const ids = chain.map((c) => c.id), jobs = [...new Set(chain.map((c) => c.work_order_id).filter(Boolean))];
      const payments = ownerReview && financeRead && jobs.length ? db.prepare(`SELECT id,work_order_id,provider,method,status,amount_cents,receipt_no,paid_at,created_at FROM job_payments WHERE organisation_id=? AND work_order_id IN (${jobs.map(() => '?').join(',')}) ORDER BY created_at`).all(org, ...jobs) : [];
      const events = ownerReview
        ? db.prepare(`SELECT action,entity_type,entity_id,user_name,created_at FROM audit_logs WHERE organisation_id=? AND entity_id IN (${[...ids, ...jobs].map(() => '?').join(',')}) ORDER BY created_at LIMIT 200`).all(org, ...ids, ...jobs)
        : [];
      return {
        ok:true,chain,payments,events,
        availability:{
          full_history:ownerReview,
          payments:ownerReview && financeRead,
          activity:ownerReview
        }
      };
    };
    const response = operationalAuthority ? operationalAuthority.withCurrentOwner(req,read) : read(false);
    return response ? res.json(response) : fail(res,404,'Record not found.');
  });

  // Where every piece of work stands: one row per stage with counts and the oldest items.
  app.get('/api/saas/pipeline/overview', requireSaasUser, can('customers', 'read'), (req, res) => {
    const org = req.saas.organisation_id;
    const read = ownerReview => {
      const financeRead = ownerReview ||
        staffAccess.can(req,'finance','read');
      const all = db.prepare('SELECT * FROM tenant_documents WHERE organisation_id=? AND kind IN (\'enquiry\',\'quote\',\'booking\',\'invoice\') ORDER BY created_at').all(org)
        .filter(r => r.kind!=='invoice' || financeRead)
        .filter(r => r.kind!=='booking' || ownerReview)
        .map(r => refreshInvoice(org,r));
      const pick = (f) => all.filter(f).map((r) => ({ id: r.id, kind: r.kind, title: r.title, status: r.status, total_cents: total(r) }));
      const bookingJobs = all.filter((r) => ownerReview && r.kind === 'booking' && r.work_order_id).map((r) => ({ r, j: job(org, r.work_order_id) })).filter((x) => x.j);
      const invoicedJobs = new Set(all.filter((r) => r.kind === 'invoice' && r.status !== 'cancelled').map((r) => r.work_order_id));
      const stages = [
        ['enquiries', 'New enquiries', pick((r) => r.kind === 'enquiry' && ['open', 'draft'].includes(r.status))],
        ['quotes', 'Quotes waiting', pick((r) => r.kind === 'quote' && ['draft', 'approved'].includes(r.status))],
        ['bookings', 'Booked, awaiting workers', bookingJobs.filter((x) => ['awaiting_allocation', 'offered'].includes(x.j.status) && !x.j.completed_at).map((x) => ({ id: x.r.id, kind: 'booking', title: x.r.title, status: x.j.status, total_cents: total(x.r) }))],
        ['allocated', 'Allocated, in progress', bookingJobs.filter((x) => x.j.status === 'allocated' && !x.j.completed_at).map((x) => ({ id: x.r.id, kind: 'booking', title: x.r.title, status: 'allocated', total_cents: total(x.r) }))],
        ['to_invoice', 'Completed, not invoiced', bookingJobs.filter((x) => x.j.completed_at && !invoicedJobs.has(x.j.id)).map((x) => ({ id: x.r.id, kind: 'booking', title: x.r.title, status: 'completed', total_cents: total(x.r) }))],
        ['unpaid', 'Invoices waiting for payment', pick((r) => r.kind === 'invoice' && ['draft', 'approved', 'issued', 'part_paid'].includes(r.status))],
        ['paid', 'Paid', pick((r) => r.kind === 'invoice' && r.status === 'paid')]
      ].map(([key, label, items]) => ({ key, label, count: items.length, total_cents: items.reduce((s, i) => s + i.total_cents, 0), items: items.slice(0, 5) }));
      const restricted = new Set();
      if (!ownerReview) {
        restricted.add('bookings');
        restricted.add('allocated');
        restricted.add('to_invoice');
      }
      if (!financeRead) {
        restricted.add('to_invoice');
        restricted.add('unpaid');
        restricted.add('paid');
      }

      return {
        ok:true,
        stages:stages.map(st => restricted.has(st.key)
          ? {...st,available:false,count:null,total_cents:null,items:[]}
          : {...st,available:true})
      };
    };
    res.json(operationalAuthority ? operationalAuthority.withCurrentOwner(req,read) : read(false));
  });

  // ---------- 1. enquiry (with a new or existing customer) ----------
  const enquirySchema = z.object({
    title: z.string().trim().min(2).max(240), details: z.string().trim().max(20000).default(''),
    channel: z.enum(['phone', 'email', 'website', 'walk_in', 'sms', 'social', 'receptionist', 'referral', 'other']).default('other'),
    customer_id: z.string().uuid().optional(),
    // T-071: where the enquiry came from, when the person entering it knows.
    source_code: z.string().trim().max(24).optional(), campaign: z.string().trim().max(120).optional(), area: z.string().trim().max(80).optional(),
    customer: z.object({ name: z.string().trim().min(2).max(160), email: z.string().trim().email().max(254).optional().or(z.literal('')), phone: z.string().trim().max(40).optional(), address: z.string().trim().max(300).optional() }).optional()
  }).strict().refine((d) => d.customer_id || d.customer, { message: 'Choose a customer or add a new one.' });
  // Shared by the enquiry form, website contact forms and inbound messages (Phase 07). The caller checks the customer belongs here.
  function createEnquiry(org, actorId, d, afterCommit = fn => fn()) {
    const now = iso(), id = crypto.randomUUID();
    let customerId = d.customer_id || null, reference = null;
    db.transaction(() => {
      if (!customerId) {
        customerId = crypto.randomUUID();
        db.prepare(`INSERT INTO tenant_customers (id,organisation_id,name,email,phone,address,status,source,created_by_user_id,created_at,updated_at) VALUES (?,?,?,?,?,?,'lead','enquiry',?,?,?)`)
          .run(customerId, org, d.customer.name, d.customer.email || null, d.customer.phone || null, d.customer.address || null, /^[0-9a-f-]{36}$/.test(String(actorId)) ? actorId : null, now, now);
      }
      reference = nextReference(org);
      db.prepare(`INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,body,status,channel,reference,created_by,created_at,updated_at) VALUES (?,?,'enquiry',?,?,?,'open',?,?,?,?,?)`)
        .run(id, org, customerId, d.title, d.details || '', d.channel || 'other', reference, actorId, now, now);
    })();
    // T-071: record the source when one is known. Attribution never blocks the enquiry itself.
    if (d.source_code || d.campaign || d.area) { try { leadSources.current?.attribute(org, id, { source_code: d.source_code, campaign: d.campaign, area: d.area, set_by: /^[0-9a-f-]{36}$/.test(String(actorId)) ? actorId : null }); } catch (e) { console.warn('[lead-sources] attribution skipped:', e.message); } }
    afterCommit(() => events.emit(org, 'enquiry.created', { enquiry_id: id }, { key: id }));
    return { id, customer_id: customerId, reference };
  }
  app.post('/api/saas/pipeline/enquiries', requireSaasUser, can('customers', 'create'), (req, res) => {
    const p = enquirySchema.safeParse(req.body);
    if (!p.success) return fail(res, 400, p.error.issues[0]?.message === 'Choose a customer or add a new one.' ? p.error.issues[0].message : 'Add a short title and the customer.');
    const org = req.saas.organisation_id, d = p.data;
    if (d.customer_id && !customer(org, d.customer_id)) return fail(res, 400, 'That customer does not belong to this workspace.');
    const { id, customer_id: customerId, reference } = createEnquiry(org, req.saas.user_id, d);
    saasAudit(req, 'enquiry.created', 'enquiry', id, { channel: d.channel, new_customer: !d.customer_id });
    res.status(201).json({ ok: true, id, customer_id: customerId, reference });
  });
  app.post('/api/saas/pipeline/enquiries/:id/close', requireSaasUser, can('customers', 'edit'), (req, res) => {
    const org = req.saas.organisation_id, e = doc(org, req.params.id, 'enquiry');
    if (!e) return fail(res, 404, 'Enquiry not found.');
    if (!['open', 'draft', 'quoted'].includes(e.status)) return fail(res, 409, 'This enquiry is already closed or booked.');
    setStatus(org, e.id, 'lost');
    saasAudit(req, 'enquiry.closed', 'enquiry', e.id, {});
    res.json({ ok: true });
  });

  // ---------- 2. quote from an enquiry ----------
  const quoteCommand = createLegacyCommandRunner(db);
  const quoteSchema = z.object({ amount: z.number().positive().max(10000000), gst_applies: z.boolean().default(true), details: z.string().trim().max(20000).optional(), title: z.string().trim().min(2).max(240).optional() }).strict();
  /** Quote draft from an enquiry. Shared by the Quotes screen and the automation engine. */
  function createQuoteFromEnquiry(org, actorId, enquiryId, { amount, gst_applies = true, details, title } = {}) {
    const e = doc(org, enquiryId, 'enquiry');
    if (!e) return { ok: false, status: 404, error: 'Enquiry not found.' };
    if (!['open', 'quoted', 'draft'].includes(e.status)) return { ok: false, status: 409, error: 'This enquiry is closed.' };
    const id = crypto.randomUUID(), now = iso(), ex = Math.round(amount * 100), gst = gstFor(ex, gst_applies);
    db.transaction(() => {
      db.prepare(`INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,body,amount_cents,gst_applies,gst_cents,source_id,status,created_by,created_at,updated_at) VALUES (?,?,'quote',?,?,?,?,?,?,?,'draft',?,?,?)`)
        .run(id, org, e.customer_id, title || e.title, details ?? e.body, ex, gst_applies ? 1 : 0, gst, e.id, actorId, now, now);
      // The formal quotation and enquiry transition belong to the same draft command.
      const formal = quoteHooks.formalise?.(org, id);
      if (formal && !formal.ok) throw new Error('Could not prepare the quotation draft');
      setStatus(org, e.id, 'quoted');
    })();
    return { ok: true, id, enquiry_id: e.id, amount_cents: ex, gst_cents: gst, total_cents: ex + gst };
  }
  app.post('/api/saas/pipeline/enquiries/:id/quote', requireSaasUser, can('customers', 'create'), (req, res) => {
    const p = quoteSchema.safeParse(req.body);
    if (!p.success) return fail(res, 400, 'Enter the quote amount in dollars, excluding GST.');
    const key = req.get('Idempotency-Key');
    if (!validLegacyCommandKey(key)) return fail(res, 400, 'The command key must be a version 4 UUID.');
    const org = req.saas.organisation_id, actor = req.saas.user_id;
    let created = false;
    const r = quoteCommand({ org, actor, operation: 'enquiry_quote', key, inputs: [req.params.id, p.data] }, () => {
      const result = createQuoteFromEnquiry(org, actor, req.params.id, p.data);
      created = result.ok;
      return result;
    });
    if (!r.ok) return fail(res, r.status, r.error);
    if (created) saasAudit(req, 'quote.created_from_enquiry', 'quote', r.id,
      { enquiry: r.enquiry_id, amount_cents: r.amount_cents, gst_cents: r.gst_cents });
    res.status(201).json({ ok: true, id: r.id, amount_cents: r.amount_cents, gst_cents: r.gst_cents, total_cents: r.total_cents });
  });

  // ---------- 3. booking from an accepted quote → job ready for allocation ----------
  const explicitStart = z.iso.datetime({ offset: true });
  const revision = z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1);
  const bookSchema = z.object({ start_at: explicitStart, revision, address: z.string().trim().max(300).optional(), estimated_hours: z.number().positive().max(1000).optional(), required_workers: z.number().int().min(1).max(50).optional(), operating_site: siteChoice.optional() }).strict();
  const isOwner = req => Boolean(db.prepare(`SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.organisation_id=? AND m.user_id=? AND m.role='owner' AND m.status='active' AND u.status='active'`)
    .get(req.saas.organisation_id,req.saas.user_id));
  const runOwnerScheduling = (req, command, apply) => db.transaction(() =>
    isOwner(req) ? quoteCommand(command,apply) : {ok:false,status:403,error:'Only the owner can change this booking schedule.'}
  ).immediate();
  const schedulingError = (status,error) => ({ok:false,status,error});
  const history = () => createWorkspaceRevisionHistory(db);

  const bookingSite = (org, choice) => resolveOperationalBookingSite(db, org, choice);

  app.get('/api/saas/pipeline/booking-sites', requireSaasUser, can('jobs','create'), (req,res) => {
    if (!isOwner(req)) return fail(res,403,'Only the owner can select an operating site.');
    const org=req.saas.organisation_id;
    const sites=db.transaction(() => {
      const head=history().latest.get(org);
      if (!head) return [];
      return JSON.parse(head.configuration_json).activities.flatMap(activity =>
        (activity.operating_context?.declaration.locations || []).flatMap((_,locationOrdinal) => {
          const selection={revision:head.revision,activityId:activity.key,packId:activity.pack_key,locationOrdinal};
          try {
            const site=bookingSite(org,selection);
            return [{selection,label:site.location_label,mode:site.mode,activity:activity.label}];
          } catch (error) {
            if (!(error instanceof C02BusinessConflict)) throw error;
            return [];
          }
        }));
    })();
    res.json({sites});
  });

  /** Accepted quote → booking + job ready for allocation. Shared by the Bookings screen and the customer's quote link. */
  function bookQuote(org, actorId, q, opts, { emit = true } = {}) {
    const id = crypto.randomUUID(), now = iso(), start = new Date(opts.start_at).toISOString();
    let jobId;
    db.transaction(() => {
      if (db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_orders'").get() &&
          db.prepare(`SELECT 1 FROM c02_orders o WHERE o.organisation_id=? AND o.quote_id=?
            AND o.confirmed_at IS NOT NULL AND NOT EXISTS(SELECT 1 FROM c02_lines l
              WHERE l.organisation_id=o.organisation_id AND l.order_id=o.id AND l.kind='service')`).get(org,q.id)) {
        throw Object.assign(new Error('Product fulfilment does not require a service booking.'), { status:409 });
      }
      const site = opts.operating_site ? bookingSite(org,opts.operating_site) : null;
      if (site && db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c02_orders'").get() &&
          db.prepare(`SELECT 1 FROM c02_orders o WHERE o.organisation_id=? AND o.quote_id=? AND (
            NOT EXISTS (SELECT 1 FROM c02_lines l WHERE l.organisation_id=o.organisation_id AND l.order_id=o.id AND l.kind='service')
            OR EXISTS (SELECT 1 FROM c02_lines l WHERE l.organisation_id=o.organisation_id AND l.order_id=o.id AND l.kind='service'
              AND (l.approved_revision IS NOT ? OR l.activity_id IS NOT ? OR l.pack_id IS NOT ? OR l.location_ordinal IS NOT ?)))`)
            .get(org,q.id,site.approved_revision,site.activity_id,site.pack_id,site.location_ordinal)) {
        throw Object.assign(new Error('The site must match all service lines on the commercial order.'), {status:409});
      }
      const moved = db.prepare(`UPDATE tenant_documents SET status='booked',updated_at=? WHERE id=? AND organisation_id=? AND status='accepted'`).run(now, q.id, org).changes;
      if (moved !== 1) throw Object.assign(new Error('This quote is no longer waiting to be booked.'), { status: 409 });
      db.prepare(`INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,body,amount_cents,gst_applies,gst_cents,start_at,source_id,status,created_by,created_at,updated_at) VALUES (?,?,'booking',?,?,?,?,?,?,?,?,'booked',?,?,?)`)
        .run(id, org, q.customer_id, q.title, q.body, q.amount_cents, q.gst_applies, q.gst_cents, start, q.id, actorId, now, now);
      jobId = createJobForBooking(org, actorId, q, id, { ...opts, start_at: start });
      if (site) db.prepare('UPDATE tenant_documents SET operating_site_json=? WHERE organisation_id=? AND id=?').run(JSON.stringify(site),org,id);
    }).immediate();
    if (emit) events.emit(org, 'job.booked', { booking_id: id, work_order_id: jobId }, { key: id });
    return { id, work_order_id: jobId };
  }
  app.post('/api/saas/pipeline/quotes/:id/book', requireSaasUser, can('jobs', 'create'), (req, res) => {
    const p = bookSchema.safeParse(req.body);
    if (!p.success) return fail(res, 400, 'Choose the booking date and time.');
    const key = req.get('Idempotency-Key');
    if (!validLegacyCommandKey(key)) return fail(res, 400, 'The command key must be a version 4 UUID.');
    const org = req.saas.organisation_id, actor = req.saas.user_id;
    if (p.data.operating_site && !key) return fail(res,400,'Selecting an operating site requires a command key.');
    let created = false;
    let r;
    try {
      const run = p.data.operating_site ? (command,apply) => runOwnerScheduling(req,command,apply) : quoteCommand;
      r = run({ org, actor, operation: 'quote_booking', key, inputs: [req.params.id, p.data] }, () => {
        const q = doc(org, req.params.id, 'quote');
        if (!q) return { ok: false, status: 404, error: 'Quote not found.' };
        if (q.status !== 'accepted' || q.revision !== p.data.revision) {
          return { ok: false, status: 409, error: 'Only an accepted quote can be booked. Record the customer acceptance first.' };
        }
        const result = bookQuote(org, actor, q, p.data, { emit: false });
        created = true;
        return { ok: true, ...result };
      });
    } catch (error) {
      if (error instanceof C02BusinessConflict) return fail(res,409,'That operating site is unavailable. Refresh and choose a current approved ordinary site.');
      if (error.status) return fail(res, error.status, error.message);
      throw error;
    }
    if (!r.ok) return fail(res, r.status, r.error);
    if (created) {
      events.emit(org, 'job.booked', { booking_id: r.id, work_order_id: r.work_order_id }, { key: r.id });
      saasAudit(req, 'quote.booking_created', 'booking', r.id, { quote: req.params.id, work_order: r.work_order_id });
    }
    res.status(201).json(r);
  });

  const rescheduleSchema=z.object({revision,start_at:explicitStart}).strict();
  function reschedulable(org,d,j) {
    return Boolean(j && d.status==='booked' && j.status==='awaiting_allocation' &&
      !j.completed_at && Date.parse(j.start_at)>Date.now() &&
      !db.prepare('SELECT 1 FROM job_offers WHERE organisation_id=? AND work_order_id=? LIMIT 1').get(org,j.id));
  }

  app.post('/api/saas/pipeline/bookings/:id/reschedule',requireSaasUser,can('jobs','edit'),(req,res) => {
    const key=req.get('Idempotency-Key'), parsed=rescheduleSchema.safeParse(req.body);
    if (!key || !validLegacyCommandKey(key) || !parsed.success) {
      return fail(res,400,'Supply the booking revision, an explicit time offset and a command key.');
    }
    const {organisation_id:org,user_id:actor}=req.saas;
    const result=runOwnerScheduling(req,{org,actor,operation:'booking_reschedule',key,inputs:[req.params.id,parsed.data]},()=>{
      const booking=doc(org,req.params.id,'booking');
      if (!booking) return schedulingError(404,'Booking not found.');
      const j=job(org,booking.work_order_id);
      if (booking.revision!==parsed.data.revision || !reschedulable(org,booking,j)) {
        return schedulingError(409,'Refresh this booking. Only future bookings with no worker offers can be rescheduled here.');
      }
      const start=new Date(parsed.data.start_at).toISOString(), now=iso();
      if (start<=now) return schedulingError(409,'Choose a future start time.');
      db.prepare('UPDATE work_orders SET start_at=?,updated_at=? WHERE organisation_id=? AND id=?').run(start,now,org,j.id);
      db.prepare('UPDATE tenant_documents SET start_at=?,revision=revision+1,updated_at=? WHERE organisation_id=? AND id=?').run(start,now,org,booking.id);
      saasAudit(req,'booking.rescheduled','booking',booking.id,{previous_start:j.start_at,start_at:start,revision:booking.revision+1});
      return {ok:true,id:booking.id,work_order_id:j.id,start_at:start,revision:booking.revision+1};
    });
    if (!result.ok) return fail(res,result.status,result.error);
    res.json(result);
  });

  // ---------- 5. completion ----------
  app.post('/api/saas/pipeline/jobs/:id/complete', requireSaasUser, can('jobs', 'edit'), (req, res) => {
    const {organisation_id:org,user_id:actor}=req.saas;
    const key=req.get('Idempotency-Key');
    if (!validLegacyCommandKey(key)) return fail(res,400,'The command key must be a version 4 UUID.');
    let completed=false;
    const result=quoteCommand({org,actor,operation:'pipeline_job_complete',key,inputs:[req.params.id]},()=>{
      const j=job(org,req.params.id);
      if (!j) return schedulingError(404,'Job not found.');
      if (resolveC02BillingAnchor(db,org,j.id)?.kind==='product_fulfilment') {
        return schedulingError(409,'This work order can only be completed through product fulfilment.');
      }
      if (j.completed_at) return schedulingError(409,'This job is already marked complete.');
      if (j.status==='cancelled') return schedulingError(409,'A cancelled job cannot be completed.');
      const now=iso();
      db.prepare('UPDATE work_orders SET completed_at=?,updated_at=? WHERE id=? AND organisation_id=?').run(now,now,j.id,org);
      db.prepare(`UPDATE tenant_documents SET status='completed',updated_at=? WHERE organisation_id=? AND kind='booking' AND work_order_id=?`).run(now,org,j.id);
      syncJobFinance?.(org,j.id,actor);
      saasAudit(req,'work_order.completed','work_order',j.id,{});
      completed=true;
      return {ok:true,completed_at:now};
    });
    if (!result.ok) return fail(res,result.status,result.error);
    if (completed) events.emit(org,'job.completed',{work_order_id:req.params.id},{key:req.params.id});
    res.json(result);
  });

  // ---------- 6. invoice from a completed job ----------
  /** Invoice draft from a completed job. Shared by the Bookings screen and the automation engine. */
  function createInvoiceFromJob(org, actorId, jobId) {
    const j = job(org, jobId);
    if (!j) return { ok: false, status: 404, error: 'Job not found.' };
    if (requiresC02JobBilling(db, org, j.id)) return { ok: false, status: 409, error: 'This order requires consolidated billing.' };
    if (!j.completed_at) return { ok: false, status: 409, error: 'Mark the job complete before invoicing it.' };
    if (db.prepare(`SELECT 1 FROM tenant_documents WHERE organisation_id=? AND kind='invoice' AND work_order_id=? AND status<>'cancelled'`).get(org, j.id)) return { ok: false, status: 409, error: 'This job already has an invoice.' };
    const booking = db.prepare(`SELECT * FROM tenant_documents WHERE organisation_id=? AND kind='booking' AND work_order_id=?`).get(org, j.id);
    const gstApplies = booking ? booking.gst_applies !== 0 : j.gst_applies !== 0;
    // Amount from the booking (agreed quote); a job created directly falls back to its price, which includes GST.
    const ex = booking ? booking.amount_cents : gstApplies ? Math.round(j.price_cents / (1 + GST_RATE)) : j.price_cents;
    if (ex <= 0) return { ok: false, status: 409, error: 'Set the job price in Money before invoicing it.' };
    const gst = booking ? booking.gst_cents : j.price_cents - ex;
    const id = crypto.randomUUID(), now = iso();
    db.prepare(`INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,body,amount_cents,gst_applies,gst_cents,source_id,work_order_id,status,created_by,created_at,updated_at) VALUES (?,?,'invoice',?,?,?,?,?,?,?,?,'draft',?,?,?)`)
      .run(id, org, booking?.customer_id || j.customer_id, j.title, booking?.body || '', ex, gstApplies ? 1 : 0, gst, booking?.id || null, j.id, actorId, now, now);
    if (booking) setStatus(org, booking.id, 'invoiced');
    return { ok: true, id, work_order_id: j.id, amount_cents: ex, gst_cents: gst, total_cents: ex + gst };
  }
  app.post('/api/saas/pipeline/jobs/:id/invoice', requireSaasUser, can('finance', 'create'), (req, res) => {
    const r = createInvoiceFromJob(req.saas.organisation_id, req.saas.user_id, req.params.id);
    if (!r.ok) return fail(res, r.status, r.error);
    saasAudit(req, 'invoice.created_from_job', 'invoice', r.id, { work_order: r.work_order_id, amount_cents: r.amount_cents, gst_cents: r.gst_cents });
    res.status(201).json({ ok: true, id: r.id, amount_cents: r.amount_cents, gst_cents: r.gst_cents, total_cents: r.total_cents });
  });

  // An approved invoice is issued: it gets its due date and the job's invoice dates, so payments and reminders apply.
  app.post('/api/saas/pipeline/invoices/:id/issue', requireSaasUser, can('finance', 'edit'), (req, res) => {
    const org = req.saas.organisation_id, inv = doc(org, req.params.id, 'invoice');
    if (!inv) return fail(res, 404, 'Invoice not found.');
    if (isC02ManagedDocument(db, org, inv)) return fail(res, 409, 'This order requires consolidated billing.');
    if (inv.status !== 'approved') return fail(res, 409, 'Approve the invoice before issuing it.');
    const j = job(org, inv.work_order_id);
    if (!j) return fail(res, 409, 'This invoice is not linked to a job, so payments cannot be tracked. Create invoices from a completed job.');
    const now = iso(), due = new Date(Date.now() + termsDays(org) * DAY).toISOString(), totalCents = total(inv);
    if (j.paid_cents > totalCents) return fail(res, 409, 'More has already been paid on this job than the invoice total. Check the amounts in Money.');
    db.transaction(() => {
      db.prepare(`UPDATE tenant_documents SET status='issued',issued_at=?,due_at=?,updated_at=? WHERE id=? AND organisation_id=? AND status='approved'`).run(now, due, now, inv.id, org);
      db.prepare('UPDATE work_orders SET price_cents=?,gst_applies=?,invoice_issued_at=COALESCE(invoice_issued_at,?),due_at=COALESCE(due_at,?),updated_at=? WHERE id=? AND organisation_id=?').run(totalCents, inv.gst_applies === 0 ? 0 : 1, now, due, now, j.id, org);
    })();
    syncJobFinance?.(org, j.id, req.saas.user_id);
    saasAudit(req, 'invoice.issued', 'invoice', inv.id, { work_order: j.id, total_cents: totalCents });
    events.emit(org, 'invoice.issued', { invoice_id: inv.id, work_order_id: j.id }, { key: inv.id });
    res.json({ ok: true, issued_at: now, due_at: due, total_cents: totalCents });
  });

  // R-11 (T-131): a booking straight from an enquiry (AI receptionist, after approval or in auto mode). Price is 0 until
  // a quote or invoice sets it. The enquiry must still be open; the caller's customer becomes 'current'.
  function createBookingFromEnquiry(org, actor, enquiryId, { start_at, end_at, address = null, notes = '' }) {
    const enq = db.prepare("SELECT * FROM tenant_documents WHERE id=? AND organisation_id=? AND kind='enquiry'").get(enquiryId, org);
    if (!enq || !['open', 'draft', 'quoted'].includes(enq.status)) throw Object.assign(new Error('This enquiry is no longer open for booking.'), { code: 'CONFLICT' });
    const start = new Date(start_at), end = new Date(end_at);
    if (!Number.isFinite(start.getTime()) || !Number.isFinite(end.getTime()) || end <= start) throw Object.assign(new Error('Choose a valid time.'), { code: 'VALIDATION' });
    const bookingId = crypto.randomUUID(), now = iso();
    let jobId;
    db.transaction(() => {
      db.prepare(`INSERT INTO tenant_documents (id,organisation_id,kind,customer_id,title,body,amount_cents,gst_applies,gst_cents,start_at,source_id,status,channel,created_by,created_at,updated_at) VALUES (?,?,'booking',?,?,?,0,1,0,?,?,'booked','receptionist',?,?,?)`)
        .run(bookingId, org, enq.customer_id, enq.title, String(notes || '').slice(0, 4000), start.toISOString(), enq.id, actor, now, now);
      jobId = createJobForBooking(org, actor, { title: enq.title, customer_id: enq.customer_id, amount_cents: 0, gst_cents: 0, gst_applies: 1, source_id: enq.id }, bookingId, { start_at: start.toISOString(), address, estimated_hours: Math.round(((end - start) / 3600000) * 100) / 100 });
      if (enq.customer_id) db.prepare("UPDATE tenant_customers SET status='current',updated_at=? WHERE id=? AND organisation_id=? AND status IN ('lead','past')").run(now, enq.customer_id, org);
    })();
    events.emit(org, 'job.booked', { booking_id: bookingId, work_order_id: jobId, via: 'receptionist' }, { key: bookingId });
    return { booking_id: bookingId, work_order_id: jobId };
  }
  return { createBookingFromEnquiry, createJobForBooking, bookQuote, refreshInvoice, gstFor, createQuoteFromEnquiry, createInvoiceFromJob, createEnquiry, enquiryReference: (org, id) => { const d = doc(org, id); return d ? enquiryReference(org, d) : null; } };
}
