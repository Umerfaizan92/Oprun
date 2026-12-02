// CP107 diagnostic (Claude-owned): the unchanged CP105 "states and recovery" test read the detail heading immediately
// after clicking "Reload latest" and saw Revision 1 on the historical runtime. This probe repeats that step with an
// explicit wait for the reloaded record, against the tree named by C107_TREE (CP104 historical or CP106 corrected).
import test from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { writeFileSync } from 'node:fs';
const TREE = process.env.C107_TREE || new URL('../../../../', import.meta.url).pathname;
const { default: Database } = await import(TREE + '/node_modules/better-sqlite3/lib/index.js');
const { chromium } = await import(TREE + '/node_modules/playwright/index.mjs');
const { startServer } = await import(TREE + '/scripts/test-server.mjs');
const { seedOwner, ownerContext } = await import(TREE + '/scripts/visual/session.mjs');
const { installC03Schema } = await import(TREE + '/src/c03-schema.js');
const route = '/api/saas/c03/evidence';

test('stale revision: Reload latest shows the concurrent revision once it has loaded', async t => {
  const browser = await chromium.launch({ executablePath: process.env.C107_CHROMIUM, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
  t.after(() => browser.close());
  const server = await startServer({ OPRUN_TEST_C03_REGISTER: '1' }); t.after(() => server.stop());
  const db = new Database(server.dbPath); t.after(() => db.close());
  db.pragma('foreign_keys=ON'); db.pragma('recursive_triggers=ON');
  const owner = await seedOwner(server, { email: 'owner@c107s.example.test' });
  installC03Schema(db);
  db.prepare(`INSERT INTO workspace_configuration_revisions (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at) VALUES (?,1,1,?,?,'synthetic',?,?)`)
    .run(owner.org, JSON.stringify({ packs: [], activities: [] }), JSON.stringify({ jurisdiction: { country: 'AU', region: 'WA' }, packs: [] }), owner.uid, new Date().toISOString());
  const api = (url, opts = {}) => fetch(server.base + url, { ...opts, headers: { origin: server.base, cookie: owner.cookie, 'content-type': 'application/json', 'idempotency-key': randomUUID() } }).then(r => r.json());
  for (let i = 0; i < 3; i++) await api(route, { method: 'POST', body: JSON.stringify({ action: 'create', subject: { kind: 'organisation' }, category: 'licence', configRevision: 1, metadata: { status: 'not_supplied', method: 'none' } }) });
  await server.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale: 'en' } });
  const ctx = await ownerContext(browser, server, owner, { viewport: { width: 1280, height: 900 }, serviceWorkers: 'block' }); const page = await ctx.newPage();
  const reg = page.locator('#owner-evidence-register');
  await page.goto(server.base + '/saas/workspace.html#workforce'); await reg.locator('.row-card').first().waitFor({ timeout: 20000 });
  await reg.getByRole('button', { name: 'View record' }).nth(1).click(); await reg.locator('dl').waitFor();
  await reg.getByRole('button', { name: 'Revise evidence' }).click(); await reg.locator('[name=status]').selectOption('declared');
  await reg.locator('[name=issuer]').fill('Editor Board');
  const listing = await api(route + '?limit=50'); const items = (listing.data ?? listing).items;
  const shown = items.sort((a, b) => a.evidence_id < b.evidence_id ? -1 : 1)[1];
  await api(route, { method: 'POST', body: JSON.stringify({ action: 'revise', evidenceId: shown.evidence_id, expectedRevision: 1, metadata: { status: 'declared', method: 'owner_attestation', issuer: 'Concurrent Board' } }) });
  await reg.getByRole('button', { name: 'Save', exact: true }).click(); await reg.getByRole('alert').waitFor();
  const reloadAt = Date.now();
  await reg.getByRole('button', { name: 'Reload latest' }).click();
  const immediate = await reg.locator('h3').innerText().catch(() => null);
  await page.waitForFunction(() => /Revision 2/.test(document.querySelector('#owner-evidence-register h3')?.textContent || ''), null, { timeout: 10000 }).catch(() => {});
  const out = { tree: TREE, node: process.version, headingReadImmediately: immediate, headingAfterWait: await reg.locator('h3').innerText(), issuerShown: (await reg.innerText()).includes('Concurrent Board'), msToSettle: Date.now() - reloadAt, editorValueSaved: !!db.prepare("SELECT 1 FROM c03_evidence_revisions WHERE issuer='Editor Board'").get() };
  if (process.env.C107_RESULTS) writeFileSync(process.env.C107_RESULTS, JSON.stringify(out, null, 1));
  await ctx.close();
  assert.match(out.headingAfterWait, /Revision 2/); assert.equal(out.issuerShown, true); assert.equal(out.editorValueSaved, false);
});
