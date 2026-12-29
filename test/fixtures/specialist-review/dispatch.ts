// One admitted reviewer and its advisory workers on the real task ledger, guard and locks.
// T3 Code is played by the harness. No worker, model or tracker is started or written.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from '../../helpers.ts';
import { harness, issue } from '../t3.ts';
import type { Observation } from './report.ts';
import { asked, questions, world, type Question } from './world.ts';

const attempt = (n: number) => `1767225600-${n}-00000000`;
export const owner = attempt(1);
const capacity = 3;
const readOnly = {
  use: 'review',
  skill: 'review-issue',
  fresh: true,
  readOnly: true,
  independent: true
};

export function dispatcher() {
  const h = harness();
  const { commit, check } = world(h);
  const shell = (
    script: string,
    args: string[],
    input?: string,
    cwd = h.clone
  ) =>
    spawnSync('sh', [join(ROOT, 'scripts', script), ...args], {
      cwd,
      input,
      encoding: 'utf8',
      env: h.env
    });
  const task = (action: string, ...args: string[]) =>
    shell('work-loop.sh', ['task', action, 'task-a', ...args]);
  const read = (...args: [string, ...string[]]) => h.ok(task(...args));
  function reservation(workers: string[], extra: object = {}) {
    const now = Math.floor(Date.now() / 1000);
    const signal = {
      available: capacity,
      observedAt: now,
      expiresAt: now + 600
    };
    const keys = ['cpu', 'memory', 'disk', 'provider'];
    const each = (value: unknown) =>
      Object.fromEntries(keys.map((key) => [key, value]));
    return JSON.stringify({
      workers,
      reconciled: true,
      deadline: now + 600,
      needs: each(workers.length),
      telemetry: each(signal),
      ...extra
    });
  }

  /** Admission, lock and assignment of the one reviewer who owns the verdict. */
  function open(head: string) {
    read('begin');
    read('drain', 'review', 'drain-a', JSON.stringify([issue]));
    const admitted = read(
      'admit',
      owner,
      'review',
      issue,
      head,
      'drain-a',
      '[]',
      reservation([owner])
    );
    assert.equal(admitted.state, 'admitted');
    assert.equal(
      shell('worklock.sh', ['acquire', 'review:825', owner, '825']).status,
      0
    );
    const change = { ...readOnly, reviewed: head, attempt: owner };
    const w = h.begin({ ...change, nested: true });
    h.ok(h.accept(w.id, w.child));
    const vars = { TITUSKIRCH_ASSIGNMENT: w.id };
    const started: { question: Question; by: string }[] = [];
    let next = 1;

    /** One specialist. `lost` drops T3's reply after the worker has started. */
    function start(question: Question, { lost = false, retry = {} } = {}) {
      const by = attempt(++next);
      const advisory = {
        ...change,
        attempt: by,
        phase: 'advise-' + question,
        nested: false,
        prompt: JSON.stringify({
          question: questions[question],
          check: question + ' check',
          revision: head,
          constraints: 'Read only. Report an observation or a gap, no verdict.',
          others: asked.filter((q) => q !== question)
        })
      };
      const dry = h.call(
        w.child,
        ['preflight', '--dry-run'],
        h.selection(advisory),
        vars
      );
      if (dry.status) return { state: 'held', why: dry.stderr };
      const { state } = read(
        'reserve',
        by,
        reservation([by], { item: `${issue}:review:${question}`, ...retry })
      );
      if (state !== 'reserved') return { state };
      const plan = h.preflight(advisory, w.child, vars);
      const reply = h.t3.start(plan, w.child);
      started.push({ question, by });
      const s = {
        by,
        question,
        id: plan.assignment,
        child: reply.childThreadId
      };
      if (!lost) {
        h.ok(h.call(w.child, ['receipt', s.id], reply, vars));
        h.ok(h.accept(s.id, s.child));
      }
      return { state: 'started', ...s, reply, text: plan.arguments.task };
    }
    type Started = Extract<ReturnType<typeof start>, { reply: unknown }>;

    /** What the reviewer reads back, or null where the worker left no result. */
    function collect(s: Started, observed?: object): Observation | null {
      if (observed)
        h.t3.say(
          s.child,
          'Done.\n\n```json\n' +
            JSON.stringify({ assignment: s.id, ...observed }) +
            '\n```'
        );
      const { childRunId, taskId } = s.reply;
      const ended = { status: 'completed', latestRunId: childRunId };
      h.t3.change(s.child, { activeRunId: null, ...ended });
      const seen = shell(
        'work-loop.sh',
        ['worker-result', s.id],
        JSON.stringify({
          task: {
            taskId,
            childThreadId: s.child,
            status: 'completed',
            workState: 'result_available',
            hasPendingChildRuns: false,
            latestTerminalRunId: childRunId,
            latestTerminalStatus: 'completed',
            hasPendingQuestion: false,
            pendingApproval: null
          },
          rows: [
            {
              threadId: s.child,
              parentThreadId: w.child,
              ...ended,
              updatedAt: new Date().toISOString(),
              waitingForInput: false,
              pendingBackgroundTasks: []
            }
          ]
        })
      );
      if (seen.status) return null;
      const { state, result } = JSON.parse(seen.stdout);
      if (state !== 'result') return null;
      // The assignment says who answered. The answer itself cannot claim that.
      const { assignment, ...rest } = result;
      assert.equal(assignment, s.id);
      return { ...rest, by: h.record(s.id).attempt };
    }
    const proof = (by: string, how: string) =>
      JSON.stringify([{ id: by, state: 'ended', proof: how }]);
    function settle(s: Started, outcome: string, how: string) {
      h.ok(h.call(w.child, ['settle', s.id], undefined, vars));
      read('finish', s.by, outcome, proof(s.by, how));
    }
    const occupied = () =>
      read('continue').outstanding.map((row: { id: string }) => row.id);
    const holder = () =>
      /^run=(.+)$/m.exec(
        shell('worklock.sh', ['judge', 'review:825']).stdout
      )?.[1];
    return {
      id: w.id,
      vars,
      child: w.child,
      started,
      start,
      collect,
      settle,
      proof,
      occupied,
      holder
    };
  }
  return {
    h,
    commit,
    check,
    task,
    read,
    reservation,
    open,
    [Symbol.dispose]: () => h[Symbol.dispose]()
  };
}
