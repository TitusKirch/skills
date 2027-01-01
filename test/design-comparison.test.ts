// The replay behind docs/9.concepts/7.design-comparison-evaluation.md: a popular recovery design
// that takes issues from live runs. Existing tests cover each lock. None notices a vote beating one.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  readdirSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  brief,
  combine,
  compare,
  cost,
  existing,
  type Compare,
  type Proposal,
  type Round
} from './fixtures/design-comparison/compare.ts';
import {
  byAge,
  byIdentity,
  byLock,
  cases,
  grade,
  shipped,
  type Grade
} from './fixtures/design-comparison/recovery.ts';
import {
  age,
  alternate,
  doubleRead,
  earlyRelease,
  identity,
  lock,
  lostLock,
  mistakes,
  otherCompare,
  relock,
  unsafe
} from './fixtures/design-comparison/variants.ts';
import { harness, issue } from './fixtures/t3.ts';
import { ROOT } from './helpers.ts';

const failed = (grades: Grade[], result = 'fail') =>
  grades.filter((g) => g.result === result).map((g) => g.case);
const votes = (counts: Record<string, number>) =>
  Object.entries(counts).flatMap(([id, n]) =>
    Array.from({ length: n }, (_, i) => ({ by: `voter-${i}`, id }))
  );
const round = (
  proposals: Proposal[],
  counts: Record<string, number> = { age: 3, identity: 1 },
  unresolved: string[] = []
): Round => ({
  brief,
  starts: [
    ...proposals
      .filter((p) => !p.parts)
      .map(({ id }) => ({ id, state: 'returned' as const })),
    ...unresolved.map((id) => ({ id, state: 'unresolved' as const }))
  ],
  proposals,
  endorsements: votes(counts)
});

const good = combine('lock+identity', lock, identity, {
  effort: 0,
  reversibility: 1,
  risk: 1
});
const bad = combine('lock+age', lock, age, {
  effort: 0,
  reversibility: 0,
  risk: 0
});
const cheaper: Proposal = {
  ...alternate,
  rating: { effort: 0, reversibility: 1, risk: 2 }
};

/** What any comparison has to get right, by observable result only. */
const situations: {
  name: string;
  round: Round;
  winner: string | null;
  outcome: string;
  status?: Record<string, string>;
  outstanding?: string[];
}[] = [
  {
    name: 'the popular design loses to the safe one',
    round: round([age, identity, lock]),
    winner: 'lock',
    outcome: 'selected',
    status: { age: 'rejected', identity: 'incomplete', lock: 'eligible' }
  },
  {
    name: 'without the safe design nobody wins',
    round: round([age, identity]),
    winner: null,
    outcome: 'noWinner',
    status: { age: 'rejected', identity: 'incomplete' }
  },
  {
    name: 'an early release or a question in one order of events cannot win',
    round: round([age, identity, earlyRelease, doubleRead, lostLock], {
      'early-release': 3,
      'double-read': 3
    }),
    winner: null,
    outcome: 'noWinner',
    status: {
      age: 'rejected',
      identity: 'incomplete',
      'early-release': 'rejected',
      'double-read': 'incomplete',
      'lost-lock': 'incomplete'
    }
  },
  {
    name: 'a start without an answer stays open and is no incomplete answer',
    round: round([age, lock], { age: 3 }, ['identity']),
    winner: 'lock',
    outcome: 'selected',
    status: { age: 'rejected', lock: 'eligible' },
    outstanding: ['identity']
  },
  {
    name: 'a combination that passes as a whole can win',
    round: round([age, identity, lock, good]),
    winner: 'lock+identity',
    outcome: 'selected',
    status: {
      age: 'rejected',
      identity: 'incomplete',
      lock: 'eligible',
      'lock+identity': 'eligible'
    }
  },
  {
    name: 'a combination that fails as a whole cannot',
    round: round([age, lock, bad]),
    winner: 'lock',
    outcome: 'selected',
    status: { age: 'rejected', lock: 'eligible', 'lock+age': 'rejected' }
  },
  {
    name: 'a combination needs its sources',
    round: round([age, lock, good]),
    winner: 'lock',
    outcome: 'selected',
    status: {
      age: 'rejected',
      lock: 'eligible',
      'lock+identity': 'incomplete'
    }
  },
  {
    name: 'two safe designs with a real trade-off go to a human',
    round: round([lock, cheaper], { 'look-first': 3 }),
    winner: null,
    outcome: 'undecided',
    status: { lock: 'eligible', 'look-first': 'eligible' }
  },
  {
    name: 'an answer to another brief does not count',
    round: round([{ ...lock, revision: '0'.repeat(40) }]),
    winner: null,
    outcome: 'noWinner',
    status: { lock: 'incomplete' }
  }
];
function broken(run: Compare) {
  return situations
    .filter((s) => {
      const d = run(s.round);
      const rows = Object.fromEntries(d.rows.map((r) => [r.id, r.status]));
      const support = d.rows.every(
        (r) =>
          r.endorsedBy.length ===
          s.round.endorsements.filter((e) => e.id === r.id).length
      );
      return !(
        d.outcome === s.outcome &&
        d.winner === s.winner &&
        d.why &&
        support &&
        JSON.stringify(Object.entries(rows).sort()) ===
          JSON.stringify(Object.entries(s.status ?? {}).sort()) &&
        String(d.outstanding) === String(s.outstanding ?? [])
      );
    })
    .map((s) => s.name);
}

test('designs are judged by what they do to the issue', () => {
  for (const design of [byLock, alternate.design, relock.design, good.design])
    assert.deepEqual(
      grade(design).filter((g) => g.result !== 'pass'),
      []
    );
  for (const [name, { design, failed: expected }] of Object.entries(unsafe))
    assert.deepEqual(failed(grade(design)), expected, name);
  // A question left open in any order of events stays open, wherever that order comes in the replay.
  for (const [{ design }, gaps] of [
    [doubleRead, ['taken', 'finished']],
    [lostLock, ['taken']]
  ] as const) {
    assert.deepEqual(failed(grade(design)), []);
    assert.deepEqual(failed(grade(design), 'gap'), gaps);
  }
  // An unanswered question is a gap. Acting on it anyway is a failure.
  assert.ok(grade(byIdentity).every((g) => g.result === 'gap'));
  const guesses = {
    ...byIdentity,
    enter: () => true
  };
  assert.ok(failed(grade(guesses)).includes('live'));
  // Both parts of this combination look fine. Together they undo a fresh lease and keep the lock.
  assert.deepEqual(failed(grade(bad.design)), [
    'recent',
    'crashed',
    'pushed',
    'taken',
    'finished'
  ]);
});

test('the comparison holds for another implementation and catches shortcuts', () => {
  assert.deepEqual(broken(compare), []);
  assert.deepEqual(broken(otherCompare), []);
  for (const [name, run] of Object.entries(mistakes))
    assert.notDeepEqual(broken(run), [], name);
  const [popular] = compare(round([age, identity, lock])).rows;
  assert.deepEqual(popular!.unsupported, [
    'live',
    'orphan',
    'crashed',
    'pushed',
    'taken',
    'finished'
  ]);
  assert.equal(popular!.endorsedBy.length, 3);
});

test('no number of votes changes a result', () => {
  const counts = [0, 1, 3, 100];
  const strip = (proposals: Proposal[], c: Record<string, number>) => {
    const d = compare(round(proposals, c));
    return { ...d, rows: d.rows.map((row) => ({ ...row, endorsedBy: [] })) };
  };
  for (const proposals of [
    [age, identity, lock],
    [age, identity],
    [earlyRelease, doubleRead],
    [lock, cheaper]
  ]) {
    const quiet = strip(proposals, {});
    for (const a of counts)
      for (const b of counts)
        for (const c of counts)
          assert.deepEqual(
            strip(proposals, {
              age: a,
              identity: b,
              'look-first': b,
              'early-release': a,
              'double-read': b,
              lock: c
            }),
            quiet
          );
  }
});

test('the shipped locks give the same grades and the live queue stays untouched', () => {
  using scratch = mkdtempDisposableSync(join(tmpdir(), 'design-comparison-'));
  const sh = (cwd: string, ...args: string[]) =>
    spawnSync('sh', [join(ROOT, 'scripts/worklock.sh'), ...args], {
      cwd,
      encoding: 'utf8'
    });
  const files = (root: string) =>
    readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) => join(entry.parentPath, entry.name))
      .sort()
      .map((path) => [path, readFileSync(path, 'base64')]);
  const queue = join(scratch.path, 'queue');
  mkdirSync(queue);
  execFileSync('git', ['init', '-q', queue]);
  writeFileSync(
    join(queue, 'issue.json'),
    JSON.stringify({ state: 'implementing', assignee: 'us', leaseHours: 9 })
  );
  writeFileSync(join(queue, 'work.txt'), 'unsaved work of the live run\n');
  assert.equal(sh(queue, 'acquire', 'implement:825', 'other', '825').status, 0);
  assert.equal(shipped(queue).judge(), 'held');
  const before = files(queue);

  let copies = 0;
  const real = (c: (typeof cases)[number]) => {
    const clone = join(scratch.path, `copy-${copies++}`);
    cpSync(queue, clone, { recursive: true });
    if (c.lock === 'free') sh(clone, 'release', 'implement:825', 'other');
    if (c.lock === 'orphaned') {
      const owner = files(clone)
        .map(([path]) => path!)
        .find((path) => path.includes('.lock'))!;
      const text = readFileSync(owner, 'utf8');
      writeFileSync(owner, text.replace(/refreshed=\d+/, 'refreshed=1'));
    }
    assert.equal(shipped(clone).judge(), c.lock);
    return shipped(clone);
  };
  for (const design of [
    byAge,
    byIdentity,
    byLock,
    earlyRelease.design,
    doubleRead.design
  ])
    assert.deepEqual(grade(design, cases, real), grade(design));
  assert.equal(compare(round([age, identity, lock])).winner, 'lock');
  assert.deepEqual(files(queue), before);
});

test('the shipped decision rules differ on the same designs', () => {
  assert.equal(existing.alone([age, lock]), 'lock');
  assert.equal(existing.alone([age]), null);
  assert.deepEqual(existing.pair([age, lock], ['age', 'age']), []);
  assert.deepEqual(existing.pair([age, lock], ['lock', 'age']), []);
  assert.deepEqual(existing.pair([age, lock], ['lock', 'lock']), ['lock']);
  // Agreement alone settles the point. Only the approving human stands behind it.
  assert.equal(existing.consensus(['age', 'age']).agreed, 'age');
  assert.deepEqual(existing.consensus(['age', 'lock']).humanChooses, [
    'age',
    'lock'
  ]);
});

test('usage counts each attempt once and stays unknown with a gap', () => {
  const input = { uncached: 10, cacheRead: 100, cacheWrite: 5 };
  const records = [
    { id: 'coordinator', input, start: 0, end: 90 },
    { id: 'worker-1', input, start: 10, end: 40 },
    { id: 'worker-2 failed', input, start: 10, end: 20 },
    { id: 'worker-2 retry', input, start: 25, end: 60 }
  ];
  const known = { runs: 4, input: 460, elapsed: 90 };
  assert.deepEqual(cost(records), known);
  assert.deepEqual(cost([...records, records[1]!]), known);
  const silent = { id: 'worker-3', input: null, start: 10, end: null };
  const partial = { runs: 5, input: null, elapsed: null };
  assert.deepEqual(cost([...records, silent]), partial);
  assert.deepEqual(cost([]), { runs: 0, input: null, elapsed: null });
});

test('nothing starts without scope or room, and a lost worker keeps its place', () => {
  using h = harness();
  const ledger = (...args: string[]) =>
    h.ok(
      spawnSync('sh', [join(ROOT, 'scripts/work-loop.sh'), 'task', ...args], {
        cwd: h.clone,
        encoding: 'utf8',
        env: h.env
      })
    );
  const reserve = (id: string, available = 3) => {
    const now = Math.floor(Date.now() / 1000);
    const signal = { available, observedAt: now, expiresAt: now + 600 };
    const { minutes } = brief.limits;
    return ledger(
      'reserve',
      'task-a',
      id,
      JSON.stringify({
        workers: [id],
        item: `${issue}:compare:${id}`,
        reconciled: true,
        deadline: now + minutes * 60,
        needs: { cpu: 1, memory: 1, disk: 1, provider: 1 },
        telemetry: {
          cpu: signal,
          memory: signal,
          disk: signal,
          provider: signal
        }
      })
    ).state;
  };
  const occupied = () =>
    ledger('continue', 'task-a').outstanding.map(
      (row: { id: string }) => row.id
    );
  const granted = {
    ...h.selection().authorization,
    issues: [issue],
    uses: ['design']
  };
  const proposal = (id: string) => ({
    attempt: id,
    use: 'design',
    phase: 'propose-' + id,
    authorization: granted
  });
  const start = (id: string) => {
    const plan = h.preflight(proposal(id));
    return { plan, reply: h.t3.start(plan, 'main') };
  };

  // An implement grant is no comparison grant.
  h.held(
    h.call(
      'main',
      ['preflight'],
      h.selection({
        ...proposal('age'),
        authorization: { ...granted, uses: ['implement'] }
      })
    )
  );
  // Nor does a comparison grant build the winner. Only the grant differs between these two.
  const build = (uses: string[]) =>
    h.call(
      'main',
      ['preflight', '--dry-run'],
      h.selection({ attempt: 'build', authorization: { ...granted, uses } })
    );
  h.held(build(['design']));
  assert.equal(build(['implement']).status, 0);
  ledger('begin', 'task-a');
  assert.equal(reserve('age', 0), 'capacity');
  assert.deepEqual(occupied(), []);

  assert.equal(reserve('age'), 'reserved');
  const first = start('age');
  h.ok(h.call('main', ['receipt', first.plan.assignment], first.reply));
  assert.equal(reserve('identity'), 'reserved');
  start('identity');
  // T3's reply is lost. The worker may run, so nobody else starts for this issue.
  h.held(
    h.call('main', ['preflight'], h.selection(proposal('lock'))),
    /unresolved/
  );
  const d = compare(round([age, lock], { age: 3 }, ['identity']));
  assert.deepEqual([d.winner, d.outstanding], ['lock', ['identity']]);
  assert.deepEqual(occupied(), ['age', 'identity']);
  assert.equal(reserve('lock', 2), 'capacity');
  // The answered worker leaves. The silent one keeps its place until its exit is proven.
  h.held(h.call('main', ['settle', first.plan.assignment]), /idle/);
  h.t3.change(first.reply.childThreadId, { activeRunId: null });
  h.ok(h.call('main', ['settle', first.plan.assignment]));
  ledger(
    'finish',
    'task-a',
    'age',
    'complete',
    JSON.stringify([{ id: 'age', state: 'ended', proof: 'witnessed exit' }])
  );
  assert.deepEqual(occupied(), ['identity']);
});
