// One admitted reviewer and its advisory workers on the real task ledger, guard and locks.
// T3 Code is played by the harness. No worker, model or tracker is started or written.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../../helpers.ts';
import { harness, issue, type Thread } from '../t3.ts';
import type { Evidence, Observation } from './report.ts';
import { asked, ids, questions, world, type Question } from './world.ts';

const capacity = 3;
const readOnly = {
  use: 'review',
  skill: 'review-issue',
  fresh: true,
  readOnly: true,
  independent: true
};

/** Written once before the first start. Only an authorized retry names a new owner. */
export interface Plan {
  head: string;
  reviewer: string;
  constraints: string;
  questions: {
    question: Question;
    check: string;
    owner: string;
    replaces: string[];
  }[];
}
/** What a start gets to read. The guard keeps it, so it also proves what was asked. */
const brief = ({ head, constraints, questions: all }: Plan, asks: Question) =>
  JSON.stringify({
    question: questions[asks],
    check: all.find((row) => row.question === asks)?.check,
    revision: head,
    constraints,
    others: all.map((row) => row.question).filter((other) => other !== asks)
  });
const item = (question: Question) => `${issue}:review:${question}`;

export function dispatcher() {
  const h = harness();
  const { commit, check } = world(h);
  const planned = join(h.base, 'plan.json');
  const shell = (script: string, args: string[], input?: string) =>
    spawnSync('sh', [join(ROOT, 'scripts', script), ...args], {
      cwd: h.clone,
      input,
      encoding: 'utf8',
      env: h.env
    });
  const task = (action: string, ...args: string[]) =>
    shell('work-loop.sh', ['task', action, 'task-a', ...args]);
  const read = (...args: [string, ...string[]]) => h.ok(task(...args));
  const lock = (action: string, ...args: string[]) =>
    shell('worklock.sh', [action, 'review:825', ...args]);
  const mint = () => shell('worklock.sh', ['id']).stdout.trim();
  const holder = () => /^run=(.+)$/m.exec(lock('judge').stdout)?.[1];
  const occupied = (): string[] =>
    read('continue').outstanding.map((row: { id: string }) => row.id);
  /** Every start the guard ever prepared. */
  const launches = () => {
    const vault = join(h.env.XDG_STATE_HOME, 'tituskirch-worker-guard');
    return readdirSync(vault)
      .filter((name) => /^[0-9a-f]{24}\.json$/.test(name))
      .map((name) => h.record(name.slice(0, 24)));
  };
  /** What t3_thread_list would show. */
  const threads = (): Thread[] => {
    const store = join(h.env.HOME, 't3-threads');
    return readdirSync(store)
      .filter((name) => !name.endsWith('.options'))
      .map(
        (name) => JSON.parse(readFileSync(join(store, name), 'utf8')).thread
      );
  };
  const threadOf = (assignment: string) =>
    threads().find((t) => t.threadId.endsWith('w-' + assignment));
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

  /** The worker's own end, with whatever it reports, whether or not anybody watches. */
  function end(by: string, observations?: object[]) {
    const { id } = launches().find((a) => a.attempt === by)!;
    const { threadId } = threadOf(id)!;
    if (observations)
      h.t3.say(
        threadId,
        'Done.\n\n```json\n' +
          JSON.stringify({ assignment: id, observations }) +
          '\n```'
      );
    h.t3.change(threadId, { activeRunId: null });
  }
  /** Frees the place of a worker that T3 Code shows as ended, and of no other. */
  function settle(assignment: string, outcome: string) {
    const t = threadOf(assignment);
    if (!t || t.activeRunId) return { state: 'held', why: 'no proven exit' };
    const { attempt, parent } = h.record(assignment);
    h.ok(h.call(parent, ['settle', assignment]));
    const proof = `${t.latestRunId} ${t.status}`;
    read(
      'finish',
      attempt,
      outcome,
      JSON.stringify([{ id: attempt, state: 'ended', proof }])
    );
    return { state: 'settled' };
  }

  /** Admission, lock and assignment of the one reviewer who owns the verdict. */
  function open(head: string) {
    const attempt = mint();
    read('begin');
    read('drain', 'review', 'drain-a', JSON.stringify([issue]));
    const admitted = read(
      'admit',
      attempt,
      'review',
      issue,
      head,
      'drain-a',
      '[]',
      reservation([attempt])
    );
    assert.equal(admitted.state, 'admitted');
    assert.equal(lock('acquire', attempt, '825').status, 0);
    const w = h.begin({ ...readOnly, reviewed: head, attempt, nested: true });
    h.ok(h.accept(w.id, w.child));
    return session(w.id);
  }

  /**
   * The reviewer at any moment, also after a restart. It gets nothing but its assignment ID and
   * reads everything else back from the plan, the ledgers, the lock and T3 Code.
   */
  function session(assignment: string) {
    const me = h.record(assignment);
    const thread: string = me.receipt.thread;
    const vars = { TITUSKIRCH_ASSIGNMENT: assignment };
    const plan = (): Plan => JSON.parse(readFileSync(planned, 'utf8'));

    /** Names one owner per question. A second plan is refused. */
    function bind() {
      const bound: Plan = {
        head: me.reviewed,
        reviewer: me.attempt,
        constraints: 'Read only. Report observations or a gap, no verdict.',
        questions: asked.map((question) => ({
          question,
          check: question + ' check',
          owner: mint(),
          replaces: []
        }))
      };
      writeFileSync(planned, JSON.stringify(bound), { flag: 'wx' });
      return bound;
    }

    /** Who owns each question and how far it got, or why the records do not say. */
    function reconcile() {
      if (!existsSync(planned)) return { why: 'no plan' };
      const { outstanding } = read('continue');
      const bound = plan();
      const head = h.git(h.clone, 'rev-parse', 'HEAD');
      if (bound.head !== me.reviewed || bound.head !== head)
        return { why: 'the plan is for another head' };
      if (bound.reviewer !== me.attempt || holder() !== me.attempt)
        return { why: 'another run owns this review' };
      type Reserved = { id: string; item: string; revision?: string };
      const reserved = new Map<string, Reserved>(
        outstanding.map((row: Reserved) => [row.id, row])
      );
      const mine = reserved.get(me.attempt);
      if (mine?.item !== issue || mine.revision !== bound.head)
        return { why: 'this review is not admitted' };
      reserved.delete(me.attempt);
      const named = bound.questions.map((r) => r.question).sort();
      if (
        String(named) !== String(asked.toSorted()) ||
        new Set(bound.questions.map((r) => r.owner)).size < asked.length
      )
        return { why: 'the plan does not name one owner per question' };

      const owns = new Map(
        bound.questions.flatMap(({ question, owner, replaces }) =>
          [owner, ...replaces].map((by) => [by, question] as const)
        )
      );
      const started = launches().filter((a) => a.parent === thread);
      const strangers = [
        ...started
          .filter((a) => {
            const question = owns.get(a.attempt);
            return !question || a.prompt !== brief(bound, question);
          })
          .map((a) => a.attempt),
        ...[...reserved.values()]
          .filter((r) => {
            const question = owns.get(r.id);
            return !question || r.item !== item(question);
          })
          .map(({ id }) => id),
        ...threads()
          .filter((t) => t.parentThreadId === thread)
          .filter((t) => !started.some((a) => t.threadId.endsWith('w-' + a.id)))
          .map((t) => t.threadId)
      ];
      if (strangers.length)
        return { why: 'the plan does not explain ' + strangers.join(', ') };

      const rows = bound.questions.map(({ question, owner }) => {
        const launch = started.find((a) => a.attempt === owner);
        const holds = reserved.has(owner);
        const state = launch?.settled
          ? holds
            ? 'exited'
            : 'finished'
          : !launch && !holds
            ? 'open'
            : !launch || !holds
              ? 'unproven'
              : launch.receipt && !launch.revoked
                ? 'running'
                : 'unresolved';
        return { question, owner, state };
      });
      const unproven = rows.find((row) => row.state === 'unproven');
      if (unproven)
        return { why: `the ledgers disagree about ${unproven.question}` };
      return { plan: bound, rows };
    }
    /** The start the plan names for a question. Its exit counts even if the head has moved. */
    const launchOf = (question: Question) => {
      const { owner } = plan().questions.find((r) => r.question === question)!;
      return launches().find((a) => a.attempt === owner);
    };

    /** One specialist. `lost` drops T3's reply after the worker has started. */
    function start(
      question: Question,
      { lost = false, retry = '' } = {}
    ): { state: string; why?: string; text?: string; deliver?: () => void } {
      const seen = reconcile();
      if (!seen.rows) return { state: 'held', why: seen.why };
      const known = seen.rows.find((r) => r.question === question)!;
      const again = retry !== '' && known.state === 'finished';
      if (known.state !== 'open' && !again) return { state: known.state };
      const by = again ? mint() : known.owner;
      const advisory = {
        ...readOnly,
        reviewed: me.reviewed,
        attempt: by,
        phase: 'advise-' + question,
        prompt: brief(seen.plan, question)
      };
      const dry = h.call(
        thread,
        ['preflight', '--dry-run'],
        h.selection(advisory),
        vars
      );
      if (dry.status) return { state: 'held', why: dry.stderr };
      const evidence = { id: known.owner, authorized: true, evidence: retry };
      const { state } = read(
        'reserve',
        by,
        reservation([by], {
          item: item(question),
          ...(again && { retry: evidence })
        })
      );
      if (state !== 'reserved') return { state };
      // Reserved first. An interruption here leaves a start the plan cannot explain, which holds.
      if (again) {
        const next = seen.plan.questions.find((r) => r.question === question)!;
        next.replaces.push(next.owner);
        next.owner = by;
        writeFileSync(planned, JSON.stringify(seen.plan));
      }
      const launch = h.preflight(advisory, thread, vars);
      const reply = h.t3.start(launch, thread);
      const id = launch.assignment;
      const deliver = () => h.ok(h.call(thread, ['receipt', id], reply, vars));
      if (lost) return { state: 'started', deliver };
      deliver();
      h.ok(h.accept(id, reply.childThreadId));
      return { state: 'started', text: launch.arguments.task };
    }

    /** What the owner of a question reported, or nothing where it left no readable result. */
    function collect(question: Question): Observation[] {
      const launch = launchOf(question);
      const t = threads().find(
        ({ threadId }) => threadId === launch?.receipt?.thread
      );
      if (!t || t.activeRunId) return [];
      const seen = shell(
        'work-loop.sh',
        ['worker-result', launch.id],
        JSON.stringify({
          task: {
            taskId: launch.receipt.task,
            childThreadId: t.threadId,
            status: t.status,
            workState: 'result_available',
            hasPendingChildRuns: false,
            latestTerminalRunId: t.latestRunId,
            latestTerminalStatus: t.status,
            hasPendingQuestion: false,
            pendingApproval: null
          },
          rows: [{ ...t, waitingForInput: false, pendingBackgroundTasks: [] }]
        })
      );
      if (seen.status) return [];
      // The assignment says who answered. The answer itself cannot claim that.
      const observations: Observation[] =
        JSON.parse(seen.stdout).result?.observations ?? [];
      return observations.map((o) => ({ ...o, by: launch.attempt }));
    }
    /** Everything the report needs, with a gate the reviewer ran. */
    function evidence(repeats: Observation[] = []): Evidence {
      const { head, reviewer, questions: all } = plan();
      return {
        head,
        reviewer,
        plan: all,
        observations: all.flatMap(({ question }) => collect(question)),
        ids,
        repeats,
        gate: { by: holder()!, revision: head, green: true }
      };
    }
    return {
      id: assignment,
      attempt: me.attempt as string,
      bind,
      reconcile,
      start,
      evidence,
      settle: (question: Question, outcome = 'complete') =>
        settle(launchOf(question).id, outcome),
      revoke: (question: Question) =>
        h.ok(
          h.call(
            thread,
            ['revoke-assignment', launchOf(question).id],
            undefined,
            vars
          )
        ),
      /** The planned check or a named one, run again by whoever holds the lock. */
      repeat: async (
        question: Question,
        name?: string
      ): Promise<Observation> => ({
        ...(await check(question, plan().head, name)),
        by: holder()!
      }),
      unchanged: () => h.call(thread, ['tree', assignment]).status === 0
    };
  }
  return {
    h,
    check,
    commit,
    end,
    holder,
    launches,
    lock,
    mint,
    occupied,
    open,
    planned,
    read,
    reservation,
    session,
    settle,
    task,
    threads,
    [Symbol.dispose]: () => h[Symbol.dispose]()
  };
}
