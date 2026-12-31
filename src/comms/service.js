import { createCampaignDispatch } from './campaign-dispatch.js';
import { claimReply, finishReply, installRecovery, recoverInterrupted } from './delivery-recovery.js';
import { guardDraft, check } from './approval.js';
// Phase 07: unified communications and campaigns. Every row belongs to one owner: a business (organisation id) or
// 'platform' (Founder Console). Platform mail and campaigns never touch a business's customer communications, and
// no business can read platform rows.
import { parsePhoneNumberFromString } from 'libphonenumber-js/max';
import { serviceWorkOrderPredicate } from '../c02-billing-anchor.js';
import { nextMarketingWindow } from '../country-rules.js';
import { resendOutboundKey } from '../resend-outbound.js';
import { bindWorkspace } from '../ai-usage.js';
import { mediaToken } from '../media-link.js';
import { platformBrand, renderEmail } from '../email-templates.js';
import crypto from 'node:crypto';
import { analyseThread, draftReply, duplicates, followUps, CATEGORIES } from './ai.js';

const iso = (t = Date.now()) => new Date(t).toISOString();
const J = (s, f) => { if (s === null || s === undefined) return f; try { return JSON.parse(s); } catch { return f; } };
const uid = () => crypto.randomUUID();
const normEmail = (e) => String(e || '').trim().toLowerCase();
// A customer's phone in international (+) format. Australian numbers keep their rules; other countries use the
// business's country to read a locally written number (07400 123456 in the UK becomes +447400123456).
export const normPhone = (p, country = 'AU') => { if (country && country !== 'AU' && !String(p || '').trim().startsWith('+')) { const x = parsePhoneNumberFromString(String(p || ''), country); return x && x.isValid() ? x.number : ''; } let d = String(p || '').replace(/[^\d+]/g, ''); if (/^04\d{8}$/.test(d)) d = '+61' + d.slice(1); else if (/^614\d{8}$/.test(d)) d = '+' + d; else if (/^0[2378]\d{8}$/.test(d)) d = '+61' + d.slice(1); return d; };
const normAddr = (channel, a, country = 'AU') => (channel === 'email' ? normEmail(a) : normPhone(a, country));
const SPAM_WORDS = /\b(free!+|100% free|act now|limited time only|winner|cash bonus|guaranteed|risk[- ]free|click here|buy now|\$\$\$)\b/i;

export function migrateComms(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS comms_thread_meta (thread_id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, folder TEXT NOT NULL DEFAULT 'inbox' CHECK (folder IN ('inbox','archived','spam')), category TEXT, sentiment TEXT, sentiment_score INTEGER, summary TEXT, lead_score INTEGER, lead_band TEXT, lead_reasons_json TEXT, escalation_level TEXT, escalation_json TEXT, customer_id TEXT, enquiry_id TEXT, invoice_id TEXT, campaign_id TEXT, duplicates_json TEXT, method TEXT, analysed_at TEXT, updated_at TEXT NOT NULL);
    CREATE INDEX IF NOT EXISTS comms_meta_org ON comms_thread_meta(organisation_id, folder);
    CREATE TABLE IF NOT EXISTS comms_message_schedule (message_id TEXT PRIMARY KEY, organisation_id TEXT NOT NULL, send_at TEXT NOT NULL, state TEXT NOT NULL DEFAULT 'waiting', error TEXT, created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL);
    CREATE TABLE IF NOT EXISTS comms_bindings (
      message_id TEXT PRIMARY KEY REFERENCES comms_messages(id) ON DELETE CASCADE,
      approval_id TEXT UNIQUE, original TEXT NOT NULL, decision TEXT, approver TEXT, body TEXT, edited TEXT, used INTEGER NOT NULL DEFAULT 0
    );
    -- Only already-authorised automatic jobs enter the schedule approved.
    CREATE TRIGGER IF NOT EXISTS comms_auto_binding AFTER INSERT ON comms_message_schedule
    BEGIN
      INSERT INTO comms_bindings(message_id,original)
      SELECT m.id,json_object('organisation_id',m.organisation_id,'message_id',m.id,'thread_id',m.thread_id,
        'channel',t.channel,'to',t.contact_address,'subject',t.subject,'body',m.body,'send_at',NEW.send_at)
      FROM comms_messages m JOIN comms_threads t ON t.id=m.thread_id AND t.organisation_id=m.organisation_id
      WHERE m.id=NEW.message_id AND m.organisation_id=NEW.organisation_id AND m.status='approved' AND m.approval_id IS NULL;
    END;
    CREATE TABLE IF NOT EXISTS marketing_consents (owner_key TEXT NOT NULL, channel TEXT NOT NULL CHECK (channel IN ('email','sms')), address TEXT NOT NULL, customer_id TEXT, status TEXT NOT NULL CHECK (status IN ('granted','withdrawn')), source TEXT NOT NULL, evidence TEXT, recorded_by TEXT, granted_at TEXT, withdrawn_at TEXT, updated_at TEXT NOT NULL, PRIMARY KEY (owner_key, channel, address));
    CREATE TABLE IF NOT EXISTS marketing_suppressions (owner_key TEXT NOT NULL, channel TEXT NOT NULL, address TEXT NOT NULL, reason TEXT NOT NULL, source TEXT, created_by TEXT, created_at TEXT NOT NULL, PRIMARY KEY (owner_key, channel, address));
    CREATE TABLE IF NOT EXISTS comms_campaigns (id TEXT PRIMARY KEY, owner_key TEXT NOT NULL, name TEXT NOT NULL, channel TEXT NOT NULL CHECK (channel IN ('email','sms','social')), status TEXT NOT NULL DEFAULT 'draft', subject TEXT, body TEXT NOT NULL DEFAULT '', cta_url TEXT, social_targets_json TEXT, segment_json TEXT NOT NULL DEFAULT '{}', send_at TEXT, run_id TEXT, revision INTEGER NOT NULL DEFAULT 1, approved_revision INTEGER, created_by TEXT, created_at TEXT NOT NULL, updated_at TEXT NOT NULL, sent_at TEXT, error TEXT);
    CREATE INDEX IF NOT EXISTS comms_campaigns_owner ON comms_campaigns(owner_key, created_at);
    CREATE TABLE IF NOT EXISTS comms_campaign_recipients (campaign_id TEXT NOT NULL, owner_key TEXT NOT NULL, address TEXT NOT NULL, customer_id TEXT, name TEXT, status TEXT NOT NULL, provider_id TEXT, error TEXT, token TEXT NOT NULL UNIQUE, sent_at TEXT, clicked_at TEXT, unsubscribed_at TEXT, PRIMARY KEY (campaign_id, address));
    CREATE INDEX IF NOT EXISTS comms_recipients_provider ON comms_campaign_recipients(provider_id);
  `);
}

export function createCommsService({ db, env = {}, fetchImpl = (...a) => globalThis.fetch(...a), transportEnv = () => env, dispatch, canApprove, communicationTracking, pipeline, profileOf, notify = () => {}, emit = () => {}, aiReply = null, aiAvailable = () => false, engineRef = { current: null }, publicBase = () => '', log = console }) {
  migrateComms(db);
  installRecovery(db);
  db.exec(`CREATE TABLE IF NOT EXISTS comms_read_markers(
    organisation_id TEXT NOT NULL, actor_id TEXT NOT NULL, thread_id TEXT NOT NULL, message_id TEXT NOT NULL,
    PRIMARY KEY(organisation_id,actor_id,thread_id))`);
  // Project only receipts already correlated by the verified delivery pipeline.
  const receiptJoin = `LEFT JOIN communication_deliveries receipt ON receipt.organisation_id=m.organisation_id
    AND receipt.source_id='reply:'||m.id AND receipt.category='customer_reply'
    AND receipt.channel=t.channel AND receipt.provider_id=m.external_message_id AND receipt.account_scope IS NOT NULL`;
  const receiptStatus = `CASE WHEN m.status='sent' AND receipt.status IN ('delivered','opened','failed') THEN receipt.status END`;
  // T-178: a campaign sent to several channels at once is one draft per channel sharing a group id.
  try { if (!db.prepare('PRAGMA table_info(comms_campaigns)').all().some((c) => c.name === 'group_id')) db.exec('ALTER TABLE comms_campaigns ADD COLUMN group_id TEXT'); } catch { /* table created by migrateComms */ }
  // T-179: up to 10 photos and videos from the business's media library travel with a campaign.
  try { if (!db.prepare('PRAGMA table_info(comms_campaigns)').all().some((c) => c.name === 'media_json')) db.exec("ALTER TABLE comms_campaigns ADD COLUMN media_json TEXT NOT NULL DEFAULT '[]'"); } catch { /* table created by migrateComms */ }
  const mediaRows = (owner, ids) => { if (!ids?.length || isPlatform(owner)) return []; try { const rows = db.prepare(`SELECT id,kind,original_name,mime_type FROM tenant_media WHERE organisation_id=? AND id IN (${ids.map(() => '?').join(',')})`).all(owner, ...ids); return ids.map((id) => rows.find((r) => r.id === id)).filter(Boolean); } catch { return []; } };
  const mediaLink = (owner, id) => `${publicBase()}/m/${mediaToken(env, owner, id)}`;
  const mediaOf = (c) => mediaRows(c.owner_key, J(c.media_json, []));
  const isPlatform = (k) => k === 'platform';
  const countryOfOwner = (owner) => { if (isPlatform(owner)) return 'AU'; try { return db.prepare('SELECT country FROM organisations WHERE id=?').get(owner)?.country || 'AU'; } catch { return 'AU'; } };
  const timeZoneOf = (owner) => { if (isPlatform(owner)) return 'Australia/Perth'; try { return db.prepare('SELECT timezone FROM organisations WHERE id=?').get(owner)?.timezone || 'Australia/Perth'; } catch { return 'Australia/Perth'; } };
  const secret = () => String(env.SESSION_SECRET || env.SAAS_SESSION_SECRET || 'dev-unsubscribe-secret');
  const business = (org) => (isPlatform(org) ? { name: 'Oprun', abn: env.SUPERPRO_ABN || '', address: env.SUPERPRO_POSTAL_ADDRESS || '' } : (() => { const o = db.prepare('SELECT COALESCE(display_name,name) name, abn, address_formatted FROM organisations WHERE id=?').get(org) || {}; return { name: o.name || 'Our business', abn: o.abn || '', address: o.address_formatted || '' }; })());

  // ---------------- conversation analysis (runs on every inbound message) ----------------
  function customerFor(org, channel, address) {
    if (channel === 'email') return db.prepare('SELECT * FROM tenant_customers WHERE organisation_id=? AND lower(email)=?').all(org, normEmail(address));
    if (['sms', 'voice', 'whatsapp'].includes(channel)) { const d = normPhone(address).slice(-9); return d.length >= 8 ? db.prepare("SELECT * FROM tenant_customers WHERE organisation_id=? AND replace(replace(replace(COALESCE(phone,''),' ',''),'-',''),'+61','0') LIKE ?").all(org, '%' + d) : []; }
    return [];
  }
  function analyse(org, threadId) {
    const t = db.prepare('SELECT * FROM comms_threads WHERE id=? AND organisation_id=?').get(threadId, org); if (!t) return null;
    const messages = db.prepare('SELECT id,direction,body,occurred_at,kind FROM comms_messages WHERE thread_id=? AND organisation_id=? ORDER BY occurred_at,created_at').all(t.id, org);
    const prev = db.prepare('SELECT * FROM comms_thread_meta WHERE thread_id=?').get(t.id);
    if (prev && prev.organisation_id !== org) return null;
    const customers = customerFor(org, t.channel, t.contact_address);
    const customer = prev?.customer_id ? db.prepare('SELECT * FROM tenant_customers WHERE id=? AND organisation_id=?').get(prev.customer_id, org) : customers.length === 1 ? customers[0] : null;
    const p = profileOf(org) || {};
    const campaign = db.prepare("SELECT r.campaign_id FROM comms_campaign_recipients r WHERE r.owner_key=? AND r.address=? AND r.status='sent' AND r.sent_at>=? ORDER BY r.sent_at DESC LIMIT 1").get(org, normAddr(t.channel === 'email' ? 'email' : 'sms', t.contact_address), iso(Date.now() - 14 * 86400000));
    const a = analyseThread({ thread: t, messages, services: p.services || [], areas: p.areas || [], customer, inReplyToCampaign: Boolean(campaign) });
    const enquiry = prev?.enquiry_id || (customer ? db.prepare("SELECT id FROM tenant_documents WHERE organisation_id=? AND kind='enquiry' AND customer_id=? AND status IN ('open','quoted') ORDER BY created_at DESC LIMIT 1").get(org, customer.id)?.id : null) || null;
    const invoice = prev?.invoice_id || (customer && a.category === 'invoice' ? db.prepare("SELECT id FROM tenant_documents WHERE organisation_id=? AND kind='invoice' AND customer_id=? ORDER BY created_at DESC LIMIT 1").get(org, customer.id)?.id : null) || null;
    const others = db.prepare('SELECT t.id,t.channel,t.contact_name,m.customer_id FROM comms_threads t LEFT JOIN comms_thread_meta m ON m.thread_id=t.id WHERE t.organisation_id=? AND t.id<>? ORDER BY t.last_message_at DESC LIMIT 200').all(org, t.id);
    const dup = duplicates({ thread: { ...t, customer_id: customer?.id }, otherThreads: others, recentMessages: messages.filter((m) => m.direction === 'inbound' && Date.parse(m.occurred_at) > Date.now() - 86400000), customers });
    const folder = prev?.folder && prev.folder !== 'inbox' ? prev.folder : a.category === 'spam' ? 'spam' : 'inbox';
    db.prepare(`INSERT INTO comms_thread_meta(thread_id,organisation_id,folder,category,sentiment,sentiment_score,summary,lead_score,lead_band,lead_reasons_json,escalation_level,escalation_json,customer_id,enquiry_id,invoice_id,campaign_id,duplicates_json,method,analysed_at,updated_at) VALUES (@thread_id,@org,@folder,@category,@sentiment,@score,@summary,@lead,@band,@reasons,@esc,@escj,@customer,@enquiry,@invoice,@campaign,@dups,@method,@at,@at)
      ON CONFLICT(thread_id) DO UPDATE SET folder=excluded.folder,category=excluded.category,sentiment=excluded.sentiment,sentiment_score=excluded.sentiment_score,summary=excluded.summary,lead_score=excluded.lead_score,lead_band=excluded.lead_band,lead_reasons_json=excluded.lead_reasons_json,escalation_level=excluded.escalation_level,escalation_json=excluded.escalation_json,customer_id=COALESCE(comms_thread_meta.customer_id,excluded.customer_id),enquiry_id=COALESCE(comms_thread_meta.enquiry_id,excluded.enquiry_id),invoice_id=COALESCE(comms_thread_meta.invoice_id,excluded.invoice_id),campaign_id=COALESCE(excluded.campaign_id,comms_thread_meta.campaign_id),duplicates_json=excluded.duplicates_json,method=excluded.method,analysed_at=excluded.analysed_at,updated_at=excluded.updated_at`)
      .run({ thread_id: t.id, org, folder, category: a.category, sentiment: a.sentiment.label, score: a.sentiment.score, summary: a.summary, lead: a.lead.score, band: a.lead.band, reasons: JSON.stringify(a.lead.reasons), esc: a.escalation.level, escj: JSON.stringify(a.escalation), customer: customer?.id || null, enquiry, invoice, campaign: campaign?.campaign_id || null, dups: JSON.stringify(dup), method: a.method, at: iso() });
    return { ...a, folder, customer_id: customer?.id || null, enquiry_id: enquiry, invoice_id: invoice, duplicates: dup, customers_matched: customers.length };
  }
  // Inbound hook: analyse, honour STOP/unsubscribe, escalate, and tell automations a message arrived.
  function onInbound(m) {
    if (!m.organisation_id || m.kind === 'call_log' && !m.body) return;
    const a = analyse(m.organisation_id, m.thread_id); if (!a) return;
    if (a.category === 'unsubscribe' && ['sms', 'whatsapp', 'email'].includes(m.channel)) { suppress(m.organisation_id, m.channel === 'email' ? 'email' : 'sms', m.contact_address, m.channel === 'email' ? 'unsubscribe_reply' : 'stop_reply', 'inbound message', null); db.prepare("UPDATE comms_threads SET status='closed' WHERE id=?").run(m.thread_id); }
    if (a.escalation.level === 'urgent' || a.escalation.level === 'high') notify(m.organisation_id, { kind: 'comms_escalation', title: a.escalation.level === 'urgent' ? 'Urgent message' : 'Message needs a personal reply', body: `${m.contact_name || m.contact_address}: ${a.summary}`, link: '#communications/inbox', urgent: a.escalation.level === 'urgent', dedupe: `esc:${m.thread_id}:${a.escalation.level}` });
    autoEnquiry(m, a);
    emit(m.organisation_id, 'inbox.message', { thread_id: m.thread_id, message_id: m.id }, { key: m.id });
  }
  // T-040: with the owner's "Enquiries from new messages" rule on, a clear work request becomes a lead and an enquiry,
  // once per conversation. Website forms and calls already create their own enquiries; spam, marketing replies and
  // conversations matching more than one customer are left for a person to link.
  const AUTO_ENQUIRY_CHANNELS = ['email', 'sms', 'whatsapp', 'facebook', 'instagram', 'tiktok', 'x', 'snapchat', 'social'];
  function autoEnquiry(m, a) {
    try {
      if (!['enquiry', 'quote', 'booking'].includes(a.category) || a.enquiry_id || a.folder !== 'inbox' || a.customers_matched > 1) return null;
      if (!AUTO_ENQUIRY_CHANNELS.includes(m.channel) || m.kind === 'call_log') return null;
      if (!db.prepare("SELECT enabled FROM automation_rules WHERE organisation_id=? AND rule_key='inbox_enquiries'").get(m.organisation_id)?.enabled) return null;
      if (db.prepare('SELECT campaign_id FROM comms_thread_meta WHERE thread_id=? AND organisation_id=?').get(m.thread_id, m.organisation_id)?.campaign_id) return null;
      const r = link(m.organisation_id, m.thread_id, { create_customer: a.customer_id ? undefined : {}, create_enquiry: {} }, 'inbox_assistant');
      if (!r?.ok || !r.enquiry_id) return null;
      notify(m.organisation_id, { kind: 'inbox_enquiry', title: 'New enquiry from a message', body: `${m.contact_name || m.contact_address}: ${String(a.summary || m.body || '').slice(0, 120)}`, link: '#work/enquiries' });
      return r;
    } catch (e) { console.error('[comms] automatic enquiry failed', e?.message); return null; }
  }

  // ---------------- unified inbox ----------------
  const FOLDERS = ['inbox', 'sent', 'drafts', 'scheduled', 'archived', 'failed', 'spam'];
  const VIEWS = ['all', 'customers', 'enquiries', 'invoices', 'marketing'];
  // TR-60: one inbox with channel filters. Each filter is a fixed list of stored channel names (never user text in SQL).
  const CHANNEL_GROUPS = { email: ['email'], sms: ['sms'], whatsapp: ['whatsapp'], calls: ['voice'], website: ['website'], social: ['facebook', 'instagram', 'tiktok', 'x', 'snapchat', 'social'] };
  function inbox(org, { actor = null, mail = true, folder = 'inbox', view = 'all', q = '', channel = 'all', limit = 100 } = {}) {
    if (!FOLDERS.includes(folder)) folder = 'inbox'; if (!VIEWS.includes(view)) view = 'all';
    const chs = Object.hasOwn(CHANNEL_GROUPS, channel) ? CHANNEL_GROUPS[channel] : null; if (!chs) channel = 'all';
    const chSql = chs ? ` AND t.channel IN (${chs.map((c) => `'${c}'`).join(',')})` : '';
    const like = q ? `%${String(q).toLowerCase().replace(/[%_\\]/g, (c) => '\\' + c)}%` : null;
    const viewSql = { all: '', customers: ' AND m.customer_id IS NOT NULL', enquiries: " AND (m.enquiry_id IS NOT NULL OR m.category IN ('enquiry','quote'))", invoices: " AND (m.invoice_id IS NOT NULL OR m.category='invoice')", marketing: " AND (m.campaign_id IS NOT NULL OR m.category IN ('marketing_reply','unsubscribe'))" }[view];
    const items = [];
    if (['inbox', 'archived', 'spam'].includes(folder)) {
      const rows = db.prepare(`SELECT t.*, seen.message_id seen_id,
        (SELECT id FROM comms_messages x WHERE x.thread_id=t.id AND x.organisation_id=t.organisation_id AND x.direction='inbound' ORDER BY x.occurred_at DESC,x.rowid DESC LIMIT 1) inbound_id, m.folder, m.category, m.sentiment, m.summary, m.lead_score, m.lead_band, m.escalation_level, m.customer_id, m.enquiry_id, m.invoice_id, m.campaign_id, m.duplicates_json,
        (SELECT body FROM comms_messages x WHERE x.thread_id=t.id ORDER BY occurred_at DESC LIMIT 1) last_body, (SELECT direction FROM comms_messages x WHERE x.thread_id=t.id ORDER BY occurred_at DESC LIMIT 1) last_direction
        FROM comms_threads t LEFT JOIN comms_read_markers seen ON seen.thread_id=t.id AND seen.organisation_id=t.organisation_id AND seen.actor_id=? LEFT JOIN comms_thread_meta m ON m.thread_id=t.id WHERE t.organisation_id=? AND COALESCE(m.folder,'inbox')=?${viewSql}${chSql}${like ? " AND (lower(t.contact_address) LIKE @l ESCAPE '\\' OR lower(COALESCE(t.contact_name,'')) LIKE @l ESCAPE '\\' OR lower(COALESCE(t.subject,'')) LIKE @l ESCAPE '\\')" : ''} ORDER BY t.last_message_at DESC LIMIT ?`.replace('@l', '?').replace('@l', '?').replace('@l', '?'))
        .all(...[actor, org, folder, ...(like ? [like, like, like] : []), limit]);
      for (const r of rows) items.push({ type: 'conversation', unread: Boolean(r.inbound_id && r.inbound_id !== r.seen_id), id: r.id, channel: r.channel, contact: r.contact_name || r.contact_address, address: r.contact_address, subject: r.subject, preview: r.summary || String(r.last_body || '').slice(0, 160), status: r.status, at: r.last_message_at, last_direction: r.last_direction, ai: r.category ? { category: r.category, category_label: CATEGORIES[r.category], sentiment: r.sentiment, lead_score: r.lead_score, lead_band: r.lead_band, escalation: r.escalation_level, duplicates: J(r.duplicates_json, []).length } : null, links: { customer_id: r.customer_id, enquiry_id: r.enquiry_id, invoice_id: r.invoice_id, campaign_id: r.campaign_id } });
    } else {
      const status = { sent: "m.status='sent' AND COALESCE(receipt.status,'')!='failed'", drafts: "m.status IN ('draft','pending_approval','approved') AND s.message_id IS NULL", scheduled: "s.message_id IS NOT NULL AND s.state='waiting'", failed: "(m.status='failed' OR s.state='failed' OR (m.status='sent' AND receipt.status='failed'))" }[folder];
      for (const r of db.prepare(`SELECT m.*, ${receiptStatus} receipt_status, d.state delivery_state, t.channel, t.contact_address, t.contact_name, t.subject, s.send_at, s.state sched_state, s.error sched_error FROM comms_messages m JOIN comms_threads t ON t.id=m.thread_id AND t.organisation_id=m.organisation_id ${receiptJoin} LEFT JOIN comms_reply_delivery d ON d.message_id=m.id AND d.organisation_id=m.organisation_id LEFT JOIN comms_message_schedule s ON s.message_id=m.id AND s.organisation_id=m.organisation_id LEFT JOIN comms_thread_meta x ON x.thread_id=t.id WHERE m.organisation_id=? AND m.direction='outbound' AND ${status}${viewSql.replace(/m\./g, 'x.')} ORDER BY COALESCE(s.send_at,m.occurred_at) DESC LIMIT ?`).all(org, limit))
        items.push({ type: 'message', id: r.id, thread_id: r.thread_id, channel: r.channel, contact: r.contact_name || r.contact_address, subject: r.subject, preview: String(r.body).slice(0, 160), receipt_status:r.receipt_status, sched_state:r.sched_state, status: r.delivery_state==='reconciliation_required' ? r.delivery_state : r.status, at: r.send_at || r.occurred_at, scheduled_for: r.send_at || null, error: r.sched_error || null, ai_generated: Boolean(r.ai_generated) });
      if (mail && (view === 'all' || view === 'customers')) {
        const mailStatus = { sent: "status IN ('accepted','sent','delivered','opened')", drafts: "status IN ('draft','approved')", scheduled: "status='scheduled'", failed: "status IN ('failed','delivery_unknown')" }[folder];
        for (const r of db.prepare(`SELECT id,recipient,subject,body,status,scheduled_at,updated_at,category FROM portal_mail WHERE scope='business' AND owner_id=? AND ${mailStatus} ORDER BY updated_at DESC LIMIT ?`).all(org, limit))
          items.push({ type: 'email', id: r.id, channel: 'email', contact: r.recipient, subject: r.subject, preview: String(r.body).slice(0, 160), status: r.status, at: r.scheduled_at || r.updated_at, scheduled_for: r.scheduled_at || null, source: 'Email Centre' });
      }
      if (view === 'all' || view === 'marketing') {
        const cs = { sent: "status='sent'", drafts: "status IN ('draft','pending_approval','approved')", scheduled: "status='scheduled'", failed: "status IN ('failed','partly_failed','reconciliation_required')" }[folder];
        for (const r of db.prepare(`SELECT * FROM comms_campaigns WHERE owner_key=? AND ${cs} ORDER BY updated_at DESC LIMIT ?`).all(org, limit))
          items.push({ type: 'campaign', id: r.id, channel: r.channel, contact: `${counts(r.id).recipients} recipient(s)`, subject: r.subject || r.name, preview: String(r.body).slice(0, 160), status: r.status, at: r.sent_at || r.send_at || r.updated_at, scheduled_for: r.send_at || null, source: 'Campaigns' });
      }
    }
    return { folder, view, channel, channels: Object.keys(CHANNEL_GROUPS), items: items.filter(i => (!chs || chs.includes(i.channel)) && (!q || i.type==='conversation' || [i.contact,i.subject,i.preview].some(v=>v?.toLowerCase().includes(q.toLowerCase())))).sort((a, b) => String(b.at).localeCompare(String(a.at))).slice(0, limit) };
  }
  function folderCounts(org, mail=false) {
    const one = (sql, ...a) => db.prepare(sql).get(...a).n;
    const mailTotals=mail ? db.prepare(`SELECT count(*) FILTER(WHERE status IN ('draft','approved')) drafts,
      count(*) FILTER(WHERE status='scheduled') scheduled,count(*) FILTER(WHERE status IN ('failed','delivery_unknown')) failed
      FROM portal_mail WHERE scope='business' AND owner_id=?`).get(org) : {drafts:0,scheduled:0,failed:0};
    return {
      inbox: one("SELECT COUNT(*) n FROM comms_threads t LEFT JOIN comms_thread_meta m ON m.thread_id=t.id WHERE t.organisation_id=? AND COALESCE(m.folder,'inbox')='inbox' AND t.status='needs_reply'", org),
      drafts: mailTotals.drafts + one("SELECT COUNT(*) n FROM comms_messages m LEFT JOIN comms_message_schedule s ON s.message_id=m.id WHERE m.organisation_id=? AND m.direction='outbound' AND m.status IN ('draft','pending_approval','approved') AND s.message_id IS NULL", org) + one("SELECT COUNT(*) n FROM comms_campaigns WHERE owner_key=? AND status IN ('draft','pending_approval')", org),
      scheduled: mailTotals.scheduled + one("SELECT COUNT(*) n FROM comms_message_schedule WHERE organisation_id=? AND state='waiting'", org) + one("SELECT COUNT(*) n FROM comms_campaigns WHERE owner_key=? AND status='scheduled'", org),
      failed: mailTotals.failed + one("SELECT COUNT(*) n FROM comms_campaigns WHERE owner_key=? AND status IN ('failed','partly_failed','reconciliation_required')",org) + one(`SELECT COUNT(*) n FROM comms_messages m JOIN comms_threads t ON t.id=m.thread_id AND t.organisation_id=m.organisation_id
        ${receiptJoin} LEFT JOIN comms_message_schedule s ON s.message_id=m.id AND s.organisation_id=m.organisation_id
        WHERE m.organisation_id=? AND m.direction='outbound' AND (m.status='failed' OR s.state='failed' OR (${receiptStatus})='failed')`,org),
      spam: one("SELECT COUNT(*) n FROM comms_thread_meta WHERE organisation_id=? AND folder='spam'", org)
    };
  }
  function thread(org, id) {
    const t = db.prepare('SELECT * FROM comms_threads WHERE id=? AND organisation_id=?').get(id, org); if (!t) return null;
    const readMeta = db.prepare('SELECT * FROM comms_thread_meta WHERE thread_id=? AND organisation_id=?');
    const meta = readMeta.get(id,org) || (analyse(org,id) && readMeta.get(id,org));
    const messages = db.prepare(`SELECT m.id,m.direction,m.kind,m.body,m.summary,${receiptStatus} receipt_status,
      CASE WHEN d.state='reconciliation_required' THEN d.state ELSE m.status END status,
      m.ai_generated,m.occurred_at,m.approval_id,s.send_at,s.state sched_state,s.error sched_error
      FROM comms_messages m JOIN comms_threads t ON t.id=m.thread_id AND t.organisation_id=m.organisation_id
      ${receiptJoin}
      LEFT JOIN comms_reply_delivery d ON d.message_id=m.id AND d.organisation_id=m.organisation_id
      LEFT JOIN comms_message_schedule s ON s.message_id=m.id AND s.organisation_id=m.organisation_id
      WHERE m.thread_id=? AND m.organisation_id=? ORDER BY m.occurred_at DESC,m.rowid DESC LIMIT 500`).all(id, org).reverse();
    const customer = meta?.customer_id ? db.prepare('SELECT id,name,email,phone,status FROM tenant_customers WHERE id=? AND organisation_id=?').get(meta.customer_id, org) : null;
    const consent = ['email', 'sms'].includes(t.channel) ? db.prepare('SELECT status,source,granted_at,withdrawn_at FROM marketing_consents WHERE owner_key=? AND channel=? AND address=?').get(org, t.channel, normAddr(t.channel, t.contact_address)) || null : null;
    const suppressed = Boolean(db.prepare('SELECT 1 FROM marketing_suppressions WHERE owner_key=? AND channel=? AND address=?').get(org, t.channel === 'email' ? 'email' : 'sms', normAddr(t.channel === 'email' ? 'email' : 'sms', t.contact_address)));
    return { thread: t, meta: meta ? { ...meta, lead_reasons: J(meta.lead_reasons_json, []), escalation: J(meta.escalation_json, null), duplicates: J(meta.duplicates_json, []) } : null, messages, customer, consent, suppressed, matches: customer ? [] : customerFor(org, t.channel, t.contact_address).map((c) => ({ id: c.id, name: c.name })) };
  }
  function move(org, id, folder) {
    if (!['inbox', 'archived', 'spam'].includes(folder)) return false;
    const t = db.prepare('SELECT id FROM comms_threads WHERE id=? AND organisation_id=?').get(id, org); if (!t) return false;
    if (!db.prepare('SELECT 1 FROM comms_thread_meta WHERE thread_id=?').get(id)) analyse(org, id);
    db.prepare('UPDATE comms_thread_meta SET folder=?,updated_at=? WHERE thread_id=? AND organisation_id=?').run(folder, iso(), id, org);
    if (folder !== 'inbox') db.prepare("UPDATE comms_threads SET status='closed',updated_at=? WHERE id=?").run(iso(), id);
    return true;
  }
  // Conversation-to-CRM linking: an existing customer, a new customer from the conversation, an enquiry or an invoice.
  // Internal callers use link. HTTP callers must supply a fresh authority check.
  function linkFromInbox(org, id, input, actor, allowed) {
    if (typeof allowed !== 'function') return { ok:false, status:403, error:'Inbox permission denied.' };
    return link(org, id, input, actor, allowed);
  }

  function link(org, id, input, actor, allowed = null) {
    const { customer_id, create_customer, enquiry_id, invoice_id, create_enquiry } = input;
    const reject = (status, error) => { throw Object.assign(new Error(error), { status, linkFailure:true }); };
    const afterCommit = [];
    let result;
    try {
      result = db.transaction(() => {
        if (![customer_id, create_customer, enquiry_id, invoice_id, create_enquiry].some(Boolean) ||
            (customer_id && create_customer) || (enquiry_id && create_enquiry) ||
            (create_customer && (enquiry_id || invoice_id))) reject(400, 'Choose an unambiguous link.');
        // Enquiries use the pipeline's customers feature. Attaching existing records
        // and creating new ones are distinct grants, including mixed requests.
        if (allowed && (!allowed('inbox','edit') ||
            ((customer_id || enquiry_id) && !allowed('customers','edit')) ||
            ((create_customer || create_enquiry) && !allowed('customers','create')) ||
            (invoice_id && !allowed('finance','edit')))) reject(403, 'Link permission denied.');

        const t = db.prepare('SELECT * FROM comms_threads WHERE id=? AND organisation_id=?').get(id, org);
        if (!t) reject(404, 'Conversation not found.');
        const meta = db.prepare('SELECT * FROM comms_thread_meta WHERE thread_id=?').get(id);
        if (meta && meta.organisation_id !== org) reject(409, 'Invalid conversation metadata.');
        if ((create_customer && meta?.customer_id) || (create_enquiry && meta?.enquiry_id))
          reject(409, 'This conversation is already linked.');
        const own = db.prepare('SELECT customer_id,status FROM tenant_documents WHERE id=? AND organisation_id=? AND kind=?');
        let cid = customer_id || meta?.customer_id || null;
        let eid = enquiry_id || meta?.enquiry_id || null;
        const iid = invoice_id || meta?.invoice_id || null;
        for (const [kind, rid] of [['enquiry',eid],['invoice',iid]]) {
          if (!rid) continue;
          const doc = own.get(rid,org,kind);
          if (!doc || ['deleted','void','voided','cancelled','archived'].includes(doc.status))
            reject(409, 'Document unavailable.');
          if (doc.customer_id && (create_customer || (cid && cid !== doc.customer_id)))
            reject(409, 'The selected records refer to different customers.');
          if (!cid && doc.customer_id) {
            if (allowed && !allowed('customers','edit')) reject(403, 'Customer link permission denied.');
            cid = doc.customer_id;
          }
        }
        if (cid && !db.prepare('SELECT 1 FROM tenant_customers WHERE id=? AND organisation_id=?').get(cid, org))
          reject(409, 'Customer unavailable.');
        if (!cid && (create_customer || create_enquiry)) {
          const matches = customerFor(org,t.channel,t.contact_address);
          if (matches.length) reject(409, 'Select the matching customer before creating an enquiry.');
          cid = uid();
          const email = t.channel === 'email' ? t.contact_address : create_customer?.email || null;
          const phone = ['sms','voice','whatsapp'].includes(t.channel) ? t.contact_address : create_customer?.phone || null;
          if ((email && customerFor(org,'email',email).length) || (phone && customerFor(org,'sms',phone).length))
            reject(409, 'Choose the existing customer.');
          const inserted = db.prepare("INSERT INTO tenant_customers(id,organisation_id,name,email,phone,status,source,created_by_user_id,created_at,updated_at) VALUES (?,?,?,?,?,'lead','inbox',?,?,?)")
            .run(cid,org,String(create_customer?.name || t.contact_name || t.contact_address).slice(0,160),email,phone,actor,iso(),iso());
          if (inserted.changes !== 1) reject(409, 'Customer creation failed.');
        }
        if (create_enquiry) {
          const m = db.prepare("SELECT body FROM comms_messages WHERE thread_id=? AND organisation_id=? AND direction='inbound' ORDER BY occurred_at DESC LIMIT 1").get(id,org);
          const r = pipeline.createEnquiry(org,actor,{
            title:String(create_enquiry.title || t.subject || `Enquiry from ${t.contact_name || t.contact_address}`).slice(0,240),
            details:m?.body || '', customer_id:cid,
            channel:({email:'email',sms:'sms',voice:'phone',website:'website',whatsapp:'social',facebook:'social',instagram:'social'})[t.channel] || 'other'
          }, callback => afterCommit.push(callback));
          eid = r?.id;
          if (!eid || own.get(eid,org,'enquiry')?.customer_id !== cid) reject(409, 'Enquiry could not be linked.');
        }
        const changed = db.prepare(`INSERT INTO comms_thread_meta(thread_id,organisation_id,customer_id,enquiry_id,invoice_id,updated_at)
          VALUES (?,?,?,?,?,?) ON CONFLICT(thread_id) DO UPDATE SET customer_id=excluded.customer_id,
          enquiry_id=excluded.enquiry_id,invoice_id=excluded.invoice_id,updated_at=excluded.updated_at
          WHERE organisation_id=excluded.organisation_id`).run(id,org,cid,eid,iid,iso());
        if (changed.changes !== 1) reject(409, 'Conversation link changed.');
        return { ok:true, customer_id:cid, enquiry_id:eid };
      }).immediate();
    } catch (e) {
      if (!e.linkFailure) throw e;
      return { ok:false, status:e.status, error:e.message };
    }
    for (const callback of afterCommit) {
      try { callback(); } catch (e) { log.warn('[comms] enquiry event failed', e.message); }
    }
    return result;
  }
  // Reply: always a draft that needs approval; it can be scheduled. Recipients come from the conversation only.
  async function reply(org, id, { body, send_at = null, use_ai = false }, req, createApproval, allowed) {
    const t = db.prepare('SELECT * FROM comms_threads WHERE id=? AND organisation_id=?').get(id, org); if (!t) return { ok: false, status: 404, error: 'Conversation not found.' };
    if (t.channel === 'voice') return { ok: false, status: 409, error: 'Calls are answered by phone; log the outcome instead of sending a message.' };
    let text = String(body || '').trim(), method = 'person';
    if (!text) {
      const meta = db.prepare('SELECT category FROM comms_thread_meta WHERE thread_id=? AND organisation_id=?').get(id,org) || analyse(org, id);
      const last = db.prepare("SELECT body FROM comms_messages WHERE thread_id=? AND organisation_id=? AND direction='inbound' ORDER BY occurred_at DESC LIMIT 1").get(id,org)?.body || '';
      const cust = db.prepare('SELECT c.name FROM comms_thread_meta m JOIN tenant_customers c ON c.id=m.customer_id AND c.organisation_id=m.organisation_id WHERE m.thread_id=? AND m.organisation_id=?').get(id,org);
      const draft = draftReply({ thread: t, category: meta.category, business: business(org).name, details: {}, customerName: cust?.name || '' });
      text = draft.text; method = 'template';
      if (use_ai && aiReply && aiAvailable()) { try { const ai = await aiReply({ org, business: business(org).name, category: meta.category, last }); if (ai && ai.length > 10) { text = ai.slice(0, 4000); method = 'ai'; } } catch (e) { log.warn('[comms] AI reply failed, template used:', e.message); } }
    }
    if (send_at && (!Number.isFinite(Date.parse(send_at)) || Date.parse(send_at) < Date.now() - 60000)) return { ok: false, status: 400, error: 'Choose a future time to schedule.' };
    const mid = uid(), now = iso();
    const approval = db.transaction(() => {
      guardDraft(db,t,allowed?.());
      db.prepare("INSERT INTO comms_messages(id,organisation_id,thread_id,direction,kind,body,provider,status,ai_generated,created_by_user_id,occurred_at,created_at) VALUES (?,?,?,'outbound','message',?,'super_pro','pending_approval',?,?,?,?)").run(mid, org, id, text.slice(0, 4000), method === 'ai' ? 1 : 0, req.saas.user_id, now, now);
      if (send_at) check(db.prepare("INSERT INTO comms_message_schedule(message_id,organisation_id,send_at,state,created_by,created_at,updated_at) VALUES (?,?,?,'waiting',?,?,?)").run(mid, org, send_at, req.saas.user_id, now, now).changes === 1);
      const a = createApproval(req, { approval_type: 'external_message', source_module: 'comms', title: `Reply to ${t.contact_name || t.contact_address} (${t.channel})`, summary: text.slice(0, 600), entity_type: 'comms_message', entity_id: mid, risk_level: 'normal', draft_payload: { body: text.slice(0, 4000), channel: t.channel, to: t.contact_address, method, send_at } });
      check(db.prepare('SELECT 1 FROM comms_messages m JOIN comms_bindings b ON b.message_id=m.id AND b.approval_id=m.approval_id WHERE m.id=? AND m.organisation_id=? AND m.approval_id=?').get(mid,org,a.id));
      return a;
    }).immediate();
    return { ok: true, message_id: mid, approval_id: approval.id, reference_code: approval.reference_code, method, body: text, scheduled_for: send_at || null };
  }
  function takeReply(org,id,scheduled,allowed) {
    return claimReply(db,org,id,scheduled,allowed,canApprove,(tenant,ch,address)=>normAddr(ch,address,countryOfOwner(tenant)));
  }
  // Scheduled replies go out only when approved and due. Unapproved ones wait until their approval expires.
  async function sendDue(org = null, allowed = () => org === null) {
    if (org !== null && (typeof org !== 'string' || !org.trim())) {
      throw new Error('Invalid communications dispatch scope.');
    }
    if(allowed())recoverInterrupted(db,org);
    const due = db.prepare(
      "SELECT s.*, m.status mstatus FROM comms_message_schedule s " +
      "JOIN comms_messages m ON m.id=s.message_id AND m.organisation_id=s.organisation_id " +
      "JOIN comms_threads t ON t.id=m.thread_id AND t.organisation_id=m.organisation_id " +
      "WHERE s.state='waiting' AND s.send_at<=?" +
      (org === null ? "" : " AND s.organisation_id=?")
    ).all(...(org === null ? [iso()] : [iso(), org]));
    let sent = 0;
    for (const s of due) {
      if (s.mstatus === 'rejected') { db.prepare("UPDATE comms_message_schedule SET state='cancelled',error='Rejected',updated_at=? WHERE message_id=?").run(iso(), s.message_id); continue; }
      if (s.mstatus !== 'approved') continue;
      const msg = takeReply(s.organisation_id,s.message_id,true,allowed);
      if (!msg) continue;
      let ext=null;
      try {
        const accountScope = communicationTracking.accountScope(msg.organisation_id,msg.channel);
        ext = await dispatch(msg);
        if (typeof ext !== 'string' || !ext.trim()) throw new Error('Provider acknowledgement missing; delivery requires reconciliation.');
        db.transaction(() => {
          if (['email','sms'].includes(msg.channel)) {
            const tracked = communicationTracking.record({ organisationId:msg.organisation_id, accountScope,
              channel:msg.channel, recipient:msg.contact_address, category:'customer_reply', sourceId:'reply:'+msg.id,
              subject:msg.subject }, { sent:true, [msg.channel==='email'?'email_id':'message_id']:ext });
            if (!tracked) throw new Error('Tracking unavailable. Reconcile before sending again.');
          }
          finishReply(db,msg,'accepted',ext);
        }).immediate();
        sent++;
      }
      catch (e) {
        const refused=!ext && ['NOT_CONFIGURED','PROVIDER_REJECTED'].includes(e.code);
        finishReply(db,msg,refused?'failed':'reconciliation_required',ext);
        notify(msg.organisation_id,{kind:'comms_failed',title:refused?'Scheduled reply refused':'Check delivery with the provider',
          body:refused?'The provider did not accept this reply.':'Delivery is uncertain. Do not resend until checked.',link:'#communications/inbox'});
      }
    }
    return { sent, due: due.length };
  }
  function suggestions(org) {
    const threads = db.prepare("SELECT t.*, m.category, m.folder, m.escalation_level, (SELECT direction FROM comms_messages x WHERE x.thread_id=t.id ORDER BY occurred_at DESC LIMIT 1) last_direction, (SELECT MAX(occurred_at) FROM comms_messages x WHERE x.thread_id=t.id AND direction='inbound') last_inbound_at FROM comms_threads t LEFT JOIN comms_thread_meta m ON m.thread_id=t.id WHERE t.organisation_id=? AND COALESCE(m.folder,'inbox')='inbox' ORDER BY t.last_message_at DESC LIMIT 300").all(org);
    const reminders = db.prepare("SELECT w.id,w.title,w.start_at,c.name FROM work_orders w LEFT JOIN tenant_customers c ON c.id=w.customer_id WHERE w.organisation_id=? AND w.start_at BETWEEN ? AND ? AND w.completed_at IS NULL AND w.status<>'cancelled' ORDER BY w.start_at LIMIT 20").all(org, iso(), iso(Date.now() + 2 * 86400000));
    const reminderRule = db.prepare("SELECT enabled FROM automation_rules WHERE organisation_id=? AND rule_key='appointment_reminders'").get(org)?.enabled;
    const esc = db.prepare("SELECT t.id,t.contact_name,t.contact_address,m.escalation_json,m.summary FROM comms_thread_meta m JOIN comms_threads t ON t.id=m.thread_id WHERE m.organisation_id=? AND m.escalation_level IN ('urgent','high') AND t.status<>'closed' ORDER BY m.updated_at DESC LIMIT 20").all(org).map((r) => ({ thread_id: r.id, contact: r.contact_name || r.contact_address, summary: r.summary, ...J(r.escalation_json, {}) }));
    const dups = db.prepare("SELECT t.id,t.contact_name,t.contact_address,m.duplicates_json FROM comms_thread_meta m JOIN comms_threads t ON t.id=m.thread_id WHERE m.organisation_id=? AND m.duplicates_json NOT IN ('[]','') ORDER BY m.updated_at DESC LIMIT 20").all(org).map((r) => ({ thread_id: r.id, contact: r.contact_name || r.contact_address, items: J(r.duplicates_json, []) }));
    const leads = db.prepare("SELECT t.id,t.contact_name,t.contact_address,m.lead_score,m.lead_band,m.lead_reasons_json,m.summary FROM comms_thread_meta m JOIN comms_threads t ON t.id=m.thread_id WHERE m.organisation_id=? AND m.lead_band IN ('hot','warm') AND m.folder='inbox' AND m.enquiry_id IS NULL ORDER BY m.lead_score DESC LIMIT 20").all(org).map((r) => ({ thread_id: r.id, contact: r.contact_name || r.contact_address, score: r.lead_score, band: r.lead_band, reasons: J(r.lead_reasons_json, []), summary: r.summary, basis: 'estimate' }));
    return { follow_ups: followUps({ threads }), escalations: esc, duplicates: dups, leads, reminders: { rule_on: Boolean(reminderRule), upcoming: reminders } };
  }

  // ---------------- website contact forms ----------------
  function contactForm(slug, d) {
    const org = db.prepare('SELECT o.id FROM organisations o WHERE o.slug=?').get(slug)?.id || db.prepare('SELECT owner_key id FROM seo_sites WHERE slug=?').get(slug)?.id;
    if (!org || isPlatform(org)) return { ok: false, status: 404, error: 'This form is not available.' };
    const address = d.email || d.phone;
    const r = pipeline.createEnquiry(org, 'website_form', { title: `Website enquiry from ${d.name}`.slice(0, 240), details: d.message, channel: 'website', source_code: d.sp_src || undefined, customer: { name: d.name, email: d.email || null, phone: d.phone || null } });
    const inbound = recordInboundRef.current(db, { organisation_id: org, channel: 'website', contact_address: address, contact_name: d.name, subject: 'Website enquiry', body: d.message, provider: 'website_form', external_message_id: null });
    db.prepare('UPDATE comms_thread_meta SET enquiry_id=COALESCE(enquiry_id,?),customer_id=COALESCE(customer_id,?) WHERE thread_id=?').run(r.id, r.customer_id, inbound.thread_id);
    for (const [ch, a] of [['email', d.email], ['sms', d.phone]]) if (a && d.marketing_consent) consent(org, ch, a, { status: 'granted', source: 'website_form', evidence: `Ticked "${d.consent_text || 'Send me news and offers'}" on the contact form`, customer_id: r.customer_id }, null);
    notify(org, { kind: 'website_enquiry', title: 'New website enquiry', body: `${d.name}: ${String(d.message).slice(0, 120)}`, link: '#work/enquiries' });
    return { ok: true, enquiry_id: r.id };
  }
  const recordInboundRef = { current: null };

  // ---------------- consent, suppression, unsubscribe ----------------
  function consent(owner, channel, address, { status, source, evidence = '', customer_id = null }, actor) {
    const a = normAddr(channel, address, countryOfOwner(owner)); if (!a) return false;
    db.prepare(`INSERT INTO marketing_consents(owner_key,channel,address,customer_id,status,source,evidence,recorded_by,granted_at,withdrawn_at,updated_at) VALUES (?,?,?,?,?,?,?,?,?,?,?) ON CONFLICT(owner_key,channel,address) DO UPDATE SET status=excluded.status,source=excluded.source,evidence=excluded.evidence,recorded_by=excluded.recorded_by,customer_id=COALESCE(excluded.customer_id,marketing_consents.customer_id),granted_at=CASE WHEN excluded.status='granted' THEN excluded.granted_at ELSE marketing_consents.granted_at END,withdrawn_at=CASE WHEN excluded.status='withdrawn' THEN excluded.withdrawn_at ELSE NULL END,updated_at=excluded.updated_at`)
      .run(owner, channel, a, customer_id, status, source, String(evidence).slice(0, 500), actor, status === 'granted' ? iso() : null, status === 'withdrawn' ? iso() : null, iso());
    if (status === 'granted') db.prepare("DELETE FROM marketing_suppressions WHERE owner_key=? AND channel=? AND address=? AND reason IN ('unsubscribe','stop_reply','unsubscribe_reply','manual')").run(owner, channel, a);
    return true;
  }
  function suppress(owner, channel, address, reason, source, actor) {
    const a = normAddr(channel, address, countryOfOwner(owner)); if (!a) return false;
    db.prepare('INSERT OR IGNORE INTO marketing_suppressions(owner_key,channel,address,reason,source,created_by,created_at) VALUES (?,?,?,?,?,?,?)').run(owner, channel, a, reason, source || null, actor || null, iso());
    db.prepare("UPDATE marketing_consents SET status='withdrawn',withdrawn_at=?,updated_at=? WHERE owner_key=? AND channel=? AND address=?").run(iso(), iso(), owner, channel, a);
    return true;
  }
  const token = (campaignId, address) => crypto.createHmac('sha256', secret()).update(`${campaignId}|${address}`).digest('base64url').slice(0, 32);
  function unsubscribe(tok, how = 'link') {
    const r = db.prepare('SELECT r.*, c.channel FROM comms_campaign_recipients r JOIN comms_campaigns c ON c.id=r.campaign_id AND c.owner_key=r.owner_key WHERE r.token=?').get(String(tok || ''));
    if (!r) return null;
    suppress(r.owner_key, r.channel === 'sms' ? 'sms' : 'email', r.address, 'unsubscribe', `campaign ${r.campaign_id} (${how})`, null);
    db.prepare('UPDATE comms_campaign_recipients SET unsubscribed_at=COALESCE(unsubscribed_at,?) WHERE token=?').run(iso(), r.token);
    return { business: business(r.owner_key).name, address: r.address, channel: r.channel };
  }
  function click(tok) { const r = db.prepare('SELECT r.*, c.cta_url FROM comms_campaign_recipients r JOIN comms_campaigns c ON c.id=r.campaign_id AND c.owner_key=r.owner_key WHERE r.token=?').get(String(tok || '')); if (!r || !r.cta_url) return null; db.prepare('UPDATE comms_campaign_recipients SET clicked_at=COALESCE(clicked_at,?) WHERE token=?').run(iso(), r.token); return r.cta_url; }

  // ---------------- audiences ----------------
  // Marketing goes only to people with recorded consent for that channel and never to suppressed addresses.
  function audience(owner, channel, segment = {}) {
    if (channel === 'social') return { eligible: [], excluded: { no_consent: 0, suppressed: 0, no_address: 0 }, total: 0 };
    const rows = isPlatform(owner)
      ? (channel === 'email' ? db.prepare("SELECT id, email address, full_name name, NULL customer_id, organisation_name area FROM newsletter_subscribers WHERE status='subscribed'").all() : [])
      : db.prepare(`SELECT c.id customer_id, c.name, c.email, c.phone, c.address, c.status, c.source, c.created_at,
          (SELECT MAX(start_at) FROM work_orders w WHERE w.customer_id=c.id AND w.organisation_id=c.organisation_id AND ${serviceWorkOrderPredicate(db)}) last_job,
          (SELECT GROUP_CONCAT(lower(title),' | ') FROM work_orders w WHERE w.customer_id=c.id AND w.organisation_id=c.organisation_id AND ${serviceWorkOrderPredicate(db)}) job_titles
          FROM tenant_customers c WHERE c.organisation_id=?`).all(owner).filter((c) => {
        if (segment.statuses?.length && !segment.statuses.includes(c.status)) return false;
        if (segment.sources?.length && !segment.sources.includes(c.source)) return false;
        if (segment.area && !String(c.address || '').toLowerCase().includes(String(segment.area).toLowerCase())) return false;
        if (segment.service && !String(c.job_titles || '').includes(String(segment.service).toLowerCase())) return false;
        if (segment.last_job_before && !(c.last_job && c.last_job < segment.last_job_before)) return false;
        if (segment.last_job_after && !(c.last_job && c.last_job >= segment.last_job_after)) return false;
        if (segment.created_after && c.created_at < segment.created_after) return false;
        return true;
      }).map((c) => ({ ...c, address: channel === 'email' ? normEmail(c.email) : normPhone(c.phone, countryOfOwner(owner)) }));
    const excluded = { no_consent: 0, suppressed: 0, no_address: 0 }, eligible = [], seen = new Set();
    for (const r of rows) {
      const a = isPlatform(owner) ? normEmail(r.address) : r.address;
      if (!a || (channel === 'email' && !/@/.test(a)) || (channel === 'sms' && !/^\+?\d{9,15}$/.test(a))) { excluded.no_address++; continue; }
      if (seen.has(a)) continue; seen.add(a);
      if (db.prepare('SELECT 1 FROM marketing_suppressions WHERE owner_key=? AND channel=? AND address=?').get(owner, channel, a)) { excluded.suppressed++; continue; }
      if (!isPlatform(owner) && !db.prepare("SELECT 1 FROM marketing_consents WHERE owner_key=? AND channel=? AND address=? AND status='granted'").get(owner, channel, a)) { excluded.no_consent++; continue; }
      eligible.push({ subscriber_id:isPlatform(owner)?r.id:null, address: a, customer_id: r.customer_id || null, name: r.name || '' });
    }
    return { eligible, excluded, total: rows.length };
  }

  // ---------------- campaigns ----------------
  function campaignOut(c) { if (!c) return null; const aud = audience(c.owner_key, c.channel, J(c.segment_json, {})); return { ...c, frozen_count:db.prepare('SELECT json_array_length(audience) n FROM comms_campaign_bindings WHERE run_id=? AND campaign_id=? AND owner_key=?').get(c.run_id,c.id,c.owner_key)?.n ?? null, media: mediaOf(c).map((m) => ({ id: m.id, kind: m.kind, name: m.original_name })), segment: J(c.segment_json, {}), social_targets: J(c.social_targets_json, []), segment_json: undefined, social_targets_json: undefined, audience: { eligible: aud.eligible.length, excluded: aud.excluded, total: aud.total, sample: aud.eligible.slice(0, 5).map((r) => r.name || r.address) }, stats: counts(c.id), recommendations: recommend(c), compliance: compliance(c) }; }
  function counts(id) {
    const r = db.prepare(`SELECT COUNT(DISTINCT r.token) recipients,
      COUNT(DISTINCT CASE WHEN r.status='sent' THEN r.token END) sent,
      COUNT(DISTINCT CASE WHEN r.status='reconciliation_required' THEN r.token END) unresolved,
      COUNT(DISTINCT CASE WHEN r.status IN ('sending','registered','queued') THEN r.token END) pending,
      COUNT(DISTINCT CASE WHEN r.status='failed' THEN r.token END) failed,
      COUNT(DISTINCT CASE WHEN r.clicked_at IS NOT NULL THEN r.token END) clicked,
      COUNT(DISTINCT CASE WHEN r.unsubscribed_at IS NOT NULL THEN r.token END) unsubscribed,
      COUNT(DISTINCT CASE WHEN d.status IN ('delivered','opened') THEN r.token END) delivered,
      COUNT(DISTINCT CASE WHEN d.status='opened' THEN r.token END) opened
      FROM comms_campaign_recipients r JOIN comms_campaigns c ON c.id=r.campaign_id AND c.owner_key=r.owner_key
      LEFT JOIN communication_deliveries d ON r.status='sent' AND d.organisation_id=r.owner_key AND d.channel=c.channel
        AND d.provider=CASE c.channel WHEN 'email' THEN 'resend' WHEN 'sms' THEN 'telnyx' END
        AND d.provider_id=r.provider_id AND d.recipient=r.address AND d.category='marketing' AND d.source_id='campaign:'||r.token
      WHERE r.campaign_id=?`).get(id);
    const {delivered,opened} = r;
    const c = db.prepare('SELECT owner_key,sent_at FROM comms_campaigns WHERE id=?').get(id);
    const replies = c?.sent_at && !isPlatform(c.owner_key) ? db.prepare("SELECT COUNT(DISTINCT m.thread_id) n FROM comms_thread_meta m WHERE m.campaign_id=? AND m.organisation_id=?").get(id,c.owner_key).n : 0;
    const enquiries = c?.sent_at && !isPlatform(c.owner_key) ? db.prepare("SELECT COUNT(*) n FROM tenant_documents d WHERE d.organisation_id=? AND d.kind='enquiry' AND d.created_at>=? AND d.created_at<=? AND d.customer_id IN (SELECT customer_id FROM comms_campaign_recipients WHERE campaign_id=? AND owner_key=d.organisation_id AND status='sent')").get(c.owner_key, c.sent_at, iso(Date.parse(c.sent_at) + 30 * 86400000), id).n : 0;
    return { unresolved:r.unresolved, pending:r.pending, recipients: r.recipients || 0, sent: r.sent || 0, failed: r.failed || 0, delivered, opened, clicked: r.clicked || 0, unsubscribed: r.unsubscribed || 0, replies, enquiries_30d: enquiries, note: 'From provider receipts and Oprun records. Opens are a tracking signal and undercount (many apps block it).' };
  }
  function compliance(c) {
    const issues = [];
    if (c.channel === 'email') { if (!c.subject) issues.push('Add a subject line.'); }
    if (c.channel === 'sms' && String(c.body).length + 30 > 320) issues.push('SMS is longer than two messages once the opt-out line is added.');
    if (!String(c.body).trim()) issues.push('Write the message.');
    const b = business(c.owner_key);
    if (c.channel !== 'social' && !b.name) issues.push('Your business name is needed to identify you as the sender.');
    if (c.channel === 'email' && !b.address && !b.abn) issues.push('Add your business address or ABN so recipients can identify you (shown in the footer).');
    if (/\{(?!first_name\})[^}]*\}/.test(c.body)) issues.push('Only {first_name} can be used as a placeholder.');
    return { ok: !issues.length, issues, rules: ['Only people who agreed to marketing on this channel receive it.', 'Every message identifies the business and has a working unsubscribe (email link, SMS "Reply STOP").', 'Unsubscribes and STOP replies are honoured straight away, and suppressed addresses are never sent to.', 'Every bulk send needs approval by an authorised person.'] };
  }
  // AI creative recommendations: plain rules from the message itself, plus what earlier campaigns measured.
  function recommend(c) {
    const out = [], body = String(c.body || '');
    if (c.channel === 'email') { const s = String(c.subject || ''); if (s.length < 20 || s.length > 60) out.push(`Subject is ${s.length} characters; 20 to 60 usually reads best on phones.`); if (!/\{first_name\}/.test(body)) out.push('Add {first_name} to the greeting to personalise it.'); if (!c.cta_url) out.push('Add one clear link (for example "Book a service") so you can see who clicked.'); if (SPAM_WORDS.test(`${s} ${body}`)) out.push('Words like "FREE!!!" or "guaranteed" make messages look like spam; say it plainly.'); if (/[A-Z]{6,}/.test(s)) out.push('Avoid capitals in the subject.'); }
    if (c.channel === 'sms') { if (body.length > 140) out.push(`SMS is ${body.length} characters; keep it under 140 so the opt-out line fits in one message.`); if (!/\b(book|call|reply|visit|quote)\b/i.test(body)) out.push('Say what to do next (book, call, reply).'); }
    if (c.channel === 'social') { if (body.length > 280) out.push('Shorter posts work better on X; the calendar lets you adjust each platform.'); if (!c.social_targets_json || !J(c.social_targets_json, []).length) out.push('Choose at least one platform.'); }
    const past = db.prepare("SELECT id FROM comms_campaigns WHERE owner_key=? AND channel=? AND status='sent' AND id<>? ORDER BY sent_at DESC LIMIT 10").all(c.owner_key, c.channel, c.id).map((x) => ({ id: x.id, ...counts(x.id) })).filter((x) => x.sent >= 5);
    if (past.length) { const best = past.sort((a, b) => b.clicked / b.sent - a.clicked / a.sent)[0]; out.push(`Your best recent ${c.channel} campaign had ${Math.round((best.clicked / best.sent) * 100)}% clicks from ${best.sent} sends (measured).`); }
    else out.push('General guidance, not measured for your audience: mid-week mornings are a common choice for service businesses.');
    return out;
  }
  function saveCampaign(owner, d, actor, id = null) {
    const now = iso();
    const media = [...new Set(d.media_ids || [])];
    if (media.length && mediaRows(owner, media).length !== media.length) return { ok: false, status: 400, error: 'One of the photos or videos is not in your media library. Upload it again.' };
    if (id) {
      const c = db.prepare('SELECT * FROM comms_campaigns WHERE id=? AND owner_key=?').get(id, owner); if (!c) return { ok: false, status: 404, error: 'Campaign not found.' };
      if (!['draft','rejected'].includes(c.status) || d.revision!==c.revision || c.channel!==d.channel) return { ok: false, status: 409, error: 'This draft changed or is no longer editable. Reload it.' };
      const changed = db.prepare("UPDATE comms_campaigns SET name=?,subject=?,body=?,cta_url=?,segment_json=?,social_targets_json=?,send_at=?,media_json=?,revision=revision+1,status='draft',approved_revision=NULL,updated_at=? WHERE id=? AND owner_key=? AND revision=? AND status IN ('draft','rejected')").run(d.name, d.subject || null, d.body, d.cta_url || null, JSON.stringify(d.segment || {}), JSON.stringify(d.social_targets || []), d.send_at || null, JSON.stringify(media), now, id, owner, c.revision);
      if(!changed.changes)return {ok:false,status:409,error:'Reload the latest draft.'};
      return { ok: true, campaign: campaignOut(db.prepare('SELECT * FROM comms_campaigns WHERE id=?').get(id)) };
    }
    const nid = uid();
    db.prepare("INSERT INTO comms_campaigns(id,owner_key,name,channel,status,subject,body,cta_url,segment_json,social_targets_json,send_at,media_json,created_by,created_at,updated_at) VALUES (?,?,?,?,'draft',?,?,?,?,?,?,?,?,?,?)").run(nid, owner, d.name, d.channel, d.subject || null, d.body, d.cta_url || null, JSON.stringify(d.segment || {}), JSON.stringify(d.social_targets || []), d.send_at || null, JSON.stringify(media), actor, now, now);
    return { ok: true, campaign: campaignOut(db.prepare('SELECT * FROM comms_campaigns WHERE id=?').get(nid)) };
  }
  // Request approval: every bulk send is Level 3 in the automation engine (send_campaign), with its numbers shown.
  const campaigns=createCampaignDispatch({db,env,transportEnv,business,publicBase,token,tracking:communicationTracking,
    currentAddress:(c,row)=>normAddr(c.channel,c.channel==='email'?row.email:row.phone,countryOfOwner(c.owner_key))});
  async function requestSend(owner, id, actor) {
    const staged=db.transaction(()=>{
      const c = db.prepare('SELECT * FROM comms_campaigns WHERE id=? AND owner_key=?').get(id, owner); if (!c) return { ok: false, status: 404, error: 'Campaign not found.' };
      if (!['draft', 'rejected'].includes(c.status)) return { ok: false, status: 409, error: c.status === 'pending_approval' ? 'This campaign is already waiting for approval.' : 'This campaign has already been approved or sent.' };
      const comp = compliance(c); if (!comp.ok) return { ok: false, status: 409, error: comp.issues.join(' ') };
      const aud=audience(owner,c.channel,J(c.segment_json,{}));
      if(c.channel!=='social' && !aud.eligible.length)return {ok:false,status:409,error:'No eligible recipients.'};
      const engine = engineRef.current;
      const r = engine.startRun({ id: null, scope: isPlatform(owner) ? 'platform' : 'business', organisation_id: isPlatform(owner) ? null : owner, current_version: 0 }, { trigger: 'manual', key: `campaign:${c.id}:r${c.revision}`, payload: { campaign_id: c.id }, definition: { trigger: 'manual', action: 'send_campaign', conditions: [], params: { campaign_id: c.id, revision: c.revision }, analysis: 'rules', always_approve: true, approval_expires_hours: 168 }, actor: actor ? { id: actor } : null });
      if(r.duplicate)return {ok:false,status:409,error:'This revision has already been submitted.'};
      campaigns.freeze(c,r.id,buildProposal(c,c.revision,aud),aud.eligible);
      check(db.prepare("UPDATE comms_campaigns SET status='pending_approval',run_id=?,updated_at=? WHERE id=? AND owner_key=? AND revision=? AND status IN ('draft','rejected')").run(r.id,iso(),id,owner,c.revision).changes===1);
      return r;
    }).immediate();
    if(!staged.id)return staged;
    await staged.promise;
    if(engineRef.current.runRow(staged.id)?.status!=='awaiting_approval'){
      db.prepare("UPDATE comms_campaigns SET status='rejected',revision=revision+1 WHERE id=? AND owner_key=? AND run_id=? AND status='pending_approval'").run(id,owner,staged.id);
      return {ok:false,status:409,error:'Approval could not be requested.'};
    }
    return {ok:true,run_id:staged.id};
  }
  function buildProposal(c,revision,aud) {
    const segments = c.channel === 'sms' ? Math.ceil((String(c.body).length + 30) / 153) : 0;
    const cost = c.channel === 'sms' && env.SMS_COST_CENTS ? aud.eligible.length * segments * Number(env.SMS_COST_CENTS) : null;
    return { campaign_id: c.id, revision, current_revision: c.revision, name: c.name, channel: c.channel, recipients: aud.eligible.length, excluded: aud.excluded, sample: aud.eligible.slice(0, 5).map((x) => x.name || x.address), send_at: c.send_at, subject: c.subject, body: c.body, estimated_cost_cents: cost, social_targets: J(c.social_targets_json, []) };
  }
  // Called by the approved run. Sends in batches through the job queue; can be paused; never sends a changed draft.
  function approveCampaign(owner,p,run) {
    return campaigns.activate(owner,p,run,socialCampaign);
  }
  function socialCampaign(owner, c, approver) {
    const targets = J(c.social_targets_json, []); const ids = [];
    // Social posts join the content calendar already approved (this approval is the sign-off). The calendar publishes
    // them on time through the connected accounts, or shows them as failed if an account is not connected.
    const media = J(c.media_json, []), m = mediaOf(c), postType = m.some((x) => x.kind === 'video') ? 'reel' : m.length > 1 ? 'carousel' : m.length ? 'image' : 'text';
    for (const t of targets) { const id = uid(); db.prepare("INSERT INTO growth_calendar(id,organisation_id,plan_day,scheduled_at,platform,pillar,post_type,hook,body,status,approved_by,approved_at,created_at,updated_at,media_json) VALUES (?,?,0,?,?,'campaign',?,?,?,'approved',?,?,?,?,?)").run(id, owner, c.send_at || iso(), t, postType, String(c.name).slice(0, 300), String(c.body).slice(0, 3000), approver || null, iso(), iso(), iso(), JSON.stringify(media)); ids.push(id); }
    db.prepare("UPDATE comms_campaigns SET status='scheduled',social_targets_json=?,updated_at=? WHERE id=?").run(JSON.stringify(targets.map((t, i) => ({ platform: t, calendar_id: ids[i] }))), iso(), c.id);
    return { calendar_items: ids.length };
  }
  async function sendBatch(owner, campaignId, { batch = 50, isPaused = () => false } = {}) {
    if(typeof owner!=='string' || !owner.trim())return {done:true,skipped:'Missing campaign owner'};
    recoverInterrupted(db,owner);
    const c = db.prepare('SELECT * FROM comms_campaigns WHERE id=? AND owner_key=?').get(campaignId, owner);
    if(c?.status==='reconciliation_required')return {done:false,reconciliation_required:true,sent_now:0};
    if (!c || !['approved', 'scheduled', 'sending'].includes(c.status) || c.approved_revision !== c.revision) return { done: true, skipped: 'not approved' };
    if(!db.prepare('SELECT 1 FROM comms_campaign_bindings WHERE run_id=? AND owner_key=? AND campaign_id=? AND activated_at IS NOT NULL').get(c.run_id,owner,c.id))
      return {done:true,skipped:'No active campaign approval',sent_now:0};
    if (c.send_at && Date.parse(c.send_at) > Date.now()) return { done: false, wait_until: c.send_at };
    if (isPaused()) return { done: false, paused: true };
    // T-170: marketing goes out only Mon–Fri 9am–8pm and Sat 9am–5pm in the business's time zone (the strictest common
    // rules, e.g. US federal and state quiet hours). Outside the window the batch waits for the next opening.
    if (['email', 'sms'].includes(c.channel) && env.MARKETING_SEND_WINDOW !== 'off') { const next = nextMarketingWindow(timeZoneOf(owner)); if (next) return { done: false, wait_until: next, reason: 'outside_send_window' }; }
    const rows=db.prepare("SELECT token FROM comms_campaign_recipients WHERE campaign_id=? AND owner_key=? AND status='queued' LIMIT ?").all(c.id,owner,batch);
    let submitted=0;
    for(const row of rows) {
      if(isPaused())break;
      let attempt;
      try { attempt=campaigns.claim(owner,campaignId,row.token); }
      catch { campaigns.hold(owner,campaignId); break; }
      if(!attempt)continue;
      const {c,r,via,accountScope,brand}=attempt;
      const text=c.body.replace(/\{first_name\}/g,String(r.name || '').split(' ')[0] || 'there');
      let pid=null;
      try {
        pid=await bindWorkspace(db,isPlatform(owner)?null:owner,{actor:'scheduled_job',source:'campaign.'+c.channel},
          ()=>c.channel==='email'?sendEmail(owner,brand,c,r,text,via):sendSms(owner,brand,c,r,text,via));
        if(typeof pid!=='string' || !pid.trim())throw new Error('Missing acknowledgement');
        db.transaction(()=>{
          campaigns.settle(attempt,'sent',pid,null);
          check(communicationTracking.record({organisationId:owner,accountScope,channel:c.channel,recipient:r.address,
            sourceId:'campaign:'+r.token,category:'marketing',subject:c.subject||c.name},
            {sent:true,[c.channel==='email'?'email_id':'message_id']:pid}));
        }).immediate();
        submitted++;
      } catch(e) {
        db.transaction(()=>{
          if(e.refused && !pid)campaigns.settle(attempt,'failed',null,'Provider refused the request.');
          else {
            campaigns.settle(attempt,'reconciliation_required',typeof pid==='string'?pid:null,'Check the provider before any replacement.');
            campaigns.hold(owner,campaignId);
          }
        }).immediate();
        if(!e.refused || pid)break;
      }
    }
    return {...campaigns.finish(owner,campaignId),sent_now:submitted};
  }
  async function sendEmail(owner,b,c,r,text,deliveryEnv) {
    const key = resendOutboundKey(deliveryEnv), from = isPlatform(owner) ? (env.PLATFORM_MAIL_FROM || env.SAAS_VERIFY_FROM) : deliveryEnv.SAAS_VERIFY_FROM;
    if (!key || !from) throw Object.assign(new Error('Email sending is not set up (RESEND_API_KEY and a verified sender).'), { stopAll: true });
    const unsub = `${publicBase()}/u/${r.token}`, link = c.cta_url ? `${publicBase()}/c/${r.token}` : null;
    const platform = platformBrand(env);
    const senderDetails = [`Sent by ${b.name}`, b.abn && `ABN ${b.abn}`, b.address].filter(Boolean).join(' · ');
    const brand = {
      ...(isPlatform(owner) ? platform : { name: b.name }),
      footer: [senderDetails, 'You agreed to receive these updates.'],
      links: [...platform.links, ['Unsubscribe', unsub]]
    };
    const rendered = renderEmail(brand, {
      heading: c.subject,
      paragraphs: text.split(/\n{2,}/),
      button: link ? { label: 'Find out more', url: link } : null,
      images: mediaOf(c).map((m) => (m.kind === 'photo' ? { src: mediaLink(owner, m.id), alt: '' } : { href: mediaLink(owner, m.id), alt: 'Watch the video' }))
    });
    const res = await fetchImpl(`${String(deliveryEnv.RESEND_API_BASE_URL || 'https://api.resend.com').replace(/\/$/, '')}/emails`, { method: 'POST', signal:AbortSignal.timeout(25000), headers: { authorization: `Bearer ${key}`, 'content-type': 'application/json' }, body: JSON.stringify({ from, to: [r.address], subject: c.subject, ...rendered, headers: { 'List-Unsubscribe': `<${unsub}>`, 'List-Unsubscribe-Post': 'List-Unsubscribe=One-Click' }, tags: [{ name: 'category', value: 'marketing' }] }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(j?.message || `Email provider answered ${res.status}`), { refused: [400,401,403,422].includes(res.status) });
    return j.id || null;
  }
  async function sendSms(owner,b,c,r,text,deliveryEnv) {
    const from = deliveryEnv.TELNYX_FROM_NUMBER || deliveryEnv.TELNYX_PHONE_NUMBER;
    if (!deliveryEnv.TELNYX_API_KEY || !from) throw Object.assign(new Error('SMS sending is not set up (Telnyx).'), { stopAll: true });
    const body = `${b.name}: ${text}${c.cta_url ? ` ${publicBase()}/c/${r.token}` : ''} Reply STOP to opt out`;
    const res = await fetchImpl(`${String(deliveryEnv.TELNYX_API_BASE_URL || 'https://api.telnyx.com/v2').replace(/\/$/, '')}/messages`, { method: 'POST', signal:AbortSignal.timeout(25000), headers: { authorization: `Bearer ${deliveryEnv.TELNYX_API_KEY}`, 'content-type': 'application/json' }, body: JSON.stringify({ from, to: r.address, text: body }) });
    const j = await res.json().catch(() => ({}));
    if (!res.ok) throw Object.assign(new Error(j?.errors?.[0]?.detail || `SMS provider answered ${res.status}`), { refused: [400,401,403,422].includes(res.status) });
    return j?.data?.id || null;
  }
  // Provider bounces and complaints suppress the address for its owner (Resend webhooks / Telnyx failures).
  function providerEvent(delivery, kind) {
    if (!['bounce','complaint'].includes(kind) || delivery?.provider!=='resend' || delivery.channel!=='email') return false;
    const row = db.prepare(`SELECT r.owner_key,r.address FROM comms_campaign_recipients r
      JOIN comms_campaigns c ON c.id=r.campaign_id AND c.owner_key=r.owner_key AND c.channel='email'
      JOIN communication_deliveries d ON d.organisation_id=r.owner_key AND d.provider_id=r.provider_id
        AND d.source_id='campaign:'||r.token AND d.recipient=r.address AND d.channel=c.channel
      WHERE d.id=? AND d.organisation_id=? AND d.provider='resend' AND d.category='marketing' AND r.status='sent'`)
      .get(delivery.id,delivery.organisation_id);
    return row ? suppress(row.owner_key,'email',row.address,kind,`provider ${kind}`,null) : false;
  }

  // ---------------- send to every ready channel at once (T-178) ----------------
  const SOCIAL = [['facebook', 'meta', 'Facebook'], ['instagram', 'meta', 'Instagram'], ['linkedin', 'linkedin', 'LinkedIn'], ['x', 'x', 'X'], ['tiktok', 'tiktok', 'TikTok'], ['youtube', 'youtube', 'YouTube'], ['snapchat', 'snapchat', 'Snapchat']];
  function channelsReady(owner) {
    const e = transportEnv(owner);
    const email = Boolean(resendOutboundKey(e) && (isPlatform(owner) ? (env.PLATFORM_MAIL_FROM || env.SAAS_VERIFY_FROM) : e.SAAS_VERIFY_FROM));
    const sms = !isPlatform(owner) && Boolean(e.TELNYX_API_KEY && (e.TELNYX_FROM_NUMBER || e.TELNYX_PHONE_NUMBER));
    let conns = [];
    if (!isPlatform(owner)) { try { conns = db.prepare('SELECT provider,status,account_label FROM organisation_integrations WHERE organisation_id=?').all(owner); } catch { conns = []; } }
    const social = SOCIAL.map(([id, provider, label]) => { const c = conns.find((x) => x.provider === provider); return { id, label, connected: c?.status === 'connected', account: c?.account_label || null }; });
    return { email, sms, social };
  }
  function saveBundle(owner, d, actor) {
    const channels = [...new Set(d.channels)];
    if (channels.includes('social') && !(d.social_targets || []).length) return { ok: false, status: 400, error: 'Choose at least one social platform, or untick Social post.' };
    const gid = uid(); const out = [];
    try { db.transaction(() => {
      for (const ch of channels) {
        const r = saveCampaign(owner, { ...d, channel: ch, subject: ch === 'email' ? d.subject : undefined, cta_url: ch === 'social' ? undefined : d.cta_url, social_targets: ch === 'social' ? d.social_targets : [], segment: ch === 'social' ? {} : d.segment }, actor);
        if (!r.ok) throw Object.assign(new Error(r.error), { status: r.status });
        db.prepare('UPDATE comms_campaigns SET group_id=? WHERE id=?').run(gid, r.campaign.id);
        out.push(campaignOut(db.prepare('SELECT * FROM comms_campaigns WHERE id=?').get(r.campaign.id)));
      }
    })(); } catch (e) { if (e.status) return { ok: false, status: e.status, error: e.message }; throw e; }
    return { ok: true, group_id: gid, campaigns: out };
  }
  // Each channel still goes through its own Level 3 approval with its own numbers; one tap submits them all and the
  // answer says which ones could not be submitted and why (for example nobody agreed to SMS marketing).
  async function submitBundle(owner, gid, actor) {
    const rows = db.prepare("SELECT id,channel FROM comms_campaigns WHERE owner_key=? AND group_id=? ORDER BY created_at").all(owner, gid);
    if (!rows.length) return { ok: false, status: 404, error: 'Campaign not found.' };
    const results = [];
    for (const r of rows) { const x = await requestSend(owner, r.id, actor); results.push({ campaign_id: r.id, channel: r.channel, ok: x.ok, error: x.ok ? null : x.error }); }
    return { ok: results.some((x) => x.ok), status: 409, results, error: results.some((x) => x.ok) ? null : results.map((x) => `${x.channel}: ${x.error}`).join(' ') };
  }
  return { channelsReady, saveBundle, submitBundle, analyse, onInbound, inbox, folderCounts, thread, move, link, linkFromInbox, reply, takeReply, sendDue, suggestions, contactForm, recordInboundRef, consent, suppress, unsubscribe, click, audience, campaignOut, saveCampaign, requestSend, campaignProposal:campaigns.proposal, registerCampaign:campaigns.register, cancelCampaign:campaigns.cancel, approveCampaign, sendBatch, providerEvent, counts, business, normAddr };
}
