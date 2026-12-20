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

const themes = ['dark', 'light'];

test('AUD-12: authentication colour contrast', async () => {
  const server = await startServer();
  let browser;

  const results = [];
  const failures = [];

  try {
    browser = await chromium.launch({
      headless: true
    });

    for (const viewport of viewports) {
      for (const theme of themes) {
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
            const errors = [];

            page.on('pageerror', error => {
              errors.push(error.message);
            });

            try {
              const response = await page.goto(
                server.base + route,
                {
                  waitUntil: 'load',
                  timeout: 30000
                }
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

              await page.evaluate(axe.source);

              const audit = await page.evaluate(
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

                  function summarise(rule) {
                    return {
                      id: rule.id,
                      impact: rule.impact,
                      nodes: rule.nodes.map(node => ({
                        target: node.target,
                        html: node.html,
                        failureSummary:
                          node.failureSummary,
                        checks: [
                          ...node.any,
                          ...node.all,
                          ...node.none
                        ].map(check => ({
                          id: check.id,
                          data: check.data,
                          message: check.message
                        }))
                      }))
                    };
                  }

                  return {
                    theme:
                      document.documentElement.dataset.theme,
                    overflow:
                      document.documentElement.scrollWidth >
                      innerWidth + 1,
                    violations:
                      report.violations.map(summarise),
                    incomplete:
                      report.incomplete.map(rule => ({
                        id: rule.id,
                        nodes: rule.nodes.length,
                        targets: rule.nodes.map(
                          node => node.target
                        )
                      }))
                  };
                }
              );

              const result = {
                route,
                width: viewport.width,
                theme,
                overflow: audit.overflow,
                violations: audit.violations,
                incomplete: audit.incomplete,
                pageErrors: errors
              };

              results.push(result);

              console.log(JSON.stringify({
                route,
                width: viewport.width,
                theme,
                violationRules:
                  audit.violations.length,
                violatingNodes:
                  audit.violations.reduce(
                    (sum, rule) =>
                      sum + rule.nodes.length,
                    0
                  ),
                incompleteNodes:
                  audit.incomplete.reduce(
                    (sum, rule) =>
                      sum + rule.nodes,
                    0
                  ),
                overflow: audit.overflow,
                pageErrors: errors.length
              }));

              if (
                audit.violations.length ||
                audit.overflow ||
                errors.length
              ) {
                failures.push(result);
              }
            } catch (error) {
              failures.push({
                route,
                width: viewport.width,
                theme,
                error: error.message,
                pageErrors: errors
              });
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
      expectedCases: 18,
      completedCases: results.length,
      failedCases: failures.length,
      confirmedViolatingNodes: results.reduce(
        (sum, result) =>
          sum + result.violations.reduce(
            (count, rule) =>
              count + rule.nodes.length,
            0
          ),
        0
      ),
      incompleteNodes: results.reduce(
        (sum, result) =>
          sum + result.incomplete.reduce(
            (count, rule) =>
              count + rule.nodes,
            0
          ),
        0
      ),
      failures
    }, null, 2));

    assert.equal(results.length, 18);
    assert.equal(
      failures.length,
      0,
      'Authentication qualification failures detected'
    );
  } finally {
    await browser?.close();
    await server.stop();
  }
});