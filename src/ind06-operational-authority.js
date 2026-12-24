import { createHash, randomUUID } from 'node:crypto';
import { z } from 'zod';
import { resolveC02Attribution } from './c02-attribution.js';
import { C02BusinessConflict } from './c02-commands.js';
import { resolveC02BillingAnchor } from './c02-billing-anchor.js';
import { readC02Stock } from './c02-stock.js';
import { hasStockSites } from './stock-sites.js';
import { validLegacyCommandKey } from './legacy-command-receipts.js';
import { FIELD_ROLES } from './staff-access.js';
import { createWorkspaceRevisionHistory } from './workspace-identity-history.js';

const maxLifetime = 30 * 86400000;
const identity = z.string().min(1).max(128);
export const operationalSiteSelection = z.object({
  revision: z.number().int().positive().max(Number.MAX_SAFE_INTEGER - 1),
  activityId: z.string().max(64), packId: z.string().max(64),
  locationOrdinal: z.number().int().min(0).max(7),
}).strict();
const scopeInput = z.discriminatedUnion('operation', [
  z.object({ operation: z.literal('booking.read'), site: operationalSiteSelection }).strict(),
  z.object({ operation: z.literal('stock_pool.read'), itemId: identity, siteId: identity }).strict(),
]);
const grantInput = z.object({ userId: identity, scope: scopeInput, expiresAt: z.iso.datetime({ offset: true }) }).strict();

export function resolveOperationalBookingSite(db, org, choice) {
  const attribution = resolveC02Attribution(db, org, { ...choice, lineKind: 'service' });
  const head = createWorkspaceRevisionHistory(db).latest.get(org);
  const { activities, packs } = JSON.parse(head.configuration_json);
  const matches = activities.filter(row => row.key === choice.activityId);
  if (matches.length !== 1 || packs.filter(row => row.key === choice.packId).length !== 1) {
    throw new C02BusinessConflict('C02_ACTIVITY_UNAVAILABLE');
  }
  const context = matches[0].operating_context;
  const site = context?.declaration?.locations[choice.locationOrdinal];
  if (context?.review !== 'owner_reviewed' || site?.state !== 'reported' || !['mobile', 'premises'].includes(site.mode)) {
    throw new C02BusinessConflict('C02_ACTIVITY_UNAVAILABLE');
  }
  return { ...attribution, mode: site.mode };
}

function installSchema(db) {
  db.exec(`
    CREATE TABLE IF NOT EXISTS ind06_authority_grants (
      id TEXT PRIMARY KEY, org TEXT NOT NULL, user_id TEXT NOT NULL, membership_created_at TEXT NOT NULL,
      role TEXT NOT NULL, issuer_membership TEXT NOT NULL, command_key TEXT NOT NULL, request_hash TEXT NOT NULL,
      operation TEXT NOT NULL CHECK(operation IN ('booking.read','stock_pool.read')),
      resource TEXT NOT NULL, issuer TEXT NOT NULL, issued_at INTEGER NOT NULL, expires_at INTEGER NOT NULL,
      CHECK(expires_at > issued_at AND expires_at-issued_at <= 2592000000),
      UNIQUE(org,issuer,command_key)
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS ind06_grant_no_command_replacement BEFORE INSERT ON ind06_authority_grants
      WHEN EXISTS(SELECT 1 FROM ind06_authority_grants WHERE org=NEW.org AND issuer=NEW.issuer AND command_key=NEW.command_key)
      BEGIN SELECT RAISE(ABORT,'Operational authority history is immutable'); END;
    CREATE INDEX IF NOT EXISTS ind06_grant_scope ON ind06_authority_grants(org,user_id,operation,resource);
    CREATE TABLE IF NOT EXISTS ind06_authority_revocations (
      grant_id TEXT PRIMARY KEY REFERENCES ind06_authority_grants(id), actor TEXT, recorded_at INTEGER NOT NULL,
      reason TEXT NOT NULL CHECK(reason IN ('owner','membership_changed','membership_removed'))
    ) STRICT;
    CREATE TRIGGER IF NOT EXISTS ind06_grant_user_suspended BEFORE UPDATE OF status ON users
    WHEN NEW.status='suspended' AND OLD.status IS NOT NEW.status
    BEGIN
      INSERT INTO ind06_authority_revocations
      SELECT id,NULL,CAST(unixepoch('subsec')*1000 AS INTEGER),'membership_changed'
      FROM ind06_authority_grants g WHERE user_id=OLD.id
        AND NOT EXISTS(SELECT 1 FROM ind06_authority_revocations r WHERE r.grant_id=g.id);
    END;
    CREATE TRIGGER IF NOT EXISTS ind06_grant_membership_remove BEFORE DELETE ON memberships
    BEGIN
      INSERT OR IGNORE INTO ind06_authority_revocations
      SELECT id,NULL,CAST(unixepoch('subsec')*1000 AS INTEGER),'membership_removed'
      FROM ind06_authority_grants g WHERE org=OLD.organisation_id AND user_id=OLD.user_id
        AND NOT EXISTS(SELECT 1 FROM ind06_authority_revocations r WHERE r.grant_id=g.id);
    END;
    CREATE TRIGGER IF NOT EXISTS ind06_grant_membership_change BEFORE UPDATE ON memberships
    WHEN NEW.role IS NOT OLD.role OR NEW.status IS NOT OLD.status OR NEW.created_at IS NOT OLD.created_at
      OR NEW.user_id IS NOT OLD.user_id OR NEW.organisation_id IS NOT OLD.organisation_id
    BEGIN
      INSERT OR IGNORE INTO ind06_authority_revocations
      SELECT id,NULL,CAST(unixepoch('subsec')*1000 AS INTEGER),'membership_changed'
      FROM ind06_authority_grants g WHERE org=OLD.organisation_id AND user_id=OLD.user_id
        AND NOT EXISTS(SELECT 1 FROM ind06_authority_revocations r WHERE r.grant_id=g.id);
    END;
  `);
  for (const table of ['ind06_authority_grants', 'ind06_authority_revocations']) {
    for (const operation of ['UPDATE','DELETE']) {
      db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_${operation} BEFORE ${operation} ON ${table}
        BEGIN SELECT RAISE(ABORT,'Operational authority history is immutable'); END;`);
    }
    const key = table === 'ind06_authority_grants' ? 'id' : 'grant_id';
    db.exec(`CREATE TRIGGER IF NOT EXISTS ${table}_no_replacement BEFORE INSERT ON ${table}
      WHEN EXISTS(SELECT 1 FROM ${table} WHERE ${key}=NEW.${key})
      BEGIN SELECT RAISE(ABORT,'Operational authority history is immutable'); END;`);
  }
}

export function createOperationalAuthority({ db, can, clock = Date.now }) {
  installSchema(db);
  const membership = db.prepare(`SELECT m.created_at,m.role FROM memberships m JOIN users u ON u.id=m.user_id
    WHERE m.organisation_id=? AND m.user_id=? AND m.status='active' AND u.status='active'`);
  const session = db.prepare('SELECT 1 FROM user_sessions WHERE id=? AND user_id=? AND expires_at>?');
  const assigned = db.prepare(`SELECT 1 FROM job_offers o JOIN workers w ON w.id=o.worker_id AND w.organisation_id=o.organisation_id
    WHERE o.organisation_id=? AND o.work_order_id=? AND o.status='accepted' AND w.user_id=? AND w.status='active'`);
  const insert = db.prepare('INSERT INTO ind06_authority_grants VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)');
  const receipt = db.prepare(`SELECT g.*,r.grant_id AS revoked FROM ind06_authority_grants g
    LEFT JOIN ind06_authority_revocations r ON r.grant_id=g.id WHERE g.org=? AND g.issuer=? AND g.command_key=?`);
  const revoke = db.prepare(`INSERT INTO ind06_authority_revocations
    SELECT g.id,?,?,'owner' FROM ind06_authority_grants g LEFT JOIN ind06_authority_revocations r ON r.grant_id=g.id
    WHERE g.org=? AND g.id=? AND r.grant_id IS NULL`);
  const grants = db.prepare(`SELECT g.id,g.org,g.user_id,g.role,g.operation,g.resource,g.issuer,g.issued_at,g.expires_at,
    r.recorded_at AS revoked_at,r.actor AS revoked_by,r.reason AS revocation_reason
    FROM ind06_authority_grants g LEFT JOIN ind06_authority_revocations r ON r.grant_id=g.id
    WHERE g.org=? ORDER BY g.issued_at DESC,g.id LIMIT 200`);
  const active = db.prepare(`SELECT 1 FROM ind06_authority_grants g
    WHERE g.org=? AND g.user_id=? AND g.role=? AND g.membership_created_at=? AND g.operation=? AND g.resource=?
      AND g.issued_at<=? AND g.expires_at>?
      AND NOT EXISTS(SELECT 1 FROM ind06_authority_revocations r WHERE r.grant_id=g.id)`);

  function principal(req, now) {
    const { organisation_id: org, user_id: user, role, session_id: sessionId } = req.saas;
    const member = membership.get(org, user);
    return member?.role === role && session.get(sessionId, user, new Date(now).toISOString()) ? { org, user, ...member } : null;
  }

  const eligible = (org, user, role, operation) =>
    (role === 'manager' || operation === 'booking.read' && FIELD_ROLES.includes(role)) &&
    can({ saas: { organisation_id: org, user_id: user, role } }, operation === 'booking.read' ? 'jobs' : 'stock', 'read');

  function resolveBooking(org, site) {
    try { return resolveOperationalBookingSite(db, org, site); }
    catch (error) { if (!(error instanceof C02BusinessConflict)) throw error; return null; }
  }

  function pool(org, itemId) {
    if (!hasStockSites(db)) return null;
    return db.prepare(`SELECT s.id,s.name,s.unit,p.site,p.bound_at,l.approved_at,l.label
      FROM ind03_pools p JOIN ind03_sites l ON l.org=p.org AND l.id=p.site
      JOIN stock_items s ON s.organisation_id=p.org AND s.id=p.item AND s.active=1
      JOIN c02_stock_profiles c ON c.organisation_id=p.org AND c.item_id=p.item AND c.unit=s.unit
      WHERE p.org=? AND p.item=?`).get(org, itemId);
  }

  const bookingKey = site => JSON.stringify([site.revision, site.activityId, site.packId, site.locationOrdinal]);
  const poolKey = p => JSON.stringify([p.id, p.site, p.approved_at, p.bound_at]);

  function exactBooking(org, row) {
    if (!row?.operating_site_json || !row.work_order_id || !row.job_exists) return null;
    let snapshot;
    try { snapshot = JSON.parse(row.operating_site_json); } catch { return null; }
    const parsed = operationalSiteSelection.safeParse({
      revision: snapshot?.approved_revision, activityId: snapshot?.activity_id,
      packId: snapshot?.pack_id, locationOrdinal: snapshot?.location_ordinal,
    });
    if (!parsed.success) return null;
    const site = resolveBooking(org, parsed.data);
    if (!site || Object.entries(site).some(([key,value]) => snapshot[key] !== value) ||
        resolveC02BillingAnchor(db, org, row.work_order_id)?.kind === 'product_fulfilment') return null;
    return { key: bookingKey(parsed.data), site };
  }

  function bookingProjection(who, row, now) {
    if (who.role !== 'manager' && !assigned.get(who.org, row.work_order_id, who.user)) return null;
    const exact = exactBooking(who.org, row);
    if (!exact || !active.get(who.org, who.user, who.role, who.created_at, 'booking.read', exact.key, now, now)) return null;
    return { id: row.id, kind: 'booking', title: row.title, status: row.status, start_at: row.start_at, created_at: row.created_at,
      operating_site: exact.site, work_order_id: row.work_order_id, scoped_read: true, can_reschedule: false };
  }

  const bookings = db.transaction((req, id) => {
    const now = clock();
    const who = principal(req, now);
    if (!who || !eligible(who.org, who.user, who.role, 'booking.read')) return null;
    const rows = db.prepare(`SELECT d.id,d.title,d.status,d.start_at,d.created_at,d.operating_site_json,d.work_order_id,w.id AS job_exists
      FROM tenant_documents d JOIN work_orders w ON w.id=d.work_order_id AND w.organisation_id=d.organisation_id
      WHERE d.organisation_id=? AND d.kind='booking' AND d.operating_site_json IS NOT NULL
        AND (? IS NULL OR d.id=?) ORDER BY d.created_at DESC,d.id`).all(who.org, id ?? null, id ?? null);
    const records = [];
    for (const row of rows) {
      const projection = bookingProjection(who, row, now);
      if (projection) records.push(projection);
      if (records.length === 200) break;
    }
    return id ? records[0] ?? null : records;
  });

  function install(app, requireUser) {
    const root = '/api/saas/operational-authority';
    const forbidden = res => res.status(403).json({ ok: false, error: 'Operational authority is unavailable.' });
    const missing = res => res.status(404).json({ ok: false, error: 'Operational resource not found.' });
    const create = db.transaction((req, input, key) => {
      const now = clock();
      const owner = principal(req, now);
      if (owner?.role !== 'owner') return null;
      const expiresAt = Date.parse(input.expiresAt);
      if (!Number.isSafeInteger(expiresAt) || expiresAt <= now || expiresAt - now > maxLifetime) return false;
      const target = membership.get(owner.org, input.userId);
      const { scope } = input;
      if (!target || !eligible(owner.org, input.userId, target.role, scope.operation)) return false;
      let resource;
      if (scope.operation === 'booking.read') {
        if (!resolveBooking(owner.org, scope.site)) return false;
        resource = bookingKey(scope.site);
        if (target.role !== 'manager') {
          const jobs = db.prepare(`SELECT d.operating_site_json,d.work_order_id,w.id AS job_exists
            FROM tenant_documents d JOIN work_orders w ON w.id=d.work_order_id AND w.organisation_id=d.organisation_id
            JOIN job_offers o ON o.organisation_id=w.organisation_id AND o.work_order_id=w.id AND o.status='accepted'
            JOIN workers a ON a.organisation_id=o.organisation_id AND a.id=o.worker_id AND a.status='active'
            WHERE d.organisation_id=? AND d.kind='booking' AND a.user_id=?`).all(owner.org,input.userId);
          if (!jobs.some(row => exactBooking(owner.org, row)?.key === resource)) return false;
        }
      } else {
        const p = pool(owner.org, scope.itemId);
        if (p?.site !== scope.siteId) return false;
        resource = poolKey(p);
      }
      const hash = createHash('sha256').update(JSON.stringify([input.userId,scope.operation,resource,expiresAt])).digest('hex');
      const prior = receipt.get(owner.org,owner.user,key);
      if (prior) {
        if (prior.revoked || prior.issuer_membership !== owner.created_at || prior.membership_created_at !== target.created_at ||
            prior.role !== target.role || prior.request_hash !== hash) return { conflict: true };
        return { id: prior.id, replay: true };
      }
      if (active.get(owner.org,input.userId,target.role,target.created_at,scope.operation,resource,now,now)) return false;
      const id = randomUUID();
      insert.run(id,owner.org,input.userId,target.created_at,target.role,owner.created_at,key,hash,
        scope.operation,resource,owner.user,now,expiresAt);
      return { id };
    });
    const revokeGrant = db.transaction(req => {
      const now = clock();
      const owner = principal(req, now);
      if (owner?.role !== 'owner') return null;
      return Boolean(revoke.run(owner.user, now, owner.org, req.params.id).changes);
    });
    const history = db.transaction(req => {
      const owner = principal(req, clock());
      return owner?.role === 'owner' ? grants.all(owner.org) : null;
    });
    app.get(root + '/grants', requireUser, (req,res) => {
      const rows = history(req);
      return rows ? res.json({ grants: rows }) : forbidden(res);
    });
    app.post(root + '/grants', requireUser, (req,res) => {
      const parsed = grantInput.safeParse(req.body);
      const key = req.get('Idempotency-Key');
      if (!parsed.success || !key || !validLegacyCommandKey(key)) {
        return res.status(400).json({ ok: false, error: 'Invalid operational grant or request key.' });
      }
      const result = create.immediate(req,parsed.data,key.toLowerCase());
      if (result === null) return forbidden(res);
      if (!result) return res.status(422).json({ ok: false, error: 'The exact resource, recipient or expiry is unavailable.' });
      if (result.conflict) return res.status(409).json({ ok: false, error: 'This grant request cannot be replayed.' });
      return res.status(result.replay ? 200 : 201).json({ id: result.id });
    });
    app.post(root + '/grants/:id/revoke', requireUser, (req,res) => {
      const result = revokeGrant.immediate(req);
      return result === null ? forbidden(res) : result ? res.json({ ok: true }) : missing(res);
    });
    app.get(root + '/bookings/:id', requireUser, (req,res) => {
      const record = bookings(req, req.params.id);
      return record ? res.json({ record }) : missing(res);
    });
    function poolProjection(who, itemId, now) {
      const p = pool(who.org, itemId);
      if (!p || !active.get(who.org, who.user, who.role, who.created_at, 'stock_pool.read', poolKey(p), now, now)) return null;
      try {
        const { available_atoms, reconciliation_required } = readC02Stock(db, who.org, p.id);
        return { id: p.id, site_id: p.site, site_label: p.label, name: p.name, unit: p.unit, available_atoms, reconciliation_required };
      } catch (error) { if (!(error instanceof C02BusinessConflict)) throw error; return null; }
    }
    const readPool = db.transaction(req => {
      const now = clock();
      const who = principal(req,now);
      if (!who || !eligible(who.org,who.user,who.role,'stock_pool.read')) return null;
      return poolProjection(who,req.params.id,now);
    });
    const readPools = db.transaction(req => {
      const now = clock();
      const who = principal(req,now);
      if (!who || !eligible(who.org,who.user,who.role,'stock_pool.read')) return null;
      const candidates = db.prepare(`SELECT DISTINCT json_extract(g.resource,'$[0]') item
        FROM ind06_authority_grants g
        WHERE g.org=? AND g.user_id=? AND g.role=? AND g.membership_created_at=? AND g.operation='stock_pool.read'
          AND g.issued_at<=? AND g.expires_at>?
          AND NOT EXISTS (SELECT 1 FROM ind06_authority_revocations r WHERE r.grant_id=g.id)
        ORDER BY item`).all(who.org,who.user,who.role,who.created_at,now,now);
      const items = [];
      for (const candidate of candidates) {
        const found = poolProjection(who,candidate.item,now);
        if (found) items.push(found);
        if (items.length === 200) break;
      }
      return items;
    });
    app.get(root + '/stock-pools',requireUser,(req,res) => {
      res.set('Cache-Control','no-store');
      const items = readPools(req);
      return items ? res.json({ items }) : forbidden(res);
    });
    app.get(root + '/stock-pools/:id', requireUser, (req,res) => {
      res.set('Cache-Control','no-store');
      const item = readPool(req);
      return item ? res.json({ item }) : missing(res);
    });
  }
  const withCurrentOwner = db.transaction((req, read) => read(principal(req,clock())?.role === 'owner'));
  const bookingList = (req, readOwner) => withCurrentOwner(req, owner => owner ? readOwner() : bookings(req) ?? []);
  const calendar = db.transaction((req, load, maskHidden = false) => {
    const now = clock();
    const who = principal(req,now);
    const events = load();
    if (who?.role === 'owner') return events;
    const allowed = who && eligible(who.org,who.user,who.role,'booking.read');
    const visible = [];
    for (const event of events) {
      if (event.type !== 'booking') { visible.push(event); continue; }
      let booking;
      if (allowed) {
        const rows = db.prepare(`SELECT d.id,d.title,d.status,d.start_at,d.created_at,d.operating_site_json,
          d.work_order_id,w.id AS job_exists FROM tenant_documents d
          JOIN work_orders w ON w.id=d.work_order_id AND w.organisation_id=d.organisation_id
          WHERE w.organisation_id=? AND w.id=? AND d.kind='booking' LIMIT 2`).all(who.org,event.id);
        if (rows.length === 1) booking = bookingProjection(who,rows[0],now);
      }
      if (booking) visible.push({
        id: event.id, type: 'booking', title: booking.title, start: event.start, end: event.end, status: event.status,
      });
      else if (maskHidden) visible.push({ type: 'busy', title: 'an existing booking' });
    }
    return visible;
  });
  return { bookings, bookingList, calendar, withCurrentOwner, install };
}
