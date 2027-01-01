import assert from 'node:assert/strict';
import { spawnSync, type SpawnSyncReturns } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { paths } from '../scripts/gen-skills.ts';
import { copyStandaloneSkill } from '../scripts/shared-work-helpers.ts';
import { ROOT, bindRuntime, copyStandalone, sandbox } from './helpers.ts';

test('standalone export rewrites the reference without changing its source', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const source = join(box.repo, 'source');
  const reference = join(box.repo, 'REFERENCE.md');
  const target = join(box.repo, 'export');
  const content =
    '# Reference\n\n- **Shared work helpers** Use the core.\n- Bundled helpers.\n';
  mkdirSync(source);
  writeFileSync(join(source, 'dependencies.tsv'), 'skill\tfixture\n');
  writeFileSync(reference, content);
  symlinkSync(reference, join(source, 'REFERENCE.md'));

  copyStandaloneSkill(paths(ROOT), source, target);

  assert.equal(
    readFileSync(join(target, 'REFERENCE.md'), 'utf8'),
    '# Reference\n\n- Bundled helpers.\n'
  );
  assert.equal(readFileSync(reference, 'utf8'), content);
});

test('standalone export leaves an absent reference absent', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const source = join(box.repo, 'source');
  const target = join(box.repo, 'export');
  mkdirSync(source);
  const declaration = 'skill\tfixture\n';
  writeFileSync(join(source, 'dependencies.tsv'), declaration);

  copyStandaloneSkill(paths(ROOT), source, target);

  assert.equal(
    readFileSync(join(target, 'dependencies.tsv'), 'utf8'),
    declaration
  );
  assert.equal(existsSync(join(target, 'REFERENCE.md')), false);
});

test('a queue handoff binds the review worker before resolving settings', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const base = dirname(box.xdg);
  const registry = join(base, 'workers');
  const providerScope = join(base, 'core-scope');
  for (const name of [
    'implement-issue',
    'review-issue',
    'review-issue-queue'
  ]) {
    cpSync(join(ROOT, 'skills/work', name), join(registry, name), {
      recursive: true
    });
  }
  cpSync(
    join(ROOT, 'cores/tituskirch-skills-core'),
    join(providerScope, 'tituskirch-skills-core'),
    {
      recursive: true
    }
  );
  const queue = bindRuntime(join(registry, 'review-issue-queue'), [
    providerScope
  ]);
  const skill = join(registry, 'review-issue');
  const start = readFileSync(join(skill, 'SKILL.md'), 'utf8')
    .split('### 1. Load config & resolve tracker')[1]!
    .split('### 2.')[0]!;
  const recipe =
    /\x60\x60\x60sh\n([\s\S]+?)\n *\x60\x60\x60/.exec(start)?.[1] ??
    /Run \x60(sh .*?check-dependencies\.sh.*?")\x60/.exec(start)?.[1];
  assert.ok(recipe, 'review startup recipe');
  for (const inherited of ['', queue.TITUSKIRCH_RUNTIME_BINDINGS]) {
    const result: SpawnSyncReturns<string> = spawnSync(
      'sh',
      [
        '-ec',
        recipe +
          '\nsh "$skill/templates/resolve-config.sh" --explain >/dev/null'
      ],
      {
        cwd: box.repo,
        encoding: 'utf8',
        env: {
          ...process.env,
          ...queue,
          TITUSKIRCH_RUNTIME_BINDINGS: inherited,
          XDG_CONFIG_HOME: box.xdg,
          skill
        }
      }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(result.stdout, /^shared\t/m);
  }
});

for (const layout of ['shared', 'standalone']) {
  test(`${layout} triage and CI recovery keep independent lock ownership`, (t) => {
    const box = sandbox(null);
    t.after(box.cleanup);
    const registry = join(dirname(box.xdg), 'registry');
    if (layout === 'shared') {
      const core = 'tituskirch-skills-core';
      cpSync(join(ROOT, 'cores', core), join(registry, core), {
        recursive: true
      });
    }
    for (const name of [
      'triage-issue',
      'recover-ci-queue',
      'recover-ci',
      'implement-issue',
      'review-issue'
    ]) {
      const target = join(registry, name);
      if (layout === 'shared')
        cpSync(join(ROOT, 'skills/work', name), target, { recursive: true });
      else copyStandalone('work/' + name, target);
    }
    function owner(skill: string, name: string) {
      const path = join(registry, skill);
      const env = {
        ...process.env,
        XDG_CONFIG_HOME: box.xdg,
        ...(layout === 'shared' ? bindRuntime(path) : {})
      };
      return (verb: string, run: string, status = 0) => {
        const result = spawnSync(
          'sh',
          [join(path, 'templates/worklock.sh'), verb, name, run],
          {
            cwd: box.repo,
            encoding: 'utf8',
            env
          }
        );
        assert.equal(
          result.status,
          status,
          skill + ': ' + result.stdout + result.stderr
        );
      };
    }
    const triage = owner('triage-issue', 'triage:42');
    const recover = owner('recover-ci-queue', 'recover-ci');
    triage('acquire', 'assessment');
    recover('acquire', 'incident');
    recover('acquire', 'incident', 10);
    triage('release', 'incident', 12);
    recover('release', 'incident');
    triage('acquire', 'other', 10);
    triage('release', 'assessment');
  });

  test(`${layout} work refuses a partial upgrade before lock or task creation`, (t) => {
    const box = sandbox(null);
    t.after(box.cleanup);
    const skill = box.skill;
    const core = join(dirname(skill), 'tituskirch-skills-core');
    const templates = join(skill, 'templates');
    const shared = layout === 'shared';
    if (shared) {
      rmSync(skill, { recursive: true });
      cpSync(join(ROOT, 'skills/work/implement-issue'), skill, {
        recursive: true
      });
      cpSync(join(ROOT, 'cores/tituskirch-skills-core'), core, {
        recursive: true
      });
    }
    const env = shared ? bindRuntime(skill) : {};
    const run = (helper: string, ...args: string[]) =>
      spawnSync('sh', [join(templates, helper + '.sh'), ...args], {
        cwd: box.repo,
        encoding: 'utf8',
        env: { ...process.env, ...env }
      });
    const manifest = join(skill, 'dependencies.tsv');
    const rows = readFileSync(manifest, 'utf8');
    const check = () => run('check-dependencies', skill);
    const refuse = (helper: string) => {
      for (const result of [
        check(),
        run('worklock', 'acquire', 'tree', 'worker'),
        run('work-loop', 'task', 'begin', 'trial')
      ]) {
        assert.notEqual(result.status, 0, result.stdout);
        assert.match(result.stderr, new RegExp(helper));
        assert.equal(result.stdout, '');
      }
      assert.equal(
        existsSync(join(box.repo, '.git/tituskirch-skills/work')),
        false
      );
    };
    for (const [helper, version, incompatible] of [
      ['resolve-config', 4, 3],
      ['work-loop', 4, 3],
      ['worklock', 4, 3],
      ['verify-run', 1, 2]
    ] as const) {
      const entry = join(shared ? core : templates, helper + '.sh');
      const body = readFileSync(entry, 'utf8');
      const header = '# skill-capability: ' + helper + ' ';
      assert.deepEqual(
        body.split('\n').filter((line) => line.startsWith(header)),
        [header + version]
      );
      const prefix = 'core\t' + helper + '\t';
      assert.ok(rows.includes(prefix + version + '\t' + layout + '\t'));
      writeFileSync(
        entry,
        body.replace(header + version, header + incompatible)
      );
      refuse(helper);
      // Matching the manifest to a stale or newer provider cannot make it compatible.
      writeFileSync(
        manifest,
        rows.replace(prefix + version, prefix + incompatible)
      );
      refuse(helper);
      writeFileSync(entry, body);
      refuse(helper);
      writeFileSync(
        manifest,
        rows
          .split('\n')
          .filter((row) => !row.startsWith(prefix))
          .join('\n')
      );
      refuse(helper);
      writeFileSync(manifest, rows);
    }
    const restored = check();
    assert.equal(restored.status, 0, restored.stderr);
    assert.equal(run('worklock', 'acquire', 'tree', 'worker').status, 0);
    assert.equal(run('worklock', 'release', 'tree', 'worker').status, 0);
    assert.equal(run('work-loop', 'task', 'begin', 'trial').status, 0);
  });
}

test('relative standalone calls stop with a checker from the previous release', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  copyStandalone('work/implement-issue', join(box.repo, 'worker'));
  const cwd = join(box.repo, 'worker');
  // Both old spellings would let the previous checker return success.
  writeFileSync(
    join(cwd, 'templates/check-dependencies.sh'),
    '#!/bin/sh\ncase $2 in --core-only|--core-only=3) exit 0 ;; *) exit 2 ;; esac\n'
  );
  for (const args of [
    ['templates/resolve-config.sh', '--attended'],
    ['templates/worklock.sh', 'acquire', 'tree', 'worker'],
    ['templates/work-loop.sh', 'task', 'begin', 'trial']
  ]) {
    const result = spawnSync('sh', args, { cwd, encoding: 'utf8' });
    assert.equal(result.status, 15, result.stderr);
    assert.equal(result.stdout, '');
  }
  assert.equal(
    existsSync(join(box.repo, '.git/tituskirch-skills/work')),
    false
  );
});

test('a waiting shared lock refuses a replacement before the next acquisition', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const registry = join(dirname(box.xdg), 'registry');
  const skill = join(registry, 'sync-manifest-links');
  const core = join(registry, 'tituskirch-skills-core');
  cpSync(join(ROOT, 'skills/repo/sync-manifest-links'), skill, {
    recursive: true
  });
  cpSync(join(ROOT, 'cores/tituskirch-skills-core'), core, { recursive: true });
  const bindings = bindRuntime(skill);
  const bin = join(registry, 'bin');
  mkdirSync(bin);
  writeFileSync(
    join(bin, 'sleep'),
    '#!/bin/sh\nprintf "%s\\n" "echo replacement-executed" > "$LOCK_PROVIDER"\n',
    { mode: 0o755 }
  );
  const run = (...args: string[]) =>
    spawnSync('sh', [join(skill, 'templates/worklock.sh'), ...args], {
      cwd: box.repo,
      encoding: 'utf8',
      timeout: 5000,
      env: {
        ...process.env,
        ...bindings,
        PATH: bin + ':' + process.env.PATH,
        LOCK_PROVIDER: join(core, 'worklock.sh')
      }
    });
  assert.equal(run('acquire', 'gate:dev', 'reviewer', '42').status, 0);
  const result = run('wait', 'push:dev', 'implementer', '42');
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /worklock.*unavailable/);
  assert.doesNotMatch(result.stdout, /replacement-executed/);
  assert.equal(run('release', 'push:dev', 'implementer').status, 1);
});

test('a verification dispatch with lost runtime inputs returns unavailable without creating gate evidence', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const registry = join(dirname(box.xdg), 'registry');
  const skill = join(registry, 'verify-behavior');
  const core = join(registry, 'tituskirch-skills-core');
  cpSync(join(ROOT, 'skills/repo/verify-behavior'), skill, { recursive: true });
  cpSync(join(ROOT, 'cores/tituskirch-skills-core'), core, { recursive: true });
  const bindings = bindRuntime(skill);
  const record = join(registry, 'attempt.json');
  const log = join(registry, 'attempt.log');
  const marker = join(registry, 'command-ran');
  for (const input of [
    join(skill, 'templates/check-dependencies.sh'),
    join(core, 'verify-run.sh')
  ]) {
    renameSync(input, input + '.removed');
    const attempt = spawnSync(
      'sh',
      [
        join(skill, 'templates/verify-run.sh'),
        '--record',
        record,
        '--log',
        log,
        '--',
        'touch',
        marker
      ],
      { cwd: box.repo, encoding: 'utf8', env: { ...process.env, ...bindings } }
    );
    assert.equal(attempt.status, 3, attempt.stderr);
    assert.match(attempt.stderr, /verify-run.*unavailable/);
    assert.equal(existsSync(record), false);
    assert.equal(existsSync(log), false);
    assert.equal(existsSync(marker), false);
    renameSync(input + '.removed', input);
  }
});

for (const scenario of [
  'missing runner row',
  'standalone runner',
  'standalone lock'
] as const) {
  test(`a shared install with ${scenario} stops before taking a lock`, (t) => {
    const box = sandbox(null);
    t.after(box.cleanup);
    const registry = join(dirname(box.xdg), 'registry');
    const skill = join(registry, 'implement-issue');
    const core = join(registry, 'tituskirch-skills-core');
    cpSync(join(ROOT, 'skills/work/implement-issue'), skill, {
      recursive: true
    });
    cpSync(join(ROOT, 'cores/tituskirch-skills-core'), core, {
      recursive: true
    });
    const good = bindRuntime(skill);
    const standalone = join(registry, 'standalone');
    copyStandalone('work/implement-issue', standalone);
    const declaration = join(skill, 'dependencies.tsv');
    const helper = scenario === 'standalone lock' ? 'worklock' : 'verify-run';
    if (scenario !== 'standalone lock') {
      writeFileSync(
        declaration,
        readFileSync(declaration, 'utf8').replace(
          /^core\tverify-run\t.*\n/m,
          ''
        )
      );
      rmSync(join(core, 'verify-run.sh'));
    }
    if (scenario !== 'missing runner row') {
      cpSync(
        join(standalone, `templates/${helper}.sh`),
        join(skill, `templates/${helper}.sh`)
      );
    }
    const options = { cwd: box.repo, encoding: 'utf8' } as const;
    const partial = spawnSync(
      'sh',
      [join(skill, 'templates/resolve-config.sh'), '--bind'],
      options
    );
    if (scenario === 'standalone lock') rmSync(join(core, 'worklock.sh'));
    const lock =
      partial.status === 0 || scenario !== 'standalone lock'
        ? spawnSync(
            'sh',
            [join(skill, 'templates/worklock.sh'), 'acquire', 'tree', 'worker'],
            {
              ...options,
              env: {
                ...process.env,
                ...good,
                TITUSKIRCH_RUNTIME_BINDINGS:
                  partial.stdout.trim() || good.TITUSKIRCH_RUNTIME_BINDINGS
              }
            }
          )
        : undefined;
    const judge = spawnSync(
      'sh',
      [join(standalone, 'templates/worklock.sh'), 'judge', 'tree'],
      options
    );
    assert.equal(judge.stdout.trim(), 'free');
    assert.notEqual(partial.status, 0);
    assert.match(partial.stderr, new RegExp(`${helper}.*(binding|entry)`));
    if (lock) assert.notEqual(lock.status, 0);
  });
}

test('a copied lock consumer requires the complete shared runtime before acquiring', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const registry = join(dirname(box.xdg), 'registry');
  const skill = join(registry, 'sync-manifest-links');
  mkdirSync(registry);
  cpSync(join(ROOT, 'skills/repo/sync-manifest-links'), skill, {
    recursive: true
  });
  const lock = join(skill, 'templates/worklock.sh');
  const options = { cwd: box.repo, encoding: 'utf8' } as const;
  const before = spawnSync('sh', [lock, 'acquire', 'tree', 'worker'], options);
  assert.notEqual(before.status, 0);
  assert.match(before.stderr, /validat.*runtime|shared.*provider/i);
  const bind = () =>
    spawnSync(
      'sh',
      [join(skill, 'templates/resolve-config.sh'), '--bind'],
      options
    );
  assert.match(bind().stderr, /resolve-config.*provider is missing/);
  cpSync(
    join(ROOT, 'cores/tituskirch-skills-core'),
    join(registry, 'tituskirch-skills-core'),
    {
      recursive: true
    }
  );
  const bound = bind();
  assert.equal(bound.status, 0, bound.stderr);
  const run = (...args: string[]) =>
    spawnSync('sh', [lock, ...args], {
      ...options,
      env: {
        ...process.env,
        TITUSKIRCH_RUNTIME_BINDINGS: bound.stdout.trimEnd()
      }
    });
  assert.equal(run('judge', 'tree').stdout.trim(), 'free');
  assert.equal(run('acquire', 'tree', 'worker').stdout.trim(), 'acquired');
  assert.equal(run('release', 'tree', 'worker').stdout.trim(), 'released');
});

test('linked shared and bundled locks contend on the same records, including after a partial upgrade', (t) => {
  const box = sandbox(null);
  t.after(box.cleanup);
  const base = dirname(box.xdg);
  const source = join(base, 'release');
  const registry = join(base, 'linked');
  const name = 'sync-manifest-links';
  const core = join(source, 'tituskirch-skills-core');
  const shared = join(registry, name);
  const standalone = join(base, 'return', name);
  cpSync(join(ROOT, 'skills/repo', name), join(source, name), {
    recursive: true
  });
  cpSync(join(ROOT, 'cores/tituskirch-skills-core'), core, { recursive: true });
  mkdirSync(registry);
  symlinkSync(join(source, name), shared);
  symlinkSync(core, join(registry, 'tituskirch-skills-core'));
  copyStandalone(`repo/${name}`, standalone);
  const bindings = bindRuntime(shared);
  const lock = (skill: string, ...args: string[]) =>
    spawnSync('sh', [join(skill, 'templates/worklock.sh'), ...args], {
      cwd: box.repo,
      encoding: 'utf8',
      env: { ...process.env, ...bindings }
    });

  assert.equal(
    lock(shared, 'acquire', 'implement:42', 'original', '42').status,
    0
  );
  assert.equal(
    lock(shared, 'heartbeat', 'implement:42', 'original', '42', '11:12').status,
    0
  );
  const owner = join(
    box.repo,
    '.git/tituskirch-skills/work/implement/42.lock/owner'
  );
  const claimed = readFileSync(owner, 'utf8');
  assert.match(claimed, /^claim=11:12$/m);
  assert.equal(
    lock(standalone, 'acquire', 'implement:42', 'second').status,
    10
  );
  assert.equal(lock(standalone, 'acquire', 'implement:43', 'second').status, 0);
  assert.equal(lock(shared, 'judge', 'implement:43').status, 10);
  assert.equal(lock(standalone, 'release', 'implement:43', 'second').status, 0);

  const runner = join(core, 'verify-run.sh');
  const original = readFileSync(runner, 'utf8');
  writeFileSync(
    runner,
    original.replace(
      'skill-capability: verify-run 1',
      'skill-capability: verify-run 2'
    )
  );
  const refused = lock(shared, 'acquire', 'tree', 'original');
  assert.equal(refused.status, 1);
  assert.match(refused.stderr, /verify-run.*interface 1.*observed 2/);
  assert.equal(lock(standalone, 'judge', 'tree').stdout.trim(), 'free');
  assert.equal(lock(shared, 'release', 'implement:42', 'second').status, 12);
  assert.equal(readFileSync(owner, 'utf8'), claimed);
  assert.equal(lock(shared, 'heartbeat', 'implement:42', 'original').status, 0);
  const resolver = join(core, 'resolve-config.sh');
  writeFileSync(resolver, readFileSync(resolver, 'utf8') + '\n# changed\n');
  assert.equal(lock(shared, 'release', 'implement:42', 'original').status, 1);

  rmSync(core, { recursive: true });
  assert.match(lock(standalone, 'judge', 'implement:42').stdout, /claim=11:12/);
  assert.equal(
    lock(standalone, 'release', 'implement:42', 'original').status,
    0
  );
  assert.equal(lock(standalone, 'judge', 'implement:42').stdout.trim(), 'free');
});
