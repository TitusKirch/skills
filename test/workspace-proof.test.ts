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

test('revoking an action during a visit prevents a new launch under its prior permission', () => {
  using w = world();
  const auth = w.confirm(),
    d = w.dispatch(auth);
  const ticket: Visit = w.call('begin', d);
  w.call('narrow', { ...auth, operator: true, repo: ticket.repo, actions: [] });
  w.call('entry', { ...auth, supervisor: ticket.supervisor }, false);
  const e = w.call('status', auth);
  assert.equal(e.intent.supervisor, ticket.supervisor);
});

for (const rule of [{ actions: ['review'] }, { limits: { starts: 0 } }]) {
  test(
    'a restricted implementation cannot acquire an entry before launch: ' +
      JSON.stringify(rule),
    () => {
      using w = world();
      w.choices[0]!.actions.push('review');
      const auth = w.confirm();
      const ticket: Visit = w.call('begin', w.dispatch(auth));
      const key = { ...auth, supervisor: ticket.supervisor };
      assert.equal(w.call('entry', key).turn, 'implement');
      w.call('narrow', { ...auth, ...rule, operator: true, repo: ticket.repo });
      w.call('entry', key, false);
      assert.equal(w.call('status', auth).intent.supervisor, ticket.supervisor);
      w.call('begin', w.dispatch(auth), false);
      w.call('absent', {
        ...key,
        ...clean,
        notStarted: true,
        absence: 'checked no thread or charge'
      });
      assert.equal(w.call('finish', { ...auth, ...clean }).totals.skipped, 1);
    }
  );
}
function delivery(merges = ['12', '15']) {
  const w = world(),
    target = w.pre[0]!.destination;
  const plan = {
    ...w.preview,
    choices: [
      {
        ...w.choices[0],
        actions: ['implement', 'merge-dev'],
        merges,
        delivery: {
          provider: 'github',
          target: 'github.com/team/work',
          default: 'main',
          branch: 'dev',
          destination: target
        }
      }
    ]
  };
  const { run } = w.call('confirm', {
    ...plan,
    operator: true,
    authority: 'confirmed',
    token: w.call('preview', plan).token
  });
  const auth = { run, t3: plan.t3, authority: 'confirmed' };
  const a: Visit = w.call('begin', w.dispatch(auth));
  w.call('receipt', { ...auth, ...observed(a) });
  return {
    w,
    auth,
    a,
    target,
    [Symbol.dispose]() {
      w[Symbol.dispose]();
    }
  };
}
test('a submission proven to predate narrowing can land, without restoring withdrawn permission', () => {
  using m = delivery();
  const { w, a, auth } = m;
  const q = { ...auth, repo: a.repo, operator: true, merges: ['15'] };
  w.call('narrow', q);
  const read = w.call('entry', { ...auth, supervisor: a.supervisor });
  assert.deepEqual(read.merges, ['15']);
  const result = { ...auth, ...completion(a, { merged: ['12'] }) };
  w.call('settle', result, false);
  for (const issues of [['other'], ['15'], ['12', '15']])
    w.call(
      'settle',
      { ...result, prior: { issues, evidence: 'queue receipt' } },
      false
    );
  w.call('settle', {
    ...result,
    prior: { issues: ['12'], evidence: 'queue receipt before change' }
  });
  const row = w.call('finish', { ...auth, ...clean }).repositories[0];
  assert.deepEqual(row.merged, ['12']);
  assert.equal(row.queued.length, 0);
});
test('a queued submission keeps the order that applied between two restrictions', () => {
  using m = delivery();
  const { w, a, auth } = m;
  const q = { ...auth, repo: a.repo, operator: true };
  w.call('narrow', { ...q, merges: ['15'] });
  w.call('narrow', { ...q, merges: [] });
  const result = { ...auth, ...completion(a, { merged: ['15'] }) };
  w.call('settle', result, false);
  w.call('settle', {
    ...result,
    prior: { issues: ['15'], evidence: 'verified before second change' }
  });
  const row = w.call('finish', { ...auth, ...clean }).repositories[0];
  assert.deepEqual(row.merged, ['15']);
});

test('multiple confirmed submissions follow the applicable orders through successive restrictions', () => {
  using m = delivery(['12', '15', '20']);
  const { w, a, auth } = m;
  for (const merges of [['20'], []])
    w.call('narrow', { ...auth, operator: true, repo: a.repo, merges });
  const proof = (issues: string[]) => ({
    ...auth,
    ...completion(a, { merged: issues }),
    prior: { issues, evidence: 'two verified submissions in sequence' }
  });
  for (const wrong of [
    ['15', '20'],
    ['20', '12'],
    ['12', '20', '15'],
    ['12', '22']
  ])
    w.call('settle', proof(wrong), false);
  w.call('settle', proof(['12', '20']));
  assert.deepEqual(
    w.call('finish', { ...auth, ...clean }).repositories[0].merged,
    ['12', '20']
  );
});

test('a queued delivery can land between turns after the next issue is withdrawn', () => {
  using m = delivery();
  const { w, auth, a, target } = m;
  const { supervisor, task, repo } = a;
  w.call('settle', {
    ...auth,
    ...completion(a, { outcome: 'yield', queued: ['12'], remaining: ['15'] })
  });
  assert.deepEqual(w.call('status', auth).queue[0].merges, ['15']);
  w.call('narrow', { ...auth, repo, operator: true, merges: [] });
  const d = w.dispatch(auth),
    used = w.call('status', auth).queue[0].pre.used;
  w.call('begin', {
    ...d,
    pre: {
      ...d.pre,
      used,
      next: null,
      outcome: 'quiet',
      sources: { review: 0, implement: 0, refine: 0, handoffs: 0, pending: 0 },
      reason: 'fresh empty read'
    }
  });
  assert.notEqual(w.call('report', auth).repositories[0].outcome, 'quiet');
  const receipt = {
    ...auth,
    supervisor,
    task,
    repo,
    destination: target,
    issue: '12',
    evidence: 'verified real candidate and target landing'
  };
  for (const change of [
    { repo: 'else' },
    { supervisor: 'foreign' },
    { issue: '15' },
    { task: 'changed' },
    { destination: 'stale' },
    { evidence: '' }
  ])
    w.call('landed', { ...receipt, ...change }, false);
  w.call('landed', receipt);
  w.call('landed', receipt);
  const report = w.call('finish', { ...auth, ...clean });
  assert.equal(report.totals.queued, 0);
  assert.equal(report.totals.merged, 1);
  assert.equal(report.repositories[0].outcome, 'quiet');
  assert.ok(JSON.stringify(report).includes(receipt.evidence));
});
