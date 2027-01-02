// A T3 Code with real thread records on disk. `t3` is the only process a script can call, so
// delegate_task and t3_thread_send are played by `start` and `send` with recorded reply shapes.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  copyFileSync,
  cpSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  realpathSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../helpers.ts';

export const worker = join(ROOT, 'skills/work/implement-issue');

export interface Thread {
  threadId: string;
  parentThreadId: string | null;
  relationshipToParent: string | null;
  createdBy: string;
  creationSource: string;
  projectId: string;
  environmentId?: string;
  movedTo?: { environmentId: string; threadId: string; label: string } | null;
  delegatedFrom?: {
    environmentId: string;
    threadId: string;
    title: string;
  } | null;
  worktreePath?: string;
  branch?: string;
  activeRunId: string | null;
  latestRunId?: string | null;
  status?: string;
  providerInstanceId: string;
  model: string;
  runtimeMode: string;
  pendingRequestCount: number;
  pendingBackgroundTasks?: string[];
  updatedAt: string;
}
interface Launch {
  assignment: string;
  tool: string;
  // Exactly what the agent passes on.
  arguments: Record<string, any>;
}
export interface Reply {
  taskId: string;
  childThreadId: string;
  childRunId: string;
}

/** Install the `t3` command and return the server behind it. */
export function server(bin: string, home: string) {
  const store = join(home, 't3-threads');
  mkdirSync(store);
  writeFileSync(
    join(bin, 't3'),
    `#!/bin/sh
[ "$1" = thread ] || exit 9
file="${store}/$(printf %s "$3" | tr -c 'A-Za-z0-9\\n' _)"
if [ -f "$file.$2.next" ]; then
  mv "$file.$2.next" "$(cat "$file.$2.path")" || exit 1
fi
case $2 in
  show) [ -f "$file" ] || { echo "Thread $3 is no longer available." >&2; exit 1; }; exec cat "$file" ;;
  configure) exec cat "$file.options" ;;
esac
exit 9
`,
    { mode: 0o700 }
  );
  const file = (id: string) => join(store, id.replaceAll(/[^A-Za-z0-9]/g, '_'));
  // Change an external input while the next T3 read is in flight, without a timer.
  function replaceDuring(
    id: string,
    command: 'show' | 'configure',
    path: string,
    contents: string
  ) {
    const key = file(id) + '.' + command;
    writeFileSync(key + '.path', path);
    writeFileSync(key + '.next', contents, { mode: 0o600 });
  }
  const messages = new Map<string, object[]>();
  const threads = new Map<string, Thread>();
  let next = 0;
  function put(thread: Thread, options?: object[]) {
    if (thread.activeRunId) thread.latestRunId = thread.activeRunId;
    threads.set(thread.threadId, thread);
    writeFileSync(
      file(thread.threadId),
      JSON.stringify({
        thread,
        messages: messages.get(thread.threadId) ?? [],
        error: null
      })
    );
    if (options)
      writeFileSync(
        file(thread.threadId) + '.options',
        JSON.stringify({
          instanceId: thread.providerInstanceId,
          model: thread.model,
          options
        })
      );
    return thread;
  }
  const change = (id: string, values: Partial<Thread>) => {
    const status = values.activeRunId ? 'running' : 'completed';
    const moved = 'activeRunId' in values ? { status } : {};
    return put({ ...threads.get(id)!, ...moved, ...values });
  };
  const say = (id: string, text: string, run?: string) => {
    const thread = threads.get(id)!;
    messages.set(id, [
      ...(messages.get(id) ?? []),
      { role: 'assistant', runId: run ?? thread.activeRunId, text }
    ]);
    put(thread);
  };
  const root = (id: string, values: Partial<Thread> = {}) =>
    put(
      {
        threadId: id,
        parentThreadId: null,
        relationshipToParent: null,
        createdBy: 'user',
        creationSource: 'web',
        projectId: 'project-a',
        activeRunId: `run:thread:${id}:ordinal:1`,
        status: 'running',
        providerInstanceId: 'claudeAgent',
        model: 'claude-opus-5-6',
        runtimeMode: 'full-access',
        pendingRequestCount: 0,
        updatedAt: new Date().toISOString(),
        ...values
      },
      []
    );
  /** What delegate_task does with the arguments the guard printed. */
  function start(launch: Launch, parent: string, linked?: string): Reply {
    assert.equal(launch.tool, 'delegate_task');
    const { target, clientRequestId, mode, isolation } = launch.arguments;
    assert.equal(mode, 'async');
    assert.ok(['shared', 'worktree'].includes(isolation));
    assert.ok(!('runtimeMode' in launch.arguments));
    const id = `thread:delegated-task:command%3Amcp%3A${++next}%3A${clientRequestId}`;
    const owner = threads.get(parent)!;
    const project = linked ?? owner.worktreePath!;
    const branch = 't3/child-' + next;
    const worktreePath = join(home, 'child-' + next);
    const isolated = isolation === 'worktree';
    if (isolated)
      execFileSync('git', [
        '-C',
        project,
        'worktree',
        'add',
        '-qb',
        branch,
        worktreePath
      ]);
    put(
      {
        ...owner,
        ...(linked
          ? {
              projectId: target.projectId,
              environmentId: target.environmentId,
              worktreePath: project
            }
          : {}),
        ...(isolated ? { branch, worktreePath } : {}),
        threadId: id,
        parentThreadId: parent,
        relationshipToParent: 'subagent',
        createdBy: 'agent',
        creationSource: 'mcp',
        activeRunId: `run:${id}:ordinal:1`,
        status: 'running',
        providerInstanceId: target.providerInstanceId,
        model: target.model
      },
      Object.entries(target.options).map(([key, value]) => ({ id: key, value }))
    );
    return {
      taskId: `node:${id}`,
      childThreadId: id,
      childRunId: `run:${id}:ordinal:1`
    };
  }
  /** What t3_thread_send does for a finished child: a new task and run on the same thread. */
  function send(launch: Launch) {
    assert.equal(launch.tool, 't3_thread_send');
    const { threadId, mode } = launch.arguments;
    assert.equal(mode, 'queue');
    const runId = `run:${threadId}:ordinal:${++next + 10}`;
    change(threadId, { activeRunId: runId });
    return {
      threadId,
      runId,
      taskId: `node:send:${next}`,
      delivery: 'started'
    };
  }
  return {
    change,
    replaceDuring,
    changeDuringConfigure: (id: string, patch: Partial<Thread>) =>
      replaceDuring(
        id,
        'configure',
        file(id),
        JSON.stringify({ thread: { ...threads.get(id), ...patch } })
      ),
    get: (id: string) => threads.get(id)!,
    root,
    say,
    send,
    start
  };
}

export const authorization = {
  run: 'task-a',
  issues: 'backlog' as 'backlog' | string[],
  uses: ['implement', 'review', 'refine', 'design', 'maintenance'],
  current: true,
  until: null as number | null
};
export const signIn = {
  login: 'chatgpt',
  account: 'digest-a',
  overrides: [] as string[],
  overage: 'unseen'
};
export type Approval = typeof approval;
/** What the operator agreed to for one paid route. */
export const approval = {
  id: 'approval-a',
  provider: 'codex',
  instance: 'codex',
  account: signIn.account,
  billing: 'api',
  uses: ['implement', 'review'],
  limit: 'none' as string | { starts: number },
  message: 'message-7'
};
export const issue = 'github:org/project#825';

/** One coordinating clone with a coordinator thread and the installed guard. */
export function harness(provider = worker) {
  const scratch = mkdtempDisposableSync(join(tmpdir(), 't3 work '));
  const base = realpathSync(scratch.path);
  const [bin, clone, home, launch] = ['bin', 'clone', 'home', 'launch'].map(
    (name) => {
      mkdirSync(join(base, name), { mode: 0o700 });
      return join(base, name);
    }
  ) as [string, string, string, string];
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@example.org', ...args],
      { cwd, encoding: 'utf8' }
    ).trim();
  const seed = (cwd: string) => {
    git(cwd, 'init', '-q', '-b', 'main');
    writeFileSync(join(cwd, 'file.txt'), 'one\n');
    git(cwd, 'add', '.');
    git(cwd, 'commit', '-q', '-m', 'seed');
  };
  seed(clone);
  // The folder T3 Code starts the client in. A worktree shares the clone and nothing else.
  git(clone, 'worktree', 'add', '-q', '--detach', launch);
  const registry = join(base, 'registry');
  if (provider === 'linked') {
    mkdirSync(registry);
    for (const [name, source] of [
      ['implement-issue', worker],
      ['tituskirch-skills-core', join(ROOT, 'cores/tituskirch-skills-core')]
    ] as const) {
      const installed = join(base, name, 'install');
      cpSync(source, installed, { recursive: true });
      symlinkSync(installed, join(registry, name));
    }
    provider = realpathSync(join(registry, 'implement-issue'));
  }
  let guard = join(provider, 'templates/worker-guard.py');
  if (provider === worker) {
    // The real resolver has its own tests. This one answers from `resolved`.
    const skill = join(base, 'skill');
    mkdirSync(join(skill, 'templates'), { recursive: true });
    copyFileSync(
      join(worker, 'COORDINATION.md'),
      join(skill, 'COORDINATION.md')
    );
    copyFileSync(guard, join(skill, 'templates/worker-guard.py'));
    for (const helper of ['work-loop.sh', 'worklock.sh'])
      copyFileSync(
        join(ROOT, 'scripts', helper),
        join(skill, 'templates', helper)
      );
    writeFileSync(
      join(skill, 'templates/check-dependencies.sh'),
      '[ "$2" = --core-only=4 ] || echo bound\n'
    );
    writeFileSync(
      join(skill, 'templates/resolve-config.sh'),
      `case $1 in --project) printf '%s\\n' "\${resolved-{\\"mode\\":\\"ordinary\\"\\}}" ;; esac\n`
    );
    guard = join(skill, 'templates/worker-guard.py');
  }
  const reference = join(guard, '../../COORDINATION.md');
  const t3 = server(bin, home);
  t3.root('main', { worktreePath: launch });
  const env = {
    PATH: bin + ':' + process.env.PATH,
    HOME: home,
    XDG_STATE_HOME: join(home, 'state')
  };
  // Set just the guard's wall clock, leaving subprocess timeouts and the ledgers live.
  let clock: string[] = [];
  function guardTime(now: number) {
    clock = [
      '-c',
      `
import runpy, sys, time
sys.argv.pop(0)
time.time = lambda: ${now}
runpy.run_path(sys.argv[0], run_name="__main__")
`
    ];
  }
  function call(
    thread: string,
    args: string[],
    input?: unknown,
    vars: Record<string, string | undefined> = {},
    cwd = t3.get(thread)?.worktreePath ?? clone
  ) {
    return spawnSync('python3', ['-I', ...clock, guard, ...args], {
      cwd,
      encoding: 'utf8',
      env: {
        ...env,
        T3CODE_THREAD_ID: thread,
        TITUSKIRCH_SKILLS_UNATTENDED: '1',
        ...vars
      },
      input: input === undefined ? '' : JSON.stringify(input)
    });
  }
  const selection = (change: Record<string, unknown> = {}) => ({
    task: authorization.run,
    issue,
    run: 'drain-a',
    attempt: 'attempt-a',
    use: 'implement',
    authorization,
    callers: [reference],
    driver: 'codex',
    instance: 'codex',
    model: 'gpt-6.3-astra',
    effort: 'high',
    catalog: ['gpt-6.3-astra', 'gpt-6.2-sol'],
    capability: true,
    effortSupported: true,
    billing: 'subscription',
    signIn,
    paid: null as Approval | null,
    worktree: {
      supported: true,
      projectId: 'project-a',
      base: git(launch, 'rev-parse', 'HEAD')
    },
    checkout: clone,
    launch,
    skill: 'implement-issue',
    // Text built in a shell ends with a line break.
    prompt: 'Work issue 825.\n',
    ref: '825',
    ...change
  });
  const claude = {
    driver: 'claudeAgent',
    instance: 'claudeAgent',
    signIn: { ...signIn, login: 'claude.ai' },
    model: 'claude-opus-5-6',
    catalog: ['claude-opus-5-6', 'claude-sonnet-5-6']
  };
  const ok = (r: ReturnType<typeof call>) => {
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  };
  const held = (r: ReturnType<typeof call>, why = /^Hold: /) => {
    assert.equal(r.status, 1, r.stdout);
    assert.match(r.stderr, why);
    assert.equal(r.stdout, '');
  };
  const preflight = (
    change = {},
    thread = 'main',
    vars: Record<string, string | undefined> = {},
    cwd = clone
  ): Launch =>
    ok(call(thread, ['preflight'], selection(change), vars, cwd)) as Launch;
  /** The whole start with both keys. */
  function begin(change = {}, thread = 'main', vars = {}, cwd = clone) {
    const plan = preflight(change, thread, vars, cwd);
    const reply = t3.start(plan, thread);
    ok(call(thread, ['receipt', plan.assignment], reply));
    return { ...plan, reply, id: plan.assignment, child: reply.childThreadId };
  }
  const accept = (id: string, thread: string, wait = '0') =>
    call(thread, ['accept', id, wait]);
  const record = (id: string) =>
    JSON.parse(
      readFileSync(
        join(env.XDG_STATE_HOME, 'tituskirch-worker-guard', id + '.json'),
        'utf8'
      )
    );
  return {
    accept,
    base,
    begin,
    call,
    claude,
    clone,
    env,
    git,
    guard,
    guardTime,
    held,
    launch,
    ok,
    preflight,
    record,
    reference,
    registry,
    seed,
    selection,
    t3,
    [Symbol.dispose]: () => scratch.remove()
  };
}

type Harness = ReturnType<typeof harness>;
export const item = (n: number) => ({ issue: `github:org/project#${n}` });
export const api = {
  ...signIn,
  login: 'api_key',
  overrides: ['OPENAI_API_KEY']
};
export const paid = { billing: 'api', signIn: api, paid: approval };
export const dry = (h: Harness, change = {}, thread = 'main', vars = {}) =>
  h.call(thread, ['preflight', '--dry-run'], h.selection(change), vars);

/** A worker that may start its own, accepted and ready to do so. */
export function parent(h: Harness, change = {}) {
  const w = h.begin({
    ...item(900),
    attempt: 'parent',
    nested: true,
    ...change
  });
  h.ok(h.accept(w.id, w.child));
  const vars = { TITUSKIRCH_ASSIGNMENT: w.id };
  return { ...w, dry: (change = {}) => dry(h, change, w.child, vars), vars };
}

export function pendingWriter(h: Harness) {
  const watcher = parent(h, {
    use: 'watch',
    skill: 'implement-issue-queue',
    issue: 'queue:implement',
    phase: 'drain',
    authorization: { ...h.selection().authorization, uses: ['watch'] }
  });
  const plan = h.preflight({}, watcher.child, watcher.vars);
  const id = plan.assignment;
  const revoke = (assignment: string) =>
    h.ok(h.call('main', ['revoke-assignment', assignment]));
  const loseWatcher = () => {
    revoke(watcher.id);
    h.t3.change(watcher.child, { activeRunId: null, status: 'cancelled' });
  };
  const recover = (change = {}, caller = 'main', vars = {}) =>
    h.call(
      caller,
      ['settle', id],
      {
        watcher: watcher.id,
        task: h.selection().task,
        reconciled: true,
        survivors: [],
        proof: 'exit-record',
        ...change
      },
      vars
    );
  return { watcher, plan, id, revoke, loseWatcher, recover };
}

export function checkSettlementConflict(
  change: (path: string, run: string) => Partial<Thread>,
  removeCheckout = false
) {
  using h = harness();
  const { watcher, plan, id, revoke, loseWatcher, recover } = pendingWriter(h);
  const reply = h.t3.start(plan, watcher.child);
  const child = reply.childThreadId;
  h.held(h.accept(id, child), /no launch receipt/);
  revoke(id);
  loseWatcher();
  const exit = h.t3.change(child, {
    activeRunId: null,
    status: 'cancelled',
    pendingBackgroundTasks: []
  });
  h.ok(h.call('main', ['receipt', id], reply));
  h.ok(recover());
  h.ok(h.call('main', ['settle', watcher.id]));
  h.ok(recover());
  h.ok(dry(h, { attempt: 'retry' }));

  if (removeCheckout) {
    h.git(h.clone, 'worktree', 'remove', exit.worktreePath!);
    h.held(recover(), /checkout moved/);
    h.ok(dry(h, { attempt: 'retry' }));
  }
  h.t3.change(child, change(h.launch, reply.childRunId));
  h.held(recover(), /conflict/);
  const checkHold = () => {
    const rows = h.ok(h.call('main', ['status'])).assignments;
    assert.equal(rows.length, 1);
    assert.equal(rows[0].id, id);
    assert.ok(rows[0].conflict);
    assert.ok(rows[0].revoked);
    assert.equal(rows[0].cwd, exit.worktreePath);
    h.held(dry(h, { attempt: 'retry' }), /unresolved/);
    h.held(
      h.call('main', ['preflight'], h.selection({ attempt: 'retry' })),
      /unresolved/
    );
    h.held(h.call(child, ['enter', id], undefined, {}, h.clone), /revoked/);
  };
  checkHold();
  h.t3.change(child, exit);
  h.t3.change('main', { activeRunId: 'resumed' });
  h.held(recover(), /conflict/);
  checkHold();
}
