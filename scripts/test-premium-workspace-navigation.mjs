import assert from 'node:assert/strict';
import Database from 'better-sqlite3';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import { seedOwner, ownerContext } from './visual/session.mjs';

const evidence = process.env.OPRUN_EVIDENCE;
assert.ok(evidence);

const server = await startServer();
let browser;
const results = [];

const devices = [
  {name:'desktop',width:1440,height:900},
  {name:'tablet',width:768,height:1024},
  {name:'mobile',width:390,height:844},
  {name:'compact-mobile',width:320,height:640}
];

try {
  browser = await chromium.launch({
    executablePath:
      process.env.UI_CHROMIUM_PATH ||
      (fs.existsSync('/usr/bin/chromium')
        ? '/usr/bin/chromium'
        : undefined)
  });

  const owner = await seedOwner(server);

  for (const device of devices.filter(
    d => process.env.OPRUN_MOBILE_ONLY !== '1'
      || d.width <= 760
  )) {
    for (const theme of ['dark','light']) {

      const label = `${device.name}-${theme}`;

      if(process.env.OPRUN_CONFIG &&
         process.env.OPRUN_CONFIG!==label){
        continue;
      }

      const ctx = await ownerContext(
        browser,server,owner,{
          viewport:{
            width:device.width,
            height:device.height
          },
          reducedMotion:'reduce'
        }
      );

      const result = {
        label,
        theme,
        device:device.name,
        findings:[],
        errors:[]
      };

      try {
        const page = await ctx.newPage();

        // SECURITY-2375: verify test-mode regulatory isolation.
        const authCookie = (await ctx.cookies(server.base))
          .map(c => `${c.name}=${c.value}`).join('; ');

        assert.ok(authCookie,'Authenticated test context required');

        const isolationDB = new Database(server.dbPath,{
          readonly:true,
          fileMustExist:true
        });

        try {
          const count = () => isolationDB.prepare(
            'SELECT COUNT(*) AS n FROM regulatory_source_snapshots'
          ).get().n;

          const before = count();

          const isolated = await server.call(
            'POST','/api/saas/regulatory/check',{
              cookie:authCookie,
              body:{}
            }
          );

          assert.equal(isolated.status,200);
          assert.equal(isolated.json.skipped,true);
          assert.equal(isolated.json.reason,'test_environment');
          assert.deepEqual(isolated.json.results,[]);
          assert.equal(count(),before);

          result.regulatoryIsolation={
            skipped:true,
            externalResults:0,
            snapshotCountBefore:before,
            snapshotCountAfter:count()
          };
        }finally{
          isolationDB.close();
        }


        page.on(
          'pageerror',
          e=>result.errors.push(e.message)
        );

        await page.goto(
          server.base+'/saas/workspace.html#dashboard'
        );

        await page.locator('#lx-command-deck')
          .waitFor({state:'visible',timeout:20000});

        if(
          await page.locator('html')
            .getAttribute('data-theme')!==theme
        ){
          const direct = page.locator(
            `.appearance-segmented [data-appearance="${theme}"]:visible`
          ).first();

          if(await direct.count()){
            await direct.click();
          }else{
            await page.locator(
              '#workspace .theme-toggle:visible'
            ).first().click();

            const dialog = page.locator(
              'dialog.workspace-appearance[open]'
            );

            await dialog.locator(
              `input[name="appearance"][value="${theme}"]`
            ).check();

            await dialog.getByRole(
              'button',{name:'Done',exact:true}
            ).click();
          }
        }

        await page.waitForFunction(
          t=>document.documentElement.dataset.theme===t,
          theme
        );

        result.approvalWording = (
          await page.locator('#lx-command-deck')
            .innerText()
        ).includes(
          'Supported workflows use your configured permissions and approval controls.'
        );

        if(!result.approvalWording){
          result.findings.push('AI approval wording missing');
        }

        await page.screenshot({
          path:path.join(
            evidence,label+'-command.png'
          )
        });


        // SECURITY-2375: verify the compact layout and navigation lifecycle.
        result.visualCorrections = {};
        if (device.width <= 760) {
          await page.waitForFunction(() =>
            document.body.classList.contains('ws-settled') &&
            document.querySelector('#mobile-workspace-dock:not([hidden])')
          );

          if (device.width <= 374) {
            const compact = await page.evaluate(() => {
              const name = document.querySelector(
                '.workspace-mobile-identity .navigation-identity-name'
              );
              const menu = document.querySelector(
                '#mobile-workspace-dock [data-dock-key="menu"]'
              );
              const label = menu.querySelector('.mobile-workspace-label');
              const m = menu.getBoundingClientRect();
              const l = label.getBoundingClientRect();
              return {
                wordmark: getComputedStyle(name,'::before').content,
                wrapping: getComputedStyle(name,'::before').whiteSpace,
                menu: label.textContent.trim(),
                labelFits: l.bottom <= m.bottom + 1 &&
                  label.scrollHeight <= label.clientHeight + 2
              };
            });
            result.visualCorrections.compact = compact;
            assert.ok(compact.wordmark.includes('OPRUN'));
            assert.equal(compact.wrapping,'nowrap');
            assert.equal(compact.menu,'All Features');
            assert.ok(compact.labelFits);
          }

          await page.evaluate(() => {location.hash='money/ledger';});
          await page.locator('#lx-finance-deck').waitFor({state:'visible'});

          await page.locator('#mobile-workspace-dock .mobile-workspace-sections')
            .getByRole('button',{name:'Reports',exact:true}).click();

          await page.waitForFunction(() =>
            document.querySelector('#mobile-dock-announce')?.textContent === 'Reports'
          );

          const announcement = await page.evaluate(() => ({
            floating:document.querySelector('#mobile-dock-announce')
              .classList.contains('is-shown'),
            selected:document.querySelector('.mobile-workspace-sections [aria-current]')
              ?.getAttribute('aria-label')
          }));
          result.visualCorrections.announcement = announcement;
          assert.equal(announcement.selected,'Reports');
          assert.equal(announcement.floating,false);

          await page.locator('#mobile-workspace-dock .mobile-workspace-sections')
            .getByRole('button',{name:'Overview',exact:true}).click();

          await page.evaluate(() => {location.hash='money/reconcile';});
          await page.locator('#finreconcile-view').waitFor({state:'visible'});

          const description = await page.evaluate(() => {
            const e=document.querySelector('#finreconcile-view > .page-heading p:not(.kicker)');
            return {
              clamp:getComputedStyle(e).webkitLineClamp,
              height:e.clientHeight,
              scrollHeight:e.scrollHeight
            };
          });
          result.visualCorrections.description=description;
          assert.equal(description.clamp,'none');
          assert.ok(description.scrollHeight <= description.height + 2);

          await page.evaluate(() => {location.hash='dashboard';});
          await page.locator('#lx-command-deck').waitFor({state:'visible'});

          await page.waitForFunction(() => {
            const s=document.querySelector('.mobile-workspace-sections');
            const a=s?.querySelector('[aria-current]');
            if(a?.getAttribute('aria-label') !== 'Business overview') return false;
            const x=s.getBoundingClientRect(), y=a.getBoundingClientRect();
            return y.left >= x.left-1 && y.right <= x.right+1;
          });

          result.visualCorrections.returnedNavigation=true;
          await page.evaluate(() => window.scrollTo({top:0,behavior:'instant'}));
        }

        // Inspect the canonical navigation authority.
        result.financeRoutes = await page.evaluate(()=>{
          return (window.SuperProNav?.DOMAINS || [])
            .flatMap(d=>d.items)
            .filter(i=>
              /finance|^fin|^money/i.test(
                `${i.view} ${i.path}`
              )
            )
            .map(i=>({
              view:i.view,
              path:i.path,
              label:i.label
            }));
        });

        const finance = result.financeRoutes.find(
          i=>i.view==='finance'
        );

        assert.ok(finance,'Finance route not found');

        await page.evaluate(
          hash=>{location.hash=hash;},
          finance.path
        );

        await page.locator('#finance-view')
          .waitFor({state:'visible',timeout:20000});

        await page.locator('#lx-finance-deck')
          .waitFor({state:'visible',timeout:20000});

        await page.waitForTimeout(500);

        // Wait for the workspace's existing readiness contract.
        if(device.width<=760){
          const started=Date.now();

          await page.waitForFunction(()=>{
            const dock=document.querySelector(
              '#mobile-workspace-dock'
            );

            return document.body.classList.contains('ws-settled')
              && !!dock
              && !dock.hidden
              && !!dock.getClientRects().length
              && getComputedStyle(dock).visibility==='visible'
              && dock.getBoundingClientRect().height>0;
          },null,{timeout:10000});

          result.dockReadinessWaitMs=Date.now()-started;
        }


        if (device.width > 760) {
          const workflow = await page.evaluate(() => {
            const bar=document.getElementById('workspace-workflows');
            const bounds=bar.getBoundingClientRect();
            const controls=[...bar.querySelectorAll('.workflow-links a')]
              .filter(e=>e.getClientRects().length)
              .map(e=>{
                const r=e.getBoundingClientRect();
                return {
                  label:e.textContent.trim(),
                  visible:r.left>=bounds.left-1 &&
                    r.right<=bounds.right+1 &&
                    r.bottom<=bounds.bottom+1
                };
              });
            return {
              wrap:getComputedStyle(bar).flexWrap,
              mask:getComputedStyle(bar).maskImage,
              overflow:bar.scrollWidth-bar.clientWidth,
              controls
            };
          });
          result.visualCorrections.workflow=workflow;
          assert.equal(workflow.wrap,'wrap');
          assert.equal(workflow.mask,'none');
          assert.ok(workflow.overflow<=2);
          assert.ok(workflow.controls.length>0);
          assert.ok(workflow.controls.every(c=>c.visible));
        }

        result.layout = await page.evaluate(()=>{

          const rect = e=>{
            const r=e.getBoundingClientRect();
            return {
              x:r.x,y:r.y,width:r.width,
              height:r.height,right:r.right,
              bottom:r.bottom
            };
          };

          const visible = e=>
            !!e.getClientRects().length &&
            getComputedStyle(e).visibility!=='hidden';

          const tabs = [
            ...document.querySelectorAll(
              '.context-section-tabs'
            )
          ].filter(visible).map(e=>({
            parentView:e.closest('.view')?.id || null,
            insideFinance:!!e.closest('#finance-view'),
            wrap:getComputedStyle(e).flexWrap,
            overflowX:getComputedStyle(e).overflowX,
            clientWidth:e.clientWidth,
            scrollWidth:e.scrollWidth,
            bounds:rect(e),
            controls:[
              ...e.querySelectorAll(
                '[role="tab"],[data-section-link]'
              )
            ].filter(visible).map(b=>({
              label:b.textContent.trim(),
              bounds:rect(b),
              clippedText:b.scrollWidth>b.clientWidth+2
            }))
          }));

          const dock=document.querySelector(
            '#mobile-workspace-dock'
          );

          const sections=dock?.querySelector(
            '.mobile-workspace-sections'
          );

          return {
            viewport:innerWidth,
            overflow:Math.max(
              0,
              document.documentElement.scrollWidth-innerWidth
            ),
            tabs,
            dock:dock&&visible(dock)?{
              bounds:rect(dock),
              position:getComputedStyle(dock).position,
              measuredHeight:parseFloat(
                getComputedStyle(document.body)
                  .getPropertyValue(
                    '--mobile-workspace-dock-height'
                  )
              ),
              workspacePadding:parseFloat(
                getComputedStyle(
                  document.querySelector('#workspace')
                ).paddingBottom
              ),
              sections:sections?{
                clientWidth:sections.clientWidth,
                scrollWidth:sections.scrollWidth,
                controls:[
                  ...sections.querySelectorAll('button')
                ].map(b=>({
                  label:b.getAttribute('aria-label'),
                  width:b.getBoundingClientRect().width,
                  height:b.getBoundingClientRect().height
                }))
              }:null
            }:null
          };
        });

        if(result.layout.overflow>1){
          result.findings.push('Document horizontal overflow');
        }

        if(device.width>760){

          const financeTabs=result.layout.tabs.filter(
            t=>t.insideFinance
          );

          if(!financeTabs.length){
            result.findings.push(
              'Finance tab mount requires reconciliation'
            );
          }

          for(const tab of financeTabs){
            if(tab.wrap!=='wrap'){
              result.findings.push('Finance tabs do not wrap');
            }

            if(tab.scrollWidth>tab.clientWidth+2){
              result.findings.push('Finance tab container overflow');
            }

            for(const control of tab.controls){
              if(
                control.clippedText ||
                control.bounds.right>tab.bounds.right+2
              ){
                result.findings.push(
                  'Clipped tab: '+control.label
                );
              }
            }
          }

        }else{

          const dock=result.layout.dock;

          if(!dock){
            result.findings.push('Mobile dock missing');
          }else{
            if(dock.position!=='fixed'){
              result.findings.push('Dock is not fixed');
            }

            if(
              !Number.isFinite(dock.measuredHeight) ||
              dock.workspacePadding<dock.bounds.height+19
            ){
              result.findings.push('Insufficient dock clearance');
            }

            if(
              Math.abs(
                dock.measuredHeight-dock.bounds.height
              )>3
            ){
              result.findings.push('Dock measurement mismatch');
            }

            for(const control of dock.sections?.controls || []){
              if(control.width<44 || control.height<44){
                result.findings.push(
                  'Undersized control: '+control.label
                );
              }
            }
          }

          // Capture the actual initial Finance viewport.
          await page.screenshot({
            path:path.join(evidence,label+'-finance-top.png')
          });

          // Exercise the real horizontally scrollable dock.
          const reports = page.locator(
            '#mobile-workspace-dock .mobile-workspace-sections'
          ).getByRole('button',{name:'Reports',exact:true});

          assert.equal(await reports.count(),1);

          await reports.scrollIntoViewIfNeeded();

          result.dockInteraction = await reports.evaluate(e=>{
            const r=e.getBoundingClientRect();
            const parent=e.closest('.mobile-workspace-sections');
            const p=parent.getBoundingClientRect();
            return {
              reachable:r.left>=p.left-2 &&
                r.right<=p.right+2,
              scrollLeft:parent.scrollLeft
            };
          });

          assert.ok(
            result.dockInteraction.reachable,
            'Reports control cannot be reached'
          );

          await reports.focus();
          await page.keyboard.press('Enter');

          await page.waitForFunction(()=>{
            const buttons=document.querySelectorAll(
              '#mobile-workspace-dock .mobile-workspace-sections button'
            );
            return [...buttons].some(b=>
              b.getAttribute('aria-label')==='Reports' &&
              (
                b.hasAttribute('aria-current') ||
                b.getAttribute('aria-selected')==='true'
              )
            );
          },null,{timeout:10000});

          result.keyboardNavigation=true;

          await page.evaluate(
            hash=>{location.hash=hash;},
            finance.path
          );

          await page.locator('#finance-view')
            .waitFor({state:'visible',timeout:20000});

          // Actual viewport scrolling, not full-page capture.
          result.scroll = await page.evaluate(async()=>{

            const candidates=[
              document.scrollingElement,
              ...document.querySelectorAll(
                '#workspace, .app-main, .content-wrap'
              )
            ].filter(Boolean);

            const scrollable=candidates.filter(e=>
              e.scrollHeight>e.clientHeight+20
            );

            // Wait for fonts and asynchronous layout changes.
            await document.fonts.ready;

            const deadline=performance.now()+5000;
            let stable=0;
            let previous=null;
            let attempts=0;

            while(performance.now()<deadline){
              attempts++;

              for(const e of scrollable){
                e.scrollTop=e.scrollHeight;
              }

              await new Promise(r=>setTimeout(r,100));

              const geometry=scrollable.map(e=>({
                top:e.scrollTop,
                height:e.scrollHeight,
                client:e.clientHeight
              }));

              const signature=JSON.stringify(geometry);

              const atBottom=geometry.every(g=>
                g.height-g.client-g.top<=1
              );

              stable=atBottom && signature===previous
                ? stable+1 : 0;

              previous=signature;

              if(stable>=4)break;
            }

            if(stable<4){
              throw new Error(
                'Scroll geometry did not settle within 5 seconds'
              );
            }

            const dock=document.querySelector(
              '#mobile-workspace-dock'
            );

            return {
              dockBottom:dock?.getBoundingClientRect().bottom,
              viewportHeight:innerHeight,
              settled:stable>=4,
              attempts,
              scrollContainers:scrollable.map(e=>({
                id:e.id,
                className:e.className,
                scrollTop:e.scrollTop,
                scrollHeight:e.scrollHeight,
                clientHeight:e.clientHeight,
                remainingScroll:
                  e.scrollHeight-e.clientHeight-e.scrollTop
              }))
            };
          });

          if(
            Math.abs(
              result.scroll.dockBottom-
              result.scroll.viewportHeight
            )>3
          ){
            result.findings.push(
              'Dock displaced during scrolling'
            );
          }

          await page.screenshot({
            path:path.join(
              evidence,label+'-finance-bottom.png'
            )
          });

          // Verify actual footer clearance above the dock.
          result.footerClearance=await page.evaluate(()=>{
            const footer=document.querySelector(
              '#workspace .app-footer'
            );
            const dock=document.querySelector(
              '#mobile-workspace-dock'
            );

            if(!footer || !dock ||
              !footer.getClientRects().length){
              return null;
            }

            const f=footer.getBoundingClientRect();
            const d=dock.getBoundingClientRect();

            return {
              footerBottom:f.bottom,
              dockTop:d.top,
              clearance:d.top-f.bottom
            };
          });

          if(!result.footerClearance ||
             result.footerClearance.clearance<19){
            result.findings.push(
              'Actual footer clearance requires review'
            );
          }

          // Verify the keyboard-open CSS contract.
          result.keyboardContract=await page.evaluate(()=>{
            const body=document.body;
            const dock=document.querySelector(
              '#mobile-workspace-dock'
            );

            const previous=body.classList.contains(
              'mobile-keyboard-open'
            );

            try{
              body.classList.add('mobile-keyboard-open');
              const style=getComputedStyle(dock);
              return style.visibility==='hidden' &&
                style.pointerEvents==='none';
            }finally{
              body.classList.toggle(
                'mobile-keyboard-open',previous
              );
            }
          });

          if(!result.keyboardContract){
            result.findings.push(
              'Keyboard-open dock contract failed'
            );
          }

          // Verify the CSS hidden-state contract.
          result.hiddenState=await page.evaluate(()=>{
            const dock=document.querySelector(
              '#mobile-workspace-dock'
            );

            if(!dock)return false;

            const previous=dock.hidden;

            try{
              dock.hidden=true;
              return getComputedStyle(dock).display==='none';
            }finally{
              dock.hidden=previous;
            }
          });

          if(!result.hiddenState){
            result.findings.push('Dock hidden state overridden');
          }
        }

        await page.screenshot({
          path:path.join(
            evidence,label+'-finance.png'
          )
        });

        // Verify the canonical reconciliation route.
        const reconciliation=result.financeRoutes.find(
          i=>i.view==='finreconcile'
        );

        assert.ok(
          reconciliation,
          'Reconciliation route not found'
        );

        await page.evaluate(
          hash=>{location.hash=hash;},
          reconciliation.path
        );

        await page.locator('#finreconcile-view')
          .waitFor({state:'visible',timeout:20000});

        result.reconciliationReachable=true;

        // Fresh representative shared-layout verification.
        await page.goto(
          server.base+'/saas/workspace.html#dashboard'
        );

        await page.locator('#lx-command-deck')
          .waitFor({state:'visible',timeout:20000});

        await page.waitForTimeout(300);

        result.sharedLayout=await page.evaluate(()=>{
          const workspace=document.querySelector('#workspace');
          const dock=document.querySelector(
            '#mobile-workspace-dock'
          );

          return {
            overflow:Math.max(
              0,document.documentElement.scrollWidth-innerWidth
            ),
            padding:parseFloat(
              getComputedStyle(workspace).paddingBottom
            ),
            dockVisible:!!dock &&
              !dock.hidden &&
              !!dock.getClientRects().length,
            dockHeight:dock?.getBoundingClientRect().height || 0
          };
        });

        if(result.sharedLayout.overflow>1){
          result.findings.push('Shared layout overflow');
        }

        if(device.width<=760 &&
           (!result.sharedLayout.dockVisible ||
            result.sharedLayout.padding<
              result.sharedLayout.dockHeight+19)){
          result.findings.push(
            'Shared mobile layout clearance failed'
          );
        }

        if(device.width>760 &&
           result.sharedLayout.dockVisible){
          result.findings.push(
            'Unexpected desktop mobile dock'
          );
        }

        await page.screenshot({
          path:path.join(evidence,label+'-shared-layout.png')
        });

        await page.evaluate(
          hash=>{location.hash=hash;},
          reconciliation.path
        );

        await page.locator('#finreconcile-view')
          .waitFor({state:'visible',timeout:20000});

        await page.screenshot({
          path:path.join(
            evidence,label+'-reconciliation.png'
          )
        });

      }catch(e){
        result.executionError=e.message;
        result.findings.push('Qualification execution error');
      }finally{
        await ctx.close();
      }

      if(result.errors.length){
        result.findings.push('Browser errors recorded');
      }

      results.push(result);

      console.log(
        result.findings.length?'REVIEW:':'PASS:',
        label,
        JSON.stringify({
          findings:result.findings,
          executionError:result.executionError,
          errors:result.errors,
          overflow:result.layout?.overflow,
          tabs:result.layout?.tabs.map(t=>({
            parent:t.parentView,
            wrap:t.wrap,
            controls:t.controls.map(c=>c.label)
          })),
          dock:result.layout?.dock,
          reconciliation:result.reconciliationReachable
        })
      );
    }
  }

  fs.writeFileSync(
    path.join(evidence,'navigation-results.json'),
    JSON.stringify(results,null,2)
  );

  const summary={
    configurations:results.length,
    clean:results.filter(r=>!r.findings.length).length,
    review:results.filter(r=>r.findings.length).length,
    executionErrors:results.filter(r=>r.executionError).length,
    browserErrors:results.reduce(
      (n,r)=>n+r.errors.length,0
    )
  };

  fs.writeFileSync(
    path.join(evidence,'summary.json'),
    JSON.stringify(summary,null,2)
  );

  console.log('SUMMARY:',JSON.stringify(summary));

  assert.equal(
    results.length,
    process.env.OPRUN_CONFIG
      ? 1
      : process.env.OPRUN_MOBILE_ONLY === '1' ? 4 : 8
  );

}finally{
  if(browser)await browser.close();
  await server.stop();
}
