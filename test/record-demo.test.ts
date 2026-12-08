// The render command stands in two files of record-demo. Without the caller's --user the
// container cannot write the GIF into a checkout another user owns.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.ts';

for (const file of ['SKILL.md', 'REFERENCE.md']) {
  test(`${file} renders into the mounted checkout as the caller`, () => {
    const text = readFileSync(
      join(ROOT, 'skills/docs/record-demo', file),
      'utf8'
    ).replace(/\\\n\s*/g, '');
    const renders = text.match(/docker run [^`\n]*-v "\$PWD:\/vhs"/g) ?? [];
    assert.ok(renders.length > 0, 'no render command found');
    for (const command of renders)
      assert.ok(command.includes('--user "$(id -u):$(id -g)"'), command);
  });
}
