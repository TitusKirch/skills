import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  cpSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, test, type TestContext } from 'node:test';
import { ROOT, bindRuntime, copyStandalone, landRegistry } from './helpers.ts';

const tool = join(
  ROOT,
  'skills/meta/update-tituskirch-skills/templates/installation.py'
);

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'installation-operations-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  return root;
}

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function skill(scope: string, name: string, rows = '') {
  const path = join(scope, name);
  write(join(path, 'SKILL.md'), `---\nname: ${name}\n---\nExample\n`);
  write(join(path, 'dependencies.tsv'), `skill\t${name}\n${rows}`);
  return path;
}

function core(scope: string, name: string, versions: string) {
  const path = join(scope, name);
  write(join(path, 'capabilities.tsv'), 'resolve-config\tresolver.sh\n');
  write(
    join(path, 'resolver.sh'),
    `#!/bin/sh\n# skill-capability: resolve-config ${versions}\nexit 99\n`
  );
  return path;
}

function run(...args: string[]) {
  const result = spawnSync('python3', [tool, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  return { status: result.status, report: result.stdout + result.stderr };
}

function git(dir: string, ...args: string[]) {
  const result = spawnSync('git', ['-C', dir, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  return result.stdout.trim();
}

function checkout(root: string) {
  mkdirSync(root, { recursive: true });
  git(root, 'init', '-q', '-b', 'dev');
  git(root, 'config', 'user.email', 'fixture@example.com');
  git(root, 'config', 'user.name', 'Fixture');
  git(root, 'config', 'commit.gpgsign', 'false');
  git(root, 'config', 'core.hooksPath', '/dev/null');
  const source = skill(join(root, 'skills', 'work'), 'workflow');
  git(root, 'add', '.');
  git(root, 'commit', '-qm', 'installation');
  git(root, 'remote', 'add', 'origin', 'disabled://offline-fixture');
  git(root, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
  git(root, 'branch', '-u', 'origin/dev');
  return source;
}

function freshness(...loaded: string[]) {
  return inspectFreshness(loaded, process.env);
}

function inspectFreshness(loaded: string[], env: NodeJS.ProcessEnv) {
  const result = spawnSync(
    'python3',
    [tool, 'freshness', ...loaded.flatMap((path) => ['--loaded', path])],
    { encoding: 'utf8', env }
  );
  assert.ifError(result.error);
  assert.equal(result.status, 0, result.stderr);
  const assessments = JSON.parse(result.stdout) as Array<{
    copy: string;
    status: string;
    observed: string | null;
    intended: string | null;
    source: string | null;
    evidenceAt: string | null;
    dirty: boolean | null;
    mismatch: boolean;
    nextStep: string | null;
    installation: {
      type: string;
      scope: string | null;
      source: string | null;
      ref: string | null;
      commit: string | null;
      suite: boolean | null;
      hold: string | null;
    };
  }>;
  assert.equal(assessments.length, 1);
  const [assessment] = assessments;
  assert.ok(assessment);
  return assessment;
}

test('freshness resolves the loaded alias to its checkout and compares its local upstream', (t) => {
  const root = fixture(t);
  const repository = join(root, 'checkout');
  const source = checkout(repository);
  const alias = join(root, 'workflow');
  symlinkSync(source, alias);
  const head = git(repository, 'rev-parse', 'HEAD');
  const result = freshness(join(alias, 'SKILL.md'));
  assert.equal(result.copy, realpathSync(repository));
  assert.equal(result.status, 'current');
  assert.equal(result.observed, head);
  assert.equal(result.intended, head);
  assert.equal(result.source, 'refs/remotes/origin/dev');
  assert.equal(result.dirty, false);
  assert.equal(result.mismatch, false);
});

test('freshness distinguishes dirty, ahead, behind, diverged and missing tracking data offline', (t) => {
  const root = fixture(t);
  const repository = join(root, 'checkout');
  const source = checkout(repository);
  const loaded = join(source, 'SKILL.md');
  const head = git(repository, 'rev-parse', 'HEAD');
  const tracking = 'refs/remotes/origin/dev';

  write(join(repository, 'local.txt'), 'local commit');
  git(repository, 'add', 'local.txt');
  git(repository, 'commit', '-qm', 'local commit');
  const local = git(repository, 'rev-parse', 'HEAD');
  assert.equal(freshness(loaded).status, 'ahead');

  git(repository, 'switch', '-qc', 'fixture-remote', head);
  write(join(repository, 'remote.txt'), 'remote commit');
  git(repository, 'add', 'remote.txt');
  git(repository, 'commit', '-qm', 'remote commit');
  const remote = git(repository, 'rev-parse', 'HEAD');
  git(repository, 'update-ref', tracking, remote);
  git(repository, 'switch', '-q', 'dev');
  assert.equal(freshness(loaded).status, 'diverged');

  git(repository, 'reset', '--hard', head);
  write(loaded, 'dirty skill text');
  const index = readFileSync(join(repository, '.git', 'index'));
  const link = join(root, 'SKILL.md');
  symlinkSync(loaded, link);
  const realGit = spawnSync('which', ['git'], {
    encoding: 'utf8'
  }).stdout.trim();
  const shim = join(root, 'bin', 'git');
  const calls = join(root, 'git-calls');
  write(
    shim,
    [
      '#!/bin/sh',
      'printf "%s\\n" "$*" >> "$FRESHNESS_GIT_CALLS"',
      'exec "$FRESHNESS_REAL_GIT" "$@"',
      ''
    ].join('\n')
  );
  chmodSync(shim, 0o755);
  const result = spawnSync(
    'python3',
    [tool, 'freshness', '--loaded', link, '--loaded', loaded],
    {
      encoding: 'utf8',
      env: {
        ...process.env,
        PATH: `${dirname(shim)}:${process.env.PATH}`,
        FRESHNESS_GIT_CALLS: calls,
        FRESHNESS_REAL_GIT: realGit,
        GIT_DIR: join(root, 'wrong repository')
      }
    }
  );
  assert.equal(result.status, 0, result.stderr);
  const [behind, duplicate] = JSON.parse(result.stdout);
  assert.equal(duplicate, undefined);
  assert.equal(behind.status, 'behind');
  assert.equal(behind.dirty, true);
  assert.equal(behind.mismatch, true);
  assert.equal(behind.observed, head);
  assert.equal(behind.intended, remote);
  assert.match(behind.evidenceAt, /^\d{4}-\d{2}-\d{2}T/);
  const commands = readFileSync(calls, 'utf8').trim().split('\n');
  assert.equal(commands.filter((cmd) => cmd.includes(' status ')).length, 1);
  assert.ok(
    commands.every((cmd) =>
      /core\.fsmonitor=false (?:--config-env=filter\.[^ ]+ )*(rev-parse|cat-file|config|ls-files|check-attr|status|reflog|rev-list|symbolic-ref|for-each-ref|remote get-url) /.test(
        cmd
      )
    )
  );
  assert.deepEqual(readFileSync(join(repository, '.git', 'index')), index);
  assert.equal(readFileSync(loaded, 'utf8'), 'dirty skill text');
  assert.equal(readlinkSync(link), loaded);
  assert.equal(git(repository, 'branch', '--show-current'), 'dev');
  assert.equal(git(repository, 'rev-parse', tracking), remote);
  assert.notEqual(local, remote);

  git(repository, 'update-ref', '-d', tracking);
  const unknown = freshness(loaded);
  assert.equal(unknown.status, 'unknown');
  assert.equal(unknown.observed, head);
  assert.equal(unknown.intended, null);
  assert.equal(unknown.source, tracking);
  assert.equal(unknown.dirty, true);
  assert.equal(unknown.mismatch, false);
});

test('freshness ignores unused global filters and never invokes an applicable driver', (t) => {
  const root = fixture(t);
  const repository = join(root, 'checkout');
  const source = checkout(repository);
  const loaded = join(source, 'SKILL.md');
  const home = join(root, 'home');
  const marker = join(root, 'filter-ran');
  const driver = join(root, 'lfs');
  write(driver, '#!/bin/sh\n: > "$FILTER_MARKER"\nexit 1\n');
  chmodSync(driver, 0o755);
  write(
    join(home, '.gitconfig'),
    `[filter "lfs"]\n  clean = "${driver} clean -- %f"\n  process = "${driver} filter-process"\n  required = true\n`
  );
  const env = {
    ...process.env,
    HOME: home,
    XDG_CONFIG_HOME: join(home, '.config'),
    FILTER_MARKER: marker
  };
  const inspect = () => inspectFreshness([loaded], env);
  const index = readFileSync(join(repository, '.git', 'index'));

  assert.equal(inspect().dirty, false);
  write(loaded, 'edited skill');
  assert.equal(inspect().dirty, true);

  const attrs = join(repository, '.git', 'info', 'attributes');
  write(attrs, 'skills/work/workflow/SKILL.md filter=lfs\n');
  const filtered = inspect();
  assert.equal(filtered.dirty, null);
  assert.equal(filtered.status, 'current');
  assert.equal(filtered.mismatch, false);

  write(join(source, 'dependencies.tsv'), 'ordinary edit');
  assert.equal(inspect().dirty, true);
  assert.equal(existsSync(marker), false);
  assert.deepEqual(readFileSync(join(repository, '.git', 'index')), index);
  assert.equal(readFileSync(loaded, 'utf8'), 'edited skill');
  assert.equal(
    readFileSync(attrs, 'utf8'),
    'skills/work/workflow/SKILL.md filter=lfs\n'
  );
});

test('freshness tells the installation types apart and singles out this suite', (t) => {
  const root = realpathSync(fixture(t));
  const home = join(root, 'home');
  const project = join(root, 'project');
  const env = {
    ...process.env,
    HOME: home,
    XDG_STATE_HOME: '',
    CLAUDE_CONFIG_DIR: ''
  };
  const inspect = (path: string) =>
    inspectFreshness([join(path, 'SKILL.md')], env);
  const lock = (file: string, name: string, entry: object) => {
    const skills = existsSync(file)
      ? JSON.parse(readFileSync(file, 'utf8')).skills
      : {};
    write(file, JSON.stringify({ skills: { ...skills, [name]: entry } }));
  };

  const globals = join(home, '.agents/skills');
  const mine = skill(globals, 'mine');
  // Git itself supplies the tree ID that the global lock records.
  git(root, 'init', '-q', 'trees');
  cpSync(mine, join(root, 'trees'), { recursive: true });
  git(join(root, 'trees'), 'add', '-A');
  const globalLock = join(home, '.agents/.skill-lock.json');
  lock(globalLock, 'mine', {
    source: 'TitusKirch/skills',
    sourceType: 'github',
    skillFolderHash: git(join(root, 'trees'), 'write-tree'),
    ref: 'v1.0.0',
    commit: 'abc'
  });
  const alias = join(home, '.claude/skills/mine');
  mkdirSync(dirname(alias), { recursive: true });
  symlinkSync(mine, alias);
  const global = inspect(alias);
  assert.equal(global.status, 'pinned');
  assert.deepEqual(global.installation, {
    type: 'skills-global',
    scope: home,
    source: 'TitusKirch/skills',
    ref: 'v1.0.0',
    commit: 'abc',
    suite: true,
    hold: null
  });
  write(join(mine, 'SKILL.md'), 'edited');
  assert.equal(inspect(mine).status, 'mismatch');

  const foreign = skill(globals, 'foreign');
  lock(globalLock, 'foreign', {
    source: 'octo/skills',
    sourceType: 'github'
  });
  assert.equal(inspect(foreign).installation.suite, false);

  // The same name in a project belongs to the project's own lock.
  const local = skill(join(project, '.agents/skills'), 'mine');
  const digest = createHash('sha256');
  for (const name of ['SKILL.md', 'dependencies.tsv']) {
    const data = readFileSync(join(local, name));
    digest.update(`${name}\0${data.length}\0`).update(data);
  }
  lock(join(project, 'skills-lock.json'), 'mine', {
    source: 'TitusKirch/skills',
    computedHash: digest.digest('hex')
  });
  const scoped = inspect(local);
  assert.equal(scoped.status, 'pinned');
  assert.equal(scoped.installation.type, 'skills-project');
  assert.equal(scoped.installation.scope, project);

  const manual = inspect(skill(join(root, 'elsewhere'), 'mine'));
  assert.equal(manual.installation.type, 'manual');
  assert.equal(manual.installation.suite, null);

  const plugin = inspect(skill(join(home, '.claude/plugins/suite'), 'mine'));
  assert.equal(plugin.installation.type, 'plugin');

  const release = join(root, 'release');
  skill(release, 'mine');
  const scope = join(root, 'managed');
  status(
    0,
    'install',
    '--source',
    release,
    '--scope',
    scope,
    '--skill',
    'mine',
    '--apply'
  );
  const managed = inspect(join(scope, 'mine'));
  assert.equal(managed.installation.type, 'managed');
  assert.equal(managed.installation.scope, scope);

  const repository = join(root, 'checkout');
  const linked = checkout(repository);
  git(
    repository,
    'config',
    'remote.origin.url',
    'git@github.com:TitusKirch/skills.git'
  );
  const link = inspect(linked);
  assert.equal(link.installation.type, 'linked');
  assert.equal(link.installation.scope, repository);
  assert.equal(link.installation.suite, true);
});

test('a linked checkout is only fast-forwarded when nothing of its own is at stake', (t) => {
  const root = realpathSync(fixture(t));
  const repository = join(root, 'checkout');
  const loaded = join(checkout(repository), 'SKILL.md');
  const head = git(repository, 'rev-parse', 'HEAD');
  git(
    repository,
    'config',
    'remote.origin.url',
    'https://github.com/TitusKirch/skills'
  );
  const at = () => git(repository, 'rev-parse', 'HEAD');
  const forward = (expected: number, reason: RegExp) =>
    assert.match(status(expected, 'forward', '--loaded', loaded), reason);
  forward(0, /current/);

  write(join(repository, 'next.txt'), 'upstream');
  git(repository, 'add', 'next.txt');
  git(repository, 'commit', '-qm', 'upstream');
  const next = at();
  forward(1, /ahead/);
  assert.equal(at(), next);
  git(repository, 'reset', '-q', '--hard', head);
  git(repository, 'update-ref', 'refs/remotes/origin/dev', next);

  write(join(repository, 'draft.txt'), 'mine');
  forward(1, /local changes/);
  rmSync(join(repository, 'draft.txt'));
  const lock = join(repository, '.git/tituskirch-skills/work/tree.lock');
  mkdirSync(lock, { recursive: true });
  forward(1, /an agent works/);
  rmSync(lock, { recursive: true });
  git(repository, 'commit', '-q', '--allow-empty', '-m', 'own');
  const own = at();
  forward(1, /diverged/);
  assert.equal(at(), own);

  git(repository, 'reset', '-q', '--hard', head);
  forward(0, /is current at/);
  assert.equal(at(), next);
  assert.equal(git(repository, 'branch', '--show-current'), 'dev');
});

test('freshness compares a managed copy with its selected release receipt', (t) => {
  const root = fixture(t);
  const release = join(root, 'release');
  const scope = join(root, 'skills');
  skill(release, 'workflow');
  status(
    0,
    'install',
    '--source',
    release,
    '--scope',
    scope,
    '--skill',
    'workflow',
    '--apply'
  );
  const entry = join(scope, 'workflow', 'SKILL.md');
  const alias = join(root, 'alias');
  mkdirSync(alias);
  symlinkSync(entry, join(alias, 'SKILL.md'));
  write(
    join(release, 'workflow', 'SKILL.md'),
    'A newer source is outside the selected release'
  );

  const pinned = freshness(join(alias, 'SKILL.md'), entry);
  assert.equal(pinned.status, 'pinned');
  assert.equal(pinned.observed, pinned.intended);
  assert.match(pinned.source ?? '', /tituskirch-installation\.json$/);
  assert.equal(pinned.mismatch, false);

  write(entry, 'Local edit to the installed release');
  const changed = freshness(entry);
  assert.equal(changed.status, 'mismatch');
  assert.equal(changed.intended, pinned.intended);
  assert.notEqual(changed.observed, changed.intended);
  assert.equal(changed.mismatch, true);
  assert.equal(
    readFileSync(entry, 'utf8'),
    'Local edit to the installed release'
  );
  assert.equal(readlinkSync(join(alias, 'SKILL.md')), entry);
});

function status(expected: number, ...args: string[]) {
  const out = run(...args);
  assert.equal(out.status, expected, out.report);
  return out.report;
}

const releaseSources = [
  'skills/work',
  'skills/repo',
  'skills/docs',
  'skills/meta',
  'cores'
].flatMap((path) => ['--source', join(ROOT, path)]);

// The release is only read. Every install still gets its own destination,
// generations and receipts, including the upgrade and the clean rollback.
const releaseRoot = mkdtempSync(join(tmpdir(), 'installation-release-'));
after(() => rmSync(releaseRoot, { recursive: true, force: true }));

let exportedRelease: string | undefined;

function standaloneExport() {
  if (exportedRelease) return exportedRelease;
  const output = join(releaseRoot, 'standalone');
  const exported = spawnSync(
    process.execPath,
    [join(ROOT, 'scripts/gen-skills.ts'), '--standalone', output],
    { encoding: 'utf8' }
  );
  assert.equal(exported.status, 0, exported.stderr);
  exportedRelease = output;
  return output;
}

test('the release installer activates the shared closure and can replace it with a standalone export', (t) => {
  const root = fixture(t);
  const scope = join(root, 'skills');
  const selected = [
    'install',
    '--scope',
    scope,
    '--skill',
    'review-issue-queue'
  ];
  status(0, ...selected, ...releaseSources, '--apply');
  assert.deepEqual(readdirSync(scope).sort(), [
    'implement-issue',
    'review-issue',
    'review-issue-queue',
    'tituskirch-skills-core'
  ]);
  const active = ['doctor', '--scope', scope];
  assert.match(status(0, ...active), /verify-run.*requires 1.*offers 1/);
  const queue = join(scope, 'review-issue-queue');
  const resolved = spawnSync(
    'sh',
    [join(queue, 'templates/resolve-config.sh'), '--attended'],
    {
      cwd: root,
      encoding: 'utf8',
      env: { ...process.env, ...bindRuntime(queue) }
    }
  );
  assert.equal(resolved.status, 0, resolved.stderr);
  assert.match(resolved.stdout, /^(true|false)\n$/);

  const standalone = standaloneExport();
  const exported = ['--source', standalone, '--apply'];
  // Neither source has a proven origin, so no sibling changes unnamed.
  assert.match(status(1, ...selected, ...exported), /Decide first/);
  const siblings = ['implement-issue', 'review-issue'].flatMap((name) => [
    '--skill',
    name
  ]);
  status(0, ...selected, ...siblings, ...exported);
  assert.match(status(0, ...active), /verify-run.*standalone/);
  const clean = join(root, 'return');
  status(
    0,
    'install',
    '--scope',
    clean,
    '--skill',
    'review-issue-queue',
    '--source',
    standalone,
    '--apply'
  );
  assert.deepEqual(readdirSync(clean).sort(), [
    'implement-issue',
    'review-issue',
    'review-issue-queue'
  ]);
  const returned = status(0, 'doctor', '--scope', clean);
  assert.match(returned, /review-issue-queue.*runnable/);
  assert.match(returned, /verify-run.*standalone/);
});

test('install and doctor use only registered Forgemap providers and leave them unmanaged', (t) => {
  const root = fixture(t);
  const scope = join(root, 'skills');
  const user = join(root, 'other active skills');
  const local = join(user, 'forgemap/SKILL.md');
  write(
    local,
    '---\nname: forgemap\ndescription: Find repositories.\n---\nList repositories.\n'
  );
  const workflow = ['--scope', scope, '--skill', 'supervise-workspace'];
  const install = ['install', ...workflow, ...releaseSources, '--apply'];
  const doctor = ['doctor', ...workflow];
  const visible = ['--additional-scope', user];
  const missing = /supervise-workspace -> forgemap.*missing/;
  assert.match(status(1, ...install), missing);
  assert.equal(existsSync(scope), false);
  assert.match(
    status(0, ...install, ...visible),
    /forgemap.*required external skill/
  );
  assert.deepEqual(readdirSync(scope).sort(), [
    'supervise-repo',
    'supervise-workspace',
    'tituskirch-skills-core'
  ]);
  assert.match(status(1, ...doctor), missing);
  assert.match(
    status(0, ...doctor, ...visible),
    /forgemap.*required external skill/
  );
  const duplicate = join(scope, 'forgemap');
  symlinkSync(join(user, 'forgemap'), duplicate, 'dir');
  assert.match(status(0, ...install, ...visible), /No changes/);
  rmSync(duplicate);
  cpSync(join(user, 'forgemap'), duplicate, { recursive: true });
  assert.match(status(1, ...doctor, ...visible), /forgemap.*ambiguous/);
  assert.match(status(1, ...install, ...visible), /forgemap.*ambiguous/);
  assert.deepEqual(readdirSync(join(user, 'forgemap')), ['SKILL.md']);
});

test('the installed suite agrees with the exported standalone roster after core removal', (t) => {
  const root = fixture(t);
  const scope = join(root, 'suite');
  const user = join(root, 'user');
  write(
    join(user, 'forgemap/SKILL.md'),
    '---\nname: forgemap\ndescription: Find repositories.\n---\nList repositories.\n'
  );
  const install = [
    'install',
    '--all',
    '--scope',
    scope,
    '--additional-scope',
    user
  ];
  const config = '{"work":{"tracker":"local"},"pr":{"base":"dev"}}\n';
  write(join(root, '.tituskirch-skills.json'), config);
  const git = (...args: string[]) => {
    const result = spawnSync('git', args, { cwd: root, encoding: 'utf8' });
    assert.equal(result.status, 0, result.stderr);
  };
  git('init', '-q');
  landRegistry(root);
  status(0, ...install, ...releaseSources, '--apply');
  const standalone = standaloneExport();
  const roster = readdirSync(scope).flatMap((name) => {
    if (name === 'tituskirch-skills-core' || name.startsWith('.')) return [];
    const helpers = [
      ...readFileSync(join(scope, name, 'dependencies.tsv'), 'utf8').matchAll(
        /^core\t(work-loop|worklock|verify-run)\t\d+\tshared\t/gm
      )
    ].map((row) => row[1]!);
    return helpers.length ? [{ name, helpers }] : [];
  });
  assert.equal(roster.length, 32);
  assert.ok(
    roster.some(
      ({ name, helpers }) =>
        name === 'triage-inbox' && helpers.includes('worklock')
    ),
    'advisory triage needs the shared refinement writer lock'
  );
  assert.deepEqual(
    ['work-loop', 'worklock', 'verify-run'].map(
      (key) => roster.filter(({ helpers }) => helpers.includes(key)).length
    ),
    [11, 13, 21]
  );
  const probe = (shared: boolean) =>
    roster.map(({ name, helpers }) => {
      const skill = join(scope, name);
      const env = {
        ...process.env,
        ...(shared ? bindRuntime(skill) : {}),
        XDG_CONFIG_HOME: join(root, 'config')
      };
      const inputs: Record<string, [string[], number]> = {
        'resolve-config': [['--get', 'pr.base'], 0],
        'work-loop': [['task', 'limits'], 0],
        worklock: [['judge', 'tree'], 0],
        'verify-run': [[], 2]
      };
      return ['resolve-config', ...helpers].map((key) => {
        const [args, expected] = inputs[key]!;
        const result = spawnSync(
          'sh',
          [join(skill, 'templates', key + '.sh'), ...args],
          {
            cwd: root,
            env,
            encoding: 'utf8'
          }
        );
        assert.equal(
          result.status,
          expected,
          `${name}/${key}: ${result.stderr}`
        );
        if (key === 'resolve-config') assert.equal(result.stdout, 'dev\n');
        return [result.stdout, result.stderr];
      });
    });
  const shared = probe(true);
  status(0, ...install, '--source', standalone, '--apply');
  rmSync(join(scope, 'tituskirch-skills-core'), {
    recursive: true,
    force: true
  });
  assert.deepEqual(probe(false), shared);
  assert.equal(
    readFileSync(join(root, '.tituskirch-skills.json'), 'utf8'),
    config
  );
});

test('doctor reads a copied skill with no core, then reports exactly the bound interface', (t) => {
  const root = fixture(t);
  const scope = join(root, '.agents/skills');
  const app = skill(
    scope,
    'app',
    'core\tresolve-config\t1\tshared\tcore-one\noptional\textra\textra\texternal\n'
  );
  write(
    join(root, '.tituskirch-skills.json'),
    '{"token":"fixture-private-value"}\n'
  );
  core(scope, 'core-two', '1');
  const broken = status(1, 'doctor', '--scope', scope);
  assert.match(broken, /app.*not runnable/);
  assert.match(broken, /resolve-config interface 1.*provider is missing/);
  assert.match(
    broken,
    /resolve-config interface 1.*core-one.*provider is missing/
  );
  assert.ok(broken.includes(scope));
  assert.match(broken, /extra.*optional.*fallback/);
  assert.doesNotMatch(broken, /fixture-private-value/);
  assert.deepEqual(readdirSync(scope).sort(), ['app', 'core-two']);
  assert.deepEqual(readdirSync(app).sort(), ['SKILL.md', 'dependencies.tsv']);

  core(scope, 'core-one', '1 2');
  core(scope, 'core-two', '2');
  const healthy = status(0, 'doctor', '--scope', scope);
  assert.match(healthy, /app.*runnable/);
  assert.match(healthy, /resolve-config.*requires 1.*offers 1 2.*core-one/);
  assert.doesNotMatch(healthy, /fixture-private-value/);
  assert.equal(status(0, 'doctor', '--scope', scope), healthy);
  assert.deepEqual(readdirSync(scope).sort(), ['app', 'core-one', 'core-two']);
});

test('a selective plan installs its required closure and core on explicit apply', (t) => {
  const root = fixture(t);
  const scope = join(root, '.claude/skills');
  const source = join(root, 'release');
  skill(source, 'app', 'required\tworker\noptional\textra\textra\tsibling\n');
  skill(source, 'worker', 'core\tresolve-config\t1\tshared\tcore-one\n');
  skill(source, 'extra');
  core(source, 'core-one', '1');
  const args = [
    'install',
    '--scope',
    scope,
    '--source',
    source,
    '--skill',
    'app'
  ];
  const plan = status(0, ...args);
  assert.match(plan, /install.*app/);
  assert.match(plan, /install.*worker/);
  assert.match(plan, /install.*core-one/);
  assert.doesNotMatch(plan, /install.*extra/);
  assert.equal(existsSync(scope), false);
  assert.equal(status(0, ...args), plan);

  status(0, ...args, '--apply');
  assert.deepEqual(readdirSync(scope).sort(), ['app', 'core-one', 'worker']);
  const location = readlinkSync(join(scope, 'app'));
  assert.match(status(0, 'doctor', '--scope', scope), /app.*runnable/);
  assert.match(status(0, ...args, '--apply'), /No changes/);
  assert.equal(readlinkSync(join(scope, 'app')), location);
});

test('a selective install rejects a folder declaring a different skill before writing', (t) => {
  const root = fixture(t);
  const scope = join(root, 'skills');
  const source = join(root, 'release');
  cpSync(skill(source, 'beta'), join(source, 'alpha'), { recursive: true });
  const args = [
    'install',
    '--scope',
    scope,
    '--source',
    source,
    '--skill',
    'alpha',
    '--apply'
  ];
  for (const otherExists of [true, false]) {
    if (!otherExists) rmSync(join(source, 'beta'), { recursive: true });
    const report = status(1, ...args);
    assert.match(report, /alpha.*beta/);
    assert.equal(existsSync(scope), false);
    assert.deepEqual(readdirSync(root), ['release']);
  }
});

test('a full install rejects an empty or dangling release entry before writing', (t) => {
  const root = fixture(t);
  const scope = join(root, 'skills');
  const source = join(root, 'release');
  skill(source, 'beta');
  const alpha = join(source, 'alpha');
  mkdirSync(alpha);
  const args = [
    'install',
    '--scope',
    scope,
    '--source',
    source,
    '--all',
    '--apply'
  ];
  assert.match(status(1, ...args), /alpha.*SKILL.md is missing/);
  rmSync(alpha, { recursive: true });
  symlinkSync(join(root, 'lost', 'alpha'), alpha);
  assert.match(status(1, ...args), /alpha.*incomplete installation/);
  assert.deepEqual(readdirSync(root), ['release']);
});

test('doctor keeps external optional integrations informational', (t) => {
  const scope = join(fixture(t), 'skills');
  copyStandalone('work/implement-issue', join(scope, 'implement-issue'));
  write(
    join(scope, 'diagnosing-bugs/SKILL.md'),
    '---\nname: diagnosing-bugs\n---\n'
  );
  const report = status(0, 'doctor', '--scope', scope);
  assert.match(report, /implement-issue.*runnable/);
  assert.match(report, /diagnosing-bugs.*optional default, available/);
  assert.doesNotMatch(report, /diagnosing-bugs: not runnable/);

  const external = join(scope, 'diagnosing-bugs');
  rmSync(external, { recursive: true });
  symlinkSync(join(scope, 'missing-external'), external);
  assert.match(
    status(0, 'doctor', '--scope', scope),
    /diagnosing-bugs.*optional default.*fallback/
  );
});

test('doctor diagnoses an empty managed entry on repeated inspection and confirms repair', (t) => {
  const root = fixture(t);
  const scope = join(root, 'skills');
  const source = join(root, 'release');
  skill(source, 'alpha');
  skill(source, 'beta');
  const install = [
    'install',
    '--scope',
    scope,
    '--source',
    source,
    '--all',
    '--apply'
  ];
  status(0, ...install);
  const link = join(scope, 'beta');
  const installed = readlinkSync(link);
  rmSync(join(installed, 'SKILL.md'));
  rmSync(join(installed, 'dependencies.tsv'));
  for (const selection of [[], ['--skill', 'beta']]) {
    const doctor = ['doctor', '--scope', scope, ...selection];
    const report = status(1, ...doctor);
    assert.match(report, /beta:.*(?:damaged|incomplete)/);
    assert.match(report, /restore|reinstall/);
    assert.equal(status(1, ...doctor), report);
    assert.equal(readlinkSync(link), installed);
  }
  cpSync(join(source, 'beta'), installed, { recursive: true });
  const report = status(0, 'doctor', '--scope', scope);
  assert.match(report, /beta: runnable/);
  assert.equal(status(0, 'doctor', '--scope', scope), report);

  rmSync(link);
  mkdirSync(link);
  assert.match(
    status(1, 'doctor', '--scope', scope),
    /beta: expected entry is incomplete/
  );
});

test('doctor reports a missing managed release alongside a healthy skill', (t) => {
  const root = fixture(t);
  const scope = join(root, 'skills');
  const source = join(root, 'release');
  skill(source, 'alpha');
  skill(source, 'beta');
  const install = ['install', '--scope', scope, '--source', source, '--apply'];
  status(0, ...install, '--skill', 'alpha');
  status(0, ...install, '--skill', 'beta');
  const link = join(scope, 'alpha');
  const target = readlinkSync(link);
  const release = dirname(target);
  cpSync(release, join(root, 'backup'), { recursive: true });
  rmSync(release, { recursive: true });
  rmSync(link);
  const relativeTarget = relative(scope, target);
  symlinkSync(relativeTarget, link);
  const alias = join(root, 'alias');
  symlinkSync(scope, alias);

  for (const dir of [scope, alias]) {
    const doctor = ['doctor', '--scope', dir];
    const report = status(1, ...doctor);
    assert.match(report, /alpha:.*(?:missing|dangling)/);
    assert.match(report, /beta: runnable/);
    assert.match(report, /restore|reinstall/);
    assert.ok(report.includes(dir));
    assert.equal(status(1, ...doctor), report);
    assert.equal(readlinkSync(link), relativeTarget);
  }

  cpSync(join(root, 'backup'), release, { recursive: true });
  assert.match(status(0, 'doctor', '--scope', scope), /alpha: runnable/);
});

test('doctor reports a stale managed link after a project moves until it is repaired', (t) => {
  const root = fixture(t);
  const project = join(root, 'project');
  const scope = join(project, '.agents', 'skills');
  const source = join(root, 'release');
  skill(source, 'alpha');
  skill(scope, 'beta');
  const install = ['--source', source, '--skill', 'alpha', '--apply'];
  status(0, 'install', '--scope', scope, ...install);

  const moved = join(root, 'moved');
  renameSync(project, moved);
  const movedScope = join(moved, '.agents', 'skills');
  const link = join(movedScope, 'alpha');
  const staleTarget = readlinkSync(link);
  const doctor = ['doctor', '--scope', movedScope];
  const report = status(1, ...doctor);
  assert.match(report, /alpha: dangling/);
  assert.ok(report.includes(link));
  assert.match(report, /Repair the named scope/);
  assert.match(report, /beta: runnable/);
  assert.equal(status(1, ...doctor), report);
  assert.equal(readlinkSync(link), staleTarget);

  assert.match(
    status(1, 'install', '--scope', movedScope, ...install),
    /alpha: foreign or unproven installation/
  );
  assert.equal(readlinkSync(link), staleTarget);
  renameSync(link, join(root, 'stale-alpha'));
  status(0, 'install', '--scope', movedScope, ...install);
  const repaired = status(0, ...doctor);
  assert.match(repaired, /alpha: runnable/);
  assert.match(repaired, /beta: runnable/);
});

test('doctor identifies a copied workflow under the wrong name until it is repaired', (t) => {
  const scope = join(fixture(t), 'skills');
  const beta = skill(scope, 'beta');
  const alpha = join(scope, 'alpha');
  cpSync(beta, alpha, { recursive: true });
  for (const selection of [[], ['--skill', 'alpha']]) {
    const report = status(1, 'doctor', '--scope', scope, ...selection);
    assert.match(report, /alpha: not runnable/);
    assert.match(
      report,
      /alpha: expected this skill, but SKILL.md declares beta/
    );
    assert.doesNotMatch(report, /alpha: runnable/);
  }

  skill(scope, 'alpha');
  assert.match(
    status(0, 'doctor', '--scope', scope, '--skill', 'alpha'),
    /alpha: runnable/
  );
  assert.match(status(0, 'doctor', '--scope', scope), /beta: runnable/);
  rmSync(alpha, { recursive: true });
  cpSync(beta, join(scope, 'ALPHA'), { recursive: true });
  assert.match(status(1, 'doctor', '--scope', scope), /ALPHA: not runnable/);
});

test('doctor reports a lost development checkout alongside a healthy copy', (t) => {
  const root = fixture(t);
  const scope = join(root, 'skills');
  const checkout = join(root, 'checkout', 'skills', 'work');
  const alpha = skill(checkout, 'alpha');
  const beta = skill(checkout, 'beta');
  skill(scope, 'healthy');
  symlinkSync(alpha, join(scope, 'alpha'));
  mkdirSync(join(scope, 'beta'));
  symlinkSync(join(beta, 'SKILL.md'), join(scope, 'beta', 'SKILL.md'));
  symlinkSync(
    join(beta, 'dependencies.tsv'),
    join(scope, 'beta', 'dependencies.tsv')
  );
  assert.match(status(0, 'doctor', '--scope', scope), /beta: runnable/);

  rmSync(join(root, 'checkout'), { recursive: true });
  const report = status(1, 'doctor', '--scope', scope);
  assert.match(report, /alpha: dangling/);
  assert.match(report, /beta: not runnable/);
  assert.match(report, /healthy: runnable/);
});

function duringCheck(
  root: string,
  match: string,
  action: string,
  ...args: string[]
) {
  const bin = join(root, 'bin');
  const shim = join(bin, 'sh');
  mkdirSync(bin);
  writeFileSync(
    shim,
    `#!/bin/sh
/bin/sh "$@"
result=$?
case "$2" in
  ${match}) ${action} ;;
esac
exit "$result"
`,
    { mode: 0o755 }
  );
  const result = spawnSync('python3', [tool, ...args], {
    encoding: 'utf8',
    env: {
      ...process.env,
      PATH: `${bin}:${process.env.PATH ?? ''}`,
      TKS_FIXTURE: root
    }
  });
  assert.ifError(result.error);
  return { status: result.status, report: result.stdout + result.stderr };
}

test('apply stops when a staged skill or core disappears before activation', (t) => {
  for (const pending of ['app', 'core-one']) {
    const root = fixture(t);
    const scope = join(root, 'skills');
    const source = join(root, 'release');
    skill(source, 'app');
    core(source, 'core-one', '1');
    const result = duringCheck(
      root,
      '*/.tituskirch-skills-*/app',
      `rm -rf -- "${'$'}{2%/*}/${pending}"`,
      'install',
      '--scope',
      scope,
      '--source',
      source,
      '--all',
      '--apply'
    );
    assert.equal(result.status, 1, result.report);
    assert.match(result.report, /Apply stopped.*staged/);
    assert.match(result.report, new RegExp(`Pending: .*\\b${pending}\\b`));
    assert.deepEqual(readdirSync(scope), pending === 'app' ? [] : ['app']);
  }
});

test('doctor withholds stale bindings and keeps reliable findings after a capability changes', (t) => {
  const root = fixture(t);
  const scope = join(root, 'skills');
  skill(scope, 'app', 'core\tresolve-config\t1\tshared\tcore-one\n');
  core(scope, 'core-one', '1');
  skill(scope, 'independent');
  const report = duringCheck(
    root,
    '*/skills/app',
    `printf '%s\\n' '# skill-capability: resolve-config 2' > "$TKS_FIXTURE/skills/core-one/resolver.sh"`,
    'doctor',
    '--scope',
    scope
  );
  assert.equal(report.status, 2, report.report);
  assert.match(report.report, /inspection incomplete.*changed/);
  assert.match(report.report, /independent: runnable/);
  assert.doesNotMatch(report.report, /app: runnable/);
  assert.doesNotMatch(report.report, /core-one: resolve-config offers 1\b/);
  assert.match(status(1, 'doctor', '--scope', scope), /app: not runnable/);
});

test('preflight leaves both a foreign entry and a locally modified owned entry intact', (t) => {
  const root = fixture(t);
  const scope = join(root, '.cursor/skills');
  const source = join(root, 'release');
  skill(source, 'app', 'required\tworker\n');
  skill(source, 'worker');
  const args = [
    'install',
    '--scope',
    scope,
    '--source',
    source,
    '--all',
    '--apply'
  ];
  const collision = skill(scope, 'app');
  assert.match(status(1, ...args), /foreign or unproven/);
  assert.deepEqual(readdirSync(scope), ['app']);
  rmSync(collision, { recursive: true });

  status(0, ...args);
  write(join(scope, 'app', 'SKILL.md'), 'locally modified\n');
  write(
    join(source, 'worker', 'SKILL.md'),
    '---\nname: worker\n---\nUpdated\n'
  );
  const worker = readlinkSync(join(scope, 'worker'));
  assert.match(status(1, ...args), /locally modified/);
  assert.equal(
    readFileSync(join(scope, 'app', 'SKILL.md'), 'utf8'),
    'locally modified\n'
  );
  assert.equal(readlinkSync(join(scope, 'worker')), worker);
});

test('updating a core protects another consumer and reports incomplete activation until repaired', (t) => {
  const root = fixture(t);
  const scope = join(root, 'opencode/skills');
  const first = join(root, 'release-1');
  const next = join(root, 'release-2');
  const bind = 'core\tresolve-config\t1\tshared\tcore-one\n';
  skill(first, 'app', bind);
  core(first, 'core-one', '1');
  const install = [
    'install',
    '--scope',
    scope,
    '--apply',
    '--skill',
    'app',
    '--skill',
    'core-one'
  ];
  status(0, ...install, '--source', first);
  const earlier = readlinkSync(join(scope, 'app'));
  skill(scope, 'independent', bind);
  skill(next, 'app', bind.replace('\t1\t', '\t2\t'));
  core(next, 'core-one', '2');
  assert.match(
    status(1, ...install, '--source', next),
    /independent.*requires resolve-config interface 1/
  );
  assert.equal(readlinkSync(join(scope, 'app')), earlier);
  core(next, 'core-one', '1 2');
  status(0, ...install, '--source', next);
  assert.ok(existsSync(earlier));
  const link = join(scope, 'app');
  rmSync(link);
  assert.match(status(1, 'doctor', '--scope', scope), /app.*missing/);
  status(0, ...install, '--source', next);
  const fixed = status(0, 'doctor', '--scope', scope);
  assert.match(fixed, /app.*runnable/);
  assert.match(fixed, /independent.*runnable/);
  assert.equal(status(0, 'doctor', '--scope', scope), fixed);
});

// Setup inspects the bound files with its own checker. Keep every core interface
// unchanged so an older worker can only be distinguished by its launch contract.
test('incompatible worker generations can be staged in separate scopes', (t) => {
  const root = fixture(t);
  const queue = 'implement-issue-queue';
  const worker = 'implement-issue';
  for (const version of ['old', 'new']) {
    const source = join(root, version);
    const scope = join(root, version + '-skills');
    for (const name of [queue, worker])
      copyStandalone('work/' + name, join(source, name));
    if (version === 'old') {
      beforeTaskPreflight(join(source, queue, 'SKILL.md'));
      beforeTaskPreflight(join(source, worker, 'COORDINATION.md'));
      beforeTaskPreflight(join(source, worker, 'templates/worker-guard.py'));
    }
    status(
      0,
      'install',
      '--scope',
      scope,
      '--apply',
      '--skill',
      queue,
      '--source',
      source
    );
    assert.match(
      status(0, 'doctor', '--scope', scope, '--skill', queue),
      /-issue-queue: runnable/
    );
  }
  assert.match(
    status(0, 'doctor', '--scope', join(root, 'old-skills'), '--skill', queue),
    /-issue-queue: runnable/
  );
});

function beforeTaskPreflight(path: string) {
  const current = readFileSync(path, 'utf8');
  const legacy = current.replace(
    /^(?:<!-- worker-preflight: task-v4 -->|# worker-preflight: task-v4)\n/m,
    ''
  );
  assert.notEqual(legacy, current, path);
  write(path, legacy);
}

for (const [layout, worker] of [
  ['copied', 'implement-issue'],
  ['linked', 'refine-issue']
] as const) {
  const queue = worker + '-queue';
  for (const legacy of [
    ['caller'],
    ['recipe', 'guard'],
    ['recipe'],
    ['guard'],
    ['caller', 'recipe', 'guard']
  ] as const) {
    test(`doctor checks ${layout} ${queue} with legacy ${legacy.join(' + ')}`, (t) => {
      const root = fixture(t);
      const scope = join(root, 'skills');
      for (const name of [queue, worker]) {
        const installed = join(scope, name);
        if (layout === 'copied') {
          copyStandalone('work/' + name, installed);
          continue;
        }
        const source = join(root, 'checkout', 'skills/work', name);
        cpSync(join(ROOT, 'skills/work', name), source, { recursive: true });
        mkdirSync(installed, { recursive: true });
        for (const entry of readdirSync(source)) {
          if (entry !== 'evals')
            symlinkSync(join(source, entry), join(installed, entry));
        }
      }
      if (layout === 'linked') {
        const core = 'tituskirch-skills-core';
        symlinkSync(join(ROOT, 'cores', core), join(scope, core));
      }
      // Only implement-issue ships the guard.
      const parts = legacy.filter(
        (part) => part !== 'guard' || worker === 'implement-issue'
      );
      if (parts.length === 0) return;
      const files = {
        caller: join(scope, queue, 'SKILL.md'),
        recipe: join(scope, worker, 'COORDINATION.md'),
        guard: join(scope, worker, 'templates/worker-guard.py')
      };
      for (const part of parts) beforeTaskPreflight(files[part]);
      const doctor = ['doctor', '--scope', scope, '--skill', queue];
      if (legacy.length === 3) {
        assert.match(status(0, ...doctor), /-issue-queue: runnable/);
      } else {
        const report = status(1, ...doctor);
        assert.match(report, /-issue-queue: not runnable/);
        assert.match(report, /-issue-queue -> .*incompatible worker guard/);
      }
    });
  }
}

for (const change of ['upgrade', 'downgrade']) {
  test(`a worker-only ${change} cannot break an installed review queue`, (t) => {
    const root = fixture(t);
    const scope = join(root, 'skills');
    const source = join(root, 'release');
    const queue = 'review-issue-queue';
    const worker = 'implement-issue';
    for (const name of [queue, 'review-issue', worker]) {
      copyStandalone('work/' + name, join(source, name));
    }
    const replacement = join(root, 'replacement');
    copyStandalone('work/' + worker, join(replacement, worker));
    const older = change === 'upgrade' ? source : replacement;
    if (older === source) {
      beforeTaskPreflight(join(source, queue, 'SKILL.md'));
      beforeTaskPreflight(join(source, 'review-issue', 'COORDINATION.md'));
    }
    beforeTaskPreflight(join(older, worker, 'COORDINATION.md'));
    beforeTaskPreflight(join(older, worker, 'templates/worker-guard.py'));

    const install = ['install', '--scope', scope, '--apply', '--skill'];
    status(0, ...install, queue, '--source', source);
    const doctor = ['doctor', '--scope', scope, '--skill', queue];
    const healthy = status(0, ...doctor);
    const active = readlinkSync(join(scope, worker));
    const report = status(1, ...install, worker, '--source', replacement);
    assert.match(
      report,
      /review-issue -> implement-issue.*incompatible worker guard/
    );
    assert.equal(readlinkSync(join(scope, worker)), active);
    assert.equal(status(0, ...doctor), healthy);
  });
}

test('a current queue cannot activate with a self-consistent legacy standalone worker', (t) => {
  const root = fixture(t);
  const scope = join(root, 'skills');
  const source = join(root, 'release');
  const queue = join(source, 'implement-issue-queue');
  copyStandalone('work/implement-issue-queue', queue);
  const worker = join(source, 'implement-issue');
  copyStandalone('work/implement-issue', worker);
  function downgrade(skill: string, resolver: number) {
    const manifest = join(skill, 'dependencies.tsv');
    let rows = readFileSync(manifest, 'utf8');
    for (const helper of ['resolve-config', 'work-loop', 'worklock']) {
      const version = helper === 'resolve-config' ? resolver : resolver - 1;
      const row = new RegExp(`^(core\\t${helper}\\t)\\d+`, 'm');
      rows = rows.replace(row, `$1${version}`);
      write(
        join(skill, 'templates', helper + '.sh'),
        `# skill-capability: ${helper} ${version}\nexit 99\n`
      );
    }
    write(manifest, rows);
    write(
      join(skill, 'templates/check-dependencies.sh'),
      `case $2 in --core-only | --core-only=${resolver}) exit 99 ;; esac\n`
    );
  }
  const refuse = () => {
    const report = status(
      1,
      'install',
      '--scope',
      scope,
      '--skill',
      'implement-issue-queue',
      '--source',
      source,
      '--apply'
    );
    assert.match(
      report,
      /implement-issue-queue.*implement-issue.*incompatible runtime/
    );
    assert.equal(existsSync(scope), false);
  };
  const checker = join(worker, 'templates/check-dependencies.sh');
  const current = readFileSync(checker, 'utf8');
  // First the release before this one, then an older one.
  for (const resolver of [4, 3]) {
    downgrade(worker, resolver);
    refuse();
  }
  // Inspection must still recognize intact older workflows and their own boundary.
  downgrade(queue, 3);
  status(0, 'doctor', '--scope', source);
  write(checker, current);
  assert.match(
    status(1, 'doctor', '--scope', source),
    /implement-issue.*incompatible dependency checker/
  );
  downgrade(worker, 2);
  refuse();
});

test('suite installs all supplied skills and the release core without external integrations', (t) => {
  const root = fixture(t);
  const scope = join(root, '.agents/skills');
  const source = join(root, 'release');
  skill(source, 'app', 'optional\textra\textra\texternal\n');
  skill(source, 'worker');
  core(source, 'core-one', '1');
  status(
    0,
    'install',
    '--scope',
    scope,
    '--source',
    source,
    '--all',
    '--apply'
  );
  assert.deepEqual(readdirSync(scope).sort(), ['app', 'core-one', 'worker']);
  const report = status(0, 'doctor', '--scope', scope);
  assert.match(report, /core-one.*resolve-config.*1/);
  assert.match(report, /extra.*optional.*fallback/);
});

test('the development linker carries the core into both client scopes', (t) => {
  const root = fixture(t);
  const repo = join(root, 'repo');
  const home = join(root, 'home');
  for (const script of [
    'skills-lib.sh',
    'link-skills.sh',
    'check-skill-links.sh',
    'unlink-skills.sh'
  ]) {
    mkdirSync(join(repo, 'scripts'), { recursive: true });
    cpSync(join(ROOT, 'scripts', script), join(repo, 'scripts', script));
  }
  write(
    join(repo, 'scripts/gen-skills.ts'),
    "console.log('skills/meta/app/SKILL.md');\n"
  );
  const app = skill(
    join(repo, 'skills/meta'),
    'app',
    'core\tresolve-config\t1\tshared\tcore-one\n'
  );
  mkdirSync(join(app, 'evals'));
  core(join(repo, 'cores'), 'core-one', '1');
  const scripts = (script: string) => {
    const out = spawnSync('bash', [join(repo, 'scripts', script)], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '', HOME: home }
    });
    assert.equal(out.status, 0, out.stdout + out.stderr);
    return out.stdout;
  };
  scripts('link-skills.sh');
  for (const client of ['.claude', '.agents']) {
    const scope = join(home, client, 'skills');
    assert.match(status(0, 'doctor', '--scope', scope), /app.*runnable/);
    assert.equal(
      readlinkSync(join(scope, 'core-one')),
      join(repo, 'cores/core-one')
    );
    assert.equal(existsSync(join(scope, 'app/evals')), false);
  }
  assert.match(scripts('check-skill-links.sh'), /correct core-one/);
  scripts('unlink-skills.sh');
  for (const client of ['.claude', '.agents']) {
    assert.deepEqual(readdirSync(join(home, client, 'skills')), []);
  }
});

test('doctor reports ambiguous providers and dependency cycles while unrelated skills still run', (t) => {
  const root = fixture(t);
  const scope = join(root, '.agents/skills');
  const user = join(root, 'user', '.agents/skills');
  skill(scope, 'app', 'core\tresolve-config\t1\tshared\tcore-one\n');
  core(scope, 'core-one', '1');
  core(user, 'core-one', '1 2');
  skill(scope, 'first', 'required\tsecond\n');
  skill(scope, 'second', 'required\tfirst\n');
  skill(scope, 'independent');
  const output = status(
    1,
    'doctor',
    '--scope',
    scope,
    '--additional-scope',
    user
  );
  assert.match(output, /app.*not runnable/);
  assert.match(output, /resolve-config interface 1.*ambiguous installation/);
  assert.match(output, /first -> second -> first: required cycle/);
  assert.match(output, /independent.*runnable/);
  assert.match(output, /core-one.*resolve-config offers 1 2/);
});

test('a damaged core holds the skills that run it, not a named skill without one', (t) => {
  const root = fixture(t);
  const scope = join(root, '.agents/skills');
  skill(scope, 'app', 'core\tresolve-config\t1\tshared\tcore-one\n');
  skill(scope, 'repair');
  rmSync(join(core(scope, 'core-one', '1'), 'resolver.sh'));

  // The skill that repairs installations has to pass its own check first.
  const named = status(0, 'doctor', '--scope', scope, '--skill', 'repair');
  assert.match(named, /core-one: inspection incomplete/);
  assert.match(
    status(1, 'doctor', '--scope', scope, '--skill', 'app'),
    /app.*not runnable/
  );
  status(2, 'doctor', '--scope', scope);
});

function startInstall(args: string[], afterOutput?: (output: string) => void) {
  return new Promise<{ code: number | null; output: string }>(
    (resolve, reject) => {
      const child = spawn('python3', [tool, 'install', ...args, '--apply'], {
        timeout: 45_000
      });
      let output = '';
      function receive(chunk: Buffer) {
        output += chunk.toString();
        afterOutput?.(output);
      }
      child.stdout.on('data', receive);
      child.stderr.on('data', receive);
      child.on('error', reject);
      child.on('close', (code) => resolve({ code, output }));
    }
  );
}

test('an intervening foreign entry stops activation without restoring or overwriting anything', async (t) => {
  const root = fixture(t);
  const scope = join(root, '.claude/skills');
  const source = join(root, 'release');
  core(source, 'core-one', '1');
  skill(source, 'app', 'core\tresolve-config\t1\tshared\tcore-one\n');
  const args = ['--scope', scope, '--source', source, '--all'];
  let intervened = false;
  const result = await startInstall(args, (output) => {
    if (!intervened && output.includes('Activated core-one\n')) {
      intervened = true;
      skill(scope, 'app');
    }
  });
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /Activated: core-one/);
  assert.match(result.output, /Pending: app/);
  assert.equal(
    readFileSync(join(scope, 'app/dependencies.tsv'), 'utf8'),
    'skill\tapp\n'
  );
  assert.match(status(1, 'doctor', '--scope', scope), /incomplete activation/);
  rmSync(join(scope, 'app'), { recursive: true });
  assert.match(status(1, 'doctor', '--scope', scope), /app: missing/);

  status(0, 'install', ...args, '--apply');
  assert.match(status(0, 'doctor', '--scope', scope), /app.*runnable/);
});

test('overlapping applies converge on one compatible installation', async (t) => {
  const root = fixture(t);
  const scope = join(root, '.agents/skills');
  const source = join(root, 'release');
  core(source, 'core-one', '1');
  skill(source, 'app', 'core\tresolve-config\t1\tshared\tcore-one\n');
  const args = ['--scope', scope, '--source', source, '--skill', 'app'];
  const results = await Promise.all([startInstall(args), startInstall(args)]);
  assert.ok(
    results.some((result) => result.code === 0),
    results.map((r) => r.output).join('\n')
  );
  assert.ok(results.every((result) => result.code === 0 || result.code === 1));
  assert.match(status(0, 'doctor', '--scope', scope), /app.*runnable/);
  assert.match(status(0, 'install', ...args, '--apply'), /No changes/);
});
