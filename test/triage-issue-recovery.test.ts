import assert from 'node:assert/strict';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { feature, released, result, wake } from './triage-queue-fixture.ts';

test('a failed restore after a settled no-start retries only the owned label swap', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object = {}) => wake(dir.path, changes);
  assert.equal(step({ claim: true }).add, 'triaging');
  const claimed = { states: ['triaging'], event: 'claim:10' };
  assert.equal(step(claimed).action, 'assess');
  const stopped = { ...claimed, noStart: 'one' };
  const restore = { action: 'labels', remove: 'triaging', add: 'needsTriage' };
  assert.deepEqual(step(stopped), restore);
  const retry = { ...stopped, missing: { attempt: 'one', effect: 'labels' } };
  assert.equal(step(stopped).action, 'reconcile');
  assert.equal(step({ ...retry, noStart: 'other' }).action, 'reconcile');
  assert.equal(step({ ...retry, grants: {} }).action, 'reconcile');
  assert.equal(step({ ...retry, event: 'foreign' }).action, 'hold');
  assert.deepEqual(step(retry), restore);
  assert.equal(step({ ...stopped, attempt: 'two' }).action, 'reconcile');
  const restored = { event: 'restore:11' };
  assert.equal(step(restored).action, 'hold');
  const next = { ...restored, attempt: 'two' };
  assert.equal(step(next).action, 'assess');
  assert.equal(step(next).action, 'reconcile');
});

test('a reply withdrawn after claim readback still invalidates the undispatched assessment', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object) => wake(dir.path, changes);
  assert.equal(step({ claim: true }).add, 'triaging');
  const claimed = { states: ['triaging'], event: 'claim:10' };
  assert.equal(
    step({ ...claimed, discussion: 'reply', grants: {} }).action,
    'reconcile'
  );
  const restore = { action: 'labels', remove: 'triaging', add: 'needsTriage' };
  assert.equal(step({ ...claimed, grants: {} }).action, 'reconcile');
  assert.equal(step({ ...claimed, mapped: false }).action, 'reconcile');
  assert.equal(step({ ...claimed, event: 'foreign' }).action, 'hold');
  assert.equal(step({ ...claimed, event: undefined }).action, 'hold');
  assert.equal(step({ attempt: 'two' }).action, 'hold');
  assert.deepEqual(step(claimed), restore);

  const missing = { attempt: 'one', effect: 'labels' };
  assert.equal(step(claimed).action, 'reconcile');
  for (const change of [
    { missing: { ...missing, attempt: 'other' } },
    { missing: { ...missing, effect: 'claim' } },
    { grants: {} },
    { mapped: false }
  ]) {
    assert.equal(step({ ...claimed, missing, ...change }).action, 'reconcile');
  }
  assert.equal(step({ ...claimed, missing, event: 'foreign' }).action, 'hold');
  assert.deepEqual(step({ ...claimed, missing }), restore);
  assert.equal(step({ attempt: 'two' }).action, 'reconcile');
  const restored = { event: 'restore:11' };
  assert.equal(step(restored).action, 'hold');
  const next = { ...restored, attempt: 'two' };
  assert.equal(step(next).action, 'assess');
  assert.equal(step(next).action, 'reconcile');
});

for (const timing of ['stored', 'with reply', 'after deletion']) {
  test(`deleting a reply during permission loss invalidates a result (${timing})`, () => {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
    const step = (changes: object) => wake(dir.path, changes);
    const claimed = { states: ['triaging'], event: 'claim:14' };
    const denied = { ...claimed, grants: {} };
    assert.equal(step({ claim: true }).add, 'triaging');
    assert.equal(step(claimed).action, 'assess');
    if (timing === 'stored') {
      assert.equal(step({ ...denied, ...result(feature) }).action, 'report');
    }
    const reply = {
      ...denied,
      discussion: 'reply',
      ...(timing === 'with reply' && result(feature))
    };
    assert.equal(step(reply).action, 'reconcile');
    if (timing === 'after deletion') {
      assert.equal(step({ ...claimed, attempt: 'two' }).action, 'reconcile');
      assert.equal(
        step({ ...claimed, ...result(feature, 'old') }).action,
        'reconcile'
      );
    }
    const settled = {
      ...claimed,
      ...(timing === 'after deletion' && result(feature))
    };
    if (timing === 'with reply') {
      assert.equal(step({ ...settled, event: 'foreign' }).action, 'hold');
      assert.equal(step({ ...settled, mapped: false }).action, 'reconcile');
    }
    assert.deepEqual(step(settled), {
      action: 'labels',
      remove: 'triaging',
      add: 'needsTriage'
    });
    assert.equal(step({ ...claimed, attempt: 'two' }).action, 'reconcile');
    const next = { event: 'restore:15', attempt: 'two' };
    assert.equal(step(next).action, 'assess');
    assert.equal(step(next).action, 'reconcile');
  });
}

test('withdrawn evidence cannot revive an assessment without a claim', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object = {}) => wake(dir.path, changes);
  assert.equal(step().action, 'assess');
  assert.equal(step({ discussion: 'reply', grants: {} }).action, 'reconcile');
  assert.equal(step(result(feature)).action, 'stale');
  assert.equal(wake(dir.path, released, 'intake').action, 'hold');
  const next = { attempt: 'two' };
  assert.equal(step(next).action, 'assess');
  assert.equal(step(next).action, 'reconcile');
  assert.equal(step(result(feature)).action, 'reconcile');
  assert.equal(step(result(feature, 'two')).add, 'needsRefinement');
  assert.equal(step(released).action, 'done');
  assert.equal(wake(dir.path, released, 'intake').action, 'refine');
});

test('withdrawn evidence cannot revive an unresolved refinement write', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object) => wake(dir.path, changes);
  const claimed = { states: ['triaging'], event: 'claim:14' };
  const missing = { attempt: 'one', effect: 'labels' };
  assert.equal(step({ claim: true }).add, 'triaging');
  assert.equal(step(claimed).action, 'assess');
  const move = step({ ...claimed, ...result(feature) });
  assert.equal(move.add, 'needsRefinement');
  assert.equal(
    step({ ...claimed, discussion: 'reply', grants: {} }).action,
    'reconcile'
  );
  assert.equal(step({ ...claimed, event: 'foreign', missing }).action, 'hold');
  assert.equal(step(claimed).action, 'reconcile');
  assert.deepEqual(step({ ...claimed, missing }), {
    action: 'labels',
    remove: 'triaging',
    add: 'needsTriage'
  });
  assert.equal(wake(dir.path, released, 'intake').action, 'hold');
  const next = { event: 'restore:15', attempt: 'two' };
  assert.equal(step(next).action, 'assess');
  assert.equal(step(next).action, 'reconcile');
  assert.equal(
    step({ ...next, ...result(feature, 'two') }).add,
    'needsRefinement'
  );
  assert.equal(step(released).action, 'done');
  assert.equal(wake(dir.path, released, 'intake').action, 'refine');
});

test('read-only observations and another account cannot invalidate a valid retry', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object = {}, mode = 'step') =>
    wake(dir.path, changes, mode);
  step();
  const move = step(result(feature));
  const reply = { discussion: 'reply' };
  assert.equal(step(reply, 'preview').action, 'reconcile');
  assert.equal(step(reply, 'intake').action, 'hold');
  assert.equal(step({ ...reply, account: 4 }).action, 'hold');
  assert.deepEqual(
    step({ missing: { attempt: 'one', effect: 'labels' } }),
    move
  );
  assert.equal(step(released).action, 'done');
  assert.equal(step(released, 'intake').action, 'refine');
  assert.equal(step({ ...released, ...reply }, 'consume').action, 'hold');
  assert.equal(step(released, 'intake').action, 'hold');
});

test('a late result cannot hide a change before successful label readback', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object = {}) => wake(dir.path, changes);
  step();
  assert.equal(step(result(feature)).add, 'needsRefinement');
  assert.equal(
    step({ ...result(feature), discussion: 'reply' }).action,
    'late'
  );
  assert.equal(step(released).action, 'hold');
  assert.equal(wake(dir.path, released, 'intake').action, 'hold');
  assert.equal(
    step({ ...released, attempt: 'two', event: 'other' }).action,
    'hold'
  );
  const next = { ...released, attempt: 'two' };
  assert.equal(step(next).action, 'assess');
  assert.equal(step(next).action, 'reconcile');
  assert.equal(step({ ...next, ...result(feature, 'two') }).action, 'done');
  assert.equal(wake(dir.path, released, 'intake').action, 'refine');
});

test('a change during claim uncertainty survives until owned readback', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object) => wake(dir.path, changes);
  assert.equal(step({ claim: true }).add, 'triaging');
  assert.equal(step({ discussion: 'reply' }).action, 'reconcile');
  const claimed = { states: ['triaging'], event: 'claim:14' };
  assert.deepEqual(step(claimed), {
    action: 'labels',
    remove: 'triaging',
    add: 'needsTriage'
  });
});

test('a held reply invalidates a pending question without duplicating it', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object = {}) =>
    wake(dir.path, { grants: { labels: true, comment: true }, ...changes });
  step();
  const question = 'Version?';
  assert.equal(
    step({ result: { attempt: 'one', facts: { kind: 'bug' }, question } })
      .action,
    'create'
  );
  assert.equal(step({ held: true, discussion: 'reply' }).action, 'hold');
  const comment = { id: 9, account: 3, body: question };
  assert.equal(
    step({ confirmed: { ...comment, account: 4 } }).action,
    'reconcile'
  );
  assert.equal(step({ confirmed: comment }).action, 'hold');
  const next = { attempt: 'two', comment };
  assert.equal(step(next).action, 'assess');
  assert.equal(step(next).action, 'reconcile');
  assert.equal(
    step({
      ...next,
      result: { attempt: 'two', facts: { kind: 'bug' }, question }
    }).add,
    'needsInformation'
  );
});
