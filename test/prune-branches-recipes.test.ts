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
git('config', 'tag.gpgsign', 'false');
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
    at(cwd)('config', 'tag.gpgsign', 'false');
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

const sh = (
  cwd: string,
  script: string,
  env: Record<string, string>,
  shell = 'sh'
) =>
  spawnSync(shell, ['-c', script], {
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

  it('a squash that differs from the branch only in whitespace is not landed', () => {
    const { clone, git, write } = world();
    git('switch', '-q', '-c', 'mine');
    write('if ready:\n    start()\nfinish()\n', 'feat: mine');
    git('switch', '-q', 'dev');
    const theirs = write('if ready:\n    begin()\n', 'feat: theirs');
    git('switch', '-q', 'mine');
    const merge = spawnSync('git', ['merge', theirs], { cwd: clone });
    assert.equal(merge.status, 1, 'the merge has to conflict');
    write('if ready:\n    begin()\n    finish()\n', 'chore: merge dev');
    git('switch', '-q', 'dev');
    write('if ready:\n    begin()\nfinish()\n', 'feat: mine (#1)');
    assert.equal(landed(clone, 'mine'), '');
  });

  it('a branch with a merge of its own is landed as a plain ancestor alone', () => {
    const { git, clone, write } = world();
    git('switch', '-q', '-c', 'mine');
    write('mode=mine\n', 'feat: mine');
    git('switch', '-q', 'dev');
    git('commit', '-q', '--allow-empty', '-m', 'chore: something else');
    git('switch', '-q', 'mine');
    git('merge', '-q', '-m', 'chore: merge dev', 'dev');
    git('switch', '-q', 'dev');
    git('branch', 'squashed');
    git('switch', '-q', 'squashed');
    git('merge', '-q', '--squash', 'mine');
    git('commit', '-q', '-m', 'feat: mine (#1)');
    const into = (baseref: string) =>
      sh(clone, cut('landed'), { baseref, branch: 'mine' }).stdout.trim();
    assert.equal(into('squashed'), '');
    git('switch', '-q', 'dev');
    git('merge', '-q', '--ff-only', 'mine');
    assert.match(into('dev'), /^landed$/m);
  });

  it('a squash merge of a branch without one is found', () => {
    const { clone, git, write } = world();
    git('switch', '-q', '-c', 'mine');
    write('mode=half\n', 'feat: half of it');
    write('mode=mine\n', 'feat: mine');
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

describe('a GitLab protection read that failed is not an empty list', () => {
  type Answer = { says: string; status?: number };
  const row = (name: string) => `{"name":"${name}","source_branch":"${name}"}`;
  /** What the block makes of the answers to its two calls. */
  const read = (rules: Answer, requests: Answer = { says: '[]' }) => {
    const done = sh(
      dir,
      `glab() { case $1 in
api) printf '%s' "$rules"; return "$rules_status" ;;
mr) printf '%s' "$requests"; return "$requests_status" ;;
esac; }
${cut('gitlab-names')}
echo "names:" $protected / $open`,
      {
        id: 'grp%2Frepo',
        project: 'grp/repo',
        rules: rules.says,
        rules_status: String(rules.status ?? 0),
        requests: requests.says,
        requests_status: String(requests.status ?? 0)
      }
    );
    return done.stdout.trim();
  };

  it('reads the names of every page, and an empty list is an answer', () => {
    // `glab api --paginate` prints one list per page.
    const pages = `[${row('main')},${row('release')}][${row('next')}]`;
    assert.equal(
      read({ says: pages }, { says: `[${row('feat/x')}]` }),
      'names: main release next / feat/x'
    );
    assert.equal(read({ says: '[]' }), 'names: /');
  });

  it('either call failing ends at the report, whatever it printed', () => {
    const good = { says: '[]' };
    for (const bad of [
      { says: '', status: 1 },
      // A page arrived before the failure: the list looks complete.
      { says: `[${row('main')}]`, status: 1 },
      { says: '' },
      { says: 'null' },
      { says: '{"message":"403 Forbidden"}' },
      { says: `[${row('main')}]{"message":"403 Forbidden"}` }
    ]) {
      const why = JSON.stringify(bad);
      assert.match(read(bad, good), /^report only — protected/, why);
      assert.match(read(good, bad), /^report only — open merge/, why);
    }
  });

  it('one call failing leaves the names of the other in force', () => {
    const requests = { says: `[${row('feat/active')}]` };
    assert.match(
      read({ says: '', status: 1 }, requests),
      /^names: \/ feat\/active$/m
    );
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
  // The forge lists `repo`, whatever it is asked for.
  const recipes = `gh() { printf '%s\\n' "$repo"; }
${cut('repository')}
${cut('delete')}
${cut('remote-delete')}
if [ "$rstate" = queued ]; then
  result=$(remote_delete "\${rtip}:refs/heads/$b")
  rstate=$(printf '%s\\n' "$result" | cut -d ' ' -f 2)
fi
echo "state $lstate $rstate"`;
  const prune = (
    cwd: string,
    repo: string,
    entry: { ltip?: string; rtip?: string; category?: string }
  ) =>
    sh(cwd, recipes, {
      forge: 'github',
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

  it('both entries confirmed delete both, and publish no tag', () => {
    const w = split();
    w.git('config', 'push.followTags', 'true');
    w.git('tag', '-a', '-m', 'not published', 'private', 'origin/dev');
    const done = prune(w.clone, w.source, { ltip: w.ltip, rtip: w.rtip });
    assert.equal(state(done), 'deleted deleted', done.stderr);
    assert.deepEqual(w.branches(w.clone), ['dev']);
    assert.deepEqual(w.branches(w.source), ['dev']);
    assert.equal(w.at(w.source)('tag', '--list'), '');
  });

  it('a tag of the same name does not stop the deletion, and stays', () => {
    const w = split();
    w.git('push', '-q', 'origin', 'origin/dev:refs/tags/feat');
    const done = prune(w.clone, w.source, { rtip: w.rtip });
    assert.equal(state(done), 'unconfirmed deleted', done.stderr);
    assert.deepEqual(w.branches(w.source), ['dev']);
    assert.equal(w.at(w.source)('tag', '--list'), 'feat');
  });

  it('a local tip that moved since the plan is held, and so is its remote', () => {
    const w = split();
    const done = prune(w.clone, w.source, { ltip: w.rtip, rtip: w.rtip });
    assert.equal(state(done), 'held held', done.stderr);
    assert.deepEqual(w.branches(w.clone), ['dev', 'feat']);
    assert.deepEqual(w.branches(w.source), ['dev', 'feat']);
  });

  it('a worktree attached after confirmation protects the remote branch', () => {
    const w = split();
    w.git('worktree', 'add', '-q', join(w.root, 'active worktree'), 'feat');
    const done = prune(w.clone, w.source, { rtip: w.rtip });
    assert.equal(state(done), 'unconfirmed held', done.stderr);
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

  it('a remote tip that moves between the check and push survives', () => {
    const w = split();
    const later = w.git('rev-parse', 'dev');
    const done = sh(
      w.clone,
      `git() {
  if [ "$1" = push ]; then
    command git -C "$repo" update-ref refs/heads/feat "$later" "$rtip" || return
  fi
  command git "$@"
}
${recipes}`,
      { forge: 'github', repo: w.source, b: 'feat', rtip: w.rtip, later }
    );
    assert.match(state(done) ?? '', /^unconfirmed (held|failed)$/, done.stderr);
    assert.equal(w.at(w.source)('rev-parse', 'feat'), later);
  });

  for (const shell of ['sh', 'zsh']) {
    const error = spawnSync(shell, ['-c', ':']).error;
    const missing =
      error !== undefined && 'code' in error && error.code === 'ENOENT';
    it(
      `one leased push under ${shell} deletes independent tips when a sibling tip moves`,
      { skip: shell === 'zsh' && missing },
      () => {
        const w = split();
        w.at(w.source)('branch', 'other', w.ltip);
        const done = sh(
          w.clone,
          `git() {
  if [ "$1" = push ]; then
    echo push >> pushes
    command git -C "$repo" update-ref refs/heads/feat "$ltip" "$rtip" || return
  fi
  command git "$@"
}
gh() { printf '%s\\n' "$repo"; }
${cut('repository')}
unoccupied() { return 0; }
${cut('remote-delete')}
remote_delete "\${rtip}:refs/heads/feat" "\${ltip}:refs/heads/other"`,
          { forge: 'github', repo: w.source, ltip: w.ltip, rtip: w.rtip },
          shell
        );
        assert.equal(done.status, 0, done.stderr);
        assert.match(done.stdout, /^refs\/heads\/feat held$/m, done.stderr);
        assert.match(done.stdout, /^refs\/heads\/other deleted$/m, done.stderr);
        assert.equal(readFileSync(join(w.clone, 'pushes'), 'utf8'), 'push\n');
        assert.deepEqual(w.branches(w.source), ['dev', 'feat']);
        assert.equal(w.at(w.source)('rev-parse', 'feat'), w.ltip);
      }
    );
  }

  it('only a licensed force-permission hold lets a proven remote deletion proceed', () => {
    for (const [force_permission, remote_merge_proven] of [
      ['denied', 'yes'],
      ['denied', 'no'],
      ['unknown', 'yes']
    ] as const) {
      const w = split();
      w.git('branch', '--no-track', '-f', 'feat', w.rtip);
      w.at(w.source)('update-ref', 'refs/heads/feat', w.ltip, w.rtip);
      const done = sh(w.clone, recipes, {
        forge: 'github',
        repo: w.source,
        b: 'feat',
        ltip: w.rtip,
        rtip: w.ltip,
        category: '1',
        force_permission,
        remote_merge_proven
      });
      assert.deepEqual(w.branches(w.clone), ['dev', 'feat'], done.stdout);
      assert.deepEqual(
        w.branches(w.source),
        force_permission === 'denied' && remote_merge_proven === 'yes'
          ? ['dev']
          : ['dev', 'feat'],
        done.stdout
      );
    }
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

  it('forces a licensed deletion after either Git wording of the merge refusal', () => {
    for (const [message, expected] of [
      ["error: the branch 'feat' is not fully merged.", 'deleted deleted'],
      ["error: the branch 'feat' is not fully merged", 'deleted deleted'],
      ["error: cannot lock ref 'refs/heads/feat'", 'held held']
    ] as const) {
      const w = split();
      w.git('branch', '--no-track', '-f', 'feat', w.rtip);
      const done = sh(
        w.clone,
        `git() {
  if [ "$1" = branch ] && [ "$2" = -d ]; then
    printf '%s\\n' "$message" >&2
    return 1
  fi
  command git "$@"
}
${recipes}`,
        {
          forge: 'github',
          repo: w.source,
          b: 'feat',
          ltip: w.rtip,
          rtip: w.rtip,
          category: '1',
          message
        }
      );
      assert.equal(state(done), expected, done.stdout);
      const branches =
        expected === 'deleted deleted' ? ['dev'] : ['dev', 'feat'];
      assert.deepEqual(w.branches(w.clone), branches);
      assert.deepEqual(w.branches(w.source), branches);
    }
  });

  it('forge evidence from another repository deletes nothing on either side', () => {
    const w = split();
    const fork = join(w.root, 'fork.git');
    w.at(w.root)('clone', '-q', '--bare', w.source, fork);
    for (const repo of [fork, '']) {
      const done = prune(w.clone, repo, { ltip: w.ltip, rtip: w.rtip });
      assert.equal(done.status, 1, done.stdout);
      assert.match(done.stderr, /deleting nothing/);
      assert.deepEqual(w.branches(w.clone), ['dev', 'feat']);
      assert.deepEqual(w.branches(w.source), ['dev', 'feat']);
    }
  });

  it('a remote that pushes elsewhere holds the remote side alone', () => {
    const w = split();
    const fork = join(w.root, 'fork.git');
    w.at(w.root)('clone', '-q', '--bare', w.source, fork);
    w.git('remote', 'set-url', '--push', 'origin', fork);
    const held = (ltip: string) => {
      const done = prune(w.clone, w.source, { ltip, rtip: w.rtip });
      assert.equal(
        state(done),
        `${ltip ? 'deleted' : 'unconfirmed'} held`,
        done.stderr
      );
      assert.deepEqual(w.branches(w.source), ['dev', 'feat']);
      assert.deepEqual(w.branches(fork), ['dev', 'feat']);
    };
    held('');
    // A second push URL: git would delete the branch in both.
    w.git('remote', 'set-url', '--add', '--push', 'origin', w.source);
    held('');
    held(w.ltip);
    assert.deepEqual(w.branches(w.clone), ['dev']);
  });
});

describe('forge reads use the verified host and project', () => {
  type Urls = [http: string, ssh: string];
  /** What the recipe asks the forge for, and whether each endpoint is one the forge lists. */
  const asked = (forge: string, from: string, to: string, listed: Urls) => {
    const { clone, git } = world();
    git('remote', 'set-url', 'origin', from);
    git('remote', 'set-url', '--push', 'origin', to);
    const [http, ssh] = listed;
    const done = sh(
      clone,
      `gh() { echo "asked $3" >&2; printf '%s\\n' "$http" "$ssh"; }
glab() { echo "asked $3" >&2; printf '{"http_url_to_repo":"%s","ssh_url_to_repo":"%s"}' "$http" "$ssh"; }
${cut('repository')}
listed "$(git remote get-url "$remote")" && echo fetch
listed "$(git remote get-url --push --all "$remote")" && echo push`,
      {
        forge,
        http,
        ssh,
        qualified: 'github.com/Owner/Repo',
        webUrl: 'https://gitlab.example.com/g/s/r'
      }
    );
    return [
      done.stderr.trim(),
      ...done.stdout.trim().split('\n').filter(Boolean)
    ];
  };
  const github: Urls = [
    'https://github.com/Owner/Repo',
    'git@github.com:Owner/Repo.git'
  ];
  const gitlab: Urls = [
    'https://gitlab.example.com/g/s/r.git',
    'ssh://git@gitlab.example.com:2222/g/s/r.git'
  ];

  it('either listed URL is the project, on each side', () => {
    const https = 'https://token@GITHUB.com:443/Owner/Repo.git';
    const ssh = 'git@github.com:Owner/Repo.git';
    for (const to of [
      https,
      ssh,
      'git+ssh://git@github.com:22/Owner/Repo',
      'ssh+git://git@github.com/Owner/Repo'
    ])
      assert.deepEqual(asked('github', https, to, github), [
        'asked github.com/Owner/Repo',
        'fetch',
        'push'
      ]);
    assert.deepEqual(asked('gitlab', gitlab[0], gitlab[1], gitlab), [
      'asked https://gitlab.example.com/g/s/r',
      'fetch',
      'push'
    ]);
  });

  it('a port, a path and a fork are told apart', () => {
    for (const to of [
      'git@gitlab.example.com:2222/g/s/r.git',
      'ssh://git@gitlab.example.com/g/s/r.git',
      'https://gitlab.example.com:8443/g/s/r.git',
      'http://gitlab.example.com:443/g/s/r.git',
      'https://gitlab.example.com/g/S/r.git',
      'https://gitlab.example.com/fork/r.git'
    ])
      assert.deepEqual(
        asked('gitlab', gitlab[0], to, gitlab),
        ['asked https://gitlab.example.com/g/s/r', 'fetch'],
        to
      );
    // An ssh host alias names the project and proves nothing about the host behind it.
    assert.deepEqual(
      asked('github', 'git@work:owner/repo.git', github[1], github),
      ['asked github.com/Owner/Repo', 'push']
    );
  });

  function checkReads(text: string) {
    const reads =
      text.match(/\b(?:gh|glab) (?:(?:pr|mr) list|repo view|api) [^\n`]*/g) ??
      [];
    const actor = 'gh api --hostname "$host" user) || exit 1';
    assert.equal(reads.filter((read) => read === actor).length, 1);
    const scoped = reads.filter(
      (read) => read !== actor && read !== 'gh api … --method DELETE'
    );
    assert.ok(
      scoped.length >= 10,
      `only ${scoped.length} repository reads found`
    );
    for (const read of scoped)
      assert.match(
        read,
        /(?:--repo|repo view) "\$(?:qualified|webUrl)"|--hostname "\$host"(?: --paginate)? "(?:repos\/\$repository|projects\/\$project)(?:\/|")/,
        read
      );
  }

  it('pins the account read to its host and every repository read to its project', () => {
    checkReads(reference);
    for (const [command, unbound] of [
      ['gh api --hostname "$host" user', 'gh api user'],
      ['gh api --hostname "$host" user', 'gh api --hostname "$other" user'],
      ['"repos/$repository"', '"repos/$repository-other"'],
      ['gh pr list --repo "$qualified"', 'gh pr list']
    ] as const)
      assert.throws(() => checkReads(reference.replace(command, unbound)), {
        name: 'AssertionError'
      });
  });
});
