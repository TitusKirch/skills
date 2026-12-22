// Unit fixtures can make both sides agree on invented IDs or counters. Exercise
// one whole run over the real repo-owned preflight, locks, ledger and result.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { it } from 'node:test';
import { herdr, install, names, snapshot } from './fixtures/workspace-mixed.ts';
import { completion, limits, used, world } from './fixtures/workspace.ts';

it('resumes one confirmed pass across five repositories without replaying a charge or leaking another checkout', () => {
  using w = world([...names]);
  const [work, quiet, busy, committed, sibling] = names;
  const repo = install(w);
  const hc = herdr(w);
  const original = snapshot(w);
  const id = (name: string) => 'github:team/' + name;
  function isolated(name: string, bytes: Buffer) {
    for (const other of names)
      if (other !== name)
        assert.ok(!bytes.includes(other), other + ' leaked into ' + name);
  }
  // Tracker pages, client proofs and worker outcomes are external observations.
  const queue = {
    [work]: [11, 12],
    [quiet]: [],
    [busy]: [31],
    [committed]: [41, 42],
    [sibling]: [51]
  };
  const read = (
    name: (typeof names)[number],
    confirmed = false,
    spent = used
  ) => ({
    repo: id(name),
    destination: 'github.com/team/' + name + '|account',
    tracker: 'github',
    limits,
    used: spent,
    deadline: w.preview.until,
    confirmed,
    proof: {
      client: true,
      billing: true,
      permissions: true,
      trust: true,
      dependencies: true,
      restrictions: true
    },
    approvals: name === quiet ? 1 : 0,
    sources: {
      review: queue[name].length,
      implement: name === sibling ? 1 : 0,
      refine: 0,
      handoffs: 0,
      pending: 0
    }
  });
  const choices = names.map((name, i) => ({
    ...w.choices[i]!,
    actions: ['review'],
    pre: repo(name, false).visit('preflight', read(name))
  }));
  const plan = { ...w.preview, choices };
  const preview = w.call('preview', plan);
  assert.deepEqual(
    choices.map((c) => c.pre.outcome),
    ['start', 'quiet', 'skipped', 'start', 'start']
  );
  assert.equal(choices[2]!.pre.lock.owner, 'other-owner');
  assert.equal(choices[3]!.pre.limits.starts, 1);
  assert.equal(choices[4]!.pre.sources.implement, undefined);
  assert.deepEqual(snapshot(w), original);
  assert.equal(hc.starts.length, 0);

  const grant = { authority: 'review only ' + preview.token, core: plan.core };
  const auth = {
    ...grant,
    ...w.call('confirm', {
      ...plan,
      ...grant,
      token: preview.token,
      operator: true
    })
  };
  const settled = { reconciled: true, charges: [], locks: [], workers: [] };
  const items: string[] = [];
  for (const name of [...names, work] as const) {
    const current = w.call('status', auth).queue[0];
    assert.equal(current.repo, id(name));
    const local = repo(name, true);
    const input = read(name, true, current.pre.used);
    const pre = local.visit('preflight', input);
    const dispatch = {
      ...auth,
      source: { ...w.source, listing: w.list() },
      pre,
      repo: id(name),
      launcher: hc.starts.length ? 't2' : 't1',
      reconciled: true,
      client: w.client
    };
    const ticket = w.call('begin', dispatch);
    if (name === quiet || name === busy) {
      assert.equal(ticket.outcome, name === quiet ? 'quiet' : 'skipped');
      continue;
    }
    const { supervisor, task } = ticket;
    assert.equal(ticket.repo, id(name));
    assert.equal(ticket.kind, 'supervisor');
    assert.equal(ticket.workspace, auth.run);
    assert.equal(task, current.task);
    assert.deepEqual(ticket.actions, ['review']);
    assert.deepEqual(ticket.client, w.client);
    assert.deepEqual(ticket.merges, []);
    isolated(name, Buffer.from(JSON.stringify(ticket)));
    assert.doesNotMatch(JSON.stringify(ticket), /\.tkstack/);
    const receipt = hc.start(ticket);
    const { address } = receipt;
    assert.deepEqual(
      w.call('receipt', { ...auth, receipt, terminal: hc.get(address) }),
      receipt
    );
    const entry = w.call('entry', { ...auth, supervisor });
    assert.equal(
      local.enter(
        entry,
        { ...input, limits: entry.limits, deadline: entry.deadline },
        address
      ),
      supervisor
    );
    const owner = local.owner();
    assert.ok(owner.includes('terminal=' + address));
    assert.ok(owner.includes('core=' + receipt.core));
    assert.ok(owner.includes('created=' + receipt.created_ms));
    const resume = entry.used.starts > 0;
    const ledger = resume
      ? local.task('continue', task)
      : local.task('begin', task, String(entry.limits.starts));
    assert.equal(ledger.used, entry.used.starts);
    assert.equal(ledger.allowance, entry.limits.starts);
    const item = id(name) + '#' + queue[name].shift();
    items.push(item);
    const worker = 'worker-' + supervisor;
    const admitted = local.task(
      'admit',
      task,
      supervisor,
      'review',
      item,
      'revision',
      'drain',
      '[]',
      JSON.stringify({
        workers: [worker],
        reconciled: true,
        deadline: entry.deadline
      })
    );
    assert.equal(admitted.state, 'admitted');

    // The launcher disappears after the first admission. Its persistent child
    // and charge survive. A fresh coordinator must observe both before advancing.
    const interrupted = name === work && !resume;
    const proof = interrupted ? { launcherEnded: true } : {};
    if (interrupted) {
      hc.observe(address, { ...hc.get(address), parent: null });
      const recovered = w.call('status', auth);
      assert.deepEqual(recovered.intent, ticket);
      assert.deepEqual(recovered.receipt, receipt);
      assert.deepEqual(w.call('entry', { ...auth, supervisor }), entry);
      const live = hc.get(recovered.receipt.address);
      w.call('receipt', {
        ...auth,
        ...proof,
        terminal: live,
        receipt: recovered.receipt
      });
      w.call('entry', { ...auth, supervisor }, false);
      assert.match(
        w.call('begin', { ...dispatch, launcher: 't2' }, false),
        /unresolved launch/
      );
      const held = local.visit('preflight', input);
      assert.equal(held.lock.owner, supervisor);
      const open = local.task('continue', recovered.intent.task);
      assert.equal(open.used, 1);
      assert.deepEqual(open.outstanding, [admitted.admission]);
    }
    const blocked = name === sibling;
    const done = local.task(
      'finish',
      task,
      supervisor,
      blocked ? 'blocked' : 'accepted',
      JSON.stringify([{ id: worker, state: 'ended', proof: 'observed exit' }])
    );
    assert.equal(done.used, ledger.used + 1);
    assert.deepEqual(done.outstanding, []);
    const remaining = queue[name].map((n) => id(name) + '#' + n);
    const outcome = blocked
      ? 'blocked'
      : !remaining.length
        ? 'quiet'
        : done.remaining === 0
          ? 'limit'
          : 'yield';
    const result = local.visit('result', {
      entry,
      result: completion(entry, {
        outcome,
        reason: blocked ? 'scope unclear' : outcome,
        decisions: blocked ? ['Clarify the scope of #51'] : [],
        accepted: blocked ? [] : [item],
        remaining: blocked ? [item] : remaining,
        used: {
          ...entry.used,
          starts: done.used,
          seconds: entry.used.seconds + 1
        }
      }).result
    });
    local.release(supervisor);
    const live = hc.get(address);
    const terminal = hc.observe(address, {
      ...live,
      state: 'finished',
      finished_ms: live.created_ms + 500
    });
    w.call('settle', {
      ...auth,
      ...settled,
      ...proof,
      supervisor,
      terminal,
      result
    });
  }
  assert.deepEqual(items, [
    id(work) + '#11',
    id(committed) + '#41',
    id(sibling) + '#51',
    id(work) + '#12'
  ]);
  const [first, , , last] = hc.starts;
  assert.equal(last!.task, first!.task);
  assert.equal(last!.deadline, first!.deadline);
  assert.equal(last!.used.starts, 1);
  assert.ok(last!.used.seconds >= 1);
  assert.equal(new Set(hc.starts.map((e) => e.supervisor)).size, 4);

  const report = w.call('finish', { ...auth, ...settled });
  assert.equal(report.reason, 'complete');
  assert.deepEqual(Object.keys(report).slice(0, 3), [
    'decisions',
    'totals',
    'repositories'
  ]);
  assert.ok(
    report.decisions.some(
      (d: { repo: string; remedy: string }) =>
        d.repo === id(sibling) && d.remedy === 'Clarify the scope of #51'
    )
  );
  assert.deepEqual(
    report.repositories.map((r: { repo: string; outcome: string }) => [
      r.repo,
      r.outcome
    ]),
    [
      [id(work), 'quiet'],
      [id(quiet), 'quiet'],
      [id(busy), 'skipped'],
      [id(committed), 'limit'],
      [id(sibling), 'blocked']
    ]
  );
  assert.equal(report.totals.approvals, 1);
  assert.equal(report.totals.accepted, 3);
  assert.equal(report.totals.merged, 0);
  assert.deepEqual(w.call('report', auth), report);

  const after = snapshot(w);
  for (const name of [work, committed, sibling]) {
    const file = join(
      name,
      '.git/tituskirch-skills/work/task-allowance.sqlite3'
    );
    const data = after.get(file)!;
    assert.ok(data.includes(id(name)));
    isolated(name, data);
    after.delete(file);
  }
  assert.deepEqual(after, original);
});
