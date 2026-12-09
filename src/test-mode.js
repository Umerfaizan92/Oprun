// CENTRAL-271: server-enforced synthetic test workspaces on the production service.
//
// A test workspace is a separate organisation the individual Founder creates on purpose. It is never an existing
// customer. The boundaries are enforced by the database and the outbound provider boundary, not by each feature:
// - the database refuses provider credentials, invoices and payment intake for a test workspace, and refuses any real
//   contact detail (email, phone) in its records, so scheduled sweeps can only ever reach synthetic recipients;
// - test accounts cannot join a real workspace, and real accounts cannot join a test workspace;
// - the outbound boundary (messaging-meter.js) answers sends to synthetic recipients locally and blocks every other
//   provider call made for a test workspace; the usage meter refuses AI work for it; billing and referrals skip it.
// The Founder controls are off unless OPRUN_PRODUCTION_TEST_MODE=1 is set, and each change needs a fresh code.
import crypto from 'node:crypto';

const EMAIL_SQL = (c) => `(${c} IS NULL OR ${c}='' OR lower(${c}) LIKE '%@example.com' OR lower(${c}) LIKE '%@example.net' OR lower(${c}) LIKE '%@example.org' OR lower(${c}) LIKE '%.test' OR lower(${c}) LIKE '%.invalid' OR lower(${c}) LIKE '%.example')`;
const DIGITS = (c) => `replace(replace(replace(replace(replace(replace(${c},'+',''),' ',''),'-',''),'(',''),')',''),'.','')`;
const PHONE_SQL = (c) => `(${c} IS NULL OR ${c}='' OR (${DIGITS(c)} LIKE '1___55501__' AND length(${DIGITS(c)})=11))`;
const TEST_DOMAIN = 'oprun-test.invalid';
const IN_TEST = (expr) => `EXISTS (SELECT 1 FROM organisation_test_mode WHERE organisation_id=${expr})`;

export function isSyntheticEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  return /@example\.(com|net|org)$/.test(e) || /\.(test|invalid|example)$/.test(e);
}
export function isSyntheticPhone(v) {
  const d = String(v || '').replace(/[\s+().-]/g, '');
  return /^1\d{3}55501\d{2}$/.test(d);
}
export function isTestOrganisation(db, org) {
  if (!org) return false;
  try { return Boolean(db.prepare('SELECT 1 FROM organisation_test_mode WHERE organisation_id=?').get(String(org))); } catch { return false; }
}

const q = (n) => '"' + String(n).replace(/"/g, '""') + '"';
const columns = (db, t) => db.prepare(`PRAGMA table_info(${q(t)})`).all();

// Creates the classification table and the guard triggers. Safe to run on every start: with no test workspace the
// triggers never fire. Call it after the other tables exist.
export function installTestModeGuards(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS organisation_test_mode(organisation_id TEXT PRIMARY KEY,created_by TEXT NOT NULL,purpose TEXT,created_at TEXT NOT NULL)`);
  const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name<>'organisation_test_mode'`).all().map((r) => r.name);
  const made = [];
  const trigger = (name, sql) => { db.exec(`DROP TRIGGER IF EXISTS ${q(name)}`); db.exec(sql); made.push(name); };
  for (const t of tables) {
    const cols = columns(db, t), names = cols.map((c) => c.name);
    if (!names.includes('organisation_id')) continue;
    const refuseAll = ['organisation_integrations', 'channel_connections', 'organisation_oauth_apps', 'integration_oauth_sessions', 'platform_pay_credential_aliases', 'platform_invoices', 'platform_payment_intake'].includes(t);
    for (const ev of ['INSERT', 'UPDATE']) {
      if (refuseAll) {
        trigger(`tm_${t}_${ev.toLowerCase()}_refuse`, `CREATE TRIGGER ${q(`tm_${t}_${ev.toLowerCase()}_refuse`)} BEFORE ${ev} ON ${q(t)} WHEN ${IN_TEST('NEW.organisation_id')} BEGIN SELECT RAISE(ABORT,'Test workspaces cannot hold provider credentials, invoices or payments.'); END`);
        continue;
      }
      const contact = cols.filter((c) => /^(email|phone|mobile)$|_(email|phone|mobile)$/i.test(c.name) && /^(TEXT|)$/i.test(String(c.type || '').trim()));
      if (!contact.length) continue;
      const ok = contact.map((c) => (/email$/i.test(c.name) ? EMAIL_SQL('NEW.' + q(c.name)) : PHONE_SQL('NEW.' + q(c.name)))).join(' AND ');
      trigger(`tm_${t}_${ev.toLowerCase()}_contact`, `CREATE TRIGGER ${q(`tm_${t}_${ev.toLowerCase()}_contact`)} BEFORE ${ev} ON ${q(t)} WHEN ${IN_TEST('NEW.organisation_id')} AND NOT (${ok}) BEGIN SELECT RAISE(ABORT,'Test workspaces can only hold synthetic contact details.'); END`);
    }
  }
  if (tables.includes('memberships') && tables.includes('users')) {
    trigger('tm_memberships_insert', `CREATE TRIGGER "tm_memberships_insert" BEFORE INSERT ON memberships WHEN
      (${IN_TEST('NEW.organisation_id')} AND NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.user_id AND lower(email) LIKE '%@${TEST_DOMAIN}'))
      OR (NOT ${IN_TEST('NEW.organisation_id')} AND EXISTS (SELECT 1 FROM users WHERE id=NEW.user_id AND lower(email) LIKE '%@${TEST_DOMAIN}'))
      BEGIN SELECT RAISE(ABORT,'Test accounts and real accounts cannot share a workspace.'); END`);
    trigger('tm_memberships_update', `CREATE TRIGGER "tm_memberships_update" BEFORE UPDATE OF organisation_id,user_id ON memberships BEGIN SELECT RAISE(ABORT,'Move people between workspaces by invitation.') WHERE ${IN_TEST('NEW.organisation_id')} OR ${IN_TEST('OLD.organisation_id')}; END`);
    trigger('tm_users_email', `CREATE TRIGGER "tm_users_email" BEFORE UPDATE OF email ON users WHEN
      (lower(OLD.email) LIKE '%@${TEST_DOMAIN}' AND lower(NEW.email) NOT LIKE '%@${TEST_DOMAIN}')
      OR (lower(OLD.email) NOT LIKE '%@${TEST_DOMAIN}' AND lower(NEW.email) LIKE '%@${TEST_DOMAIN}')
      BEGIN SELECT RAISE(ABORT,'Test accounts keep their synthetic address.'); END`);
  }
  return made;
}

export function installTestMode(app, { db, env = process.env, platformIdentity, hashPassword }) {
  installTestModeGuards(db);
  const enabled = () => env.OPRUN_PRODUCTION_TEST_MODE === '1';
  const gate = (req, res, next) => {
    if (!enabled()) return res.status(404).json({ ok: false, error: 'Not found' });
    if (!platformIdentity.isIndividualFounder(req)) return res.status(403).json({ ok: false, error: 'Sign in with your individual Founder account to manage test workspaces.' });
    next();
  };
  const stepUp = (req, res) => { const u = platformIdentity.founderStepUp(req); if (!u) res.status(401).json({ ok: false, error: 'Enter a current code from your authenticator.' }); return u; };
  const testOrg = (id) => db.prepare(`SELECT t.organisation_id id,t.purpose,t.created_at,o.name FROM organisation_test_mode t LEFT JOIN organisations o ON o.id=t.organisation_id WHERE t.organisation_id=?`).get(String(id));

  app.get('/api/operator/test-mode', platformIdentity.identity, gate, (_req, res) => {
    const rows = db.prepare(`SELECT t.organisation_id id,o.name,t.purpose,t.created_at,(SELECT COUNT(*) FROM memberships m WHERE m.organisation_id=t.organisation_id) members FROM organisation_test_mode t LEFT JOIN organisations o ON o.id=t.organisation_id ORDER BY t.created_at DESC`).all();
    res.json({ ok: true, enabled: true, workspaces: rows, rules: ['Synthetic recipients only (example.com, .test, .invalid; +1 555-01xx numbers).', 'No provider credentials, invoices, payments, referral rewards or AI provider calls.', 'Test and real accounts never share a workspace.'] });
  });

  app.post('/api/operator/test-mode/workspaces', platformIdentity.identity, gate, (req, res) => {
    const f = stepUp(req, res); if (!f) return;
    const name = String(req.body?.name || 'Test workspace').trim().slice(0, 80) || 'Test workspace';
    const purpose = String(req.body?.purpose || '').trim().slice(0, 200) || null;
    const at = new Date().toISOString(), org = 'test_' + crypto.randomUUID(), user = crypto.randomUUID();
    const email = `owner-${crypto.randomBytes(4).toString('hex')}@${TEST_DOMAIN}`, password = crypto.randomBytes(18).toString('base64url'), salt = crypto.randomBytes(16).toString('hex');
    db.transaction(() => {
      db.prepare(`INSERT INTO organisation_test_mode(organisation_id,created_by,purpose,created_at) VALUES (?,?,?,?)`).run(org, f.id, purpose, at);
      db.prepare(`INSERT INTO organisations(id,name,display_name,slug,created_at,updated_at) VALUES (?,?,?,?,?,?)`).run(org, '[TEST] ' + name, '[TEST] ' + name, org, at, at);
      db.prepare(`INSERT INTO organisation_subscriptions(organisation_id,plan_id,status,payment_status,trial_ends_at,created_at,updated_at) VALUES (?,'scale','trialing','unpaid',?,?,?)`).run(org, new Date(Date.now() + 14 * 864e5).toISOString(), at, at);
      db.prepare(`INSERT INTO users(id,email,full_name,password_hash,password_salt,email_verified,phone_verified,created_at,updated_at) VALUES (?,?,?,?,?,1,1,?,?)`).run(user, email, 'Test owner', hashPassword(password, salt), salt, at, at);
      db.prepare(`INSERT INTO memberships(organisation_id,user_id,role,created_at) VALUES (?,?,'owner',?)`).run(org, user, at);
    })();
    platformIdentity.log(f.id, 'test_mode.workspace_created', 'platform', org);
    res.status(201).json({ ok: true, organisation_id: org, sign_in: { email, password }, note: 'Shown once. This workspace is synthetic: nothing it does reaches a real person, provider, payment or referral reward.' });
  });

  app.post('/api/operator/test-mode/workspaces/:id/revoke', platformIdentity.identity, gate, (req, res) => {
    const t = testOrg(req.params.id); if (!t) return res.status(404).json({ ok: false, error: 'Not a test workspace.' });
    const f = stepUp(req, res); if (!f) return;
    const n = db.prepare(`DELETE FROM user_sessions WHERE user_id IN (SELECT user_id FROM memberships WHERE organisation_id=?)`).run(t.id).changes;
    platformIdentity.log(f.id, 'test_mode.access_revoked', 'platform', t.id);
    res.json({ ok: true, sessions_ended: n });
  });

  app.post('/api/operator/test-mode/workspaces/:id/cleanup', platformIdentity.identity, gate, (req, res) => {
    const t = testOrg(req.params.id); if (!t) return res.status(404).json({ ok: false, error: 'Not a test workspace.' });
    const f = stepUp(req, res); if (!f) return;
    const tables = db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%' AND name NOT IN ('organisation_test_mode','organisations','platform_audit')`).all().map((r) => r.name).filter((n) => columns(db, n).some((c) => c.name === 'organisation_id'));
    let rows = 0;
    db.transaction(() => {
      db.pragma('defer_foreign_keys = ON');
      const users = db.prepare(`SELECT user_id FROM memberships WHERE organisation_id=?`).all(t.id).map((r) => r.user_id);
      for (const n of tables) rows += db.prepare(`DELETE FROM ${q(n)} WHERE organisation_id=?`).run(t.id).changes;
      rows += db.prepare(`DELETE FROM organisations WHERE id=?`).run(t.id).changes;
      for (const u of users) rows += db.prepare(`DELETE FROM users WHERE id=? AND lower(email) LIKE ? AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id=?)`).run(u, '%@' + TEST_DOMAIN, u).changes;
      db.prepare(`DELETE FROM organisation_test_mode WHERE organisation_id=?`).run(t.id);
    })();
    platformIdentity.log(f.id, 'test_mode.workspace_removed', 'platform', t.id);
    res.json({ ok: true, rows_removed: rows });
  });
}
