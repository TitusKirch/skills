import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { dry, harness, parent } from './fixtures/t3.ts';

function pending(h: ReturnType<typeof harness>) {
  const watcher = parent(h, {
    use: 'watch',
    skill: 'implement-issue-queue',
    issue: 'queue:implement',
    phase: 'drain',
    authorization: { ...h.selection().authorization, uses: ['watch'] }
  });
  const plan = h.preflight({}, watcher.child, watcher.vars);
  const id = plan.assignment;
  const revoke = (assignment: string) =>
    h.ok(h.call('main', ['revoke-assignment', assignment]));
  const loseWatcher = () => {
    revoke(watcher.id);
    h.t3.change(watcher.child, { activeRunId: null, status: 'cancelled' });
  };
  const recover = (change = {}) =>
    h.call('main', ['settle', id], {
      watcher: watcher.id,
      task: h.selection().task,
      reconciled: true,
      survivors: [],
      proof: 'exit-record',
      ...change
    });
  return { watcher, plan, id, revoke, loseWatcher, recover };
}

it('settles a late receipt after watcher loss without reopening entry', () => {
  using h = harness();
  const { watcher, plan, id, revoke, loseWatcher, recover } = pending(h);
  const reply = h.t3.start(plan, watcher.child);
  const child = reply.childThreadId;
  h.held(h.accept(id, child));
  revoke(id);
  h.ok(h.call(watcher.child, ['receipt', id], reply));
  loseWatcher();
  h.t3.change(child, { activeRunId: null, status: 'cancelled' });
  h.ok(recover());
  h.ok(recover());
  h.held(h.accept(id, child));
  h.held(h.call(child, ['enter', id]));
  assert.equal(h.ok(h.call('main', ['status'])).assignments.length, 1);
  h.ok(dry(h, { attempt: 'retry' }));
});

it('allows the original owner to bind an exited writer after watcher loss, preserving uncertain trees', () => {
  using h = harness();
  const { watcher, plan, id, revoke, loseWatcher, recover } = pending(h);
  const reply = h.t3.start(plan, watcher.child);
  const child = reply.childThreadId;
  h.held(h.accept(id, child));
  revoke(id);
  const receipt = (by = 'main', change = {}) =>
    h.call(by, ['receipt', id], { ...reply, ...change });
  h.held(receipt());
  loseWatcher();
  const t = h.t3.change(child, { activeRunId: null });
  h.t3.root('other');
  h.held(receipt('other'));
  h.held(receipt(watcher.child));
  h.held(receipt('main', { childRunId: 'other' }));
  h.t3.change(child, { worktreePath: h.launch });
  h.held(receipt());
  h.t3.change(child, t);
  const file = join(t.worktreePath!, 'file.txt');
  writeFileSync(file, 'draft');
  h.held(receipt(), /worktree/);
  assert.equal(readFileSync(file, 'utf8'), 'draft');
  h.held(recover());
  h.held(dry(h, { attempt: 'retry' }), /unresolved/);
  writeFileSync(file, 'one\n');
  h.ok(receipt());
  h.ok(receipt());
  h.held(h.accept(id, child));
  h.held(h.call(child, ['enter', id]));
  writeFileSync(file, 'changed after receipt');
  h.held(recover(), /worktree/);
  assert.equal(readFileSync(file, 'utf8'), 'changed after receipt');
  writeFileSync(file, 'one\n');
  h.ok(recover());
  h.ok(receipt());
  h.ok(dry(h, { attempt: 'retry' }));
});

for (const noStart of ['neverInvoked', 'refusedBeforeStart'])
  it('settles only a proven non-start for the same request: ' + noStart, () => {
    using h = harness();
    const { id, revoke, loseWatcher, recover } = pending(h);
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
  const { watcher, plan, id, revoke, loseWatcher, recover } = pending(h);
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
  const { watcher, plan, id, revoke, loseWatcher, recover } = pending(h);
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

it('distinguishes duplicate delivery from conflicting terminal reports', () => {
  using h = harness();
  const { watcher, plan, id, revoke, loseWatcher, recover } = pending(h);
  const reply = h.t3.start(plan, watcher.child);
  h.ok(h.call(watcher.child, ['receipt', id], reply));
  revoke(id);
  loseWatcher();
  h.t3.change(reply.childThreadId, { activeRunId: null });
  h.ok(recover());
  h.ok(recover());
  h.ok(dry(h, { attempt: 'retry' }));
  h.t3.change(reply.childThreadId, { status: 'cancelled' });
  h.held(recover(), /conflict/);
  h.t3.change(reply.childThreadId, { status: 'completed' });
  h.held(recover(), /conflict/);
  h.held(dry(h, { attempt: 'retry' }), /unresolved/);
});

it('never restores a settled writer’s access when another receipt conflicts', () => {
  using h = harness();
  const worker = h.begin();
  h.ok(h.accept(worker.id, worker.child));
  h.t3.change(worker.child, { activeRunId: null });
  h.ok(h.call('main', ['settle', worker.id]));
  h.held(
    h.call('main', ['receipt', worker.id], {
      ...worker.reply,
      taskId: 'other'
    }),
    /conflict/
  );
  h.t3.change(worker.child, { activeRunId: 'woken' });
  h.held(h.call(worker.child, ['enter', worker.id]));
  h.held(dry(h, { attempt: 'retry' }), /unresolved/);
});

for (const [reason, change] of Object.entries({
  'a different run': { latestRunId: 'second-run' },
  'pending background work': { pendingBackgroundTasks: ['build'] }
}))
  it('holds a settled writer after watcher loss on ' + reason, () => {
    using h = harness();
    const { watcher, plan, id, revoke, loseWatcher, recover } = pending(h);
    const reply = h.t3.start(plan, watcher.child);
    const child = reply.childThreadId;
    h.held(h.accept(id, child), /no launch receipt/);
    revoke(id);
    loseWatcher();
    const exit = h.t3.change(child, {
      activeRunId: null,
      status: 'cancelled',
      pendingBackgroundTasks: []
    });
    h.ok(h.call('main', ['receipt', id], reply));
    h.ok(recover());
    h.ok(h.call('main', ['settle', watcher.id]));
    h.ok(recover());
    h.ok(dry(h, { attempt: 'retry' }));

    h.t3.change(child, change);
    h.held(recover(), /conflict/);
    const checkHold = () => {
      const rows = h.ok(h.call('main', ['status'])).assignments;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].id, id);
      assert.ok(rows[0].conflict);
      h.held(
        h.call('main', ['preflight'], h.selection({ attempt: 'retry' })),
        /unresolved/
      );
      h.held(h.call(child, ['enter', id]), /revoked/);
    };
    checkHold();
    h.t3.change(child, exit);
    h.t3.change('main', { activeRunId: 'resumed' });
    h.held(recover(), /conflict/);
    checkHold();
  });
