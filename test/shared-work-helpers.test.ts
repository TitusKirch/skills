import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { test } from 'node:test';
import { ROOT, bindRuntime, copyStandalone, sandbox } from './helpers.ts';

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
    join(ROOT, 'cores/tituskirch-core'),
    join(registry, 'tituskirch-core'),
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
  const core = join(source, 'tituskirch-core');
  const shared = join(registry, name);
  const standalone = join(base, 'return', name);
  cpSync(join(ROOT, 'skills/repo', name), join(source, name), {
    recursive: true
  });
  cpSync(join(ROOT, 'cores/tituskirch-core'), core, { recursive: true });
  mkdirSync(registry);
  symlinkSync(join(source, name), shared);
  symlinkSync(core, join(registry, 'tituskirch-core'));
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
