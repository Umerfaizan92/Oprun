import { setInterval } from 'node:timers';
import { createJobQueue } from '../../../src/job-queue.js';
import { registerPlatformReceiptWorker } from '../../../src/platform-receipt-queue.js';
import { open } from './platform-receipt-settlement.mjs';

export function worker(db, { name, clock, calls = [], enabled = true, outcome = 'accepted', onClaim, afterMarker, log }) {
  const jobQueue = createJobQueue({ db, workerId: name, clock, log });
  const transportFactory = enabled ? queue => ({
    async submit(claim) {
      await onClaim?.(claim);
      const prepared = queue.beginSubmission(claim);
      if (!prepared.claim) return prepared;
      if (!queue.inspectSubmission(prepared.claim, () => true)) return prepared;
      await afterMarker?.(prepared.claim);
      calls.push({ intentId: prepared.claim.intentId, generation: prepared.claim.generation });
      return queue.finish(prepared.claim, outcome);
    },
    recover: request => queue.recover(request),
  }) : undefined;
  const managed = registerPlatformReceiptWorker({ db, jobQueue, clock, transportFactory });
  return { jobQueue, managed };
}

if (process.send && process.argv[2] === 'shared-receipt-child') {
  const [, , , filename, when, boundary] = process.argv;
  const db = open(filename);
  const pause = claim => {
    process.send({ boundary, claim });
    return new Promise(() => setInterval(() => {}, 1000));
  };
  const { jobQueue } = worker(db, { name: 'child-worker', clock: () => Number(when),
    ...(boundary === 'claimed' ? { onClaim: pause } : { afterMarker: pause }),
  });
  jobQueue.start();
}
