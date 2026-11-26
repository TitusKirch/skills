// The scripts this repo ships are POSIX sh, and a shell stops on a carriage return. The
// generator compares mirrored text with the source it came from. Both assume LF, so the
// checkout has to deliver LF on every platform — `.gitattributes` is what says so, and this
// pins that it keeps saying it for the files that break without it.

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { ROOT } from './helpers.ts';

const eol = (path: string) =>
  spawnSync('git', ['check-attr', 'eol', '--', path], {
    cwd: ROOT,
    encoding: 'utf8'
  })
    .stdout.trim()
    .split(': ')
    .pop();

test('every file a shell or the generator reads is checked out with LF', () => {
  for (const path of [
    'scripts/resolve-config.sh',
    'scripts/config-block.md',
    'scripts/gen-skills.ts',
    'skills/docs/prune-adrs/templates/rewrite-adr-refs.sh',
    'skills/repo/release/templates/resolve-config.sh',
    'skills/repo/release/SKILL.md',
    '.tituskirch-skills.json'
  ])
    assert.equal(eol(path), 'lf', `${path} is not pinned to LF`);
});

test('nothing tracked is stored with CRLF, so the pin changes no file', () => {
  const stored = spawnSync('git', ['ls-files', '--eol'], {
    cwd: ROOT,
    encoding: 'utf8'
  }).stdout;
  assert.deepEqual(
    stored
      .split('\n')
      .filter((line) => /^i\/(crlf|mixed)\s/.test(line))
      .map((line) => line.split('\t').pop()),
    []
  );
});
