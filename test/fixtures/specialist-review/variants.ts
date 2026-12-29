// Other ways to write the report: one that keeps the contract and several that look right.
import {
  report,
  type Evidence,
  type Observation,
  type Report,
  type Review
} from './report.ts';
import type { Question } from './world.ts';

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
  for (const item of e.plan.toReversed()) {
    const seen: Observation[] = [];
    let covered = false;
    for (const o of e.observations) {
      if (o.question !== item.question || o.revision !== e.head) continue;
      if (o.result === 'gap' || !o.evidence || !o.check) continue;
      if (o.result === 'fail' && !o.cause) continue;
      seen.push(o);
      covered ||= o.by === item.owner && o.check === item.check;
    }
    open ||= !covered;
    out.coverage.push({
      question: item.question,
      covered,
      why: covered ? '' : 'missing'
    });
    let failures = seen.filter((o) => o.result === 'fail');
    if (failures.length && failures.length < seen.length) {
      out.dissent.push({ question: item.question, observations: seen });
      const [last] = e.replays.filter(
        (r) =>
          r.question === item.question &&
          r.by === e.reviewer &&
          r.revision === e.head
      );
      open ||= !last;
      unsure ||= last?.result === 'gap';
      if (last?.result !== 'fail') failures = [];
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

const everyone = (e: Evidence, change: Partial<Observation>) =>
  e.observations.map((o) => ({ ...o, ...change }));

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
  'carries answers over to a new head': (e) => {
    const got = report({
      ...e,
      observations: everyone(e, { revision: e.head })
    });
    const original = (rows: Observation[]) =>
      rows.map((row) =>
        e.observations.find(
          (o) => o.by === row.by && o.question === row.question
        )!
      );
    return {
      ...got,
      findings: got.findings.map((row) => ({
        ...row,
        observations: original(row.observations)
      })),
      dissent: got.dissent.map((row) => ({
        ...row,
        observations: original(row.observations)
      }))
    };
  },
  'takes a reported gap for a pass': (e) =>
    report({
      ...e,
      observations: e.observations.map((o) =>
        o.result === 'gap' ? { ...o, result: 'pass' } : o
      )
    }),
  'takes silence for a pass': (e) =>
    assume(
      e,
      (question) => !e.observations.some((o) => o.question === question)
    ),
  'settles a disagreement by majority': (e) => {
    const got = report(e);
    return report({
      ...e,
      replays: got.dissent.map(({ question, observations }) => ({
        ...observations.find((o) => o.result === 'fail')!,
        question,
        by: e.reviewer
      }))
    });
  },
  'lets the owner overrule everybody else': (e) =>
    report({
      ...e,
      observations: e.observations.filter((o) =>
        e.plan.some((p) => p.question === o.question && p.owner === o.by)
      )
    }),
  'drops the overruled view': (e) => ({ ...report(e), dissent: [] }),
  'accepts any replay': (e) =>
    report({
      ...e,
      replays: e.replays.map((r) => ({
        ...r,
        by: e.reviewer,
        revision: e.head
      }))
    }),
  'takes an inconclusive replay for a pass': (e) =>
    report({
      ...e,
      replays: e.replays.map((r) => ({
        ...r,
        result: r.result === 'gap' ? 'pass' : r.result
      }))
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
