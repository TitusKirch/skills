import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';

const work = join(import.meta.dirname, '../skills/work');
const script = join(work, 'triage-issue-queue/templates/intake.py');
const router = join(work, 'triage-issue/templates/route.jq');
const feature = {
  kind: 'feature',
  history: [{ id: 7, authorized: true, type: 'User', permission: 'admin' }],
  change: 'Export CSV',
  outcome: 'One row per contact'
};
const initial = {
  enabled: true,
  tracker: 'github',
  issue: 'github:org/repo#7',
  binding: 'github.com/82',
  account: 3,
  revision: 'v1',
  anchor: 't1',
  head: 'abc',
  policy: 'authority',
  authority: 'roles1',
  discussion: 'd1',
  open: true,
  held: false,
  free: true,
  states: ['needsTriage'],
  mapped: true,
  grants: { labels: true },
  attempt: 'one',
  pending: false,
  children: false
};
function wake(dir: string, updates: object = {}, mode = 'step') {
  return JSON.parse(
    execFileSync('python3', ['-I', script, mode, dir, router], {
      input: JSON.stringify({ ...initial, ...updates }),
      encoding: 'utf8'
    })
  );
}
const released = {
  states: ['needsRefinement'],
  event: 'label:12',
  verified: feature
};
const result = (facts: object, attempt = 'one') => ({
  result: { attempt, facts }
});
test('a label alone cannot admit a report or replay a completed handoff', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (updates: object = {}, mode = 'step') =>
    wake(dir.path, updates, mode);
  assert.equal(step({}, 'preview').action, 'assess');
  assert.equal(step(released, 'intake').action, 'hold');
  assert.equal(step().action, 'assess');
  assert.equal(step().action, 'reconcile');
  assert.deepEqual(step(result(feature)), {
    action: 'labels',
    remove: 'needsTriage',
    add: 'needsRefinement'
  });
  assert.equal(step(released, 'intake').action, 'hold');
  assert.equal(step(released).action, 'done');
  assert.equal(step(released).action, 'done');
  for (const changed of [
    { pending: true },
    { held: true },
    { children: true },
    { free: false },
    { revision: 'v2' },
    { event: 'foreign' },
    { authority: 'revoked' }
  ]) {
    assert.equal(step({ ...released, ...changed }, 'intake').action, 'hold');
  }
  assert.equal(
    step({ ...released, verified: { ...feature, history: [] } }, 'intake')
      .action,
    'hold'
  );
  assert.equal(step(released, 'intake').action, 'refine');
  assert.equal(step(released, 'consume').action, 'consumed');
  assert.equal(step(released, 'intake').action, 'hold');
});

test('the evidence exception admits just an independently authorized, current brief', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const bug = {
    kind: 'bug',
    history: [],
    expected: 'header',
    actual: 'empty',
    reproduction: 'case 8'
  };
  const brief = {
    tracker: 'github',
    issue: initial.issue,
    revision: 'v1',
    head: 'abc',
    discussion: 'd1',
    expected: 'header',
    actual: 'empty',
    reproduction: 'case 8'
  };
  const step = (updates: object = {}, mode = 'step') =>
    wake(dir.path, updates, mode);
  step();
  assert.equal(step(result(bug)).add, 'needsRefinement');
  step(released);
  assert.equal(step(released, 'intake').action, 'hold');
  const facts = { ...bug, brief };
  const current = {
    ...released,
    authority: 'signed evidence',
    attempt: 'two',
    verified: facts
  };
  assert.equal(step(current).action, 'assess');
  assert.equal(step({ ...current, ...result(facts, 'two') }).action, 'done');
  assert.deepEqual(step(current, 'intake'), {
    action: 'refineEvidence',
    brief
  });
  for (const change of [
    { verified: bug },
    { verified: undefined },
    { discussion: 'edited' },
    { authority: 'withdrawn' },
    { head: 'new' },
    { revision: 'v2' },
    { binding: 'fork' },
    { policy: 'manual' }
  ]) {
    assert.equal(step({ ...current, ...change }, 'intake').action, 'hold');
  }
  assert.equal(step({ ...current, enabled: false }, 'intake').action, 'direct');
});

test('a late assessment cannot overwrite a reply, edit or withdrawal on an unchanged body', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (updates: object = {}) => wake(dir.path, updates);
  const external = { ...feature, history: [] };
  step();
  assert.equal(step(result(external)).add, 'awaitingDecision');
  const waiting = { states: ['awaitingDecision'], event: 'label:9' };
  step(waiting);
  const reply = { ...waiting, attempt: 'reply', discussion: 'd2' };
  assert.equal(step(reply).action, 'assess');
  assert.equal(
    step({ ...reply, held: true, ...result(external, 'reply') }).action,
    'hold'
  );
  assert.equal(
    step({ ...reply, discussion: 'd3', ...result(external, 'reply') }).action,
    'stale'
  );
  const edit = { ...reply, discussion: 'd3', attempt: 'edit' };
  assert.equal(step(edit).action, 'assess');
  assert.equal(
    step({ ...edit, ...result({ ...external, decision: 'v0' }, 'edit') })
      .action,
    'done'
  );
  const removed = { ...waiting, attempt: 'removed' };
  assert.equal(step(removed).action, 'assess');
  assert.equal(
    step({ ...removed, ...result(external, 'edit') }).action,
    'reconcile'
  );
  assert.equal(
    step({ ...removed, ...result(external, 'removed') }).action,
    'done'
  );
  const accepted = { ...waiting, discussion: 'd4', attempt: 'accepted' };
  assert.equal(step(accepted).action, 'assess');
  assert.equal(
    step({
      ...accepted,
      ...result({ ...external, decision: 'v1', adoption: 'v1' }, 'accepted')
    }).add,
    'needsRefinement'
  );
});

test('a lost comment acknowledgement requires independent proof before routing', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (updates: object = {}) =>
    wake(dir.path, { grants: { labels: true, comment: true }, ...updates });
  const question = 'Which version fails?';
  step();
  assert.deepEqual(
    step({ result: { attempt: 'one', facts: { kind: 'bug' }, question } }),
    { action: 'create', body: question }
  );
  assert.equal(step().action, 'reconcile');
  const comment = { id: 22, account: 3, body: question };
  assert.equal(
    step({ confirmed: { ...comment, account: 8 } }).action,
    'reconcile'
  );
  assert.deepEqual(step({ confirmed: comment }), {
    action: 'labels',
    remove: 'needsTriage',
    add: 'needsInformation'
  });
  const waiting = { states: ['needsInformation'], event: 'label:34', comment };
  assert.equal(step(waiting).action, 'done');
  assert.equal(
    step({ ...waiting, comment: { ...comment, id: 99 } }).action,
    'hold'
  );
  const reply = { ...waiting, attempt: 'two', discussion: 'reply' };
  assert.equal(step(reply).action, 'assess');
  assert.deepEqual(
    step({
      ...reply,
      result: {
        attempt: 'two',
        facts: { kind: 'bug' },
        question: 'Which platform?'
      }
    }),
    { action: 'edit', id: 22, body: 'Which platform?' }
  );
});

test('temporary claims require owned readback, and only that claim can be restored', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (updates: object = {}) =>
    wake(dir.path, { claim: true, ...updates });
  assert.deepEqual(step(), {
    action: 'labels',
    remove: 'needsTriage',
    add: 'triaging'
  });
  const claimed = { states: ['triaging'], event: 'claim:10' };
  assert.equal(step().action, 'reconcile');
  assert.equal(step(claimed).action, 'assess');
  assert.equal(step(claimed).action, 'reconcile');
  const duplicate = result({ kind: 'duplicate', cover: '#4' });
  assert.equal(
    step({ ...claimed, event: 'other', ...duplicate }).action,
    'hold'
  );
  assert.deepEqual(step({ ...claimed, ...duplicate }), {
    action: 'labels',
    remove: 'triaging',
    add: 'needsTriage'
  });
  assert.equal(step({ event: 'restore:11' }).action, 'report');
});

test('missing mappings, report-only and disabled intake never claim or pass a marker', () => {
  for (const limit of [{ mapped: false }, { grants: {} }]) {
    using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
    const step = (change: object = {}) =>
      wake(dir.path, { claim: true, ...limit, ...change });
    assert.equal(step({ enabled: false }).action, 'disabled');
    assert.equal(step().action, 'assess');
    assert.equal(step(result(feature)).action, 'report');
    assert.equal(step().action, 'report');
    assert.equal(
      wake(dir.path, { ...released, ...limit }, 'intake').action,
      'hold'
    );
  }
});

test('a missing-detail reply replaces a question with one route and no second comment', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (updates: object = {}) => wake(dir.path, updates);
  step();
  assert.equal(
    step({
      result: { attempt: 'one', facts: { kind: 'bug' }, question: 'Version?' }
    }).add,
    'needsInformation'
  );
  const waiting = { states: ['needsInformation'], event: 'label:15' };
  step(waiting);
  const reply = { ...waiting, attempt: 'reply', discussion: 'v2' };
  assert.equal(step(reply).action, 'assess');
  assert.equal(
    step({
      ...reply,
      ...result(
        {
          ...feature,
          kind: 'bug',
          expected: 'header',
          actual: 'empty',
          reproduction: 'case 8'
        },
        'reply'
      )
    }).add,
    'needsRefinement'
  );
  assert.equal(step({ ...released, discussion: 'v2' }).action, 'done');
});

test('a stale claimed assessment restores the owned marker before reassessment', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (updates: object = {}) => wake(dir.path, updates);
  step({ claim: true });
  const claimed = { states: ['triaging'], event: 'claim:14' };
  step(claimed);
  const stale = { ...claimed, discussion: 'reply', ...result(feature) };
  assert.equal(step({ ...stale, grants: {} }).action, 'reconcile');
  assert.deepEqual(step(stale), {
    action: 'labels',
    remove: 'triaging',
    add: 'needsTriage'
  });
  assert.equal(
    step({ discussion: 'reply', event: 'restore', attempt: 'two' }).action,
    'assess'
  );
});

test('deleting a reply cannot revive a stale assessment during claim recovery', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object) =>
    wake(dir.path, { discussion: '[]', ...changes });
  assert.equal(step({ claim: true }).add, 'triaging');
  const claimed = { states: ['triaging'], event: 'claim:14' };
  assert.equal(step(claimed).action, 'assess');
  const restore = { action: 'labels', remove: 'triaging', add: 'needsTriage' };
  assert.deepEqual(
    step({ ...claimed, discussion: '[reply]', ...result(feature) }),
    restore
  );

  const missing = { attempt: 'one', effect: 'labels' };
  const retry = { ...claimed, missing };
  assert.equal(step({ ...claimed, ...result(feature) }).action, 'late');
  assert.equal(step({ ...claimed, attempt: 'two' }).action, 'reconcile');
  for (const change of [
    { missing: { ...missing, attempt: 'old' } },
    { missing: { ...missing, effect: 'claim' } },
    { grants: {} },
    { mapped: false }
  ]) {
    assert.equal(step({ ...retry, ...change }).action, 'reconcile');
  }
  assert.equal(step({ ...retry, event: undefined }).action, 'hold');
  assert.equal(step({ ...retry, event: 'foreign' }).action, 'hold');
  assert.deepEqual([step(retry), step(retry)], [restore, restore]);
  assert.equal(step({ attempt: 'two' }).action, 'reconcile');
  assert.equal(step({ event: 'restore:15' }).action, 'hold');
  const next = { event: 'restore:15', attempt: 'two' };
  assert.equal(step(next).action, 'assess');
  assert.equal(step(next).action, 'reconcile');
});

test('retry requires exact proof of absence and fresh authority for just the failed effect', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (updates: object = {}) => wake(dir.path, updates);
  step();
  const question = 'Version?';
  const ask = { grants: { comment: true } };
  const effect = step({
    ...ask,
    result: { attempt: 'one', facts: { kind: 'bug' }, question }
  });
  assert.equal(effect.action, 'create');
  const missing = { attempt: 'one', effect: 'comment' };
  assert.equal(
    step({ ...ask, missing: { ...missing, attempt: 'old' } }).action,
    'reconcile'
  );
  assert.equal(step({ grants: {}, missing }).action, 'reconcile');
  assert.deepEqual(step({ ...ask, missing }), effect);
  const comment = { id: 9, account: 3, body: question };
  const move = step({ confirmed: comment });
  assert.equal(move.add, 'needsInformation');
  assert.equal(step({ comment, missing }).action, 'reconcile');
  assert.deepEqual(
    step({ comment, missing: { ...missing, effect: 'labels' } }),
    move
  );
  assert.equal(
    step({ comment, states: ['needsInformation'], event: 'label:16' }).action,
    'done'
  );
});

test('only a settled no-start frees a failed assessment for another admission', () => {
  using dir = mkdtempDisposableSync(join(tmpdir(), 'queue-'));
  const step = (changes: object = {}) => wake(dir.path, changes);
  assert.equal(step().action, 'assess');
  assert.equal(step({ noStart: 'other' }).action, 'reconcile');
  assert.equal(step({ noStart: 'one' }).action, 'stale');
  assert.equal(step().action, 'hold');
  assert.equal(step({ attempt: 'two' }).action, 'assess');
  assert.equal(step(result(feature)).action, 'reconcile');
  assert.equal(step(result(feature, 'two')).add, 'needsRefinement');
});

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
