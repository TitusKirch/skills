import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { dry, harness, pendingWriter } from './fixtures/t3.ts';

it('settles a late receipt after watcher loss without reopening entry', () => {
  using h = harness();
  const { watcher, plan, id, revoke, loseWatcher, recover } = pendingWriter(h);
  const reply = h.t3.start(plan, watcher.child);
  const child = reply.childThreadId;
  h.held(h.accept(id, child));
  revoke(id);
  h.ok(h.call(watcher.child, ['receipt', id], reply));
  loseWatcher();
  h.t3.change(child, { activeRunId: null, status: 'cancelled' });
  h.ok(recover());
  for (const partial of [{ survivors: undefined }, { reconciled: null }]) {
    h.held(recover(partial));
    h.ok(recover());
  }
  const exit = h.t3.get(child);
  h.t3.root('other');
  h.held(recover({}, 'other'));
  h.held(recover({}, 'main', { PATH: '/usr/bin:/bin' }), /cannot show/);
  for (const change of [
    { worktreePath: undefined },
    { projectId: undefined },
    { parentThreadId: null },
    { latestRunId: null },
    { status: undefined },
    { activeRunId: undefined, status: exit.status }
  ]) {
    h.t3.change(child, change);
    h.held(recover());
    h.t3.change(child, exit);
    h.ok(recover());
  }
  h.held(h.accept(id, child));
  h.held(h.call(child, ['enter', id]));
  assert.equal(h.ok(h.call('main', ['status'])).assignments.length, 1);
  h.ok(dry(h, { attempt: 'retry' }));
});

it('allows the original owner to bind an exited writer after watcher loss, preserving uncertain trees', () => {
  using h = harness();
  const { watcher, plan, id, revoke, loseWatcher, recover } = pendingWriter(h);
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

it('distinguishes duplicate delivery from conflicting terminal reports', () => {
  using h = harness();
  const { watcher, plan, id, revoke, loseWatcher, recover } = pendingWriter(h);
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
