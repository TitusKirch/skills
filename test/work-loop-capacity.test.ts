import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { ROOT, bindRuntime, checkoutRuntime } from './helpers.ts';

function capacityFixture(t: TestContext) {
  const dir = mkdtempSync(join(tmpdir(), 'capacity-'));
  const config = join(dir, 'config');
  mkdirSync(join(config, 'tituskirch-skills'), { recursive: true });
  writeFileSync(
    join(config, 'tituskirch-skills/config.yaml'),
    'fullGate:\n  slots: 1\n  wait: 12\n'
  );
  const env = {
    ...process.env,
    XDG_CONFIG_HOME: config,
    XDG_RUNTIME_DIR: dir
  };
  const events: string[] = [];
  const children: ReturnType<typeof spawn>[] = [];
  t.after(() => {
    for (const child of children) child.kill();
    rmSync(dir, { recursive: true, force: true });
  });

  function start(
    station: string,
    issue: number,
    verify: string,
    expected = 0,
    branch?: string,
    sharedSkill?: string
  ) {
    const cwd = join(dir, String(issue));
    mkdirSync(cwd);
    execFileSync('git', ['init', '-q', cwd], { env });
    const run = '123-42-abc';
    execFileSync(
      'sh',
      [
        join(ROOT, 'scripts/worklock.sh'),
        'acquire',
        `${station}:${issue}`,
        run
      ],
      { cwd, env }
    );
    if (station === 'implement') {
      execFileSync(
        'sh',
        [join(ROOT, 'scripts/worklock.sh'), 'acquire', 'tree', run],
        { cwd, env }
      );
    }
    const worklock = (...args: string[]) =>
      execFileSync('sh', [join(ROOT, 'scripts/worklock.sh'), ...args], {
        cwd,
        env
      });
    if (branch) worklock('acquire', `push:${branch}`, '123-43-def', '99');
    const child = spawn(
      'sh',
      [
        sharedSkill
          ? join(sharedSkill, 'templates/work-loop.sh')
          : join(ROOT, 'scripts/work-loop.sh'),
        'full-gate',
        station,
        run,
        String(issue),
        ...(branch ? ['--branch', branch] : []),
        '--',
        'sh',
        '-c',
        verify
      ],
      {
        cwd,
        env: sharedSkill ? { ...env, ...bindRuntime(sharedSkill) } : env
      }
    );
    children.push(child);
    let stderr = '';
    const ready = new Promise<void>((resolve, reject) => {
      child.stderr.on('data', (data) => {
        stderr += data;
        if (
          stderr.includes(
            branch ? 'full-gate: waiting on a push' : 'full-gate: waiting'
          )
        )
          resolve();
      });
      child.stdout.on('data', (data) => {
        for (const value of String(data).trim().split('\n')) {
          events.push(value);
          if (value === 'start') resolve();
        }
      });
      child.on('close', (code) => {
        if (code !== expected)
          reject(new Error(`gate exited ${code}: ${stderr}`));
      });
    });
    return {
      child,
      ready,
      done: once(child, 'close'),
      log: () => stderr,
      releasePush: () => worklock('release', `push:${branch}`, '123-43-def'),
      releaseGate: () => worklock('release', `gate:${branch}`, run)
    };
  }

  return { dir, config, events, start };
}

test(
  'full implement and review gates share one FIFO slot across repositories',
  { timeout: 30000 },
  async (t) => {
    const { events, start } = capacityFixture(t);
    const implement = start(
      'implement',
      1,
      'echo start; read -r line; echo implement'
    );
    await implement.ready;
    const cancelled = start('review', 4, 'echo should-not-run', 75);
    await cancelled.ready;
    cancelled.child.kill('SIGTERM');
    assert.equal((await cancelled.done)[0], 75);
    assert.match(cancelled.log(), /deferred: cancelled/);
    const review = start('review', 2, 'echo review');
    await review.ready;
    const next = start('implement', 3, 'echo next');
    await next.ready;
    const shared = start('review', 5, 'echo shared-review', 0, 'main');
    await shared.ready;
    assert.match(shared.log(), /waiting on a push to main/);
    assert.deepEqual(events, ['start']);
    implement.child.stdin.end('release\n');
    for (const job of [implement, review, next]) {
      assert.equal((await job.done)[0], 0);
      assert.match(job.log(), /Verification phase .* checking /);
      assert.match(job.log(), /Full local gate .* exit 0/);
    }
    assert.deepEqual(events, ['start', 'implement', 'review', 'next']);
    const wait = review.log().match(/capacity-wait (\S+) (\S+)/);
    assert.ok(wait?.[1] && wait[2]);
    const waitedMs = Date.parse(wait[2]) - Date.parse(wait[1]);
    assert.ok(waitedMs > 0);
    t.diagnostic(`capacity fixture: second worker waited ${waitedMs} ms`);
    shared.releasePush();
    assert.equal((await shared.done)[0], 0);
    assert.equal(events.at(-1), 'shared-review');
    shared.releaseGate();
  }
);

test(
  'push contention leaves gate capacity free and respects the admission deadline',
  { timeout: 30000 },
  async (t) => {
    const { config, events, start } = capacityFixture(t);
    const shared = start('review', 5, 'echo shared-review', 0, 'main');
    await shared.ready;
    const unrelated = start('implement', 6, 'echo unrelated');
    assert.equal((await unrelated.done)[0], 0);
    assert.equal(events.at(-1), 'unrelated');
    shared.releasePush();
    assert.equal((await shared.done)[0], 0);
    assert.match(shared.log(), /Verification phase .* branch-wait /);
    assert.equal(events.at(-1), 'shared-review');
    shared.releaseGate();

    writeFileSync(
      join(config, 'tituskirch-skills/config.yaml'),
      'fullGate:\n  slots: 1\n  wait: 2\n'
    );
    const timed = start('review', 7, 'echo should-not-run', 75, 'main');
    assert.equal((await timed.done)[0], 75);
    assert.match(timed.log(), /deferred: admission deadline expired/);
    assert.ok(!events.includes('should-not-run'));
    timed.releasePush();
  }
);

test(
  'a missing bound resolver refuses the gate after capacity becomes available',
  { timeout: 30000 },
  async (t) => {
    const { dir, events, start } = capacityFixture(t);
    const skill = join(dir, 'implement-issue');
    const core = join(dir, 'tituskirch-core');
    cpSync(join(ROOT, 'skills/work/implement-issue'), skill, {
      recursive: true
    });
    cpSync(join(ROOT, 'cores/tituskirch-core'), core, { recursive: true });
    const active = start('implement', 8, 'echo start; read -r line');
    await active.ready;
    const broken = start(
      'implement',
      9,
      'echo should-not-run',
      69,
      undefined,
      skill
    );
    await broken.ready;
    rmSync(join(core, 'resolve-config.sh'));
    active.child.stdin.end('release\n');
    assert.equal((await active.done)[0], 0);
    assert.equal((await broken.done)[0], 69);
    assert.match(broken.log(), /resolve-config.*entry is missing/);
    assert.match(broken.log(), /full-gate: unavailable/);
    assert.ok(!events.includes('should-not-run'));
  }
);

test(
  'a restarted coordinator runs independent setup before the sole gate slot frees',
  {
    timeout: 30000
  },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'capacity-restart-'));
    const config = join(dir, 'config', 'tituskirch-skills');
    const a = join(dir, 'a');
    const b = join(dir, 'b');
    const trace = join(dir, 'checks');
    const release = join(dir, 'release');
    const skill = join(ROOT, 'skills/work/implement-issue');
    const env = {
      ...process.env,
      ...checkoutRuntime(skill),
      XDG_CONFIG_HOME: join(dir, 'config'),
      XDG_RUNTIME_DIR: dir
    };
    const loop = join(skill, 'templates/work-loop.sh');
    const worklock = join(skill, 'templates/worklock.sh');
    const call = (cwd: string, command: string, ...args: string[]) =>
      execFileSync(command, args, { cwd, env, encoding: 'utf8' }).trim();
    const lock = (cwd: string, ...args: string[]) =>
      call(cwd, 'sh', worklock, ...args);
    const check = (run: string, ref: string, command: string) => [
      loop,
      'full-gate',
      'implement',
      run,
      ref,
      '--',
      'sh',
      '-ec',
      command,
      'check',
      trace,
      release
    ];
    const observed = () => readFileSync(trace, 'utf8').trim().split('\n');

    t.after(() => rmSync(dir, { recursive: true, force: true }));
    mkdirSync(config, { recursive: true });
    writeFileSync(
      join(config, 'config.yaml'),
      'fullGate:\n  slots: 1\n  wait: 12\n'
    );
    writeFileSync(trace, '');
    call(dir, 'git', 'init', '-q', a);
    writeFileSync(join(a, 'setup'), 'shared read-only setup\n');
    call(a, 'git', 'add', 'setup');
    call(
      a,
      'git',
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'init'
    );
    call(a, 'git', 'worktree', 'add', '-q', '--detach', b);
    const sharedSetup = call(a, 'git', 'show', 'HEAD:setup');
    lock(a, 'acquire', 'tree', 'worker-a', '1');
    lock(a, 'acquire', 'implement:1', 'worker-a', '1');

    const coordinator = spawn(
      'sh',
      [
        '-c',
        'sh "$@" & wait',
        'coordinator',
        ...check(
          'worker-a',
          '1',
          'echo a:start >> "$1"; timeout 20 sh -c \'until [ -e "$1" ]; do sleep 0.1; done\' wait "$2"; echo a:end >> "$1"'
        )
      ],
      { cwd: a, env, stdio: 'ignore' }
    );
    const coordinatorExit = once(coordinator, 'exit');
    const startDeadline = performance.now() + 10000;
    while (!observed().includes('a:start')) {
      assert.ok(performance.now() < startDeadline, 'A did not start its check');
      // oxlint-disable-next-line no-await-in-loop -- wait for the real command's start marker
      await delay(50);
    }
    coordinator.kill('SIGKILL');
    assert.deepEqual(await coordinatorExit, [null, 'SIGKILL']);

    const restartedAt = performance.now();
    const owner = spawnSync('sh', [worklock, 'judge', 'implement:1'], {
      cwd: b,
      env,
      encoding: 'utf8'
    });
    assert.equal(owner.status, 10, owner.stderr);
    assert.match(owner.stdout, /\nrun=worker-a\n/);
    const decision = execFileSync('sh', [loop, 'admit'], {
      cwd: b,
      env,
      encoding: 'utf8',
      input: JSON.stringify({
        cap: 1,
        concurrency: 2,
        scope: ['1', '2'],
        candidates: [{ ref: '1' }, { ref: '2' }],
        attempts: [{ ref: '1', state: 'live', priorDrain: true }]
      })
    });
    assert.equal(JSON.parse(decision).start, '2');
    lock(b, 'acquire', 'tree', 'worker-b', '2');
    lock(b, 'acquire', 'implement:2', 'worker-b', '2');
    assert.equal(call(b, 'git', 'show', 'HEAD:setup'), sharedSetup);
    const setupDone = performance.now();
    const next = spawn('sh', check('worker-b', '2', 'echo b:start >> "$1"'), {
      cwd: b,
      env,
      stdio: ['ignore', 'ignore', 'pipe']
    });
    const nextExit = once(next, 'close');
    t.after(() => {
      next.kill();
    });
    let log = '';
    await new Promise<void>((resolve, reject) => {
      next.stderr.on('data', (data) => {
        log += data;
        if (log.includes('1/1 active')) resolve();
      });
      next.once('close', (code) =>
        reject(new Error(`B exited ${code}: ${log}`))
      );
    });
    assert.deepEqual(observed(), ['a:start']);
    const releasedAt = performance.now();
    writeFileSync(release, '');
    assert.equal((await nextExit)[0], 0, log);
    assert.deepEqual(observed(), ['a:start', 'a:end', 'b:start']);
    t.diagnostic(
      `B completed setup ${Math.round(setupDone - restartedAt)} ms after restart, ` +
        `${Math.round(releasedAt - setupDone)} ms before A was released. ` +
        'One worker slot was available while A checked. Actual check starts: A=1, B=1.'
    );
  }
);

test('sequential workers heartbeat the owner of the checkout they use', () => {
  const dir = mkdtempSync(join(tmpdir(), 'capacity-owner-'));
  const drainTree = join(dir, 'drain');
  const keptTree = join(dir, 'kept');
  const env = {
    ...process.env,
    XDG_CONFIG_HOME: join(dir, 'config'),
    XDG_RUNTIME_DIR: dir
  };
  const drain = '123-42-abc';
  const git = (...args: string[]) => execFileSync('git', args, { env });
  const call = (cwd: string, script: string, ...args: string[]) =>
    execFileSync('sh', [join(ROOT, 'scripts', script), ...args], {
      cwd,
      env,
      encoding: 'utf8'
    });

  try {
    git('init', '-q', drainTree);
    git(
      '-C',
      drainTree,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.invalid',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'init',
      '--allow-empty'
    );
    git('-C', drainTree, 'worktree', 'add', '-qb', 'kept', keptTree);
    for (const [tree, issue, worker, treeOwner] of [
      [drainTree, '1', '123-43-abc', drain],
      [keptTree, '2', '123-44-abc', '123-44-abc']
    ] as const) {
      call(tree, 'worklock.sh', 'acquire', 'tree', treeOwner, issue);
      call(tree, 'worklock.sh', 'acquire', `implement:${issue}`, worker, issue);
      assert.equal(
        call(
          tree,
          'work-loop.sh',
          'full-gate',
          'implement',
          worker,
          issue,
          ...(tree === drainTree ? ['--tree-run', drain] : []),
          '--',
          'echo',
          'checked'
        ).trim(),
        'checked'
      );
    }
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});
