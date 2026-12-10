// CENTRAL-298: per-recipient ceiling on OPRUN-sent codes, in addition to the per-IP limiters, so one address or number cannot
// drive provider spend. Email: 5 per 24 hours. SMS and voice codes share one phone budget: 3 per 24 hours. Recipients are
// stored only as a hash. An attempt counts when it is made (a failed provider call may still have cost money).
import crypto from 'node:crypto';
export const RECIPIENT_LIMITS = { email: 5, phone: 3 };
const WINDOW_MS = 24 * 3600 * 1000;
export function createRecipientSendCap({ db, now = () => Date.now() }) {
  db.exec(`CREATE TABLE IF NOT EXISTS recipient_send_log(id INTEGER PRIMARY KEY AUTOINCREMENT, recipient_hash TEXT NOT NULL, kind TEXT NOT NULL, sent_at INTEGER NOT NULL);
    CREATE INDEX IF NOT EXISTS idx_recipient_send ON recipient_send_log(recipient_hash, kind, sent_at);`);
  const norm = (kind, r) => kind === 'email' ? String(r || '').trim().toLowerCase() : String(r || '').replace(/[^\d]/g, '').replace(/^0/, '61');
  const hash = (kind, r) => crypto.createHash('sha256').update(kind + '\n' + norm(kind, r)).digest('hex');
  // channel: 'email' | 'sms' | 'voice'. Throws a 429 error when the recipient is over its limit; otherwise records the attempt.
  function take(channel, recipient) {
    const kind = channel === 'email' ? 'email' : 'phone', h = hash(kind, recipient);
    if (!norm(kind, recipient)) return;
    const t = now();
    db.transaction(() => {
      db.prepare('DELETE FROM recipient_send_log WHERE sent_at<?').run(t - WINDOW_MS);
      const n = db.prepare('SELECT COUNT(*) n FROM recipient_send_log WHERE recipient_hash=? AND kind=? AND sent_at>=?').get(h, kind, t - WINDOW_MS).n;
      if (n >= RECIPIENT_LIMITS[kind]) throw Object.assign(new Error(`Too many verification codes have been sent to this ${kind === 'email' ? 'email address' : 'phone number'} in the last 24 hours. Please try again tomorrow or use a different method.`), { code: 'recipient_send_cap', status: 429 });
      db.prepare('INSERT INTO recipient_send_log(recipient_hash,kind,sent_at) VALUES (?,?,?)').run(h, kind, t);
    }).immediate();
  }
  return { take };
}
