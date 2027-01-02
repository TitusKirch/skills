import { strict as assert } from 'node:assert';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { ROOT } from '../helpers.ts';
import {
  assignments,
  world,
  observed,
  completion,
  type limits,
  type Visit
} from './workspace.ts';

export type Ticket = Visit & {
  first: string[];
  turn: string;
  limits: typeof limits;
};
export function parallel(names: string[], slotLimit: number | null = 4) {
  const w = world(names);
  for (const [i, p] of w.pre.entries()) {
    Object.assign(p, {
      destination: 'destination-' + i,
      targets: ['tracker-' + i],
      after: []
    });
  }
  const plan = { ...w.preview, overlap: true, slotLimit };
  const clean = {
    reconciled: true,
    workers: [],
    locks: [],
    charges: [],
    commands: [],
    exited: true
  };
  const task = (e: Visit, op: string, ...args: string[]) =>
    JSON.parse(
      execFileSync(
        'sh',
        [join(ROOT, 'scripts/work-loop.sh'), 'task', op, e.task, ...args],
        {
          cwd: e.path,
          env: w.env,
          encoding: 'utf8'
        }
      )
    );
  const proof = (workers: string[], unused = false) =>
    JSON.stringify(
      workers.map((id) => ({
        id,
        state: unused ? 'noStart' : 'ended',
        proof: 'reconciled exit'
      }))
    );
  function capacity(available = 4) {
    const now = Math.floor(Date.now() / 1000);
    return { available, observedAt: now, expiresAt: now + 120 };
  }
  function dispatch(auth: object, i = 0, live: Visit[] = []) {
    return {
      ...w.dispatch(auth, i),
      first: [names[i] + '-child'],
      capacity: capacity(),
      live: Object.fromEntries(
        live.map((v) => {
          const { thread, receipt } = observed(v);
          return [v.supervisor, { ...thread, activeRunId: receipt.run }];
        })
      )
    };
  }
  function reserve(e: Ticket, available = 4, revision = 'revision') {
    const signal = capacity(available);
    const resources = {
      reconciled: true,
      deadline: e.deadline,
      needs: { cpu: 1, memory: 1, disk: 1, provider: 1 },
      telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal }
    };
    task(e, e.used.starts ? 'continue' : 'begin');
    const supervisor = task(
      e,
      'reserve',
      e.supervisor,
      JSON.stringify({
        ...resources,
        workers: [e.supervisor],
        item: 'workspace:' + e.task
      })
    );
    assert.equal(supervisor.state, 'reserved');
    const first = (workspace: 'hold' | 'transfer') =>
      task(
        e,
        'admit',
        e.first[0]!,
        e.turn,
        e.repo + '#1',
        revision,
        e.supervisor,
        '[]',
        JSON.stringify({
          ...resources,
          workers: e.first,
          workspace,
          needs: Object.fromEntries(
            Object.keys(resources.needs).map((k) => [k, e.first.length])
          )
        })
      );
    return {
      supervisor,
      hold: first('hold'),
      launch: () => first('transfer')
    };
  }
  function retire(e: Ticket, unused = false) {
    const child = e.first[0]!;
    return task(
      e,
      'finish',
      child,
      unused ? 'noStart' : 'complete',
      proof(e.first, unused)
    );
  }
  function settle(e: Ticket, unused = false) {
    retire(e, unused);
    return task(e, 'finish', e.supervisor, 'complete', proof([e.supervisor]));
  }
  function start(auth: object, e: Ticket) {
    const held = reserve(e);
    assert.equal(held.hold.state, 'reserved');
    const ledger = task(e, 'continue');
    assert.equal(ledger.used, 0);
    const { supervisor } = e;
    w.call('entry', { ...auth, supervisor, ledger });
    w.call('receipt', { ...auth, supervisor, ...observed(e) });
    const admitted = held.launch();
    assert.equal(admitted.state, 'admitted');
    assert.equal(admitted.used, 1);
    return admitted;
  }
  function done(auth: object, e: Ticket, change: object = {}, unused = false) {
    const wake = completion(e, change);
    assignments.get(wake.result.assignment)!.settled = 1;
    return { ...auth, ...clean, ...wake, ledger: settle(e, unused) };
  }
  return {
    ...w,
    plan,
    clean,
    reserve,
    task,
    capacity,
    start,
    retire,
    sequential: w.dispatch,
    dispatch,
    done,
    settle
  };
}
