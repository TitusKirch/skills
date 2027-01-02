// The recipes that read a merged request's source branch back, run as printed.
//
// Unattended, `merge-deps` merges without deleting the source branch and offers the human a
// deletion command only where the branch still points at the head it assessed. Two ways that
// went wrong: the GitLab read-back took `404` out of glab's error text, and a failed
// connection to project 40442 carries `404` in the URL it prints, so no response at all read
// as "the forge deleted it". And the offered command deleted by name alone, so a bot that
// reused the branch between the report and the human would lose its new tip.
//
// And the recipe that reads who pushed a GitHub request's branch: a commit keeps the bot's
// account when somebody else cherry-picks and pushes it, so the commits alone do not say.
//
// And the recipe that checks a request's head out: to reclaim its own path it pruned every
// worktree of the repository whose directory was missing at that moment.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT, checkoutRuntime } from './helpers.ts';

const mergeSkill = join(ROOT, 'skills/repo/merge-deps');
const reference = readFileSync(join(mergeSkill, 'REFERENCE.md'), 'utf8');
const recipeOf = (name: string) => {
  const from = reference.indexOf(`# ${name}:begin`);
  const to = reference.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return reference.slice(from, to);
};

const scratch = mkdtempSync(join(tmpdir(), 'branch-cleanup-'));
after(() => rmSync(scratch, { recursive: true, force: true }));
let count = 0;

const run = (cwd: string, cmd: string, args: string[]) =>
  spawnSync(cmd, args, { cwd, encoding: 'utf8' });
const git = (cwd: string, ...args: string[]) => {
  const r = run(cwd, 'git', args);
  assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  return r.stdout.trim();
};

/** A bare "forge" repository whose `dependabot/x` branch holds two commits, and a clone. */
const forge = () => {
  const dir = join(scratch, String(count++));
  mkdirSync(dir);
  const bare = join(dir, 'src.git');
  const work = join(dir, 'work');
  git(dir, 'init', '-q', '--bare', bare);
  git(dir, 'init', '-q', '-b', 'main', work);
  git(work, 'config', 'user.name', 't');
  git(work, 'config', 'user.email', 't@example.invalid');
  git(work, 'config', 'commit.gpgsign', 'false');
  git(work, 'commit', '-q', '--allow-empty', '-m', 'chore: a');
  const assessed = git(work, 'rev-parse', 'HEAD');
  git(work, 'push', '-q', bare, 'HEAD:refs/heads/dependabot/x');
  git(work, 'commit', '-q', '--allow-empty', '-m', 'chore: b');
  const reused = git(work, 'rev-parse', 'HEAD');
  return { dir, bare, work, assessed, reused };
};

it('requires both HEAD and the pushed target to permit a merge', () => {
  const { dir, work, bare, assessed } = forge();
  const folder = join(dir, 'tituskirch-skills');
  mkdirSync(folder);
  const patch = { mergeDeps: { merge: 'patch' } };
  const config = join(work, '.tituskirch-skills.json');
  writeFileSync(join(folder, 'config.json'), JSON.stringify(patch));
  writeFileSync(
    join(work, '.tituskirch-skills.local.json'),
    JSON.stringify(patch)
  );
  const skill = join(ROOT, 'skills/repo/merge-deps');
  const mode = (governing: string, profile?: string, tier = false) => {
    const recipe = recipeOf('merge-mode');
    const result = spawnSync(
      'sh',
      [
        '-c',
        `${recipe}\nprintf '%s %s\\n' "$mode" "$confirm"\n${tier ? 'printf "%s" "$zeroMinorIsMajor"' : ''}`
      ],
      {
        cwd: work,
        encoding: 'utf8',
        env: {
          PATH: process.env.PATH ?? '',
          HOME: dir,
          XDG_CONFIG_HOME: dir,
          TITUSKIRCH_SKILLS_PROFILE: profile,
          ...checkoutRuntime(skill),
          skill,
          governing
        }
      }
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const commit = (settings: object) => {
    writeFileSync(config, JSON.stringify(settings));
    git(work, 'add', config);
    git(work, 'commit', '-qm', 'change policy');
    return git(work, 'rev-parse', 'HEAD');
  };
  assert.equal(mode(assessed), 'false always');
  const pushed = commit(patch);
  assert.equal(mode(assessed), 'false always');
  git(work, 'push', '-q', bare, 'HEAD:refs/heads/dev');
  assert.equal(mode(pushed), 'patch major');
  assert.equal(mode(pushed, 'upkeep'), 'false always');
  writeFileSync(config, JSON.stringify({ mergeDeps: false }));
  assert.equal(mode(pushed), 'patch major');
  const strict = commit({ mergeDeps: { merge: 'all', confirm: 'always' } });
  git(work, 'push', '-q', bare, 'HEAD:refs/heads/dev');
  assert.equal(mode(pushed), 'patch always');
  commit({ mergeDeps: false });
  assert.equal(mode(pushed), 'false always');
  const legacy = commit({ ...patch, attended: false });
  git(work, 'push', '-q', bare, 'HEAD:refs/heads/dev');
  assert.equal(mode(pushed), 'false always');
  commit(patch);
  assert.equal(mode(legacy), 'false always');
  assert.equal(mode(strict), 'patch always');
  const major = commit({ mergeDeps: { merge: 'all', zeroMinorIsMajor: true } });
  git(work, 'push', '-q', bare, 'HEAD:refs/heads/dev');
  assert.equal(mode(strict, undefined, true), 'all always\ntrue');
  commit({ mergeDeps: { merge: 'all', zeroMinorIsMajor: false } });
  assert.equal(mode(major, undefined, true), 'all major\ntrue');
  assert.equal(mode(strict, undefined, true), 'all always\nfalse');
  commit({ mergeDeps: { merge: 'all', zeroMinorIsMajor: 'false' } });
  assert.equal(mode(strict), 'false always');
});

const tip = (bare: string) =>
  run(bare, 'git', [
    'rev-parse',
    '-q',
    '--verify',
    'refs/heads/dependabot/x'
  ]).stdout.trim();

/** A stub CLI on PATH: `body` is the script after the shebang. */
const stub = (dir: string, name: string, body: string) => {
  const bin = join(dir, 'bin');
  mkdirSync(bin, { recursive: true });
  const file = join(bin, name);
  writeFileSync(file, `#!/bin/sh\n${body}\n`);
  chmodSync(file, 0o755);
  return bin;
};

const runRecipe = (
  dir: string,
  bin: string,
  recipe: string,
  env: Record<string, string>
) => {
  const r = spawnSync(
    'sh',
    ['-c', `${recipe}\nprintf '%s\\n' "$cleanup" "$command"`],
    {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        ...checkoutRuntime(mergeSkill),
        skill: mergeSkill,
        ...env,
        PATH: `${bin}:${process.env.PATH}`
      }
    }
  );
  assert.equal(r.status, 0, r.stderr);
  const [cleanup = '', command = ''] = r.stdout.split('\n');
  return { cleanup, command, diagnostic: r.stderr };
};

/** The human runs the offered command from a clone. */
const runCommand = (cwd: string, command: string) =>
  spawnSync('sh', ['-c', command], { cwd, encoding: 'utf8' });

// What real glab 1.111.0 writes with --include: the status line, CRLF headers, a blank CRLF
// line, then the body with no trailing newline. On a failed connection: nothing on stdout,
// and a diagnostic carrying the request URL on stderr.
const glabStub = (bare: string, branchCase: string, head = '') => `
case "$*" in
*"repository/branches/"*)
  case "${branchCase}" in
  ok) printf 'HTTP/1.1 200 OK\\nContent-Type: application/json\\r\\n\\r\\n{"name":"dependabot/x","commit":{"id":"${head}"}}'; exit 0 ;;
  gone) printf 'HTTP/1.1 404 Not Found\\nContent-Type: application/json\\r\\n\\r\\n{"message":"404 Branch Not Found"}'
        echo 'glab: 404 Branch Not Found (HTTP 404)' >&2; exit 1 ;;
  noproject) printf 'HTTP/1.1 404 Not Found\\nContent-Type: application/json\\r\\n\\r\\n{"message":"404 Project Not Found"}'
        echo 'glab: 404 Project Not Found (HTTP 404)' >&2; exit 1 ;;
  error) printf 'HTTP/1.1 500 Internal Server Error\\nContent-Type: application/json\\r\\n\\r\\n{"message":"500 Internal Server Error"}'
        echo 'glab: 500 Internal Server Error (HTTP 500)' >&2; exit 1 ;;
  refused) echo '  Get "https://127.0.0.1:18099/api/v4/projects/40442/repository/branches/dependabot%2Fx": dial tcp 127.0.0.1:18099: connect: connection refused.' >&2; exit 1 ;;
  esac ;;
*"projects/40442"*) printf '{"id":40442,"http_url_to_repo":"${bare}"}' ;;
*) echo "stub glab: unexpected $*" >&2; exit 2 ;;
esac`;

const gitlab = (
  branchCase: string,
  head: (f: ReturnType<typeof forge>) => string = () => ''
) => {
  const f = forge();
  const bin = stub(f.dir, 'glab', glabStub(f.bare, branchCase, head(f)));
  const after = JSON.stringify({
    state: 'merged',
    source_project_id: 40442,
    source_branch: 'dependabot/x'
  });
  const out = runRecipe(f.dir, bin, recipeOf('branch-cleanup-gitlab'), {
    after,
    assessed_head: f.assessed
  });
  return { ...f, ...out };
};

describe('GitLab: a missing branch is told apart from a failed lookup', () => {
  it('a branch at the assessed head is standing', () => {
    const r = gitlab('ok', (f) => f.assessed);
    assert.equal(r.cleanup, 'standing');
  });

  it('a branch past the assessed head has moved, with no command', () => {
    const r = gitlab('ok', () => '0123456789abcdef0123456789abcdef01234567');
    assert.equal(
      r.cleanup,
      'moved to 0123456789abcdef0123456789abcdef01234567'
    );
    assert.equal(r.command, '');
  });

  it('a confirmed 404 for the branch is gone, with no command', () => {
    const r = gitlab('gone');
    assert.equal(r.cleanup, 'gone');
    assert.equal(r.command, '');
  });

  it('a refused connection to project 40442 is unreadable, never gone', () => {
    const r = gitlab('refused');
    assert.equal(r.cleanup, 'unreadable');
    assert.equal(r.command, '');
  });

  it('a 404 for the project, not the branch, is unreadable', () => {
    const r = gitlab('noproject');
    assert.equal(r.cleanup, 'unreadable');
    assert.equal(r.command, '');
  });

  it('a server error is unreadable', () => {
    const r = gitlab('error');
    assert.equal(r.cleanup, 'unreadable');
    assert.equal(r.command, '');
  });
});

const ghStub = (bare: string, branchCase: string, head = '') => `
printf '%s\\n' "$*" >> calls
echo private-warning >&2
case "$*" in
*"pulls/7"*) printf '{"head":{"ref":"dependabot/x","repo":{"id":17,"full_name":"o/r","clone_url":"${bare}"}}}' ;;
*"repos/o/r/git/ref/heads/dependabot/x"*)
  case "${branchCase}" in
  ok) echo '${head}' ;;
  gone|hidden|replaced|deniedsource) echo 'gh: Not Found (HTTP 404)' >&2; exit 1 ;;
  refused) echo 'gh: private-body (HTTP 404)'; echo 'error connecting to api.github.com' >&2; exit 1 ;;
  denied) echo 'gh: private-error (HTTP 403)' >&2; exit 1 ;;
  malformed) echo 'private-body'; echo '${'b'.repeat(40)}' ;;
  moved) echo '${'b'.repeat(40)}' ;;
  esac ;;
*"repos/o/r")
  case "${branchCase}" in
  hidden) echo 'gh: Not Found (HTTP 404)' >&2; exit 1 ;;
  deniedsource) echo 'gh: private-error (HTTP 403)' >&2; exit 1 ;;
  replaced) echo '{"id":42,"full_name":"o/r","clone_url":"${bare}"}' ;;
  *) echo '{"id":17,"full_name":"o/r","clone_url":"${bare}"}' ;;
  esac ;;
*) echo "stub gh: unexpected $*" >&2; exit 2 ;;
esac`;

describe('the offered deletion is bound to the assessed head and the source repository', () => {
  for (const forgeName of ['github', 'gitlab'] as const) {
    const read = (f: ReturnType<typeof forge>) => {
      if (forgeName === 'gitlab') {
        const bin = stub(f.dir, 'glab', glabStub(f.bare, 'ok', f.assessed));
        return runRecipe(f.dir, bin, recipeOf('branch-cleanup-gitlab'), {
          after: JSON.stringify({
            state: 'merged',
            source_project_id: 40442,
            source_branch: 'dependabot/x'
          }),
          assessed_head: f.assessed
        });
      }
      const bin = stub(f.dir, 'gh', ghStub(f.bare, 'ok', f.assessed));
      return runRecipe(f.dir, bin, recipeOf('branch-cleanup-github'), {
        n: '7',
        assessed_head: f.assessed
      });
    };

    it(`${forgeName}: standing → the command deletes the branch`, () => {
      const f = forge();
      const r = read(f);
      assert.equal(r.diagnostic, '');
      assert.equal(r.cleanup, 'standing');
      assert.notEqual(r.command, '');
      const done = runCommand(f.work, r.command);
      assert.equal(done.status, 0, done.stderr);
      assert.equal(tip(f.bare), '', 'the branch is deleted');
    });

    it(`${forgeName}: the branch reused after the report → the command deletes nothing`, () => {
      const f = forge();
      const r = read(f);
      assert.equal(r.cleanup, 'standing');
      // the bot pushes a new tip onto the same branch name before the human acts
      git(f.work, 'push', '-q', f.bare, `${f.reused}:refs/heads/dependabot/x`);
      const done = runCommand(f.work, r.command);
      assert.notEqual(done.status, 0, 'the command must refuse a moved branch');
      assert.equal(tip(f.bare), f.reused, 'the new tip is still there');
    });
  }

  it('github: only a ref 404 checks the original repository and reports private remedies on gaps', () => {
    const absent = '404 absent or hidden, check path and access\n';
    for (const [branchCase, diagnostic, reads] of [
      ['gone', '', 3],
      ['hidden', 'gh CLI: ' + absent, 3],
      ['deniedsource', 'gh CLI: 403, request permission\n', 3],
      ['replaced', absent, 3],
      ['refused', 'gh CLI: unknown state, check network\n', 2],
      ['denied', 'gh CLI: 403, request permission\n', 2],
      ['malformed', 'Invalid ref, verify head\n', 2],
      ['moved', '', 2]
    ] as const) {
      const dir = join(scratch, String(count++));
      const bin = stub(dir, 'gh', ghStub('private-url', branchCase));
      const r = runRecipe(dir, bin, recipeOf('branch-cleanup-github'), {
        host: 'github.com',
        repository: 'acme/app',
        n: '7',
        assessed_head: 'a'.repeat(40)
      });
      const expected = branchCase === 'gone' ? 'gone' : 'unreadable';
      assert.equal(
        r.cleanup,
        branchCase === 'moved' ? 'moved to ' + 'b'.repeat(40) : expected
      );
      assert.equal(r.command, '');
      assert.equal(r.diagnostic, diagnostic);
      assert.deepEqual(
        readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n'),
        [
          'api --hostname github.com repos/acme/app/pulls/7',
          'api --hostname github.com repos/o/r/git/ref/heads/dependabot/x --jq .object.sha',
          ...(reads === 3 ? ['api --hostname github.com repos/o/r'] : [])
        ]
      );
    }
  });
});

describe("the source tree reclaims its own path and nobody else's", () => {
  it('survives its own lost directory and keeps a worktree that is unplugged', () => {
    const { dir, bare, work, assessed } = forge();
    git(work, 'remote', 'add', 'origin', bare);
    git(work, 'push', '-q', 'origin', `${assessed}:refs/pull/7/head`);
    const checkout = () =>
      spawnSync('sh', ['-c', recipeOf('source-tree')], {
        cwd: work,
        encoding: 'utf8',
        env: { ...process.env, n: '7', remote: 'origin' }
      });
    const tree = join(work, '.git', 'tituskirch-skills', 'merge-deps', '7');
    const first = checkout();
    assert.equal(first.status, 0, first.stderr);

    // Somebody's checkout with a staged file, on a drive that is not mounted right now.
    const other = join(dir, 'other');
    git(work, 'worktree', 'add', '-q', '--detach', other);
    writeFileSync(join(other, 'staged.txt'), 'kept\n');
    git(other, 'add', 'staged.txt');
    renameSync(other, `${other}-unplugged`);
    // And this recipe's own tree, gone without being removed.
    renameSync(tree, join(dir, 'lost'));

    const second = checkout();
    assert.equal(second.status, 0, second.stderr);
    assert.equal(git(tree, 'rev-parse', 'HEAD'), assessed);
    renameSync(`${other}-unplugged`, other);
    assert.equal(git(other, 'status', '--porcelain'), 'A  staged.txt');
  });
});

it('recognizes Dependabot from a verified PR without another forge call', () => {
  const user = { login: 'dependabot[bot]', type: 'Bot' };
  const author = { login: 'app/dependabot', is_bot: true };
  const accepts = (pr: object) => {
    const script = `gh() { echo 'unexpected gh' >&2; exit 1; }
${recipeOf('github-author')}`;
    const run = spawnSync('sh', ['-c', script], {
      env: { PATH: process.env.PATH, pr: JSON.stringify(pr), bot: '42' },
      encoding: 'utf8'
    });
    assert.equal(run.stderr, '');
    return run.status === 0;
  };
  assert.ok(accepts({ user }));
  assert.ok(accepts({ user: { ...user, id: 42 } }));
  assert.ok(accepts({ author }));
  for (const other of [
    { user: { ...user, id: 49699333 } },
    { user, author: { ...author, login: 'app/other' } },
    { user: { ...user, type: 'User' } },
    { user: { ...user, login: 'dependabot-preview[bot]' } },
    { author: { ...author, is_bot: 'false' } },
    { author: { ...author, login: 'app/other' } },
    { title: 'app/dependabot' }
  ])
    assert.ok(!accepts(other), JSON.stringify(other));
});

describe("GitHub: every push to the branch since its creation is the bot's", () => {
  const BOT = { id: 49699333, login: 'dependabot[bot]' };
  const DEV = { id: 1001, login: 'dev' };
  const NONE = '0'.repeat(40);
  const [A, B, C] = ['a', 'b', 'c'].map((x) => x.repeat(40)) as [
    string,
    string,
    string
  ];
  const entry = (
    activity_type: string,
    before: string,
    after: string,
    actor: typeof BOT | null = BOT
  ) => ({ activity_type, actor, before, after });
  const created = entry('branch_creation', NONE, A);

  /** Runs the recipe against `pages` of activity, newest first; `rc` is what gh exits with. */
  const pushes = (pages: unknown[][], rc = 0, head = B) => {
    const dir = mkdtempSync(join(scratch, 'pushes-'));
    writeFileSync(
      join(dir, 'activity'),
      pages.map((p) => JSON.stringify(p)).join('')
    );
    const bin = stub(
      dir,
      'gh',
      `case "$*" in
'api --hostname ghe.example.test users/dependabot[bot] --jq .id') echo ${BOT.id} ;;
'api --hostname ghe.example.test --method GET repos/octo/app/activity --paginate -f ref=refs/heads/dependabot/x -f per_page=100') cat '${dir}/activity'; exit ${rc} ;;
*) echo "stub gh: unexpected $*" >&2; exit 2 ;;
esac`
    );
    const r = spawnSync('sh', ['-c', recipeOf('github-pushes')], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        branch: 'dependabot/x',
        host: 'ghe.example.test',
        repository: 'octo/app',
        GH_REPO: 'github.com/other/default',
        assessed_head: head
      }
    });
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim().replace(/^pushes=/, '');
  };

  it('passes an ordinary request, as opened and as rebased by the bot', () => {
    assert.equal(pushes([[created]], 0, A), 'bot');
    assert.equal(pushes([[entry('force_push', A, B), created]]), 'bot');
    assert.equal(pushes([[entry('force_push', A, B)], [created]]), 'bot');
  });

  it('passes a name the bot reuses, whoever pushed or deleted the older branch', () => {
    assert.equal(
      pushes([
        [
          entry('branch_creation', NONE, B),
          entry('branch_deletion', C, NONE, DEV),
          entry('push', A, C, DEV),
          created
        ]
      ]),
      'bot'
    );
  });

  it('names a push by anybody else, also under a later push of the bot', () => {
    assert.equal(
      pushes([[entry('force_push', A, B, DEV), created]]),
      'force_push by dev'
    );
    assert.equal(
      pushes([[entry('force_push', C, B), entry('push', A, C, DEV), created]]),
      'push by dev'
    );
    assert.equal(
      pushes([[entry('branch_creation', NONE, B, DEV)]]),
      'branch_creation by dev'
    );
    assert.notEqual(pushes([[entry('push', A, B, null), created]]), 'bot');
  });

  it('never passes a failed, empty or incomplete read, or one without the head', () => {
    assert.equal(
      pushes([[entry('force_push', A, B), created]], 1),
      'unreadable'
    );
    for (const pages of [[], [[]], [[entry('force_push', A, B)]], [[created]]])
      assert.match(pushes(pages), /^incomplete/);
  });
});

it('reuses only a matching Dependabot result and discards incomplete fallback reads', () => {
  const dir = join(scratch, String(count++));
  const bin = stub(
    dir,
    'gh',
    `
    test "$*" = "api --hostname github.com --method GET --paginate --slurp repos/acme/app/dependabot/alerts?state=open&per_page=100" || exit 1
    test -z "$DEBUG$GH_DEBUG" || exit 1
    echo private-diagnostic >&2
    printf '%s\n' "$ERROR" >&2
    echo called >> calls
    printf '%s' "$REPLY_PAGES"
    exit "$STATUS"`
  );
  const binding = {
    host: 'github.com',
    id: 12,
    ref: 'refs/heads/main',
    head: 'a'.repeat(40)
  };
  const read = (
    snapshot: unknown,
    pages: unknown,
    status = 0,
    error = '',
    remedy = ''
  ) => {
    writeFileSync(join(dir, 'calls'), '');
    const result = spawnSync(
      'bash',
      ['-uc', recipeOf('advisories') + '\nprintf "%s" "$advisories"'],
      {
        cwd: dir,
        encoding: 'utf8',
        env: {
          PATH: bin + ':' + process.env.PATH,
          ...checkoutRuntime(mergeSkill),
          skill: mergeSkill,
          ERROR: error,
          GH_DEBUG: 'api',
          DEBUG: 'true',
          host: 'github.com',
          repository: 'acme/app',
          snapshot: snapshot === null ? '' : JSON.stringify(snapshot),
          binding: JSON.stringify(binding),
          STATUS: String(status),
          REPLY_PAGES: JSON.stringify(pages)
        }
      }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, remedy);
    if (status && snapshot === null)
      assert.equal(readFileSync(join(dir, 'calls'), 'utf8'), 'called\n');
    assert.doesNotMatch(result.stdout, /private-/);
    return result.stdout === 'unknown'
      ? result.stdout
      : JSON.parse(result.stdout);
  };
  const proof = (target: typeof binding) =>
    createHash('sha256')
      .update([target.host, target.id, target.ref, target.head, ''].join('\n'))
      .digest('hex');
  const complete = {
    binding: proof(binding),
    dependabot: 2,
    no_pr: 1,
    no_fix: 0
  };
  assert.deepEqual(read(complete, null, 1), {
    reused: 2,
    no_pr: 1,
    no_fix: 0
  });
  const alert = {
    number: 1,
    state: 'open',
    dependency: { package: { name: 'pkg' } },
    security_vulnerability: { first_patched_version: null },
    title: 'private-content'
  };
  const pages = [
    [alert],
    [
      {
        ...alert,
        number: 2,
        security_vulnerability: {
          first_patched_version: { identifier: '2.0.0' }
        }
      }
    ]
  ];
  // A stale or incomplete reader result cannot become a fresh count just
  // because the queue's headerless PR lookup would return an empty array.
  for (const snapshot of [
    {},
    { ...complete, dependabot: 'unknown' },
    { ...complete, binding: proof({ ...binding, head: 'b'.repeat(40) }) },
    { ...complete, no_pr: 'unknown' }
  ])
    assert.equal(read(snapshot, [[]]), 'unknown');
  for (const snapshot of [
    null,
    { ...complete, no_pr: 'unknown' },
    { ...complete, no_fix: 'unknown' },
    { ...complete, no_pr: 3 }
  ]) {
    assert.deepEqual(read(snapshot, pages), [
      { number: 1, pkg: 'pkg', fix: null },
      { number: 2, pkg: 'pkg', fix: '2.0.0' }
    ]);
  }
  assert.deepEqual(read(null, [[]]), []);
  assert.equal(read(null, []), 'unknown');
  assert.equal(read(null, [[], []]), 'unknown');
  assert.equal(read(null, [[alert], []]), 'unknown');
  assert.equal(read(null, [[alert], [alert]]), 'unknown');
  for (const [error, remedy] of [
    ['gh: private-error (HTTP 401)', '401, authenticate'],
    ['gh: private-error (HTTP 403)', '403, request permission'],
    [
      'gh: private-error (HTTP 404)',
      '404 absent or hidden, check path and access'
    ],
    [
      'HTTP 429\nX-RateLimit-Reset: 1893456000',
      'rate limited, wait for reset 1893456000'
    ],
    [
      'HTTP 403\nX-RateLimit-Remaining: 0\nX-RateLimit-Reset: 1893456000private',
      'rate limited, wait for reset'
    ],
    [
      'connection refused https://private.example/404',
      'unknown state, check network'
    ]
  ] as const)
    assert.equal(
      read(null, pages, 1, error, 'gh CLI: ' + remedy + '\n'),
      'unknown'
    );
  const missing = spawnSync(
    'bash',
    [
      '-uc',
      'PATH=/nonexistent\n' +
        recipeOf('advisories') +
        '\nprintf "%s" "$advisories"'
    ],
    { cwd: dir, encoding: 'utf8', env: { PATH: process.env.PATH } }
  );
  assert.equal(missing.status, 0);
  assert.equal(missing.stdout, 'unknown');
  assert.equal(missing.stderr, 'Install missing gh\n');
});
