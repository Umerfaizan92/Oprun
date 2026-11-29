import assert from 'node:assert/strict';
import { chromium } from 'playwright';
import Database from 'better-sqlite3';
import { startServer } from '../../scripts/test-server.mjs';
import { ownerContext, seedOwner } from '../../scripts/visual/session.mjs';
import { installC02Schema } from '../../src/c02-schema.js';

const server=await startServer();
const browser=await chromium.launch({executablePath:process.env.UI_CHROMIUM_PATH || undefined,args:['--no-sandbox']});
const db=new Database(server.dbPath);
try {
  db.pragma('foreign_keys=ON');
  db.pragma('recursive_triggers=ON');
  installC02Schema(db);
  for (const [locale,width,label] of [['en',1280,'Stock operations'],['hi',768,'स्टॉक संचालन'],
    ['ur',390,'اسٹاک کی کارروائیاں'],['ar',390,'عمليات المخزون']]) {
    const owner=await seedOwner(server,{email:'c02-stock-'+locale+'@example.test'});
    assert.equal((await server.call('PUT','/api/saas/preferences/language',{cookie:owner.cookie,body:{locale}})).status,200);
    const item='fixture-'+locale;
    db.prepare("INSERT INTO stock_items(id,organisation_id,name,unit,created_at,updated_at) VALUES (?,?,'Cable','m','now','now')").run(item,owner.org);
    db.prepare("INSERT INTO c02_stock_profiles VALUES (?,?,'m',1000,?,'now')").run(owner.org,item,owner.uid);
    const ctx=await ownerContext(browser,server,owner,{viewport:{width,height:900},serviceWorkers:'block',reducedMotion:'reduce'});
    try {
      const page=await ctx.newPage(), errors=[];
      page.on('pageerror',error=>errors.push(error.message));
      await page.goto(server.base+'/saas/workspace.html#customers/stock',{waitUntil:'networkidle'});
      await page.waitForFunction(l=>String(window.OprunLocale?.locale).startsWith(l),locale);
      await page.getByRole('button',{name:label,exact:true}).click();
      const dialog=page.getByRole('dialog',{name:'Cable'});
      await dialog.waitFor();
      assert.ok(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth+1),locale);
      const box=await dialog.boundingBox();
      assert.ok(box && box.x>=0 && box.x+box.width<=width+1,locale);
      if (locale==='ar' || locale==='ur') assert.equal(await page.locator('html').getAttribute('dir'),'rtl');
      assert.deepEqual(errors,[],locale);
      console.log('PASS '+locale+' '+width+'px stock operations dialog');
    } finally { await ctx.close(); }
  }
} finally { db.close(); await browser.close(); await server.stop(); }
