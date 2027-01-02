import assert from 'node:assert/strict';
import {
  execFileSync,
  spawnSync,
  type SpawnSyncReturns
} from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { each, it } from './farm.ts';
import { ROOT } from './helpers.ts';

function withWorktree(
  loop: 'implement' | 'review',
  test: (repo: {
    git: (...args: string[]) => string;
    tree: string;
    lock: (scope: string, cwd?: string) => void;
    remove: (head: string) => SpawnSyncReturns<string>;
  }) => void
) {
  const dir = mkdtempSync(join(tmpdir(), 'worktree cleanup '));
  const clone = join(dir, 'clone');
  const remote = join(dir, 'remote');
  const run = 'cleanup-test';
  const setup = (...args: string[]) =>
    execFileSync('git', args, { stdio: 'pipe' });
  try {
    setup('init', '-q', '--bare', remote);
    setup('init', '-q', '-b', 'main', clone);
    const git = (...args: string[]) =>
      execFileSync('git', args, {
        cwd: clone,
        encoding: 'utf8',
        stdio: 'pipe'
      }).trim();
    git('config', 'user.name', 'Test');
    git('config', 'user.email', 'test@example.com');
    writeFileSync(join(clone, '.gitignore'), 'build/\n');
    git('add', '.gitignore');
    git('commit', '-qm', 'Initial commit');
    git('remote', 'add', 'origin', remote);
    git('push', '-q', 'origin', 'main');
    const tree = join(
      git('rev-parse', '--absolute-git-dir'),
      'tituskirch-skills',
      'work',
      `${loop}-42`
    );
    git('worktree', 'add', '-qb', 'worker', tree);
    const lock = (scope: string, cwd = clone) => {
      execFileSync(
        'sh',
        [join(ROOT, 'scripts/worklock.sh'), 'acquire', scope, run, '42'],
        { cwd }
      );
    };
    const remove = (head: string) =>
      spawnSync(
        'sh',
        [
          join(ROOT, 'scripts/work-loop.sh'),
          'worktree-remove',
          loop,
          '42',
          run,
          head,
          'refs/heads/main'
        ],
        { cwd: clone, encoding: 'utf8' }
      );
    test({ git, tree, lock, remove });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

it('removes a clean implement worktree whose head is contained by the remote and keeps its branch', () => {
  withWorktree('implement', ({ git, tree, lock, remove }) => {
    const head = git('rev-parse', 'worker');
    git('commit', '--allow-empty', '-qm', 'Another commit on main');
    git('push', '-q', 'origin', 'main');
    mkdirSync(join(tree, 'build'));
    writeFileSync(join(tree, 'build', 'cache'), 'ignored');
    lock('tree', tree);
    lock('implement:42');
    const result = remove(head);
    assert.equal(result.status, 0, result.stdout + result.stderr);
    assert.match(result.stdout, /removed/);
    assert.equal(existsSync(tree), false);
    assert.equal(git('rev-parse', 'worker'), head);
  });
});

each(
  'keeps an implement worktree with changes and reports why',
  ['staged', 'unstaged', 'untracked'],
  (change) => {
    withWorktree('implement', ({ git, tree, lock, remove }) => {
      const file = change === 'untracked' ? 'new-file' : '.gitignore';
      writeFileSync(join(tree, file), 'changed\n');
      if (change === 'staged') git('-C', tree, 'add', file);
      lock('tree', tree);
      lock('implement:42');
      const result = remove(git('rev-parse', 'worker'));
      assert.equal(result.status, 1);
      assert.match(result.stdout, /kept .*worktree has uncommitted changes/);
      assert.equal(existsSync(join(tree, file)), true);
    });
  }
);

it('keeps an unpublished head even if a stale remote-tracking ref contains it', () => {
  withWorktree('implement', ({ git, tree, lock, remove }) => {
    git('-C', tree, 'commit', '--allow-empty', '-qm', 'Unpublished work');
    const head = git('rev-parse', 'worker');
    git('update-ref', 'refs/remotes/origin/main', head);
    lock('tree', tree);
    lock('implement:42');
    const result = remove(head);
    assert.equal(result.status, 1);
    assert.match(
      result.stdout,
      /kept .*HEAD not confirmed on origin refs\/heads\/main/
    );
    assert.equal(existsSync(tree), true);
  });
});

each(
  'keeps changes hidden behind Git index flags',
  ['--assume-unchanged', '--skip-worktree'],
  (flag) => {
    withWorktree('implement', ({ git, tree, lock, remove }) => {
      git('-C', tree, 'update-index', flag, '.gitignore');
      const file = join(tree, '.gitignore');
      writeFileSync(file, 'local changes\n');
      assert.equal(git('-C', tree, 'status', '--porcelain'), '');
      lock('tree', tree);
      lock('implement:42');
      const result = remove(git('rev-parse', 'worker'));
      assert.equal(result.status, 1, result.stdout + result.stderr);
      assert.match(result.stdout, /kept .*index flags may hide changes/);
      assert.equal(existsSync(file), true);
    });
  }
);

it('requires the review issue lock to remove a completed review worktree', () => {
  withWorktree('review', ({ git, tree, lock, remove }) => {
    const head = git('rev-parse', 'worker');
    const kept = remove(head);
    assert.equal(kept.status, 1);
    assert.match(kept.stdout, /kept .*issue lock not owned/);
    assert.equal(existsSync(tree), true);
    lock('review:42');
    const removed = remove(head);
    assert.equal(removed.status, 0, removed.stdout + removed.stderr);
    assert.equal(existsSync(tree), false);
  });
});

it('reports an unregistered directory at a derived path and preserves its contents', () => {
  withWorktree('implement', ({ git, tree, remove }) => {
    git('worktree', 'move', tree, `${tree}-relocated`);
    mkdirSync(tree);
    const file = join(tree, 'remnant');
    writeFileSync(file, 'keep');
    const result = remove(git('rev-parse', 'worker'));
    assert.equal(result.status, 1);
    assert.match(result.stdout, /kept .*not a registered worktree/);
    assert.equal(existsSync(file), true);
    assert.equal(existsSync(`${tree}-relocated`), true);
  });
});

it('leaves a foreign T3 checkout and its unpublished files outside a successful sweep', () => {
  withWorktree('implement', ({ git, tree, lock, remove }) => {
    const foreign = join(tree, '..', 't3-sibling');
    git('worktree', 'add', '-qb', 'foreign', foreign);
    const draft = join(foreign, 'draft');
    writeFileSync(draft, 'pending');
    lock('tree', tree);
    lock('implement:42');
    assert.equal(remove(git('rev-parse', 'worker')).status, 0);
    assert.equal(git('-C', foreign, 'status', '--porcelain'), '?? draft');
    assert.equal(existsSync(tree), false);
  });
});

it('keeps a published worktree when Git refuses its removal', () => {
  withWorktree('implement', ({ git, tree, lock, remove }) => {
    git('worktree', 'lock', tree);
    lock('tree', tree);
    lock('implement:42');
    const result = remove(git('rev-parse', 'worker'));
    assert.equal(result.status, 1);
    assert.match(result.stdout, /kept .*git worktree remove refused/);
    assert.equal(existsSync(tree), true);
  });
});
