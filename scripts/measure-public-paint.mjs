import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const server = await startServer({JOBS_DISABLED:'1',PLATFORM_RECEIPT_DISPATCH:'0'});
const browser = await chromium.launch();
const samples = [];
try {
  for (const [width,height,deviceScaleFactor,isMobile] of [[1440,900,1,false],[390,844,2,true]]) {
    for (let iteration=0; iteration<5; iteration++) {
      for (const variant of iteration%2 ? ['earth-first','current'] : ['current','earth-first']) {
        const context=await browser.newContext({viewport:{width,height},deviceScaleFactor,isMobile,reducedMotion:'reduce',colorScheme:'dark'});
        try {
          const page=await context.newPage();
          await page.addInitScript(() => {
            window.lastLcp=null;
            new PerformanceObserver(list => {
              window.lastLcp=list.getEntries().at(-1)?.startTime ?? window.lastLcp;
            }).observe({type:'largest-contentful-paint',buffered:true});
          });
          await page.route(server.base+'/', async route=>{
            const response=await route.fetch();
            const html=await response.text();
            const tuned=html.replace(/(<img src="\/saas\/media\/product\/command-centre-desktop\.webp"[^>]+)fetchpriority="high"/, '$1fetchpriority="auto"');
            if(tuned===html) throw new Error('Homepage priority candidate not found');
            await route.fulfill({response,body:variant==='earth-first'?tuned:html});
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
          samples.push({width,height,deviceScaleFactor,iteration,variant,...results});
        } finally { await context.close(); }
      }
    }
  }
  console.log(JSON.stringify({browser:browser.version(),conditions:'Loopback, fresh Chromium contexts, no network or CPU throttling, both variants served through the same response interceptor',samples},null,2));
} finally {
  await browser.close();
  await server.stop();
}
