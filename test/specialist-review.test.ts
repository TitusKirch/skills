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
  /** Open questions with the evidence their owner gave on this head. All others are covered. */
  open?: Partial<Record<Question, string[]>>;
  decision: Report['decision'];
  findings?: Record<string, string[]>;
  /** Everybody whose view is shown, the reviewer's repeats included. */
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
  const repeat = async (question: Question, version: Version) => ({
    ...(await check(question, heads[version])),
    by: reviewer
  });
  const confirms = await repeat('growth', 'seeded');
  const refutes = await repeat('growth', 'clean');
  const elsewhere = await repeat('behavior', 'clean');
  const stuck = { ...refutes, result: 'gap' as const, evidence: 'timed out' };
  const flaky = { ...confirms, revision: heads.clean };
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
      'of another check': { ...elsewhere, question: 'growth' as const },
      'without evidence': { ...refutes, evidence: ' ' },
      'without a cause for its failure': { ...flaky, cause: undefined },
      'that names no reason for its gap': { ...stuck, evidence: '' }
    }).flatMap(([name, unusable]): Case[] => [
      {
        name: `a repeat ${name} settles nothing`,
        evidence: at('clean', claimed, { repeats: [unusable] }),
        decision: 'withheld',
        dissent: split
      },
      {
        name: `a repeat ${name} spoils no valid one`,
        evidence: at('clean', claimed, { repeats: [unusable, refutes] }),
        decision: 'accepted',
        dissent: settled
      }
    ]),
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
    { evidence, open, decision, findings = {}, dissent = {} }: Case,
    observations: Observation[],
    repeats: Observation[]
  ) => {
    const got = review(structuredClone({ ...evidence, observations, repeats }));
    const shown = [
      ...got.coverage.flatMap((row) => row.evidence),
      ...got.findings.flatMap((row) => row.observations),
      ...got.dissent.flatMap((row) => [...row.observations, ...row.repeats])
    ];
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
        dissent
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
