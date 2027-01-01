import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import { test } from 'node:test';
import { approval, dry, harness, issue, paid } from './fixtures/t3.ts';
import { ROOT } from './helpers.ts';

const captain = join(ROOT, 'skills/work/captain');
const indexArgs = ['-I', join(captain, 'templates/index.py')];
const run = { task: 'task-a', supervisor: 'lock-a' };

function index(cwd: string) {
  let version = 0;
  return (op: string, fields: object = {}) => {
    const reply = JSON.parse(
      execFileSync('python3', indexArgs, {
        cwd,
        input: JSON.stringify({
          ...run,
          version,
          op,
          ...fields
        }),
        encoding: 'utf8'
      })
    );
    version = reply.version;
    return reply;
  };
}

function watcher(h: ReturnType<typeof harness>, attempt: string) {
  return {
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
    attempt
  };
}

function taskCommands({ clone, env }: ReturnType<typeof harness>) {
  const task = async (cwd: string, ...args: string[]) =>
    JSON.parse(
      (
        await promisify(execFile)(
          'sh',
          [join(ROOT, 'scripts/work-loop.sh'), 'task', ...args],
          { cwd, env }
        )
      ).stdout
    );

  function finish(id: string, assignment: string, outcome: string) {
    return task(
      clone,
      'finish',
      'task-a',
      id,
      outcome,
      JSON.stringify([{ id, state: 'ended', proof: assignment }])
    );
  }

  return { task, finish };
}

function reservation(id: string, fields: object = {}) {
  const now = Math.floor(Date.now() / 1000);
  const signal = { available: 3, observedAt: now, expiresAt: now + 60 };
  return JSON.stringify({
    workers: [id],
    deadline: now + 60,
    reconciled: true,
    needs: { cpu: 1, memory: 1, disk: 1, provider: 1 },
    telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal },
    ...fields
  });
}

test('a started watcher that exits before bind stays charged and can settle during cleanup', async () => {
  using h = harness();
  const { task, finish } = taskCommands(h);
  const send = index(h.clone);
  const role = 'implement';
  send('begin', { roles: [role], owner: 'main', now: 1 });
  const first = { role, attempt: 'a', settled: true };
  send('start', first);
  assert.equal(send('abort', { ...first, noStart: true }).action, 'released');
  const launch = { role, attempt: 'b' };
  assert.equal(send('start', launch).action, 'reserve');
  const limited = {
    ...watcher(h, launch.attempt),
    ...paid,
    paid: { ...approval, uses: ['watch'], limit: { starts: 1 } }
  };
  await task(h.clone, 'begin', 'task-a');
  const reserved = await task(
    h.clone,
    'reserve',
    'task-a',
    launch.attempt,
    reservation(launch.attempt, { item: limited.issue })
  );
  assert.equal(reserved.state, 'reserved');
  const plan = h.preflight(limited);
  const receipt = h.t3.start(plan, 'main');
  const thread = receipt.childThreadId;
  h.held(h.accept(plan.assignment, thread), /no launch receipt/);
  h.t3.change(thread, { activeRunId: null });
  h.ok(h.call('main', ['receipt', plan.assignment], receipt));
  const failed = {
    ...launch,
    assignment: plan.assignment,
    thread,
    state: 'failed',
    exited: true,
    settled: true,
    reclaimed: true
  };
  assert.equal(send('abort', { ...failed, noStart: false }).action, 'hold');
  for (const missing of ['exited', 'settled', 'reclaimed']) {
    assert.equal(
      send('finish', { ...failed, [missing]: false }).action,
      'hold'
    );
  }
  assert.equal(
    send('finish', { ...failed, state: 'quiescent' }).action,
    'hold'
  );
  assert.equal(send('finish', { ...failed, attempt: 'a' }).action, 'hold');
  assert.equal(send('start', { role, attempt: 'c' }).action, 'hold');
  assert.equal(send('stop').action, 'cleanup');
  assert.equal(send('end', { clear: true }).action, 'hold');
  h.ok(h.call('main', ['settle', plan.assignment]));
  await finish(launch.attempt, plan.assignment, 'error');
  assert.equal(send('finish', failed).action, 'settled');
  assert.deepEqual((await task(h.clone, 'continue', 'task-a')).outstanding, []);
  h.held(dry(h, { ...limited, attempt: 'c' }), /all approved starts are used/);
  assert.equal(send('end', { clear: true }).action, 'stopped');
});

test('duplicate completion races restart across worktrees without a second launch or charge', async () => {
  using h = harness();
  const { task, finish } = taskCommands(h);
  const role = 'implement';
  const send = index(h.clone);
  send('begin', { roles: [role], owner: 'main', now: 1 });
  await task(h.clone, 'begin', 'task-a');
  const lock = (op: string, ...args: string[]) =>
    spawnSync('sh', [join(ROOT, 'scripts/worklock.sh'), op, ...args], {
      cwd: h.clone,
      encoding: 'utf8'
    });
  const launch = async (cwd: string, attempt: string, retry?: object) => {
    const queue = watcher(h, attempt);
    h.ok(dry(h, queue));
    const request = reservation(attempt, { item: queue.issue, retry });
    assert.equal(
      (await task(cwd, 'reserve', 'task-a', attempt, request)).state,
      'reserved'
    );
    const w = h.begin(queue, 'main', {}, cwd);
    h.ok(h.accept(w.id, w.child));
    assert.equal(lock('acquire', role, attempt).status, 0);
    const owner = { role, attempt, assignment: w.id, thread: w.child };
    const bind = index(cwd);
    bind('status');
    assert.equal(bind('bind', owner).action, 'bound');
    return owner;
  };
  assert.equal(send('start', { role, attempt: 'watch-a' }).action, 'reserve');
  const owner = await launch(h.clone, 'watch-a');
  const id = 'issue-a';
  send('status');
  assert.equal(
    send('child', { ...owner, eligible: true, id }).action,
    'recorded'
  );
  const admission = await task(
    h.clone,
    'admit',
    'task-a',
    id,
    role,
    issue,
    'rev',
    'drain-a',
    '[]',
    reservation(id)
  );
  assert.equal(admission.state, 'admitted');
  const unit = h.begin({ attempt: id }, owner.thread, {
    TITUSKIRCH_ASSIGNMENT: owner.assignment
  });
  h.ok(h.accept(unit.id, unit.child));
  const claim = 'implement:825';
  assert.equal(lock('acquire', claim, id, '825').status, 0);
  assert.equal(lock('heartbeat', claim, id, '825', '701:702').status, 0);
  h.t3.change(owner.thread, { activeRunId: null });

  const done = {
    op: 'finish',
    ...owner,
    state: 'failed',
    settled: true,
    reclaimed: true
  };
  const retry = { op: 'start', role, attempt: 'retry' };
  const race = async (
    left: typeof done | typeof retry,
    right: typeof done | typeof retry
  ) => {
    const version = index(h.launch)('status').version;
    const submit = async (cwd: string, event: typeof left) => {
      const child = promisify(execFile)('python3', indexArgs, { cwd });
      child.child.stdin!.end(JSON.stringify({ ...run, version, ...event }));
      const { action } = JSON.parse((await child).stdout);
      if (action === 'reserve') {
        await launch(cwd, event.attempt, {
          id: owner.attempt,
          authorized: true,
          evidence: 'claim returned and drain reclaimed'
        });
      }
      return action;
    };
    return Promise.all([submit(h.clone, left), submit(h.launch, right)]);
  };
  const active = () =>
    h
      .ok(h.call('main', ['status']))
      .assignments.map((a: { receipt: { thread: string } }) => a.receipt.thread)
      .sort();
  assert.deepEqual(index(h.launch)('status').roles[role].children, [id]);
  assert.equal(send('finish', done).action, 'hold');
  assert.deepEqual(await race(done, retry), ['hold', 'hold']);
  const held = lock('judge', claim);
  assert.equal(held.status, 10);
  assert.match(held.stdout, /^run=issue-a$/m);
  assert.match(held.stdout, /^claim=701:702$/m);
  assert.deepEqual(active(), [owner.thread, unit.child].sort());
  const live = await task(h.launch, 'continue', 'task-a');
  assert.equal(live.used, 1);
  assert.deepEqual(
    live.outstanding.map((row: { id: string }) => row.id).sort(),
    [id, owner.attempt]
  );

  assert.equal(lock('release', claim, id).status, 0);
  assert.equal(lock('judge', claim).status, 0);
  h.t3.change(unit.child, { activeRunId: null });
  for (const [parent, assignment, attempt, outcome] of [
    [owner.thread, unit.id, id, 'complete'],
    ['main', owner.assignment, owner.attempt, 'error']
  ] as const) {
    h.ok(h.call(parent, ['settle', assignment]));
    await finish(attempt, assignment, outcome);
  }
  assert.equal(lock('release', role, owner.attempt).status, 0);
  assert.equal(
    send('release', { ...owner, id, settled: true }).action,
    'released'
  );
  assert.deepEqual((await race(done, done)).sort(), ['hold', 'settled']);
  assert.deepEqual(
    (await race(retry, { ...retry, attempt: 'other-retry' })).sort(),
    ['hold', 'reserve']
  );
  const replacement = send('status').roles[role];
  assert.notEqual(replacement.thread, owner.thread);
  assert.equal(lock('heartbeat', role, replacement.attempt).status, 0);
  assert.deepEqual(active(), [replacement.thread]);
  const recovered = await task(h.clone, 'continue', 'task-a');
  assert.equal(recovered.used, 1);
  assert.deepEqual(
    recovered.outstanding.map((row: { id: string }) => row.id),
    [replacement.attempt]
  );
  assert.equal(send('finish', done).action, 'hold');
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
  const queue = watcher(h, 'watch-a');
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
  const { task } = taskCommands(h);
  await task(h.clone, 'begin', 'task-a');
  const reserve = (role: string, cwd: string) =>
    task(
      cwd,
      'reserve',
      'task-a',
      role,
      reservation(role, { item: 'queue:' + role })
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
