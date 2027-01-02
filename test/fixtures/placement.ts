// The transport is simulated. Git, issue locks and both capacity owners are real.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdirSync, readFileSync, statSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from '../helpers.ts';
import { dry, harness, issue, signIn } from './t3.ts';

export const hash = (s: Buffer | string) =>
  createHash('sha256').update(s).digest('hex');

function physical(h: ReturnType<typeof harness>, cwd: string) {
  return [
    cwd,
    h.git(cwd, 'rev-parse', '--path-format=absolute', '--git-common-dir'),
    h.git(cwd, 'rev-parse', '--absolute-git-dir')
  ].map((path) => {
    const { dev, ino } = statSync(path);
    return [dev, ino];
  });
}

export function linked(provider?: string) {
  const h = harness(provider);
  const source = h.selection();
  const origin = 'https://github.com/org/project.git';
  h.git(h.clone, 'remote', 'add', 'origin', origin);
  const target = join(h.base, 'target');
  h.git(h.clone, 'clone', '-q', '--no-local', h.clone, target);
  h.git(target, 'remote', 'set-url', 'origin', origin);
  const now = Math.floor(Date.now() / 1000);
  const inputs = {
    toolchain: hash('node 26'),
    instructions: hash('root instructions'),
    skills: hash('checked bindings'),
    state: null as string | null
  };
  const identity = {
    ...inputs,
    head: source.worktree.base,
    origin: hash(origin),
    guard: hash(readFileSync(h.guard)),
    mode: 'full-access',
    driver: source.driver,
    instance: source.instance,
    model: source.model,
    effort: source.effort,
    billing: source.billing,
    signIn
  };
  const offer = {
    environmentId: 'west',
    projectId: 'west-project',
    identity,
    observedAt: now,
    expiresAt: now + 300,
    linked: true,
    authorized: true,
    available: true,
    explicit: true,
    manualOnly: false,
    start: issue,
    isolation: 'worktree',
    common: 'isolated',
    checkout: target,
    anchor: physical(h, target),
    trees: [target]
  };
  const placement = {
    ...inputs,
    revision: 'edit-7',
    allowed: ['west'],
    pin: null as string | null,
    review: 'reviewed identity and transfer contract',
    common: hash('coordinator common directory'),
    exception: 'west',
    targets: [offer]
  };
  const preview = (patch = {}) =>
    h.ok(dry(h, { placement: { ...placement, ...patch } })).placement;
  function sharedCheckout() {
    Object.assign(offer, {
      common: placement.common,
      checkout: h.clone,
      trees: [h.clone, h.launch],
      anchor: physical(h, h.clone)
    });
  }
  return { ...h, source, target, offer, placement, preview, sharedCheckout };
}

export type Linked = ReturnType<typeof linked>;

export function resources(cpu = 1, provider = 1) {
  const now = Math.floor(Date.now() / 1000);
  const signal = { observedAt: now, expiresAt: now + 300, available: 1 };
  return {
    deadline: now + 300,
    reconciled: true,
    ready: [],
    needs: { cpu, memory: 1, disk: 1, provider },
    telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal }
  };
}

/** Project fresh authority into the guard vault. A real adapter must read both
 * owners live and fail closed on disconnect, including on the worker side. */
export function granted(
  h: Linked,
  patch = {},
  lease: string | null = '701',
  watcher?: { child: string; vars: Record<string, string> }
) {
  const request = h.selection({ attempt: '1-1-12345678', ...patch });
  const owner = watcher?.child ?? 'main';
  const vars = watcher?.vars ?? { TITUSKIRCH_RUNTIME_SCOPES: h.registry };
  const selection = { ...request, placement: h.placement };
  const { task, attempt, run, use, ref, issue: item } = request;
  const { placement } = h.ok(
    h.call(owner, ['preflight', '--dry-run'], selection, vars)
  );
  const remote = join(h.base, 'target-state');
  const vault = join(h.env.XDG_STATE_HOME, 'tituskirch-worker-guard');
  const raw = (cwd: string, ...args: string[]) =>
    spawnSync(
      'sh',
      [
        join(ROOT, 'scripts/work-loop.sh'),
        'task',
        args[0]!,
        task,
        ...args.slice(1)
      ],
      {
        cwd,
        env: cwd === h.target ? { ...h.env, XDG_STATE_HOME: remote } : h.env,
        encoding: 'utf8'
      }
    );
  const loop = (cwd: string, ...args: string[]) => h.ok(raw(cwd, ...args));
  const lock = (op: string, ...args: string[]) =>
    spawnSync(
      'sh',
      [join(ROOT, 'scripts/worklock.sh'), op, use + ':' + ref, ...args],
      { cwd: h.clone, env: h.env, encoding: 'utf8' }
    );
  assert.equal(lock('acquire', attempt, ref).status, 0);
  if (lease) assert.equal(lock('heartbeat', attempt, ref, lease).status, 0);
  const effort = (op: string, input?: object) =>
    h.ok(
      spawnSync(
        'sh',
        [join(ROOT, 'scripts/work-loop.sh'), 'effort', op, item],
        {
          cwd: h.clone,
          env: h.env,
          encoding: 'utf8',
          input: JSON.stringify(input)
        }
      )
    );
  const worker = 'codex:' + request.model + '@' + request.effort;
  const action = { id: attempt, station: use, kind: 'start', worker };
  assert.equal(
    effort('reserve', { actions: [action] }).entries[0].state,
    'reserved'
  );
  for (const dir of [h.clone, h.target]) loop(dir, 'begin', '1');
  const held = loop(
    h.target,
    'reserve',
    attempt,
    JSON.stringify({
      ...resources(1, 0),
      checks: [attempt],
      item: placement.binding,
      placement: placement.binding
    })
  );
  assert.equal(held.state, 'reserved');
  const charge = loop(
    h.clone,
    'admit',
    attempt,
    use,
    item,
    h.placement.revision,
    run,
    '[]',
    JSON.stringify({
      ...resources(),
      workers: [attempt],
      placement: held.admission
    })
  );
  assert.equal(charge.state, 'admitted');
  let prepared: object | null = null;
  const refresh = () => {
    const status = lock('judge');
    const owner = Object.fromEntries(
      status.stdout
        .trim()
        .split('\n')
        .slice(1)
        .map((s) => s.split('='))
    );
    return {
      current: status.status === 10,
      eligible: true,
      paused: false,
      stopped: false,
      owner,
      lease,
      binding: placement.binding,
      identity: h.offer.identity,
      effort: effort('status').entries[0],
      task,
      admission: loop(h.clone, 'continue').outstanding[0],
      grant: loop(h.target, 'continue').outstanding[0],
      observedAt: h.offer.observedAt,
      expiresAt: h.offer.expiresAt,
      prepared
    };
  };
  const initial = refresh();
  const duringShow = (child: string, extra: object) =>
    h.t3.replaceDuring(
      child,
      'show',
      join(vault, placement.binding + '.placement'),
      JSON.stringify({ ...initial, prepared, ...extra })
    );
  const publish = (extra = {}, source = initial) => {
    const evidence = { ...source, prepared, ...extra };
    for (const dir of [vault, join(remote, 'tituskirch-worker-guard')]) {
      mkdirSync(dir, { recursive: true, mode: 0o700 });
      writeFileSync(
        join(dir, placement.binding + '.placement'),
        JSON.stringify(evidence),
        { mode: 0o600 }
      );
    }
  };
  const dispatch = (change = {}) =>
    h.call(
      owner,
      ['preflight'],
      { ...selection, selected: placement.binding, ...change },
      vars
    );
  function launch() {
    publish();
    const plan = h.ok(dispatch());
    const reply = h.t3.start(plan, owner, h.offer.checkout);
    const child = reply.childThreadId;
    const cwd = h.t3.get(child).worktreePath!;
    assert.equal(h.git(cwd, 'status', '--porcelain'), '');
    const tree = { head: h.git(cwd, 'rev-parse', 'HEAD'), dirty: {} };
    prepared = { ...reply, cwd, place: physical(h, cwd), tree };
    publish();
    return { ...plan, id: plan.assignment, reply, child, cwd };
  }
  return {
    attempt,
    placement,
    raw,
    loop,
    publish,
    duringShow,
    refresh,
    dispatch,
    vault,
    lock,
    launch
  };
}
