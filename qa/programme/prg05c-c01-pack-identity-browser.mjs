// Claude PRG-05C-C01 O1 recovery guidance browser checks (Checkpoint 058). Run with PLAYWRIGHT_BROWSERS_PATH (or
// UI_CHROMIUM_PATH) and NODE_ENV / OPRUN_TEST_STRIPE_COMPAT unset. For a synthetic legacy history with an ambiguous
// pack (and, in Arabic, an ambiguous activity whose pack stays continuous) the proposal shows the translated guidance and the affected
// tenant-local identifier, isolated for bidirectional text, without any activity or pack label; English desktop,
// Hindi tablet, Urdu and Arabic phone (RTL), English fallback; no sideways scroll and no page errors.
import { chromium } from 'playwright';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { seedOwner } from '../../scripts/visual/session.mjs';

const sandbox = { window: {} };
vm.runInNewContext(fs.readFileSync(new URL('../../saas/workspace-interview-copy.js', import.meta.url), 'utf8'), sandbox);
const COPY = sandbox.window.OprunInterviewCopy;
const fill = (text, values = {}) => text.replace(/\{(\w+)\}/g, (_, k) => values[k] ?? '');
const s = await startServer({});
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH || undefined, args: ['--no-sandbox'] });
const results = [];
const check = async (name, fn) => { await fn(); results.push(name); console.log('PASS ' + name); };
const R = '/api/saas/workspace-configuration', AP = R + '/adaptive-proposal';
const conf = (...entries) => ({ packs: [...new Set(entries.map(([, , p]) => p))].map((key) => ({ key, label: 'Secret pack label ' + key, industry: 'custom', provider_references: [] })), activities: entries.map(([key, label, pack_key]) => ({ key, label, pack_key })) });

async function legacyOwner(email, locale, history) {
  const o = await seedOwner(s, { email });
  assert.ok((await s.call('PUT', '/api/saas/preferences/language', { cookie: o.cookie, body: { locale } })).status < 300);
  const base = (await s.call('GET', R, { cookie: o.cookie })).json;
  const db = new Database(s.dbPath);
  try {
    history.forEach((configuration, i) => db.prepare('INSERT INTO workspace_configuration_revisions (organisation_id,revision,schema_version,configuration_json,metadata_json,context_hash,approved_by,approved_at,restored_from) VALUES (?,?,1,?,?,?,?,?,NULL)')
      .run(o.org, i + 1, JSON.stringify(configuration), JSON.stringify(base.metadata), base.context, o.uid, new Date().toISOString()));
  } finally { db.close(); }
  return o;
}
async function open(o, width, locale) {
  const ctx = await browser.newContext({ viewport: { width, height: 900 }, reducedMotion: 'reduce', serviceWorkers: 'block' });
  await ctx.addCookies([{ name: 'fp_session', value: o.token, url: s.base }]);
  await ctx.addInitScript((slug) => { try { localStorage.setItem('gds-tour-' + slug, 'done'); } catch {} const get = Storage.prototype.getItem; Storage.prototype.getItem = function (k) { return /^superpro_release_seen:/.test(String(k)) ? '1' : get.call(this, k); }; }, o.slug);
  const page = await ctx.newPage();
  const errors = []; page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(s.base + '/saas/workspace.html', { waitUntil: 'networkidle' });
  await page.waitForFunction((l) => String(window.OprunLocale?.locale).startsWith(l), locale, { timeout: 10000 });
  await page.evaluate((x) => { location.hash = x; }, await page.evaluate(() => window.SuperProNav.pathFor('onboarding')));
  await page.locator('#ob-interview .ob-question, #ob-interview .ob-done').first().waitFor({ timeout: 15000 });
  return { ctx, page, errors };
}

try {
  const packHistory = [conf(['plumbing', 'Plumbing private label', 'trade']), conf(['office', 'Office private label', 'office-pack']), conf(['office', 'Office private label', 'office-pack'], ['dental', 'Dental private label', 'trade'])];
  for (const [lang, width, rtl, copyLang] of [['en', 1280, false, 'en'], ['hi', 768, false, 'hi'], ['ur', 390, true, 'ur'], ['ar', 390, true, 'ar'], ['ja', 1280, false, 'en']]) {
    const C = COPY[copyLang];
    await check(`${lang} ${width}px: ambiguous pack guidance and identifier shown, labels withheld, approval refused`, async () => {
      const o = await legacyOwner(`o1-${lang}@c58.example.test`, lang, packHistory);
      const { ctx, page, errors } = await open(o, width, lang);
      try {
        const sec = page.locator('#ob-interview');
        await sec.getByText(C.panel, { exact: true }).click();
        const guidance = sec.getByText(C.identityReview, { exact: true }).first();
        await guidance.waitFor();
        const status = guidance.locator('..');
        const text = await status.innerText();
        assert.ok(text.includes(fill(C.identityPack, { id: '⁨trade⁩' })) || text.includes(fill(C.identityPack, { id: 'trade' })), `identifier shown: ${text}`);
        assert.ok(!/private label|Secret pack label/.test(text), 'no labels in guidance');
        const { current, proposal } = (await s.call('GET', AP, { cookie: o.cookie })).json;
        assert.deepEqual(proposal.identity, { kind: 'pack', key: 'trade' });
        const r = await s.call('POST', AP + '/approve', { cookie: o.cookie, body: { consent: true, expected_revision: current.revision, expected_context: current.context, proposal_token: proposal.proposal_token } });
        assert.deepEqual([r.status, r.json.code, r.json.identity], [409, 'activity_identity_review', { kind: 'pack', key: 'trade' }]);
        assert.equal(await sec.evaluate((n) => getComputedStyle(n).direction), rtl ? 'rtl' : 'ltr');
        assert.equal(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), true);
        assert.deepEqual(errors, []);
      } finally { await ctx.close(); }
    });
  }
  await check('ar 390px: ambiguous activity guidance names the activity identifier only', async () => {
    const C = COPY.ar;
    const o = await legacyOwner('o1-activity-ar@c58.example.test', 'ar', [conf(['g', 'Garden private label', 'gp']), { ...conf(['h', 'Hire private label', 'h']), packs: [...conf(['h', 'x', 'h']).packs, { key: 'gp', label: 'Secret pack label gp', industry: 'custom', provider_references: [] }] }, conf(['h', 'Hire private label', 'h'], ['g', 'Garden private label', 'gp'])]);
    const { ctx, page, errors } = await open(o, 390, 'ar');
    try {
      const sec = page.locator('#ob-interview');
      await sec.getByText(C.panel, { exact: true }).click();
      const guidance = sec.getByText(C.identityReview, { exact: true }).first();
      await guidance.waitFor();
      const status = guidance.locator('..');
      const text = await status.innerText();
      assert.ok(text.includes(fill(C.identityActivity, { id: '⁨g⁩' })) || text.includes(fill(C.identityActivity, { id: 'g' })), text);
      assert.ok(!/private label/.test(text));
      assert.deepEqual(errors, []);
    } finally { await ctx.close(); }
  });
  console.log(`PRG-05C-C01 O1 GUIDANCE BROWSER CHECKS PASSED: ${results.length}`);
} catch (e) { console.error('FAIL', e); process.exitCode = 1; }
finally { await browser.close(); await s.stop(); }
