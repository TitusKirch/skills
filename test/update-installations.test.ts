// Which installed copies an update may replace without a question.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { ROOT } from './helpers.ts';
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

function world(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'update-')));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  const home = join(root, 'home');
  const project = join(root, 'project');
  mkdirSync(home);
  mkdirSync(project);
  // Nothing of the machine: no Git identity, signing, hooks or client folders.
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_NAME: 'Fixture',
    GIT_AUTHOR_EMAIL: 'fixture@example.test',
    GIT_COMMITTER_NAME: 'Fixture',
    GIT_COMMITTER_EMAIL: 'fixture@example.test'
  };
  const call = (...args: string[]) =>
    finish('python3', [tool, ...args], { env });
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
    git(dir, 'init', '-q', '-b', 'dev');
    git(dir, 'add', '.');
    git(dir, 'commit', '-qm', 'installed');
    git(dir, 'remote', 'add', 'origin', url);
    const head = git(dir, 'rev-parse', 'HEAD');
    write(join(dir, 'skills/work/workflow/REFERENCE.md'), 'new part');
    rmSync(join(dir, 'skills/work/workflow/dependencies.tsv'));
    skill(join(dir, 'skills/work'), 'added');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'release');
    git(dir, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
    const next = git(dir, 'rev-parse', 'HEAD');
    git(dir, 'branch', '-qu', 'origin/dev');
    git(dir, 'reset', '-q', '--hard', head);
    return { head, next, at: () => git(dir, 'rev-parse', 'HEAD') };
  };
  return { root, home, project, call, git, inspect, free, lock, checkout };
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
  test('one edited or unverified copy holds every copy the same command would replace', async (t) => {
    const { project, free, lock } = world(t);
    const claude = skill(join(project, '.claude/skills'));
    const cursor = join(project, '.cursor/skills/mine');
    const nested = join(project, '.config/client/skills/mine');
    for (const copy of [cursor, nested])
      cpSync(claude, copy, { recursive: true });
    const file = join(project, 'skills-lock.json');
    const computedHash = contentHash(claude);
    lock(file, 'mine', { ...github, computedHash });
    assert.deepEqual(await free(claude, cursor), [true, true]);

    // Interpreter caches are nobody's edit.
    write(join(nested, 'templates/__pycache__/tool.pyc'), 'cache');
    assert.deepEqual(await free(cursor), [true]);
    write(join(nested, 'SKILL.md'), 'edited');
    assert.deepEqual(await free(claude, cursor), [false, false]);
    cpSync(claude, nested, { recursive: true });
    write(join(claude, 'notes.md'), 'mine');
    // Even when only the clean copy is loaded.
    assert.deepEqual(await free(cursor), [false]);
    rmSync(join(claude, 'notes.md'));

    lock(file, 'mine', github);
    assert.deepEqual(await free(claude, cursor), [false, false]);
  });

  test('a project update stays inside the project and follows only links to its own copy', async (t) => {
    const { root, project, free, lock } = world(t);
    const canonical = skill(join(project, '.agents/skills'));
    const file = join(project, 'skills-lock.json');
    const recorded = { ...github, computedHash: contentHash(canonical) };
    lock(file, 'mine', recorded);
    const alias = join(project, '.claude/skills/mine');
    mkdirSync(dirname(alias), { recursive: true });
    symlinkSync('../../.agents/skills/mine', alias);
    assert.deepEqual(await free(alias), [true]);

    const outside = join(root, 'outside/skills/mine');
    cpSync(canonical, outside, { recursive: true });
    rmSync(alias);
    symlinkSync(outside, alias);
    assert.deepEqual(await free(alias), [false]);
    assert.deepEqual(await free(canonical), [false]);

    // A link to another skill of the project carries that skill's contents.
    rmSync(alias);
    symlinkSync(skill(join(project, '.agents/skills'), 'other'), alias);
    assert.deepEqual(await free(alias), [false]);

    // The client folder itself can lead outside, and so can the lock file.
    rmSync(dirname(alias), { recursive: true });
    symlinkSync(dirname(outside), dirname(alias));
    assert.deepEqual(await free(alias, canonical), [false, false]);
    rmSync(dirname(alias));
    assert.deepEqual(await free(canonical), [true]);
    cpSync(file, join(root, 'lock.json'));
    rmSync(file);
    symlinkSync(join(root, 'lock.json'), file);
    assert.deepEqual(await free(canonical), [false]);
    rmSync(file);
    lock(file, 'mine', recorded);

    // A linked canonical copy would be replaced by a folder.
    rmSync(canonical, { recursive: true });
    const kept = join(project, 'vendor/skills/mine');
    cpSync(outside, kept, { recursive: true });
    symlinkSync(kept, canonical);
    assert.deepEqual(await free(canonical), [false]);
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
    // An unreadable digest proves neither a match nor an edit.
    for (const skillFolderHash of ['', 'abc', 7]) {
      lock(file, 'mine', { ...github, skillFolderHash });
      assert.equal((await inspect(copy))[0]!.status, 'unknown');
      assert.deepEqual(await free(copy), [false]);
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
    assert.equal((await inspect(proven))[0]!.installation.commit, head);

    // A changed checkout is no longer the release its commit names.
    write(join(repository, 'draft.md'), 'mine');
    const changed = await install(release, join(root, 'changed'), 'workflow');
    assert.deepEqual(await free(changed), [false]);
    rmSync(join(repository, 'draft.md'));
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

  test('a linked checkout moves forward without linking anything that was not selected', async (t) => {
    const { root, home, call, git, checkout } = world(t);
    const repository = join(root, 'checkout');
    const { next, at } = checkout(
      repository,
      'https://github.com/TitusKirch/skills'
    );
    const source = join(repository, 'skills/work/workflow');
    const link = (client: string) => {
      const folder = join(home, client, 'skills/workflow');
      mkdirSync(folder, { recursive: true });
      for (const name of ['SKILL.md', 'dependencies.tsv'])
        symlinkSync(join(source, name), join(folder, name));
      return folder;
    };
    const selected = link('.claude');
    const mixed = link('.cursor');
    write(join(mixed, 'notes.md'), 'mine');
    const forward = (...folders: string[]) =>
      call(
        'forward',
        ...folders.flatMap((path) => ['--loaded', join(path, 'SKILL.md')])
      );

    const moved = await forward(selected);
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
    assert.deepEqual(readdirSync(dirname(selected)), ['workflow']);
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
