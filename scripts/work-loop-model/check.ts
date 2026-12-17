import {
  completion,
  faults,
  hasLease,
  initial,
  nextStates,
  runs
} from './model.ts';
import type { Edge, Fault, State } from './model.ts';

const maxStates = 150_000;
const key = (state: State) => JSON.stringify(state);

interface Visit {
  state: State;
  parent: Visit | null;
  action: string;
}

function view(state: State): string {
  const {
    lock,
    orphan,
    stamp,
    label,
    claim,
    laterLifecycle,
    assigned,
    oldLease,
    confirmed,
    brief,
    approvedBrief,
    failure
  } = state;
  const status = runs
    .map(
      (run) =>
        `${run}=${state[run].phase}${state[run].work ? ' (kept work)' : ''}`
    )
    .join(', ');
  const known = failure === 'tracker read-back' ? 'unknown' : label;
  return (
    `lock=${lock ?? 'free'}${orphan ? ' (orphan)' : ''}, proof=${stamp ?? 'none'}, ` +
    `tracker=${known}, claim=${claim ?? 'none'}, assigned=${assigned}, ` +
    `later lifecycle=${laterLifecycle}, old lease=${oldLease}, last confirmed=${confirmed}, ` +
    `brief=${brief}/${approvedBrief}, ${status}`
  );
}

function printTrace(visit: Visit): void {
  const trace: Visit[] = [];
  for (let cursor: Visit | null = visit; cursor; cursor = cursor.parent)
    trace.push(cursor);
  trace.reverse().forEach(({ action, state }, i) => {
    console.log(`  ${i}. ${action}\n     ${view(state)}`);
  });
}

function unauthorizedTrackerChange(before: State, edge: Edge): boolean {
  const canWrite = edge.kind === 'worker' || edge.kind === 'recovery';
  if (edge.kind === 'human' || (canWrite && edge.writer)) return false;

  const after = edge.next;
  const confirms =
    canWrite && before.claim === null && after.confirmed === before.label;
  return (
    after.claim !== before.claim ||
    after.label !== before.label ||
    after.laterLifecycle !== before.laterLifecycle ||
    after.assigned !== before.assigned ||
    after.brief !== before.brief ||
    after.approvedBrief !== before.approvedBrief ||
    (after.oldLease !== before.oldLease && edge.kind !== 'clock') ||
    (after.confirmed !== before.confirmed && !confirms)
  );
}

function mustKeepLock(before: State, edge: Edge): boolean {
  const owner = before.lock;
  switch (edge.kind) {
    case 'foreign':
    case 'loss':
      return true;
    case 'failure':
    case 'guard':
      return owner !== 'drain';
    case 'late':
      // Only a superseded owner can release its own record as it stops.
      return !(
        owner !== null &&
        owner !== 'drain' &&
        before.claim === owner &&
        before.laterLifecycle &&
        before[owner].phase !== edge.next[owner].phase
      );
    default:
      return false;
  }
}

function violation(before: State, edge: Edge): string | undefined {
  const after = edge.next;
  if (runs.filter((run) => hasLease(after, run)).length > 1) {
    return 'two workers have authority on the same issue';
  }
  if (unauthorizedTrackerChange(before, edge)) {
    return 'unauthorized change to the successor claim or tracker state';
  }
  if (
    mustKeepLock(before, edge) &&
    (after.lock !== before.lock ||
      after.orphan !== before.orphan ||
      after.stamp !== before.stamp)
  ) {
    return 'stop or loss changed the successor lock or proof';
  }
  for (const run of runs) {
    if (before[run].work && !after[run].work)
      return `unpublished work of ${run} was discarded`;
    if (
      before.lock === run &&
      after.lock !== run &&
      after[run].phase === before[run].phase
    ) {
      const ownedReap =
        run === 'A' &&
        edge.kind === 'recovery' &&
        before.recovery?.phase === 'reap' &&
        before.A.phase === 'lost';
      if (edge.kind !== 'clear' && !ownedReap)
        return `recovery removed ${run}'s foreign lock`;
    }
  }
  if (edge.writer && edge.writer !== 'drain') {
    const run = edge.writer;
    if (before.label === 'implementing') {
      if (
        !hasLease(before, run) ||
        (after.label === 'implementing' && after.claim !== run)
      ) {
        return `${run} attempted publication or a tracker write without its current lease`;
      }
    } else if (
      before.lock !== run ||
      before.orphan ||
      before.label !== 'approved' ||
      before.brief !== before.approvedBrief ||
      after.label !== 'implementing' ||
      after.claim !== run
    ) {
      return `${run} claimed without exclusive ownership and covered approval`;
    }
  }
  if (edge.writer === 'drain') {
    if (
      before.lock !== 'drain' ||
      before.claim !== before.recovery?.observed ||
      before.laterLifecycle !== before.recovery.observedLaterLifecycle
    ) {
      return 'reconcile wrote without owning the issue lock and confirming the current claim';
    }
    const currentProof =
      before.recovery.mode === 'witnessed' &&
      before.recovery.proof === before.claim &&
      !before.laterLifecycle;
    const artifact = before[before.claim!].artifact && !before.laterLifecycle;
    if (before.assigned && !before.oldLease && !currentProof && !artifact) {
      return 'reconcile bypassed the age and assignee guards without current claim proof';
    }
  }
  if (
    after.label === 'approved' &&
    before.label !== 'approved' &&
    (after.brief !== after.approvedBrief || after.approvedBrief === 'uncovered')
  ) {
    return 'an approval was restored over uncovered text';
  }
  if (
    after.failure === 'tracker read-back' &&
    before.failure === null &&
    (after.confirmed !== before.confirmed ||
      after.recovery !== null ||
      after.lock === 'drain')
  ) {
    return 'recovery reported an unconfirmed tracker state or kept running after read-back failed';
  }
}

function stalled(state: State): boolean {
  if (
    state.recovery ||
    state.failure ||
    state.brief === 'uncovered' ||
    completion(state)
  ) {
    return false;
  }
  const interrupted = state.claim ?? state.lock;
  return (
    interrupted !== null &&
    interrupted !== 'drain' &&
    state[interrupted].phase === 'lost' &&
    (state.lock === null || state.lock === interrupted)
  );
}

function checkProgress(starts: Visit[]): boolean {
  const visiting = new Set<string>();
  const proved = new Set<string>();
  const path: string[] = [];
  function reachesGoal(state: State): boolean {
    if (completion(state)) return true;
    const id = key(state);
    if (proved.has(id)) return true;
    if (visiting.has(id)) return false;
    visiting.add(id);

    const steps = nextStates(state).filter(
      ({ kind, action }) =>
        kind === 'recovery' ||
        kind === 'clock' ||
        kind === 'clear' ||
        (kind === 'guard' && action !== 'ordinary drain begins reconcile')
    );
    if (!steps.length) return false;
    for (const { action, next } of steps) {
      path.push(action);
      if (!reachesGoal(next)) return false;
      path.pop();
    }
    visiting.delete(id);
    proved.add(id);
    return true;
  }

  for (const start of starts) {
    if (reachesGoal(start.state)) continue;
    console.log('Conditional progress: failed');
    printTrace(start);
    for (const step of path) console.log(`  → ${step}`);
    return false;
  }
  console.log(
    `Conditional progress: passed from ${starts.length} stalled states (${proved.size} non-goal states)`
  );
  return true;
}

function check(fault?: Fault): number {
  const root = { state: initial, parent: null, action: 'initial' };
  const queue: Visit[] = [root];
  const seen = new Set([key(initial)]);
  const stalls: Visit[] = [];
  const coverage = new Map<string, number>();
  let transitions = 0;
  let orphan: Visit | undefined;
  let successor: Visit | undefined;
  let failedReadback: State | undefined;
  for (const visit of queue) {
    const state = visit.state;
    if (stalled(state)) stalls.push(visit);
    if (
      state.lock === 'B' &&
      state.orphan &&
      state.B.phase === 'lost' &&
      state.witnessed &&
      !state.recovery &&
      !state.failure &&
      state.label === 'implementing' &&
      state.oldLease &&
      nextStates(state).every(
        ({ kind }) => kind === 'clear' || kind === 'human'
      )
    ) {
      orphan ??= visit;
    }
    for (const edge of nextStates(state, fault)) {
      transitions += 1;
      coverage.set(edge.action, (coverage.get(edge.action) ?? 0) + 1);
      const next = { state: edge.next, parent: visit, action: edge.action };
      const broken = violation(state, edge);
      if (broken) {
        console.log(`Safety: failed — ${broken}`);
        printTrace(next);
        return 1;
      }
      if (
        edge.kind === 'foreign' &&
        state.A.work &&
        state.claim === 'B' &&
        state.stamp === 'B'
      ) {
        successor ??= next;
      }
      if (edge.next.failure === 'tracker read-back')
        failedReadback ??= edge.next;
      const id = key(edge.next);
      if (seen.has(id)) continue;
      if (seen.size >= maxStates) {
        console.error(
          `Exploration incomplete: exceeded the ${maxStates} state limit`
        );
        return 2;
      }
      seen.add(id);
      queue.push(next);
    }
  }

  const required = [
    'drain reaps lock for A',
    'drain stops on foreign B lock',
    'drain respects the age and assignee guards',
    'drain writes awaiting review',
    'drain stops on failed tracker read-back',
    'A keeps work and returns after the brief changed',
    'A stops after losing ownership'
  ];
  for (const action of required) {
    const count = coverage.get(action);
    if (!count) {
      console.error(`Missing coverage: ${action}`);
      return 2;
    }
    console.log(`  ${action}: ${count}`);
  }
  if (!orphan || !successor || !failedReadback || !stalls.length || fault) {
    console.error('Missing expected scenario');
    return 2;
  }
  console.log(
    `Safety: passed across ${seen.size} states and ${transitions} transitions`
  );
  if (!checkProgress(stalls)) return 1;

  console.log('Witnessed exit: successor keeps the lock and claim');
  printTrace(successor);
  console.log(`Failed tracker read-back: ${view(failedReadback)}`);
  console.log('Without human clearance: orphan stays held');
  printTrace(orphan);
  return 0;
}

const args = process.argv.slice(2);
const fault = faults.find((name) => name === args[1]);
if (
  args.length === 0 ||
  (args.length === 2 && args[0] === '--fault' && fault)
) {
  console.log(
    `Node ${process.versions.node}, one issue, two worker runs, state limit ${maxStates}`
  );
  process.exitCode = check(fault);
} else {
  console.error(
    `Usage: node scripts/work-loop-model/check.ts [--fault ${faults.join('|')}]`
  );
  process.exitCode = 2;
}
