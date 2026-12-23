// Permission withdrawn while a visit runs. Every step is its own process, so an
// earlier grant can only survive through the state file.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import {
  world,
  observed,
  completion,
  type Visit
} from './fixtures/workspace.ts';

const clean = { reconciled: true, workers: [], locks: [], charges: [] };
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
