// Which installed copies an update may replace without a question.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { boundByPermissions, ROOT } from './helpers.ts';
import { finish } from './fixtures/finish.ts';

const tool = join(
  ROOT,
  'skills/meta/update-tituskirch-skills/templates/installation.py'
);

interface Assessment {
  copy: string;
  status: string;
  installation: {
    type: string;
    source: string | null;
    ref: string | null;
    commit: string | null;
    suite: boolean | null;
    hold: string | null;
  };
}

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function skill(scope: string, name = 'mine') {
  const path = join(scope, name);
  write(join(path, 'SKILL.md'), `---\nname: ${name}\n---\nExample\n`);
  write(join(path, 'dependencies.tsv'), `skill\t${name}\n`);
  return path;
}

function world(t: TestContext, nest = '') {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'update-')));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const home = join(root, nest, 'home');
  const project = join(root, nest, 'project');
  mkdirSync(home, { recursive: true });
  mkdirSync(project);
  // Nothing of the machine: no Git identity, signing, hooks or client folders.
  const env: Record<string, string | undefined> = {
    PATH: process.env.PATH,
    HOME: home,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.test',
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.test'
  };
  // Root would read a folder that is closed to its owner.
  const [command = 'python3', ...bound] = boundByPermissions() ?? [];
  const call = (...args: string[]) =>
    finish(
      command,
      [...bound, ...(bound.length ? ['python3'] : []), tool, ...args],
      { env }
    );
  const git = (dir: string, ...args: string[]) => {
    const result = spawnSync('git', ['-C', dir, ...args], {
      encoding: 'utf8',
      env
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const inspect = async (...copies: string[]) => {
    const result = await call(
      'freshness',
      ...copies.flatMap((path) => ['--loaded', join(path, 'SKILL.md')])
    );
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout) as Assessment[];
  };
  // The names an update command may carry are the suite's copies without a hold.
  const free = async (...copies: string[]) =>
    (await inspect(...copies)).map(
      ({ installation }) =>
        installation.suite === true && installation.hold == null
    );
  const lock = (file: string, name: string, entry: object) =>
    write(file, JSON.stringify({ version: 2, skills: { [name]: entry } }));
  // A checkout of the suite, one commit behind its upstream.
  const checkout = (dir: string, url: string) => {
    skill(join(dir, 'skills/work'), 'workflow');
    write(join(dir, 'skills/work/workflow/evals/evals.json'), '{}');
    write(join(skill(join(dir, 'cores'), 'core'), 'capabilities.tsv'), '');
    git(dir, 'init', '-q', '-b', 'dev');
    git(dir, 'add', '.');
    git(dir, 'commit', '-qm', 'installed');
    git(dir, 'remote', 'add', 'origin', url);
    const head = git(dir, 'rev-parse', 'HEAD');
    write(join(dir, 'skills/work/workflow/REFERENCE.md'), 'new part');
    rmSync(join(dir, 'skills/work/workflow/dependencies.tsv'));
    skill(join(dir, 'skills/work'), 'added');
    write(join(dir, 'cores/core/run.sh'), 'new script');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'release');
    git(dir, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
    const next = git(dir, 'rev-parse', 'HEAD');
    git(dir, 'branch', '-qu', 'origin/dev');
    git(dir, 'reset', '-q', '--hard', head);
    return { head, next, at: () => git(dir, 'rev-parse', 'HEAD') };
  };
  return { root, home, project, env, call, git, inspect, free, lock, checkout };
}

const github = { source: 'TitusKirch/skills', sourceType: 'github' };

// The digest the skills CLI records over names and contents.
function contentHash(path: string) {
  const digest = createHash('sha256');
  for (const name of readdirSync(path).sort()) {
    const data = readFileSync(join(path, name));
    digest.update(`${name}\0${data.length}\0`).update(data);
  }
  return digest.digest('hex');
}

suite('installed copies', { concurrency: 4 }, () => {
  // Two plain copies of one skill, recorded in the lock of their scope. Each
  // state changes that, and every copy has to be free or hold for its reason.
  interface Place {
    scope: string;
    outside: string;
    own: string;
    client: string;
    lock: string;
  }
  const alias = (path: string, target: string) => {
    rmSync(path, { force: true, recursive: true });
    mkdirSync(dirname(path), { recursive: true });
    symlinkSync(target, path);
  };
  const move = (from: string, to: string) => {
    mkdirSync(dirname(to), { recursive: true });
    renameSync(from, to);
    symlinkSync(to, from);
  };
  const nested = (at: Place) => {
    const path = join(at.scope, '.config/client/skills/mine');
    cpSync(at.own, path, { recursive: true });
    return path;
  };
  const states: Array<
    [string, RegExp | null, (at: Place) => string[] | void, 'project'?]
  > = [
    ['clean copies', null, () => {}],
    [
      'an interpreter cache',
      null,
      (at) => write(join(at.client, 'templates/__pycache__/a.pyc'), 'cache')
    ],
    [
      'a link to the own copy',
      null,
      (at) => alias(at.client, '../../.agents/skills/mine')
    ],
    [
      'an edited copy',
      /client\/skills\/mine differs/,
      (at) => write(join(nested(at), 'SKILL.md'), 'edited')
    ],
    [
      'an edited copy of a client that is not loaded',
      /\.claude\/skills\/mine differs/,
      (at) => {
        write(join(at.client, 'notes.md'), 'mine');
        return [at.own];
      }
    ],
    [
      'a folder that cannot be read',
      /\.closed cannot be read/,
      (at) => {
        mkdirSync(join(at.scope, '.closed'));
        chmodSync(join(at.scope, '.closed'), 0o000);
      }
    ],
    [
      'a file that cannot be read',
      /(cannot be read|cannot be proven)/,
      (at) => chmodSync(join(at.client, 'SKILL.md'), 0o000)
    ],
    [
      'a copy outside the scope',
      /leads out/,
      (at) => move(at.client, join(at.outside, 'skills/mine'))
    ],
    [
      'a client folder outside the scope',
      /leads out/,
      (at) => move(dirname(at.client), join(at.outside, 'skills'))
    ],
    [
      'a link to another skill',
      /would replace|differs/,
      (at) => alias(at.client, skill(dirname(at.own), 'other'))
    ],
    [
      'a linked own copy',
      /would replace/,
      (at) => move(at.own, join(at.scope, 'vendor/skills/mine'))
    ],
    [
      'a lock file outside the scope',
      /shared with another scope/,
      (at) => move(at.lock, join(at.outside, 'lock.json')),
      'project'
    ],
    [
      'a copy the CLI does not know',
      /no place/,
      (at) => {
        const path = join(at.scope, 'vendor/skills/mine');
        cpSync(at.own, path, { recursive: true });
        rmSync(at.own, { recursive: true });
        rmSync(at.client, { recursive: true });
        return [path];
      },
      'project'
    ],
    [
      'no recorded hash',
      /no recorded hash/,
      (at) => write(at.lock, JSON.stringify({ skills: { mine: github } }))
    ],
    [
      'an unreadable hash',
      /no recorded hash/,
      (at) =>
        write(
          at.lock,
          JSON.stringify({
            skills: {
              mine: { ...github, computedHash: 'abc', skillFolderHash: 7 }
            }
          })
        )
    ]
  ];
  for (const nest of ['', 'plugins/.cache/.git'])
    test(`one held copy holds every copy the same command would replace, below /${nest}`, async (t) => {
      const cases = (['project', 'home'] as const).flatMap((kind) =>
        states
          .filter(([, , , only]) => !only || only === kind)
          .map((state) => ({ kind, state }))
      );
      const wrong: string[] = [];
      const probe = async () => {
        for (let next = cases.pop(); next; next = cases.pop()) {
          const [name, reason, change] = next.state;
          if (/cannot be read/.test(name) && boundByPermissions() === null)
            continue;
          const { root, inspect, lock, ...scopes } = world(t, nest);
          const scope = scopes[next.kind];
          const own = skill(join(scope, '.agents/skills'));
          const client = join(scope, '.claude/skills/mine');
          cpSync(own, client, { recursive: true });
          const file = join(
            scope,
            next.kind === 'project'
              ? 'skills-lock.json'
              : '.agents/.skill-lock.json'
          );
          const hash = contentHash(own);
          lock(file, 'mine', {
            ...github,
            computedHash: hash,
            skillFolderHash: hash
          });
          const loaded = change({
            scope,
            own,
            client,
            lock: file,
            outside: join(root, 'outside')
          }) ?? [own, client];
          for (const { installation, copy } of await inspect(...loaded)) {
            const { hold } = installation;
            if (reason ? !reason.test(hold ?? '') : hold !== null)
              wrong.push(`${next.kind}, ${name}: ${copy} → ${hold}`);
          }
          const closed = join(scope, '.closed');
          if (existsSync(closed)) chmodSync(closed, 0o700);
        }
      };
      await Promise.all([probe(), probe(), probe()]);
      assert.deepEqual(wrong, []);
    });

  test('only the repository on github.com counts as the source of this suite', async (t) => {
    const { root, project, git, free, call, lock, checkout } = world(t);
    const copy = skill(join(project, '.agents/skills'));
    const computedHash = contentHash(copy);
    for (const [entry, expected] of [
      [github, true],
      [
        { ...github, sourceUrl: 'https://github.com/TitusKirch/skills.git' },
        true
      ],
      [
        { source: 'git@github.com:TitusKirch/skills.git', sourceType: 'git' },
        true
      ],
      [{ source: github.source }, false],
      [{ ...github, sourceType: 'gitlab' }, false],
      [
        { ...github, sourceUrl: 'https://git.example/TitusKirch/skills' },
        false
      ],
      [{ source: '/srv/TitusKirch/skills', sourceType: 'local' }, false],
      [{ source: 'https://github.com.evil.example/TitusKirch/skills' }, false]
    ] as const) {
      lock(join(project, 'skills-lock.json'), 'mine', {
        ...entry,
        computedHash
      });
      assert.deepEqual(await free(copy), [expected], JSON.stringify(entry));
    }

    const repository = join(root, 'checkout');
    const linked = join(repository, 'skills/work/workflow');
    const loaded = ['forward', '--loaded', join(linked, 'SKILL.md')];
    const { head, next, at } = checkout(
      repository,
      'https://gitlab.example/TitusKirch/skills.git'
    );
    const left = async () => {
      assert.deepEqual(await free(linked), [false]);
      assert.equal((await call(...loaded)).status, 1);
      assert.equal(at(), head);
    };
    await left();
    const url = (value: string) =>
      git(repository, 'remote', 'set-url', 'origin', value);
    url('https://evil.example/github.com/TitusKirch/skills');
    await left();
    // Git fetches from the rewritten address, whatever the recorded one says.
    url('https://github.com/TitusKirch/skills');
    git(
      repository,
      'config',
      'url.https://mirror.example/.insteadOf',
      'https://github.com/'
    );
    await left();
    git(
      repository,
      'config',
      '--unset',
      'url.https://mirror.example/.insteadOf'
    );
    assert.deepEqual(await free(linked), [true]);
    assert.equal((await call(...loaded)).status, 0);
    assert.equal(at(), next);
  });

  test('a global lock proves a copy by Git tree or by content digest', async (t) => {
    const { root, home, git, inspect, free, lock } = world(t);
    const copy = skill(join(home, '.agents/skills'));
    const file = join(home, '.agents/.skill-lock.json');
    const trees = join(root, 'trees');
    cpSync(copy, trees, { recursive: true });
    git(trees, 'init', '-q');
    git(trees, 'add', '-A');
    for (const skillFolderHash of [
      git(trees, 'write-tree'),
      contentHash(copy)
    ]) {
      lock(file, 'mine', { ...github, skillFolderHash });
      assert.equal((await inspect(copy))[0]!.status, 'pinned');
      assert.deepEqual(await free(copy), [true]);
      write(join(copy, 'SKILL.md'), 'edited');
      assert.deepEqual(await free(copy), [false]);
      skill(join(home, '.agents/skills'));
    }
  });

  test('a managed release records a verified origin or stays a question', async (t) => {
    const { root, git, call, inspect, free, checkout } = world(t);
    const install = async (source: string, scope: string, name: string) => {
      const result = await call(
        'install',
        '--source',
        source,
        '--scope',
        scope,
        '--skill',
        name,
        '--apply'
      );
      assert.equal(result.status, 0, result.stderr);
      return join(scope, name);
    };
    skill(join(root, 'bundle'));
    const unproven = await install(
      join(root, 'bundle'),
      join(root, 'plain'),
      'mine'
    );
    assert.equal((await inspect(unproven))[0]!.installation.type, 'managed');
    assert.deepEqual(await free(unproven), [false]);

    const repository = join(root, 'checkout');
    const { head } = checkout(
      repository,
      'https://github.com/TitusKirch/skills.git'
    );
    const release = join(repository, 'skills/work');
    const proven = await install(release, join(root, 'proven'), 'workflow');
    assert.deepEqual(await free(proven), [true]);
    const { commit, ref } = (await inspect(proven))[0]!.installation;
    assert.deepEqual({ commit, ref }, { commit: head, ref: 'dev' });

    // Nobody else has a commit that was never pushed.
    write(
      join(release, 'workflow/SKILL.md'),
      '---\nname: workflow\n---\nMine\n'
    );
    git(repository, 'commit', '-qam', 'local');
    git(repository, 'branch', '-qf', 'published', head);
    git(repository, 'update-ref', 'refs/remotes/origin/dev', 'published');
    const local = await install(release, join(root, 'local'), 'workflow');
    assert.deepEqual(await free(local), [false]);
    git(repository, 'reset', '-q', '--hard', head);

    // The files of the skill count, not the state of the checkout around them.
    write(join(repository, 'draft.md'), 'mine');
    const beside = await install(release, join(root, 'beside'), 'workflow');
    assert.deepEqual(await free(beside), [true]);
    rmSync(join(repository, 'draft.md'));
    // Git can be told to hide every one of these edits.
    const file = join(release, 'workflow/SKILL.md');
    const text = readFileSync(file, 'utf8');
    const flag = (name: string) =>
      git(repository, 'update-index', name, 'skills/work/workflow/SKILL.md');
    const edits: [string, () => void][] = [
      ['plain', () => write(file, text + 'mine')],
      ['skipped', () => (flag('--skip-worktree'), write(file, text + 'mine'))],
      [
        'assumed',
        () => (flag('--assume-unchanged'), write(file, text + 'mine'))
      ],
      [
        'mode',
        () => {
          git(repository, 'config', 'core.fileMode', 'false');
          chmodSync(file, 0o755);
        }
      ],
      [
        'extra',
        () => {
          write(join(repository, '.git/info/exclude'), 'notes.md\n');
          write(join(release, 'workflow/notes.md'), 'mine');
        }
      ]
    ];
    for (const [name, edit] of edits) {
      edit();
      const hidden = await install(release, join(root, name), 'workflow');
      assert.deepEqual(await free(hidden), [false], name);
      // The checkout itself may not be updated over such a file either.
      if (name === 'skipped' || name === 'assumed') {
        assert.deepEqual(await free(join(release, 'workflow')), [false], name);
        flag(
          `--no-${name === 'skipped' ? 'skip-worktree' : 'assume-unchanged'}`
        );
      }
      rmSync(join(release, 'workflow/notes.md'), { force: true });
      chmodSync(file, 0o644);
      git(repository, 'reset', '-q', '--hard', head);
    }
    // Git status stays silent about an ignored export.
    write(join(repository, '.git/info/exclude'), 'export/\n');
    skill(join(repository, 'export'));
    const ignored = await install(
      join(repository, 'export'),
      join(root, 'ignored'),
      'mine'
    );
    assert.deepEqual(await free(ignored), [false]);
    git(repository, 'remote', 'set-url', 'origin', 'https://git.example/a/b');
    const foreign = await install(release, join(root, 'foreign'), 'workflow');
    assert.deepEqual(await free(foreign), [false]);
  });

  test('a managed update asks before it reaches beyond the named skill', async (t) => {
    const { root, git, call, inspect, checkout } = world(t);
    const repository = join(root, 'checkout');
    checkout(repository, 'https://github.com/TitusKirch/skills.git');
    const release = join(repository, 'skills/work');
    const scope = join(root, 'scope');
    const install = (...names: string[]) =>
      call(
        'install',
        '--source',
        release,
        '--scope',
        scope,
        '--apply',
        ...names.flatMap((name) => ['--skill', name])
      );
    const publish = (text: string) => {
      for (const name of ['workflow', 'helper'])
        write(
          join(release, name, 'SKILL.md'),
          `---\nname: ${name}\n---\n${text}\n`
        );
      write(join(release, 'helper/dependencies.tsv'), 'skill\thelper\n');
      write(
        join(release, 'workflow/dependencies.tsv'),
        'skill\tworkflow\nrequired\thelper\n'
      );
      git(repository, 'add', '-A');
      git(repository, 'commit', '-qm', text);
      git(repository, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
      return git(repository, 'rev-parse', 'HEAD');
    };
    const commits = async (...names: string[]) =>
      (await inspect(...names.map((name) => join(scope, name)))).map(
        ({ installation }) => installation.commit
      );
    assert.equal((await install('workflow')).status, 0);
    const [first] = await commits('workflow');

    const second = publish('second');
    const refused = await install('workflow');
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stdout, /helper is not installed/);
    assert.deepEqual(readdirSync(scope), ['workflow']);
    assert.deepEqual(await commits('workflow'), [first]);
    assert.equal((await install('workflow', 'helper')).status, 0);
    assert.deepEqual(await commits('workflow', 'helper'), [second, second]);

    // Both came from here, so the next release may carry both.
    const third = publish('third');
    assert.equal((await install('workflow')).status, 0);
    assert.deepEqual(await commits('workflow', 'helper'), [third, third]);

    // A helper from elsewhere is a decision of its own.
    const bundle = join(root, 'bundle');
    skill(bundle, 'helper');
    const own = await call(
      'install',
      '--source',
      bundle,
      '--scope',
      scope,
      '--apply',
      '--skill',
      'helper'
    );
    assert.equal(own.status, 0, own.stderr);
    publish('fourth');
    const kept = await install('workflow');
    assert.equal(kept.status, 1, kept.stdout);
    assert.match(kept.stdout, /helper has .*origin/);
    assert.deepEqual(await commits('workflow', 'helper'), [third, null]);
  });

  test('two unknown origins are never the same origin', async (t) => {
    const { root, call, git, checkout } = world(t);
    // Two bundles without any record, then a release of the first that wants the second.
    const bundle = (name: string, text: string, needs = '') => {
      const dir = join(root, name);
      for (const part of ['workflow', 'helper'])
        write(
          join(dir, part, 'SKILL.md'),
          `---\nname: ${part}\n---\n${text}\n`
        );
      write(join(dir, 'helper/dependencies.tsv'), 'skill\thelper\n');
      write(
        join(dir, 'workflow/dependencies.tsv'),
        `skill\tworkflow\n${needs}`
      );
      return dir;
    };
    const install = (source: string, scope: string, ...names: string[]) =>
      call(
        'install',
        '--source',
        source,
        '--scope',
        join(root, scope),
        '--apply',
        ...names.flatMap((name) => ['--skill', name])
      );
    const needs = 'required\thelper\n';
    const first = bundle('first', 'first');
    const second = bundle('second', 'second');
    const next = bundle('next', 'next', needs);
    const text = (scope: string, name: string) =>
      readFileSync(join(root, scope, name, 'SKILL.md'), 'utf8');
    assert.equal((await install(first, 'plain', 'workflow')).status, 0);
    assert.equal((await install(second, 'plain', 'helper')).status, 0);
    const refused = await install(next, 'plain', 'workflow');
    assert.equal(refused.status, 1, refused.stdout);
    assert.match(refused.stdout, /helper has .*no proven origin/);
    assert.match(text('plain', 'workflow'), /first/);
    assert.match(text('plain', 'helper'), /second/);
    // A new skill may not replace an installed one on its way in either.
    assert.equal((await install(second, 'new', 'helper')).status, 0);
    assert.equal((await install(next, 'new', 'workflow')).status, 1);
    assert.match(text('new', 'helper'), /second/);
    // Named one by one, both are decided.
    const both = await install(next, 'plain', 'workflow', 'helper');
    assert.equal(both.status, 0, both.stderr);

    // Proven copies are not handed to a release nobody can place.
    const repository = join(root, 'checkout');
    checkout(repository, 'https://github.com/TitusKirch/skills');
    rmSync(join(repository, 'skills/work'), { recursive: true });
    cpSync(first, join(repository, 'skills/work'), { recursive: true });
    git(repository, 'add', '-A');
    git(repository, 'commit', '-qm', 'both');
    git(repository, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
    const release = join(repository, 'skills/work');
    assert.equal((await install(release, 'suite', 'workflow', 'helper')).status, 0); // prettier-ignore
    assert.equal((await install(next, 'suite', 'workflow')).status, 1);
    assert.match(text('suite', 'helper'), /first/);
  });

  test('a client folder from the environment is found where the CLI finds it, or holds the name', async (t) => {
    const { root, home, project, env, free, inspect, lock } = world(t);
    const copy = skill(join(home, '.agents/skills'));
    lock(join(home, '.agents/.skill-lock.json'), 'mine', {
      ...github,
      skillFolderHash: contentHash(copy)
    });
    // The CLI joins paths by their text. The system would follow the link first.
    mkdirSync(join(root, 'deep/inner'), { recursive: true });
    symlinkSync(join(root, 'deep/inner'), join(root, 'link'));
    for (const folder of [join(project, 'client'), join(root, 'client')]) {
      cpSync(copy, join(folder, 'skills/mine'), { recursive: true });
      write(join(folder, 'skills/mine/SKILL.md'), 'edited');
    }
    const clean = join(home, 'clean');
    cpSync(copy, join(clean, 'skills/mine'), { recursive: true });
    for (const [name, value, reason] of [
      ['CLAUDE_CONFIG_DIR', '', null],
      ['CLAUDE_CONFIG_DIR', clean, null],
      ['CLAUDE_CONFIG_DIR', 'client', /no absolute path/],
      ['CLAUDE_CONFIG_DIR', './client', /no absolute path/],
      ['VIBE_HOME', '~/client', /no absolute path/],
      ['CLAUDE_CONFIG_DIR', `${clean} `, /no absolute path/],
      ['CLAUDE_CONFIG_DIR', ` ${clean}`, /no absolute path/],
      ['CLAUDE_CONFIG_DIR', join(root, 'client'), /leads out/],
      ['CLAUDE_CONFIG_DIR', `${root}/link/../client`, /leads out/]
    ] as const) {
      env[name] = value;
      const label = `${name}=${JSON.stringify(value)}`;
      assert.deepEqual(await free(copy), [reason === null], label);
      const [found] = await inspect(copy);
      if (reason) assert.match(found!.installation.hold ?? '', reason, label);
      delete env[name];
    }
  });

  test('a linked checkout moves forward without linking anything that was not selected', async (t) => {
    const { root, home, call, git, inspect, checkout } = world(t);
    const repository = join(root, 'checkout');
    const { next, at } = checkout(
      repository,
      'https://github.com/TitusKirch/skills'
    );
    const source = join(repository, 'skills/work/workflow');
    const link = (client: string, from = source) => {
      const folder = join(home, client, 'skills', basename(from));
      mkdirSync(folder, { recursive: true });
      for (const name of ['SKILL.md', 'dependencies.tsv'])
        symlinkSync(join(from, name), join(folder, name));
      return folder;
    };
    const selected = link('.claude');
    const core = link('.claude', join(repository, 'cores/core'));
    const mixed = link('.cursor');
    write(join(mixed, 'notes.md'), 'mine');
    const forward = (...folders: string[]) =>
      call(
        'forward',
        ...folders.flatMap((path) => ['--loaded', join(path, 'SKILL.md')])
      );

    // The core lies one level higher than a skill, in the same checkout.
    for (const entries of [[core], [selected, core]]) {
      const [found, ...others] = await inspect(...entries);
      assert.equal(found!.copy, repository);
      assert.equal(found!.installation.type, 'linked');
      assert.equal(found!.installation.hold, null);
      assert.deepEqual(others, []);
    }
    const moved = await forward(selected, core);
    assert.equal(moved.status, 0, moved.stderr);
    assert.equal(at(), next);
    // The release added one part and dropped another. Fixtures stay out.
    assert.deepEqual(readdirSync(selected).sort(), [
      'REFERENCE.md',
      'SKILL.md'
    ]);
    assert.equal(
      readlinkSync(join(selected, 'REFERENCE.md')),
      join(source, 'REFERENCE.md')
    );
    assert.deepEqual(readdirSync(dirname(selected)).sort(), [
      'core',
      'workflow'
    ]);
    assert.equal(
      readlinkSync(join(core, 'run.sh')),
      join(repository, 'cores/core/run.sh')
    );
    assert.equal(existsSync(join(home, '.agents')), false);
    // The other client waits for its own turn, and a folder with own files is left alone.
    assert.equal(existsSync(join(mixed, 'REFERENCE.md')), false);
    const again = await forward(selected, mixed);
    assert.equal(again.status, 1, again.stdout);
    assert.match(again.stdout, /\.cursor.*own/);
    assert.equal(existsSync(join(mixed, 'REFERENCE.md')), false);
    assert.ok(lstatSync(join(mixed, 'dependencies.tsv')).isSymbolicLink());

    // Loaded entries of two checkouts are never moved in one step.
    const other = join(root, 'other');
    const second = checkout(other, 'https://github.com/TitusKirch/skills');
    assert.equal(
      (await forward(join(other, 'skills/work/workflow'), selected)).status,
      1
    );
    assert.equal(second.at(), second.head);
    assert.equal(git(repository, 'status', '--porcelain'), '');
  });
});
