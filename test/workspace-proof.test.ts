// A second use of the same stable list used to look like a fresh confirmation.
// These cases cross process and state-file boundaries rather than editing mocks.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import {
  world,
  observed,
  completion,
  type Visit
} from './fixtures/workspace.ts';

const clean = { reconciled: true, workers: [], locks: [], charges: [] };
test('even unchanged remembered selections require fresh authority, and state validates before dispatch', () => {
  using w = world();
  const close = (auth: object) =>
    w.call('unlock', { ...auth, ...clean, operator: true });
  close(w.confirm());
  const q = {
    ...w.preview,
    token: w.call('preview', w.preview).token,
    authority: 'second',
    operator: true
  };
  const auth = {
    run: w.call('confirm', q).run,
    t3: q.t3,
    authority: q.authority
  };
  close(auth);
  w.call('confirm', q, false);
  const third = w.confirm();
  const path = join(
    w.home,
    'state/tituskirch-skills/workspaces',
    third.run + '.json'
  );
  const state = JSON.parse(readFileSync(path, 'utf8'));
  state.queue[0].actions.push('merge-dev');
  writeFileSync(path, JSON.stringify(state));
  w.call('begin', w.dispatch(third), false);
});
test('a checkout with the same name and origin cannot replace an excluded copy or an active main clone', () => {
  using w = world(['first', 'next']);
  const { source, rows, call } = w;
  const first = rows[0]!.localPath;
  for (const role of ['temporary', 'external', 'alias']) {
    const tags = { ...source.tags, [first]: { ...source.tags[first], role } };
    const scan = call('scan', { source: { ...source, tags } });
    assert.equal(scan.candidates.length, 1, role);
  }
  const auth = w.confirm();
  execFileSync(
    'git',
    ['remote', 'set-url', 'origin', 'git@github.com:elsewhere/next.git'],
    { cwd: first, env: w.env }
  );
  const r = call('begin', w.dispatch(auth));
  assert.equal(r.outcome, 'blocked');
  assert.equal(call('begin', w.dispatch(auth, 1)).repo, 'github:team/next');
});

test('preview cannot seed a prior probe, extend the promised clock or dispatch on changed proof', () => {
  using w = world();
  const first = w.choices[0]!;
  for (const wrong of [
    { probeResult: { status: 'complete' } },
    { started: 0 },
    { deadline: w.preview.until + 90 },
    { task: 'earlier' }
  ]) {
    w.call(
      'preview',
      { ...w.preview, choices: [{ ...first, ...wrong }] },
      false
    );
  }
  const cutoff = w.preview.until - 1800;
  const plan = {
    ...w.preview,
    choices: [{ ...first, pre: { ...w.pre[0], deadline: cutoff } }]
  };
  const { run } = w.call('confirm', {
    ...plan,
    operator: true,
    authority: 'new',
    token: w.call('preview', plan).token
  });
  const auth = { run, authority: 'new', t3: plan.t3 };
  const d = w.dispatch(auth);
  const ticket: Visit = w.call('begin', {
    ...d,
    pre: { ...d.pre, deadline: w.preview.until }
  });
  assert.equal(ticket.deadline, cutoff);
  const { receipt, thread } = observed(ticket);
  w.call('receipt', { ...auth, receipt, thread });
  const op = {
    ...auth,
    thread: { ...thread, activeRunId: receipt.run },
    supervisor: ticket.supervisor
  };
  w.call('stop', { ...op, thread }, false);
  w.call('stop', op);
  w.call('entry', op, false);
  w.call('settle', { ...auth, ...completion(ticket) });
});

test('only named issues land, in order, and a queue cannot shift accepted work to another destination', () => {
  using w = world();
  const base = w.pre[0]!,
    delivery = {
      provider: 'github',
      target: 'github.com/team/work',
      default: 'main',
      branch: 'dev',
      destination: base.destination
    };
  const preview = {
    ...w.preview,
    choices: [
      {
        ...w.choices[0],
        actions: ['implement', 'merge-dev'],
        merges: ['12', '15'],
        delivery
      }
    ]
  };
  const { run } = w.call('confirm', {
    ...preview,
    operator: true,
    authority: 'new',
    token: w.call('preview', preview).token
  });
  const auth = { run, authority: 'new', t3: preview.t3 };
  const d = w.dispatch(auth),
    a: Visit = w.call('begin', d);
  w.call('receipt', { ...auth, ...observed(a) });
  for (const merged of [['18'], ['15'], ['15', '12']])
    w.call('settle', { ...auth, ...completion(a, { merged }) }, false);
  w.call('settle', {
    ...auth,
    ...completion(a, { outcome: 'yield', remaining: ['15'], merged: ['12'] })
  });
  const used = w.call('status', auth).queue[0].pre.used;
  const next = w.call('begin', { ...d, pre: { ...d.pre, used } });
  assert.deepEqual(next.merges, ['15']);
  assert.deepEqual(next.delivery, delivery);
  w.call('receipt', { ...auth, ...observed(next) });
  w.call('settle', { ...auth, ...completion(next, { merged: ['15'] }) });
  assert.equal(w.call('finish', { ...auth, ...clean }).totals.merged, 2);
});
test('private run records cannot be redirected into any listed checkout', () => {
  using w = world();
  const hidden = join(w.rows[0]!.localPath, 'unexpected state');
  w.env.XDG_STATE_HOME = hidden;
  const plan = w.call('preview', w.preview, false);
  assert.match(plan, /outside/);
  assert.equal(existsSync(hidden), false);
});

test('one unknown observation is enough to prevent an empty-queue claim after an interruption', () => {
  using w = world();
  const auth = w.confirm(),
    d = w.dispatch(auth);
  for (const sources of [
    { review: 'unknown' },
    { review: { status: 'partial', count: 0 } },
    {}
  ]) {
    w.call(
      'begin',
      { ...d, pre: { ...d.pre, outcome: 'quiet', next: null, sources } },
      false
    );
  }
  const first: Visit = w.call('begin', d);
  const { receipt, thread, status } = observed(first);
  for (const change of [
    { parentThreadId: null },
    { parentThreadId: 'other' },
    { relationshipToParent: null },
    { projectId: 'other' },
    { threadId: 'other' }
  ])
    w.call(
      'receipt',
      { ...auth, receipt, thread: { ...thread, ...change } },
      false
    );
  w.call('receipt', { ...auth, receipt, thread });
  const done = { ...auth, ...completion(first) };
  // A finished turn with live child work, another task or an active run is not the end.
  for (const change of [
    { status: { ...status, hasPendingChildRuns: true } },
    { status: { ...status, workState: 'waiting_for_children' } },
    { status: { ...status, taskId: 'node:other' } },
    { thread: { ...thread, activeRunId: receipt.run } }
  ])
    w.call('settle', { ...done, ...change }, false);
  w.call('settle', done);
});
