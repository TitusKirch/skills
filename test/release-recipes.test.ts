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
