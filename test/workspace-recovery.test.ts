import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { test } from 'node:test';
import { parallel, type Ticket } from './fixtures/workspace-overlap.ts';
import { assignments, observed, program } from './fixtures/workspace.ts';

test('restart before a receipt and cancellation keep both owners until the last command and charge settle', () => {
  using w = parallel(['left', 'right', 'later']);
  const auth = w.confirm(w.plan);
  const a: Ticket = w.call('begin', w.dispatch(auth, 0));
  w.start(auth, a);
  const b: Ticket = w.call('begin', w.dispatch(auth, 1, [a]));
  const sid = b.supervisor;
  const held = w.reserve(b);
  assert.equal(held.hold.state, 'reserved');
  w.call('entry', { ...auth, supervisor: sid, ledger: w.task(b, 'continue') });
  const restart = w.call('status', auth);
  assert.equal(restart.next, 'reconcile');
  assert.equal(restart.visits[sid].receipt, undefined);
  w.call('begin', w.dispatch(auth, 2, [a]), false);
  const both = { ...auth, ...w.clean, operator: true };
  w.call('unlock', both, false);
  w.call('cancel', { ...auth, reason: 'cancelled' });
  const live = observed(b);
  live.thread.activeRunId = live.receipt.run;
  w.call('receipt', { ...auth, supervisor: sid, ...live });
  w.call(
    'stop',
    { ...auth, supervisor: a.supervisor, thread: live.thread },
    false
  );
  assert.equal(
    w.call('stop', { ...auth, supervisor: sid, thread: live.thread }).task,
    live.receipt.task
  );
  w.call('begin', w.dispatch(auth, 2, [a, b]), false);
  const right = w.done(
    auth,
    b,
    { outcome: 'cancelled', used: b.used, reason: 'stopped before launch' },
    true
  );
  for (const change of [
    { commands: ['publish'] },
    { locks: ['tree'] },
    { charges: ['child'] },
    { workers: ['subtree'] },
    { exited: false },
    { ledger: held.hold },
    {
      thread: { ...right.thread, latestRunId: 'other' },
      status: { ...right.status, latestTerminalRunId: 'other' }
    }
  ])
    w.call('settle', { ...right, ...change }, false);
  w.call('settle', right);
  w.call('settle', right);
  w.call('finish', both, false);
  w.call('unlock', both, false);
  const missing = { ...w.done(auth, a), result: null };
  w.call('settle', { ...missing, exited: false }, false);
  assert.equal(w.call('settle', missing).used.starts, 1);
  for (const command of ['finish', 'unlock'])
    w.call(command, { ...both, commands: ['surviving publication'] }, false);
  const final = w.call('finish', both);
  assert.equal(final.reason, 'cancelled');
  assert.deepEqual(
    final.repositories.map((r: { outcome: string }) => r.outcome),
    ['unknown', 'cancelled', 'unreached']
  );
  assert.deepEqual(w.call('report', auth), final);
  assert.equal(w.call('settle', missing).used.starts, 1);
  w.call('settle', { ...missing, result: right.result }, false);
});

test('two coordinators racing for the remaining group create one intent and consume one task allowance', async () => {
  using w = parallel(['one', 'last', 'extra']);
  const auth = w.confirm(w.plan);
  const a: Ticket = w.call('begin', w.dispatch(auth, 0));
  w.start(auth, a);
  const next = w.dispatch(auth, 1, [a]);
  const attempt = () =>
    new Promise<number | null>((resolve, reject) => {
      const child = spawn('python3', ['-I', program, 'begin'], {
        cwd: w.cwd,
        env: w.env,
        stdio: ['pipe', 'ignore', 'ignore']
      });
      child.once('error', reject);
      child.once('close', resolve);
      child.stdin.end(JSON.stringify(next));
    });
  assert.deepEqual((await Promise.all([attempt(), attempt()])).sort(), [0, 1]);
  const held = w.call('status', auth);
  assert.equal(Object.keys(held.visits).length, 2);
  const sid = Object.keys(held.visits).find((s) => s !== a.supervisor)!;
  const b: Ticket = held.visits[sid].entry;
  assert.equal(b.repo, w.pre[1]!.repo);
  w.start(auth, b);
  const key = { ...auth, supervisor: sid };
  const reread = w.call('entry', { ...key, ledger: w.task(b, 'continue') });
  assert.equal(reread.item, b.repo + '#1');
  const smaller = w.call('narrow', {
    ...auth,
    operator: true,
    repo: a.repo,
    limits: { starts: 0 }
  });
  assert.deepEqual(smaller.notify, [a.supervisor]);
  w.call(
    'entry',
    { ...auth, supervisor: a.supervisor, ledger: w.task(a, 'continue') },
    false
  );
  assert.equal(
    w.call('entry', { ...key, ledger: w.task(b, 'continue') }).supervisor,
    sid
  );
  w.call('narrow', { ...auth, operator: true, slotLimit: 1 });
  w.call('entry', { ...key, ledger: w.task(b, 'continue') }, false);
  w.call('begin', w.dispatch(auth, 2, [a, b]), false);
  w.call('settle', w.done(auth, a));
  w.call('settle', w.done(auth, b));
  assert.equal(w.call('finish', { ...auth, ...w.clean }).totals.quiet, 2);
});

test('a late yield retains the confirmed order and the original task after a peer yielded first', () => {
  using w = parallel(['one', 'two']);
  const auth = w.confirm(w.plan);
  const a: Ticket = w.call('begin', w.dispatch(auth, 0));
  w.start(auth, a);
  const b: Ticket = w.call('begin', w.dispatch(auth, 1, [a]));
  w.start(auth, b);
  for (const e of [b, a])
    w.call(
      'settle',
      w.done(auth, e, { outcome: 'yield', remaining: ['next'] })
    );
  const status = w.call('status', auth);
  assert.deepEqual(
    status.queue.map((q: Ticket) => q.repo),
    [a.repo, b.repo]
  );
  const again = w.call('begin', {
    ...w.dispatch(auth, 0),
    first: ['next-child'],
    pre: status.queue[0].pre
  });
  assert.equal(again.task, a.task);
  assert.equal(again.deadline, a.deadline);
  assert.equal(again.used.starts, 1);
});

test('a lost workspace receipt cannot erase a guard start, even with clear ledgers', () => {
  using w = parallel(['live', 'other']);
  const auth = w.confirm(w.plan);
  const e: Ticket = w.call('begin', w.dispatch(auth));
  const { hold } = w.reserve(e);
  const key = { ...auth, supervisor: e.supervisor };
  w.call('entry', { ...key, ledger: hold });
  const { receipt } = observed(e);
  const guard = assignments.get(receipt.assignment)!;
  const absent = {
    ...key,
    ...w.clean,
    notStarted: true,
    absence: 'no local launch reply',
    ledger: w.settle(e, true)
  };
  w.call('absent', absent, false);
  assert.equal(w.call('status', auth).next, 'reconcile');
  Object.assign(guard, { accepted: null, receipt: null, revoked: 1 });
  w.call('absent', absent, false);
  Object.assign(guard, { settled: 1, terminal: [null, 'noStart'] });
  const answer = w.call('absent', absent);
  assert.equal(answer.outcome, 'skipped');
  assert.deepEqual(w.call('absent', absent), answer);
  assert.equal(w.call('status', auth).ready, w.pre[1]!.repo);
});
