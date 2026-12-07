// The backup and the two snapshots `write-gitignore` prints, run as printed.
//
// Both used to live at one path per clone, so a migration in a second worktree overwrote
// the first one's backup. The tracked-file snapshot handed NUL-separated paths to a reader
// of lines and came out empty whatever the rules said.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/write-gitignore/REFERENCE.md'),
  'utf8'
);
const recipe = (name: string) => {
  const from = reference.indexOf(`# ${name}:begin`);
  const to = reference.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return reference.slice(from, to);
};

const base = mkdtempSync(join(tmpdir(), 'write-gitignore-'));
after(() => rmSync(base, { recursive: true, force: true }));

const sh = (cwd: string, script: string, env: Record<string, string> = {}) =>
  spawnSync('sh', ['-c', script], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', ...env }
  });

/** A repository with one commit holding `files`. */
function repo(name: string, files: string[]): string {
  const dir = join(base, name);
  const made = spawnSync('git', ['init', '-q', '-b', 'main', dir]);
  assert.equal(made.status, 0);
  for (const file of files) writeFileSync(join(dir, file), 'x\n');
  const commit = sh(
    dir,
    'git add -A && git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -qm init'
  );
  assert.equal(commit.status, 0, commit.stderr);
  return dir;
}

const backup = (cwd: string) => {
  const run = sh(cwd, recipe('behaviour-backup'));
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.trim();
};
const snapshot = (cwd: string, run: string, when: string) =>
  sh(cwd, recipe('behaviour-snapshot'), { run, when });

describe('the backup a migration is restored from', () => {
  it('belongs to one migration, also where two worktrees migrate at once', () => {
    const first = repo('first', ['a']);
    const second = join(base, 'second');
    assert.equal(sh(first, `git worktree add -q '${second}'`).status, 0);
    writeFileSync(join(first, '.gitignore'), 'first-only\n');
    writeFileSync(join(second, '.gitignore'), 'second-only\n');

    const a = backup(first);
    const b = backup(second);
    assert.notEqual(a, b);
    assert.equal(
      readFileSync(join(a, 'gitignore.before'), 'utf8'),
      'first-only\n'
    );
    assert.equal(
      readFileSync(join(b, 'gitignore.before'), 'utf8'),
      'second-only\n'
    );
  });
});

describe('the tracked-file snapshot', () => {
  it('names a tracked file a new rule covers, with the rule', () => {
    const dir = repo('tracked', ['alpha', 'tracked.log', 'kept.log', 'ä b']);
    writeFileSync(join(dir, '.gitignore'), '');
    const run = backup(dir);
    assert.equal(snapshot(dir, run, 'before').status, 0);
    assert.equal(readFileSync(join(run, 'tracked.before'), 'utf8'), '');

    writeFileSync(join(dir, '.gitignore'), '*.log\n!kept.log\nä b\n');
    assert.equal(snapshot(dir, run, 'after').status, 0);
    assert.equal(
      readFileSync(join(run, 'tracked.after'), 'utf8'),
      'tracked.log\t.gitignore: *.log\nä b\t.gitignore: ä b\n'
    );
  });

  it('stops where git cannot read the repository', () => {
    const dir = repo('broken', ['alpha']);
    writeFileSync(join(dir, '.gitignore'), '');
    const run = backup(dir);
    writeFileSync(join(dir, '.git', 'index'), 'not an index');
    assert.notEqual(snapshot(dir, run, 'before').status, 0);
  });
});
