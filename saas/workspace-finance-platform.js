// Phase 08: Money views. Sales documents (quotations, estimates, deposits, tax invoices, adjustment notes), Payments &
// Refunds, Bank Reconciliation, Reports & GST, Finance Settings & Compliance, and Change Plan. The Founder Console reuses
// this file for platform billing (window.SuperProFinance.mountFounder). Success is shown only after the server confirms.
(() => {
  const el = (tag, attrs = {}, ...kids) => {
    const e = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs)) { if (v === null || v === undefined || v === false) continue; if (k === 'class') e.className = v; else if (k === 'text') e.textContent = v; else if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'value') e.value = v; else if (k === 'checked') e.checked = Boolean(v); else e.setAttribute(k, v === true ? '' : v); }
    for (const k of kids.flat()) if (k !== null && k !== undefined && k !== false) e.append(k.nodeType ? k : document.createTextNode(String(k)));
    return e;
  };
  const defaultApi = async (path, opt = {}) => {
    const r = await fetch(path, { credentials: 'same-origin', ...opt, headers: { 'Content-Type': 'application/json', ...(opt.headers || {}) } });
    let d = {}; try { d = await r.json(); } catch { /* not JSON */ }
    if (!r.ok || d?.ok === false) {
      const error = new Error(d?.error || `The server refused this action (${r.status}).`);
      error.payload = d;
      error.definitiveRefusal = r.status === 409 && d?.ok === false && typeof d.code === 'string';
      throw error;
    }
    if (opt.headers?.['Idempotency-Key'] && d?.ok !== true) throw new Error('The command response could not be verified. Retry to check its outcome.');
    return d;
  };
  const $ = (c) => (Number(c || 0) / 100).toLocaleString('en-AU', { style: 'currency', currency: 'AUD' });
  const day = (v) => (v ? new Date(v).toLocaleDateString('en-AU', { dateStyle: 'medium' }) : '');
  const when = (v) => (v ? new Date(v).toLocaleString('en-AU', { dateStyle: 'medium', timeStyle: 'short' }) : '');
  const KIND = { quote: 'Quotation', estimate: 'Estimate', invoice: 'Invoice', deposit: 'Deposit invoice', credit_note: 'Adjustment note' };
  const STATUS = { draft: 'Draft', approved: 'Approved', sent: 'Sent', issued: 'Issued', part_paid: 'Part paid', paid: 'Paid', overdue: 'Overdue', cancelled: 'Cancelled', converted: 'Converted', pending_approval: 'Waiting for approval', rejected: 'Rejected', awaiting_manual: 'Approved: pay it back', submitted: 'Sent to Stripe', completed: 'Refunded', failed: 'Failed', unmatched: 'To reconcile', matched: 'Matched', categorised: 'Categorised', ignored: 'Ignored', open: 'Open', resolved: 'Resolved', dismissed: 'Dismissed', applied: 'Applied', scheduled: 'Scheduled', refunded: 'Refunded' };
  const TONE = { paid: 'pl-paid', issued: 'pl-issued', part_paid: 'pl-issued', overdue: 'pl-cancelled', pending_approval: 'pl-issued', rejected: 'pl-cancelled', failed: 'pl-cancelled', completed: 'pl-paid', matched: 'pl-paid', categorised: 'pl-paid', awaiting_manual: 'pl-issued', open: 'pl-issued', action: 'pl-cancelled', review: 'pl-issued', ok: 'pl-paid', high: 'pl-cancelled', medium: 'pl-issued', approved: 'pl-paid', applied: 'pl-paid' };
  const chip = (k, text) => el('span', { class: 'portal-status ' + (TONE[k] || 'pl-draft'), text: text || STATUS[k] || k });
  let uid = 0; const nid = () => `fx-${++uid}`;
  const field = (label, input, hint) => { input.id ||= nid(); return el('div', { class: 'fx-field' }, el('label', { for: input.id, text: label }), input, hint ? el('small', { text: hint }) : null); };
  const check = (label, attrs = {}) => { const i = el('input', { type: 'checkbox', id: nid(), ...attrs }); return el('label', { class: 'fx-check', for: i.id }, i, ' ', label); };
  const VIEWS = {
    finsales: ['Sales documents', 'Invoices, deposit invoices and adjustment notes, plus the formal quotations made in Work → Quotes. Every invoice is checked against the ATO tax invoice rules before it is issued, and issued invoices cannot be changed.'],
    finpayments: ['Payments & Refunds', 'Receipts for money received, and refunds. Customer payments go straight to your own Stripe, PayPal or bank account. Every refund needs approval by an authorised person.'],
    finreconcile: ['Bank Reconciliation', 'Import your bank statement (CSV) and match each line to a recorded payment or an expense category. Oprun suggests matches; nothing is reconciled until you confirm it.'],
    finreports: ['Reports & GST', 'Profit and loss, GST (BAS draft), money owed to you, overdue follow-ups and a summary of your records. Reports are drafts for checking, not tax advice.'],
    fincompliance: ['Finance Settings & Compliance', 'GST registration and invoice settings, a compliance review against published Australian rules, flagged activity and the finance audit trail.'],
    finplan: ['Change Plan', 'Move to another Oprun plan. Upgrades start now and are prorated on your next invoice; downgrades start at your next billing month.']
  };
  // T-169: outside Australia the page introductions do not mention the ATO, GST or BAS.
  const INTRO_INTL = {
    finsales: 'Invoices, deposit invoices and credit notes, plus the formal quotations made in Work → Quotes. Every invoice is checked against the invoice rules for your country before it is issued, and issued invoices cannot be changed.',
    finreports: 'Profit and loss, a tax summary, money owed to you, overdue follow-ups and a summary of your records. Reports are drafts for checking, not tax advice.',
    fincompliance: 'Tax registration and invoice settings, a compliance review against the published rules for your country, flagged activity and the finance audit trail.'
  };
  const intro = (vid) => ((document.documentElement.dataset.country || 'AU') !== 'AU' && INTRO_INTL[vid]) || VIEWS[vid][1];
  const HASH = { finsales: 'money/sales', finpayments: 'money/payments', finreconcile: 'money/reconcile', finreports: 'money/reports', fincompliance: 'money/settings', finplan: 'setup/change-plan' };

  // T-042: photos, plans and signed acceptance on a record. The server checks the business, the person's permission
  // and the real file content; this only lists, adds and removes.
  function docFiles(id, el) {
    const box = el('section', { class: 'pl-files', 'data-doc-files': id, 'aria-label': 'Files on this record' });
    const hdrs = () => ({ ...(window.SuperProWorkspaceContext?.headers?.() || {}) });
    const call = async (path, opt = {}) => { const r = await fetch(path, { credentials: 'same-origin', ...opt, headers: { ...hdrs(), ...(opt.headers || {}) } }); let d = {}; try { d = await r.json(); } catch { /* not JSON */ } if (!r.ok || d.ok === false) throw new Error(d.error || `The server refused this action (${r.status}).`); return d; };
    const status = el('p', { class: 'pl-meta', 'aria-live': 'polite' });
    const listEl = el('ul', { class: 'pl-file-list' });
    const size = (n) => (n >= 1048576 ? (n / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(n / 1024)) + ' KB');
    let labels = {};
    const draw = (items) => {
      listEl.replaceChildren(...items.map((a) => el('li', {}, el('a', { href: `/api/saas/document-attachments/${encodeURIComponent(a.id)}/file`, target: '_blank', rel: 'noopener', text: a.original_name }), ` · ${labels[a.label] || a.label} · ${size(a.size_bytes)} `,
        el('button', { type: 'button', class: 'portal-button', text: 'Remove', 'aria-label': `Remove ${a.original_name}`, onclick: async (e) => { e.target.disabled = true; try { draw((await call(`/api/saas/document-attachments/${encodeURIComponent(a.id)}`, { method: 'DELETE' })).attachments); status.textContent = 'Removed.'; } catch (err) { status.textContent = err.message; e.target.disabled = false; } } }))));
      if (!items.length) listEl.append(el('li', { class: 'pl-meta', text: 'No files yet.' }));
    };
    const kind = el('select', { 'aria-label': 'What the file is' });
    const input = el('input', { type: 'file', multiple: true, accept: 'image/jpeg,image/png,image/webp,image/heic,image/heif,application/pdf', 'aria-label': 'Choose photos or PDFs' });
    input.addEventListener('change', async () => {
      if (!input.files.length) return; const fd = new FormData(); fd.append('label', kind.value); [...input.files].slice(0, 10).forEach((f) => fd.append('files', f));
      status.textContent = 'Uploading…';
      try { draw((await call(`/api/saas/documents/${encodeURIComponent(id)}/attachments`, { method: 'POST', body: fd })).attachments); status.textContent = 'Added.'; } catch (err) { status.textContent = err.message; } finally { input.value = ''; }
    });
    box.append(el('h3', { text: 'Files' }), listEl, el('div', { class: 'pl-actions' }, kind, input), status);
    call(`/api/saas/documents/${encodeURIComponent(id)}/attachments`).then((d) => { labels = d.labels || {}; kind.replaceChildren(...Object.entries(labels).map(([v, t]) => el('option', { value: v, text: t }))); draw(d.attachments || []); })
      .catch((err) => { if (/not found/i.test(err.message)) box.remove(); else box.replaceChildren(el('h3', { text: 'Files' }), el('p', { class: 'pl-meta', text: err.message })); });
    return box;
  }
  function Finance(host, { api = defaultApi, founder = false } = {}) {
    const say = (t, bad = false) => { const p = host.querySelector('[data-fx-status]'); if (p) { p.textContent = t; p.dataset.tone = bad ? 'bad' : 'good'; } if (!bad) window.SPMotion?.toast?.(t); };
    const busy = async (btn, fn) => { if (btn) btn.disabled = true; try { await fn(); } catch (e) { say(e.message, true); } finally { if (btn && btn.isConnected) btn.disabled = false; } };
    const post = (p, b, m = 'POST') => api(p, { method: m, body: JSON.stringify(b || {}) });
    const receiptKeys = new Map();
    async function command(path, revisionOrBody) {
      const payload = typeof revisionOrBody === 'number' ? { revision: revisionOrBody } : revisionOrBody;
      const encoded = JSON.stringify(payload);
      const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(encoded));
      const signature = path+'@'+Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
      let entry = receiptKeys.get(signature);
      if (entry?.pending) return entry.pending;
      if (!entry) {
        entry = { key: crypto.randomUUID(), pending: null };
        receiptKeys.set(signature, entry);
      }
      entry.pending = Promise.resolve().then(() => api(path, {
        method: 'POST', headers: { 'Idempotency-Key': entry.key }, body: encoded,
      })).then(result => {
        receiptKeys.delete(signature);
        return result;
      }, error => {
        if (error.definitiveRefusal) receiptKeys.delete(signature);
        if (error.payload?.code==='C02_CORRECTION_UNISSUED_INVOICE') error.message=ct('unissuedCorrection',error.message);
        if (error.payload?.code==='C02_APPROVAL_WITHDRAWAL_REVIEW') error.message=ct('withdrawReview',error.message);
        if (error.payload?.code==='C02_APPROVAL_EVIDENCE_REVIEW') error.message=ct('withdrawEvidence',error.message);
        if (error.payload?.reason==='reviewed_total_mismatch') error.message=ct('reviewedTotalMismatch',error.message);
        else entry.pending = null;
        throw error;
      });
      return entry.pending;
    }

    const body = () => { let b = host.querySelector('[data-fx-body]'); const n = el('div', { 'data-fx-body': '' }); if (b) b.replaceWith(n); else host.append(n); return n; };
    const section = (title, ...kids) => {
      for (const child of kids) if (child?.classList?.contains('au-tablewrap')) child.setAttribute('aria-label', title);
      return el('section', { class: 'portal-panel fx-panel' }, el('h2', { text: title }), ...kids);
    };
    const empty = (t) => el('p', { class: 'portal-empty', text: t });
    const note = (t) => el('p', { class: 'sx-source', text: t });
    const table = (cols, rows, emptyText = 'Nothing yet.') => {
      if (!rows?.length) return empty(emptyText);
      return el('div', { class: 'au-tablewrap', tabindex: '0', role: 'region', 'aria-label': 'Finance records' }, el('table', { class: 'au-table' }, el('thead', {}, el('tr', {}, cols.map(([, h]) => el('th', { scope: 'col', text: h })))),
        el('tbody', {}, rows.map((r) => el('tr', {}, cols.map(([k, , f], i) => { const v = f ? f(r[k], r) : String(r[k] ?? ''); return i === 0 ? el('th', { scope: 'row' }, v) : el('td', {}, v); }))))));
    };
    let renderRevision=0;
    const documentReads=new WeakMap();
    const workspaceCurrent=()=>window.SuperProUI?.currentWorkspace?.() || (()=>true);
    async function render(view, arg) {
      const revision=++renderRevision, current=workspaceCurrent();
      host.dataset.fxView = view;
      if (!host.querySelector('[data-fx-status]')) host.append(el('p', { class: 'portal-note pl-status', role: 'status', 'aria-live': 'polite', 'data-fx-status': '' }));
      const b = body();
      const staging = view==='finsales' && arg ? el('div') : b;
      b.setAttribute('aria-busy','true');
      b.append(el('p', { class: 'pl-meta', role:'status', text: 'Loading…' }));
      try {
        await R[view](staging,arg,current);
        if(!current() || revision!==renderRevision)return;
        if(staging!==b){
          b.replaceChildren(...staging.childNodes);
          b.querySelector('.fx-detail')?.scrollIntoView({block:'start'});
        }else b.querySelector(':scope > .pl-meta')?.remove();
      } catch (e) {
        if(current() && revision===renderRevision)b.replaceChildren(el('p',{class:'portal-note','data-tone':'bad',text:e.message}));
      } finally {
        b.removeAttribute('aria-busy');
      }
    }
    const setupNote = (o) => (o.seller.gst_status_set ? null : el('p', { class: 'portal-note', 'data-tone': 'bad' }, `Say whether your business is registered for ${o.seller.country && o.seller.country !== 'AU' ? (o.seller.tax_label || 'tax') : 'GST'} before issuing invoices: `, el('a', { href: '#' + HASH.fincompliance, text: 'Finance settings' }), '.'));

    // ---------------- line editor ----------------
    function linesEditor(lines, codes) {
      const box = el('div', { class: 'fx-lines' });
      const rows = [];
      const addRow = (l = {}) => {
        const d = el('input', { maxlength: '300', value: l.description || '', 'aria-label': 'Item description' });
        const q = el('input', { type: 'number', min: '0.01', step: '0.01', value: String(l.quantity ?? 1), 'aria-label': 'Quantity' });
        const u = el('input', { type: 'number', min: '0', step: '0.01', value: l.unit_cents !== undefined ? (l.unit_cents / 100).toFixed(2) : '', 'aria-label': 'Unit price' });
        const t = el('select', { 'aria-label': 'Tax code' }, Object.entries(codes).map(([k, v]) => el('option', { value: k, text: v, selected: (l.tax_code || 'GST') === k || null })));
        const rm = el('button', { type: 'button', class: 'portal-button', text: 'Remove', onclick: () => { const i = rows.indexOf(r); rows.splice(i, 1); row.remove(); } });
        const row = el('div', { class: 'fx-line' }, d, q, u, t, rm); const r = { d, q, u, t };
        rows.push(r); box.append(row);
      };
      (lines?.length ? lines : [{}]).forEach(addRow);
      const add = el('button', { type: 'button', class: 'portal-button', text: 'Add item', onclick: () => addRow() });
      return { node: el('div', {}, el('div', { class: 'fx-line fx-line-head', 'aria-hidden': 'true' }, el('span', { text: 'Description' }), el('span', { text: 'Qty' }), el('span', { text: 'Unit price' }), el('span', { text: 'Tax' }), el('span')), box, add), value: () => rows.map((r) => ({ description: r.d.value.trim(), quantity: Number(r.q.value), unit_price: Number(r.u.value || 0), tax_code: r.t.value })).filter((r) => r.description) };
    }

    const R = {
      // ---------------- sales documents ----------------
      async finsales(b, openId, current=workspaceCurrent()) {
        const documentLoad=openId ? readDocument(openId).then(document=>({document}),error=>({error})) : null;
        const [o, d] = await Promise.all([api('/api/saas/finance/hub'), api('/api/saas/finance/documents')]);
        if(!current())return;
        const c = o.counts;
        b.append(setupNote(o) || '', el('div', { class: 'au-stats' },
          el('div', { class: 'pl-stage' }, el('b', { text: String(c.invoices_unpaid) }), el('span', { text: 'Invoices unpaid' }), el('small', { text: `${c.overdue} overdue` })),
          el('div', { class: 'pl-stage' }, el('b', { text: $(Object.values(o.aged).reduce((s, v) => s + v, 0)) }), el('span', { text: 'Owed to you' }), el('small', { text: `${$(o.aged.d31_60 + o.aged.d61_90 + o.aged.d90_plus)} over 30 days` })),
          el('div', { class: 'pl-stage' }, el('b', { text: String(c.quotes_open + c.estimates_open) }), el('span', { text: 'Quotes and estimates open' })),
          el('div', { class: 'pl-stage' }, el('b', { text: String(c.credit_notes_waiting + c.refunds_waiting) }), el('span', { text: 'Waiting for approval' }), el('small', { text: 'Credit notes and refunds' }))));
        const detail = el('div', { class: 'fx-detail', 'aria-live': 'polite' });
        b.append(...[creator(o, detail), draftFromJob(o, detail)].filter(Boolean));
        const kinds = [['', 'All'], ['quote', 'Quotations'], ['estimate', 'Estimates'], ['deposit', 'Deposits'], ['invoice', 'Invoices'], ['credit_note', 'Adjustment notes']];
        const filter = el('select', { id: nid(), onchange: () => draw() }, kinds.map(([k, t]) => el('option', { value: k, text: t })));
        const list = el('div');
        const draw = () => list.replaceChildren(table([['number', 'Number', (v, r) => v || 'Not numbered yet'], ['kind', 'Type', (v) => KIND[v]], ['title', 'For'], ['customer', 'Customer'], ['status', 'Status', (v) => chip(v)], ['total_cents', 'Total', (v) => $(v)], ['money', 'Owing', (v) => (v ? $(v.owing_cents) : '')], ['id', '', (id) => el('button', { type: 'button', class: 'portal-button', text: 'Open', onclick: () => showDoc(id, detail, o) })]], d.documents.filter((x) => !filter.value || x.kind === filter.value), 'No documents yet. Create one above.'));
        draw();
        b.append(section('Documents', field('Show', filter), list, el('p', { class: 'pl-actions' }, el('a', { class: 'portal-button', href: '/api/saas/finance/reports/documents.csv', text: 'Download all as CSV' }))), detail);
        if (openId) await showDoc(openId, detail, o, documentLoad, current);
      },
      // ---------------- payments and refunds ----------------
      async finpayments(b) {
        const [rc, rf] = await Promise.all([api('/api/saas/finance/receipts'), api('/api/saas/finance/refunds')]);
        const refundForm = (r) => { const a = el('input', { type: 'number', min: '0.01', step: '0.01', max: ((r.amount_cents - (r.refunded_cents || 0)) / 100).toFixed(2), 'aria-label': 'Refund amount' }); const why = el('input', { maxlength: '500', 'aria-label': 'Reason for the refund', placeholder: 'Reason' }); return el('details', {}, el('summary', { text: 'Refund' }), el('form', { class: 'fx-inline', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { const x = await post(`/api/saas/finance/payments/${encodeURIComponent(r.id)}/refund`, { amount: Number(a.value), reason: why.value.trim() }); say(x.message); render('finpayments'); }); } }, a, why, el('button', { type: 'submit', class: 'portal-button', text: 'Request refund' }))); };
        b.append(section('Receipts', note('A receipt is created when a payment is received. Card payments are confirmed by your payment provider before they show here.'), table([['receipt_no', 'Receipt'], ['paid_at', 'Paid', day], ['customer', 'From'], ['job', 'For', (v, r) => `${v}${r.invoice_number ? ' (' + r.invoice_number + ')' : ''}`], ['amount_cents', 'Amount', (v) => $(v)], ['refunded_cents', 'Refunded', (v) => (v ? $(v) : '')], ['method', 'How', (v, r) => v || r.provider], ['id', '', (id, r) => el('span', { class: 'pl-actions' }, el('a', { class: 'portal-button', href: `/api/saas/finance/receipts/${encodeURIComponent(id)}/print`, target: '_blank', rel: 'noopener', text: 'Print' }), r.status === 'paid' && r.amount_cents > (r.refunded_cents || 0) ? refundForm(r) : null)]], rc.receipts, 'No payments received yet.')));
        const done = (r) => { const ref = el('input', { maxlength: '80', 'aria-label': 'Bank or PayPal reference', placeholder: 'Reference' }); return el('form', { class: 'fx-inline', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { await post(`/api/saas/finance/refunds/${encodeURIComponent(r.id)}/complete`, { reference: ref.value.trim() }); say('Refund recorded.'); render('finpayments'); }); } }, ref, el('button', { type: 'submit', class: 'portal-button primary', text: 'Mark refunded' })); };
        b.append(section('Refunds', note('Refunds of card payments go back through your own Stripe account after approval. Bank and PayPal refunds are approved here, paid back by you, then marked done.'), table([['created_at', 'Requested', day], ['job', 'Job'], ['receipt_no', 'Payment'], ['amount_cents', 'Amount', (v) => $(v)], ['reason', 'Reason'], ['status', 'Status', (v) => chip(v)], ['id', '', (id, r) => (r.status === 'awaiting_manual' ? done(r) : r.status === 'pending_approval' ? el('a', { href: '#today/approvals', class: 'fx-link', text: 'Open approvals' }) : r.provider_ref || r.completed_reference || '')]], rf.refunds, 'No refunds.')));
      },
      // ---------------- reconciliation ----------------
      async finreconcile(b) {
        const d = await api('/api/saas/finance/reconciliation');
        const file = el('input', { type: 'file', accept: '.csv,text/csv', id: nid() });
        const imp = el('form', { class: 'fx-form', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { const f = file.files[0]; if (!f) throw new Error('Choose a CSV file from your bank.'); if (f.size > 900000) throw new Error('That file is too large. Export a shorter date range.'); const r = await post('/api/saas/finance/bank/import', { filename: f.name, csv: await f.text() }); say(`Imported ${r.added} line(s)${r.duplicates ? `, skipped ${r.duplicates} already imported` : ''}${r.errors.length ? `, ${r.errors.length} row(s) not understood` : ''}.`); render('finreconcile'); }); } }, field('Bank statement (CSV)', file, 'Most banks export Date, Description and Amount (or Debit and Credit) columns.'), el('div', { class: 'pl-actions' }, el('button', { type: 'submit', class: 'portal-button primary', text: 'Import statement' })));
        b.append(section('Import', imp, d.last_import ? note(`Last import ${when(d.last_import.created_at)} (${d.last_import.rows} line(s)).`) : null),
          el('div', { class: 'au-stats' }, ...[['unmatched', 'To reconcile'], ['matched', 'Matched to payments'], ['categorised', 'Categorised'], ['ignored', 'Ignored']].map(([k, t]) => el('div', { class: 'pl-stage' }, el('b', { text: String(d.counts[k]) }), el('span', { text: t })))));
        const act = (l) => {
          if (l.status !== 'unmatched') return el('button', { type: 'button', class: 'portal-button', text: 'Undo', onclick: (e) => busy(e.target, async () => { await post(`/api/saas/finance/bank/${l.id}/undo`); say('Line is back to reconcile.'); render('finreconcile'); }) });
          const s = l.suggestion || {}, best = (s.payments || [])[0];
          const cat = el('select', { 'aria-label': 'Category for ' + l.description }, d.categories.map((c) => el('option', { value: c, text: c, selected: s.category?.category === c || null })));
          return el('div', { class: 'fx-actions' },
            best ? el('button', { type: 'button', class: 'portal-button primary', text: `Match ${best.receipt_no || best.invoice_number || 'payment'}`, title: best.why.join('; '), onclick: (e) => busy(e.target, async () => { await post(`/api/saas/finance/bank/${l.id}/match`, { payment_id: best.payment_id }); say('Matched.'); render('finreconcile'); }) }) : null,
            cat, el('button', { type: 'button', class: 'portal-button', text: 'Save category', onclick: (e) => busy(e.target, async () => { const r = await post(`/api/saas/finance/bank/${l.id}/match`, { category: cat.value }); say(r.finance_entry_id ? 'Categorised and recorded as an expense.' : 'Categorised.'); render('finreconcile'); }) }),
            el('button', { type: 'button', class: 'portal-button', text: 'Ignore', onclick: (e) => busy(e.target, async () => { await post(`/api/saas/finance/bank/${l.id}/match`, { ignore: true, note: 'Ignored by staff' }); say('Ignored.'); render('finreconcile'); }) }));
        };
        const sug = (l) => { const s = l.suggestion || {}; const p = (s.payments || [])[0]; return el('div', { class: 'fx-sug' }, p ? el('span', { text: `Payment ${p.receipt_no || ''} ${p.job || ''}: ${p.why.join(', ')}` }) : null, s.category ? el('small', { text: `${s.category.category}: ${s.category.reason}` }) : null); };
        b.append(section('Bank lines', note(d.note), table([['posted_on', 'Date', day], ['description', 'Description'], ['amount_cents', 'Amount', (v) => $(v)], ['status', 'Status', (v, l) => [chip(v), l.category ? ' ' + l.category : '']], ['suggestion', 'Oprun suggests', (v, l) => (l.status === 'unmatched' ? sug(l) : '')], ['id', '', (id, l) => act(l)]], d.lines, 'Import a statement to start.')));
        if (d.recorded_not_in_bank.length) b.append(section('Recorded but not seen in the bank', note('These bank or manual payments were recorded more than 5 days ago and no bank line is matched to them yet.'), table([['paid_at', 'Recorded', day], ['job', 'Job'], ['receipt_no', 'Receipt'], ['amount_cents', 'Amount', (v) => $(v)], ['method', 'How']], d.recorded_not_in_bank)));
      },
      // ---------------- reports ----------------
      async finreports(b, range) {
        const t = new Date(), fy = t.getMonth() >= 6 ? t.getFullYear() : t.getFullYear() - 1;
        const from = el('input', { type: 'date', id: nid(), value: range?.from || `${fy}-07-01` }), to = el('input', { type: 'date', id: nid(), value: range?.to || t.toISOString().slice(0, 10) });
        const q = `?from=${encodeURIComponent(from.value)}&to=${encodeURIComponent(to.value)}`;
        const [pl, gst, aged, ins] = await Promise.all([api('/api/saas/finance/reports/pl' + q), api('/api/saas/finance/reports/gst' + q), api('/api/saas/finance/reports/aged'), api('/api/saas/finance/insights' + q)]);
        b.append(el('form', { class: 'fx-filters', onsubmit: (e) => { e.preventDefault(); render('finreports', { from: from.value, to: to.value }); } }, field('From', from), field('To', to), el('button', { type: 'submit', class: 'portal-button', text: 'Show' })));
        b.append(section('Summary', el('ul', { class: 'sx-list' }, ins.summary.points.map((p) => el('li', { text: p }))), note(ins.summary.basis)));
        const p = pl.report;
        b.append(section('Profit and loss', table([['category', 'Income'], ['amount_cents', 'Amount', (v) => $(v)]], p.income, 'No income recorded.'), table([['category', 'Expenses'], ['amount_cents', 'Amount', (v) => $(v)]], p.expenses, 'No expenses recorded.'), el('p', { class: 'fx-total' }, `Income ${$(p.total_income_cents)} · Expenses ${$(p.total_expenses_cents)} · ${p.profit_cents === null ? (window.OprunLocale?.t?.('c02.costing.unresolved',{}) ?? 'Profit unavailable: purchase-tax treatment is unresolved.') : (p.profit_cents >= 0 ? 'Profit ' : 'Loss ') + $(Math.abs(p.profit_cents))}`), note(p.note), el('p', { class: 'pl-actions' }, el('a', { class: 'portal-button', href: '/api/saas/finance/reports/pl.csv' + q, text: 'Download CSV' }))));
        const g = gst.report, auReport = !g.tax_label, TXL = g.tax_label || 'GST';
        if (!auReport) b.append(section(`${TXL} summary`, g.registered ? table([['k', 'Label'], ['v', 'Amount', (v) => v == null ? '—' : $(v)]], [{ k: `Sales (inc ${TXL})`, v: g.total_sales_cents }, { k: `${TXL} on sales`, v: g.tax_on_sales_cents }, { k: `${TXL} on purchases`, v: g.tax_on_purchases_cents }, { k: `Net ${TXL}`, v: g.net_tax_cents }]) : el('p', { text: g.note }), g.registered ? note(g.note) : null));
        else b.append(section('GST summary', g.registered ? table([['k', 'Label'], ['v', 'Amount', (v) => v == null ? '—' : $(v)]], [{ k: 'G1 Total sales (inc GST)', v: g.G1_total_sales_cents }, { k: 'G3 GST-free sales', v: g.G3_gst_free_sales_cents }, { k: '1A GST on sales', v: g['1A_gst_on_sales_cents'] }, { k: '1B Posted GST on purchases', v: g['1B_gst_on_purchases_cents'] }, { k: 'Net GST (1A less 1B)', v: g.net_gst_cents }]) : el('p', { text: g.note }), g.registered ? note(`${g.basis === 'cash' ? 'Cash' : 'Accrual'} basis, ${g.counts.sales} sale(s), ${g.counts.purchases} purchase(s). ${g.note}`) : null));
        if (g.costing_status) b.append(note(g.note));
        b.append(el('a', { class: 'portal-button', href: '/api/saas/finance/reports/gst.csv' + q, text: 'Download tax CSV' }));
        b.append(section('Owed to you', table([['k', 'Age'], ['v', 'Owing', (v) => $(v)]], [{ k: 'Not yet due', v: aged.report.buckets.current }, { k: '1 to 30 days overdue', v: aged.report.buckets.d1_30 }, { k: '31 to 60 days', v: aged.report.buckets.d31_60 }, { k: '61 to 90 days', v: aged.report.buckets.d61_90 }, { k: 'Over 90 days', v: aged.report.buckets.d90_plus }]), el('p', { class: 'pl-actions' }, el('a', { class: 'portal-button', href: '/api/saas/finance/reports/aged.csv', text: 'Download CSV' }))));
        b.append(section('Overdue: suggested follow-ups', table([['number', 'Invoice'], ['customer', 'Customer'], ['days_overdue', 'Days overdue'], ['owing_cents', 'Owing', (v) => $(v)], ['reminders_sent', 'Reminders sent'], ['recommendation', 'Suggestion'], ['document_id', '', (id) => el('a', { class: 'portal-button', href: '#' + HASH.finsales, onclick: () => { pendingOpen = id; }, text: 'Open' })]], ins.follow_ups, 'Nothing is overdue.'), note('Oprun suggestions from your records. Automatic customer reminders are set in Money > Payment settings.')));
        if (ins.discrepancies.length) b.append(section('Discrepancies found', el('ul', { class: 'sx-list' }, ins.discrepancies.map((x) => el('li', {}, chip(x.severity), ' ', x.message)))));
      },
      // ---------------- settings and compliance ----------------
      async fincompliance(b) {
        const [st, cr, au, ins] = await Promise.all([api('/api/saas/finance/settings'), api('/api/saas/finance/compliance'), api('/api/saas/finance/audit').catch(() => ({ events: null })), api('/api/saas/finance/insights')]);
        const s = st.settings, L = st.locale || { country: 'AU', currency: 'AUD' }, isAu = L.country === 'AU', T = isAu ? 'GST' : (st.rules?.tax?.label || 'Tax'), idLabel = st.rules?.tax?.id_label || 'Tax number';
        // T-169: outside Australia the business sets its own currency, tax number and rate; labels follow the country.
        const cur = el('input', { id: nid(), maxlength: '3', value: s.currency || L.currency || '', placeholder: 'e.g. GBP', style: 'text-transform:uppercase' });
        const taxNo = el('input', { id: nid(), maxlength: '40', value: s.tax_number || st.seller?.tax_number || '' });
        const rate = el('input', { type: 'number', id: nid(), min: '0', max: '50', step: '0.01', value: s.tax_rate !== null && s.tax_rate !== undefined ? String(Math.round(s.tax_rate * 10000) / 100) : (st.rules?.gst?.rate ? String(Math.round(st.rules.gst.rate * 10000) / 100) : '') });
        const reg = el('select', { id: nid() }, el('option', { value: '', text: 'Choose', selected: s.gst_registered === null || null }), el('option', { value: '1', text: `Yes, registered for ${T}`, selected: s.gst_registered === 1 || null }), el('option', { value: '0', text: 'No, not registered', selected: s.gst_registered === 0 || null }));
        const inc = check(`Prices I enter include ${T}`, { checked: s.prices_include_gst === 1 });
        const basis = el('select', { id: nid() }, [['cash', 'Cash (when paid)'], ['accrual', 'Accrual (when invoiced)']].map(([k, t]) => el('option', { value: k, text: t, selected: s.accounting_basis === k || null })));
        const per = el('select', { id: nid() }, [['quarterly', 'Quarterly'], ['monthly', 'Monthly'], ['annual', 'Annual']].map(([k, t]) => el('option', { value: k, text: t, selected: s.bas_period === k || null })));
        const valid = el('input', { type: 'number', id: nid(), min: '1', max: '365', value: String(s.quote_valid_days) }), dep = el('input', { type: 'number', id: nid(), min: '0', max: '100', value: String(s.deposit_percent) });
        const foot = el('textarea', { id: nid(), rows: '2', maxlength: '600', text: s.footer_note || '' });
        const form = el('form', { class: 'fx-form', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { if (reg.value === '') throw new Error(`Choose whether the business is registered for ${T}.`); await post('/api/saas/finance/settings', { gst_registered: reg.value === '1', prices_include_gst: inc.querySelector('input').checked, accounting_basis: basis.value, bas_period: per.value, quote_valid_days: Number(valid.value), deposit_percent: Number(dep.value), footer_note: foot.value.trim() || null, ...(isAu ? {} : { currency: cur.value.trim().toUpperCase() || null, tax_number: taxNo.value.trim() || null, tax_rate_percent: rate.value === '' ? null : Number(rate.value) }) }, 'PUT'); say('Finance settings saved.'); render('fincompliance'); }); } },
          isAu ? field('Registered for GST?', reg, 'Registered businesses issue tax invoices showing GST. Check with the ATO or your tax agent if unsure.') : field(`Registered for ${T}?`, reg, `Check with your tax authority or accountant if unsure.`), inc,
          isAu ? null : field('Currency you invoice in', cur, 'Three-letter code, for example GBP, USD, EUR, NZD.'), isAu ? null : field(idLabel, taxNo, 'Shown on your invoices when you are registered.'), isAu ? null : field(`${T} rate (%)`, rate, (st.rules?.tax?.notes || [])[0] || 'The standard rate is filled in where Oprun knows it. Change it if a different rate applies to your sales.'),
          field(isAu ? 'GST reporting basis' : 'Reporting basis', basis), isAu ? field('BAS period', per) : field('Reporting period', per), field('Quotations valid for (days)', valid), field('Usual deposit (%)', dep), field('Invoice footer (payment terms, bank details shown elsewhere)', foot),
          el('div', { class: 'pl-actions' }, el('button', { type: 'submit', class: 'portal-button primary', text: 'Save finance settings' })));
        b.append(section('Finance settings', form, note(isAu ? `ABN on your invoices: ${st.seller.abn || 'not set'} (change it in Setup > Brand & Settings).` : `Invoices are in ${L.currency || 'your currency'} and follow the general rules for ${L.country}. Oprun is not a tax adviser: confirm rates and invoice rules locally.`)));
        if (st.can_confirm_timezone) {
          const timezone = el('input', { id:nid(), value:st.organisation_timezone.configured, required:true, maxlength:100, dir:'ltr' });
          const confirmed = st.organisation_timezone.owner_confirmed;
          const timezoneForm = el('form', { class:'fx-form', onsubmit:event => {
            event.preventDefault();
            busy(event.submitter,async () => {
              await post('/api/saas/finance/settings',{ action:'confirm_organisation_timezone',timezone:timezone.value.trim() },'PUT');
              say('Organisation time zone confirmed.');
              render('fincompliance');
            });
          } },field('IANA time zone',timezone,'For example, Australia/Sydney or America/New_York. This setting controls quotation validity dates.'),
          note(confirmed ? 'Owner-confirmed time zone' : 'Configured time zone awaiting owner confirmation'),
          el('button',{ type:'submit',class:'portal-button',text:'Confirm organisation time zone' }));
          b.append(section('Organisation time zone',timezoneForm));
        }
        b.append(section('Compliance review', el('ul', { class: 'fx-review' }, cr.items.map((i) => el('li', {}, chip(i.status, i.status === 'ok' ? 'OK' : i.status === 'action' ? 'Action needed' : 'Review'), el('b', { text: ' ' + i.area + ': ' }), i.text, i.fix ? el('small', { text: ' ' + i.fix }) : null))), note(cr.disclaimer),
          el('details', {}, el('summary', { text: `Rules used (ruleset ${cr.ruleset.id}, reviewed ${cr.ruleset.reviewed_at})` }), el('ul', { class: 'sx-list' }, cr.ruleset.sources.map((x) => el('li', {}, el('a', { href: x.url, target: '_blank', rel: 'noopener', text: x.topic })))), note(cr.ruleset.reviewed_by))));
        const flags = ins.flags.filter((f) => f.status === 'open');
        const resolve = (f) => { const n = el('input', { maxlength: '300', 'aria-label': 'What you found', placeholder: 'What you found' }); return el('form', { class: 'fx-inline', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { await post(`/api/saas/finance/flags/${f.id}`, { status: e.submitter?.value || 'resolved', note: n.value.trim() }); say('Flag closed.'); render('fincompliance'); }); } }, n, el('button', { type: 'submit', class: 'portal-button', value: 'resolved', text: 'Resolved' }), el('button', { type: 'submit', class: 'portal-button', value: 'dismissed', text: 'Not a problem' })); };
        b.append(section('Flagged for checking', table([['severity', 'Level', (v) => chip(v)], ['message', 'What Oprun noticed'], ['created_at', 'Since', day], ['id', '', (id, f) => resolve(f)]], flags, 'Nothing flagged.'), note('Flags are Oprun checks on your records (unusual refunds, many manual payments, mismatched totals, changes made overnight). They are prompts to look, not findings.')));
        b.append(section('Audit trail', au.events ? table([['created_at', 'When', when], ['user_name', 'Who', (v, r) => v || (r.user_id ? 'Staff member' : 'System')], ['action', 'What', (v) => v.replace(/^(finance|payment|invoice)\./, '').replace(/_/g, ' ')], ['entity_type', 'Record']], au.events.slice(0, 100), 'No finance activity yet.') : note('Only owners and admins can see the finance audit trail.')));
      },
      // ---------------- plan change ----------------
      async finplan(b) {
        const d = await api('/api/saas/finance/plan-changes');
        const sel = el('select', { id: nid() }, d.plans.map((p) => el('option', { value: p.id, text: `${p.name}: ${$(p.monthly_fee_cents)} a month plus GST` })));
        const out = el('div', { 'aria-live': 'polite' });
        const quote = async () => { const q = await api('/api/saas/finance/plan-change/quote?plan=' + encodeURIComponent(sel.value)).catch((e) => ({ ok: false, error: e.message })); out.replaceChildren(q.ok ? el('div', {}, el('p', { text: q.explanation }), el('button', { type: 'button', class: 'portal-button primary', text: q.kind === 'upgrade' ? `Upgrade to ${q.to.name}` : `Change to ${q.to.name}`, onclick: (e) => busy(e.target, async () => { const r = await post('/api/saas/finance/plan-change', { plan_id: sel.value }); say(r.scheduled ? `Plan change scheduled for ${day(r.effective_at)}.` : `You are now on ${r.to.name}.`); render('finplan'); }) })) : el('p', { text: q.error })); };
        sel.addEventListener('change', quote);
        b.append(section('Choose a plan', field('Plan', sel), out), section('Plan changes', table([['created_at', 'Requested', day], ['from_plan', 'From'], ['to_plan', 'To'], ['kind', 'Type'], ['effective_at', 'Starts', day], ['proration_cents', 'Prorated charge', (v) => (v ? $(v) + ' + GST' : '')], ['status', 'Status', (v) => chip(v)], ['id', '', (id, c) => (c.status === 'scheduled' ? el('button', { type: 'button', class: 'portal-button', text: 'Cancel', onclick: (e) => busy(e.target, async () => { await post(`/api/saas/finance/plan-change/${id}/cancel`); say('Scheduled change cancelled.'); render('finplan'); }) }) : '')]], d.changes, 'No plan changes yet.')));
        quote();
      }
    };
    let pendingOpen = null;
    R.finsales = ((orig) => async (b, id) => { const x = id || pendingOpen; pendingOpen = null; return orig(b, x); })(R.finsales);

    function creator(o, detail) {
      // MB-22 (D-090): quotes are made in Work → Quotes (each one is the formal quotation); Money makes invoices only.
      const kind = el('select', { id: nid() }, [['invoice', 'Tax invoice'], ['deposit', 'Deposit invoice']].map(([k, t]) => el('option', { value: k, text: t })));
      const title = el('input', { id: nid(), maxlength: '240', required: true });
      const cust = el('select', { id: nid() }, el('option', { value: '', text: 'No customer' }), o.customers.map((c) => el('option', { value: c.id, text: c.name })));
      const jobSel = el('select', { id: nid() }, el('option', { value: '', text: 'Choose the job' }), o.jobs.map((j) => el('option', { value: j.id, text: `${j.title}${j.has_invoice ? ' (has an invoice)' : ''}` })));
      const lines = linesEditor([], o.tax_codes);
      const jobWrap = field('Job', jobSel, 'Invoices are linked to a job so payments and the balance are tracked.');
      const sync = () => { jobWrap.hidden = !['invoice', 'deposit'].includes(kind.value); };
      kind.addEventListener('change', sync);
      jobSel.addEventListener('change', () => { const j = o.jobs.find((x) => x.id === jobSel.value); if (j && !title.value) title.value = j.title; if (j?.customer_id) cust.value = j.customer_id; });
      const form = el('form', { class: 'fx-form', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { const ls = lines.value(); if (!ls.length) throw new Error('Add at least one item with a description.'); const r = await post('/api/saas/finance/documents', { kind: kind.value, title: title.value.trim(), customer_id: cust.value || null, work_order_id: jobWrap.hidden ? null : jobSel.value || null, lines: ls }); say(`${KIND[r.document.kind]} saved as a draft.`); render('finsales', r.document.id); }); } },
        el('div', { class: 'fx-grid' }, field('Type', kind), field('Title', title), field('Customer', cust), jobWrap), el('div', { class: 'fx-field' }, el('span', { class: 'fx-label', text: 'Items' }), lines.node), note(o.seller.gst_registered ? (o.seller.prices_include_gst ? 'Unit prices include GST.' : 'Unit prices exclude GST; GST is added.') : 'Not registered for GST: no GST is added.'),
        el('div', { class: 'pl-actions' }, el('button', { type: 'submit', class: 'portal-button primary', text: 'Save draft' })));
      sync();
      return el('details', { class: 'portal-panel fx-panel' }, el('summary', { text: 'New invoice or deposit invoice' }), el('p', { class: 'portal-note', 'data-quotes-moved': '' }, 'Quotes are made in ', el('a', { href: '#work/quotes', text: 'Work → Quotes' }), '. Each one appears here as a formal quotation with its number.'), form);
    }
    function draftFromJob(o, detail) {
      const done = o.jobs.filter(j => !j.has_invoice && (j.billing_kind ? j.commercial_fulfilment_resolved : Boolean(j.completed_at)));
      if (!done.length) return null;
      const sel = el('select', { id: nid() }, done.map((j) => el('option', { value: j.id, text: j.title })));
      return section('Completed jobs without an invoice', el('form', { class: 'fx-inline', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { const job=done.find(j=>j.id===sel.value), path=`/api/saas/finance/jobs/${sel.value}/draft-invoice`; const r=job.billing_kind?await command(path,job.commercial_revision):await post(path); say('Draft invoice prepared by Oprun. Check every line before approving.'); render('finsales', r.invoice_id || r.document.id); }); } }, field('Job', sel), el('button', { type: 'submit', class: 'portal-button', text: 'Prepare invoice draft' })), note('Oprun copies the quotation lines, or the hours, rate and materials on the job. You check and approve it.'));
    }

    const ct = (key, fallback) => window.OprunLocale?.t?.('c02.operations.' + key, {}) ?? fallback;
    const exactScaled = (input, scale, allowedPlaces=scale) => {
      const normalized=input.trim().replace(/[٠-٩]/g,digit=>String(digit.charCodeAt(0)-0x660))
        .replace(/[۰-۹]/g,digit=>String(digit.charCodeAt(0)-0x6f0))
        .replace(/[०-९]/g,digit=>String(digit.charCodeAt(0)-0x966)).replace('٫','.');
      if (!/^\d+(?:\.\d+)?$/.test(normalized) || normalized.length>24) return null;
      const [whole,fraction='']=normalized.split('.');
      if (fraction.length>allowedPlaces || (fraction.length>scale && /[1-9]/.test(fraction.slice(scale)))) return null;
      const result=BigInt(whole)*10n**BigInt(scale)+BigInt(fraction.slice(0,scale).padEnd(scale,'0') || '0');
      return result<=BigInt(Number.MAX_SAFE_INTEGER) ? Number(result) : null;
    };
    const decimal = (value, scale, trim=false) => {
      const digits=String(value).padStart(scale+1,'0');
      if (!scale) return digits;
      const fraction=trim ? digits.slice(-scale).replace(/0+$/,'') : digits.slice(-scale);
      return digits.slice(0,-scale)+(fraction ? '.'+fraction : '');
    };
    const currencyPlaces = code => new Intl.NumberFormat('en',{ style:'currency',currency:code }).resolvedOptions().maximumFractionDigits;
    // Finance stores hundredths. A currency with three decimal places can
    // display the third digit, but this ledger cannot store nonzero mills.
    const displayLedger = (value, code) => {
      const places=currencyPlaces(code);
      const amount=places===0 && BigInt(value)%100n===0n ? decimal(BigInt(value)/100n,0) : decimal(value,2)+(places===3?'0':'');
      return amount+' '+code;
    };

    function quoteOperations(doc, refresh, act, linkOut) {
      if (!doc.commercial) return null;
      const ops = '/api/saas/pipeline/commercial-operations';
      const tr = ct;
      const panel = section(tr('order', 'Commercial order'));
      const controls = el('div', { class: 'pl-actions' });
      panel.append(controls);
      if (doc.stored_status === 'sent' && doc.issued_at) {
        const evidence = el('textarea', { maxlength: '3000' });
        panel.append(field(tr('acceptance', 'Customer acceptance evidence'), evidence));
        controls.append(act(tr('accept', 'Record acceptance'), async () => {
          await post(`/api/saas/business-hub/quote/${doc.id}/accept`, {revision:doc.revision,evidence:evidence.value});
          refresh();
        }), act(tr('localLink', 'Create local acceptance link'), async () => {
          const result = await post(`/api/saas/pipeline/quotes/${doc.id}/send`, {revision:doc.revision,channels:[],local_only:true});
          const url = new URL(result.url);
          linkOut.replaceChildren(el('a', { href: url.href, text: url.href, target: '_blank', rel: 'noopener noreferrer' }));
        }));
      }
      if (!doc.commercial.order_id && doc.stored_status === 'accepted') {
        if (doc.issued_at) controls.append(act(tr('create', 'Create order draft'), async () => {
          await command(ops,{action:'draft',quoteId:doc.id,quoteRevision:doc.revision});
          refresh();
        }));
        else panel.append(note(tr('reissue', 'Create and issue a new quotation, then obtain fresh acceptance.')));
      }
      if (!doc.commercial.order_id) return panel;
      controls.append(act(tr('open', 'Open order'), async () => {
        const { order, lines, cases, bookings=[], correction=[], replacement_options=[], billing_status, service_job } = await api('/api/saas/pipeline/commercial-orders/' + encodeURIComponent(doc.commercial.order_id));
        const revision = {expectedRevision:order.revision};
        const orderAction = (action, data = {}) => command(ops,{action,...revision,...data});
        const body = el('div', { class: 'fx-panel' }, el('p', { text: tr('state.'+order.state, order.state.replaceAll('_',' ')) }));
        if (service_job) body.append(el('p',{text:service_job.completed_at
          ? tr('serviceJobComplete','Linked service job completed')
          : tr('serviceJobPending','Linked service job still needs completion')}),
          el('a',{href:'#work/jobs?job='+encodeURIComponent(service_job.work_order_id),text:tr('linkedJob','Open linked service job')}));
        if (billing_status) body.append(note(tr('anchorReview','Finance must review the missing billing work order.')));
        if (order.state === 'draft') {
          const [plan, stock] = await Promise.all([api('/api/saas/workspace-configuration'), api('/api/saas/stock')]);
          const items = stock.items.filter(item => item.held_atoms !== undefined);
          const activities = plan.configuration?.activities ?? [];
          const select = options => el('select', {}, options.map(([v,text]) => el('option', {value:v,text})));
          const inputs = doc.lines.filter(line => line.id).map(line => {
            const type = select([['service',tr('service','Service')],['product',tr('product','Product')]]);
            const activity = select([['',tr('choose','Choose')],...activities.map(a=>[a.key,a.label || a.key])]);
            const item = select([['',tr('choose','Choose')],...items.map(i=>[i.id,i.name+' · '+(i.location?.label || tr('unassignedPool','No assigned stock location'))])]);
            item.disabled = true;
            type.addEventListener('change',()=>{item.disabled = type.value !== 'product';});
            body.append(el('fieldset', {}, el('legend',{text:line.description}), field(tr('type','Line type'),type),
              field(tr('activity','Approved activity'),activity),field(tr('stock','Enrolled stock item'),item)));
            return {line,type,activity,item};
          });
          if (inputs.length && activities.length) body.append(act(tr('confirm','Confirm order and reserve stock'),async () => {
            const bindings = inputs.map(({line,type,activity,item})=>{
              const selected=activities.find(a=>a.key===activity.value);
              if (!selected || (type.value==='product' && !item.value)) throw new Error(tr('selectBinding','Select an approved activity and enrolled stock for every product line.'));
              return {lineId:line.id,kind:type.value,...(type.value==='product' && {itemId:item.value}),
                attribution:{revision:plan.revision,activityId:selected.key,packId:selected.pack_key}};
            });
            await orderAction('confirm',{orderId:order.id,quoteRevision:doc.revision,bindings});
            refresh();
          },true));
        } else {
          const mutable = ['confirmed','reserved','partially_fulfilled'].includes(order.state);
          if (mutable && !order.billing_job_id && lines.some(line=>line.kind==='service')) {
            const booking = el('select',{},...bookings.map(b=>el('option',{value:b.id,text:b.title+' · '+when(b.start_at)})));
            body.append(field(tr('booking','Eligible service booking'),booking,bookings.length?null:tr('noBooking','No eligible booking exists for this quotation.')),bookings.length ? act(tr('bind','Link service booking'),async () => {
              await orderAction('bind_service',{orderId:order.id,bookingId:booking.value}); refresh();
            }) : null);
          }
          for (const line of lines) {
            const row=el('fieldset',{},el('legend',{text:line.description}),
              el('p',{text:line.kind==='product'?tr('product','Product'):tr('service','Service')}));
            if (line.stock_location) row.append(el('p',{text:tr('stockLocation','Stock location')+' · '+line.stock_location.label}));
            for (const [label,atoms] of [['ordered',line.qty_atoms],['reserved',line.held_atoms],['delivered',line.fulfilled_atoms],['cancelled',line.cancelled_atoms]]) {
              row.append(el('p',{text:tr(label,label)+ ' · ' + String(atoms/1000000) + ' ' + line.unit}));
            }
            if (mutable && line.fulfilled_atoms+line.cancelled_atoms<line.qty_atoms) {
              if (line.kind==='product') {
                const qty=el('input',{inputmode:'decimal'});
                row.append(field(tr('quantity','Quantity'),qty), ...[['hold','reserve','Reserve'],['fulfil_product','deliver','Record delivery'],['cancel','cancelQty','Cancel quantity']].map(([action,key,label])=>
                  act(tr(key,label),async ()=>{await orderAction(action,{lineId:line.id,quantity:qty.value.trim()});refresh();})));
              } else row.append(act(tr('serviceDone','Record completed service'),async ()=>{
                await orderAction('fulfil_service',{lineId:line.id});refresh();
              }),act(tr('cancelService','Cancel service remainder'),async ()=>{
                await orderAction('cancel_remainder',{orderId:order.id,lineId:line.id});refresh();
              }));
            }
            body.append(row);
          }
          if (mutable) body.append(act(tr('cancelRest','Cancel all remaining quantities'),async ()=>{
            if (!await window.oprunActionDialog({
        title:tr('cancelRest','Cancel all remaining quantities'),
        message:tr('cancelConfirm','Cancel remaining quantities and release their reservations?'),
        submitLabel:tr('cancelRest','Cancel all remaining quantities')
      })) return;
            await orderAction('cancel_remainder',{orderId:order.id});refresh();
          }));
          if (order.billing_job_id && ['fulfilled','partially_fulfilled_remainder_cancelled'].includes(order.state)) {
            body.append(act(tr('draftInvoice','Prepare consolidated invoice'),async ()=>{
              const result=await command(`/api/saas/finance/jobs/${order.billing_job_id}/draft-invoice`,order.revision);
              render('finsales',result.invoice_id);
            }));
          }
        }
        for (const link of correction) {
          body.append(note(`${ct('correctionRecorded','Recorded correction')} · ${link.original_order_id} → ${link.replacement_order_id} · ${when(link.recorded_at)}`));
        }
        if (replacement_options.length) {
          const replacement = el('select',{},...replacement_options.map(item=>el('option',{value:item.id,text:item.title})));
          const preview = el('div');
          body.append(field(ct('replacementOrder','Replacement order'),replacement),act(ct('reviewReplacement','Review replacement'),async ()=>{
            const candidate=await api('/api/saas/pipeline/commercial-orders/'+encodeURIComponent(replacement.value));
            const instructions=note(ct('correctionInstructions','Link only cancelled quantities. Review both orders and enter each quantity in its displayed unit.'));
            const fields=lines.filter(line=>line.cancelled_atoms>0).map(line=>{
              const select=el('select',{},el('option',{value:'',text:ct('leaveUnlinked','Leave unlinked')}),...candidate.lines
                .filter(other=>other.kind===line.kind && other.unit===line.unit && other.currency===line.currency)
                .map(other=>el('option',{value:other.id,text:other.description+' · '+decimal(BigInt(other.qty_atoms)-BigInt(other.cancelled_atoms),6,true)+' '+other.unit})));
              const atoms=el('input',{inputmode:'decimal'});
              return {line,select,atoms,element:el('fieldset',{},el('legend',{text:line.description+' · '+decimal(line.cancelled_atoms,6,true)+' '+line.unit+' · '+ct('cancelledQuantity','Cancelled quantity')}),
                field(ct('replacementLine','Replacement line'),select),field(ct('correctedQuantity','Corrected quantity')+' ('+line.unit+')',atoms))};
            });
            const reason=el('input',{maxlength:'500'});
            preview.replaceChildren(instructions,...fields.map(item=>item.element),field(ct('correctionReason','Correction reason'),reason),act(ct('recordCorrection','Record correction'),async ()=>{
              const mappings=fields.filter(item=>item.select.value).map(item=>{
                const atoms=exactScaled(item.atoms.value,6);
                if (!atoms || atoms>Number(item.line.cancelled_atoms)) throw new Error(ct('invalidQuantity','Enter a positive decimal quantity with up to six places.'));
                return {originalLineId:item.line.id,replacementLineId:item.select.value,atoms};
              });
              if (!mappings.length || !reason.value.trim()) throw new Error(ct('invalidCorrection','Select at least one mapping and enter a reason.'));
              await orderAction('link_correction',{orderId:order.id,replacementId:candidate.order.id,
                replacementRevision:candidate.order.revision,mappings,reason:reason.value.trim()});
              refresh();
            }));
          }),preview);
        }
        const discountedLines = lines.filter(line=>line.discount_cents>0 && line.fulfilled_atoms>0);
        if (order.billing_job_id && ['fulfilled','partially_fulfilled_remainder_cancelled'].includes(order.state) && discountedLines.length) {
          const currency=discountedLines[0].currency;
          const places=currencyPlaces(currency);
          const reason=el('input',{maxlength:'500'}), total=el('input',{inputmode:'decimal'});
          const allocations=discountedLines.map(line=>({line, input:el('input',{inputmode:'decimal'})}));
          body.append(el('details',{},el('summary',{text:ct('reviewFixedDiscounts','Review fixed discounts')}),
            note(ct('allocationInstructions','Enter amounts in the displayed currency. Review the delivered quantity and total. Prior bills and deposits require separate Finance review.')),
            ...allocations.map(({line,input})=>field(`${line.description} · ${decimal(line.fulfilled_atoms,6,true)} ${line.unit} · ${ct('unitPrice','Unit price')}: ${displayLedger(line.unit_cents,line.currency)} · ${ct('originalDiscount','Original discount')}: ${displayLedger(line.discount_cents,line.currency)} · ${ct('discountAllocation','Discount allocation')}`,input)),
            field(ct('reviewedInvoiceTotal','Reviewed invoice total including tax')+' ('+currency+')',total),field(ct('allocationReason','Reason for this allocation'),reason),act(ct('confirmAllocation','Confirm allocation and create draft'),async ()=>{
              const reviewed=exactScaled(total.value,2,places);
              const reviewedAllocations=allocations.map(({line,input})=>({line_id:line.id,discount_minor:exactScaled(input.value,2,places)}));
              if (reviewed===null || reviewedAllocations.some(item=>!item.discount_minor) || !reason.value.trim())
                throw new Error(ct('invalidAllocation','Enter a valid total, each positive discount and a reason using the supported currency precision.'));
              const result=await command(`/api/saas/finance/jobs/${order.billing_job_id}/draft-invoice`,{
                action:'reconcile_invoice',revision:order.revision,reviewed_total_minor:reviewed,
                reason:reason.value.trim(),allocations:reviewedAllocations,
              });
              render('finsales',result.invoice_id);
            })));
        }
        const remedyPath = '/api/saas/stock/remedy-cases';
        const remedy = el('details',{},el('summary',{text:tr('remedy','Local remedy and safety cases')}));
        const defect = el('textarea',{maxlength:'1000'}), outcome = el('textarea',{maxlength:'500'}), notes = el('textarea',{maxlength:'4000'});
        const concern = el('input',{type:'checkbox'});
        remedy.append(field(tr('defect','Reported defect'),defect),field(tr('outcome','Requested outcome'),outcome),
          field(tr('privateNotes','Private notes'),notes),field(tr('safety','Safety concern'),concern),
          act(tr('createCase','Record local case'),async ()=>{
            await command(remedyPath,{action:'create',orderId:order.id,lineId:null,defect:defect.value,
              requestedOutcome:outcome.value,privateNotes:notes.value,safetyConcern:concern.checked});
            refresh();
          }));
        for (const entry of cases ?? []) remedy.append(act(tr('openCase','Open case')+' · '+tr('state.'+entry.state,entry.state),async ()=>{
          const {case:record,history=[],earlier_history_unavailable}=await api(remedyPath+'/'+encodeURIComponent(entry.id));
          const caseBox=el('div',{'data-c02-case':''}, ...[
            ['defect','Reported defect',record.reported_defect],['outcome','Requested outcome',record.requested_outcome],
            ['privateNotes','Private notes',record.private_notes],
          ].map(([key,label,value])=>el('p',{text:tr(key,label)+' · '+value})));
          caseBox.prepend(el('h4',{text:tr('remedyCurrent','Current case information')}));
          const revisions = el('details',{},el('summary',{text:tr('remedyHistory','Private text history')}));
          if (earlier_history_unavailable) revisions.append(el('p',{text:tr('remedyUnavailable','Earlier history unavailable')}));
          for (const row of history) {
            const migrated = row.source === 'migration';
            revisions.append(el('section',{},el('h4',{text:(migrated
              ? tr('remedyMigrated','Migrated snapshot') : tr('remedyAuthored','Authored revision'))+' · '+row.revision}),
              el('p',{text:tr('remedyActor','Recorded by')+' · '+(migrated ? tr('remedyMigrationActor','System migration') : row.actor_name || row.recorded_by)}),
              el('time',{datetime:row.recorded_at,text:row.recorded_at}),
              ...[['defect','Reported defect',row.reported_defect],['outcome','Requested outcome',row.requested_outcome],
                ['privateNotes','Private notes',row.private_notes]].map(([key,label,value])=>el('p',{text:tr(key,label)+' · '+value}))));
          }
          caseBox.append(revisions);
          if (record.state !== 'resolved') {
            const action = (verb,extra = {}) => command(remedyPath,{action:verb,caseId:record.id,expectedRevision:record.revision,...extra});
            const revisedDefect = el('textarea',{maxlength:'1000',value:record.reported_defect});
            const revisedOutcome = el('textarea',{maxlength:'500',value:record.requested_outcome});
            const revisedNotes = el('textarea',{maxlength:'4000',value:record.private_notes});
            caseBox.append(el('details',{},el('summary',{text:tr('remedyReview','Review case text')}),
              field(tr('defect','Reported defect'),revisedDefect),field(tr('outcome','Requested outcome'),revisedOutcome),
              field(tr('privateNotes','Private notes'),revisedNotes),act(tr('remedySave','Save review'),async ()=>{
                await action('review',{defect:revisedDefect.value,requestedOutcome:revisedOutcome.value,privateNotes:revisedNotes.value});refresh();
              })));
            if (record.state !== 'escalated') caseBox.append(act(tr('escalate','Escalate safety concern'),async ()=>{await action('escalate');refresh();}));
            if (record.state !== 'open') caseBox.append(act(tr('resolve','Resolve local case'),async ()=>{await action('resolve');refresh();}));
          }
          remedy.querySelector('[data-c02-case]')?.remove();
          remedy.append(caseBox);
        }));
        body.append(remedy);
        panel.querySelector('[data-c02-order]')?.remove();
        body.dataset.c02Order = '';
        panel.append(body);
      }));
      return panel;
    }

    const readDocument=async id=>(await api('/api/saas/finance/documents/'+encodeURIComponent(id))).document;
    async function showDoc(id, box, o, prefetched, current=workspaceCurrent()) {
      const request=Symbol();
      documentReads.set(box,request);
      const active=()=>current() && documentReads.get(box)===request;
      box.replaceChildren(el('p',{class:'pl-meta',role:'status',text:'Loading…'}));
      let d;
      try {
        if(prefetched){
          const result=await prefetched;
          if(result.error)throw result.error;
          d=result.document;
        }else d=await readDocument(id);
      }catch(e){
        if(active())box.replaceChildren(el('p',{class:'portal-note','data-tone':'bad',text:e.message}));
        return;
      }
      if(!active())return;
      const refresh = () => render('finsales', id);
      const docTax = d.seller?.country && d.seller.country !== 'AU' ? (d.seller.tax_label || 'Tax') : 'GST';
      const act = (text, fn, primary = false) => el('button', { type: 'button', class: 'portal-button' + (primary ? ' primary' : ''), text, onclick: (e) => busy(e.target, fn) });
      const acts = el('div', { class: 'pl-actions' });
      if (d.withdraw_order_revision && d.stored_status === 'approved') {
        const reason=el('textarea',{id:nid(),required:true,minlength:3,maxlength:300,rows:2});
        const form=el('form',{class:'fx-form',onsubmit:event=>{
          event.preventDefault();
          busy(event.submitter,async ()=>{
            const value=reason.value.trim();
            if (value.length<3) throw new Error(ct('withdrawReason','Enter a reason for withdrawal.'));
            await command(`/api/saas/finance/documents/${id}/cancel`,{action:'withdraw_approval',revision:d.revision,
              order_revision:d.withdraw_order_revision,reason:value});
            say(ct('approvalWithdrawn','Approval withdrawn. You can now review or abandon the draft.'));
            refresh();
          });
        }}, note(ct('withdrawDescription','Approved and unissued. Withdrawing returns the invoice to draft and preserves its lines and approval history.')),
        field(ct('withdrawReason','Enter a reason for withdrawal.'),reason),
        el('button',{type:'submit',class:'portal-button',text:ct('confirmWithdrawal','Confirm withdrawal')}));
        acts.append(el('details',{},el('summary',{text:ct('withdrawApproval','Withdraw approval')}),form));
      }
      if (d.abandon_order_revision && d.stored_status === 'draft') acts.append(act(ct('abandonDraft','Abandon draft'), async () => {
        const review = await window.oprunActionDialog({
        title:ct('abandonDraft','Abandon draft'),
        message:ct('abandonReason','Give a reason to abandon this unissued draft. Its original lines and history will be kept.'),
        fields:[
          {name:'reason',label:'Reason',multiline:true,required:true,minLength:3,maxLength:300}
        ],
        submitLabel:ct('abandonDraft','Abandon draft')
      });
      const reason = review?.reason;
        if (!reason?.trim()) return;
        await command(`/api/saas/finance/documents/${id}/cancel`,{action:'abandon_draft',revision:d.revision,
          order_revision:d.abandon_order_revision,reason:reason.trim()});
        say(ct('draftAbandoned','Draft abandoned. The order remains available for invoicing.')); refresh();
      }));
      const editable = !d.consolidated && ['draft', 'approved'].includes(d.stored_status) && d.kind !== 'credit_note';
      if (d.stored_status === 'draft' && d.kind !== 'credit_note') acts.append(act(d.consolidated ? ct('approveInvoice','Approve invoice') : 'Approve', async () => { await (d.consolidated ? command(`/api/saas/finance/documents/${id}/approve`,d.revision) : post(`/api/saas/finance/documents/${id}/approve`,{revision:d.revision})); say(d.consolidated ? ct('invoiceApproved','Invoice approved. Issue it when ready.') : 'Approved. Issue it when ready.'); refresh(); }, true));
      if (d.stored_status === 'approved') acts.append(act(['quote', 'estimate'].includes(d.kind) ? 'Mark as sent' : d.consolidated ? ct('issueInvoice','Issue invoice') : 'Issue', async () => { await (d.consolidated ? command(`/api/saas/finance/documents/${id}/issue`,d.revision) : post(`/api/saas/finance/documents/${id}/issue`)); say(['quote', 'estimate'].includes(d.kind) ? 'Marked as sent.' : d.consolidated ? ct('invoiceIssued','Invoice issued locally.') : 'Issued.'); refresh(); }, true));
      if (d.kind === 'estimate' && !['converted', 'cancelled'].includes(d.stored_status)) acts.append(act('Turn into a quotation', async () => { const r = await post(`/api/saas/finance/documents/${id}/convert`, { to: 'quote' }); say('Quotation created.'); render('finsales', r.document.id); }));
      if (d.kind === 'quote' && d.stored_status !== 'cancelled') { acts.append(act('Create deposit invoice', async () => { const r = await post(`/api/saas/finance/documents/${id}/convert`, { to: 'deposit' }); say('Deposit invoice drafted.'); render('finsales', r.document.id); }), act('Create invoice', async () => { const r = await post(`/api/saas/finance/documents/${id}/convert`, { to: 'invoice' }); say('Invoice drafted.'); render('finsales', r.document.id); })); }
      if (['invoice', 'deposit'].includes(d.kind) && ['issued', 'part_paid', 'overdue'].includes(d.status)) for (const [p, t] of [['stripe', 'Card payment link'], ['bank', 'Bank transfer details'], ['paypal', 'PayPal link']]) acts.append(act(t, async () => { const r = await post(`/api/saas/finance/documents/${id}/payment-link`, { provider: p }); linkOut.replaceChildren(r.payment?.checkout_url ? el('p', {}, 'Payment link: ', el('a', { href: r.payment.checkout_url, target: '_blank', rel: 'noopener', text: r.payment.checkout_url })) : r.bank ? el('p', { class: 'fx-pre', text: `${r.bank.details}\nReference: ${r.bank.reference}` }) : el('p', { text: 'Payment request created.' })); say('Payment request created.'); }));
      let cancelForm = null;
      if (!d.consolidated && (editable || ['draft', 'approved', 'sent'].includes(d.stored_status))) { const why = el('input', { maxlength: '300', id: nid() }); cancelForm = el('details', {}, el('summary', { text: 'Cancel this document' }), el('form', { class: 'fx-inline', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { await post(`/api/saas/finance/documents/${id}/cancel`, { reason: why.value.trim() }); say('Cancelled.'); refresh(); }); } }, field('Reason (kept in the record)', why), el('button', { type: 'submit', class: 'portal-button', text: 'Cancel document' }))); }
      acts.append(el('a', { class: 'portal-button', href: `/api/saas/finance/documents/${encodeURIComponent(id)}/print`, target: '_blank', rel: 'noopener', text: 'Print or PDF' }));
      if (['quote', 'estimate', 'invoice', 'deposit'].includes(d.kind) && ['sent', 'issued', 'part_paid', 'overdue', 'paid'].includes(d.status)) acts.append(act('Email to customer', async () => { const r = await post(`/api/saas/finance/documents/${id}/send`, {}); say(r.message || 'Sent for approval.'); }));
      const linkOut = el('div', { 'aria-live': 'polite' });
      const cmp = d.compliance;
      const lines = el('div', { class: 'au-tablewrap', tabindex: '0', role: 'region', 'aria-label': 'Document line items' }, el('table', { class: 'au-table' }, el('thead', {}, el('tr', {}, ['Item', 'Qty', 'Unit price', 'Tax', docTax, 'Amount'].map((h) => el('th', { scope: 'col', text: h })))), el('tbody', {}, d.lines.map((l) => el('tr', {}, el('th', { scope: 'row', text: l.description }), el('td', { text: String(l.quantity) }), el('td', { text: $(l.unit_cents) }), el('td', { text: o.tax_codes[l.tax_code] || l.tax_code }), el('td', { text: $(l.gst_cents) }), el('td', { text: $(l.inc_cents) }))))));
      let editor = null;
      if (editable) { const ed = linesEditor(d.lines, o.tax_codes); editor = el('details', {}, el('summary', { text: 'Edit items' }), ed.node, el('div', { class: 'pl-actions' }, act('Save changes', async () => { await post(`/api/saas/finance/documents/${id}`, { lines: ed.value() }, 'PUT'); say(d.stored_status === 'approved' ? 'Saved. It went back to draft; approve it again.' : 'Saved.'); refresh(); }))); }
      let credit = null;
      if (d.kind === 'invoice' && ['issued', 'part_paid', 'paid', 'overdue'].includes(d.status)) {
        const amt = el('input', { type: 'number', min: '0.01', step: '0.01', id: nid() }), why = el('input', { maxlength: '500', id: nid() });
        credit = el('details', {}, el('summary', { text: 'Credit or correct this invoice (adjustment note)' }), el('form', { class: 'fx-form', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { const r = await post(`/api/saas/finance/documents/${id}/credit-note`, { amount: Number(amt.value), reason: why.value.trim() }); say(r.message); refresh(); }); } }, field('Amount to credit (inc GST)', amt), field('Reason', why, 'Shown on the adjustment note.'), el('div', { class: 'pl-actions' }, el('button', { type: 'submit', class: 'portal-button', text: 'Send for approval' }))));
      }
      const m = d.money;
      const link=window.SuperProUI?.recordLink;
      const related=link && !founder ? [
        d.customer_id && link('customers',{customer:d.customer_id},'Open customer'),
        d.parent && link('finsales',{document:d.parent.id},'Open preceding document'),
        d.work_order_id && link('jobs',{job:d.work_order_id},'Open linked job')
      ].filter(Boolean) : [];
      box.replaceChildren(section(`${d.heading}${d.number ? ' ' + d.number : ''}`,
        el('p', { class: 'pl-meta' }, chip(d.status), ` ${d.title}${d.customer ? ' · ' + d.customer : ''}${d.issued_at ? ' · issued ' + day(d.issued_at) : ''}${d.due_at ? ' · due ' + day(d.due_at) : ''}${d.ai_prepared ? ' · prepared by Oprun' : ''}`),
        d.parent ? el('p', { text: `From ${KIND[d.parent.kind] || d.parent.kind} ${d.parent.number || d.parent.title}${d.reason ? '. Reason: ' + d.reason : ''}` }) : null,
        related.length ? el('nav',{class:'pl-actions signature-record-links','aria-label':'Related records'},related) : null,
        lines, el('p', { class: 'fx-total' }, `Ex ${docTax} ${$(d.ex_cents)} · ${docTax} ${$(d.gst_cents)} · Total ${$(d.total_cents)}`),
        m ? el('p', { text: `Paid ${$(Math.min(m.paid_cents, m.job_price_cents ?? m.total_cents))} · Owing ${$(m.owing_cents)}${m.credited_cents ? ' · Credited ' + $(m.credited_cents) : ''}` }) : null,
        cmp ? el('div', { class: 'fx-checks' }, el('h3', { text: cmp.ok ? 'Tax invoice checks pass' : 'Fix before issuing' }), el('ul', { class: 'sx-list' }, [...cmp.issues.map((x) => el('li', { class: 'fx-bad', text: x })), ...cmp.notes.map((x) => el('li', { text: x }))]), note(`Checked against ruleset ${cmp.ruleset}.`)) : null,
        acts, linkOut, founder ? null : quoteOperations(d, refresh, act, linkOut), editor, credit, cancelForm, founder ? null : docFiles(id, el),
        d.credit_notes?.length ? [el('h3', { text: 'Adjustment notes' }), table([['number', 'Number', (v) => v || 'Not issued'], ['status', 'Status', (v) => chip(v)], ['total_cents', 'Amount', (v) => $(v)], ['reason', 'Reason']], d.credit_notes)] : null,
        d.refunds?.length ? [el('h3', { text: 'Refunds on this job' }), table([['created_at', 'Requested', day], ['amount_cents', 'Amount', (v) => $(v)], ['status', 'Status', (v) => chip(v)], ['reason', 'Reason']], d.refunds)] : null,
        m?.payments?.length ? [el('h3', { text: 'Payments' }), table([['created_at', 'Created', day], ['provider', 'How'], ['amount_cents', 'Amount', (v) => $(v)], ['status', 'Status', (v) => chip(v)], ['receipt_no', 'Receipt']], m.payments)] : null));
      if(box.isConnected)box.scrollIntoView({ block: 'start' });
    }

    // ---------------- Founder Console: platform billing ----------------
    async function founderView(b) {
      const [pl, rn, dn, rv] = await Promise.all([api('/api/operator/finance/plans'), api('/api/operator/finance/renewals'), api('/api/operator/finance/dunning'), api('/api/operator/finance/revenue')]);
      b.append(section('Revenue', el('div', { class: 'au-stats' }, el('div', { class: 'pl-stage' }, el('b', { text: $(rv.mrr_cents) }), el('span', { text: 'Monthly recurring' })), el('div', { class: 'pl-stage' }, el('b', { text: $(rv.arr_cents) }), el('span', { text: 'Annual run rate' })), el('div', { class: 'pl-stage' }, el('b', { text: $(rv.outstanding_cents) }), el('span', { text: 'Invoiced, unpaid' }), el('small', { text: `${rv.outstanding_invoices} invoice(s)` })), el('div', { class: 'pl-stage' }, el('b', { text: String(rv.failed_payments) }), el('span', { text: 'Failed payments' }))),
        table([['month', 'Month'], ['collected_ex_gst_cents', 'Collected ex GST', (v) => $(v)], ['gst_collected_cents', 'GST collected', (v) => $(v)], ['invoiced_cents', 'Invoiced', (v) => $(v)], ['upgrades', 'Upgrades'], ['downgrades', 'Downgrades']], rv.months), note(rv.note)));
      const priceForm = (p) => { const amt = el('input', { type: 'number', min: '0', step: '0.01', 'aria-label': `New monthly price for ${p.name}` }), eff = el('input', { type: 'date', 'aria-label': `Effective date for ${p.name}` }), why = el('input', { maxlength: '300', 'aria-label': `Reason for changing ${p.name}`, placeholder: 'Reason' }); return el('details', {}, el('summary', { text: 'Change price' }), el('form', { class: 'fx-inline', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { const r = await post(`/api/operator/finance/plans/${encodeURIComponent(p.id)}/price`, { monthly_price: Number(amt.value), effective_from: eff.value, reason: why.value.trim() }); say(r.message); render('founder'); }); } }, amt, eff, why, el('button', { type: 'submit', class: 'portal-button', text: 'Send for approval' }))); };
      b.append(section('Plans and prices', table([['name', 'Plan'], ['monthly_fee_cents', 'Monthly (ex GST)', (v) => $(v)], ['subscribers', 'Subscribers'], ['pending', 'Waiting', (v) => (v.length ? v.map((c) => `${$(c.to_cents)} from ${c.effective_from} (${STATUS[c.status] || c.status})`).join('; ') : '')], ['history', 'History', (v) => v.map((h) => `${$(h.monthly_fee_cents)} from ${h.effective_from}`).join(' · ')], ['id', '', (id, p) => priceForm(p)]], pl.plans), note(`Every price change needs platform approval (Operations > AI automations). Increases need ${pl.policy.increase_notice_days} days' notice to existing subscribers, who are told automatically.`)));
      b.append(section('Renewals and trials', el('p', { text: `${rn.renewing.length} subscription(s) renew on ${day(rn.next_renewal)}, totalling ${$(rn.renewing_total_cents)} before GST.` }), table([['business', 'Trial ending'], ['plan', 'Plan'], ['trial_ends_at', 'Ends', day], ['days_left', 'Days left']], rn.trials_ending, 'No trials end in the next 14 days.'), table([['business', 'Scheduled change'], ['from_plan', 'From'], ['to_plan', 'To'], ['effective_at', 'On', day]], rn.scheduled_changes, 'No scheduled plan changes.')));
      const resolve = (c) => { const n = el('input', { maxlength: '200', 'aria-label': 'Outcome', placeholder: 'Outcome' }); return el('form', { class: 'fx-inline', onsubmit: (e) => { e.preventDefault(); busy(e.submitter, async () => { await post(`/api/operator/finance/dunning/${c.id}/resolve`, { resolution: n.value.trim() }); say('Case closed.'); render('founder'); }); } }, n, el('button', { type: 'submit', class: 'portal-button', text: 'Close case' })); };
      b.append(section('Payment problems', table([['business', 'Business'], ['reason', 'Problem'], ['days_open', 'Days open'], ['step', 'Reminders sent'], ['status', 'Status', (v, c) => [chip(v), c.restrict_suggested ? ' Consider restricting access' : '']], ['id', '', (id, c) => (c.status === 'open' ? resolve(c) : c.resolution || '')]], dn.cases, 'No payment problems.'), note(`Owners are reminded on days ${dn.policy.dunning_steps_days.join(', ')}. Restricting access is still your decision.`), el('div', { class: 'pl-actions' }, el('button', { type: 'button', class: 'portal-button', text: 'Run billing checks now', onclick: (e) => busy(e.target, async () => { const r = await post('/api/operator/finance/run-daily'); say(`Checks done: ${r.applied} price change(s) applied, ${r.notified} announced, ${r.changes} plan change(s), ${r.reminded} reminder(s).`); render('founder'); }) }))));
    }
    R.founder = founderView;
    return { render };
  }

  // ---------------- workspace wiring ----------------
  const instances = {};
  function view(vid) {
    let s = document.getElementById(vid + '-view');
    if (!s) { s = el('section', { class: 'view', id: vid + '-view', hidden: true }); (document.querySelector('.content-wrap') || document.body).append(s); }
    if (!s.dataset.fxReady) { s.dataset.fxReady = '1'; s.replaceChildren(el('div', { class: 'page-heading' }, el('div', {}, el('h1', { text: vid === 'finreports' && (document.documentElement.dataset.country || 'AU') !== 'AU' ? 'Reports & Tax' : VIEWS[vid][0] }), el('p', { text: intro(vid) })))); }
    return s;
  }
  if (document.getElementById('workspace') || document.querySelector('.content-wrap')) {
    for (const vid of Object.keys(VIEWS)) view(vid);
    for(const event of ['superpro:context-invalidated','superpro:access-changed']){
      window.addEventListener(event,()=>{
        for(const id of Object.keys(instances))document.getElementById(id+'-view')?.querySelector('[data-fx-body]')?.remove();
      });
    }
    window.addEventListener('gds:viewchange', (e) => {
      const vid = e.detail?.view;
      if (!VIEWS[vid]) return;
      const documentId = vid === 'finsales' ? new URLSearchParams(location.hash.split('?')[1]).get('document') : null;
      const id = /^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(documentId || '') ? documentId : null;
      const s = view(vid);
      (instances[vid] ||= Finance(s)).render(vid, id);
    });
  }
  window.SuperProFinance = { mountFounder: (host, api) => Finance(host, { api, founder: true }), VIEWS };
})();
