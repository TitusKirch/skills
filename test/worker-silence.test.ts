// Age tells a hung worker from a busy one. A wrong "silent" abandons live work, and a missing one
// holds the queue forever.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

import { after, before, type Wait } from './fixtures/supervisor-wait.ts';
import { verdict, WINDOW, ago, started } from './fixtures/worker-result.ts';

describe('when a worker counts as silent', () => {
  it('goes silent with age only while no result is available', () => {
    using s = started();
    s.say(verdict);
    const command = { pendingBackgroundTasks: [{ taskId: 'shell-1' }] };
    const child = {
      ...s.idle,
      threadId: 'thread:child',
      parentThreadId: s.w.child
    };
    const waiting = {
      workState: 'waiting_for_children',
      hasPendingChildRuns: true
    };
    assert.equal(s.read().state, 'result');
    // Evidence, then the state while it is fresh and after a full window without movement.
    for (const [task, row, below, fresh, old] of [
      [{}, {}, {}, 'result', 'result'],
      [{}, command, {}, 'working', 'working'],
      [{}, {}, command, 'working', 'working'],
      [{}, {}, { status: 'running' }, 'working', 'working'],
      [waiting, {}, { status: 'running' }, 'working', 'silent'],
      [waiting, {}, {}, 'working', 'silent'],
      [waiting, {}, s.sparse, 'working', 'silent'],
      [null, {}, {}, 'unread', 'unread'],
      [null, command, {}, 'working', 'silent'],
      [null, {}, command, 'working', 'silent'],
      [null, {}, { status: 'running' }, 'working', 'silent']
    ] as const)
      for (const [updatedAt, expected] of [
        [ago(0), fresh],
        [ago(WINDOW + 300), old]
      ] as const) {
        s.t3.change(s.w.child, { updatedAt });
        const seen = s.ok(
          s.run({
            ...(task && { task: { ...s.done, ...task } }),
            rows: [
              { ...s.idle, ...row, updatedAt },
              { ...child, ...below, updatedAt }
            ]
          })
        );
        assert.equal(
          seen.reason ?? seen.state,
          expected,
          JSON.stringify([task, row, below, updatedAt])
        );
      }
  });

  it('calls a running worker silent only when nothing under it moved for the whole window', () => {
    using s = started();
    const running = {
      status: 'running',
      workState: 'running',
      latestTerminalRunId: null,
      latestTerminalStatus: null
    };
    const old = { status: 'running', updatedAt: ago(WINDOW + 60) };
    s.t3.change(s.w.child, old);
    assert.equal(s.read(running, old).reason, 'silent');
    assert.equal(
      s.read(running, { ...old, updatedAt: ago(WINDOW - 60) }).state,
      'working'
    );
    // A grandchild that still works is activity too.
    assert.equal(
      s.read(running, old, {
        ...s.idle,
        threadId: 'thread:grandchild',
        parentThreadId: s.w.child,
        updatedAt: ago(5)
      }).state,
      'working'
    );
    // So is the issue lock the worker refreshes from a long command.
    const lock = (verb: string, run: string) => {
      const done = spawnSync(
        'sh',
        [join(ROOT, 'scripts/worklock.sh'), verb, 'review:825', run, '825'],
        { cwd: s.clone, env: s.env, encoding: 'utf8' }
      );
      assert.equal(done.status, 0, done.stderr);
    };
    // Someone else on the same issue proves nothing about this worker.
    lock('acquire', 'other');
    assert.equal(s.read(running, old).reason, 'silent');
    lock('release', 'other');
    lock('acquire', 'attempt-a');
    assert.equal(s.read(running, old).state, 'working');
  });
});

it('detects an omitted peer wake against the same external clock (#577)', () => {
  const progress = 20;
  const window = 60;
  const replay = (wait: Wait, refresh = 30) => {
    using s = started(undefined, true, window);
    const running = {
      status: 'running',
      workState: 'running',
      latestTerminalRunId: null
    };
    const calls: number[] = [];
    let maintenance = 0;
    const observe = (now: number) => {
      calls.push(now);
      if (now === refresh) maintenance++;
      const row = { status: 'running', updatedAt: ago(now - progress) };
      s.t3.change(s.w.child, row);
      const seen = s.read(running, row);
      return seen.reason ?? seen.state;
    };
    const first = wait(Infinity, null, refresh);
    assert.equal(observe(first), 'working');
    const due = progress + window;
    const next = wait(Infinity, null, first + window, due);
    assert.equal(observe(next), 'silent');
    return { calls, maintenance, delays: [first - progress, next - due] };
  };
  const baseline = replay(before);
  assert.deepEqual(baseline, {
    calls: [30, 80],
    maintenance: 1,
    delays: [10, 0]
  });
  assert.deepEqual(replay(after), baseline);

  // Negative control: sleep a full window from observation, losing the
  // timestamp deadline. Both verdicts still pass, but latency regresses.
  const late: Wait = (_event, _wakeAt, refresh) => refresh;
  assert.deepEqual(replay(late).delays, [10, 10]);
  assert.deepEqual(replay(late, 40).delays, [20, 20]);
});

it('counts maintenance and event delivery on matched waits', () => {
  for (const wait of [before, after]) {
    for (const [event, refresh, expected] of [
      [50, 30, [30, 50]], // unchanged build
      [7, 10, [7]], // peer completion
      [11, 30, [11]] // cancellation
    ] as const) {
      const calls = [];
      let maintenance = 0;
      let nextRefresh: number = refresh;
      for (;;) {
        const now = wait(event, null, nextRefresh);
        calls.push(now);
        if (now === event) break;
        assert.equal(now, nextRefresh);
        maintenance++;
        nextRefresh += refresh;
      }
      assert.deepEqual(calls, expected);
      assert.equal(maintenance, expected.length - 1);
      assert.equal(calls.at(-1)! - event, 0);
    }
  }
});

it('observes changes during a build before classifying a worker by age', () => {
  using s = started(undefined, true, 60);
  const running = {
    status: 'running',
    workState: 'running',
    latestTerminalRunId: null
  };
  const row = { status: 'running', updatedAt: ago(30) };
  s.t3.change(s.w.child, row);
  assert.equal(s.read(running, row).state, 'working');
  const stale = { ...row, updatedAt: ago(80) };
  s.t3.change(s.w.child, stale);
  assert.equal(
    s.read(running, { ...stale, waitingForInput: true }).reason,
    'waiting-for-input'
  );
  assert.equal(s.read({ status: 'cancelled' }, stale).reason, 'cancelled');
  assert.equal(s.read({ status: 'failed' }, stale).reason, 'failed');
});
