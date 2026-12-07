// The search `handoff` prints for a note that is not in the tree, run as printed: the work and its
// note sit on whatever branch carried them, and another machine starts on the default one.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const text = readFileSync(join(ROOT, 'skills/work/handoff/SKILL.md'), 'utf8');
const recipe = text.split('# remote-notes\n')[1]?.split('```')[0] ?? '';

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A clone of `main` alone, its remote holding these notes by branch. */
function clone(notes: Record<string, string[]>) {
  const root = mkdtempSync(join(tmpdir(), 'handoff-'));
  dirs.push(root);
  const run = (cwd: string, command: string, args: string[]) =>
    spawnSync(command, args, { cwd, encoding: 'utf8' });
  const git = (cwd: string, ...args: string[]) => {
    const done = run(cwd, 'git', args);
    assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
  };
  const remote = join(root, 'remote');
  mkdirSync(remote);
  git(remote, 'init', '-q', '-b', 'main');
  git(remote, 'config', 'user.name', 't');
  git(remote, 'config', 'user.email', 't@example.invalid');
  git(remote, 'config', 'commit.gpgsign', 'false');
  mkdirSync(join(remote, 'sub'));
  writeFileSync(join(remote, 'sub/a'), 'a\n');
  git(remote, 'add', '-A');
  git(remote, 'commit', '-qm', 'init');
  for (const [branch, files] of Object.entries(notes)) {
    git(remote, 'checkout', '-qb', branch, 'main');
    mkdirSync(join(remote, '.agents/handoffs'), { recursive: true });
    for (const file of files)
      writeFileSync(join(remote, '.agents/handoffs', file), '---\n');
    git(remote, 'add', '-A');
    git(remote, 'commit', '-qm', branch);
  }
  git(remote, 'checkout', '-q', 'main');
  // A single-branch clone, whose plain fetch would never see the others.
  git(root, 'clone', '-q', '--single-branch', `file://${remote}`, 'work');
  return (cwd = 'work') => {
    const done = run(join(root, cwd), 'sh', ['-c', recipe]);
    return {
      status: done.status,
      lines: done.stdout.split('\n').filter(Boolean)
    };
  };
}

describe('a note that is not in the tree is looked for on every branch of the remote', () => {
  it('finds it on a feature branch and on a handoff branch, from anywhere in the repo', () => {
    const find = clone({
      'feat/auth': ['0003-auth.md'],
      'handoff/0004-flaky': ['0004-flaky.md']
    });
    const found = {
      status: 0,
      lines: [
        'refs/remotes/origin/feat/auth:.agents/handoffs/0003-auth.md',
        'refs/remotes/origin/handoff/0004-flaky:.agents/handoffs/0004-flaky.md'
      ]
    };
    assert.deepEqual(find(), found);
    assert.deepEqual(find('work/sub'), found);
  });

  it('none is exit 1, and a remote that cannot be read is not none', () => {
    assert.deepEqual(clone({})(), { status: 1, lines: [] });
    const find = clone({ 'feat/auth': ['0003-auth.md'] });
    const work = join(dirs.at(-1) as string, 'work');
    spawnSync('git', ['remote', 'set-url', 'origin', join(work, 'gone')], {
      cwd: work
    });
    const failed = find();
    assert.deepEqual(failed.lines, []);
    assert.ok((failed.status ?? 0) > 1, `exit ${failed.status}`);
  });
});
