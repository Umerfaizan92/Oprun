import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from '../../../../scripts/test-server.mjs';
import { seedOwner, ownerContext } from '../../../../scripts/visual/session.mjs';

const output = process.argv[2];
mkdirSync(output, { recursive: true });
const server = await startServer();
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH, args: ['--no-sandbox'] });
const records = [];
const errors = [];
const external = [];
const path = '/api/saas/workspace-configuration';
const pageUrl = server.base + '/saas/workspace.html';
const checked = async (actor, status, method, route, body) => {
  const result = await server.call(method, route, { body, cookie: actor.cookie });
  assert.equal(result.status, status, result.text);
  return result.json;
};
const db = new Database(server.dbPath);
async function approve(actor, value) {
  const { session } = await checked(actor, 200, 'GET', '/api/saas/onboarding/interview');
  await checked(actor, 200, 'PUT', '/api/saas/onboarding/interview/answers/business_activities', { value, state: 'answered', revision: session.revision });
  const { proposal, current } = await checked(actor, 200, 'GET', path + '/adaptive-proposal');
  return checked(actor, 201, 'POST', path + '/adaptive-proposal/approve', {
    consent: true, expected_revision: current.revision, expected_context: current.context, proposal_token: proposal.proposal_token
  });
}
async function open(actor, width, theme) {
  const context = await ownerContext(browser, server, actor, { viewport: { width, height: 860 }, colorScheme: theme, reducedMotion: 'reduce' });
  await context.route('**/*', route => {
    if (new URL(route.request().url()).origin !== server.base) { external.push(route.request().url()); return route.abort(); }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  return { context, page };
}
try {
  const cases = [
    ['Service', 1440, 'dark', ['services: Installation']],
    ['Product', 820, 'light', ['products: Retail parts']],
    ['Hybrid', 390, 'dark', ['services: Installation', 'products: Retail parts']]
  ];
  const owners = [];
  for (const [kind, width, theme, activities] of cases) {
    const owner = await seedOwner(server, { email: kind.toLowerCase() + '@fe03.example.test' });
    owners.push(owner);
    db.prepare("UPDATE organisations SET country='AU',address_state='WA' WHERE id=?").run(owner.org);
    const plan = await approve(owner, activities.join('\n'));
    assert.equal(plan.configuration.activities.length, activities.length);
    if (kind === 'Service') {
      await checked(owner, 201, 'POST', '/api/saas/stock/items', { name: 'Installation spare', unit: 'each', cost: 2 });
      const declaration = { role: 'primary', model: 'services', payer: 'customer', scope: 'ordinary',
        locations: [{ code: 'Synthetic mobile site', mode: 'mobile', state: 'reported', country: 'AU', region: 'WA' }] };
      const input = { expected_revision: plan.revision, expected_context: plan.context, activities: [{ key: plan.configuration.activities[0].key, declaration }] };
      const { operating_token } = await checked(owner, 200, 'POST', path + '/operating-context/preview', input);
      await checked(owner, 201, 'POST', path + '/operating-context/approve', { ...input, consent: true, operating_token });
      const previous = await checked(owner, 200, 'GET', path + '/revisions/' + plan.revision);
      assert.deepEqual(previous.configuration, plan.configuration);
    }
    const { context, page } = await open(owner, width, theme);
    if (kind === 'Hybrid') {
      await context.route('**' + path, async route => {
        await new Promise(resolve => setTimeout(resolve, 700));
        await route.continue();
      });
    }
    await page.goto(pageUrl + '#today/home');
    if (kind === 'Hybrid') {
      await page.locator('#signature-context').getByText(/Checking approved/).waitFor();
      assert.equal(await page.locator('#dashboard-view > .gx-board').count(), 1);
      const ask = page.locator('#sp-ask-input');
      await ask.focus();
      await page.getByText('Hybrid operations', { exact: false }).waitFor();
      assert.equal(await ask.evaluate(node => node === document.activeElement), true);
      for (const mobile of [320, 360, 390, 412]) {
        await page.setViewportSize({ width: mobile, height: 844 });
        assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
        assert.ok(await page.locator('.signature-call').isVisible());
      }
      await page.setViewportSize({ width, height: 860 });
      await context.unroute('**' + path);
      records.push({ slowConfiguration: true, focusKept: true, widths: [320, 360, 390, 412] });
    }
    await page.getByText(kind + ' operations', { exact: false }).waitFor();
    assert.equal(await page.locator('#signature-activities li').count(), activities.length);
    if (kind === 'Service') {
      await page.locator('#signature-activities').getByText(/Mobile/).waitFor();
      assert.equal(await page.locator('#signature-shortcuts a[href$="/stock"]').count(), 1);
    }
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    await page.screenshot({ path: output + '/' + kind.toLowerCase() + '.png' });
    records.push({ kind, width, theme, activities: activities.length });
    if (kind === 'Hybrid') {
      await page.goto(pageUrl + '#setup/settings');
      await page.locator('#ob-interview progress').waitFor();
      await page.screenshot({ path: output + '/onboarding.png' });
      await page.goto(pageUrl + '#today/assistant');
      await page.waitForFunction(() => document.getElementById('signature-ai-status')?.textContent.includes('Live generation unavailable'));
      await page.screenshot({ path: output + '/ai.png' });
      for (const [locale, dir] of [['en','ltr'],['hi','ltr'],['ur','rtl'],['ar','rtl']]) {
        await checked(owner, 200, 'PUT', '/api/saas/preferences/language', { locale });
        await page.reload();
        await page.waitForFunction(value => document.documentElement.dataset.preferredLocale === value, locale);
        assert.equal(await page.locator('html').getAttribute('dir'), dir);
        await page.waitForFunction(() => document.getElementById('signature-ai-status')?.textContent.includes('Live generation unavailable'));
        records.push({ locale, dir });
      }
      db.prepare("INSERT INTO memberships (organisation_id,user_id,role,created_at) VALUES (?,?,'owner',?)").run(owners[0].org, owner.uid, new Date().toISOString());
      await page.evaluate(id => window.SuperProWorkspaceContext.switchTo(id), owners[0].org);
      await page.waitForFunction(id => window.GDS_SESSION?.organisation?.id === id, owners[0].org);
      await page.locator('#signature-activities').getByText(/Installation/).waitFor();
      assert.equal(await page.locator('#signature-activities').getByText(/Retail parts/).count(), 0);
      assert.equal(await page.locator('#signature-activities li').count(), 1);
      await context.route('**' + path, async route => {
        await new Promise(resolve => setTimeout(resolve, 450));
        await route.fulfill({ json: { revision: 999, configuration: { activities: [{ label: 'Stale private activity' }] } } }).catch(() => {});
      });
      await page.reload();
      await page.locator('#signature-context').getByText(/Checking approved/).waitFor();
      await page.evaluate(() => window.SuperProWorkspaceContext.clear());
      await page.waitForTimeout(550);
      assert.equal(await page.locator('#signature-activities li').count(), 0);
      records.push({ authority: 'workspace switch and delayed response invalidation' });
    }
    await context.close();
  }

  for (const [role, label] of [['manager','Operational priorities for your role'], ['employee','Your work and schedule'], ['contractor','Your work and schedule']]) {
    const member = await seedOwner(server, { email: role + '@fe03.example.test' });
    db.prepare('UPDATE memberships SET role=? WHERE user_id=?').run(role, member.uid);
    await checked(member, 403, 'GET', path);
    const { context, page } = await open(member, 390, 'light');
    await page.goto(pageUrl + '#today/home');
    await page.locator('#signature-context').getByText(label).waitFor();
    assert.equal(await page.locator('#signature-activities li').count(), 0);
    if (role !== 'manager') {
      assert.equal(await page.locator('#signature-shortcuts a[href^="#money/"]').count(), 0);
      assert.equal(await page.locator('.signature-call').count(), 0);
    }
    await page.screenshot({ path: output + '/' + role + '.png' });
    const foreign = await page.evaluate(id => fetch('/api/saas/me', { headers: { 'X-Organisation-Id': id } }).then(res => res.status), owners[0].org);
    assert.equal(foreign, 403);
    await context.close();
    records.push({ role });
  }
  assert.deepEqual(errors, []);
  assert.deepEqual(external, []);
  console.log('Adaptive role, configuration, onboarding, AI and retired-context checks passed.');
} finally {
  writeFileSync(output + '/observations.json', JSON.stringify({ node: process.version, chromium: browser.version(), records, errors, external }, null, 2));
  db.close();
  await browser.close();
  await server.stop();
}
