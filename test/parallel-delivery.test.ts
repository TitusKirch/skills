import assert from 'node:assert/strict';
import { mkdtempDisposableSync, readFileSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { fixture, pinned } from './fixtures/parallel-delivery/world.ts';

const events = {
  first: 2,
  wake: 4,
  second: 5,
  integration: [3, 1],
  gate: 2,
  feedback: 1,
  decision: 15,
  baseChangeAfter: 1,
  capacity: 4,
  limit: 6,
  starts: [6, 2]
} as const;

const captured = {
  firstEligible: 12,
  eligibleWait: 2,
  redundantChecks: 1,
  redundantSeconds: 2
};

const a = 'github:acme/shop#1',
  b = 'github:acme/shop#2';
function trackerRef(issue: string) {
  const ref = issue.split('#')[1]!;
  assert.match(ref, /^[1-9]\d*$/);
  return ref;
}
const needs = { cpu: 1, memory: 1, disk: 1, provider: 1 };
function budget(now: number) {
  const signal = {
    available: events.capacity,
    observedAt: now,
    expiresAt: now + 120
  };
  return {
    reconciled: true,
    deadline: now + 120,
    telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal }
  };
}

// Only freshness uses the wall clock. The same capacities cover workers
// and actual gates, including the gates requested by reviewers.
function reservation(
  ids: string[],
  item?: string,
  kind: 'workers' | 'checks' = 'workers'
) {
  return JSON.stringify({
    ...budget(Math.floor(Date.now() / 1000)),
    item,
    mutex: [],
    needs: Object.fromEntries(
      Object.keys(needs).map((key) => [key, ids.length])
    ),
    [kind]: ids
  });
}

function worker(n: number, station = 'implement', question?: string) {
  return {
    id: '1767225600-' + n + '-00000000',
    station,
    kind: 'start',
    worker: 'codex:fixture-' + station + '@high',
    ...(question ? { extra: true, question } : {})
  };
}
type Worker = ReturnType<typeof worker>;
const owner = worker(1);
const left = worker(2, 'implement', 'Does the first field survive generation?');
const right = worker(3, 'implement', 'Can the consumer read the second field?');
const batch = [owner, left, right];
const history = {
  baseline: {
    counts: { starts: 0, attempts: 0 },
    evidence: 'new fixture issue'
  },
  models: ['codex:fixture-implement@high', 'codex:fixture-review@high']
};

function admission(run: Worker, issue: string, revision: string) {
  return [
    run.id,
    run.station,
    issue,
    revision,
    'drain',
    '[]',
    reservation([run.id])
  ];
}

function replay(root: string, baseline = false) {
  using repo = mkdtempDisposableSync(join(tmpdir(), 'delivery-'));
  const cwd = repo.path;
  const {
    inputs,
    git,
    work,
    ownerTree,
    task,
    effort,
    lock,
    holder,
    contribute,
    recipe,
    snapshot,
    base,
    read,
    drift,
    verifyCI,
    preview,
    conflict
  } = fixture(root, cwd, baseline);
  task('begin', String(events.limit));
  const selection = {
    ...budget(0),
    now: 0,
    cap: 1,
    scope: null,
    attempts: [],
    candidates: [
      {
        stage: 'implement',
        ref: b,
        needs,
        wait: { reason: 'decision', until: 'owner reply' }
      },
      { stage: 'implement', ref: a, needs }
    ]
  };
  assert.equal(
    recipe('coordinate-next', {}, { admission: JSON.stringify(selection) })
      .start,
    a
  );

  const rounds = new Map<string, number>();
  let stages = 0;
  function startStage(
    issue: string,
    revision: string,
    run: Worker,
    parts: Worker[] = []
  ) {
    const ref = trackerRef(issue);
    const key = run.station + ':' + ref;
    const actions = [run, ...parts];
    const starts = issue === a ? events.starts[0] : events.starts[1];
    const plan = {
      ...history,
      actions,
      limits: { starts, attempts: starts, rounds: issue === a ? 2 : 1 },
      rounds: {
        used: rounds.get(issue) ?? 0,
        next: run.station === 'implement' ? 1 : 0,
        evidence: 'fixture handoffs'
      }
    };
    const grant = effort(issue, 'reserve', plan);
    assert.equal(grant.decision, 'reserved', grant.reason);
    const admitted = task('admit', ...admission(run, issue, revision));
    assert.equal(admitted.state, 'admitted');
    stages++;
    assert.equal(admitted.used, stages);
    function checkStart(action: Worker) {
      const checked = effort(issue, 'check', action);
      assert.equal(checked.decision, 'reserved');
      assert.deepEqual(checked.entry, { ...action, state: 'reserved' });
    }
    checkStart(run);
    const location =
      run.station === 'implement' ? ownerTree(ref, revision) : cwd;
    if (run.station === 'implement')
      lock('acquire', 'tree', run.id, location, ref);
    lock('acquire', key, run.id, location);
    assert.equal(holder(key, location), run.id);
    if (parts.length) {
      const ids = parts.map(({ id }) => id);
      const group = task(
        'reserve',
        'parts',
        reservation(ids, issue + ':parts')
      );
      assert.equal(group.state, 'reserved');
      assert.deepEqual(group.admission.workers, ids);
      assert.equal(group.used, admitted.used);
      parts.forEach(checkStart);
    }
    return { ...run, issue, ref, key, location };
  }
  type Stage = ReturnType<typeof startStage>;
  function settle(issue: string, id: string, proof: string) {
    const result = effort(issue, 'finish', { id, state: 'complete', proof });
    assert.equal(result.decision, 'recorded');
    return { id, state: 'ended', proof };
  }
  function finishStage(stage: Stage, outcome: string, sha: string) {
    const { issue, id, key } = stage;
    assert.equal(holder(key), id);
    if (outcome === 'changesRequested') {
      const fresh = effort(issue, 'check', {
        ...stage,
        rounds: {
          used: rounds.get(issue),
          next: 1,
          evidence: 'fixture handoffs'
        }
      });
      assert.equal(fresh.decision, 'reserved');
    }
    lock('release', key, id, stage.location);
    if (stage.station === 'implement')
      lock('release', 'tree', id, stage.location);
    const exit = settle(issue, id, 'fixture exit ' + outcome + ' ' + sha);
    task('finish', id, outcome, JSON.stringify([exit]));
  }

  const assignments = [left, right].map(({ id }, index) => ({
    task: 'delivery',
    issue: a,
    owner: owner.id,
    id,
    part: index ? 'right' : 'left',
    location: join(work, `part-${trackerRef(a)}-${id}`),
    base,
    source: index ? 'vb' : 'va'
  }));
  const implementing = startStage(a, base, owner, [left, right]);
  const claim = holder(implementing.key);
  assert.equal(claim, owner.id);
  // A contributor added after the claim cannot use the retry mechanism.
  const late = effort(a, 'reserve', {
    parent: owner.id,
    actions: [worker(9, 'implement', 'Did the consumer change?')],
    rounds: { used: 0, next: 1, evidence: 'fixture handoffs' }
  });
  assert.equal(late.decision, 'stop');
  assert.match(late.reason, /only its own retry or refinement/);

  // Both part locks must coexist with the owner's tree and shared issue claim.
  for (const { id, location, owner, base } of assignments) {
    git('worktree', 'add', '-q', '--detach', location, base);
    assert.equal(holder(implementing.key, location), owner);
    lock('acquire', 'tree', id, location, implementing.ref);
  }
  assert.equal(holder('tree', implementing.location), owner.id);
  for (const { id, location } of assignments)
    assert.equal(holder('tree', location), id);

  function receive(index: number, at: number, copy: string, reply = true) {
    const assignment = assignments[index]!;
    const { location } = assignment;
    const result = contribute(assignment, copy, reply);
    assert.equal(holder('tree', location), null);
    assert.equal(result.commit !== undefined, reply);
    const commit = result.commit ?? git('-C', location, 'rev-parse', 'HEAD');
    return {
      ...assignment,
      exit: result.exit,
      commit,
      receivedAt: new Date(Date.UTC(2026, 0, 1, 0, 0, at)).toISOString(),
      checks: { source: read(commit), drift: drift(commit) }
    };
  }
  type Receipt = ReturnType<typeof receive>;
  function validate(receipt: Receipt) {
    const { exit, commit, checks, receivedAt, ...assignment } = receipt;
    const planned = assignments.find(({ id }) => id === assignment.id);
    assert.deepEqual(assignment, planned);
    assert.equal(exit, 0);
    assert.ok(Number.isFinite(Date.parse(receivedAt)));
    const here = (...args: string[]) => git('-C', assignment.location, ...args);
    assert.equal(here('branch', '--show-current'), '');
    assert.equal(here('rev-parse', 'HEAD'), commit);
    assert.equal(git('rev-parse', commit + '^'), assignment.base);
    const files = git('diff', '--name-only', assignment.base, commit);
    assert.match(files, /^(consumer\n)?helper$/);
    assert.equal(read(commit), assignment.source);
    assert.deepEqual(checks, {
      source: assignment.source,
      drift: drift(commit)
    });
  }
  function settlePart(receipt: Receipt) {
    validate(receipt);
    assert.equal(holder(implementing.key), receipt.owner);
    return settle(a, receipt.id, JSON.stringify(receipt));
  }
  const firstReturn = receive(0, events.first, 'v');
  const first = firstReturn.commit;
  assert.throws(() => validate({ ...firstReturn, id: right.id }));
  assert.throws(() => validate({ ...firstReturn, exit: 1 }));
  const firstExit = settlePart(firstReturn);
  assert.ok(drift(first));
  const pending = {
    owner: owner.id,
    claim,
    commit: first,
    base,
    snapshot: null,
    incorporated: [],
    ready: true,
    driftFree: false
  };
  const state = {
    active: false,
    phase: null,
    returned: false,
    integrated: false,
    reviewable: false,
    wait: null
  };
  function status(evidence: object, expected: string) {
    if (!baseline)
      assert.equal(
        recipe('delivery-state', { ...state, ...evidence }).state,
        expected
      );
  }
  status({ active: true }, 'unknown');
  status({ active: true, phase: 'work' }, 'executing');
  status({ returned: true, reviewable: true }, 'unknown');
  status({ active: 'yes', reviewable: true }, 'unknown');
  status({ wait: { cause: 'capacity' } }, 'unknown');
  status({ reviewable: true }, 'reviewable');
  status({ wait: { cause: 'decision', clears: 'owner reply' } }, 'waiting');
  status({ returned: true }, 'awaiting integration');
  if (!baseline) {
    assert.equal(
      recipe('contribution-next', { ...pending, owner: left.id }).action,
      'hold'
    );
    assert.equal(
      recipe('contribution-next', { ...pending, ready: false }).action,
      'wait'
    );
    for (const key of Object.keys(pending)) {
      assert.equal(
        recipe('contribution-next', { ...pending, [key]: undefined }).action,
        'hold',
        key
      );
    }
  }
  // The earlier workflow has no within-issue integration recipe. Model a missed
  // result until the next wake, which still precedes the second contribution.
  const action = baseline
    ? 'wait'
    : recipe('contribution-next', pending).action;
  assert.equal(action, baseline ? 'wait' : 'consume');
  const start = action === 'consume' ? events.first : events.wake;
  let now = start + events.integration[0];
  const partial = snapshot(
    implementing.location,
    read(first),
    read(first),
    first
  );
  const incorporated = [{ commit: first, snapshot: partial }];
  // Lose the second reply. Its exit and assigned detached HEAD survive.
  const secondReturn = receive(1, events.second, 'vb', false);
  const second = secondReturn.commit;
  assert.throws(() => validate({ ...firstReturn, commit: second }));
  const secondExit = settlePart(secondReturn);
  task('finish', 'parts', 'complete', JSON.stringify([firstExit, secondExit]));
  const record = join(cwd, '.git', 'results.json');
  writeFileSync(
    record,
    JSON.stringify({ incorporated, returned: [firstReturn, secondReturn] }),
    { mode: 0o600 }
  );
  const resumed = task('continue');
  assert.equal(resumed.used, 1);
  assert.deepEqual(
    resumed.outstanding.map((row: { workers: string[] }) => row.workers),
    [[owner.id]]
  );
  assert.equal(holder(implementing.key), claim);
  assert.equal(holder('tree', implementing.location), owner.id);
  assert.deepEqual(
    effort(a, 'status').entries.map(
      ({ id, state }: { id: string; state: string }) => [id, state]
    ),
    [
      [owner.id, 'reserved'],
      [left.id, 'complete'],
      [right.id, 'complete']
    ]
  );
  // Restore commit identities from the private record. The first signal repeats.
  const restored: { incorporated: typeof incorporated; returned: Receipt[] } =
    JSON.parse(readFileSync(record, 'utf8'));
  if (!baseline)
    assert.equal(
      recipe('contribution-next', {
        ...pending,
        incorporated: [...incorporated, ...incorporated]
      }).action,
      'hold'
    );
  const commits = restored.incorporated.map((part) => part.commit);
  for (const receipt of restored.returned) {
    validate(receipt);
    const { commit } = receipt;
    const next = baseline
      ? commits.includes(commit)
        ? 'already'
        : 'consume'
      : recipe('contribution-next', {
          ...pending,
          commit,
          incorporated: restored.incorporated
        }).action;
    if (next === 'already') continue;
    assert.equal(next, 'consume');
    now = Math.max(events.second, now) + events.integration[1];
    commits.push(commit);
  }
  assert.deepEqual(commits, [first, second]);
  const combined = read(partial) + read(second).slice(1);
  const failed = snapshot(
    implementing.location,
    combined,
    read(partial, 'consumer'),
    partial,
    second
  );
  function integrated(candidate: string, expected: 'hold' | 'integrated') {
    for (const commit of commits) {
      git('merge-base', '--is-ancestor', commit, candidate);
      if (!baseline)
        assert.equal(
          recipe('contribution-next', {
            ...pending,
            commit,
            snapshot: candidate,
            driftFree: !drift(candidate)
          }).action,
          expected
        );
    }
    assert.equal(drift(candidate), expected === 'hold');
  }
  integrated(failed, 'hold');
  assert.deepEqual(JSON.parse(readFileSync(record, 'utf8')), restored);
  assert.ok(!drift(partial));
  const head = snapshot(
    implementing.location,
    combined,
    combined,
    partial,
    second
  );
  integrated(head, 'integrated');
  const eligibleWait = baseline
    ? start - events.first
    : recipe('eligible-idle', {
        eligible: [
          [events.first, now],
          [events.second, now]
        ],
        free: [[0, now]],
        waiting: [],
        progress: [[start, now]]
      }).seconds;
  status({ active: true, phase: 'check' }, 'executing');
  if (!baseline) {
    // Repeated observers overlap. Another issue's progress cannot fill this gap.
    const spans = {
      eligible: [
        [2, 7],
        [4, 9]
      ],
      free: [[1, 8]],
      waiting: [[4, 5]],
      progress: [[5, 7]]
    };
    assert.equal(recipe('eligible-idle', spans).seconds, 3);
    assert.equal(
      recipe('eligible-idle', { ...spans, free: null }).seconds,
      null
    );
  }

  const binding = (head: string, stage: Stage) => ({
    head,
    tree: git('rev-parse', head + '^{tree}'),
    base: git('rev-parse', 'dev'),
    generated: git('rev-parse', head + ':consumer'),
    command: 'verify',
    dependencies: 'lock-v1',
    toolchain: 'v1',
    refs: 'dev',
    isolation: 'disposable',
    authority: stage.id
  });
  type Proof = ReturnType<typeof binding>;
  const checks: Proof[] = [];
  let redundantSeconds = 0;
  let redundantChecks = 0;
  function check(
    need: Proof,
    expected: string,
    proof: Proof | null = null,
    advance?: () => void
  ) {
    const same = checks.some((previous) => isDeepStrictEqual(previous, need));
    // The historical model retries an identical pre-publication request.
    const action = baseline
      ? 'run'
      : recipe('check-reuse', { proof, need, allowed: true, refresh: null })
          .action;
    if (action === 'reuse') {
      assert.ok(same);
      assert.deepEqual(proof, need);
      return;
    }
    assert.equal(action, 'run');
    const id = 'verify-' + (checks.length + 1);
    const group = task(
      'reserve',
      id,
      reservation([id], need.authority + ':verify', 'checks')
    );
    assert.equal(group.state, 'reserved');
    assert.deepEqual(group.admission.checks, [id]);
    assert.equal(group.used, stages);
    assert.ok(
      group.outstanding.some((row: { id: string }) => row.id === need.authority)
    );
    assert.ok(!drift(need.head));
    assert.equal(read(need.head, 'consumer'), expected);
    const started = now;
    if (advance) {
      now += events.baseChangeAfter;
      advance();
      assert.ok(now < started + events.gate);
    }
    now = started + events.gate;
    if (same) {
      redundantChecks++;
      redundantSeconds += now - started;
    }
    const exits = [{ id, state: 'ended', proof: JSON.stringify(need) }];
    task('finish', id, 'complete', JSON.stringify(exits));
    checks.push(need);
  }
  const initial = binding(head, implementing);
  check(initial, 'vab');
  restored.returned.forEach(validate);
  restored.incorporated = commits.map((commit) => ({ commit, snapshot: head }));
  writeFileSync(record, JSON.stringify(restored));
  if (!baseline) {
    const same = {
      proof: initial,
      need: initial,
      allowed: true,
      refresh: null
    };
    assert.equal(
      recipe('check-reuse', { ...same, allowed: false }).action,
      'hold'
    );
    assert.equal(
      recipe('check-reuse', { ...same, refresh: 'landing', need: {} }).action,
      'hold'
    );
    assert.equal(
      recipe('check-reuse', { ...same, proof: undefined }).action,
      'run'
    );
    for (const field of Object.keys(initial)) {
      const partial = { ...initial, [field]: undefined };
      assert.equal(
        recipe('check-reuse', { ...same, need: partial, proof: partial })
          .action,
        'hold',
        field
      );
      const stale = { ...initial, [field]: 'changed' };
      assert.equal(
        recipe('check-reuse', { ...same, proof: stale }).action,
        'run',
        field
      );
    }
  }
  check(binding(head, implementing), 'vab', initial);
  function handoff(stage: Stage, sha: string) {
    assert.equal(stage.station, 'implement');
    assert.equal(holder(stage.key), stage.id);
    assert.equal(holder('tree', stage.location), stage.id);
    const branch = 'ai/' + stage.ref + '-change';
    git('update-ref', 'refs/heads/' + branch, sha);
    rounds.set(stage.issue, (rounds.get(stage.issue) ?? 0) + 1);
    finishStage(stage, 'awaitingReview', sha);
    const result = recipe(
      'review-handoff',
      {},
      {
        task: 'delivery',
        implementationAdmission: stage.id,
        handoffTask: 'delivery',
        issue: stage.issue,
        head: sha,
        ref: stage.ref,
        taskActive: 'yes',
        reviewInScope: 'yes',
        lifecycle: 'awaitingReview',
        held: 'no',
        publishedHead: git('rev-parse', branch),
        verdictCoversHandoff: 'no'
      }
    );
    assert.equal(result.state, 'eligible');
    status(
      { reviewable: true, wait: { cause: 'capacity', clears: 'slot' } },
      'reviewable'
    );
    return now;
  }
  const firstEligible = handoff(implementing, head);
  assert.ok(firstEligible < events.decision);

  const firstReview = startStage(a, head, worker(4, 'review'));
  check(binding(head, firstReview), 'vab', initial);
  finishStage(firstReview, 'changesRequested', head);
  const rework = startStage(a, head, worker(5));
  now += events.feedback;
  const fixed = snapshot(rework.location, 'vab!', 'vab!', head);
  const repaired = binding(fixed, rework);
  check(repaired, 'vab!', initial);
  handoff(rework, fixed);
  const rereview = startStage(a, fixed, worker(6, 'review'));
  check(binding(fixed, rereview), 'vab!', repaired);
  assert.equal(preview(1, fixed, base, base, fixed, now), 'manual');
  verifyCI(1, fixed);
  finishStage(rereview, 'accepted', fixed);
  assert.equal(preview(1, fixed, base, base, head, now), 'manual');
  assert.equal(preview(1, fixed, base, base, fixed, now), 'confirm');
  now = Math.max(now, events.decision);

  const secondOwner = startStage(b, base, worker(7));
  const other = snapshot(secondOwner.location, 'vc', 'vc', base);
  const original = binding(other, secondOwner);
  check(original, 'vc', null, () =>
    git('update-ref', 'refs/heads/dev', fixed, base)
  );
  const need = binding(other, secondOwner);
  // Probe stale-base refusal even with a synthetic green and matching verdict.
  verifyCI(2, other);
  assert.equal(
    preview(2, other, need.base, original.base, other, now),
    'manual'
  );
  conflict(fixed, other);
  if (!baseline) {
    const stale = { proof: original, need, allowed: true, refresh: null };
    assert.equal(recipe('check-reuse', stale).action, 'run');
    assert.equal(
      recipe('check-reuse', { ...stale, refresh: 'conflict' }).action,
      'refresh'
    );
  }
  // The competing edits really conflict. Only the next entry takes in the tip.
  const refreshed = snapshot(
    secondOwner.location,
    read(fixed) + read(other).slice(1),
    'vab!c',
    fixed,
    other
  );
  git('merge-base', '--is-ancestor', fixed, refreshed);
  const next = binding(refreshed, secondOwner);
  check(next, 'vab!c', original);
  handoff(secondOwner, refreshed);
  const secondReview = startStage(b, refreshed, worker(8, 'review'));
  check(binding(refreshed, secondReview), 'vab!c', next);
  assert.equal(preview(2, refreshed, fixed, fixed, refreshed, now), 'manual');
  verifyCI(2, refreshed);
  finishStage(secondReview, 'accepted', refreshed);
  assert.equal(preview(2, refreshed, fixed, fixed, other, now), 'manual');
  assert.equal(preview(2, refreshed, fixed, fixed, refreshed, now), 'confirm');
  const ledger = task('continue');
  assert.equal(ledger.used, events.limit);
  assert.equal(ledger.remaining, 0);
  assert.equal(ledger.stages.implement.used, 3);
  assert.equal(ledger.stages.review.used, 3);
  assert.deepEqual(ledger.outstanding, []);
  let starts = 0;
  for (const [issue, workers] of [
    [a, [...batch, firstReview, rework, rereview]],
    [b, [secondOwner, secondReview]]
  ] as const) {
    const usage = effort(issue, 'status');
    starts += usage.entries.length;
    assert.deepEqual(usage.remaining, { starts: 0, attempts: 0, rounds: 0 });
    assert.deepEqual(
      usage.entries.map(({ id, state }: { id: string; state: string }) => [
        id,
        state
      ]),
      workers.map(({ id }) => [id, 'complete'])
    );
  }
  assert.deepEqual(
    checks.map(({ authority, head }) => [authority, head]),
    [
      [owner.id, head],
      ...(baseline ? [[owner.id, head]] : []),
      [firstReview.id, head],
      [rework.id, fixed],
      [rereview.id, fixed],
      [secondOwner.id, other],
      [secondOwner.id, refreshed],
      [secondReview.id, refreshed]
    ]
  );
  return {
    inputs,
    usage: { stages: ledger.used, starts, checks: checks.length },
    metrics: { firstEligible, eligibleWait, redundantChecks, redundantSeconds }
  };
}

// Individual scheduler and landing tests cannot catch a verified component
// being mistaken for the integrated handoff, or an extra gate between them.
test('parallel delivery from returned commits through protected landing preview', (t) => {
  const exported = process.env.PARALLEL_DELIVERY_BASELINE;
  const model = exported ? replay(resolve(exported), true) : undefined;
  const previous = model?.metrics ?? captured;
  assert.deepEqual(previous, captured);
  const candidate = replay(resolve(import.meta.dirname, '..'));
  t.diagnostic(
    JSON.stringify({
      pinned,
      events,
      historical: 'unknown',
      model: previous,
      modelUsage: model?.usage,
      candidate
    })
  );
  assert.ok(candidate.metrics.firstEligible < previous.firstEligible);
  assert.deepEqual(candidate.metrics, {
    firstEligible: 8,
    eligibleWait: 0,
    redundantChecks: 0,
    redundantSeconds: 0
  });
});

// A ceiling that only fits the owner and one part must refuse the whole
// batch. Separately, a two-item task may not silently start rework.
test('parallel delivery respects separate effort and task ceilings', () => {
  using repo = mkdtempDisposableSync(join(tmpdir(), 'delivery-limits-'));
  const { task, effort, holder, base } = fixture(
    resolve(import.meta.dirname, '..'),
    repo.path,
    false
  );
  task('begin', '2');
  const short = effort(a, 'reserve', {
    ...history,
    actions: batch,
    limits: { starts: 2, attempts: 6 }
  });
  assert.equal(short.decision, 'stop');
  assert.match(short.reason, /starts.*exhausted/);
  assert.deepEqual(short.entries, []);
  assert.equal(short.remaining.starts, 2);
  assert.equal(task('continue').used, 0);
  assert.equal(holder('implement:1'), null);

  // Isolate the task ledger. Even a proven no-start retains its item charge.
  for (const run of [owner, worker(4, 'review')]) {
    assert.equal(task('admit', ...admission(run, b, base)).state, 'admitted');
    task(
      'finish',
      run.id,
      'noStart',
      JSON.stringify([
        { id: run.id, state: 'noStart', proof: 'no fixture launch' }
      ])
    );
  }
  const third = task('admit', ...admission(worker(5), b, base));
  assert.equal(third.state, 'exhausted');
  assert.equal(third.limit, 'request');
  assert.equal(third.used, 2);
  assert.deepEqual(third.outstanding, []);
});
