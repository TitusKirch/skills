import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parallel, type Ticket } from './fixtures/workspace-overlap.ts';
import { observed, world } from './fixtures/workspace.ts';

test('a sequential grant cannot be replayed as permission to overlap or to raise a slot limit', () => {
  using w = world(['one', 'two']);
  const plan = { ...w.preview, overlap: true, slotLimit: 2 };
  const yes = { operator: true, authority: 'approved scope' };
  const sequential = w.call('preview', w.preview);
  w.call('confirm', { ...plan, ...yes, token: sequential.token }, false);
  const preview = w.call('preview', plan);
  assert.equal(preview.overlap, true);
  assert.equal(preview.slotLimit, 2);
  for (const slotLimit of [null, 3])
    w.call(
      'confirm',
      { ...plan, ...yes, token: preview.token, slotLimit },
      false
    );
  const auth = w.confirm({ ...plan, slotLimit: 1 });
  const status = w.call('status', auth);
  assert.equal(status.snapshot.slotLimit, 1);
  w.call('narrow', { ...auth, operator: true, slotLimit: 2 }, false);
  w.call('narrow', { ...auth, operator: true, slotLimit: 0 });
  w.call('begin', w.dispatch(auth), false);
});

test('B finishing first releases only its group and an independent peer can start while A stays live', () => {
  using w = parallel(['a', 'b', 'c']);
  const auth = w.confirm(w.plan);
  const a: Ticket = w.call('begin', w.dispatch(auth, 0));
  const aa = { ...auth, supervisor: a.supervisor };
  w.call('entry', aa, false);
  w.call('receipt', { ...aa, ...observed(a) }, false);
  w.call('begin', w.dispatch(auth, 1, [a]), false);
  w.start(auth, a);
  const bInput = w.dispatch(auth, 1, [a]);
  w.call('begin', { ...bInput, first: a.first }, false);
  w.call('begin', { ...bInput, first: [a.supervisor] }, false);
  const b: Ticket = w.call('begin', bInput);
  w.start(auth, b);
  w.call('begin', w.dispatch(auth, 2, [a, b]), false);
  const reversed = w.done(auth, b, { accepted: ['b1'] });
  w.call('settle', { ...reversed, supervisor: a.supervisor }, false);
  w.call(
    'settle',
    { ...reversed, result: { ...reversed.result, task: a.task } },
    false
  );
  assert.equal(w.call('settle', reversed).repo, b.repo);
  const c: Ticket = w.call('begin', w.dispatch(auth, 2, [a]));
  w.start(auth, c);
  assert.equal(w.call('settle', reversed).repo, b.repo);
  assert.deepEqual(
    new Set(Object.keys(w.call('status', auth).visits)),
    new Set([a.supervisor, c.supervisor])
  );
  w.call('settle', w.done(auth, c, { unpublished: ['draft-c'] }));
  w.call('finish', { ...auth, ...w.clean }, false);
  w.call('settle', w.done(auth, a, { accepted: ['a1'] }));
  const report = w.call('finish', { ...auth, ...w.clean });
  assert.deepEqual(
    report.repositories.map((r: Ticket) => [r.repo, r.task, r.used.starts]),
    [a, b, c].map((e) => [e.repo, e.task, 1])
  );
  assert.equal(report.totals.accepted, 2);
  assert.equal(report.totals.unpublished, 1);
});

test('shared write targets and pending dependencies retain their order without delaying a disjoint peer', () => {
  using w = parallel(['a', 'destination', 'tracker', 'dependent', 'free']);
  w.pre[1]!.destination = w.pre[0]!.destination;
  Object.assign(w.pre[2]!, { targets: ['TRACKER-0'] });
  Object.assign(w.pre[3]!, { after: [w.pre[0]!.repo] });
  const auth = w.confirm(w.plan);
  const a: Ticket = w.call('begin', w.dispatch(auth, 0));
  w.start(auth, a);
  for (const i of [1, 2, 3]) w.call('begin', w.dispatch(auth, i, [a]), false);
  const next = w.dispatch(auth, 4, [a]);
  w.call('begin', { ...next, live: {} }, false);
  const free = w.call('begin', next);
  w.start(auth, free);
  w.call('settle', w.done(auth, free));
  w.call(
    'settle',
    w.done(auth, a, {
      outcome: 'error',
      reason: 'failed locally',
      unpublished: ['draft-a']
    })
  );
  const peer = w.call('begin', w.dispatch(auth, 1));
  assert.equal(peer.repo, w.pre[1]!.repo);
  w.start(auth, peer);
  w.call('settle', w.done(auth, peer));
  const tracker = w.call('begin', w.dispatch(auth, 2));
  w.start(auth, tracker);
  w.call('settle', w.done(auth, tracker));
  w.call('begin', w.dispatch(auth, 3), false);
  const report = w.call('finish', { ...auth, ...w.clean });
  assert.equal(report.repositories[0].outcome, 'error');
  assert.equal(report.repositories[3].outcome, 'blocked');
  assert.match(report.repositories[3].reason, /depend|prerequisite/);
  assert.equal(report.totals.unpublished, 1);
});

test('retaining a different client never authorizes the withdrawn supervisor to re-enter', () => {
  using w = parallel(['one', 'two']);
  const other = { ...w.client, model: 'next' };
  w.choices[0]!.clients.push(other);
  const auth = w.confirm(w.plan);
  const a: Ticket = w.call('begin', w.dispatch(auth));
  const { hold } = w.reserve(a);
  const { supervisor } = a;
  const entry = { ...auth, supervisor, ledger: hold };
  w.call('entry', entry);
  const narrowed = w.call('narrow', {
    ...auth,
    operator: true,
    repo: a.repo,
    clients: [other]
  });
  assert.deepEqual(narrowed.notify, [supervisor]);
  w.call('entry', entry, false);
});
