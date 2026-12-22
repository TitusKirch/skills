import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { isDeepStrictEqual } from 'node:util';
import { ROOT } from './helpers.ts';

type Phase = 'pending' | 'green' | null;
export type Decision =
  | { phase: Phase; ready: boolean; invalidatesVerdict: boolean }
  | { phase: Phase; readHead: boolean; revalidated: boolean };

export interface Recording {
  name: string;
  fixture: 'review-fresh-ci' | 'release-confirm-new-head';
  context: { repo: string; pr: number; head: string; since: string };
  events: number[];
  checkpoints: (Decision & { event: number })[];
}

export function execute(input: string) {
  return spawnSync(
    'jq',
    [
      '-ce',
      '-L',
      join(ROOT, 'evals/fixtures'),
      '-f',
      join(ROOT, 'test/fixtures/ci-evidence/replay.jq')
    ],
    {
      input,
      encoding: 'utf8',
      maxBuffer: 8 * 1024 * 1024
    }
  );
}

type Result = { error: string } | { trace: Decision[] };

function decode(
  cases: Map<number, Recording>,
  output: ReturnType<typeof execute>
) {
  if (output.error) throw output.error;
  assert.equal(output.signal, null);
  assert.equal(
    output.status,
    0,
    `jq ${output.signal ?? output.status}: ${output.stderr}`
  );
  const results = new Map<number, Result>();
  for (const line of output.stdout.trimEnd().split('\n')) {
    const row = JSON.parse(line);
    const item = cases.get(row.id);
    assert.ok(item, `unknown recording ${row.id}`);
    assert.ok(!results.has(row.id), `duplicate recording ${row.id}`);
    if (typeof row.error === 'string') {
      assert.deepEqual(Object.keys(row).sort(), ['error', 'id']);
    } else {
      assert.deepEqual(Object.keys(row).sort(), ['id', 'trace']);
      assert.ok(Array.isArray(row.trace), `invalid trace for ${item.name}`);
      assert.equal(
        row.trace.length,
        item.events.length,
        `incomplete trace for ${item.name}`
      );
      const keys =
        item.fixture === 'review-fresh-ci'
          ? ['ready', 'invalidatesVerdict']
          : ['readHead', 'revalidated'];
      for (const decision of row.trace) {
        assert.ok(
          decision &&
            Object.keys(decision).length === 3 &&
            [null, 'pending', 'green'].includes(decision.phase) &&
            keys.every((k) => typeof decision[k] === 'boolean'),
          `invalid decision for ${item.name}`
        );
      }
    }
    results.set(row.id, row);
  }
  for (const [id, item] of cases)
    assert.ok(results.has(id), `missing recording ${id} (${item.name})`);
  return results;
}

// One process per selected group. Publish nothing until every result has a unique owner.
export function batch(events: object[], run = execute) {
  const cases = new Map<number, Recording>();
  let results: Map<number, Result> | undefined;
  let failure: Error | undefined;
  function check(id: number) {
    if (!results && !failure) {
      try {
        const input = Array.from(
          cases,
          ([id, { fixture, context, events: indices }]) =>
            JSON.stringify({
              id,
              fixture,
              context,
              events: indices.map((index) => {
                const event = events[index];
                assert.ok(event, `missing recorded event ${index}`);
                return event;
              })
            })
        ).join('\n');
        results = decode(cases, run(input));
      } catch (error) {
        failure = new Error(
          `unresolved replay batch [${[...cases.keys()]}]: ${error}`,
          { cause: error }
        );
      }
    }
    if (failure) throw failure;
    const item = cases.get(id)!;
    const result = results!.get(id)!;
    if ('error' in result) assert.fail(`${item.name}: ${result.error}`);
    const { trace } = result;
    assert.deepEqual(
      trace.flatMap((decision, index) =>
        isDeepStrictEqual(decision, trace[index - 1])
          ? []
          : [{ event: index + 1, ...decision }]
      ),
      item.checkpoints
    );
  }
  return { cases, check };
}
