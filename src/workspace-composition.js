import { z } from 'zod';
import { MODULES, effectiveModules, recommendedFor } from './module-rules.js';
import { guessIndustry } from './onboarding-questions.js';
import { STAGES } from './onboarding-proposal.js';

const models = ['services', 'products', 'hybrid'];
const navigation = {
  stock: 'work/stock', hiring: 'people/hiring', offshore: 'people/offshore', receptionist: 'communications/receptionist',
  meetings: 'communications/meetings', media: 'growth/media', growth: 'growth/campaigns', website: 'website/home',
};
const pipeline = {
  services: ['enquiry', 'quotation', 'booking', 'execution', 'completion', 'invoice', 'payment'],
  products: ['enquiry', 'execution', 'completion', 'invoice', 'payment'],
};
const optional = [
  ['website', 'contact_forms', 'Website enquiry capture'],
  ['email_sms', 'business_email_transport', 'Email and SMS'],
];
const needs = [
  ['business', 'Business identity'], ['service_area', 'Operating locations'], ['operating_jurisdictions', 'Operating jurisdictions'],
  ['business_activities', 'Primary and additional activities'], ['customers', 'Customer categories'],
  ['payments', 'Payment arrangements'], ['funding', 'Funding arrangements'], ['team', 'Staff and contractors'],
  ['business_structure', 'Organisational structure'], ['tools', 'Existing software'], ['help_wanted', 'Business objectives and difficulties'],
  ['job_flow', 'Required workflows'], ['reporting_needs', 'Reporting requirements'], ['sensitive_requirements', 'Sensitive or regulated activities'],
  ['preferred_communication', 'Language and communication preferences'],
];
const stage = z.enum(STAGES);
const status = z.enum(['unknown', 'skipped', 'conflicting', 'missing', 'needs_review']);
const model = z.enum(models);
export const compositionSchema = z.object({
  managed_activities: z.array(z.string()).max(48).optional(),
  models: z.array(z.object({ pack_key: z.string(), activity_key: z.string(), model }).strict()).max(12),
  jurisdictions: z.array(z.object({ country: z.string().nullable(), region: z.string().nullable(), status: z.enum(['reference_available', 'unsupported', 'unknown']) }).strict()).max(13),
  modules: z.array(z.object({ key: z.string(), label: z.string(), recommended_for: z.array(z.string()), mixed: z.boolean() }).strict()),
  workflows: z.array(z.object({ model, stages: z.array(stage) }).strict()),
  roles: z.array(z.string()),
  unresolved: z.array(z.object({ key: z.string(), label: z.string(), state: status }).strict()),
  integrations: z.array(z.object({ provider: z.string(), capability: z.string(), label: z.string(), support: z.enum(['catalogued', 'unsupported', 'unknown']), eligibility: z.literal('requires_verification') }).strict()),
  regulated_capabilities: z.literal('restricted'),
}).strict();

const answer = (answers, name) => answers[name]?.state && answers[name].state !== 'answered' ? '' : answers[name]?.value || '';

function readActivities(value) {
  const seen = new Set(), identifiers = new Set();
  const lines = value.split(/[\r\n\u2028\u2029]+/u).map(line => line.trim()).filter(Boolean);
  let invalid = lines.length > 12;
  const entries = [];
  for (const line of lines.slice(0, 12)) {
    const match = /^(services|products|hybrid)(?:\s+\[([a-z][a-z0-9_-]{0,63})\])?\s*:\s*[,،\s]*(.{2,120})$/iu.exec(line);
    if (!match || /[@<>]|\d{6,}/u.test(match[3])) { invalid = true; continue; }
    const key = match[2]?.toLowerCase(), label = match[3].trim(), normalized = identity(label);
    if (label.length < 2 || /^[,،]/u.test(label) || seen.has(normalized) || (key && identifiers.has(key))) { invalid = true; continue; }
    seen.add(normalized);
    if (key) identifiers.add(key);
    entries.push({ key, label, model: match[1].toLowerCase() });
  }
  return { entries, invalid };
}

const identity = label => label.normalize('NFKC').toLowerCase();

export function buildWorkspaceComposition({ answers, current, previous, managed = [], previousModels = [], nextRevision, jurisdiction, getProviderCapabilities }) {
  const { entries, invalid } = readActivities(answer(answers, 'business_activities'));
  const prior = previous ?? { packs: [], activities: [] };
  const owned = new Set(managed);
  const byKey = new Map(prior.activities.map(item => [item.key, item]));
  const byLabel = new Map(prior.activities.map(item => [identity(item.label), item]));
  const matches = entries.map(entry => entry.key ? byKey.get(entry.key) : byLabel.get(identity(entry.label)));
  const retained = new Set(matches.filter(Boolean).map(item => item.key));
  const invalidReference = retained.size !== matches.filter(Boolean).length || entries.some((entry, index) =>
    entry.key && (!matches[index] || (byLabel.has(identity(entry.label)) && byLabel.get(identity(entry.label)).key !== entry.key) ||
      (!owned.has(entry.key) && matches[index].label !== entry.label)));

  const cleared = answers.business_activities?.state === 'skipped' && owned.size > 0;
  const removed = prior.activities.filter(item => (cleared || entries.length > 0) &&
    owned.has(item.key) && !retained.has(item.key));
  const activities = prior.activities.filter(item => !removed.includes(item));
  const removedPacks = new Set(removed.map(item => item.pack_key));
  const configuration = {
    activities: structuredClone(activities),
    packs: structuredClone(prior.packs.filter(pack => !removedPacks.has(pack.key) || activities.some(item => item.pack_key === pack.key))),
  };
  const meanings = [], industries = new Map();
  const changes = removed.map(({ key, label }) => ({ key, label, status: 'removed' }));
  const priorModels = new Map(previousModels.map(item => [item.activity_key, item.model]));
  for (const [index, entry] of entries.entries()) {
    const known = configuration.activities.find(item => item.key === matches[index]?.key);
    if (entry.key && !known) continue;
    const packKey = known?.pack_key || Array.from({ length: 97 }, (_, n) => 'activity-r' + nextRevision + '-' + n)
      .find(key => !prior.packs.some(item => item.key === key) && !prior.activities.some(item => item.key === key) &&
        !configuration.packs.some(item => item.key === key) && !configuration.activities.some(item => item.key === key));
    if (!known) {
      if (configuration.packs.length >= 24 || configuration.activities.length >= 48 || !packKey) continue;
      configuration.packs.push({ key: packKey, label: entry.label, industry: guessIndustry(entry.label) || 'custom', provider_references: [] });
      configuration.activities.push({ key: packKey, label: entry.label, pack_key: packKey });
      owned.add(packKey);
    }
    const activity_key = known?.key ?? packKey;
    const changed = known && (priorModels.get(activity_key) !== entry.model || (owned.has(activity_key) && known.label !== entry.label));
    if (known && owned.has(activity_key)) {
      const pack = configuration.packs.find(item => item.key === packKey);
      if (pack.label === known.label && !configuration.activities.some(item => item.key !== known.key && item.pack_key === packKey)) pack.label = entry.label;
      known.label = entry.label;
    }
    changes.push({ key: activity_key, label: known?.label ?? entry.label, status: known ? (changed ? 'changed' : 'retained') : 'added' });
    meanings.push({ pack_key: packKey, activity_key, model: entry.model });
    industries.set(packKey, configuration.packs.find(item => item.key === packKey).industry);
  }
  for (const { key, label } of configuration.activities) {
    if (!changes.some(item => item.key === key)) changes.push({ key, label, status: 'retained' });
  }
  const unresolved = needs.flatMap(([key, label]) => {
    const state = answers[key]?.state || (answer(answers, key) ? 'answered' : 'missing');
    return state === 'answered' || (cleared && key === 'business_activities') ? [] : [{ key, label, state }];
  });
  if (invalid || invalidReference || meanings.length !== entries.length) unresolved.push({ key: 'business_activities', label: 'Review duplicate, invalid or excess activity entries', state: 'needs_review' });
  const jurisdictions = [{ country: current.location.country, region: current.location.region, status: current.location.metadata_status }];
  const reported = answer(answers, 'operating_jurisdictions').toUpperCase().split(/[\r\n,،\u2028\u2029]+/u).map(s => s.trim()).filter(Boolean);
  for (const entry of reported.slice(0, 12)) {
    const match = /^([A-Z]{2})(?:-([A-Z0-9]{1,8}))?$/.exec(entry);
    if (!match) {
      if (!jurisdictions.some(item => item.status === 'unknown')) jurisdictions.push({ country: null, region: null, status: 'unknown' });
      continue;
    }
    const location = jurisdiction(match[1], match[2]);
    const status = match[2] && location.metadata_status === 'reference_available' ? location.subdivision_status : location.metadata_status;
    if (!jurisdictions.some(item => item.country === location.country && item.region === location.region)) {
      jurisdictions.push({ country: location.country, region: location.region, status });
    }
  }
  const recommendations = MODULES.flatMap(module => {
    const recommended = [...industries].filter(([, industry]) => recommendedFor(industry)[module.key]).map(([key]) => key);
    return recommended.length ? [{ key: module.key, label: module.label, recommended_for: recommended, mixed: recommended.length < industries.size }] : [];
  });
  const workflows = [...new Set(meanings.map(item => item.model))].map(model => ({
    model, stages: model === 'hybrid' ? STAGES.filter(key => pipeline.services.includes(key) || pipeline.products.includes(key)) : pipeline[model],
  }));
  if (workflows.length > 1) unresolved.push({ key: 'workflow_composition', label: 'Review separate workflow templates before changing the active pipeline', state: 'needs_review' });
  const integrations = optional.map(([provider, capability, label]) => {
    const capabilities = getProviderCapabilities(provider);
    return { provider, capability, label, support: !capabilities?.length ? 'unknown' : capabilities.includes(capability) ? 'catalogued' : 'unsupported',
      eligibility: 'requires_verification' };
  });
  const composition = compositionSchema.parse({
    managed_activities: configuration.activities.filter(item => owned.has(item.key)).map(item => item.key),
    models: meanings, jurisdictions, modules: recommendations, workflows,
    roles: ['Owner approves and reviews changes', 'Review existing staff and contractor access before assigning work'],
    unresolved, integrations, regulated_capabilities: 'restricted',
  });
  return { configuration, composition, changes, can_approve: (meanings.length > 0 || cleared) && !unresolved.some(item => item.key === 'business_activities') };
}

export function compositionNavigation(composition, moduleSettings, industry) {
  const enabled = effectiveModules(moduleSettings, industry);
  return (composition?.modules || []).flatMap(({ key, label }) => enabled[key] && navigation[key] ? [{ key, label, route: navigation[key] }] : []);
}

const ranking = z.object({ priorities: z.array(z.enum(MODULES.map(module => module.key))).min(1).max(MODULES.length) }).strict();

export function readWorkspaceRanking(result, allowed) {
  try {
    const parsed = ranking.safeParse(JSON.parse(String(result?.text || '').slice(0, 4096)));
    if (!parsed.success || new Set(parsed.data.priorities).size !== parsed.data.priorities.length ||
        parsed.data.priorities.some(key => !allowed.includes(key))) return null;
    return parsed.data.priorities;
  } catch {
    return null;
  }
}
