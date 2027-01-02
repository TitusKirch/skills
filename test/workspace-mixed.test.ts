// Unit fixtures can make both sides agree on invented IDs or counters. Exercise
// one whole run over the real repo-owned preflight, locks, ledger and result.
import assert from 'node:assert/strict';
import { join } from 'node:path';
import { it } from 'node:test';
import { parent } from './fixtures/t3.ts';
import {
  fleet,
  launchGuard,
  supervisorLaunch
} from './fixtures/workspace-dispatch.ts';
import {
  install,
  names,
  snapshot,
  threads
} from './fixtures/workspace-mixed.ts';
import { parallel, type Ticket } from './fixtures/workspace-overlap.ts';
import {
  completion,
  limits,
  observed,
  used,
  world
} from './fixtures/workspace.ts';

it('a plain folder or unrelated coordinator parks an unavailable writer before either hold', () => {
  using w = parallel(['writer', 'independent']);
  using h = launchGuard(w);
  const auth = w.confirm(w.plan);
  const e: Ticket = w.call('begin', w.dispatch(auth));
  h.git(e.path, 'commit', '-q', '--allow-empty', '-m', 'target');
  for (const source of [w.home, h.launch]) {
    h.t3.root('main', { worktreePath: source });
    const { checked } = supervisorLaunch(h, w, e, source);
    h.held(checked(e, true), /worktree support and project/);
  }
  const ledger = w.task(e, 'begin');
  assert.equal(ledger.used, 0);
  assert.deepEqual(ledger.outstanding, []);
  assert.equal(
    w.call('absent', {
      ...auth,
      ...w.clean,
      supervisor: e.supervisor,
      ledger,
      notStarted: true,
      absence: 'dry preflight refused',
      hold: 'verify target worktree'
    }).outcome,
    'blocked'
  );
  assert.deepEqual(w.call('status', auth).visits, {});
  const peer = w.call('begin', w.dispatch(auth, 1));
  assert.equal(peer.repo, w.pre[1]!.repo);
  w.start(auth, peer);
  w.call('settle', w.done(auth, peer));
  assert.equal(w.call('finish', { ...auth, ...w.clean }).totals.blocked, 1);
});

it('a delegated coordinator still needs a route to the target worktree', () => {
  using w = parallel(['writer']);
  using h = launchGuard(w);
  const coordinator = parent(h, {
    use: 'design',
    skill: 'supervise-workspace'
  });
  Object.assign(h.env, coordinator.vars);
  const e: Ticket = w.call('begin', {
    ...w.dispatch(w.confirm(w.plan)),
    launcher: coordinator.child
  });
  h.git(e.path, 'commit', '-q', '--allow-empty', '-m', 'target');
  const { checked } = supervisorLaunch(h, w, e);
  h.held(checked(e, true), /worktree support and project/);
});

it('an inherited target worktree requires exact project, base and support evidence before reservation', () => {
  using w = parallel(['writer']);
  using h = launchGuard(w);
  const e: Ticket = w.call('begin', w.dispatch(w.confirm(w.plan)));
  h.git(e.path, 'commit', '-q', '--allow-empty', '-m', 'target');
  const base = h.git(e.path, 'rev-parse', 'HEAD');
  const source = join(w.home, 'linked');
  h.git(e.path, 'worktree', 'add', '-q', '--detach', source);
  h.t3.root('main', { worktreePath: source });
  const { checked, selection } = supervisorLaunch(h, w, e);
  const worktree = { ...selection.worktree, base };
  for (const change of [
    { supported: false },
    { base: 'other' },
    { projectId: 'elsewhere' }
  ])
    h.held(
      checked(e, true, { worktree: { ...worktree, ...change } }),
      /worktree/
    );
  assert.equal(h.ok(checked(e, true, { worktree })).restricted, false);
});

it('a supervisor continuation settles the checked latest answer once, keeping the launch receipt', () => {
  using f = fleet();
  const { w, auth } = f;
  const a = f.start();
  a.transfer();
  const latest = a.resume();
  assert.notEqual(latest.activeRunId, a.receipt.run);
  const wake = a.finish();
  assert.deepEqual(wake.ledger.outstanding, []);
  assert.deepEqual(f.holds(), []);
  for (const run of [a.receipt.run, 'unrelated'])
    w.call(
      'settle',
      {
        ...wake,
        thread: { ...wake.thread, latestRunId: run },
        status: { ...wake.status, latestTerminalRunId: run }
      },
      false
    );
  w.call(
    'settle',
    { ...wake, status: { ...wake.status, taskId: 'unrelated' }, result: null },
    false
  );
  w.call(
    'settle',
    { ...wake, status: { ...wake.status, hasPendingChildRuns: true } },
    false
  );
  const done = w.call('settle', wake);
  assert.equal(done.used.starts, 1);
  assert.deepEqual(w.call('settle', wake), done);
  assert.deepEqual(w.call('status', auth).history[0].receipt, a.receipt);
});

it('a verified continuation can be stopped and reconciled without a result', () => {
  using f = fleet();
  const { w, auth } = f;
  const a = f.start();
  a.transfer();
  const thread = a.resume();
  const key = { ...auth, supervisor: a.e.supervisor };
  for (const run of [a.receipt.run, 'unrelated'])
    w.call(
      'stop',
      { ...key, thread: { ...thread, activeRunId: run, latestRunId: run } },
      false
    );
  assert.equal(w.call('stop', { ...key, thread }).task, a.receipt.task);
  w.call('begin', f.dispatch(1, [a]), false);
  const wake = { ...a.finish(), result: null };
  assert.equal(w.call('settle', wake).outcome, 'unknown');
  assert.equal(w.call('status', auth).ready, w.pre[1]!.repo);
});

it('four slots cover two guarded reviews, reverse wakes and a refill beside a resumed supervisor', () => {
  using f = fleet();
  const { w, auth } = f;
  const a = f.start();
  a.transfer();
  const b = f.start(1, [a]);
  b.transfer();
  w.call(
    'receipt',
    {
      ...auth,
      supervisor: b.e.supervisor,
      receipt: a.receipt,
      thread: f.h.t3.get(a.receipt.thread)
    },
    false
  );
  assert.deepEqual(
    f.holds(),
    [a.e.supervisor, b.e.supervisor, ...a.e.first, ...b.e.first].sort()
  );
  const first = a.delegate(),
    second = b.delegate();
  w.call('begin', f.dispatch(3, [a, b]), false);
  second();
  const wake = b.finish();
  w.call('settle', { ...wake, supervisor: a.e.supervisor }, false);
  assert.equal(w.call('settle', wake).repo, b.e.repo);
  assert.equal(w.call('settle', wake).repo, b.e.repo);
  assert.deepEqual(f.holds(), [a.e.supervisor, ...a.e.first].sort());
  w.call('begin', f.dispatch(3, [a]), false);
  const live = first();
  const next = f.dispatch(3, [a]);
  for (const run of [a.receipt.run, wake.thread.latestRunId]) {
    const peer = { ...live, activeRunId: run, latestRunId: run };
    w.call('begin', { ...next, live: { [a.e.supervisor]: peer } }, false);
  }
  const c = f.start(3, [a]);
  assert.equal(c.e.limits.starts, 1);
  c.transfer();
  assert.equal(f.holds().length, 4);
  c.delegate()();
  w.call('settle', c.finish());
  w.call('settle', a.finish());
  assert.deepEqual(f.holds(), []);
  const report = w.call('finish', { ...auth, ...w.clean });
  assert.deepEqual(
    report.repositories.map((r: Ticket) => r.repo),
    w.pre.map((p) => p.repo)
  );
  assert.deepEqual(
    report.repositories.map((r: Ticket) => r.used?.starts),
    [1, 1, undefined, 1, undefined]
  );
  assert.equal(report.totals.quiet, 3);
  assert.equal(report.totals.accepted, 3);
  assert.deepEqual(
    report.repositories.flatMap((r: { accepted: string[] }) => r.accepted),
    [a, b, c].map(({ e }) => e.repo + '#1')
  );
});

it('one confirmed task can review first and then fund both authorized refinement workers together', () => {
  using f = fleet({ pair: true });
  const { w, auth, h } = f;
  const plan = w.call('status', auth).queue[0];
  assert.equal(plan.pre.next, 'review');
  assert.equal(plan.pre.group, 2);
  w.call('begin', { ...f.dispatch(0, []), first: ['first', 'second'] }, false);
  const a = f.start();
  assert.equal(a.e.first.length, 1);
  a.transfer();
  a.delegate()();
  const res = w.call(
    'settle',
    a.finish({ outcome: 'yield', remaining: ['refine'] })
  );
  assert.equal(res.used.starts, 1);
  assert.deepEqual(res.accepted, [a.e.repo + '#1']);
  const b = f.start(0, [], res.used);
  assert.equal(b.e.turn, 'refine');
  assert.equal(b.e.task, a.e.task);
  assert.equal(b.e.deadline, a.e.deadline);
  assert.equal(b.e.first.length, 2);
  assert.equal(b.transfer().binding, plan.pre.binding);
  assert.deepEqual(f.holds(), [b.e.supervisor, b.e.first[0]].sort());
  const ledger = w.task(b.e, 'status', '{}');
  assert.equal(ledger.occupied, 3);
  assert.equal(ledger.stages.refine.used, 1);
  assert.equal(ledger.stages.review.used, 1);
  h.held(b.nested({ attempt: 'third' }));
  const launched = b.e.first.map((attempt) => {
    const plan = h.ok(b.nested({ attempt }, false));
    const reply = h.t3.start(plan, b.receipt.thread);
    h.ok(h.call(b.receipt.thread, ['receipt', plan.assignment], reply));
    assert.equal(
      h.ok(h.accept(plan.assignment, reply.childThreadId)).attempt,
      attempt
    );
    return { plan, reply };
  });
  w.call('narrow', {
    ...auth,
    operator: true,
    repo: b.e.repo,
    actions: ['review']
  });
  h.held(b.nested());
  for (const { plan, reply } of launched) {
    h.t3.change(reply.childThreadId, { activeRunId: null });
    h.ok(h.call(b.receipt.thread, ['settle', plan.assignment]));
  }
  assert.equal(w.call('settle', b.finish()).used.starts, 2);
  assert.deepEqual(f.holds(), []);
});

it('only a settled group frees its slots while its supervisor retains ownership and charges', () => {
  for (const transfer of [true, false]) {
    using w = parallel(['left', 'right'], 3);
    const auth = w.confirm(w.plan);
    const a: Ticket = w.call('begin', w.dispatch(auth));
    const key = { ...auth, supervisor: a.supervisor };
    const held = w.reserve(a);
    w.call('entry', { ...key, ledger: held.hold });
    w.call('receipt', { ...key, ...observed(a) });
    const live = transfer ? held.launch() : held.hold;
    const funded = w.call('entry', { ...key, ledger: live });
    const next = w.dispatch(auth, 1, [a]);
    w.call('begin', next, false);
    w.call(
      'entry',
      {
        ...key,
        ledger: { ...live, outstanding: [live.outstanding[0]], provisional: [] }
      },
      false
    );
    w.retire(a, !transfer);
    const ledger = w.task(a, 'continue');
    assert.equal(ledger.used, Number(transfer));
    assert.deepEqual(
      ledger.outstanding.map((r: { id: string }) => r.id),
      [a.supervisor]
    );
    w.call(
      'entry',
      {
        ...key,
        ledger: {
          ...ledger,
          outstanding: [{ ...ledger.outstanding[0], grant: 'substituted' }]
        }
      },
      false
    );
    w.call(
      'entry',
      { ...key, ledger: { ...ledger, provisional: null } },
      false
    );
    const remaining = w.call('entry', { ...key, ledger });
    assert.deepEqual(remaining.first, []);
    assert.notEqual(remaining.reservation, funded.reservation);
    assert.deepEqual(w.call('entry', { ...key, ledger }), remaining);
    w.call(
      'entry',
      {
        ...key,
        ledger: {
          ...ledger,
          used: Number(!transfer),
          settledVisits: {
            [a.supervisor]: { id: a.first[0], charged: !transfer }
          }
        }
      },
      false
    );
    w.call('entry', { ...key, ledger: live }, false);
    assert.equal(w.call('status', next).ready, next.repo);
    w.call('begin', { ...next, first: a.first }, false);
    const b: Ticket = w.call('begin', next);
    w.start(auth, b);
    w.call('settle', w.done(auth, b));
    const change = transfer ? {} : { outcome: 'skipped', used: a.used };
    assert.equal(
      w.call('settle', w.done(auth, a, change, !transfer)).used.starts,
      Number(transfer)
    );
    w.call('finish', { ...auth, ...w.clean });
  }
});

it('only the exact funded review head can receive the nested assignment', () => {
  using f = fleet();
  const a = f.start();
  const successor = f.h.git(
    a.e.path,
    'commit-tree',
    'HEAD^{tree}',
    '-p',
    'HEAD',
    '-m',
    'successor'
  );
  assert.notEqual(successor, a.revision);
  f.h.held(a.nested({ reviewed: successor }));
  assert.equal(a.transfer().revision, a.revision);
  assert.equal(f.h.ok(a.nested()).restricted, false);
  f.h.held(a.nested({ reviewed: successor }));
  f.h.held(a.nested({ issue: a.e.repo + '#2' }));
  f.h.held(a.nested({ reviewed: successor }, false));
  f.h.held(a.nested({ reviewed: null }));
  const { assignment } = f.h.ok(a.nested({}, false));
  assert.equal(f.h.record(assignment).reviewed, a.revision);
});

it('a verified noStart retires the transferred assignment even before the next workspace entry', () => {
  using f = fleet({ slots: 3, linked: true });
  const a = f.start();
  a.transfer();
  assert.equal(f.h.ok(a.nested()).restricted, false);
  const next = f.dispatch(1, [a]);
  f.w.call('begin', next, false);
  const ledger = f.w.retire(a.e, true);
  assert.equal(ledger.used, 1);
  assert.deepEqual(
    ledger.outstanding.map((r: { id: string }) => r.id),
    [a.e.supervisor]
  );
  f.h.held(a.nested());
  f.h.held(a.nested({}, false));
  assert.deepEqual(f.holds(), [a.e.supervisor]);
  assert.deepEqual(a.entry().first, []);
  f.h.held(a.nested({}, false));
  const b = f.start(1, [a]);
  b.transfer();
  assert.deepEqual(
    f.holds(),
    [a.e.supervisor, b.e.supervisor, ...b.e.first].sort()
  );
  f.w.call('settle', b.finish());
  const stopped = a.finish(
    { outcome: 'error', reason: 'launch refused' },
    true
  );
  assert.equal(f.w.call('settle', stopped).used.starts, 1);
  assert.deepEqual(f.holds(), []);
});

it('resumes one confirmed pass across five repositories without replaying a charge or leaking another checkout', () => {
  using w = world([...names]);
  const [work, quiet, busy, committed, sibling] = names;
  const repo = install(w);
  const t3 = threads();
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
  assert.equal(t3.starts.length, 0);

  const grant = { authority: 'review only ' + preview.token, t3: plan.t3 };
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
      launcher: 'main',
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
    const receipt = t3.start(ticket);
    assert.deepEqual(
      w.call('receipt', { ...auth, receipt, thread: t3.get(receipt.thread) }),
      receipt
    );
    const entry = w.call('entry', { ...auth, supervisor });
    assert.equal(
      local.enter(entry, {
        ...input,
        limits: entry.limits,
        deadline: entry.deadline
      }),
      supervisor
    );
    const owner = local.owner();
    assert.ok(owner.includes('run=' + supervisor));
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

    // The coordinator loses its context after the first admission. Child and
    // charge survive. A fresh coordinator must observe both before advancing.
    const interrupted = name === work && !resume;
    if (interrupted) {
      const recovered = w.call('status', auth);
      assert.deepEqual(recovered.intent, ticket);
      assert.deepEqual(recovered.receipt, receipt);
      assert.deepEqual(w.call('entry', { ...auth, supervisor }), entry);
      w.call('receipt', {
        ...auth,
        thread: t3.get(recovered.receipt.thread),
        receipt: recovered.receipt
      });
      assert.match(w.call('begin', dispatch, false), /unresolved launch/);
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
        assignment: receipt.assignment,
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
    const ended = t3.finish(receipt.thread);
    w.call('settle', {
      ...auth,
      ...settled,
      ...ended,
      supervisor,
      result
    });
  }
  assert.deepEqual(items, [
    id(work) + '#11',
    id(committed) + '#41',
    id(sibling) + '#51',
    id(work) + '#12'
  ]);
  const [first, , , last] = t3.starts;
  assert.equal(last!.task, first!.task);
  assert.equal(last!.deadline, first!.deadline);
  assert.equal(last!.used.starts, 1);
  assert.ok(last!.used.seconds >= 1);
  assert.equal(new Set(t3.starts.map((e) => e.supervisor)).size, 4);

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

it('the clone binds verified target scope and checks its own provisional ledger before entry', () => {
  using w = parallel([...names]);
  const repo = install(w);
  const local = repo(names[0], true);
  const read = {
    ...w.pre[0]!,
    tracker: 'github',
    confirmed: true,
    deadline: w.preview.until,
    targets: ['github.com/team/tracker'],
    after: [],
    proof: {
      client: true,
      billing: true,
      permissions: true,
      dependencies: true,
      restrictions: true,
      targets: true
    }
  };
  const pre = local.visit('preflight', read);
  assert.deepEqual(pre.targets, read.targets);
  assert.deepEqual(pre.after, []);
  const unverified = local.visit('preflight', {
    ...read,
    proof: { ...read.proof, targets: false }
  });
  assert.equal(unverified.targets, undefined);
  Object.assign(w.pre[0]!, pre);
  const auth = w.confirm(w.plan);
  const ticket: Ticket = w.call('begin', w.dispatch(auth, 0));
  const held = w.reserve(ticket);
  const input = { ...read, limits: ticket.limits, deadline: ticket.deadline };
  const key = { ...auth, supervisor: ticket.supervisor };
  const ledger = w.task(ticket, 'continue');
  const entry = w.call('entry', { ...key, ledger });
  assert.equal(entry.item, ticket.repo + '#1');
  for (const [e, d] of [
    [ticket, input],
    [entry, { ...input, after: ['github:team/other'] }],
    [{ ...entry, revision: 'other' }, input],
    [{ ...entry, reservation: 'foreign' }, input]
  ] as const)
    assert.throws(() => local.enter(e, d));
  assert.equal(local.enter(entry, input), ticket.supervisor);
  local.release(ticket.supervisor);
  assert.equal(held.launch().state, 'admitted');
  assert.throws(() => local.enter(entry, input));
});

it('a direct owner excludes a shared tracker in either confirmation order', () => {
  for (const ownerFirst of [false, true]) {
    using w = parallel([...names]);
    const repo = install(w);
    const [work, free, busy] = names;
    const preflight = (name: typeof busy | typeof work, confirmed = false) =>
      repo(name, confirmed).visit('preflight', {
        repo: 'github:team/' + name,
        destination: name,
        limits,
        used,
        confirmed,
        approvals: 0,
        sources: {
          review: 0,
          implement: 1,
          refine: 0,
          handoffs: 0,
          pending: 0
        },
        tracker: 'github',
        deadline: w.preview.until,
        targets: ['github.com/team/shared'],
        after: [],
        proof: {
          client: true,
          billing: true,
          permissions: true,
          dependencies: true,
          restrictions: true,
          targets: true
        }
      });
    for (const name of [work, busy])
      Object.assign(w.pre[names.indexOf(name)]!, preflight(name));
    assert.equal(w.pre[0]!.outcome, 'start');
    assert.ok(repo(busy, false).owner().includes('run=other-owner'));
    if (ownerFirst) w.choices.unshift(...w.choices.splice(2, 1));
    const auth = w.confirm(w.plan);
    const alpha = w.dispatch(auth, 0);
    let status = w.call('status', auth);
    w.call('begin', alpha, false);
    assert.match(status.waiting[alpha.repo], /destination|owner/);
    if (status.ready === w.pre[2]!.repo) {
      assert.equal(w.call('begin', w.dispatch(auth, 2)).outcome, 'skipped');
      status = w.call('status', auth);
    }
    assert.equal(status.ready, 'github:team/' + free);
    assert.deepEqual(status.visits, {});
    const peer = w.call('begin', w.dispatch(auth, 1));
    assert.equal(peer.repo, status.ready);
    w.start(auth, peer);
    const current = w.dispatch(auth, 2, [peer]);
    if (!ownerFirst) assert.equal(w.call('begin', current).outcome, 'skipped');
    const active = { ...auth, capacity: w.capacity() };
    assert.match(w.call('status', active).waiting[alpha.repo], /destination/);
    repo(busy, true).release('other-owner');
    const cleared = w.call('recheck', {
      ...current,
      ...w.clean,
      pre: preflight(busy, true),
      change: 'supervisor exited'
    });
    if (ownerFirst) assert.equal(cleared.turn, 'implement');
    else {
      assert.equal(w.call('status', active).ready, alpha.repo);
      assert.equal(
        w.call('begin', w.dispatch(auth, 0, [peer])).repo,
        alpha.repo
      );
    }
  }
});
