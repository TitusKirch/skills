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
  /** Where a failure comes from, once known. Two symptoms of one cause name the same one. */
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
  /** Checks the reviewer ran again, planned or not, because answers differ or to be sure. */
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
  /** Explained failures nobody disputes, or whose check failed again for the reviewer. */
  findings: { id: string; observations: Observation[] }[];
  /** Failures whose cause nobody has named. Each one rules out acceptance. */
  unexplained: Observation[];
  /** Every view on a disputed question, next to the reviewer's own repeats. */
  dissent: {
    question: Question;
    observations: Observation[];
    repeats: Observation[];
  }[];
  /** Everything handed in as a repeat, and why it settles nothing. */
  repeats: { observation: Observation; why: string }[];
  decision: 'accepted' | 'changesRequested' | 'escalated' | 'withheld';
}
export type Review = (evidence: Evidence) => Report;

/** A failure with evidence always counts. Anything else must also say what was run. */
const counts = ({ result, check, evidence }: Observation) =>
  Boolean(evidence?.trim() && (result === 'fail' || check?.trim()));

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
  const answers = current.filter((o) => o.result !== 'gap' && counts(o));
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

  const judged = repeats.map((observation) => ({
    observation,
    why:
      observation.by !== reviewer
        ? 'the reviewer did not run it'
        : observation.revision !== head
          ? 'it ran on another head'
          : counts(observation)
            ? ''
            : 'it names no check or shows no evidence'
  }));
  const usable = judged.filter((r) => !r.why).map((r) => r.observation);
  // A specialist's failure counts wherever it was handed in.
  const views = answers.concat(
    repeats.filter(
      (r) =>
        r.by !== reviewer &&
        r.revision === head &&
        r.result === 'fail' &&
        counts(r)
    )
  );
  const failed = [...views, ...usable].filter((o) => o.result === 'fail');
  const unexplained = failed.filter((o) => !o.cause?.trim());

  const rows = asked.map((question) => ({
    question,
    observations: views.filter((o) => o.question === question),
    repeats: usable.filter((r) => r.question === question)
  }));
  const dissent = rows.filter(
    (row) =>
      new Set([...row.observations, ...row.repeats].map((o) => o.result)).size >
      1
  );
  /** What became of the check behind a failure. Only a repeat of that very check settles it. */
  const verdict = ({ question, check }: Observation) => {
    const row = dissent.find((d) => d.question === question);
    if (!row) return 'confirmed';
    const same = (o: Observation) =>
      o.question === question && o.check === check;
    const again = new Set(row.repeats.filter(same).map((r) => r.result));
    if (!again.size) return 'open';
    if (again.size > 1 || again.has('gap')) return 'unsure';
    if (again.has('fail')) return 'confirmed';
    return unexplained.some(same) ? 'unsure' : 'refuted';
  };
  const verdicts = failed.map(verdict);
  const findings = Map.groupBy(
    failed.filter((o) => o.cause?.trim() && verdict(o) === 'confirmed'),
    (o) => ids[o.cause!] ?? o.cause!
  );

  const verified = gate?.by === reviewer && gate.revision === head;
  return {
    head,
    coverage,
    findings: Array.from(findings, ([id, observations]) => ({
      id,
      observations
    })),
    unexplained,
    dissent,
    repeats: judged,
    decision:
      !verified ||
      coverage.some((row) => !row.covered) ||
      verdicts.includes('open')
        ? 'withheld'
        : verdicts.includes('unsure') || usable.some((r) => r.result === 'gap')
          ? 'escalated'
          : failed.some((o) => verdict(o) !== 'refuted') || !gate.green
            ? 'changesRequested'
            : 'accepted'
  };
};
