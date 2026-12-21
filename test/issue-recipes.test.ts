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

describe('issue split proposals', () => {
  const skill = read('skills/work/issue/SKILL.md');
  const reference = read('skills/work/issue/REFERENCE.md');
  const github = read('skills/work/issue/trackers/github.md');

  it('uses the single-create relation and hand-off contract from issue eval 5', () => {
    const { evals } = JSON.parse(
      read('skills/work/issue/evals/evals.json')
    ) as {
      evals: { id: number; prompt: string; setup: string }[];
    };
    const oracle = evals.find(({ id }) => id === 5);
    assert.ok(oracle);
    const label = oracle.prompt.match(/`([^`]+)`/)?.[1];
    const parent = oracle.setup.match(/user answers (#\d+)/)?.[1];
    assert.ok(label && parent && oracle.setup.includes('HTTP 502'));

    const execute = skill.split('### 7. Execute')[1]?.split('<skills-plan>')[0];
    assert.match(
      execute ?? '',
      /For single and bulk creates, follow \[Relations\]\(REFERENCE\.md#relations\)/
    );
    const relations = reference.split('## Relations\n')[1]?.split('\n## ')[0];
    assert.ok(relations);
    assert.match(relations, /Show the chosen parent in every preview/);
    assert.match(
      relations,
      /Create without the hand-off label and add it only after confirming all decided edges for that issue/
    );
    assert.match(
      relations,
      /Keep created issues and continue independent writes/
    );
    assert.match(
      relations,
      /Name each withheld label and the failed or unverified relation that prevented adding it/
    );
    assert.match(github, /\*\*Create\*\*[^\n]+Omit deferred hand-off labels/);
    assert.match(github, /Read a child's parent back[\s\S]+only by node `id`/);

    const example = reference
      .split('**Single child (GitHub)**')[1]
      ?.split('\n- **')[0];
    assert.ok(example?.includes(`preview parent ${parent}`));
    assert.ok(
      example?.includes(
        `Parent ${parent} not applied. Held ${label} because the parent link failed.`
      )
    );
  });

  it('chooses a single fix, a checklist for one result, or a staged migration', () => {
    assert.match(skill, /At intake or when refinement suggests a split/);
    assert.match(reference, /Fix a typo in help output\s*\| One issue/);
    assert.match(reference, /Add CSV export with tests\s*\| One checklist/);
    assert.match(
      reference,
      /A adding compatible support, B and C migrating one consumer each/
    );
    assert.match(
      reference,
      /B and C can run in parallel after A lands\. D waits for both/
    );
    assert.match(
      reference,
      /stable draft ID, an observable result, exclusions and a check/
    );
    assert.match(
      reference,
      /If an explicit split request stays one ticket, explain why/
    );
  });

  it('confirms all Linear split IDs before reconciling membership', () => {
    assert.match(
      reference,
      /Bulk sub-issues \(Linear\)[^\n]*read all four IDs back\. Read and reconcile each child's `parentId`/
    );
    assert.match(
      read('skills/work/issue/trackers/linear.md'),
      /a single child create can set `parentId`\. In a split, confirm both records first/
    );
  });

  it('shows parallel siblings and the existing prerequisite without implicit gates', () => {
    assert.match(
      reference,
      /A, B and C are children of P\s+\(membership only\)/
    );
    assert.match(
      reference,
      /B blocked by #42 \(existing\)\s+\(B needs the interface #42 adds\)/
    );
    assert.match(reference, /parallel now: A and C/);
    assert.match(
      reference,
      /including any membership edge the tracker treats as blocking/
    );
    assert.match(
      reference,
      /Surface cycles and unreadable or unsupported relations and omit the affected writes/
    );
    assert.match(
      reference,
      /Early admission requires an explicitly authorized and verified GitHub worktree stack edge/
    );
    assert.match(
      reference,
      /A split grants neither stack permission nor child approval/
    );
    assert.match(
      read('skills/work/issue/trackers/gitlab.md'),
      /Report membership-only links as unsupported and leave them out/
    );
  });

  for (const interrupted of ['create', 'link'] as const) {
    it(`reconciles an interrupted ${interrupted} against existing records and links`, () => {
      assert.match(reference, /Plan-only stops there with zero writes/);
      assert.match(
        reference,
        /search the target tracker for duplicate outcomes/
      );
      assert.match(reference, /Create only when absence is confirmed/);
      assert.match(reference, /Count an identical edge as applied/);
      assert.match(
        reference,
        /After an interrupted link, read it back before retrying/
      );

      // The mock driver exercises the documented write commands against a tracker
      // where a successful mutation can lose its response.
      const create = github.match(/\*\*Create\*\* — `([^\n`]+) \[--label/)?.[1];
      const link = github.match(/# add a child to a parent\n([^\n]+)/)?.[1];
      assert.ok(create && link);
      const command = (recipe: string, extra: Record<string, string>) => {
        const result = spawnSync(
          'sh',
          [
            '-c',
            `gh() { printf '%s\\n' "$@"; }; ${recipe.replace('<t>', '"$title"').replace('<f>', '"$draft"')}`
          ],
          {
            encoding: 'utf8',
            env: {
              host: 'github.example',
              repository: 'team/project',
              qualified: 'github.example/team/project',
              draft: 'draft.md',
              ...extra
            }
          }
        );
        assert.equal(result.status, 0, result.stderr);
        return result.stdout.trim().split('\n');
      };
      const records = new Map([
        ['Parent', '100'],
        ['Existing sibling', '101']
      ]);
      const children = new Set(['101']);
      const writes: string[][] = [];
      const apply = (confirmed: boolean, fail?: typeof interrupted) => {
        for (const title of ['Existing sibling', 'New sibling']) {
          let id = records.get(title);
          if (!confirmed) continue;
          if (!id) {
            const args = command(create, { title });
            assert.deepEqual(args, [
              'issue',
              'create',
              '--repo',
              'github.example/team/project',
              '--title',
              title,
              '--body-file',
              'draft.md'
            ]);
            writes.push(args);
            id = '102';
            records.set(title, id);
            if (fail === 'create') return;
          }
          if (children.has(id)) continue;
          const args = command(link, { parent: '42', child_db_id: id });
          assert.deepEqual(args, [
            'api',
            '--hostname',
            'github.example',
            '--method',
            'POST',
            'repos/team/project/issues/42/sub_issues',
            '-F',
            `sub_issue_id=${id}`
          ]);
          writes.push(args);
          children.add(id);
          if (fail === 'link') return;
        }
      };

      apply(false);
      assert.equal(writes.length, 0);
      apply(true, interrupted);
      assert.equal(writes.length, interrupted === 'create' ? 1 : 2);
      apply(true);
      assert.equal(writes.length, 2);
      apply(true);
      assert.equal(writes.length, 2);
      assert.deepEqual(
        [...records],
        [
          ['Parent', '100'],
          ['Existing sibling', '101'],
          ['New sibling', '102']
        ]
      );
      assert.deepEqual([...children], ['101', '102']);
    });
  }
});
