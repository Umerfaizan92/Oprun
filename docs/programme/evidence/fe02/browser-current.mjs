// Current successor: preserves FE02 functional assertions and updates the menu label.
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import Database from 'better-sqlite3';
import { chromium } from 'playwright';
import { startServer } from '../../../../scripts/test-server.mjs';
import { seedOwner, ownerContext } from '../../../../scripts/visual/session.mjs';

const out = process.argv[2];
mkdirSync(out, { recursive: true });
const server = await startServer();
const browser = await chromium.launch({ executablePath: process.env.UI_CHROMIUM_PATH, args: ['--no-sandbox'] });
const findings = [];
try {
  const owner = await seedOwner(server, { email: 'owner@fe02.example.test' });
  const staff = await seedOwner(server, { email: 'employee@fe02.example.test' });
  const post = async (path, body) => {
    const result = await server.call('POST', path, { cookie: owner.cookie, body });
    assert.ok(result.status < 300, result.text);
    return result.json.id;
  };
  const customer = await post('/api/saas/customers', { name: 'Synthetic buyer' });
  const enquiry = await post('/api/saas/pipeline/enquiries', { title: 'Synthetic supply quotation', customer_id: customer });
  const quote = await post(`/api/saas/pipeline/enquiries/${enquiry}/quote`, { amount: 250, gst_applies: false });
  const db = new Database(server.dbPath);
  db.prepare("UPDATE memberships SET role='employee' WHERE user_id=?").run(staff.uid);
  db.close();
  const context = await ownerContext(browser, server, owner, { viewport: { width: 390, height: 844 }, colorScheme: 'dark', reducedMotion: 'reduce' });
  const errors = [], unexpected = [];
  let statusReads = 0;
  await context.route('**/*', route => {
    const { origin } = new URL(route.request().url());
    if (origin !== server.base) { unexpected.push(origin); return route.abort(); }
    if (new URL(route.request().url()).pathname === '/api/saas/comms/dial') {
      assert.equal(route.request().method(), 'GET');
      statusReads++;
    }
    return route.continue();
  });
  const page = await context.newPage();
  page.on('pageerror', error => errors.push(String(error)));
  const path = server.base + '/saas/workspace.html';
  const primary = page.locator('.signature-mobile-primary');
  const call = primary.locator('.signature-call');
  const dialog = page.locator('.signature-call-dialog');
  await page.goto(path + '#dashboard');
  await call.waitFor();
  assert.deepEqual(await primary.locator('.mobile-workspace-label').allTextContents(), ['Home', 'Work', 'Call', 'AI', 'All Features']);
  const routing = await page.evaluate(() => {
    const nav = window.SuperProNav;
    return nav.DOMAINS.flatMap(group => group.items).map(item => ({
      view: item.view, path: item.path, merged: item.merged || null,
      link: document.querySelector(`#business-navigation [data-nav-page="${CSS.escape(item.view)}"]`)?.getAttribute('href') || null,
      canonical: nav.resolve(item.path, 'owner'),
      aliases: (item.alias || []).map(alias => nav.resolve(alias, 'owner'))
    }));
  });
  assert.equal(routing.length, 62);
  for (const item of routing) {
    const target = item.merged || item.view;
    assert.equal(item.link, item.merged ? null : '#' + item.path, item.view);
    assert.equal(item.canonical, target, item.path);
    assert.ok(item.aliases.every(view => view === target), item.view);
  }
  findings.push({ routeInventory: routing.length });
  await page.screenshot({ path: out + '/mobile-dark.png' });
  await call.click();
  await dialog.getByText('Business calling is unavailable.', { exact: false }).waitFor();
  assert.equal(await dialog.getByRole('link').count(), 0);
  await page.screenshot({ path: out + '/call-unavailable.png' });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.classList.contains('signature-call'));
  const more = primary.getByRole('button', { name: 'All Features', exact: true });
  await more.click();
  await page.locator('#business-navigation[aria-modal=true]').waitFor();
  assert.equal(await page.locator('.app-main').evaluate(el => el.inert), true);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.dataset.dockKey === 'menu');
  await primary.getByRole('link', { name: 'Work' }).click();
  await page.locator('#enquiries-view').waitFor();
  await page.goBack();
  await page.locator('#dashboard-view').waitFor();
  await page.goForward();
  await page.locator('#enquiries-view').waitFor();
  await page.goto(path + '#operations/receptionist');
  await page.locator('#assistant-view').waitFor();
  await page.goto(path + '#b04/calls');
  await page.locator('#receptionist-view').waitFor();

  for (const width of [320, 390, 699, 700, 701, 760, 761, 768, 820, 1023, 1024, 1025, 1440, 1920]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(path + '#today/home');
    await page.locator('#dashboard-view').waitFor();
    await page.waitForFunction(() => document.querySelector('.signature-mobile-primary'));
    assert.equal(await call.isVisible(), width <= 760);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1), String(width));
  }
  for (const [width, height, theme] of [[1440, 900, 'dark'], [820, 900, 'light'], [700, 360, 'light']]) {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
    await page.waitForFunction(value => document.documentElement.dataset.theme === value, theme);
    await page.screenshot({ path: out + '/workspace-' + width + '-' + theme + '.png' });
  }
  await page.setViewportSize({ width: 390, height: 844 });
  for (const [locale, label, dir] of [['en', 'Call', 'ltr'], ['hi', 'कॉल', 'ltr'], ['ur', 'کال', 'rtl'], ['ar', 'اتصال', 'rtl']]) {
    assert.equal((await server.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale } })).status, 200);
    await page.reload();
    await primary.getByRole('button', { name: label, exact: true }).waitFor();
    assert.equal(await page.locator('html').getAttribute('dir'), dir);
    await call.click();
    await dialog.getByRole('heading', { name: label, exact: true }).waitFor();
    await page.screenshot({ path: out + '/call-' + locale + '.png' });
    await page.keyboard.press('Escape');
    findings.push({ locale, dir });
  }
  await page.evaluate(() => { document.documentElement.style.zoom = '125%'; });
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  await page.evaluate(() => { document.documentElement.style.zoom = ''; });

  const financePath = path + `#money/sales?document=${quote}`;
  await page.goto(financePath);
  await page.locator('#finsales-view .fx-detail').getByText('Synthetic supply quotation', { exact: true }).waitFor();
  const tables = page.locator('#finsales-view .au-tablewrap[tabindex="0"]:visible');
  const overflowIndex = await tables.evaluateAll(items => items.findIndex(el => el.scrollWidth > el.clientWidth));
  assert.ok(overflowIndex >= 0, 'synthetic Finance view contains an overflowing table');
  const table = tables.nth(overflowIndex);
  const name = await table.getAttribute('aria-label');
  assert.ok(name);
  assert.equal(await table.getAttribute('role'), 'region');
  await table.focus();
  assert.ok(await table.evaluate(el => el.matches(':focus-visible')));
  const initialScroll = await table.evaluate(el => el.scrollLeft);
  await page.keyboard.press(await table.evaluate(el => getComputedStyle(el).direction) === 'rtl' ? 'ArrowLeft' : 'ArrowRight');
  await page.waitForFunction(([name, start]) => Array.from(document.querySelectorAll('#finsales-view .au-tablewrap')).some(el => el.getAttribute('aria-label') === name && el.scrollLeft !== start), [name, initialScroll]);
  await page.keyboard.press('Tab');
  assert.ok(await table.evaluate(el => document.activeElement !== el));
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
  const axe = readFileSync(createRequire(import.meta.url).resolve('axe-core/axe.min.js'), 'utf8');
  await page.evaluate(axe);
  const a11y = await page.evaluate(async () => {
    const result = await window.axe.run({ runOnly: ['scrollable-region-focusable'] });
    return result.violations.map(item => ({ id: item.id, elements: item.nodes.map(node => node.target) }));
  });
  findings.push({ finance: name, accessibility: a11y });
  assert.ok(!a11y.some(item => item.elements.some(target => target.join(' ').includes('au-tablewrap'))), JSON.stringify(a11y));
  await page.screenshot({ path: out + '/finance-mobile.png' });

  await context.route('**/api/saas/comms/dial', async route => {
    assert.equal(route.request().method(), 'GET');
    await new Promise(resolve => setTimeout(resolve, 250));
    await route.fulfill({ json: { ok: true, ready: true, web_phone: false } }).catch(() => {});
  });
  await call.click();
  await dialog.getByRole('link').waitFor();
  assert.equal(await dialog.getByRole('link').getAttribute('href'), '#communications/phone');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await call.click();
  await page.evaluate(() => window.SuperProWorkspaceContext.clear());
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForTimeout(350);
  assert.equal(await dialog.getByRole('link').count(), 0);
  assert.equal(await call.isVisible(), false);
  await context.close();

  const employee = await ownerContext(browser, server, staff, { viewport: { width: 390, height: 844 } });
  const other = await employee.newPage();
  await other.goto(path + '#communications/phone');
  await other.locator('.signature-mobile-primary').waitFor();
  assert.equal(await other.locator('.signature-call').count(), 0);
  assert.equal((await server.call('GET', '/api/saas/comms/dial', { cookie: staff.cookie })).status, 403);
  const foreign = await other.evaluate(id => fetch('/api/saas/me', { headers: { 'X-Organisation-Id': id } }).then(response => response.status), owner.org);
  assert.equal(foreign, 403);
  await employee.close();

  assert.deepEqual(errors, []);
  assert.deepEqual(unexpected, []);
  assert.ok(statusReads >= 5);
  findings.push({ statusReads, errors, unexpected, scope: 'Call checked through authorised GET, with a synthetic ready response and an aborted stale response' });
  console.log('Mobile navigation, routing, localisation, access and Call checks passed.');
} finally {
  writeFileSync(out + '/browser.json', JSON.stringify({ node: process.version, chromium: browser.version(), findings }, null, 2) + '\n');
  await browser.close();
  await server.stop();
}
