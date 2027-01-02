import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { ROOT, copyStandalone } from '../helpers.ts';
import { harness, type Thread } from './t3.ts';
import { install, names } from './workspace-mixed.ts';
import { parallel, type Ticket } from './workspace-overlap.ts';
import { block, review, script as loop, verdict } from './worker-result.ts';
import { resultFor } from './workspace.ts';

export function supervisorLaunch(
  h: ReturnType<typeof harness>,
  w: ReturnType<typeof parallel>,
  e: Ticket,
  launch = h.launch
) {
  const callers = [
    join(ROOT, 'skills/work/supervise-workspace/REFERENCE.md'),
    join(ROOT, 'skills/work/supervise-repo/REFERENCE.md'),
    h.reference
  ];
  const script = readFileSync(callers[0]!, 'utf8').match(
    /^# workspace-launch:begin\n([\s\S]*?)^# workspace-launch:end$/m
  )![1]!;
  const { task, supervisor, deadline } = e;
  const selection = h.selection({
    task: e.workspace,
    run: task,
    issue: task,
    attempt: supervisor,
    use: 'supervisor',
    nested: true,
    callers,
    checkout: e.path,
    launch,
    skill: 'supervise-repo',
    model: w.client.model,
    effort: w.client.effort,
    catalog: [w.client.model],
    authorization: {
      run: e.workspace,
      current: true,
      issues: [task],
      uses: ['supervisor'],
      until: deadline
    }
  });
  const checked = (ticket: object, dry = false, change = {}) =>
    spawnSync('sh', ['-ec', script, 'sh', ...(dry ? ['--dry-run'] : [])], {
      cwd: launch,
      encoding: 'utf8',
      env: {
        ...h.env,
        T3CODE_THREAD_ID: e.launcher,
        TITUSKIRCH_SKILLS_UNATTENDED: '1',
        guard: h.guard,
        workspace_ref: callers[0]!,
        supervisor_ref: callers[1]!,
        worker_ref: callers[2]!,
        ticket: JSON.stringify(ticket),
        selection: JSON.stringify({ ...selection, ...change })
      }
    });
  return { selection, checked };
}

export function launchGuard(w: ReturnType<typeof parallel>, linked = true) {
  const provider = join(w.home, 'implement-issue');
  if (!linked) copyStandalone('work/implement-issue', provider);
  const h = harness(linked ? 'linked' : provider);
  if (linked) Object.assign(h.env, { TITUSKIRCH_RUNTIME_SCOPES: h.registry });
  h.env.XDG_STATE_HOME = w.env.XDG_STATE_HOME;
  return h;
}

// The supervisor inherits the coordinator's T3 checkout. Its commands enter a
// separate clone. Only T3 and the provider's observations are simulated.
export function fleet({ slots = 4, pair = false, linked = false } = {}) {
  const w = parallel([...names], slots);
  const h = launchGuard(w, linked);
  const repo = install(w);
  const path = join(w.home, 'owner.sqlite');
  const db = new DatabaseSync(path);
  db.exec(
    'CREATE TABLE policy(data); CREATE TABLE holds(id TEXT PRIMARY KEY,data); CREATE TABLE pauses(pool TEXT PRIMARY KEY,retry,manual,probe)'
  );
  Object.assign(w.env, {
    TITUSKIRCH_PROVIDER_OWNER: path,
    TITUSKIRCH_PROVIDER_INSTANCE: 'host'
  });
  const permits: Record<string, object> = {};
  const sample = w.capacity();
  const instance = {
    epoch: 'one',
    expiresAt: sample.expiresAt,
    pools: ['shared']
  };
  const publish = () =>
    db.prepare('INSERT OR REPLACE INTO policy(rowid,data) VALUES(1,?)').run(
      JSON.stringify({
        owner: 'operator',
        instances: { host: instance },
        limits: { shared: { dimension: 'slots', ceiling: 4, ...sample } },
        permits
      })
    );
  const inputs = names.map((name, i) => ({
    ...w.pre[i]!,
    tracker: 'github',
    deadline: w.preview.until,
    targets: ['tracker-' + name],
    after: [],
    group: pair ? 2 : 1,
    sources: {
      review: 1,
      implement: 0,
      refine: Number(pair),
      handoffs: 0,
      pending: 0
    },
    proof: {
      client: true,
      billing: true,
      permissions: true,
      dependencies: true,
      restrictions: true,
      targets: true
    }
  }));
  for (const [i, choice] of w.choices.entries()) {
    if (!(pair ? [0] : [0, 1, 3]).includes(i)) {
      choice.selection = 'skip';
      continue;
    }
    Object.assign(
      w.pre[i]!,
      repo(names[i]!, false).visit('preflight', inputs[i]!)
    );
    choice.actions = pair ? ['review', 'refine'] : ['review'];
  }
  const auth = w.confirm(w.plan);
  type Peer = { e: Ticket; receipt: { thread: string } };
  const dispatch = (i: number, live: Peer[]) => ({
    ...w.dispatch(auth, i),
    live: Object.fromEntries(
      live.map((a) => [a.e.supervisor, h.t3.get(a.receipt.thread)])
    )
  });
  function start(i = 0, peers: Peer[] = [], spent?: Ticket['used']) {
    const local = repo(names[i]!, true);
    const input = inputs[i]!;
    const read = {
      ...input,
      confirmed: true,
      ...(spent
        ? {
            used: spent,
            stageUsed: { review: 1, refine: 0 },
            sources: { ...input.sources, review: 0 }
          }
        : {})
    };
    const e: Ticket = w.call('begin', {
      ...dispatch(i, peers),
      ...(spent ? { first: ['coordinator', 'peer'] } : {}),
      pre: local.visit('preflight', read)
    });
    const { task, supervisor, deadline } = e;
    const { selection, checked } = supervisorLaunch(h, w, e);
    assert.equal(h.ok(checked(e, true)).restricted, false);
    const issue = e.repo + '#1';
    const revision = h.git(e.path, 'rev-parse', 'HEAD');
    const permit = (
      stage: string,
      item: string,
      head: string | null,
      ids: string[]
    ) => {
      permits[ids[0]!] = {
        instance: 'host',
        epoch: 'one',
        expiresAt: sample.expiresAt,
        amounts: { shared: ids.length },
        target: [task, stage, item, head, ids]
      };
    };
    permit('aux', 'workspace:' + task, null, [supervisor]);
    permit(e.turn, issue, revision, e.first);
    publish();
    const held = w.reserve(e, 4, revision);
    assert.equal(held.hold.state, 'reserved');
    assert.ok(held.hold.admission.grant);
    const entry = () =>
      w.call('entry', {
        ...auth,
        supervisor,
        capacity: w.capacity(),
        ledger: w.task(e, 'continue')
      });
    const ticket = entry();
    const plan = h.ok(checked(ticket));
    const reply = h.t3.start(plan, 'main');
    const child = reply.childThreadId;
    h.ok(h.call('main', ['receipt', plan.assignment], reply));
    assert.equal(h.ok(h.accept(plan.assignment, child)).cwd, e.path);
    const receipt = {
      assignment: plan.assignment,
      task: reply.taskId,
      run: reply.childRunId,
      thread: child
    };
    w.call('receipt', {
      ...auth,
      supervisor,
      receipt,
      thread: h.t3.get(child)
    });
    assert.equal(local.enter(ticket, { ...read, deadline }), supervisor);
    const nested = (change: object = {}, dry = true) =>
      h.call(
        child,
        ['preflight', ...(dry ? ['--dry-run'] : [])],
        {
          ...selection,
          ...(e.turn === 'review'
            ? review
            : { use: 'refine', skill: 'refine-issue' }),
          task,
          run: supervisor,
          issue,
          attempt: e.first[0],
          nested: false,
          reviewed: revision,
          authorization: {
            run: task,
            current: true,
            issues: 'backlog',
            uses: [e.turn],
            until: deadline
          },
          ...change
        },
        { TITUSKIRCH_ASSIGNMENT: plan.assignment },
        e.path
      );
    const transfer = () => {
      assert.equal(h.ok(nested()).restricted, false);
      const admitted = held.launch();
      assert.equal(admitted.state, 'admitted');
      assert.equal(admitted.admission.grant, held.hold.admission.grant);
      assert.equal(admitted.used, e.used.starts + 1);
      return entry();
    };
    const resume = () => {
      if (h.t3.get(child).activeRunId)
        h.t3.change(child, { activeRunId: null });
      const activeRunId = receipt.run.replace(/:1$/, ':2');
      const thread = h.t3.change(child, {
        activeRunId,
        pendingBackgroundTasks: []
      });
      const entered = h.call(child, ['enter', plan.assignment]);
      assert.equal(entered.status, 0, entered.stderr);
      return thread;
    };
    const rows: Thread[] = [];
    const accepted: string[] = [];
    function complete<Result extends object>(
      who: typeof receipt,
      answer: Result
    ) {
      const run = h.t3.get(who.thread).activeRunId!;
      h.t3.say(who.thread, block(answer), run);
      const thread = h.t3.change(who.thread, {
        activeRunId: null,
        pendingBackgroundTasks: []
      });
      const status = {
        taskId: who.task,
        childThreadId: who.thread,
        status: 'completed',
        workState: 'result_available',
        latestTerminalStatus: 'completed',
        latestTerminalRunId: run,
        hasPendingChildRuns: false,
        hasPendingQuestion: false,
        pendingApproval: null
      };
      const checked = JSON.parse(
        execFileSync('sh', [loop, 'worker-result', who.assignment], {
          cwd: e.path,
          env: h.env,
          encoding: 'utf8',
          input: JSON.stringify({
            task: status,
            rows: [thread, ...rows].map((row) => ({
              ...row,
              waitingForInput: false
            }))
          })
        })
      );
      assert.deepEqual(checked, {
        state: 'result',
        task: who.task,
        run,
        result: answer
      });
      return { thread, status, result: checked.result };
    }
    const delegate = () => {
      const assignment = h.ok(nested({}, false));
      const id = assignment.assignment;
      const launched = h.t3.start(assignment, child);
      const thread = launched.childThreadId;
      h.ok(h.call(child, ['receipt', id], launched));
      assert.equal(h.ok(h.accept(id, thread)).reviewed, revision);
      h.t3.change(child, {
        activeRunId: null,
        pendingBackgroundTasks: [launched.taskId]
      });
      return () => {
        h.ok(h.call(thread, ['verdict', id, revision]));
        const answer = complete(
          {
            assignment: id,
            thread,
            task: launched.taskId,
            run: launched.childRunId
          },
          {
            ...verdict,
            branch: 'ai/1-review',
            pr:
              'https://github.com/' +
              e.repo.slice('github:'.length) +
              '/pull/2',
            head: revision,
            issue,
            assignment: id
          }
        );
        rows.push(answer.thread);
        const live = resume();
        h.ok(h.call(child, ['settle', id]));
        assert.equal(answer.result.outcome, 'accepted');
        accepted.push(answer.result.issue);
        return live;
      };
    };
    const finish = (change: object = {}, unused = false) => {
      const response = complete(
        receipt,
        local.visit('result', {
          entry: ticket,
          result: resultFor(e, plan.assignment, { accepted, ...change })
        })
      );
      h.ok(h.call('main', ['settle', plan.assignment]));
      local.release(supervisor);
      return {
        ...auth,
        ...w.clean,
        supervisor,
        ...response,
        ledger: w.settle(e, unused)
      };
    };
    return {
      e,
      receipt,
      nested,
      revision,
      entry,
      transfer,
      resume,
      finish,
      delegate
    };
  }
  return {
    w,
    h,
    start,
    auth,
    dispatch,
    holds: () =>
      db
        .prepare("SELECT id FROM holds WHERE NOT json_extract(data,'$.ended')")
        .all()
        .map((row) => row.id)
        .sort(),
    [Symbol.dispose]() {
      db.close();
      h[Symbol.dispose]();
      w[Symbol.dispose]();
    }
  };
}
