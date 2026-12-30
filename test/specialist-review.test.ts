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
  unplanned,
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
  /** Open questions with the evidence their owner gave on this head. All others are covered. */
  open?: Partial<Record<Question, string[]>>;
  decision: Report['decision'];
  findings?: Record<string, string[]>;
  /** Everybody whose view is shown, the reviewer's repeats included. */
  dissent?: Partial<Record<Question, string[]>>;
  /** Whose failures nobody has explained yet. */
  unexplained?: string[];
  /** Repeats that settle nothing. All others count. */
  unusable?: Observation[];
}

/** Expected outcomes follow from the approved plan and review-issue, never from a report. */
async function cases(): Promise<Case[]> {
  using h = harness();
  const { commit, check } = world(h);
  const heads = {} as Record<Version, string>;
  for (const version of [
    'base',
    'seeded',
    'clean',
    'rewritten',
    'cached'
  ] as const)
    heads[version] = commit(version);
  const observe = async (version: Version, by = (q: Question) => 'w-' + q) =>
    Promise.all(
      asked.map(async (q): Promise<Observation> => ({
        ...(await check(q, heads[version])),
        by: by(q)
      }))
    );
  const [base, seeded, clean, rewritten, cached] = await Promise.all([
    observe('base'),
    observe('seeded'),
    observe('clean'),
    observe('rewritten'),
    observe('cached')
  ]);
  // Every check can fail, and the unchanged caller worked before the change.
  assert.deepEqual(
    [base, seeded, clean, rewritten, cached].map((rows) =>
      rows.map(({ result }) => result)
    ),
    [
      ['fail', 'pass', 'pass'],
      ['fail', 'fail', 'fail'],
      ['pass', 'pass', 'pass'],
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
    repeats: [],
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
  const lost = { ...good, result: 'gap' as const, evidence: 'lost connection' };
  // The same claim about the clean head, where it is wrong.
  const claimed = [...clean, { ...noticed, revision: heads.clean }];
  /** The reviewer runs a check again. */
  const repeat = async (
    question: Question,
    version: Version,
    name?: string
  ) => ({
    ...(await check(question, heads[version], name)),
    by: reviewer
  });
  const confirms = await repeat('growth', 'seeded');
  const refutes = await repeat('growth', 'clean');
  const elsewhere = await repeat('behavior', 'clean');
  const mislabelled = { ...elsewhere, question: 'growth' as const };
  const timeout = { result: 'gap' as const, evidence: 'timed out' };
  const stuck = { ...refutes, ...timeout };
  const flaky = { ...confirms, revision: heads.clean };
  // All planned checks pass on this head. Another worker tried distinct IDs and saw the defect.
  const planned = await repeat('growth', 'cached');
  const fails = await repeat('growth', 'cached', unplanned);
  const passes = await repeat('growth', 'clean', unplanned);
  assert.deepEqual(
    [planned.result, fails.result, passes.result],
    ['pass', 'fail', 'pass']
  );
  const outside = [...cached, { ...fails, by: 'w-behavior' }];
  /** The same report about the clean head, where it is wrong. */
  const alarm = { ...fails, by: 'w-behavior', revision: heads.clean };
  const unknown = { ...flaky, cause: undefined as string | undefined };
  const handed = { ...unknown, by: 'w-behavior' };
  const both = { [dropped]: ['w-behavior', 'w-compatibility'] };
  const views = ['w-behavior', 'w-growth'];
  const split = { growth: views };
  const settled = { growth: [reviewer, ...views] };
  const unsettled = { growth: [reviewer, reviewer, ...views] };
  return [
    {
      name: 'the clean control passes',
      evidence: at('clean', clean),
      decision: 'accepted'
    },
    {
      name: 'another valid implementation passes',
      evidence: at('rewritten', rewritten),
      decision: 'accepted'
    },
    {
      name: 'two symptoms share one cause and another cause stays separate',
      evidence: at('seeded', seeded),
      decision: 'changesRequested',
      findings: { ...both, [reloads]: ['w-growth'] }
    },
    {
      name: 'a single reviewer passes the clean control',
      evidence: alone('clean', clean),
      decision: 'accepted'
    },
    {
      name: 'a single reviewer finds the same two causes',
      evidence: alone('seeded', seeded),
      decision: 'changesRequested',
      findings: { [dropped]: [reviewer, reviewer], [reloads]: [reviewer] }
    },
    {
      name: 'an unknown cause blocks under its own name',
      evidence: at('seeded', seeded, { ids: { [behavior.cause!]: dropped } }),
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
      open: { compatibility: [] },
      decision: 'withheld'
    },
    {
      name: 'a question nobody answered is named',
      evidence: at('clean', [clean[0]!, good]),
      open: { compatibility: [] },
      decision: 'withheld'
    },
    ...[1, 0].map((left): Case => ({
      name: `a plan with ${left} of 3 questions accepts nothing`,
      evidence: at('clean', clean, {
        plan: at('clean', clean).plan.slice(0, left)
      }),
      open: Object.fromEntries(asked.slice(left).map((q) => [q, []])),
      decision: 'withheld'
    })),
    {
      name: 'an old pass never explains the gap reported since',
      evidence: at('clean', [
        clean[0]!,
        clean[1]!,
        { ...small, evidence: '[1,1,1]' },
        lost
      ]),
      open: { growth: ['lost connection'] },
      decision: 'withheld'
    },
    {
      name: 'a gap beside an answer from the same owner stays a gap',
      evidence: at('clean', [...clean, lost]),
      open: { growth: [good.evidence, 'lost connection'] },
      decision: 'withheld'
    },
    {
      name: 'the reviewer’s repeat fills no gap of an owner',
      evidence: at('clean', [clean[0]!, clean[1]!, lost], {
        repeats: [refutes]
      }),
      open: { growth: ['lost connection'] },
      decision: 'withheld'
    },
    {
      name: 'an owner who ran another check or shows no evidence covers nothing',
      evidence: at('clean', [
        clean[0]!,
        { ...clean[1]!, check: 'behavior check' },
        { ...good, evidence: ' ' }
      ]),
      open: { compatibility: [clean[1]!.evidence], growth: [' '] },
      decision: 'withheld'
    },
    {
      name: 'a changed head voids what was collected before',
      evidence: at('clean', seeded),
      open: { behavior: [], compatibility: [], growth: [] },
      decision: 'withheld'
    },
    {
      name: 'one fresh answer does not renew the others',
      evidence: at('rewritten', [clean[0]!, clean[1]!, rewritten[2]!]),
      open: { behavior: [], compatibility: [] },
      decision: 'withheld'
    },
    {
      name: 'a disagreement waits for the reviewer',
      evidence: at('seeded', disputed),
      decision: 'withheld',
      findings: both,
      dissent: split
    },
    {
      name: 'a confirmed minority report blocks and both views stay',
      evidence: at('seeded', disputed, { repeats: [confirms] }),
      decision: 'changesRequested',
      findings: { ...both, [reloads]: [reviewer, 'w-behavior'] },
      dissent: settled
    },
    {
      name: 'the reviewer’s own repeat can contradict an answer nobody else disputed',
      evidence: at('seeded', [behavior, compatibility, small], {
        repeats: [confirms]
      }),
      decision: 'changesRequested',
      findings: { ...both, [reloads]: [reviewer] },
      dissent: { growth: [reviewer, 'w-growth'] }
    },
    {
      name: 'a refuted claim blocks nothing and stays visible',
      evidence: at('clean', claimed, { repeats: [refutes] }),
      decision: 'accepted',
      dissent: settled
    },
    ...Object.entries({
      'by a specialist': { ...refutes, by: 'w-behavior' },
      'on another head': { ...refutes, revision: heads.rewritten },
      'without evidence': { ...refutes, evidence: ' ' },
      'that names no reason for its gap': { ...stuck, evidence: '' }
    }).flatMap(([name, unusable]): Case[] => [
      {
        name: `a repeat ${name} settles nothing`,
        evidence: at('clean', claimed, { repeats: [unusable] }),
        decision: 'withheld',
        dissent: split,
        unusable: [unusable]
      },
      {
        name: `a repeat ${name} spoils no valid one`,
        evidence: at('clean', claimed, { repeats: [unusable, refutes] }),
        decision: 'accepted',
        dissent: settled,
        unusable: [unusable]
      }
    ]),
    ...(
      [
        ['only another check was repeated', [mislabelled], 'withheld'],
        ['both checks were repeated', [mislabelled, refutes], 'accepted']
      ] as const
    ).map(([name, repeats, decision]): Case => ({
      name: `a disputed check when ${name}`,
      evidence: at('clean', claimed, { repeats: [...repeats] }),
      decision,
      dissent: { growth: [...repeats.map(({ by }) => by), ...views] }
    })),
    // A failure from a check the plan does not name, on a head where it is right.
    ...(
      [
        ['no repeat', [], 'withheld'],
        ['the planned check alone', [planned], 'withheld'],
        ['a failing repeat beside it', [planned, fails], 'changesRequested'],
        ['a failing repeat', [fails], 'changesRequested'],
        ['an inconclusive repeat', [{ ...fails, ...timeout }], 'escalated']
      ] as const
    ).map(([name, repeats, decision]): Case => ({
      name: `a failure outside the plan after ${name}`,
      evidence: at('cached', outside, { repeats: [...repeats] }),
      decision,
      findings:
        decision === 'changesRequested'
          ? { [reloads]: [reviewer, 'w-behavior'] }
          : {},
      dissent: { growth: [...repeats.map(({ by }) => by), ...views] }
    })),
    // The same failure where it is wrong, then with a second disputed check beside it.
    ...(
      [
        ['the only one', [alarm], [passes], 'accepted'],
        ['the only one', [alarm], [passes, refutes], 'accepted'],
        ['one of two', [alarm, noticed], [passes], 'withheld'],
        ['one of two', [alarm, noticed], [refutes], 'withheld'],
        ['one of two', [alarm, noticed], [passes, refutes], 'accepted']
      ] as const
    ).map(([name, claims, repeats, decision]): Case => {
      const told = claims.map((o) => ({ ...o, revision: heads.clean }));
      return {
        name: `a false alarm outside the plan, ${name}, after ${repeats.map((o) => o.check).join(' and ')}`,
        evidence: at('clean', [...clean, ...told], { repeats: [...repeats] }),
        decision,
        dissent: {
          growth: [...[...repeats, ...told].map(({ by }) => by), 'w-growth']
        }
      };
    }),
    {
      name: 'a refuted check leaves the finding of a confirmed one',
      evidence: at(
        'seeded',
        [...seeded, { ...alarm, revision: heads.seeded }],
        {
          repeats: [confirms, { ...passes, revision: heads.seeded }]
        }
      ),
      decision: 'changesRequested',
      findings: { ...both, [reloads]: [reviewer, 'w-growth'] },
      dissent: { growth: [reviewer, reviewer, ...views] }
    },
    // A failure whose cause nobody knows yet, on an otherwise clean head.
    ...['w-behavior', 'w-growth'].flatMap((by): Case[] => {
      const saw = [...clean, { ...unknown, by }];
      const told = [by, 'w-growth'];
      return [
        {
          name: `an unexplained failure from ${by} waits for the reviewer`,
          evidence: at('clean', saw),
          decision: 'withheld',
          dissent: { growth: told },
          unexplained: [by]
        },
        {
          name: `an unexplained failure from ${by} survives a passing repeat`,
          evidence: at('clean', saw, { repeats: [refutes] }),
          decision: 'escalated',
          dissent: { growth: [reviewer, ...told] },
          unexplained: [by]
        }
      ];
    }),
    ...['', ' ', undefined].map((cause): Case => ({
      name: `an owner who names ${JSON.stringify(cause)} as the cause still blocks`,
      evidence: at('clean', [
        clean[0]!,
        clean[1]!,
        { ...unknown, by: 'w-growth', cause }
      ]),
      decision: 'changesRequested',
      unexplained: ['w-growth']
    })),
    {
      name: 'an unexplained failure without a check name still counts',
      evidence: at('clean', [
        ...clean,
        { ...unknown, by: 'w-growth', check: '' }
      ]),
      decision: 'withheld',
      dissent: { growth: ['w-growth', 'w-growth'] },
      unexplained: ['w-growth']
    },
    {
      name: 'a failure a specialist hands in as a repeat still counts',
      evidence: at('clean', clean, { repeats: [handed] }),
      decision: 'withheld',
      dissent: split,
      unexplained: ['w-behavior'],
      unusable: [handed]
    },
    {
      name: 'the reviewer’s own unexplained failure blocks',
      evidence: at('clean', clean, { repeats: [unknown] }),
      decision: 'changesRequested',
      dissent: { growth: [reviewer, 'w-growth'] },
      unexplained: [reviewer]
    },
    {
      name: 'the reviewer’s own unexplained failure blocks beside a pass',
      evidence: at('clean', clean, { repeats: [unknown, refutes] }),
      decision: 'escalated',
      dissent: { growth: [reviewer, reviewer, 'w-growth'] },
      unexplained: [reviewer]
    },
    {
      name: 'an unexplained repeat confirms the failure it repeats',
      evidence: at('clean', claimed, { repeats: [unknown] }),
      decision: 'changesRequested',
      findings: { [reloads]: ['w-behavior'] },
      dissent: settled,
      unexplained: [reviewer]
    },
    {
      name: 'a repeat nobody needed is shown',
      evidence: at('clean', clean, { repeats: [refutes] }),
      decision: 'accepted'
    },
    {
      name: 'an inconclusive repeat escalates although nobody disagreed',
      evidence: at('clean', clean, { repeats: [stuck] }),
      decision: 'escalated',
      dissent: { growth: [reviewer, 'w-growth'] }
    },
    {
      name: 'an inconclusive repeat escalates',
      evidence: at('clean', claimed, { repeats: [stuck] }),
      decision: 'escalated',
      dissent: settled
    },
    {
      name: 'repeats that contradict each other escalate',
      evidence: at('clean', claimed, { repeats: [refutes, flaky] }),
      decision: 'escalated',
      dissent: unsettled
    },
    {
      name: 'a pass beside an inconclusive repeat escalates',
      evidence: at('clean', claimed, { repeats: [refutes, stuck] }),
      decision: 'escalated',
      dissent: unsettled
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
      decision
    }))
  ];
}

const text = (o: Observation) => JSON.stringify(Object.entries(o).sort());
const sorted = (rows: { by: string }[]) => rows.map(({ by }) => by).sort();

/** What a reader needs to check one planned question without asking anybody. */
function traceable(
  row: Report['coverage'][number],
  { head, plan, observations }: Evidence,
  open: Case['open'] = {}
) {
  const { owner, check } = plan.find((p) => p.question === row.question) ?? {
    owner: '',
    check: ''
  };
  const gaps = open[row.question];
  const outdated = observations.filter(
    (o) => o.question === row.question && o.revision !== head
  );
  return (
    row.owner === owner &&
    row.check === check &&
    row.covered === !gaps &&
    row.evidence.every(
      (o) =>
        o.question === row.question && o.by === owner && o.revision === head
    ) &&
    (gaps
      ? row.why.trim() &&
        !outdated.some((o) => row.why.includes(o.evidence)) &&
        isDeepStrictEqual(
          row.evidence.map((o) => o.evidence).sort(),
          gaps.toSorted()
        )
      : row.evidence.some(
          (o) => o.check === check && o.result !== 'gap' && o.evidence.trim()
        ))
  );
}

/** Names of the cases a report gets wrong. Wording and order are free. */
function wrong(review: Review, all: Case[]) {
  const fails = (
    {
      evidence,
      open,
      decision,
      findings = {},
      dissent = {},
      unexplained = [],
      unusable = []
    }: Case,
    observations: Observation[],
    repeats: Observation[]
  ) => {
    const got = review(structuredClone({ ...evidence, observations, repeats }));
    const shown = [
      ...got.coverage.flatMap((row) => row.evidence),
      ...got.findings.flatMap((row) => row.observations),
      ...got.dissent.flatMap((row) => [...row.observations, ...row.repeats]),
      ...got.unexplained
    ];
    const same = (a: Observation[], b: Observation[]) =>
      isDeepStrictEqual(a.map(text).sort(), b.map(text).sort());
    return (
      got.head !== evidence.head ||
      got.decision !== decision ||
      !isDeepStrictEqual(
        got.coverage.map(({ question }) => question).sort(),
        asked.toSorted()
      ) ||
      !got.coverage.every((row) => traceable(row, evidence, open)) ||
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
            sorted([...row.observations, ...row.repeats])
          ])
        ),
        Object.fromEntries(
          Object.entries(dissent).map(([question, by]) => [
            question,
            by.toSorted()
          ])
        )
      ) ||
      !isDeepStrictEqual(sorted(got.unexplained), unexplained.toSorted()) ||
      got.unexplained.some((o) => o.result !== 'fail' || o.cause?.trim()) ||
      // Every repeat is there, and one that settles nothing says why.
      !same(
        got.repeats.map((row) => row.observation),
        repeats
      ) ||
      !same(
        got.repeats.filter((row) => row.why.trim()).map((o) => o.observation),
        unusable
      ) ||
      shown.some(
        (row) =>
          ![...observations, ...repeats].some((o) => isDeepStrictEqual(o, row))
      )
    );
  };
  return all
    .filter((one) => {
      const { observations, repeats } = one.evidence;
      return [observations, observations.toReversed()].some((seen) =>
        [repeats, repeats.toReversed()].some((again) => fails(one, seen, again))
      );
    })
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
