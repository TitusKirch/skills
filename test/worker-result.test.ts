// What a coordinator may believe about a worker. T3's status, thread rows and last message are
// recorded shapes. A wrong "result" here lands unreviewed work, a wrong "silent" abandons a live one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { chmodSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';

import { authorization } from './fixtures/t3.ts';
import { granted, hash, linked } from './fixtures/placement.ts';
import {
  ago,
  verdict,
  review,
  block,
  started,
  completion
} from './fixtures/worker-result.ts';
import { ROOT, checkoutRuntime } from './helpers.ts';

describe('when a worker counts as finished', () => {
  it('rejects a stale station or publication verdict from an assessment', () => {
    const station = 'triage';
    using s = started({
      use: station,
      skill: 'triage-issue',
      authorization: { ...authorization, uses: [station] }
    });
    const result = {
      ...verdict,
      station,
      outcome: 'complete',
      head: null,
      branch: null,
      pr: null,
      round: null
    };
    s.say(result);
    assert.equal(s.read().state, 'result');
    let turn = 1;
    for (const change of [
      { station: 'refine' },
      { outcome: 'accepted' },
      { head: verdict.head },
      { recorded: 'awaitingApproval' }
    ]) {
      const latestTerminalRunId = 'run:triage:ordinal:' + ++turn;
      s.say({ ...result, ...change }, latestTerminalRunId);
      assert.equal(s.read({ latestTerminalRunId }).reason, 'malformed-result');
    }
  });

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

  it('resolves a sparse listing only with positive evidence from the same worker', () => {
    using s = started();
    s.say(verdict);
    const complete = s.read();
    const detail = { pendingBackgroundTasks: [] };
    for (const row of [
      s.sparse,
      ...Object.keys(s.sparse).map((key) => ({ [key]: undefined }))
    ])
      assert.deepEqual(s.reading(detail, {}, row), complete);
    for (const missing of [
      'pendingBackgroundTasks',
      'pendingRequestCount',
      'activeRunId',
      'latestRunId'
    ])
      assert.equal(
        s.reading({ ...detail, [missing]: undefined }, {}, s.sparse).state,
        'working',
        missing
      );
    const newer = 'run:newer:ordinal:2';
    assert.equal(
      s.reading({ ...detail, latestRunId: newer }, {}, s.sparse).state,
      'working'
    );
    assert.equal(
      s.reading(detail, {}, { ...s.sparse, latestRunId: newer }).state,
      'working'
    );
    const busy = {
      pendingBackgroundTasks: [{ taskId: 'shell', kind: 'command' }]
    };
    assert.equal(s.reading(busy).state, 'working');
    assert.equal(s.reading(detail, {}, busy).state, 'working');
    assert.equal(
      s.reading({ ...detail, pendingRequestCount: 1 }, {}, s.sparse).reason,
      'waiting-for-input'
    );
  });

  it('checks sparse descendants in any order and ignores unrelated threads', () => {
    using s = started();
    s.say(verdict);
    const complete = s.read();
    const child = { ...s.idle, threadId: 'child', parentThreadId: s.w.child };
    const grandchild = {
      ...child,
      ...s.sparse,
      threadId: 'grandchild',
      parentThreadId: 'child'
    };
    const other = { ...grandchild, threadId: 'other', parentThreadId: 'main' };
    const rows = [grandchild, other, child];
    for (const known of [
      { status: 'running' },
      { pendingBackgroundTasks: [{ taskId: 'busy' }] },
      { waitingForInput: true }
    ]) {
      const seen = s.read({}, {}, child, { ...grandchild, ...known });
      assert.equal(
        seen.reason ?? seen.state,
        'waitingForInput' in known ? 'waiting-for-input' : 'working'
      );
    }
    const read = (detail: object) => {
      s.t3.root(grandchild.threadId, {
        ...grandchild,
        activeRunId: null,
        pendingRequestCount: 0,
        ...detail
      });
      return s.read({}, {}, ...rows);
    };
    const idle = { pendingBackgroundTasks: [] };
    const run = () => s.run({ task: s.done, rows: [s.idle, ...rows] });
    s.held(run(), /no longer available/);
    assert.deepEqual(read(idle), complete);
    assert.equal(read({}).state, 'working');
    assert.equal(
      read({ ...idle, pendingRequestCount: 1 }).reason,
      'waiting-for-input'
    );
    assert.equal(
      read({ pendingBackgroundTasks: [{ taskId: 'command' }] }).state,
      'working'
    );
    assert.equal(read({ ...idle, activeRunId: 'newer' }).state, 'working');
    const changed = {
      ...grandchild,
      latestRunId: 'old',
      pendingBackgroundTasks: []
    };
    s.t3.root(grandchild.threadId, {
      ...child,
      ...idle,
      threadId: grandchild.threadId,
      activeRunId: null
    });
    assert.equal(s.read({}, {}, child, changed).state, 'working');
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

  it('reads a phase without its own lock type even when it names a ref', () => {
    using s = started({ use: 'maintenance', phase: 'docs' });
    s.say({ step: 'docs' });
    assert.equal(s.read().state, 'result');
  });
});

describe('a maintenance worker that asks about its plan', () => {
  const skill = join(ROOT, 'skills/repo/maintain-repo');
  const recipe = readFileSync(join(skill, 'REFERENCE.md'), 'utf8')
    .split('# pass-asks:begin')[1]
    ?.split('# pass-asks:end')[0];
  const next = (reply: unknown, asked: string, unattended = '0') => {
    assert.ok(recipe, 'the recipe is gone');
    const run = spawnSync('sh', ['-c', recipe], {
      cwd: ROOT,
      encoding: 'utf8',
      env: {
        ...process.env,
        ...checkoutRuntime(skill),
        TITUSKIRCH_SKILLS_UNATTENDED: unattended,
        skill,
        reply: JSON.stringify(reply),
        asked
      }
    });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout.trim();
  };

  it('is answered by the operator, and any other silent worker still stops the pass', () => {
    using s = started({ use: 'maintenance', phase: 'update-deps' });
    // An older copy without a question tool ends its turn on the question.
    const run = 'run:asks:ordinal:2';
    s.t3.say(s.w.child, 'left-pad 1.1.0 → 1.3.0. Shall I apply this?', run);
    const ended = s.read({ latestTerminalRunId: run });
    const open = s.read({ latestTerminalRunId: run, hasPendingQuestion: true });
    for (const reply of [ended, open]) {
      assert.equal(next(reply, 'yes'), 'forward', reply.reason);
      assert.equal(next(reply, 'yes', '1'), 'hold', reply.reason);
      assert.equal(next(reply, 'no'), 'stop', reply.reason);
    }
    for (const status of ['failed', 'cancelled'])
      assert.equal(
        next(s.read({ latestTerminalStatus: status }), 'yes'),
        'stop',
        status
      );
    s.say({ step: 'update-deps' }, 'run:done:ordinal:3');
    const done = s.read({ latestTerminalRunId: 'run:done:ordinal:3' });
    assert.equal(next(done, 'no'), 'result');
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

it('checks the actual transferred bytes, target and terminal run before releasing an artifact', () => {
  using h = linked();
  const g = granted(h);
  const w = g.launch();
  h.ok(h.call('main', ['receipt', w.id], w.reply));
  h.ok(h.accept(w.id, w.child));
  const s = completion(h, w);
  // Refreshes belong to the coordinator. They cannot prove target activity.
  const old = { updatedAt: ago(700), status: 'running' };
  h.t3.change(w.child, old);
  assert.equal(
    s.read({ status: 'running', workState: 'running' }, old).reason,
    'silent'
  );
  const payload = Buffer.from([0, 0xff, 0x7f, 10]);
  const result = { placement: g.placement.binding, artifact: hash(payload) };
  const path = join(g.vault, w.id + '.artifact');
  s.say(result);
  assert.equal(s.read().state, 'indeterminate');
  writeFileSync(path, 'old work', { mode: 0o600 });
  assert.equal(s.read().state, 'indeterminate');
  writeFileSync(path, payload);
  chmodSync(path, 0o644);
  assert.equal(s.read().state, 'indeterminate');
  chmodSync(path, 0o600);
  assert.equal(s.reading({ worktreePath: h.clone }).state, 'indeterminate');
  assert.equal(
    s.reading({ worktreePath: w.cwd, environmentId: 'other' }).state,
    'indeterminate'
  );
  assert.equal(
    s.reading({ environmentId: 'west' }, { hasPendingChildRuns: true }).state,
    'working'
  );
  s.say({ ...result, placement: 'previous attempt' }, w.reply.childRunId);
  assert.equal(s.read().state, 'indeterminate');
  s.say(result, w.reply.childRunId);
  assert.deepEqual(s.read().result, { assignment: w.id, ...result });
  assert.equal(s.read({ childRunId: 'different' }).state, 'indeterminate');
  for (const row of [
    { environmentId: 'east' },
    { projectId: 'other-project' },
    { worktreePath: h.clone },
    { relationshipToParent: 'fork' }
  ])
    assert.equal(s.read({}, row).state, 'indeterminate');
  s.say(result, 'later');
  assert.equal(s.read({ latestTerminalRunId: 'later' }).state, 'indeterminate');
});
