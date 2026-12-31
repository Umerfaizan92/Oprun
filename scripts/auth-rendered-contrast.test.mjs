import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import { PNG } from 'pngjs';
import { startServer } from './test-server.mjs';

const routes = [
  '/saas/sign-in.html',
  '/saas/create-account.html',
  '/saas/operator-sign-in.html'
];

const viewports = [
  { width: 1440, height: 900 },
  { width: 768, height: 1024 },
  { width: 390, height: 844 }
];

const selectors = [
  '.auth-wordmark > span',
  '.auth-story-copy > .kicker',
  '.auth-story-copy > p',
  '.auth-form-top a',
  '.auth-title > .kicker',
  '.auth-title > p',
  '.auth-form-card h2',
  '.form-section-card label > span',
  '.auth-form-card a',
  '.auth-trust-footer a',
  'button[type="submit"]'
];

function luminance(rgb) {
  const channels = rgb.map(value => {
    const s = value / 255;

    return s <= 0.04045
      ? s / 12.92
      : ((s + 0.055) / 1.055) ** 2.4;
  });

  return (
    channels[0] * 0.2126 +
    channels[1] * 0.7152 +
    channels[2] * 0.0722
  );
}

function contrast(a, b) {
  const x = luminance(a);
  const y = luminance(b);

  return (
    (Math.max(x, y) + 0.05) /
    (Math.min(x, y) + 0.05)
  );
}

test('AUD-12: rendered background contrast screening', async () => {
  const server = await startServer();
  let browser;

  const findings = [];
  const unresolved = [];

  let completed = 0;
  let measured = 0;

  try {
    browser = await chromium.launch({
      headless: true
    });

    for (const viewport of viewports) {
      for (const theme of ['dark', 'light']) {
        const context = await browser.newContext({
          viewport,
          colorScheme: theme,
          deviceScaleFactor: 1,
          reducedMotion: 'reduce',
          serviceWorkers: 'block'
        });

        try {
          await context.addInitScript(theme => {
            localStorage.setItem(
              'oprun-appearance',
              theme
            );
          }, theme);

          for (const route of routes) {
            const page = await context.newPage();

            try {
              const response = await page.goto(
                server.base + route,
                { waitUntil: 'load' }
              );

              assert.equal(response?.status(), 200);

              await page.waitForFunction(
                expected =>
                  document.documentElement.dataset.theme ===
                  expected,
                theme
              );

              await page.evaluate(
                () => document.fonts.ready
              );

              // AUD-12: Verify registration button state transitions.
if (route === '/saas/create-account.html') {
  const country = page.locator('#signup-country');
  const submit = page.locator('#registration-submit');

  await page.waitForFunction(() =>
    Array.from(
      document.querySelector('#signup-country').options
    ).some(option => option.value === 'GB')
  );

  await country.selectOption('AU');
  assert.equal(await submit.isDisabled(), true);

  await country.selectOption('GB');
  assert.equal(await submit.isEnabled(), true);

  await country.selectOption('AU');
  assert.equal(await submit.isDisabled(), true);

  await country.selectOption('GB');
  assert.equal(await submit.isEnabled(), true);

  console.log(JSON.stringify({
    check: 'registration-state-transitions',
    theme,
    width: viewport.width,
    passed: true
  }));
}
// AUD-12: Primary button interaction checks.
const primary = page.locator(
  'button.auth-submit:visible:enabled'
).first();

assert.ok(await primary.count(), 'Primary button missing');

await primary.scrollIntoViewIfNeeded();

const readButtonStyle = () => primary.evaluate(el => {
  const css = getComputedStyle(el);

  return {
    color: css.color,
    background: css.backgroundImage,
    opacity: Number(css.opacity),
    outlineStyle: css.outlineStyle,
    outlineWidth: parseFloat(css.outlineWidth),
    outlineColor: css.outlineColor,
    focusVisible: el.matches(':focus-visible')
  };
});

const normal = await readButtonStyle();

await primary.hover();
const hover = await readButtonStyle();

await page.mouse.down();

let active;

try {
  active = await readButtonStyle();
} finally {
  await page.mouse.move(0, 0);
  await page.mouse.up();
}

for (const state of [hover, active]) {
  assert.equal(state.color, normal.color);
  assert.equal(state.background, normal.background);
  assert.equal(state.opacity, normal.opacity);
}

// Reach the primary button through keyboard navigation.
await page.keyboard.press('Tab');

let keyboardReached = false;

for (let attempt = 0; attempt < 150; attempt++) {
  keyboardReached = await primary.evaluate(
    el => document.activeElement === el
  );

  if (keyboardReached) break;

  await page.keyboard.press('Tab');
}

assert.ok(keyboardReached, 'Button not keyboard reachable');

const focus = await readButtonStyle();

assert.equal(focus.focusVisible, true);
assert.ok(focus.outlineWidth >= 2);
assert.notEqual(focus.outlineStyle, 'none');
assert.equal(focus.color, normal.color);
assert.equal(focus.background, normal.background);

console.log(JSON.stringify({
  check: 'primary-button-interactions',
  route,
  theme,
  width: viewport.width,
  normal,
  hover,
  active,
  focus,
  passed: true
}));
              const elements = page.locator(
                selectors.join(',')
              );

              const count = await elements.count();

              for (let index = 0; index < count; index++) {
                const element = elements.nth(index);

                if (!(await element.isVisible())) {
                  continue;
                }

                const info = await element.evaluate(el => {
                  const css = getComputedStyle(el);

                  return {
                    text: (
                      el.innerText ||
                      el.textContent ||
                      ''
                    ).trim().slice(0, 80),
                    color: css.color,
                    textFill: css.webkitTextFillColor,
                    fontSize: parseFloat(css.fontSize),
                    fontWeight: parseInt(css.fontWeight, 10),
                    gradientText:
                      css.backgroundClip.includes('text'),
                    effectiveOpacity: (() => {
                      let opacity = 1;

                      for (
                        let node = el;
                        node;
                        node = node.parentElement
                      ) {
                        opacity *= Number(
                          getComputedStyle(node).opacity
                        );
                      }

                      return opacity;
                    })()
                  };
                });

                if (!info.text) {
                  continue;
                }

                const record = {
                  route,
                  theme,
                  width: viewport.width,
                  ...info
                };

                const match = info.color.match(
                  /^rgb\(\s*(\d+),\s*(\d+),\s*(\d+)\s*\)$/
                );

                if (
                  !match ||
                  info.gradientText ||
                  info.textFill !== info.color ||
                  info.effectiveOpacity < 0.99
                ) {
                  unresolved.push(record);
                  continue;
                }

                const foreground =
                  match.slice(1).map(Number);

                const required =
                  info.fontSize >= 24 ||
                  (
                    info.fontSize >= 18.67 &&
                    info.fontWeight >= 700
                  )
                    ? 3
                    : 4.5;

                await element.scrollIntoViewIfNeeded();

                const originalStyle =
                  await element.getAttribute('style');

                let buffer;

                try {
                  await element.evaluate(el => {
                    el.style.setProperty(
                      '-webkit-text-fill-color',
                      'transparent',
                      'important'
                    );

                    el.style.setProperty(
                      'text-shadow',
                      'none',
                      'important'
                    );
                  });

                  buffer = await element.screenshot({
                    animations: 'disabled',
                    timeout: 10000
                  });
                } finally {
                  await element.evaluate((el, original) => {
                    if (original === null) {
                      el.removeAttribute('style');
                    } else {
                      el.setAttribute('style', original);
                    }
                  }, originalStyle);
                }

                const png = PNG.sync.read(buffer);
                const ratios = [];

                const left = Math.floor(png.width * 0.2);
                const right = Math.ceil(png.width * 0.8);
                const top = Math.floor(png.height * 0.25);
                const bottom = Math.ceil(png.height * 0.75);

                for (let y = top; y < bottom; y += 2) {
                  for (let x = left; x < right; x += 2) {
                    const offset =
                      (y * png.width + x) * 4;

                    if (png.data[offset + 3] !== 255) {
                      continue;
                    }

                    const background = [
                      png.data[offset],
                      png.data[offset + 1],
                      png.data[offset + 2]
                    ];

                    ratios.push(
                      contrast(foreground, background)
                    );
                  }
                }

                if (!ratios.length) {
                  unresolved.push(record);
                  continue;
                }

                ratios.sort((a, b) => a - b);

                const lowerPercentile =
                  ratios[Math.floor(
                    (ratios.length - 1) * 0.1
                  )];

                measured++;

                if (lowerPercentile < required) {
                  findings.push({
                    ...record,
                    required,
                    minimum: Number(
                      ratios[0].toFixed(2)
                    ),
                    lowerPercentile: Number(
                      lowerPercentile.toFixed(2)
                    ),
                    median: Number(
                      ratios[Math.floor(
                        ratios.length / 2
                      )].toFixed(2)
                    )
                  });
                }
              }

              completed++;

              console.log(JSON.stringify({
                route,
                theme,
                width: viewport.width,
                completed
              }));
            } finally {
              await page.close();
            }
          }
        } finally {
          await context.close();
        }
      }
    }

    console.log(JSON.stringify({
      completedCases: completed,
      measuredElements: measured,
      potentialLowContrast: findings.length,
      unresolvedElements: unresolved.length,
      findings,
      unresolvedExamples: unresolved.slice(0, 10)
    }, null, 2));

    assert.equal(completed, 18);
    assert.ok(measured > 0);
    assert.equal(
  findings.length,
  0,
  'Rendered contrast regression detected'
);

assert.equal(
  unresolved.length,
  0,
  'Unresolved contrast measurements remain'
);
  } finally {
    await browser?.close();
    await server.stop();
  }
});