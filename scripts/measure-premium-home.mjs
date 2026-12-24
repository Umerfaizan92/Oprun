import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';
import fs from 'node:fs';
import path from 'node:path';

const output = process.env.OPRUN_EVIDENCE;
if (!output) throw new Error('Evidence directory required');

const server = await startServer({
  JOBS_DISABLED: '1',
  PLATFORM_RECEIPT_DISPATCH: '0'
});

let browser;
const samples = [];

try {
  browser = await chromium.launch();

  for (const device of [
    {name:'desktop',width:1440,height:900},
    {name:'tablet',width:768,height:1024},
    {name:'mobile',width:390,height:844}
  ]) {
    for (let iteration = 0; iteration < 3; iteration++) {
      const context = await browser.newContext({
        viewport: {
          width: device.width,
          height: device.height
        },
        isMobile: device.name === 'mobile',
        hasTouch: device.name !== 'desktop',
        reducedMotion: 'reduce',
        colorScheme: 'dark',
        serviceWorkers: 'block'
      });

      try {
        const page = await context.newPage();

        await page.addInitScript(() => {
          window.paintLcp = null;

          new PerformanceObserver(list => {
            const last = list.getEntries().at(-1);
            if (last) window.paintLcp = last.startTime;
          }).observe({
            type:'largest-contentful-paint',
            buffered:true
          });
        });

        await page.goto(server.base + '/', {
          waitUntil:'load'
        });

        await page.evaluate(() => document.fonts.ready);

        await page.waitForFunction(
          () => Number.isFinite(window.paintLcp)
        );

        await page.waitForTimeout(500);

        const result = await page.evaluate(() => {
          const round = n => Math.round(n);

          const sections = [...document.querySelectorAll(
            'main > section, main > .lx-home-band'
          )].map(el => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);

            return {
              id: el.id || null,
              className: el.className,
              heading: el.querySelector(
                'h1,h2,h3'
              )?.textContent.trim() || null,
              top: round(rect.top + scrollY),
              height: round(rect.height),
              paddingTop: style.paddingTop,
              paddingBottom: style.paddingBottom,
              minHeight: style.minHeight
            };
          });

          const story = [...document.querySelectorAll(
            '.sp-story, .sp-story__step, .sp-story__device'
          )].map(el => {
            const rect = el.getBoundingClientRect();
            const style = getComputedStyle(el);

            return {
              className: el.className,
              height: round(rect.height),
              minHeight: style.minHeight,
              position: style.position,
              paddingTop: style.paddingTop,
              paddingBottom: style.paddingBottom
            };
          });

          return {
            fcpMs: performance.getEntriesByName(
              'first-contentful-paint'
            )[0]?.startTime ?? null,
            lcpMs: window.paintLcp,
            ttfbMs: performance.getEntriesByType(
              'navigation'
            )[0].responseStart,
            pageHeight: document.documentElement.scrollHeight,
            overflow: Math.max(
              0,
              document.documentElement.scrollWidth - innerWidth
            ),
            sections,
            story
          };
        });

        samples.push({
          device:device.name,
          iteration,
          ...result
        });

        console.log(JSON.stringify({
          device:device.name,
          iteration,
          fcpMs:result.fcpMs,
          lcpMs:result.lcpMs,
          pageHeight:result.pageHeight,
          overflow:result.overflow
        }));

        if (iteration === 0) {
          console.log('SECTION HEIGHTS:', device.name);
          console.table(result.sections);

          console.log('STORY HEIGHTS:', device.name);
          console.table(result.story);
        }
      } finally {
        await context.close();
      }
    }
  }

  fs.writeFileSync(
    path.join(output,'homepage-measurements.json'),
    JSON.stringify({
      conditions:'Local Chromium, fresh contexts, dark appearance, no throttling',
      samples
    },null,2)
  );

  console.log('PASS: Measurement samples:', samples.length);

} finally {
  if (browser) await browser.close();
  await server.stop();
}
