import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import {
  mkdirSync,
  mkdtempDisposableSync,
  realpathSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../helpers.ts';

export const program = join(
  ROOT,
  'skills/work/supervise-workspace/templates/workspace.py'
);
export const used = { starts: 0, seconds: 0, upkeep: 0 };
export const t3 = { environment: 'env-a', project: 'project-a' };
export const limits = { starts: 10, seconds: 14400 };
export function world(names = ['work']) {
  const tmp = mkdtempDisposableSync(join(tmpdir(), 'workspace '));
  const home = realpathSync(tmp.path),
    cwd = join(home, 'roots'),
    bin = join(home, 'bin');
  mkdirSync(cwd);
  mkdirSync(bin);
  const env = {
    ...process.env,
    HOME: home,
    XDG_STATE_HOME: join(home, 'state'),
    PATH: bin + ':' + process.env.PATH,
    GIT_CONFIG_NOSYSTEM: '1'
  };
  const rows = names.map((repo) => {
    const localPath = join(cwd, repo);
    mkdirSync(localPath);
    const git = (...args: string[]) =>
      execFileSync('git', args, { cwd: localPath, env });
    git('init', '-qb', 'dev');
    git('remote', 'add', 'origin', `git@github.com:team/${repo}.git`);
    return { forge: 'github', owner: 'team', repo, localPath };
  });
  const provider = join(home, 'SKILL.md');
  writeFileSync(
    provider,
    '---\nname: forgemap\ndescription: Find repositories.\n---\nUse the CLI.\n'
  );
  writeFileSync(
    join(bin, 'forgemap'),
    '#!/bin/sh\nprintf "%s\\n" "$ROWS"\nexit "$CODE"\n',
    { mode: 0o700 }
  );
  function list(code = 0) {
    const r = spawnSync('forgemap', ['list', '--format', 'json'], {
      encoding: 'utf8',
      cwd,
      env: { ...env, ROWS: JSON.stringify(rows), CODE: String(code) }
    });
    return {
      status: r.status,
      complete: r.status === 0,
      rows: JSON.parse(r.stdout)
    };
  }
  const source = {
    plan: `external\tforgemap\t${provider}\tchecked\tsupervise-workspace -> forgemap\t-`,
    config: 'verified configuration',
    hosts: { github: ['github.com'] },
    listing: list(),
    tags: Object.fromEntries(
      rows.map(({ localPath: path }) => [
        path,
        { status: 0, path, frozen: false }
      ])
    )
  };
  const until = Math.floor(Date.now() / 1000) + 3600;
  const pre = rows.map(({ repo }) => ({
    v: 1,
    repo: 'github:team/' + repo,
    destination: 'd'.repeat(64),
    binding: 'b'.repeat(64),
    tracker: 'local',
    participates: true,
    limits,
    used,
    sources: { review: 0, implement: 1, refine: 0, handoffs: 0, pending: 0 },
    approvals: 0,
    blockers: [],
    evidence: ['live'],
    outcome: 'start',
    reason: 'work waiting',
    next: 'implement'
  }));
  const client = {
    provider: 'codex',
    model: 'included',
    effort: 'medium',
    billing: 'subscription'
  };
  const choices = rows.map(({ localPath }, i) => ({
    path: localPath,
    selection: 'include',
    actions: ['implement'],
    clients: [client],
    merges: [],
    pre: pre[i]
  }));
  const preview = { source, choices, until, t3 };
  function call(cmd: string, input: unknown, expected = true, dir = cwd) {
    const vault = join(home, 'state/tituskirch-worker-guard');
    mkdirSync(vault, { recursive: true, mode: 0o700 });
    for (const [id, record] of assignments)
      if (typeof record.cwd === 'string' && record.cwd.startsWith(home + '/'))
        writeFileSync(join(vault, id + '.json'), JSON.stringify(record), {
          mode: 0o600
        });
    const r = spawnSync('python3', ['-I', program, cmd], {
      env,
      cwd: dir,
      input: JSON.stringify(input),
      encoding: 'utf8'
    });
    if (!expected) {
      assert.notEqual(r.status, 0, cmd + ' ' + r.stdout);
      assert.equal(r.stdout, '');
      return r.stderr;
    }
    assert.equal(r.status, 0, cmd + ' ' + r.stderr);
    return JSON.parse(r.stdout);
  }
  function rehearsal() {
    const path = join(home, 'coordinator');
    execFileSync('git', ['init', '-qb', 'dev', path], { cwd, env });
    return { path, client, seconds: 600 };
  }
  function confirm(plan: object = preview) {
    const { token } = call('preview', plan);
    const { run } = call('confirm', {
      ...plan,
      token,
      operator: true,
      authority: 'approved scope'
    });
    return { run, t3, authority: 'approved scope' };
  }
  function dispatch(auth: object, i = 0) {
    return {
      ...auth,
      source,
      pre: pre[i],
      repo: pre[i]!.repo,
      launcher: 'main',
      reconciled: true,
      client
    };
  }
  return {
    cwd,
    home,
    env,
    bin,
    provider,
    rows,
    source,
    list,
    pre,
    choices,
    preview,
    call,
    confirm,
    rehearsal,
    dispatch,
    client,
    [Symbol.dispose]() {
      tmp[Symbol.dispose]();
    }
  };
}

export type Visit = {
  workspace: string;
  repo: string;
  task: string;
  supervisor: string;
  path: string;
  launcher: string;
  deadline: number;
  started: number;
  kind: string;
  used: typeof used;
};
// Every start the guard would have stored. `call` puts them where the coordinator looks.
export const assignments = new Map<string, Record<string, unknown>>();
// What the guard's receipt, t3 thread show and task_status say about a finished visit.
export function observed(e: Visit, thread = 'thread:visit:' + e.supervisor) {
  const receipt = {
    assignment: createHash('sha256').update(thread).digest('hex').slice(0, 24),
    task: 'node:' + thread,
    run: `run:${thread}:ordinal:1`,
    thread
  };
  const { assignment: id, ...started } = receipt;
  assignments.set(id, {
    id,
    receipt: started,
    task: e.workspace,
    run: e.task,
    issue: e.task,
    attempt: e.supervisor,
    use: e.kind,
    cwd: e.path,
    parent: e.launcher,
    accepted: 1,
    revoked: null
  });
  return {
    receipt,
    thread: {
      threadId: thread,
      parentThreadId: e.launcher,
      relationshipToParent: 'subagent',
      projectId: t3.project,
      activeRunId: null as string | null,
      latestRunId: receipt.run
    },
    status: {
      taskId: receipt.task,
      childThreadId: thread,
      status: 'completed',
      workState: 'result_available',
      latestTerminalStatus: 'completed',
      latestTerminalRunId: receipt.run,
      hasPendingChildRuns: false
    }
  };
}
export function resultFor(e: Visit, assignment: string, over: object = {}) {
  const { repo, workspace, supervisor, task } = e;
  return {
    assignment,
    repo,
    workspace,
    supervisor,
    task,
    v: 1,
    complete: true,
    outcome: 'quiet',
    reason: 'complete',
    decisions: [],
    evidence: ['receipt'],
    remaining: [],
    active: [],
    unresolved: [],
    accepted: [],
    merged: [],
    queued: [],
    unpublished: [],
    approvals: 0,
    used: { ...e.used, starts: e.used.starts + 1, seconds: e.used.seconds + 1 },
    ...over
  };
}
export function completion(e: Visit, over: object = {}) {
  const { thread, status, receipt } = observed(e);
  return {
    thread,
    status,
    supervisor: e.supervisor,
    reconciled: true,
    workers: [],
    locks: [],
    charges: [],
    result: resultFor(e, receipt.assignment, over)
  };
}
