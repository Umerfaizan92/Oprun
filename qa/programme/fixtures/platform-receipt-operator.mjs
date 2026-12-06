import { createPlatformReceiptOperator } from '../../../src/platform-receipt-operator.js';

export const start = Date.parse('2026-12-06T04:00:00.000Z');
export const hour = 3_600_000;
export const organisationId = 'tenant-a';

export function authorityFixture() {
  const people = new Map();
  const sessions = new Map();
  const issue = (id, overrides = {}) => {
    const person = {
      id, kind: 'platform-individual', shared: false, active: true, expiresAt: start + 48 * hour,
      version: 'authority-v1', billingRead: true, billingEdit: true, organisations: [organisationId],
      receiptPermissions: ['investigate','propose','approve'], ...overrides,
    };
    people.set(id, person);
    sessions.set('session-' + id, { id, kind: person.kind, shared: person.shared, expiresAt: person.expiresAt });
    return person;
  };
  issue('investigator', { billingEdit: false, receiptPermissions: ['investigate'] });
  issue('proposer');
  issue('approver');
  issue('other');
  issue('foreign', { organisations: ['tenant-b'] });
  const evidence = new Map();
  let binding = { verified: true, matchesPinned: true, version: 'binding-v1' };
  return {
    issue, evidence, people, sessions,
    changeBinding(next) { binding = next; },
    create(db, queue, clock, overrides = {}) {
      return createPlatformReceiptOperator({
        db, queue, clock, authenticate: token => sessions.get(token), resolveAuthority: id => people.get(id),
        inspectBinding: ({ sealedInputs }) => sealedInputs ? binding : null,
        verifyEvidence({ evidenceId, caseDigest, scope }) {
          const record = evidence.get(evidenceId);
          if (!record || record.intentId !== scope.intentId || record.organisationId !== scope.organisationId) return null;
          return { id: evidenceId, caseDigest, verified: true, conflicting: false, version: 'proof-v1', ...record };
        },
        ...overrides,
      });
    },
  };
}
