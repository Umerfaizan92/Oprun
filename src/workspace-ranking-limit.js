import { createHash } from 'node:crypto';

export const WORKSPACE_RANKING_TIMEOUT_MS = 8_000;
const HOUR = 3_600_000;
const TENANT_LIMIT = 20;
const USER_LIMIT = 12;

export function createWorkspaceRankingLimit(db) {
  // The lease and counters are shared by every server using this database.
  db.exec(`CREATE TABLE IF NOT EXISTS workspace_ranking_limits (
    scope_key TEXT PRIMARY KEY, attempts INTEGER NOT NULL, resets_at INTEGER NOT NULL, lease_until INTEGER NOT NULL
  )`);
  const get = db.prepare('SELECT * FROM workspace_ranking_limits WHERE scope_key=?');
  const prune = db.prepare('DELETE FROM workspace_ranking_limits WHERE resets_at<=? AND lease_until<=?');
  const put = db.prepare(`INSERT INTO workspace_ranking_limits VALUES (?,?,?,?) ON CONFLICT(scope_key)
    DO UPDATE SET attempts=excluded.attempts, resets_at=excluded.resets_at, lease_until=excluded.lease_until`);
  const unlock = db.prepare('UPDATE workspace_ranking_limits SET lease_until=0 WHERE scope_key=? AND lease_until=?');
  const scope = (domain, id) => createHash('sha256').update(domain + ':' + id).digest('hex');
  const acquire = db.transaction((org, user) => {
    const now = Date.now();
    prune.run(now, now);
    const key = scope('tenant', org);
    const userKey = scope('user', user);
    const limits = [[key, TENANT_LIMIT], [userKey, USER_LIMIT]].map(([key, cap]) => {
      const row = get.get(key);
      return { key, cap, attempts: row?.resets_at > now ? row.attempts : 0,
        resets: row?.resets_at > now ? row.resets_at : now + HOUR, lease: row?.lease_until ?? 0 };
    });
    if (limits[0].lease > now) return { retry: Math.ceil((limits[0].lease - now) / 1000), code: 'ranking_busy' };
    const exhausted = limits.filter(limit => limit.attempts >= limit.cap);
    if (exhausted.length) return { retry: Math.ceil((Math.max(...exhausted.map(limit => limit.resets)) - now) / 1000), code: 'ranking_limit' };
    const lease = now + WORKSPACE_RANKING_TIMEOUT_MS + 2_000;
    for (const limit of limits) put.run(limit.key, limit.attempts + 1, limit.resets, limit.key === key ? lease : 0);
    return { release: () => unlock.run(key, lease) };
  });
  return (org, user) => acquire.immediate(org, user);
}
