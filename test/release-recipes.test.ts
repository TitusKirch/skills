// The release skill's "what has landed since the last release?" recipe, run as printed.
//
// It decides whether a missing release pull request is the expected silence of a window
// full of chores or a release that should exist. Read from the nearest tag, a checkpoint
// tag on the release branch hid a feature commit; so the recipe is cut out of the reference
// between its markers and run against the cases that go wrong.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const text = readFileSync(
  join(ROOT, 'skills/repo/release/REFERENCE.md'),
  'utf8'
);
const from = text.indexOf('# release-window:begin');
const to = text.indexOf('# release-window:end');
assert.ok(
  from !== -1 && to > from,
  'the release window recipe lost its markers'
);
const recipe = text.slice(from, to);

/** A remote and a clone of it; `build` makes the history on the remote's `main`. */
function world<T>(
  build: (git: (...args: string[]) => string, dir: string) => void,
  use: (clone: string, remote: string) => T
): T {
  const root = mkdtempSync(join(tmpdir(), 'release-window-'));
  try {
    const seed = join(root, 'seed');
    const remote = join(root, 'remote.git');
    const clone = join(root, 'clone');
    execFileSync('git', ['init', '-q', '-b', 'main', seed]);
    const git = (...args: string[]) =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
        {
          cwd: seed,
          encoding: 'utf8'
        }
      );
    build(git, seed);
    execFileSync('git', ['clone', '-q', '--bare', seed, remote]);
    execFileSync('git', ['clone', '-q', remote, clone]);
    return use(clone, remote);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

const commit = (
  git: (...args: string[]) => string,
  dir: string,
  subject: string,
  manifest?: string
) => {
  if (manifest !== undefined)
    writeFileSync(join(dir, '.release-please-manifest.json'), manifest);
  writeFileSync(join(dir, 'log.txt'), `${subject}\n`, { flag: 'a' });
  git('add', '-A');
  git('commit', '-qm', subject);
};

const window = (cwd: string) =>
  spawnSync('bash', ['-c', `base=main\n${recipe}`], { cwd, encoding: 'utf8' });

describe('the release window starts at the last release, not at the nearest tag', () => {
  it('a checkpoint tag after the release does not hide the feature it sits on', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 0.29.0', '{ ".": "0.29.0" }');
        git('tag', 'v0.29.0');
        commit(git, dir, 'feat: add the thing');
        git('tag', 'internal-checkpoint');
      },
      (clone) => {
        const out = window(clone);
        assert.equal(out.status, 0, out.stderr);
        assert.deepEqual(out.stdout.trim().split('\n'), [
          'feat: add the thing'
        ]);
      }
    );
  });

  it('right after a release the window is empty', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'feat: first');
        commit(git, dir, 'chore(main): release 1.2.0', '{ ".": "1.2.0" }');
        git('tag', 'v1.2.0');
      },
      (clone) => {
        const out = window(clone);
        assert.equal(out.status, 0, out.stderr);
        assert.equal(out.stdout.trim(), '');
      }
    );
  });

  it('a component tag carries the version too', () => {
    world(
      (git, dir) => {
        commit(
          git,
          dir,
          'chore(main): release skills 2.0.0',
          '{ ".": "2.0.0" }'
        );
        git('tag', 'skills-v2.0.0');
        commit(git, dir, 'fix: after');
      },
      (clone) =>
        assert.deepEqual(window(clone).stdout.trim().split('\n'), [
          'fix: after'
        ])
    );
  });

  it('a repo that never released shows its whole history', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'feat: first');
        commit(git, dir, 'feat: second', '{ ".": "0.1.0" }');
      },
      (clone) => {
        const out = window(clone);
        assert.equal(out.status, 0, out.stderr);
        assert.deepEqual(out.stdout.trim().split('\n'), [
          'feat: second',
          'feat: first'
        ]);
      }
    );
  });

  it('a release whose tag is on the remote and not in the checkout stops the reading', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 0.29.0', '{ ".": "0.29.0" }');
        git('tag', 'v0.29.0');
        commit(git, dir, 'feat: add the thing');
      },
      (clone) => {
        execFileSync('git', ['tag', '-d', 'v0.29.0'], { cwd: clone });
        const out = window(clone);
        assert.equal(out.status, 1, out.stdout);
        assert.match(out.stderr, /tagged on the remote but not here/);
        assert.equal(out.stdout, '');
      }
    );
  });

  it('a shallow checkout stops the reading', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 0.29.0', '{ ".": "0.29.0" }');
        git('tag', 'v0.29.0');
        commit(git, dir, 'feat: add the thing');
      },
      (_clone, remote) => {
        const shallow = mkdtempSync(join(tmpdir(), 'release-shallow-'));
        try {
          execFileSync('git', [
            'clone',
            '-q',
            '--depth=1',
            `file://${remote}`,
            shallow
          ]);
          const out = window(shallow);
          assert.equal(out.status, 1, out.stdout);
          assert.match(out.stderr, /shallow/);
        } finally {
          rmSync(shallow, { recursive: true, force: true });
        }
      }
    );
  });
});

const cut = (begin: string, end: string) => {
  const from = text.indexOf(begin);
  const to = text.indexOf(end);
  assert.ok(from !== -1 && to > from, `the recipe lost its markers: ${begin}`);
  return text.slice(from, to);
};
const syncPlan = cut('# release-sync:begin', '# release-sync:end');
const syncPush = cut('# release-sync-push:begin', '# release-sync-push:end');

/** The sync plan for `stages` (nearest the release branch first), one verdict per line. */
const plan = (cwd: string, ...stages: string[]) =>
  spawnSync(
    'bash',
    ['-c', `base=main\nstages='${stages.join('\n')}'\n${syncPlan}`],
    { cwd, encoding: 'utf8' }
  );

const push = (cwd: string, stage: string, to: string) =>
  spawnSync('bash', ['-c', `stage=${stage}\nto=${to}\n${syncPush}`], {
    cwd,
    encoding: 'utf8'
  });

const tip = (remote: string, branch: string) =>
  execFileSync('git', ['rev-parse', branch], {
    cwd: remote,
    encoding: 'utf8'
  }).trim();

/** Work on dev promoted up the chain with merge commits, then the release committed on main. */
const released = (
  git: (...args: string[]) => string,
  dir: string,
  ...earlier: string[]
) => {
  commit(git, dir, 'chore(main): release 1.0.0', '{ ".": "1.0.0" }');
  for (const stage of earlier) git('branch', stage);
  git('checkout', '-q', 'dev');
  commit(git, dir, 'feat: the work');
  let below = 'dev';
  for (const stage of [...earlier.slice(1), 'main']) {
    git('checkout', '-q', stage);
    git(
      'merge',
      '-q',
      '--no-ff',
      '-m',
      `chore: merge ${below} into ${stage}`,
      below
    );
    below = stage;
  }
  commit(git, dir, 'chore(main): release 1.1.0', '{ ".": "1.1.0" }');
};

describe('after the release the earlier stages are fast-forwarded to the release branch', () => {
  it('an integration branch the release left behind is planned as a fast-forward', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 1.0.0', '{ ".": "1.0.0" }');
        git('checkout', '-q', '-b', 'dev');
        commit(git, dir, 'feat: the work');
        git('checkout', '-q', 'main');
        git(
          'merge',
          '-q',
          '--no-ff',
          '-m',
          'chore: merge dev into main',
          'dev'
        );
        commit(git, dir, 'chore(main): release 1.1.0', '{ ".": "1.1.0" }');
      },
      (clone, remote) => {
        const out = plan(clone, 'dev');
        assert.equal(out.status, 0, out.stderr);
        const from = tip(remote, 'dev');
        const to = tip(remote, 'main');
        assert.equal(out.stdout.trim(), `sync dev ${from} ${to} 2`);

        const pushed = push(clone, 'dev', to);
        assert.equal(pushed.status, 0, pushed.stderr);
        assert.equal(tip(remote, 'dev'), to);
        assert.equal(tip(remote, 'main'), to);
      }
    );
  });

  it('a branch already at the release is current, and nothing is planned', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 1.1.0', '{ ".": "1.1.0" }');
        git('branch', 'dev');
      },
      (clone) => {
        const out = plan(clone, 'dev');
        assert.equal(out.status, 0, out.stderr);
        assert.equal(out.stdout.trim(), 'current dev');
      }
    );
  });

  it('work that landed while the release was open skips the sync and moves nothing', () => {
    world(
      (git, dir) => {
        commit(git, dir, 'chore(main): release 1.0.0', '{ ".": "1.0.0" }');
        git('branch', 'dev');
        commit(git, dir, 'chore(main): release 1.1.0', '{ ".": "1.1.0" }');
        git('checkout', '-q', 'dev');
        commit(git, dir, 'feat: landed meanwhile');
        git('checkout', '-q', 'main');
      },
      (clone, remote) => {
        const dev = tip(remote, 'dev');
        const main = tip(remote, 'main');
        const out = plan(clone, 'dev');
        assert.equal(out.status, 0, out.stderr);
        assert.equal(out.stdout.trim(), 'skip dev diverged 1');
        assert.equal(tip(remote, 'dev'), dev);
        assert.equal(tip(remote, 'main'), main);
      }
    );
  });

  it('a chain syncs edge by edge, nearest the release branch first', () => {
    world(
      (git, dir) => released(git, dir, 'dev', 'staging'),
      (clone, remote) => {
        const out = plan(clone, 'staging', 'dev');
        assert.equal(out.status, 0, out.stderr);
        const to = tip(remote, 'main');
        assert.deepEqual(out.stdout.trim().split('\n'), [
          `sync staging ${tip(remote, 'staging')} ${to} 2`,
          `sync dev ${tip(remote, 'dev')} ${to} 3`
        ]);
      }
    );
  });

  it('a stage that cannot fast-forward leaves every stage below it where it is', () => {
    world(
      (git, dir) => {
        released(git, dir, 'dev', 'staging');
        git('checkout', '-q', 'staging');
        commit(git, dir, 'fix: only on staging');
        git('checkout', '-q', 'main');
      },
      (clone) => {
        const out = plan(clone, 'staging', 'dev');
        assert.equal(out.status, 0, out.stderr);
        assert.deepEqual(out.stdout.trim().split('\n'), [
          'skip staging diverged 1',
          'skip dev not reached'
        ]);
      }
    );
  });

  it('a branch that moved after the plan refuses the push instead of being overwritten', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (clone, remote) => {
        const to = tip(remote, 'main');
        const racer = mkdtempSync(join(tmpdir(), 'release-racer-'));
        try {
          execFileSync('git', ['clone', '-q', '-b', 'dev', remote, racer]);
          writeFileSync(join(racer, 'race.txt'), 'race\n');
          execFileSync('git', ['add', '-A'], { cwd: racer });
          execFileSync(
            'git',
            [
              '-c',
              'user.name=t',
              '-c',
              'user.email=t@example.invalid',
              'commit',
              '-qm',
              'feat: raced'
            ],
            { cwd: racer }
          );
          execFileSync('git', ['push', '-q', 'origin', 'dev'], { cwd: racer });
          const raced = tip(remote, 'dev');

          const pushed = push(clone, 'dev', to);
          assert.notEqual(pushed.status, 0, pushed.stdout);
          assert.equal(tip(remote, 'dev'), raced);
        } finally {
          rmSync(racer, { recursive: true, force: true });
        }
      }
    );
  });

  it('a shallow checkout stops the plan', () => {
    world(
      (git, dir) => released(git, dir, 'dev'),
      (_clone, remote) => {
        const shallow = mkdtempSync(join(tmpdir(), 'release-shallow-'));
        try {
          execFileSync('git', [
            'clone',
            '-q',
            '--depth=1',
            '--no-single-branch',
            `file://${remote}`,
            shallow
          ]);
          const out = plan(shallow, 'dev');
          assert.equal(out.status, 1, out.stdout);
          assert.match(out.stderr, /shallow/);
          assert.equal(out.stdout, '');
        } finally {
          rmSync(shallow, { recursive: true, force: true });
        }
      }
    );
  });
});
