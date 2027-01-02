import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parallel, type Ticket } from './fixtures/workspace-overlap.ts';
import { completion, observed } from './fixtures/workspace.ts';

test('insufficient or stale capacity never fills the workspace with supervisors waiting for children', () => {
  using w = parallel(['work', 'peer']);
  const auth = w.confirm(w.plan);
  const a = w.dispatch(auth, 0);
  for (const signal of [
    { available: 1 },
    { available: 'unreported' },
    { available: null },
    { failed: true },
    { expiresAt: 1 },
    { conflict: true },
    { pressure: true },
    { retryAt: w.preview.until }
  ])
    w.call('begin', { ...a, capacity: { ...a.capacity, ...signal } }, false);
  assert.deepEqual(w.call('status', auth).visits, {});
  const first: Ticket = w.call('begin', a);
  w.start(auth, first);
  const b = w.dispatch(auth, 1, [first]);
  const capacity = w.capacity(3);
  const waiting = w.call('status', { ...auth, capacity });
  assert.equal(waiting.next, 'reconcile');
  assert.match(waiting.waiting[b.repo], /capacity.*settle|refresh/);
  w.call('begin', { ...b, capacity }, false);
  w.call('begin', { ...b, capacity: null }, false);
  w.call('begin', w.sequential(auth, 1), false);
  const expired = {
    ...b,
    source: {
      ...w.source,
      tags: {
        ...w.source.tags,
        [first.path]: { path: first.path, status: 0, frozen: true }
      }
    }
  };
  w.call('begin', expired, false);
  const thread = b.live[first.supervisor];
  for (const change of [
    { activeRunId: null },
    { latestRunId: 'new' },
    { threadId: 'peer' },
    { parentThreadId: 'other' },
    { projectId: 'elsewhere' }
  ])
    w.call(
      'begin',
      { ...b, live: { [first.supervisor]: { ...thread, ...change } } },
      false
    );
  const fresh = w.call('begin', b);
  assert.equal(fresh.repo, b.repo);
});

test('missing independence permits one ordinary turn and cannot silently enable peers', () => {
  using w = parallel(['legacy', 'peer']);
  const plan = {
    ...w.plan,
    choices: w.choices.map(({ pre, ...c }, i) =>
      i
        ? { ...c, pre }
        : { ...c, pre: { ...pre, targets: undefined, after: undefined } }
    )
  };
  const auth = w.confirm(plan);
  const input = { ...w.sequential(auth), pre: plan.choices[0]!.pre };
  const solo = w.call('begin', input);
  w.call('receipt', {
    ...auth,
    supervisor: solo.supervisor,
    ...observed(solo)
  });
  w.call('begin', w.dispatch(auth, 1, [solo]), false);
  w.call('settle', { ...auth, ...completion(solo) });
  assert.equal(w.call('begin', w.dispatch(auth, 1)).repo, w.pre[1]!.repo);
});

test('a queued delivery keeps a shared target until the exact submission is read back', () => {
  using w = parallel(['submit', 'shared', 'free']);
  const target = 'github.com/team/shared';
  const delivery = {
    provider: 'github',
    target,
    branch: 'dev',
    default: 'main',
    destination: w.pre[0]!.destination
  };
  Object.assign(w.choices[0]!, {
    actions: ['implement', 'merge-dev'],
    merges: ['12'],
    delivery
  });
  const auth = w.confirm(w.plan);
  const a: Ticket = w.call('begin', w.dispatch(auth, 0));
  w.start(auth, a);
  w.call(
    'settle',
    w.done(auth, a, {
      outcome: 'blocked',
      reason: 'merge queued',
      queued: ['12'],
      remaining: ['12'],
      decisions: ['confirm landing']
    })
  );
  const status = w.call('status', auth);
  assert.equal(status.ready, w.pre[2]!.repo);
  w.call('begin', w.dispatch(auth, 1), false);
  const peer = w.call('begin', w.dispatch(auth, 2));
  w.start(auth, peer);
  const proof = {
    ...auth,
    repo: a.repo,
    task: a.task,
    supervisor: a.supervisor,
    destination: delivery.destination,
    issue: '12',
    evidence: 'verified merge'
  };
  w.call('landed', { ...proof, supervisor: peer.supervisor }, false);
  w.call('landed', proof);
  assert.equal(
    w.call('begin', w.dispatch(auth, 1, [peer])).repo,
    w.pre[1]!.repo
  );
  assert.equal(w.call('report', auth).totals.merged, 1);
});

test('a visit too wide for current capacity keeps its turn while a smaller independent one fits', () => {
  using w = parallel(['pair', 'small', 'other'], 3);
  Object.assign(w.pre[0]!, { next: 'refine', group: 2 });
  w.choices[0]!.actions = ['refine'];
  const auth = w.confirm(w.plan);
  const capacity = w.capacity(2);
  assert.equal(w.call('status', { ...auth, capacity }).ready, w.pre[1]!.repo);
  w.call('begin', { ...w.dispatch(auth, 0), first: ['one'] }, false);
  const small: Ticket = w.call('begin', { ...w.dispatch(auth, 1), capacity });
  w.start(auth, small);
  w.call('settle', w.done(auth, small));
  const pair = w.call('begin', {
    ...w.dispatch(auth, 0),
    first: ['one', 'two']
  });
  assert.equal(pair.repo, w.pre[0]!.repo);
});

test('a fresh refinement pair leaves two slots for a smaller visit without losing its turn', () => {
  using w = parallel(['review', 'small'], 3);
  const c = w.choices[0]!;
  Object.assign(c.pre!, { next: 'review', group: 2 });
  c.actions = ['review'];
  w.call('preview', w.plan, false);
  c.actions.push('refine');
  const auth = w.confirm(w.plan);
  const capacity = w.capacity(2);
  const next = {
    ...w.dispatch(auth),
    pre: { ...c.pre, next: 'refine' },
    first: ['one', 'two']
  };
  assert.equal(w.call('status', { ...auth, capacity }).ready, c.pre!.repo);
  assert.equal(w.call('begin', { ...next, capacity }).outcome, 'skipped');
  const status = w.call('status', { ...auth, capacity });
  assert.deepEqual(status.visits, {});
  assert.equal(status.ready, w.pre[1]!.repo);
  assert.equal(w.call('begin', next).turn, 'refine');
});

test('a fresh change from upkeep to implementation cannot bypass a one-worker ceiling', () => {
  using w = parallel(['change'], 1);
  const input = w.pre[0]!;
  w.choices[0]!.actions.push('upkeep');
  const implementation = { ...input };
  input.next = 'upkeep';
  const auth = w.confirm(w.plan);
  const solo = w.sequential(auth, 0);
  assert.equal(w.call('status', auth).ready, input.repo);
  w.call('begin', { ...solo, pre: implementation }, false);
  assert.equal(w.call('status', auth).slotLimit, 1);
  assert.equal(w.call('begin', solo).turn, 'upkeep');
});

test('fresh resource pressure after reservation prevents dispatch without consuming the hold', () => {
  using w = parallel(['check']);
  const auth = w.confirm(w.plan);
  const e: Ticket = w.call('begin', w.dispatch(auth));
  const { hold } = w.reserve(e);
  const entry = { ...auth, supervisor: e.supervisor, ledger: hold };
  w.call('entry', { ...entry, capacity: w.capacity(1) }, false);
  w.call(
    'entry',
    { ...entry, capacity: { ...w.capacity(), failed: true } },
    false
  );
  assert.equal(
    w.call('entry', { ...entry, capacity: w.capacity() }).task,
    e.task
  );
});

test('a direct owner keeps its destinations ordered until a fresh recheck clears the hold', () => {
  using w = parallel(['direct', 'same', 'independent']);
  w.pre[1]!.destination = w.pre[0]!.destination;
  const auth = w.confirm(w.plan);
  const a = w.dispatch(auth);
  const reason = 'supervisor held, inspect worklock judge supervisor';
  assert.equal(
    w.call('begin', {
      ...a,
      pre: {
        ...a.pre,
        outcome: 'skipped',
        next: null,
        reason,
        lock: { owner: 'direct', age: 2, remove: null }
      }
    }).outcome,
    'skipped'
  );
  assert.equal(w.call('status', auth).ready, w.pre[2]!.repo);
  w.call('begin', w.dispatch(auth, 1), false);
  const peer: Ticket = w.call('begin', w.dispatch(auth, 2));
  w.start(auth, peer);
  const resumed = w.call('recheck', {
    ...w.dispatch(auth, 0, [peer]),
    ...w.clean,
    change: 'direct owner exited and released the lease'
  });
  assert.equal(resumed.repo, a.repo);
});

test('excluding a clone from work does not release its known direct owner', () => {
  using w = parallel(['same', 'skip', 'free']);
  Object.assign(w.pre[1]!, {
    targets: ['TRACKER-0'],
    outcome: 'skipped',
    next: null,
    lock: { owner: 'direct', age: 2, remove: null }
  });
  w.choices[1]!.selection = 'skip';
  const auth = w.confirm(w.plan);
  w.call('begin', w.dispatch(auth), false);
  assert.equal(w.call('status', auth).ready, w.pre[2]!.repo);
});
