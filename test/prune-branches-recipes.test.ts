// The recipes that decide what is merged and what is deleted, run as printed.
//
// `prune-branches` matched merged requests to branches by NAME. A name is not a commit: a
// fix pushed onto the branch after its squash merge sat under a name the forge still
// reported as merged, in the set a plain yes deletes — the only copy of that fix. The
// request's head is what merged; this holds the comparison to the cases that differ.
//
// The other recipes had the same shape of mistake, one name read as more than it says: a
// merge into a maintenance branch counted for the integration branch, a yes to one side of a
// branch deleted both, a remote's name stood for its push URL, and "prune" reached tags.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/prune-branches/REFERENCE.md'),
  'utf8'
);
const cut = (name: string) => {
  const from = reference.indexOf(`# ${name}:begin`);
  const to = reference.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return reference.slice(from, to);
};
const recipe = cut('merged-head');

const dir = mkdtempSync(join(tmpdir(), 'merged-head-'));
after(() => rmSync(dir, { recursive: true, force: true }));
const git = (...args: string[]) =>
  spawnSync('git', args, { cwd: dir, encoding: 'utf8' }).stdout.trim();
const commit = (file: string, message: string) => {
  writeFileSync(join(dir, file), `${message}\n`);
  git('add', '-A');
  git('commit', '-q', '-m', message);
  return git('rev-parse', 'HEAD');
};
git('init', '-q', '-b', 'main');
git('config', 'user.name', 't');
git('config', 'user.email', 't@example.invalid');
git('config', 'commit.gpgsign', 'false');
commit('a.txt', 'chore: initial');
git('switch', '-q', '-c', 'feat/x');
const first = commit('x.txt', 'feat: start x');
const merged = commit('x.txt', 'feat: finish x');
git('branch', 'older', first);
git('branch', 'at-merge', merged);
commit('x.txt', 'fix: one more thing, after the merge');

const verdict = (ref: string, head: string, into = 'dev') =>
  spawnSync('sh', ['-c', recipe], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      ref,
      merged_head: head,
      merged_into: into,
      base: 'dev'
    }
  }).stdout.trim();

describe('a merged request covers the head it merged', () => {
  it('a branch still at that head is merged', () => {
    assert.match(
      verdict('refs/heads/at-merge', merged),
      /^merged: the tip is the head/
    );
  });

  it('an older copy of the branch is merged too: all of it went in', () => {
    assert.match(
      verdict('refs/heads/older', merged),
      /^merged: the tip is an earlier state/
    );
  });

  it('a branch with a commit after the merge is not covered', () => {
    const said = verdict('refs/heads/feat/x', merged);
    assert.match(said, /^moved: /);
    assert.ok(
      said.includes(merged) && said.includes(git('rev-parse', 'feat/x'))
    );
  });

  it('a merged head this clone does not have proves nothing', () => {
    assert.match(
      verdict('refs/heads/feat/x', '0'.repeat(39) + '1'),
      /^moved: /
    );
  });

  it('without a request, or without the branch, there is no testimony', () => {
    assert.equal(verdict('refs/heads/feat/x', ''), 'no testimony');
    assert.equal(verdict('refs/heads/gone', merged), 'no testimony');
  });

  it('a merge into another branch says nothing about the integration branch', () => {
    assert.equal(
      verdict('refs/heads/at-merge', merged, 'maintenance/1.x'),
      'no testimony'
    );
  });

  it('both forges read the head and the base with the list', () => {
    assert.match(
      reference,
      /--json number,state,mergedAt,baseRefName,headRefName,headRefOid,isCrossRepository/
    );
    assert.match(reference, /headRefOid: \.sha/);
    assert.match(reference, /baseRefName: \.target_branch/);
  });
});

const roots: string[] = [];
after(() => {
  for (const root of roots) rmSync(root, { recursive: true, force: true });
});

/** A bare `source.git` with `dev` and `feat` at one commit, and a clone of it on `dev`. */
function world() {
  const root = mkdtempSync(join(tmpdir(), 'prune-'));
  roots.push(root);
  const seed = join(root, 'seed');
  const source = join(root, 'source.git');
  const clone = join(root, 'clone');
  const at = (cwd: string) => {
    return (...args: string[]) => {
      const done = spawnSync('git', args, { cwd, encoding: 'utf8' });
      assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
      return done.stdout.trim();
    };
  };
  const identity = (cwd: string) => {
    at(cwd)('config', 'user.name', 't');
    at(cwd)('config', 'user.email', 't@example.invalid');
    at(cwd)('config', 'commit.gpgsign', 'false');
  };
  at(root)('init', '-q', '-b', 'dev', seed);
  identity(seed);
  writeFileSync(join(seed, 'settings'), 'mode=old\n');
  at(seed)('add', '-A');
  at(seed)('commit', '-q', '-m', 'chore: initial');
  at(seed)('branch', 'feat');
  at(root)('clone', '-q', '--bare', seed, source);
  at(root)('clone', '-q', source, clone);
  identity(clone);
  const write = (text: string, message: string) => {
    writeFileSync(join(clone, 'settings'), text);
    at(clone)('commit', '-q', '-a', '-m', message);
    return at(clone)('rev-parse', 'HEAD');
  };
  const branches = (cwd: string) =>
    at(cwd)('for-each-ref', '--format=%(refname:short)', 'refs/heads').split(
      '\n'
    );
  return { root, source, clone, git: at(clone), at, write, branches };
}

const sh = (cwd: string, script: string, env: Record<string, string>) =>
  spawnSync('sh', ['-c', script], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, remote: 'origin', base: 'dev', ...env }
  });

describe('the patch comparison reads the whole branch', () => {
  // The block restates its inputs; the test brings its own.
  const landed = (cwd: string, branch: string) =>
    sh(cwd, cut('landed'), { baseref: 'dev', branch }).stdout.trim();

  it('a conflict resolved differently on the branch is not landed', () => {
    const { clone, git, write } = world();
    git('switch', '-q', '-c', 'mine');
    const mine = write('mode=mine\n', 'feat: mine');
    git('switch', '-q', 'dev');
    const theirs = write('mode=theirs\n', 'feat: theirs');
    // Each side merges the other's work and settles the same conflict its own way.
    for (const [branch, other, text] of [
      ['dev', mine, 'mode=dev\n'],
      ['mine', theirs, 'mode=compat\n']
    ] as const) {
      git('switch', '-q', branch);
      const merge = spawnSync('git', ['merge', other], { cwd: clone });
      assert.equal(merge.status, 1, 'the merge has to conflict');
      write(text, `chore: merge into ${branch}`);
    }
    assert.equal(landed(clone, 'mine'), '');
  });

  it('a rebase merge is landed, an unmerged branch is not', () => {
    const { clone, git, write } = world();
    git('switch', '-q', '-c', 'mine');
    const mine = write('mode=mine\n', 'feat: mine');
    git('switch', '-q', 'dev');
    assert.equal(landed(clone, 'mine'), '');
    git('commit', '-q', '--allow-empty', '-m', 'chore: something else');
    git('cherry-pick', mine);
    assert.match(landed(clone, 'mine'), /^landed$/m);
  });

  it('a branch that merged the base into itself is still found by its squash', () => {
    const { clone, git, write } = world();
    git('switch', '-q', '-c', 'mine');
    write('mode=mine\n', 'feat: mine');
    git('switch', '-q', 'dev');
    git('commit', '-q', '--allow-empty', '-m', 'chore: something else');
    git('switch', '-q', 'mine');
    git('merge', '-q', '-m', 'chore: merge dev', 'dev');
    git('switch', '-q', 'dev');
    git('merge', '-q', '--squash', 'mine');
    git('commit', '-q', '-m', 'feat: mine (#1)');
    assert.equal(landed(clone, 'mine'), 'squash-merged');
  });

  it('a branch that does not resolve is undetermined', () => {
    const { clone } = world();
    assert.match(landed(clone, 'nope'), /^undetermined$/m);
  });
});

describe('the refresh prunes tracking refs and nothing else', () => {
  it('keeps a local tag under fetch.pruneTags', () => {
    const { source, clone, git, at } = world();
    at(source)('branch', '-d', 'feat');
    git('tag', 'local-release');
    git('config', 'fetch.pruneTags', 'true');
    const refresh = reference
      .split('\n')
      .filter((line) => line.startsWith('git fetch '));
    assert.ok(refresh.length > 0, 'the refresh recipe is gone');
    for (const line of refresh)
      assert.equal(sh(clone, line, {}).status, 0, line);
    assert.equal(git('tag', '--list'), 'local-release');
    assert.doesNotMatch(git('branch', '-r'), /origin\/feat/);
  });
});

describe('a deletion reaches the confirmed side of the repository that was read', () => {
  const recipes = `${cut('one-repository')}\n${cut('delete')}\necho "state $lstate $rstate"`;
  const prune = (
    cwd: string,
    repo: string,
    entry: { ltip?: string; rtip?: string; category?: string }
  ) =>
    sh(cwd, recipes, {
      repo,
      b: 'feat',
      ltip: entry.ltip ?? '',
      rtip: entry.rtip ?? '',
      category: entry.category ?? '1'
    });
  const state = (done: { stdout: string }) =>
    done.stdout.match(/^state (.*)$/m)?.[1];

  /** `feat` merged locally, with new work on the remote. */
  const split = () => {
    const w = world();
    w.git('branch', '-q', 'feat', 'origin/dev');
    w.git('switch', '-q', '--detach');
    const rtip = w.write('mode=new\n', 'feat: only on the remote');
    w.git('push', '-q', 'origin', 'HEAD:refs/heads/feat');
    w.git('switch', '-q', 'dev');
    return { ...w, ltip: w.git('rev-parse', 'feat'), rtip };
  };

  it('a yes to the local entry leaves the remote branch alone', () => {
    const w = split();
    const done = prune(w.clone, w.source, { ltip: w.ltip });
    assert.equal(state(done), 'deleted unconfirmed', done.stderr);
    assert.deepEqual(w.branches(w.clone), ['dev']);
    assert.deepEqual(w.branches(w.source), ['dev', 'feat']);
  });

  it('a yes to the remote entry leaves the local branch alone', () => {
    const w = split();
    const done = prune(w.clone, w.source, { rtip: w.rtip });
    assert.equal(state(done), 'unconfirmed deleted', done.stderr);
    assert.deepEqual(w.branches(w.clone), ['dev', 'feat']);
    assert.deepEqual(w.branches(w.source), ['dev']);
  });

  it('both entries confirmed delete both', () => {
    const w = split();
    const done = prune(w.clone, w.source, { ltip: w.ltip, rtip: w.rtip });
    assert.equal(state(done), 'deleted deleted', done.stderr);
  });

  it('a local tip that moved since the plan is held, and so is its remote', () => {
    const w = split();
    const done = prune(w.clone, w.source, { ltip: w.rtip, rtip: w.rtip });
    assert.equal(state(done), 'held held', done.stderr);
    assert.deepEqual(w.branches(w.clone), ['dev', 'feat']);
    assert.deepEqual(w.branches(w.source), ['dev', 'feat']);
  });

  it('a push to the remote branch after the last fetch is not deleted', () => {
    const w = split();
    // Somebody else's push: this clone's tracking ref still shows the planned tip.
    const other = join(w.root, 'other');
    w.at(w.root)('clone', '-q', '-b', 'feat', w.source, other);
    w.at(other)(
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.invalid',
      'commit',
      '-q',
      '--allow-empty',
      '-m',
      'fix: later'
    );
    w.at(other)('push', '-q', 'origin', 'feat');
    const done = prune(w.clone, w.source, { rtip: w.rtip });
    assert.equal(state(done), 'unconfirmed held', done.stderr);
    assert.deepEqual(w.branches(w.source), ['dev', 'feat']);
  });

  it('the licence outside the four categories is none', () => {
    const w = split();
    w.git('branch', '-q', '--no-track', '-f', 'feat', w.rtip);
    const held = prune(w.clone, w.source, {
      ltip: w.rtip,
      category: 'undetermined'
    });
    assert.equal(state(held), 'held unconfirmed', held.stderr);
    const done = prune(w.clone, w.source, { ltip: w.rtip, category: '4' });
    assert.equal(state(done), 'deleted unconfirmed', done.stderr);
  });

  it('a remote that pushes elsewhere, or is not the repository read, is held', () => {
    const w = split();
    const fork = join(w.root, 'fork.git');
    w.at(w.root)('clone', '-q', '--bare', w.source, fork);
    const held = (repo: string) => {
      const done = prune(w.clone, repo, { rtip: w.rtip });
      assert.equal(state(done), 'unconfirmed held', done.stderr);
      assert.deepEqual(w.branches(w.source), ['dev', 'feat']);
      assert.deepEqual(w.branches(fork), ['dev', 'feat']);
    };
    held(fork); // the forge read another repository than the remote
    held(''); // the forge named none
    w.git('remote', 'set-url', '--push', 'origin', fork);
    held(w.source);
    held(fork);
    // A second push URL: git would delete the branch in both.
    w.git('remote', 'set-url', '--add', '--push', 'origin', w.source);
    held(w.source);
  });

  it("the forge's ssh and https URLs both name the repository", () => {
    const { clone, git } = world();
    const one = (from: string, to: string, repo: string) => {
      git('remote', 'set-url', 'origin', from);
      git('remote', 'set-url', '--push', 'origin', to);
      return (
        sh(clone, `${cut('one-repository')}\none_repository`, { repo })
          .status === 0
      );
    };
    const github =
      'https://github.com/Owner/Repo\ngit@github.com:Owner/Repo.git';
    const https = 'https://token@github.com/owner/repo.git';
    const ssh = 'git@github.com:Owner/Repo.git';
    assert.ok(one(https, ssh, github));
    assert.ok(one(ssh, ssh, github));
    assert.ok(!one(https, 'git@github.com:someone/repo.git', github));
    const gitlab =
      'https://gitlab.example.com/g/r.git\nssh://git@gitlab.example.com:2222/g/r.git';
    const port = 'ssh://git@gitlab.example.com:2222/g/r.git';
    assert.ok(one(port, port, gitlab));
  });
});
