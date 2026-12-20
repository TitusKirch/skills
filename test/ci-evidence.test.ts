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
