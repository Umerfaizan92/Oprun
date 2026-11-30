import { readFileSync } from 'node:fs';

// Version 2 fixture is kept byte-for-byte. Version 3 is its composition with
// the separately approved work-order rebuild and new C02 objects.
const v2Sql = readFileSync(new URL('./c02-schema.sql', import.meta.url), 'utf8').trim();
const v3Sql = readFileSync(new URL('./c02-work-orders-v3.sql', import.meta.url), 'utf8').trim();
function definitionsFor(sql) {
  return new Map(sql.split(/\n(?=CREATE )/).map(sql => {
    const definition = sql.trim().replace(/;$/, '');
    const [, declaration, name] = /^CREATE (TABLE|TRIGGER|(?:UNIQUE )?INDEX) (\w+)\b/.exec(definition);
    return [name, { type: declaration.endsWith('INDEX') ? 'index' : declaration.toLowerCase(), sql: definition }];
  }));
}
const v2 = definitionsFor(v2Sql), overlay = definitionsFor(v3Sql);
const v3 = new Map([...v2, ...[...overlay].filter(([name]) => name.startsWith('c02_'))]);
const corrections = definitionsFor(readFileSync(new URL('./c02-work-orders-v4.sql', import.meta.url), 'utf8').trim());
const v4 = new Map([...v3, ...corrections]);
const remedyV5 = definitionsFor(readFileSync(new URL('./c02-remedy-v5.sql', import.meta.url), 'utf8').trim());
const v5 = new Map([...v4, ...remedyV5]);
const commercialV6 = definitionsFor(readFileSync(new URL('./c02-commercial-v6.sql', import.meta.url), 'utf8').trim());
const v6 = new Map([...v5, ...commercialV6]);
const withdrawalV7 = definitionsFor(readFileSync(new URL('./c02-invoice-withdrawal-v7.sql', import.meta.url), 'utf8').trim());
const v7 = new Map([...v6, ...withdrawalV7]);
export const C02_SCHEMA_VERSION = 7;
const workIndexes = ['idx_work_orders_org', 'idx_work_orders_organisation_id_customer_id', 'idx_work_orders_organisation_id_status'];
const legacyColumns = 'id organisation_id booking_id title address start_at estimated_hours required_workers required_level required_skills status created_at updated_at customer_id invoice_issued_at due_at late_fee_cents late_fee_applied_at price_cents paid_cents paid_at completed_at materials_cents labour_hours labour_rate_cents gst_applies award_reference award_classification employment_basis site_state licence_required whs_induction_required min_engagement_hours created_by_user_id'.split(' ');
const copyColumns = legacyColumns.join(',');
const legacyWorkOrderSql = readFileSync(new URL('./c02-work-orders-v2.sql', import.meta.url), 'utf8').trim();
const dependents = ['organisation_finance_entries', 'job_offers', 'job_photos', 'job_media_reasons', 'job_payments', 'c02_orders', 'c02_fulfilments'];
const prerequisites = {
  organisations: ['id'], tenant_documents: ['organisation_id', 'id', 'revision', 'work_order_id'],
  tenant_customers: ['organisation_id', 'id'], work_orders: ['organisation_id', 'id', 'customer_id'],
  stock_items: ['organisation_id', 'id', 'unit'], stock_moves: ['organisation_id', 'id', 'qty'],
  fin_lines: ['organisation_id', 'id', 'document_id'], workspace_configuration_revisions: ['organisation_id', 'revision'],
};
const object = (db, name) => db.prepare('SELECT type,sql FROM sqlite_schema WHERE name=?').get(name);

function requireConnection(db) {
  for (const pragma of ['foreign_keys', 'recursive_triggers']) {
    if (db.pragma(pragma, { simple: true }) !== 1) throw new Error('C02 requires SQLite ' + pragma + ' to be enabled');
  }
}

function verifyDefinitions(db, definitions, version) {
  const actual = db.prepare("SELECT name,type,sql FROM sqlite_schema WHERE name GLOB 'c02_*'").all();
  const existing = new Map(actual.map(({ name, ...definition }) => [name, definition]));
  for (const [name, expected] of definitions) {
    const found = existing.get(name);
    if (found?.type !== expected.type || found.sql !== expected.sql) throw new Error('C02 schema drift: ' + name);
    existing.delete(name);
  }
  if (existing.size) throw new Error('Unexpected C02 schema object');
  const marker = db.prepare('SELECT component,version,installed_at FROM c02_schema').all();
  if (marker.length !== 1 || marker[0].component !== 'c02' || marker[0].version !== version) {
    throw new Error('C02 schema version marker missing or incompatible');
  }
  return marker[0];
}

function verifyAnchors(db) {
  if (db.prepare(`SELECT 1 FROM c02_orders o LEFT JOIN work_orders j
    ON j.organisation_id=o.organisation_id AND j.id=o.billing_job_id
    WHERE o.billing_job_id IS NOT NULL AND (j.id IS NULL OR j.customer_id IS NOT o.customer_id
      OR (o.billing_anchor_kind='product_fulfilment' AND j.product_order_id IS NOT o.id)
      OR (o.billing_anchor_kind='service' AND j.product_order_id IS NOT NULL)) LIMIT 1`).get()) {
    throw new Error('C02 reciprocal billing association is invalid');
  }
}

function verifyWorkRelated(db, additions) {
  const related = db.prepare(`SELECT name FROM sqlite_schema WHERE sql IS NOT NULL AND
    ((type='index' AND tbl_name='work_orders') OR (type IN ('trigger','view') AND lower(sql) LIKE '%work_orders%')) ORDER BY name`).pluck().all();
  if (related.join(',') !== ['c02_anchor_validate_assignment','c02_job_tenant_key',...workIndexes,...additions].sort().join(',')) {
    throw new Error('C02 unexpected work-order dependency');
  }
}

function verifyCurrent(db, version) {
  const definitions = version === 3 ? v3 : version === 4 ? v4 : version === 5 ? v5 : version === 6 ? v6 : v7;
  const related = ['c02_product_work_order_identity', 'c02_product_work_order_binding'];
  if (version >= 4) related.push('c02_bound_work_order_delete');
  const marker = verifyDefinitions(db, definitions, version);
  verifyWorkRelated(db, related);
  const table = overlay.get('work_orders_new').sql.replace('CREATE TABLE work_orders_new', 'CREATE TABLE "work_orders"');
  if (object(db, 'work_orders')?.sql !== table) throw new Error('C02 schema drift: work_orders');
  for (const name of workIndexes) {
    if (object(db, name)?.sql !== overlay.get(name).sql) throw new Error('C02 schema drift: ' + name);
  }
  for (const [name, { type }] of definitions) {
    if (type === 'table' && db.pragma('foreign_key_check(' + name + ')').length) throw new Error('C02 foreign-key integrity failure: ' + name);
  }
  if (db.pragma('foreign_key_check(work_orders)').length) throw new Error('C02 foreign-key integrity failure: work_orders');
  verifyAnchors(db);
  if (version >= 4) verifyComposition(db);
  if (version >= 5) verifyRemedyHistory(db);
  if (version >= 5 && db.prepare(`SELECT 1 FROM c02_invoice_links l
    LEFT JOIN tenant_documents d ON d.organisation_id=l.organisation_id AND d.id=l.invoice_id
    JOIN c02_orders o ON o.organisation_id=l.organisation_id AND o.id=l.order_id
    WHERE d.kind IS NOT 'invoice' OR d.customer_id IS NOT o.customer_id OR d.work_order_id IS NOT o.billing_job_id
      OR d.revision IS NOT l.invoice_revision
      OR (l.state='cancelled' AND (d.status IS NOT 'cancelled' OR d.issued_at IS NOT NULL))
      OR (l.state='linked' AND d.status='cancelled') LIMIT 1`).get()) {
    throw new Error('C02 invoice associations require explicit review');
  }

  return marker;
}

function verifyComposition(db) {
  if (db.prepare(`SELECT 1 FROM c02_orders o WHERE o.billing_job_id IS NOT NULL AND (
    NOT EXISTS (SELECT 1 FROM c02_lines l WHERE l.organisation_id=o.organisation_id AND l.order_id=o.id
      AND l.kind=CASE WHEN o.billing_anchor_kind='service' THEN 'service' ELSE 'product' END)
    OR EXISTS (SELECT 1 FROM c02_lines l WHERE l.organisation_id=o.organisation_id AND l.order_id=o.id
      AND (l.frozen_at IS NULL OR (o.billing_anchor_kind='product_fulfilment' AND l.kind<>'product')))
    OR EXISTS (SELECT 1 FROM work_orders j WHERE j.organisation_id=o.organisation_id AND j.id=o.billing_job_id
      AND ((o.billing_anchor_kind='service' AND j.start_at IS NULL) OR (o.billing_anchor_kind='product_fulfilment'
        AND (j.start_at IS NOT NULL OR j.completed_at IS NOT NULL OR j.booking_id IS NOT NULL OR j.required_workers<>0))))
    ) LIMIT 1`).get()) throw new Error('C02 billing line composition or scheduling requires explicit review');
}

function upgradeVersion3(db, observe) {
  const marker = verifyCurrent(db, 3);
  verifyComposition(db);
  checkDatabase(db);
  for (const name of corrections.keys()) if (v3.has(name)) {
    db.exec(`DROP ${v3.get(name).type.toUpperCase()} ${name}`);
  }
  observe('v4-removed');
  for (const { sql } of corrections.values()) db.exec(sql);
  db.prepare("INSERT INTO c02_schema VALUES ('c02',4,?)").run(marker.installed_at);
  observe('v4-installed');
  verifyCurrent(db, 4);
  checkDatabase(db);
  observe('v4-verified');
  return 4;
}

function verifyRemedyHistory(db) {
  if (db.prepare(`SELECT 1 FROM c02_remedy_cases c
    WHERE NOT EXISTS (
      SELECT 1 FROM c02_remedy_revisions r
      WHERE r.organisation_id=c.organisation_id AND r.case_id=c.id
        AND r.revision=(SELECT MAX(h.revision) FROM c02_remedy_revisions h
          WHERE h.organisation_id=c.organisation_id AND h.case_id=c.id)
        AND r.revision<=c.revision AND r.reported_defect=c.reported_defect
        AND r.requested_outcome=c.requested_outcome AND r.private_notes=c.private_notes
    ) LIMIT 1`).get()) throw new Error('C02 remedy history requires explicit review');
}

function upgradeVersion4(db, observe) {
  const marker = verifyCurrent(db, 4);
  checkDatabase(db);
  if (db.prepare(`SELECT 1 FROM c02_remedy_cases
    WHERE trim(organisation_id)='' OR trim(id)='' OR revision NOT BETWEEN 1 AND 9007199254740991
      OR length(reported_defect) NOT BETWEEN 1 AND 1000
      OR length(requested_outcome) NOT BETWEEN 1 AND 500 OR length(private_notes)>4000 LIMIT 1`).get()) {
    throw new Error('C02 remedy cases require explicit migration review');
  }
  db.exec('DROP TABLE c02_schema');
  for (const { sql } of remedyV5.values()) db.exec(sql);
  observe('v5-created');
  db.prepare(`INSERT INTO c02_remedy_revisions
    SELECT organisation_id,id,revision,'system:c02-v5-migration',?,reported_defect,requested_outcome,private_notes
    FROM c02_remedy_cases`).run(new Date().toISOString());
  observe('v5-snapshots');
  db.prepare("INSERT INTO c02_schema VALUES ('c02',5,?)").run(marker.installed_at);
  verifyCurrent(db, 5);
  checkDatabase(db);
  observe('v5-verified');
  return 5;
}

function upgradeVersion5(db, observe) {
  const marker = verifyCurrent(db, 5);
  checkDatabase(db);
  const receiptTriggers=db.prepare("SELECT sql FROM sqlite_schema WHERE type='trigger' AND tbl_name='c02_commands' ORDER BY name").pluck().all();
  db.exec('CREATE TEMP TABLE c02_saved_receipts AS SELECT * FROM c02_commands; DROP TABLE c02_commands; DROP TABLE c02_schema');
  observe('v6-rebuild');
  for (const { sql } of commercialV6.values()) db.exec(sql);
  db.exec('INSERT INTO c02_commands SELECT * FROM c02_saved_receipts; DROP TABLE c02_saved_receipts');
  for (const sql of receiptTriggers) db.exec(sql);
  db.exec('INSERT INTO c02_remedy_text_obligations SELECT organisation_id,case_id,revision FROM c02_remedy_revisions');
  observe('v6-copied');
  db.prepare("INSERT INTO c02_schema VALUES ('c02',6,?)").run(marker.installed_at);
  verifyCurrent(db, 6);
  checkDatabase(db);
  observe('v6-verified');
  return 6;
}

function upgradeVersion6(db, observe) {
  const marker = verifyCurrent(db, 6);
  checkDatabase(db);
  observe('v7-before-replacement');
  db.exec('DROP TRIGGER c02_invoice_link_update; DROP TABLE c02_schema');
  for (const { sql } of withdrawalV7.values()) db.exec(sql);
  observe('v7-replaced');
  db.prepare("INSERT INTO c02_schema VALUES ('c02',7,?)").run(marker.installed_at);
  observe('v7-before-verification');
  verifyCurrent(db, 7);
  checkDatabase(db);
  return 7;
}

export function verifyC02Schema(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name GLOB 'c02_*' LIMIT 1").get()) return;
  requireConnection(db);
  verifyCurrent(db, C02_SCHEMA_VERSION);
  return C02_SCHEMA_VERSION;
}

function verifyLegacyWorkOrders(db) {
  const fields = db.pragma('table_xinfo(work_orders)');
  if (fields.map(row => row.name).join(',') !== copyColumns || object(db, 'work_orders')?.sql !== legacyWorkOrderSql) {
    throw new Error('C02 schema drift: legacy work_orders');
  }
  for (const name of workIndexes) {
    if (object(db, name)?.sql !== overlay.get(name).sql) throw new Error('C02 schema drift: ' + name);
  }
  verifyWorkRelated(db, []);
  if (db.prepare(`SELECT 1 FROM work_orders WHERE id IS NULL
    UNION ALL SELECT 1 FROM c02_orders o JOIN work_orders j ON j.organisation_id=o.organisation_id AND j.id=o.billing_job_id
      WHERE o.billing_anchor_kind='product_fulfilment' OR j.customer_id IS NOT o.customer_id LIMIT 1`).get()) {
    throw new Error('C02 legacy work-order association requires explicit review');
  }
}

function checkDatabase(db) {
  if (db.pragma('foreign_key_check').length) throw new Error('C02 database has foreign-key violations');
  if (db.pragma('integrity_check', { simple: true }) !== 'ok') throw new Error('C02 database integrity check failed');
}

// Explicit installer for a private, quiesced connection. Never invoked by
// application startup. The optional stage observer permits failure injection.
export function installC02Schema(db, observe = () => {}) {
  requireConnection(db);
  if (db.inTransaction) throw new Error('C02 installation requires its own immediate transaction');
  db.pragma('foreign_keys = OFF');
  try {
    return db.transaction(() => {
      const marker = object(db, 'c02_schema') && db.prepare('SELECT version FROM c02_schema').get()?.version;
      if (marker === C02_SCHEMA_VERSION) {
        verifyCurrent(db, C02_SCHEMA_VERSION);
        return C02_SCHEMA_VERSION;
      }
      if (marker === 6) return upgradeVersion6(db, observe);
      if (marker === 3 || marker === 4 || marker === 5) {
        if (marker === 3) upgradeVersion3(db, observe);
        if (marker <= 4) upgradeVersion4(db, observe);
        upgradeVersion5(db, observe);
        return upgradeVersion6(db, observe);
      }
      const existing = db.prepare("SELECT 1 FROM sqlite_schema WHERE name GLOB 'c02_*' LIMIT 1").get();
      if (!existing) {
        for (const [table, required] of Object.entries(prerequisites)) {
          const fields = new Set(db.pragma('table_info(' + table + ')').map(field => field.name));
          if (required.some(field => !fields.has(field))) throw new Error('C02 prerequisite schema missing: ' + table);
        }
        db.exec(v2Sql);
        db.prepare("INSERT INTO c02_schema VALUES ('c02',2,?)").run(new Date().toISOString());
      }
      const { installed_at: installedAt } = verifyDefinitions(db, v2, 2);
      checkDatabase(db);
      verifyLegacyWorkOrders(db);
      const referencers = db.prepare(`SELECT name FROM sqlite_schema s WHERE type='table'
        AND EXISTS(SELECT 1 FROM pragma_foreign_key_list(s.name) f WHERE f.[table]='work_orders') ORDER BY name`).pluck().all();
      if (referencers.join(',') !== [...dependents].sort().join(',')) throw new Error('C02 unexpected work-order foreign keys');
      const identities = dependents.map(name => {
        const fields = db.pragma('table_info(' + name + ')').filter(field => field.pk);
        if (!fields.length) throw new Error('C02 dependent identity is missing: ' + name);
        const keys = fields.map(field => '"' + field.name.replaceAll('"', '""') + '"').join(',');
        return db.prepare(`SELECT ${keys} FROM ${name} ORDER BY ${keys}`);
      });
      const readIds = () => identities.map(statement => statement.all());
      const before = JSON.stringify(readIds());
      db.exec(`CREATE TEMP TABLE c02_original_work_orders AS SELECT ${copyColumns} FROM work_orders;
        DROP TRIGGER c02_anchor_validate_assignment;`);
      db.exec(overlay.get('c02_order_anchor_reference').sql);
      db.exec(overlay.get('work_orders_new').sql);
      db.exec(`INSERT INTO work_orders_new (${copyColumns}) SELECT ${copyColumns} FROM work_orders`);
      observe('copied');
      db.exec('DROP TABLE work_orders; ALTER TABLE work_orders_new RENAME TO work_orders');
      observe('replaced');
      for (const name of [...workIndexes, 'c02_job_tenant_key', 'c02_product_work_order_identity', 'c02_product_work_order_binding']) db.exec(overlay.get(name).sql);
      db.exec(v2.get('c02_anchor_validate_assignment').sql);
      db.exec('DROP TABLE c02_schema');
      db.exec(overlay.get('c02_schema').sql);
      db.prepare("INSERT INTO c02_schema VALUES ('c02',3,?)").run(installedAt);
      observe('objects');
      const compare = (first, second) => db.prepare(`SELECT ${copyColumns} FROM ${first} EXCEPT SELECT ${copyColumns} FROM ${second}`).get();
      if (compare('work_orders','c02_original_work_orders') || compare('c02_original_work_orders','work_orders') ||
          before !== JSON.stringify(readIds())) throw new Error('C02 work-order rebuild changed legacy records');
      db.exec('DROP TABLE c02_original_work_orders');
      checkDatabase(db);
      observe('verified');
      upgradeVersion3(db, observe);
      upgradeVersion4(db, observe);
      upgradeVersion5(db, observe);
      return upgradeVersion6(db, observe);
    }).immediate();
  } finally {
    db.pragma('foreign_keys = ON');
    db.pragma('recursive_triggers = ON');
  }
}

export function validateC02Startup(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name GLOB 'c02_*' LIMIT 1").get()) return;
  db.pragma('recursive_triggers = ON');
  verifyC02Schema(db);
  for (const [name, { type }] of v7) {
    if (type === 'table' && name !== 'c02_schema' && db.prepare('SELECT 1 FROM ' + name + ' LIMIT 1').get()) {
      throw new Error('C02 operational data requires completed writer cutover');
    }
  }
}
