import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  world,
  terminal,
  completion,
  type Visit
} from './fixtures/workspace.ts';

const clean = { workers: [], locks: [], charges: [], reconciled: true };

test('a silent visit gets one stop request, never times out into a new start', () => {
  using w = world(['first', 'second']);
  const { call } = w,
    auth = w.confirm(),
    e: Visit = call('begin', w.dispatch(auth));
  const { receipt, terminal: get } = terminal(e),
    live = { ...get, state: 'live' };
  call('receipt', { ...auth, receipt, terminal: live });
  const request = { ...auth, supervisor: e.supervisor, terminal: live };
  const stop = call('stop', request);
  assert.equal(stop.address, receipt.address);
  assert.ok(
    stop.observeUntil >= e.started && stop.observeUntil <= e.started + 310
  );
  call('stop', request, false);
  call('cancel', { ...auth, reason: 'revoked' });
  call('entry', request, false);
  call('finish', { ...auth, ...clean }, false);
  call('unlock', { ...auth, ...clean, operator: true }, false);
  assert.equal(call('report', auth).repositories[0].outcome, 'unresolved');
  call('settle', {
    ...auth,
    ...completion(e, { outcome: 'cancelled', reason: 'revoked' })
  });
  call('begin', w.dispatch(auth, 1), false);
  const final = call('finish', { ...auth, ...clean });
  assert.deepEqual(
    final.repositories.map((r: { outcome: string }) => r.outcome),
    ['cancelled', 'unreached']
  );
  assert.equal(final.reason, 'revoked');
  assert.deepEqual(call('report', auth), final);
  call('status', auth, false);
  assert.notEqual(w.confirm().run, auth.run);
});

test('missing results and unstarted visits remain visible and do not replay', () => {
  using w = world(['empty', 'lost', 'new']);
  Object.assign(w.choices[2]!, {
    actions: ['implement', 'merge-dev'],
    merges: ['1'],
    delivery: {
      provider: 'github',
      target: 'github.com/team/new',
      branch: 'dev',
      default: 'main',
      destination: w.pre[2]!.destination
    }
  });
  const { call } = w,
    auth = w.confirm();
  const a: Visit = call('begin', w.dispatch(auth));
  const proof = {
    ...auth,
    ...clean,
    supervisor: a.supervisor,
    absence: 'tracked dispatch and ledger readback',
    notStarted: true
  };
  call('absent', { ...proof, absence: '' }, false);
  call('absent', { ...proof, notStarted: false }, false);
  call('absent', proof);
  const b: Visit = call('begin', w.dispatch(auth, 1));
  call('receipt', { ...auth, ...terminal(b) });
  call('absent', { ...proof, supervisor: b.supervisor }, false);
  const finish = { ...auth, ...completion(b) };
  for (const wrong of [
    { merged: ['2'] },
    { outcome: 'yield', remaining: ['3'], queued: ['3'] },
    { repo: 'github:team/new' },
    { remaining: ['open'] },
    { active: ['t55'] },
    { used: { ...b.used, starts: 5 } }
  ]) {
    call(
      'settle',
      { ...finish, result: { ...finish.result, ...wrong } },
      false
    );
  }
  call('settle', { ...finish, result: null });
  const c: Visit = call('begin', w.dispatch(auth, 2));
  call('receipt', { ...auth, ...terminal(c) });
  call('settle', {
    ...auth,
    ...completion(c, {
      outcome: 'blocked',
      reason: 'decide release',
      decisions: ['decide'],
      remaining: ['9'],
      accepted: ['1'],
      queued: ['1'],
      unpublished: ['2'],
      approvals: 4
    })
  });
  call('finish', { ...auth, ...clean, workers: ['t60'] }, false);
  const report = call('finish', { ...auth, ...clean });
  assert.equal(Object.keys(report)[0], 'decisions');
  assert.equal(report.totals.unknown, 1);
  assert.equal(report.totals.accepted, 1);
  assert.equal(report.totals.merged, 0);
  assert.equal(report.totals.queued, 1);
  assert.equal(report.totals.unpublished, 1);
  assert.equal(report.totals.approvals, 4);
  assert.equal(report.repositories[0].outcome, 'skipped');
  assert.equal(report.repositories[1].outcome, 'unknown');
  assert.equal(report.repositories[2].outcome, 'blocked');
  assert.ok(
    report.decisions.some((d: { remedy: string }) => d.remedy === 'decide')
  );
});

test('a completed fresh read retires the prior turn’s remaining work without losing its charge', () => {
  using w = world();
  const { call } = w,
    auth = w.confirm(),
    d = w.dispatch(auth);
  const e = call('begin', d);
  call('receipt', { ...auth, ...terminal(e) });
  call('settle', {
    ...auth,
    ...completion(e, { outcome: 'yield', remaining: ['#2'], approvals: 4 })
  });
  const used = call('status', auth).queue[0].pre.used;
  call('begin', {
    ...d,
    pre: {
      ...d.pre,
      used,
      next: null,
      outcome: 'quiet',
      sources: { review: 0, implement: 0, refine: 0, handoffs: 0, pending: 0 },
      reason: 'no work'
    }
  });
  const row = call('finish', { ...auth, ...clean }).repositories[0];
  assert.equal(row.outcome, 'quiet');
  assert.deepEqual(row.remaining, []);
  assert.equal(row.used.starts, 1);
  assert.deepEqual(row.evidence, ['receipt']);
  assert.equal(row.approvals, 0);
});
test('a cancelled continuation retains the last charged turn in the report', () => {
  using w = world(['first', 'second']);
  const { call } = w,
    auth = w.confirm(),
    a: Visit = call('begin', w.dispatch(auth));
  call('receipt', { ...auth, ...terminal(a) });
  call('settle', {
    ...auth,
    ...completion(a, { outcome: 'yield', remaining: ['2'], approvals: 4 })
  });
  call('cancel', { ...auth, reason: 'cancelled' });
  const report = call('finish', { ...auth, ...clean });
  const first = report.repositories[0];
  assert.equal(first.outcome, 'unfinished');
  assert.equal(first.task, a.task);
  assert.equal(first.used.starts, 1);
  assert.deepEqual(first.remaining, ['2']);
  assert.deepEqual(first.evidence, ['receipt']);
  assert.equal(report.totals.approvals, 4);
});
test('orphaned workspace requires explicit reconciliation and finalization is idempotent', () => {
  using w = world();
  const auth = w.confirm();
  w.call('finish', { ...auth, ...clean }, false);
  w.call('unlock', { ...auth, ...clean }, false);
  w.call(
    'unlock',
    { ...auth, ...clean, operator: true, reconciled: false },
    false
  );
  const report = w.call('unlock', { ...auth, ...clean, operator: true });
  assert.equal(report.repositories[0].outcome, 'unreached');
  const next = w.confirm();
  assert.deepEqual(w.call('report', auth), report);
  w.call('unlock', { ...auth, ...clean, operator: true }, false);
  assert.equal(w.call('status', next).run, next.run);
});
