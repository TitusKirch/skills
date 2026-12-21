import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ROOT } from './helpers.ts';
import { partitionTests } from './shard.ts';

const test = partitionTests();
const fixtures = join(ROOT, 'evals', 'fixtures');
const recordings = join(ROOT, 'test', 'fixtures', 'ci-evidence');
const replay = join(recordings, 'replay.jq');

type Phase = 'pending' | 'green' | null;
type Decision =
  | { phase: Phase; ready: boolean; invalidatesVerdict: boolean }
  | { phase: Phase; readHead: boolean; revalidated: boolean };
type Checkpoint = Decision & { event: number };

interface Recording {
  name: string;
  fixture: 'review-fresh-ci' | 'release-confirm-new-head';
  context: { repo: string; pr: number; head: string; since: string };
  events: number[];
  checkpoints: Checkpoint[];
}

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
for (const {
  name,
  fixture,
  context,
  events: indices,
  checkpoints
} of readJsonLines<Recording>('recordings.jsonl')) {
  test(name, () => {
    const observations = indices.map((index) => {
      const event = events[index];
      assert.ok(event, `missing recorded event ${index}`);
      return event;
    });
    const trace = decide({ fixture, context, events: observations });
    assert.equal(trace.length, observations.length);
    assert.deepEqual(
      trace.flatMap((decision, index) =>
        isDeepStrictEqual(decision, trace[index - 1])
          ? []
          : [{ event: index + 1, ...decision }]
      ),
      checkpoints
    );
  });
}

const reviewPolling = readFileSync(
  join(ROOT, 'skills/work/review-issue/REFERENCE.md'),
  'utf8'
)
  .split('### GitHub evidence\n')[1]
  ?.split('### GitLab evidence\n')[0]
  ?.match(/```jq\n([\s\S]+?)\n```/)?.[1];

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
    anchor?: number;
    binding?: typeof binding;
    previous?: ReturnType<typeof reviewSnapshot>;
  } = {}
): {
  ci: string;
  left: number;
  deadline: number;
  workflows: ProgressRow[];
  next?: string;
} {
  assert.ok(reviewPolling);
  const input = {
    binding,
    anchor: 1000,
    now: 1450,
    timeout: 600,
    workflows,
    ...overrides
  };
  return JSON.parse(
    execFileSync('jq', ['-ce', reviewPolling], {
      encoding: 'utf8',
      input: JSON.stringify(input)
    })
  );
}

const gate = { file: 'ci.yml', state: 'green', run: 21, attempt: 1 };
const analysis = { file: 'codeql.yml', state: 'queued', run: 22, attempt: 1 };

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
