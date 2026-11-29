const scale = 1_000_000n;
const operationLimit = 10_000_000n * scale;
const aggregateLimit = BigInt(Number.MAX_SAFE_INTEGER);

function checkQuantum(atoms, quantum) {
  if (typeof quantum !== 'bigint' || quantum <= 0n || scale % quantum || atoms % quantum) {
    throw new RangeError('Quantity does not match the stock unit increment');
  }
}

export function parseQuantityAtoms(value, { quantum = 1n, allowZero = false } = {}) {
  if (typeof value !== 'string' || !/^\d{1,8}(?:\.\d{1,6})?$/.test(value)) {
    throw new RangeError('Enter a decimal quantity with at most six fractional digits');
  }
  const [whole, fractional = ''] = value.split('.');
  const atoms = BigInt(whole) * scale + BigInt(fractional.padEnd(6, '0'));
  if (atoms > operationLimit || (!allowZero && atoms === 0n)) throw new RangeError('Quantity outside supported range');
  checkQuantum(atoms, quantum);
  return atoms;
}

export function atomsToLegacyQuantity(atoms) {
  if (typeof atoms !== 'bigint' || atoms < -operationLimit || atoms > operationLimit) {
    throw new RangeError('Quantity outside supported range');
  }
  // The operation bound keeps the numerator exactly representable as Number.
  return Number(atoms) / Number(scale);
}

export function legacyQuantityToAtoms(value, quantum = 1n) {
  if (!Number.isFinite(value) || Math.abs(value) > Number(operationLimit / scale)) {
    throw new RangeError('Legacy quantity outside supported range');
  }
  const atoms = BigInt(Math.round(value * Number(scale)));
  if (atomsToLegacyQuantity(atoms) !== value) throw new RangeError('Legacy quantity is off the supported precision grid');
  checkQuantum(atoms, quantum);
  return atoms;
}

export function sumQuantityAtoms(values) {
  let total = 0n;
  for (const atoms of values) {
    total += atoms;
    if (total < -aggregateLimit || total > aggregateLimit) throw new RangeError('Aggregate quantity outside supported range');
  }
  return total;
}
