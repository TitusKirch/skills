import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import {
  copyFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';

test(
  'full gates share FIFO capacity, survive coordinator loss, and adapt admission across repositories',
  { timeout: 120000 },
  async (t) => {
    const dir = mkdtempSync(join(tmpdir(), 'capacity-'));
    const config = join(dir, 'config');
    const scripts = join(dir, 'scripts');
    mkdirSync(scripts);
    for (const script of ['work-loop.sh', 'resolve-config.sh', 'worklock.sh']) {
      copyFileSync(join(ROOT, 'scripts', script), join(scripts, script));
    }
    copyFileSync(
      join(scripts, 'worklock.sh'),
      join(scripts, 'real-worklock.sh')
    );
    writeFileSync(
      join(scripts, 'worklock.sh'),
      `#!/bin/sh
if [ "$1:$2:$4" = acquire:gate:main:5 ]; then
  echo 'reservation before branch admission' >&2
  while [ ! -e "$CAPACITY_FIXTURE/release-reservation" ]; do sleep 0.05; done
fi
exec sh "$(dirname "$0")/real-worklock.sh" "$@"
`
    );
    mkdirSync(join(config, 'tituskirch-skills'), { recursive: true });
    writeFileSync(
      join(config, 'tituskirch-skills/config.yaml'),
      'fullGate:\n  slots: 1\n  wait: 35\n'
    );
    const env = {
      ...process.env,
      XDG_CONFIG_HOME: config,
      XDG_RUNTIME_DIR: dir,
      PYTHONPATH: dir,
      CAPACITY_FIXTURE: dir
    };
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
    const events: string[] = [];
    const children: ReturnType<typeof spawn>[] = [];
    const processCounts = (running: number) => ({
      executing: process.platform === 'linux' ? running : 0,
      unknown: process.platform === 'linux' ? 0 : running
    });
    const status = () =>
      JSON.parse(
        execFileSync(
          'sh',
          [join(scripts, 'work-loop.sh'), 'full-gate', 'status'],
          { cwd: join(dir, '1'), env, encoding: 'utf8' }
        )
      );
    function assertRunning(running: number) {
      const { executing, unknown } = status();
      assert.deepEqual({ executing, unknown }, processCounts(running));
    }

    function prepare(station: string, issue: number) {
      const cwd = join(dir, String(issue));
      const run = '123-42-abc';
      if (!existsSync(cwd)) {
        mkdirSync(cwd);
        execFileSync('git', ['init', '-q', cwd], { env });
        execFileSync(
          'sh',
          [join(scripts, 'worklock.sh'), 'acquire', `${station}:${issue}`, run],
          { cwd, env }
        );
        if (station === 'implement') {
          execFileSync(
            'sh',
            [join(scripts, 'worklock.sh'), 'acquire', 'tree', run],
            { cwd, env }
          );
        }
      }
      const worklock = (...args: string[]) =>
        execFileSync('sh', [join(scripts, 'worklock.sh'), ...args], {
          cwd,
          env
        });
      return { cwd, run, worklock };
    }

    function start(
      station: string,
      issue: number,
      verify: string,
      expected: number | null = 0,
      branch?: string
    ) {
      const { cwd, run, worklock } = prepare(station, issue);
      if (branch) worklock('acquire', `push:${branch}`, '123-43-def', '99');
      const child = spawn(
        'sh',
        [
          join(scripts, 'work-loop.sh'),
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
        { cwd, env }
      );
      children.push(child);
      let stderr = '';
      const { promise: reserved, resolve: onReserve } =
        Promise.withResolvers<void>();
      const { promise: started, resolve: onStart } =
        Promise.withResolvers<void>();
      const ready = new Promise<void>((resolve, reject) => {
        child.stderr.on('data', (data) => {
          stderr += data;
          if (stderr.includes('reservation before branch admission'))
            onReserve();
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
            if (value) {
              onStart();
              resolve();
            }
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
        reserved,
        started,
        exited: once(child, 'exit'),
        done: once(child, 'close'),
        log: () => stderr,
        releasePush: () => worklock('release', `push:${branch}`, '123-43-def'),
        releaseGate: () => worklock('release', `gate:${branch}`, run)
      };
    }

    try {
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

      const shared = start('review', 5, 'echo shared-review', 0, 'main');
      await shared.reserved;
      assert.equal(status().reserved, 1);
      assert.equal(status().executing, 0);
      writeFileSync(join(dir, 'release-reservation'), '');
      await shared.ready;
      assert.equal(status().reserved, 0);
      assert.equal(status().queued, 0);
      const unrelated = start('implement', 6, 'echo unrelated');
      assert.equal((await unrelated.done)[0], 0);
      assert.equal(events.at(-1), 'unrelated');
      shared.releasePush();
      assert.equal((await shared.done)[0], 0);
      assert.match(shared.log(), /Verification phase .* branch-wait /);
      assert.equal(events.at(-1), 'shared-review');
      shared.releaseGate();

      const restarted = start(
        'implement',
        8,
        `exec python3 -c '
import os
from pathlib import Path
import time
os.closerange(3, 256)
root = Path(os.environ["CAPACITY_FIXTURE"])
(root / "events").write_text("survivor-start\\n")
print("start", flush=True)
while not (root / "release").exists():
    time.sleep(0.05)
with (root / "events").open("a") as out:
    out.write("survivor-exit\\n")
'`,
        null
      );
      await restarted.ready;
      assert.equal(
        readFileSync(join(dir, 'events'), 'utf8'),
        'survivor-start\n'
      );
      restarted.child.kill('SIGKILL');
      assert.deepEqual(await restarted.exited, [null, 'SIGKILL']);

      const replacementRepo = prepare('review', 9).cwd;
      assert.equal(
        execFileSync('git', ['status', '--porcelain'], {
          cwd: replacementRepo,
          env,
          encoding: 'utf8'
        }),
        ''
      );
      assert.equal(
        readFileSync(join(dir, 'events'), 'utf8'),
        'survivor-start\n'
      );
      const replacement = start(
        'review',
        9,
        'echo replacement-start >> "$CAPACITY_FIXTURE/events"'
      );
      try {
        await replacement.ready;
        assert.deepEqual(status(), {
          queued: 1,
          reserved: 0,
          ...processCounts(1),
          ceiling: 1,
          pressure: 'fixed',
          reason: 'capacity'
        });
        writeFileSync(join(dir, 'hide-process'), '');
        const unknown = status();
        assert.equal(unknown.executing, 0);
        assert.equal(unknown.unknown, 1);
        assert.equal(unknown.queued, 1);
        assert.equal(unknown.reason, 'capacity');
        rmSync(join(dir, 'hide-process'));
      } finally {
        writeFileSync(join(dir, 'release'), '');
        await restarted.done;
      }
      assert.equal((await replacement.done)[0], 0);
      assert.equal(
        readFileSync(join(dir, 'events'), 'utf8'),
        'survivor-start\nsurvivor-exit\nreplacement-start\n'
      );
      assertRunning(0);

      const failed = start('implement', 14, 'echo attempt; exit 1', 1);
      await failed.ready;
      assert.equal((await failed.done)[0], 1);
      const retry = start('implement', 14, 'echo retry; read -r line');
      await retry.started;
      assertRunning(1);
      retry.child.stdin.end('release\n');
      assert.equal((await retry.done)[0], 0);
      assertRunning(0);

      writeFileSync(
        join(config, 'tituskirch-skills/config.yaml'),
        'fullGate:\n  slots: 1\n  wait: 2\n'
      );
      const timed = start('review', 7, 'echo should-not-run', 75, 'main');
      assert.equal((await timed.done)[0], 75);
      assert.match(timed.log(), /deferred: admission deadline expired/);
      assert.ok(!events.includes('should-not-run'));
      timed.releasePush();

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
      const first = start('implement', 10, 'echo first; read -r line');
      await first.ready;
      const second = start('review', 11, 'echo second; read -r line');
      await second.ready;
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
      assert.deepEqual(
        { executing: missing.executing, unknown: missing.unknown },
        processCounts(2)
      );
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
    } finally {
      writeFileSync(join(dir, 'release'), '');
      writeFileSync(join(dir, 'release-reservation'), '');
      for (const child of children) child.kill();
      rmSync(dir, { recursive: true, force: true });
    }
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
