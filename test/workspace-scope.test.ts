import assert from 'node:assert/strict';
import { test } from 'node:test';
import { world, observed, completion } from './fixtures/workspace.ts';

test('a peer proceeds immediately and a changed prerequisite resumes only the parked task', () => {
  using w = world(['parked', 'ready']);
  const { call, preview } = w,
    auth = w.confirm({ ...preview, rehearsal: w.rehearsal() });
  const d = w.dispatch(auth),
    deadline = preview.until - 120;
  const refused = {
    ...d.pre,
    outcome: 'blocked',
    reason: 'verify dependencies',
    blockers: ['verify dependencies'],
    next: null,
    deadline
  };
  const parked = call('begin', { ...d, pre: refused });
  const clean = { workers: [], locks: [], charges: [], reconciled: true };
  assert.equal(call('status', auth).next, 'visit');
  call('rehearse', { ...auth, ...clean, launcher: 't1' }, false);
  const peer = call('begin', w.dispatch(auth, 1));
  const clear = {
    ...d,
    ...clean,
    change: 'dependencies confirmed',
    pre: { ...d.pre, evidence: ['dependencies'] }
  };
  call('recheck', clear, false);
  call('receipt', { ...auth, ...observed(peer) });
  call('settle', { ...auth, ...completion(peer) });
  call('begin', d, false);
  call('recheck', { ...clear, change: '' }, false);
  call('recheck', { ...clear, pre: refused }, false);
  call('recheck', { ...clear, workers: ['t4'] }, false);
  const limit = { ...auth, operator: true, repo: d.repo };
  call('narrow', {
    ...limit,
    limits: { starts: 1 },
    constraints: ['descriptions only']
  });
  const resumed = call('recheck', clear);
  assert.equal(resumed.task, parked.task);
  assert.equal(resumed.deadline, deadline);
  assert.equal(resumed.limits.starts, 1);
  assert.deepEqual(resumed.constraints, ['descriptions only']);
  call('narrow', { ...limit, constraints: ['no children'] });
  assert.deepEqual(
    call('entry', { ...auth, supervisor: resumed.supervisor }).constraints,
    ['descriptions only', 'no children']
  );
  assert.equal(call('report', auth).totals.quiet, 1);
});

test('partial recovery consumes its evidence and reports the remaining prerequisite', () => {
  using w = world();
  const { call } = w,
    auth = w.confirm(),
    d = w.dispatch(auth),
    deadline = w.preview.until - 120;
  const refused = {
    ...d.pre,
    outcome: 'blocked',
    reason: 'verify dependencies',
    blockers: ['verify dependencies'],
    next: null,
    deadline
  };
  const first = call('begin', { ...d, pre: refused });
  const update = {
    ...d,
    workers: [],
    locks: [],
    charges: [],
    change: 'dependencies confirmed',
    pre: {
      ...refused,
      evidence: ['dependencies'],
      reason: 'verify billing',
      blockers: ['verify billing'],
      limits: { starts: 1, seconds: 600 }
    }
  };
  const partial = call('recheck', update);
  assert.equal(partial.task, first.task);
  assert.equal(partial.reason, update.pre.reason);
  assert.equal(call('status', auth).intent, null);
  const report = call('report', auth);
  assert.equal(report.repositories[0].reason, update.pre.reason);
  assert.deepEqual(report.decisions, [
    { repo: d.repo, remedy: 'verify billing' }
  ]);
  const clear = {
    ...update,
    pre: { ...d.pre, evidence: ['dependencies', 'billing'] }
  };
  call('recheck', clear, false);
  const unavailable = {
    ...clear,
    change: 'billing confirmed',
    pre: undefined,
    preError: 'restore the local preflight reader'
  };
  assert.equal(call('recheck', unavailable).outcome, 'unknown');
  assert.equal(
    call('report', auth).repositories[0].reason,
    unavailable.preError
  );
  call('recheck', { ...clear, change: unavailable.change }, false);
  const ticket = call('recheck', { ...clear, change: 'local reader restored' });
  assert.equal(ticket.task, first.task);
  assert.deepEqual(ticket.limits, update.pre.limits);
  assert.ok(ticket.deadline <= deadline);
});

test('only a material change to parked prerequisites consumes a fresh reference', () => {
  using w = world();
  const { call } = w,
    auth = w.confirm(),
    d = w.dispatch(auth),
    deadline = w.preview.until - 120;
  const blocked = (gaps: string[], evidence: string[]) => ({
    ...d.pre,
    outcome: 'blocked',
    reason: gaps[0],
    blockers: gaps,
    evidence,
    next: null,
    deadline
  });
  const dependencies = 'verify dependencies',
    billing = 'verify billing',
    permissions = 'verify permissions';
  const first = blocked([dependencies, billing], ['client', 'permissions']);
  const parked = call('begin', { ...d, pre: first });
  const check = (change: string, pre: object, ok = true) =>
    call(
      'recheck',
      { ...d, workers: [], locks: [], charges: [], change, pre },
      ok
    );

  check(
    'reordered',
    blocked([billing, dependencies], ['permissions', 'client']),
    false
  );
  const added = blocked([dependencies, billing, permissions], ['client']);
  added.limits = { starts: 1, seconds: 600 };
  assert.equal(check('permission lost', added).task, parked.task);
  const partial = blocked([dependencies, permissions], ['client', 'billing']);
  check('permission lost', partial, false);
  assert.equal(check('billing confirmed', partial).task, parked.task);
  check('same proofs', partial, false);
  const remaining = blocked(
    [permissions],
    ['client', 'billing', 'dependencies']
  );
  check('dependencies confirmed', remaining);
  assert.deepEqual(call('report', auth).repositories[0].pre.blockers, [
    permissions
  ]);
  assert.equal(call('status', auth).intent, null);
  const clear = { ...d.pre, evidence: [...remaining.evidence, 'permissions'] };
  for (const prior of [
    'permission lost',
    'billing confirmed',
    'dependencies confirmed'
  ])
    check(prior, clear, false);
  const ticket = check('permission restored', clear);
  assert.equal(ticket.task, parked.task);
  assert.deepEqual(ticket.limits, added.limits);
  assert.ok(ticket.deadline <= deadline);
});

test('changes to one destination, frozen state or binding hold only the affected visit', () => {
  using w = world(['a', 'b', 'c', 'd', 'empty', 'live']);
  const auth = w.confirm(),
    call = w.call;
  const at = (i: number, extra: object) => {
    const d = w.dispatch(auth, i);
    return call('begin', { ...d, pre: { ...d.pre, ...extra } });
  };
  assert.equal(at(0, { binding: 'new' }).outcome, 'blocked');
  assert.equal(at(1, { destination: 'new' }).outcome, 'blocked');
  w.source.tags[w.rows[2]!.localPath]!.frozen = true;
  assert.equal(at(2, {}).outcome, 'blocked');
  assert.equal(
    at(3, { outcome: 'blocked', next: null, reason: 'verify dependencies' })
      .reason,
    'verify dependencies'
  );
  assert.equal(
    at(4, {
      outcome: 'quiet',
      next: null,
      sources: { review: 0, implement: 0, refine: 0, handoffs: 0, pending: 0 },
      approvals: 4
    }).outcome,
    'quiet'
  );
  const ticket = at(5, {});
  assert.equal(ticket.repo, 'github:team/live');
  assert.equal(JSON.stringify(ticket).includes(w.rows[1]!.localPath), false);
  assert.equal(call('status', auth).history.length, 5);
});

test('a missing checkout after confirmation can be parked without fabricating a repo preflight', () => {
  using w = world(['gone', 'still-here']);
  const auth = w.confirm();
  const source = {
    ...w.source,
    listing: { ...w.list(), rows: w.rows.slice(1) }
  };
  w.call(
    'begin',
    { ...auth, repo: w.pre[0]!.repo, source: w.source, reconciled: true },
    false
  );
  assert.equal(
    w.call('begin', { ...auth, repo: w.pre[0]!.repo, source, reconciled: true })
      .outcome,
    'blocked'
  );
  assert.equal(
    w.call('begin', { ...w.dispatch(auth, 1), source }).repo,
    w.pre[1]!.repo
  );
});
test('a failed local preflight never starts that visit or holds up an unrelated checkout', () => {
  using w = world(['local-error', 'other']);
  const auth = w.confirm(),
    q = { ...auth, repo: w.pre[0]!.repo, source: w.source, reconciled: true };
  w.call('begin', { ...q, preError: '' }, false);
  w.call('begin', { ...q, preError: 'broken lock', pre: w.pre[0] }, false);
  w.call('begin', { ...q, preError: 'broken lock', reconciled: false }, false);
  const error = w.call('begin', { ...q, preError: 'broken lock' });
  assert.equal(error.outcome, 'unknown');
  assert.equal(error.reason, 'broken lock');
  assert.equal(w.call('status', auth).intent, null);
  assert.equal(w.call('begin', w.dispatch(auth, 1)).repo, w.pre[1]!.repo);
});
