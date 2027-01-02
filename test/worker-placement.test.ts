// Replaying a lost reply must never release the next owner's capacity.
import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { granted, hash, linked, resources } from './fixtures/placement.ts';
import { completion } from './fixtures/worker-result.ts';

it('retains a disconnected launch, then settles one verified late result across restart', () => {
  using h = linked();
  h.t3.change('main', { environmentId: 'local' });
  const g = granted(h);
  const w = g.launch();
  const live = () => h.ok(h.call('main', ['status'])).assignments;
  h.ok(h.call('main', ['receipt', w.id], w.reply));
  h.ok(h.accept(w.id, w.child));
  h.git(w.cwd, 'commit', '--allow-empty', '-qm', 'kept changes');
  const tip = h.git(w.cwd, 'rev-parse', 'HEAD');
  const draft = join(w.cwd, 'pending');
  writeFileSync(draft, 'private draft');
  assert.equal(h.call(w.child, ['enter', w.id]).status, 0);
  const s = completion(h, w);
  const artifact = hash('reviewed patch');
  const binding = g.placement.binding;
  const remoteChild = {
    environmentId: 'west',
    threadId: w.child,
    label: 'West'
  };
  const delegatedFrom = {
    environmentId: 'local',
    threadId: 'main',
    title: 'Queue'
  };
  const completionProof = {
    task: { ...s.done, remoteChild },
    rows: [{ ...s.idle, delegatedFrom }]
  };
  const proof = {
    task: h.source.task,
    binding,
    reconciled: true,
    survivors: [],
    proof: 'reads at exit',
    completion: completionProof,
    artifact
  };
  const settle = (change = {}) =>
    h.call('main', ['settle', w.id], { ...proof, ...change });
  s.say({ placement: binding, artifact });
  h.held(settle());
  g.publish({ expiresAt: 0 });
  h.held(h.call(w.child, ['enter', w.id]));
  h.held(g.dispatch({ attempt: 'new-attempt' }));
  assert.equal(live()[0].id, w.id);
  assert.equal(h.git(w.cwd, 'rev-parse', 'HEAD'), tip);
  assert.equal(readFileSync(draft, 'utf8'), 'private draft');
  for (const dir of [h.clone, h.target])
    assert.equal(g.loop(dir, 'continue').outstanding.length, 1);
  assert.equal(g.lock('judge').status, 10);
  assert.equal(
    s.reading({ pendingBackgroundTasks: [] }).state,
    'indeterminate'
  );
  h.held(settle());
  g.publish();
  h.held(settle());
  writeFileSync(join(g.vault, w.id + '.artifact'), 'reviewed patch', {
    mode: 0o600
  });
  const queued = {
    ...s.idle,
    threadId: 'grandchild',
    parentThreadId: w.child,
    status: 'queued'
  };
  h.held(settle({ completion: { task: s.done, rows: [s.idle, queued] } }));
  h.held(settle({ artifact: hash('other') }));
  h.held(settle({ binding: hash('older') }));
  h.held(settle({ survivors: [queued.threadId] }));
  const other = { ...remoteChild, threadId: 'other' };
  const wrongParent = { ...delegatedFrom, threadId: 'other' };
  for (const [task, row, shown] of [
    [{}, { parentThreadId: 'other' }, {}],
    [{ childRunId: 'other' }, {}, {}],
    [{ remoteChild: other }, {}, {}],
    [{ remoteChild: { ...remoteChild, environmentId: 'east' } }, {}, {}],
    [{}, { movedTo: other }, {}],
    [{}, {}, { movedTo: other }],
    [{}, { delegatedFrom: wrongParent }, {}],
    [{}, {}, { delegatedFrom: wrongParent }],
    [
      {},
      {},
      { delegatedFrom: { ...delegatedFrom, environmentId: 'elsewhere' } }
    ]
  ] as const) {
    const completion = {
      task: { ...s.done, ...task },
      rows: [{ ...s.idle, ...row }]
    };
    const result = s.reading(
      { movedTo: null, delegatedFrom: null, ...shown },
      task,
      row
    );
    assert.equal(
      result.state,
      'indeterminate',
      JSON.stringify([task, row, shown])
    );
    h.held(settle({ completion }));
    assert.equal(live()[0].id, w.id);
  }
  for (const dir of [h.clone, h.target])
    assert.equal(g.loop(dir, 'continue').outstanding[0].id, g.attempt);
  assert.equal(
    s.reading({ delegatedFrom }, { remoteChild }, { delegatedFrom }).state,
    'result'
  );
  h.ok(settle());
  const first = h.record(w.id);
  const member = { id: g.attempt, state: 'ended', proof: w.id };
  const finish = (cwd: string, record = member) =>
    g.raw(cwd, 'finish', g.attempt, 'complete', JSON.stringify([record]));
  for (const dir of [h.clone, h.target]) assert.notEqual(finish(dir).status, 0);
  for (const bad of [
    { binding: hash('other') },
    { current: false },
    { grant: { ...g.refresh().grant, id: 'other' } }
  ]) {
    g.publish({ settlement: member, ...bad });
    assert.notEqual(finish(h.target).status, 0);
  }
  g.publish({ settlement: member });
  for (const dir of [h.clone, h.target]) {
    assert.notEqual(
      finish(dir, { ...member, proof: 'other worker' }).status,
      0
    );
    h.ok(finish(dir));
    h.ok(finish(dir));
    assert.deepEqual(g.loop(dir, 'continue').outstanding, []);
  }
  assert.equal(g.loop(h.clone, 'continue').used, 1);
  assert.equal(g.loop(h.target, 'continue').used, 0);
  const next = {
    ...resources(1, 0),
    item: 'next check',
    checks: ['successor']
  };
  assert.equal(
    g.loop(h.target, 'reserve', 'successor', JSON.stringify(next)).state,
    'reserved'
  );
  h.ok(finish(h.target));
  assert.equal(g.loop(h.target, 'continue').outstanding[0].id, 'successor');
  h.ok(settle());
  assert.deepEqual(h.record(w.id), first);
  assert.deepEqual(live(), []);
  h.held(settle({ proof: 'contradictory result' }));
  assert.equal(live()[0].id, w.id);
});

it('recovers a lost receipt after cancellation without turning silence into exit', () => {
  using h = linked();
  const g = granted(h);
  const w = g.launch();
  const settle = (change = {}) =>
    h.call('main', ['settle', w.id], {
      task: h.source.task,
      binding: g.placement.binding,
      reconciled: true,
      survivors: [],
      proof: 'cancelled task, descendants and commands',
      ...change
    });
  const reply = () => h.call('main', ['receipt', w.id], w.reply);
  h.held(h.accept(w.id, w.child), /receipt/);
  h.ok(h.call('main', ['revoke-assignment', w.id]));
  h.held(settle({ noStart: 'neverInvoked', request: 'w-' + w.id }));
  g.publish({ current: false });
  h.held(reply());
  g.publish();
  h.ok(reply());
  h.held(h.accept(w.id, w.child));
  h.held(settle());
  h.t3.change(w.child, { activeRunId: null, status: 'cancelled' });
  h.held(settle());
  h.t3.change(w.child, { pendingBackgroundTasks: ['command'] });
  h.held(settle());
  h.held(g.dispatch({ attempt: 'new-attempt' }), /unresolved/);
  h.t3.change(w.child, { pendingBackgroundTasks: [] });
  h.t3.change(w.child, {
    movedTo: { threadId: 'new-child', environmentId: 'east', label: 'East' }
  });
  h.held(settle());
  h.t3.change(w.child, {
    movedTo: null,
    delegatedFrom: { threadId: 'other', environmentId: 'local', title: 'Other' }
  });
  h.held(settle());
  h.t3.change(w.child, { delegatedFrom: null });
  h.ok(settle());
  h.ok(reply());
  h.ok(settle());
  assert.deepEqual(h.ok(h.call('main', ['status'])).assignments, []);
  h.t3.change(w.child, { status: undefined, parentThreadId: 'another-parent' });
  h.held(settle(), /conflict/);
  h.held(
    h.call('main', ['receipt', w.id], { ...w.reply, childRunId: 'other' })
  );
  assert.ok(h.record(w.id).conflict);
});

it('settles a proven refusal before dispatch but holds a contradictory prepared child', () => {
  using h = linked();
  const g = granted(h);
  g.publish({ prepared: { childThreadId: 'earlier launch' } });
  h.held(g.dispatch());
  g.publish();
  const id = h.ok(g.dispatch()).assignment;
  const evidence = {
    task: h.source.task,
    binding: g.placement.binding,
    reconciled: true,
    survivors: [],
    proof: 'request log',
    noStart: 'refusedBeforeStart',
    request: 'w-' + id
  };
  const settle = (extra = {}) =>
    h.call('main', ['settle', id], { ...evidence, ...extra });
  h.held(settle());
  h.ok(h.call('main', ['revoke-assignment', id]));
  h.held(settle({ noStart: 'disconnected' }));
  g.publish({ prepared: { childThreadId: 'late' } });
  h.held(settle());
  g.publish();
  h.ok(settle());
  h.ok(settle());
  assert.equal(h.record(id).terminal[1], 'noStart');
});
