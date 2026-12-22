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
  limit: 6
} as const;

const captured = {
  firstEligible: 12,
  eligibleWait: 2,
  redundantChecks: 1,
  redundantSeconds: 2
};

function replay(root: string, baseline = false) {
  using repo = mkdtempDisposableSync(join(tmpdir(), 'delivery-'));
  const cwd = repo.path;
  const {
    inputs,
    git,
    task,
    recipe,
    snapshot,
    base,
    read,
    drift,
    verifyCI,
    preview,
    conflict
  } = fixture(root, cwd, baseline);
  const a = 'github:acme/shop#1',
    b = 'github:acme/shop#2';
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
  task('begin', String(events.limit));
  const admission = {
    ...budget(0),
    now: 0,
    cap: events.limit,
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
    recipe('coordinate-next', {}, { admission: JSON.stringify(admission) })
      .start,
    a
  );

  // Only reservation freshness uses real time. All measured intervals use event time.
  const reserve = (ids: string[], item?: string) =>
    JSON.stringify({
      ...budget(Math.floor(Date.now() / 1000)),
      item,
      mutex: [],
      needs: Object.fromEntries(
        Object.keys(needs).map((key) => [key, ids.length])
      ),
      workers: ids
    });
  const finish = (id: string, ...ids: string[]) =>
    task(
      'finish',
      id,
      'complete',
      JSON.stringify(
        ids.map((id) => ({ id, state: 'ended', proof: 'fixture exit' }))
      )
    );
  assert.equal(
    task(
      'admit',
      'owner',
      'implement',
      a,
      base,
      'drain',
      '[]',
      reserve(['owner'])
    ).state,
    'admitted'
  );
  assert.equal(
    task('reserve', 'parts', reserve(['left', 'right'], a + ':parts')).state,
    'reserved'
  );
  const first = snapshot('va', 'v', base);
  const second = snapshot('vb', 'vb', base);

  assert.ok(drift(first));
  const pending = {
    owner: 'owner',
    claim: 'owner',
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
      recipe('contribution-next', { ...pending, owner: 'left' }).action,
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
  const partial = snapshot(read(first), read(first), first);
  const incorporated = [{ commit: first, snapshot: partial }];
  finish('parts', 'left', 'right');
  const record = join(cwd, '.git', 'results.json');
  writeFileSync(
    record,
    JSON.stringify({ incorporated, returned: [first, second] })
  );
  const resumed = task('continue');
  assert.equal(resumed.used, 1);
  assert.deepEqual(
    resumed.outstanding.map((row: { workers: string[] }) => row.workers),
    [['owner']]
  );
  // Restore commit identities from the private record. The first signal repeats.
  const restored: { incorporated: typeof incorporated; returned: string[] } =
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
  for (const commit of restored.returned) {
    assert.equal(git('rev-parse', commit + '^'), base);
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
  const failed = snapshot(combined, read(partial, 'consumer'), partial, second);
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
  const head = snapshot(combined, combined, partial, second);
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

  const binding = (head: string, authority: string) => ({
    head,
    tree: git('rev-parse', head + '^{tree}'),
    base: git('rev-parse', 'dev'),
    generated: git('rev-parse', head + ':consumer'),
    command: 'verify',
    dependencies: 'lock-v1',
    toolchain: 'v1',
    refs: 'dev',
    isolation: 'disposable',
    authority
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
    checks.push(need);
  }
  const initial = binding(head, 'owner');
  check(initial, 'vab');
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
  check(binding(head, 'owner'), 'vab', initial);
  finish('owner', 'owner');
  function handoff(sha: string) {
    git('update-ref', 'refs/heads/ai/1-change', sha);
    const result = recipe(
      'review-handoff',
      {},
      {
        task: 'delivery',
        implementationAdmission: 'owner',
        handoffTask: 'delivery',
        issue: a,
        head: sha,
        ref: '1',
        taskActive: 'yes',
        reviewInScope: 'yes',
        lifecycle: 'awaitingReview',
        held: 'no',
        publishedHead: git('rev-parse', 'ai/1-change'),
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
  const firstEligible = handoff(head);
  assert.ok(firstEligible < events.decision);

  check(binding(head, 'review'), 'vab', initial);
  now += events.feedback;
  const fixed = snapshot('vab!', 'vab!', head);
  const repaired = binding(fixed, 'owner');
  check(repaired, 'vab!', initial);
  handoff(fixed);
  check(binding(fixed, 'review'), 'vab!', repaired);
  assert.equal(preview(1, fixed, base, base, fixed, now), 'manual');
  verifyCI(1, fixed);
  assert.equal(preview(1, fixed, base, base, head, now), 'manual');
  assert.equal(preview(1, fixed, base, base, fixed, now), 'confirm');
  now = Math.max(now, events.decision);

  assert.equal(
    task(
      'admit',
      'second-owner',
      'implement',
      b,
      base,
      'drain',
      '[]',
      reserve(['second-owner'])
    ).state,
    'admitted'
  );
  const other = snapshot('vc', 'vc', base);
  const original = binding(other, 'second-owner');
  check(original, 'vc', null, () =>
    git('update-ref', 'refs/heads/dev', fixed, base)
  );
  const need = binding(other, 'second-owner');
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
    read(fixed) + read(other).slice(1),
    'vab!c',
    fixed,
    other
  );
  git('merge-base', '--is-ancestor', fixed, refreshed);
  const next = binding(refreshed, 'second-owner');
  check(next, 'vab!c', original);
  finish('second-owner', 'second-owner');
  check(binding(refreshed, 'review'), 'vab!c', next);
  assert.equal(preview(2, refreshed, fixed, fixed, refreshed, now), 'manual');
  verifyCI(2, refreshed);
  assert.equal(preview(2, refreshed, fixed, fixed, other, now), 'manual');
  assert.equal(preview(2, refreshed, fixed, fixed, refreshed, now), 'confirm');
  assert.equal(task('continue').outstanding.length, 0);
  assert.deepEqual(
    checks.map(({ authority, head }) => [authority, head]),
    [
      ['owner', head],
      ...(baseline ? [['owner', head]] : []),
      ['review', head],
      ['owner', fixed],
      ['review', fixed],
      ['second-owner', other],
      ['second-owner', refreshed],
      ['review', refreshed]
    ]
  );
  return {
    inputs,
    metrics: { firstEligible, eligibleWait, redundantChecks, redundantSeconds }
  };
}

// Individual scheduler and landing tests cannot catch a verified component
// being mistaken for the integrated handoff, or an extra gate between them.
test('parallel delivery from returned commits through protected landing preview', (t) => {
  const exported = process.env.PARALLEL_DELIVERY_BASELINE;
  const previous = exported
    ? replay(resolve(exported), true).metrics
    : captured;
  assert.deepEqual(previous, captured);
  const candidate = replay(resolve(import.meta.dirname, '..'));
  t.diagnostic(
    JSON.stringify({
      pinned,
      events,
      historical: 'unknown',
      model: previous,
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
