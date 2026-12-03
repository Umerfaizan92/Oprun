import { randomUUID } from 'node:crypto';
import { z } from 'zod';

export function createPlatformPaymentReview(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS platform_payment_review_cases (
      id TEXT PRIMARY KEY, attempt_id TEXT NOT NULL, invoice_id TEXT NOT NULL,
      organisation_id TEXT NOT NULL, invoice_number TEXT NOT NULL, original_payment_ref TEXT NOT NULL,
      provider TEXT NOT NULL, external_id TEXT NOT NULL, payment_id TEXT NOT NULL,
      expected_cents INTEGER NOT NULL, received_cents INTEGER NOT NULL, currency TEXT NOT NULL,
      reason TEXT NOT NULL, created_at TEXT NOT NULL,
      UNIQUE(provider,payment_id), UNIQUE(attempt_id)
    );
    CREATE TABLE IF NOT EXISTS platform_payment_review_events (
      case_id TEXT NOT NULL REFERENCES platform_payment_review_cases(id), revision INTEGER NOT NULL,
      actor_id TEXT NOT NULL, command_key TEXT NOT NULL, decision TEXT NOT NULL,
      note TEXT NOT NULL, created_at TEXT NOT NULL,
      PRIMARY KEY(case_id,revision), UNIQUE(case_id,actor_id,command_key)
    );
  `);
  for (const table of ['platform_payment_review_cases', 'platform_payment_review_events']) {
    for (const operation of ['UPDATE', 'DELETE']) {
      db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${operation} BEFORE ${operation} ON ${table}
        BEGIN SELECT RAISE(ABORT,'Payment review history is immutable'); END`);
    }
  }

  db.exec(`
    CREATE TRIGGER IF NOT EXISTS platform_payment_review_case_no_replace
    BEFORE INSERT ON platform_payment_review_cases
    WHEN EXISTS (SELECT 1 FROM platform_payment_review_cases WHERE id=NEW.id OR attempt_id=NEW.attempt_id OR (provider=NEW.provider AND payment_id=NEW.payment_id))
    BEGIN SELECT RAISE(ABORT,'Payment review history is immutable'); END;
    CREATE TRIGGER IF NOT EXISTS platform_payment_review_event_no_replace
    BEFORE INSERT ON platform_payment_review_events
    WHEN EXISTS (SELECT 1 FROM platform_payment_review_events WHERE case_id=NEW.case_id AND (revision=NEW.revision OR (actor_id=NEW.actor_id AND command_key=NEW.command_key)))
    BEGIN SELECT RAISE(ABORT,'Payment review history is immutable'); END;
  `);
  const find = db.prepare('SELECT * FROM platform_payment_review_cases WHERE id=?');
  const history = db.prepare('SELECT revision,actor_id,decision,note,created_at FROM platform_payment_review_events WHERE case_id=? ORDER BY revision');
  const latest = db.prepare('SELECT revision,actor_id,decision FROM platform_payment_review_events WHERE case_id=? ORDER BY revision DESC LIMIT 1');
  const insertCase = db.prepare(`INSERT INTO platform_payment_review_cases VALUES (?,?,?,?,?,?,?,?,?,?,?,?,'additional_payment_amount_mismatch',?)
`);
  const duplicate = db.prepare('SELECT 1 FROM platform_payment_review_cases WHERE attempt_id=? OR (provider=? AND payment_id=?)');
  const record = db.transaction(({ invoice, attempt, provider, paymentId, received, reference }) => {
    const current = db.prepare('SELECT * FROM platform_invoices WHERE id=? AND organisation_id=?').get(invoice.id, invoice.organisation_id);
    if (current?.status !== 'paid' || !current.payment_ref || current.payment_ref === reference ||
        current.total_cents !== invoice.total_cents || received === current.total_cents) return;
    const boundAttempt = db.prepare('SELECT status FROM platform_pay_attempts WHERE id=? AND invoice_id=? AND provider=? AND external_id=?')
      .get(attempt.id, invoice.id, provider, attempt.external_id);
    if (!['created', 'failed'].includes(boundAttempt?.status) || duplicate.get(attempt.id, provider, paymentId)) return;
    insertCase.run(randomUUID(), attempt.id, current.id, current.organisation_id, current.number,
      current.payment_ref, provider, attempt.external_id, paymentId, current.total_cents, received, 'AUD', new Date().toISOString());
    db.prepare("UPDATE platform_pay_attempts SET status='review',error='Additional payment amount differs from settled invoice' WHERE id=? AND status NOT IN ('paid','review')").run(attempt.id);
  });

  const decisionSchema = z.object({
    revision: z.number().int().nonnegative(),
    key: z.uuidv4(),
    decision: z.enum(['acknowledged', 'investigating', 'uncertain', 'resolved_no_action']),
    note: z.string().trim().min(1).max(500)
  }).strict();
  const transitions = {
    pending: ['acknowledged'],
    acknowledged: ['investigating'],
    investigating: ['uncertain', 'resolved_no_action'],
    uncertain: ['investigating'],
    resolved_no_action: []
  };
  const apply = db.transaction((id, actor, input) => {
    if (!find.get(id)) return { status: 404, error: 'Review not found.' };
    const key = input.key.toLowerCase();
    const prior = db.prepare('SELECT revision,decision,note FROM platform_payment_review_events WHERE case_id=? AND actor_id=? AND command_key=?').get(id, actor, key);
    if (prior) {
      if (prior.revision !== input.revision + 1 || prior.decision !== input.decision || prior.note !== input.note)
        return { status: 409, error: 'This command key was used with different inputs.' };
      return { status: 200, revision: prior.revision, decision: prior.decision };
    }
    const previous = latest.get(id);
    const revision = (previous?.revision || 0) + 1;
    if (input.revision !== revision - 1 || !transitions[previous?.decision || 'pending'].includes(input.decision))
      return { status: 409, error: 'Review changed or the decision is unavailable. Reload the review.' };
    db.prepare('INSERT INTO platform_payment_review_events VALUES (?,?,?,?,?,?,?)')
      .run(id, revision, actor, key, input.decision, input.note, new Date().toISOString());
    return { status: 200, revision, decision: input.decision };
  });

  function install(app, platform) {
    const url = '/api/operator/platform/payment-reviews';
    const guard = (action) => [platform.identity, platform.permit('billing', action)];
    app.get(url, ...guard('read'), (req, res) => {
      const cases = db.prepare(`SELECT c.* FROM platform_payment_review_cases c
        ORDER BY COALESCE((SELECT decision FROM platform_payment_review_events WHERE case_id=c.id ORDER BY revision DESC LIMIT 1),'pending')='resolved_no_action', c.created_at DESC, c.id LIMIT 50`).all();
      res.set('Cache-Control', 'no-store').json({ ok: true, cases: cases.map((item) => {
        const event = latest.get(item.id);
        return { ...item, revision: event?.revision || 0, state: event?.decision || 'pending', reviewer: event?.actor_id || null, next_decisions: transitions[event?.decision || 'pending'] };
      }), can_edit: platform.can(req, 'billing', 'edit') });
    });
    app.get(url + '/:id', ...guard('read'), (req, res) => {
      const item = find.get(req.params.id);
      return item ? res.set('Cache-Control', 'no-store').json({ ok: true, review: item, history: history.all(item.id) })
        : res.status(404).json({ ok: false, error: 'Review not found.' });
    });
    app.post(url + '/:id/decisions', ...guard('edit'), (req, res) => {
      const input = decisionSchema.safeParse(req.body);
      if (!input.success) return res.status(400).json({ ok: false, error: 'Check the review decision.' });
      const { status, ...result } = apply.immediate(req.params.id, req.platform.id, input.data);
      return res.set('Cache-Control', 'no-store').status(status).json({ ok: status === 200, ...result });
    });
  }
  return { record: (evidence) => record.immediate(evidence), install };
}
