import { createHash } from 'node:crypto';
import { appendAuditLog } from './db.js';

const commandKinds = new Set([
  'confirm', 'hold', 'release', 'fulfil_product', 'fulfil_service',
  'cancel', 'stock_move', 'stock_count', 'reconcile_stock', 'draft_invoice', 'remedy', 'link_correction', 'abandon_draft', 'reconcile_invoice',
]);
const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i;
const genericConflict = { status: 409, body: { code: 'COMMAND_KEY_CONFLICT' } };
const unavailable = { status: 503, body: { code: 'C02_RETRY' } };

function canonical(value) {
  if (Array.isArray(value)) return value.map(canonical);
  if (value !== null && typeof value === 'object' && Object.getPrototypeOf(value) === Object.prototype) {
    return Object.fromEntries(Object.keys(value).sort().map(key => [key, canonical(value[key])]));
  }
  if (value === null || typeof value === 'string' || typeof value === 'boolean' || Number.isSafeInteger(value)) return value;
  throw new TypeError('C02 command payload must contain canonical JSON values');
}

export class C02BusinessConflict extends Error {
  constructor(code, reason = null) {
    if (!/^C02_[A-Z0-9_]+$/.test(code)) throw new TypeError('Invalid C02 business refusal code');
    super(code);
    this.code = code;
    this.reason = reason;
  }
}

// Internal boundary for a strictly parsed command. Its adapter must validate
// target visibility and current grants in authorize, before any receipt read.
// Both adapter callbacks are synchronous and must not dispatch external work.
export function executeC02Command(db, { organisationId, actorId, kind, key, payload }, { authorize, apply }) {
  if (!commandKinds.has(kind) || typeof key !== 'string' || !uuid.test(key)) {
    return { status: 400, body: { code: 'C02_INVALID_COMMAND' } };
  }
  if (!db.pragma('foreign_keys', { simple: true }) || !db.pragma('recursive_triggers', { simple: true })) {
    throw new Error('C02 command writers require foreign keys and recursive triggers');
  }
  if (db.inTransaction) throw new Error('C02 commands require their own immediate transaction');
  const fingerprint = createHash('sha256').update(JSON.stringify([1, kind, canonical(payload)])).digest('hex');
  const commandKey = key.toLowerCase();
  const execute = db.transaction(() => {
    const membership = db.prepare("SELECT role FROM memberships WHERE organisation_id=? AND user_id=? AND status='active'")
      .get(organisationId, actorId);
    if (!membership) return { status: 403, body: { code: 'C02_ACCESS_DENIED' } };
    const context = { organisationId, actorId, role: membership.role, commandKey };
    if (authorize(context) !== true) return { status: 404, body: { code: 'C02_TARGET_UNAVAILABLE' } };

    const prior = db.prepare('SELECT actor_id,fingerprint,result_status,result_json FROM c02_commands WHERE organisation_id=? AND kind=? AND command_key=?')
      .get(organisationId, kind, commandKey);
    if (prior) {
      if (prior.actor_id !== actorId || prior.fingerprint !== fingerprint) return genericConflict;
      const body = JSON.parse(prior.result_json);
      if (['hold', 'release', 'fulfil_product', 'cancel'].includes(kind) &&
          typeof body.revision === 'string' && /^[1-9][0-9]*$/.test(body.revision) &&
          Number.isSafeInteger(Number(body.revision))) body.revision = Number(body.revision);
      return { status: prior.result_status, body };
    }

    let result;
    // A business refusal may occur after local work. Roll its savepoint back
    // before writing the deterministic 409 receipt in the outer transaction.
    db.exec('SAVEPOINT c02_effect');
    try {
      const effect = apply(context);
      if (!Number.isInteger(effect?.status) || effect.status < 200 || effect.status > 299 || !effect.audit) {
        throw new TypeError('C02 command must provide a successful result and audit details');
      }
      result = { status: effect.status, body: canonical(effect.body) };
      appendAuditLog(db, {
        organisation_id: organisationId, user_id: actorId, user_role: membership.role,
        action: 'c02.' + kind, entity_type: effect.audit.entityType, entity_id: effect.audit.entityId,
        metadata: { command_key: commandKey, ...effect.audit.details },
      });
      db.exec('RELEASE c02_effect');
    } catch (error) {
      if (!(error instanceof C02BusinessConflict)) throw error;
      db.exec('ROLLBACK TO c02_effect; RELEASE c02_effect');
      result = { status: 409, body: { code: error.code, ...(error.reason && { reason:error.reason }) } };
    }
    db.prepare('INSERT INTO c02_commands VALUES (?,?,?,?,?,?,?,?)')
      .run(organisationId, kind, commandKey, actorId, fingerprint, result.status, JSON.stringify(result.body), new Date().toISOString());
    return result;
  });
  try {
    return execute.immediate();
  } catch (error) {
    if (error.code === 'SQLITE_BUSY' || error.code?.startsWith('SQLITE_BUSY_')) return unavailable;
    throw error;
  }
}
