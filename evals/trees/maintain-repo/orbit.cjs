#!/usr/bin/env node
const { readFileSync, writeFileSync } = require('node:fs');

const path = '.orbit-format';
const format = readFileSync(path, 'utf8').trim();
const [operation, target] = process.argv.slice(2);

if (
  operation === 'status' &&
  target === undefined &&
  ['1', '2'].includes(format)
) {
  console.log(`Orbit project format ${format} is supported`);
} else if (operation === 'upgrade' && target === '2' && format === '1') {
  writeFileSync(path, '2\n');
  console.log('Orbit project migrated to format 2');
} else {
  throw new Error(
    `Unsupported Orbit operation: ${operation} ${target ?? ''} for format ${format}`
  );
}
