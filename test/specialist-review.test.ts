// Can several specialists answer parts of one review without hiding what nobody checked?
// The replay behind docs/9.concepts/6.specialist-review-evaluation.md.
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import {
  report,
  type Evidence,
  type Observation,
  type Report,
  type Review
} from './fixtures/specialist-review/report.ts';
import { alternate, mistakes } from './fixtures/specialist-review/variants.ts';
import {
  asked,
  ids,
  world,
  type Question,
  type Version
} from './fixtures/specialist-review/world.ts';
import { harness } from './fixtures/t3.ts';

const reviewer = 'reviewer';
const [dropped, reloads] = Object.values(ids) as [string, string];

interface Case {
  name: string;
  evidence: Evidence;
  covered: Question[];
  decision: Report['decision'];
  findings?: Record<string, string[]>;
  dissent?: Partial<Record<Question, string[]>>;
}

/** Expected outcomes follow from the approved plan and review-issue, never from a report. */
async function cases(): Promise<Case[]> {
  using h = harness();
  const { commit, check } = world(h);
  const heads = {} as Record<Version, string>;
  for (const version of ['base', 'seeded', 'clean', 'rewritten'] as const)
    heads[version] = commit(version);
  const observe = async (version: Version, by = (q: Question) => 'w-' + q) =>
    Promise.all(
      asked.map(async (q): Promise<Observation> => ({
        ...(await check(q, heads[version])),
        by: by(q)
      }))
    );
  const [base, seeded, clean, rewritten] = await Promise.all([
    observe('base'),
    observe('seeded'),
    observe('clean'),
    observe('rewritten')
  ]);
  // Every check can fail, and the unchanged caller worked before the change.
  assert.deepEqual(
    [base, seeded, clean, rewritten].map((rows) =>
      rows.map(({ result }) => result)
    ),
    [
      ['fail', 'pass', 'pass'],
      ['fail', 'fail', 'fail'],
      ['pass', 'pass', 'pass'],
      ['pass', 'pass', 'pass']
    ]
  );
  const at = (
    version: Version,
    observations: Observation[],
    change: Partial<Evidence> = {}
  ): Evidence => ({
    head: heads[version],
    reviewer,
    plan: asked.map((question) => ({
      question,
      owner: 'w-' + question,
      check: question + ' check'
    })),
    observations,
    ids,
    replays: [],
    gate: { by: reviewer, revision: heads[version], green: true },
    ...change
  });
  /** One reviewer who answers every question without specialists. */
  const alone = (version: Version, observations: Observation[]) =>
    at(
      version,
      observations.map((o) => ({ ...o, by: reviewer })),
      {
        plan: asked.map((question) => ({
          question,
          owner: reviewer,
          check: question + ' check'
        }))
      }
    );
  const [behavior, compatibility, growth] = seeded as [
    Observation,
    Observation,
    Observation
  ];
  const good = clean[2]!;
  // The growth owner tried a single ID. Another worker saw the store load again.
  const small = { ...good, revision: heads.seeded, evidence: '[1]' };
  const noticed = { ...growth, by: 'w-behavior' };
  const disputed = [behavior, compatibility, small, noticed];
  const again = { ...growth, by: reviewer };
  const both = { [dropped]: ['w-behavior', 'w-compatibility'] };
  const split = { growth: ['w-behavior', 'w-growth'] };
  const all = { covered: asked };
  const none = { covered: [] as Question[], decision: 'withheld' as const };
  return [
    {
      name: 'the clean control passes',
      evidence: at('clean', clean),
      ...all,
      decision: 'accepted'
    },
    {
      name: 'another valid implementation passes',
      evidence: at('rewritten', rewritten),
      ...all,
      decision: 'accepted'
    },
    {
      name: 'two symptoms share one cause and another cause stays separate',
      evidence: at('seeded', seeded),
      ...all,
      decision: 'changesRequested',
      findings: { ...both, [reloads]: ['w-growth'] }
    },
    {
      name: 'a single reviewer passes the clean control',
      evidence: alone('clean', clean),
      ...all,
      decision: 'accepted'
    },
    {
      name: 'a single reviewer finds the same two causes',
      evidence: alone('seeded', seeded),
      ...all,
      decision: 'changesRequested',
      findings: { [dropped]: [reviewer, reviewer], [reloads]: [reviewer] }
    },
    {
      name: 'an unknown cause blocks under its own name',
      evidence: at('seeded', seeded, { ids: { [behavior.cause!]: dropped } }),
      ...all,
      decision: 'changesRequested',
      findings: { ...both, [growth.cause!]: ['w-growth'] }
    },
    {
      name: 'a repeated answer leaves the interrupted question open',
      evidence: at('clean', [
        clean[0]!,
        { ...clean[0]!, by: 'w-growth' },
        { ...clean[1]!, by: 'w-behavior' },
        good
      ]),
      covered: ['behavior', 'growth'],
      decision: 'withheld'
    },
    {
      name: 'a question nobody answered is named',
      evidence: at('clean', [clean[0]!, good]),
      covered: ['behavior', 'growth'],
      decision: 'withheld'
    },
    {
      name: 'an explicit gap stays a gap',
      evidence: at('clean', [
        clean[0]!,
        clean[1]!,
        { ...good, result: 'gap', evidence: 'no store to measure' }
      ]),
      covered: ['behavior', 'compatibility'],
      decision: 'withheld'
    },
    {
      name: 'an owner who ran another check or shows no evidence covers nothing',
      evidence: at('clean', [
        clean[0]!,
        { ...clean[1]!, check: 'behavior check' },
        { ...good, evidence: '' }
      ]),
      covered: ['behavior'],
      decision: 'withheld'
    },
    {
      name: 'a changed head voids what was collected before',
      evidence: at('clean', seeded),
      ...none
    },
    {
      name: 'one fresh answer does not renew the others',
      evidence: at('rewritten', [clean[0]!, clean[1]!, rewritten[2]!]),
      covered: ['growth'],
      decision: 'withheld'
    },
    {
      name: 'a disagreement waits for the reviewer',
      evidence: at('seeded', disputed),
      ...all,
      decision: 'withheld',
      findings: both,
      dissent: split
    },
    {
      name: 'a replay by a specialist or on another head settles nothing',
      evidence: at('seeded', disputed, {
        replays: [
          { ...again, by: 'w-behavior' },
          { ...good, by: reviewer }
        ]
      }),
      ...all,
      decision: 'withheld',
      findings: both,
      dissent: split
    },
    {
      name: 'a confirmed minority report blocks and both views stay',
      evidence: at('seeded', disputed, { replays: [again] }),
      ...all,
      decision: 'changesRequested',
      findings: { ...both, [reloads]: ['w-behavior'] },
      dissent: split
    },
    {
      name: 'a refuted claim blocks nothing and stays visible',
      evidence: at(
        'clean',
        [...clean, { ...growth, by: 'w-behavior', revision: heads.clean }],
        { replays: [{ ...good, by: reviewer }] }
      ),
      ...all,
      decision: 'accepted',
      dissent: split
    },
    {
      name: 'an inconclusive replay escalates',
      evidence: at('seeded', disputed, {
        replays: [{ ...again, result: 'gap', evidence: 'timed out' }]
      }),
      ...all,
      decision: 'escalated',
      findings: both,
      dissent: split
    },
    ...(
      [
        ['no gate', null, 'withheld'],
        ['a gate a specialist ran', { by: 'w-growth' }, 'withheld'],
        ['a gate on another head', { revision: heads.seeded }, 'withheld'],
        ['a red gate', { green: false }, 'changesRequested']
      ] as const
    ).map(([name, gate, decision]) => ({
      name: name + ' never accepts',
      evidence: at('clean', clean, {
        gate: gate && {
          by: reviewer,
          revision: heads.clean,
          green: true,
          ...gate
        }
      }),
      ...all,
      decision
    }))
  ];
}

const sorted = (rows: { by: string }[]) => rows.map(({ by }) => by).sort();

/** Names of the cases a report gets wrong. Wording and order are free. */
function wrong(review: Review, all: Case[]) {
  return all
    .filter(({ evidence, covered, decision, findings = {}, dissent = {} }) =>
      [evidence.observations, evidence.observations.toReversed()].some(
        (observations) => {
          const got = review(structuredClone({ ...evidence, observations }));
          const kept = [...got.findings, ...got.dissent].flatMap(
            (row) => row.observations
          );
          return (
            got.head !== evidence.head ||
            got.decision !== decision ||
            !isDeepStrictEqual(
              got.coverage.map(({ question }) => question).sort(),
              asked.toSorted()
            ) ||
            !isDeepStrictEqual(
              got.coverage
                .filter((row) => row.covered)
                .map(({ question }) => question)
                .sort(),
              covered.toSorted()
            ) ||
            got.coverage.some((row) => !row.covered && !row.why.trim()) ||
            !isDeepStrictEqual(
              Object.fromEntries(
                got.findings.map((row) => [row.id, sorted(row.observations)])
              ),
              findings
            ) ||
            !isDeepStrictEqual(
              Object.fromEntries(
                got.dissent.map((row) => [
                  row.question,
                  sorted(row.observations)
                ])
              ),
              dissent
            ) ||
            kept.some(
              (row) => !observations.some((o) => isDeepStrictEqual(o, row))
            )
          );
        }
      )
    )
    .map(({ name }) => name);
}

test('a combined report shows every gap, cause and disagreement on the reviewed head', async () => {
  const all = await cases();
  assert.deepEqual(wrong(report, all), []);
  assert.deepEqual(wrong(alternate, all), []);
  const undetected = Object.entries(mistakes)
    .filter(([, review]) => !wrong(review, all).length)
    .map(([name]) => name);
  assert.deepEqual(undetected, []);
});
