// The one way a skill refreshes a base, against the repository states that broke the printed
// fetches: a configured mapping moved an unpushed local branch, a branch named `origin/dev` was
// read in place of the fetched one, and a stale tracking ref kept Git from writing a live one.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const box = mkdtempSync(join(tmpdir(), 'fetch-base-'));
after(() => rmSync(box, { recursive: true, force: true }));
const identity = ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid'];
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', [...identity, ...args], {
    cwd,
    encoding: 'utf8',
    stdio: ['ignore', 'pipe', 'ignore']
  }).trim();

const seed = join(box, 'seed');
git(box, 'init', '-q', '-b', 'main', seed);
git(seed, 'commit', '-q', '--allow-empty', '-m', 'start');
const start = git(seed, 'rev-parse', 'HEAD');
/** A commit no ref names, for tips that differ per place. */
const made = (cwd: string, subject: string) =>
  git(cwd, 'commit-tree', '-p', start, '-m', subject, `${start}^{tree}`);

type World = {
  origin: string;
  dir: string;
  here: (...args: string[]) => string;
  there: (...args: string[]) => string;
  run: (...args: string[]) => { status: number | null; out: string };
};
let count = 0;
/** A clone on `feature`, whose `main` holds an unpushed commit. The remote moved on since. */
function world(clone: string[] = []): World {
  const at = join(box, String((count += 1)));
  const origin = `${at}.git`;
  const dir = `${at}-clone`;
  git(box, 'clone', '-q', '--bare', seed, origin);
  git(origin, 'branch', 'dev', start);
  git(box, 'clone', '-q', ...clone, `file://${origin}`, dir);
  const here = (...args: string[]) => git(dir, ...args);
  const there = (...args: string[]) => git(origin, ...args);
  here('switch', '-q', '-c', 'feature');
  here('branch', '-f', 'main', made(dir, 'unpushed'));
  writeFileSync(join(dir, '.git/FETCH_HEAD'), 'of another task\n');
  for (const name of ['main', 'dev'])
    there('update-ref', `refs/heads/${name}`, made(origin, `remote ${name}`));
  there('tag', 'theirs', 'dev');
  const run = (...args: string[]) => {
    const done = spawnSync(
      'sh',
      [join(ROOT, 'scripts/fetch-base.sh'), ...args],
      { cwd: dir, encoding: 'utf8' }
    );
    return { status: done.status, out: done.stdout.trim() || done.stderr };
  };
  return { origin, dir, here, there, run };
}
/** The remote answers `calls` times and is gone after that. */
function lose({ dir, here }: World, calls: number) {
  const count = `${dir}.calls`;
  writeFileSync(count, '');
  writeFileSync(
    `${dir}.sh`,
    `printf x >> '${count}'\n[ "$(wc -c < '${count}')" -le ${calls} ] || exit 1\nexec git-upload-pack "$@"\n`
  );
  here('config', 'remote.origin.uploadpack', `sh '${dir}.sh'`);
}
/** What belongs to the user: refs outside the tracking namespace, HEAD, the last fetch, config. */
const own = ({ dir, here }: World) => [
  readFileSync(join(dir, '.git/FETCH_HEAD'), 'utf8'),
  here('for-each-ref', 'refs/heads', 'refs/tags', 'refs/keep'),
  here('rev-parse', '--symbolic-full-name', 'HEAD'),
  here('rev-parse', 'HEAD'),
  here('worktree', 'list', '--porcelain'),
  here('config', '--local', '--list')
];

const states: {
  state: string;
  clone?: string[];
  prepare?: (w: World) => void;
  args?: string[];
  base?: string;
  gone?: string[];
  kept?: string[];
}[] = [
  { state: 'an ordinary clone' },
  {
    state: 'a second mapping onto local branches',
    prepare: ({ here }) => {
      here('branch', 'dev', 'main');
      for (const name of ['main', 'dev'])
        here(
          'config',
          '--add',
          'remote.origin.fetch',
          `+refs/heads/${name}:refs/heads/${name}`
        );
    }
  },
  {
    state: 'a mirror mapping',
    prepare: ({ here }) => {
      here('branch', 'dev', 'main');
      here('config', 'remote.origin.fetch', '+refs/*:refs/*');
      here('config', 'remote.origin.mirror', 'true');
      here('config', 'remote.origin.tagOpt', '--tags');
    }
  },
  {
    state: 'a local branch, its settings and a tag named like the tracking ref',
    prepare: ({ here, there }) => {
      here('branch', 'origin/dev', 'main');
      here('config', 'branch.origin/dev.remote', '.');
      here('tag', 'origin/dev', 'main');
      there('branch', '-m', 'dev', 'dev/stable');
      there('symbolic-ref', 'HEAD', 'refs/heads/dev/stable');
    },
    base: 'dev/stable',
    gone: ['dev']
  },
  {
    state: 'a tracking ref that points at a local branch',
    prepare: ({ here }) => {
      here('branch', 'dev', 'main');
      here('symbolic-ref', 'refs/remotes/origin/dev', 'refs/heads/dev');
    }
  },
  {
    state: 'a stale child of the new base',
    prepare: ({ here }) => {
      here('update-ref', '-d', 'refs/remotes/origin/dev');
      here('update-ref', 'refs/remotes/origin/dev/team/a', 'main');
      here('update-ref', 'refs/remotes/origin/develop', 'main');
    },
    gone: ['dev/team/a'],
    kept: ['develop']
  },
  {
    state: 'a stale parent of a named base',
    prepare: ({ there }) => there('branch', '-m', 'dev', 'dev/a/b'),
    args: ['dev/a/b'],
    base: 'dev/a/b',
    gone: ['dev']
  },
  {
    state: 'stale conflicts beside every branch, and refs that only look stale',
    prepare: ({ here, there }) => {
      here('update-ref', 'refs/remotes/origin/layer', 'main');
      here('update-ref', 'refs/remotes/origin/pr/7', 'main');
      here('update-ref', 'refs/remotes/origin/retired', 'main');
      here('config', 'fetch.prune', 'true');
      here('config', 'fetch.pruneTags', 'true');
      here('tag', 'mine', 'main');
      there('branch', 'layer/one', 'dev');
    },
    args: ['', '*'],
    gone: ['layer'],
    kept: ['pr/7', 'retired', 'layer/one', 'main']
  },
  {
    state: 'a dev that was deleted on the remote',
    prepare: ({ there }) => {
      there('branch', '-m', 'main', 'trunk');
      there('symbolic-ref', 'HEAD', 'refs/heads/trunk');
      there('branch', '-D', 'dev');
    },
    base: 'trunk',
    gone: ['dev'],
    kept: ['main']
  },
  {
    state: 'several remotes',
    prepare: ({ dir, here }) => {
      here('remote', 'add', 'fork', join(dir, '../nowhere.git'));
      here('update-ref', 'refs/remotes/fork/dev/a', 'main');
      here('config', 'checkout.defaultRemote', 'fork');
    }
  },
  {
    state: 'a single-branch clone',
    clone: ['--single-branch', '-b', 'main'],
    kept: ['main']
  },
  { state: 'a shallow clone', clone: ['--depth', '1'] },
  {
    state: 'a detached HEAD',
    prepare: ({ here }) => here('switch', '-q', '--detach', 'main')
  },
  {
    state: 'the base checked out in another worktree',
    prepare: ({ dir, here }) => {
      here('worktree', 'add', '-q', '-b', 'dev', `${dir}-linked`, 'main');
      here(
        'config',
        '--add',
        'remote.origin.fetch',
        '+refs/heads/dev:refs/heads/dev'
      );
    }
  }
];

describe('a base is refreshed without touching anything local', () => {
  for (const { state, clone, prepare, args = [], ...want } of states)
    it(state, () => {
      const w = world(clone);
      prepare?.(w);
      const { base = 'dev', gone = [], kept = [] } = want;
      const before = own(w);
      const tip = w.there('rev-parse', `refs/heads/${base}`);
      assert.deepEqual(w.run('origin', ...args), {
        status: 0,
        out: `${tip} ${base}`
      });
      assert.deepEqual(own(w), before);
      const tracked = w
        .here(
          'for-each-ref',
          '--format=%(refname:strip=3)',
          'refs/remotes/origin'
        )
        .split('\n');
      assert.equal(w.here('rev-parse', `refs/remotes/origin/${base}`), tip);
      for (const name of gone) assert.ok(!tracked.includes(name), name);
      for (const name of kept) assert.ok(tracked.includes(name), name);
    });
});

describe('a base that cannot be refreshed', () => {
  const tracking = ({ here }: World) => here('for-each-ref', 'refs/remotes');

  it('is no base when the remote lacks the named one, whatever is cached', () => {
    const w = world();
    w.there('branch', '-m', 'dev', 'dev/stable');
    const before = tracking(w);
    assert.deepEqual(w.run('origin', 'dev'), {
      status: 1,
      out: 'dev is not on origin\n'
    });
    assert.equal(tracking(w), before);
  });

  it('is told apart from a remote that cannot be read', () => {
    const w = world();
    const before = tracking(w);
    w.here('remote', 'set-url', 'origin', join(box, 'nowhere.git'));
    assert.equal(w.run('origin', 'dev').status, 3);
    assert.equal(w.run('origin').status, 3);
    assert.equal(tracking(w), before);
  });

  // Listing the branches and fetching one are two connections. Either can be lost.
  for (const { state, args = [], prepare, base = 'dev', copy = true } of [
    { state: 'a named base', args: ['dev'] },
    { state: 'a detected dev' },
    {
      state: 'the default branch, after dev was deleted',
      prepare: ({ there }: World) => there('branch', '-D', 'dev'),
      base: 'main'
    },
    {
      state: 'a dev this clone never fetched',
      prepare: ({ here }: World) =>
        here('branch', '-q', '-d', '-r', 'origin/dev'),
      copy: false
    }
  ])
    it(`names ${state} and keeps its last copy when the transfer is lost`, () => {
      const w = world();
      prepare?.(w);
      const cached = `refs/remotes/origin/${base}`;
      const before = w.here('for-each-ref', cached);
      lose(w, 1);
      // No commit comes with it, so nobody takes the old copy for a fetched one.
      assert.deepEqual(w.run('origin', ...args), { status: 3, out: base });
      assert.equal(w.here('for-each-ref', cached), before);
      assert.equal(before !== '', copy);
    });

  it('is missing, not offline, when the branch goes away before the transfer', () => {
    const w = world();
    w.here('config', 'remote.origin.uploadpack', `sh '${w.dir}.sh'`);
    writeFileSync(
      `${w.dir}.sh`,
      `git-upload-pack "$@"; git -C '${w.origin}' branch -q -m dev retired 2>/dev/null; :\n`
    );
    assert.equal(w.run('origin', 'dev').status, 1);
  });

  it('is not offline when a tracking ref cannot be written', () => {
    const w = world();
    writeFileSync(join(w.dir, '.git/refs/remotes/origin/dev.lock'), '');
    assert.deepEqual(w.run('origin'), { status: 4, out: 'dev' });
  });

  it('is no guess when the remote has neither dev nor a default branch', () => {
    const w = world();
    w.there('branch', '-D', 'dev');
    w.there('update-ref', '--no-deref', 'HEAD', 'main');
    assert.equal(w.run('origin').status, 1);
  });
});
