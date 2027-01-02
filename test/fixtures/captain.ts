import assert from 'node:assert/strict';
import { execFile, execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { harness } from './t3.ts';
import { ROOT } from '../helpers.ts';

const captain = join(ROOT, 'skills/work/captain');
const indexArgs = ['-I', join(captain, 'templates/index.py')];
const run = { task: 'task-a', supervisor: 'lock-a' };

function index(cwd: string) {
  let version = 0;
  return (op: string, fields: object = {}) => {
    const reply = JSON.parse(
      execFileSync('python3', indexArgs, {
        cwd,
        input: JSON.stringify({
          ...run,
          version,
          op,
          ...fields
        }),
        encoding: 'utf8'
      })
    );
    version = reply.version;
    return reply;
  };
}

function watcher(
  h: ReturnType<typeof harness>,
  attempt: string,
  role = 'implement'
) {
  const skill =
    role === 'recover-ci' ? 'recover-ci-queue' : role + '-issue-queue';
  return {
    issue: 'queue:' + role,
    use: 'watch',
    skill,
    phase: 'drain',
    authorization: {
      ...h.selection().authorization,
      uses: ['watch'],
      issues: ['queue:' + role]
    },
    callers: [
      join(captain, 'REFERENCE.md'),
      join(captain, '..', skill, 'SKILL.md'),
      h.reference
    ],
    nested: role !== 'deliver',
    attempt
  };
}

function taskCommands({ clone, env }: ReturnType<typeof harness>) {
  const task = async (cwd: string, ...args: string[]) =>
    JSON.parse(
      (
        await promisify(execFile)(
          'sh',
          [join(ROOT, 'scripts/work-loop.sh'), 'task', ...args],
          { cwd, env }
        )
      ).stdout
    );

  function finish(id: string, assignment: string, outcome: string) {
    return task(
      clone,
      'finish',
      'task-a',
      id,
      outcome,
      JSON.stringify([{ id, state: 'ended', proof: assignment }])
    );
  }

  return { task, finish };
}

function reservation(id: string, fields: object = {}) {
  const now = Math.floor(Date.now() / 1000);
  const signal = { available: 3, observedAt: now, expiresAt: now + 60 };
  return JSON.stringify({
    workers: [id],
    deadline: now + 60,
    reconciled: true,
    needs: { cpu: 1, memory: 1, disk: 1, provider: 1 },
    telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal },
    ...fields
  });
}

export { index, indexArgs, run, taskCommands, reservation, watcher };

export function bind(send: ReturnType<typeof index>, role: string) {
  const owner = {
    role,
    thread: 'thread-' + role,
    attempt: 'watch-' + role,
    assignment: 'owner-' + role
  };
  assert.equal(send('start', owner).action, 'reserve');
  assert.equal(send('bind', owner).action, 'bound');
  return owner;
}
export function notice(
  from: string,
  to: string,
  outcome: string,
  evidence: object = {}
) {
  return {
    task: 'task-a',
    project: 'project-a',
    outcome,
    source: [from, 'thread-' + from, 'owner-' + from],
    recipient: [to, 'thread-' + to, 'owner-' + to],
    item: 'github:org/repo#7',
    revision: 'v1',
    ...evidence
  };
}
export function route(
  send: ReturnType<typeof index>,
  message: object,
  current = message
) {
  return send('route', { notice: message, current }).action;
}
