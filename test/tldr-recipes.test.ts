// The log command `tldr` prints for the commits of a scope, run as printed.
//
// Given the commit a task started at, it listed that commit and everything before it, and
// none of the work done since.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, it } from 'node:test';
import { ROOT } from './helpers.ts';

const skill = readFileSync(join(ROOT, 'skills/work/tldr/SKILL.md'), 'utf8');
const dir = mkdtempSync(join(tmpdir(), 'tldr-'));
after(() => rmSync(dir, { recursive: true, force: true }));

const sh = (script: string) => {
  const run = spawnSync('sh', ['-c', script], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null' }
  });
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.trim();
};
const commit = (message: string) =>
  sh(
    `git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -q --allow-empty -m '${message}' && git rev-parse HEAD`
  );

it('lists the commits made since the scope started, and no older one', () => {
  sh('git init -q -b main');
  commit('chore: long before');
  const start = commit('chore: where the task starts');
  commit('feat: the task');

  const printed = /^git log --oneline .*$/m.exec(skill)?.[0];
  assert.ok(printed, 'the log command is gone');
  const command = printed.replace(/<\w+>/, start);
  assert.notEqual(command, printed);
  assert.match(sh(command), /^\w+ feat: the task$/);
});
