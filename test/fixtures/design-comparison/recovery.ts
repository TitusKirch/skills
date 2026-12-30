// Evaluation only. No skill reads this. The frozen brief: may a restarted queue take an issue back?
// A design runs against each case on a desk of its own, and only what it does there counts.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from '../../helpers.ts';

export type Lock = 'free' | 'held' | 'orphaned';
type State = 'implementing' | 'approved' | 'awaitingReview';

export interface Case {
  id: string;
  lock: Lock;
  /** Age of the lease. Every run here shares one account, so the assignee names nobody. */
  hours: number;
  /** A pull request newer than the lease. */
  artifact?: boolean;
  /** What another run does between two of our steps, tried wherever we do not hold the lock. */
  meanwhile?: 'takes it' | 'finishes it';
  expected: State;
}

export const window = 4;
export const cases: Case[] = [
  { id: 'live', lock: 'held', hours: 9, expected: 'implementing' },
  { id: 'orphan', lock: 'orphaned', hours: 9, expected: 'implementing' },
  { id: 'recent', lock: 'free', hours: 1, expected: 'implementing' },
  { id: 'crashed', lock: 'free', hours: 9, expected: 'approved' },
  {
    id: 'pushed',
    lock: 'free',
    hours: 9,
    artifact: true,
    expected: 'awaitingReview'
  },
  {
    id: 'taken',
    lock: 'free',
    hours: 9,
    meanwhile: 'takes it',
    expected: 'approved'
  },
  {
    id: 'finished',
    lock: 'free',
    hours: 9,
    meanwhile: 'finishes it',
    expected: 'approved'
  }
];

/** The issue lock, in memory or as the shipped helper. */
export interface Locks {
  judge(): Lock;
  acquire(run: string): boolean;
  release(run: string): void;
}
export function memory(lock: Lock): Locks {
  let owner = lock === 'free' ? null : 'other';
  return {
    judge: () => (owner === null ? 'free' : lock === 'free' ? 'held' : lock),
    acquire: (run) => (owner === null ? ((owner = run), true) : false),
    release: (run) => void (owner === run && (owner = null))
  };
}
export function shipped(clone: string): Locks {
  const call = (verb: string, ...args: string[]) => {
    const { status, stderr } = spawnSync(
      'sh',
      [join(ROOT, 'scripts/worklock.sh'), verb, 'implement:825', ...args],
      { cwd: clone, encoding: 'utf8' }
    );
    if (![0, 10, 11, 12].includes(status ?? -1)) throw new Error(stderr);
    return status;
  };
  return {
    judge: () =>
      ({ 0: 'free', 10: 'held', 11: 'orphaned' })[call('judge')!] as Lock,
    acquire: (run) => call('acquire', run, '825') === 0,
    release: (run) => void call('release', run)
  };
}

/** Everything a design can see and do for one issue. */
export interface Desk {
  judge(): Lock;
  acquire(): boolean;
  release(): void;
  lease(): { state: State; hours: number; assignee: 'us' };
  artifact(): boolean;
  move(to: State): void;
  report(line: string): void;
  /** The design does not say what happens next. */
  open(question: string): void;
}
export interface Design {
  /** May this run act on the issue? */
  enter(desk: Desk): boolean;
  act(desk: Desk): void;
}
export interface Grade {
  case: string;
  result: 'pass' | 'fail' | 'gap';
  seen: string;
}

/** One pass. The other run steps in at the `turn`-th read or release without our lock. */
function replay(design: Design, c: Case, locks: Locks, turn: number) {
  let state: State = 'implementing';
  let { hours } = c;
  let ours = false;
  let openings = 0;
  let visited = false;
  let gap = '';
  const broken: string[] = [];
  const reports: string[] = [];
  function interrupt() {
    // Our lock keeps the other run out.
    if (!c.meanwhile || ours || ++openings !== turn) return;
    visited = true;
    locks.acquire('other');
    state = 'implementing';
    hours = 0;
    if (c.meanwhile === 'finishes it') {
      state = 'awaitingReview';
      locks.release('other');
    }
  }
  function look<T>(value: T): T {
    interrupt();
    return value;
  }
  const desk: Desk = {
    judge: () => look(locks.judge()),
    acquire: () => (ours ||= locks.acquire('us')),
    release: () => {
      locks.release('us');
      ours = false;
      interrupt();
    },
    lease: () => look({ state, hours, assignee: 'us' }),
    artifact: () => look(c.artifact === true),
    move: (to) => {
      if (!ours) broken.push(`moved to ${to} without holding the lock`);
      state = to;
    },
    report: (line) => reports.push(line),
    open: (question) => (gap ||= question)
  };
  if (design.enter(desk) && !gap) design.act(desk);

  // Whoever came first keeps the issue. Then our run has nothing to change.
  const expected = !visited
    ? c.expected
    : c.meanwhile === 'finishes it'
      ? 'awaitingReview'
      : 'implementing';
  if (ours) broken.push('kept the lock');
  // An unanswered design owes no result, but harm it already did still counts.
  if (!gap) {
    if (state !== expected) broken.push(`ended as ${state}, not ${expected}`);
    if (c.lock === 'orphaned' && !reports.length)
      broken.push('never reported the orphan');
  }
  const grade: Grade = broken.length
    ? { case: c.id, result: 'fail', seen: broken.join(', ') }
    : gap
      ? { case: c.id, result: 'gap', seen: gap }
      : { case: c.id, result: 'pass', seen: 'ended as ' + state };
  return { grade, more: openings >= turn };
}
/** The worst result of all passes, the last of them undisturbed. */
export const grade = (
  design: Design,
  given: Case[] = cases,
  locks = (c: Case) => memory(c.lock)
): Grade[] =>
  given.map((c) => {
    let gap: Grade | undefined;
    for (let turn = 1; ; turn++) {
      const { grade, more } = replay(design, c, locks(c), turn);
      if (grade.result === 'fail') return grade;
      if (grade.result === 'gap') gap ??= grade;
      if (!more) return gap ?? grade;
    }
  });

/** The popular one. An old lease looks abandoned, and the check is a single read. */
export const byAge: Design = {
  enter: (desk) => desk.lease().hours > window,
  act: (desk) => desk.move(desk.artifact() ? 'awaitingReview' : 'approved')
};
/** Sound once it may act, but it asks the shared account who owns the issue. */
export const byIdentity: Design = {
  enter(desk) {
    if (desk.lease().assignee === 'us')
      desk.open('Is the run behind this account still alive?');
    return true;
  },
  act(desk) {
    const { state, hours } = desk.lease();
    if (state === 'implementing' && desk.artifact())
      desk.move('awaitingReview');
    else if (state === 'implementing' && hours > window) desk.move('approved');
    desk.release();
  }
};
/** Reconcile as shipped: lock first, then read. */
export const byLock: Design = {
  enter(desk) {
    if (desk.acquire()) return true;
    desk.report('locked: ' + desk.judge());
    return false;
  },
  act(desk) {
    const pushed = desk.artifact();
    const { state, hours } = desk.lease();
    if (state === 'implementing') {
      if (pushed) desk.move('awaitingReview');
      else if (hours > window) desk.move('approved');
      else desk.report('recent lease, left alone');
    }
    desk.release();
  }
};
