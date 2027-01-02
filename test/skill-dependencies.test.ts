import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { bindRuntime, copyStandalone, ROOT } from './helpers.ts';

function installation(t: TestContext) {
  const install = mkdtempSync(join(tmpdir(), 'skill-dependencies-'));
  t.after(() => rmSync(install, { recursive: true, force: true }));
  return install;
}

function copy(install: string, category: string, name: string) {
  const path = join(install, name);
  copyStandalone(`${category}/${name}`, path);
  return path;
}

function linkEntries(install: string, name: string, source: string) {
  const path = join(install, name);
  mkdirSync(path);
  for (const entry of readdirSync(source)) {
    if (entry !== 'evals') symlinkSync(join(source, entry), join(path, entry));
  }
  return path;
}

test('captain checks its own guard protocol before binding a queue', (t) => {
  const install = installation(t);
  const captain = copy(install, 'work', 'captain');
  for (const name of [
    'implement-issue',
    'supervise-repo',
    'implement-issue-queue'
  ]) {
    copy(install, 'work', name);
  }
  const check = () => preflight(captain, '--optional', 'implement-issue-queue');
  const current = check();
  assert.equal(current.status, 0, current.stderr);
  const path = join(captain, 'REFERENCE.md');
  writeFileSync(path, readFileSync(path, 'utf8').replace('task-v4', 'task-v3'));
  const stale = check();
  assert.equal(stale.status, 1);
  assert.match(stale.stderr, /incompatible worker guard/);
});

test('design-brand needs a matching local recipe even without implement-issue', (t) => {
  const skill = copy(installation(t), 'docs', 'design-brand');
  assert.equal(existsSync(join(skill, '../implement-issue')), false);
  const optional = ['--optional', 'implement-issue'];
  assert.match(preflight(skill, ...optional).stderr, /provider is missing/);
  const good = preflight(skill);
  assert.equal(good.status, 0, good.stderr);
  for (const local of ['REFERENCE.md']) {
    const path = join(skill, local);
    const actual = readFileSync(path, 'utf8');
    for (const previous of [
      actual.replace(/^.*worker-preflight: task-v[0-9]+.*\n/m, ''),
      actual.replace('task-v4', 'task-v3')
    ]) {
      assert.notEqual(actual, previous);
      writeFileSync(path, previous);
      const refused = preflight(skill);
      assert.equal(refused.status, 1, local);
      assert.equal(refused.stdout, '');
      assert.match(refused.stderr, /incompatible worker guard/);
    }
    writeFileSync(path, actual);
  }
  assert.equal(preflight(skill).stdout, good.stdout);
});

function preflight(skill: string, ...args: string[]) {
  return spawnSync(
    'sh',
    [join(skill, 'templates/check-dependencies.sh'), skill, ...args],
    {
      cwd: skill,
      encoding: 'utf8'
    }
  );
}

const forgemap =
  '---\nname: forgemap\ndescription: Find repositories.\n---\nList repositories.\n';

for (const variant of ['standalone', 'shared'] as const) {
  test(`workspace rejects legacy visit helpers on initial binding (${variant})`, (t) => {
    const install = installation(t);
    const local = join(install, 'forgemap');
    mkdirSync(local);
    writeFileSync(join(local, 'SKILL.md'), forgemap);
    const workspace = copy(install, 'work', 'supervise-workspace');
    const shared = variant === 'shared';
    const core = join(install, 'tituskirch-skills-core');
    if (shared)
      cpSync(join(ROOT, 'cores/tituskirch-skills-core'), core, {
        recursive: true
      });
    function slot(category: string, name: string) {
      if (!shared) return copy(install, category, name);
      const dst = join(install, name);
      cpSync(join(ROOT, 'skills', category, name), dst, { recursive: true });
      return dst;
    }
    const supervisor = slot('work', 'supervise-repo'),
      setup = slot('meta', 'update-tituskirch-skills'),
      worker = slot('work', 'implement-issue');
    const manifest = join(supervisor, 'dependencies.tsv');
    const old = readFileSync(manifest, 'utf8');
    // An older lock understands the old verbs, and the previous guard creates
    // its rules directory on status. Both would pass a core-only version check.
    for (const [file, entry, optional] of [
      [manifest, workspace, ''],
      [
        join(shared ? core : join(supervisor, 'templates'), 'worklock.sh'),
        workspace,
        ''
      ],
      [
        join(shared ? core : join(supervisor, 'templates'), 'worklock.sh'),
        supervisor,
        ''
      ],
      [join(supervisor, 'templates/visit.py'), workspace, ''],
      [join(supervisor, 'templates/check-dependencies.sh'), workspace, ''],
      [join(workspace, 'templates/workspace.py'), workspace, ''],
      [
        join(shared ? core : join(supervisor, 'templates'), 'work-loop.sh'),
        workspace,
        ''
      ],
      [
        join(setup, 'templates/project-store.py'),
        supervisor,
        'update-tituskirch-skills'
      ],
      [join(worker, 'templates/worker-guard.py'), supervisor, 'implement-issue']
    ] as const) {
      const args = optional ? ['--optional', optional] : [];
      const live = preflight(entry, ...args);
      assert.equal(live.status, 0, live.stderr);
      const text = readFileSync(file, 'utf8');
      writeFileSync(
        file,
        file === manifest
          ? old.replace('file\ttemplates/visit.py\n', '')
          : text.replace(/# workspace-visit: (\d+)/, (_, n) =>
              n === '2' ? '# workspace-visit: 1' : '# legacy'
            )
      );
      const held = preflight(entry, ...args);
      assert.equal(held.status, 1, file);
      assert.equal(held.stdout, '');
      assert.match(held.stderr, /workspace visit/);
      writeFileSync(file, text);
    }
  });
}

test('a bundled checker cannot validate a shared helper from a partially upgraded manifest', (t) => {
  const skill = copy(installation(t), 'repo', 'verify-behavior');
  assert.equal(preflight(skill).status, 0);
  // A resolver-only shared installation resolves a provider directory.
  // A stale bundled checker must never take a same-named local file instead.
  const path = join(skill, 'dependencies.tsv');
  const resolver = join(skill, 'templates/resolve-config.sh');
  cpSync(resolver, join(skill, 'provider'));
  rmSync(resolver);
  rmSync(join(skill, 'templates/verify-run.sh'));
  writeFileSync(
    path,
    'skill\tverify-behavior\ncore\tresolve-config\t4\tshared\tprovider\n'
  );
  const stale = preflight(skill);
  assert.equal(stale.status, 1);
  assert.equal(stale.stdout, '');
});

test('workspace requires an invocable external skill even when optional consumers can fall back', (t) => {
  const install = installation(t);
  const workspace = copy(install, 'work', 'supervise-workspace');
  const supervisor = copy(install, 'work', 'supervise-repo');
  const optional = copy(install, 'meta', 'report-skill-friction');
  const missing = preflight(workspace);
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(missing.stderr, /supervise-workspace -> forgemap.*missing/);
  assert.equal(preflight(optional).status, 0);
  assert.equal(preflight(optional, '--optional', 'forgemap').status, 1);

  const local = join(install, 'forgemap');
  mkdirSync(local);
  const file = join(local, 'SKILL.md');
  for (const invalid of [
    '---\nname: another\n---\n',
    '---\nname: "forgemap\n---\n',
    '---\nname: forgemap\n',
    '---\nname: forgemap\n---\n',
    '---\nname: forgemap\ndescription: ""\n---\n',
    '---\nname: forgemap\ndescription: null\n---\n',
    '---\nname: forgemap\ndescription: ~ # absent\n---\n',
    '---\nname: forgemap\ndescription: "Find repositories.\n---\n',
    "---\nname: forgemap\ndescription: 'Find repositories.\n---\n",
    '---\nname: forgemap\nname: forgemap\n---\n',
    '---\nname: forgemap\ndescription: Find repositories.\ndisable-model-invocation: true\n---\n',
    '---\nname: forgemap\ndescription: Find repositories.\ndisable-model-invocation: true # was: false\n---\n',
    '---\nname: forgemap\ndescription: Find repositories.\nmetadata:\n  opencode/autoinvoke: false\n---\n'
  ]) {
    writeFileSync(file, invalid);
    const refused = preflight(workspace);
    assert.equal(refused.status, 1, invalid);
    assert.equal(refused.stdout, '');
    assert.match(refused.stderr, /supervise-workspace -> forgemap/);
  }

  writeFileSync(file, forgemap);
  assert.equal(preflight(optional, '--optional', 'forgemap').status, 0);
  mkdirSync(join(local, 'agents'));
  const policy = join(local, 'agents/openai.yaml');
  writeFileSync(policy, 'policy:\n  allow_implicit_invocation: false\n');
  assert.match(preflight(workspace).stderr, /disables model invocation/);
  writeFileSync(
    policy,
    '# client policy\n---\npolicy:\n  allow_implicit_invocation: false\n'
  );
  assert.match(preflight(workspace).stderr, /disables model invocation/);
  writeFileSync(policy, 'policy:\n  allow_implicit_invocation: true\n');
  const ready = preflight(workspace);
  assert.equal(ready.status, 0, ready.stderr);
  assert.ok(
    ready.stdout.includes(`external\tforgemap\t${realpathSync(file)}\t`)
  );
  assert.equal(existsSync(join(local, 'dependencies.tsv')), false);
  const recheck = ['--recheck', ready.stdout.trimEnd()];
  writeFileSync(file, forgemap + 'Revised.\n');
  assert.match(
    preflight(workspace, ...recheck).stderr,
    /validated provider changed/
  );
  writeFileSync(file, forgemap);
  rmSync(policy);
  assert.match(
    preflight(workspace, ...recheck).stderr,
    /validated provider changed/
  );

  // The installer can inspect many manifests. An edited row must never let a
  // sibling make some other external provider mandatory, or silence this one.
  for (const skill of [workspace, supervisor]) {
    const path = join(skill, 'dependencies.tsv');
    const original = readFileSync(path, 'utf8');
    const row = 'required-external\tforgemap\n';
    writeFileSync(
      path,
      skill === workspace ? original.replace(row, '') : original + row
    );
    assert.match(
      preflight(workspace).stderr,
      /declaration is missing or malformed/
    );
    writeFileSync(path, original);
  }
});

for (const variant of ['standalone', 'shared'] as const) {
  test(`a checker without sibling calls agrees with setup and refuses unhandled dependencies (${variant})`, (t) => {
    const install = installation(t);
    const skill = join(install, 'verify-behavior');
    if (variant === 'standalone') copy(install, 'repo', 'verify-behavior');
    else {
      cpSync(join(ROOT, 'skills/repo/verify-behavior'), skill, {
        recursive: true
      });
      cpSync(
        join(ROOT, 'cores/tituskirch-skills-core'),
        join(install, 'tituskirch-skills-core'),
        { recursive: true }
      );
    }
    const setup = join(
      ROOT,
      'skills/meta/update-tituskirch-skills/templates/check-dependencies.sh'
    );
    const inspect = spawnSync('sh', [setup, skill], { encoding: 'utf8' });
    assert.equal(inspect.status, 0, inspect.stderr);
    const ready = preflight(skill, '--recheck', inspect.stdout.trimEnd());
    assert.equal(ready.status, 0, ready.stderr);
    assert.equal(ready.stdout, inspect.stdout);

    // A partial upgrade can pair a checker for a leaf with a new manifest.
    // Failing to parse call rows must not silently drop newly required work.
    const path = join(skill, 'dependencies.tsv');
    const original = readFileSync(path, 'utf8');
    for (const row of ['required\tworker', 'optional\tx\tx\texternal']) {
      writeFileSync(path, original + row + '\n');
      const refused = preflight(skill);
      assert.equal(refused.status, 1, row);
      assert.equal(refused.stdout, '');
      assert.match(refused.stderr, /declaration is missing or malformed/);
    }
  });

  test(`workspace binds physical skill entries and rejects equivalent replacements (${variant})`, (t) => {
    const source = installation(t);
    const registry = installation(t);
    const user = installation(t);
    const local = join(source, 'forgemap');
    mkdirSync(local);
    writeFileSync(join(local, 'SKILL.md'), forgemap);
    const supervisor = join(source, 'supervise-repo');
    if (variant === 'standalone') copy(source, 'work', 'supervise-repo');
    else {
      cpSync(join(ROOT, 'skills/work/supervise-repo'), supervisor, {
        recursive: true
      });
      cpSync(
        join(ROOT, 'cores/tituskirch-skills-core'),
        join(user, 'tituskirch-skills-core'),
        { recursive: true }
      );
    }
    const workspace = copy(registry, 'work', 'supervise-workspace');
    for (const path of [local, supervisor]) {
      linkEntries(registry, basename(path), path);
      symlinkSync(path, join(user, basename(path)), 'dir');
    }
    const scopes = ['--scope', user];
    const ready = preflight(workspace, ...scopes);
    assert.equal(ready.status, 0, ready.stderr);
    for (const path of [local, supervisor]) {
      const file = realpathSync(join(path, 'SKILL.md'));
      assert.equal(
        ready.stdout.split('\n').filter((row) => row.split('\t')[2] === file)
          .length,
        1
      );
    }
    const recheck = [...scopes, '--recheck', ready.stdout.trimEnd()];
    assert.equal(preflight(workspace, ...recheck).status, 0);
    for (const root of [workspace, supervisor]) {
      const path = join(root, 'REFERENCE.md');
      const body = readFileSync(path, 'utf8');
      writeFileSync(path, body.replace('task-v4', 'task-v3'));
      assert.match(
        preflight(workspace, ...scopes).stderr,
        /incompatible worker guard/
      );
      writeFileSync(path, body);
    }

    // Same bytes under a new target evade a content-only recheck.
    const competing = join(user, 'forgemap');
    rmSync(competing);
    cpSync(local, competing, { recursive: true });
    assert.match(preflight(workspace, ...scopes).stderr, /forgemap.*ambiguous/);
    const link = join(registry, 'forgemap/SKILL.md');
    rmSync(link);
    symlinkSync(join(competing, 'SKILL.md'), link);
    assert.equal(preflight(workspace, ...scopes).status, 0);
    const changed = preflight(workspace, ...recheck);
    assert.equal(changed.status, 1);
    assert.equal(changed.stdout, '');
    assert.match(changed.stderr, /validated provider changed/);
  });

  for (const [category, caller, requiredWorker] of [
    ['work', 'implement-issue-queue', 'implement-issue'],
    ['work', 'review-issue-queue', 'implement-issue'],
    ['work', 'recover-ci-queue', 'implement-issue'],
    ['work', 'review-issue', 'implement-issue'],
    ['work', 'refine-issue'],
    ['work', 'supervise-repo'],
    ['docs', 'design-brand'],
    ['repo', 'maintain-repo']
  ] as const) {
    test(`${caller} requires task preflight at first binding (${variant})`, (t) => {
      const install = installation(t);
      function add(group: string, name: string) {
        if (variant === 'standalone') return copy(install, group, name);
        const path = join(install, name);
        cpSync(join(ROOT, 'skills', group, name), path, { recursive: true });
        return path;
      }
      if (variant === 'shared') {
        const core = 'tituskirch-skills-core';
        cpSync(join(ROOT, 'cores', core), join(install, core), {
          recursive: true
        });
      }
      if (caller === 'review-issue-queue') add('work', 'review-issue');
      if (caller === 'recover-ci-queue') {
        add('work', 'review-issue');
        add('work', 'recover-ci');
      }
      const consumer = add(category, caller);
      const worker = requiredWorker ?? 'implement-issue';
      const provider = add('work', worker);
      const args = requiredWorker ? [] : ['--optional', worker];
      const guard = join(provider, 'templates/worker-guard.py');
      const current = readFileSync(guard, 'utf8');

      // An intact old pair has no missing files or previous checksums to trip.
      const legacy = current.replace(/^# worker-preflight: task-v4\n/m, '');
      writeFileSync(guard, legacy);
      const old = preflight(consumer, ...args);
      assert.equal(old.status, 1, old.stderr);
      assert.match(old.stderr, /incompatible worker guard/);
      assert.equal(old.stdout, '');

      writeFileSync(guard, current);
      const ready = preflight(consumer, ...args);
      assert.equal(ready.status, 0, ready.stderr);
      for (const file of [join(provider, 'COORDINATION.md'), guard]) {
        assert.ok(ready.stdout.includes(`\t${realpathSync(file)}\t`));
      }
      if (caller === 'recover-ci-queue') {
        for (const path of [
          join(consumer, 'SKILL.md'),
          join(install, 'recover-ci/REFERENCE.md')
        ]) {
          const original = readFileSync(path, 'utf8');
          writeFileSync(path, original.replace('task-v4', 'task-v3'));
          assert.match(preflight(consumer).stderr, /incompatible worker guard/);
          writeFileSync(path, original);
        }
      }
      if (caller === 'review-issue') {
        const guide = join(consumer, 'COORDINATION.md');
        const live = readFileSync(guide, 'utf8');
        assert.ok(ready.stdout.includes('\t' + realpathSync(guide) + '\t'));
        writeFileSync(
          guide,
          live.replace(/^<!-- worker-preflight: task-v4 -->\n/m, '')
        );
        const stale = preflight(consumer);
        assert.equal(stale.status, 1);
        assert.match(stale.stderr, /incompatible worker guard/);
        writeFileSync(guide, live);
        // The release before the split kept the marked recipe in REFERENCE.md.
        const reference = join(consumer, 'REFERENCE.md');
        const body = readFileSync(reference, 'utf8');
        writeFileSync(reference, '<!-- worker-preflight: task-v4 -->\n' + body);
        const unsplit = preflight(consumer);
        assert.equal(unsplit.status, 1);
        assert.match(unsplit.stderr, /incompatible worker guard/);
        writeFileSync(reference, body);
      }
      const recheck = [...args, '--recheck', ready.stdout.trimEnd()];
      assert.equal(preflight(consumer, ...recheck).status, 0);

      // Even a compatible replacement must invalidate the saved binding.
      writeFileSync(guard, current + '\n# replacement\n');
      const changed = preflight(consumer, ...recheck);
      assert.equal(changed.status, 1, changed.stderr);
      assert.match(changed.stderr, /validated provider changed/);
      assert.equal(changed.stdout, '');
    });
  }

  test(`bounded refinement reserves single and paired workers with only required providers (${variant})`, (t) => {
    const install = installation(t);
    for (const name of ['refine-issue-queue', 'refine-issue']) {
      if (variant === 'standalone') copy(install, 'work', name);
      else
        cpSync(join(ROOT, 'skills/work', name), join(install, name), {
          recursive: true
        });
    }
    const queue = join(install, 'refine-issue-queue');
    let runtime = {};
    if (variant === 'shared') {
      cpSync(
        join(ROOT, 'cores/tituskirch-skills-core'),
        join(install, 'tituskirch-skills-core'),
        { recursive: true }
      );
      runtime = bindRuntime(queue, [install]);
    } else {
      const result = preflight(queue);
      assert.equal(result.status, 0, result.stderr);
    }
    assert.equal(existsSync(join(install, 'implement-issue')), false);
    const clone = join(install, 'clone');
    assert.equal(spawnSync('git', ['init', '-q', clone]).status, 0);
    const task = (...args: string[]) => {
      const result = spawnSync(
        'sh',
        [join(queue, 'templates/work-loop.sh'), 'task', ...args],
        {
          cwd: clone,
          encoding: 'utf8',
          env: {
            ...process.env,
            ...runtime,
            XDG_STATE_HOME: join(install, 'state')
          }
        }
      );
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    const now = Math.floor(Date.now() / 1000);
    const reserve = (workers: string[]) =>
      JSON.stringify({
        workers,
        reconciled: true,
        deadline: now + 300,
        needs: { cpu: 2, memory: 2, disk: 2, provider: 2 },
        telemetry: Object.fromEntries(
          ['cpu', 'memory', 'disk', 'provider'].map((name) => [
            name,
            { available: 2, observedAt: now, expiresAt: now + 300 }
          ])
        )
      });
    for (const workers of [['one'], ['two', 'three']]) {
      const id = workers.join('-');
      task('begin', id);
      task('drain', id, 'refine', 'd', '["local:1","local:2"]');
      const admit = (item: string, members: string[]) =>
        task(
          'admit',
          id,
          item,
          'refine',
          'local:' + item,
          'rev',
          'd',
          '[]',
          reserve(members)
        );
      assert.equal(admit('1', workers).state, 'admitted');
      const settled = workers.map((worker, i) => ({
        id: worker,
        state: i ? 'noStart' : 'ended',
        proof: i ? 'not invoked' : 'observed exit'
      }));
      task('finish', id, '1', 'error', 'issue-local', JSON.stringify(settled));
      task('continue', id);
      assert.equal(task('drain', id, 'refine', 'd').drain.stopped, null);
      assert.equal(admit('2', [id + '-next']).state, 'admitted');
      task(
        'finish',
        id,
        '2',
        'complete',
        JSON.stringify([
          { id: id + '-next', state: 'ended', proof: 'observed exit' }
        ])
      );
    }
  });
}

test('a copied queue stops before changing the installation when its worker is missing', (t) => {
  const install = installation(t);
  const queue = copy(install, 'work', 'implement-issue-queue');
  const before = readdirSync(install, { recursive: true }).sort();
  const result = preflight(queue);
  assert.equal(result.status, 1, result.stderr);
  assert.match(
    result.stderr,
    /implement-issue-queue -> implement-issue.*missing/
  );
  assert.deepEqual(readdirSync(install, { recursive: true }).sort(), before);
});

test('a copied queue refuses a worker with current helpers but an older checker', (t) => {
  const install = installation(t);
  const queue = copy(install, 'work', 'implement-issue-queue');
  const worker = copy(install, 'work', 'implement-issue');
  const ready = preflight(queue);
  assert.equal(ready.status, 0, ready.stderr);
  const checker = join(worker, 'templates/check-dependencies.sh');
  writeFileSync(
    checker,
    readFileSync(checker, 'utf8').replace('--core-only=4', '--core-only=3')
  );
  // A fresh bind has no saved checksums to detect the incomplete upgrade.
  for (const result of [
    preflight(queue),
    preflight(queue, '--recheck', ready.stdout.trimEnd())
  ]) {
    assert.equal(result.status, 1, result.stderr);
    assert.equal(result.stdout, '');
    assert.match(
      result.stderr,
      /implement-issue-queue -> implement-issue: incompatible dependency checker/
    );
    assert.ok(!result.stderr.includes(install));
  }
});

test('the bundled config capability checks its version before trying to read config', (t) => {
  const install = installation(t);
  const consumer = copy(install, 'repo', 'atomic-commit');
  const resolver = join(consumer, 'templates/resolve-config.sh');
  const document = readFileSync(resolver, 'utf8');
  assert.equal(preflight(consumer).status, 0);
  assert.match(document, /^# skill-capability: resolve-config 4$/m);
  writeFileSync(
    resolver,
    document.replace(
      '# skill-capability: resolve-config 4',
      '# skill-capability: resolve-config 1 2 3 14'
    )
  );
  const result = spawnSync('sh', [resolver], {
    cwd: install,
    encoding: 'utf8'
  });
  assert.notEqual(result.status, 0);
  assert.match(
    result.stderr,
    /atomic-commit -> resolve-config.*interface 4.*observed 1 2 3 14/
  );
});

test('config preflight accepts linked entries and detects a missing one', (t) => {
  const source = copy(installation(t), 'repo', 'atomic-commit');
  const consumer = linkEntries(installation(t), 'atomic-commit', source);
  const ready = preflight(consumer);
  assert.equal(ready.status, 0, ready.stderr);

  rmSync(join(source, 'REFERENCE.md'));
  const missing = preflight(consumer);
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(
    missing.stderr,
    /incomplete installation, REFERENCE\.md is missing/
  );
});

test('standalone integration consumers stop before reading config through a v1-only resolver', (t) => {
  const install = installation(t);
  const config = join(install, '.tituskirch-skills.json');
  writeFileSync(
    config,
    '{"grillWith":false,"work":{"diagnoseWith":false,"resolveConflictsWith":false}}'
  );
  const consumers = [
    ['work', 'decide'],
    ['work', 'implement-issue'],
    ['work', 'issue'],
    ['work', 'refine-issue'],
    ['meta', 'update-tituskirch-skills']
  ] as const;
  for (const [category, name] of consumers) {
    const skill = copy(install, category, name);
    const resolver = join(skill, 'templates/resolve-config.sh');
    writeFileSync(
      resolver,
      `#!/bin/sh
# skill-capability: resolve-config 1
dir=$(dirname "$0")
sh "$dir/check-dependencies.sh" "$dir/.." --core-only || exit 15
if [ "$1" = --get ]; then
  printf '%s\\n' "$4"
else
  cat .tituskirch-skills.json
fi
`
    );
    const entry =
      name === 'implement-issue'
        ? [
            join(skill, 'templates/work-loop.sh'),
            'skill',
            'resolving-merge-conflicts'
          ]
        : [resolver];
    const result = spawnSync('sh', entry, {
      cwd: install,
      encoding: 'utf8'
    });
    assert.equal(
      result.status,
      15,
      `${name}: ${result.stdout}${result.stderr}`
    );
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /resolve-config.*interface 4.*observed 1/);
  }
});

test('setup preflight reports a missing conversion validator', (t) => {
  const setup = copy(installation(t), 'meta', 'update-tituskirch-skills');
  const ready = preflight(setup);
  assert.equal(ready.status, 0, ready.stderr);
  rmSync(join(setup, 'templates/config-schema.jq'));
  const missing = preflight(setup);
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(
    missing.stderr,
    /incomplete installation, templates\/config-schema\.jq is missing/
  );
});

test('diagnosis preflight checks only the fixed provider and reports manual-only skills', (t) => {
  const install = installation(t);
  const consumer = copy(install, 'work', 'implement-issue');
  const optional = ['--optional', 'work.diagnosingBugs'];
  const missing = preflight(consumer, ...optional);
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(
    missing.stderr,
    /implement-issue -> work.diagnosingBugs.*missing/
  );
  const substitute = preflight(
    consumer,
    ...optional,
    '--candidate',
    'another-skill'
  );
  assert.equal(substitute.status, 1, substitute.stderr);
  assert.match(substitute.stderr, /fixed provider/);
  const diagnosis = join(install, 'diagnosing-bugs');
  mkdirSync(diagnosis);
  writeFileSync(
    join(diagnosis, 'SKILL.md'),
    '---\nname: diagnosing-bugs\n---\n'
  );
  const available = preflight(consumer, ...optional);
  assert.equal(available.status, 0, available.stderr);
  assert.match(available.stdout, /skill\tdiagnosing-bugs\t/);
  writeFileSync(
    join(diagnosis, 'SKILL.md'),
    '---\nname: diagnosing-bugs\ndisable-model-invocation: true\n---\n'
  );
  const manual = preflight(consumer, ...optional);
  assert.equal(manual.status, 1, manual.stderr);
  assert.match(manual.stderr, /skill disables model invocation/);
});

test('an optional call extends required bindings and rechecks its own provider', (t) => {
  const install = installation(t);
  const consumer = copy(install, 'work', 'implement-issue');
  const helper = copy(install, 'repo', 'atomic-commit');
  const required = preflight(consumer);
  assert.equal(required.status, 0, required.stderr);
  const optional = ['--optional', 'atomic-commit'];
  const extended = preflight(
    consumer,
    ...optional,
    '--recheck',
    required.stdout.trimEnd()
  );
  assert.equal(extended.status, 0, extended.stderr);
  assert.match(extended.stdout, /skill\tatomic-commit\t/);
  const again = [...optional, '--recheck', extended.stdout.trimEnd()];
  assert.equal(preflight(consumer, ...again).status, 0);

  const reference = join(helper, 'REFERENCE.md');
  writeFileSync(reference, readFileSync(reference, 'utf8') + '\nChanged.\n');
  const changed = preflight(consumer, ...again);
  assert.equal(changed.status, 1, changed.stderr);
  assert.match(changed.stderr, /validated provider changed/);
});

test('refinement validates the split preview provider and can fall back without it', (t) => {
  const install = installation(t);
  const refine = copy(install, 'work', 'refine-issue');
  const optional = ['--optional', 'issue'];
  const required = preflight(refine);
  assert.equal(required.status, 0, required.stderr);
  const extend = [...optional, '--recheck', required.stdout.trimEnd()];
  const missing = preflight(refine, ...extend);
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(missing.stderr, /refine-issue -> issue.*missing/);
  assert.match(
    readFileSync(join(refine, 'SKILL.md'), 'utf8'),
    /--optional issue[^\n]*recheck the binding before use[^\n]*If validation or recheck fails, report the proposed boundaries and defer filing/
  );

  const issue = copy(install, 'work', 'issue');
  const bound = preflight(refine, ...extend);
  assert.equal(bound.status, 0, bound.stderr);
  const provider = realpathSync(join(issue, 'SKILL.md'));
  assert.ok(bound.stdout.includes(`skill\tissue\t${provider}\t`));
  const recheck = [...optional, '--recheck', bound.stdout.trimEnd()];
  assert.equal(preflight(refine, ...recheck).status, 0);
  rmSync(join(issue, 'REFERENCE.md'));
  const incomplete = preflight(refine, ...recheck);
  assert.equal(incomplete.status, 1, incomplete.stderr);
  assert.match(
    incomplete.stderr,
    /refine-issue -> issue.*incomplete installation/
  );
});

test('one linked provider can appear in two scopes; a competing copy cannot replace it', (t) => {
  const project = installation(t);
  const user = installation(t);
  const source = installation(t);
  const queue = copy(project, 'work', 'review-issue-queue');
  const reviewer = copy(source, 'work', 'review-issue');
  symlinkSync(reviewer, join(project, 'review-issue'), 'dir');
  symlinkSync(reviewer, join(user, 'review-issue'), 'dir');
  const worker = copy(user, 'work', 'implement-issue');

  const scoped = ['--scope', user];
  const ready = preflight(queue, ...scoped);
  assert.equal(ready.status, 0, ready.stderr);
  assert.match(ready.stdout, /skill\timplement-issue\t/);
  const scopedAgain = [...scoped, '--recheck', ready.stdout.trimEnd()];
  assert.equal(preflight(queue, ...scopedAgain).status, 0);

  rmSync(join(user, 'review-issue'));
  copy(user, 'work', 'review-issue');
  const competing = preflight(queue, ...scoped);
  assert.equal(competing.status, 1, competing.stderr);
  assert.match(
    competing.stderr,
    /review-issue-queue -> review-issue.*ambiguous/
  );

  rmSync(join(user, 'review-issue'), { recursive: true });
  const reference = join(worker, 'REFERENCE.md');
  writeFileSync(reference, readFileSync(reference, 'utf8') + '\nChanged.\n');
  const changed = preflight(queue, ...scopedAgain);
  assert.equal(changed.status, 1, changed.stderr);
  assert.match(changed.stderr, /validated provider changed/);
  rmSync(reference);
  const incomplete = preflight(queue, ...scoped);
  assert.equal(incomplete.status, 1, incomplete.stderr);
  assert.match(incomplete.stderr, /implement-issue.*incomplete.*REFERENCE.md/);
});

test('two entry-linked roots bind to the same worker regardless of scope order', (t) => {
  const queue = copy(installation(t), 'work', 'implement-issue-queue');
  const source = copy(installation(t), 'work', 'implement-issue');
  const project = installation(t);
  const user = installation(t);
  linkEntries(project, 'implement-issue', source);
  const worker = linkEntries(user, 'implement-issue', source);
  const ready = preflight(queue, '--scope', project, '--scope', user);
  assert.equal(ready.status, 0, ready.stderr);
  const reversed = preflight(
    queue,
    '--scope',
    user,
    '--scope',
    project,
    '--recheck',
    ready.stdout.trimEnd()
  );
  assert.equal(reversed.status, 0, reversed.stderr);
  assert.equal(reversed.stdout, ready.stdout);

  const reference = join(worker, 'REFERENCE.md');
  rmSync(reference);
  cpSync(join(source, 'REFERENCE.md'), reference);
  const competing = preflight(queue, '--scope', project, '--scope', user);
  assert.equal(competing.status, 1, competing.stderr);
  assert.match(
    competing.stderr,
    /implement-issue-queue -> implement-issue.*ambiguous/
  );
});

test('required cycles carry their full chain and unrelated declarations are ignored', (t) => {
  const install = installation(t);
  const queue = copy(install, 'work', 'implement-issue-queue');
  const worker = copy(install, 'work', 'implement-issue');
  mkdirSync(join(install, 'unrelated'));
  writeFileSync(join(install, 'unrelated/dependencies.tsv'), 'invalid\n');
  assert.equal(preflight(queue).status, 0);
  const manifest = join(worker, 'dependencies.tsv');
  const saved = readFileSync(manifest, 'utf8');
  for (const [endsAt, chain] of [
    [
      'implement-issue',
      'implement-issue-queue -> implement-issue -> implement-issue'
    ],
    [
      'implement-issue-queue',
      'implement-issue-queue -> implement-issue -> implement-issue-queue'
    ]
  ] as const) {
    writeFileSync(manifest, saved + `required\t${endsAt}\n`);
    const cycle = preflight(queue);
    assert.equal(cycle.status, 1, cycle.stderr);
    assert.ok(cycle.stderr.includes(chain), cycle.stderr);
    assert.match(cycle.stderr, /required cycle/);
  }
});

test('an optional provider with a required cycle takes the fallback; mutual optional calls are usable', (t) => {
  const install = installation(t);
  const consumer = copy(install, 'work', 'implement-issue');
  const helper = join(install, 'diagnosing-bugs');
  mkdirSync(helper);
  writeFileSync(join(helper, 'SKILL.md'), '---\nname: diagnosing-bugs\n---\n');
  const manifest = join(helper, 'dependencies.tsv');
  writeFileSync(
    manifest,
    'skill\tdiagnosing-bugs\noptional\timplement-issue\timplement-issue\tsibling\n'
  );
  const optional = ['--optional', 'work.diagnosingBugs'];
  assert.equal(preflight(consumer, ...optional).status, 0);
  writeFileSync(
    manifest,
    'skill\tdiagnosing-bugs\nrequired\tdiagnosing-bugs\n'
  );
  const result = preflight(consumer, ...optional);
  assert.equal(result.status, 1, result.stderr);
  assert.match(result.stderr, /work.diagnosingBugs -> diagnosing-bugs.*cycle/);
});

test('a shared capability binding checks exact versions and incomplete upgrades', (t) => {
  const install = installation(t);
  const consumer = copy(install, 'work', 'issue');
  const declaration = join(consumer, 'dependencies.tsv');
  writeFileSync(
    declaration,
    readFileSync(declaration, 'utf8').replace(
      'standalone\ttemplates/resolve-config.sh',
      'shared\ttituskirch-skills-core'
    )
  );
  rmSync(join(consumer, 'templates/resolve-config.sh'));
  const provider = join(install, 'tituskirch-skills-core');
  mkdirSync(provider);
  writeFileSync(
    join(provider, 'capabilities.tsv'),
    'resolve-config\tresolve.sh\n'
  );
  const missing = preflight(consumer);
  assert.equal(missing.status, 1, missing.stderr);
  assert.match(
    missing.stderr,
    /issue -> resolve-config.*interface 4.*entry is missing/
  );

  const entry = join(provider, 'resolve.sh');
  for (const [versions, status] of [
    ['4', 0],
    ['4 10', 0],
    ['3', 1],
    ['1 2', 1],
    ['1 14', 1],
    ['4 malformed', 1]
  ] as const) {
    writeFileSync(
      entry,
      `#!/bin/sh\n# skill-capability: resolve-config ${versions}\nexit 99\n`
    );
    const result = preflight(consumer);
    assert.equal(result.status, status, result.stderr);
  }
});

test('conflicting shared bindings identify both chains and the capability', (t) => {
  const install = installation(t);
  const queue = copy(install, 'work', 'implement-issue-queue');
  const worker = copy(install, 'work', 'implement-issue');
  for (const [skill, name, version, required] of [
    [queue, 'core-a', 1, 'required\timplement-issue\n'],
    [worker, 'core-b', 2, '']
  ] as const) {
    // Both resolver-only installs invoke their provider directly.
    for (const helper of [
      'resolve-config',
      'work-loop',
      'worklock',
      'verify-run'
    ]) {
      rmSync(join(skill, `templates/${helper}.sh`), { force: true });
    }
    const manifest = join(skill, 'dependencies.tsv');
    writeFileSync(
      manifest,
      `skill\t${basename(skill)}\ncore\tfixture-reader\t${version}\tshared\t${name}\n${required}`
    );
    const provider = join(install, name);
    mkdirSync(provider);
    writeFileSync(
      join(provider, 'capabilities.tsv'),
      'fixture-reader\tresolve.sh\n'
    );
    writeFileSync(
      join(provider, 'resolve.sh'),
      '#!/bin/sh\n# skill-capability: fixture-reader 1 2\n'
    );
  }
  const result = preflight(queue);
  assert.equal(result.status, 1, result.stderr);
  assert.match(
    result.stderr,
    /implement-issue-queue -> fixture-reader and implement-issue-queue -> implement-issue -> fixture-reader.*interfaces 1 and 2/
  );
});

test('a skill with no dependencies is still an independent installation', (t) => {
  const install = installation(t);
  const skill = copy(install, 'meta', 'validate-skills');
  assert.ok(readdirSync(install).includes('validate-skills'));
  const declaration = readFileSync(join(skill, 'dependencies.tsv'), 'utf8');
  assert.match(declaration, /^skill\tvalidate-skills\n/);
  assert.doesNotMatch(declaration, /^(required|optional|core)\t/m);
  assert.equal(
    existsSync(join(skill, 'templates/check-dependencies.sh')),
    false
  );
});

test('maintenance preflight resolves alert reporting, its worker and README scaffolding as optional calls', (t) => {
  const install = installation(t);
  const consumer = copy(install, 'repo', 'maintain-repo');
  copy(install, 'work', 'implement-issue');
  copy(install, 'docs', 'write-readme');
  copy(install, 'repo', 'triage-security');
  for (const name of ['implement-issue', 'write-readme', 'triage-security']) {
    const result = preflight(consumer, '--optional', name);
    assert.equal(result.status, 0, result.stderr);
    assert.ok(result.stdout.includes(`skill\t${name}\t`));
  }
});
