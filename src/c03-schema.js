import { readFileSync } from 'node:fs';
import { verifyWorkspaceConfigurationSchema } from './workspace-configuration-schema.js';

const sql = readFileSync(new URL('./c03-schema-v1.sql', import.meta.url), 'utf8').trim();
const parse = sql => new Map(sql.split(/\n(?=CREATE )/).map(statement => {
  const definition = statement.trim().replace(/;$/, '');
  const [, name] = /^CREATE (?:TABLE|TRIGGER|VIEW|(?:UNIQUE )?INDEX) (\w+)\b/.exec(definition);
  return [name, definition];
}));

const definitions = parse(sql);
const reviewSql = readFileSync(new URL('./c03-schema-v2.sql', import.meta.url), 'utf8').trim();
const markerV2 = definitions.get('c03_schema').replace('version=1', 'version=2');
const definitionsV2 = new Map([...definitions, ...parse(reviewSql), ['c03_schema', markerV2]]);

const authoritySql = readFileSync(new URL('./c03-schema-v3.sql', import.meta.url), 'utf8').trim();
const markerV3 = markerV2.replace('version=2', 'version=3');
const definitionsV3 = new Map([...definitionsV2, ...parse(authoritySql), ['c03_schema', markerV3]]);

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

function verifyReviewParents(db) {
  verifyWorkspaceConfigurationSchema(db);
  const required = {
    users:{columns:['id','status'],key:['id']},
    memberships:{columns:['organisation_id','user_id','role','status'],key:['organisation_id','user_id']},
    workers:{columns:['user_id','status'],key:['id']},
  };
  for (const [table, {columns,key}] of Object.entries(required)) {
    const info = db.pragma('table_info(' + table + ')');
    const actual = info.filter(column => column.pk).sort((a,b)=>a.pk-b.pk).map(column=>column.name);
    if (actual.join() !== key.join() || columns.some(name => !info.some(column => column.name === name))) {
      throw new Error('C03 incompatible review parent schema: ' + table);
    }
  }
}

export function verifyC03Schema(db) {
  requireC03Writer(db);
  const rows = db.prepare("SELECT name,sql FROM sqlite_schema WHERE name GLOB 'c03_*'").all();
  if (!rows.length) return undefined;
  verifyParents(db);
  const version = [definitions, definitionsV2, definitionsV3].findIndex(shape => shape.size === rows.length)+1;
  const shape = [definitions, definitionsV2, definitionsV3][version-1];
  if (!shape || rows.some(row => shape.get(row.name) !== row.sql)) {
    throw new Error('C03 schema drift');
  }
  if (version >= 2) verifyReviewParents(db);
  const marker = db.prepare('SELECT component,version,installed_at FROM c03_schema').all();
  if (marker.length !== 1 || marker[0].component !== 'c03' || marker[0].version !== version ||
      !Number.isFinite(Date.parse(marker[0].installed_at))) throw new Error('C03 incompatible marker');
  return version;
}

// Explicit private installer. Application startup deliberately never invokes it.
export function installC03Schema(db, observe = () => {}) {
  requireC03Writer(db);
  if (db.inTransaction) throw new Error('C03 installation requires its own immediate transaction');
  return db.transaction(() => {
    const version = verifyC03Schema(db);
    if (version >= 2) throw new Error('C03 Slice A installer refuses version ' + version);
    if (!version) {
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
  const version = verifyC03Schema(db);
  if (!version) return;
  const tables = ['c03_subjects','c03_evidence','c03_evidence_revisions','c03_commands'];
  if (version >= 2) tables.push('c03_review_grants','c03_review_grant_revisions','c03_review_commands','c03_review_recusals');
  if (version === 3) tables.push('c03_grant_authority_events');
  for (const name of tables) {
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

// Run only on an authorised private connection. Startup never invokes the installer.
export function installC03ReviewSchema(db, observe = () => {}) {
  requireC03Writer(db);
  if (db.inTransaction) throw new Error('C03 installation requires its own immediate transaction');
  return db.transaction(() => {
    const version = verifyC03Schema(db);
    if (version === 3) throw new Error('C03 version 2 installer refuses version 3');
    const installedAt = version
      ? db.prepare('SELECT installed_at FROM c03_schema').pluck().get()
      : new Date().toISOString();
    if (version !== 2) {
      verifyParents(db);
      verifyReviewParents(db);
      observe('before-create');
      if (!version) db.exec(sql);
      db.exec(reviewSql);
      observe('created');
      db.exec('DROP TABLE c03_schema; ' + markerV2);
      db.prepare("INSERT INTO c03_schema VALUES ('c03',2,?)").run(installedAt);
      observe('before-verify');
    }
    if (verifyC03Schema(db) !== 2 || db.pragma('foreign_key_check').length ||
        db.pragma('integrity_check',{simple:true}) !== 'ok') {
      throw new Error('C03 database integrity check failed');
    }
    return 2;
  }).immediate();
}


// A predecessor grant deliberately receives no authority binding. Its history
// stays intact and can still be revoked or replayed by an authorised owner.
export function installC03AuthoritySchema(db, observe = () => {}) {
  requireC03Writer(db);
  if (db.inTransaction) throw new Error('C03 installation requires its own immediate transaction');
  return db.transaction(() => {
    const version = verifyC03Schema(db);
    if (version !== 3) {
      verifyParents(db);
      verifyReviewParents(db);
      const installedAt = version
        ? db.prepare('SELECT installed_at FROM c03_schema').pluck().get()
        : new Date().toISOString();
      observe('before-create');
      if (!version) db.exec(sql);
      if (!version || version === 1) db.exec(reviewSql);
      db.exec('DROP TRIGGER c03_review_grant_revision_insert; DROP TRIGGER c03_recusal_audit;');
      db.exec(authoritySql);
      observe('created');
      db.exec('DROP TABLE c03_schema; ' + markerV3);
      db.prepare("INSERT INTO c03_schema VALUES ('c03',3,?)").run(installedAt);
      observe('before-verify');
    }
    if (verifyC03Schema(db) !== 3 || db.pragma('foreign_key_check').length ||
        db.pragma('integrity_check',{simple:true}) !== 'ok') throw new Error('C03 database integrity check failed');
    return 3;
  }).immediate();
}
