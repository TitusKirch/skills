// What an accepted worker may still do after a Stop, in its next phase and as a coordinator itself.
import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { harness } from './fixtures/t3.ts';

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

  it('continues the same worker phase by phase, each with its own assignment', () => {
    using h = harness();
    const first = h.begin({ phase: 'refine', use: 'refine' });
    h.ok(h.accept(first.id, first.child));
    const next = { phase: 'cross', use: 'refine', follows: first.id };
    h.held(h.call('main', ['preflight'], h.selection(next)), /has not settled/);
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
    h.ok(h.call('main', ['settle', plan.assignment]));
    h.held(h.call('main', ['preflight'], h.selection(next)), /successor/);
    h.preflight({ ...next, follows: plan.assignment, phase: 'check' });
  });

  it('allows a new follow-up once the lost one is proven never to have started', () => {
    using h = harness();
    const first = h.begin({ phase: 'refine', use: 'refine' });
    h.ok(h.accept(first.id, first.child));
    h.ok(h.call('main', ['settle', first.id]));
    const next = { phase: 'cross', use: 'refine', follows: first.id };
    const lost = h.preflight(next);
    h.held(h.call('main', ['preflight'], h.selection(next)));
    h.ok(h.call('main', ['revoke-assignment', lost.assignment]));
    h.ok(h.call('main', ['settle', lost.assignment]));
    h.preflight(next);
  });
});
