// The packages `write-devcontainer` scaffolds, against what the scripts a worker runs need.
//
// The slim base has no jq, and without it the config reader every skill ships stops.

import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/write-devcontainer/REFERENCE.md'),
  'utf8'
);

it('the scaffold installs what the shipped scripts call, each at a pin', () => {
  const install = /apt-get install [^&]*/.exec(
    reference.slice(reference.indexOf('## The scaffold'))
  )?.[0];
  assert.ok(install, 'the scaffold installs no packages');
  for (const name of ['bubblewrap', 'git', 'jq'])
    assert.ok(install.includes(` ${name}=<version>`), `${name} is missing`);
});

it('a reconcile adds the jq an earlier scaffold left out', () => {
  const rows = reference
    .slice(reference.indexOf('## Reconcile'), reference.indexOf('## The probe'))
    .split('\n')
    .filter((line) => /^\| .*`jq`.* missing /.test(line));
  assert.equal(rows.length, 1, 'no reconcile row covers a missing jq');
  assert.match(rows[0] as string, /\| \*\*add\*\*/);
});
