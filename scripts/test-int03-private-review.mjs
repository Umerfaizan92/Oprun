import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright';

const [file,out] = process.argv.slice(2);
fs.mkdirSync(out,{recursive:true});
const browser=await chromium.launch();
try {
  for (const width of [320,360,390]) {
    const context=await browser.newContext({viewport:{width,height:844},colorScheme:'light',reducedMotion:'reduce'});
    await context.route(/^https?:\/\//,route=>route.abort());
    const page=await context.newPage();
    await page.goto(pathToFileURL(path.resolve(file)).href);
    // The offline artifact was generated at the prior checkpoint. Exercise the exact candidate styling.
    await page.addStyleTag({path:'saas/ds/cinematic.css'});
    const workforce=page.locator('#rv-workforce');
    const list=workforce.getByRole('tablist',{name:'Departments'});
    const tabs=list.getByRole('tab');
    assert.equal(await tabs.count(),5);
    assert.equal(await workforce.locator('.sp-ai-profile').count(),13);
    await list.scrollIntoViewIfNeeded();
    for(const tab of await tabs.all()){
      assert.ok(await tab.evaluate(node=>{
        const box=node.getBoundingClientRect(), parent=node.parentElement.getBoundingClientRect();
        return node.scrollWidth<=node.clientWidth+1 && box.left>=parent.left && box.right<=parent.right && box.height>=44;
      }));
      await tab.click();
      assert.equal(await tab.getAttribute('aria-selected'),'true');
    }
    await tabs.first().click();
    await list.screenshot({path:path.join(out,`private-workforce-tabs-${width}.png`)});
    const showroom=page.locator('#rv-showroom');
    assert.equal(await showroom.getByRole('heading',{name:'See Oprun at work',exact:true}).count(),1);
    assert.equal(await showroom.getByRole('heading',{name:'See every part of Oprun at work',exact:true}).count(),0);
    const timing=showroom.locator('[data-show-seconds]');
    assert.equal(await timing.inputValue(),'10');
    assert.deepEqual(await timing.locator('option').evaluateAll(opts=>opts.map(n=>n.value)),['manual','5','10','15','20']);
    await timing.selectOption('manual');
    assert.equal(await showroom.locator('[data-showroom]').getAttribute('data-state'),'manual');
    console.log('PASS offline private workforce and Showroom',width);
    await context.close();
  }
} finally { await browser.close(); }
