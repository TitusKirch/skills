import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  world,
  observed,
  completion,
  type Visit
} from './fixtures/workspace.ts';

function linear() {
  const w = world();
  const pre = {
    ...w.pre[0],
    tracker: 'linear',
    next: null,
    outcome: 'probe',
    reason: 'check after confirmation'
  };
  const initial = {
    ...w.choices[0],
    actions: ['probe', 'implement', 'reconcile', 'upkeep'],
    pre
  };
  const probe = {
    client: { ...w.client, model: 'low-cost' },
    access: 'verified'
  };
  const show = (extra: object = {}) => ({
    ...w.preview,
    choices: [{ ...initial, probe, ...extra }]
  });
  const { call } = w;
  function confirm(extra: object = {}) {
    const req = show(extra);
    const { run } = call('confirm', {
      ...req,
      token: call('preview', req).token,
      operator: true,
      authority: 'one reply'
    });
    return { run, t3: req.t3, authority: 'one reply' };
  }
  function dispatch(auth: object) {
    return { ...w.dispatch(auth), client: probe.client, pre };
  }
  return {
    w,
    pre,
    probe,
    show,
    confirm,
    dispatch,
    call,
    [Symbol.dispose]() {
      w[Symbol.dispose]();
    }
  };
}

test('the named small client can only check after confirmation, and an uncertain read can only reconcile', () => {
  using m = linear();
  const { call, w, pre } = m;
  const preview = call('preview', m.show());
  assert.equal(preview.choices[0].probe.client.model, 'low-cost');
  call('begin', m.dispatch({ run: 'not authorized' }), false);
  const auth = m.confirm(),
    d = m.dispatch(auth);
  call('begin', { ...d, client: w.client }, false);
  const start = {
    ...w.dispatch(auth),
    pre: { ...pre, next: 'implement', outcome: 'start' }
  };
  call('begin', start, false);
  const e: Visit = call('begin', d);
  assert.equal(e.kind, 'probe');
  assert.deepEqual(
    call('entry', { ...auth, supervisor: e.supervisor }).actions,
    ['probe']
  );
  call('receipt', { ...auth, ...observed(e) });
  const { repo, workspace, supervisor, task } = e;
  const seen = {
    assignment: observed(e).receipt.assignment,
    repo,
    workspace,
    supervisor,
    task,
    status: 'incomplete',
    evidence: 'read failed'
  };
  const settle = { ...auth, ...completion(e), result: seen };
  call('settle', { ...settle, result: { ...seen, repo: 'other' } }, false);
  for (const field of [{ merged: ['42'] }, { approvals: 'unknown' }])
    call('settle', { ...settle, result: { ...seen, ...field } }, false);
  call('settle', settle);
  const saved = call('status', auth).queue[0];
  assert.equal(saved.pre.used.starts, 0);
  assert.equal(saved.probeResult.status, 'incomplete');
  const next = { ...start, pre: { ...start.pre, used: saved.pre.used } };
  call('begin', next, false);
  const sup = call('begin', {
    ...next,
    pre: { ...next.pre, next: 'reconcile' }
  });
  assert.equal(sup.task, e.task);
  assert.equal(sup.kind, 'supervisor');
  assert.equal(sup.deadline, e.deadline);
  call('receipt', { ...auth, ...observed(sup) });
  call('settle', {
    ...auth,
    ...completion(sup, { outcome: 'yield', remaining: ['42'] })
  });
  const resumed = call('status', auth).queue[0];
  const again = call('begin', {
    ...start,
    pre: { ...start.pre, used: resumed.pre.used }
  });
  assert.equal(again.task, e.task);
  assert.equal(again.deadline, e.deadline);
  call('receipt', { ...auth, ...observed(again) });
  call('settle', { ...auth, ...completion(again) });
  assert.match(JSON.stringify(call('report', auth).decisions), /read failed/);
});

test('missing permission parks a Linear read without trying another client', () => {
  using m = linear();
  const auth = m.confirm({ actions: ['probe', 'implement', 'reconcile'] }),
    e: Visit = m.call('begin', m.dispatch(auth));
  m.call('receipt', { ...auth, ...observed(e) });
  const { repo, workspace, supervisor, task } = e;
  const seen = {
    assignment: observed(e).receipt.assignment,
    repo,
    workspace,
    supervisor,
    task,
    status: 'denied',
    evidence: 'no tracker permission'
  };
  const result = m.call('settle', { ...auth, ...completion(e), result: seen });
  assert.equal(result.outcome, 'blocked');
  m.call('begin', { ...m.dispatch(auth), client: m.w.client }, false);
  assert.equal(m.call('status', auth).queue.length, 0);
});

test('denied access cannot authorize issue work but permits independently due maintenance', () => {
  using m = linear();
  const { call, w, pre } = m,
    auth = m.confirm(),
    e: Visit = call('begin', m.dispatch(auth));
  call('receipt', { ...auth, ...observed(e) });
  const { repo, workspace, supervisor, task } = e;
  call('settle', {
    ...auth,
    ...completion(e),
    result: {
      assignment: observed(e).receipt.assignment,
      repo,
      workspace,
      supervisor,
      task,
      status: 'denied',
      evidence: 'no tracker permission'
    }
  });
  const used = call('status', auth).queue[0].pre.used;
  const fresh = {
    ...w.dispatch(auth),
    pre: { ...pre, used, outcome: 'start', next: 'implement' }
  };
  call('begin', fresh, false);
  const visit = call('begin', {
    ...fresh,
    pre: { ...fresh.pre, next: 'upkeep', sources: { upkeep: 1 } }
  });
  assert.deepEqual(visit.actions, ['upkeep']);
  const read = call('entry', { ...auth, supervisor: visit.supervisor });
  assert.deepEqual(read.actions, ['upkeep']);
  call('receipt', { ...auth, ...observed(visit) });
  call(
    'settle',
    { ...auth, ...completion(visit, { used: { ...used, upkeep: 1 } }) },
    false
  );
  call(
    'settle',
    {
      ...auth,
      ...completion(visit, {
        outcome: 'blocked',
        remaining: ['tracker'],
        decisions: ['no access']
      })
    },
    false
  );
  call('settle', {
    ...auth,
    ...completion(visit, {
      outcome: 'blocked',
      reason: 'tracker access',
      remaining: ['issues'],
      decisions: ['permission'],
      used: { ...used, upkeep: 1 }
    })
  });
  assert.match(
    JSON.stringify(call('report', auth).decisions),
    /no tracker permission/
  );
});
test('an existing tracker denial limits every turn to independent upkeep', () => {
  using m = linear();
  const { w, pre, call } = m;
  const item = {
    ...pre,
    outcome: 'start',
    next: 'upkeep',
    reason: 'eligible upkeep',
    sources: {
      review: 'blocked',
      implement: 'blocked',
      refine: 'blocked',
      pending: 'blocked',
      handoffs: 'blocked',
      upkeep: 1
    },
    blockers: ['resolve review permission, dependency or binding']
  };
  const auth = m.confirm({
    pre: item,
    probe: { ...m.probe, access: 'denied' }
  });
  const first = call('begin', { ...w.dispatch(auth), pre: item });
  assert.deepEqual(first.actions, ['upkeep']);
  const access = { ...auth, supervisor: first.supervisor };
  assert.deepEqual(call('entry', access).actions, ['upkeep']);
  call('receipt', { ...auth, ...observed(first) });
  call('settle', {
    ...auth,
    ...completion(first, {
      outcome: 'yield',
      complete: false,
      remaining: ['another step'],
      used: { ...first.used, upkeep: 1 }
    })
  });
  const used = call('status', auth).queue[0].pre.used;
  call(
    'begin',
    { ...w.dispatch(auth), pre: { ...item, used, next: 'implement' } },
    false
  );
  const next = call('begin', { ...w.dispatch(auth), pre: { ...item, used } });
  assert.equal(next.task, first.task);
  assert.deepEqual(next.actions, ['upkeep']);
});
for (const reason of ['unknown access', 'uncovered route', 'withdrawn read']) {
  test(
    'independent upkeep survives a parked Linear check for ' + reason,
    () => {
      using m = linear();
      const { w, pre, call } = m;
      const client =
        reason === 'uncovered route'
          ? { ...m.probe.client, billing: 'api' }
          : m.probe.client;
      const due = { ...pre, sources: { upkeep: 1 }, due: ['write-docs'] };
      const auth = m.confirm({
        pre: due,
        probe: {
          client,
          access: reason === 'unknown access' ? 'unknown' : 'verified'
        }
      });
      if (reason === 'withdrawn read')
        call('narrow', {
          ...auth,
          repo: due.repo,
          operator: true,
          actions: ['implement', 'reconcile', 'upkeep']
        });
      const held = call('begin', { ...m.dispatch(auth), client, pre: due });
      assert.equal(held.outcome, 'blocked');
      assert.equal(held.recheck, 'upkeep');
      const pending = call('status', auth);
      assert.equal(pending.intent, null);
      assert.equal(pending.queue[0].denied, true);
      const followup = {
        ...due,
        trackerDenied: true,
        outcome: 'start',
        next: 'upkeep'
      };
      call(
        'begin',
        { ...w.dispatch(auth), pre: { ...followup, next: 'implement' } },
        false
      );
      const maintenance = call('begin', { ...w.dispatch(auth), pre: followup });
      assert.deepEqual(maintenance.actions, ['upkeep']);
      assert.equal(maintenance.task, pending.queue[0].task);
      assert.equal(maintenance.trackerDenied, true);
      assert.equal(maintenance.used.starts, 0);
      assert.ok(
        call('report', auth).decisions.some(
          (d: { remedy: string }) => d.remedy === held.reason
        )
      );
    }
  );
}
test('withdrawing the reserved probe leaves a verified non-start eligible for independent upkeep', () => {
  using m = linear();
  const { w, pre, call } = m;
  const due = { ...pre, sources: { upkeep: 1 }, due: ['write-docs'] };
  const auth = m.confirm({ pre: due });
  const first: Visit = call('begin', { ...m.dispatch(auth), pre: due });
  const key = { ...auth, supervisor: first.supervisor };
  call('narrow', {
    ...auth,
    repo: first.repo,
    operator: true,
    actions: ['implement', 'reconcile', 'upkeep']
  });
  call('entry', key, false);
  const proof = {
    ...key,
    notStarted: true,
    absence: 'operator withdrew check before launch',
    reconciled: true,
    charges: [],
    workers: [],
    locks: []
  };
  call('absent', { ...proof, charges: ['unknown'] }, false);
  assert.equal(call('absent', proof).recheck, 'upkeep');
  const current = {
    ...w.dispatch(auth),
    pre: { ...due, trackerDenied: true, outcome: 'start', next: 'upkeep' }
  };
  call(
    'begin',
    { ...current, pre: { ...current.pre, next: 'implement' } },
    false
  );
  const next = call('begin', current);
  assert.equal(next.task, first.task);
  assert.equal(next.deadline, first.deadline);
  assert.deepEqual(next.actions, ['upkeep']);
  assert.deepEqual(next.used, first.used);
  call('absent', {
    ...proof,
    supervisor: next.supervisor,
    absence: 'verified failed before the start'
  });
  assert.equal(call('status', auth).queue.length, 0);
});
test('Linear settings alone cannot block a repository that only checks upkeep', () => {
  using m = linear();
  const pre = {
    ...m.pre,
    sources: { upkeep: 0 },
    outcome: 'quiet',
    next: null,
    reason: 'nothing due'
  };
  const auth = m.confirm({ actions: ['upkeep'], pre, probe: undefined });
  const result = m.call('begin', { ...m.w.dispatch(auth), pre });
  assert.equal(result.outcome, 'quiet');
  assert.equal(m.call('status', auth).queue.length, 0);
});

test('no probe for an unavailable route, uncovered billing, or missing access', () => {
  for (const access of ['denied', 'unknown', 'unfunded']) {
    using m = linear();
    const client =
      access === 'unfunded'
        ? { ...m.probe.client, billing: 'unknown' }
        : m.probe.client;
    const auth = m.confirm({
      probe: { client, access: access === 'unfunded' ? 'verified' : access }
    });
    const r = m.call('begin', { ...m.dispatch(auth), client });
    assert.equal(r.outcome, 'blocked');
    assert.equal(m.call('status', auth).intent, null);
  }
});
