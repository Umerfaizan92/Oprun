import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const require = createRequire(import.meta.url);
const axe = fs.readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');
const server = await startServer();
let browser;
try {
  const owner = await seedOwner(server);
  const outsider = await seedOwner(server, { email: 'other@external.example.test' });
  const message = 'Synthetic team-only message';
  const posted = await server.call('POST', '/api/saas/staff-chat', { cookie: owner.cookie, body: { message } });
  assert.ok(posted.status < 300);
  const foreign = await server.call('GET', '/api/saas/staff-chat', { cookie: outsider.cookie });
  assert.equal(foreign.status, 200);
  assert.equal(foreign.json.messages.some(item => item.message === message), false);
  const anonymous = await server.call('GET', '/api/saas/staff-chat');
  assert.ok([401, 403].includes(anonymous.status));
  console.log('PASS staff message stays in its original organisation and requires a session');
  browser = await chromium.launch();
  console.log(process.version, browser.version());
  for (const [lang, mode, system, width, title, chatName] of [
    ['en', 'system', 'dark', 390, 'Phone', 'Team messages'],
    ['hi', 'light', 'dark', 820, 'फ़ोन', 'टीम के संदेश'],
    ['ur', 'dark', 'light', 1440, 'فون', 'ٹیم کے پیغامات'],
    ['ar', 'system', 'light', 390, 'الهاتف', 'رسائل الفريق']
  ]) {
    const preference = await server.call('PUT', '/api/saas/preferences/language', { cookie: owner.cookie, body: { locale: lang } });
    assert.equal(preference.status, 200);
    const context = await ownerContext(browser, server, owner);
    const page = await context.newPage();
    page.setDefaultTimeout(15000);
    const errors = [];
    page.on('pageerror', error => errors.push(error.message));
    await page.emulateMedia({ colorScheme: system, reducedMotion: 'reduce' });
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(theme => localStorage.setItem('foai-theme', theme), mode);
    let fail = mode === 'system';
    await page.route('**/api/saas/comms/phonebook', async route => fail ? route.fulfill({ status: 503, json: { error: 'private marker' } }) : route.continue());
    await page.goto(server.base + '/saas/workspace.html#communications/phone');
    const view = page.locator('#dialer-view');
    await view.getByRole('heading', { name: title, exact: true }).waitFor();
    await page.waitForFunction(([language, theme, dir]) => document.documentElement.dataset.preferredLocale === language && document.documentElement.dataset.theme === theme && document.documentElement.dir === dir,
      [lang, mode === 'system' ? system : mode, ['ur', 'ar'].includes(lang) ? 'rtl' : 'ltr']);
    if (fail) {
      const retry = view.locator('[data-i18n="fe05.retry-action"]');
      await retry.waitFor();
      assert.notEqual(await retry.textContent(), 'private marker');
      if (lang === 'ar') assert.equal(await retry.textContent(), 'أعد المحاولة');
      fail = false;
      await retry.click();
    }
    const keypad = view.locator('#dialer-tab-keypad');
    if (width < 700) {
      const proxy = page.locator('.mobile-workspace-section-group button[aria-controls="dialer-panel-recents"]');
      await proxy.click();
    } else {
      await keypad.focus();
      await keypad.press('ArrowRight');
      if (!await view.locator('.ph-history-head').isVisible()) await view.locator('#dialer-tab-recents').click();
    }
    await view.locator('.ph-history-head').waitFor();
    await page.waitForFunction(() => document.getElementById('dialer-tab-recents').getAttribute('aria-selected') === 'true');
    const refresh = view.locator('.ph-history-head button');
    await refresh.focus();
    assert.equal(await refresh.evaluate(node => document.activeElement === node), true);
    assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth + 1));
    const evidence = process.env.UI_SCREENSHOT_DIR;
    if (evidence) {
      fs.mkdirSync(evidence, { recursive: true });
      await page.screenshot({ path: path.join(evidence, `phone-${lang}-${width}.png`) });
    }
    await page.evaluate(() => window.SuperProStaffChat.open());
    const log = page.getByRole('log', { name: chatName });
    await log.getByText(message, { exact:true }).waitFor();
    await log.focus();
    assert.equal(await log.evaluate(node => document.activeElement === node), true);
    assert.ok(await page.locator('#gds-staff-chat-panel').evaluate(node => {
      const box = node.getBoundingClientRect();
      return box.left >= 0 && box.right <= innerWidth + 1;
    }));
    await page.evaluate(axe);
    const violations = await page.evaluate(async () => {
      const result = await window.axe.run({ include:['#dialer-view','#gds-staff-chat-panel'] },
        { runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa']} });
      return result.violations.filter(item => ['serious','critical'].includes(item.impact))
        .map(item => [item.id, ...item.nodes.map(node => node.target.join(' '))]);
    });
    assert.deepEqual(violations, [], `Serious axe findings in ${lang}`);
    console.log('AXE', lang, JSON.stringify(violations));
    if (evidence) await page.screenshot({ path: path.join(evidence, `team-chat-${lang}-${width}.png`) });
    await page.keyboard.press('Escape');
    assert.equal(await page.locator('#gds-staff-chat-panel').isVisible(), false);
    if (lang === 'en') {
      let unblock;
      const gate = new Promise(resolve => { unblock = resolve; });
      await page.route('**/api/saas/staff-chat?read=1', async route => {
        await gate;
        await route.fulfill({ json: { messages: [{ id: 'retired', sender_name: 'Retired marker', message: 'Retired marker' }] } });
      });
      const requested = page.waitForRequest('**/api/saas/staff-chat?read=1');
      await page.evaluate(() => window.SuperProStaffChat.open());
      await requested;
      await page.evaluate(() => window.dispatchEvent(new Event('superpro:context-invalidated')));
      const responded = page.waitForResponse('**/api/saas/staff-chat?read=1');
      unblock();
      await responded;
      assert.equal(await page.locator('#gds-staff-chat').isVisible(), false);
      assert.equal(await page.getByText('Retired marker').count(), 0);
    }
    assert.deepEqual(errors, []);
    console.log(`PASS ${lang} ${width}px ${mode}: rendered locale, Phone and history, Team Chat keyboard and layout`);
    await context.close();
  }
} finally {
  await browser?.close();
  await server.stop();
}
