// The recipes `issue` prints for the local and the GitLab tracker, run as printed, and the
// GitLab one it shares with `pull-request`.
//
// In a bare clone with linked worktrees the first worktree record is the bare repository, and
// the local create filed its issue inside it, where no checkout sees it. The GitLab drivers
// passed a description as `"$(cat file)"`, which drops the last newlines and is empty for a
// file that cannot be read; glab leaves an empty one out and reports success. And a create on an
// older feature branch numbered the issue by that branch's copy of the store.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
const cut = (path: string, name: string) => {
  const text = read(path);
  const from = text.indexOf(`# ${name}:begin`);
  const to = text.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `${path} lost its ${name} markers`);
  return text.slice(from, to);
};

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});
const scratch = () => {
  const dir = mkdtempSync(join(tmpdir(), 'issue-recipes-'));
  dirs.push(dir);
  return dir;
};

describe('a local issue is filed where a checkout sees it', () => {
  const create = cut('skills/work/issue/trackers/local.md', 'local-create');
  const git = (cwd: string, ...args: string[]) => {
    const done = spawnSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
      { cwd, encoding: 'utf8' }
    );
    assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
  };
  /** A repository with one commit, a linked worktree of it, and a bare clone with one. */
  const world = () => {
    const root = scratch();
    const main = join(root, 'main');
    const bare = join(root, 'tracker.git');
    git(root, 'init', '-q', '-b', 'dev', main);
    git(main, 'commit', '-q', '--allow-empty', '-m', 'chore: initial');
    git(main, 'worktree', 'add', '-q', '-b', 'side', join(root, 'linked'));
    git(root, 'clone', '-q', '--bare', main, bare);
    git(bare, 'worktree', 'add', '-q', join(root, 'of-bare'), 'dev');
    writeFileSync(join(root, 'draft.md'), '---\ntitle: x\n---\n');
    return { root, main, bare };
  };
  const file = (root: string, cwd: string, resolved = '{}') =>
    spawnSync('sh', ['-c', create], {
      cwd: join(root, cwd),
      encoding: 'utf8',
      env: {
        ...process.env,
        resolved,
        slug: 'example',
        draft: join(root, 'draft.md')
      }
    });

  it('from a linked worktree it lands in the main working tree', () => {
    const { root, main } = world();
    const done = file(root, 'linked');
    assert.equal(done.status, 0, done.stderr);
    assert.ok(existsSync(join(main, '.agents/issues/0001-example.md')));
  });

  it('in a worktree of a bare repository it stops and writes nothing', () => {
    const { root, bare } = world();
    const done = file(root, 'of-bare');
    assert.equal(done.status, 1, done.stdout);
    assert.match(done.stderr, /no main working tree/);
    assert.ok(!existsSync(join(bare, '.agents')));
    assert.ok(!existsSync(join(root, 'of-bare', '.agents')));
  });

  it('an absolute store needs no main working tree', () => {
    const { root } = world();
    const store = join(root, 'store');
    const done = file(
      root,
      'of-bare',
      JSON.stringify({ issue: { local: { dir: store } } })
    );
    assert.equal(done.status, 0, done.stderr);
    assert.ok(existsSync(join(store, '0001-example.md')));
  });

  describe('where the main working tree is on another branch than the issues', () => {
    /** `dev` holds 0001 and 0002; `feature`, checked out, was cut when the store ended at 0001. */
    const behind = () => {
      const w = world();
      const store = join(w.main, '.agents/issues');
      const add = (name: string) => {
        mkdirSync(store, { recursive: true });
        writeFileSync(join(store, name), '---\ntitle: x\n---\n');
        git(w.main, 'add', '-A');
        git(w.main, 'commit', '-q', '-m', `chore: file ${name}`);
      };
      add('0001-first.md');
      git(w.main, 'branch', 'feature');
      add('0002-export.md');
      git(w.main, 'switch', '-q', 'feature');
      return { ...w, store };
    };
    const config = (dir?: string) =>
      JSON.stringify({
        pr: { base: 'dev' },
        ...(dir && { issue: { local: { dir } } })
      });

    it('it stops before a number is taken, from a linked worktree too', () => {
      const { root, store } = behind();
      for (const cwd of ['main', 'linked']) {
        const done = file(root, cwd, config());
        assert.equal(done.status, 1, done.stdout);
        assert.match(done.stderr, /is on feature, the issues are kept on dev/);
      }
      assert.deepEqual(readdirSync(store), ['0001-first.md']);
    });

    it("without pr.base, origin's default branch is the one", () => {
      const { root, main, store } = behind();
      git(
        main,
        'symbolic-ref',
        'refs/remotes/origin/HEAD',
        'refs/remotes/origin/dev'
      );
      for (const resolved of ['{}', '{"pr":false}']) {
        assert.equal(file(root, 'main', resolved).status, 1);
        assert.deepEqual(readdirSync(store), ['0001-first.md']);
      }
    });

    it('on the right branch the issue gets the next number', () => {
      const { root, main, store } = behind();
      git(main, 'switch', '-q', 'dev');
      for (const cwd of ['main', 'linked']) {
        const done = file(root, cwd, config());
        assert.equal(done.status, 0, done.stderr);
      }
      assert.deepEqual(readdirSync(store), [
        '0001-first.md',
        '0002-export.md',
        '0003-example.md',
        '0004-example.md'
      ]);
    });

    it('a repository without a commit files its first issue', () => {
      const { root } = world();
      git(root, 'init', '-q', '-b', 'dev', join(root, 'fresh'));
      const done = file(root, 'fresh', config());
      assert.equal(done.status, 0, done.stderr);
    });

    it('a store outside the repository is the same on every branch', () => {
      const { root } = behind();
      for (const dir of [join(root, 'absolute'), '../beside']) {
        const done = file(root, 'main', config(dir));
        assert.equal(done.status, 0, done.stderr);
      }
      for (const store of ['absolute', 'beside'])
        assert.ok(existsSync(join(root, store, '0001-example.md')), store);
    });
  });

  it('outside a repository an absolute store gets no issue either', () => {
    const { root } = world();
    const store = join(root, 'store');
    const done = file(
      root,
      '.',
      JSON.stringify({ issue: { local: { dir: store } } })
    );
    assert.notEqual(done.status, 0);
    assert.ok(!existsSync(store));
  });
});

describe('a GitLab description is sent as it was written', () => {
  for (const [path, sends] of [
    ['skills/work/issue/trackers/gitlab.md', 1],
    ['skills/repo/pull-request/REFERENCE.md', 2]
  ] as const) {
    // The argument of every printed call, placeholders (`<d>`, `…`) left out.
    const args = [...read(path).matchAll(/--description ("[^"\n]*")/g)].map(
      (match) => match[1] ?? ''
    );
    const send = (arg: string, f: string) =>
      spawnSync(
        'sh',
        [
          '-c',
          `glab() { for last; do :; done; printf 'sent:%s' "$last"; }\n${cut(path, 'glab-description')}\nglab --description ${arg}`
        ],
        { encoding: 'utf8', env: { ...process.env, f } }
      );

    it(`${path}: every printed call sends the file with its last newlines`, () => {
      assert.equal(args.length, sends);
      const f = join(scratch(), 'body.md');
      const body = '## Problem\n\n```\ncode\n```\n\n';
      writeFileSync(f, body);
      for (const arg of args) assert.equal(send(arg, f).stdout, `sent:${body}`);
    });

    it(`${path}: an unreadable and an empty file send nothing`, () => {
      const f = join(scratch(), 'body.md');
      writeFileSync(f, '');
      for (const file of [f, `${f}.missing`]) {
        const done = send(args[0] ?? '', file);
        assert.equal(done.status, 1, file);
        assert.equal(done.stdout, '');
        assert.match(done.stderr, /nothing sent/);
      }
    });
  }

  it('no glab list is given a --state, which it does not know', () => {
    assert.doesNotMatch(
      read('skills/repo/pull-request/REFERENCE.md'),
      /glab mr list[^`\n]*--state/
    );
  });
});
