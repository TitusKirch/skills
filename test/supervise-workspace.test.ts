import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  world,
  observed,
  completion,
  type Visit
} from './fixtures/workspace.ts';

test('a coordinator interrupted before its receipt cannot dispatch a second supervisor', () => {
  using w = world();
  const auth = w.confirm();
  const ticket = w.call('begin', w.dispatch(auth));
  assert.equal(ticket.repo, 'github:team/work');
  assert.equal(ticket.kind, 'supervisor');
  assert.match(w.call('begin', w.dispatch(auth), false), /unresolved/);
  const resumed = w.call('status', auth);
  assert.deepEqual(resumed.intent, ticket);
  assert.equal(resumed.intent.used.starts, 0);
});

test('a survivor and unresolved child retain their turn until a checked settlement', () => {
  using w = world(['one', 'two']);
  const auth = w.confirm(),
    call = w.call;
  const a: Visit = call('begin', w.dispatch(auth));
  const { receipt, thread: get } = observed(a);
  const live = { ...get, activeRunId: receipt.run };
  const seen = { ...auth, receipt, thread: live };
  call('receipt', { ...seen, receipt: { ...receipt, thread: 'other' } }, false);
  call(
    'receipt',
    { ...seen, thread: { ...live, parentThreadId: 'other' } },
    false
  );
  call('receipt', seen);
  const b = { ...auth, ...completion(a) };
  call('settle', { ...b, workers: ['t88'] }, false);
  call('settle', { ...b, locks: ['tree'] }, false);
  call('settle', { ...b, thread: live }, false);
  call('settle', { ...b, charges: ['unresolved'] }, false);
  call('begin', w.dispatch(auth, 1), false);
  assert.equal(call('status', auth).receipt.thread, receipt.thread);
  const outcome = call('settle', b);
  assert.equal(outcome.outcome, 'quiet');
  call('settle', b, false);
  call('begin', w.dispatch(auth), false);
  assert.equal(call('begin', w.dispatch(auth, 1)).repo, 'github:team/two');
});

test('a visit settles only on its own assignment and a run that really completed', () => {
  using w = world(['one', 'two']);
  const auth = w.confirm(),
    call = w.call;
  const mine: Visit = call('begin', w.dispatch(auth));
  const { receipt, thread } = observed(mine);
  const first = {
    ...auth,
    receipt,
    thread: { ...thread, activeRunId: receipt.run }
  };
  // Another visit's launch from the same coordinator, and a run nobody recorded.
  const other = observed({ ...mine, supervisor: 'someone-else' });
  call('receipt', { ...auth, ...other }, false);
  call('receipt', { ...first, receipt: { ...receipt, run: 'run:x' } }, false);
  call('receipt', first);
  const end = { ...auth, ...completion(mine) };
  const { assignment, ...anonymous } = end.result;
  const foreign = { ...end.result, assignment: other.receipt.assignment };
  call('settle', { ...end, result: foreign }, false);
  call('settle', { ...end, result: anonymous }, false);
  // A newer run on the thread makes the completed snapshot old. That run may be the reported one.
  const newer = { ...end.thread, latestRunId: 'run:later:ordinal:2' };
  call('settle', { ...end, thread: newer }, false);
  // A stopped task keeps its state even when a later run on the thread completes.
  const stopped = { ...end, status: { ...end.status, status: 'interrupted' } };
  call('settle', stopped, false);
  assert.equal(call('status', auth).receipt.assignment, assignment);
  assert.equal(call('settle', { ...stopped, result: null }).outcome, 'unknown');
  call('settle', end, false);
});

test('one pass for each repository precedes a second admission from a long queue', () => {
  using w = world(['long', 'short', 'last']);
  const auth = w.confirm(),
    call = w.call;
  const turns: Visit[] = [];
  for (const i of [0, 1, 2, 0]) {
    const d = w.dispatch(auth, i);
    const c = call('status', auth).queue[0];
    const a: Visit = call('begin', {
      ...d,
      pre: { ...d.pre, used: c.pre.used }
    });
    turns.push(a);
    const { receipt, thread: seen } = observed(a);
    call('receipt', {
      ...auth,
      receipt,
      thread: { ...seen, activeRunId: receipt.run }
    });
    const more = turns.length === 1;
    call('settle', {
      ...auth,
      ...completion(
        a,
        more
          ? { outcome: 'yield', remaining: ['next'], reason: 'eligible' }
          : {}
      )
    });
  }
  assert.deepEqual(
    turns.map((t) => t.repo),
    [
      'github:team/long',
      'github:team/short',
      'github:team/last',
      'github:team/long'
    ]
  );
  assert.equal(turns[0]!.task, turns[3]!.task);
  assert.notEqual(turns[0]!.supervisor, turns[3]!.supervisor);
  assert.equal(turns[3]!.used.starts, 1);
  assert.ok(turns[3]!.used.seconds >= 1);
  assert.equal(call('status', auth).queue.length, 0);
});
