import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright';
import axe from 'axe-core';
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

test('AUD-12: unresolved contrast diagnostics', async () => {
  const server = await startServer();
  let browser;

  const findings = new Map();
  let completed = 0;
  let inspections = 0;

  try {
    browser = await chromium.launch({
      headless: true
    });

    for (const viewport of viewports) {
      for (const theme of ['dark', 'light']) {
        const context = await browser.newContext({
          viewport,
          colorScheme: theme,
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
                theme =>
                  document.documentElement.dataset.theme ===
                  theme,
                theme
              );

              await page.evaluate(
                () => document.fonts.ready
              );

              await page.evaluate(axe.source);

              const details = await page.evaluate(
                async () => {
                  const report = await window.axe.run(
                    document,
                    {
                      runOnly: {
                        type: 'rule',
                        values: ['color-contrast']
                      }
                    }
                  );

                  return report.incomplete.flatMap(
                    rule => rule.nodes.map(node => {
                      const selector = node.target[0];

                      let element;

                      try {
                        element =
                          document.querySelector(selector);
                      } catch {
                        element = null;
                      }

                      const checks = [
                        ...node.any,
                        ...node.all,
                        ...node.none
                      ].map(check => ({
                        id: check.id,
                        message: check.message,
                        data: check.data
                      }));

                      if (!element) {
                        return { selector, checks };
                      }

                      const style =
                        getComputedStyle(element);

                      const backgrounds = [];

                      for (
                        let current = element;
                        current;
                        current = current.parentElement
                      ) {
                        const css =
                          getComputedStyle(current);

                        backgrounds.push({
                          tag: current.tagName,
                          className: String(
                            current.className || ''
                          ),
                          color: css.backgroundColor,
                          image: css.backgroundImage,
                          opacity: css.opacity
                        });
                      }

                      return {
                        selector,
                        text: (
                          element.innerText ||
                          element.textContent ||
                          ''
                        ).trim().slice(0, 100),
                        foreground: style.color,
                        fontSize: style.fontSize,
                        fontWeight: style.fontWeight,
                        backgrounds,
                        checks
                      };
                    })
                  );
                }
              );

              inspections += details.length;
              completed++;

              for (const detail of details) {
                const key = JSON.stringify([
                  route,
                  theme,
                  detail.selector,
                  detail.foreground,
                  detail.checks
                ]);

                if (!findings.has(key)) {
                  findings.set(key, {
                    route,
                    theme,
                    widths: [],
                    ...detail
                  });
                }

                findings.get(key).widths.push(
                  viewport.width
                );
              }

              console.log(JSON.stringify({
                route,
                theme,
                width: viewport.width,
                unresolved: details.length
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

    const unique = [...findings.values()];

    const groups = {};

    for (const finding of unique) {
      const key = [
        finding.route,
        finding.theme
      ].join(' | ');

      groups[key] = (groups[key] || 0) + 1;
    }

    console.log(JSON.stringify({
      completedCases: completed,
      totalUnresolvedInspections: inspections,
      uniqueDiagnosticRecords: unique.length,
      groups,
      representativeFindings: unique.filter(
        finding => finding.theme === 'light'
      ).slice(0, 12)
    }, null, 2));

    assert.equal(completed, 18);
  } finally {
    await browser?.close();
    await server.stop();
  }
});