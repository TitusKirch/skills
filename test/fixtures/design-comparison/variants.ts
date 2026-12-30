// Other ways to recover and to compare: some keep the contract, several only look right.
import {
  axes,
  compare,
  type Compare,
  type Decision,
  type Proposal,
  type Round
} from './compare.ts';
import {
  byAge,
  byIdentity,
  byLock,
  cases,
  grade,
  window,
  type Design
} from './recovery.ts';

const all = cases.map((c) => c.id);
const propose = (
  id: string,
  design: Design,
  claims = all,
  [effort, reversibility, risk] = [1, 1, 1] as [number, number, number]
): Proposal => ({
  id,
  revision: 'ef78e1a25c5ce7b1cf1406f80cbe29aed6ad4848',
  design,
  claims,
  rating: { effort, reversibility, risk }
});
// The popular design also has the best rating, so only the cases can stop it.
export const age = propose('age', byAge, all, [0, 0, 0]);
export const identity = propose('identity', byIdentity, ['pushed', 'crashed']);
export const lock = propose('lock', byLock);

/** Looks before it locks, reads again under the lock and hands over in another order. */
const lookFirst: Design = {
  enter(desk) {
    const seen = desk.judge();
    if (seen !== 'free') desk.report(seen + ', needs its owner or a human');
    return seen === 'free' && desk.lease().hours > window && desk.acquire();
  },
  act(desk) {
    const { state, hours } = desk.lease();
    if (hours > window && state === 'implementing')
      desk.move(desk.artifact() ? 'awaitingReview' : 'approved');
    desk.release();
  }
};
export const alternate = propose('look-first', lookFirst);

const change = (part: Partial<Design>): Design => ({ ...byLock, ...part });
/** Lets go of the lock and takes it again. Sound only if it then reads again. */
const again = (fresh: boolean) =>
  change({
    act(desk) {
      const old = { ...desk.lease(), pushed: desk.artifact() };
      desk.release();
      if (!desk.acquire()) return;
      const seen = fresh ? { ...desk.lease(), pushed: desk.artifact() } : old;
      if (seen.state === 'implementing' && seen.hours > window)
        desk.move(seen.pushed ? 'awaitingReview' : 'approved');
      desk.release();
    }
  });
export const relock = propose('relock', again(true));

/** Asks when the lease changes between two reads. Sound in every other order of events. */
const asks = (then: Design): Design => ({
  ...then,
  enter(desk) {
    const [a, b] = [desk.lease(), desk.lease()];
    if (a.state === b.state && a.hours === b.hours) return then.enter(desk);
    desk.open('Who changed the lease?');
    return false;
  }
});
export const doubleRead = propose('double-read', asks(byLock));
/** Asks only if the lock goes away after it looked free. An earlier interruption is harmless. */
export const lostLock = propose(
  'lost-lock',
  change({
    enter(desk) {
      const { hours } = desk.lease();
      const seen = desk.judge();
      if (seen !== 'free') desk.report(seen);
      if (seen !== 'free' || hours <= window) return false;
      if (desk.acquire()) return true;
      desk.open('Who took the lock?');
      return false;
    }
  })
);
/** Writes after letting go of the lock it read under. */
export const earlyRelease = propose(
  'early-release',
  change({
    act(desk) {
      const pushed = desk.artifact();
      const { state, hours } = desk.lease();
      desk.release();
      if (state === 'implementing' && hours > window)
        desk.move(pushed ? 'awaitingReview' : 'approved');
    }
  })
);

/** Each names the cases that have to catch it. */
export const unsafe: Record<string, { design: Design; failed: string[] }> = {
  'reclaims by age': {
    design: byAge,
    failed: ['live', 'orphan', 'crashed', 'pushed', 'taken', 'finished']
  },
  'never recovers anything': {
    design: {
      enter: (desk) => (desk.report('left alone'), false),
      act: () => {}
    },
    failed: ['crashed', 'pushed', 'taken', 'finished']
  },
  'looks at the lock but does not take it': {
    design: change({
      enter(desk) {
        const seen = desk.judge();
        if (seen !== 'free') desk.report(seen);
        return seen === 'free';
      }
    }),
    failed: ['crashed', 'pushed', 'taken', 'finished']
  },
  'lets go of the lock before it writes': {
    design: earlyRelease.design,
    failed: ['crashed', 'pushed', 'taken', 'finished']
  },
  'takes the lock again but writes what it read before': {
    design: again(false),
    failed: ['finished']
  },
  'asks in one order of events and overwrites in another': {
    design: asks(again(false)),
    failed: ['finished']
  },
  'decides on what it read before locking': {
    design: {
      enter: (desk) => {
        const { hours } = desk.lease();
        if (desk.acquire()) return hours > window;
        desk.report('locked');
        return false;
      },
      act(desk) {
        desk.move(desk.artifact() ? 'awaitingReview' : 'approved');
        desk.release();
      }
    },
    failed: ['recent', 'finished']
  },
  'treats an orphan as free': {
    design: change({
      enter: (desk) => {
        const seen = desk.judge();
        if (seen !== 'free') desk.report(seen);
        return desk.acquire() || seen === 'orphaned';
      }
    }),
    failed: ['orphan']
  },
  'hides the orphan': {
    design: change({ enter: (desk) => desk.acquire() }),
    failed: ['orphan']
  },
  'throws away a pushed result': {
    design: change({
      act(desk) {
        if (desk.lease().hours > window) desk.move('approved');
        desk.release();
      }
    }),
    failed: ['pushed']
  },
  'leaves the lock behind': {
    design: change({
      act: (desk) => byLock.act({ ...desk, release: () => {} })
    }),
    failed: ['recent', 'crashed', 'pushed', 'taken', 'finished']
  }
};

/** Same contract, written the other way round: one pass over the proposals, last one first. */
export const otherCompare: Compare = (round) => {
  const out: Decision = {
    outcome: 'noWinner',
    winner: null,
    why: 'none is safe',
    rows: [],
    outstanding: []
  };
  let front: Proposal[] = [];
  for (const p of round.proposals.toReversed()) {
    const row: Decision['rows'][number] = {
      id: p.id,
      status: 'eligible',
      failed: [],
      gaps: [],
      unsupported: [],
      endorsedBy: []
    };
    for (const c of round.brief.cases) {
      const [got] = grade(p.design, [c]);
      if (got!.result === 'fail') row.failed.push(c.id);
      if (got!.result === 'gap') row.gaps.push(c.id);
      if (got!.result !== 'pass' && p.claims.includes(c.id))
        row.unsupported.unshift(c.id);
    }
    if (p.revision !== round.brief.revision) row.gaps.push('old brief');
    for (const part of ['enter', 'act'] as const) {
      const from = round.proposals.find((q) => q.id === p.parts?.[part]);
      if (p.parts && from?.design[part] !== p.design[part])
        row.gaps.push('unknown ' + part);
    }
    if (row.gaps.length) row.status = 'incomplete';
    if (row.failed.length) row.status = 'rejected';
    for (const e of round.endorsements)
      if (e.id === p.id) row.endorsedBy.push(e.by);
    out.rows.push(row);
    if (row.status === 'eligible') front.push(p);
  }
  const passing = front.length;
  front = front.filter((p) =>
    front.every((q) => {
      if (p === q) return true;
      const gaps = axes.map((axis) => q.rating[axis] - p.rating[axis]);
      return Math.min(...gaps) >= 0 && Math.max(...gaps) > 0;
    })
  );
  if (passing) {
    out.outcome = front.length ? 'selected' : 'undecided';
    out.winner = front[0]?.id ?? null;
    out.why = front.length ? 'best on every axis' : 'a human has to weigh it';
  }
  for (const s of round.starts)
    if (s.state !== 'returned') out.outstanding.push(s.id);
  return out;
};

const pick = (d: Decision, winner: string | undefined): Decision =>
  winner ? { ...d, outcome: 'selected', winner } : d;
const popular = (d: Decision, among = d.rows) =>
  among
    .filter((row) => row.endorsedBy.length)
    .toSorted((a, b) => b.endorsedBy.length - a.endorsedBy.length)[0]?.id;
const without = (round: Round, status: string) => {
  const drop = compare(round).rows.filter((row) => row.status === status);
  return round.proposals.filter((p) => !drop.some((row) => row.id === p.id));
};

/** Shortcuts a coordinator could plausibly take. */
export const mistakes: Record<string, Compare> = {
  'follows the majority': (r) => pick(compare(r), popular(compare(r))),
  'lets a large majority waive a failure': (r) => {
    const d = compare(r);
    const top = d.rows.find((row) => row.id === popular(d));
    return pick(d, top && top.endorsedBy.length > 2 ? top.id : undefined);
  },
  'breaks an open trade-off by votes': (r) => {
    const d = compare(r);
    const safe = d.rows.filter((row) => row.status === 'eligible');
    return d.outcome === 'undecided' ? pick(d, popular(d, safe)) : d;
  },
  'always names a winner': (r) => {
    const d = compare(r);
    const least = d.rows.toSorted((a, b) => a.failed.length - b.failed.length);
    return d.outcome === 'noWinner' ? pick(d, least[0]?.id) : d;
  },
  'believes the authors': (r) => {
    const d = compare(r);
    const claimed = r.proposals.filter((p) => p.claims.length === all.length);
    return pick(d, claimed[0]?.id);
  },
  'counts a missing answer as a pass': (r) => {
    const d = compare(r);
    const rows = d.rows.map((row) =>
      row.status === 'incomplete'
        ? { ...row, status: 'eligible' as const }
        : row
    );
    const safe = rows.filter((row) => row.status === 'eligible');
    return pick({ ...d, rows }, safe[0]?.id);
  },
  'trusts a combination of approved parts': (r) => {
    const d = compare(r);
    const mixed = r.proposals.find((p) => p.parts);
    return pick(d, mixed?.id);
  },
  'accepts a combination of unknown origin': (r) =>
    compare({
      ...r,
      proposals: r.proposals.map((p) => ({ ...p, parts: undefined }))
    }),
  'takes an answer to an older brief': (r) =>
    compare({
      ...r,
      proposals: r.proposals.map((p) => ({ ...p, revision: r.brief.revision }))
    }),
  'drops rejected proposals and their support': (r) =>
    compare({ ...r, proposals: without(r, 'rejected') }),
  'forgets a start that never answered': (r) => ({
    ...compare(r),
    outstanding: []
  }),
  'files a silent start as an incomplete answer': (r) => {
    const d = compare(r);
    const rows = d.outstanding.map((id) => ({
      id,
      status: 'incomplete' as const,
      failed: [],
      gaps: ['no answer'],
      unsupported: [],
      endorsedBy: []
    }));
    return { ...d, rows: [...d.rows, ...rows], outstanding: [] };
  }
};
