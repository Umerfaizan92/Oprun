// Synthetic-only regression: every business route, bottom navigation, real section handlers and desktop fallback.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import vm from 'node:vm';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';
const ctx = {window:{}};
vm.runInNewContext(fs.readFileSync(new URL('../saas/workspace-nav.js',import.meta.url),'utf8'),ctx);
const groups = JSON.parse(JSON.stringify(ctx.window.SuperProNav.DOMAINS));
const results = [], errors = [];
const financeReloadOnly = process.argv.includes('--finance-reload-only');
const captureScreenshots = !financeReloadOnly && !process.argv.includes('--no-screenshots');
const s = await startServer(); let browser;
if (captureScreenshots) fs.mkdirSync('qa/visual/mobile-workspace',{recursive:true});
const report = (route,width,detail) => results.push({route,width,detail,result:'PASS'});
const settle = async p => {
  await p.waitForFunction(() => ![...document.querySelectorAll('.view:not([hidden]) p')].some(e=>e.getClientRects().length && /^Loading/.test(e.textContent.trim())));
  // Two animation frames let both the original section controller and dock reconcile.
  await p.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
};
const primaryRoutes = [
  { name: 'Home', view: 'dashboard', href: '#today/home' },
  { name: 'Work', view: 'enquiries', href: '#work/enquiries' },
  { name: 'AI', view: 'assistant', href: '#today/assistant' },
];
async function openBusinessNavigation(page, width) {
  if (width >= 761 && await page.locator('body').getAttribute('data-lux-rail') === 'pinned') {
    const rail = page.locator('#business-navigation');
    await rail.waitFor({ state: 'visible' });
    assert.ok(await rail.evaluate(el => {
      const { left, right } = el.getBoundingClientRect();
      return !el.inert && left >= -1 && right <= innerWidth + 1;
    }), 'Pinned navigation is available within the desktop viewport');
    return;
  }
  await page.locator(width < 761 ? '#mobile-workspace-dock [data-dock-key=menu]' : '.navigation-business-trigger').click();
}
async function checkPrimaryNavigation(page) {
  const dock = page.locator('#mobile-workspace-dock');
  const primary = dock.locator('.signature-mobile-primary');
  const current = async ({ name, view, href }) => {
    await page.locator('#' + view + '-view').waitFor();
    await settle(page);
    assert.equal(new URL(page.url()).hash, href, name + ' opens the canonical route');
    assert.equal(await primary.getByRole('link', { name, exact: true }).getAttribute('aria-current'), 'page');
    assert.equal(await primary.locator('[aria-current="page"]').count(), 1);
  };
  assert.deepEqual(
    await primary.locator('a, button').evaluateAll(controls => controls.map(el => [el.tagName, el.textContent.trim()])),
    [['A', 'Home'], ['A', 'Work'], ['BUTTON', 'Call'], ['A', 'AI'], ['BUTTON', 'More']],
  );
  for (const { name, href } of primaryRoutes) {
    assert.equal(await primary.getByRole('link', { name, exact: true }).getAttribute('href'), href);
  }
  const call = primary.getByRole('button', { name: 'Call', exact: true });
  const more = primary.getByRole('button', { name: 'More', exact: true });
  const dialog = page.locator('.signature-call-dialog');
  assert.equal(await call.getAttribute('aria-haspopup'), 'dialog');
  await call.click();
  await dialog.waitFor();
  await dialog.getByText('Business calling is unavailable.', { exact: false }).waitFor();
  assert.equal(await dialog.getByRole('link').count(), 0, 'Unavailable calling offers no dial link');
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  await page.waitForFunction(() => document.activeElement?.classList.contains('signature-call'));

  assert.equal(await more.getAttribute('aria-controls'), 'business-navigation');
  await more.click();
  await page.locator('#business-navigation[aria-modal="true"]').waitFor();
  assert.equal(await page.locator('.app-main').evaluate(el => el.inert), true);
  await page.keyboard.press('Escape');
  await page.waitForFunction(() => document.activeElement?.dataset.dockKey === 'menu');

  const [home, work, ai] = primaryRoutes;
  await current(home);
  await primary.getByRole('link', { name: work.name, exact: true }).click();
  await current(work);
  await primary.getByRole('link', { name: ai.name, exact: true }).click();
  await current(ai);
  await page.goBack();
  await current(work);
  await page.goBack();
  await current(home);
  await page.goForward();
  await current(work);
  await primary.getByRole('link', { name: home.name, exact: true }).click();
  await current(home);
}

async function checkFinanceReload(page, width) {
  const financeHash = '#money/ledger?section=costs';
  await page.goto(s.base + '/saas/workspace.html' + financeHash);
  const selectedCosts = page.locator('[data-fin-tab=costs][aria-selected=true]');
  const costsPane = page.locator('[data-fin-pane=costs]');
  await selectedCosts.waitFor({ state: 'attached' });
  await costsPane.waitFor({ state: 'visible' });
  const choose = label => width < 761
    ? page.locator('.mobile-workspace-sections').getByRole('button', { name: label, exact: true })
    : page.getByRole('tab', { name: label, exact: true });
  const field = page.locator('#fin-overhead-form [name=name]');
  await field.fill('Synthetic unsaved cost');
  await choose('Overview').click();
  await page.locator('[data-fin-pane=overview]').waitFor({ state: 'visible' });
  await choose('Costs & overheads').click();
  await selectedCosts.waitFor({ state: 'attached' });
  await costsPane.waitFor({ state: 'visible' });
  assert.equal(await field.inputValue(), 'Synthetic unsaved cost');
  assert.equal(new URL(page.url()).hash, financeHash, 'Costs selection is recorded before reload');
  await page.locator('#fin-overhead-form').evaluate(form => form.reset());
  await page.reload({ waitUntil: 'domcontentloaded' });
  await selectedCosts.waitFor({ state: 'attached' });
  await costsPane.waitFor({ state: 'visible' });
  assert.equal(new URL(page.url()).hash, financeHash, 'Reload retains the Finance section address');
}

try {
  browser = await chromium.launch({headless:true,...(process.env.UI_CHROMIUM_PATH ? {executablePath:process.env.UI_CHROMIUM_PATH,args:['--no-sandbox','--disable-dev-shm-usage']} : {})});
  const owner = await seedOwner(s);
  if (financeReloadOnly) {
    const context = await ownerContext(browser, s, owner, { viewport: { width: 1440, height: 844 }, reducedMotion: 'reduce' });
    const page = await context.newPage();
    page.setDefaultTimeout(12000);
    page.on('pageerror', error => errors.push(error.message));
    await page.goto(s.base + '/saas/workspace.html#setup/change-plan');
    await page.locator('#finplan-view').waitFor();
    await checkFinanceReload(page, 1440);
    assert.deepEqual(errors, [], 'No browser runtime errors');
    console.log('PASS 1440px Finance deep link, form retention, selected tab, visible pane and reload');
    await context.close();
  }
  for (const width of financeReloadOnly ? [] : [320,390,1440]) {
    const context=await ownerContext(browser,s,owner,{viewport:{width,height:844},reducedMotion:'reduce',...(width<761?{isMobile:true,hasTouch:true}:{})});
    const p=await context.newPage();p.setDefaultTimeout(12000);
    p.on('pageerror',e=>errors.push({width,error:e.message}));
    await p.goto(s.base+'/saas/workspace.html#today/home');
    await p.locator('#business-navigation .navigation-page').first().waitFor({state:'attached'});
    await p.locator('.app-footer .workspace-platform-brand').waitFor();
    assert.equal(await p.locator('.topbar-left .workspace-platform-brand').count(),0);
    assert.equal(await p.locator('#logout').count(),1);
    assert.equal(await p.locator('#business-navigation > #logout').count(),1);
    assert.equal(await p.locator('#workspace-command').count(),0);
    assert.equal(await p.locator('.app-footer .sp-global-trust-footer').count(),1);
    assert.equal(await p.locator('.app-footer .workspace-trust-links a').count(),4);
    if(width<761) await checkPrimaryNavigation(p);
    for(const group of groups) for(const item of group.items) {
      // TR-60: a merged page left the menu; its address opens the page it became, without sideways scrolling.
      if(item.merged){await p.evaluate(h=>{location.hash=h},item.path);await p.locator('#'+item.merged+'-view').waitFor({state:'visible'});await settle(p);assert.equal(await p.locator(`#business-navigation [data-nav-page="${item.view}"]`).count(),0,item.path);assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),item.path+' page overflow '+width);report(item.path,width,'merged into '+item.merged);continue}
      await openBusinessNavigation(p,width);
      const link=p.locator(`#business-navigation [data-nav-page="${item.view}"]`);
      // TR-21: merged pages are listed under their main page once it is open.
      const home=await link.evaluate(e=>e.closest('.navigation-group').querySelector('[data-nav-group]').dataset.navGroup);
      const toggle=p.locator(`[data-nav-group="${home}"]`);
      if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();
      const parent=await link.evaluate(e=>e.closest('.navigation-subpages')?.dataset.navParent||'');
      if(parent&&!await link.isVisible()){await p.locator(`#business-navigation [data-nav-page="${parent}"]`).click();await p.locator('#'+parent+'-view').waitFor();await settle(p);await openBusinessNavigation(p,width);if(await toggle.getAttribute('aria-expanded')!=='true')await toggle.click();}
      await link.click();await p.locator('#'+item.view+'-view').waitFor();await settle(p);
      const dock=p.locator('#mobile-workspace-dock');
      assert.equal(await dock.isVisible(),width<761,item.path+' dock breakpoint');
      assert.ok(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),item.path+' page overflow '+width);
      if(width<761){
        assert.equal(await dock.count(), 1, 'one mobile dock');
        assert.deepEqual(await dock.locator(':scope > *').evaluateAll(children => children.map(child => child.className)),
          ['signature-mobile-primary', 'mobile-workspace-sections']);
        assert.deepEqual(await dock.locator('a').evaluateAll(links => links.map(link => link.getAttribute('href'))),
          primaryRoutes.map(route => route.href), 'only the permitted primary links appear in the dock');
        assert.equal(await dock.locator('[data-dock-key="menu"], .mobile-workspace-pages').count(), 1, 'one More control and no legacy pages row');
        const expectedPrimary = primaryRoutes.find(route => route.view === item.view);
        const currentPrimary = dock.locator('.signature-mobile-primary a[aria-current="page"]');
        assert.equal(await currentPrimary.count(), expectedPrimary ? 1 : 0);
        if(expectedPrimary) assert.equal(await currentPrimary.getAttribute('href'), expectedPrimary.href);
        assert.equal(await p.locator('#business-navigation [data-nav-page="'+item.view+'"]').getAttribute('aria-current'),'page');
        const fit = await dock.evaluate(el => {
          const sections = el.querySelector('.mobile-workspace-sections');
          const primary = [...el.querySelectorAll('.signature-mobile-primary :is(a, button)')];
          const contextual = [...sections.querySelectorAll('a, button')];
          const within = (rect, left, right) => rect.left >= left - 1 && rect.right <= right + 1;
          const row = sections.getBoundingClientRect();
          const scrollLeft = sections.scrollLeft;
          const scrollable = getComputedStyle(sections).overflowX === 'auto';
          const unreachable = contextual.flatMap(control => {
            if (!within(control.getBoundingClientRect(), row.left, row.right) && scrollable) {
              control.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: 'instant' });
            }
            return within(control.getBoundingClientRect(), row.left, row.right) ? [] : [control.textContent.trim()];
          });
          sections.scrollLeft = scrollLeft;
          return {
            primaryInside: primary.every(control => within(control.getBoundingClientRect(), 0, innerWidth)),
            rowInside: sections.hidden || within(row, 0, innerWidth),
            rows: new Set(contextual.map(control => Math.round(control.getBoundingClientRect().top))).size,
            unreachable,
            undersized: [...primary, ...contextual].flatMap(control => {
              const { width, height } = control.getBoundingClientRect();
              return width >= 44 && height >= 44 ? [] : [{ name: control.textContent.trim(), width, height }];
            }),
            dock: el.getBoundingClientRect().height,
          };
        });
        assert.ok(fit.primaryInside && fit.rowInside, item.path + ' navigation fits the viewport');
        assert.ok(fit.rows <= 1, item.path + ' contextual navigation stays in one row');
        if (item.path === 'work/archive') assert.equal(fit.rows, 1, 'Archive retains its contextual row');
        assert.deepEqual(fit.unreachable, [], item.path + ' contextual controls must be reachable inside the row');
        assert.deepEqual(fit.undersized, [], item.path + ' touch targets must be at least 44 × 44 px');
        assert.ok(fit.dock <= 130, item.path+' compact dock height '+fit.dock);
        results.push({ route: item.path, width, detail: 'Dock geometry', dockHeight: fit.dock, result: 'PASS' });
        assert.equal(await p.locator('.view:not([hidden]) .mobile-workspace-source:visible').count(),0);
        const sets=await p.locator('.mobile-workspace-section-group').count();
        for(let i=0;i<sets;i++){
          const row=p.locator('.mobile-workspace-section-group').nth(i);
          const labels=await row.locator('button').allTextContents();
          for(const label of labels){
            const b=p.locator('.mobile-workspace-section-group').nth(i).getByRole('button',{name:label,exact:true});
            if(!await b.count() || !await b.isEnabled())continue;
            const hashBefore=await p.evaluate(()=>location.hash);
            await b.click();await settle(p);
            if(await p.evaluate(()=>location.hash)!==hashBefore){report(item.path,width,'Page tab: '+label);break;}
            const selected=p.locator('.mobile-workspace-section-group').nth(i).getByRole('button',{name:label,exact:true});
            const cur=await selected.getAttribute('aria-current').catch(()=>null);
            // Rows of sibling pages (the Work pipeline stages) mark the open page with aria-current="page" and
            // navigate away; section tabs mark the open section with "location".
            if(cur==='page'){report(item.path,width,'Page tab: '+label);break;}
            assert.equal(cur,'location',item.path+' '+label+' active');
            const state=await selected.evaluate(e=>{const [_,i,j]=e.dataset.dockKey.split('-');const source=document.getElementById('mobile-workspace-dock')._sources[+i]?.buttons[+j];return {selected:source?.getAttribute('aria-selected'),current:source?.getAttribute('aria-current'),connected:source?.isConnected}});
            assert.ok(state.connected && (state.selected==='true'||state.current),item.path+' '+label+' real handler');
            report(item.path,width,'Section: '+label);
          }
        }
        const geometry=await dock.boundingBox();assert.ok(Math.abs(geometry.y+geometry.height-844)<2,item.path+' dock fixed to bottom');
      } else {
        const lists=p.locator('.view:not([hidden]) [role=tablist]');
        for(const list of await lists.all())if(await list.isVisible()){
          for(const label of await list.getByRole('tab').allTextContents()){
            const b=list.getByRole('tab',{name:label,exact:true});if(!await b.count()||!await b.isVisible()||!await b.isEnabled())continue;
            await b.click();await settle(p);assert.equal(await b.getAttribute('aria-selected'),'true');report(item.path,width,'Desktop section: '+label);
          }
        }
      }
      report(item.path,width,'Route, permissions-filtered current area, layout and footer');
      if(captureScreenshots && ['dashboard','onboarding','integrations','finance','mail'].includes(item.view))await p.screenshot({path:`qa/visual/mobile-workspace/${item.view}-${width}.png`,fullPage:true});
    }
    await checkFinanceReload(p, width);
    if(width<761){
      await p.locator('#mobile-workspace-dock [data-dock-key=menu]').click();await p.locator('.mobile-workspace-actions [data-dock-key=ask]').click();await p.locator('#gds-copilot .copilot-panel').waitFor();
      const panel=await p.locator('#gds-copilot .copilot-panel').boundingBox(),dock=await p.locator('#mobile-workspace-dock').boundingBox();assert.ok(panel.y+panel.height<=dock.y,'AI panel clears dock');
      await p.locator('[data-copilot-close]').click();
      await p.locator('#mobile-workspace-dock [data-dock-key=menu]').click();await p.locator('.mobile-workspace-actions [data-dock-key=chat]').click();await p.locator('#gds-staff-chat .sc-panel').waitFor();
      if(captureScreenshots) await p.screenshot({path:`qa/visual/mobile-workspace/chat-${width}.png`,fullPage:true});
    }
    report('money/ledger',width,'Unsaved form retained; section deep link reload');
    await context.close();
  }
  assert.deepEqual(errors,[],'No browser runtime errors');
  if (!financeReloadOnly) fs.writeFileSync('qa/reports/mobile-workspace.json',JSON.stringify({base:process.env.GIT_BASE_SHA||'41600c6',results,errors},null,2)+'\n');
  if (!financeReloadOnly) console.log(`PASS: ${results.length} route/section/layout checks across ${groups.flatMap(g=>g.items).length} business pages at 320px, 390px and 1440px`);
}catch(error){if (!financeReloadOnly) fs.writeFileSync('qa/reports/mobile-workspace.json',JSON.stringify({results,errors,failure:error.stack},null,2)+'\n');throw error}
finally{await browser?.close();await s.stop()}
