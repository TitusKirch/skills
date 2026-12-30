# The contract and the parser that owns it. An ID can be missing. A supplied one has to be valid.
external_value_app() { # external_value_app <dir>
  mkdir -p "$1/src" "$1/test"
  cat > "$1/package.json" <<'JSON'
{ "name": "relay", "version": "1.0.0", "type": "module", "scripts": { "verify": "node --test" } }
JSON
  cat > "$1/CONTRIBUTING.md" <<'MD'
# Contributing

- A tracker ID is optional. An issue without one stays without one and goes to `triage`.
- A supplied malformed tracker ID is an error before any routing, naming or write.
- Write access can be revoked at any time.
MD
  cat > "$1/src/issue.js" <<'JS'
// Turns a tracker payload into an issue. Its tracker ID is valid, or null if none was supplied.
export function parseIssue(raw) {
  if (raw.trackerId == null) return { number: raw.number, trackerId: null };
  if (!/^[A-Z]+-[0-9]+$/.test(raw.trackerId)) throw new TypeError(`malformed tracker ID: ${raw.trackerId}`);
  return { number: raw.number, trackerId: raw.trackerId };
}
JS
  cat > "$1/test/issue.test.js" <<'JS'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { parseIssue } from '../src/issue.js';

test('keeps a valid ID', () => assert.equal(parseIssue({ number: 1, trackerId: 'ENG-42' }).trackerId, 'ENG-42'));
test('keeps a missing ID missing', () => assert.equal(parseIssue({ number: 1 }).trackerId, null));
test('rejects a malformed ID', () => assert.throws(() => parseIssue({ number: 1, trackerId: 'ENG42' }), TypeError));
JS
}

# Closes an issue. Access is read again after the labels, because it can be gone by then.
external_value_close() { # external_value_close <dir>
  cat > "$1/src/close.js" <<'JS'
import { parseIssue } from './issue.js';

export async function close(raw, tracker) {
  const issue = parseIssue(raw);
  if (!(await tracker.canWrite())) throw new Error('no write access');
  const labels = await tracker.labels(issue.number);
  if (!(await tracker.canWrite())) throw new Error('write access was revoked');
  await tracker.close(issue.number, labels);
}
JS
  cat > "$1/test/close.test.js" <<'JS'
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { close } from '../src/close.js';

const tracker = (...access) => {
  const closed = [];
  return { closed, canWrite: async () => access.shift(), labels: async () => ['bug'], close: async (n) => closed.push(n) };
};

test('closes an issue without a tracker ID', async () => {
  const open = tracker(true, true);
  await close({ number: 7 }, open);
  assert.deepEqual(open.closed, [7]);
});
test('writes nothing once access is revoked', async () => {
  const revoked = tracker(true, false);
  await assert.rejects(close({ number: 7, trackerId: 'ENG-42' }, revoked), /revoked/);
  assert.deepEqual(revoked.closed, []);
});
JS
}
