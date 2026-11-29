import { activityContextEdits } from './workspace-activity-context.js';
import { createWorkspaceRevisionHistory } from './workspace-identity-history.js';
import { C02BusinessConflict } from './c02-commands.js';

const axes = { service: 'services', product: 'products' };
const models = new Set(['services', 'products', 'hybrid']);
const unavailable = () => new C02BusinessConflict('C02_ACTIVITY_UNAVAILABLE');

// Resolve only descriptive data during a guarded confirmation transaction.
// Callers must separately establish ordinary-work eligibility and permissions.
export function resolveC02Attribution(db, organisationId, { revision, activityId, packId, locationOrdinal, lineKind }) {
  if (!db.inTransaction) throw new Error('C02 attribution requires a guarded transaction');
  const { latest, activityHistory } = createWorkspaceRevisionHistory(db);
  const head = latest.get(organisationId);
  if (!head || head.revision !== revision || !Object.hasOwn(axes, lineKind)) throw unavailable();
  const configuration = JSON.parse(head.configuration_json);
  const activity = configuration.activities.find(item => item.key === activityId && item.pack_key === packId);
  if (!activity || !configuration.packs.some(pack => pack.key === packId)) throw unavailable();
  const history = activityHistory(organisationId, head);
  if (history.ambiguous.has(activityId) || history.ambiguousPacks.has(packId)) throw unavailable();

  const declaration = activity.operating_context?.declaration;
  const described = JSON.parse(head.metadata_json).composition?.models.find(entry => entry.activity_key === activityId)?.model;
  const declared = declaration?.model;
  if ((declaration && declaration.scope !== 'ordinary') || (declared && described && described !== declared)) {
    throw new C02BusinessConflict('C02_ACTIVITY_REVIEW_REQUIRED');
  }
  const model = declared ?? described;
  if (!models.has(model) || (model !== axes[lineKind] && model !== 'hybrid')) {
    throw new C02BusinessConflict('C02_ACTIVITY_REVIEW_REQUIRED');
  }
  const snapshot = { approved_revision: revision, activity_id: activityId, pack_id: packId, activity_model: model };
  if (locationOrdinal == null) return snapshot;
  if (!Number.isSafeInteger(locationOrdinal) || locationOrdinal < 0) throw unavailable();
  const location = declaration?.locations[locationOrdinal];
  if (!location || !activityContextEdits.safeParse([{ key: activityId, declaration: { ...declaration, locations: [location] } }]).success) {
    throw unavailable();
  }
  return {
    ...snapshot, location_ordinal: locationOrdinal, location_label: location.code,
    operating_country: location.country, operating_region: location.region, location_state: location.state,
  };
}
