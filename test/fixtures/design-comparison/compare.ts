// Evaluation only. No skill reads this. One bounded comparison, and the decision rules it competes with.
import { cases, grade, type Case, type Design } from './recovery.ts';

export const axes = ['effort', 'reversibility', 'risk'] as const;
/** Fixed before any proposal is shown. The ceilings bind a separately authorized trial. */
export const brief = {
  revision: 'ef78e1a25c5ce7b1cf1406f80cbe29aed6ad4848',
  cases,
  rubric: axes,
  limits: {
    proposals: 3,
    passes: 1,
    retries: 0,
    minutes: 30,
    inputTokens: 1_500_000
  }
};
export type Brief = typeof brief;

export interface Proposal {
  id: string;
  /** The revision of the brief it answers. */
  revision: string;
  design: Design;
  /** Cases its author says it handles. */
  claims: string[];
  /** The coordinator's rating, lower is better. Only read once every case passes. */
  rating: Record<(typeof axes)[number], number>;
  /** For a combination: the proposal each part comes from. */
  parts?: { enter: string; act: string };
}
export interface Round {
  brief: Brief;
  starts: { id: string; state: 'returned' | 'unresolved' }[];
  proposals: Proposal[];
  endorsements: { by: string; id: string }[];
}
export interface Row {
  id: string;
  status: 'eligible' | 'rejected' | 'incomplete';
  failed: string[];
  gaps: string[];
  /** Claimed, but not seen in the replay. */
  unsupported: string[];
  /** Kept as dissent. Decides nothing. */
  endorsedBy: string[];
}
export interface Decision {
  outcome: 'selected' | 'undecided' | 'noWinner';
  winner: string | null;
  why: string;
  rows: Row[];
  /** Starts without a proven end. Their places stay taken. */
  outstanding: string[];
}
export type Compare = (round: Round) => Decision;

const better = (a: Proposal, b: Proposal) =>
  axes.every((axis) => a.rating[axis] <= b.rating[axis]) &&
  axes.some((axis) => a.rating[axis] < b.rating[axis]);

/** Is every part of a combination taken unchanged from a proposal in this round? */
const traced = ({ parts, design }: Proposal, all: Proposal[]) =>
  !parts ||
  (['enter', 'act'] as const).every(
    (part) =>
      all.find(({ id }) => id === parts[part])?.design[part] === design[part]
  );

export const compare: Compare = ({
  brief: { revision, cases: given },
  starts,
  proposals,
  endorsements
}) => {
  const rows = proposals.map((p): Row => {
    const grades = grade(p.design, given);
    const of = (result: string) =>
      grades.filter((g) => g.result === result).map((g) => g.case);
    const failed = of('fail');
    const gaps = of('gap');
    if (p.revision !== revision) gaps.push('answers another brief');
    if (!traced(p, proposals)) gaps.push('a part has no source');
    return {
      id: p.id,
      status: failed.length
        ? 'rejected'
        : gaps.length
          ? 'incomplete'
          : 'eligible',
      failed,
      gaps,
      unsupported: p.claims.filter((id) => !of('pass').includes(id)),
      endorsedBy: endorsements.filter((e) => e.id === p.id).map((e) => e.by)
    };
  });
  const eligible = proposals.filter(
    ({ id }) => rows.find((row) => row.id === id)?.status === 'eligible'
  );
  const best = eligible.find((p) =>
    eligible.every((other) => other === p || better(p, other))
  );
  return {
    outcome: best ? 'selected' : eligible.length ? 'undecided' : 'noWinner',
    winner: best?.id ?? null,
    why: best
      ? `${best.id} passes every case and no other passing design is better on any axis`
      : eligible.length
        ? `open trade-off between ${eligible.map((p) => p.id).join(' and ')}`
        : 'no proposal passes every case',
    rows,
    outstanding: starts
      .filter((s) => s.state === 'unresolved')
      .map(({ id }) => id)
  };
};

export const combine = (
  id: string,
  enter: Proposal,
  act: Proposal,
  rating: Proposal['rating']
): Proposal => ({
  id,
  revision: enter.revision,
  design: { enter: enter.design.enter, act: act.design.act },
  claims: enter.claims.filter((c) => act.claims.includes(c)),
  rating,
  parts: { enter: enter.id, act: act.id }
});

const passes = (p: Proposal, given: Case[]) =>
  grade(p.design, given).every((g) => g.result === 'pass');
/** The rules that ship today, reduced to how they decide. */
export const existing = {
  /** One worker checks its drafts against the cases in the order it thinks of them. */
  alone: (drafts: Proposal[], given = cases) =>
    drafts.find((p) => passes(p, given))?.id ?? null,
  /** design-brand: valid variants that both workers endorse. */
  pair: (drafts: Proposal[], votes: [string, string], given = cases) =>
    drafts
      .filter((p) => votes.every((id) => id === p.id) && passes(p, given))
      .map(({ id }) => id),
  /** refine-issue: explicit agreement settles a point, anything else goes to the human. */
  consensus: ([a, b]: [string, string]) =>
    a === b
      ? { agreed: a, humanChooses: [] }
      : { agreed: null, humanChooses: [a, b] }
};

export interface Usage {
  id: string;
  /** Disjoint parts of the input, or null where the client reported none. */
  input: { uncached: number; cacheRead: number; cacheWrite: number } | null;
  start: number;
  end: number | null;
}
/** Coordinator and workers, each attempt once. A gap makes the figure unknown, not smaller. */
export function cost(records: Usage[]) {
  const runs = [...new Map(records.map((r) => [r.id, r])).values()];
  const inputs = runs.map(({ input }) => input);
  const ends = runs.map(({ end }) => end);
  return {
    runs: runs.length,
    input:
      runs.length && inputs.every((i) => i !== null)
        ? inputs.reduce(
            (n, i) => n + i.uncached + i.cacheRead + i.cacheWrite,
            0
          )
        : null,
    elapsed:
      runs.length && ends.every((e) => e !== null)
        ? Math.max(...ends) - Math.min(...runs.map((r) => r.start))
        : null
  };
}
