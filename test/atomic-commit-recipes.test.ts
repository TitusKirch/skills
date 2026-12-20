// The recipes `atomic-commit` prints, run as printed.
//
// Three of them were wrong in ways no reading catches. The convention cache looked for the
// commitlint config with two globs on one line, which zsh refuses outright when either
// matches nothing — so a repo with `commitlint.config.js` and no `.commitlintrc*` had "no
// config". The same cache never aged what it had read off the history. The header limit
// was written down as 72 where the preset enforces 100. And the hunk recipe committed with
// a plain `git commit`, which takes the whole index — somebody else's staged hunk with it.
// Its replacement did the same from a subdirectory, where `git apply` skips what is outside,
// and un-staged the rest of somebody's staging once a part of it was approved and committed.
// Runs in two linked worktrees kept their patches in one place and restored each other's
// staging, and a group committed while a merge was pending finished that merge.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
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

const read = (path: string) => readFileSync(join(ROOT, path), 'utf8');
const reference = read('skills/repo/atomic-commit/REFERENCE.md');
const recipe = (name: string, text = reference) => {
  const from = text.indexOf(`# ${name}:begin`);
  const to = text.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return text.slice(from, to);
};

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A repository with one commit, and a helper that runs git in it. */
function repository(prefix: string) {
  const dir = mkdtempSync(join(tmpdir(), prefix));
  dirs.push(dir);
  const git = (...args: string[]) => {
    const done = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    return `${done.stdout}${done.stderr}`;
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  return { dir, git };
}

const has = (shell: string) =>
  spawnSync(shell, ['-c', 'true'], { encoding: 'utf8' }).status === 0;

describe('the convention cache finds the config and ages what it read off the history', () => {
  const cache = recipe('convention-cache');
  const run = (dir: string, shell = 'sh') => {
    const done = spawnSync(shell, ['-c', cache], {
      cwd: dir,
      encoding: 'utf8'
    });
    return { said: done.stdout.trim(), err: done.stderr, status: done.status };
  };
  const stored = (dir: string) =>
    join(dir, '.git', 'tituskirch-skills', 'conventions');
  /** What `cksum` says about a file — the hash the recipe stores. */
  const sum = (path: string) =>
    spawnSync('cksum', [path], { encoding: 'utf8' }).stdout.split(' ')[0];
  const store = (dir: string, age: number, hash: string) => {
    mkdirSync(join(dir, '.git', 'tituskirch-skills'), { recursive: true });
    writeFileSync(
      stored(dir),
      `detected_at=${Math.floor(Date.now() / 1000) - age}\ncommitlint_hash=${hash}\nscope_vocab=api web\n`
    );
  };
  const DAY = 86400;

  it('finds one config family where the other does not exist — under zsh too', (t) => {
    const { dir } = repository('cache-zsh-');
    writeFileSync(join(dir, 'commitlint.config.js'), 'export default {};\n');
    store(dir, 60, sum(join(dir, 'commitlint.config.js')) as string);
    assert.equal(run(dir).said, 'rules=hit history=hit');
    if (!has('zsh')) return t.skip('zsh is not installed');
    const zsh = run(dir, 'zsh');
    assert.equal(zsh.said, 'rules=hit history=hit', zsh.err);
    assert.doesNotMatch(zsh.err, /no matches found/);
  });

  it('finds a dotfile config where no commitlint.config.* exists', () => {
    const { dir } = repository('cache-rc-');
    writeFileSync(join(dir, '.commitlintrc.json'), '{}\n');
    store(dir, 60, sum(join(dir, '.commitlintrc.json')) as string);
    assert.equal(run(dir).said, 'rules=hit history=hit');
  });

  it('keeps the rules and drops the history sample once that is three days old', () => {
    const { dir } = repository('cache-age-');
    writeFileSync(join(dir, 'commitlint.config.js'), 'export default {};\n');
    store(dir, 4 * DAY, sum(join(dir, 'commitlint.config.js')) as string);
    // The scope history may have changed with any commit since; the config file has not.
    assert.equal(run(dir).said, 'rules=hit history=miss');
  });

  it('drops both when the config changed', () => {
    const { dir } = repository('cache-changed-');
    writeFileSync(join(dir, 'commitlint.config.js'), 'export default {};\n');
    store(dir, 60, '1');
    assert.equal(run(dir).said, 'rules=miss history=miss');
  });

  it('has no rules to reuse without a config, and a history sample for three days', () => {
    const { dir } = repository('cache-none-');
    store(dir, 60, 'none');
    assert.equal(run(dir).said, 'rules=miss history=hit');
    store(dir, 4 * DAY, 'none');
    assert.equal(run(dir).said, 'rules=miss history=miss');
  });

  it('misses twice where nothing is cached', () => {
    const { dir } = repository('cache-empty-');
    assert.equal(run(dir).said, 'rules=miss history=miss');
  });

  it('is the same recipe in pull-request, which shares the cache', () => {
    assert.equal(
      recipe('convention-cache', read('skills/repo/pull-request/REFERENCE.md')),
      cache
    );
  });
});

describe('the limits are the ones the hook enforces', () => {
  it('asks commitlint for the effective config', () => {
    const done = spawnSync('sh', ['-c', recipe('effective-commitlint')], {
      cwd: ROOT,
      encoding: 'utf8'
    });
    const rules = JSON.parse(done.stdout);
    // This repo extends @commitlint/config-conventional and overrides nothing.
    assert.equal(rules.header, 100);
    assert.equal(rules.body, 100);
    assert.ok(rules.types.includes('feat'));
    assert.equal(rules.scopes, null);
  });

  it('an 80-character header passes the hook', () => {
    const header = `fix(atomic-commit): ${'x'.repeat(60)}`;
    assert.equal(header.length, 80);
    const done = spawnSync(
      join(ROOT, 'node_modules', '.bin', 'commitlint'),
      [],
      { cwd: ROOT, encoding: 'utf8', input: `${header}\n` }
    );
    assert.equal(done.status, 0, done.stdout + done.stderr);
  });

  it('distinguishes a scope requirement from the allowed names', () => {
    const { dir } = repository('commitlint-scope-');
    const bin = join(dir, 'node_modules', '.bin');
    const cli = join(ROOT, 'node_modules', '.bin', 'commitlint');
    mkdirSync(bin, { recursive: true });
    writeFileSync(
      join(bin, 'commitlint'),
      '#!/bin/sh\nexec "$TEST_COMMITLINT" "$@"\n',
      {
        mode: 0o755
      }
    );
    writeFileSync(
      join(dir, '.commitlintrc.json'),
      JSON.stringify({
        rules: {
          'scope-empty': [2, 'never'],
          'scope-enum': [2, 'always', ['api']]
        }
      })
    );
    const done = spawnSync('sh', ['-c', recipe('effective-commitlint')], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, TEST_COMMITLINT: cli }
    });
    assert.equal(done.status, 0, done.stderr);
    const rules = JSON.parse(done.stdout);
    assert.deepEqual(rules.scopeEmpty, [2, 'never']);
    assert.deepEqual(rules.scopes, ['api']);
  });

  it('no file of the two skills still names 72 as the limit', () => {
    for (const path of [
      'skills/repo/atomic-commit/SKILL.md',
      'skills/repo/atomic-commit/REFERENCE.md',
      'skills/repo/pull-request/SKILL.md',
      'skills/repo/pull-request/REFERENCE.md'
    ])
      assert.doesNotMatch(
        read(path),
        /header ≤ 72|header_max_length=72|72 under config-conventional/,
        path
      );
  });
});

/** The directory a run makes for its patches and its message, by the printed command. */
const runDir = (cwd: string) => {
  const done = spawnSync('sh', ['-c', recipe('run-dir')], {
    cwd,
    encoding: 'utf8'
  });
  assert.equal(done.status, 0, done.stderr);
  return done.stdout.trim();
};

describe('a pending merge is not finished by a group', () => {
  const skill = read('skills/repo/atomic-commit/SKILL.md');
  const survey = skill.slice(
    skill.indexOf('### 2. '),
    skill.indexOf('### 3. ')
  );
  const check = survey.match(/`(git rev-parse [^`]*MERGE_HEAD)`/)?.[1];
  const pending = (dir: string) => {
    assert.ok(check, 'nothing looks for a pending merge before the plan');
    return spawnSync('sh', ['-c', check], { cwd: dir, encoding: 'utf8' })
      .stdout;
  };

  it('is seen before anything is staged or planned, and only while it is pending', () => {
    const { dir, git } = repository('merge-pending-');
    const settings = (value: string) =>
      writeFileSync(join(dir, 'settings'), `${value}\n`);
    settings('one');
    git('add', '-A');
    git('commit', '-q', '-m', 'chore: initial');
    git('switch', '-q', '-c', 'feature');
    settings('two');
    writeFileSync(join(dir, 'feature.txt'), 'new\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'feat: two');
    git('switch', '-q', 'main');
    settings('three');
    assert.equal(pending(dir), '', 'an ordinary run');
    git('commit', '-q', '-a', '-m', 'feat: three');
    git('merge', 'feature');
    settings('both');
    git('add', 'settings');
    assert.equal(pending(dir), git('rev-parse', 'feature'));
    git('commit', '-q', '--no-edit');
    assert.equal(pending(dir), '', 'the merge is finished');
  });

  it('stops a plan-only run too', () => {
    assert.match(
      survey,
      /A pending merge stops the run here\*\*, plan-only too/
    );
  });
});

describe("a commit beside somebody else's staging", () => {
  const beside = recipe('beside-staging');
  const LINES = Array.from({ length: 30 }, (_, i) => `const v${i} = ${i};`);

  /**
   * `config.js` with two changes far apart: line 3, staged by somebody else, and line 27,
   * this commit's. Returns the patch of the second, taken the way the recipe says: from
   * the diff between the index as found and the working tree.
   */
  function world(prefix: string, lines: [theirs: number, ours: number]) {
    const { dir, git } = repository(prefix);
    const patches = join(dir, '.git', 'tituskirch-skills');
    mkdirSync(patches, { recursive: true });
    const file = join(dir, 'config.js');
    writeFileSync(file, `${LINES.join('\n')}\n`);
    writeFileSync(join(dir, 'other.txt'), 'one\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'chore: initial');
    const edited = [...LINES];
    edited[lines[0]] = 'const timeout = 60;';
    writeFileSync(file, `${edited.join('\n')}\n`);
    git('add', 'config.js');
    edited[lines[1]] = 'const retries = 3;';
    writeFileSync(file, `${edited.join('\n')}\n`);
    writeFileSync(join(patches, 'ours.patch'), git('diff', '--', 'config.js'));
    writeFileSync(join(patches, 'msg'), 'feat: retry three times\n');
    const call = (staging: string) =>
      spawnSync(
        'sh',
        [
          '-c',
          `${beside}\ncommit_beside "$1" "$1/msg" ${staging}`,
          'sh',
          patches
        ],
        { cwd: dir, encoding: 'utf8' }
      );
    /** The lines a diff adds and removes, without its headers. */
    const changes = (diff: string) =>
      diff
        .split('\n')
        .filter((line) => /^[+-](?![+-])/.test(line))
        .join('\n');
    return { dir, git, patches, file, call, changes };
  }

  it('commits its own hunk and leaves the other one staged', () => {
    const w = world('beside-', [2, 26]);
    const tree = readFileSync(w.file, 'utf8');
    const staged = w.changes(w.git('diff', '--cached'));
    const done = w.call('git apply --cached "$1/ours.patch"');
    assert.equal(done.status, 0, done.stderr);
    // The commit: this hunk, and nothing of the other.
    const commit = w.changes(w.git('show', '--format=', 'HEAD'));
    assert.match(commit, /\+const retries = 3;/);
    assert.doesNotMatch(commit, /timeout/);
    // The index: the other hunk, the same lines as before.
    assert.equal(w.changes(w.git('diff', '--cached')), staged);
    // The working tree: untouched, and nothing left unstaged but nothing.
    assert.equal(readFileSync(w.file, 'utf8'), tree);
    assert.equal(w.git('diff'), '');
  });

  it('a rejected commit leaves index and tree byte for byte as found', () => {
    const w = world('beside-hook-', [2, 26]);
    const hook = join(w.dir, '.git', 'hooks', 'commit-msg');
    writeFileSync(
      hook,
      '#!/bin/sh\necho "subject may not be empty" >&2\nexit 1\n'
    );
    chmodSync(hook, 0o755);
    const before = {
      head: w.git('rev-parse', 'HEAD'),
      index: w.git('diff', '--cached'),
      unstaged: w.git('diff'),
      tree: readFileSync(w.file, 'utf8')
    };
    const done = w.call('git apply --cached "$1/ours.patch"');
    assert.equal(done.status, 1);
    assert.match(done.stderr, /subject may not be empty/);
    assert.match(done.stderr, /as they were found/);
    assert.deepEqual(
      {
        head: w.git('rev-parse', 'HEAD'),
        index: w.git('diff', '--cached'),
        unstaged: w.git('diff'),
        tree: readFileSync(w.file, 'utf8')
      },
      before
    );
  });

  it('commits whole files and leaves a file somebody else staged alone', () => {
    const w = world('beside-files-', [2, 26]);
    writeFileSync(join(w.dir, 'retry.js'), 'export const retry = 3;\n');
    const staged = w.changes(w.git('diff', '--cached'));
    const done = w.call('git add retry.js');
    assert.equal(done.status, 0, done.stderr);
    assert.equal(
      w.git('show', '--format=', '--name-only', 'HEAD').trim(),
      'retry.js'
    );
    assert.equal(w.changes(w.git('diff', '--cached')), staged);
  });

  describe('from a subdirectory', () => {
    /** `foreign` at the root staged by somebody else, `sub/mine` changed by this session. */
    const nested = (prefix: string) => {
      const { dir, git } = repository(prefix);
      mkdirSync(join(dir, 'sub'));
      mkdirSync(join(dir, '.git', 'tituskirch-skills'));
      writeFileSync(join(dir, 'foreign'), 'one\n');
      writeFileSync(join(dir, 'sub', 'mine'), 'one\n');
      git('add', '-A');
      git('commit', '-q', '-m', 'chore: initial');
      writeFileSync(join(dir, 'foreign'), 'two\n');
      git('add', 'foreign');
      writeFileSync(join(dir, 'sub', 'mine'), 'two\n');
      const before = git('diff', '--cached');
      // The patch directory relative to the subdirectory, as `--git-common-dir` prints it there.
      const call = (staging: string) =>
        spawnSync(
          'sh',
          [
            '-c',
            `${beside}\nd=../.git/tituskirch-skills\necho 'feat: mine' > "$d/msg"\ncommit_beside "$d" "$d/msg" ${staging}`
          ],
          { cwd: join(dir, 'sub'), encoding: 'utf8' }
        );
      return { dir, git, before, call };
    };

    it('commits the group alone and leaves a file outside it staged', () => {
      const w = nested('beside-sub-');
      const done = w.call('git add mine');
      assert.equal(done.status, 0, done.stderr);
      assert.equal(
        w.git('show', '--format=', '--name-only', 'HEAD').trim(),
        'sub/mine'
      );
      assert.equal(w.git('diff', '--cached'), w.before);
    });

    it('puts the index back after a rejected commit and after an empty group', () => {
      const w = nested('beside-sub-hook-');
      const empty = w.call('true');
      assert.equal(empty.status, 1, empty.stderr);
      assert.equal(w.git('diff', '--cached'), w.before);
      const hook = join(w.dir, '.git', 'hooks', 'commit-msg');
      writeFileSync(hook, '#!/bin/sh\nexit 1\n');
      chmodSync(hook, 0o755);
      const rejected = w.call('git add mine');
      assert.equal(rejected.status, 1, rejected.stderr);
      assert.equal(w.git('diff', '--cached'), w.before);
      assert.equal(w.git('log', '--oneline').trim().split('\n').length, 1);
    });
  });

  describe('where a part of the earlier staging was approved', () => {
    /** `config.js` with two staged hunks, and the new `retry.js` and `notes.md` staged too. */
    const approved = (prefix: string, ...paths: string[]) => {
      const w = world(prefix, [2, 26]);
      w.git('add', 'config.js');
      writeFileSync(join(w.dir, 'retry.js'), 'export const retry = 3;\n');
      writeFileSync(join(w.dir, 'notes.md'), 'later\n');
      w.git('add', 'retry.js', 'notes.md');
      const patch = join(w.patches, 'approved.patch');
      writeFileSync(
        patch,
        w.git('diff', '--cached', '--binary', '--', ...paths)
      );
      const run = () =>
        spawnSync(
          'sh',
          [
            '-c',
            `dir=$1\n${beside}\n${recipe('approved-staging')}`,
            'sh',
            w.patches
          ],
          { cwd: w.dir, encoding: 'utf8' }
        );
      return { ...w, patch, run };
    };
    const names = (text: string) => text.trim().split('\n');

    it('commits the approved file and leaves the others staged', () => {
      const w = approved('beside-approved-', 'retry.js');
      const done = w.run();
      assert.equal(done.status, 0, done.stderr);
      assert.deepEqual(
        names(w.git('show', '--format=', '--name-only', 'HEAD')),
        ['retry.js']
      );
      assert.deepEqual(names(w.git('diff', '--cached', '--name-only')), [
        'config.js',
        'notes.md'
      ]);
      assert.equal(w.git('diff'), '');
    });

    it('commits one approved hunk and leaves the other one of its file staged', () => {
      const w = approved('beside-approved-hunk-', 'config.js');
      const [head, , second] = readFileSync(w.patch, 'utf8').split(/^(?=@@ )/m);
      writeFileSync(w.patch, `${head}${second}`);
      const done = w.run();
      assert.equal(done.status, 0, done.stderr);
      const commit = w.changes(w.git('show', '--format=', 'HEAD'));
      assert.match(commit, /\+const retries = 3;/);
      assert.doesNotMatch(commit, /timeout/);
      const staged = w.changes(w.git('diff', '--cached'));
      assert.match(staged, /\+const timeout = 60;/);
      assert.match(staged, /\+later/);
      assert.doesNotMatch(staged, /retries/);
    });

    it('a rejected commit leaves all of it staged, and fails', () => {
      const w = approved('beside-approved-hook-', 'retry.js');
      const hook = join(w.dir, '.git', 'hooks', 'commit-msg');
      writeFileSync(hook, '#!/bin/sh\nexit 1\n');
      chmodSync(hook, 0o755);
      const before = w.git('diff', '--cached');
      const done = w.run();
      assert.equal(done.status, 1, done.stderr);
      assert.equal(w.git('diff', '--cached'), before);
      assert.equal(w.git('log', '--oneline').trim().split('\n').length, 1);
    });
  });

  it('two linked worktrees at once each get their own staging back', () => {
    const { dir, git } = repository('beside-worktrees-');
    git('commit', '-q', '--allow-empty', '-m', 'chore: initial');
    const other = `${dir}-linked`;
    dirs.push(other);
    git('worktree', 'add', '-q', '-b', 'side', other);
    const script = (cwd: string, name: string) => {
      const patches = runDir(cwd);
      for (const file of [`foreign-${name}`, `mine-${name}`])
        writeFileSync(join(cwd, file), `${file}\n`);
      spawnSync('git', ['add', `foreign-${name}`], { cwd });
      writeFileSync(join(patches, 'msg'), `feat: ${name}\n`);
      return `cd '${cwd}' && commit_beside '${patches}' '${patches}/msg' git add mine-${name}`;
    };
    const first = script(dir, 'a');
    const second = script(other, 'b');
    // The second commit runs from start to end inside the hook of the first.
    const hook = join(dir, '.git', 'hooks', 'pre-commit');
    mkdirSync(join(dir, '.git', 'hooks'), { recursive: true });
    writeFileSync(
      hook,
      `#!/bin/sh\n[ -z "$NESTED" ] || exit 0\nexport NESTED=1\nunset GIT_DIR GIT_INDEX_FILE GIT_WORK_TREE GIT_PREFIX\n${beside}\n${second}\n`
    );
    chmodSync(hook, 0o755);
    const done = spawnSync('sh', ['-c', `${beside}\n${first}`], {
      encoding: 'utf8'
    });
    assert.equal(done.status, 0, done.stderr);
    assert.equal(git('status', '--porcelain'), 'A  foreign-a\n');
    assert.equal(git('-C', other, 'status', '--porcelain'), 'A  foreign-b\n');
    assert.equal(git('log', '--format=%s', '-1', 'side'), 'feat: b\n');
  });

  it('a run from a subdirectory gets an absolute directory outside the tree', () => {
    const { dir, git } = repository('beside-run-dir-');
    mkdirSync(join(dir, 'sub'));
    const made = [runDir(dir), runDir(join(dir, 'sub'))];
    assert.notEqual(made[0], made[1]);
    for (const path of made)
      assert.match(path, /^\/.*\/\.git\/tituskirch-skills\/run\.\w+$/);
    assert.equal(git('status', '--porcelain'), '');
  });

  it('leaves a staged submodule out, whatever the display settings say', () => {
    for (const [key, value] of [
      ['submodule.lib.ignore', 'all'],
      ['diff.submodule', 'log']
    ] as const) {
      const w = world('beside-submodule-', [2, 26]);
      const link = (sha: string) =>
        w.git('update-index', '--add', '--cacheinfo', `160000,${sha},lib`);
      const entry = () => w.git('ls-files', '-s', 'lib');
      const at = w.git('rev-parse', 'HEAD').trim();
      writeFileSync(
        join(w.dir, '.gitmodules'),
        '[submodule "lib"]\n\tpath = lib\n\turl = ./lib\n'
      );
      w.git('reset', '-q');
      w.git('add', '.gitmodules');
      link(at);
      w.git('commit', '-q', '-m', 'chore: add lib');
      link('1'.repeat(40));
      w.git('config', key, value);
      const staged = entry();
      writeFileSync(join(w.dir, 'retry.js'), 'export const retry = 3;\n');
      const done = w.call('git add retry.js');
      assert.equal(done.status, 0, `${key}: ${done.stderr}`);
      assert.match(w.git('ls-tree', 'HEAD', 'lib'), new RegExp(at), key);
      assert.equal(entry(), staged, key);
    }
  });

  it('refuses hunks that touch the same lines, and puts the index back', () => {
    // The two changes are neighbours: this hunk's context holds the staged line.
    const w = world('beside-adjacent-', [10, 11]);
    const before = w.git('diff', '--cached');
    const done = w.call('git apply --cached "$1/ours.patch"');
    assert.equal(done.status, 1);
    assert.match(done.stderr, /index as found/);
    assert.equal(w.git('diff', '--cached'), before);
    assert.equal(w.git('log', '--oneline').trim().split('\n').length, 1);
  });

  /**
   * The commands plan-only mode prints, run beside `timeout` staged or not, and where the
   * router moved on since the plan or a hook rejects the message.
   */
  const planned = (foreign: boolean, fails?: 'stale' | 'hook') => {
    const from = reference.indexOf('In plan-only mode');
    const plan = reference.slice(from, reference.indexOf('\n## ', from));
    // Every case runs the last block: a form of its own for an empty index would be that one.
    const blocks = [...plan.matchAll(/```bash\n([\s\S]*?)```/g)].map(
      (block) => block[1] ?? ''
    );
    const setup = blocks[0]?.split('\n')[0];
    const { dir, git } = repository('beside-plan-');
    const at = (path: string) => join(dir, path);
    const patches = runDir(dir);
    const printed = (
      foreign ? blocks[0] : `${setup}\n${blocks.at(-1)}`
    )?.replaceAll('<the path run-dir printed>', patches);
    mkdirSync(at('src/auth'), { recursive: true });
    writeFileSync(at('src/config.ts'), 'timeout = 30\n');
    writeFileSync(at('src/router.ts'), 'routes\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'chore: initial');
    writeFileSync(at('src/config.ts'), 'timeout = 60\n');
    if (foreign) git('add', 'src/config.ts');
    const staged = git('diff', '--cached');
    writeFileSync(at('src/auth/login.ts'), 'login\n');
    writeFileSync(at('src/router.ts'), 'routes\nlogin\n');
    const patch = git('diff', '--', 'src/router.ts');
    writeFileSync(join(patches, 'router-login.patch'), patch);
    if (fails === 'stale') {
      writeFileSync(at('src/router.ts'), 'other routes\n');
      git('commit', '-q', '-m', 'chore: move on', '--', 'src/router.ts');
    } else if (fails) {
      mkdirSync(at('.git/hooks'), { recursive: true });
      writeFileSync(at('.git/hooks/commit-msg'), '#!/bin/sh\nexit 1\n');
      chmodSync(at('.git/hooks/commit-msg'), 0o755);
    }
    const head = git('rev-parse', 'HEAD');
    const done = spawnSync('sh', ['-c', `${beside}\n${printed}`], {
      cwd: dir,
      encoding: 'utf8'
    });
    if (fails) {
      assert.equal(git('rev-parse', 'HEAD'), head, 'half a group is committed');
      assert.equal(git('diff', '--cached'), staged);
      assert.equal(done.status, 1, done.stderr);
      return;
    }
    assert.equal(done.status, 0, done.stderr);
    assert.equal(
      git('show', '--format=%s', '--name-only', 'HEAD').trim(),
      'feat(auth): add password-based login endpoint\n\nsrc/auth/login.ts\nsrc/router.ts'
    );
    assert.equal(git('diff', '--cached'), staged);
  };

  it("the plan's commands leave the staging the plan names where it is", () =>
    planned(true));

  it("the plan's commands commit the group where nothing was staged", () =>
    planned(false));

  it('a group that no longer applies, or that a hook rejects, is not half committed', () => {
    for (const foreign of [false, true])
      for (const fails of ['stale', 'hook'] as const) planned(foreign, fails);
  });

  it('with nothing staged beforehand it is an ordinary commit', () => {
    const { dir, git } = repository('beside-plain-');
    const patches = join(dir, '.git', 'tituskirch-skills');
    mkdirSync(patches, { recursive: true });
    writeFileSync(join(dir, 'a.txt'), 'a\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'chore: initial');
    writeFileSync(join(dir, 'b.txt'), 'b\n');
    writeFileSync(join(patches, 'msg'), 'feat: add b\n');
    const done = spawnSync(
      'sh',
      [
        '-c',
        `${beside}\ncommit_beside "$1" "$1/msg" git add b.txt`,
        'sh',
        patches
      ],
      { cwd: dir, encoding: 'utf8' }
    );
    assert.equal(done.status, 0, done.stderr);
    assert.equal(git('status', '--porcelain'), '');
  });
});
