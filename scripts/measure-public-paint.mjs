import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const server = await startServer({JOBS_DISABLED:'1',PLATFORM_RECEIPT_DISPATCH:'0'});
const browser = await chromium.launch();
const samples = [];
const currentOnly = process.argv.includes('--current-only');
try {
  for (const [width,height,deviceScaleFactor,isMobile] of [[1440,900,1,false],[390,844,2,true]]) {
    for (let iteration=0; iteration<5; iteration++) {
      for (const variant of currentOnly ? ['current'] : iteration%2 ? ['earth-first','current'] : ['current','earth-first']) {
        const context=await browser.newContext({viewport:{width,height},deviceScaleFactor,isMobile,reducedMotion:'reduce',colorScheme:'dark'});
        try {
          const page=await context.newPage();
          await page.addInitScript(() => {
            window.lastLcp=null;
            new PerformanceObserver(list => {
              window.lastLcp=list.getEntries().at(-1)?.startTime ?? window.lastLcp;
            }).observe({type:'largest-contentful-paint',buffered:true});
          });
          if (!currentOnly) await page.route(server.base+'/', async route=>{
            const response=await route.fetch();
            const html=await response.text();
            const tuned=html.replace(/(<img src="\/saas\/media\/product\/command-centre-desktop\.webp"[^>]+)fetchpriority="high"/, '$1fetchpriority="auto"');
            if(tuned===html) throw new Error('Homepage priority candidate not found');
            await route.fulfill({response,body:variant==='earth-first'?tuned:html});
          });
          let brandRequests=0;
          page.on('request', request => {
            if (new URL(request.url()).pathname==='/saas/media/demos/oprun-brand.webm') brandRequests++;
          });
          await page.goto(server.base+'/',{waitUntil:'load'});
          await page.waitForFunction(()=>performance.getEntriesByName('first-contentful-paint').length===1);
          await page.locator('.lx-laptop img').evaluate(image=>image.decode());
          await page.waitForFunction(()=>Number.isFinite(window.lastLcp));
          const results=await page.evaluate(()=>({
            fcpMs:performance.getEntriesByName('first-contentful-paint')[0].startTime,
            lcpMs:window.lastLcp,
            ttfbMs:performance.getEntriesByType('navigation')[0].responseStart,
            horizontalOverflowPx:Math.max(0,document.documentElement.scrollWidth-innerWidth),
          }));
          const media = {};
          if (currentOnly) {
            media.brandRequestsBeforePlay=brandRequests;
            const guide=page.locator('.lx-recorded-tour').filter({hasText:'OPRUN — Run the World'});
            await guide.locator('summary').click();
            const start=performance.now();
            const video=guide.locator('video');
            await video.evaluate(player=>player.play());
            media.brandStartMs=Math.round(performance.now()-start);
            media.brandRequestsAfterPlay=brandRequests;
            await video.evaluate(player=>player.pause());
          }
          samples.push({width,height,deviceScaleFactor,iteration,variant,...results,...media});
        } finally { await context.close(); }
      }
    }
  }
  console.log(JSON.stringify({browser:browser.version(),conditions:`Loopback, fresh Chromium contexts, no network or CPU throttling, ${currentOnly ? 'real served homepage; no response interception' : 'both variants served through the same response interceptor'}`,samples},null,2));
} finally {
  await browser.close();
  await server.stop();
}
