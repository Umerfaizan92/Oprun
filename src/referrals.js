// Individual referral identities and three-level attribution (CENTRAL-262/264).
//
// - Every eligible subscriber owner and employee can have a personal code, a signed link and a QR code. Historical
//   organisation codes (referral_codes, "SP-…") keep working and are mirrored as organisation identities.
// - Attribution happens once per new business (UNIQUE), up to three levels: the direct referrer, their referrer and
//   the one above. Missing levels simply stay empty (any share stays with OPRUN).
// - Rejected: inactive codes, self-referral (same person or email), people already in the referring business,
//   circular chains. High velocity is held for review.
// - Qualification needs a settled OPRUN invoice for the referred business; a void invoice or an opened refund review
//   reverses it. Staff can also reverse for a chargeback or fraud, with an append-only audit trail.
// - A referral never creates employment, tenant membership or any permission. Rewards and payouts stay disabled
//   (REFERRAL_MODEL) until legal, accounting and Founder approval; reward_cents is never written here.
// - Privacy: a referrer sees their own direct referrals by business name initial only, and indirect levels as counts.
import crypto from 'node:crypto';
import QRCode from 'qrcode';
import { REFERRAL_MODEL } from './commercial-config.js';

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; // no 0/O/1/I
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex');
export const normaliseCode = (c) => String(c || '').trim().toUpperCase().replace(/\s+/g, '').slice(0, 40);

export function createReferrals({ db, secret, baseUrl = () => '', velocityPerDay = 20 }) {
  if (!secret) throw new Error('Referral signing needs a server secret.');
  db.exec(`CREATE TABLE IF NOT EXISTS referral_identities(
      id TEXT PRIMARY KEY, code TEXT NOT NULL UNIQUE, kind TEXT NOT NULL CHECK(kind IN ('personal','organisation')),
      user_id TEXT, organisation_id TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'active' CHECK(status IN ('active','revoked')),
      created_at TEXT NOT NULL, revoked_at TEXT);
    CREATE UNIQUE INDEX IF NOT EXISTS idx_referral_identity_person ON referral_identities(organisation_id, user_id) WHERE kind='personal';
    CREATE TABLE IF NOT EXISTS referral_attributions(
      id TEXT PRIMARY KEY, referred_organisation_id TEXT NOT NULL UNIQUE, referred_user_id TEXT, code_used TEXT NOT NULL,
      channel TEXT NOT NULL DEFAULT 'code' CHECK(channel IN ('code','link','qr')),
      level1_identity TEXT, level2_identity TEXT, level3_identity TEXT,
      status TEXT NOT NULL CHECK(status IN ('registered','review','qualified','reversed','rejected')), reason TEXT,
      settlement_reference TEXT, created_at TEXT NOT NULL, qualified_at TEXT, reversed_at TEXT);
    CREATE INDEX IF NOT EXISTS idx_referral_attr_l1 ON referral_attributions(level1_identity, created_at);
    CREATE INDEX IF NOT EXISTS idx_referral_attr_l2 ON referral_attributions(level2_identity);
    CREATE INDEX IF NOT EXISTS idx_referral_attr_l3 ON referral_attributions(level3_identity);
    CREATE TABLE IF NOT EXISTS referral_audit(id INTEGER PRIMARY KEY, attribution_id TEXT, identity_id TEXT, action TEXT NOT NULL,
      actor TEXT NOT NULL, detail TEXT, created_at TEXT NOT NULL, previous_hash TEXT NOT NULL, hash TEXT NOT NULL);
    CREATE TRIGGER IF NOT EXISTS referral_audit_no_update BEFORE UPDATE ON referral_audit BEGIN SELECT RAISE(ABORT,'Append-only referral audit'); END;
    CREATE TRIGGER IF NOT EXISTS referral_audit_no_delete BEFORE DELETE ON referral_audit BEGIN SELECT RAISE(ABORT,'Append-only referral audit'); END;`);

  const now = () => new Date().toISOString();
  function audit(action, actor, { attribution = null, identity = null, detail = null } = {}) {
    const prev = db.prepare('SELECT hash FROM referral_audit ORDER BY id DESC LIMIT 1').get()?.hash || '', at = now();
    const h = sha(JSON.stringify([prev, attribution, identity, action, actor, detail, at]));
    db.prepare('INSERT INTO referral_audit(attribution_id,identity_id,action,actor,detail,created_at,previous_hash,hash) VALUES (?,?,?,?,?,?,?,?)').run(attribution, identity, action, String(actor || 'system'), detail, at, prev, h);
  }
  function verifyAudit() {
    let prev = '';
    for (const r of db.prepare('SELECT * FROM referral_audit ORDER BY id').all()) {
      if (r.previous_hash !== prev || sha(JSON.stringify([prev, r.attribution_id, r.identity_id, r.action, r.actor, r.detail, r.created_at])) !== r.hash) return { ok: false, broken_at: r.id };
      prev = r.hash;
    }
    return { ok: true };
  }

  const sign = (code) => crypto.createHmac('sha256', secret).update('oprun-referral:' + code).digest('base64url').slice(0, 16);
  const verifyToken = (token) => {
    const m = /^([A-Z0-9-]{4,40})\.([A-Za-z0-9_-]{16})$/.exec(String(token || ''));
    if (!m) return null;
    const a = Buffer.from(sign(m[1])), b = Buffer.from(m[2]);
    return a.length === b.length && crypto.timingSafeEqual(a, b) ? m[1] : null;
  };
  const randomCode = (prefix) => prefix + Array.from(crypto.randomBytes(8), (x) => ALPHABET[x % ALPHABET.length]).join('');

  function insertIdentity(kind, code, orgId, userId) {
    const id = crypto.randomUUID();
    db.prepare('INSERT INTO referral_identities(id,code,kind,user_id,organisation_id,status,created_at) VALUES (?,?,?,?,?,?,?)').run(id, code, kind, userId || null, orgId, 'active', now());
    audit('identity.created', userId || 'system', { identity: id, detail: kind });
    return db.prepare('SELECT * FROM referral_identities WHERE id=?').get(id);
  }

  // The organisation's historical code. The derived "SP-" form is kept for compatibility; if it is already taken by
  // another business (previously dropped silently by INSERT OR IGNORE), a random code is issued instead.
  function ensureOrganisationCode(orgId, ownerUserId) {
    const existing = db.prepare('SELECT * FROM referral_codes WHERE organisation_id=?').get(orgId);
    if (existing) return existing;
    const at = now();
    for (let i = 0; i < 6; i++) {
      const code = i === 0 ? `SP-${orgId.replace(/-/g, '').slice(0, 8).toUpperCase()}` : randomCode('SP-');
      if (db.prepare('SELECT 1 FROM referral_codes WHERE code=?').get(code) || db.prepare('SELECT 1 FROM referral_identities WHERE code=?').get(code)) continue;
      db.prepare(`INSERT INTO referral_codes (id,organisation_id,owner_user_id,code,status,created_at,updated_at) VALUES (?,?,?,?,'active',?,?)`).run(crypto.randomUUID(), orgId, ownerUserId || null, code, at, at);
      return db.prepare('SELECT * FROM referral_codes WHERE organisation_id=?').get(orgId);
    }
    throw new Error('Could not issue a unique referral code.');
  }

  // Resolves a code to an identity; historical organisation codes are mirrored on first use.
  function identityByCode(raw) {
    const code = normaliseCode(raw);
    if (!code) return null;
    const hit = db.prepare('SELECT * FROM referral_identities WHERE code=?').get(code);
    if (hit) return hit;
    const legacy = db.prepare(`SELECT * FROM referral_codes WHERE code=?`).get(code);
    if (!legacy) return null;
    const row = insertIdentity('organisation', code, legacy.organisation_id, legacy.owner_user_id);
    if (legacy.status !== 'active') db.prepare(`UPDATE referral_identities SET status='revoked',revoked_at=? WHERE id=?`).run(now(), row.id);
    return db.prepare('SELECT * FROM referral_identities WHERE id=?').get(row.id);
  }
  const validCode = (raw) => { const i = identityByCode(raw); return Boolean(i && i.status === 'active'); };

  function eligible(orgId, userId) {
    const m = db.prepare(`SELECT m.role,u.email_verified FROM memberships m JOIN users u ON u.id=m.user_id WHERE m.organisation_id=? AND m.user_id=? AND COALESCE(m.status,'active')='active'`).get(orgId, userId);
    if (!m) return { ok: false, error: 'Only active members of this business can have a referral code.' };
    if (m.email_verified === 0) return { ok: false, error: 'Verify your email address before sharing a referral link.' };
    return { ok: true };
  }

  function personalIdentity(orgId, userId) {
    const e = eligible(orgId, userId);
    if (!e.ok) return e;
    let row = db.prepare(`SELECT * FROM referral_identities WHERE organisation_id=? AND user_id=? AND kind='personal'`).get(orgId, userId);
    for (let i = 0; !row && i < 6; i++) { try { row = insertIdentity('personal', randomCode('OP-'), orgId, userId); } catch (x) { if (!/UNIQUE/.test(String(x?.message))) throw x; } }
    if (!row) return { ok: false, error: 'Could not issue a unique referral code. Try again.' };
    return { ok: true, identity: row };
  }

  const linkFor = (code) => `${String(baseUrl() || '').replace(/\/$/, '')}/r/${code}.${sign(code)}`;

  // Called inside the account-creation transaction. Never throws; the account is created whatever happens here.
  function attribute({ code, organisationId, userId, email, channel = 'code' }) {
    try {
      const identity = identityByCode(code);
      if (!identity) return { ok: false, reason: 'unknown_code' };
      // CENTRAL-271: synthetic test workspaces never create referral attributions or rewards.
      try { if (db.prepare(`SELECT 1 FROM organisation_test_mode WHERE organisation_id=?`).get(organisationId)) return { ok: false, reason: 'test_workspace' }; } catch {}
      const at = now(), id = crypto.randomUUID();
      const reject = (reason) => {
        db.prepare(`INSERT OR IGNORE INTO referral_attributions(id,referred_organisation_id,referred_user_id,code_used,channel,status,reason,created_at) VALUES (?,?,?,?,?,'rejected',?,?)`).run(id, organisationId, userId, identity.code, channel, reason, at);
        audit('attribution.rejected', 'system', { attribution: id, identity: identity.id, detail: reason });
        return { ok: false, reason };
      };
      if (identity.status !== 'active') return reject('inactive_code');
      const referrer = identity.user_id && db.prepare('SELECT email FROM users WHERE id=?').get(identity.user_id);
      if (identity.user_id === userId || (referrer?.email && String(referrer.email).toLowerCase() === String(email || '').toLowerCase())) return reject('self_referral');
      if (identity.organisation_id === organisationId || db.prepare('SELECT 1 FROM memberships WHERE organisation_id=? AND user_id=?').get(identity.organisation_id, userId)) return reject('same_business');
      // Levels 2 and 3 come from how the referrer's own business was referred. A chain that loops is cut where it repeats.
      const parent = db.prepare(`SELECT level1_identity,level2_identity FROM referral_attributions WHERE referred_organisation_id=? AND status IN ('registered','review','qualified')`).get(identity.organisation_id);
      const chain = [identity.id, parent?.level1_identity || null, parent?.level2_identity || null];
      const orgs = new Set([organisationId]);
      for (let i = 0; i < chain.length; i++) {
        if (!chain[i]) { chain.fill(null, i); break; }
        const o = db.prepare('SELECT organisation_id FROM referral_identities WHERE id=?').get(chain[i])?.organisation_id;
        if (!o || orgs.has(o)) { chain.fill(null, i); if (i === 0) return reject('circular_referral'); break; }
        orgs.add(o);
      }
      const recent = db.prepare(`SELECT COUNT(*) n FROM referral_attributions WHERE level1_identity=? AND created_at>?`).get(identity.id, new Date(Date.now() - 86400000).toISOString()).n;
      const status = recent >= velocityPerDay ? 'review' : 'registered';
      const r = db.prepare(`INSERT OR IGNORE INTO referral_attributions(id,referred_organisation_id,referred_user_id,code_used,channel,level1_identity,level2_identity,level3_identity,status,reason,created_at) VALUES (?,?,?,?,?,?,?,?,?,?,?)`)
        .run(id, organisationId, userId, identity.code, ['code', 'link', 'qr'].includes(channel) ? channel : 'code', chain[0], chain[1], chain[2], status, status === 'review' ? 'velocity' : null, at);
      if (!r.changes) return { ok: false, reason: 'already_attributed' };
      audit('attribution.' + status, 'system', { attribution: id, identity: identity.id, detail: chain.filter(Boolean).length + ' level(s)' });
      return { ok: true, id, status, levels: chain.filter(Boolean).length };
    } catch (e) { return { ok: false, reason: 'error', error: e.message }; }
  }

  // Settled-payment qualification and reversal, derived from the authoritative billing records (no payment code is
  // changed): a paid OPRUN invoice qualifies; a void invoice or an opened refund review reverses.
  function reconcile() {
    const tables = new Set(db.prepare(`SELECT name FROM sqlite_master WHERE type='table'`).all().map((r) => r.name));
    if (!tables.has('platform_invoices')) return { qualified: 0, reversed: 0 };
    let qualified = 0, reversed = 0;
    const refundJoin = tables.has('platform_payment_refund_reviews') && tables.has('platform_payment_intake');
    const refunded = (invoiceId) => refundJoin && db.prepare(`SELECT 1 FROM platform_payment_refund_reviews r JOIN platform_payment_intake t ON t.id=r.intake_id WHERE t.invoice_id=?`).get(invoiceId);
    db.transaction(() => {
      for (const a of db.prepare(`SELECT * FROM referral_attributions WHERE status='registered'`).all()) {
        const inv = db.prepare(`SELECT id,payment_ref FROM platform_invoices WHERE organisation_id=? AND status='paid' ORDER BY paid_at LIMIT 1`).get(a.referred_organisation_id);
        if (!inv || refunded(inv.id)) continue;
        db.prepare(`UPDATE referral_attributions SET status='qualified',qualified_at=?,settlement_reference=? WHERE id=? AND status='registered'`).run(now(), inv.id, a.id);
        audit('attribution.qualified', 'system', { attribution: a.id, detail: 'settled invoice ' + inv.id }); qualified++;
      }
      for (const a of db.prepare(`SELECT * FROM referral_attributions WHERE status='qualified' AND settlement_reference IS NOT NULL`).all()) {
        const inv = db.prepare(`SELECT status FROM platform_invoices WHERE id=?`).get(a.settlement_reference);
        const why = !inv || inv.status === 'void' ? 'invoice_void' : refunded(a.settlement_reference) ? 'refund' : null;
        if (!why) continue;
        db.prepare(`UPDATE referral_attributions SET status='reversed',reason=?,reversed_at=? WHERE id=?`).run(why, now(), a.id);
        audit('attribution.reversed', 'system', { attribution: a.id, detail: why }); reversed++;
      }
    })();
    return { qualified, reversed };
  }

  function reverse(id, reason, actor) {
    if (!['refund', 'chargeback', 'fraud', 'duplicate', 'policy'].includes(reason)) return { ok: false, status: 400, error: 'Choose a reversal reason.' };
    const r = db.prepare(`UPDATE referral_attributions SET status='reversed',reason=?,reversed_at=? WHERE id=? AND status IN ('registered','review','qualified')`).run(reason, now(), id);
    if (!r.changes) return { ok: false, status: 404, error: 'No open referral with that id.' };
    audit('attribution.reversed', actor, { attribution: id, detail: reason });
    return { ok: true };
  }
  function release(id, actor) {
    const r = db.prepare(`UPDATE referral_attributions SET status='registered',reason=NULL WHERE id=? AND status='review'`).run(id);
    if (!r.changes) return { ok: false, status: 404, error: 'No referral under review with that id.' };
    audit('attribution.review_cleared', actor, { attribution: id });
    return { ok: true };
  }
  function revokeIdentity(id, actor) {
    const r = db.prepare(`UPDATE referral_identities SET status='revoked',revoked_at=? WHERE id=? AND status='active'`).run(now(), id);
    if (r.changes) audit('identity.revoked', actor, { identity: id });
    return { ok: Boolean(r.changes) };
  }

  const initial = (name) => { const n = String(name || '').trim(); return n ? n[0].toUpperCase() + '…' : 'A business'; };
  // A referrer's own dashboard: their direct referrals (initial only, month, status) and level 2 and 3 as counts.
  function dashboard(orgId, userId) {
    const p = personalIdentity(orgId, userId);
    if (!p.ok) return p;
    reconcile();
    const id = p.identity.id;
    const direct = db.prepare(`SELECT a.status,a.created_at,a.qualified_at,COALESCE(o.display_name,o.name) name FROM referral_attributions a LEFT JOIN organisations o ON o.id=a.referred_organisation_id WHERE a.level1_identity=? ORDER BY a.created_at DESC LIMIT 200`).all(id);
    const levelCount = (col) => db.prepare(`SELECT status,COUNT(*) n FROM referral_attributions WHERE ${col}=? GROUP BY status`).all(id);
    return {
      ok: true,
      code: p.identity.code,
      link: linkFor(p.identity.code),
      qr_svg_url: '/api/saas/referrals/me/qr.svg',
      direct: direct.map((d) => ({ business: initial(d.name), month: String(d.created_at).slice(0, 7), status: d.status, qualified: Boolean(d.qualified_at) })),
      levels: { 1: levelCount('level1_identity'), 2: levelCount('level2_identity'), 3: levelCount('level3_identity') },
      rewards: { enabled: REFERRAL_MODEL.rewards_enabled, payouts_enabled: REFERRAL_MODEL.payouts_enabled, note: 'Referral rewards are not active. Any future programme needs legal, accounting and Founder approval and will be announced before it starts. Referrals never change anyone\'s usage allowance.' },
    };
  }
  async function qrSvg(orgId, userId) {
    const p = personalIdentity(orgId, userId);
    if (!p.ok) return p;
    return { ok: true, svg: await QRCode.toString(linkFor(p.identity.code) + '?via=qr', { type: 'svg', errorCorrectionLevel: 'M', margin: 1 }) };
  }

  // OPRUN CENTRAL oversight: totals, items needing review, and the audit chain status. No referred emails are listed.
  function oversight() {
    reconcile();
    return {
      totals: db.prepare(`SELECT status,COUNT(*) n FROM referral_attributions GROUP BY status`).all(),
      identities: db.prepare(`SELECT kind,status,COUNT(*) n FROM referral_identities GROUP BY kind,status`).all(),
      review: db.prepare(`SELECT a.id,a.status,a.reason,a.created_at,a.code_used,COALESCE(o.display_name,o.name) referred_business FROM referral_attributions a LEFT JOIN organisations o ON o.id=a.referred_organisation_id WHERE a.status IN ('review','rejected') ORDER BY a.created_at DESC LIMIT 100`).all(),
      top_referrers: db.prepare(`SELECT i.code,i.kind,COALESCE(o.display_name,o.name) business,COUNT(a.id) referrals,SUM(a.status='qualified') qualified FROM referral_attributions a JOIN referral_identities i ON i.id=a.level1_identity LEFT JOIN organisations o ON o.id=i.organisation_id GROUP BY i.id ORDER BY referrals DESC LIMIT 50`).all(),
      audit_chain: verifyAudit(),
      model: REFERRAL_MODEL,
    };
  }

  // Proposed allocation of an eligible residual pool (after the 90% margin). Illustration only: never paid.
  function proposedAllocation(poolCents, levelsPresent) {
    const out = {}; let paid = 0;
    for (const l of [1, 2, 3]) { const share = levelsPresent.includes(l) ? Math.floor(poolCents * REFERRAL_MODEL.parts[l] / REFERRAL_MODEL.total_parts) : 0; out[l] = share; paid += share; }
    return { ...out, retained_by_oprun: poolCents - paid, payable: false };
  }

  return { ensureOrganisationCode, identityByCode, validCode, personalIdentity, linkFor, verifyToken, sign, attribute, reconcile, reverse, release, revokeIdentity, dashboard, qrSvg, oversight, verifyAudit, proposedAllocation };
}
