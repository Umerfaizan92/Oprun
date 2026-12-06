import { createCipheriv, randomBytes } from 'node:crypto';
import { createPlatformReceiptTransport } from '../../../src/platform-receipt-transport.js';
import { bindings, open, unseal } from './platform-receipts.mjs';
import { worker } from './platform-receipt-queue.mjs';

export const endpoint = 'https://api.resend.com/emails';
export const reference = 'bbed1213-9c60-4e97-8b58-660f223d7310';
export const otherReference = 'db636488-154f-457f-b0c2-da9b96cbdcce';

export function currentBinding() {
  return { ...bindings(), endpoint, ambiguous: false };
}

function seal(plaintext, associated) {
  const nonce = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', Buffer.alloc(32, 62), nonce);
  cipher.setAAD(Buffer.from(associated));
  const encrypted = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([nonce, cipher.getAuthTag(), encrypted]);
}

export function verified(request, fields = {}) {
  const { payload, ...scope } = request;
  return { ...scope, verified: true, status: 200, type: 'accepted', reference, ...fields };
}

export function transport(db, queue, adapter, overrides = {}) {
  return createPlatformReceiptTransport({
    db, queue, adapter: { mode: 'synthetic', ...adapter },
    resolveBindings: currentBinding,
    unseal: (blob, aad) => JSON.stringify(unseal(blob, aad)),
    seal, render: ({ organisationName }, { invoiceNumber }) => ({
      subject: 'Receipt ' + invoiceNumber, text: 'Receipt for ' + organisationName, html: '<p>Receipt</p>',
    }),
    ...overrides,
  });
}

if (process.send && process.argv[2] === 'receipt-transport-child') {
  const [, , , filename, serialized, timestamp] = process.argv;
  const db = open(filename);
  const now = Number(timestamp);
  const queue = worker(db, () => now);
  const receipt = transport(db, queue, {
    submit() {
      // Observable stand-in boundary after the submitting marker committed.
      process.send('at-submitting-boundary');
      return new Promise(() => setInterval(() => {}, 1000));
    },
  });
  const claim = queue.claim(JSON.parse(serialized)).claim;
  await receipt.submit(claim);
}
