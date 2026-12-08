// What `address-review` says about its gate.
//
// The step checks an edit no commit holds yet, and sent the reader to the shared example, which
// runs the gate on `--commit "$sha"`: the state before the fix. What the runner takes with
// `--tree` and with `--commit` is pinned in verify-run.test.ts.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const read = (file: string) =>
  readFileSync(join(ROOT, 'skills/repo/address-review', file), 'utf8');

describe('the gate before the commit checks the edited working tree', () => {
  it('the step that applies a change names --tree and the versions the tree pins', () => {
    const step = read('SKILL.md')
      .split('\n')
      .find((line) => line.startsWith('- **Changes** — apply them'));
    assert.ok(step, 'the step is gone');
    const gate = step.slice(0, step.indexOf('**Red or unavailable'));
    assert.match(gate, /`--tree` in place of the example's `--commit "\$sha"`/);
    assert.match(gate, /versions as the files in the tree pin them/);
  });

  it('the example has the option the step replaces', () => {
    assert.ok(
      read('REFERENCE.md').includes('verify-run.sh" --commit "$sha" \\')
    );
  });

  it('the config table says the same', () => {
    assert.match(
      read('REFERENCE.md'),
      /^\| `verify` _\(root\)_ .*confirmed change, with `--tree`/m
    );
  });
});
