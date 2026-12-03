// Synthetic recovery boundary. No application bootstrap or provider client imports this module.
import { createHash, verify } from 'node:crypto';
import { z } from 'zod';

const identifier = z.string().regex(/^fixture-[a-z0-9-]{1,80}$/);
const evidenceSchema = z.object({
  event: identifier, caseId: identifier, provider: z.enum(['stripe', 'square']),
  account: identifier, credential: identifier, tenant: identifier, invoice: identifier,
  checkout: identifier.nullable(), payment: identifier.nullable(),
  amount: z.number().int().positive(), currency: z.literal('AUD'),
  outcome: z.enum(['non_execution', 'execution', 'unresolved']),
  provenance: identifier, observedAt: z.number().int().nonnegative()
}).strict();
const commandSchema = z.object({
  key: z.uuidv4(), revision: z.number().int().nonnegative(),
  action: z.enum(['investigate', 'approve']), rationale: z.string().trim().min(1).max(500)
}).strict();
const fresh = (observedAt, now) => observedAt <= now && now - observedAt <= 15 * 60_000;
const digest = (value) => createHash('sha256').update(value).digest('hex');

export function createSyntheticRecovery(db, { authority, trust, clock }) {
  if (db.prepare("SELECT 1 FROM sqlite_schema WHERE name='platform_invoices'").get()) {
    throw new Error('Use a dedicated synthetic database');
  }
  db.exec(`
    CREATE TABLE IF NOT EXISTS fixture_accounts(provider TEXT, account TEXT, credential TEXT, active INTEGER,
      PRIMARY KEY(provider, account));
    CREATE TABLE IF NOT EXISTS fixture_invoices(id TEXT PRIMARY KEY, tenant TEXT, amount INTEGER,
      currency TEXT, status TEXT, payment_ref TEXT);
    CREATE TABLE IF NOT EXISTS fixture_cases(id TEXT PRIMARY KEY, provider TEXT, account TEXT, credential TEXT,
      tenant TEXT, invoice TEXT, checkout TEXT, started INTEGER, kind TEXT CHECK(kind IN ('hold','historical')),
      state TEXT CHECK(state IN ('held','historical','released','reconciliation')), revision INTEGER DEFAULT 0,
      conflict INTEGER DEFAULT 0);
    CREATE UNIQUE INDEX IF NOT EXISTS fixture_active_hold ON fixture_cases(invoice) WHERE state IN ('held','reconciliation');
    CREATE TABLE IF NOT EXISTS fixture_evidence(event TEXT PRIMARY KEY, case_id TEXT NOT NULL,
      payload TEXT NOT NULL, signing_key TEXT NOT NULL, signature BLOB NOT NULL, hash TEXT NOT NULL, received INTEGER NOT NULL);
    CREATE TABLE IF NOT EXISTS fixture_decisions(case_id TEXT, key TEXT, actor TEXT, revision INTEGER,
      action TEXT, rationale TEXT, state TEXT, evidence TEXT, invoice_hash TEXT, at INTEGER,
      PRIMARY KEY(case_id,key), UNIQUE(case_id,revision));
  `);
  for (const [table, match] of [
    ['fixture_evidence', 'event=NEW.event'],
    ['fixture_decisions', 'case_id=NEW.case_id AND (key=NEW.key OR revision=NEW.revision)']
  ]) {
    for (const action of ['UPDATE', 'DELETE', 'INSERT']) {
      const condition = action === 'INSERT' ? `WHEN EXISTS (SELECT 1 FROM ${table} WHERE ${match})` : '';
      db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_${action} BEFORE ${action} ON ${table} ${condition}
        BEGIN SELECT RAISE(ABORT,'Recovery history is immutable'); END`);
    }
  }
  const caseById = db.prepare('SELECT * FROM fixture_cases WHERE id=?');
  const accountFor = db.prepare('SELECT * FROM fixture_accounts WHERE provider=? AND account=?');
  const invoiceFor = db.prepare('SELECT * FROM fixture_invoices WHERE id=? AND tenant=?');
  const evidenceFor = db.prepare('SELECT * FROM fixture_evidence WHERE case_id=? ORDER BY rowid LIMIT 2');
  const eligible = (row, evidence, now) => {
    const account = accountFor.get(row.provider,evidence.account);
    const invoice = invoiceFor.get(row.invoice,row.tenant);
    return fresh(evidence.observedAt,now) && evidence.observedAt >= row.started &&
      account?.active === 1 && account.credential === evidence.credential &&
      invoice?.amount === evidence.amount && invoice.currency === evidence.currency;
  };
  function trustedSigner(e, key) {
    const signer = trust(key);
    return signer?.active === true && signer.provider === e.provider && signer.account === e.account &&
      signer.credential === e.credential ? signer : null;
  }
  const admit = db.transaction((payload, signature, key) => {
    if (typeof payload !== 'string' || payload.length > 4096 ||
        !Buffer.isBuffer(signature) || signature.length !== 64) return false;
    let parsed;
    try { parsed = evidenceSchema.safeParse(JSON.parse(payload)); } catch { return false; }
    if (!parsed.success || JSON.stringify(parsed.data) !== payload) return false;
    const e = parsed.data, row = caseById.get(e.caseId), now = clock();
    const signer = trustedSigner(e,key);
    if (!row || !['held','historical','reconciliation','released'].includes(row.state) || !signer ||
        !verify(null,Buffer.from(payload),signer.publicKey,signature) ||
        row.provider !== e.provider ||
        ((row.kind === 'hold' || row.account !== null) && row.account !== e.account) ||
        ((row.kind === 'hold' || row.credential !== null) && row.credential !== e.credential) ||
        (row.kind === 'historical' && !row.checkout) ||
        row.tenant !== e.tenant || row.invoice !== e.invoice || (row.checkout && row.checkout !== e.checkout) ||
        !eligible(row,e,now) ||
        (e.outcome === 'execution' && (!e.checkout || !e.payment)) ||
        (e.outcome === 'non_execution' && e.payment)) return false;
    const hash = digest(payload);
    const prior = db.prepare('SELECT hash,signing_key FROM fixture_evidence WHERE event=?').get(e.event);
    if (prior?.hash === hash && prior.signing_key === key) return true;
    if (!prior) db.prepare('INSERT INTO fixture_evidence VALUES (?,?,?,?,?,?,?)').run(e.event,e.caseId,payload,key,signature,hash,now);
    if (prior || evidenceFor.all(e.caseId).length > 1) {
      db.prepare("UPDATE fixture_cases SET conflict=1, state=CASE WHEN state='released' THEN 'reconciliation' ELSE state END WHERE id=?").run(e.caseId);
      return false;
    }
    return true;
  });

  const decide = db.transaction((id, session, command) => {
    const parsed = commandSchema.safeParse(command), actor = authority(session);
    if (!parsed.success) return { status: 400 };
    const c = parsed.data, key = c.key.toLowerCase();
    if (actor?.human !== true || !identifier.safeParse(actor.id).success || !Array.isArray(actor.roles) || !actor.roles.includes(c.action)) return { status: 403 };
    const row = caseById.get(id);
    if (!row) return { status: 404 };
    const prior = db.prepare('SELECT * FROM fixture_decisions WHERE case_id=? AND key=?').get(id,key);
    if (prior) return prior.actor === actor.id && prior.revision === c.revision + 1 && prior.action === c.action &&
      prior.rationale === c.rationale ? { status: 200, state: prior.state, revision: prior.revision } : { status: 409 };
    if (row.revision !== c.revision || !['held','historical'].includes(row.state) || row.conflict) return { status: 409 };
    const [receipt] = evidenceFor.all(id);
    if (!receipt) return { status: 409 };
    const e = JSON.parse(receipt.payload), now = clock();
    const invoice = invoiceFor.get(row.invoice,row.tenant);
    const signer = trustedSigner(e,receipt.signing_key);
    if (!eligible(row,e,now) || !signer ||
        !verify(null,Buffer.from(receipt.payload),signer.publicKey,receipt.signature) || e.outcome === 'unresolved') return { status: 409 };
    const invoiceHash = digest(JSON.stringify(invoice));
    const investigation = db.prepare("SELECT * FROM fixture_decisions WHERE case_id=? AND action='investigate'").get(id);
    let state = row.state;
    if (c.action === 'investigate' && investigation) return { status: 409 };
    if (c.action === 'approve') {
      if (!investigation || investigation.actor === actor.id || investigation.evidence !== receipt.hash || investigation.invoice_hash !== invoiceHash) return { status: 409 };
      if (e.outcome === 'execution') state = 'reconciliation';
      else if (row.kind === 'hold' && ['sent','approved'].includes(invoice.status) && !invoice.payment_ref) state = 'released';
      else return { status: 409 };
    }
    const revision = row.revision + 1;
    db.prepare('INSERT INTO fixture_decisions VALUES (?,?,?,?,?,?,?,?,?,?)')
      .run(id,key,actor.id,revision,c.action,c.rationale,state,receipt.hash,invoiceHash,now);
    db.prepare('UPDATE fixture_cases SET revision=?,state=? WHERE id=?').run(revision,state,id);
    return { status: 200, state, revision };
  });
  return {
    admit: (payload, signature, key) => admit.immediate(payload,signature,key),
    decide: (id, session, command) => decide.immediate(id,session,command)
  };
}
