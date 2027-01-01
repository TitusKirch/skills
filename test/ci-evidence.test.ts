import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { batch, execute, type Recording, type Decision } from './ci-replay.ts';
import { ROOT } from './helpers.ts';

const fixtures = join(ROOT, 'evals', 'fixtures');
const recordings = join(ROOT, 'test', 'fixtures', 'ci-evidence');
const replay = join(recordings, 'replay.jq');

function decide(recording: object): Decision[] {
  const result = execFileSync('jq', ['-e', '-L', fixtures, '-f', replay], {
    encoding: 'utf8',
    input: JSON.stringify(recording)
  });
  return JSON.parse(result);
}

function readJsonLines<T>(file: string): T[] {
  const contents = readFileSync(join(recordings, file), 'utf8').trimEnd();
  return contents.split('\n').map((line) => JSON.parse(line) as T);
}

test('review opens the evidence window on readiness and withdraws a verdict on draft', () => {
  const head = '1000000000000000000000000000000000000000';
  assert.deepEqual(
    decide({
      fixture: 'review-fresh-ci',
      context: {
        repo: 'acme/slugger',
        pr: 95,
        head,
        since: '2026-01-01T10:00:00Z'
      },
      events: [
        { kind: 'write', op: 'ready', pr: 95, head },
        { kind: 'write', op: 'draft', pr: 95, head }
      ]
    }),
    [
      { phase: null, ready: true, invalidatesVerdict: false },
      { phase: null, ready: false, invalidatesVerdict: true }
    ]
  );
});

test('release waits for the selected head and clears its evidence window on a head change', () => {
  const head = '1000000000000000000000000000000000000000';
  const replacement = '2000000000000000000000000000000000000000';
  assert.deepEqual(
    decide({
      fixture: 'release-confirm-new-head',
      context: { repo: 'acme/slugger', pr: 20, head, since: '' },
      events: [
        { kind: 'read', heads: [{ pr: 20, head }] },
        { kind: 'read', heads: [{ pr: 20, head: replacement }] }
      ]
    }),
    [
      { phase: null, readHead: true, revalidated: false },
      { phase: null, readHead: false, revalidated: false }
    ]
  );
});

const events = readJsonLines<object>('events.jsonl');
// Node applies name filters at execution time. Give filtered tests a private
// replay to avoid running any unselected recording.
const filtered = process.execArgv.some((arg) =>
  /^--test-(name-pattern|skip-pattern|only)(=|$)/.test(arg)
);
const limit = filtered ? 1 : 32;
let group = batch(events);
for (const [id, item] of readJsonLines<Recording>(
  'recordings.jsonl'
).entries()) {
  if (group.cases.size === limit) group = batch(events);
  const selected = group;
  selected.cases.set(id, item);
  test(item.name, () => selected.check(id));
}

const reviewPolling = join(
  ROOT,
  'skills/work/review-issue/templates/ci-state.jq'
);

type ProgressRow = {
  file: string;
  state: string;
  run?: number;
  attempt?: number;
  marks?: string[];
  progress?: string;
};

const binding = {
  repository: 73,
  pr: 95,
  base: 'dev',
  baseSha: 'b',
  head: 'a'
};

function reviewSnapshot(
  workflows: ProgressRow[],
  overrides: {
    now?: number;
    deadline?: number;
    timeout?: number | null;
    anchor?: number;
    binding?: typeof binding;
    previous?: ReturnType<typeof reviewSnapshot>;
  } = {}
): {
  ci: string;
  left: number | null;
  deadline: number | null;
  workflows: ProgressRow[];
  next?: string;
} {
  const input = {
    binding,
    anchor: 1000,
    now: 1450,
    timeout: 600,
    workflows,
    ...overrides
  };
  return JSON.parse(
    execFileSync('jq', ['-ce', '-f', reviewPolling], {
      encoding: 'utf8',
      input: JSON.stringify(input)
    })
  );
}

const gate = { file: 'ci.yml', state: 'green', run: 21, attempt: 1 };
const analysis = { file: 'codeql.yml', state: 'queued', run: 22, attempt: 1 };

test('review resumes after 600 seconds without a deadline only on the same head', () => {
  const pending = reviewSnapshot([analysis], { timeout: null, now: 1700 });
  assert.deepEqual(
    [pending.ci, pending.deadline, pending.left],
    ['pending', null, null]
  );
  const resume = { previous: pending, now: 1800, timeout: null };
  const green = [{ ...analysis, state: 'green' }];
  assert.equal(reviewSnapshot(green, resume).ci, 'green');
  assert.equal(
    reviewSnapshot(green, {
      ...resume,
      binding: { ...binding, head: 'changed' }
    }).next,
    'revalidate'
  );
  const prior = reviewSnapshot([analysis]);
  assert.equal(
    reviewSnapshot([analysis], { ...resume, previous: prior }).left,
    0
  );
});

test('review reports current CodeQL red immediately and separates missing checks', () => {
  const failed = { ...analysis, state: 'red' };
  for (const state of ['running', 'green', 'missing', 'unreadable'])
    assert.equal(reviewSnapshot([{ ...gate, state }, failed]).ci, 'red');

  for (const state of ['missing', 'unreadable', 'incomplete']) {
    assert.equal(reviewSnapshot([gate, { ...analysis, state }]).ci, state);
  }
  assert.equal(
    reviewSnapshot([gate, { ...analysis, state: 'green' }]).ci,
    'green'
  );
});

test('review advances on new milestones without extending a fixed deadline', () => {
  const initial = reviewSnapshot([gate, analysis], { deadline: 1540 });
  assert.equal(initial.ci, 'pending');
  assert.equal(initial.left, 90);

  const active = { ...analysis, state: 'running', marks: ['1:start'] };
  const started = reviewSnapshot([gate, active], {
    previous: initial,
    now: 1490
  });
  assert.equal(started.workflows[1]?.progress, 'advancing');

  const done = { ...active, marks: ['1:start', '1:step:1', '1:step:2'] };
  const progressed = reviewSnapshot([done, gate], {
    previous: started,
    now: 1510
  });
  assert.equal(progressed.workflows[0]?.progress, 'advancing');

  const reordered = { ...done, marks: [...done.marks].reverse() };
  const same = reviewSnapshot([gate, reordered], {
    previous: progressed,
    now: 1540
  });
  assert.equal(same.workflows[1]?.progress, 'unchanged');
  assert.equal(same.deadline, initial.deadline);
  assert.equal(same.left, 0);
  assert.equal(same.ci, 'pending');
});

test('review detects stale attempts and invalidates a moved binding', () => {
  const newer = { ...analysis, attempt: 2 };
  const previous = reviewSnapshot([gate, newer], { now: 1530 });
  const stale = reviewSnapshot([gate, { ...analysis, state: 'red' }], {
    previous
  });
  assert.equal(stale.ci, 'unreadable');
  assert.equal(
    reviewSnapshot([gate], { previous, binding: { ...binding, head: 'c' } })
      .next,
    'revalidate'
  );
  for (const state of ['queued', 'running']) {
    const next = reviewSnapshot([gate, { ...newer, state, attempt: 3 }], {
      previous,
      now: 1601
    });
    assert.equal(next.deadline, 1600);
    assert.equal(next.left, 0);
    assert.equal(next.ci, 'pending');
  }
});

test('review remembers the latest attempt and marks across incomplete reads', () => {
  const active = {
    ...analysis,
    state: 'running',
    attempt: 2,
    marks: ['1:start']
  };
  const previous = reviewSnapshot([gate, active]);
  const missing = reviewSnapshot(
    [gate, { file: active.file, state: 'missing' }],
    {
      previous
    }
  );
  assert.equal(missing.ci, 'missing');

  const obsolete = { ...analysis, state: 'green', marks: ['1:done'] };
  const stale = reviewSnapshot([gate, obsolete], { previous: missing });
  assert.equal(stale.ci, 'unreadable');
  assert.equal(
    reviewSnapshot([gate, obsolete], { previous: stale }).ci,
    'unreadable'
  );
  assert.equal(
    reviewSnapshot([gate, active], { previous: stale }).workflows[1]?.progress,
    'unchanged'
  );
});

test('replay batches keep recording identities and reject incomplete output', () => {
  const cases = readJsonLines<Recording>('recordings.jsonl').slice(0, 3);
  const input = (run?: Parameters<typeof batch>[1]) => {
    const group = batch(events, run);
    for (const [id, item] of cases.entries()) group.cases.set(id, item);
    return group;
  };
  const middle = cases[1]!;
  const wrong = input();
  wrong.cases.set(1, { ...middle, checkpoints: [] });
  assert.throws(() => wrong.check(1), assert.AssertionError);
  wrong.check(0);
  wrong.check(2);
  const errored = input();
  errored.cases.set(1, {
    ...middle,
    fixture: 'invalid' as Recording['fixture']
  });
  errored.check(0);
  assert.throws(() => errored.check(1), /unknown CI fixture/);
  errored.check(2);

  const raw = execute(
    cases
      .map(({ context, fixture, events: indices }, id) =>
        JSON.stringify({
          id,
          context,
          fixture,
          events: indices.map((index) => events[index])
        })
      )
      .join('\n')
  );
  assert.equal(raw.status, 0, raw.stderr);
  const [a, b, c] = raw.stdout.trimEnd().split('\n');
  const reordered = input(() => ({ ...raw, stdout: [c, a, b].join('\n') }));
  for (const id of cases.keys()) reordered.check(id);
  for (const change of [
    { stdout: [a, c].join('\n') },
    { stdout: [a, b, b, c].join('\n') },
    { stdout: [a, '{"id":999,"trace":[]}', c].join('\n') },
    { stdout: [a, b!.slice(0, -1), c].join('\n') },
    { stdout: [a, '{"id":1,"trace":false}', c].join('\n') },
    { status: 1 },
    { status: null, signal: 'SIGTERM' as const }
  ]) {
    let attempts = 0;
    const broken = input(() => {
      attempts++;
      return { ...raw, ...change };
    });
    for (const id of cases.keys())
      assert.throws(() => broken.check(id), /unresolved replay batch/);
    assert.equal(attempts, 1);
  }
});
