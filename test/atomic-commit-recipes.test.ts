// The recipes `atomic-commit` prints, run as printed.
//
// Three of them were wrong in ways no reading catches. The convention cache looked for the
// commitlint config with two globs on one line, which zsh refuses outright when either
// matches nothing — so a repo with `commitlint.config.js` and no `.commitlintrc*` had "no
// config". An incomplete history sample could count as a hit. The header limit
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
  statSync,
  utimesSync,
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

describe('shared convention observations', () => {
  const commit = recipe('convention-cache');
  const request = recipe(
    'convention-cache',
    read('skills/repo/pull-request/REFERENCE.md')
  );
  const stored = (dir: string) =>
    join(dir, '.git', 'tituskirch-skills', 'conventions');
  function run(dir: string, script: string, arg = '', shell = 'sh') {
    const done = spawnSync(shell, ['-c', script, shell, arg], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, GIT_TRACE: '1' }
    });
    assert.equal(done.status, 0, done.stderr);
    if (done.stdout.includes('history=hit'))
      assert.doesNotMatch(done.stderr, /built-in: git log /);
    if (done.stdout.includes('history=miss') && done.stdout.includes('scoped'))
      assert.match(done.stderr, /built-in: git log /);
    assert.doesNotMatch(done.stderr, /no matches found/);
    const [state, sample] = done.stdout.trim().split('\n');
    return { state, sample: sample ? JSON.parse(sample) : null };
  }
  function history() {
    const repo = repository('conventions-');
    repo.git('commit', '-q', '--allow-empty', '-m', 'feat(api): new route');
    repo.git('commit', '-q', '--allow-empty', '-m', 'fix: handle timeout');
    return repo;
  }
  const expected = {
    scoped: 1,
    total: 2,
    types: { fix: 1, feat: 1 },
    scopes: { api: 1 }
  };

  it('reuses old observations across consumers without reading subjects again', () => {
    const { dir } = history();
    assert.deepEqual(run(dir, 'date() { echo 946684800; }\n' + commit), {
      state: 'rules=miss history=miss',
      sample: expected
    });
    const old = new Date('2001-01-01');
    utimesSync(stored(dir), old, old);
    assert.deepEqual(run(dir, request), {
      state: 'rules=miss history=hit',
      sample: expected
    });
  });

  for (const [producer, reader, file] of [
    [request, commit, 'commitlint.config.js'],
    [commit, request, '.commitlintrc.json'],
    [request, commit, 'package.json']
  ] as const) {
    it(`keeps the ${file} hint separate and refreshes on request`, () => {
      const { dir } = history();
      const cfg = join(dir, file);
      writeFileSync(cfg, '{"commitlint":{}}');
      run(dir, 'date() { echo 946684800; }\n' + producer);
      const old = new Date('2001-01-01');
      utimesSync(stored(dir), old, old);
      assert.equal(run(dir, reader).state, 'rules=hit history=hit');
      writeFileSync(cfg, '{"commitlint":{"rules":{}}}');
      assert.equal(run(dir, reader).state, 'rules=miss history=hit');
      assert.deepEqual(run(dir, reader, '--refresh'), {
        state: 'rules=miss history=miss',
        sample: expected
      });
      assert.equal(run(dir, producer).state, 'rules=hit history=hit');
    });
  }

  it('finds a lone config in zsh', (t) => {
    if (!has('zsh')) return t.skip('zsh is not installed');
    const { dir } = history();
    writeFileSync(join(dir, 'commitlint.config.js'), 'export default {}');
    run(dir, commit, '', 'zsh');
    assert.equal(run(dir, request, '', 'zsh').state, 'rules=hit history=hit');
  });

  it('rejects a rewritten tip, a shallow boundary and a replacement at the same tip', () => {
    const { dir, git } = history();
    run(dir, commit);
    git('commit', '--amend', '--allow-empty', '-qm', 'docs: explain');
    const tip = git('rev-parse', 'HEAD').trim();
    assert.equal(run(dir, request).state, 'rules=miss history=miss');
    const shallow = join(dir, '.git', 'shallow');
    writeFileSync(shallow, tip + '\n');
    assert.deepEqual(run(dir, commit), {
      state: 'rules=miss history=miss',
      sample: { scoped: 0, total: 1, types: { docs: 1 }, scopes: {} }
    });
    rmSync(shallow);
    run(dir, request);
    const replacement = git(
      'commit-tree',
      'HEAD^{tree}',
      '-m',
      'chore(ui): setup'
    ).trim();
    git('replace', 'HEAD^', replacement);
    assert.equal(git('rev-parse', 'HEAD').trim(), tip);
    assert.deepEqual(run(dir, commit), {
      state: 'rules=miss history=miss',
      sample: {
        scoped: 1,
        total: 2,
        types: { docs: 1, chore: 1 },
        scopes: { ui: 1 }
      }
    });
  });

  it('follows the replacement policy with the same refs and commit IDs', () => {
    const { dir, git } = history();
    const replacement = git(
      'commit-tree',
      'HEAD^{tree}',
      '-m',
      'docs: replacement'
    ).trim();
    git('replace', 'HEAD^', replacement);
    const replaced = {
      scoped: 0,
      total: 2,
      types: { fix: 1, docs: 1 },
      scopes: {}
    };
    assert.deepEqual(run(dir, commit).sample, replaced);
    git('config', 'core.useReplaceRefs', 'false');
    assert.deepEqual(run(dir, request), {
      state: 'rules=miss history=miss',
      sample: expected
    });
    git('config', 'core.useReplaceRefs', 'true');
    assert.deepEqual(run(dir, commit), {
      state: 'rules=miss history=miss',
      sample: replaced
    });
  });

  it('keys both windows, source, selection and interpretation independently of the tip', () => {
    const { dir } = history();
    for (const [before, after] of [
      ['80, 200', '1, 200'],
      ['80, 200', '80, 2'],
      ['%H %s', '%H %f'],
      ["'-n'", "'--first-parent','-n'"],
      ['[a-z]+', '[a-z]{3}']
    ] as const) {
      run(dir, commit, '--refresh');
      const changed = request.replace(before, after);
      assert.notEqual(changed, request);
      assert.equal(run(dir, changed).state, 'rules=miss history=miss', before);
      assert.equal(run(dir, changed).state, 'rules=miss history=hit', before);
    }
  });

  it('rejects legacy, truncated, conflicting or damaged observations and ignores pending writes', () => {
    const { dir } = history();
    run(dir, commit);
    const file = stored(dir);
    const good = readFileSync(file, 'utf8');
    for (const broken of [
      'detected_at=123\ncommitlint_hash=none\nscope_vocab=api\n',
      good.slice(0, -2),
      good + good,
      good.replace('api', 'web'),
      good.replace('"total"', '"total":0,"total"')
    ]) {
      assert.notEqual(broken, good);
      writeFileSync(file, broken);
      assert.deepEqual(run(dir, request), {
        state: 'rules=miss history=miss',
        sample: expected
      });
    }
    writeFileSync(file + '.pending', good.slice(0, -1));
    assert.deepEqual(run(dir, commit), {
      state: 'rules=miss history=hit',
      sample: expected
    });
  });

  it('falls back on missing history and discards a failed, partial or moving sample', () => {
    const empty = repository('empty-');
    assert.deepEqual(run(empty.dir, commit), {
      state: 'rules=miss history=miss',
      sample: null
    });
    const { dir } = history();
    run(dir, request);
    const saved = readFileSync(stored(dir), 'utf8');
    for (const action of [
      'exit 1',
      'git "$@" | head -1',
      'git "$@" | cut -d" " -f1',
      'git "$@" && git commit -q --allow-empty -m "docs: drift"'
    ]) {
      writeFileSync(
        join(dir, 'git'),
        `#!/bin/sh
PATH=$BASE_PATH
case " $* " in
  *" log "*) ${action}; exit $? ;;
esac
exec git "$@"
`,
        { mode: 0o755 }
      );
      const scripted = 'export BASE_PATH="$PATH" PATH="$PWD:$PATH"\n' + commit;
      assert.deepEqual(run(dir, scripted, '--refresh'), {
        state: 'rules=miss history=miss',
        sample: null
      });
      assert.equal(readFileSync(stored(dir), 'utf8'), saved);
    }
  });

  for (const [name, producer, reader] of [
    ['commit', request, commit],
    ['request', commit, request]
  ] as const) {
    it(`discards a warm ${name} sample if HEAD moves during lookup`, () => {
      const { dir, git } = history();
      run(dir, producer);
      assert.equal(run(dir, reader).state, 'rules=miss history=hit');
      writeFileSync(
        join(dir, 'git'),
        `#!/bin/sh
PATH=$BASE_PATH
git "$@" || exit 1
case " $* " in
  *" rev-list "*)
    if [ ! -f moved ]; then
      touch moved
      git commit -q --allow-empty -m "feat(web): moved"
    fi ;;
esac
`,
        { mode: 0o755 }
      );
      const moving = 'export BASE_PATH="$PATH" PATH="$PWD:$PATH"\n' + reader;
      const result = run(dir, moving);
      assert.equal(git('log', '-1', '--format=%s').trim(), 'feat(web): moved');
      assert.deepEqual(result, {
        state: 'rules=miss history=miss',
        sample: null
      });
      assert.deepEqual(run(dir, reader).sample.scopes, { web: 1, api: 1 });
    });
  }

  it('keeps linked worktrees from adopting one another’s observations', () => {
    const { dir, git } = history();
    const other = dir + '-linked';
    dirs.push(other);
    git('worktree', 'add', '-qb', 'side', other);
    git(
      '-C',
      other,
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'feat(web): layout'
    );
    run(dir, commit);
    const side = run(other, request);
    assert.deepEqual(side.sample.scopes, { web: 1, api: 1 });
    assert.equal(side.state, 'rules=miss history=miss');
    assert.deepEqual(run(dir, commit), {
      state: 'rules=miss history=miss',
      sample: expected
    });
    assert.deepEqual(run(other, request), side);
  });

  it('still rejects a title forbidden by a changed preset on a double hit', () => {
    const { dir } = history();
    writeFileSync(
      join(dir, 'commitlint.config.cjs'),
      "module.exports = { extends: ['./preset.cjs'] }"
    );
    const cli = join(ROOT, 'node_modules', '.bin', 'commitlint');
    const preset = join(dir, 'preset.cjs');
    const check = () =>
      spawnSync(cli, [], {
        cwd: dir,
        input: 'feat(api): new route\n',
        encoding: 'utf8'
      });
    writeFileSync(
      preset,
      "module.exports = {rules:{'scope-empty':[2,'never']}}"
    );
    run(dir, commit);
    const allowed = check();
    assert.equal(allowed.status, 0, allowed.stderr + allowed.stdout);
    writeFileSync(
      preset,
      "module.exports = {rules:{'scope-empty':[2,'always']}}"
    );
    assert.equal(run(dir, request).state, 'rules=hit history=hit');
    const rejected = check();
    assert.notEqual(rejected.status, 0);
    assert.match(rejected.stdout + rejected.stderr, /scope-empty/);
  });

  it('leaves the published file intact if history disappears before rename', () => {
    const { dir } = history();
    run(dir, commit);
    const file = stored(dir);
    const saved = statSync(file).ino;
    writeFileSync(
      join(dir, 'git'),
      `#!/bin/sh
PATH=$BASE_PATH
case " $* " in
  *" rev-list "*) test ! -f started || exit 1; touch started ;;
esac
exec git "$@"
`,
      { mode: 0o755 }
    );
    const interrupted =
      'export BASE_PATH="$PATH" PATH="$PWD:$PATH"\n' + request;
    assert.deepEqual(run(dir, interrupted, '--refresh'), {
      state: 'rules=miss history=miss',
      sample: null
    });
    assert.equal(statSync(file).ino, saved);
    assert.deepEqual(run(dir, commit), {
      state: 'rules=miss history=hit',
      sample: expected
    });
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
