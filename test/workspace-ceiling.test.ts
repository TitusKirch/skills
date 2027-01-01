// Limits that change or run out while visits continue on the same ledger.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  world,
  observed,
  completion,
  type Visit
} from './fixtures/workspace.ts';

test('uncapped visits keep one confirmed task and accept only explicit narrowing', () => {
  using w = world();
  const limits = { starts: null, seconds: null };
  const pre = { ...w.pre[0], limits, deadline: null };
  const plan = {
    ...w.preview,
    until: null,
    choices: [{ ...w.choices[0], pre }]
  };
  for (const bad of [{ starts: null }, { starts: null, seconds: false }]) {
    w.call(
      'preview',
      { ...plan, choices: [{ ...w.choices[0], pre: { ...pre, limits: bad } }] },
      false
    );
  }
  const auth = w.confirm(plan);
  const dispatch = { ...w.dispatch(auth), pre };
  const e = w.call('begin', dispatch);
  assert.equal(e.deadline, null);
  assert.deepEqual(e.limits, limits);
  w.call('receipt', { ...auth, ...observed(e) });
  w.call('settle', {
    ...auth,
    ...completion(e, { outcome: 'yield', remaining: ['next'] })
  });
  const next = w.call('status', auth).queue[0];
  assert.equal(next.task, e.task);
  assert.equal(next.pre.used.starts, 1);
  const edit = { ...auth, repo: e.repo, operator: true };
  w.call('narrow', { ...edit, limits: { starts: 10, seconds: 14400 } });
  const again = w.call('begin', {
    ...dispatch,
    pre: { ...pre, used: next.pre.used }
  });
  assert.equal(again.task, e.task);
  assert.deepEqual(again.limits, { starts: 10, seconds: 14400 });
  assert.ok(again.deadline <= e.started + 14400);
  w.call('narrow', { ...edit, limits: { starts: null } }, false);
});

test('one smaller grant changes a live ticket and expiry survives settlement', () => {
  using w = world(['one', 'two']);
  const { call, choices, preview, pre } = w;
  const route = { ...w.client, provider: 'claude' };
  const delivery = {
    provider: 'github',
    target: 'github.com/team/one',
    branch: 'dev',
    default: 'main',
    destination: pre[0]!.destination
  };
  const req = {
    ...preview,
    choices: [
      {
        ...choices[0],
        actions: ['implement', 'review', 'merge-dev'],
        merges: ['12', '9', '3'],
        delivery,
        clients: [w.client, route]
      },
      choices[1]
    ]
  };
  const authority = 'original';
  const { run } = call('confirm', {
    ...req,
    token: call('preview', req).token,
    operator: true,
    authority
  });
  const auth = { run, authority, t3: preview.t3 };
  const a: Visit = call('begin', w.dispatch(auth));
  const edit = { ...auth, repo: a.repo, operator: true };
  const changes = {
    merges: ['12', '3'],
    clients: [route],
    limits: { starts: 1, seconds: 10 }
  };
  for (const wrong of [
    { merges: ['9', '12'] },
    { clients: [{ ...route, billing: 'api' }] },
    { actions: ['approve'] },
    { limits: { seconds: 20000, starts: 1 } },
    { until: preview.until + 1 }
  ]) {
    call('narrow', { ...edit, ...wrong }, false);
  }
  call('narrow', { ...edit, ...changes });
  const access = { ...auth, supervisor: a.supervisor };
  const b = call('entry', access);
  assert.deepEqual(b.merges, ['12', '3']);
  assert.deepEqual(b.clients, [route]);
  assert.ok(b.deadline <= a.started + 10);
  call('narrow', { ...auth, until: 1, operator: true });
  call('entry', access, false);
  const { receipt, thread } = observed(a);
  call('receipt', { ...auth, receipt, thread });
  call('settle', { ...auth, ...completion(a, { merged: ['12', '3'] }) });
  assert.equal(call('report', auth).totals.merged, 2);
  call('begin', w.dispatch(auth, 1), false);
  assert.equal(call('status', auth).until, 1);
});

test('a zero ceiling before dispatch retains one fresh check of the due step', () => {
  using w = world();
  w.choices[0]!.actions.push('upkeep');
  const auth = w.confirm(),
    d = w.dispatch(auth);
  const pre = {
    ...d.pre,
    sources: { implement: 1, upkeep: 1 },
    due: ['write-docs']
  };
  const a: Visit = w.call('begin', { ...d, pre });
  const key = { ...auth, supervisor: a.supervisor };
  w.call('narrow', {
    ...auth,
    repo: a.repo,
    operator: true,
    limits: { starts: 0 }
  });
  w.call('entry', key, false);
  const proof = {
    ...key,
    notStarted: true,
    absence: 'no start after lower ceiling',
    reconciled: true,
    charges: [],
    workers: [],
    locks: []
  };
  assert.equal(w.call('absent', proof).recheck, 'upkeep');
  const fresh = w.call('begin', { ...d, pre: { ...pre, next: 'upkeep' } });
  assert.equal(fresh.task, a.task);
  assert.equal(fresh.limits.starts, 0);
  assert.deepEqual(fresh.actions, ['upkeep']);
  assert.equal(
    w.call('entry', { ...auth, supervisor: fresh.supervisor }).turn,
    'upkeep'
  );
});
test('crossing the start ceiling leaves one due upkeep turn on the same ledger', () => {
  using w = world();
  w.choices[0]!.actions.push('upkeep');
  w.pre[0]!.limits = { ...w.pre[0]!.limits, starts: 1 };
  const auth = w.confirm(),
    d = w.dispatch(auth);
  const e: Visit = w.call('begin', d);
  w.call('receipt', { ...auth, ...observed(e) });
  w.call('settle', {
    ...auth,
    ...completion(e, { outcome: 'limit', remaining: ['next', 'upkeep'] })
  });
  const next = w.call('status', auth).queue[0];
  assert.equal(next?.task, e.task);
  const q = {
    ...d,
    pre: {
      ...d.pre,
      used: next.pre.used,
      next: 'upkeep',
      sources: { upkeep: 1, implement: 1 }
    }
  };
  const visit = w.call('begin', q);
  assert.equal(visit.deadline, e.deadline);
  assert.equal(visit.used.starts, 1);
  w.call('receipt', { ...auth, ...observed(visit) });
  w.call('settle', {
    ...auth,
    ...completion(visit, {
      outcome: 'limit',
      remaining: ['next'],
      used: { ...visit.used, upkeep: 1 }
    })
  });
  assert.equal(w.call('status', auth).queue.length, 0);
  const report = w.call('report', auth);
  assert.equal(report.repositories[0].used.upkeep, 1);
  assert.equal(report.totals.limit, 1);
});
test('a visit at the start ceiling admits due upkeep once, never a new issue', () => {
  using w = world(['due', 'ceiling']);
  for (const c of w.choices) c.actions.push('upkeep');
  for (const p of w.pre) p.limits = { ...p.limits, starts: 0 };
  const auth = w.confirm(),
    d = w.dispatch(auth);
  const entry: Visit = w.call('begin', {
    ...d,
    pre: { ...d.pre, next: 'upkeep', sources: { upkeep: 1 } }
  });
  assert.equal(entry.repo, 'github:team/due');
  assert.equal(
    w.call('entry', { ...auth, supervisor: entry.supervisor }).turn,
    'upkeep'
  );
  w.call('receipt', { ...auth, ...observed(entry) });
  const result = completion(entry, {
    used: { ...entry.used, seconds: 1, upkeep: 1 }
  });
  w.call('settle', { ...auth, ...result });
  const second = w.dispatch(auth, 1);
  assert.equal(
    w.call('begin', {
      ...second,
      pre: { ...second.pre, limits: { seconds: 14400, starts: 10 } }
    }).outcome,
    'limit'
  );
  assert.equal(w.call('status', auth).intent, null);
});
