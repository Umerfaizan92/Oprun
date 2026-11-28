import { createHash } from 'node:crypto';
import { z } from 'zod';
import { appendAuditLog } from './db.js';
import { ACTIVATION_SWITCHES, effectiveModules } from './module-rules.js';
import { canPrioritise, canSeeActivationView, planActivationCapabilities } from './workspace-activation-capabilities.js';
import { STAGES } from './onboarding-proposal.js';

const route = '/api/saas/workspace-activation';
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const selection = {
  plan_revision: revision.min(1),
  expected_revision: revision,
  workflow: z.enum(['services', 'products', 'hybrid']).nullable().default(null),
  rollback_revision: revision.min(1).nullable().default(null),
  broader: z.literal(true).optional(),
};
const previewInput = z.object(selection).strict();
const approvalInput = previewInput.extend({ consent: z.literal(true), token: z.string().regex(/^[a-f0-9]{64}$/) });
const parse = raw => { try { return JSON.parse(raw); } catch { return undefined; } };

const schema = `
    CREATE TABLE IF NOT EXISTS workspace_activation_revisions (
      organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
      revision INTEGER NOT NULL CHECK(revision > 0), plan_revision INTEGER NOT NULL CHECK(plan_revision > 0),
      preview_token TEXT NOT NULL, approval_json TEXT NOT NULL, account_before TEXT NOT NULL, account_after TEXT NOT NULL,
      result_json TEXT NOT NULL, approved_by TEXT NOT NULL, applied_at TEXT NOT NULL, rollback_of INTEGER,
      PRIMARY KEY (organisation_id,revision), UNIQUE (organisation_id,preview_token)
    );
    CREATE TRIGGER IF NOT EXISTS workspace_activation_no_update BEFORE UPDATE ON workspace_activation_revisions
      BEGIN SELECT RAISE(ABORT, 'Applied workspace history is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS workspace_activation_no_delete BEFORE DELETE ON workspace_activation_revisions
      WHEN EXISTS (SELECT 1 FROM organisations WHERE id=OLD.organisation_id)
      BEGIN SELECT RAISE(ABORT, 'Applied workspace history is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS workspace_activation_no_replace BEFORE INSERT ON workspace_activation_revisions
      WHEN EXISTS (SELECT 1 FROM workspace_activation_revisions WHERE organisation_id=NEW.organisation_id
        AND (revision=NEW.revision OR preview_token=NEW.preview_token))
      BEGIN SELECT RAISE(ABORT, 'Applied workspace history is immutable'); END;
  `.trim().split(/\n(?=\s*CREATE )/).map(sql => sql.trim().replace(/;$/, ''));

function initialise(db) {
  const names = ['workspace_activation_revisions', 'workspace_activation_no_update', 'workspace_activation_no_delete', 'workspace_activation_no_replace'];
  const canonical = sql => sql?.replace(/\s+/g, ' ').replace(/ IF NOT EXISTS /i, ' ').trim();
  db.transaction(() => {
    const actual = names.map(name => db.prepare('SELECT sql FROM sqlite_master WHERE name=?').get(name));
    const evidence = db.prepare("SELECT 1 FROM audit_logs WHERE action IN ('workspace.activation_applied','workspace.activation_rolled_back') LIMIT 1").get();
    if (!actual.some(Boolean) && !evidence) {
      for (const sql of schema) db.exec(sql);
      return;
    }
    if (actual.some((row, index) => canonical(row?.sql) !== canonical(schema[index])) ||
        db.prepare(`SELECT 1 FROM audit_logs a JOIN organisations o ON o.id=a.organisation_id
          WHERE a.action IN ('workspace.activation_applied','workspace.activation_rolled_back')
          AND NOT EXISTS (SELECT 1 FROM workspace_activation_revisions r
            WHERE r.organisation_id=a.organisation_id AND r.revision=CAST(a.entity_id AS INTEGER)) LIMIT 1`).get()) {
      throw new Error('Workspace activation history integrity failure');
    }
  }).immediate();
}

function publicRecord(row) {
  return {
    revision: row.revision, plan_revision: row.plan_revision, approved_by: row.approved_by,
    approval: 'approved', applied_at: row.applied_at, rollback_of: row.rollback_of, result: JSON.parse(row.result_json),
  };
}

export function exportWorkspaceActivation(db, org) {
  return db.prepare('SELECT * FROM workspace_activation_revisions WHERE organisation_id=? ORDER BY revision').all(org).map(publicRecord);
}

export function installWorkspaceActivation(app, { db, requireSaasUser, staffAccess, entitlements, subscriptionState, localRenderer }) {
  initialise(db);
  const account = db.prepare(`SELECT o.modules_json, p.industry_code, p.pipeline_stages_json FROM organisations o
    LEFT JOIN onboarding_profiles p ON p.organisation_id=o.id WHERE o.id=?`);
  const head = db.prepare('SELECT * FROM workspace_activation_revisions WHERE organisation_id=? ORDER BY revision DESC LIMIT 1');
  const plan = db.prepare('SELECT revision, metadata_json FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision DESC LIMIT 1');
  const replay = db.prepare('SELECT * FROM workspace_activation_revisions WHERE organisation_id=? AND preview_token=?');
  const receipts = db.prepare('SELECT * FROM workspace_activation_revisions WHERE organisation_id=? AND revision<? ORDER BY revision DESC LIMIT 26');
  const stockRecords = db.prepare(`SELECT EXISTS(SELECT 1 FROM stock_items WHERE organisation_id=?)
    OR EXISTS(SELECT 1 FROM stock_moves WHERE organisation_id=?) AS present`);
  const owner = db.prepare(`SELECT 1 FROM memberships m JOIN users u ON u.id=m.user_id
    JOIN user_sessions s ON s.user_id=u.id AND s.id=? AND s.expires_at>?
    WHERE m.organisation_id=? AND m.user_id=? AND m.role='owner' AND m.status='active' AND u.status='active'`);
  const writeModules = db.prepare('UPDATE organisations SET modules_json=?,updated_at=? WHERE id=?');
  const writePipeline = db.prepare('UPDATE onboarding_profiles SET pipeline_stages_json=?,updated_at=? WHERE organisation_id=?');
  const save = db.prepare(`INSERT INTO workspace_activation_revisions
    (organisation_id,revision,plan_revision,preview_token,approval_json,account_before,account_after,result_json,approved_by,applied_at,rollback_of)
    VALUES (?,?,?,?,?,?,?,?,?,?,?)`);

  function isOwner(req) {
    const s = req.saas;
    return s.role === 'owner' && Boolean(owner.get(s.session_id, new Date().toISOString(), s.organisation_id, s.user_id));
  }

  const ownerOnly = (req, res, next) => {
    res.set('Cache-Control', 'no-store');
    if (!isOwner(req)) return res.status(403).json({ ok: false, state: 'blocked', code: 'owner_required' });
    next();
  };

  function summary(row) {
    const settings = parse(row.modules_json), stages = parse(row.pipeline_stages_json);
    return {
      enabled: Object.entries(effectiveModules(row.modules_json, row.industry_code)).filter(([, on]) => on).map(([key]) => key),
      module_mode: row.modules_json == null ? 'all' : settings?.auto === true ? 'recommended' : 'custom',
      pipeline: Array.isArray(stages) && stages.length ? STAGES.filter(stage => stages.includes(stage)) : [...STAGES],
      pipeline_custom: row.pipeline_stages_json != null,
    };
  }

  function makePreview(org, input) {
    const { plan_revision, expected_revision, workflow, rollback_revision, broader } = input;
    const approved = plan.get(org), latest = head.get(org), current = account.get(org);
    const conflict = code => ({ error: code, status: 409 });
    if (!approved || approved.revision !== plan_revision) return conflict('plan_changed');
    if ((latest?.revision ?? 0) !== expected_revision) return conflict('activation_changed');
    const composition = parse(approved.metadata_json)?.composition;
    const before = summary(current), next = { ...current };
    const entitlement = entitlements.planOf(org);
    const full = subscriptionState(org) === 'full' && !entitlement.locked;
    const eligibility = { stock_items: full && entitlements.check(org, 'stock_items').ok, localRenderer: full && localRenderer() };
    if (broader && full) {
      eligibility.media = entitlements.check(org, 'media', { bytes: 1 }).ok;
    }
    const settings = parse(current.modules_json);
    const planned = planActivationCapabilities({ composition, broader, before, settings, full, eligibility });
    const workflows = composition?.workflows ?? [];
    const separate = ['regulated_capabilities', 'staff_permissions', 'provider_verification', 'workflow_automations'];
    const issues = [], enable = [], disable = [], stagesAdded = [];
    const previousNavigation = latest ? publicRecord(latest).result.navigation : [];
    const priorityAvailable = (view, enabled) => full && canPrioritise(view, enabled) &&
      (view !== 'video' || eligibility.localRenderer);
    const navigationBefore = previousNavigation.filter(view => priorityAvailable(view, before.enabled) && latest.account_after === JSON.stringify(current));
    let navigation = [], selectedWorkflow = null;
    const rollback = rollback_revision !== null;

    if (!full) issues.push('subscription_restricted');
    if (rollback) {
      if (workflow !== null || !latest || latest.revision !== rollback_revision || latest.rollback_of !== null) return conflict('rollback_target_changed');
      const lastBefore = JSON.parse(latest.account_before), lastAfter = JSON.parse(latest.account_after);
      if (JSON.stringify(lastAfter) !== JSON.stringify(current)) return conflict('manual_changes');
      const old = publicRecord(latest).result;
      if (old.enable.includes('stock')) {
        if (stockRecords.get(org, org).present) issues.push('stock_records_preserved');
        else if (full) {
          if (old.enable.includes('media')) {
            next.modules_json = JSON.stringify({ ...settings, activation_enabled: settings.activation_enabled.filter(key => key !== 'stock') });
          } else next.modules_json = lastBefore.modules_json;
          disable.push('stock');
        }
      }
      if (old.enable.includes('media')) issues.push('media_rollback_separate');
      navigation = old.navigation_before.filter(view => priorityAvailable(view, summary(next).enabled));
      if (old.stages_added.length) issues.push('pipeline_rollback_separate');
    } else {
      if (!composition) issues.push('no_adaptive_composition');
      enable.push(...planned.enable);
      issues.push(...planned.issues);
      navigation = planned.navigation;
      if (enable.length) {
        const previous = Array.isArray(settings.activation_enabled) ? settings.activation_enabled : [];
        next.modules_json = JSON.stringify({ ...settings,
          activation_enabled: ACTIVATION_SWITCHES.filter(key => previous.includes(key) || enable.includes(key)) });
      }
      const chosen = workflow ? workflows.find(item => item.model === workflow) : workflows.length === 1 ? workflows[0] : null;
      selectedWorkflow = chosen?.model ?? null;
      if (workflow && !chosen) return conflict('workflow_changed');
      if (workflows.length > 1 && !chosen) issues.push('mixed_workflow_review');
      const stages = parse(current.pipeline_stages_json);
      // Null and legacy empty lists already show every stage in Workflow Guidance.
      if (chosen && full && current.pipeline_stages_json != null && !(Array.isArray(stages) && stages.length === 0)) {
        if (!Array.isArray(stages) || JSON.stringify(STAGES.filter(stage => stages.includes(stage))) !== JSON.stringify(stages)) {
          issues.push('custom_pipeline_review');
        } else {
          stagesAdded.push(...STAGES.filter(stage => chosen.stages.includes(stage) && !stages.includes(stage)));
          if (stagesAdded.length) next.pipeline_stages_json = JSON.stringify(STAGES.filter(stage => stages.includes(stage) || stagesAdded.includes(stage)));
        }
      }
    }

    const result = {
      before, after: summary(next), enable, disable, stages_added: stagesAdded, navigation, navigation_before: navigationBefore, workflow: selectedWorkflow,
      retain: before.enabled.filter(key => !disable.includes(key)),
      separate_modules: planned.separate_modules,
      ...(broader ? { capabilities: planned.capabilities, prerequisites: planned.prerequisites } : {}),
      ...(issues.includes('media_rollback_separate') ? {
        prerequisites: [{ id: 'settings', path: 'setup/settings', reason: 'media_rollback_separate' }],
      } : {}),
      workflows: workflows.map(({ model, stages }) => ({ model, stages })),
      restrictions: separate, issues,
    };
    const changed = JSON.stringify(current) !== JSON.stringify(next) ||
      JSON.stringify(navigation) !== JSON.stringify(navigationBefore);
    const token = createHash('sha256').update(JSON.stringify([org, input, current, result, full, eligibility, entitlement.plan_id, entitlement.trial_ends_at, entitlement.complimentary])).digest('hex');
    return {
      state: full && changed && (rollback || composition) ? 'preview' : 'blocked', plan_revision, expected_revision, rollback_revision,
      token, result, current, next,
    };
  }

  function publicPreview({ current, next, ...preview }) {
    return preview;
  }

  const recordState = (row, latest, current) =>
    row.revision === latest.revision && row.account_after === JSON.stringify(current) ? 'applied' : 'superseded';

  const apply = db.transaction((req, data) => {
    if (!isOwner(req)) return { error: 'owner_required', status: 403 };
    const org = req.saas.organisation_id;
    const { token, consent, ...input } = data;
    const existing = replay.get(org, token);
    if (existing && existing.approval_json === JSON.stringify(input)) return {
      state: recordState(existing, head.get(org), account.get(org)), replayed: true, activation: publicRecord(existing),
    };
    const preview = makePreview(org, input);
    if (preview.error) return preview;
    if (preview.token !== token) return { error: 'preview_changed', status: 409, issues: preview.result.issues };
    if (preview.state !== 'preview') return { error: 'activation_blocked', status: 409, issues: preview.result.issues };
    const at = new Date().toISOString(), number = input.expected_revision + 1;
    if (preview.next.modules_json !== preview.current.modules_json) writeModules.run(preview.next.modules_json, at, org);
    if (preview.next.pipeline_stages_json !== preview.current.pipeline_stages_json) {
      if (writePipeline.run(preview.next.pipeline_stages_json, at, org).changes !== 1) throw new Error('Workspace profile changed');
    }
    save.run(org, number, input.plan_revision, token, JSON.stringify(input), JSON.stringify(preview.current),
      JSON.stringify(preview.next), JSON.stringify(preview.result), req.saas.user_id, at, input.rollback_revision);
    appendAuditLog(db, {
      organisation_id: org, user_id: req.saas.user_id, user_name: req.saas.full_name, user_role: 'owner',
      action: input.rollback_revision ? 'workspace.activation_rolled_back' : 'workspace.activation_applied',
      entity_type: 'workspace_activation', entity_id: String(number),
      metadata: { plan_revision: input.plan_revision, rollback_of: input.rollback_revision,
        enabled: preview.result.enable, disabled: preview.result.disable, stages_added: preview.result.stages_added },
    });
    return { state: 'applied', replayed: false, activation: publicRecord(head.get(org)) };
  });

  const reject = (res, status, code, issues) => res.status(status).json({
    ok: false, state: status === 500 ? 'failed' : 'blocked', code, ...(issues?.length ? { issues } : {}),
  });
  app.get(route, requireSaasUser, ownerOnly, (req, res) => {
    const org = req.saas.organisation_id, latest = head.get(org), approved = plan.get(org), current = account.get(org);
    const before = req.query.before === undefined ? Number.MAX_SAFE_INTEGER : Number(req.query.before);
    if (!Number.isSafeInteger(before) || before < 1) return reject(res, 400, 'invalid_request');
    const rows = receipts.all(org, before);
    res.json({ ok: true, plan_revision: approved?.revision ?? 0, expected_revision: latest?.revision ?? 0,
      current: summary(current), history: rows.slice(0, 25).map(row => ({
        ...publicRecord(row), state: recordState(row, latest, current),
      })), next_before: rows.length > 25 ? rows[24].revision : null });
  });

  app.post(route + '/preview', requireSaasUser, ownerOnly, (req, res) => {
    const parsed = previewInput.safeParse(req.body);
    if (!parsed.success) return reject(res, 400, 'invalid_request');
    const preview = makePreview(req.saas.organisation_id, parsed.data);
    if (preview.error) return reject(res, preview.status, preview.error);
    res.json({ ok: true, ...publicPreview(preview) });
  });

  app.post(route + '/approve', requireSaasUser, ownerOnly, (req, res) => {
    const parsed = approvalInput.safeParse(req.body);
    if (!parsed.success) return reject(res, 400, 'invalid_request');
    let result;
    try { result = apply.immediate(req, parsed.data); }
    catch { return reject(res, 500, 'activation_failed'); }
    if (result.error) return reject(res, result.status, result.error, result.issues);
    return res.status(result.replayed ? 200 : 201).json({ ok: true, ...result });
  });

  return {
    navigation(req) {
      const org = req.saas.organisation_id, latest = head.get(org);
      if (!latest || subscriptionState(org) !== 'full') return [];
      const current = account.get(org);
      if (latest.account_after !== JSON.stringify(current)) return [];
      const enabled = summary(current).enabled;
      return publicRecord(latest).result.navigation.filter(view =>
        canSeeActivationView(view, req, staffAccess, enabled) && (view !== 'video' || localRenderer()));
    },
  };
}
