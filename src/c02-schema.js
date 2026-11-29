import { readFileSync } from 'node:fs';

const schemaSql = readFileSync(new URL('./c02-schema.sql', import.meta.url), 'utf8').trim();
const definitions = new Map(schemaSql.split(/\n(?=CREATE )/).map(statement => {
  const [, declaration, name] = /^CREATE (TABLE|TRIGGER|(?:UNIQUE )?INDEX) (c02_\w+)\b/.exec(statement);
  return [name, { type: declaration.endsWith('INDEX') ? 'index' : declaration.toLowerCase(), sql: statement.trim().replace(/;$/, '') }];
}));
const prerequisites = {
  organisations: ['id'],
  tenant_documents: ['organisation_id', 'id', 'revision', 'work_order_id'],
  tenant_customers: ['organisation_id', 'id'],
  work_orders: ['organisation_id', 'id', 'customer_id'],
  stock_items: ['organisation_id', 'id', 'unit'],
  stock_moves: ['organisation_id', 'id', 'item_id', 'qty'],
  fin_lines: ['organisation_id', 'id', 'document_id'],
  workspace_configuration_revisions: ['organisation_id', 'revision'],
};

function requireConnection(db) {
  for (const pragma of ['foreign_keys', 'recursive_triggers']) {
    if (db.pragma(pragma, { simple: true }) !== 1) throw new Error('C02 requires SQLite ' + pragma + ' to be enabled');
  }
}

export function verifyC02Schema(db) {
  const actual = db.prepare("SELECT name,type,sql FROM sqlite_schema WHERE name GLOB 'c02_*'").all();
  if (actual.length === 0) return;
  const existing = new Map(actual.map(({ name, ...definition }) => [name, definition]));
  for (const [name, expected] of definitions) {
    const found = existing.get(name);
    if (found?.type !== expected.type || found.sql !== expected.sql) throw new Error('C02 schema drift: ' + name);
    existing.delete(name);
  }
  if (existing.size) throw new Error('Unexpected C02 schema object');
  const marker = db.prepare('SELECT component,version FROM c02_schema').all();
  if (marker.length !== 1 || marker[0].component !== 'c02' || marker[0].version !== 1) {
    throw new Error('C02 schema version marker missing or incompatible');
  }
  requireConnection(db);
  for (const [name, { type }] of definitions) {
    if (type === 'table' && db.pragma('foreign_key_check(' + name + ')').length) {
      throw new Error('C02 foreign-key integrity failure: ' + name);
    }
  }
  return 1;
}

// Explicit installer for a quiesced, disposable database. A server startup does
// not implicitly opt a database into C02 or migrate it.
export function installC02Schema(db) {
  requireConnection(db);
  if (db.inTransaction) throw new Error('C02 installation requires its own immediate transaction');
  return db.transaction(() => {
    if (verifyC02Schema(db)) return 1;
    for (const [table, required] of Object.entries(prerequisites)) {
      const fields = new Set(db.pragma('table_info(' + table + ')').map(field => field.name));
      if (required.some(field => !fields.has(field))) throw new Error('C02 prerequisite schema missing: ' + table);
    }
    db.exec(schemaSql);
    db.prepare("INSERT INTO c02_schema(component,version,installed_at) VALUES ('c02',1,?)").run(new Date().toISOString());
    return verifyC02Schema(db);
  }).immediate();
}

export function validateC02Startup(db) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE name GLOB 'c02_*' LIMIT 1").get()) return;
  db.pragma('recursive_triggers = ON');
  verifyC02Schema(db);
  // Legacy stock and Finance writers are still live in Stage A.
  for (const [name, { type }] of definitions) {
    if (type === 'table' && name !== 'c02_schema' && db.prepare('SELECT 1 FROM ' + name + ' LIMIT 1').get()) {
      throw new Error('C02 operational data requires completed writer cutover');
    }
  }
}
