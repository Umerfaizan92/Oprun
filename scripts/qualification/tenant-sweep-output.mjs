// Redirect the unchanged historical test's single generated report.
import fs from 'node:fs';
import { syncBuiltinESMExports } from 'node:module';
import { resolve } from 'node:path';

const historical = resolve('qa/reports/tenant-sweep.json');
const output = process.env.OPRUN_TENANT_SWEEP_OUTPUT;
if (!output || resolve(output) !== output || output === historical) {
  throw new Error('Qualification requires a fresh absolute tenant-sweep report path.');
}
const write = fs.writeFileSync;
fs.writeFileSync = function (file, data, options) {
  if (typeof file === 'string' && resolve(file) === historical) {
    const encoding = typeof options === 'string' ? options : options?.encoding;
    return write.call(this, output, data, { encoding, flag: 'wx', mode: 0o600 });
  }
  return write.call(this, file, data, options);
};
syncBuiltinESMExports();
