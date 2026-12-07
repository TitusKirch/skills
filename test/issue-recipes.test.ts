// The recipes `issue` prints for the local and the GitLab tracker, run as printed, and the
// GitLab one it shares with `pull-request`.
//
// In a bare clone with linked worktrees the first worktree record is the bare repository, and
// the local create filed its issue inside it, where no checkout sees it. The GitLab drivers
// passed a description as `"$(cat file)"`, which drops the last newlines and sends an empty
// text for a file that cannot be read.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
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
});

describe('a GitLab description is sent as it was written', () => {
  for (const path of [
    'skills/work/issue/trackers/gitlab.md',
    'skills/repo/pull-request/REFERENCE.md'
  ]) {
    const send = (f: string) =>
      spawnSync(
        'sh',
        [
          '-c',
          `glab() { for last; do :; done; printf 'sent:%s' "$last"; }\n${cut(path, 'glab-description')}\nglab --description "\${body%x}"`
        ],
        { encoding: 'utf8', env: { ...process.env, f } }
      );

    it(`${path}: the last newlines arrive, an unreadable file sends nothing`, () => {
      const f = join(scratch(), 'body.md');
      const body = '## Problem\n\n```\ncode\n```\n\n';
      writeFileSync(f, body);
      assert.equal(send(f).stdout, `sent:${body}`);
      const missing = send(`${f}.missing`);
      assert.equal(missing.status, 1);
      assert.equal(missing.stdout, '');
    });

    it(`${path}: every printed --description uses it`, () => {
      const text = read(path);
      assert.match(text, /--description "\$\{body%x\}"/);
      assert.doesNotMatch(text, /--description "\$\(/);
    });
  }
});
