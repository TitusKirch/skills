// One worker and the evidence T3 Code has about its run.
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from '../helpers.ts';
import { harness, issue } from './t3.ts';

export const script = join(ROOT, 'scripts/work-loop.sh');
export const hash = '0123456789abcdef0123456789abcdef01234567';
export const verdict = {
  version: 2,
  station: 'review',
  issue,
  outcome: 'accepted',
  recorded: null,
  branch: 'ai/42-example',
  pr: 'https://github.com/org/project/pull/43',
  head: hash,
  round: 1,
  questions: []
};
export const review = {
  use: 'review',
  skill: 'review-issue',
  fresh: true,
  readOnly: true,
  independent: true,
  reviewed: hash
};
export const block = (value: unknown) =>
  '## Unit result\n\n```json\n' + JSON.stringify(value, null, 2) + '\n```';
export const WINDOW = 600;
export const ago = (seconds: number) =>
  new Date(Date.now() - seconds * 1000).toISOString();

/** One accepted worker and the evidence T3 has once its run completed. */
export function started(
  change: object = review,
  accept = true,
  window = WINDOW
) {
  const h = harness();
  const w = h.begin(change);
  if (accept) h.ok(h.accept(w.id, w.child));
  return completion(h, w, window);
}

export function completion(
  h: ReturnType<typeof harness>,
  w: ReturnType<typeof h.begin>,
  window = WINDOW
) {
  const done = {
    taskId: w.reply.taskId,
    childThreadId: w.child,
    status: 'completed',
    workState: 'result_available',
    hasPendingChildRuns: false,
    latestTerminalRunId: w.reply.childRunId,
    latestTerminalStatus: 'completed',
    hasPendingQuestion: false,
    pendingApproval: null as object | null
  };
  const idle = {
    threadId: w.child,
    parentThreadId: 'main',
    status: 'completed',
    latestRunId: w.reply.childRunId,
    updatedAt: ago(0),
    waitingForInput: false,
    pendingBackgroundTasks: [] as object[]
  };
  const sparse = {
    pendingBackgroundTasks: undefined,
    waitingForInput: undefined,
    latestRunId: undefined
  };
  const run = (evidence: object, id = w.id) =>
    spawnSync('sh', [script, 'worker-result', id], {
      cwd: h.clone,
      encoding: 'utf8',
      input: JSON.stringify(evidence),
      env: { ...h.env, WORKLOCK_STALE_AFTER: String(window) }
    });
  const read = (
    task: {
      latestTerminalRunId?: string | null;
      activeRunId?: string;
      [key: string]: unknown;
    } = {},
    row: object = {},
    ...others: object[]
  ) => reading({}, task, row, ...others);
  const reading = (
    // What `t3 thread show` says once no run is active.
    shown: object,
    task: Parameters<typeof read>[0] = {},
    row: object = {},
    ...others: object[]
  ) => {
    // A completed run is also the newest one unless a case says otherwise.
    const latest = task.latestTerminalRunId ?? w.reply.childRunId;
    const active = task.status === 'running' ? latest : task.activeRunId;
    if (active) h.t3.change(w.child, { activeRunId: active });
    else
      h.t3.change(w.child, {
        activeRunId: null,
        latestRunId: latest,
        status: 'completed',
        ...shown
      });
    return h.ok(
      run({
        task: { ...done, ...task },
        rows: [{ ...idle, latestRunId: latest, ...row }, ...others]
      })
    );
  };
  const say = (value: object, runId?: string) =>
    h.t3.say(
      w.child,
      'Done.\n\n' + block({ assignment: w.id, ...value }),
      runId
    );
  return { ...h, h, w, done, idle, sparse, run, read, reading, say };
}
