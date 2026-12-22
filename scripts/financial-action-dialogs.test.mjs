
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import test from 'node:test';
import { chromium } from 'playwright';
import Database from 'better-sqlite3';
import { installC02Schema } from '../src/c02-schema.js';
import { createFinance } from '../src/finance/service.js';
import { startServer } from './test-server.mjs';
import { ownerContext, seedOwner } from './visual/session.mjs';

for (const confirmationWidth of [1440, 390]) test(`AUD-13: financial action dialogs — ${confirmationWidth}px confirmation`, async () => {
  const s = await startServer();
  let db, browser;

  try {
    const owner = await seedOwner(s, {
      business: 'Synthetic Commercial Business',
      name: 'Synthetic Owner',
      email: 'finance-dialog@example.test'
    });

    db = new Database(s.dbPath);
    db.pragma('foreign_keys=ON');
    db.pragma('recursive_triggers=ON');

    installC02Schema(db);

    const now = new Date().toISOString();
    const finance = createFinance({ db });

    const call = async (status, path, body) => {
      const r = await s.call(
        body === undefined ? 'GET' : 'POST',
        '/api/saas' + path,
        {
          cookie: owner.cookie,
          body,
          headers: {
            'Idempotency-Key': randomUUID()
          }
        }
      );

      assert.equal(r.status, status, path + ': ' + r.text);
      return r.json;
    };

    db.prepare(`
      UPDATE organisations
      SET country='AU', address_state='WA', abn=?
      WHERE id=?
    `).run('51824753556', owner.org);

    finance.saveSettings(owner.org, {
      gst_registered: 1,
      prices_include_gst: 0
    }, owner.uid);

    const customer = randomUUID();

    db.prepare(`
      INSERT INTO tenant_customers
      (id, organisation_id, name, created_at, updated_at)
      VALUES (?, ?, ?, ?, ?)
    `).run(
      customer,
      owner.org,
      'Synthetic Commercial Customer',
      now,
      now
    );

    console.log('Commercial schema and customer initialized');

    const prepared = finance.create(owner.org, owner.uid, {
      kind: 'quote',
      customer_id: customer,
      title: 'Synthetic Supply and Installation',
      lines: [
        {
          description: 'Synthetic Part',
          quantity: 2,
          unit_cents: 2000,
          tax_code: 'GST'
        },
        {
          description: 'Synthetic Installation',
          quantity: 1,
          unit_cents: 5000,
          tax_code: 'GST'
        }
      ]
    });

    const quote = prepared.document;

    assert.ok(quote.id);
    assert.equal(quote.lines.length, 2);
    assert.equal(quote.total_cents, 9900);

    finance.approve(
      owner.org, quote.id, owner.uid, quote.revision
    );

    finance.issue(owner.org, quote.id, owner.uid);

    console.log('Synthetic quotation issued:', quote.id);

    const issued = await call(
      200,
      '/finance/documents/' + quote.id
    );

    await call(
      200,
      '/business-hub/quote/' + quote.id + '/accept',
      {
        revision: issued.document.revision,
        evidence: 'Synthetic customer acceptance for AUD-13'
      }
    );

    const acceptedQuote = db.prepare(`
      SELECT id, status, revision
      FROM tenant_documents
      WHERE organisation_id=? AND id=?
    `).get(owner.org, quote.id);

    assert.equal(acceptedQuote.status, 'accepted');

    assert.equal(
      (await call(200, '/finance/documents/' + quote.id))
        .document.total_cents,
      9900
    );

    console.log(
      'Synthetic quotation accepted:',
      acceptedQuote.id,
      'Revision:',
      acceptedQuote.revision
    );

    // Synthetic stock preparation.

    const item = randomUUID();

    db.prepare(`
      INSERT INTO stock_items
      (id, organisation_id, name, sku, unit,
       created_at, updated_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      item,
      owner.org,
      'Synthetic Part',
      'AUD13-PART',
      'each',
      now,
      now
    );

    await call(201, '/stock/items/' + item + '/operations', {
      action: 'enroll',
      unit: 'each',
      quantumAtoms: 1000000
    });

    const { site_id: pool } = await call(
      201,
      '/stock/locations',
      {
        action: 'approve_site',
        label: 'Synthetic Vehicle Stock',
        type: 'vehicle'
      }
    );

    await call(201, '/stock/locations', {
      action: 'bind_empty_pool',
      site: pool,
      item
    });

    await call(201, '/stock/items/' + item + '/move', {
      kind: 'in',
      qty: 2
    });

    console.log('Synthetic stock prepared: two units');

    // Synthetic operating configuration.

    const attribution = {
      revision: 1,
      activityId: 'installation',
      packId: 'installation',
      locationOrdinal: 0
    };

    const activity = {
      key: 'installation',
      pack_key: 'installation',
      operating_context: {
        review: 'owner_reviewed',
        declaration: {
          role: 'primary',
          model: 'hybrid',
          payer: 'customer',
          scope: 'ordinary',
          locations: [
            {
              code: 'Workshop',
              mode: 'premises',
              state: 'reported',
              country: 'AU',
              region: 'WA'
            },
            {
              code: 'Mobile west',
              mode: 'mobile',
              state: 'reported',
              country: 'AU',
              region: 'WA'
            }
          ]
        }
      }
    };

    db.prepare(`
      INSERT INTO workspace_configuration_revisions
      (organisation_id, revision, schema_version,
       configuration_json, metadata_json, context_hash,
       approved_by, approved_at)
      VALUES (?, 1, 1, ?, ?, 'fixture', ?, ?)
    `).run(
      owner.org,
      JSON.stringify({
        activities: [activity],
        packs: [{ key: 'installation' }]
      }),
      JSON.stringify({
        composition: {
          models: [{
            activity_key: 'installation',
            model: 'hybrid'
          }]
        }
      }),
      owner.uid,
      now
    );

    // Commercial order preparation.

    const commercial = '/pipeline/commercial-operations';

    const draft = await call(201, commercial, {
      action: 'draft',
      quoteId: quote.id,
      quoteRevision: acceptedQuote.revision
    });

    const order = draft.order_id;
    const [product, service] = quote.lines;

    const confirmed = await call(200, commercial, {
      action: 'confirm',
      orderId: order,
      expectedRevision: draft.revision,
      quoteRevision: acceptedQuote.revision,
      bindings: [
        {
          lineId: product.id,
          kind: 'product',
          itemId: item,
          attribution
        },
        {
          lineId: service.id,
          kind: 'service',
          attribution
        }
      ]
    });

    console.log('Commercial order confirmed:', order);

    const {
      id: booking,
      work_order_id: job
    } = await call(
      201,
      '/pipeline/quotes/' + quote.id + '/book',
      {
        revision: acceptedQuote.revision,
        start_at: '2090-08-01T08:00:00+08:00',
        operating_site: attribution
      }
    );

    const linked = await call(200, commercial, {
      action: 'bind_service',
      orderId: order,
      bookingId: booking,
      expectedRevision: confirmed.revision
    });

    const view = await call(
      200,
      '/pipeline/commercial-orders/' + order
    );

    assert.equal(view.service_job.work_order_id, job);

    const held = () => db.prepare(`
      SELECT held_atoms
      FROM c02_reservations
      WHERE line_id=?
    `).pluck().get(product.id);

    assert.equal(Number(held()), 2000000);

    console.log('Service booking linked and two units reserved');

    await call(
      200,
      '/pipeline/jobs/' + job + '/complete',
      {}
    );

    const finished = await call(200, commercial, {
      action: 'fulfil_service',
      lineId: service.id,
      expectedRevision: linked.revision
    });

    const delivered = await call(200, commercial, {
      action: 'fulfil_product',
      lineId: product.id,
      expectedRevision: finished.revision,
      quantity: '1'
    });

    assert.equal(Number(held()), 1000000);

    assert.equal(
      db.prepare(`
        SELECT count(*)
        FROM stock_moves
        WHERE kind='use'
      `).pluck().get(),
      1
    );

    console.log(
      'Service completed and one product delivered'
    );

    console.log(
      'Remaining reservation: one unit',
      'Order revision:',
      delivered.revision
    );


    browser = await chromium.launch();

    const orderRecord = () => db.prepare(`
      SELECT *
      FROM c02_orders
      WHERE organisation_id=? AND id=?
    `).get(owner.org, order);

    const invoiceRecord = id => db.prepare(`
      SELECT *
      FROM tenant_documents
      WHERE organisation_id=? AND id=?
    `).get(owner.org, id);

    const invoiceLink = id => db.prepare(`
      SELECT *
      FROM c02_invoice_links
      WHERE organisation_id=? AND invoice_id=?
    `).get(owner.org, id);

    const orderPath = '/pipeline/commercial-orders/' + order;

    const openDocument = async (page, id) => {
      await page.goto(
        s.base + '/saas/workspace.html#money/sales?document='
        + encodeURIComponent(id)
      );
    };

    const checkDialog = async (page, dialog) => {
      await dialog.waitFor({ state: 'visible' });

      const bounds = await dialog.boundingBox();
      const viewport = page.viewportSize();

      assert.ok(bounds);
      assert.ok(bounds.x >= -1);
      assert.ok(bounds.y >= -1);
      assert.ok(bounds.x + bounds.width <= viewport.width + 1);
      assert.ok(bounds.y + bounds.height <= viewport.height + 1);

      assert.equal(
        await dialog.locator('button.primary-button').count(),
        1
      );

      assert.equal(
        await dialog.locator('button.secondary-button').count(),
        1
      );
    };

    const openOrder = async page => {
      await openDocument(page, quote.id);

      await page.getByRole('button', {
        name: 'Open order',
        exact: true
      }).click();

      return page.getByRole('button', {
        name: 'Cancel all remaining quantities',
        exact: true
      });
    };

    const nativeDialogs = [];

    // Check cancellation dismissal at both viewport widths.

    for (const width of [confirmationWidth === 390 ? 1440 : 390, confirmationWidth]) {
      const context = await ownerContext(browser, s, owner, {
        viewport: { width, height: 900 },
        reducedMotion: 'reduce'
      });

      try {
        const page = await context.newPage();

        page.on('dialog', async dialog => {
          nativeDialogs.push(dialog.type());
          await dialog.dismiss();
        });

        const before = orderRecord();
        const cancel = await openOrder(page);

        await cancel.click();

        const dialog = page.locator(
          'dialog.workspace-action-dialog'
        );

        await checkDialog(page, dialog);

        await dialog.getByRole('button', {
          name: 'Cancel',
          exact: true
        }).click();

        await dialog.waitFor({ state: 'detached' });

        assert.deepEqual(orderRecord(), before);
        assert.equal(Number(held()), 1000000);

        console.log(
          width + 'px: cancellation dismissed without mutation'
        );

        // Confirm cancellation once, after both dismissal checks.

        if (width === confirmationWidth) {
          await cancel.click();
          await checkDialog(page, dialog);

          const responsePromise = page.waitForResponse(r =>
            r.url().endsWith('/pipeline/commercial-operations') &&
            r.request().method() === 'POST' &&
            r.request().postDataJSON()?.action === 'cancel_remainder'
          );

          await dialog.getByRole('button', {
            name: 'Cancel all remaining quantities',
            exact: true
          }).click();

          const response = await responsePromise;
          assert.equal(response.status(), 200);

          const after = orderRecord();

          assert.equal(after.revision, before.revision + 1);
          assert.equal(
            after.state,
            'partially_fulfilled_remainder_cancelled'
          );

          const remaining = await call(200, orderPath);

          const productLine = remaining.lines.find(
            line => line.kind === 'product'
          );

          const serviceLine = remaining.lines.find(
            line => line.kind === 'service'
          );

          assert.equal(Number(productLine.held_atoms), 0);
          assert.equal(Number(productLine.fulfilled_atoms), 1000000);
          assert.equal(Number(productLine.cancelled_atoms), 1000000);
          assert.equal(Number(serviceLine.fulfilled_atoms), 1000000);

          console.log(
            'Cancellation confirmed: reservation released, deliveries preserved'
          );
        }
      } finally {
        await context.close();
      }
    }

    // Prepare a consolidated invoice through the authenticated API.

    const billPath = '/finance/jobs/' + job + '/draft-invoice';

    const invoice = await call(201, billPath, {
      revision: orderRecord().revision
    });

    const invoiceId = invoice.invoice_id;

    const invoiceView = await call(
      200,
      '/finance/documents/' + invoiceId
    );

    assert.equal(invoiceView.document.total_cents, 7700);
    assert.equal(invoiceRecord(invoiceId).status, 'draft');
    assert.equal(invoiceLink(invoiceId).state, 'linked');

    console.log('Consolidated invoice prepared: $77.00');

    // Check abandonment and validation at both viewport widths.

    for (const width of [confirmationWidth === 390 ? 1440 : 390, confirmationWidth]) {
      const context = await ownerContext(browser, s, owner, {
        viewport: { width, height: 900 },
        reducedMotion: 'reduce'
      });

      try {
        const page = await context.newPage();

        page.on('dialog', async dialog => {
          nativeDialogs.push(dialog.type());
          await dialog.dismiss();
        });

        await openDocument(page, invoiceId);

        const abandon = page.getByRole('button', {
          name: 'Abandon draft',
          exact: true
        });

        const beforeInvoice = invoiceRecord(invoiceId);
        const beforeOrder = orderRecord();
        const beforeLink = invoiceLink(invoiceId);

        await abandon.click();

        const dialog = page.locator(
          'dialog.workspace-action-dialog'
        );

        await checkDialog(page, dialog);

        const reason = dialog.locator('textarea[name="reason"]');

        const submit = dialog.getByRole('button', {
          name: 'Abandon draft',
          exact: true
        });

        await submit.click();
        assert.equal(await dialog.isVisible(), true);

        await reason.fill('ab');
        await submit.click();
        assert.equal(await dialog.isVisible(), true);

        await reason.fill('   ');
        await submit.click();
        assert.equal(await dialog.isVisible(), true);

        assert.deepEqual(invoiceRecord(invoiceId), beforeInvoice);
        assert.deepEqual(orderRecord(), beforeOrder);
        assert.deepEqual(invoiceLink(invoiceId), beforeLink);

        await dialog.getByRole('button', {
          name: 'Cancel',
          exact: true
        }).click();

        await dialog.waitFor({ state: 'detached' });

        assert.deepEqual(invoiceRecord(invoiceId), beforeInvoice);
        assert.deepEqual(orderRecord(), beforeOrder);
        assert.deepEqual(invoiceLink(invoiceId), beforeLink);

        console.log(
          width + 'px: abandonment validation and dismissal passed'
        );

        // Confirm abandonment after both viewport checks.

        if (width === confirmationWidth) {
          await abandon.click();
          await checkDialog(page, dialog);

          const validReason = 'Synthetic AUD-13 draft review';

          await reason.fill('  ' + validReason + '  ');

          const responsePromise = page.waitForResponse(r =>
            r.url().endsWith(
              '/finance/documents/' + invoiceId + '/cancel'
            ) &&
            r.request().method() === 'POST'
          );

          await submit.click();

          const response = await responsePromise;
          assert.equal(response.status(), 200);

          const cancelled = invoiceRecord(invoiceId);
          const link = invoiceLink(invoiceId);

          assert.equal(cancelled.status, 'cancelled');
          assert.equal(cancelled.reason, validReason);
          assert.equal(
            cancelled.revision,
            beforeInvoice.revision + 1
          );

          assert.equal(link.state, 'cancelled');
          assert.equal(
            link.invoice_revision,
            beforeLink.invoice_revision + 1
          );

          assert.equal(
            orderRecord().revision,
            beforeOrder.revision + 1
          );

          assert.equal(orderRecord().state, beforeOrder.state);

          console.log(
            'Invoice abandoned: financial history preserved'
          );
        }
      } finally {
        await context.close();
      }
    }

    // Verify replacement invoice eligibility and delivery integrity.

    const replacement = await call(201, billPath, {
      revision: orderRecord().revision
    });

    assert.notEqual(replacement.invoice_id, invoiceId);

    const replacementView = await call(
      200,
      '/finance/documents/' + replacement.invoice_id
    );

    assert.equal(replacementView.document.total_cents, 7700);

    assert.equal(
      invoiceRecord(replacement.invoice_id).status,
      'draft'
    );

    assert.equal(invoiceRecord(invoiceId).status, 'cancelled');
    assert.equal(invoiceLink(invoiceId).state, 'cancelled');

    const finalOrder = await call(200, orderPath);

    const finalProduct = finalOrder.lines.find(
      line => line.kind === 'product'
    );

    const finalService = finalOrder.lines.find(
      line => line.kind === 'service'
    );

    assert.equal(Number(finalProduct.fulfilled_atoms), 1000000);
    assert.equal(Number(finalProduct.cancelled_atoms), 1000000);
    assert.equal(Number(finalProduct.held_atoms), 0);
    assert.equal(Number(finalService.fulfilled_atoms), 1000000);

    assert.equal(
      db.prepare(`
        SELECT count(*) FROM stock_moves WHERE kind='use'
      `).pluck().get(),
      1
    );

    assert.deepEqual(nativeDialogs, []);

    console.log('Replacement invoice verified: $77.00');
    console.log('No duplicate stock consumption');
    console.log('No native browser prompts');
    console.log('Financial action dialog assertions passed');


  } finally {
    db?.close();
    await browser?.close();
    await s.stop();
  }
});
