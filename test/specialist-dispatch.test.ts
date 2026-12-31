// Advisory workers for one review on the real ledgers: a plan, capacity, a restart, a new head.
// The replay behind docs/9.concepts/6.specialist-review-evaluation.md.
import assert from 'node:assert/strict';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import {
  dispatcher,
  type Plan
} from './fixtures/specialist-review/dispatch.ts';
import { report } from './fixtures/specialist-review/report.ts';
import {
  ids,
  unplanned,
  type Question
} from './fixtures/specialist-review/world.ts';
import { issue } from './fixtures/t3.ts';

const [dropped, reloads] = Object.values(ids) as [string, string];
type World = ReturnType<typeof dispatcher>;

/** The planned owner of each question. */
function owners(plan: Plan) {
  return Object.fromEntries(
    plan.questions.map(({ question, owner }) => [question, owner])
  ) as Record<Question, string>;
}
const states = (review: ReturnType<World['open']>) =>
  review.reconcile().rows?.map(({ state }) => state);
/** The task ledger's own answer to one more start for a question. */
const reserve = (d: World, id: string, item: string) =>
  d.read('reserve', id, d.reservation([id], { item })).state;
/** Tells the task ledger, and nobody else, that a worker left. */
const finish = (d: World, id: string) =>
  d.read(
    'finish',
    id,
    'complete',
    JSON.stringify([{ id, state: 'ended', proof: 'a guess' }])
  );

test('a lost worker keeps its place, starts nothing twice and leaves its question open', async () => {
  using d = dispatcher();
  d.commit('base');
  const head = d.commit('seeded');
  const first = d.open(head);
  const by = owners(first.bind());
  const answer = async (question: Question) =>
    d.end(by[question], [
      { ...(await d.check(question, head)), by: 'whoever the text claims' }
    ]);

  const { state, text = '' } = first.start('behavior');
  assert.equal(state, 'started');
  assert.ok(!text.includes('You own this item'));
  assert.ok(text.includes('Start no workers.'));
  const delayed = first.start('compatibility', { lost: true });
  assert.equal(delayed.state, 'started');
  assert.ok(delayed.deliver);
  await answer('behavior');

  // The restarted reviewer knows its assignment ID. The rest comes from the records.
  const review = d.session(first.id);
  const { plan, rows } = review.reconcile();
  assert.equal(plan?.head, head);
  assert.equal(plan.reviewer, d.holder());
  assert.deepEqual(rows, [
    { question: 'behavior', owner: by.behavior, state: 'running' },
    { question: 'compatibility', owner: by.compatibility, state: 'unresolved' },
    { question: 'growth', owner: by.growth, state: 'open' }
  ]);
  assert.deepEqual(d.occupied(), [
    review.attempt,
    by.behavior,
    by.compatibility
  ]);
  const before = d.threads().length;
  assert.equal(review.start('behavior').state, 'running');
  assert.equal(review.start('compatibility').state, 'unresolved');
  // One launch without a receipt holds every further start for this issue.
  assert.match(review.start('growth').why ?? '', /unresolved/);
  assert.equal(d.threads().length, before);
  // The task ledger refuses too, under the old ID and under a fresh one.
  for (const id of [by.compatibility, 'fresh'])
    assert.equal(
      reserve(d, id, `${issue}:review:compatibility`),
      'outstanding'
    );
  assert.equal(reserve(d, 'full', 'other'), 'capacity');

  assert.equal(review.settle('behavior').state, 'settled');
  review.revoke('compatibility');
  // Revoking proves no exit, so the place stays taken until one is observed.
  assert.match(review.start('growth').why ?? '', /unresolved/);
  assert.equal(review.settle('compatibility', 'error').state, 'held');
  assert.deepEqual(d.occupied(), [review.attempt, by.compatibility]);
  d.end(by.compatibility);
  const missing = d.launches().find((a) => a.attempt === by.compatibility);
  d.h.held(d.h.call(missing.parent, ['settle', missing.id]));
  assert.deepEqual(d.occupied(), [review.attempt, by.compatibility]);
  delayed.deliver();
  assert.equal(review.settle('compatibility', 'error').state, 'settled');

  assert.equal(review.start('growth').state, 'started');
  await answer('growth');
  review.settle('growth');
  const open = report(review.evidence());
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
  assert.equal(review.start('compatibility').state, 'finished');
  assert.equal(
    reserve(d, 'fresh', `${issue}:review:compatibility`),
    'retryDenied'
  );
  const retry = 'exit observed';
  assert.equal(review.start('compatibility', { retry }).state, 'started');
  assert.equal(review.start('compatibility', { retry }).state, 'running');
  const lost = by.compatibility;
  Object.assign(by, owners(d.session(first.id).reconcile().plan!));
  assert.notEqual(by.compatibility, lost);
  await answer('compatibility');
  review.settle('compatibility');
  assert.deepEqual(d.occupied(), [review.attempt]);
  const closed = report(review.evidence());
  assert.equal(closed.decision, 'changesRequested');
  assert.deepEqual(
    closed.findings
      .map((row) => [row.id, row.observations.map((o) => o.by).sort()])
      .sort(),
    [
      [dropped, [by.behavior, by.compatibility].sort()],
      [reloads, [by.growth]]
    ]
  );

  // The fix arrives. Nothing collected so far speaks for it and nothing starts from the old plan.
  assert.ok(review.unchanged());
  const fixed = d.commit('clean');
  assert.ok(!review.unchanged());
  assert.match(review.start('growth').why ?? '', /another head/);
  const old = review.evidence();
  const moved = report({
    ...old,
    head: fixed,
    gate: { ...old.gate!, revision: fixed }
  });
  assert.equal(moved.decision, 'withheld');
  assert.ok(moved.coverage.every((row) => !row.covered));
});

test('nothing starts while plan, lock, ledger and guard disagree about who owns what', async () => {
  using d = dispatcher();
  const head = d.commit('clean');
  const review = d.open(head);
  const world = () => [d.occupied(), d.launches().length, d.threads().length];
  /** Whatever the records say, `growth` was never started and has room. */
  const refuses = (why: RegExp) => {
    const before = world();
    const got = d.session(review.id).start('growth');
    assert.equal(got.state, 'held', String(why));
    assert.match(got.why ?? '', why);
    assert.deepEqual(world(), before);
  };
  refuses(/no plan/);
  const plan = review.bind();
  assert.throws(() => review.bind(), /EEXIST/);
  const by = owners(plan);
  assert.equal(review.start('behavior').state, 'started');

  const [behavior, compatibility, growth] = plan.questions as [
    Plan['questions'][number],
    Plan['questions'][number],
    Plan['questions'][number]
  ];
  const wrong: [RegExp, Partial<Plan>][] = [
    [/another head/, { head: 'f'.repeat(40) }],
    [/another run/, { reviewer: d.mint() }],
    [/one owner/, { questions: [behavior, compatibility] }],
    [
      /one owner/,
      {
        questions: [behavior, compatibility, { ...growth, owner: by.behavior }]
      }
    ],
    // The running worker is unknown, answers another question or runs another check.
    [
      /not explain/,
      { questions: [{ ...behavior, owner: d.mint() }, compatibility, growth] }
    ],
    [
      /not explain/,
      {
        questions: [
          { ...behavior, owner: growth.owner },
          compatibility,
          { ...growth, owner: behavior.owner }
        ]
      }
    ],
    [
      /not explain/,
      { questions: [{ ...behavior, check: 'x' }, compatibility, growth] }
    ]
  ];
  for (const [why, change] of wrong) {
    writeFileSync(d.planned, JSON.stringify({ ...plan, ...change }));
    refuses(why);
  }
  writeFileSync(d.planned, JSON.stringify(plan));

  assert.equal(d.lock('release', review.attempt).status, 0);
  refuses(/another run/);
  const other = d.mint();
  assert.equal(d.lock('acquire', other, '825').status, 0);
  refuses(/another run/);
  assert.equal(d.lock('release', other).status, 0);
  assert.equal(d.lock('acquire', review.attempt, '825').status, 0);

  // The guard forgot a start that the ledger and T3 Code still show.
  const { id } = d.launches().find((a) => a.attempt === by.behavior);
  const record = join(
    d.h.env.XDG_STATE_HOME,
    'tituskirch-worker-guard',
    id + '.json'
  );
  const kept = readFileSync(record);
  renameSync(record, record + '.gone');
  refuses(/not explain/);
  writeFileSync(record, kept, { mode: 0o600 });

  // Somebody else reserved a planned question.
  const stranger = d.mint();
  assert.equal(
    reserve(d, stranger, `${issue}:review:compatibility`),
    'reserved'
  );
  refuses(/not explain/);
  finish(d, stranger);

  // Restored records allow exactly the start they refused.
  assert.deepEqual(states(review), ['running', 'open', 'open']);
  assert.equal(review.start('growth').state, 'started');

  // The ledger forgot a worker that still runs.
  finish(d, by.behavior);
  const before = world();
  assert.match(
    review.start('compatibility').why ?? '',
    /disagree about behavior/
  );
  assert.deepEqual(world(), before);
});

test('the ordinary route accepts the clean control once every worker has left', async () => {
  using d = dispatcher();
  d.commit('base');
  const head = d.commit('clean');
  const review = d.open(head);
  const by = owners(review.bind());
  const answer = async (question: Question, ...more: object[]) =>
    d.end(by[question], [await d.check(question, head), ...more]);
  assert.equal(review.start('behavior').state, 'started');
  assert.equal(review.start('compatibility').state, 'started');
  // Room for two specialists. The third waits for a proven exit.
  assert.equal(review.start('growth').state, 'capacity');
  assert.equal(review.settle('behavior').state, 'held');
  assert.equal(review.start('growth').state, 'capacity');
  // This worker also ran a check nobody planned, for a question it does not own. It is wrong.
  await answer('behavior', {
    ...(await d.check('growth', head, unplanned)),
    evidence: '[1,10,100]',
    result: 'fail',
    cause: 'reader loads the store for each ID'
  });
  review.settle('behavior');
  assert.equal(review.start('growth').state, 'started');
  const full = [review.attempt, by.compatibility, by.growth];
  assert.deepEqual(d.occupied(), full);

  // A repeated exit frees no second place, and other proof for it is refused.
  review.settle('behavior');
  assert.deepEqual(d.occupied(), full);
  assert.equal(reserve(d, 'extra', 'other'), 'capacity');
  const forged = JSON.stringify([
    { id: by.behavior, state: 'ended', proof: 'other' }
  ]);
  assert.notEqual(d.task('finish', by.behavior, 'complete', forged).status, 0);

  // Interrupted between the two ledgers. The restarted reviewer finishes this exit.
  await answer('compatibility');
  const { id, parent } = d
    .launches()
    .find((a) => a.attempt === by.compatibility);
  d.h.held(d.h.call('main', ['settle', id]), /parent/);
  d.h.ok(d.h.call(parent, ['settle', id]));
  const resumed = d.session(review.id);
  assert.deepEqual(states(resumed), ['finished', 'exited', 'running']);
  assert.equal(resumed.start('compatibility').state, 'exited');
  assert.deepEqual(d.occupied(), full);
  assert.equal(resumed.settle('compatibility').state, 'settled');
  assert.deepEqual(d.occupied(), [review.attempt, by.growth]);
  await answer('growth');
  review.settle('growth');
  assert.deepEqual(d.occupied(), [review.attempt]);
  assert.deepEqual(states(review), ['finished', 'finished', 'finished']);
  // Only the plan knows that a question was answered. The ledger would let it start again.
  assert.equal(review.start('behavior').state, 'finished');
  const twice = d.mint();
  assert.equal(reserve(d, twice, `${issue}:review:behavior`), 'reserved');
  finish(d, twice);

  const all = review.evidence();
  const waiting = report(all);
  assert.equal(waiting.decision, 'withheld');
  assert.deepEqual(
    waiting.dissent.map((row) => row.question),
    ['growth']
  );
  // The planned check never disputed anything. Only the check that failed can settle this.
  const planned = await review.repeat('growth');
  assert.equal(planned.result, 'pass');
  assert.equal(report(review.evidence([planned])).decision, 'withheld');
  const settled = review.evidence([
    planned,
    await review.repeat('growth', unplanned)
  ]);
  assert.equal(report(settled).decision, 'accepted');
  assert.equal(report({ ...settled, gate: null }).decision, 'withheld');

  // The reviewer leaves last. The issue was charged once for the whole review.
  assert.equal(d.settle(review.id, 'accepted').state, 'held');
  d.end(review.attempt);
  assert.equal(d.settle(review.id, 'accepted').state, 'settled');
  assert.deepEqual(d.occupied(), []);
  assert.match(review.start('growth').why ?? '', /not admitted/);
  assert.equal(d.read('continue').used, 1);
  assert.equal(d.launches().length, 4);
  assert.equal(d.threads().length, 5);
});
