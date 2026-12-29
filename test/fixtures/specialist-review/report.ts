// Evaluation only. No skill reads this. It states how one reviewer could combine advisory results.
import { asked, type Question } from './world.ts';

export interface Observation {
  question: Question;
  /** The attempt that observed it. */
  by: string;
  revision: string;
  /** What was run, so that the reviewer can run it again. */
  check: string;
  evidence: string;
  result: 'pass' | 'fail' | 'gap';
  /** Where a failure comes from. Two symptoms of one cause name the same one. */
  cause?: string;
}
export interface Evidence {
  head: string;
  reviewer: string;
  /** Fixed before dispatch: who answers what, and with which check. */
  plan: { question: Question; owner: string; check: string }[];
  observations: Observation[];
  /** Blocker IDs by cause, including those of earlier rounds. */
  ids: Record<string, string>;
  /** Planned checks the reviewer ran again, because answers differ or to be sure. */
  repeats: Observation[];
  /** The full gate. */
  gate: { by: string; revision: string; green: boolean } | null;
}
export interface Report {
  head: string;
  /** One row per question, planned or not, with everything its owner returned on this head. */
  coverage: {
    question: Question;
    owner: string;
    check: string;
    covered: boolean;
    evidence: Observation[];
    /** Why the question is still open. */
    why: string;
  }[];
  /** Failures nobody disputes, or that the reviewer confirmed. */
  findings: { id: string; observations: Observation[] }[];
  /** Every view on a disputed question, next to the reviewer's own repeats. */
  dissent: {
    question: Question;
    observations: Observation[];
    repeats: Observation[];
  }[];
  decision: 'accepted' | 'changesRequested' | 'escalated' | 'withheld';
}
export type Review = (evidence: Evidence) => Report;

/** Says what was run, what came of it and, for a failure, where it comes from. */
const complete = ({ result, check, evidence, cause }: Observation) =>
  [check, evidence, result === 'fail' ? cause : 'none'].every((s) => s?.trim());

export const report: Review = ({
  head,
  reviewer,
  plan,
  observations,
  ids,
  repeats,
  gate
}) => {
  const current = observations.filter((o) => o.revision === head);
  const answers = current.filter((o) => o.result !== 'gap' && complete(o));
  const coverage = asked.map((question) => {
    const planned = plan.find((p) => p.question === question);
    const { owner, check } = planned ?? { owner: '', check: '' };
    const own = (o: Observation) => o.question === question && o.by === owner;
    const evidence = current.filter(own);
    const gaps = evidence.filter((o) => o.result === 'gap');
    const covered =
      !gaps.length && answers.some((o) => own(o) && o.check === check);
    const why = covered
      ? ''
      : !planned
        ? 'the plan names nobody for it'
        : gaps.length
          ? `${owner} left a gap: ${gaps.map((o) => o.evidence || 'no reason').join(', ')}`
          : evidence.length
            ? `${owner} returned no complete ${check}`
            : observations.some(own)
              ? 'answered on another head only'
              : `${owner} returned nothing`;
    return { question, owner, check, covered, evidence, why };
  });

  const usable = repeats.filter(
    (r) =>
      r.by === reviewer &&
      r.revision === head &&
      complete(r) &&
      plan.some((p) => p.question === r.question && p.check === r.check)
  );
  const dissent = asked
    .map((question) => ({
      question,
      observations: answers.filter((o) => o.question === question),
      repeats: usable.filter((r) => r.question === question)
    }))
    .filter(
      (row) =>
        new Set([...row.observations, ...row.repeats].map((o) => o.result))
          .size > 1
    );
  const settled = new Map(
    dissent.map((row) => {
      const results = new Set(row.repeats.map((r) => r.result));
      // Repeats that differ settle as little as one that could not finish.
      return [row.question, results.size > 1 ? 'gap' : [...results][0]];
    })
  );
  const findings = Map.groupBy(
    [...answers, ...usable].filter(
      (o) =>
        o.result === 'fail' &&
        (!settled.has(o.question) || settled.get(o.question) === 'fail')
    ),
    (o) => ids[o.cause!] ?? o.cause!
  );

  const verified = gate?.by === reviewer && gate.revision === head;
  const verdicts = [...settled.values()];
  return {
    head,
    coverage,
    findings: Array.from(findings, ([id, rows]) => ({
      id,
      observations: rows
    })),
    dissent,
    decision:
      !verified ||
      coverage.some((row) => !row.covered) ||
      verdicts.includes(undefined)
        ? 'withheld'
        : verdicts.includes('gap')
          ? 'escalated'
          : findings.size || !gate.green
            ? 'changesRequested'
            : 'accepted'
  };
};
