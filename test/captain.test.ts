import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { harness } from './fixtures/t3.ts';
import { ROOT } from './helpers.ts';

const captain = join(ROOT, 'skills/work/captain');

function index(cwd: string) {
  let version = 0;
  return (op: string, fields: object = {}) => {
    const reply = JSON.parse(
      execFileSync('python3', ['-I', join(captain, 'templates/index.py')], {
        cwd,
        input: JSON.stringify({
          task: 'task-a',
          version,
          op,
          supervisor: 'lock-a',
          ...fields
        }),
        encoding: 'utf8'
      })
    );
    version = reply.version;
    return reply;
  };
}

test('restart and duplicate completion cannot replace a watcher while its child owns a claim', () => {
  using h = harness();
  const send = index(h.clone);
  const role = 'implement';
  send('begin', { roles: [role], owner: 'main', now: 1 });
  const start = { role, attempt: 'a' };
  assert.equal(send('start', start).action, 'reserve');
  const bound = { ...start, assignment: 'first', thread: 'thread-a' };
  send('bind', bound);
  send('child', { ...bound, eligible: true, id: 'unit' });
  const restart = index(h.launch);
  assert.deepEqual(restart('status').roles[role].children, ['unit']);
  const done = { ...bound, state: 'failed', settled: true, reclaimed: true };
  for (const deliver of [restart, send]) {
    assert.equal(deliver('finish', done).action, 'hold');
    assert.equal(deliver('start', { role, attempt: 'b' }).action, 'hold');
  }
  restart('status');
  restart('release', { ...bound, id: 'unit', settled: true });
  assert.equal(restart('finish', done).action, 'settled');
  assert.equal(restart('start', { role, attempt: 'b' }).action, 'reserve');
  assert.equal(restart('finish', done).action, 'hold');
});

test('route only selected returns, keep review independent and pause new admissions', () => {
  using h = harness();
  const send = index(h.clone);
  send('begin', { roles: ['implement', 'review'], owner: 'main', now: 1 });
  assert.equal(send('route', { outcome: 'awaitingReview' }).action, 'review');
  assert.equal(
    send('route', { outcome: 'changesRequested' }).action,
    'implement'
  );
  assert.equal(send('route', { outcome: 'awaitingApproval' }).action, 'human');
  assert.equal(send('route', { outcome: 'needsTriage' }).action, 'excluded');
  const role = 'implement';
  const watcher = { role, attempt: 'a', assignment: 'one', thread: 'watcher' };
  send('start', watcher);
  send('bind', watcher);
  assert.equal(
    send('child', { ...watcher, id: 'one', eligible: false }).action,
    'hold'
  );
  assert.equal(
    send('child', { ...watcher, id: 'one', eligible: true }).action,
    'recorded'
  );
  send('pause', { role });
  assert.equal(
    send('child', { ...watcher, eligible: true, id: 'two' }).action,
    'hold'
  );
  assert.equal(
    send('release', { ...watcher, id: 'one', settled: true }).action,
    'released'
  );
  send('finish', { ...watcher, settled: true, state: 'work remaining' });
  assert.equal(send('start', { role, attempt: 'b' }).action, 'hold');
  send('resume', { role });
  const resumed = send('start', { role, attempt: 'b' });
  assert.equal(resumed.roles.implement.follows, 'one');
  assert.equal(
    send('bind', {
      ...watcher,
      attempt: 'b',
      assignment: 'two',
      thread: 'foreign'
    }).action,
    'hold'
  );
  assert.equal(
    send('bind', { ...watcher, attempt: 'b', assignment: 'two' }).action,
    'bound'
  );
});

test('health wakes respect wait evidence, cadence and ownership even after stop', () => {
  using h = harness();
  const send = index(h.clone);
  send('begin', {
    roles: ['review'],
    owner: 'main',
    now: 10,
    report: 20,
    health: 15
  });
  const wake = { id: 'wake-1', thread: 'main' };
  assert.equal(send('schedule', wake).action, 'saved');
  const tick = { ...wake, now: 20, deadline: 45, waitingUntil: 35 };
  assert.equal(send('tick', { ...tick, thread: 'foreign' }).action, 'hold');
  const early = send('tick', tick);
  assert.equal(early.action, 'waiting');
  assert.equal(early.next, 30);
  assert.equal(early.reportDue, false);
  assert.equal(send('tick', { ...tick, now: 30 }).reportDue, true);
  assert.equal(
    send('tick', { ...tick, now: 31, stale: true }).action,
    'reconcile'
  );
  assert.equal(send('tick', { ...tick, now: 36 }).action, 'inspect');
  assert.equal(send('stop').action, 'cleanup');
  assert.equal(send('tick', tick).action, 'hold');
  assert.equal(
    send('start', { role: 'review', attempt: 'late' }).action,
    'hold'
  );
  assert.equal(
    send('remove', { ...wake, id: 'outside', disabled: true }).action,
    'hold'
  );
  assert.equal(send('end', { clear: true }).action, 'hold');
  assert.equal(send('remove', { ...wake, disabled: true }).action, 'removed');
  assert.equal(send('end', { clear: true }).action, 'stopped');
});

test('quiet requires a post-wait recheck for all roles and continuous supervision stays live', () => {
  for (const continuous of [false, true]) {
    using h = harness();
    const send = index(h.clone);
    send('begin', { roles: ['implement'], owner: 'main', now: 1, continuous });
    const turn = {
      role: 'implement',
      attempt: 'a',
      assignment: 'one',
      thread: 'i'
    };
    send('start', turn);
    send('bind', turn);
    send('finish', { ...turn, state: 'quiescent', settled: true });
    assert.equal(send('quiet', { clear: true, waited: false }).action, 'hold');
    assert.equal(
      send('quiet', { clear: true, waited: true }).action,
      continuous ? 'watch' : 'cleanup'
    );
    if (!continuous)
      assert.equal(send('end', { clear: true }).action, 'quiescent');
  }
});

test('choose native operations independently and never replay uncertain effects', () => {
  using h = harness();
  const send = index(h.clone);
  const capabilities = { status: true, interaction: true, threads: true };
  const choose = (verified: object, uncertain: string[] = []) =>
    send('adapters', { verified, uncertain }).adapters;
  assert.deepEqual(choose({}), {
    threads: 't3',
    status: 't3',
    interaction: 't3'
  });
  assert.deepEqual(choose({ status: true }, ['threads']), {
    threads: 'hold',
    status: 'native',
    interaction: 't3'
  });
  assert.deepEqual(choose(capabilities), {
    threads: 'native',
    status: 'native',
    interaction: 'native'
  });
});

test('a guarded watcher starts a fresh issue worker and continues in its own project', () => {
  using h = harness();
  const role = 'implement';
  const queue = {
    issue: 'queue:implement',
    use: 'watch',
    skill: 'implement-issue-queue',
    phase: 'drain',
    authorization: {
      ...h.selection().authorization,
      uses: ['watch'],
      issues: ['queue:implement']
    },
    callers: [
      join(captain, 'REFERENCE.md'),
      join(captain, '../implement-issue-queue/SKILL.md'),
      h.reference
    ],
    nested: true,
    attempt: 'watch-a'
  };
  const send = index(h.clone);
  send('begin', { roles: [role], owner: 'main', now: 1 });
  assert.equal(
    send('start', { role, attempt: queue.attempt }).action,
    'reserve'
  );
  const w = h.begin(queue);
  h.ok(h.accept(w.id, w.child));
  const owner = {
    role,
    attempt: queue.attempt,
    assignment: w.id,
    thread: w.child
  };
  send('bind', owner);
  const unit = h.begin({ attempt: 'issue-a' }, w.child, {
    TITUSKIRCH_ASSIGNMENT: w.id
  });
  h.ok(h.accept(unit.id, unit.child));
  assert.equal(h.t3.get(unit.child).parentThreadId, w.child);
  assert.equal(h.t3.get(unit.child).projectId, h.t3.get('main').projectId);
  send('child', { ...owner, eligible: true, id: unit.id });
  for (const [worker, parent] of [
    [unit, w.child],
    [w, 'main']
  ] as const) {
    h.t3.change(worker.child, { activeRunId: null });
    h.ok(h.call(parent, ['settle', worker.id]));
  }
  send('release', { ...owner, id: unit.id, settled: true });
  send('finish', { ...owner, settled: true, state: 'work remaining' });
  const next = send('start', { role, attempt: 'watch-b' });
  const plan = h.preflight({
    ...queue,
    attempt: 'watch-b',
    follows: next.roles.implement.follows
  });
  const reply = h.t3.send(plan);
  assert.equal(reply.threadId, w.child);
  h.ok(h.call('main', ['receipt', plan.assignment], reply));
  h.ok(h.accept(plan.assignment, w.child));
});

test('overlapping queues share the last slot even across linked checkouts', async () => {
  using h = harness();
  const task = async (cwd: string, ...args: string[]) =>
    JSON.parse(
      (
        await promisify(execFile)(
          'sh',
          [join(ROOT, 'scripts/work-loop.sh'), 'task', ...args],
          { cwd }
        )
      ).stdout
    );
  await task(h.clone, 'begin', 'task-a');
  const now = Math.floor(Date.now() / 1000);
  const signal = { available: 3, observedAt: now, expiresAt: now + 60 };
  const reserve = (role: string, cwd: string) =>
    task(
      cwd,
      'reserve',
      'task-a',
      role,
      JSON.stringify({
        workers: [role],
        item: 'queue:' + role,
        deadline: now + 60,
        reconciled: true,
        needs: { cpu: 1, memory: 1, disk: 1, provider: 1 },
        telemetry: {
          cpu: signal,
          memory: signal,
          disk: signal,
          provider: signal
        }
      })
    ).then((row) => row.state);
  assert.deepEqual(
    await Promise.all([
      reserve('implement', h.clone),
      reserve('review', h.launch)
    ]),
    ['reserved', 'reserved']
  );
  assert.deepEqual(
    (
      await Promise.all([
        reserve('refine', h.clone),
        reserve('check-worker', h.launch)
      ])
    ).sort(),
    ['capacity', 'reserved']
  );
  const continued = await task(h.clone, 'continue', 'task-a');
  assert.equal(continued.outstanding.length, 3);
  assert.equal(continued.used, 0);
});
