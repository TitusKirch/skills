import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { it } from 'node:test';
import { initial, nextStates } from '../scripts/work-loop-model/model.ts';
import { ROOT } from './helpers.ts';

const checker = join(ROOT, 'scripts', 'work-loop-model', 'check.ts');
const env = { ...process.env, NODE_TEST_CONTEXT: undefined };

it('checks safety and conditional progress within the pilot bounds', () => {
  const result = spawnSync(process.execPath, [checker], {
    encoding: 'utf8',
    env
  });

  assert.equal(result.status, 0, result.stderr || result.stdout);
  assert.match(result.stdout, /Safety: passed/);
  assert.match(result.stdout, /Conditional progress: passed/);
  assert.match(
    result.stdout,
    /Witnessed exit: successor keeps the lock and claim/
  );
  assert.match(result.stdout, /Failed tracker read-back: .*tracker=unknown/);
  assert.match(result.stdout, /Without human clearance: orphan stays held/);
});

it('keeps the assigned claim through clearance and a late stop until guarded recovery', () => {
  let state = initial;
  function take(action: string) {
    const edge = nextStates(state).find((step) => step.action === action);
    assert.ok(edge, action);
    state = edge.next;
  }
  function clearOrphan() {
    take('heartbeat window expires (exit unproven)');
    take('human clears the orphaned issue lock');
  }
  function beginRecovery() {
    take('ordinary drain begins reconcile');
    take('drain acquires issue lock');
  }

  take('A acquires issue lock');
  clearOrphan();
  take('B acquires issue lock');
  take('B reads eligible approval');
  take('B writes tracker claim');
  take('B records claim proof on heartbeat');
  clearOrphan();
  take('A stops after losing ownership');
  assert.equal(state.lock, null);
  assert.equal(state.stamp, null);
  assert.equal(state.label, 'implementing');
  assert.equal(state.claim, 'B');
  assert.equal(state.assigned, true);
  assert.equal(state.oldLease, false);
  assert.equal(state.laterLifecycle, false);

  beginRecovery();
  take('drain respects the age and assignee guards');
  assert.equal(state.claim, 'B');
  take('tracker lease ages past its window');
  beginRecovery();
  take('drain reads claim history, artifact, and approval');
  take('drain writes approved');
  take('drain confirms approved and releases lock');
  assert.equal(state.claim, null);
  assert.equal(state.confirmed, 'approved');
});

function counterexample(fault: string): string {
  const result = spawnSync(process.execPath, [checker, '--fault', fault], {
    encoding: 'utf8',
    env
  });
  assert.equal(result.status, 1, result.stderr);
  return result.stdout;
}

it('prints a counterexample when witnessed recovery ignores the lock owner', () => {
  const trace = counterexample('ignore-reap-owner');
  assert.match(trace, /Safety: failed.*foreign lock/);
  assert.match(trace, /starting drain witnesses A exit without a result/);
  assert.match(trace, /B acquires issue lock/);
  assert.match(trace, /drain reaps lock for A\n +lock=free/);
});

it('prints a counterexample when a late stop erases the successor claim', () => {
  const trace = counterexample('erase-successor-claim');
  assert.match(trace, /Safety: failed.*successor claim/);
  assert.match(
    trace,
    /B records claim proof on heartbeat\n +lock=B, proof=B, tracker=implementing, claim=B, assigned=true/
  );
  assert.match(
    trace,
    /A stops after losing ownership\n +lock=B, proof=B, tracker=approved, claim=none, assigned=false/
  );
});

it('detects a late stop erasing a claim after both orphaned locks were cleared', () => {
  const trace = counterexample('erase-unlocked-claim');
  assert.match(trace, /Safety: failed.*successor claim/);
  assert.match(trace, /B records claim proof on heartbeat/);
  assert.match(
    trace,
    /human clears the orphaned issue lock\n +lock=free, proof=none, tracker=implementing, claim=B, assigned=true, later lifecycle=false, old lease=false.*A=locked, B=proved/
  );
  assert.match(
    trace,
    /A stops after losing ownership\n +lock=free, proof=none, tracker=approved, claim=none, assigned=false/
  );
});

it('detects a late stop removing only the assignment under the drain lock', () => {
  const trace = counterexample('unassign-during-reconcile');
  assert.match(trace, /Safety: failed.*tracker state/);
  assert.match(
    trace,
    /drain acquires issue lock\n +lock=drain, proof=none, tracker=implementing, claim=B, assigned=true/
  );
  assert.match(
    trace,
    /A stops after losing ownership\n +lock=drain, proof=none, tracker=implementing, claim=B, assigned=false/
  );
});

it('detects a foreign reap dropping only the claim despite intact proof', () => {
  const trace = counterexample('erase-foreign-claim');
  assert.match(trace, /Safety: failed.*successor claim/);
  assert.match(
    trace,
    /B records claim proof on heartbeat\n +lock=B, proof=B, tracker=implementing, claim=B, assigned=true/
  );
  assert.match(
    trace,
    /drain stops on foreign B lock\n +lock=B, proof=B, tracker=implementing, claim=none, assigned=true/
  );
});
