import { createHash } from 'node:crypto';
import { z } from 'zod';
import { appendAuditLog } from './db.js';
import { initialiseWorkspaceConfigurationSchema } from './workspace-configuration-schema.js';
import { currencyFor, RULES_REVIEWED_AT } from './country-rules.js';
import { buildWorkspaceComposition, compositionNavigation, compositionSchema, readWorkspaceRanking } from './workspace-composition.js';
import { createWorkspaceRankingLimit, WORKSPACE_RANKING_TIMEOUT_MS } from './workspace-ranking-limit.js';
import { activityContext, activityContextEdits, activityKey, applyActivityContext } from './workspace-activity-context.js';
import { INDUSTRY_REGISTRY, industrySources } from './industry-registry.js';

const path = '/api/saas/workspace-configuration';
const key = activityKey;
const generatedKey = /^activity-r\d+-\d+$/;
const revision = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);
const expectation = {
  expected_revision: revision,
  expected_context: z.string().regex(/^[a-f0-9]{64}$/),
};
const providerReference = z.object({ provider: key, capability: key }).strict();
const pack = z.object({
  key,
  label: z.string().trim().min(1).max(120),
  industry: key,
  provider_references: z.array(providerReference).max(16).default([]),
}).strict();
const activity = z.object({
  key,
  label: z.string().trim().min(1).max(120),
  pack_key: key,
  operating_context: activityContext.optional(),
}).strict();
const config = z.object({
  packs: z.array(pack).max(24),
  activities: z.array(activity).max(48),
}).strict();
const approval = z.object({ ...expectation, configuration: config }).strict();
const operatingEdits = z.object({ ...expectation, activities: activityContextEdits.min(1) }).strict();
const operatingApproval = operatingEdits.extend({ consent: z.literal(true), operating_token: expectation.expected_context });
const rollback = z.object({ ...expectation, target_revision: revision }).strict();
const australianStates = new Set(['ACT', 'NSW', 'NT', 'QLD', 'SA', 'TAS', 'VIC', 'WA']);
const industries = new Map(INDUSTRY_REGISTRY.map(item => [item.code, item]));

function jurisdiction(country, region) {
  const code = String(country || '').trim().toUpperCase() || null;
  const subdivision = String(region || '').trim().toUpperCase() || null;
  const state = code === 'AU' && australianStates.has(subdivision) ? subdivision : null;
  const currency = code ? currencyFor(code) : null;
  return {
    country: code,
    region: subdivision,
    metadata_status: !code ? 'unknown' : code === 'AU' ? 'reference_available' : 'unsupported',
    subdivision_status: !subdivision ? 'unknown' : state ? 'reference_available' : 'unsupported',
    currency,
    country_rules_reviewed_at: currency ? RULES_REVIEWED_AT : null,
  };
}

function describe(configuration, location) {
  return {
    jurisdiction: location,
    packs: configuration.packs.map(({ key, industry }) => {
      const entry = industries.get(industry);
      const sources = entry && location.country === 'AU'
        ? industrySources(entry, location.region).filter(source => source.jurisdiction === 'AU' ||
          location.subdivision_status === 'reference_available' && source.jurisdiction === location.region)
        : [];
      return {
        key,
        industry_status: !entry || industry === 'custom' ? 'unknown' : 'catalogued',
        sources: sources.map(({ id, authority, jurisdiction, url }) => ({ id, authority, jurisdiction, url })),
        regulated_capability: 'unsupported',
      };
    }),
  };
}

function validReferences({ packs, activities }) {
  const packKeys = new Set(packs.map(pack => pack.key));
  return packKeys.size === packs.length &&
    new Set(activities.map(activity => activity.key)).size === activities.length &&
    activities.every(activity => packKeys.has(activity.pack_key));
}

const metadataText = z.string().nullable();
const exportMetadata = z.object({
  jurisdiction: z.object({
    country: metadataText, region: metadataText, metadata_status: z.string(),
    subdivision_status: z.string(), currency: metadataText, country_rules_reviewed_at: metadataText,
  }),
  composition: compositionSchema.optional(),
  packs: z.array(z.object({
    key, industry_status: z.string(), regulated_capability: z.literal('unsupported'),
    sources: z.array(z.object({ id: z.string(), authority: z.string(), jurisdiction: z.string(), url: z.string() })),
  })),
});

export function exportWorkspaceConfiguration(db, organisationId) {
  return db.prepare(`SELECT revision,schema_version,configuration_json,metadata_json,approved_by,approved_at,restored_from
    FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision`).all(organisationId)
    .map(({ configuration_json, metadata_json, ...approval }) => ({
      ...approval,
      configuration: config.parse(JSON.parse(configuration_json)),
      metadata: exportMetadata.parse(JSON.parse(metadata_json)),
    }));
}

export function installWorkspaceConfiguration(app, { db, requireSaasUser, getProviderCapabilities, interview, rankWorkspace }) {
  initialiseWorkspaceConfigurationSchema(db);
  const acquireRanking = rankWorkspace && createWorkspaceRankingLimit(db);
  const owner = db.prepare(`SELECT 1 FROM memberships WHERE organisation_id=? AND user_id=?
    AND status='active' AND role='owner'`);
  const existing = db.prepare(`SELECT o.country, o.address_state, o.state, o.modules_json,
      p.industry_code, p.services, p.pipeline_stages_json
    FROM organisations o LEFT JOIN onboarding_profiles p ON p.organisation_id=o.id WHERE o.id=?`);
  const find = db.prepare('SELECT * FROM workspace_configuration_revisions WHERE organisation_id=? AND revision=?');
  const latest = db.prepare('SELECT * FROM workspace_configuration_revisions WHERE organisation_id=? ORDER BY revision DESC LIMIT 1');
  const listRevisions = db.prepare(`SELECT revision,approved_at,approved_by,restored_from FROM workspace_configuration_revisions
    WHERE organisation_id=? AND revision<? ORDER BY revision DESC LIMIT 26`);
  const insert = db.prepare(`INSERT INTO workspace_configuration_revisions
    (organisation_id, revision, schema_version, configuration_json, metadata_json, context_hash, approved_by, approved_at, restored_from)
    VALUES (?, ?, 1, ?, ?, ?, ?, ?, ?)`);
  const connection = db.prepare('SELECT status FROM organisation_integrations WHERE organisation_id=? AND provider=?');

  function context(org) {
    const profile = existing.get(org);
    return {
      location: jurisdiction(profile.country, profile.address_state || profile.state),
      hash: createHash('sha256').update(JSON.stringify(profile)).digest('hex'),
      industry: profile.industry_code, moduleSettings: profile.modules_json,
    };
  }

  function view(org, row, current) {
    const configuration = row ? JSON.parse(row.configuration_json) : { packs: [], activities: [] };
    const references = new Map(configuration.packs.flatMap(pack => pack.provider_references)
      .map(ref => [ref.provider + ':' + ref.capability, ref]));
    const providers = Array.from(references.values(), ref => {
      const capabilities = getProviderCapabilities(ref.provider);
      const support = !Array.isArray(capabilities) || !capabilities.length ? 'unknown'
        : capabilities.includes(ref.capability) ? 'catalogued' : 'unsupported';
      return {
        ...ref,
        support,
        connection: support === 'catalogued' ? connection.get(org, ref.provider)?.status ?? 'not_connected' : 'unknown',
        approval: support === 'unsupported' ? 'not_applicable' : 'unknown',
      };
    });
    return {
      revision: row?.revision ?? 0,
      schema_version: 1,
      approved_by: row?.approved_by ?? null,
      approved_at: row?.approved_at ?? null,
      restored_from: row?.restored_from ?? null,
      context: current.hash,
      context_changed: Boolean(row && row.context_hash !== current.hash),
      legacy_industry: current.industry,
      configuration,
      metadata: row ? JSON.parse(row.metadata_json) : describe(configuration, current.location),
      providers,
    };
  }

  function isOwner(req) {
    const { organisation_id, user_id, role } = req.saas;
    return role === 'owner' && Boolean(owner.get(organisation_id, user_id));
  }

  function ownerOnly(req, res, next) {
    res.set('Cache-Control', 'no-store');
    if (!isOwner(req)) return res.status(403).json({ ok: false, error: 'Workspace configuration requires an active owner.' });
    next();
  }

  const lineage = db.prepare(`SELECT revision, configuration_json, metadata_json, restored_from
    FROM workspace_configuration_revisions WHERE organisation_id=? AND revision<=? ORDER BY revision`);

  function managedActivities(org, head, composition) {
    if (!composition) return [];
    if (composition.managed_activities) return composition.managed_activities;
    // Earlier adaptive revisions had no provenance marker. Replay only tenant-local snapshots,
    // attributing to the interview only keys first introduced in an adaptive revision.
    const prior = new Map();
    let previous = new Set();
    for (const row of lineage.iterate(org, head.revision)) {
      const keys = new Set(JSON.parse(row.configuration_json).activities.map(item => item.key));
      const saved = JSON.parse(row.metadata_json).composition;
      let owned = saved?.managed_activities;
      if (!owned) {
        if (row.restored_from) owned = prior.get(row.restored_from) ?? [];
        else if (!saved) owned = [];
        else {
          const inherited = prior.get(row.revision - 1) ?? [];
          owned = [...new Set([...inherited, ...saved.models.map(item => item.activity_key).filter(key => !previous.has(key))])]
            .filter(key => keys.has(key));
        }
      }
      prior.set(row.revision, owned);
      previous = keys;
    }
    return prior.get(head.revision) ?? [];
  }

  function packMembership(configuration) {
    const packs = new Map(configuration.packs.map(pack => [pack.key, new Set()]));
    for (const item of configuration.activities) packs.get(item.pack_key)?.add(item.key);
    return packs;
  }

  function packConflicts(membership, history) {
    const conflicts = [];
    for (const [key, members] of membership) {
      if (!history.issuedPacks.has(key)) continue;
      const anchors = history.packAnchors.get(key);
      // Sharing never promotes a later member to anchor. A pack with no remaining
      // established association may be left empty, but cannot be repurposed.
      if (!history.presentPacks.has(key) || (members.size && anchors && ![...members].some(member => anchors.has(member)))) {
        conflicts.push(key);
      }
    }
    return conflicts;
  }

  function activityHistory(org, head) {
    const history = {
      issued: new Set(), historical: new Set(), ambiguous: new Set(),
      issuedPacks: new Set(), ambiguousPacks: new Set(), previous: new Map(), packAnchors: new Map(), presentPacks: new Set(),
    };
    for (const row of lineage.iterate(org, head?.revision ?? 0)) {
      const configuration = JSON.parse(row.configuration_json);
      const membership = packMembership(configuration);
      const exactRestore = row.restored_from < row.revision && row.restored_from > 0 &&
        find.get(org, row.restored_from)?.configuration_json === row.configuration_json;
      const now = new Map(configuration.activities.map(item => [item.key, item]));
      for (const item of configuration.activities) {
        const old = history.previous.get(item.key);
        if (history.issued.has(item.key) && !exactRestore && (!old || old.pack_key !== item.pack_key)) history.ambiguous.add(item.key);
        history.issued.add(item.key);
        history.historical.add(item.key);
      }
      if (!exactRestore) {
        for (const key of packConflicts(membership, history)) history.ambiguousPacks.add(key);
      }
      for (const [key, members] of membership) {
        if (members.size && !history.packAnchors.has(key)) history.packAnchors.set(key, members);
        history.issuedPacks.add(key);
        history.historical.add(key);
      }
      history.previous = now;
      history.presentPacks = new Set(membership.keys());
    }
    return history;
  }

  function affectedIdentity(configuration, history, rollback = false) {
    const pack = configuration.packs.find(item => history.ambiguousPacks.has(item.key));
    if (pack) return { kind: 'pack', key: pack.key };
    const activity = configuration.activities.find(item => history.ambiguous.has(item.key));
    if (activity) return { kind: 'activity', key: activity.key };
    const conflict = !rollback && packConflicts(packMembership(configuration), history)[0];
    return conflict ? { kind: 'pack', key: conflict } : null;
  }

  function draft(org, head, current, history = activityHistory(org, head)) {
    const composition = head ? JSON.parse(head.metadata_json).composition : null;
    const plan = buildWorkspaceComposition({
      answers: interview.answers(org), current, jurisdiction, getProviderCapabilities,
      nextRevision: (head?.revision ?? 0) + 1, historicalKeys: history.historical,
      managed: managedActivities(org, head, composition), previousModels: composition?.models,
      previous: head ? JSON.parse(head.configuration_json) : null,
    });
    const identity = affectedIdentity(plan.configuration, history);
    const identity_review = Boolean(identity);
    if (identity_review) plan.can_approve = false;
    const proposal_token = createHash('sha256').update(JSON.stringify([
      org, head?.revision ?? 0, current.hash, interview.revision(org), plan,
    ])).digest('hex');
    return {
      ...plan, proposal_token, identity_review, identity,
      navigation: compositionNavigation(plan.composition, current.moduleSettings, current.industry),
    };
  }

  function operatingPreview(org, head, current, input) {
    if (!head) return null;
    const configuration = config.parse(JSON.parse(head.configuration_json));
    if (!applyActivityContext(configuration, input.activities, jurisdiction)) return null;
    const operating_token = createHash('sha256').update(JSON.stringify([
      'operating-context-v1', org, head.revision, current.hash, configuration,
    ])).digest('hex');
    return { configuration, operating_token };
  }

  const apply = db.transaction((req, input) => {
    // Lock before checking the owner and head so two connections cannot approve the same base.
    if (!isOwner(req)) return { status: 403, error: 'Workspace owner authority changed.' };
    const { organisation_id: org, user_id: user, full_name: name } = req.saas;
    const head = latest.get(org);
    const current = context(org);
    if ((head?.revision ?? 0) !== input.expected_revision || current.hash !== input.expected_context) {
      return { status: 409, error: 'Workspace configuration or its context changed. Reload before approving.' };
    }
    const from = input.target_revision ?? null;
    // Revision zero is a live legacy projection. It was never approved and has no historical snapshot.
    const target = from === null ? null : find.get(org, from);
    if (from !== null && !target) return { status: 404, error: 'Approved revision not found.' };
    if (target && target.revision >= head.revision) return { status: 409, error: 'Choose an earlier approved revision.' };
    // Rollback copies only descriptive configuration. Live permission and provider stores are outside this contract.
    const history = activityHistory(org, head);
    const proposal = input.proposal_token ? draft(org, head, current, history) : null;
    if (proposal && proposal.proposal_token !== input.proposal_token) {
      return { status: 409, error: 'Interview answers or the proposal changed. Reload before approving.' };
    }
    if (proposal?.identity_review) return identityReview(proposal.identity);
    if (proposal && !proposal.can_approve) {
      return { status: 400, error: 'Review the business activity entries before approving.' };
    }
    if (input.operating_token && head) {
      const affected = affectedIdentity(JSON.parse(head.configuration_json), history);
      if (affected) return identityReview(affected);
    }
    const operating = input.operating_token ? operatingPreview(org, head, current, input) : null;
    if (input.operating_token && operating?.operating_token !== input.operating_token) {
      return { status: 409, error: 'Operating context changed. Review the updated preview.' };
    }
    const desired = target ? JSON.parse(target.configuration_json) : (operating ?? proposal)?.configuration ?? input.configuration;
    const affected = affectedIdentity(desired, history, Boolean(target));
    if (affected) return identityReview(affected);
    if (input.configuration) {
      if (desired.packs.some(pack => generatedKey.test(pack.key) && !history.presentPacks.has(pack.key))) return identityReview();
      for (const item of desired.activities) {
        const previous = history.previous.get(item.key);
        if (previous ? previous.pack_key !== item.pack_key
          : generatedKey.test(item.key) || history.issued.has(item.key)) {
          return identityReview(history.issued.has(item.key) ? { kind: 'activity', key: item.key } : undefined);
        }
      }
      // Older manual clients do not send operating context. Preserve it for the same activity.
      for (const item of desired.activities) {
        const saved = history.previous.get(item.key)?.operating_context;
        if (saved) item.operating_context = saved;
      }
    }
    const next = (head?.revision ?? 0) + 1;
    const metadata = describe(desired, current.location);
    const composition = target ? JSON.parse(target.metadata_json).composition : operating ? JSON.parse(head.metadata_json).composition : proposal?.composition;
    if (composition) metadata.composition = composition;
    insert.run(org, next, JSON.stringify(desired), JSON.stringify(metadata), current.hash, user, new Date().toISOString(), from);
    appendAuditLog(db, {
      organisation_id: org, user_id: user, user_name: name, user_role: 'owner',
      action: target ? 'workspace.configuration_rolled_back' : 'workspace.configuration_approved',
      entity_type: 'workspace_configuration', entity_id: String(next),
      metadata: { revision: next, previous_revision: next - 1, restored_from: from, context_hash: current.hash, ...(proposal ? { source: 'adaptive_interview' } : operating ? { source: 'operating_context' } : {}) },
    });
    return { configuration: view(org, find.get(org, next), current) };
  });

  function identityReview(identity) {
    return { status: 409, identity, code: 'activity_identity_review', error: 'Activity or pack identity requires review. Remove an affected interview activity, choose a revision without the affected identity, or contact support for manually configured entries.' };
  }

  function invalidLocation(parsed) {
    return !parsed.success && parsed.error.issues.some(issue =>
      issue.path[0] === 'activities' && issue.path.at(-1) === 'code');
  }

  function badLocation(res) {
    return res.status(400).json({ ok: false, code: 'location_label_private', error: 'Use a short business location label without contact details, addresses or credentials.' });
  }

  function approve(schema) {
    return (req, res) => {
      const parsed = schema.safeParse(req.body);
      if (invalidLocation(parsed)) return badLocation(res);
      if (!parsed.success || (parsed.data.configuration && !validReferences(parsed.data.configuration))) {
        return res.status(400).json({ ok: false, error: 'Invalid workspace configuration or references.' });
      }
      const result = apply.immediate(req, parsed.data);
      if (result.error) return res.status(result.status).json({ ok: false, error: result.error, code: result.code, identity: result.identity });
      return res.status(201).json({ ok: true, ...result.configuration });
    };
  }

  app.get(path, requireSaasUser, ownerOnly, (req, res) => {
    const org = req.saas.organisation_id;
    res.json({ ok: true, ...view(org, latest.get(org), context(org)) });
  });
  app.get(path + '/revisions/:revision', requireSaasUser, ownerOnly, (req, res) => {
    const org = req.saas.organisation_id;
    const number = Number(req.params.revision);
    const row = /^[1-9]\d*$/.test(req.params.revision) && Number.isSafeInteger(number) && find.get(org, number);
    if (!row) return res.status(404).json({ ok: false, error: 'Approved revision not found.' });
    return res.json({ ok: true, ...view(org, row, context(org)) });
  });
  if (interview) {
    app.get(path + '/adaptive-proposal', requireSaasUser, ownerOnly, (req, res) => {
      const org = req.saas.organisation_id, head = latest.get(org), current = context(org);
      const config = view(org, head, current);
      res.json({ ok: true, current: config, proposal: draft(org, head, current), ai_available: Boolean(rankWorkspace),
        approved_navigation: compositionNavigation(config.metadata.composition, current.moduleSettings, current.industry) });
    });
    app.get(path + '/revisions', requireSaasUser, ownerOnly, (req, res) => {
      const before = req.query.before === undefined ? Number.MAX_SAFE_INTEGER : Number(req.query.before);
      if (!Number.isSafeInteger(before) || before < 1) return res.status(400).json({ ok: false, error: 'Choose a valid revision.' });
      const rows = listRevisions.all(req.saas.organisation_id, before);
      res.json({ ok: true, revisions: rows.slice(0, 25), next_before: rows.length > 25 ? rows[24].revision : null });
    });
    app.post(path + '/adaptive-proposal/approve', requireSaasUser, ownerOnly, approve(z.object({
      ...expectation, proposal_token: expectation.expected_context, consent: z.literal(true),
    }).strict()));
    app.post(path + '/adaptive-proposal/rank', requireSaasUser, ownerOnly, (req, res, next) => rank(req, res).catch(next));
    async function rank(req, res) {
      const parsed = z.object({ consent: z.literal(true), proposal_token: expectation.expected_context }).strict().safeParse(req.body);
      if (!parsed.success) return res.status(400).json({ ok: false, error: 'Confirm AI review for this proposal.' });
      if (!rankWorkspace) return res.status(409).json({ ok: false, error: 'AI recommendations are unavailable.' });
      const org = req.saas.organisation_id, getDraft = () => draft(org, latest.get(org), context(org));
      const before = getDraft();
      if (before.proposal_token !== parsed.data.proposal_token) return res.status(409).json({ ok: false, error: 'Reload the updated proposal.' });
      const allowed = before.composition.modules.map(item => item.key);
      if (!allowed.length) return res.json({ ok: true, priorities: [], source: 'workspace_rules' });
      const guard = acquireRanking(org, req.saas.user_id);
      if (guard.retry) return res.set('Retry-After', String(guard.retry)).status(429).json({
        ok: false, code: guard.code, retry_after: guard.retry,
        error: 'AI ranking is temporarily limited. Try again after the indicated wait.',
      });
      let priorities = null;
      const signal = AbortSignal.timeout(WORKSPACE_RANKING_TIMEOUT_MS);
      try {
        const result = await rankWorkspace({ models: [...new Set(before.composition.models.map(item => item.model))], modules: allowed }, signal);
        priorities = readWorkspaceRanking(result, allowed);
      } catch { /* Keep deterministic recommendations when the model is unavailable. */ }
      finally { guard.release(); }
      if (!isOwner(req)) return res.status(403).json({ ok: false, error: 'Workspace owner authority changed.' });
      if (before.proposal_token !== getDraft().proposal_token) return res.status(409).json({ ok: false, error: 'Reload the updated proposal.' });
      res.json({ ok: true, priorities: priorities ?? allowed, source: priorities ? 'ai_review' : 'workspace_rules' });
    }
  }
  app.post(path + '/operating-context/preview', requireSaasUser, ownerOnly, (req, res) => {
    const parsed = operatingEdits.safeParse(req.body);
    if (invalidLocation(parsed)) return badLocation(res);
    if (!parsed.success) return res.status(400).json({ ok: false, error: 'Check activity and operating location fields.' });
    const org = req.saas.organisation_id, head = latest.get(org), current = context(org);
    if ((head?.revision ?? 0) !== parsed.data.expected_revision || current.hash !== parsed.data.expected_context) {
      return res.status(409).json({ ok: false, error: 'Workspace configuration or its context changed. Reload before approving.' });
    }
    const history = activityHistory(org, head);
    const affected = head && affectedIdentity(JSON.parse(head.configuration_json), history);
    if (affected) {
      const { status, ...error } = identityReview(affected);
      return res.status(status).json({ ok: false, ...error });
    }
    const preview = operatingPreview(org, head, current, parsed.data);
    if (!preview) return res.status(400).json({ ok: false, error: 'Check activity references and primary activity.' });
    return res.json({ ok: true, ...preview });
  });
  app.post(path + '/operating-context/approve', requireSaasUser, ownerOnly, approve(operatingApproval));
  app.post(path + '/approve', requireSaasUser, ownerOnly, approve(approval.refine(({ configuration }) =>
    configuration.activities.every(item => !item.operating_context))));
  app.post(path + '/rollback', requireSaasUser, ownerOnly, approve(rollback));
}
