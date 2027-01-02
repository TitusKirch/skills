import assert from 'node:assert/strict';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { granted, hash, linked } from './fixtures/placement.ts';
import { dry, parent } from './fixtures/t3.ts';
import { completion } from './fixtures/worker-result.ts';

for (const outcome of ['completed', 'cancelled'] as const)
  it(`holds a conflicting checkout after cleanup of a ${outcome} linked worker`, () => {
    using h = linked();
    const g = granted(h);
    const w = g.launch();
    if (outcome === 'cancelled')
      h.ok(h.call('main', ['revoke-assignment', w.id]));
    h.ok(h.call('main', ['receipt', w.id], w.reply));
    const binding = g.placement.binding;
    let result = {};
    if (outcome === 'completed') {
      h.ok(h.accept(w.id, w.child));
      const s = completion(h, w);
      const artifact = hash('patch');
      writeFileSync(join(g.vault, w.id + '.artifact'), 'patch', {
        mode: 0o600
      });
      s.say({ placement: binding, artifact });
      result = { completion: { task: s.done, rows: [s.idle] }, artifact };
    }
    h.t3.change(w.child, {
      activeRunId: null,
      status: outcome,
      pendingBackgroundTasks: []
    });
    const settle = () =>
      h.call('main', ['settle', w.id], {
        task: h.source.task,
        binding,
        reconciled: true,
        survivors: [],
        proof: 'verified subtree',
        ...result
      });
    const preview = () => dry(h, { attempt: 'retry', placement: h.placement });
    const status = () => h.ok(h.call('main', ['status'])).assignments;
    h.t3.change(w.child, { worktreePath: h.target });
    h.held(settle());
    assert.equal(status()[0].id, w.id);
    h.held(preview(), /unresolved/);
    h.t3.change(w.child, { worktreePath: w.cwd });
    h.ok(settle());
    const settlement = { id: g.attempt, state: 'ended', proof: w.id };
    g.publish({ settlement });
    for (const dir of [h.clone, h.target])
      g.loop(
        dir,
        'finish',
        g.attempt,
        'complete',
        JSON.stringify([settlement])
      );
    h.git(h.target, 'worktree', 'remove', w.cwd);
    h.t3.change(w.child, { worktreePath: undefined });
    h.held(settle());
    assert.deepEqual(status(), []);
    h.ok(preview());
    h.t3.change(w.child, { worktreePath: w.cwd });
    h.ok(settle());
    assert.deepEqual(status(), []);
    h.ok(preview());
    h.t3.change(w.child, {
      worktreePath: h.target,
      status: outcome === 'cancelled' ? undefined : outcome
    });
    h.held(settle());
    assert.deepEqual(
      status().map((row: { id: string }) => row.id),
      [w.id]
    );
    h.held(preview(), /unresolved/);
    h.t3.change(w.child, { worktreePath: w.cwd, status: outcome });
    h.held(settle(), /conflict/);
    h.held(preview(), /unresolved/);
  });

it('checks the live issue lock when the watcher’s parent takes over a late receipt', () => {
  using h = linked();
  const until = h.offer.observedAt + 60;
  const watcher = parent(h, {
    use: 'watch',
    issue: 'queue:implement',
    skill: 'implement-issue-queue',
    phase: 'drain',
    authorization: {
      ...h.source.authorization,
      uses: ['watch'],
      until: until + 1
    }
  });
  const g = granted(
    h,
    { authorization: { ...h.source.authorization, until } },
    null,
    watcher
  );
  const w = g.launch();
  h.ok(h.call(watcher.child, ['revoke-assignment', w.id]));
  h.guardTime(until + 1);
  h.held(h.call(watcher.child, ['enter', watcher.id]), /expired/);
  h.held(h.call(watcher.child, ['receipt', w.id], w.reply), /expired/);
  h.ok(h.call('main', ['revoke-assignment', watcher.id]));
  for (const id of [w.child, watcher.child])
    h.t3.change(id, {
      activeRunId: null,
      status: 'cancelled',
      pendingBackgroundTasks: []
    });
  const receipt = () => h.call('main', ['receipt', w.id], w.reply);
  const settle = () =>
    h.call('main', ['settle', w.id], {
      task: h.source.task,
      watcher: watcher.id,
      binding: g.placement.binding,
      reconciled: true,
      survivors: [],
      proof: 'both exits'
    });
  const successor = '2-2-00000001';
  const transfer = (from: string, to: string) => {
    assert.equal(g.lock('release', from).status, 0);
    assert.equal(g.lock('acquire', to, h.source.ref).status, 0);
  };
  transfer(g.attempt, successor);
  h.held(receipt());
  transfer(successor, g.attempt);
  h.ok(receipt());
  transfer(g.attempt, successor);
  h.held(receipt());
  h.held(settle());
  assert.match(g.lock('judge').stdout, /run=2-2-00000001/);
  transfer(successor, g.attempt);
  h.ok(receipt());
  g.duringShow(w.child, { grant: {} });
  h.held(settle());
  assert.equal(h.record(w.id).settled, null);
  g.publish();
  h.ok(settle());
  h.ok(h.call('main', ['settle', watcher.id]));
  assert.deepEqual(h.ok(h.call('main', ['status'])).assignments, []);
});
