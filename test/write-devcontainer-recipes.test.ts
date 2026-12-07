// The packages `write-devcontainer` scaffolds, against what the scripts a worker runs need.
//
// The slim base has no jq, and without it the config reader every skill ships stops.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { ROOT } from './helpers.ts';

it('the scaffold installs what the shipped scripts call, each at a pin', () => {
  const reference = readFileSync(
    join(ROOT, 'skills/repo/write-devcontainer/REFERENCE.md'),
    'utf8'
  );
  const install = /apt-get install [^&]*/.exec(
    reference.slice(reference.indexOf('## The scaffold'))
  )?.[0];
  assert.ok(install, 'the scaffold installs no packages');
  for (const name of ['bubblewrap', 'git', 'jq'])
    assert.ok(install.includes(` ${name}=<version>`), `${name} is missing`);
});
