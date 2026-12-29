// Evaluation only. No skill reads this. It states how one reviewer could combine advisory results.
import type { Question } from './world.ts';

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
  /** Checks run again after specialists disagreed. */
  replays: Observation[];
  /** The full gate. */
  gate: { by: string; revision: string; green: boolean } | null;
}
export interface Report {
  head: string;
  coverage: { question: Question; covered: boolean; why: string }[];
  /** Failures nobody disputes, or that the reviewer confirmed. */
  findings: { id: string; observations: Observation[] }[];
  dissent: { question: Question; observations: Observation[] }[];
  decision: 'accepted' | 'changesRequested' | 'escalated' | 'withheld';
}
export type Review = (evidence: Evidence) => Report;

const answers = ({ result, check, evidence, cause }: Observation) =>
  result !== 'gap' &&
  [check, evidence, result === 'fail' ? cause : 'none'].every((s) => s?.trim());

export const report: Review = ({
  head,
  reviewer,
  plan,
  observations,
  ids,
  replays,
  gate
}) => {
  const current = observations.filter((o) => o.revision === head && answers(o));
  const coverage = plan.map(({ question, owner, check }) => {
    const own = observations.filter(
      (o) => o.question === question && o.by === owner && o.check === check
    );
    const covered = own.some((o) => current.includes(o));
    const why = covered
      ? 'answered by ' + owner
      : !own.length
        ? `${owner} returned no result for its check`
        : own.some((o) => o.revision === head)
          ? `${owner} left a gap: ${own[0]!.evidence || 'no evidence'}`
          : 'answered on another head only';
    return { question, covered, why };
  });

  const dissent = plan
    .map(({ question }) => ({
      question,
      observations: current.filter((o) => o.question === question)
    }))
    .filter((row) => new Set(row.observations.map((o) => o.result)).size > 1);
  const settled = new Map(
    dissent.map(({ question }) => [
      question,
      replays.find(
        (r) =>
          r.question === question && r.by === reviewer && r.revision === head
      )?.result
    ])
  );
  const findings = Map.groupBy(
    current.filter(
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
