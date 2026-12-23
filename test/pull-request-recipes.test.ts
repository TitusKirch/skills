// The ranges `pull-request` reads a branch's content from, run as printed.
//
// They named the base by its short name, which is the local branch. That one is as old as its
// last pull, so what had landed on the destination since went into the title and the summary.
// Nothing compared the head with its published copy, which is the one the request is made from;
// then that copy was read as last fetched wherever the user had named the base. A head deleted on
// the remote kept its tracking ref here, and a new branch of that name was stopped by it.
// And the lookup of an existing request showed one match without its base, so a push could change
// somebody else's request, or an own one into another base, unseen.

import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT, checkoutRuntime } from './helpers.ts';

const root = mkdtempSync(join(tmpdir(), 'pull-request-'));
after(() => rmSync(root, { recursive: true, force: true }));

/** Step 1's refresh as printed. It names the base and leaves the refs step 2 reads. */
const refreshBase = (cwd: string, named = '') => {
  const skill = join(ROOT, 'skills/repo/pull-request');
  const recipe = readFileSync(join(skill, 'REFERENCE.md'), 'utf8')
    .split('# base:begin')[1]
    ?.split('# base:end')[0];
  assert.ok(recipe, 'the base recipe is gone');
  const done = spawnSync(
    'sh',
    ['-c', `${recipe}\nprintf '%s (%s)' "$base" "$source"`],
    {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        ...checkoutRuntime(skill),
        skill,
        remote: 'origin',
        named
      }
    }
  );
  return done.status === 0 ? done.stdout : done.stderr;
};

describe('the content of a branch is read against the base the request gets', () => {
  const seed = join(root, 'seed');
  const clone = join(root, 'clone');
  const at =
    (cwd: string) =>
    (...args: string[]) =>
      execFileSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
        { cwd, encoding: 'utf8' }
      );
  const commit = (cwd: string, file: string, subject: string) => {
    writeFileSync(join(cwd, file), `${subject}\n`);
    at(cwd)('add', '-A');
    at(cwd)('commit', '-q', '-m', subject);
  };
  execFileSync('git', ['init', '-q', '-b', 'main', seed]);
  commit(seed, 'readme.md', 'Start');
  execFileSync('git', ['clone', '-q', seed, clone]);
  // The destination moves on, and the feature starts from it. The local `main` stays behind.
  commit(seed, 'defaults.ini', 'Update shared defaults');
  at(clone)('fetch', '-q', 'origin');
  at(clone)('switch', '-q', '--no-track', '-c', 'feature', 'origin/main');
  commit(clone, 'guide.md', 'Document the setting');

  const text = readFileSync(
    join(ROOT, 'skills/repo/pull-request/SKILL.md'),
    'utf8'
  );
  const step = text.slice(
    text.indexOf("### 2. Gather the branch's content"),
    text.indexOf('### 3. ')
  );

  /** The log and the stat as printed, over the copies of the base named in `bases`. */
  const content = (...bases: string[]) => {
    const printed = (pattern: RegExp, commit = '') => {
      const command = step.match(pattern)?.[1];
      assert.ok(command, `${pattern} is gone`);
      const args = command
        .replace('<that commit>', commit)
        .replace('<bases>', bases.join(' '))
        .split(' ')
        .slice(1);
      return at(clone)(...args).trim();
    };
    const from = printed(/`(git merge-base HEAD <bases>)`/);
    return {
      log: printed(/`(git log [^`]*)`/),
      stat: printed(/`(git diff --stat [^`]*)`/, from)
    };
  };
  const featureOnly = ({ log, stat }: { log: string; stat: string }) => {
    assert.match(log, /Document the setting/);
    assert.doesNotMatch(log, /Update shared defaults/);
    assert.match(stat, /guide\.md/);
    assert.doesNotMatch(stat, /defaults\.ini/);
  };

  it('a local base that is behind adds nothing', () => {
    featureOnly(content('main', 'origin/main'));
  });

  it('nor does a stale ref of the destination beside a local base that was pulled', () => {
    const start = at(clone)('rev-parse', 'main').trim();
    at(clone)('update-ref', 'refs/remotes/upstream/main', start);
    at(clone)('branch', '-q', 'pulled', 'origin/main');
    featureOnly(content('pulled', 'upstream/main'));
  });

  it('a directory named like the base is no obstacle', () => {
    mkdirSync(join(clone, 'main'));
    featureOnly(content('main', 'origin/main'));
  });

  it('a commit the local base holds alone is in the request, so it is in the summary', () => {
    at(clone)('switch', '-q', '--no-track', '-c', 'ahead', 'origin/main');
    commit(clone, 'export.ts', 'Add export');
    at(clone)('switch', '-q', '-c', 'topic');
    commit(clone, 'export.md', 'Describe export');
    const { log, stat } = content('origin/main');
    const both = content('ahead', 'origin/main');
    at(clone)('switch', '-q', 'feature');
    assert.match(log, /Describe export[\s\S]*Add export/);
    assert.match(stat, /export\.ts/);
    // `ahead` beside it would hide that commit. So a fetched ref is read alone; without a fetch
    // the local base can be the newer copy (above), and the plan names what it hides.
    assert.doesNotMatch(both.log, /Add export/);
  });

  it('a published head that is ahead shows what the plan would leave out', () => {
    const command = step.match(/`(git log refs\/remotes\/<remote>[^`]*)`/)?.[1];
    assert.ok(command, 'nothing compares the head with its published copy');
    /** The subjects the published `feature` holds and the checkout does not. */
    const missing = () =>
      at(clone)(
        ...command
          .replace('<remote>/<head>', 'origin/feature')
          .split(' ')
          .slice(1)
      );
    const publish = (sha: string) =>
      at(clone)('update-ref', 'refs/remotes/origin/feature', sha);
    const head = at(clone)('rev-parse', 'feature').trim();
    // Pushed as it is, and then with one more commit here: an ordinary run either way.
    publish(head);
    assert.equal(missing(), '');
    publish(at(clone)('rev-parse', 'feature~1').trim());
    assert.equal(missing(), '');
    // One more commit from another checkout.
    at(clone)('switch', '-q', '-c', 'second');
    commit(clone, 'retry.ts', 'Retry from the other checkout');
    publish(at(clone)('rev-parse', 'second').trim());
    at(clone)('switch', '-q', 'feature');
    assert.match(missing(), /Retry from the other checkout/);
    assert.doesNotMatch(missing(), /Document the setting/);
  });
});

describe('the published head is refreshed, whoever named the base', () => {
  const text = readFileSync(
    join(ROOT, 'skills/repo/pull-request/SKILL.md'),
    'utf8'
  );
  const guard = text.match(/`(git log refs\/remotes\/<remote>[^`]*)`/);
  const world = mkdtempSync(join(root, 'published-'));
  const git = (cwd: string, ...args: string[]) => {
    const done = spawnSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
      { cwd: join(world, cwd), encoding: 'utf8' }
    );
    assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
    return done.stdout;
  };
  const refresh = () =>
    assert.equal(refreshBase(join(world, 'here'), 'main'), 'main (request)');

  it('a branch that is not on the remote yet is an ordinary run', () => {
    git('.', 'init', '-q', '--bare', '-b', 'main', 'remote.git');
    git('.', 'clone', '-q', 'remote.git', 'here');
    git('here', 'switch', '-q', '-c', 'main');
    git('here', 'commit', '-q', '--allow-empty', '-m', 'Start');
    git('here', 'push', '-q', 'origin', 'main');
    git('here', 'switch', '-q', '-c', 'feature');
    git('here', 'commit', '-q', '--allow-empty', '-m', 'feat: export');
    refresh();
  });

  it('a commit another checkout pushed is seen', () => {
    git('here', 'push', '-q', 'origin', 'feature');
    git('.', 'clone', '-q', '-b', 'feature', 'remote.git', 'there');
    git('there', 'commit', '-q', '--allow-empty', '-m', 'fix: retry exports');
    git('there', 'push', '-q', 'origin', 'feature');
    refresh();
    const args = guard?.[1]?.replace('<remote>/<head>', 'origin/feature');
    assert.match(
      git('here', ...(args ?? '').split(' ').slice(1)),
      /fix: retry exports/
    );
  });

  it('a head deleted on the remote is not published, whatever ref is left here', () => {
    const lookup = text.match(/`(git ls-remote [^`]*)`/)?.[1];
    assert.ok(lookup, 'nothing asks the remote for the head');
    const ask = () =>
      git(
        'here',
        ...lookup
          .replace('<remote>', 'origin')
          .replace('<head>', 'feature')
          .split(' ')
          .slice(1)
      );
    const ahead = () =>
      git('here', 'log', 'origin/feature', '--not', 'HEAD', '--');
    // Published and ahead, as above: the lookup has an answer, and the stop stays.
    assert.notEqual(ahead(), '');
    assert.match(ask(), /\trefs\/heads\/feature\n$/);
    // Another branch that only ends in the name is no answer.
    git('there', 'push', '-q', 'origin', 'feature:team/feature');
    git('there', 'push', '-q', 'origin', '--delete', 'feature');
    git('here', 'config', 'fetch.prune', 'false'); // git's default, whatever this machine sets
    refresh();
    assert.notEqual(ahead(), '', 'the fetch dropped the stale ref by itself');
    assert.equal(ask(), '');
    // Left at this very commit, the stale ref shows no difference at all. Only the lookup
    // tells, so it comes first and does not wait for commits in the log.
    git('here', 'update-ref', 'refs/remotes/origin/feature', 'HEAD');
    refresh();
    assert.equal(ahead(), '');
    assert.equal(ask(), '');
    assert.ok(text.indexOf(lookup) < text.indexOf(guard?.[1] ?? ''));
    // The way on is the ordinary push, and nothing here pruned a ref.
    git('here', 'push', '-q', 'origin', 'feature');
    assert.equal(ahead(), '');
  });
});

describe('the lookup of the open requests a push would change', () => {
  const reference = readFileSync(
    join(ROOT, 'skills/repo/pull-request/REFERENCE.md'),
    'utf8'
  );
  type Row = {
    number: number;
    author: string;
    base: string;
    from: 'app' | 'fork';
  };
  // Each forge's answer to the list call, and the push repository as the recipe takes it.
  const forges = {
    github: {
      tool: 'gh',
      push: { app: 'acme/app', fork: 'alice/app' },
      row: ({ number, author, base, from }: Row): object => ({
        number,
        author: { login: author },
        isDraft: false,
        title: 'fix: quote names',
        baseRefName: base,
        isCrossRepository: from === 'fork',
        headRepository: { name: 'app' },
        headRepositoryOwner: { login: from === 'fork' ? 'alice' : 'acme' }
      }),
      // A fork that was deleted while its request stayed open.
      orphan: { headRepository: null, headRepositoryOwner: null }
    },
    gitlab: {
      tool: 'glab',
      push: { app: '1', fork: '2' },
      row: ({ number, author, base, from }: Row): object => ({
        iid: number,
        author: { username: author },
        draft: false,
        title: 'fix: quote names',
        target_branch: base,
        source_project_id: from === 'fork' ? 2 : 1,
        target_project_id: 1
      }),
      orphan: { source_project_id: null }
    }
  };
  const bob = { number: 21, author: 'bob', base: 'dev', from: 'app' } as const;
  const alice = {
    number: 22,
    author: 'alice',
    base: 'stable',
    from: 'app'
  } as const;
  const fork = {
    number: 7,
    author: 'alice',
    base: 'dev',
    from: 'fork'
  } as const;

  for (const [name, forge] of Object.entries(forges)) {
    const recipe = reference.match(
      new RegExp(
        `# ${name}-requests:begin\\n([\\s\\S]*?)# ${name}-requests:end`
      )
    )?.[1];

    /** The recipe as printed. Like `gh`, the stub returns only the fields `--json` names. */
    const run = (response: string, push: string) => {
      assert.ok(recipe, `the ${name} lookup is gone`);
      return spawnSync(
        'sh',
        [
          '-c',
          `${forge.tool}() {
            fields=
            while [ $# -gt 0 ]; do
              if [ "$1" = --json ]; then fields=$2; fi
              shift
            done
            [ -n "$RESPONSE" ] || return 1
            printf '%s' "$RESPONSE" | jq -c --arg fields "$fields" '
              if $fields == "" then . else map(with_entries(select(.key | IN($fields | split(",")[])))) end'
          }
          ${recipe}`
        ],
        {
          env: {
            ...process.env,
            RESPONSE: response,
            push,
            head: 'fix/csv',
            qualified: 'github.example/acme/app',
            webUrl: 'https://gitlab.example/acme/app'
          },
          encoding: 'utf8'
        }
      );
    };
    const look = (rows: object[], push: string = forge.push.app) => {
      const done = run(JSON.stringify(rows), push);
      assert.equal(done.status, 0, done.stderr);
      return JSON.parse(done.stdout);
    };
    const found = ({ number, author, base }: Row) => ({
      number,
      author,
      draft: false,
      title: 'fix: quote names',
      base
    });

    it(`${name}: finds none where there is none, or only one from another fork`, () => {
      assert.deepEqual(look([]), []);
      assert.deepEqual(look([forge.row(fork)]), []);
      assert.deepEqual(look([{ ...forge.row(fork), ...forge.orphan }]), []);
    });

    it(`${name}: shows every author on the pushed branch, in either order`, () => {
      for (const rows of [
        [bob, alice],
        [alice, bob]
      ]) {
        assert.deepEqual(
          look([forge.row(fork), ...rows.map(forge.row)]),
          rows.map(found)
        );
      }
    });

    it(`${name}: a fork that is pushed to is no unrelated fork`, () => {
      assert.deepEqual(
        look([forge.row(bob), forge.row(fork)], forge.push.fork),
        [found(fork)]
      );
    });

    it(`${name}: an own request into another base reads differently`, () => {
      const [planned] = look([forge.row(bob)]);
      const [moved] = look([forge.row({ ...bob, base: 'stable' })]);
      assert.equal(planned.base, 'dev');
      assert.equal(moved.base, 'stable');
    });

    it(`${name}: a failed or cut-off list is no empty one`, () => {
      assert.notEqual(run('', forge.push.app).status, 0);
      const page = Array.from({ length: 100 }, () => forge.row(fork));
      assert.notEqual(run(JSON.stringify(page), forge.push.app).status, 0);
    });
  }
});

describe('native GitHub stack recipes against offline responses', () => {
  const reference = readFileSync(
    join(ROOT, 'skills/repo/pull-request/REFERENCE.md'),
    'utf8'
  );
  const recipe = (name: string) => {
    const command = reference.match(
      new RegExp(
        `# native-stack-${name}:begin\\n([\\s\\S]*?)# native-stack-${name}:end`
      )
    )?.[1];
    assert.ok(command, `missing native stack ${name} recipe`);
    return command;
  };

  it('distinguishes a supported empty stack list from an unavailable read', () => {
    const probe = (output: string, exit: number) =>
      spawnSync(
        'sh',
        [
          '-c',
          `gh() {
            [ "$*" = "api --hostname github.example -H X-GitHub-Api-Version: 2026-03-10 --method GET --paginate --slurp repos/team/app/stacks" ] || return 7
            printf '%s\\n' "$RESPONSE"
            return "$RESPONSE_EXIT"
          }
          ${recipe('probe')}`
        ],
        {
          env: {
            ...process.env,
            host: 'github.example',
            repo: 'team/app',
            RESPONSE: output,
            RESPONSE_EXIT: String(exit)
          }
        }
      ).status;
    assert.equal(probe('[[]]', 0), 0);
    assert.notEqual(probe('[[]]', 1), 0);
    assert.notEqual(probe('{"message":"Not Found"}', 0), 0);
    assert.notEqual(probe('[]', 0), 0);
    assert.notEqual(probe('', 0), 0);
  });

  // PR numbers deliberately differ from branch order.
  const repo = { id: 846 };
  const pull = (number: number, base: string, head: string, sha: string) => ({
    number,
    state: 'open',
    merged_at: null,
    base: { ref: base, repo },
    head: { ref: head, sha: sha.repeat(40), repo }
  });
  const pulls = [
    pull(17, 'dev', 'model', 'a'),
    pull(12, 'model', 'api', 'b'),
    pull(31, 'api', 'cli', 'c')
  ] as const;
  const plan = {
    repoId: 846,
    trunk: 'dev',
    layers: [
      { number: 17, base: 'dev', head: 'model', sha: 'a'.repeat(40) },
      { number: 12, base: 'model', head: 'api', sha: 'b'.repeat(40) },
      { number: 31, base: 'api', head: 'cli', sha: 'c'.repeat(40) }
    ]
  };
  const stack = (members: readonly (typeof pulls)[number][] = pulls) => ({
    id: 3141,
    number: 4,
    open: true,
    base: { ref: 'dev' },
    pull_requests: members
  });
  const reconcile = (observed: object | null, confirmed: object = plan) => {
    const directory = mkdtempSync(join(root, 'stack-'));
    const stackFile = join(directory, 'stack.json');
    const planFile = join(directory, 'plan.json');
    writeFileSync(stackFile, JSON.stringify(observed));
    writeFileSync(planFile, JSON.stringify(confirmed));
    return spawnSync('sh', ['-c', recipe('plan')], {
      env: { ...process.env, stack_file: stackFile, plan_file: planFile },
      encoding: 'utf8'
    });
  };
  const action = (observed: object | null) => {
    const result = reconcile(observed);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };

  it('links an existing unlinked three-layer chain on dev in branch order', () => {
    assert.deepEqual(action(null), {
      action: 'create',
      pull_requests: [17, 12, 31]
    });
  });

  it('appends only the missing suffix to the existing stack', () => {
    assert.deepEqual(action(stack(pulls.slice(0, 2))), {
      action: 'append',
      id: 3141,
      number: 4,
      pull_requests: [31]
    });
  });

  it('finishes a retry with a verified stack and no second write', () => {
    assert.deepEqual(action(stack()), {
      action: 'complete',
      id: 3141,
      number: 4,
      pull_requests: []
    });
  });

  it('stops for incompatible bases, identity, order, head drift, forks or closed members', () => {
    const changedTop = (top: object) =>
      stack([...pulls.slice(0, 2), { ...pulls[2], ...top }]);
    for (const observed of [
      { ...stack(), id: null },
      { ...stack(), base: { ref: 'main' } },
      stack([pulls[1], pulls[0], pulls[2]]),
      stack([...pulls, { ...pulls[2], number: 70 }]),
      changedTop({ number: 18 }),
      changedTop({ base: { ...pulls[2].base, ref: 'dev' } }),
      changedTop({ head: { ...pulls[2].head, sha: 'd'.repeat(40) } }),
      changedTop({ head: { ...pulls[2].head, repo: { id: 900 } } }),
      changedTop({ state: 'closed', merged_at: '2026-12-01T10:00:00Z' })
    ]) {
      const result = reconcile(observed);
      assert.notEqual(result.status, 0, JSON.stringify(observed));
      assert.match(result.stderr, /stack differs from confirmed chain/);
    }
  });

  it('requires identified PRs before offering a native write', () => {
    const result = reconcile(null, {
      ...plan,
      layers: plan.layers.map((layer) => ({ ...layer, number: null }))
    });
    assert.notEqual(result.status, 0);
    assert.match(result.stderr, /unverified pull requests/);
  });
});

describe('the base a request gets', () => {
  const reference = readFileSync(
    join(ROOT, 'skills/repo/pull-request/REFERENCE.md'),
    'utf8'
  );
  const origin = join(root, 'base-origin.git');
  const work = join(root, 'base-work');
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
      { cwd, encoding: 'utf8' }
    ).trim();
  const commit = (subject: string) => {
    git(work, 'commit', '-q', '--allow-empty', '-m', subject);
    return git(work, 'rev-parse', 'HEAD');
  };
  git(root, 'init', '-q', '--bare', '-b', 'main', origin);
  git(root, 'clone', '-q', origin, work);
  commit('init');
  git(work, 'push', '-q', 'origin', 'HEAD:main', 'HEAD:dev', 'HEAD:next');
  const base = (named = '', cwd = work) => refreshBase(cwd, named);
  const configured = (config: string) => {
    writeFileSync(join(work, '.tituskirch-skills.json'), config);
    git(work, 'add', '-A');
    git(work, 'commit', '-q', '-m', 'config');
  };

  it('is the named one, then pr.base, then a live dev, then the default', () => {
    assert.equal(base(), 'dev (remote dev)');
    assert.equal(base('next'), 'next (request)');
    configured('{"pr":{"base":"next"}}');
    assert.equal(base(), 'next (pr.base)');
    assert.equal(base('main'), 'main (request)');
    configured('{"pr":{"base":"gone"}}');
    assert.match(base(), /gone\b.* is not on origin/);
    assert.match(base('typo'), /typo\b.* is not on origin/);
    configured('{}');
    // Deleted on the remote, while this clone still holds its ref.
    git(origin, 'branch', '-D', 'dev');
    git(work, 'rev-parse', '--verify', 'refs/remotes/origin/dev');
    assert.equal(base(), 'main (remote HEAD)');
    git(origin, 'branch', 'dev', 'main');
    git(work, 'update-ref', '-d', 'refs/remotes/origin/dev');
    assert.equal(base(), 'dev (remote dev)');
    // The name alone is no use: step 2 reads this ref.
    git(work, 'log', 'HEAD', '--not', 'origin/dev', '--');
  });

  it('names the base the remote gave when the transfer is lost, not an older guess', () => {
    const lost = join(root, 'base-lost');
    git(root, 'clone', '-q', '--single-branch', '-b', 'main', origin, lost);
    writeFileSync(
      `${lost}.sh`,
      `[ ! -e '${lost}.called' ] || exit 1\n: > '${lost}.called'\nexec git-upload-pack "$@"\n`
    );
    git(lost, 'config', 'remote.origin.uploadpack', `sh '${lost}.sh'`);
    assert.match(base('', lost), /not refreshed, base: dev\n$/);
  });

  it('still names the base when an unrelated ref cannot be written', () => {
    const stuck = join(root, 'base-stuck');
    git(root, 'clone', '-q', origin, stuck);
    git(work, 'push', '-q', 'origin', 'HEAD:refs/heads/stuck');
    writeFileSync(join(stuck, '.git/refs/remotes/origin/stuck.lock'), '');
    assert.match(base('', stuck), /not refreshed, base: dev\n$/);
  });

  it('leaves every ref the later reads need in a single-branch clone', () => {
    const narrow = join(root, 'base-narrow');
    const init = git(work, 'rev-parse', 'origin/main');
    git(work, 'switch', '-q', '-C', 'layer', init);
    const parent = commit('parent layer');
    git(work, 'push', '-q', 'origin', 'layer');
    git(root, 'clone', '-q', '--single-branch', '-b', 'main', origin, narrow);
    git(narrow, 'switch', '-q', '-c', 'child');
    assert.equal(base('', narrow), 'dev (remote dev)');
    // The content of step 2, a stack parent's tip and a published head.
    git(narrow, 'log', 'HEAD', '--not', 'origin/dev', '--');
    git(narrow, 'merge-base', 'HEAD', 'origin/dev');
    assert.equal(git(narrow, 'rev-parse', 'origin/layer'), parent);
  });

  it('reads the fetched base, whatever a mapping, a branch name or a stale ref suggests', () => {
    const step = readFileSync(
      join(ROOT, 'skills/repo/pull-request/SKILL.md'),
      'utf8'
    );
    const named = /`<bases>` is `([^`]*)`/.exec(step)?.[1];
    assert.ok(named, 'step 2 no longer says which base it reads');
    const far = join(root, 'base-far.git');
    const near = join(root, 'base-near');
    git(root, 'clone', '-q', '--bare', origin, far);
    git(root, 'clone', '-q', '-b', 'main', far, near);
    git(near, 'commit', '-q', '--allow-empty', '-m', 'unpushed on main');
    const unpushed = git(near, 'rev-parse', 'HEAD');
    // A second mapping writes a local branch, unless the fetch leaves it out.
    git(near, 'switch', '-q', '-c', 'feature');
    const mapping = '+refs/heads/main:refs/heads/main';
    git(near, 'config', '--add', 'remote.origin.fetch', mapping);
    assert.equal(base('', near), 'dev (remote dev)');
    assert.equal(git(near, 'rev-parse', 'refs/heads/main'), unpushed);
    // The branch carries this commit, and a local `origin/dev` hides it from a short name.
    git(near, 'branch', 'origin/dev', 'feature');
    const log = ['HEAD', '--not', named, '--'].map((part) =>
      part.replace('<remote>', 'origin').replace('<base>', 'dev')
    );
    assert.match(git(near, 'log', ...log), /unpushed on main/);
    // `dev` becomes a folder of branches, while its old ref is still here.
    git(far, 'branch', '-m', 'dev', 'dev/stable');
    git(far, 'symbolic-ref', 'HEAD', 'refs/heads/dev/stable');
    assert.equal(base('', near), 'dev/stable (remote HEAD)');
  });

  it('takes a stack parent before dev, and never the dev rollup as one', () => {
    const section = reference.slice(reference.indexOf('### Stacked branches'));
    const block = section.split('```bash\n')[1]!.split('```')[0]!;
    git(work, 'fetch', '-q', 'origin');
    git(work, 'switch', '-q', '-C', 'dev', 'origin/dev');
    commit('on dev');
    git(work, 'push', '-q', 'origin', 'dev');
    git(work, 'switch', '-q', '-c', 'parent');
    commit('parent layer');
    git(work, 'push', '-q', 'origin', 'parent');
    git(work, 'switch', '-q', '-c', 'child');
    commit('child layer');
    git(work, 'fetch', '-q', 'origin');
    const open = [
      ['dev', 'main'],
      ['parent', 'dev']
    ].map(([headRefName, baseRefName], number) => ({
      number,
      headRefName,
      baseRefName,
      isCrossRepository: false
    }));
    const bin = join(root, 'base-bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'gh'),
      `#!/bin/sh
case "$1 $2" in
  'repo view') echo main; exit ;;
  'pr list') for query; do :; done
    printf '%s' '${JSON.stringify(open)}' | jq -c "$query" ;;
esac
`,
      { mode: 0o755 }
    );
    const [list, classify] = block.split('# Then classify');
    const script = `${list!.replace(/^base=.*$/m, 'base=dev')}
classify() {
  for B in "$@"; do
    # ${classify!.replace('  : # B is an ancestor of HEAD → a real parent candidate', '  echo "parent $B"')}
  done
}
classify dev parent`;
    const done = spawnSync('sh', ['-c', script], {
      cwd: work,
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${bin}:${process.env.PATH}`,
        qualified: 'octo/app',
        remote: 'origin'
      }
    });
    assert.equal(done.status, 0, done.stderr);
    const lines = done.stdout.trim().split('\n');
    assert.deepEqual(
      lines.filter((line) => line.startsWith('{')).map((l) => JSON.parse(l)),
      [open[1]]
    );
    assert.deepEqual(
      lines.filter((line) => line.startsWith('parent')),
      ['parent parent']
    );
  });
});
