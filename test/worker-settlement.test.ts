import assert from 'node:assert/strict';
import { it } from 'node:test';
import { dry, harness, pendingWriter } from './fixtures/t3.ts';

for (const [reason, change] of Object.entries({
  'a different run': () => ({ latestRunId: 'second-run' }),
  'a different checkout': (worktreePath: string) => ({ worktreePath }),
  'a different checkout and run': (worktreePath: string) => ({
    worktreePath,
    latestRunId: 'second-run'
  }),
  'pending background work': () => ({ pendingBackgroundTasks: ['build'] })
}))
  it('holds a settled writer after watcher loss on ' + reason, () => {
    using h = harness();
    const { watcher, plan, id, revoke, loseWatcher, recover } =
      pendingWriter(h);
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

    h.t3.change(child, change(h.launch));
    h.held(recover(), /conflict/);
    const checkHold = () => {
      const rows = h.ok(h.call('main', ['status'])).assignments;
      assert.equal(rows.length, 1);
      assert.equal(rows[0].id, id);
      assert.ok(rows[0].conflict);
      assert.ok(rows[0].revoked);
      assert.equal(rows[0].cwd, exit.worktreePath);
      h.held(dry(h, { attempt: 'retry' }), /unresolved/);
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
