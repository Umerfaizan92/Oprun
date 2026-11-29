import { randomUUID } from 'node:crypto';
import { z } from 'zod';
import { C02BusinessConflict, executeC02Command } from './c02-commands.js';

const id = z.string().trim().min(1).max(128);
const details = {
  defect: z.string().trim().min(1).max(1000),
  requestedOutcome: z.string().trim().min(1).max(500),
  privateNotes: z.string().trim().max(4000),
};
const revision = { caseId: id, expectedRevision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER) };
const input = z.discriminatedUnion('action', [
  z.object({ action: z.literal('create'), orderId: id, lineId: id.nullable(), ...details, safetyConcern: z.boolean() }).strict(),
  z.object({ action: z.literal('review'), ...revision, ...details }).strict(),
  z.object({ action: z.literal('escalate'), ...revision }).strict(),
  z.object({ action: z.literal('resolve'), ...revision }).strict(),
]);

// Local, owner-only command service. No public intake, notification or money hooks.
export function executeC02Remedy(db, scope, request, authorizeOwner = () => true) {
  const parsed = input.safeParse(request);
  if (!parsed.success) return { status: 400, body: { code: 'C02_INVALID_REMEDY' } };
  const payload = parsed.data;
  const { organisationId: org, actorId: actor } = scope;
  let existing;
  return executeC02Command(db, { ...scope, kind: 'remedy', payload }, {
    authorize(context) {
      if (context.role !== 'owner' || !authorizeOwner(context)) return false;
      if (payload.action === 'create') {
        const order = db.prepare('SELECT 1 FROM c02_orders WHERE organisation_id=? AND id=?').get(org, payload.orderId);
        return Boolean(order && (payload.lineId === null ||
          db.prepare('SELECT 1 FROM c02_lines WHERE organisation_id=? AND id=? AND order_id=?').get(org, payload.lineId, payload.orderId)));
      }
      // Keep sensitive fields out of authorization, audit and replay queries.
      existing = db.prepare('SELECT id,state,revision,safety_concern FROM c02_remedy_cases WHERE organisation_id=? AND id=?').get(org, payload.caseId);
      return Boolean(existing);
    },
    apply() {
      const at = new Date().toISOString();
      let state;
      let caseId;
      let nextRevision;
      if (payload.action === 'create') {
        state = 'open';
        caseId = randomUUID();
        nextRevision = 1;
        db.prepare(`INSERT INTO c02_remedy_cases
          (organisation_id,id,order_id,line_id,reported_defect,requested_outcome,private_notes,state,safety_concern,created_by,created_at,updated_at,revision)
          VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`)
          .run(org, caseId, payload.orderId, payload.lineId, payload.defect, payload.requestedOutcome, payload.privateNotes,
            state, Number(payload.safetyConcern), actor, at, at, nextRevision);
      } else {
        caseId = existing.id;
        if (existing.revision !== payload.expectedRevision || existing.state === 'resolved') throw new C02BusinessConflict('C02_REMEDY_CHANGED');
        nextRevision = existing.revision + 1;
        if (payload.action === 'review') {
          // Reviewing notes does not lower a previously escalated safety case.
          state = existing.state === 'escalated' ? 'escalated' : 'reviewing';
          db.prepare(`UPDATE c02_remedy_cases SET reported_defect=?,requested_outcome=?,private_notes=?,state=?,revision=?,updated_at=?
            WHERE organisation_id=? AND id=?`).run(payload.defect, payload.requestedOutcome, payload.privateNotes, state, nextRevision, at, org, caseId);
        } else if (payload.action === 'escalate') {
          if (existing.state === 'escalated') throw new C02BusinessConflict('C02_REMEDY_CHANGED');
          state = 'escalated';
          db.prepare(`UPDATE c02_remedy_cases SET state='escalated',safety_concern=1,escalated_by=?,escalated_at=?,revision=?,updated_at=?
            WHERE organisation_id=? AND id=?`).run(actor, at, nextRevision, at, org, caseId);
        } else {
          if (existing.state === 'open') throw new C02BusinessConflict('C02_REMEDY_REVIEW_REQUIRED');
          state = 'resolved';
          db.prepare("UPDATE c02_remedy_cases SET state='resolved',revision=?,updated_at=? WHERE organisation_id=? AND id=?")
            .run(nextRevision, at, org, caseId);
        }
      }
      const body = { case_id: caseId, state, revision: nextRevision };
      return {
        status: payload.action === 'create' ? 201 : 200, body,
        audit: { entityType: 'c02_remedy_case', entityId: caseId, details: { action: payload.action, state, revision: nextRevision } },
      };
    },
  });
}
