// This registry plans switches and links. Role ceilings and API permissions are
// still defined and enforced by the existing navigation and staff access layers.
import { ACCESS_FEATURES } from './staff-access.js';
import { ACTIVATION_SWITCHES, MODULES } from './module-rules.js';

const service = ['services', 'hybrid'];
const all = ['services', 'products', 'hybrid'];
export const ACTIVATION_CAPABILITIES = Object.freeze([
  { id: 'stock', feature: 'stock', view: 'stock', module: 'stock', models: all, capacity: 'stock_items', rollback: 'empty_inventory' },
  { id: 'media', feature: 'content', view: 'video', module: 'media', models: all, capacity: 'media', dependency: 'local_renderer', rollback: 'separate' },
  { id: 'customers', feature: 'customers', view: 'customers', models: all },
  { id: 'enquiries', feature: 'customers', view: 'enquiries', models: all },
  { id: 'quotes', feature: 'customers', view: 'quotes', requires: 'jobs', models: service },
  { id: 'bookings', feature: 'jobs', view: 'bookings', models: service },
  { id: 'jobs', feature: 'jobs', view: 'jobs', models: all },
  { id: 'businessinvoices', feature: 'finance', view: 'businessinvoices', models: all },
  { id: 'finance', feature: 'finance', view: 'finance', models: all },
  { id: 'finreports', feature: 'finance', view: 'finreports', models: all },
].map(item => Object.freeze({ ...item, models: Object.freeze(item.models) })));

const byView = new Map(ACTIVATION_CAPABILITIES.map(item => [item.view, item]));
const accessByFeature = new Map(ACCESS_FEATURES.map(item => [item.id, item]));
const configuration = {
  hiring: ['people/hiring', 'manual_hiring'],
  offshore: ['people/offshore', 'regulatory_workforce'],
  receptionist: ['communications/receptionist', 'provider_connection'],
  meetings: ['communications/meetings', 'provider_connection'],
  growth: ['growth/campaigns', 'separate_publish'],
  website: ['website/home', 'provider_connection'],
};

export function canPrioritise(view, enabled) {
  const capability = byView.get(view);
  return Boolean(capability && (!capability.module || enabled.includes(capability.module)));
}

export function canSeeActivationView(view, req, staffAccess, enabled) {
  if (!canPrioritise(view, enabled)) return false;
  const { feature, requires } = byView.get(view);
  return accessByFeature.get(feature).roles.includes(req.saas.role) && staffAccess.can(req, feature, 'read') && (!requires || staffAccess.can(req, requires, 'read'));
}

export function planActivationCapabilities({ composition, broader, before, settings, full, eligibility }) {
  const recommendations = new Set(composition?.modules.map(item => item.key));
  const models = new Set(composition?.models.map(item => item.model));
  const enable = [], navigation = [], issues = [], capabilities = [], prerequisites = [];
  for (const entry of ACTIVATION_CAPABILITIES) {
    const legacy = entry.id === 'stock';
    if (!legacy && !broader) continue;
    if (entry.module ? !recommendations.has(entry.module) : !entry.models.some(model => models.has(model))) continue;
    const enabled = !entry.module || before.enabled.includes(entry.module);
    let reason = full ? null : 'subscription_restricted';
    if (!reason && entry.dependency && !eligibility.localRenderer) reason = 'local_renderer_required';
    if (!reason && !enabled) {
      if (settings?.auto !== true || settings.modules?.[entry.module] === false) reason = legacy ? 'manual_stock_setting' : 'manual_media_setting';
      else if (!eligibility[entry.capacity]) reason = legacy ? 'stock_capacity' : 'media_capacity';
      else if (ACTIVATION_SWITCHES.includes(entry.module)) enable.push(entry.module);
    }
    if (reason && reason !== 'subscription_restricted') issues.push(reason);
    if (!reason && (enabled || enable.includes(entry.module))) navigation.push(entry.view);
    if (broader) capabilities.push({ id: entry.id, state: reason === 'local_renderer_required' ? 'unavailable' : reason ? 'restricted' : enabled ? 'active' : 'recommended', reason });
  }
  const separate = MODULES.filter(item => recommendations.has(item.key) && item.key !== 'stock' && (!broader || item.key !== 'media'));
  if (broader) {
    for (const item of separate) {
      const [path, reason] = configuration[item.key];
      prerequisites.push({ id: item.key, path, reason });
    }
    if (recommendations.has('media')) prerequisites.push({ id: 'media', path: 'growth/media', reason: 'media_provider_separate' });
    if (issues.some(key => ['manual_stock_setting', 'manual_media_setting'].includes(key))) {
      prerequisites.push({ id: 'settings', path: 'setup/settings', reason: 'manual_module_configuration' });
    }
    if (issues.some(key => ['stock_capacity', 'media_capacity'].includes(key))) prerequisites.push({ id: 'billing', path: 'setup/plans', reason: 'capacity_settings' });
    if (issues.includes('local_renderer_required')) prerequisites.push({ id: 'support', path: 'setup/help', reason: 'local_renderer_required' });
    prerequisites.push({ id: 'finance', path: 'money/settings', reason: 'finance_settings_separate' });
  }
  return { enable, navigation, issues, capabilities, prerequisites, separate_modules: separate.map(item => item.key) };
}
