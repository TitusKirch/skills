import assert from 'node:assert/strict';
import { it } from 'node:test';
import { dry, harness, pendingWriter } from './fixtures/t3.ts';

for (const noStart of ['neverInvoked', 'refusedBeforeStart'])
  it('settles only a proven non-start for the same request: ' + noStart, () => {
    using h = harness();
    const { id, revoke, loseWatcher, recover } = pendingWriter(h);
    revoke(id);
    loseWatcher();
    const proof = { noStart, request: 'w-' + id };
    h.held(recover());
    h.held(recover({ ...proof, request: 'w-other' }));
    h.held(recover({ ...proof, noStart: 'timeout' }));
    h.held(recover({ ...proof, proof: '' }));
    h.held(dry(h, { attempt: 'retry' }), /unresolved/);
    h.ok(recover(proof));
    h.ok(recover(proof));
    h.ok(dry(h, { attempt: 'retry' }));
    h.held(recover({ ...proof, proof: 'different-record' }), /conflict/);
    h.held(dry(h, { attempt: 'retry' }), /unresolved/);
  });

it('counts giving up as a start even without a receipt', () => {
  using h = harness();
  const { watcher, plan, id, revoke, loseWatcher, recover } = pendingWriter(h);
  const reply = h.t3.start(plan, watcher.child);
  h.held(h.accept(id, reply.childThreadId), /no launch receipt/);
  revoke(id);
  loseWatcher();
  h.t3.change(reply.childThreadId, { activeRunId: null });
  const falseClaim = { noStart: 'neverInvoked', request: 'w-' + id };
  h.held(recover(falseClaim));
  h.held(recover());
  h.ok(h.call('main', ['receipt', id], reply));
  h.held(recover(falseClaim));
  h.held(dry(h, { attempt: 'retry' }), /unresolved/);
  h.ok(recover());
});

it('reopens the hold when a receipt contradicts a reported non-start', () => {
  using h = harness();
  const { watcher, plan, id, revoke, loseWatcher, recover } = pendingWriter(h);
  const reply = h.t3.start(plan, watcher.child);
  revoke(id);
  loseWatcher();
  const mistaken = {
    noStart: 'refusedBeforeStart',
    request: plan.arguments.clientRequestId
  };
  h.ok(recover(mistaken));
  h.held(h.call('main', ['receipt', id], reply), /conflict/);
  h.held(recover(mistaken));
  h.held(h.accept(id, reply.childThreadId));
  h.held(dry(h, { attempt: 'retry' }), /unresolved/);
  const rows = h.ok(h.call('main', ['status'])).assignments;
  assert.ok(
    rows.some(
      (a: { id: string; conflict: unknown }) => a.id === id && a.conflict
    )
  );
});
