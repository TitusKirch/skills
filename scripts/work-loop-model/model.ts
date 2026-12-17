export const runs = ['A', 'B'] as const;
type Run = (typeof runs)[number];
type Owner = Run | 'drain' | null;
type Label = 'approved' | 'implementing' | 'awaiting review' | 'escalated';
type Brief = 'original' | 'decided' | 'uncovered';
export const faults = [
  'ignore-reap-owner',
  'erase-successor-claim',
  'erase-unlocked-claim',
  'unassign-during-reconcile',
  'erase-foreign-claim'
] as const;
export type Fault = (typeof faults)[number];
type Phase =
  | 'idle'
  | 'locked'
  | 'read'
  | 'leased'
  | 'proved'
  | 'prepared'
  | 'pushed'
  | 'bound'
  | 'written'
  | 'ended'
  | 'lost';

interface Worker {
  phase: Phase;
  work: boolean;
  artifact: boolean;
}

interface Recovery {
  mode: 'ordinary' | 'witnessed';
  phase: 'reap' | 'lock' | 'read' | 'write' | 'confirm';
  proof: Run | null;
  observed: Run | null;
  observedLaterLifecycle: boolean;
  target: Label | null;
}

type Failure =
  | 'owner read'
  | 'tracker read'
  | 'tracker write'
  | 'tracker read-back';

export interface State {
  A: Worker;
  B: Worker;
  lock: Owner;
  orphan: boolean;
  stamp: Run | null;
  label: Label;
  claim: Run | null;
  laterLifecycle: boolean;
  assigned: boolean;
  oldLease: boolean;
  brief: Brief;
  approvedBrief: Brief;
  confirmed: Label;
  recovery: Recovery | null;
  witnessed: boolean;
  failure: Failure | null;
}

type Action =
  | 'worker'
  | 'late'
  | 'loss'
  | 'clock'
  | 'clear'
  | 'human'
  | 'recovery'
  | 'guard'
  | 'failure'
  | 'foreign';

export interface Edge {
  action: string;
  kind: Action;
  next: State;
  writer?: Run | 'drain';
}

export const initial: State = {
  A: { phase: 'idle', work: false, artifact: false },
  B: { phase: 'idle', work: false, artifact: false },
  lock: null,
  orphan: false,
  stamp: null,
  label: 'approved',
  claim: null,
  laterLifecycle: false,
  assigned: false,
  oldLease: false,
  brief: 'original',
  approvedBrief: 'original',
  confirmed: 'approved',
  recovery: null,
  witnessed: false,
  failure: null
};

const free = { lock: null, orphan: false, stamp: null } as const;

export function hasLease(state: State, run: Run): boolean {
  return (
    state.lock === run &&
    !state.orphan &&
    state.label === 'implementing' &&
    state.claim === run &&
    !state.laterLifecycle
  );
}

function lateChange(state: State, run: Run, fault?: Fault): Partial<State> {
  if (run !== 'A' || state.claim !== 'B') return {};
  if (fault === 'unassign-during-reconcile' && state.lock === 'drain') {
    return { assigned: false };
  }
  if (
    state.brief === state.approvedBrief &&
    ((fault === 'erase-successor-claim' &&
      hasLease(state, 'B') &&
      state.stamp === 'B') ||
      (fault === 'erase-unlocked-claim' &&
        state.lock === null &&
        state.B.phase === 'proved'))
  ) {
    return { label: 'approved', claim: null, assigned: false };
  }
  return {};
}

function workerSteps(state: State, run: Run, fault?: Fault): Edge[] {
  const edges: Edge[] = [];
  const worker = state[run];
  const ownsLock = state.lock === run;
  const lease = hasLease(state, run);
  const step = (
    action: string,
    phase: Phase,
    change: Partial<State> = {},
    kind: Action = 'worker',
    writer?: Run
  ) => {
    edges.push({
      action: `${run} ${action}`,
      kind,
      next: { ...state, ...change, [run]: { ...worker, phase } },
      writer
    });
  };

  if (worker.phase === 'idle') {
    if (state.lock === null && (run === 'A' || state.A.phase !== 'idle')) {
      step('acquires issue lock', 'locked', { lock: run, stamp: null });
    }
    return edges;
  }

  if (worker.phase === 'ended' || worker.phase === 'lost') return edges;

  step('exits without a unit result', 'lost', {}, 'loss');
  if (ownsLock && state.orphan) {
    step('heartbeats its own lock', worker.phase, { orphan: false });
  }
  if (!ownsLock) {
    step(
      'stops after losing ownership',
      'ended',
      lateChange(state, run, fault),
      'late'
    );
    return edges;
  }
  if (state.laterLifecycle && state.claim === run) {
    step('stops after the tracker claim moves', 'ended', free, 'late');
    return edges;
  }

  switch (worker.phase) {
    case 'locked':
      if (state.orphan) break;
      if (eligible(state)) step('reads eligible approval', 'read');
      else step('cannot claim the issue', 'ended', free);
      break;
    case 'read':
      if (state.orphan) break;
      if (eligible(state)) {
        step(
          'writes tracker claim',
          'leased',
          {
            label: 'implementing',
            claim: run,
            laterLifecycle: false,
            assigned: true,
            oldLease: false,
            confirmed: 'implementing'
          },
          'worker',
          run
        );
      } else {
        step('finds approval moved', 'ended', free);
      }
      break;
    case 'leased':
      if (lease)
        step('records claim proof on heartbeat', 'proved', { stamp: run });
      break;
    case 'proved':
      if (lease) {
        edges.push({
          action: `${run} prepares unpublished work`,
          kind: 'worker',
          next: {
            ...state,
            [run]: { ...worker, phase: 'prepared', work: true }
          }
        });
      }
      break;
    case 'prepared':
      if (!lease) break;
      if (state.brief === state.approvedBrief) {
        step(
          'pushes after rechecking approval and ownership',
          'pushed',
          {},
          'worker',
          run
        );
      } else {
        const label = state.brief === 'decided' ? 'approved' : 'escalated';
        step(
          'keeps work and returns after the brief changed',
          'ended',
          {
            ...free,
            label,
            claim: null,
            assigned: false,
            approvedBrief:
              label === 'approved' ? state.brief : state.approvedBrief,
            confirmed: label
          },
          'worker',
          run
        );
      }
      break;
    case 'pushed':
      if (lease) {
        edges.push({
          action: `${run} binds draft PR to its claim`,
          kind: 'worker',
          next: {
            ...state,
            [run]: { ...worker, phase: 'bound', artifact: true }
          },
          writer: run
        });
      }
      break;
    case 'bound':
      if (lease) {
        step(
          'writes hand-off',
          'written',
          { label: 'awaiting review', claim: null, assigned: false },
          'worker',
          run
        );
      }
      break;
    case 'written':
      if (!state.orphan) {
        step('confirms hand-off and releases lock', 'ended', {
          ...free,
          confirmed: 'awaiting review'
        });
      }
      break;
  }
  return edges;
}

function eligible(state: State): boolean {
  return state.label === 'approved' && state.brief === state.approvedBrief;
}

export function completion(state: State): boolean {
  return (
    (eligible(state) && state.lock === null) ||
    (state.label === 'awaiting review' && state.confirmed === 'awaiting review')
  );
}

function recoverySteps(state: State, fault?: Fault): Edge[] {
  const edges: Edge[] = [];
  const recovery = state.recovery;
  const step = (
    action: string,
    change: Partial<State>,
    kind: Action = 'recovery',
    writer?: 'drain'
  ) => edges.push({ action, kind, next: { ...state, ...change }, writer });
  const advance = (
    action: string,
    update: Partial<Recovery>,
    change: Partial<State> = {}
  ) => step(action, { ...change, recovery: { ...recovery!, ...update } });
  const fail = (failure: Failure, change: Partial<State> = {}) =>
    step(
      `drain stops on failed ${failure}`,
      { ...change, recovery: null, failure },
      'failure'
    );

  if (!recovery) {
    if (state.failure) return edges;
    const start = {
      proof: null,
      observed: null,
      observedLaterLifecycle: false,
      target: null
    };
    if (!state.witnessed && state.A.phase === 'lost') {
      step('starting drain witnesses A exit without a result', {
        witnessed: true,
        recovery: { ...start, mode: 'witnessed', phase: 'reap' }
      });
    }
    if (
      state.lock === null &&
      state.label === 'implementing' &&
      state.claim !== null
    ) {
      const worthChecking =
        !state.assigned ||
        state.oldLease ||
        (state[state.claim].artifact && !state.laterLifecycle);
      step(
        'ordinary drain begins reconcile',
        { recovery: { ...start, mode: 'ordinary', phase: 'lock' } },
        worthChecking ? 'recovery' : 'guard'
      );
    }
    return edges;
  }

  switch (recovery.phase) {
    case 'reap':
      if (state.lock !== null) fail('owner read');
      if (state.lock === 'B' && fault !== 'ignore-reap-owner') {
        const erase = fault === 'erase-foreign-claim' && state.stamp === 'B';
        step(
          'drain stops on foreign B lock',
          { recovery: null, claim: erase ? null : state.claim },
          'foreign'
        );
      } else {
        const owned = state.lock !== null;
        advance(
          owned ? 'drain reaps lock for A' : 'drain finds no issue lock',
          { phase: 'lock', proof: state.stamp },
          owned ? free : {}
        );
      }
      break;
    case 'lock':
      if (state.lock === null) {
        advance(
          'drain acquires issue lock',
          { phase: 'read' },
          { lock: 'drain' }
        );
      } else {
        step(
          'drain leaves the occupied issue lock',
          { recovery: null },
          'guard'
        );
      }
      break;
    case 'read': {
      fail('tracker read', free);
      const claim = state.claim;
      if (state.label !== 'implementing' || claim === null) {
        step('drain finds no implementing claim', { ...free, recovery: null });
        break;
      }
      const proofMatches =
        recovery.mode === 'witnessed' &&
        recovery.proof === claim &&
        !state.laterLifecycle;
      const artifact = state[claim].artifact && !state.laterLifecycle;
      if (!artifact && !proofMatches && state.assigned && !state.oldLease) {
        step(
          'drain respects the age and assignee guards',
          { ...free, recovery: null },
          'guard'
        );
        break;
      }
      let target: Label = 'approved';
      if (artifact) target = 'awaiting review';
      else if (state.brief === 'uncovered') target = 'escalated';
      advance('drain reads claim history, artifact, and approval', {
        phase: 'write',
        observed: claim,
        observedLaterLifecycle: state.laterLifecycle,
        target
      });
      break;
    }
    case 'write': {
      fail('tracker write', free);
      if (
        state.claim !== recovery.observed ||
        state.laterLifecycle !== recovery.observedLaterLifecycle ||
        state.lock !== 'drain'
      ) {
        step(
          'drain leaves a moved claim',
          { ...free, recovery: null },
          'guard'
        );
        break;
      }
      const target = recovery.target!;
      if (target === 'approved' && state.brief === 'uncovered') {
        step(
          'drain stops when approval coverage changes',
          { ...free, recovery: null },
          'guard'
        );
        break;
      }
      step(
        `drain writes ${target}`,
        {
          label: target,
          claim: null,
          assigned: false,
          approvedBrief:
            target === 'approved' ? state.brief : state.approvedBrief,
          recovery: { ...recovery, phase: 'confirm' }
        },
        'recovery',
        'drain'
      );
      break;
    }
    case 'confirm':
      fail('tracker read-back', free);
      step(`drain confirms ${state.label} and releases lock`, {
        ...free,
        recovery: null,
        confirmed: state.label
      });
      break;
  }
  return edges;
}

export function nextStates(state: State, fault?: Fault): Edge[] {
  const edges = runs.flatMap((run) => workerSteps(state, run, fault));
  edges.push(...recoverySteps(state, fault));
  const add = (action: string, kind: Action, change: Partial<State>) =>
    edges.push({ action, kind, next: { ...state, ...change } });
  if (state.lock && state.lock !== 'drain' && !state.orphan) {
    add('heartbeat window expires (exit unproven)', 'clock', { orphan: true });
  }
  if (state.label === 'implementing' && !state.oldLease) {
    add('tracker lease ages past its window', 'clock', { oldLease: true });
  }
  if (state.orphan) add('human clears the orphaned issue lock', 'clear', free);
  if (state.brief === 'original' && state.label === 'implementing') {
    add('human adds an authorized Decided entry', 'human', {
      brief: 'decided'
    });
    add('uncovered instructions change the brief', 'human', {
      brief: 'uncovered'
    });
  }
  if (state.label === 'implementing' && !state.laterLifecycle) {
    add('human supersedes the claim history', 'human', {
      laterLifecycle: true
    });
  }
  if (state.label === 'implementing' && state.assigned) {
    add('human removes the lease assignee', 'human', { assigned: false });
  }
  if (state.label === 'escalated') {
    add('human confirms the changed brief and approves it', 'human', {
      brief: 'decided',
      approvedBrief: 'decided',
      label: 'approved',
      confirmed: 'approved'
    });
  }
  if (
    state.label === 'awaiting review' &&
    state.confirmed !== state.label &&
    state.lock === null
  ) {
    add('later drain independently reads existing hand-off', 'recovery', {
      confirmed: 'awaiting review'
    });
  }
  return edges;
}
