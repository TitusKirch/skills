import assert from 'node:assert/strict';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { fixture } from './fixtures/parallel-delivery/world.ts';
import {
  state,
  proofFor,
  a,
  admission,
  b,
  batch,
  history,
  owner,
  left,
  worker
} from './fixtures/parallel-delivery/scenario.ts';

// A ceiling that only fits the owner and one part must refuse the whole
// batch. Separately, a two-item task may not silently start rework.
test('parallel delivery respects separate effort and task ceilings', () => {
  using repo = mkdtempDisposableSync(join(tmpdir(), 'delivery-limits-'));
  const { task, effort, holder, base } = fixture(
    resolve(import.meta.dirname, '..'),
    repo.path,
    false
  );
  task('begin', '2');
  const short = effort(a, 'reserve', {
    ...history,
    actions: batch,
    limits: { starts: 2, attempts: 6 }
  });
  assert.equal(short.decision, 'stop');
  assert.match(short.reason, /starts.*exhausted/);
  assert.deepEqual(short.entries, []);
  assert.equal(short.remaining.starts, 2);
  assert.equal(task('continue').used, 0);
  assert.equal(holder('implement:1'), null);

  // Isolate the task ledger. Even a proven no-start retains its item charge.
  for (const run of [owner, worker(4, 'review')]) {
    assert.equal(task('admit', ...admission(run, b, base)).state, 'admitted');
    task(
      'finish',
      run.id,
      'noStart',
      JSON.stringify([
        { id: run.id, state: 'noStart', proof: 'no fixture launch' }
      ])
    );
  }
  const third = task('admit', ...admission(worker(5), b, base));
  assert.equal(third.state, 'exhausted');
  assert.equal(third.limit, 'request');
  assert.equal(third.used, 2);
  assert.deepEqual(third.outstanding, []);
});

test('parallel delivery rejects incomplete or contradictory inputs', () => {
  using repo = mkdtempDisposableSync(join(tmpdir(), 'delivery-guards-'));
  const { recipe, base, git, snapshot } = fixture(
    resolve(import.meta.dirname, '..'),
    repo.path,
    false
  );
  const initial = proofFor(git, base, owner.id);
  const pending = {
    owner: owner.id,
    claim: owner.id,
    commit: snapshot(repo.path, 'va', 'v', base),
    base,
    snapshot: null,
    incorporated: [],
    ready: true,
    driftFree: false
  };
  function status(evidence: object, expected: string) {
    assert.equal(
      recipe('delivery-state', { ...state, ...evidence }).state,
      expected
    );
  }
  status({ active: true }, 'unknown');
  status({ active: true, phase: 'work' }, 'executing');
  status({ returned: true, reviewable: true }, 'unknown');
  status({ active: 'yes', reviewable: true }, 'unknown');
  status({ wait: { cause: 'capacity' } }, 'unknown');
  status({ reviewable: true }, 'reviewable');
  status({ wait: { cause: 'decision', clears: 'owner reply' } }, 'waiting');

  {
    const same = {
      proof: initial,
      need: initial,
      allowed: true,
      refresh: null
    };
    assert.equal(recipe('check-reuse', same).action, 'reuse');
    assert.equal(
      recipe('check-reuse', { ...same, allowed: false }).action,
      'hold'
    );
    assert.equal(
      recipe('check-reuse', { ...same, refresh: 'landing', need: {} }).action,
      'hold'
    );
    assert.equal(
      recipe('check-reuse', { ...same, proof: undefined }).action,
      'run'
    );
    for (const field of Object.keys(initial)) {
      const partial = { ...initial, [field]: undefined };
      assert.equal(
        recipe('check-reuse', { ...same, need: partial, proof: partial })
          .action,
        'hold',
        field
      );
      const stale = { ...initial, [field]: 'changed' };
      assert.equal(
        recipe('check-reuse', { ...same, proof: stale }).action,
        'run',
        field
      );
    }
  }

  {
    assert.equal(
      recipe('contribution-next', { ...pending, owner: left.id }).action,
      'hold'
    );
    assert.equal(
      recipe('contribution-next', { ...pending, ready: false }).action,
      'wait'
    );
    for (const key of Object.keys(pending)) {
      assert.equal(
        recipe('contribution-next', { ...pending, [key]: undefined }).action,
        'hold',
        key
      );
    }
  }

  {
    // Repeated observers overlap. Another issue's progress cannot fill this gap.
    const spans = {
      eligible: [
        [2, 7],
        [4, 9]
      ],
      free: [[1, 8]],
      waiting: [[4, 5]],
      progress: [[5, 7]]
    };
    assert.equal(recipe('eligible-idle', spans).seconds, 3);
    assert.equal(
      recipe('eligible-idle', { ...spans, free: null }).seconds,
      null
    );
  }
});
