import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  world,
  terminal,
  completion,
  type Visit
} from './fixtures/workspace.ts';

test('a peer proceeds immediately and a changed trust check resumes only the parked task', () => {
  using w = world(['parked', 'ready']);
  const { call, preview } = w,
    auth = w.confirm({ ...preview, rehearsal: w.rehearsal() });
  const d = w.dispatch(auth),
    deadline = preview.until - 120;
  const refused = {
    ...d.pre,
    outcome: 'blocked',
    reason: 'verify trust',
    blockers: ['verify trust'],
    next: null,
    deadline
  };
  const parked = call('begin', { ...d, pre: refused });
  const clean = { workers: [], locks: [], charges: [], reconciled: true };
  assert.equal(call('status', auth).next, 'visit');
  call('rehearse', { ...auth, ...clean, launcher: 't1', trust: true }, false);
  const peer = call('begin', w.dispatch(auth, 1));
  const clear = {
    ...d,
    ...clean,
    change: 'confirmed checkout trust',
    pre: { ...d.pre, evidence: ['trust'] }
  };
  call('recheck', clear, false);
  call('receipt', { ...auth, ...terminal(peer) });
  call('settle', { ...auth, ...completion(peer) });
  call('begin', d, false);
  call('recheck', { ...clear, change: '' }, false);
  call('recheck', { ...clear, pre: refused }, false);
  call('recheck', { ...clear, pre: d.pre }, false);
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
    reason: 'verify trust',
    blockers: ['verify trust'],
    next: null,
    deadline
  };
  const first = call('begin', { ...d, pre: refused });
  const update = {
    ...d,
    workers: [],
    locks: [],
    charges: [],
    change: 'trust confirmed',
    pre: {
      ...refused,
      evidence: ['trust'],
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
    pre: { ...d.pre, evidence: ['trust', 'billing'] }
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
  const trust = 'verify trust',
    billing = 'verify billing',
    permissions = 'verify permissions';
  const first = blocked([trust, billing], ['client', 'permissions']);
  const parked = call('begin', { ...d, pre: first });
  const check = (change: string, pre: object, ok = true) =>
    call(
      'recheck',
      { ...d, workers: [], locks: [], charges: [], change, pre },
      ok
    );

  check(
    'reordered',
    blocked([billing, trust], ['permissions', 'client']),
    false
  );
  const added = blocked([trust, billing, permissions], ['client']);
  added.limits = { starts: 1, seconds: 600 };
  assert.equal(check('permission lost', added).task, parked.task);
  const partial = blocked([trust, permissions], ['client', 'billing']);
  check('permission lost', partial, false);
  assert.equal(check('billing confirmed', partial).task, parked.task);
  check('same proofs', partial, false);
  const remaining = blocked([permissions], ['client', 'billing', 'trust']);
  check('trust confirmed', remaining);
  assert.deepEqual(call('report', auth).repositories[0].pre.blockers, [
    permissions
  ]);
  assert.equal(call('status', auth).intent, null);
  const clear = { ...d.pre, evidence: [...remaining.evidence, 'permissions'] };
  for (const prior of [
    'permission lost',
    'billing confirmed',
    'trust confirmed'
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
    at(3, { outcome: 'blocked', next: null, reason: 'verify trust' }).reason,
    'verify trust'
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
  const auth = { run, authority, core: preview.core };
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
  const { receipt, terminal: get } = terminal(a);
  call('receipt', { ...auth, receipt, terminal: get });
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
  w.call('receipt', { ...auth, ...terminal(e) });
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
  w.call('receipt', { ...auth, ...terminal(visit) });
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
  w.call('receipt', { ...auth, ...terminal(entry) });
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
