// CENTRAL-273: one place that says whether a workspace is a synthetic test workspace. No imports, so the usage meter,
// the job queue, finance and the test-mode controls can all depend on it without cycles.
// Classification is fail-closed: if it cannot be read, tenant work and provider calls are refused rather than assumed real.
export const TEST_DOMAIN = 'oprun-test.invalid';
export const PLATFORM_OWNERS = new Set(['platform', 'superpro']);

export class WorkspaceClassificationError extends Error {
  constructor(message, detail = {}) { super(message); this.code = 'workspace_classification'; this.status = 503; this.detail = detail; }
}

const ensured = new WeakSet();
export function ensureTestModeTable(db) {
  if (ensured.has(db)) return;
  db.exec(`CREATE TABLE IF NOT EXISTS organisation_test_mode(organisation_id TEXT PRIMARY KEY,created_by TEXT NOT NULL,purpose TEXT,created_at TEXT NOT NULL)`);
  for (const col of ['revoked_at TEXT', 'cleanup_state TEXT', 'cleanup_note TEXT', 'cleaned_at TEXT']) {
    try { db.exec(`ALTER TABLE organisation_test_mode ADD COLUMN ${col}`); } catch { /* already present */ }
  }
  ensured.add(db);
}

// 'platform' for OPRUN's own work (no workspace), 'test' or 'real' for a workspace. Throws when unreadable.
export function classifyWorkspace(db, org) {
  if (org === null || org === undefined || org === '' || PLATFORM_OWNERS.has(String(org))) return 'platform';
  try {
    ensureTestModeTable(db);
    // A retained synthetic classification wins (the workspace row may already be gone after cleanup). Otherwise the
    // workspace must exist: an unknown identifier is refused, never assumed to be a real workspace.
    if (db.prepare('SELECT 1 FROM organisation_test_mode WHERE organisation_id=?').get(String(org))) return 'test';
    if (db.prepare('SELECT 1 FROM organisations WHERE id=?').get(String(org))) return 'real';
  } catch (e) {
    throw new WorkspaceClassificationError('Workspace classification could not be read, so this work was not run.', { organisation_id: String(org), cause: String(e?.message || e).slice(0, 120) });
  }
  throw new WorkspaceClassificationError('This workspace is not known, so the work was not run.', { organisation_id: String(org), cause: 'unknown_workspace' });
}

// SQL that excludes synthetic workspaces from genuine reporting, counts and sweeps.
export const NOT_TEST_SQL = (col = 'organisation_id') => `${col} NOT IN (SELECT organisation_id FROM organisation_test_mode)`;
