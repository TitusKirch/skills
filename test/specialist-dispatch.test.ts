// Advisory workers for one review on the real ledgers: capacity, a lost worker, a changed head.
// The replay behind docs/9.concepts/6.specialist-review-evaluation.md.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { dispatcher, owner } from './fixtures/specialist-review/dispatch.ts';
import {
  report,
  type Evidence,
  type Observation
} from './fixtures/specialist-review/report.ts';
import {
  asked,
  ids,
  type Question
} from './fixtures/specialist-review/world.ts';
import { issue } from './fixtures/t3.ts';

const [dropped, reloads] = Object.values(ids) as [string, string];

/** The evidence of one finished campaign, with checks the reviewer ran alone. */
function evidence(
  head: string,
  started: { question: Question; by: string }[],
  observations: (Observation | null)[],
  green = true
): Evidence {
  return {
    head,
    reviewer: owner,
    plan: asked.map((question) => ({
      question,
      owner: started.findLast((s) => s.question === question)?.by ?? 'nobody',
      check: question + ' check'
    })),
    observations: observations.filter((o) => o !== null),
    ids,
    replays: [],
    gate: { by: owner, revision: head, green }
  };
}

test('a lost worker keeps its place, starts nothing twice and leaves its question open', async () => {
  using d = dispatcher();
  const { h, check, read } = d;
  d.commit('base');
  const head = d.commit('seeded');
  const review = d.open(head);
  const running = (question: Question, options = {}) => {
    const s = review.start(question, options);
    assert.ok('reply' in s, `${question}: ${JSON.stringify(s)}`);
    return s;
  };
  const answer = async (s: ReturnType<typeof running>) =>
    review.collect(s, await check(s.question, head));

  const behavior = running('behavior');
  const lost = running('compatibility', { lost: true });
  assert.ok(!behavior.text.includes('You own this item'));
  assert.ok(behavior.text.includes('Start no workers.'));
  // One launch without a receipt holds every further start for this issue.
  assert.match(review.start('growth').why ?? '', /unresolved/);

  // After a restart only the ledgers know what runs. Nothing may start again.
  assert.deepEqual(review.occupied(), [owner, behavior.by, lost.by]);
  for (const question of asked)
    assert.notEqual(review.start(question).state, 'started');
  assert.equal(review.started.length, 2);
  // The task ledger refuses too, under the old ID and under a fresh one.
  for (const id of [lost.by, 'fresh'])
    assert.equal(
      read(
        'reserve',
        id,
        d.reservation([id], { item: `${issue}:review:compatibility` })
      ).state,
      'outstanding'
    );
  assert.equal(
    read('reserve', 'full', d.reservation(['full'], { item: 'other' })).state,
    'capacity'
  );

  const first = await answer(behavior);
  review.settle(behavior, 'complete', 'witnessed exit');
  assert.equal(review.collect(lost), null);
  h.ok(
    h.call(review.child, ['revoke-assignment', lost.id], undefined, review.vars)
  );
  // Revoking proves no exit, so the place stays taken until one is observed.
  assert.match(review.start('growth').why ?? '', /unresolved/);
  assert.deepEqual(review.occupied(), [owner, lost.by]);
  review.settle(lost, 'error', 'thread ended without a receipt');

  const growth = running('growth');
  const third = await answer(growth);
  review.settle(growth, 'complete', 'witnessed exit');
  const open = report(evidence(head, review.started, [first, third]));
  assert.equal(open.decision, 'withheld');
  assert.deepEqual(
    open.coverage.filter((row) => !row.covered).map((row) => row.question),
    ['compatibility']
  );
  assert.deepEqual(open.findings.map(({ id }) => id).sort(), [
    dropped,
    reloads
  ]);

  // The gap alone starts no replacement. Fresh authorization does, once.
  assert.equal(review.start('compatibility').state, 'retryDenied');
  const again = running('compatibility', {
    retry: {
      retry: { id: lost.by, authorized: true, evidence: 'exit observed' }
    }
  });
  const second = await answer(again);
  review.settle(again, 'complete', 'witnessed exit');
  const answers = [first, second, third];
  const closed = report(evidence(head, review.started, answers));
  assert.equal(closed.decision, 'changesRequested');
  assert.deepEqual(
    closed.findings
      .map((row) => [row.id, row.observations.map(({ by }) => by).sort()])
      .sort(),
    [
      [dropped, [behavior.by, again.by].sort()],
      [reloads, [growth.by]]
    ]
  );

  // Every exit counts once, repeated or not, and the issue was charged once.
  read(
    'finish',
    growth.by,
    'complete',
    review.proof(growth.by, 'witnessed exit')
  );
  assert.notEqual(
    d.task('finish', growth.by, 'complete', review.proof(growth.by, 'other'))
      .status,
    0
  );
  assert.deepEqual(review.occupied(), [owner]);
  assert.equal(read('continue').used, 1);
  assert.equal(review.holder(), owner);

  // The fix arrives. Nothing collected so far speaks for it.
  assert.equal(h.call(review.child, ['tree', review.id]).status, 0);
  const fixed = d.commit('clean');
  assert.equal(h.call(review.child, ['tree', review.id]).status, 1);
  const moved = report(evidence(fixed, review.started, answers));
  assert.equal(moved.decision, 'withheld');
  assert.ok(moved.coverage.every((row) => !row.covered));
});

test('the ordinary route accepts the clean control only with the reviewer’s own gate', async () => {
  using d = dispatcher();
  d.commit('base');
  const head = d.commit('clean');
  const review = d.open(head);
  const answers = [];
  const waited: string[] = [];
  for (const question of asked) {
    let s = review.start(question);
    // Room for two specialists. The third waits for a proven exit.
    if (!('reply' in s)) {
      waited.push(s.state);
      const early = answers[0]!;
      review.settle(early.s, 'complete', 'witnessed exit');
      s = review.start(question);
    }
    assert.ok('reply' in s);
    answers.push({
      s,
      seen: review.collect(s, await d.check(question, head))
    });
  }
  assert.deepEqual(waited, ['capacity']);
  assert.deepEqual(
    review.started.map(({ question }) => question),
    asked
  );
  const all = evidence(
    head,
    review.started,
    answers.map(({ seen }) => seen)
  );
  assert.equal(report(all).decision, 'accepted');
  assert.equal(report({ ...all, gate: null }).decision, 'withheld');
});
