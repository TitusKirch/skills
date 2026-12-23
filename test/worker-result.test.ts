// What a coordinator may believe about a worker. T3's status, thread rows and last message are
// recorded shapes. A wrong "result" here lands unreviewed work, a wrong "silent" abandons a live one.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { chmodSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';
import { harness, issue } from './fixtures/t3.ts';

const script = join(ROOT, 'scripts/work-loop.sh');
const hash = '0123456789abcdef0123456789abcdef01234567';
const verdict = {
  version: 2,
  station: 'review',
  issue,
  outcome: 'accepted',
  recorded: null,
  branch: 'ai/42-example',
  pr: 'https://github.com/org/project/pull/43',
  head: hash,
  round: 1,
  questions: []
};
const review = {
  use: 'review',
  skill: 'review-issue',
  fresh: true,
  readOnly: true,
  independent: true,
  reviewed: hash
};
const block = (value: unknown) =>
  '## Unit result\n\n```json\n' + JSON.stringify(value, null, 2) + '\n```';
const WINDOW = 600;
const ago = (seconds: number) =>
  new Date(Date.now() - seconds * 1000).toISOString();

/** One accepted worker and the evidence T3 has once its run completed. */
function started(change: object = review, accept = true) {
  const h = harness();
  const w = h.begin(change);
  if (accept) h.ok(h.accept(w.id, w.child));
  const done = {
    taskId: w.reply.taskId,
    childThreadId: w.child,
    status: 'completed',
    workState: 'result_available',
    hasPendingChildRuns: false,
    latestTerminalRunId: w.reply.childRunId,
    latestTerminalStatus: 'completed',
    hasPendingQuestion: false,
    pendingApproval: null as object | null
  };
  const idle = {
    threadId: w.child,
    parentThreadId: 'main',
    status: 'completed',
    latestRunId: w.reply.childRunId,
    updatedAt: ago(0),
    waitingForInput: false,
    pendingBackgroundTasks: [] as object[]
  };
  const run = (evidence: object, id = w.id) =>
    spawnSync('sh', [script, 'worker-result', id], {
      cwd: h.clone,
      encoding: 'utf8',
      input: JSON.stringify(evidence),
      env: { ...h.env, WORKLOCK_STALE_AFTER: String(WINDOW) }
    });
  const read = (
    task: {
      latestTerminalRunId?: string | null;
      activeRunId?: string;
      [key: string]: unknown;
    } = {},
    row: object = {},
    ...others: object[]
  ) => {
    // A completed run is also the newest one unless a case says otherwise.
    const latest = task.latestTerminalRunId ?? w.reply.childRunId;
    if (task.activeRunId)
      h.t3.change(w.child, { activeRunId: task.activeRunId });
    else h.t3.change(w.child, { activeRunId: null, latestRunId: latest });
    return h.ok(
      run({
        task: { ...done, ...task },
        rows: [{ ...idle, latestRunId: latest, ...row }, ...others]
      })
    );
  };
  const say = (value: object, runId?: string) =>
    h.t3.say(
      w.child,
      'Done.\n\n' + block({ assignment: w.id, ...value }),
      runId
    );
  return { ...h, h, w, done, idle, run, read, say };
}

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
    // A lock wake has rows only, and a missing row proves nothing.
    assert.equal(s.ok(s.run({ rows: [s.idle] })).state, 'working');
    assert.equal(s.ok(s.run({ task: s.done, rows: [] })).state, 'working');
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
    const old = { updatedAt: ago(WINDOW + 60) };
    s.t3.change(s.w.child, old);
    assert.equal(s.read(running, old).reason, 'silent');
    assert.equal(
      s.read(running, { updatedAt: ago(WINDOW - 60) }).state,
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

describe('what a result must contain', () => {
  const refined = {
    ...verdict,
    station: 'refine',
    outcome: 'awaitingWrite',
    branch: null,
    pr: null,
    head: null,
    round: null
  };
  const implemented = {
    ...verdict,
    station: 'implement',
    outcome: 'awaitingReview'
  };
  const decision = {
    version: 1,
    id: 'format',
    question: 'Which format?',
    options: [{ id: 'json', text: 'Use JSON.' }],
    recommended: 'json',
    dependsOn: [],
    status: 'answerable',
    target: { type: 'issue', ref: issue, revision: '2026-12-01T12:00:00Z' },
    answer: null
  };
  const asked = {
    ...refined,
    outcome: 'awaitingAnswers',
    recorded: 'awaitingApproval',
    questions: [decision]
  };
  const pendingWrite = { path: '/tmp/proposal', hash };

  for (const [use, good, bad] of [
    [
      'refine',
      [
        { ...asked, added: true },
        {
          ...asked,
          recorded: null,
          pendingWrite,
          questions: [
            { ...decision, target: { ...decision.target, proposal: hash } }
          ]
        },
        refined,
        { ...refined, pendingWrite: null },
        { ...refined, pendingWrite },
        { ...refined, outcome: 'error', pendingWrite }
      ],
      [
        { ...asked, round: 1 },
        { ...asked, outcome: 'accepted' },
        { ...asked, questions: [{ ...decision, recommended: 'csv' }] },
        { ...asked, questions: [{ ...decision, answer: { option: 'json' } }] },
        { ...refined, pendingWrite: false },
        { ...refined, pendingWrite: { path: '/tmp/proposal' } },
        {
          ...refined,
          pendingWrite: { ...pendingWrite, path: 'relative/path' }
        },
        { ...refined, pendingWrite: { ...pendingWrite, hash: 'no-hash' } },
        { ...refined, outcome: 'preview', pendingWrite }
      ]
    ],
    [
      'implement',
      [implemented, { ...implemented, pendingWrite: null }],
      [{ ...implemented, pendingWrite }]
    ],
    [
      'review',
      [{ ...verdict, pendingWrite: null }],
      [{ ...verdict, pendingWrite }]
    ]
  ] as const)
    it(`checks ${use} outcomes, decision records and pending writes`, () => {
      using s = started(
        use === 'review' ? review : { use, skill: use + '-issue' }
      );
      for (const [values, state] of [
        [good, 'result'],
        [bad, 'indeterminate']
      ] as const)
        for (const [i, value] of values.entries()) {
          const run = `run:${state}:ordinal:${i}`;
          s.say(value, run);
          const seen = s.read({ latestTerminalRunId: run });
          assert.equal(seen.state, state, JSON.stringify(value));
          if (state === 'result')
            assert.deepEqual(seen.result, { assignment: s.w.id, ...value });
          else assert.equal(seen.reason, 'malformed-result');
        }
    });

  it('leaves the shape of a phase result to its caller', () => {
    using s = started({ use: 'refine', phase: 'cross-check' });
    s.say({ findings: [] });
    assert.deepEqual(s.read().result, { assignment: s.w.id, findings: [] });
  });

  it('takes a private result from the owner-only record, never from the message', () => {
    using h = harness();
    const state = join(h.base, 'private-state');
    mkdirSync(state, { mode: 0o700 });
    chmodSync(state, 0o700);
    mkdirSync(join(h.base, 'templates'), { mode: 0o700 });
    const tool = join(h.base, 'templates/project-store.py');
    const binding = 'ab'.repeat(16);
    const answer = { mode: 'external', state, id: binding };
    writeFileSync(tool, `print('${JSON.stringify(answer)}')\n`, {
      mode: 0o600
    });
    const resolved = JSON.stringify(answer);
    const w = h.begin(
      {
        issue: 'local:7',
        private: true,
        storedOutput: true,
        prompt: undefined,
        project: { state, binding, tool },
        input: { brief: 'secret'.repeat(40_000) },
        phase: 'inspect'
      },
      'main',
      { resolved }
    );
    h.ok(h.call(w.child, ['accept', w.id, '0'], undefined, { resolved }));
    h.t3.say(w.child, block({ assignment: w.id }));
    h.t3.change(w.child, { activeRunId: null });
    // The arguments of every program the helper starts are visible to other users.
    const seen = join(h.base, 'arguments');
    const jq = execFileSync('sh', ['-c', 'command -v jq'], {
      encoding: 'utf8'
    }).trim();
    writeFileSync(
      join(h.base, 'bin/jq'),
      `#!/bin/sh\nprintf '%s\\n' "$@" >>'${seen}'\nexec '${jq}' "$@"\n`,
      { mode: 0o700 }
    );
    const read = () =>
      h.ok(
        spawnSync('sh', [script, 'worker-result', w.id], {
          cwd: h.clone,
          encoding: 'utf8',
          env: h.env,
          input: JSON.stringify({
            task: {
              taskId: w.reply.taskId,
              childThreadId: w.child,
              status: 'completed',
              workState: 'result_available',
              hasPendingChildRuns: false,
              latestTerminalRunId: w.reply.childRunId,
              latestTerminalStatus: 'completed',
              hasPendingQuestion: false,
              pendingApproval: null
            },
            rows: [
              {
                threadId: w.child,
                parentThreadId: 'main',
                status: 'completed',
                waitingForInput: false,
                latestRunId: w.reply.childRunId,
                updatedAt: ago(0),
                pendingBackgroundTasks: []
              }
            ]
          })
        })
      );
    assert.equal(read().reason, 'missing-result');
    h.ok(h.call(w.child, ['result', w.id], { found: 'secret' }));
    assert.deepEqual(read().result, { found: 'secret' });
    const shown = readFileSync(seen, 'utf8');
    for (const value of ['secret', binding, state, h.clone])
      assert.ok(!shown.includes(value));
  });
});
