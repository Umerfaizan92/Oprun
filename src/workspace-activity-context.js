import { z } from 'zod';
import { hasCredential } from './onboarding-interview.js';

export const activityKey = z.string().regex(/^[a-z][a-z0-9_-]{0,63}$/);
const locationCode = z.string().trim().regex(/^[\p{L}\p{M}\p{N}][\p{L}\p{M}\p{N} ._-]{0,47}$/u).refine(value => !hasCredential(value));
const location = z.object({
  code: locationCode,
  mode: z.enum(['premises', 'mobile', 'online', 'unknown']),
  state: z.enum(['reported', 'unknown', 'conflicting']),
  country: z.string().trim().toUpperCase().regex(/^[A-Z]{2}$/).nullable(),
  region: z.string().trim().toUpperCase().regex(/^[A-Z0-9]{1,8}$/).nullable(),
}).strict().refine(site => site.state === 'reported' ? Boolean(site.country) : !site.country && !site.region);

const declaredContext = z.object({
  role: z.enum(['primary', 'secondary', 'unknown']),
  model: z.enum(['services', 'products', 'hybrid', 'unknown', 'conflicting']),
  payer: z.enum(['customer', 'insurer', 'public_funding', 'mixed', 'unknown', 'conflicting']),
  scope: z.enum(['ordinary', 'research', 'evidence', 'regulated', 'provider', 'unsupported']),
  locations: z.array(location).max(8),
}).strict().refine(({ locations }) => new Set(locations.map(site => site.code.normalize('NFKC').toLowerCase())).size === locations.length);

const requirements = {
  ordinary: 'ordinary_configuration',
  research: 'research_required',
  evidence: 'evidence_required',
  regulated: 'regulatory_verification_required',
  provider: 'provider_approval_required',
  unsupported: 'unsupported_capability',
};

export const activityContext = z.object({
  version: z.literal(1),
  declaration: declaredContext,
  readiness: z.enum(Object.values(requirements)),
  review: z.enum(['owner_reviewed', 'review_required']),
  authorisation: z.literal('unverified'),
}).strict();

function privateLocationLabel(value) {
  const normalized = value.normalize('NFKC');
  // Detect obvious contact numbers and numbered street addresses while allowing short branch numbers.
  return hasCredential(normalized) ||
    /(?:^|[^\p{L}\p{N}])(?:\p{Nd}[ ._-]*){7}/u.test(normalized) ||
    /\p{Nd}{1,6}[\p{L}]?\s+.*\b(?:street|st|road|rd|avenue|ave|lane|ln|drive|dr|boulevard|blvd|court|ct|terrace|tce|crescent|cres|highway|hwy|way|place|pl)\b/iu.test(normalized) ||
    /\b(?:p[ .]*o[ .]*box|post office box)\s+\p{Nd}/iu.test(normalized) ||
    /(?:شارع|طريق|سڑک|گلی|मार्ग|सड़क)\s*\p{Nd}|\p{Nd}\s*(?:شارع|طريق|سڑک|گلی|मार्ग|सड़क)/u.test(normalized);
}

const incomingDeclaration = declaredContext.superRefine((declaration, ctx) => {
  declaration.locations.forEach(({ code }, index) => {
    if (privateLocationLabel(code)) ctx.addIssue({ code: 'custom', path: ['locations', index, 'code'] });
  });
});

export const activityContextEdits = z.array(z.object({
  key: activityKey,
  declaration: incomingDeclaration,
}).strict()).max(48);

export function applyActivityContext(configuration, edits, jurisdiction) {
  const activities = new Map(configuration.activities.map(item => [item.key, item]));
  const seen = new Set();
  for (const { key, declaration } of edits) {
    if (!activities.has(key) || seen.has(key)) return false;
    seen.add(key);
    const unresolved = !declaration.locations.length || declaration.locations.some(site => site.state !== 'reported' || site.mode === 'unknown' ||
      jurisdiction(site.country, site.region).metadata_status !== 'reference_available' ||
      (site.region && jurisdiction(site.country, site.region).subdivision_status !== 'reference_available')) ||
      ['unknown', 'conflicting'].includes(declaration.model) || declaration.role === 'unknown';
    activities.get(key).operating_context = {
      version: 1, declaration,
      readiness: declaration.scope === 'ordinary' && unresolved ? requirements.research : requirements[declaration.scope],
      review: unresolved || declaration.scope !== 'ordinary' ? 'review_required' : 'owner_reviewed',
      authorisation: 'unverified',
    };
  }
  return [...activities.values()].filter(item => item.operating_context?.declaration.role === 'primary').length <= 1;
}
