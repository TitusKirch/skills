import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  budget,
  needs,
  reservation
} from './fixtures/parallel-delivery/scenario.ts';
import { dry, harness, issue } from './fixtures/t3.ts';
import {
  completion,
  hash,
  review,
  script,
  started,
  verdict
} from './fixtures/worker-result.ts';
import { ROOT, copyStandalone } from './helpers.ts';

test('a survivor, a delayed wake and two deliveries leave one implementation handoff', () => {
  using h = harness();
  const { task, run, attempt, ref } = h.selection();
  const stage = 'implement';
  const revision = '2026-01-02T03:04:05Z';
  const mutex = ['group:catalog'];
  const peer = 'github:org/project#826';
  const scope = [issue, peer];
  const options = { cwd: h.clone, env: h.env, encoding: 'utf8' } as const;
  const call = (action: string, ...args: string[]) =>
    spawnSync('sh', [script, 'task', action, task, ...args], options);
  const read = (action: string, ...args: string[]) =>
    h.ok(call(action, ...args));
  const drain = () => read('drain', stage, run).drain;
  const admit = (id: string, rev = revision) =>
    call(
      'admit',
      id,
      stage,
      issue,
      rev,
      run,
      JSON.stringify(mutex),
      reservation([id])
    );
  const lock = (action: string, id = attempt) =>
    spawnSync(
      'sh',
      [join(ROOT, 'scripts/worklock.sh'), action, stage + ':' + ref, id],
      options
    );
  const assignments = () => h.ok(h.call('main', ['status'])).assignments;
  h.ok(dry(h));
  read('begin', '2');
  read('drain', stage, run, JSON.stringify(scope));
  assert.equal(h.ok(admit(attempt)).state, 'admitted');
  const w = h.begin();
  const accepted = h.ok(h.accept(w.id, w.child));
  assert.equal(lock('acquire').status, 0);

  // The watcher lost its in-memory state. Rebuild the preview from the live
  // reservation and guard receipt, even if the tracker dropped the mutex.
  const restored = read('continue');
  const starts = assignments();
  assert.equal(starts.length, 1);
  const [owner] = starts;
  assert.ok(owner.accepted);
  assert.equal(owner.id, accepted.accepted);
  assert.equal(owner.receipt.thread, w.child);
  assert.equal(owner.run, drain().id);
  assert.equal(owner.issue, issue);
  assert.equal(restored.outstanding[0].revision, revision);
  assert.equal(owner.attempt, restored.outstanding[0].workers[0]);
  assert.match(lock('judge').stdout, /^run=attempt-a$/m);
  const [live] = restored.outstanding;
  assert.equal(live.id, attempt);
  assert.equal(live.stage, owner.use);
  const wake = h.ok(
    spawnSync('sh', [script, 'admit'], {
      ...options,
      input: JSON.stringify({
        ...budget(0),
        now: 0,
        cap: 2,
        scope: drain().scope,
        candidates: [
          { ref: issue, needs },
          { ref: peer, needs, mutex }
        ],
        attempts: [
          {
            ref: live.item,
            state: 'live',
            needs: live.needs,
            mutex: live.mutex
          }
        ]
      })
    })
  );
  assert.equal(wake.start, null);
  assert.deepEqual(
    wake.waiting.map((row: { until: string }) => row.until),
    ['worker completion and retry checks', 'that worker releases the mutex']
  );
  assert.equal(h.ok(admit('replacement')).state, 'outstanding');
  h.held(dry(h), /already started/);

  const unit = completion(h, w);
  const branch = 'ai/825-catalog';
  const remote = 'refs/remotes/origin/' + branch;
  const head = h.git(h.clone, 'rev-parse', 'HEAD');
  const result = {
    ...verdict,
    branch,
    head,
    station: stage,
    outcome: 'awaitingReview'
  };
  const tracker = { state: 'implementing', revision };
  assert.equal(lock('release').stdout.trim(), 'released');
  unit.say(result);
  assert.equal(
    unit.read({}, { pendingBackgroundTasks: [{ taskId: 'build' }] }).state,
    'working'
  );
  assert.notEqual(call('finish', attempt, result.outcome, '[]').status, 0);
  assert.equal(read('continue').outstanding.length, 1);

  h.git(h.clone, 'update-ref', remote, head);
  const proof = JSON.stringify([
    { id: attempt, state: 'ended', proof: w.reply.childRunId }
  ]);
  function reconcile() {
    const seen = unit.read();
    assert.equal(seen.state, 'result');
    const [row] = drain().attempts;
    if (row.finished) {
      assert.equal(row.outcome, seen.result.outcome);
      assert.deepEqual(row.settlements, JSON.parse(proof));
      return 'duplicate';
    }
    if (
      row.revision !== tracker.revision ||
      tracker.state !== seen.result.outcome ||
      seen.result.head !== h.git(h.clone, 'rev-parse', remote)
    )
      return 'hold';
    h.ok(h.call('main', ['settle', seen.result.assignment]));
    read('finish', row.id, seen.result.outcome, proof);
    return 'confirmed';
  }
  assert.equal(reconcile(), 'hold');
  tracker.state = 'awaitingReview';
  tracker.revision = '2026-01-03T03:04:05Z';
  assert.equal(reconcile(), 'hold');
  tracker.revision = revision;
  unit.say({ ...result, head: hash }, w.reply.childRunId);
  assert.equal(reconcile(), 'hold');
  unit.say(result, w.reply.childRunId);
  assert.equal(reconcile(), 'confirmed');
  assert.equal(lock('acquire', 'new-owner').status, 0);
  assert.deepEqual(read('continue').outstanding, []);
  assert.equal(reconcile(), 'duplicate');
  assert.notEqual(call('finish', attempt, 'blocked', proof).status, 0);
  assert.notEqual(admit(attempt, 'new-revision').status, 0);
  unit.say({ ...result, assignment: '0'.repeat(24) }, w.reply.childRunId);
  assert.equal(unit.read().reason, 'missing-result');
  assert.equal(lock('release').status, 12);
  assert.match(lock('judge').stdout, /^run=new-owner$/m);
  assert.deepEqual(assignments(), []);
  const final = read('continue');
  assert.equal(final.used, 1);
  assert.deepEqual(final.outstanding, []);
  assert.deepEqual(
    drain().attempts.map((row: { outcome: string }) => row.outcome),
    ['awaitingReview']
  );
});

test('each queue can preview on its own without claiming, charging or launching', () => {
  using h = harness();
  const options = { cwd: h.clone, env: h.env, encoding: 'utf8' } as const;
  const { task } = h.selection();
  const ledger = (action: string) =>
    h.ok(spawnSync('sh', [script, 'task', action, task], options));
  ledger('begin');
  const store = join(h.clone, '.agents/issues');
  mkdirSync(store, { recursive: true });
  const file = join(store, '825-catalog.md');
  const local = 'local:825';
  const snapshot = {
    ...budget(0),
    now: 0,
    cap: 1,
    scope: [local],
    candidates: [{ ref: local, needs }],
    attempts: []
  };
  const intake = {
    implement: 'state: approved',
    review: 'state: awaitingReview',
    refine: 'labels: [needs triage]'
  };
  for (const [stage, field] of Object.entries(intake)) {
    const opening = [
      '---',
      'number: 825',
      'title: Catalog',
      field,
      '---',
      'List books'
    ].join('\n');
    writeFileSync(file, opening);
    h.git(h.clone, 'add', file);
    h.git(h.clone, 'commit', '-qm', stage);
    const root = join(h.base, stage);
    copyStandalone('work/' + stage + '-issue-queue', root);
    const loop = join(root, 'templates/work-loop.sh');
    const preview = (stopped?: string) =>
      h.ok(
        spawnSync('sh', [loop, 'admit'], {
          ...options,
          input: JSON.stringify({ ...snapshot, stopped })
        })
      );
    assert.equal(preview().start, local);
    const late = preview('operator stop');
    assert.equal(late.start, null);
    assert.equal(late.waiting[0].reason, 'operator stop');
    assert.equal(readFileSync(file, 'utf8'), opening);
    for (const key of [stage, stage + ':825']) {
      const lock = spawnSync(
        'sh',
        [join(ROOT, 'scripts/worklock.sh'), 'judge', key],
        options
      );
      assert.equal(lock.status, 0);
    }
  }
  assert.deepEqual(h.ok(h.call('main', ['status'])).assignments, []);
  assert.equal(ledger('continue').used, 0);
});

test('a delegated watcher without a parent cannot accept its assignment', () => {
  using h = harness();
  const w = h.begin({
    skill: 'implement-issue-queue',
    nested: true,
    phase: 'drain',
    issue: 'queue:implement',
    use: 'watch',
    authorization: { ...h.selection().authorization, uses: ['watch'] }
  });
  h.t3.change(w.child, { parentThreadId: null, relationshipToParent: null });
  h.held(h.accept(w.id, w.child), /another parent/);
  h.held(dry(h, {}, w.child), /operator set this clone up/);
});

test('independent review needs the assigned head in both the PR and the verdict', () => {
  using h = harness();
  h.held(dry(h, { ...review, independent: false }));
  const head = h.git(h.clone, 'rev-parse', 'HEAD');
  const w = h.begin({ ...review, reviewed: head });
  const { reviewed } = h.ok(h.accept(w.id, w.child));
  const unit = completion(h, w);
  unit.say({ ...verdict, head, branch: 'ai/825-catalog' });
  const seen = unit.read();
  assert.equal(seen.state, 'result');
  assert.equal(h.ok(h.call('main', ['tree', w.id])).tree, 'unchanged');
  assert.equal(seen.result.outcome, 'accepted');
  const agrees = (pr: string, judged: string) =>
    [pr, judged, seen.result.head].every((head) => head === reviewed);
  const moved = 'a'.repeat(40);
  assert.equal(agrees(moved, head), false);
  assert.equal(agrees(head, moved), false);
  assert.equal(agrees(head, head), true);
  writeFileSync(join(h.clone, 'file.txt'), 'unexpected edit');
  h.held(h.call('main', ['tree', w.id]), /reviewed tree changed/);
});

test('proposal-only refinement verifies the append against the original issue', () => {
  using s = started({ use: 'refine', skill: 'refine-issue' });
  const options = { cwd: s.clone, env: s.env, encoding: 'utf8' } as const;
  const fingerprint = (body: string) =>
    execFileSync('git', ['hash-object', '--stdin'], {
      ...options,
      input: 'Catalog\n' + body
    }).trim();
  const original = fingerprint('List books');
  const append = '\n\nDecided (2026-01-02)\n\n- Sort by title.\n';
  const pendingWrite = s.ok(
    spawnSync('sh', [script, 'pending-write', issue, original], {
      ...options,
      input: append
    })
  );
  s.say({
    ...verdict,
    station: 'refine',
    outcome: 'awaitingWrite',
    recorded: null,
    pendingWrite,
    branch: null,
    pr: null,
    head: null,
    round: null
  });
  const seen = s.read();
  assert.equal(seen.state, 'result');
  assert.equal(seen.result.recorded, null);
  assert.equal(s.git(s.clone, 'status', '--porcelain'), '');
  const check = (revision: string) =>
    spawnSync(
      'sh',
      [script, 'pending-check', issue, revision, seen.result.pendingWrite.hash],
      options
    );
  assert.notEqual(check(fingerprint('List authors')).status, 0);
  assert.deepEqual(s.ok(check(original)), seen.result.pendingWrite);
});

test('overlapping CI wakes share one diagnosis across a restart and late completion', () => {
  using h = harness();
  const { task, attempt, authorization, callers } = h.selection();
  const item = 'ci:github.com/org/project:13:1:53';
  const options = { cwd: h.clone, env: h.env, encoding: 'utf8' } as const;
  const ledger = (action: string, ...args: string[]) =>
    h.ok(spawnSync('sh', [script, 'task', action, task, ...args], options));
  const reserve = (id: string) =>
    ledger('reserve', id, reservation([id], item));
  ledger('begin');
  assert.equal(reserve(attempt).state, 'reserved');
  const w = h.begin({
    callers: [
      ...callers,
      join(ROOT, 'skills/work/recover-ci-queue/SKILL.md'),
      join(ROOT, 'skills/work/recover-ci/REFERENCE.md')
    ],
    issue: item,
    use: 'recover-ci',
    skill: 'recover-ci',
    authorization: { ...authorization, issues: [item], uses: ['recover-ci'] },
    prompt: 'Diagnose the registry failure on job 53. Return evidence only.'
  });
  h.ok(h.accept(w.id, w.child));
  assert.equal(reserve('overlap').state, 'outstanding');
  const [live] = ledger('continue').outstanding;
  const [assignment] = h.ok(h.call('main', ['status'])).assignments;
  assert.equal(assignment.issue, live.item);
  assert.deepEqual(live.workers, [assignment.attempt]);
  const unit = completion(h, w);
  unit.say({ item, tested: hash, cause: 'infrastructure', owner: 'platform' });
  const seen = unit.read();
  assert.equal(seen.state, 'result');
  assert.equal(seen.result.assignment, assignment.id);
  assert.equal(seen.result.item, item);
  h.ok(h.call('main', ['settle', assignment.id]));
  ledger(
    'finish',
    live.id,
    'complete',
    JSON.stringify([{ id: attempt, state: 'ended', proof: w.reply.childRunId }])
  );
  assert.equal(reserve(attempt).state, 'finished');
  assert.deepEqual(ledger('continue').outstanding, []);
});
