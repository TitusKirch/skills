// What an accepted worker may still do after a Stop, in its next phase and as a coordinator itself.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { dry, harness } from './fixtures/t3.ts';

describe('later phases and a worker’s own workers', () => {
  it('stops a worker that wakes again after it was cancelled or settled', () => {
    using h = harness();
    for (const [i, verb] of ['revoke-assignment', 'settle'].entries()) {
      const w = h.begin({
        issue: `github:org/project#${i + 1}`,
        attempt: 'w' + i
      });
      h.ok(h.accept(w.id, w.child));
      h.t3.change(w.child, { activeRunId: 'run:woken:ordinal:2' });
      assert.equal(h.call(w.child, ['enter', w.id]).status, 0);
      h.ok(h.call('main', [verb, w.id]));
      h.held(h.call(w.child, ['enter', w.id]), /revoked or is finished/);
    }
  });

  it('lets only a live worker with permission start its own, with explicit attendance', () => {
    using h = harness();
    const w = h.begin({ nested: true });
    const inner = { issue: 'github:org/project#825:pair', attempt: 'inner' };
    const start = (vars: Record<string, string | undefined>) =>
      h.call(w.child, ['preflight'], h.selection(inner), vars);
    const own = { TITUSKIRCH_ASSIGNMENT: w.id };
    h.held(start(own), /did not accept/);
    h.ok(h.accept(w.id, w.child));
    h.held(start({}), /no assignment/);
    h.held(
      start({ ...own, TITUSKIRCH_SKILLS_UNATTENDED: undefined }),
      /attendance/
    );
    const pair = h.begin(inner, w.child, own);
    h.ok(h.accept(pair.id, pair.child));
    h.held(
      h.call(pair.child, ['preflight'], h.selection({ issue: 'x' }), {
        TITUSKIRCH_ASSIGNMENT: pair.id
      }),
      /may not start others/
    );
    h.ok(h.call('main', ['revoke-assignment', w.id]));
    h.held(start(own), /revoked/);
  });

  it('keeps watcher authority on its original task and leaves settlement to its parent', () => {
    using h = harness();
    const watcher = h.begin({
      use: 'watch',
      skill: 'implement-issue-queue',
      issue: 'queue:implement',
      phase: 'drain',
      nested: true,
      authorization: { ...h.selection().authorization, uses: ['watch'] }
    });
    h.ok(h.accept(watcher.id, watcher.child));
    const vars = { TITUSKIRCH_ASSIGNMENT: watcher.id };
    h.held(
      dry(
        h,
        {
          task: 'other',
          authorization: { ...h.selection().authorization, run: 'other' }
        },
        watcher.child,
        vars
      ),
      /task/
    );
    const worker = h.begin({}, watcher.child, vars);
    h.ok(h.accept(worker.id, worker.child));
    h.held(h.call(worker.child, ['settle', worker.id]), /parent/);
    h.ok(h.call('main', ['revoke-assignment', watcher.id]));
    h.held(dry(h, { attempt: 'late' }, watcher.child, vars), /revoked/);
    const status = h
      .ok(h.call('main', ['status']))
      .assignments.find((a: { id: string }) => a.id === worker.id);
    assert.deepEqual(
      [status.task, status.parent, status.cwd],
      [h.selection().task, watcher.child, h.t3.get(worker.child).worktreePath]
    );
  });

  it('starts independent review on a fresh thread even after settlement', () => {
    using h = harness();
    const owner = h.begin();
    h.ok(h.accept(owner.id, owner.child));
    h.t3.change(owner.child, { activeRunId: null });
    h.ok(h.call('main', ['settle', owner.id]));
    const review = {
      use: 'review',
      skill: 'review-issue',
      attempt: 'review-a',
      reviewed: h.git(h.clone, 'rev-parse', 'HEAD'),
      readOnly: true,
      independent: true,
      fresh: true
    };
    h.held(
      h.call(
        'main',
        ['preflight'],
        h.selection({ ...review, follows: owner.id })
      ),
      /fresh worker/
    );
    const reviewer = h.begin(review);
    assert.notEqual(reviewer.child, owner.child);
    h.ok(h.accept(reviewer.id, reviewer.child));
  });

  it('keeps prior context within the same task and role', () => {
    using h = harness();
    const first = h.begin({ phase: 'inspect' });
    h.ok(h.accept(first.id, first.child));
    h.t3.change(first.child, { activeRunId: null });
    h.ok(h.call('main', ['settle', first.id]));
    const next = {
      phase: 'check',
      follows: first.id,
      checkout: h.t3.get(first.child).worktreePath
    };
    for (const change of [
      { use: 'maintenance' },
      {
        task: 'task-b',
        authorization: { ...h.selection().authorization, run: 'task-b' }
      }
    ]) {
      h.held(dry(h, { ...next, ...change }), /does not match/);
    }
    assert.equal(h.preflight(next).arguments.threadId, first.child);
  });

  it('rechecks the live child before sending another brief', () => {
    using h = harness();
    const first = h.begin({ phase: 'inspect' });
    h.ok(h.accept(first.id, first.child));
    h.t3.change(first.child, { activeRunId: null });
    h.ok(h.call('main', ['settle', first.id]));
    const next = h.selection({
      phase: 'check',
      follows: first.id,
      checkout: h.t3.get(first.child).worktreePath
    });
    h.t3.change(first.child, { runtimeMode: 'approval-required' });
    h.held(h.call('main', ['preflight'], next), /permission mode/);
    h.t3.change(first.child, {
      runtimeMode: 'full-access',
      activeRunId: 'woken'
    });
    h.held(h.call('main', ['preflight'], next), /idle/);
  });

  it('continues the same worker phase by phase, each with its own assignment', () => {
    using h = harness();
    const first = h.begin({ phase: 'refine', use: 'refine' });
    h.ok(h.accept(first.id, first.child));
    const next = { phase: 'cross', use: 'refine', follows: first.id };
    h.held(h.call('main', ['preflight'], h.selection(next)), /has not settled/);
    h.t3.change(first.child, { activeRunId: null });
    h.ok(h.call('main', ['settle', first.id]));
    h.held(
      h.call('main', ['preflight'], h.selection({ ...next, effort: 'low' })),
      /does not match/
    );
    const plan = h.preflight(next);
    assert.equal(plan.arguments.threadId, first.child);
    const reply = h.t3.send(plan);
    // A lost reply to the follow-up holds the phase, also against a second delivery.
    h.held(h.call('main', ['preflight'], h.selection(next)), /unresolved/);
    h.held(
      h.call('main', ['receipt', plan.assignment], {
        ...reply,
        threadId: 'thread:other'
      })
    );
    // The first phase's reply proves nothing about this one.
    h.held(
      h.call('main', ['receipt', plan.assignment], {
        ...first.reply,
        threadId: first.child
      }),
      /another assignment/
    );
    h.ok(h.call('main', ['receipt', plan.assignment], reply));
    h.held(h.call('main', ['preflight'], h.selection(next)), /successor/);
    h.ok(h.accept(plan.assignment, first.child));
    h.t3.send(plan);
    h.held(h.accept(plan.assignment, first.child));
    h.t3.change(first.child, { activeRunId: null });
    h.ok(h.call('main', ['settle', plan.assignment]));
    h.held(h.call('main', ['preflight'], h.selection(next)), /successor/);
    h.preflight({ ...next, follows: plan.assignment, phase: 'check' });
  });

  it('allows a new follow-up once the lost one is proven never to have started', () => {
    using h = harness();
    const first = h.begin({ phase: 'refine', use: 'refine' });
    h.ok(h.accept(first.id, first.child));
    h.t3.change(first.child, { activeRunId: null });
    h.ok(h.call('main', ['settle', first.id]));
    const next = { phase: 'cross', use: 'refine', follows: first.id };
    const lost = h.preflight(next);
    h.held(h.call('main', ['preflight'], h.selection(next)));
    h.ok(h.call('main', ['revoke-assignment', lost.assignment]));
    h.ok(h.call('main', ['settle', lost.assignment]));
    h.preflight(next);
  });
});
