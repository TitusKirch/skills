import assert from 'node:assert/strict';
import { execFile, execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { promisify } from 'node:util';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { setTimeout as delay } from 'node:timers/promises';
import { ROOT, bindRuntime, checkoutRuntime } from './helpers.ts';

function simulateHost(dir: string) {
  writeFileSync(
    join(dir, 'sitecustomize.py'),
    `
import os
from pathlib import Path

read_text = Path.read_text
def fixture_read(self, *args, **kwargs):
    fixture = Path(os.environ["CAPACITY_FIXTURE"])
    if self.parent == Path("/proc/pressure"):
        self = fixture / self.name
    elif self.match("/proc/*/stat") and (fixture / "hide-process").exists():
        raise PermissionError("fixture cannot read process identity")
    return read_text(self, *args, **kwargs)

Path.read_text = fixture_read
`
  );
}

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
    XDG_RUNTIME_DIR: dir,
    PYTHONPATH: dir,
    CAPACITY_FIXTURE: dir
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
    const run = '123-42-abc';
    if (!existsSync(cwd)) {
      mkdirSync(cwd);
      execFileSync('git', ['init', '-q', cwd], { env });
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
    const { promise: started, resolve: onStart } =
      Promise.withResolvers<void>();
    const ready = new Promise<void>((resolve, reject) => {
      child.stderr.on('data', (data) => {
        stderr += data;
        if (/Full local gate .* started /.test(stderr)) onStart();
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
          if (value) resolve();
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
      started,
      done: once(child, 'close'),
      log: () => stderr,
      releasePush: () => worklock('release', `push:${branch}`, '123-43-def'),
      releaseGate: () => worklock('release', `gate:${branch}`, run)
    };
  }

  const status = () =>
    JSON.parse(
      execFileSync(
        'sh',
        [join(ROOT, 'scripts/work-loop.sh'), 'full-gate', 'status'],
        {
          cwd: dir,
          env,
          encoding: 'utf8'
        }
      )
    );
  return { dir, config, env, events, start, status };
}

test(
  'a late-bound shared gate counts the runner only after a successful bind',
  {
    timeout: 30000
  },
  async (t) => {
    const root = mkdtempSync(join(tmpdir(), 'capacity-bind-'));
    t.after(() => rmSync(root, { recursive: true, force: true }));
    const skill = join(ROOT, 'skills/work/review-issue');
    const run = '123-42-abc';
    const runtime = checkoutRuntime(skill);
    const call = promisify(execFile);
    // Copy only the pristine repository. Each launcher owns its config, queue,
    // branch lock and real child processes, including on an assertion failure.
    const seed = join(root, 'seed');
    const setup = { cwd: seed, encoding: 'utf8' } as const;
    mkdirSync(seed);
    execFileSync('git', ['init', '-q', '-b', 'main'], setup);
    execFileSync(
      'git',
      [
        '-c',
        'user.name=fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '-qm',
        'fixture',
        '--allow-empty'
      ],
      setup
    );
    const tip = execFileSync('git', ['rev-parse', 'HEAD'], setup).trim();
    async function exercise(decision: string, expected: number) {
      const dir = join(root, decision);
      cpSync(seed, dir, { recursive: true });
      const env = {
        ...process.env,
        ...runtime,
        XDG_CONFIG_HOME: dir,
        XDG_RUNTIME_DIR: dir,
        WORK_LOCK: join(skill, 'templates/worklock.sh'),
        WORK_LOOP: join(skill, 'templates/work-loop.sh')
      };
      const options = { cwd: dir, env, encoding: 'utf8' } as const;
      const status = async () =>
        JSON.parse(
          (await call('sh', [env.WORK_LOOP, 'full-gate', 'status'], options))
            .stdout
        );
      mkdirSync(join(dir, 'tituskirch-skills'));
      writeFileSync(
        join(dir, 'tituskirch-skills/config.yaml'),
        'fullGate:\n  slots: 1\n  wait: 10\n'
      );
      await call(
        'sh',
        [env.WORK_LOCK, 'acquire', 'review:765', run, '765'],
        options
      );
      const child = spawn(
        'sh',
        [
          env.WORK_LOOP,
          'full-gate',
          'review',
          run,
          '765',
          '--branch',
          'main',
          '--launcher',
          '--',
          'sh',
          '-eu',
          '-c',
          `
          echo 'binding'
          read -r decision
          case "$decision" in reject) exit 3;; skip) exit 0;; esac
          tip=$(git rev-parse --verify refs/heads/main)
          test "$tip" = "$1"
          exec sh "$WORK_LOOP" full-gate run -- sh -ec 'echo "$1"; read -r release' run "$tip"
        `,
          'bind',
          tip
        ],
        { cwd: dir, env, signal: t.signal }
      );
      let log = '';
      let output = '';
      const closed = once(child, 'close');
      const { promise: binding, resolve: onBinding } =
        Promise.withResolvers<void>();
      const { promise: started, resolve: onStarted } =
        Promise.withResolvers<void>();
      child.stdout.on('data', (data) => {
        output += String(data);
        if (output.includes('binding\n')) onBinding();
      });
      child.stderr.on('data', (data) => {
        log += String(data);
        if (log.includes('started ')) onStarted();
      });
      try {
        await Promise.race([binding, closed]);
        assert.equal(output, 'binding\n', log);
        const { reserved, executing, unknown } = await status();
        assert.deepEqual(
          { reserved, executing, unknown },
          { reserved: 1, executing: 0, unknown: 0 }
        );
        assert.doesNotMatch(log, /Full local gate .* started /);
        child.stdin.write(decision + '\n');
        if (decision === 'bind') {
          await Promise.race([started, closed]);
          assert.match(log, /Full local gate .* started /);
          const running = await status();
          assert.equal(running.reserved, 0);
          assert.equal(running.executing + running.unknown, 1);
          child.stdin.end('release\n');
        } else {
          child.stdin.end();
        }
        assert.equal((await closed)[0], expected, log);
        assert.equal(
          output,
          decision === 'bind' ? `binding\n${tip}\n` : 'binding\n'
        );
        assert.equal((await status()).reason, 'available');
        if (decision === 'bind') {
          assert.match(log, /Full local gate .* exit 0/);
          assert.match(log, /Verification phase .* checking /);
        } else {
          assert.doesNotMatch(
            log,
            /Full local gate .* started |Verification phase .* checking /
          );
        }
        const { stdout: released } = await call(
          'sh',
          [env.WORK_LOCK, 'release', 'gate:main', run],
          options
        );
        assert.match(released, /^released/);
      } finally {
        child.stdin.destroy();
        if (child.exitCode === null) child.kill('SIGTERM');
        await closed;
      }
    }
    const results = await Promise.allSettled([
      exercise('reject', 3),
      exercise('skip', 69),
      exercise('bind', 0)
    ]);
    for (const result of results)
      if (result.status === 'rejected') throw result.reason;
  }
);

test(
  'full implement and review gates share one FIFO slot across repositories',
  { timeout: 30000 },
  async (t) => {
    const { events, start, status } = capacityFixture(t);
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
    assert.equal(status().queued, 2);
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
      XDG_RUNTIME_DIR: dir,
      PYTHONPATH: dir,
      CAPACITY_FIXTURE: dir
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
    simulateHost(dir);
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
          `exec python3 -c '
import os, sys, time
from pathlib import Path
os.closerange(3, 256)
trace, release = map(Path, sys.argv[1:])
with trace.open("a") as out:
    out.write("a:start\\n")
deadline = time.monotonic() + 20
while not release.exists():
    if time.monotonic() >= deadline:
        sys.exit(1)
    time.sleep(0.05)
with trace.open("a") as out:
    out.write("a:end\\n")
' "$1" "$2"`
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
    next.stderr.on('data', (data) => {
      log += data;
    });
    const status = () => JSON.parse(call(b, 'sh', loop, 'full-gate', 'status'));
    const queueDeadline = performance.now() + 10000;
    let occupancy = status();
    while (occupancy.queued !== 1) {
      assert.ok(
        next.exitCode === null && performance.now() < queueDeadline,
        log
      );
      // oxlint-disable-next-line no-await-in-loop -- wait for B's actual FIFO entry
      await delay(50);
      occupancy = status();
    }
    assert.equal(occupancy.ceiling, 1);
    assert.equal(occupancy.reserved, 0);
    assert.equal(occupancy.executing + occupancy.unknown, 1);
    assert.deepEqual(observed(), ['a:start']);
    const hidden = join(dir, 'hide-process');
    writeFileSync(hidden, '');
    const unknown = status();
    assert.equal(unknown.executing, 0);
    assert.equal(unknown.unknown, 1);
    assert.equal(unknown.queued, 1);
    assert.equal(unknown.reason, 'capacity');
    rmSync(hidden);
    const releasedAt = performance.now();
    assert.ok(setupDone <= releasedAt);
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

test(
  'full gates preserve running checks and FIFO order as optional pressure changes',
  { timeout: 120000 },
  async (t) => {
    const { dir, config, env, events, start, status } = capacityFixture(t);
    simulateHost(dir);
    function assertRunning(running: number) {
      const { executing, unknown } = status();
      assert.equal(executing + unknown, running);
    }

    const failed = start('implement', 14, 'echo attempt; exit 1', 1);
    await failed.ready;
    assert.equal((await failed.done)[0], 1);
    const retry = start('implement', 14, 'echo retry; read -r line');
    await retry.started;
    assertRunning(1);
    retry.child.stdin.end('release\n');
    assert.equal((await retry.done)[0], 0);
    assertRunning(0);

    const sample = (resource: string, value: number) =>
      writeFileSync(
        join(dir, resource),
        `some avg10=${value} avg60=0 avg300=0 total=1\n`
      );
    sample('cpu', 1);
    sample('memory', 1);
    writeFileSync(
      join(config, 'tituskirch-skills/config.yaml'),
      'fullGate:\n  slots: 2\n  wait: 75\n  pressure: true\n'
    );
    assert.equal(status().ceiling, 2);
    const skill = join(dir, 'implement-issue');
    cpSync(join(ROOT, 'skills/work/implement-issue'), skill, {
      recursive: true
    });
    cpSync(join(ROOT, 'cores/tituskirch-core'), join(dir, 'tituskirch-core'), {
      recursive: true
    });
    const first = start(
      'implement',
      10,
      'echo first; read -r line',
      0,
      undefined,
      skill
    );
    await first.started;
    const second = start('review', 11, 'echo second; read -r line');
    await second.started;
    const nextFull = start('implement', 12, 'echo next-full; read -r line');
    await nextFull.ready;
    assertRunning(2);
    assert.equal(status().queued, 1);
    assert.deepEqual(events.slice(-2), ['first', 'second']);

    const setup = execFileSync('git', ['status', '--porcelain'], {
      cwd: join(dir, '12'),
      env,
      encoding: 'utf8'
    });
    assert.equal(setup, '');
    const focused = execFileSync('sh', ['-c', 'echo focused'], {
      env,
      encoding: 'utf8'
    });
    assert.equal(focused.trim(), 'focused');
    const bare = join(dir, 'remote.git');
    const independent = join(dir, '12');
    execFileSync('git', ['init', '--bare', '-q', bare], { env });
    execFileSync(
      'git',
      [
        '-c',
        'user.name=fixture',
        '-c',
        'user.email=fixture@example.invalid',
        '-c',
        'commit.gpgsign=false',
        'commit',
        '-qm',
        'fixture',
        '--allow-empty'
      ],
      { cwd: independent, env }
    );
    execFileSync('git', ['push', '-q', bare, 'HEAD:refs/heads/fixture'], {
      cwd: independent,
      env
    });

    sample('cpu', 90);
    assert.equal(status().pressure, 'pressured');
    assert.equal(status().ceiling, 1);
    sample('cpu', 1);
    sample('memory', 50);
    assert.equal(status().pressure, 'pressured');
    rmSync(join(dir, 'memory'));
    const missing = status();
    assert.equal(missing.pressure, 'telemetry-unavailable');
    assert.equal(missing.ceiling, 1);
    assert.equal(missing.executing + missing.unknown, 2);
    writeFileSync(
      join(config, 'tituskirch-skills/config.yaml'),
      'fullGate:\n  slots: 2\n  wait: 2\n  pressure: true\n'
    );
    const pressureDeadline = start('review', 15, 'echo should-not-run', 75);
    assert.equal((await pressureDeadline.done)[0], 75);
    assert.match(
      pressureDeadline.log(),
      /deferred: admission deadline expired/
    );
    assert.equal(status().queued, 1);
    assertRunning(2);
    writeFileSync(
      join(config, 'tituskirch-skills/config.yaml'),
      'fullGate:\n  slots: 2\n  wait: 75\n  pressure: true\n'
    );
    second.child.stdin.end('release\n');
    assert.equal((await second.done)[0], 0);
    assert.equal(status().queued, 1);
    assertRunning(1);
    assert.ok(!events.includes('next-full'));

    sample('memory', 1);
    assert.equal(status().pressure, 'recovering');
    const later = start('review', 13, 'echo later-full');
    await later.ready;
    await Promise.race([
      nextFull.started,
      nextFull.done.then(() => assert.fail(nextFull.log()))
    ]);
    assert.equal(status().ceiling, 2);
    assertRunning(2);
    assert.ok(!events.includes('later-full'));
    assert.ok(
      nextFull.log().includes('"pressure": "telemetry-unavailable"') ||
        nextFull.log().includes('"pressure": "recovering"')
    );
    first.child.stdin.end('release\n');
    assert.equal((await first.done)[0], 0);
    assert.equal((await later.done)[0], 0);
    nextFull.child.stdin.end('release\n');
    assert.equal((await nextFull.done)[0], 0);
    assert.deepEqual(events.slice(-4), [
      'first',
      'second',
      'next-full',
      'later-full'
    ]);
    assertRunning(0);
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

test('measured admission accounts for demand, host limits, recovery and comparable completions', (t) => {
  const { dir } = capacityFixture(t);
  const gate = readFileSync(join(ROOT, 'scripts/work-loop.sh'), 'utf8')
    .split("<<'PY_GATE'\n")[1]!
    .split('\ntry:\n    if station == "run":')[0]!;
  // Run the production functions with a simulated monotonic clock. No live queue.
  const cases = `
root = Path.cwd()
policy = dict(capacity="measured", wait=30)
state = load_state(root, 1)
def done(t, cpu=1, rss=100, code=0, level=1, key="light"):
    feedback(state, key, level, t, [cpu/2, cpu, rss, 1, code])
def request(t, active=(), key="light", free=900, cpu=6, pressure="normal", unknown=0, idle=6):
    counts = dict(pressure=pressure, unknown=unknown)
    state["updated"] = t
    decide(state, t, counts, (cpu, 1000, free), key, active, True, idle)
    return counts

assert request(1)["ceiling"] == 1
assert request(2, free=99)["ceiling"] == 0
assert request(2, free=100)["ceiling"] == 1
assert request(2, unknown=1)["ceiling"] == 0
assert request(2, pressure="telemetry-unavailable")["ceiling"] == 1
done(3)
light = [1,100]
assert need(state, "light", 4) == light
assert request(4,[light])["ceiling"] == 1
assert request(13,[light])["ceiling"] == 1
assert request(14,[light])["ceiling"] == 2
assert request(15,[light,light])["ceiling"] == 2
assert request(16,[light], pressure="pressured")["ceiling"] == 1
assert request(17,[light])["ceiling"] == 1
assert request(28,[light])["ceiling"] == 1
done(29)
assert request(30,[light])["ceiling"] == 2
assert request(31,[None])["ceiling"] == 1
assert request(32,[light], key="heavy")["reason"] == "fallback"
done(33,4,500,key="heavy")
assert request(34,[[4,500]],"heavy")["reason"] == "headroom"
assert request(34,[], "heavy", free=200)["ceiling"] == 1
assert request(34,[light],idle=.5)["reason"] == "headroom"
assert request(34,[light],cpu=1.5)["ceiling"] == 1
policy["slots"]=1
request(35,[light])
done(36)
assert request(47,[light])["ceiling"] == 1
done(48,3,200,code=1)
done(49,1,100,code=1)
assert need(state,"light",50) == [3,200]
for i in range(5): done(51+i)
assert need(state,"light",56) == light
assert need(state,"light",4000) is None
state = load_state(root,1)
state["busy"]=1
done(12)
done(23)
state.update(trial=23,limit=2,completed=0)
done(27,level=2)
done(31,level=2)
assert state["limit"]==2 and not state["trial"]
state.update(trial=31,limit=3,completed=0)
done(41,level=3)
done(51,level=3)
assert state["limit"]==2
save_state(root,state,52)
assert load_state(root,53)==state
assert not load_state(root,4000)["profiles"]
state["boot"]="old"
save_state(root,state,52)
assert not load_state(root,53)["profiles"]
(root/"measured").write_text("bad")
assert load_state(root,53)["limit"]==1

# Test real reservation accounting and both admission paths under deterministic limits.
host = lambda: (6,1000,900)
host_pressure = lambda: "normal"
idle_cpu = lambda *_: 6
policy.pop("slots")
now = time.monotonic()
state = load_state(root,now)
ticket = root / "wait-1"
ticket.write_text("test")
key = digest(["test",6,1000])
done(now-12,key=key)
state["since"] = now-11
save_state(root,state,now)
running = root / "active-1"
running.write_text('"reserved"\\n\\n' + json.dumps([key,1,light]))
before = (root/"measured").read_bytes()
assert assess(root,[ticket],[running])[0]["ceiling"]==1
assert before == (root/"measured").read_bytes()
next_check, charge = assess(root,[ticket],[running],True)
assert next_check["ceiling"]==2 and charge[2]==light
running.write_text("bad")
assert assess(root,[ticket],[running],True)[0]["ceiling"]==0
host = lambda: (6,1000,50)
def unavailable(*args):
    raise OSError()
save_state = unavailable
assert assess(root,[ticket],[],True)[0]["ceiling"]==0
host = unavailable
assert assess(root,[ticket],[],True)[0]["ceiling"]==1

# Cross-worktree identity, config change isolation and daemon fallback.
lock = Path(sys.argv[1]).with_name("worklock.sh")
os.environ["XDG_CONFIG_HOME"] = str(root/"sandbox")
subprocess.run(["git","init","-q"],check=True)
settings = root / ".tituskirch-skills.json"
settings.write_text('{"verify":"make check"}')
profile = suite()
assert profile and profile == suite()
subprocess.run(["git","-c","user.name=t","-c","user.email=t@example.org",
                "-c","commit.gpgsign=false","commit","-qm","fixture","--allow-empty"],check=True)
subprocess.run(["git","worktree","add","-q","--detach","peer"],check=True)
os.chdir("peer")
Path(settings.name).write_text(settings.read_text())
assert suite() == profile
os.chdir(root)
settings.write_text('{"verify":"make other"}')
assert suite() != profile
settings.write_text('{"verify":"docker run test"}')
assert suite() is None
bench = __import__("runpy").run_path(str(lock.with_name("benchmark-full-gate.py")))
rows = [dict(kind=k, mode=m, perHour=100, jobs=[dict(kind="heavy",wait=10)])
        for k in ("light","heavy","mixed") for m in bench["MODES"]]
rows[-1].update(perHour=110, jobs=[dict(kind="heavy",wait=11)])
assert bench["report"](rows)["mixed"]["rateOK"]
assert bench["report"](rows)["mixed"]["waitOK"]
rows[-1].update(perHour=109, jobs=[dict(kind="heavy",wait=12)])
assert not bench["report"](rows)["mixed"]["rateOK"]
assert not bench["report"](rows)["mixed"]["waitOK"]
`;
  execFileSync(
    'python3',
    [
      '-',
      join(ROOT, 'scripts/work-loop.sh'),
      'status',
      '',
      '',
      '',
      '',
      '',
      JSON.stringify({ capacity: 'measured', wait: 30 })
    ],
    { cwd: dir, input: gate + cases }
  );
});

test(
  'measured full checks preserve exit codes, protect profiles and keep status observational',
  { timeout: 30000 },
  async (t) => {
    const { dir, config, start, status } = capacityFixture(t);
    writeFileSync(
      join(config, 'tituskirch-skills/config.yaml'),
      'verify: python3 check.py\nfullGate:\n  capacity: measured\n  wait: 12\n'
    );
    simulateHost(dir);
    const runtime = join(dir, 'tituskirch-full-gate-' + process.getuid!());
    const profile = join(runtime, 'measured');
    const first = start(
      'review',
      81,
      "echo running; read -r line; python3 -c 'sum(range(5000000))'; sleep .4"
    );
    await first.ready;
    assert.match(first.log(), /full-gate: admitted/);
    const second = start('review', 82, 'echo failure; exit 17', 17);
    await second.ready;
    const ticket = readdirSync(runtime).find((name) =>
      name.startsWith('wait-')
    );
    assert.ok(ticket);
    assert.match(readFileSync(join(runtime, ticket), 'utf8'), /^[0-9a-f]{64}$/);
    const snapshot = status();
    assert.equal(snapshot.queued, 1);
    assert.equal(snapshot.ceiling, 1);
    assert.equal(snapshot.pressure, 'telemetry-unavailable');
    first.child.stdin.end('release\n');
    assert.equal((await first.done)[0], 0);
    assert.equal((await second.done)[0], 17);
    assert.equal(status().active, 0);
    if (existsSync(profile)) {
      const saved = readFileSync(profile, 'utf8');
      assert.doesNotMatch(saved, /check\.py|python3|running|failure/);
      status();
      assert.equal(readFileSync(profile, 'utf8'), saved);
    }
    writeFileSync(
      join(config, 'tituskirch-skills/config.yaml'),
      'fullGate:\n  slots: 2\n  wait: 12\n'
    );
    assert.equal(status().ceiling, 2);
  }
);
