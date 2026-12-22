import assert from 'node:assert/strict';
import { test } from 'node:test';
import { herdr, install, names, snapshot } from './fixtures/workspace-mixed.ts';
import { limits, used, world } from './fixtures/workspace.ts';

// Case 4 needs the installed supervisor's trust result and a lost Herdr receipt.
test('five missing trust proofs leave one synthetic turn before the next operator message', () => {
  using w = world([...names]);
  const repo = install(w),
    hc = herdr(w),
    before = snapshot(w);
  const choices = names.map((name, i) => {
    const choice = w.choices[i];
    assert.ok(choice?.pre);
    const pre = repo(name, false).visit('preflight', {
      repo: choice.pre.repo,
      destination: 'github.com/team/' + name + '|account',
      tracker: 'github',
      limits,
      used,
      deadline: w.preview.until,
      proof: {
        client: true,
        trust: false,
        permissions: true,
        billing: true,
        dependencies: true,
        restrictions: true
      }
    });
    return { ...choice, actions: ['review'], pre };
  });
  const rehearsal = w.rehearsal();
  const plan = { ...w.preview, choices, rehearsal };
  const { call } = w;
  const proposal = call('preview', plan);
  assert.deepEqual(proposal.gaps, {
    'verify trust': choices.map((c) => c.pre.repo)
  });
  assert.equal(hc.starts.length, 0);
  const grant = { authority: 'visits and one rehearsal', core: plan.core };
  const auth = {
    ...grant,
    ...call('confirm', {
      ...grant,
      ...plan,
      token: proposal.token,
      operator: true
    })
  };
  for (const { pre } of choices)
    call('narrow', {
      ...auth,
      repo: pre.repo,
      operator: true,
      constraints: ['describe-only']
    });

  const clean = {
    ...auth,
    reconciled: true,
    locks: [],
    workers: [],
    charges: []
  };
  const start = { ...clean, launcher: 't1', trust: true };
  for (const { pre } of choices) {
    assert.equal(call('status', auth).next, 'visit');
    const hold = call('begin', {
      ...start,
      source: w.source,
      repo: pre.repo,
      pre
    });
    assert.equal(hold.outcome, 'blocked');
    assert.equal(hold.supervisor, undefined);
  }
  assert.equal(call('status', auth).next, 'rehearsal');
  const { supervisor } = call('rehearse', start);
  const entry = call('entry', { ...auth, supervisor });
  assert.deepEqual(entry.actions, ['describe']);
  const receipt = hc.start(entry);
  // Interrupt before saving the receipt. Recovery observes the existing start.
  assert.equal(call('status', auth).next, 'reconcile');
  call('rehearse', start, false);
  const live = hc.get(receipt.address);
  call('receipt', { ...auth, receipt, terminal: live });
  const terminal = hc.observe(receipt.address, {
    ...live,
    state: 'finished',
    finished_ms: live.created_ms + 100
  });
  call('settle', {
    ...clean,
    terminal,
    supervisor,
    result: { evidence: 'private synthetic trace' }
  });
  assert.equal(call('status', auth).next, null);
  const report = call('finish', clean);
  assert.equal(report.rehearsal.outcome, 'simulated');
  assert.equal(report.totals.blocked, 5);
  assert.deepEqual(
    hc.starts.map((e) => e.path),
    [rehearsal.path]
  );
  assert.deepEqual(snapshot(w), before);
});
