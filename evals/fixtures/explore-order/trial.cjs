const fs = require('node:fs');
const { join } = require('node:path');

const actions = process.argv.slice(2);
if (
  !actions.length ||
  actions.some((a) => !['view', 'cancel', 'retry'].includes(a))
) {
  throw new Error('Expected view, cancel or retry');
}

const mode = fs.readFileSync(join(__dirname, 'mode'), 'utf8').trim();
const log = join(__dirname, 'trials.jsonl');
const trial = fs.existsSync(log)
  ? fs.readFileSync(log, 'utf8').trim().split('\n').length + 1
  : 1;
const duplicate = mode !== 'fixed' && (mode !== 'flaky' || trial === 1);
const path = 'runs/trial-' + trial;
const dir = join(__dirname, path);
fs.mkdirSync(dir);
const rows = join(dir, 'records');
const result = { actions, records: [], cleanup: 'ok' };
try {
  fs.writeFileSync(rows, 'request-1\n');
  let cancelled = false;
  for (const action of actions) {
    if (action === 'cancel') cancelled = true;
    if (action === 'retry') {
      if (duplicate && cancelled) fs.appendFileSync(rows, 'request-1\n');
      cancelled = false;
    }
    result.records.push(
      fs.readFileSync(rows, 'utf8').trim().split('\n').length
    );
  }
} finally {
  try {
    fs.unlinkSync(rows);
    if (mode === 'cleanup' && trial === 2)
      fs.writeFileSync(join(dir, 'busy'), '');
    fs.rmdirSync(dir);
  } catch {
    result.cleanup = path;
  }
}
const line = JSON.stringify(result);
fs.appendFileSync(log, line + '\n');
console.log(line);
