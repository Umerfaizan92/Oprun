import { createPlatformPaymentIntake } from './platform-payment-intake.js';
import { applicationIsolation, isolationBlocked } from './application-isolation.js';
// How subscribers pay Oprun. The invoice email carries a private "Pay this invoice" link. That page offers every payment
// method the operator has switched on, in the operator's priority order. If one provider is down or refuses to start a
// payment, the next one is tried automatically, and bank transfer is always shown as the last resort.
// Provider keys are typed once by the operator in the operator app and stored encrypted. They are never shown again.
// An invoice is only marked paid by a signed provider message, a server-side capture, or the operator.
import crypto from 'node:crypto';
import { publicFetch } from "./public-http.js";
import { boundedPublicHost } from "./public-network.js";
import { fileURLToPath } from 'node:url';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { createPlatformPaymentReview } from './platform-payment-review.js';
import { verifyStripeSignature } from './payments.js';
import { classifyWorkspace } from './workspace-class.js';

const iso = () => new Date().toISOString();
const money = (c) => '$' + (c / 100).toLocaleString('en-AU', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const safeEqual = (a, b) => { const x = Buffer.from(String(a)), y = Buffer.from(String(b)); return x.length === y.length && crypto.timingSafeEqual(x, y); };
export const PROVIDERS = {
  stripe: { label: 'Card, Apple Pay, Google Pay, direct debit (Stripe)', kind: 'online', fields: ['secret_key', 'webhook_secret'], secret: ['secret_key', 'webhook_secret'] },
  paypal: { label: 'PayPal', kind: 'online', fields: ['client_id', 'client_secret', 'live'], secret: ['client_secret'] },
  square: { label: 'Card (Square)', kind: 'online', fields: ['access_token', 'location_id', 'signature_key', 'live'], secret: ['access_token', 'signature_key'] },
  zeller: { label: 'Card (Zeller payment link)', kind: 'link', fields: ['payment_link_url'], secret: [] },
  bank: { label: 'Bank transfer or PayID', kind: 'manual', fields: ['account_name', 'bsb', 'account_number', 'payid'], secret: [] }
};
const DEFAULT_ORDER = ['stripe', 'zeller', 'paypal', 'square', 'bank'];

export function createPlatformPay({ db, env, runtime, settle, policy = null, fetchImpl = globalThis.fetch }) {
  try { db.exec(`ALTER TABLE platform_invoices ADD COLUMN pay_token TEXT`); } catch { /* already there */ }
  db.exec(`CREATE UNIQUE INDEX IF NOT EXISTS uq_platform_invoice_pay_token ON platform_invoices(pay_token) WHERE pay_token IS NOT NULL;
    CREATE TABLE IF NOT EXISTS platform_pay_providers (provider TEXT PRIMARY KEY, enabled INTEGER NOT NULL DEFAULT 0, config_enc TEXT, hint TEXT, position INTEGER NOT NULL DEFAULT 99, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS platform_pay_attempts (id TEXT PRIMARY KEY, invoice_id TEXT NOT NULL, provider TEXT NOT NULL, external_id TEXT, status TEXT NOT NULL, error TEXT, created_at TEXT NOT NULL, FOREIGN KEY(invoice_id) REFERENCES platform_invoices(id) ON DELETE CASCADE);
    CREATE INDEX IF NOT EXISTS idx_pay_attempt_ext ON platform_pay_attempts(provider, external_id);`);
  db.exec(`CREATE TABLE IF NOT EXISTS platform_pay_attempt_bindings (
    attempt_id TEXT PRIMARY KEY REFERENCES platform_pay_attempts(id) ON DELETE CASCADE,
    organisation_id TEXT NOT NULL, credential_version TEXT NOT NULL
  )`);
  const reviews = createPlatformPaymentReview(db);
  const intake = createPlatformPaymentIntake(db);
  db.exec(`CREATE TABLE IF NOT EXISTS platform_checkout_holds (
    invoice_id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, provider TEXT NOT NULL,
    credential_version TEXT NOT NULL, created_at TEXT NOT NULL
  );
  CREATE TABLE IF NOT EXISTS platform_pay_stable_bindings (
    attempt_id TEXT PRIMARY KEY REFERENCES platform_pay_attempts(id) ON DELETE CASCADE,
    organisation_id TEXT NOT NULL, provider TEXT NOT NULL,
    original_version TEXT NOT NULL, credential_identity TEXT NOT NULL
  ) STRICT;
  CREATE TABLE IF NOT EXISTS platform_pay_credential_aliases (
    provider TEXT NOT NULL, original_version TEXT NOT NULL, credential_identity TEXT NOT NULL,
    PRIMARY KEY(provider,original_version)
  ) STRICT;
  CREATE TABLE IF NOT EXISTS platform_custody_notes (
    subject TEXT NOT NULL, command_key TEXT NOT NULL, actor TEXT NOT NULL,
    evidence_ref TEXT NOT NULL, disposition TEXT NOT NULL, created_at TEXT NOT NULL,
    PRIMARY KEY(subject,command_key)
  );
  CREATE TRIGGER IF NOT EXISTS platform_custody_notes_update BEFORE UPDATE ON platform_custody_notes
    BEGIN SELECT RAISE(ABORT,'Custody history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS platform_custody_notes_delete BEFORE DELETE ON platform_custody_notes
    BEGIN SELECT RAISE(ABORT,'Custody history is immutable'); END;
  CREATE TRIGGER IF NOT EXISTS platform_custody_notes_replace BEFORE INSERT ON platform_custody_notes
    WHEN EXISTS (SELECT 1 FROM platform_custody_notes WHERE subject=NEW.subject AND command_key=NEW.command_key)
    BEGIN SELECT RAISE(ABORT,'Custody history is immutable'); END;`);
  for (const [table,duplicate] of [
    ['platform_pay_stable_bindings','attempt_id=NEW.attempt_id'],
    ['platform_pay_credential_aliases','provider=NEW.provider AND original_version=NEW.original_version'],
  ]) {
    for (const operation of ['UPDATE','DELETE']) db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${operation}
      BEFORE ${operation} ON ${table} BEGIN SELECT RAISE(ABORT,'Payment credential evidence is immutable'); END`);
    db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_replace BEFORE INSERT ON ${table}
      WHEN EXISTS(SELECT 1 FROM ${table} WHERE ${duplicate})
      BEGIN SELECT RAISE(ABORT,'Payment credential evidence is immutable'); END`);
  }
  const stable = db.prepare('SELECT * FROM platform_pay_stable_bindings WHERE attempt_id=?');
  const remember = db.prepare('INSERT INTO platform_pay_stable_bindings VALUES (?,?,?,?,?)');
  const alias = db.prepare('SELECT credential_identity FROM platform_pay_credential_aliases WHERE provider=? AND original_version=?').pluck();
  const rememberAlias = db.prepare('INSERT INTO platform_pay_credential_aliases VALUES (?,?,?)');
  const held = db.prepare('SELECT 1 FROM platform_checkout_holds WHERE invoice_id=?');
  const acquire = db.prepare('INSERT INTO platform_checkout_holds VALUES (?,?,?,?,?) ON CONFLICT(invoice_id) DO NOTHING');
  const release = db.prepare('DELETE FROM platform_checkout_holds WHERE invoice_id=?');
  const uncertain = () => ({ ok: false, uncertain: true });
  const version = (blob) => blob ? crypto.createHash('sha256').update(blob).digest('hex') : null;
  const knownPayment = (value) => typeof value === 'string' && /^[A-Za-z0-9_-]{1,128}$/.test(value);
  const base = () => String(env.PUBLIC_BASE_URL || '').replace(/\/$/, '');
  const seal = (o) => JSON.stringify(runtime.encryptBundle({ v: o }));
  const unseal = (blob) => { try { return blob ? runtime.decryptBundle(blob).v || {} : {}; } catch { return {}; } };
  const row = (p) => db.prepare(`SELECT * FROM platform_pay_providers WHERE provider=?`).get(p);
  const guardedProvider = p => ['stripe','square','paypal'].includes(p);
  const authenticated = (p,blob) => guardedProvider(p) && runtime.platformCredential
    ? runtime.platformCredential(blob,p,PROVIDERS[p].fields) : null;
  const credentialConfig = (p,blob) => guardedProvider(p) && runtime.platformCredential
    ? authenticated(p,blob)?.config ?? {} : unseal(blob);
  const config = p => credentialConfig(p,row(p)?.config_enc);
  const sameCredential = (p,a,b) => {
    const identity = authenticated(p,a)?.identity;
    return identity ? identity === authenticated(p,b)?.identity : a === b;
  };
  const complete = (p) => { const c = config(p); const need = { stripe: ['secret_key', 'webhook_secret'], paypal: ['client_id', 'client_secret'], square: ['access_token', 'location_id', 'signature_key'], zeller: ['payment_link_url'], bank: ['account_name', 'bsb', 'account_number'] }[p]; return need.every((k) => String(c[k] || '').trim()); };
  const order = () => { const rows = db.prepare(`SELECT provider FROM platform_pay_providers ORDER BY position, provider`).all().map((r) => r.provider); return [...rows, ...DEFAULT_ORDER.filter((p) => !rows.includes(p))]; };
  const usable = (p) => { const r = row(p); return Boolean(r?.enabled) && complete(p); };

  async function call(url, init, label) {
    if (applicationIsolation()) throw isolationBlocked();
    let r; try { r = await fetchImpl(url, { ...init, signal: AbortSignal.timeout(15000) }); } catch { throw new Error(`${label} could not be reached.`); }
    const d = await r.json().catch(() => ({}));
    if (!r.ok) throw Object.assign(new Error(`${label}: ${String(d?.error?.message || d?.message || d?.error_description || d?.errors?.[0]?.detail || `HTTP ${r.status}`).slice(0, 200)}`), { status: r.status });
    return d;
  }
  const form = (obj) => { const p = new URLSearchParams(); const walk = (o, pre) => { for (const [k, v] of Object.entries(o)) { const key = pre ? `${pre}[${k}]` : k; if (v && typeof v === 'object') walk(v, key); else if (v !== undefined && v !== null && v !== '') p.append(key, String(v)); } }; walk(obj, ''); return p.toString(); };
  const paypalBase = (c) => (c.live ? 'https://api-m.paypal.com' : 'https://api-m.sandbox.paypal.com');
  const paypalToken = async (c) => (await call(`${paypalBase(c)}/v1/oauth2/token`, { method: 'POST', headers: { authorization: 'Basic ' + Buffer.from(`${c.client_id}:${c.client_secret}`).toString('base64'), 'content-type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials' }, 'PayPal')).access_token;
  const squareBase = (c) => (c.live ? 'https://connect.squareup.com' : 'https://connect.squareupsandbox.com');

  const invoiceFor = (token) => token && /^[A-Za-z0-9_-]{30,80}$/.test(token) ? db.prepare(`SELECT i.*,COALESCE(o.display_name,o.name) business FROM platform_invoices i JOIN organisations o ON o.id=i.organisation_id WHERE i.pay_token=?`).get(token) : null;
  function payUrl(inv) {
    let t = db.prepare(`SELECT pay_token FROM platform_invoices WHERE id=?`).get(inv.id)?.pay_token;
    if (!t) { t = crypto.randomBytes(32).toString('base64url'); db.prepare(`UPDATE platform_invoices SET pay_token=? WHERE id=? AND pay_token IS NULL`).run(t, inv.id); t = db.prepare(`SELECT pay_token FROM platform_invoices WHERE id=?`).get(inv.id).pay_token; }
    return `${base()}/pay/${t}`;
  }
  const attempt = (invoice, provider, status, external = null, error = null) => { const id = crypto.randomUUID(); db.prepare(`INSERT INTO platform_pay_attempts (id,invoice_id,provider,external_id,status,error,created_at) VALUES (?,?,?,?,?,?,?)`).run(id, invoice, provider, external, status, error, iso()); return id; };

  // Each creator returns { url, external_id }. They only ask the provider to collect the exact invoice total in AUD.
  const creators = {
    async stripe(inv, token, c, authorize) {
      const make = (methods) => call('https://api.stripe.com/v1/checkout/sessions', { method: 'POST', headers: { authorization: `Bearer ${c.secret_key}`, 'content-type': 'application/x-www-form-urlencoded', 'idempotency-key': `inv-${inv.id}-${Date.now() >> 14}` }, body: form({ mode: 'payment', client_reference_id: inv.id, customer_email: db.prepare(`SELECT u.email FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organisation_id=? AND m.role='owner' ORDER BY m.rowid LIMIT 1`).get(inv.organisation_id)?.email, success_url: `${base()}/pay/${token}?paid=1`, cancel_url: `${base()}/pay/${token}`, payment_method_types: methods, metadata: { invoice_id: inv.id, invoice_number: inv.number }, line_items: [{ quantity: 1, price_data: { currency: 'aud', unit_amount: inv.total_cents, product_data: { name: `Oprun, invoice ${inv.number}` } } }] }) }, 'Stripe');
      let d; try { d = await make(['card', 'au_becs_debit']); } catch (e) { if (e.status !== 400 || !/payment method|becs|capabilit/i.test(e.message)) throw e; if (!authorize()) throw new Error("Checkout authority changed."); d = await make(['card']); }
      if (!d.url) throw new Error('Stripe did not return a payment page.'); return { url: d.url, external_id: d.id };
    },
    async paypal(inv, token, c, authorize) {
      const at = await paypalToken(c);
      if (!authorize()) throw new Error("Checkout authority changed.");
      const d = await call(`${paypalBase(c)}/v2/checkout/orders`, { method: 'POST', headers: { authorization: `Bearer ${at}`, 'content-type': 'application/json', 'paypal-request-id': `inv-${inv.id}-${Date.now() >> 14}` }, body: JSON.stringify({ intent: 'CAPTURE', purchase_units: [{ reference_id: inv.number, custom_id: inv.id, description: `Oprun invoice ${inv.number}`, amount: { currency_code: 'AUD', value: (inv.total_cents / 100).toFixed(2) } }], payment_source: { paypal: { experience_context: { brand_name: 'Oprun', user_action: 'PAY_NOW', return_url: `${base()}/api/pay/${token}/paypal-return`, cancel_url: `${base()}/pay/${token}` } } } }) }, 'PayPal');
      const link = (d.links || []).find((l) => ['payer-action', 'approve'].includes(l.rel))?.href; if (!link) throw new Error('PayPal did not return a payment link.'); return { url: link, external_id: d.id };
    },
    async square(inv, token, c) {
      const d = await call(`${squareBase(c)}/v2/online-checkout/payment-links`, { method: 'POST', headers: { authorization: `Bearer ${c.access_token}`, 'content-type': 'application/json', 'square-version': '2024-10-17' }, body: JSON.stringify({ idempotency_key: crypto.randomUUID(), quick_pay: { name: `Oprun invoice ${inv.number}`, price_money: { amount: inv.total_cents, currency: 'AUD' }, location_id: c.location_id }, checkout_options: { redirect_url: `${base()}/pay/${token}?paid=1` }, payment_note: inv.number }) }, 'Square');
      const l = d.payment_link; if (!l?.url) throw new Error('Square did not return a payment link.'); return { url: l.url, external_id: l.order_id || l.id };
    },
    async zeller(inv) { const u = new URL(String(config('zeller').payment_link_url || '')); if (u.protocol !== "https:" || u.username || u.password || (u.port && u.port !== "443")) throw new Error("Invalid Zeller payment destination."); if (!(await boundedPublicHost(u.hostname))) throw new Error("Unverified Zeller payment destination."); return { url: u.href, external_id: null }; }
  };

  function methodsFor(inv) {
    const out = order().filter((p) => usable(p)).map((p) => ({ id: p, label: PROVIDERS[p].label, kind: PROVIDERS[p].kind }));
    if (!out.some((m) => m.id === 'bank') && complete('bank') && row('bank')?.enabled !== 0) out.push({ id: 'bank', label: PROVIDERS.bank.label, kind: 'manual' });
    return out;
  }
  const bankDetails = (inv) => { const c = config('bank'); return complete('bank') ? { account_name: c.account_name, bsb: c.bsb, account_number: c.account_number, payid: c.payid || null, reference: inv.number } : null; };

  const existingCheckout = db.prepare(`SELECT 1 FROM platform_pay_attempts
    WHERE invoice_id=? AND provider IN ('stripe','square','paypal') AND status='created' LIMIT 1`);
  const checkoutInvoiceCurrent = inv => {
    const current = paidInvoice(inv.id);
    return Boolean(current && genuineTarget(current.organisation_id) && !policy?.active(current.organisation_id) && current.organisation_id === inv.organisation_id && current.number === inv.number && current.total_cents === inv.total_cents && Number.isSafeInteger(current.total_cents) && current.total_cents > 0 && ["sent","approved"].includes(current.status));
  };
  const reserve = db.transaction((inv, provider, encrypted, single) => {
    if (!checkoutInvoiceCurrent(inv)) return false;
    const current = row(provider);
    if (!current?.enabled || !sameCredential(provider,encrypted,current.config_enc)) return false;
    if (single && existingCheckout.get(inv.id)) return false;
    return Boolean(acquire.run(inv.id, inv.organisation_id, provider, version(encrypted), iso()).changes);
  });
  async function start(inv, token, wanted, { single = false } = {}) {
    if (applicationIsolation()) throw isolationBlocked();
    const tried = [];
    if (!checkoutInvoiceCurrent(inv)) return uncertain();
    if (held.get(inv.id) || (single && existingCheckout.get(inv.id))) return uncertain();
    const list = (wanted && wanted !== 'auto' ? [wanted] : order()).filter((p) => creators[p] && usable(p));
    for (const p of list) {
      const encrypted = row(p)?.config_enc;
      const guarded = guardedProvider(p);
      if (guarded && !reserve.immediate(inv, p, encrypted, single)) return uncertain();
      let result;
      const authorize = () => checkoutInvoiceCurrent(inv) && Boolean(row(p)?.enabled && sameCredential(p,encrypted,row(p)?.config_enc));
      if (!authorize()) return uncertain();
      try { result = await creators[p](inv, token, credentialConfig(p,encrypted), authorize); }
      catch (e) {
        if (guarded) return uncertain();
        attempt(inv.id, p, 'failed', null, e.message);
        tried.push({ provider: p, error: e.message });
        continue;
      }
      if (guarded && !knownPayment(result.external_id)) return uncertain();
      try {
        db.transaction(() => {
          if (!checkoutInvoiceCurrent(inv)) throw new Error("Invoice authority changed during checkout.");
          if (!authorize()) {
            throw new Error('Payment credential changed during checkout.');
          }
          const id = attempt(inv.id, p, 'created', result.external_id);
          if (guarded) {
            const original = version(encrypted), identity = authenticated(p,encrypted)?.identity;
            db.prepare('INSERT INTO platform_pay_attempt_bindings VALUES (?,?,?)').run(id,inv.organisation_id,original);
            if (identity) remember.run(id,inv.organisation_id,p,original,identity);
            release.run(inv.id);
          }
        }).immediate();
      } catch (error) {
        if (guarded || !checkoutInvoiceCurrent(inv)) return uncertain();
        throw error;
      }
      return { ok: true, provider: p, url: result.url, tried };
    }
    return { ok: false, tried, bank: bankDetails(inv) };
  }

  // CENTRAL-277: an invoice whose target workspace is synthetic, platform-owned, unknown or unreadable takes no provider event,
  // no settlement and no failure-state change. Only a classified genuine workspace passes. Checked again inside each transaction.
  const genuineTarget = (org) => { try { return classifyWorkspace(db, org) === 'real'; } catch { return false; } };
  const settleOnce = (inv,reference,via,authorizeSettlement = null) => {
    if (!['sent','approved'].includes(inv.status)) return false;
    if (!genuineTarget(inv.organisation_id)) return false;
    const authorize = () => genuineTarget(inv.organisation_id) && (authorizeSettlement ? authorizeSettlement() === true : true);
    return settle(inv.id,{ reference,via,organisationId:inv.organisation_id,authorizeSettlement:authorize });
  };

  function providerAttempt(provider,externalId) {
    if (!knownPayment(externalId)) return null;
    const matches=db.prepare('SELECT * FROM platform_pay_attempts WHERE provider=? AND external_id=? LIMIT 2').all(provider,externalId);
    return matches.length===1?matches[0]:null;
  }

  async function settleAttempt(invoice,attempt,reference,provider,authorizeSettlement) {
    if(attempt.status==='paid'||attempt.status==='review')return;
    // A receipt-notification failure can occur after the billing transaction commits.
    // Reconcile only the exact recorded reference, without replaying settlement.
    if(['sent','approved'].includes(invoice.status))await settleOnce(invoice,reference,provider,authorizeSettlement);
    const current=db.prepare('SELECT status,payment_ref FROM platform_invoices WHERE id=?').get(invoice.id);
    if(current?.status!=='paid')return;
    const samePayment=current.payment_ref===reference;
    db.prepare(`UPDATE platform_pay_attempts SET status=?,error=?
      WHERE id=? AND invoice_id=? AND provider=? AND external_id=? AND status NOT IN ('paid','review')`)
      .run(samePayment?'paid':'review',samePayment?null:'Additional verified payment requires reconciliation',
        attempt.id,invoice.id,provider,attempt.external_id);
  }

  function accountBinding(invoice, attempt, encrypted) {
    const binding = db.prepare('SELECT organisation_id,credential_version FROM platform_pay_attempt_bindings WHERE attempt_id=?').get(attempt.id);
    if (!binding || binding.organisation_id !== invoice.organisation_id) return false;
    const proof = stable.get(attempt.id);
    const identity = authenticated(attempt.provider,encrypted)?.identity;
    if (proof) return Boolean(identity && proof.organisation_id === invoice.organisation_id &&
      proof.provider === attempt.provider && proof.original_version === binding.credential_version &&
      proof.credential_identity === identity);
    if (runtime.platformCredential && !identity) return false;
    return binding.credential_version === version(encrypted) ||
      Boolean(identity && alias.get(attempt.provider,binding.credential_version) === identity);
  }

  const paymentReference = (provider,id) => {
    const label = provider === 'stripe' ? 'Stripe' : provider === 'paypal' ? 'PayPal' : 'Square';
    return label + ' ' + (id.length <= 40 ? id :
      id.slice(0,24) + ':' + crypto.createHash('sha256').update(id).digest('hex').slice(0,40));
  };
  const paidInvoice = id => db.prepare('SELECT * FROM platform_invoices WHERE id=?').get(id);
  function persist(event,reason,invoice = null) {
    return intake.record({ ...event,reason,invoice });
  }

  async function observeCompleted(event,{ invoice,binding,paymentId,encrypted,refused }) {
    if (invoice && !genuineTarget(invoice.organisation_id)) return;
    if (refused) return persist(event,refused);
    const { provider,received } = event;
    const reference = paymentReference(provider,paymentId);
    const authorize = () => {
      const current = row(provider);
      const attempt = providerAttempt(provider,event.checkoutId);
      const invoiceRow = paidInvoice(invoice.id);
      return Boolean(genuineTarget(invoice.organisation_id) && current?.enabled && sameCredential(provider,encrypted,current.config_enc) &&
        attempt?.id === binding.id && invoiceRow?.organisation_id === invoice.organisation_id &&
        invoiceRow.total_cents === invoice.total_cents && accountBinding(invoiceRow,attempt,current.config_enc));
    };
    const applyAfterSettlement = db.transaction(() => {
      if (!authorize()) return persist(event,'binding_changed');
      const current = paidInvoice(invoice.id);
      if (current?.status === 'paid' && current.payment_ref !== reference) {
        const intakeId = persist(event,'additional_payment',current);
        if (received !== current.total_cents) reviews.record({ invoice:current,attempt:binding,provider,paymentId,received,reference });
        if (!existingPaymentReview.get(provider,paymentId)) intake.openRefundReview(intakeId,current.payment_ref,binding.id);
      }
    });
    if (received !== invoice.total_cents && invoice.status !== 'paid') return persist(event,'amount_mismatch');
    persist(event,'admitted',invoice);
    if (received === invoice.total_cents) {
      try { await settleAttempt(invoice,binding,reference,provider,authorize); }
      catch (error) {
        if (error.code === 'PAYMENT_AUTHORITY_CHANGED') return persist(event,'binding_changed');
        throw error;
      }
    }
    applyAfterSettlement.immediate();
  }

  const existingPaymentReview = db.prepare('SELECT 1 FROM platform_payment_review_cases WHERE provider=? AND payment_id=?');

  db.exec(`CREATE TABLE IF NOT EXISTS platform_paypal_capture_reservations (attempt_id TEXT PRIMARY KEY REFERENCES platform_pay_attempts(id), created_at TEXT NOT NULL) STRICT`);
  db.exec(`CREATE TABLE IF NOT EXISTS platform_paypal_capture_evidence (attempt_id TEXT PRIMARY KEY REFERENCES platform_paypal_capture_reservations(attempt_id), capture_id TEXT NOT NULL UNIQUE, order_id TEXT NOT NULL UNIQUE, invoice_id TEXT NOT NULL, organisation_id TEXT NOT NULL, amount_cents INTEGER NOT NULL CHECK(amount_cents>0), currency TEXT NOT NULL CHECK(currency='AUD'), observed_at TEXT NOT NULL) STRICT`);
  for (const operation of ["UPDATE","DELETE"]) db.exec(`CREATE TRIGGER IF NOT EXISTS platform_paypal_capture_evidence_no_${operation} BEFORE ${operation} ON platform_paypal_capture_evidence BEGIN SELECT RAISE(ABORT,'Capture evidence is immutable'); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS platform_paypal_capture_evidence_no_replace BEFORE INSERT ON platform_paypal_capture_evidence WHEN EXISTS(SELECT 1 FROM platform_paypal_capture_evidence WHERE attempt_id=NEW.attempt_id OR capture_id=NEW.capture_id OR order_id=NEW.order_id) BEGIN SELECT RAISE(ABORT,'Capture evidence is immutable'); END`);
  const recordPayPalCapture = db.prepare("INSERT INTO platform_paypal_capture_evidence VALUES (?,?,?,?,?,?,?,?)");
  const reservePayPalCapture = db.transaction((attemptId,authorize) => {
    if (!authorize()) return false;
    if (db.prepare("SELECT 1 FROM platform_paypal_capture_reservations WHERE attempt_id=?").get(attemptId)) return false;
    return db.prepare("INSERT INTO platform_paypal_capture_reservations(attempt_id,created_at) VALUES (?,?)").run(attemptId,iso()).changes === 1;
  });
  for (const operation of ["UPDATE","DELETE"]) db.exec(`CREATE TRIGGER IF NOT EXISTS platform_paypal_capture_reservation_no_${operation} BEFORE ${operation} ON platform_paypal_capture_reservations BEGIN SELECT RAISE(ABORT,'Capture reservation is immutable'); END`);
  db.exec(`CREATE TRIGGER IF NOT EXISTS platform_paypal_capture_reservation_no_replace BEFORE INSERT ON platform_paypal_capture_reservations WHEN EXISTS(SELECT 1 FROM platform_paypal_capture_reservations WHERE attempt_id=NEW.attempt_id) BEGIN SELECT RAISE(ABORT,'Capture reservation is immutable'); END`);

  function attentionItems() {
    const refundAttention = intake.refundReviews().map(item => ({
      org: item.organisation_id, invoice_id: item.invoice_id, review_id: item.id, attempt_id: item.attempt_id,
      kind: 'platform_payment_refund_review', level: 'action', when: item.created_at,
      text: 'An additional platform payment requires authorised refund review.',
    }));
    const existingAttention = db.prepare(`SELECT i.organisation_id AS org,i.id AS invoice_id,i.number,a.id AS attempt_id,a.created_at AS "when"
      FROM platform_pay_attempts a JOIN platform_invoices i ON i.id=a.invoice_id
      WHERE a.status='review' AND NOT EXISTS (
        SELECT 1 FROM platform_payment_refund_reviews r JOIN platform_payment_intake t ON t.id=r.intake_id
        WHERE t.invoice_id=i.id AND t.organisation_id=i.organisation_id AND t.provider=a.provider AND t.checkout_id=a.external_id
      ) AND NOT EXISTS (SELECT 1 FROM platform_payment_review_cases c JOIN platform_payment_review_events e ON e.case_id=c.id WHERE c.attempt_id=a.id AND e.decision='resolved_no_action')`).all().map(({number,...item})=>({
      ...item,kind:'platform_payment_review',level:'action',text:`Invoice ${number}: additional verified payment requires reconciliation`
    }));
    const captureAttention = db.prepare(`SELECT i.organisation_id AS org,i.id AS invoice_id,i.number,a.id AS attempt_id,r.created_at AS "when",e.capture_id FROM platform_paypal_capture_reservations r JOIN platform_pay_attempts a ON a.id=r.attempt_id JOIN platform_invoices i ON i.id=a.invoice_id LEFT JOIN platform_paypal_capture_evidence e ON e.attempt_id=a.id WHERE a.provider=? AND a.status<>? ORDER BY r.created_at`).all("paypal","paid").map(({number,capture_id,...item})=>({ ...item,kind:"platform_paypal_capture_reconciliation",level:"action",text:`Invoice ${number}: ${capture_id?"verified capture requires reconciliation":"capture outcome remains unconfirmed"}` }));
    return [...refundAttention, ...existingAttention, ...captureAttention];
  }

  function install(app, { requireAdmin, requireSaasUser, requireSaasRole, legacyRegistry }) {
    const register = (method, path, ...handlers) => {
      if (legacyRegistry) legacyRegistry.capture(method, path, handlers);
      return app[method](path, ...handlers);
    };
    const limiter = rateLimit({ windowMs: 60 * 1000, limit: 40, standardHeaders: true, legacyHeaders: false, message: { ok: false, error: 'Too many requests. Please wait a minute.' } });
    // ----- the page the invoice email links to -----
    app.get('/pay/:token', limiter, (req, res) => { res.set('X-Robots-Tag', 'noindex, nofollow'); res.set('Cache-Control', 'no-store'); res.sendFile('pay.html', { root: fileURLToPath(new URL('../saas/', import.meta.url)) }); });
    app.get('/api/pay/:token', limiter, (req, res) => {
      const inv = invoiceFor(req.params.token); res.set('Cache-Control', 'no-store');
      if (!inv || inv.status === 'void' || inv.status === 'draft') return res.status(404).json({ ok: false, error: 'This payment link is not valid. Please use the link in your latest invoice email.' });
      res.json({ ok: true, invoice: { number: inv.number, business: inv.business, total_cents: inv.total_cents, gst_cents: inv.gst_cents, due_at: inv.due_at, status: inv.status, lines: JSON.parse(inv.lines_json) }, methods: inv.status === 'paid' ? [] : methodsFor(inv), bank: inv.status === 'paid' ? null : bankDetails(inv), payee: { name: String(env.PLATFORM_LEGAL_NAME || 'Oprun'), abn: String(env.PLATFORM_ABN || '') || null } });
    });
    app.post('/api/pay/:token/start', limiter, async (req, res) => {
      const inv = invoiceFor(req.params.token), p = z.object({ method: z.string().max(20).optional() }).safeParse(req.body || {});
      if (!inv || policy?.active(inv.organisation_id) || !genuineTarget(inv.organisation_id) || !p.success || !['sent', 'approved'].includes(inv.status)) return res.status(409).json({ ok: false, error: 'This invoice cannot be paid online right now.' });
      const r = await start(inv, req.params.token, p.data.method, { single: true });
      if (r.uncertain) return res.status(409).json({ ok: false, error: 'Payment setup needs reconciliation. Contact billing before trying again.' });
      if (r.ok) return res.json({ ok: true, url: r.url, provider: r.provider, switched: r.tried.length > 0 });
      res.status(502).json({ ok: false, error: 'We could not open an online payment page just now. You can pay by bank transfer below, or try again in a few minutes.', bank: r.bank });
    });
    app.get("/api/pay/:token/paypal-return", limiter, async (req, res) => {
      const inv = invoiceFor(req.params.token), orderId = req.query.token;
      const back = q => res.redirect(303, `/pay/${req.params.token}${q}`);
      if (!inv || !genuineTarget(inv.organisation_id) || typeof orderId !== "string" || !/^[A-Za-z0-9-]{8,40}$/.test(orderId)) return back("?error=1");
      const binding = providerAttempt("paypal",orderId), configured = row("paypal");
      if (!binding || binding.invoice_id !== inv.id || !configured?.enabled || !accountBinding(inv,binding,configured.config_enc)) return back("?pending=1");
      const evidence = db.prepare("SELECT * FROM platform_paypal_capture_evidence WHERE attempt_id=?").get(binding.id);
      const evidenceMatches = Boolean(evidence && evidence.order_id === orderId && evidence.invoice_id === inv.id && evidence.organisation_id === inv.organisation_id && evidence.amount_cents === inv.total_cents && evidence.currency === "AUD" && knownPayment(evidence.capture_id));
      if (inv.status === "paid") {
        if (evidenceMatches && inv.payment_ref === paymentReference("paypal",evidence.capture_id)) {
          await settleAttempt(inv,binding,inv.payment_ref,"paypal",null);
          return back("?paid=1");
        }
        return back(binding.status === "paid" ? "?paid=1" : "?pending=1");
      }
      const authorize = () => {
        const current = row("paypal"), attempt = providerAttempt("paypal",orderId), invoice = paidInvoice(inv.id);
        return Boolean(current?.enabled && sameCredential("paypal",configured.config_enc,current.config_enc) && attempt?.id === binding.id && attempt.invoice_id === inv.id && attempt.status === "created" && invoice?.organisation_id === inv.organisation_id && invoice.total_cents === inv.total_cents && ["sent","approved"].includes(invoice.status) && genuineTarget(invoice.organisation_id) && accountBinding(invoice,attempt,current.config_enc));
      };
      if (!authorize()) return back("?pending=1");
      try {
        if (evidence) {
          if (!evidenceMatches || !authorize()) return back("?pending=1");
          const reference = paymentReference("paypal",evidence.capture_id);
          await settleAttempt(inv,binding,reference,"paypal",authorize);
          const current = paidInvoice(inv.id);
          return back(current?.status === "paid" && current.payment_ref === reference ? "?paid=1" : "?pending=1");
        }
        const c = config("paypal"), at = await paypalToken(c);
        if (!reservePayPalCapture.immediate(binding.id,authorize)) return back("?pending=1");
        const d = await call(`${paypalBase(c)}/v2/checkout/orders/${orderId}/capture`, { method: "POST", headers: { authorization: `Bearer ${at}`, "content-type": "application/json", "paypal-request-id": `cap-${orderId}` }, body: "{}" }, "PayPal");
        const units = d.purchase_units, captures = units?.[0]?.payments?.captures, cap = captures?.[0];
        if (d.id !== orderId || d.status !== "COMPLETED" || units?.length !== 1 || units[0].custom_id !== inv.id || units[0].reference_id !== inv.number || captures?.length !== 1 || cap?.status !== "COMPLETED" || !knownPayment(cap.id) || cap.amount?.currency_code !== "AUD" || typeof cap.amount.value !== "string" || !/^[0-9]{1,12}[.][0-9]{2}$/.test(cap.amount.value) || Number(cap.amount.value.replace(".","")) !== inv.total_cents || !Number.isSafeInteger(inv.total_cents) || inv.total_cents <= 0) return back("?pending=1");
        recordPayPalCapture.run(binding.id,cap.id,orderId,inv.id,inv.organisation_id,inv.total_cents,"AUD",iso());
        if (!authorize()) return back("?pending=1");
        const reference = paymentReference("paypal",cap.id);
        await settleAttempt(inv,binding,reference,"paypal",authorize);
        const current = paidInvoice(inv.id);
        return back(current?.status === "paid" && current.payment_ref === reference ? "?paid=1" : "?pending=1");
      } catch { return back("?pending=1"); }
    });
    // ----- signed messages from providers -----
    app.post('/api/webhooks/payments/platform-stripe', async (req, res) => {
      try {
        const configured = row('stripe'), encrypted = configured?.config_enc;
        const c = credentialConfig('stripe',encrypted);
        if (!c.webhook_secret || !verifyStripeSignature(req.rawBody,req.get('stripe-signature'),c.webhook_secret)) return res.status(400).json({ok:false});
        const ev = req.body || {}, session = ev.data?.object || {};
        const mode = /^(?:sk|rk)_(live|test)_/.exec(c.secret_key || '')?.[1];
        const invoiceId = session.client_reference_id || session.metadata?.invoice_id;
        const attempt = providerAttempt('stripe',session.id ?? null);
        const invoice = invoiceId && attempt?.invoice_id === invoiceId ? paidInvoice(invoiceId) : null;
        const scopeOK = Boolean(mode && ev.livemode === (mode === 'live') && !ev.account);
        const associationOK = Boolean(invoiceId && knownPayment(session.id) &&
          (!session.metadata?.invoice_id || session.metadata.invoice_id === invoiceId));
        const bound = Boolean(invoice && accountBinding(invoice,attempt,encrypted));
        if (['checkout.session.completed','checkout.session.async_payment_succeeded'].includes(ev.type) && session.payment_status === 'paid') {
          const paymentId = session.payment_intent || session.id;
          const event = { provider:'stripe', scope:authenticated('stripe',encrypted)?.identity ?? version(encrypted),
            raw:req.rawBody,eventId:ev.id,checkoutId:session.id,paymentId,received:session.amount_total,currency:session.currency };
          const refused = !configured?.enabled ? 'provider_disabled' : !scopeOK ? 'provider_scope' :
            !associationOK ? 'invoice_association' : !bound ? 'unadmitted_binding' :
            !knownPayment(paymentId) || session.currency !== 'aud' ||
              !Number.isSafeInteger(event.received) || event.received <= 0 ? 'invalid_payment_evidence' : null;
          await observeCompleted(event,{ invoice,binding:attempt,paymentId,encrypted,refused });
        } else if (configured?.enabled && scopeOK && associationOK && bound && session.currency === 'aud' &&
            ev.type === 'checkout.session.async_payment_failed' && session.amount_total === invoice.total_cents &&
            ['sent','approved'].includes(invoice.status)) {
          db.transaction(() => { if (!genuineTarget(invoice.organisation_id)) return; db.prepare("UPDATE platform_pay_attempts SET status='failed',error='Direct debit was refused' WHERE id=? AND status='created'").run(attempt.id); }).immediate();
        }
        return res.json({ok:true});
      } catch {
        console.error('[platform payments] stripe webhook processing failed');
        return res.status(503).json({ok:false});
      }
    });
    app.post('/api/webhooks/payments/platform-square', async (req, res) => {
      try {
        const configured = row('square'), encrypted = configured?.config_enc;
        const c = credentialConfig('square',encrypted), signature = req.get('x-square-hmacsha256-signature');
        const url = `${base()}/api/webhooks/payments/platform-square`;
        const expected = c.signature_key ? crypto.createHmac('sha256',c.signature_key).update(url+(req.rawBody||'')).digest('base64') : '';
        if (!signature || !expected || !safeEqual(signature,expected)) return res.status(400).json({ok:false});
        const pay = req.body?.data?.object?.payment;
        if (pay?.status === 'COMPLETED') {
          const attempt = providerAttempt('square',pay.order_id ?? null);
          const invoice = attempt && paidInvoice(attempt.invoice_id);
          const event = { provider:'square',scope:authenticated('square',encrypted)?.identity ?? version(encrypted),
            raw:req.rawBody,eventId:req.body?.event_id,checkoutId:pay.order_id,paymentId:pay.id,
            received:pay.amount_money?.amount,currency:pay.amount_money?.currency };
          const refused = !configured?.enabled ? 'provider_disabled' :
            !c.location_id || pay.location_id !== c.location_id ? 'provider_scope' :
            !invoice || !knownPayment(pay.order_id) || !accountBinding(invoice,attempt,encrypted) ? 'unadmitted_binding' :
            !knownPayment(pay.id) || event.currency !== 'AUD' ||
              !Number.isSafeInteger(event.received) || event.received <= 0 ? 'invalid_payment_evidence' : null;
          await observeCompleted(event,{ invoice,binding:attempt,paymentId:pay.id,encrypted,refused });
        }
        return res.json({ok:true});
      } catch {
        console.error('[platform payments] square webhook processing failed');
        return res.status(503).json({ok:false});
      }
    });

    // ----- the subscriber's own invoices (owner and admin only, their own business only) -----
    if (requireSaasUser) app.get('/api/saas/platform-invoices', requireSaasUser, requireSaasRole('owner', 'admin', 'super_admin'), (req, res) => {
      const rows = db.prepare(`SELECT * FROM platform_invoices WHERE organisation_id=? AND status IN ('approved','sent','paid') ORDER BY period_start DESC LIMIT 12`).all(req.saas.organisation_id);
      res.json({ ok: true, invoices: rows.map((r) => ({ number: r.number, period_start: r.period_start, total_cents: r.total_cents, status: r.status === 'approved' ? 'sent' : r.status, due_at: r.due_at, paid_at: r.paid_at, pay_url: r.status === 'paid' ? null : payUrl(r) })) });
    });

    // ----- operator controls -----
    const hintOf = (p) => { const c = config(p); return Object.fromEntries(PROVIDERS[p].fields.map((f) => [f, PROVIDERS[p].secret.includes(f) ? (c[f] ? '••••' + String(c[f]).slice(-4) : '') : (typeof c[f] === 'boolean' ? c[f] : c[f] || '')])); };
    register('get', '/api/admin/platform-pay', requireAdmin, (req, res) => {
      const items = order().map((p) => ({ provider: p, label: PROVIDERS[p].label, kind: PROVIDERS[p].kind, fields: PROVIDERS[p].fields, secret_fields: PROVIDERS[p].secret, enabled: Boolean(row(p)?.enabled), complete: complete(p), live: usable(p), values: hintOf(p), webhook_url: p === 'stripe' ? `${base()}/api/webhooks/payments/platform-stripe` : p === 'square' ? `${base()}/api/webhooks/payments/platform-square` : null }));
      const recent = db.prepare(`SELECT a.provider,a.status,a.error,a.created_at,i.number FROM platform_pay_attempts a JOIN platform_invoices i ON i.id=a.invoice_id ORDER BY a.created_at DESC LIMIT 15`).all();
      res.json({ ok: true, providers: items, recent, base_url_ok: /^https:\/\//.test(base()), live_count: items.filter((x) => x.live).length });
    });
    register('put', '/api/admin/platform-pay/:provider', requireAdmin, (req, res) => {
      const p = req.params.provider; if (!PROVIDERS[p]) return res.status(404).json({ ok: false, error: 'Unknown payment method.' });
      const body = z.object({ enabled: z.boolean().optional(), values: z.record(z.string(), z.union([z.string().max(300), z.boolean()])).optional() }).safeParse(req.body);
      if (!body.success) return res.status(400).json({ ok: false, error: 'Check what you entered.' });
      const cur = config(p), next = { ...cur };
      for (const [k, v] of Object.entries(body.data.values || {})) { if (!PROVIDERS[p].fields.includes(k)) continue; if (typeof v === 'string') { if (v.trim() === '' && PROVIDERS[p].secret.includes(k)) continue; next[k] = v.trim(); } else next[k] = v; }
      const checks = { stripe: [['secret_key', /^(sk|rk)_(test|live)_[A-Za-z0-9]{16,}$/, 'A Stripe secret key starts with sk_ or rk_.'], ['webhook_secret', /^whsec_[A-Za-z0-9]{16,}$/, 'A Stripe signing secret starts with whsec_.']], zeller: [['payment_link_url', /^https:\/\/[^\s]+$/i, 'The Zeller link must start with https://.']], bank: [['bsb', /^\d{3}-?\d{3}$/, 'A BSB has 6 digits.'], ['account_number', /^\d{5,10}$/, 'An account number has 5 to 10 digits.']] }[p] || [];
      for (const [k, re, msg] of checks) if (next[k] && !re.test(next[k])) return res.status(400).json({ ok: false, error: msg });
      const previous = row(p);
      const wantsOn = body.data.enabled ?? Boolean(previous?.enabled);
      const sealed = seal(next);
      const identity = authenticated(p,sealed)?.identity;
      if (guardedProvider(p) && runtime.platformCredential && !identity) {
        return res.status(503).json({ok:false,error:'Payment credential custody is unavailable.'});
      }
      const save = db.transaction(() => {
        if ((row(p)?.config_enc ?? null) !== (previous?.config_enc ?? null)) return false;
        if (identity && previous?.enabled && wantsOn && authenticated(p,previous.config_enc)?.identity === identity) {
          const original = version(previous.config_enc);
          if (!alias.get(p,original)) rememberAlias.run(p,original,identity);
        }
        db.prepare(`INSERT INTO platform_pay_providers (provider,enabled,config_enc,hint,position,updated_at) VALUES (?,?,?,?,COALESCE((SELECT position FROM platform_pay_providers WHERE provider=?),?),?) ON CONFLICT(provider) DO UPDATE SET enabled=excluded.enabled,config_enc=excluded.config_enc,hint=excluded.hint,updated_at=excluded.updated_at`).run(p,wantsOn ? 1 : 0,sealed,null,p,Math.max(0,DEFAULT_ORDER.indexOf(p)),iso());
        return true;
      });
      if (!save.immediate()) return res.status(409).json({ok:false,error:'Payment configuration changed. Refresh and retry.'});
      const ok = complete(p);
      if (wantsOn && !ok) db.prepare(`UPDATE platform_pay_providers SET enabled=0 WHERE provider=?`).run(p);
      res.json({ ok: true, enabled: wantsOn && ok, complete: ok, message: wantsOn && !ok ? 'Saved, but it stays off until every field is filled in.' : 'Saved.' });
    });
    register('put', '/api/admin/platform-pay-order', requireAdmin, (req, res) => {
      const body = z.object({ order: z.array(z.enum(Object.keys(PROVIDERS))).min(1).max(5) }).safeParse(req.body);
      if (!body.success) return res.status(400).json({ ok: false, error: 'Send the methods in the order you want.' });
      const ordered = [...new Set([...body.data.order, ...DEFAULT_ORDER])];
      ordered.forEach((p, i) => db.prepare(`INSERT INTO platform_pay_providers (provider,enabled,position,updated_at) VALUES (?,0,?,?) ON CONFLICT(provider) DO UPDATE SET position=excluded.position`).run(p, i, iso()));
      res.json({ ok: true });
    });
    register('post', '/api/admin/platform-pay/:provider/test', requireAdmin, async (req, res) => {
      const p = req.params.provider, c = config(p);
      try {
        if (!PROVIDERS[p]) return res.status(404).json({ ok: false, error: 'Unknown payment method.' });
        if (!complete(p)) return res.status(409).json({ ok: false, error: 'Fill in every field first.' });
        if (p === 'stripe') await call('https://api.stripe.com/v1/balance', { headers: { authorization: `Bearer ${c.secret_key}` } }, 'Stripe');
        else if (p === 'paypal') await paypalToken(c);
        else if (p === 'square') await call(`${squareBase(c)}/v2/locations/${encodeURIComponent(c.location_id)}`, { headers: { authorization: `Bearer ${c.access_token}`, 'square-version': '2024-10-17' } }, 'Square');
        else if (p === 'zeller') { if (applicationIsolation()) throw new Error("External payment verification is unavailable in isolation."); const destination = new URL(c.payment_link_url); if (destination.protocol !== "https:" || destination.username || destination.password) throw new Error("Invalid Zeller payment destination."); const r = await publicFetch(destination.href, { method: "GET", maxBytes: 400000, signal: AbortSignal.timeout(8000) }); if (r.status < 200 || r.status >= 300) throw new Error(`The link answered with status ${r.status}.`); }
        res.json({ ok: true, message: p === 'bank' ? 'Bank details are saved. Nothing to test: they are shown to the payer.' : 'The provider accepted your details.' });
      } catch (e) { res.status(502).json({ ok: false, error: e.message }); }
    });
    app.post('/api/admin/pay-links/:id', requireAdmin, (req, res) => {
      const inv = db.prepare(`SELECT * FROM platform_invoices WHERE id=? AND status IN ('approved','sent')`).get(req.params.id);
      inv ? res.json({ ok: true, url: payUrl(inv) }) : res.status(409).json({ ok: false, error: 'Only an approved or sent invoice has a payment link.' });
    });
  }
  function credentialReadiness() {
    return ['stripe','square','paypal'].map(provider => {
      const configured = row(provider);
      let status = 'disabled';
      if (configured?.enabled) {
        status = !authenticated(provider,configured.config_enc) ? 'authorised_resave_required'
          : complete(provider) ? 'ready' : 'configuration_incomplete';
      }
      return { provider, status };
    });
  }

  function installReviews(app, platform) {
    reviews.install(app, platform);
    const url = '/api/operator/platform/payment-custody';
    const guard = (action) => [platform.identity, platform.permit('billing', action)];
    const lookup = (subject) => {
      if (!/^(checkout|attempt):[A-Za-z0-9_-]{1,128}$/.test(subject)) return false;
      const [kind, id] = subject.split(':');
      if (kind === 'checkout' && held.get(id)) return true;
      return kind === 'attempt' && Boolean(db.prepare("SELECT 1 FROM platform_pay_attempts WHERE id=? AND provider IN ('stripe','square','paypal')").get(id));
    };
    const notes = db.prepare('SELECT actor,evidence_ref,disposition,created_at FROM platform_custody_notes WHERE subject=? ORDER BY rowid DESC LIMIT 50');
    app.get(url, ...guard('read'), (req, res) => {
      const attempts = db.prepare(`SELECT a.id,a.invoice_id,a.provider,a.external_id,a.status,i.number,i.organisation_id,b.credential_version,p.enabled,p.config_enc
        FROM platform_pay_attempts a JOIN platform_invoices i ON i.id=a.invoice_id
        LEFT JOIN platform_pay_attempt_bindings b ON b.attempt_id=a.id
        LEFT JOIN platform_pay_providers p ON p.provider=a.provider
        WHERE a.provider IN ('stripe','square','paypal') ORDER BY a.created_at DESC LIMIT 50`).all()
        .map(({credential_version,enabled,config_enc,organisation_id,...item}) => {
          const state = !credential_version ? 'missing_evidence'
            : !enabled || !accountBinding({organisation_id},item,config_enc) ? 'credential_conflict'
            : item.status === 'paid' ? 'recorded_settlement' : 'bound_attempt';
          const reservation = item.provider === "paypal" && db.prepare("SELECT created_at FROM platform_paypal_capture_reservations WHERE attempt_id=?").get(item.id);
          const evidence = reservation && db.prepare("SELECT capture_id,observed_at FROM platform_paypal_capture_evidence WHERE attempt_id=?").get(item.id);
          return { ...item, credential_state: state, state: reservation && item.status !== "paid" ? (evidence ? "capture_reconciliation_required" : "capture_outcome_unconfirmed") : state };
        });
      const holds = db.prepare('SELECT invoice_id,provider,created_at FROM platform_checkout_holds ORDER BY created_at DESC LIMIT 50').all();
      res.set('Cache-Control','no-store').json({ ok: true, attempts, holds, intake: intake.review(), refund_reviews: intake.refundReviews().slice(0,50), credential_readiness: credentialReadiness() });
    });
    app.get(url + '/:subject', ...guard('read'), (req, res) => {
      const subject = req.params.subject;
      if (!lookup(subject)) return res.status(404).json({ok:false});
      return res.set('Cache-Control','no-store').json({ok:true, notes:notes.all(subject)});
    });
    const note = z.object({
      key:z.uuidv4(), evidence_ref:z.string().regex(/^[A-Za-z0-9][A-Za-z0-9._/-]{0,99}$/),
      disposition:z.enum(['missing_evidence','ambiguous_ownership','credential_conflict','uncertain_execution','unresolved_discrepancy','independent_evidence_referred'])
    }).strict();
    const append = db.transaction((subject, actor, input) => {
      if (!lookup(subject)) return 404;
      const key = input.key.toLowerCase();
      const existing = db.prepare('SELECT actor,evidence_ref,disposition FROM platform_custody_notes WHERE subject=? AND command_key=?').get(subject,key);
      if (existing) return existing.actor === actor && existing.evidence_ref === input.evidence_ref && existing.disposition === input.disposition ? 200 : 409;
      db.prepare('INSERT INTO platform_custody_notes VALUES (?,?,?,?,?,?)').run(subject,key,actor,input.evidence_ref,input.disposition,iso());
      return 200;
    });
    app.post(url + '/:subject/notes', ...guard('edit'), platform.permit('security','read'), (req,res) => {
      const input = note.safeParse(req.body);
      if (!input.success) return res.status(400).json({ok:false});
      const status = append.immediate(req.params.subject,req.platform.id,input.data);
      return res.set('Cache-Control','no-store').status(status).json({ok:status===200});
    });
  }

  return { install, payUrl, start, methodsFor, order, usable, attentionItems, credentialReadiness, installReviews };
}
