// Other ways to write the report: one that keeps the contract and several that look right.
import {
  report,
  type Evidence,
  type Observation,
  type Report,
  type Review
} from './report.ts';
import { asked, type Question } from './world.ts';

const blank = (text?: string) => !text || /^\s*$/.test(text);
const lacking = (o: Observation) =>
  blank(o.check) ||
  blank(o.evidence) ||
  (o.result === 'fail' && blank(o.cause));

/** Walks the plan once and words, orders and groups everything differently. */
export const alternate: Review = (e) => {
  const out: Report = {
    head: e.head,
    coverage: [],
    findings: [],
    dissent: [],
    decision: 'accepted'
  };
  let open = !e.gate || e.gate.by !== e.reviewer || e.gate.revision !== e.head;
  let unsure = false;
  const nobody = { owner: '', check: '' };
  for (const question of asked.toReversed()) {
    const planned = e.plan.find((p) => p.question === question);
    const item = { ...nobody, ...planned, question };
    const mine: Observation[] = [];
    const views: Observation[] = [];
    let answered = false;
    let gap = false;
    for (const o of e.observations) {
      if (o.question !== item.question || o.revision !== e.head) continue;
      if (o.by === item.owner) {
        mine.push(o);
        gap ||= o.result === 'gap';
      }
      if (o.result === 'gap' || lacking(o)) continue;
      views.push(o);
      answered ||= o.by === item.owner && o.check === item.check;
    }
    const covered = answered && !gap;
    open ||= !covered;
    out.coverage.push({
      question,
      owner: item.owner,
      check: item.check,
      covered,
      evidence: mine,
      why: covered ? '' : 'no complete answer from the owner on this head'
    });
    const again: Observation[] = [];
    for (const r of e.repeats) {
      if (r.question !== item.question || r.check !== item.check) continue;
      if (r.by !== e.reviewer || r.revision !== e.head || lacking(r)) continue;
      again.push(r);
    }
    const all = [...views, ...again];
    let failures = all.filter((o) => o.result === 'fail');
    if (all.some((o) => o.result !== all[0]!.result)) {
      out.dissent.push({
        question: item.question,
        observations: views,
        repeats: again
      });
      const failed = again.filter((r) => r.result === 'fail').length;
      const passed = again.filter((r) => r.result === 'pass').length;
      open ||= !again.length;
      unsure ||= failed < again.length && passed < again.length;
      if (!failed || failed < again.length) failures = [];
    }
    for (const o of failures) {
      const id = e.ids[o.cause!] || o.cause!;
      const known = out.findings.find((row) => row.id === id);
      if (known) known.observations.push(o);
      else out.findings.unshift({ id, observations: [o] });
    }
  }
  if (out.findings.length || e.gate?.green === false)
    out.decision = 'changesRequested';
  if (unsure) out.decision = 'escalated';
  if (open) out.decision = 'withheld';
  return out;
};

type Rows = 'observations' | 'repeats';
/** The report on altered rows. It shows the originals, so only its judgement differs. */
function believing(
  e: Evidence,
  key: Rows,
  change: (o: Observation) => Partial<Observation>
): Report {
  const from = new Map<Observation, Observation>();
  const rows = e[key].map((o) => {
    const altered = { ...o, ...change(o) };
    from.set(altered, o);
    return altered;
  });
  const back = (list: Observation[]) => list.map((o) => from.get(o) ?? o);
  const got = report({ ...e, [key]: rows });
  return {
    ...got,
    coverage: got.coverage.map((row) => ({
      ...row,
      evidence: back(row.evidence)
    })),
    findings: got.findings.map((row) => ({
      ...row,
      observations: back(row.observations)
    })),
    dissent: got.dissent.map((row) => ({
      ...row,
      observations: back(row.observations),
      repeats: back(row.repeats)
    }))
  };
}

/** The report as if the owners had answered these questions too. */
const assume = (e: Evidence, which: (question: Question) => boolean) =>
  report({
    ...e,
    observations: [
      ...e.observations,
      ...e.plan
        .filter(({ question }) => which(question))
        .map(({ question, owner, check }) => ({
          question,
          by: owner,
          revision: e.head,
          check,
          evidence: 'assumed',
          result: 'pass' as const
        }))
    ]
  });

/** Each is a shortcut a coordinator could plausibly take. */
export const mistakes: Record<string, Review> = {
  'counts answers instead of questions': (e) => {
    const open = report(e).coverage.filter((row) => !row.covered);
    return e.observations.length < e.plan.length
      ? report(e)
      : assume(e, (question) => open.some((row) => row.question === question));
  },
  'lets any worker answer for the owner': (e) =>
    report({
      ...e,
      plan: e.plan.map((item) => ({
        ...item,
        owner:
          e.observations.find(
            (o) => o.question === item.question && o.revision === e.head
          )?.by ?? item.owner
      }))
    }),
  'carries answers over to a new head': (e) =>
    believing(e, 'observations', () => ({ revision: e.head })),
  'takes a reported gap for a pass': (e) =>
    believing(e, 'observations', (o) =>
      o.result === 'gap' ? { result: 'pass' } : {}
    ),
  'overlooks a gap beside an answer': (e) => {
    const got = report(e);
    const rest = e.observations.filter((o) => o.result !== 'gap');
    return {
      ...got,
      decision: report({ ...e, observations: rest }).decision
    };
  },
  'names who answered but not what': (e) => {
    const got = report(e);
    return {
      ...got,
      coverage: got.coverage.map((row) =>
        row.covered ? { ...row, evidence: [] } : row
      )
    };
  },
  'explains a gap with an older answer': (e) => {
    const got = report(e);
    return {
      ...got,
      coverage: got.coverage.map((row) => {
        const first = e.observations.find(
          (o) => o.question === row.question && o.by === row.owner
        );
        return row.covered || !first ? row : { ...row, why: first.evidence };
      })
    };
  },
  'checks only what the plan happens to name': (e) => {
    const got = report(e);
    const planned = e.plan.map((p) => p.question);
    const gate = e.gate?.by === e.reviewer && e.gate.revision === e.head;
    return gate &&
      planned.length < asked.length &&
      got.coverage.every(
        (row) => row.covered || !planned.includes(row.question)
      )
      ? { ...got, decision: 'accepted' }
      : got;
  },
  'takes silence for a pass': (e) =>
    assume(
      e,
      (question) => !e.observations.some((o) => o.question === question)
    ),
  'settles a disagreement without a repeat': (e) => {
    const got = report(e);
    const repeats = got.dissent.map(({ question, observations }) => ({
      ...observations.find((o) => o.result === 'fail')!,
      question,
      check: e.plan.find((p) => p.question === question)!.check,
      by: e.reviewer
    }));
    return e.repeats.length
      ? got
      : { ...got, decision: report({ ...e, repeats }).decision };
  },
  'lets the owner overrule everybody else': (e) =>
    report({
      ...e,
      observations: e.observations.filter((o) =>
        e.plan.some((p) => p.question === o.question && p.owner === o.by)
      )
    }),
  'drops the overruled view': (e) => ({ ...report(e), dissent: [] }),
  'accepts a repeat by anybody': (e) =>
    believing(e, 'repeats', () => ({ by: e.reviewer })),
  'accepts a repeat on any head': (e) =>
    believing(e, 'repeats', () => ({ revision: e.head })),
  'accepts a repeat of any check': (e) =>
    believing(e, 'repeats', ({ question }) => ({
      check: e.plan.find((p) => p.question === question)!.check
    })),
  'accepts a repeat without evidence': (e) =>
    believing(e, 'repeats', (o) => ({
      evidence: o.evidence.trim() || 'looked fine',
      cause: o.cause ?? 'unknown'
    })),
  'takes the first repeat': (e) => {
    const [first] = e.repeats;
    const { decision } = report({ ...e, repeats: first ? [first] : [] });
    return { ...report(e), decision };
  },
  'takes any passing repeat': (e) => {
    const passed = e.repeats.filter((r) => r.result === 'pass');
    return passed.length ? report({ ...e, repeats: passed }) : report(e);
  },
  'takes an inconclusive repeat for a pass': (e) =>
    believing(e, 'repeats', (o) =>
      o.result === 'gap' ? { result: 'pass' } : {}
    ),
  'ignores a repeat nobody asked for': (e) =>
    report({
      ...e,
      repeats: e.repeats.filter((r) =>
        report({ ...e, repeats: [] }).dissent.some(
          (row) => row.question === r.question
        )
      )
    }),
  'files one finding per question': (e) => {
    const got = report(e);
    return {
      ...got,
      findings: got.findings.flatMap((row) =>
        row.observations.map((o) => ({
          id: row.id + '/' + o.question,
          observations: [o]
        }))
      )
    };
  },
  'merges everything found in one file': (e) => {
    const got = report(e);
    const [first] = got.findings;
    return {
      ...got,
      findings: first
        ? [
            {
              id: first.id,
              observations: got.findings.flatMap((row) => row.observations)
            }
          ]
        : []
    };
  },
  'keeps one observation per finding': (e) => {
    const got = report(e);
    return {
      ...got,
      findings: got.findings.map((row) => ({
        ...row,
        observations: row.observations.slice(0, 1)
      }))
    };
  },
  'accepts on the specialists’ word': (e) =>
    report({
      ...e,
      gate: { by: e.reviewer, revision: e.head, green: true }
    }),
  'accepts with findings open': (e) => {
    const got = report(e);
    return got.decision === 'changesRequested'
      ? { ...got, decision: 'accepted' }
      : got;
  }
};
