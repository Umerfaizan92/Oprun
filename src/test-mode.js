// CENTRAL-271/273: server-enforced synthetic test workspaces on the production service.
//
// A test workspace is a separate organisation the individual Founder creates on purpose. It is never an existing
// customer. The boundaries are enforced by the database and the outbound provider boundary, not by each feature:
// - the database refuses provider and payment credentials, invoices, payment intake and other genuine financial
//   records for a test workspace, and refuses any real recipient (email, phone, contact address) in its records, so
//   scheduled sweeps that run without a workspace context can still only ever reach synthetic recipients;
// - test accounts cannot join a real workspace, real accounts cannot join a test workspace, and a revoked test
//   account cannot be re-enabled;
// - the outbound provider boundary (messaging-meter.js) answers sends to synthetic recipients locally and blocks every
//   other provider call made for a test workspace; the usage meter refuses AI work for it; billing, finance reporting,
//   dunning and referrals exclude it.
// The Founder controls are off unless OPRUN_PRODUCTION_TEST_MODE=1 is set, and each change needs a fresh code.
// Cleanup deletes only tables named in an explicit, reviewed manifest; it refuses when the live schema holds rows for
// the workspace anywhere else, verifies the result (rows and files), and keeps the classification until it has.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { ensureTestModeTable, classifyWorkspace, TEST_DOMAIN, WorkspaceClassificationError } from './workspace-class.js';

export { ensureTestModeTable, classifyWorkspace, WorkspaceClassificationError } from './workspace-class.js';

const EMAIL_SQL = (c) => `(${c} IS NULL OR ${c}='' OR lower(${c}) LIKE '%@example.com' OR lower(${c}) LIKE '%@example.net' OR lower(${c}) LIKE '%@example.org' OR lower(${c}) LIKE '%.test' OR lower(${c}) LIKE '%.invalid' OR lower(${c}) LIKE '%.example')`;
const DIGITS = (c) => `replace(replace(replace(replace(replace(replace(${c},'+',''),' ',''),'-',''),'(',''),')',''),'.','')`;
const PHONE_SQL = (c) => `(${c} IS NULL OR ${c}='' OR (${DIGITS(c)} LIKE '1___55501__' AND length(${DIGITS(c)})=11))`;
const ANY_SQL = (c) => `(${EMAIL_SQL(c)} OR ${PHONE_SQL(c)})`;
const IN_TEST = (expr) => `EXISTS (SELECT 1 FROM organisation_test_mode WHERE organisation_id=${expr})`;

// Columns that hold a recipient whose kind (email or phone) depends on the channel. Reviewed against the live schema.
const RECIPIENT_COLUMNS = {
  comms_threads: ['contact_address'], comms_channels: ['address'], communication_deliveries: ['recipient'],
  lifecycle_emails: ['recipient'], payment_notices: ['recipient'], operator_followups: ['sent_to'],
  voice_calls: ['to_number'], tenant_receptionist_profiles: ['transfer_destination'], voice_consent_refusals: ['transfer_number'],
};
// Tables keyed by owner_key (the workspace id, or 'platform') that hold recipients.
const OWNER_RECIPIENT_COLUMNS = { comms_campaign_recipients: ['address'], marketing_consents: ['address'], marketing_suppressions: ['address'] };
// Provider, payment and financial records a test workspace may never hold.
const REFUSED_TABLES = [
  'organisation_integrations', 'organisation_oauth_apps', 'integration_oauth_sessions', 'integration_tenant_receipt_events',
  'payment_settings', 'saved_cards', 'saved_card_customers', 'billing_authorisations', 'payment_events',
  'platform_invoices', 'platform_payment_intake', 'platform_checkout_holds', 'platform_dunning', 'platform_pay_attempt_bindings',
  'platform_pay_stable_bindings', 'platform_payment_review_cases', 'platform_receipt_recipient_authorisations',
  'fin_stripe_refund_attempts', 'fin_stripe_refund_lifecycle', 'fin_stripe_refund_totals', 'fin_stripe_refund_discrepancies',
  'complimentary_grants', 'complimentary_grant_events', 'organisation_addons', 'subscription_change_requests',
  'referral_codes', 'referral_identities', 'calling_provider', 'receptionist_provider', 'receptionist_numbers',
  'receptionist_port_orders', 'webphone_accounts', 'zoom_accounts', 'ai_video_providers', 'website_domains', 'push_subscriptions',
];

// Cleanup manifest: every workspace-scoped table reviewed for CENTRAL-273. Retained: the organisation row, its
// classification and the hash-chained audit and governance records.
const RETAINED = new Set(['organisations', 'organisation_test_mode', 'organisation_test_mode_files', 'audit_logs', 'governance_ledger']);
const CLEANUP_ORG_TABLES = `account_deletion_requests activity_access ai_threads ai_usage_ledger ai_verification_runs ai_video_jobs ai_video_projects
 ai_video_providers ai_video_requests ai_voices appointment_reminder_attempts appointment_approval_consumptions appointments automation_marks automation_outputs automation_rules automation_runs automation_workflows
 background_jobs billing_authorisations business_reminder_settings calling_provider channel_access channel_campaigns channel_drafts channel_items
 channel_sync_state comms_channels comms_message_schedule comms_messages comms_thread_meta comms_threads communication_deliveries communication_settings
 complimentary_grant_events complimentary_grants customer_link_settings customer_links document_attachments fin_bank_lines fin_category_memory fin_flags
 fin_imports fin_lines fin_refunds fin_sequences fin_settings fin_stripe_refund_attempts fin_stripe_refund_discrepancies fin_stripe_refund_lifecycle
 fin_stripe_refund_totals finance_overheads growth_calendar growth_plans growth_profiles hiring_ads hiring_applicants hiring_documents
 hiring_invitation_sends hiring_roles integration_oauth_sessions integration_tenant_receipt_events job_media_reasons job_offers job_payments job_photos
 lead_attributions lead_link_days lead_links legacy_command_receipts legal_acceptances lifecycle_emails meeting_attendance meeting_transcript meetings
 memberships notification_preferences onboarding_consents onboarding_profiles onboarding_proposals onboarding_sessions operator_followups
 operator_reminders organisation_addons organisation_finance_entries organisation_integrations organisation_oauth_apps organisation_subscriptions
 payment_events payment_notices payment_settings platform_checkout_holds platform_dunning platform_invoices platform_pay_attempt_bindings
 platform_pay_stable_bindings platform_payment_intake platform_payment_review_cases platform_receipt_recipient_authorisations policy_acknowledgements
 privacy_governance push_subscriptions receptionist_blocklist receptionist_config receptionist_duplicate_candidates receptionist_followups
 receptionist_knowledge receptionist_numbers receptionist_port_orders receptionist_provider receptionist_slot_holds receptionist_tool_calls reel_jobs
 referral_codes referral_identities regulatory_source_snapshots reminder_log saved_card_customers saved_cards search_visibility_snapshots
 security_notifications seo_ai_log seo_cluster_reports seo_content seo_metrics seo_profiles staff_access_policies staff_availability
 staff_chat_messages staff_chat_receipts staff_presence stock_items stock_moves studio_asset_metadata studio_asset_shares studio_exports
 studio_project_versions studio_projects studio_publish_handoffs studio_transcriptions subscription_change_requests support_access_requests
 support_case_events support_cases team_account_invites tenant_customer_reviews tenant_customers tenant_documents tenant_media
 tenant_receptionist_profiles tenant_service_requests usage_events user_locale_preferences user_notifications video_render_jobs voice_calls
 voice_consent_refusals webphone_accounts webphone_users website_domains website_email_setups website_generation_runs website_link_snapshots
 website_listings website_redirects website_transfers website_visit_counts website_wizard work_orders worker_compliance_requirements
 worker_onboarding_events worker_onboarding_invites workers workspace_activation_revisions workspace_approval_events workspace_approvals
 workspace_configuration_revisions workspace_templates zoom_accounts zoom_meetings`.split(/\s+/).filter(Boolean);
const CLEANUP_OWNER_TABLES = `comms_campaign_recipients comms_campaigns marketing_consents marketing_suppressions seo_audits seo_cwv seo_drafts seo_ga_rows
 seo_gbp seo_google_checks seo_google_links seo_gsc_rows seo_inspections seo_keyword_inputs seo_keywords seo_plans seo_reports seo_reviews seo_site_pages
 seo_sites voice_settings`.split(/\s+/).filter(Boolean);
// Indirect records (no organisation_id of their own), deleted before their parents. [table, where-clause on the org id]
const CLEANUP_INDIRECT = [
  ['ai_thread_messages', 'thread_id IN (SELECT id FROM ai_threads WHERE organisation_id=?)'],
  ['automation_workflow_versions', 'workflow_id IN (SELECT id FROM automation_workflows WHERE organisation_id=?)'],
  ['team_invite_verifications', 'invite_id IN (SELECT id FROM team_account_invites WHERE organisation_id=?)'],
  ['support_case_attachments', 'case_id IN (SELECT id FROM support_cases WHERE organisation_id=?)'],
  ['worker_documents', 'worker_id IN (SELECT id FROM workers WHERE organisation_id=?)'],
  ['worker_skills', 'worker_id IN (SELECT id FROM workers WHERE organisation_id=?)'],
  ['seo_page_versions', 'page_id IN (SELECT id FROM seo_site_pages WHERE owner_key=?)'],
  ['platform_pay_attempts', 'invoice_id IN (SELECT id FROM platform_invoices WHERE organisation_id=?)'],
  ['referral_events', 'referred_organisation_id=?'],
];
// Indirect records a test workspace should never have; any present stops cleanup for review.
const MUST_BE_EMPTY = [['platform_receipt_verification_entitlements', 'org=?'], ['referral_attributions', 'referred_organisation_id=?']];
// Per-workspace upload directories (relative to the upload root) and per-worker directories.
const ORG_DIRS = ['studio', 'studio-variants', 'document-files', 'branding', 'call-recordings', 'job-evidence'];
// File tables whose storage path is not derivable from the workspace: rows present stop cleanup for review.
const UNMAPPED_FILE_TABLES = [['support_case_attachments', 'case_id IN (SELECT id FROM support_cases WHERE organisation_id=?)'], ['job_photos', 'organisation_id=?'], ['hiring_documents', 'organisation_id=?'], ['ai_video_jobs', 'organisation_id=? AND file_path IS NOT NULL']];

export function isSyntheticEmail(v) {
  const e = String(v || '').trim().toLowerCase();
  return /@example\.(com|net|org)$/.test(e) || /\.(test|invalid|example)$/.test(e);
}
export function isSyntheticPhone(v) {
  const d = String(v || '').replace(/[\s+().-]/g, '');
  return /^1\d{3}55501\d{2}$/.test(d);
}
// Throws WorkspaceClassificationError when the classification cannot be read.
export function isTestOrganisation(db, org) { return classifyWorkspace(db, org) === 'test'; }

const q = (n) => '"' + String(n).replace(/"/g, '""') + '"';
const columns = (db, t) => db.prepare(`PRAGMA table_info(${q(t)})`).all();
const tableNames = (db) => db.prepare(`SELECT name FROM sqlite_master WHERE type='table' AND name NOT LIKE 'sqlite_%'`).all().map((r) => r.name);

// Creates the classification table and the guard triggers. Safe on every start: with no test workspace the triggers
// never fire. Call it again after the other tables exist.
export function installTestModeGuards(db) {
  ensureTestModeTable(db);
  const tables = tableNames(db).filter((t) => t !== 'organisation_test_mode' && t !== 'organisation_test_mode_files');
  const made = [];
  const trigger = (name, sql) => { db.exec(`DROP TRIGGER IF EXISTS ${q(name)}`); db.exec(sql); made.push(name); };
  for (const t of tables) {
    const cols = columns(db, t), names = cols.map((c) => c.name);
    const scope = names.includes('organisation_id') ? 'organisation_id' : names.includes('owner_key') ? 'owner_key' : null;
    if (!scope) continue;
    for (const ev of ['INSERT', 'UPDATE']) {
      const tag = `tm_${t}_${ev.toLowerCase()}`;
      if (scope === 'organisation_id' && REFUSED_TABLES.includes(t)) {
        trigger(tag + '_refuse', `CREATE TRIGGER ${q(tag + '_refuse')} BEFORE ${ev} ON ${q(t)} WHEN ${IN_TEST('NEW.organisation_id')} BEGIN SELECT RAISE(ABORT,'Test workspaces cannot hold provider or payment credentials, invoices, payments or other financial records.'); END`);
        continue;
      }
      const typed = scope === 'organisation_id' ? cols.filter((c) => /^(email|phone|mobile)$|_(email|phone|mobile)$/i.test(c.name) && /^(TEXT|)$/i.test(String(c.type || '').trim())) : [];
      const mixed = ((scope === 'organisation_id' ? RECIPIENT_COLUMNS : OWNER_RECIPIENT_COLUMNS)[t] || []).filter((c) => names.includes(c));
      const checks = [...typed.map((c) => (/email$/i.test(c.name) ? EMAIL_SQL('NEW.' + q(c.name)) : PHONE_SQL('NEW.' + q(c.name)))), ...mixed.map((c) => ANY_SQL('NEW.' + q(c)))];
      if (!checks.length) continue;
      trigger(tag + '_contact', `CREATE TRIGGER ${q(tag + '_contact')} BEFORE ${ev} ON ${q(t)} WHEN ${IN_TEST('NEW.' + scope)} AND NOT (${checks.join(' AND ')}) BEGIN SELECT RAISE(ABORT,'Test workspaces can only hold synthetic contact details.'); END`);
    }
  }
  if (tables.includes('memberships') && tables.includes('users')) {
    trigger('tm_memberships_insert', `CREATE TRIGGER "tm_memberships_insert" BEFORE INSERT ON memberships WHEN
      (${IN_TEST('NEW.organisation_id')} AND NOT EXISTS (SELECT 1 FROM users WHERE id=NEW.user_id AND lower(email) LIKE '%@${TEST_DOMAIN}'))
      OR (NOT ${IN_TEST('NEW.organisation_id')} AND EXISTS (SELECT 1 FROM users WHERE id=NEW.user_id AND lower(email) LIKE '%@${TEST_DOMAIN}'))
      OR EXISTS (SELECT 1 FROM organisation_test_mode WHERE organisation_id=NEW.organisation_id AND revoked_at IS NOT NULL)
      BEGIN SELECT RAISE(ABORT,'Test accounts and real accounts cannot share a workspace, and a revoked test workspace takes no members.'); END`);
    const reenable = columns(db, 'memberships').some((c) => c.name === 'status') ? `OR (EXISTS (SELECT 1 FROM organisation_test_mode WHERE organisation_id=NEW.organisation_id AND revoked_at IS NOT NULL) AND NEW.status IS NOT OLD.status AND NEW.status='active')` : '';
    trigger('tm_memberships_update', `CREATE TRIGGER "tm_memberships_update" BEFORE UPDATE ON memberships WHEN
      ((NEW.organisation_id IS NOT OLD.organisation_id OR NEW.user_id IS NOT OLD.user_id) AND (${IN_TEST('NEW.organisation_id')} OR ${IN_TEST('OLD.organisation_id')})) ${reenable}
      BEGIN SELECT RAISE(ABORT,'A revoked test membership cannot be moved or re-enabled.'); END`);
    trigger('tm_users_email', `CREATE TRIGGER "tm_users_email" BEFORE UPDATE OF email ON users WHEN
      (lower(OLD.email) LIKE '%@${TEST_DOMAIN}' AND lower(NEW.email) NOT LIKE '%@${TEST_DOMAIN}')
      OR (lower(OLD.email) NOT LIKE '%@${TEST_DOMAIN}' AND lower(NEW.email) LIKE '%@${TEST_DOMAIN}')
      BEGIN SELECT RAISE(ABORT,'Test accounts keep their synthetic address.'); END`);
    if (columns(db, 'users').some((c) => c.name === 'status')) {
      trigger('tm_users_reactivate', `CREATE TRIGGER "tm_users_reactivate" BEFORE UPDATE OF status,password_hash ON users WHEN lower(OLD.email) LIKE '%@${TEST_DOMAIN}'
        AND OLD.status<>'active' AND EXISTS (SELECT 1 FROM organisation_test_mode t JOIN memberships m ON m.organisation_id=t.organisation_id WHERE m.user_id=OLD.id AND t.revoked_at IS NOT NULL)
        BEGIN SELECT RAISE(ABORT,'A revoked test account cannot sign in again.'); END`);
    }
  }
  return made;
}

// CENTRAL-275: upload files are removed from a persisted, workspace-scoped list that uses the same directory rules as the
// writers: studio, studio-variants, document-files, call-recordings and job-evidence strip every character except
// letters, digits and hyphens (so test_<id> becomes test<id>); branding keeps the raw id; worker files sit under
// workforce/<worker id>. The list is stored before any record is deleted so a retry finishes the same job.
const FILE_CATEGORIES = new Set([...ORG_DIRS, 'workforce']);
const SAFE_SEGMENT = /^[A-Za-z0-9_-]+$/;
const sanitiseDir = (v) => String(v).replace(/[^a-zA-Z0-9-]/g, '');
function ensureFileList(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS organisation_test_mode_files(organisation_id TEXT NOT NULL,rel_path TEXT NOT NULL,state TEXT NOT NULL DEFAULT 'pending',planned_at TEXT NOT NULL,verified_at TEXT,note TEXT,PRIMARY KEY(organisation_id,rel_path))`);
}
// CENTRAL-277: positive ownership. A directory is planned only when exactly this workspace (or one of its own workers) maps to it:
// no other organisation, and no other worker in any workspace, may sanitise to the same name. Two workers whose identifiers
// differ only in stripped characters share one folder, so they stop the cleanup for review instead of guessing.
function claimedByOthers(db, has, org, rel) {
  const [cat, seg] = String(rel).split('/');
  if (cat === 'workforce') {
    if (!has('workers')) return false;
    return db.prepare('SELECT id,organisation_id FROM workers').all().some((w) => sanitiseDir(w.id) === seg && String(w.organisation_id) !== String(org));
  }
  if (!has('organisations')) return false;
  const orgs = db.prepare('SELECT id FROM organisations WHERE id<>?').all(String(org)).map((r) => String(r.id));
  return orgs.some((o) => (cat === 'branding' ? o === seg : sanitiseDir(o) === seg));
}
function plannedFiles(db, org, has, root) {
  const out = new Set(), blockers = [], safe = sanitiseDir(org);
  if (!has('organisations')) blockers.push('workspace ownership of the upload folders cannot be established');
  if (safe && claimedByOthers(db, has, org, `studio/${safe}`)) blockers.push('the upload folder name is shared with another workspace');
  const cands = [];
  if (safe && SAFE_SEGMENT.test(safe)) for (const d of ORG_DIRS.filter((d) => d !== 'branding')) cands.push(`${d}/${safe}`);
  if (SAFE_SEGMENT.test(String(org))) cands.push(`branding/${org}`);
  if (has('workers')) {
    const all = db.prepare('SELECT id,organisation_id FROM workers').all();
    const seen = new Map();
    for (const r of all) { const w = sanitiseDir(r.id); if (!w) continue; const prior = seen.get(w); if (prior !== undefined && prior !== String(r.id) && (String(r.organisation_id) === String(org) || all.some((x) => String(x.id) === prior && String(x.organisation_id) === String(org)))) blockers.push('worker folder names collide after sanitising'); seen.set(w, String(r.id)); }
    for (const r of all.filter((x) => String(x.organisation_id) === String(org))) { const w = sanitiseDir(r.id); if (w && SAFE_SEGMENT.test(w)) cands.push(`workforce/${w}`); }
  }
  for (const rel of cands) {
    const [cat, seg, ...more] = rel.split('/');
    if (more.length || !FILE_CATEGORIES.has(cat) || !SAFE_SEGMENT.test(seg) || seg === '.' || seg === '..') continue;
    if (!root) { out.add(rel); continue; }
    try { fs.lstatSync(path.join(root, cat, seg)); out.add(rel); }
    catch (e) { if (e?.code !== 'ENOENT') blockers.push(`the upload folder ${cat} cannot be read (${e?.code || 'error'})`); }
  }
  return { rels: [...out], blockers: [...new Set(blockers)] };
}
// The upload root must be a real, readable directory before any record is deleted or any file is marked removed.
function verifyRoot(root) {
  if (!root) return { ok: false, why: 'the upload folder is not configured' };
  try { const real = fs.realpathSync(root); return fs.statSync(real).isDirectory() ? { ok: true, real } : { ok: false, why: 'the upload folder is not a directory' }; }
  catch (e) { return { ok: false, why: `the upload folder cannot be verified (${e?.code || 'error'})` }; }
}
// Only confirmed absence counts. Any other error is a failure, never a pass.
function verifyAbsent(root, rel) {
  const [cat, seg] = String(rel).split('/');
  try { fs.lstatSync(path.join(fs.realpathSync(root), cat, seg)); }
  catch (e) { if (e?.code === 'ENOENT') return; throw e; }
  throw new Error('still present');
}
// Removes one planned directory. Never follows a link out of the upload root; a link at the planned path is unlinked, not followed.
function removePlanned(root, rel) {
  const [cat, seg, ...more] = String(rel).split('/');
  if (more.length || !FILE_CATEGORIES.has(cat) || !SAFE_SEGMENT.test(seg || '') || seg === '.' || seg === '..') throw new Error('unsafe path');
  const rootReal = fs.realpathSync(root), parent = path.join(rootReal, cat);
  let st; try { st = fs.lstatSync(parent); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (st.isSymbolicLink() || !st.isDirectory()) throw new Error('unsafe parent');
  const abs = path.join(fs.realpathSync(parent), seg);
  if (!abs.startsWith(rootReal + path.sep)) throw new Error('outside upload root');
  let ls; try { ls = fs.lstatSync(abs); } catch (e) { if (e.code === 'ENOENT') return; throw e; }
  if (ls.isDirectory() && !ls.isSymbolicLink()) fs.rmSync(abs, { recursive: true, force: true }); else fs.unlinkSync(abs);
}

// Explicit, verified cleanup. Returns { ok, rows_removed, files_removed } or { ok:false, status, error }.
export function cleanupTestWorkspace(db, org, { uploadRoot = null } = {}) {
  ensureTestModeTable(db);
  const t = db.prepare('SELECT * FROM organisation_test_mode WHERE organisation_id=?').get(String(org));
  if (!t) return { ok: false, status: 404, error: 'Not a test workspace.' };
  if (!t.revoked_at) return { ok: false, status: 409, error: 'Revoke access first, so nothing new is created while cleanup runs.' };
  const live = tableNames(db), has = (x) => live.includes(x);
  const count = (table, where, ...a) => (has(table) ? db.prepare(`SELECT COUNT(*) n FROM ${q(table)} WHERE ${where}`).get(...a).n : 0);
  const blockers = [];
  const known = new Set([...CLEANUP_ORG_TABLES, ...RETAINED]);
  for (const name of live) {
    const cols = columns(db, name).map((c) => c.name);
    if (cols.includes('organisation_id') && !known.has(name) && count(name, 'organisation_id=?', t.organisation_id)) blockers.push(`unreviewed table ${name}`);
    if (cols.includes('owner_key') && !CLEANUP_OWNER_TABLES.includes(name) && count(name, 'owner_key=?', t.organisation_id)) blockers.push(`unreviewed table ${name}`);
  }
  for (const [table, where] of MUST_BE_EMPTY) if (count(table, where, t.organisation_id)) blockers.push(`unexpected ${table} records`);
  for (const [table, where] of UNMAPPED_FILE_TABLES) if (count(table, where, t.organisation_id)) blockers.push(`files in ${table} need review`);
  if (count('background_jobs', "organisation_id=? AND status='running'", t.organisation_id)) blockers.push('a background job is still running');
  if (count('appointment_reminder_attempts',
      "organisation_id=? AND state IN ('claimed','uncertain')",
      t.organisation_id))
    blockers.push('an appointment reminder requires delivery reconciliation');

  const users = has('memberships') ? db.prepare('SELECT user_id FROM memberships WHERE organisation_id=?').all(t.organisation_id).map((r) => r.user_id) : [];
  const shared = users.filter((u) => db.prepare('SELECT 1 FROM memberships WHERE user_id=? AND organisation_id<>?').get(u, t.organisation_id));
  const notSynthetic = users.filter((u) => !db.prepare(`SELECT 1 FROM users WHERE id=? AND lower(email) LIKE ?`).get(u, '%@' + TEST_DOMAIN));
  if (shared.length || notSynthetic.length) blockers.push('a member is not an isolated synthetic test account');
  ensureFileList(db);
  { const rv = verifyRoot(uploadRoot ? path.resolve(uploadRoot) : null); if (!rv.ok) blockers.push(rv.why); }
  blockers.push(...plannedFiles(db, t.organisation_id, has, uploadRoot ? path.resolve(uploadRoot) : null).blockers);
  if (blockers.length) {
    db.prepare(`UPDATE organisation_test_mode SET cleanup_state='blocked',cleanup_note=? WHERE organisation_id=?`).run(blockers.join('; ').slice(0, 500), t.organisation_id);
    return { ok: false, status: 409, error: 'Cleanup stopped for review: ' + blockers.join('; ') + '. The workspace stays classified as a test workspace.' };
  }
  ensureFileList(db);
  const root = uploadRoot ? path.resolve(uploadRoot) : null;
  const plan = plannedFiles(db, t.organisation_id, has, root);
  let rows = 0;
  const guard = `${IN_TEST('?')}`;
  db.transaction(() => {
    db.pragma('defer_foreign_keys = ON');
    if (!db.prepare(`SELECT ${guard} ok`).get(t.organisation_id).ok) throw new Error('classification changed');
    if (count('appointment_reminder_attempts',
        "organisation_id=? AND state IN ('claimed','uncertain')",
        t.organisation_id))
      throw new Error('Appointment reminder reconciliation is outstanding.');

    for (const rel of plan.rels) db.prepare(`INSERT OR IGNORE INTO organisation_test_mode_files(organisation_id,rel_path,state,planned_at) VALUES (?,?,'pending',?)`).run(t.organisation_id, rel, new Date().toISOString());
    for (const [table, where] of CLEANUP_INDIRECT) if (has(table)) rows += db.prepare(`DELETE FROM ${q(table)} WHERE ${where}`).run(t.organisation_id).changes;
    for (const table of ['user_sessions', 'account_recovery_challenges', 'platform_announcement_deliveries', 'platform_announcement_reads', 'verification_delivery_log'])
      if (has(table)) for (const u of users) rows += db.prepare(`DELETE FROM ${q(table)} WHERE user_id=?`).run(u).changes;
    for (const table of CLEANUP_OWNER_TABLES) if (has(table)) rows += db.prepare(`DELETE FROM ${q(table)} WHERE owner_key=? AND ${guard}`).run(t.organisation_id, t.organisation_id).changes;
    for (const table of CLEANUP_ORG_TABLES) if (has(table)) rows += db.prepare(`DELETE FROM ${q(table)} WHERE organisation_id=? AND ${guard}`).run(t.organisation_id, t.organisation_id).changes;
    for (const u of users) rows += db.prepare(`DELETE FROM users WHERE id=? AND lower(email) LIKE ? AND NOT EXISTS (SELECT 1 FROM memberships WHERE user_id=?)`).run(u, '%@' + TEST_DOMAIN, u).changes;
    // Verify inside the transaction: nothing outside the retained records still refers to the workspace.
    const left = [];
    for (const name of tableNames(db)) {
      if (RETAINED.has(name)) continue;
      const cols = columns(db, name).map((c) => c.name);
      if (cols.includes('organisation_id') && db.prepare(`SELECT COUNT(*) n FROM ${q(name)} WHERE organisation_id=?`).get(t.organisation_id).n) left.push(name);
      if (cols.includes('owner_key') && db.prepare(`SELECT COUNT(*) n FROM ${q(name)} WHERE owner_key=?`).get(t.organisation_id).n) left.push(name);
    }
    for (const u of users) if (db.prepare('SELECT 1 FROM users WHERE id=?').get(u)) left.push('users');
    if (left.length) throw Object.assign(new Error('Records remain in ' + [...new Set(left)].join(', ')), { verify: true });
  })();
  // Files, after the records are gone, from the persisted list. A retry finishes whatever is still pending.
  let files = 0; const fileErrors = [];
  const pending = db.prepare(`SELECT rel_path FROM organisation_test_mode_files WHERE organisation_id=? AND state<>'removed'`).all(t.organisation_id);
  const mark = (rel, state, note) => db.prepare(`UPDATE organisation_test_mode_files SET state=?,verified_at=?,note=? WHERE organisation_id=? AND rel_path=?`).run(state, state === 'removed' ? new Date().toISOString() : null, note, t.organisation_id, rel);
  const rootCheck = verifyRoot(root);
  if (!rootCheck.ok) { for (const f of pending) { fileErrors.push(f.rel_path); mark(f.rel_path, 'failed', rootCheck.why.slice(0, 80)); } if (!pending.length) fileErrors.push('(upload folder)'); }
  else for (const f of pending) {
    try {
      if (claimedByOthers(db, has, t.organisation_id, f.rel_path)) throw new Error('folder is claimed by another workspace');
      removePlanned(root, f.rel_path); verifyAbsent(root, f.rel_path);
      mark(f.rel_path, 'removed', null); files++;
    } catch (e) { fileErrors.push(f.rel_path); mark(f.rel_path, 'failed', String(e.message).slice(0, 80)); }
  }
  const verified = !fileErrors.length;
  db.prepare(`UPDATE organisation_test_mode SET cleanup_state=?,cleanup_note=?,cleaned_at=? WHERE organisation_id=?`)
    .run(verified ? 'cleaned' : 'files_pending', verified ? null : 'Files not removed: ' + fileErrors.join(', ').slice(0, 400), verified ? new Date().toISOString() : null, t.organisation_id);
  return { ok: verified, status: verified ? 200 : 500, rows_removed: rows, file_directories_removed: files, files_verified: Boolean(root) && rootCheck.ok, ...(verified ? {} : { error: 'Records were removed but some files were not. The workspace stays classified as a test workspace.' }) };
}

// Ends sessions and disables every account of the workspace for good (the triggers stop re-enabling them).
export function revokeTestWorkspace(db, org) {
  ensureTestModeTable(db);
  const t = db.prepare('SELECT * FROM organisation_test_mode WHERE organisation_id=?').get(String(org));
  if (!t) return { ok: false, status: 404, error: 'Not a test workspace.' };
  const at = new Date().toISOString();
  let sessions = 0, accounts = 0;
  db.transaction(() => {
    db.prepare('UPDATE organisation_test_mode SET revoked_at=COALESCE(revoked_at,?) WHERE organisation_id=?').run(at, t.organisation_id);
    const users = db.prepare('SELECT user_id FROM memberships WHERE organisation_id=?').all(t.organisation_id).map((r) => r.user_id);
    const ucols = columns(db, 'users').map((c) => c.name), mcols = columns(db, 'memberships').map((c) => c.name);
    for (const u of users) {
      const synthetic = db.prepare('SELECT 1 FROM users WHERE id=? AND lower(email) LIKE ?').get(u, '%@' + TEST_DOMAIN);
      if (!synthetic) continue; // never touches a genuine account
      sessions += db.prepare('DELETE FROM user_sessions WHERE user_id=?').run(u).changes;
      const sets = [`password_hash=?`, ...(ucols.includes('status') ? [`status='disabled'`] : []), ...(ucols.includes('mfa_secret') ? ['mfa_secret=NULL'] : [])];
      accounts += db.prepare(`UPDATE users SET ${sets.join(',')} WHERE id=?`).run('revoked:' + crypto.randomBytes(24).toString('hex'), u).changes;
    }
    if (mcols.includes('status')) db.prepare(`UPDATE memberships SET status='revoked' WHERE organisation_id=?`).run(t.organisation_id);
  })();
  return { ok: true, sessions_ended: sessions, accounts_disabled: accounts };
}

export function installTestMode(app, { db, env = process.env, platformIdentity, hashPassword, uploadRoot = null }) {
  installTestModeGuards(db);
  const enabled = () => env.OPRUN_PRODUCTION_TEST_MODE === '1';
  const gate = (req, res, next) => {
    if (!enabled()) return res.status(404).json({ ok: false, error: 'Not found' });
    if (!platformIdentity.isIndividualFounder(req)) return res.status(403).json({ ok: false, error: 'Sign in with your individual Founder account to manage test workspaces.' });
    next();
  };
  const stepUp = (req, res) => { const u = platformIdentity.founderStepUp(req); if (!u) res.status(401).json({ ok: false, error: 'Enter a current code from your authenticator.' }); return u; };
  const testOrg = (id) => db.prepare(`SELECT organisation_id id FROM organisation_test_mode WHERE organisation_id=?`).get(String(id));

  app.get('/api/operator/test-mode', platformIdentity.identity, gate, (_req, res) => {
    const rows = db.prepare(`SELECT t.organisation_id id,o.name,t.purpose,t.created_at,t.revoked_at,t.cleanup_state,t.cleanup_note,(SELECT COUNT(*) FROM memberships m WHERE m.organisation_id=t.organisation_id) members FROM organisation_test_mode t LEFT JOIN organisations o ON o.id=t.organisation_id ORDER BY t.created_at DESC`).all();
    res.json({ ok: true, enabled: true, workspaces: rows, rules: ['Synthetic recipients only (example.com, .test, .invalid; +1 555-01xx numbers).', 'No provider or payment credentials, invoices, payments, referral rewards or AI provider calls.', 'Test and real accounts never share a workspace; revoked test accounts cannot sign in again.'] });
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
    const r = revokeTestWorkspace(db, t.id);
    platformIdentity.log(f.id, 'test_mode.access_revoked', 'platform', t.id);
    res.json(r);
  });

  app.post('/api/operator/test-mode/workspaces/:id/cleanup', platformIdentity.identity, gate, (req, res) => {
    const t = testOrg(req.params.id); if (!t) return res.status(404).json({ ok: false, error: 'Not a test workspace.' });
    const f = stepUp(req, res); if (!f) return;
    let r;
    try { r = cleanupTestWorkspace(db, t.id, { uploadRoot }); }
    catch (e) { r = { ok: false, status: 409, error: (e.verify ? 'Cleanup could not be verified and was undone: ' : 'Cleanup failed and was undone: ') + String(e.message).slice(0, 200) }; }
    platformIdentity.log(f.id, r.ok ? 'test_mode.workspace_cleaned' : 'test_mode.cleanup_stopped', 'platform', t.id);
    res.status(r.ok ? 200 : r.status).json(r);
  });
}
