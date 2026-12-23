import assert from 'node:assert/strict';
import { renameSync } from 'node:fs';
import { test } from 'node:test';
import { observed, world } from './fixtures/workspace.ts';

const clean = { workers: [], locks: [], charges: [], reconciled: true };

const blocked = {
  outcome: 'blocked',
  next: null,
  reason: 'verify trust',
  blockers: ['verify trust']
};

test('one preview binds the independent description and groups all five trust gaps', () => {
  using w = world(['one', 'two', 'three', 'four', 'five']);
  for (const p of w.pre) Object.assign(p, blocked);
  const { call, preview } = w,
    rehearsal = w.rehearsal(),
    plan = { ...preview, rehearsal };
  const original = call('preview', preview),
    proposed = call('preview', plan);
  assert.notEqual(proposed.token, original.token);
  assert.deepEqual(proposed.gaps, {
    'verify trust': w.pre.map((p) => p.repo)
  });
  for (const change of [
    { path: w.rows[0]!.localPath },
    { seconds: 0 },
    { client: { ...w.client, billing: 'unknown' } },
    { actions: ['implement'] }
  ])
    call('preview', { ...plan, rehearsal: { ...rehearsal, ...change } }, false);
  call(
    'confirm',
    {
      ...plan,
      operator: true,
      authority: 'approved scope',
      token: original.token
    },
    false
  );
  const auth = w.confirm(plan);
  for (const i of w.pre.keys()) {
    const outcome = call('begin', w.dispatch(auth, i));
    assert.equal(outcome.reason, 'verify trust');
    assert.equal(outcome.supervisor, undefined);
  }
  const state = call('status', auth);
  assert.equal(state.intent, null);
  assert.equal(state.next, 'rehearsal');

  const start = { ...auth, ...clean, launcher: 't1', trust: true };
  call('finish', { ...auth, ...clean }, false);
  call('rehearse', { ...start, workers: ['t4'] }, false);
  call('rehearse', { ...start, trust: false }, false);
  const ticket = call('rehearse', start);
  assert.equal(ticket.path, rehearsal.path);
  assert.equal(ticket.kind, 'rehearsal');
  assert.deepEqual(ticket.actions, ['describe']);
  assert.equal(ticket.deadline, ticket.started + rehearsal.seconds);
  assert.equal(JSON.stringify(ticket).includes('github:team/'), false);
  const key = { ...auth, supervisor: ticket.supervisor };
  assert.deepEqual(call('entry', key), ticket);
  const recovered = call('status', auth);
  assert.equal(recovered.next, 'reconcile');
  assert.deepEqual(recovered.intent, ticket);
  assert.equal(call('report', auth).rehearsal.outcome, 'unresolved');
  call('rehearse', start, false);
  const received = observed(ticket);
  call('receipt', { ...auth, ...received });
  const done = {
    ...key,
    ...clean,
    thread: received.thread,
    status: received.status
  };
  const { assignment } = received.receipt;
  const result = { assignment, evidence: 'private description' };
  call('settle', { ...done, result: { ...result, merged: ['1'] } }, false);
  call('settle', { ...done, result, charges: ['outstanding'] }, false);
  call('settle', { ...done, result });
  assert.equal(call('status', auth).next, null);
  call('rehearse', start, false);
  const report = call('finish', { ...auth, ...clean });
  assert.equal(report.rehearsal.outcome, 'simulated');
  assert.equal(report.rehearsal.evidence, result.evidence);
  assert.equal(report.totals.blocked, 5);
  assert.equal(report.totals.merged, 0);
  assert.equal(report.repositories.length, 5);
  assert.deepEqual(call('report', auth), report);
});

test('a late launch hold parks the ticket only after a proven non-start', () => {
  using w = world();
  const { call } = w,
    auth = w.confirm({ ...w.preview, rehearsal: w.rehearsal() }),
    d = w.dispatch(auth),
    ticket = call('begin', d);
  const proof = {
    ...auth,
    ...clean,
    supervisor: ticket.supervisor,
    absence: 'no thread or charge in the launch ledger',
    notStarted: true,
    hold: 'verify checkout trust'
  };
  const start = { ...auth, ...clean, launcher: 't1', trust: true };
  call('absent', { ...proof, charges: ['unsettled'] }, false);
  call('absent', { ...proof, notStarted: false }, false);
  assert.equal(call('status', auth).next, 'reconcile');
  call('rehearse', start, false);
  const result = call('absent', proof);
  assert.equal(result.outcome, 'blocked');
  assert.equal(result.reason, proof.hold);
  const state = call('status', auth);
  assert.equal(state.next, 'rehearsal');
  assert.equal(state.parked[d.repo].task, ticket.task);
  call('finish', { ...auth, ...clean }, false);
  const rehearsal = call('rehearse', start);
  const received = observed(rehearsal);
  call('receipt', { ...auth, ...received });
  call('settle', {
    ...auth,
    ...clean,
    supervisor: rehearsal.supervisor,
    thread: received.thread,
    status: received.status,
    result: {
      assignment: received.receipt.assignment,
      evidence: 'simulation'
    }
  });
  call('rehearse', start, false);
  const report = call('report', auth);
  assert.equal(report.rehearsal.outcome, 'simulated');
  assert.equal(report.repositories[0].reason, proof.hold);
  const resumed = call('recheck', {
    ...clean,
    ...d,
    change: 'trust restored',
    pre: { ...d.pre, evidence: ['trust'] }
  });
  assert.equal(resumed.task, ticket.task);
  assert.equal(resumed.deadline, ticket.deadline);
  assert.deepEqual(resumed.used, ticket.used);
});

test('a withdrawn visit cannot turn a proven non-start into a retry or rehearsal', () => {
  using w = world();
  const { call } = w,
    auth = w.confirm({ ...w.preview, rehearsal: w.rehearsal() }),
    ticket = call('begin', w.dispatch(auth));
  call('narrow', { ...auth, operator: true, repo: ticket.repo, actions: [] });
  call('absent', {
    ...auth,
    ...clean,
    supervisor: ticket.supervisor,
    absence: 'verified non-start',
    notStarted: true,
    hold: 'verify trust'
  });
  assert.equal(call('status', auth).next, null);
  assert.equal(call('finish', { ...auth, ...clean }).totals.skipped, 1);
});

test('a replaced coordinator cannot receive the rehearsal or a new trust grant', () => {
  using w = world();
  const { call } = w,
    rehearsal = w.rehearsal(),
    auth = w.confirm({ ...w.preview, rehearsal });
  const d = w.dispatch(auth);
  call('begin', { ...d, pre: { ...d.pre, ...blocked } });
  renameSync(rehearsal.path, rehearsal.path + '.old');
  w.rehearsal();
  const done = { ...auth, ...clean };
  call('rehearse', { ...done, launcher: 't1', trust: true }, false);
  const hold = 'restore the confirmed coordinator';
  call('rehearse', { ...done, hold });
  assert.deepEqual(call('finish', done).rehearsal, {
    outcome: 'blocked',
    reason: hold
  });
});

test('a blocked launch grants no substitute and a revoked or expired rehearsal cannot start', () => {
  for (const limit of ['none', 'expired', 'narrowed', 'revoked']) {
    using w = world();
    const { call, preview } = w;
    const auth = w.confirm(
      limit === 'none' ? preview : { ...preview, rehearsal: w.rehearsal() }
    );
    const dispatch = w.dispatch(auth);
    call('begin', { ...dispatch, pre: { ...dispatch.pre, ...blocked } });
    if (limit === 'expired')
      call('narrow', { ...auth, operator: true, until: 1 });
    if (limit === 'narrowed')
      call('narrow', { ...auth, operator: true, rehearsal: false });
    if (limit === 'revoked') call('cancel', { ...auth, reason: 'revoked' });
    assert.equal(call('status', auth).next, null);
    call('rehearse', { ...auth, ...clean, launcher: 't1', trust: true }, false);
    assert.equal(call('finish', { ...auth, ...clean }).totals.blocked, 1);
  }
});
