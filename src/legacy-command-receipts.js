import { createHash } from 'node:crypto';

export const validLegacyCommandKey = (key) => key === undefined ||
  /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(key);

export function createLegacyCommandRunner(db) {
  db.exec(`CREATE TABLE IF NOT EXISTS legacy_command_receipts (
    organisation_id TEXT NOT NULL REFERENCES organisations(id) ON DELETE CASCADE,
    actor_id TEXT NOT NULL, operation TEXT NOT NULL, command_key TEXT NOT NULL,
    request_hash TEXT NOT NULL, result_json TEXT NOT NULL,
    PRIMARY KEY (organisation_id, actor_id, operation, command_key)
  )`);
  const lookup = db.prepare('SELECT request_hash,result_json FROM legacy_command_receipts WHERE organisation_id=? AND actor_id=? AND operation=? AND command_key=?');
  const insert = db.prepare('INSERT INTO legacy_command_receipts VALUES (?,?,?,?,?,?)');
  const run = db.transaction((scope, hash, apply, authorize) => {
    if (authorize !== undefined &&
        (typeof authorize !== 'function' || authorize() !== true)) {
      return {
        ok: false,
        status: 403,
        error: 'Current authority does not permit this command.'
      };
    }
    const result = scope && lookup.get(...scope);
    if (result) {
      if (result.request_hash !== hash) return { ok: false, status: 409, error: 'This command key was used with different inputs.' };
      return JSON.parse(result.result_json);
    }
    const next = apply();
    if (scope && next.ok) insert.run(...scope, hash, JSON.stringify(next));
    return next;
  });
  return ({ org, actor, operation, key, inputs, authorize }, apply) => run.immediate(
    key ? [org, actor, operation, key.toLowerCase()] : null,
    key ? createHash('sha256').update(JSON.stringify(inputs)).digest('hex') : null,
    apply,
    authorize
  );
}
