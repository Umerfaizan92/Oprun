import { readFileSync } from 'node:fs';

const sql = readFileSync(new URL('./c03-schema-v1.sql', import.meta.url), 'utf8').trim();
const definitions = new Map(sql.split(/\n(?=CREATE )/).map(statement => {
  const definition = statement.trim().replace(/;$/, '');
  const [, name] = /^CREATE (?:TABLE|TRIGGER|(?:UNIQUE )?INDEX) (\w+)\b/.exec(definition);
  return [name, definition];
}));

export function requireC03Writer(db) {
  for (const pragma of ['foreign_keys', 'recursive_triggers']) {
    if (db.pragma(pragma, { simple:true }) !== 1) throw new Error('C03 requires SQLite ' + pragma);
  }
}

function verifyParents(db) {
  const requirements = {
    organisations: ['id'], workers: ['organisation_id','id'],
    audit_logs: ['organisation_id','id','action','entity_type','entity_id','user_id','user_role','module','event_hash','metadata_json'],
    workspace_configuration_revisions: ['organisation_id','revision','configuration_json'],
  };
  const keys = { organisations:['id'], workers:['id'], audit_logs:['id'], workspace_configuration_revisions:['organisation_id','revision'] };
  for (const [table, columns] of Object.entries(requirements)) {
    const info = db.pragma('table_info(' + table + ')');
    if (columns.some(name => !info.some(column => column.name === name)) ||
        info.filter(column => column.pk).sort((a,b)=>a.pk-b.pk).map(column=>column.name).join() !== keys[table].join()) {
      throw new Error('C03 incompatible parent schema: ' + table);
    }
  }
}

export function verifyC03Schema(db) {
  requireC03Writer(db);
  const rows = db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c03_*'").all();
  if (!rows.length) return undefined;
  verifyParents(db);
  if (rows.length !== definitions.size || rows.some(row => definitions.get(row.name) !== row.sql)) {
    throw new Error('C03 schema drift');
  }
  const marker = db.prepare('SELECT component,version,installed_at FROM c03_schema').all();
  if (marker.length !== 1 || marker[0].component !== 'c03' || marker[0].version !== 1 ||
      !Number.isFinite(Date.parse(marker[0].installed_at))) throw new Error('C03 incompatible marker');
  return 1;
}

// Explicit private installer. Application startup deliberately never invokes it.
export function installC03Schema(db, observe = () => {}) {
  requireC03Writer(db);
  if (db.inTransaction) throw new Error('C03 installation requires its own immediate transaction');
  return db.transaction(() => {
    if (!verifyC03Schema(db)) {
      verifyParents(db);
      observe('before-create');
      db.exec(sql);
      observe('created');
      db.prepare("INSERT INTO c03_schema VALUES ('c03',1,?)").run(new Date().toISOString());
      observe('before-verify');
    }
    verifyC03Schema(db);
    if (db.pragma('foreign_key_check').length || db.pragma('integrity_check',{simple:true}) !== 'ok') {
      throw new Error('C03 database integrity check failed');
    }
    return 1;
  }).immediate();
}

export function validateC03Startup(db) {
  if (!verifyC03Schema(db)) return;
  for (const name of ['c03_subjects','c03_evidence','c03_evidence_revisions','c03_commands']) {
    if (db.prepare('SELECT 1 FROM ' + name + ' LIMIT 1').get()) {
      throw new Error('C03 populated data requires approved writer cutover');
    }
  }
}

export function hasC03Subject(db, organisationId, workerId = null) {
  if (!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name='c03_subjects'").get()) return false;
  return Boolean(db.prepare('SELECT 1 FROM c03_subjects WHERE organisation_id=? AND (? IS NULL OR worker_id=?) LIMIT 1')
    .get(organisationId,workerId,workerId));
}
