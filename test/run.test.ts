import assert from 'node:assert/strict';
import {
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { finish } from './fixtures/finish.ts';
import { ROOT } from './helpers.ts';

const LIMIT_MS = 1500;
const source = readFileSync(join(ROOT, 'test', 'run.ts'), 'utf8')
  .replace(/^const LIMIT_MS = .+;$/m, `const LIMIT_MS = ${LIMIT_MS};`)
  .replace(/^(const SLOW: .+ = \{)[^}]*\};$/m, '$1};');

const wait = `await new Promise((done) => setTimeout(done, ${LIMIT_MS + 300}));`;
const file = (body: string) =>
  `import { existsSync, writeFileSync } from 'node:fs';
import { test } from 'node:test';
test('works', async () => { ${body} });
`;
/** Slow the first time only, as a file is whose neighbours keep the machine busy. */
const once = file(
  `if (!existsSync('seen')) { writeFileSync('seen', ''); ${wait} }`
);

async function gate(files: Record<string, string>) {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'run-test-'));
  mkdirSync(join(dir.path, 'test'));
  writeFileSync(join(dir.path, 'test', 'run.ts'), source);
  for (const [name, body] of Object.entries(files))
    writeFileSync(join(dir.path, 'test', `${name}.test.ts`), body);
  return await finish(process.execPath, ['test/run.ts'], {
    cwd: dir.path,
    env: { ...process.env, CI: 'true', NODE_TEST_CONTEXT: undefined }
  });
}

describe('a late file gets a second timing', { concurrency: true }, () => {
  test('a file that is late only beside others passes when timed alone', async () => {
    const { status, stderr } = await gate({ once });
    assert.equal(status, 0, stderr);
    assert.match(stderr, /Timing again, one file at a time: once took \d+ ms/);
  });

  test('a file that stays late fails the gate, and only it is named', async () => {
    const { status, stderr } = await gate({ once, always: file(wait) });
    assert.equal(status, 1, stderr);
    assert.match(stderr, /^Over the 1500 ms limit.*: always took \d+ ms\. /m);
  });

  test('a test that fails while its file is timed again fails the gate', async () => {
    const body = `if (existsSync('seen')) throw new Error('broken'); writeFileSync('seen', ''); ${wait}`;
    const { status, stderr } = await gate({ flaky: file(body) });
    assert.equal(status, 1, stderr);
    assert.match(stderr, /Timing again/);
    assert.doesNotMatch(stderr, /^Over the/m);
  });
});
