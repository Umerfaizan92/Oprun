// CENTRAL-275 F03 test helper. OPRUN-funded provider calls need an approved rate, so a fixture that points platform keys at a
// free loopback mock records synthetic zero-cost rates in its own throwaway database. These are never commercial rates and
// never touch a real database: a path outside the OS temporary directory is refused.
import os from 'node:os';
import path from 'node:path';
import Database from 'better-sqlite3';

const OPERATIONS = ['text', 'image', 'video', 'voice', 'sms', 'email', 'whatsapp', 'call', 'unclassified', 'other'];
const PROVIDERS = ['127.0.0.1', 'localhost', 'telnyx', 'telnyx-verify', 'resend', 'gmail', 'whatsapp', 'generativelanguage.googleapis.com'];
export function seedSyntheticZeroRates(dbPath, { operations = OPERATIONS, providers = PROVIDERS } = {}) {
  const resolved = path.resolve(dbPath);
  if (!resolved.startsWith(path.resolve(os.tmpdir()) + path.sep) && !resolved.includes(path.sep + 'oprun-tmp' + path.sep)) throw new Error('Synthetic rates are only for throwaway test databases.');
  const db = new Database(resolved); db.pragma('busy_timeout = 5000');
  try {
    const at = new Date().toISOString(), ins = db.prepare(`INSERT OR REPLACE INTO ai_usage_rates(id,operation,provider,unit,microcents_per_unit,status,source,set_by,approved_by,approved_at,created_at,updated_at) VALUES (?,?,?,'call',0,'active','synthetic loopback fixture; test database only','fixture','fixture',?,?,?)`);
    for (const op of operations) for (const p of providers) ins.run(`synthetic-${op}-${p}`, op, p, at, at, at);
    // CENTRAL-307: OPRUN-funded voice also needs the Founder's commercial approval (CENTRAL-301 F02). A fixture that points platform keys at a
    // loopback mock records a synthetic approval in the same throwaway database; production never has one unless the Founder records it.
    if (operations.includes('voice')) db.prepare(`INSERT OR REPLACE INTO ai_usage_commercial_approvals(operation,approved_by,approved_at,note) VALUES ('voice','synthetic-test-fixture',?,'Synthetic approval in a throwaway test database')`).run(at);
  } finally { db.close(); }
}
