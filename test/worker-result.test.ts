// What a coordinator may believe about a worker. T3's status, thread rows and last message are
// recorded shapes. A wrong "result" here lands unreviewed work, a wrong "silent" abandons a live one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

import {
  verdict,
  review,
  block,
  WINDOW,
  ago,
  started
} from './fixtures/worker-result.ts';

describe('when a worker counts as finished', () => {
  it('returns the result only once the run, its children and its commands have all ended', () => {
    using s = started();
    s.say(verdict);
    const complete = {
      state: 'result',
      task: s.w.reply.taskId,
      run: s.w.reply.childRunId,
      result: { assignment: s.w.id, ...verdict }
    };
    assert.deepEqual(s.read(), complete);
    for (const [task, row] of [
      [{ status: 'running', workState: 'running' }, {}],
      [{ hasPendingChildRuns: true }, {}],
      [{ hasPendingChildRuns: undefined }, {}],
      [{ latestTerminalStatus: null }, {}],
      [{ status: undefined }, {}],
      [{}, { status: undefined }],
      [{}, { status: 'queued' }],
      [{}, { pendingBackgroundTasks: [{ taskId: 'shell-1' }] }],
      [{}, { pendingBackgroundTasks: undefined }],
      [{}, { waitingForInput: undefined }],
      [{}, { latestRunId: 'run:newer:ordinal:2' }],
      [{ hasPendingQuestion: undefined }, {}],
      [{ pendingApproval: undefined }, {}],
      // T3 already shows a newer run than this task status.
      [{ activeRunId: 'run:newer:ordinal:2' }, {}]
    ])
      assert.equal(
        s.read(task, row).state,
        'working',
        JSON.stringify([task, row])
      );
    // Commands of its own worker or of that worker's worker count too, a stranger's do not.
    const child = {
      ...s.idle,
      threadId: 'thread:child',
      parentThreadId: s.w.child
    };
    const busy = {
      ...s.idle,
      threadId: 'thread:grandchild',
      parentThreadId: 'thread:child',
      pendingBackgroundTasks: [{ taskId: 'shell-2' }]
    };
    assert.equal(s.read({}, {}, busy, child).state, 'working');
    assert.equal(s.read({}, {}, busy).state, 'result');
    for (const status of ['queued', 'preparing', 'waiting', 'running'])
      assert.equal(s.read({}, {}, { ...child, status }).state, 'working');
    // A missing row proves nothing.
    assert.equal(s.ok(s.run({ task: s.done, rows: [] })).state, 'working');
  });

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

  it('names a question, an approval or an ended run before looking at any result', () => {
    using s = started();
    s.say(verdict);
    for (const [task, row, reason] of [
      [{ hasPendingQuestion: true }, {}, 'waiting-for-input'],
      [{ pendingApproval: { id: 'a' } }, {}, 'waiting-for-input'],
      [{}, { waitingForInput: true }, 'waiting-for-input'],
      [{ latestTerminalStatus: 'failed' }, {}, 'failed'],
      [{ latestTerminalStatus: 'cancelled' }, {}, 'cancelled'],
      // A cancelled worker that woke again and completed another run stays cancelled.
      [{ status: 'interrupted' }, {}, 'interrupted']
    ] as const) {
      const seen = s.read(task, row);
      assert.deepEqual([seen.state, seen.reason], ['indeterminate', reason]);
      assert.equal('result' in seen, false);
    }
    // A Stop after the status was read shows up in the row or the thread first.
    const stopped = { status: 'interrupted' };
    assert.equal(s.read({}, stopped).reason, 'interrupted');
    assert.equal(s.reading(stopped).reason, 'interrupted');
    s.t3.change(s.w.child, { pendingRequestCount: 1 });
    assert.equal(s.read().reason, 'waiting-for-input');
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

  it('reads a phase without its own lock type even when it names a ref', () => {
    using s = started({ use: 'maintenance', phase: 'docs' });
    s.say({ step: 'docs' });
    assert.equal(s.read().state, 'result');
  });
});

describe('which message is the result', () => {
  it('never falls back to an older valid result after a newer turn', () => {
    using s = started();
    s.say(verdict);
    const next = 'run:next:ordinal:2';
    s.t3.say(s.w.child, 'The leftover watchdog fired. Nothing to do.', next);
    const later = { latestTerminalRunId: next };
    // Between the two turns the old completion is no answer to the new run.
    assert.equal(s.read({}, { latestRunId: next }).state, 'working');
    assert.deepEqual(s.read(later), {
      state: 'indeterminate',
      task: s.w.reply.taskId,
      run: next,
      reason: 'missing-result'
    });
    s.say({ ...verdict, outcome: 'changesRequested', round: 2 }, next);
    assert.equal(s.read(later).result.outcome, 'changesRequested');
  });

  it('takes the last block of the message and rejects one that is cut off, foreign or absent', () => {
    using s = started();
    let turn = 1;
    const answer = (text: string) => {
      const run = `run:x:ordinal:${++turn}`;
      s.t3.say(s.w.child, text, run);
      return s.read({ latestTerminalRunId: run });
    };
    const own = { assignment: s.w.id, ...verdict };
    const early = block({ ...own, outcome: 'blocked' });
    assert.equal(
      answer(`Example:\n${early}\nDone.\n${block(own)}`).result.outcome,
      'accepted'
    );
    for (const [text, reason] of [
      ['I will not take on this task.', 'missing-result'],
      [
        `Example:\n\n\`\`\`\`markdown\n${block(own)}\n\`\`\`\`\n\nNo actual result.`,
        'missing-result'
      ],
      [
        `Example:\n\n\`\`\`\`markdown\n${block(own)}\n\`\`\`\``,
        'missing-result'
      ],
      [`${block(own)}\n\nThat was only an example.`, 'missing-result'],
      [`${block(own)}\n\n\`\`\`json\n{"assignment":`, 'malformed-result'],
      [block(verdict), 'missing-result'],
      [block({ ...own, assignment: 'f'.repeat(24) }), 'missing-result'],
      [block({ ...own, version: 1 }), 'malformed-result'],
      [block({ ...own, issue: 'github:org/project#99' }), 'malformed-result'],
      [block({ ...own, station: 'implement' }), 'malformed-result']
    ] as const)
      assert.equal(answer(text).reason, reason, text);
  });

  it('passes on a result larger than a process argument', () => {
    using s = started();
    const details = 'x'.repeat(200_000);
    s.say({ ...verdict, details });
    assert.equal(s.read().result.details, details);
  });

  it('believes no worker that was never accepted, was revoked or belongs to another task', () => {
    {
      using s = started(review, false);
      s.say(verdict);
      assert.equal(s.read().reason, 'missing-result');
    }
    using s = started();
    s.say(verdict);
    for (const evidence of [
      { task: { ...s.done, taskId: 'node:other' }, rows: [s.idle] },
      { task: { ...s.done, childThreadId: 'thread:other' }, rows: [s.idle] }
    ])
      s.held(s.run(evidence), /foreign evidence/);
    s.ok(s.call('main', ['revoke-assignment', s.w.id]));
    assert.equal(s.read().reason, 'missing-result');
    const plan = s.preflight({
      attempt: 'next',
      issue: 'github:org/project#1'
    });
    s.held(s.run({ rows: [] }, plan.assignment), /no receipt/);
  });
});
