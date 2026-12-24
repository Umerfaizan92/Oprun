import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright';
import { startServer } from './test-server.mjs';

const evidence = process.env.OPRUN_EVIDENCE;
assert.ok(evidence);

process.env.JOBS_DISABLED = '1';
process.env.PLATFORM_RECEIPT_DISPATCH = '0';

const server = await startServer();
let browser;
const results = [];

try {
  browser = await chromium.launch({ headless: true });

  for (const device of [
    { name: 'desktop', width: 1440, height: 900 },
    { name: 'mobile', width: 390, height: 844 }
  ]) {
    const context = await browser.newContext({
      viewport: {
        width: device.width,
        height: device.height
      },
      isMobile: device.name === 'mobile',
      hasTouch: device.name === 'mobile',
      reducedMotion: 'reduce',
      serviceWorkers: 'block'
    });

    try {
      const page = await context.newPage();

      await page.goto(server.base + '/', {
        waitUntil: 'domcontentloaded'
      });

      const tours = page.locator('.lx-recorded-tour');
      assert.equal(await tours.count(), 3);

      for (let i = 0; i < 3; i++) {
        const tour = tours.nth(i);
        const summary = tour.locator('summary');
        const video = tour.locator('video');

        assert.equal(
          await tour.evaluate(el => el.open),
          false
        );

        assert.equal(
          await video.getAttribute('preload'),
          'none'
        );

        assert.equal(
          await video.getAttribute('autoplay'),
          null
        );

        await summary.focus();
        await page.keyboard.press('Enter');

        await page.waitForFunction(
          index => document.querySelectorAll(
            '.lx-recorded-tour'
          )[index].open,
          i
        );

        const metadata = await video.evaluate(
          async el => {
            el.muted = true;
            await el.play();

            return {
              duration: el.duration,
              width: el.videoWidth,
              height: el.videoHeight,
              controls: el.controls,
              source: el.currentSrc,
              captions: el.querySelectorAll(
                'track[kind="captions"]'
              ).length
            };
          }
        );

        assert.ok(metadata.duration > 0);
        assert.ok(metadata.width > 0);
        assert.ok(metadata.height > 0);
        assert.ok(metadata.controls);
        assert.ok(metadata.captions > 0);

        await page.waitForFunction(
          index => {
            const el = document.querySelectorAll(
              '.lx-recorded-tour video'
            )[index];

            return el.currentTime > 0.2 &&
                   !el.paused &&
                   !el.error;
          },
          i,
          { timeout: 15000 }
        );

        await video.evaluate(el => el.pause());

        const track = video.locator(
          'track[kind="captions"]'
        ).first();

        const captionUrl = await track.evaluate(
          el => el.src
        );

        const response = await context.request.get(
          captionUrl
        );

        assert.ok(response.ok());

        const captions = await response.text();
        assert.match(captions, /^WEBVTT/);
        assert.ok(captions.includes('-->'));

        await video.evaluate(el => {
          el.textTracks[0].mode = 'showing';
        });

        await page.waitForFunction(
          index => {
            const el = document.querySelectorAll(
              '.lx-recorded-tour video'
            )[index];

            return el.textTracks[0].cues?.length > 0;
          },
          i,
          { timeout: 10000 }
        );

        const title = await summary.innerText();

        await tour.screenshot({
          path: path.join(
            evidence,
            `${device.name}-film-${i + 1}.png`
          )
        });

        await summary.focus();
        await page.keyboard.press('Enter');

        await page.waitForFunction(
          index => !document.querySelectorAll(
            '.lx-recorded-tour'
          )[index].open,
          i
        );

        const overflow = await page.evaluate(
          () => Math.max(
            0,
            document.documentElement.scrollWidth -
            window.innerWidth
          )
        );

        assert.equal(overflow, 0);

        const result = {
          device: device.name,
          film: i + 1,
          title,
          ...metadata,
          playback: 'passed',
          captionLoading: 'passed',
          keyboardExpansion: 'passed',
          keyboardCollapse: 'passed',
          overflow
        };

        results.push(result);
        console.log(JSON.stringify(result));
      }
    } finally {
      await context.close();
    }
  }

  assert.equal(results.length, 6);

  fs.writeFileSync(
    path.join(evidence, 'film-playback-results.json'),
    JSON.stringify(results, null, 2) + '\n'
  );

  console.log('PASS: 6/6 film playback configurations');

} finally {
  if (browser) await browser.close();
  await server.stop();
}
