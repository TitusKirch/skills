import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, it } from 'node:test';

import {
  after as revised,
  before,
  type Wait
} from './fixtures/supervisor-wait.ts';
import { ROOT, checkoutRuntime, copyStandalone } from './helpers.ts';

type Candidate = {
  stage?: string;
  writes?: string[];
  priority?: number;
  target?: string;
  partial?: boolean;
  ref: string;
  mutex?: string[];
  wait?: { reason: string; until: string; wakeAt?: number };
  slots?: number;
  needs?: Partial<Record<Resource, number>>;
  pools?: Partial<Record<Resource, string>>;
};

const resources = ['cpu', 'memory', 'disk', 'provider'] as const;
type Resource = (typeof resources)[number];
type Signal = {
  available?: number | 'unreported';
  failed?: boolean;
  observedAt: number;
  expiresAt: number;
  retryAt?: number;
  weeklyRemainingPercent?: number;
  verified?: string[];
  overlap?: object;
};

type Attempt = {
  stage?: string;
  writes?: string[];
  ref: string;
  mutex?: string[];
  state: 'starting' | 'live' | 'unresolved' | 'ended' | 'noStart';
  priorDrain?: true;
  pools?: Candidate['pools'];
  slots?: number;
  needs?: Candidate['needs'];
};

type Snapshot = {
  queue?: string;
  branch?: string;
  bypassed?: string[];
  pulls?: (Candidate & { owner?: string; draft?: boolean })[];
  slotLimit?: number;
  throttle?: { retryAt: number; manual: boolean; probe?: string | null };
  throttles?: Record<string, { retryAt: number; manual: boolean }>;
  cap: number | null;
  deadline?: number;
  wakeAt?: number;
  scope: string[] | null;
  candidates: Candidate[];
  attempts: Attempt[];
  stopped?: string;
  reconciled?: boolean;
  now?: number;
  telemetry?: Partial<Record<Resource, Signal | Record<string, Signal>>>;
};

const installs = mkdtempSync(join(tmpdir(), 'admission-'));
const parity = new Map<string, () => void>();
after(() => {
  try {
    for (const check of parity.values()) check();
  } finally {
    rmSync(installs, { recursive: true, force: true });
  }
});
const installed = new Set<string>();

function admission(snapshot: Snapshot, queue: string) {
  const budget = { ...adaptive([]), ...snapshot };
  const demand = (row: Candidate) => ({
    needs:
      row.slots === 2 ? { cpu: 2, memory: 2, disk: 2, provider: 2 } : needs,
    ...row
  });
  const input = JSON.stringify({
    ...budget,
    candidates: snapshot.candidates.map(demand),
    attempts: snapshot.attempts.map(demand)
  });
  const run = (skill: string, env: NodeJS.ProcessEnv) => {
    const script = join(skill, 'templates/work-loop.sh');
    const result = spawnSync('sh', [script, 'admit'], {
      input,
      encoding: 'utf8',
      env
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };

  // Every snapshot goes through a real installed helper. Check each outcome
  // through the shared entry point too, without rediscovering its dependencies
  // for every step of the same queue's long replay.
  const standalone = join(installs, queue);
  if (!installed.has(queue)) {
    copyStandalone(`work/${queue}`, standalone);
    installed.add(queue);
  }
  const decision = run(standalone, process.env);
  const key = JSON.stringify([
    queue,
    snapshot.queue,
    decision.action,
    decision.bypassed,
    decision.unknown
  ]);
  if (!parity.has(key))
    parity.set(key, () => {
      const shared = join(ROOT, 'skills/work', queue);
      assert.deepEqual(
        run(shared, { ...process.env, ...checkoutRuntime(shared) }),
        decision
      );
    });
  return decision;
}

const implement = 'implement-issue-queue';
const review = 'review-issue-queue';
const refine = 'refine-issue-queue';

const needs = { cpu: 1, memory: 1, disk: 1, provider: 1 };
const signal = { available: 2, observedAt: 0, expiresAt: 20 };
const verified = ['adapter', 'account', 'scope', 'slots'];
const overlap = { verified, slots: 1, observedAt: 0, expiresAt: 20 };

function adaptive(candidates: Candidate[]): Snapshot {
  return {
    cap: 6,
    scope: null,
    candidates,
    attempts: [],
    deadline: 120,
    reconciled: true,
    now: 0,
    telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal }
  };
}

it('keeps implementation overlap predictions within the queue that won the turn', () => {
  const active: Attempt = {
    ref: 'review-a',
    stage: 'review',
    writes: ['shared'],
    state: 'live'
  };
  const first = { ref: 'b', stage: 'implement', writes: ['shared'] };
  const safe = { ...first, ref: 'c', writes: ['other'] };
  const review = { ref: 'review-d', stage: 'review', writes: [] };
  const snapshot = {
    ...adaptive([review, first, safe]),
    branch: 'worktree',
    attempts: [active]
  };
  for (const queue of [undefined, 'implement']) {
    const pick = (patch: Partial<Snapshot> = {}) =>
      admission({ ...snapshot, queue, ...patch }, implement);
    const next = pick();
    assert.deepEqual([next.start, next.bypassed], ['c', ['b']]);
    assert.equal(pick({ bypassed: ['b'] }).start, 'b');
    assert.equal(pick({ candidates: [review, first] }).start, 'b');
    assert.equal(pick({ attempts: [] }).start, review.ref);
  }
});

it('recomputes write conflicts after each parallel worktree start', () => {
  const a = { ref: 'a', writes: ['helper.sh'] };
  const b = { ...a, ref: 'b' };
  const c = { ref: 'c', writes: ['other.sh'] };
  const run = {
    ...adaptive([a, b, c]),
    queue: 'implement',
    branch: 'worktree'
  };
  run.scope = ['a', 'b', 'c'];
  const pick = (patch: Partial<Snapshot> = {}) =>
    admission({ ...run, ...patch }, implement);
  assert.equal(pick().start, 'a');
  const peer: Attempt = { ...a, state: 'starting' };
  run.attempts.push(peer);
  for (const state of ['starting', 'live', 'unresolved'] as const) {
    peer.state = state;
    const result = pick();
    assert.equal(result.start, 'c');
    assert.match(result.waiting[1].reason, /a.*helper\.sh/);
    assert.ok(result.waiting[1].until);
  }
  assert.equal(pick({ candidates: [b] }).start, 'b');
  assert.equal(pick({ candidates: [{ ...b, priority: 1 }, c] }).start, 'b');
  assert.equal(pick({ branch: 'branch:dev' }).start, 'b');
  assert.equal(pick({ queue: 'review' }).start, 'b');
  peer.writes = ['narrow.sh'];
  assert.equal(pick().start, 'b');
  peer.state = 'ended';
  peer.writes = a.writes;
  assert.equal(pick().start, 'b');
});

it('compares derived writes to open drafts and preserves order on unknown evidence', () => {
  const target = 'org/repo@dev';
  const b = {
    ref: 'b',
    target,
    writes: ['b.md', 'index.json'],
    reads: ['template']
  };
  const c = { ref: 'c', target, writes: ['c.md'], reads: ['template'] };
  const draft = {
    ref: '#17',
    target,
    draft: true,
    writes: ['a.md', 'index.json'],
    reads: ['template']
  };
  const run = {
    ...adaptive([b, c]),
    queue: 'implement',
    branch: 'worktree',
    pulls: [draft]
  };
  const pick = (patch: Partial<Snapshot> = {}) =>
    admission({ ...run, ...patch }, implement);
  assert.equal(pick().start, 'c');
  assert.match(pick().waiting[0].reason, /#17.*index\.json/);
  assert.equal(pick({ pulls: [{ ...draft, owner: 'b' }] }).start, 'b');
  for (const other of ['org/repo@main', 'org/other@dev'])
    assert.equal(pick({ pulls: [{ ...draft, target: other }] }).start, 'b');
  assert.equal(pick({ pulls: [] }).start, 'b');
  assert.equal(pick({ slotLimit: 1 }).start, 'b');
  const incomplete = pick({ pulls: [{ ...draft, partial: true }] });
  assert.deepEqual(incomplete.unknown, ['#17']);
  assert.equal(incomplete.start, 'c');
  assert.equal(pick({ candidates: [b, { ...c, partial: true }] }).start, 'b');
  assert.equal(
    pick({ candidates: [b, { ...c, needs: { ...needs, disk: 9 } }] }).start,
    'b'
  );
  assert.equal(
    pick({ pulls: [{ ...draft, writes: [], partial: true }] }).start,
    'b'
  );
  assert.equal(pick({ candidates: [b, { ref: 'unknown' }, c] }).start, 'b');
  assert.equal(
    pick({ candidates: [b, { ...c, writes: ['index.json'] }] }).start,
    'b'
  );
  assert.equal(
    pick({
      candidates: [b, { ...c, wait: { reason: 'hold', until: 'release' } }]
    }).start,
    'b'
  );
});

it('charges a bypass only on admission and restores the turn on restart', () => {
  const b = { ref: 'local:b', writes: ['helper'] };
  const c = { ref: 'local:c', writes: ['other'] };
  const run = { ...adaptive([b, c]), queue: 'implement', branch: 'worktree' };
  const peer = {
    ...b,
    ref: 'local:a',
    mutex: ['group'],
    state: 'live' as const
  };
  run.attempts = [peer];
  const preview = admission(run, implement);
  assert.deepEqual(preview.bypassed, [b.ref]);
  const cwd = mkdtempSync(join(installs, 'resume-'));
  assert.equal(spawnSync('git', ['init', '-q'], { cwd }).status, 0);
  const task = (...args: string[]) => {
    const script = join(installs, implement, 'templates/work-loop.sh');
    const result = spawnSync('sh', [script, 'task', ...args], {
      cwd,
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  task('begin', 'task');
  const now = Math.floor(Date.now() / 1000);
  const sample = { available: 2, observedAt: now, expiresAt: now + 60 };
  const reservation = (worker: string, reconciled = true) =>
    JSON.stringify({
      queue: 'implement',
      workers: [worker],
      needs,
      reconciled,
      deadline: now + 60,
      telemetry: Object.fromEntries(resources.map((key) => [key, sample])),
      bypassed: preview.bypassed
    });
  const admit = (reconciled: boolean) =>
    task(
      'admit',
      'task',
      'start',
      'implement',
      preview.start,
      'rev',
      'drain',
      '[]',
      reservation('w', reconciled)
    );
  assert.equal(admit(false).state, 'capacity');
  assert.equal(task('continue', 'task').bypassed?.drain, undefined);
  assert.equal(admit(true).state, 'admitted');
  assert.equal(admit(true).state, 'outstanding');
  task(
    'finish',
    'task',
    'start',
    'complete',
    JSON.stringify([{ id: 'w', state: 'ended', proof: 'exit' }])
  );
  const resumed = task('continue', 'task');
  assert.equal(resumed.used, 1);
  assert.deepEqual(resumed.bypassed.drain, [b.ref]);
  const next: Snapshot = {
    ...run,
    bypassed: resumed.bypassed.drain,
    candidates: [b, { ...c, ref: 'local:d' }]
  };
  assert.equal(admission(next, implement).start, b.ref);
  next.candidates[0] = { ...b, mutex: peer.mutex };
  assert.equal(admission(next, implement).start, 'local:d');
  assert.equal(admission({ ...next, cap: 1 }, implement).start, null);
  assert.equal(admission({ ...next, now: 20 }, implement).start, null);
  assert.equal(
    task(
      'admit',
      'task',
      'other',
      'implement',
      'local:d',
      'rev',
      'other-drain',
      '[]',
      reservation('w2')
    ).state,
    'admitted'
  );
  task(
    'finish',
    'task',
    'other',
    'error',
    JSON.stringify([{ id: 'w2', state: 'noStart', proof: 'refused' }])
  );
  assert.deepEqual(task('continue', 'task').bypassed, { drain: [b.ref] });
});

it('refills a shared slot after settlement when healthy usage omits a start count', () => {
  const snapshot = adaptive([{ ref: 'a' }, { ref: 'b' }]);
  snapshot.queue = 'implement';
  snapshot.cap = null;
  const local = { ...signal, available: 8 };
  snapshot.telemetry = {
    cpu: local,
    memory: local,
    disk: local,
    provider: {
      ...signal,
      available: 'unreported',
      verified,
      overlap,
      weeklyRemainingPercent: 83
    }
  };
  assert.equal(admission(snapshot, implement).start, 'a');
  snapshot.attempts.push({ ref: 'a', state: 'starting' });
  assert.equal(admission(snapshot, implement).start, 'b');
  snapshot.attempts.push({ ref: 'b', state: 'live', mutex: ['docs'] });
  snapshot.candidates = [
    { ref: 'conflict', mutex: ['docs'] },
    { ref: 'dependent', wait: { reason: 'needs a', until: 'landing' } },
    { ref: 'other' }
  ];
  const full = admission(snapshot, implement);
  assert.equal(full.start, null);
  assert.equal(full.waiting[2].reason, 'provider fallback 2/2');
  assert.ok(full.waiting[2].until);
  snapshot.attempts.shift();
  snapshot.attempts[0]!.priorDrain = true;
  snapshot.queue = 'review';
  snapshot.candidates[2] = { ref: 'a' };
  const refill = admission(snapshot, review);
  assert.equal(refill.start, 'a');
  assert.deepEqual(
    refill.waiting.map((r: { reason: string }) => r.reason),
    ['mutex with b', 'needs a']
  );
});

it('lets a Captain watcher use verified overlap without extending the exception to other auxiliaries', () => {
  const watcher = { ref: 'queue:implement', stage: 'aux' };
  const local = { ...signal, available: 4 };
  const provider = {
    ...signal,
    available: 'unreported' as const,
    weeklyRemainingPercent: 83,
    verified,
    overlap: { ...overlap, slots: 2 }
  };
  const snapshot: Snapshot = {
    ...adaptive([watcher]),
    cap: null,
    slotLimit: 3,
    attempts: [
      { ref: 'queue:review', state: 'live' },
      { ref: 'local:review', state: 'live' }
    ],
    telemetry: { cpu: local, memory: local, disk: local, provider }
  };
  const next = (patch: Partial<Snapshot> = {}) =>
    admission({ ...snapshot, ...patch }, implement);
  assert.equal(next().start, watcher.ref);
  assert.equal(next({ slotLimit: 2 }).start, null);
  assert.equal(next({ reconciled: false }).start, null);
  assert.equal(next({ throttle: { retryAt: 1, manual: false } }).start, null);
  for (const candidate of [
    { ...watcher, ref: 'queue:other' },
    { ...watcher, ref: 'ci:job' },
    { ...watcher, stage: 'check' },
    { ...watcher, slots: 2, needs }
  ]) {
    const result = next({ candidates: [candidate], slotLimit: 4 });
    assert.equal(result.waiting[0].reason, 'provider capacity unknown');
  }
  for (const changed of [
    { overlap: undefined },
    { overlap: { ...overlap, expiresAt: 0 } },
    { failed: true },
    { available: 0 },
    { retryAt: 10 }
  ]) {
    const telemetry = {
      ...snapshot.telemetry,
      provider: { ...provider, ...changed }
    };
    assert.equal(next({ telemetry }).start, null);
  }
  assert.equal(next({ attempts: [], telemetry: {} }).start, null);
});

it('keeps the exception narrower than outages, ownership and spending limits', () => {
  const peer: Attempt = { ref: 'a', state: 'live', priorDrain: true };
  const snapshot = adaptive([{ ref: 'b' }]);
  const unreported = {
    ...signal,
    available: 'unreported' as const,
    verified,
    overlap,
    weeklyRemainingPercent: 1
  };
  snapshot.telemetry!.provider = unreported;
  snapshot.attempts = [peer];
  const start = (patch: Partial<Snapshot>, skill = review) =>
    admission({ ...snapshot, queue: 'review', ...patch }, skill).start;
  assert.equal(start({}), 'b');
  for (const patch of [
    { slotLimit: 1 },
    { reconciled: false },
    { attempts: [{ ...peer, state: 'unresolved' as const }] },
    { attempts: [{ ...peer, needs: {} }] },
    { candidates: [{ ref: 'b', needs: { cpu: 1, provider: 1 } }] },
    {
      candidates: [
        { ref: 'b', wait: { reason: 'spend denied', until: 'approval' } }
      ]
    }
  ])
    assert.equal(start(patch), null);
  for (const telemetry of [
    { provider: undefined },
    { provider: { observedAt: 0, expiresAt: 20, failed: true } },
    { provider: { observedAt: 0, expiresAt: 20, weeklyRemainingPercent: 83 } },
    { provider: { ...signal, available: 0 } },
    { provider: { ...unreported, expiresAt: 0 } },
    { provider: { ...unreported, retryAt: 10 } },
    { cpu: undefined },
    { disk: { ...signal, expiresAt: 0 } },
    { memory: { ...signal, available: 1 } }
  ])
    assert.equal(
      start({ telemetry: { ...snapshot.telemetry, ...telemetry } }),
      null
    );
  for (const [queue, skill] of [
    ['refine', refine],
    ['triageInbox', 'triage-inbox']
  ] as const) {
    assert.equal(start({ queue }, skill), 'b');
    assert.equal(start({ queue, slotLimit: 1 }, skill), null);
    assert.equal(
      start({ queue, candidates: [{ ref: 'b', slots: 2 }] }, skill),
      null
    );
    assert.equal(
      start({ queue, throttle: { retryAt: 10, manual: false } }, skill),
      null
    );
  }
  assert.equal(start({ queue: undefined }), null);
  assert.equal(start({ slotLimit: 0, attempts: [] }), null);
});

it('counts pairs across pools for the global slot limit only', () => {
  const snapshot = adaptive([{ ref: 'next', pools: { provider: 'new' } }]);
  snapshot.slotLimit = 2;
  const local = { ...signal, available: 8 };
  snapshot.queue = 'implement';
  snapshot.attempts = [
    {
      ref: 'pair',
      state: 'starting',
      slots: 2,
      priorDrain: true,
      pools: { provider: 'old' }
    }
  ];
  snapshot.telemetry = {
    cpu: local,
    memory: local,
    disk: local,
    provider: { new: { ...signal, available: 'unreported' } }
  };
  assert.equal(admission(snapshot, implement).start, null);
  snapshot.slotLimit = 3;
  assert.equal(admission(snapshot, implement).start, 'next');
  snapshot.telemetry.provider = { new: signal };
  assert.equal(admission(snapshot, implement).start, 'next');
});

it('waits for retry and reconciles fresh evidence before one provider probe', () => {
  const snapshot = adaptive([{ ref: 'a' }, { ref: 'b' }]);
  snapshot.queue = 'review';
  snapshot.throttle = { retryAt: 10, manual: false };
  const paused = admission(snapshot, review);
  assert.equal(paused.start, null);
  assert.equal(paused.wakeAt, 10);
  snapshot.now = 10;
  assert.equal(admission(snapshot, review).start, null);
  const fresh = { ...signal, observedAt: 10 };
  snapshot.telemetry = {
    cpu: fresh,
    memory: fresh,
    disk: fresh,
    provider: { ...fresh, available: 'unreported' }
  };
  assert.equal(admission(snapshot, review).start, 'a');
  snapshot.attempts = [{ ref: 'a', state: 'starting' }];
  assert.equal(admission(snapshot, review).start, null);
  snapshot.attempts = [];
  snapshot.throttle.manual = true;
  assert.equal(admission(snapshot, review).start, null);
});

for (const resource of resources) {
  it(`defers only candidates conflicting with ${resource} pressure`, () => {
    const snapshot = adaptive([
      { ref: 'heavy', needs: { ...needs, [resource]: 3 } },
      { ref: 'first-fit', needs },
      { ref: 'second-fit', needs }
    ]);
    const result = admission(snapshot, implement);
    assert.equal(result.start, 'first-fit');
    assert.match(result.waiting[0].reason, new RegExp(resource));
    assert.ok(result.waiting[0].until);
  });
}

it('wakes for the next event and outlasts its deadline only for a running worker', () => {
  const snapshot = adaptive([{ ref: 'held', needs }]);
  snapshot.reconciled = false;
  snapshot.deadline = 6;
  snapshot.wakeAt = 3;
  assert.equal(admission(snapshot, review).wakeAt, 3);
  snapshot.now = 3;
  assert.equal(admission(snapshot, review).wakeAt, 6);
  snapshot.now = 6;
  snapshot.reconciled = true;
  snapshot.attempts = [{ ref: 'other', state: 'live' }];
  const busy = admission(snapshot, review);
  assert.deepEqual(
    [busy.action, busy.start, busy.wakeAt],
    ['wait', null, null]
  );
  snapshot.attempts[0]!.state = 'ended';
  assert.equal(admission(snapshot, review).action, 'finish');
});

it('retains a refinement pair as one indivisible dispatch across a restart', () => {
  const snapshot = adaptive([{ ref: 'pair', slots: 2 }]);
  const existing: Attempt = { ref: 'existing', state: 'unresolved' };
  snapshot.attempts = [existing];
  assert.equal(admission(snapshot, refine).start, null);
  existing.state = 'ended';
  const first = admission(snapshot, refine);
  assert.equal(first.start, 'pair');
  assert.equal(first.slots, 2);
  const pair: Attempt = { ref: 'pair', slots: 2, state: 'starting' };
  snapshot.attempts.push(pair);
  snapshot.candidates.push({ ref: 'next' });
  assert.equal(admission(snapshot, refine).start, null);
  pair.state = 'noStart';
  // The slot is free. The existing failed-launch stop still controls dispatch.
  assert.equal(admission(snapshot, refine).action, 'finish');
});

it('allows a single uncertain start only with reconciled idle occupancy', () => {
  const snapshot = adaptive([
    { ref: 'bad', needs: { ...needs, disk: 3 } },
    { ref: 'ok', needs }
  ]);
  delete snapshot.telemetry!.cpu;
  snapshot.reconciled = false;
  assert.equal(admission(snapshot, review).start, null);
  snapshot.reconciled = true;
  assert.equal(admission(snapshot, review).start, 'ok');
  snapshot.attempts.push({ ref: 'ok', state: 'unresolved' });
  snapshot.candidates = [{ ref: 'next', needs }];
  const deferred = admission(snapshot, review);
  assert.equal(deferred.start, null);
  assert.match(deferred.waiting[0].reason, /cpu.*unknown/);
  assert.equal(deferred.wakeAt, signal.expiresAt);
});

it('accounts for resource reservations until their use is included in telemetry', () => {
  const snapshot = adaptive([{ ref: 'next', needs }]);
  const first: Attempt = {
    ref: 'first',
    state: 'starting',
    needs: { ...needs, memory: 2 }
  };
  snapshot.attempts = [first];
  assert.equal(
    admission(snapshot, review).waiting[0].reason,
    'insufficient memory'
  );
  first.state = 'ended';
  assert.equal(admission(snapshot, review).start, 'next');
});

it('treats expired telemetry as unknown even when the last sample fit', () => {
  const snapshot = adaptive([{ ref: 'next', needs }]);
  snapshot.now = signal.expiresAt;
  snapshot.attempts = [{ ref: 'peer', state: 'live' }];
  const result = admission(snapshot, review);
  assert.equal(result.start, null);
  assert.equal(
    result.waiting[0].reason,
    'cpu, memory, disk, provider capacity unknown'
  );
  assert.equal(result.wakeAt, snapshot.deadline);
});

it('keeps provider quotas independent and honors exhaustion with unknown worker needs', () => {
  const snapshot = adaptive([
    { ref: 'limited', needs: {}, pools: { provider: 'one' } },
    { ref: 'available', needs, pools: { provider: 'two' } }
  ]);
  snapshot.telemetry!.provider = {
    one: { ...signal, available: 0 },
    two: signal
  };
  const result = admission(snapshot, review);
  assert.equal(result.start, 'available');
  assert.equal(result.waiting[0].reason, 'insufficient provider');
});

it('replays a burst, telemetry outage and provider reset without admitting during a provider outage', () => {
  const trace = () => {
    const snapshot = adaptive(
      ['a', 'b', 'c', 'd'].map((ref) => ({ ref, needs }))
    );
    let peak = 0;
    let conflicting = 0;
    let resumed: number | undefined;
    const idleReasons: string[] = [];
    for (const now of [0, 5, 10, 15, 20]) {
      snapshot.now = now;
      const { attempts, telemetry } = snapshot;
      if (now === 5 || now === 15) {
        for (const attempt of attempts)
          if (attempt.state === 'live') attempt.state = 'ended';
      }
      if (now >= 10) {
        telemetry!.provider = {
          available: now < 20 ? 0 : 2,
          observedAt: now,
          expiresAt: 40,
          retryAt: 20
        };
        if (now === 10) delete telemetry!.memory;
        if (now === 20) {
          const fresh = { available: 2, observedAt: 20, expiresAt: 40 };
          Object.assign(telemetry!, { cpu: fresh, memory: fresh, disk: fresh });
        }
      }
      // c and d arrive together during the outage. Subsequent wakes add no work.
      if (now < 10)
        snapshot.candidates = snapshot.candidates.filter(
          ({ ref }) => ref < 'c'
        );
      if (now === 10)
        snapshot.candidates.push({ ref: 'c', needs }, { ref: 'd', needs });
      while (true) {
        const result = admission(snapshot, implement);
        if (!result.start) {
          idleReasons.push(
            ...result.waiting.map(({ reason }: { reason: string }) => reason)
          );
          if (now === 15) assert.equal(result.wakeAt, 20);
          break;
        }
        snapshot.candidates = snapshot.candidates.filter(
          ({ ref }) => ref !== result.start
        );
        attempts.push({ ref: result.start, state: 'live' });
        peak = Math.max(
          peak,
          attempts.filter(({ state }) => state === 'live').length
        );
        if (now >= 10) {
          if (now < 20) conflicting++;
          resumed ??= now;
        }
      }
    }
    return { peak, conflicting, delay: resumed! - 10, idleReasons };
  };

  const adaptiveResult = trace();
  assert.deepEqual(
    [adaptiveResult.peak, adaptiveResult.conflicting, adaptiveResult.delay],
    [2, 0, 10]
  );
  assert.ok(
    adaptiveResult.idleReasons.some((reason) => reason.includes('provider'))
  );
});

it('refills measured capacity beyond starts ten and twenty for a bound scope', () => {
  const queue = 'refine-issue-queue';
  for (const count of [9, 10, 11, 25]) {
    const scope = Array.from({ length: count }, (_, i) => `local:${i + 1}`);
    const snapshot: Snapshot = {
      cap: scope.length,
      scope,
      candidates: [{ ref: 'local:arrival' }, ...scope.map((ref) => ({ ref }))],
      attempts: []
    };
    for (const [i, ref] of scope.entries()) {
      assert.equal(admission(snapshot, queue).start, ref);
      const attempt: Attempt = { ref, state: 'live' };
      snapshot.attempts.push(attempt);
      if (i === 0) continue;
      assert.equal(admission(snapshot, queue).action, 'wait');
      attempt.state = 'ended';
    }
    const first = snapshot.attempts[0];
    assert.ok(first);
    assert.equal(first.state, 'live');
    assert.equal(admission(snapshot, queue).start, null);
    first.state = 'ended';
    assert.equal(admission(snapshot, queue).action, 'finish');
  }
});

for (const queue of [implement, review]) {
  it(`${queue} fills a released slot at the first qualifying event`, () => {
    const long: Attempt = { ref: 'long', state: 'starting' };
    const short: Attempt = { ref: 'short', state: 'starting' };
    const third: Attempt = { ref: 'third', state: 'starting' };
    const snapshot: Snapshot = {
      cap: 3,
      scope: ['long', 'short', 'third'],
      candidates: [{ ref: 'long' }, { ref: 'short' }, { ref: 'third' }],
      attempts: []
    };
    const starts = new Map<string, number>();
    const dispatch = (attempt: Attempt, time: number) => {
      assert.equal(admission(snapshot, queue).start, attempt.ref);
      starts.set(attempt.ref, time);
      snapshot.attempts.push(attempt);
    };

    dispatch(long, 0);
    dispatch(short, 0);
    assert.equal(admission(snapshot, queue).action, 'wait');
    long.state = 'live';
    short.state = 'live';

    // At t=10 the short worker hands off but still runs. At t=12 it ends.
    // The identical wave scheduler could dispatch only at t=90 (long ends).
    assert.equal(admission(snapshot, queue).action, 'wait');
    short.state = 'ended';
    snapshot.candidates = [{ ref: 'third' }];
    dispatch(third, 12);
    assert.equal(long.state, 'live');
    const eligibleWithCapacity = 12;
    const waveDispatch = 90;
    const rollingDispatch = starts.get('third');
    assert.ok(rollingDispatch !== undefined);
    assert.deepEqual(
      [
        waveDispatch - eligibleWithCapacity,
        rollingDispatch - eligibleWithCapacity
      ],
      [78, 0]
    );
  });
}

it('passes mutexes and unsatisfied prerequisites while preserving selection order', () => {
  const waitingForLanding = {
    reason: 'prerequisite short is off the base',
    until: 'its bound work lands'
  };
  const dependent: Candidate = { ref: 'dependent', wait: waitingForLanding };
  const long: Attempt = {
    ref: 'long',
    mutex: ['group:docs'],
    state: 'starting'
  };
  const snapshot: Snapshot = {
    cap: 6,
    scope: ['long', 'short', 'conflict', 'dependent', 'safe'],
    candidates: [
      { ref: 'conflict', mutex: ['group:docs'] },
      dependent,
      { ref: 'safe' }
    ],
    attempts: [long, { ref: 'short', state: 'ended' }]
  };

  assert.deepEqual(admission(snapshot, implement), {
    slots: 1,
    wakeAt: null,
    start: 'safe',
    action: 'start',
    waiting: [
      {
        ref: 'conflict',
        reason: 'mutex with long',
        until: 'that worker releases the mutex'
      },
      { ref: 'dependent', ...waitingForLanding }
    ]
  });
  delete dependent.wait;
  assert.equal(admission(snapshot, implement).start, 'dependent');
  long.state = 'ended';
  assert.equal(admission(snapshot, implement).start, 'conflict');
});

it('retains a surviving worker and its mutex across a drain restart', () => {
  const surviving: Attempt = {
    ref: 'a',
    state: 'live',
    mutex: ['group:store-migration'],
    priorDrain: true
  };
  const snapshot: Snapshot = {
    cap: 1,
    scope: ['a', 'conflict', 'b'],
    candidates: [
      { ref: 'a' },
      { ref: 'conflict', mutex: surviving.mutex },
      { ref: 'b' }
    ],
    attempts: [surviving]
  };
  assert.deepEqual(admission(snapshot, implement), {
    slots: 1,
    wakeAt: null,
    start: 'b',
    action: 'start',
    waiting: [
      {
        ref: 'a',
        reason: 'worker already owns a',
        until: 'worker completion and retry checks'
      },
      {
        ref: 'conflict',
        reason: 'mutex with a',
        until: 'that worker releases the mutex'
      }
    ]
  });

  snapshot.telemetry = {
    ...adaptive([]).telemetry,
    cpu: { ...signal, available: 1 }
  };
  const full = admission(snapshot, implement);
  assert.equal(full.start, null);
  assert.equal(full.waiting[2].reason, 'insufficient cpu');
  snapshot.attempts = [];
  snapshot.candidates = [{ ref: 'b' }];
  assert.equal(admission(snapshot, implement).start, 'b');
  snapshot.attempts.push({ ref: 'b', state: 'starting' });
  assert.equal(admission(snapshot, implement).start, null);
});

it('admits authorized arrivals and returned reviews only in continuous mode', () => {
  const snapshot: Snapshot = {
    cap: 5,
    scope: ['long', 'held', 'returned-review'],
    candidates: [
      { ref: 'returned-review' },
      { ref: 'new-handoff' },
      {
        ref: 'held',
        wait: { reason: 'hold', until: 'maintainer removes hold' }
      }
    ],
    attempts: [
      { ref: 'long', state: 'live' },
      { ref: 'returned-review', state: 'ended' }
    ]
  };

  assert.equal(admission(snapshot, implement).start, null);
  assert.equal(admission(snapshot, review).action, 'wait');
  snapshot.scope = null;
  assert.equal(admission(snapshot, implement).start, 'returned-review');
  snapshot.candidates.shift();
  assert.equal(admission(snapshot, review).start, 'new-handoff');
  snapshot.candidates.shift();
  assert.deepEqual(admission(snapshot, review).waiting, [
    { ref: 'held', reason: 'hold', until: 'maintainer removes hold' }
  ]);
});

it('reserves one claim and one start, then reports remaining work at the cap', () => {
  const first: Attempt = { ref: 'first', state: 'starting' };
  const second: Attempt = { ref: 'second', state: 'live' };
  const snapshot: Snapshot = {
    cap: 2,
    scope: ['first', 'second', 'remaining'],
    candidates: [{ ref: 'first' }, { ref: 'second' }, { ref: 'remaining' }],
    attempts: [first]
  };

  const open = admission(snapshot, implement);
  assert.equal(open.start, 'second');
  assert.equal(open.waiting[0].reason, 'worker already owns first');
  first.state = 'ended';
  snapshot.attempts.push(second);
  snapshot.candidates = [{ ref: 'remaining' }];
  assert.equal(admission(snapshot, implement).action, 'wait');
  second.state = 'ended';
  assert.deepEqual(admission(snapshot, implement), {
    slots: null,
    wakeAt: null,
    start: null,
    action: 'finish',
    waiting: [{ ref: 'remaining', reason: 'launch cap', until: 'a new drain' }]
  });
});

it('stops admissions on a failed launch, hard error or unavailable gate and observes peers', () => {
  const long: Attempt = { ref: 'long', state: 'live' };
  const failed: Attempt = { ref: 'failed', state: 'starting' };
  const snapshot: Snapshot = {
    cap: 3,
    scope: ['long', 'failed', 'safe'],
    candidates: [{ ref: 'safe' }],
    attempts: [long, failed]
  };
  for (const reason of [
    'uncertain launch',
    'worker error',
    'gate unavailable'
  ]) {
    snapshot.stopped = reason;
    assert.deepEqual(admission(snapshot, implement), {
      slots: null,
      wakeAt: null,
      start: null,
      action: 'wait',
      waiting: [
        { ref: 'safe', reason, until: 'reconciliation and a new drain' }
      ]
    });
  }
  delete snapshot.stopped;
  failed.state = 'noStart';
  assert.equal(
    admission(snapshot, implement).waiting[0].reason,
    'launch failed for failed'
  );
  long.state = 'ended';
  assert.equal(admission(snapshot, implement).action, 'finish');
});

it('reserves an unresolved prior pair and its mutex without using the new cap', () => {
  const prior: Attempt = {
    ref: 'prior',
    state: 'unresolved',
    slots: 2,
    mutex: ['group:docs'],
    priorDrain: true
  };
  const snapshot: Snapshot = {
    cap: 1,
    telemetry: Object.fromEntries(
      resources.map((key) => [key, { ...signal, available: 3 }])
    ),
    scope: null,
    candidates: [
      { ref: 'conflict', mutex: prior.mutex },
      { ref: 'pair', slots: 2 },
      { ref: 'safe' }
    ],
    attempts: [prior]
  };
  const decision = admission(snapshot, refine);
  assert.equal(decision.start, 'safe');
  assert.equal(decision.waiting[0].reason, 'mutex with prior');
  assert.equal(
    decision.waiting[1].reason,
    'insufficient cpu, memory, disk, provider'
  );

  snapshot.attempts.push({ ref: 'safe', state: 'ended' });
  snapshot.candidates = [{ ref: 'another' }];
  const counted = admission(snapshot, refine);
  assert.equal(counted.start, null);
  assert.equal(counted.waiting[0].reason, 'launch cap');
});

it('keeps peer deadlines after a grant clears the admission wake', () => {
  const replay = (wait: Wait) => {
    const snapshot = adaptive([{ ref: 'next' }]);
    const peer: Attempt = { ref: 'second', state: 'live' };
    snapshot.attempts = [{ ref: 'build', state: 'live' }, peer];
    const completion = 7;
    const reset = 9;
    const stop = 11;
    snapshot.deadline = 20;
    snapshot.wakeAt = 10;
    const observe = (now: number) => {
      snapshot.now = now;
      return admission(snapshot, implement);
    };
    const calls: number[] = [];
    let maintenance = 0;
    let refresh = snapshot.wakeAt;
    let decision = observe(0);
    const advance = (event: number) => {
      const now = wait(event, decision.wakeAt, refresh, snapshot.deadline!);
      calls.push(now);
      if (now === refresh) {
        maintenance++;
        refresh += snapshot.wakeAt!;
      }
      return now;
    };
    const ended = advance(completion);
    peer.state = 'ended';
    snapshot.reconciled = false;
    assert.equal(observe(ended).start, null);
    snapshot.reconciled = true;
    snapshot.telemetry!.provider = { ...signal, available: 1, retryAt: reset };
    decision = observe(ended);
    assert.equal(decision.start, null);
    const available = advance(stop);
    snapshot.telemetry!.provider = signal;
    decision = observe(available);
    assert.equal(decision.start, 'next');
    assert.equal(decision.wakeAt, null);
    snapshot.attempts.push({ ref: 'next', state: 'live' });

    // The operator event is still pending when maintenance comes due.
    decision = observe(advance(stop));
    assert.equal(decision.start, null);
    const cancelled = advance(stop);
    snapshot.candidates = [{ ref: 'another' }];
    snapshot.stopped = 'operator stop';
    snapshot.attempts[0]!.state = 'ended';
    decision = observe(cancelled);
    assert.equal(decision.start, null);
    assert.equal(observe(advance(Infinity)).start, null);
    return {
      calls,
      maintenance,
      delays: [ended - completion, available - reset, cancelled - stop]
    };
  };
  const baseline = replay(before);
  assert.deepEqual(baseline, {
    calls: [7, 9, 10, 11, 20],
    maintenance: 2,
    delays: [0, 0, 0]
  });
  assert.deepEqual(replay(revised), baseline);
});

it('keeps a different provider live and requires fresh local readings for recovery', () => {
  const snapshot = adaptive([{ ref: 'a', pools: { provider: 'a' } }]);
  snapshot.queue = 'review';
  snapshot.attempts = [
    { ref: 'peer', state: 'live', pools: { provider: 'b' } }
  ];
  snapshot.telemetry!.provider = { a: signal, b: signal };
  const retry = { retryAt: 0, manual: false };
  const probe = (manual: boolean) =>
    admission(
      {
        ...snapshot,
        throttles: { a: { ...retry, manual } }
      },
      review
    );
  assert.equal(probe(true).start, null);
  assert.equal(probe(false).start, 'a');
  snapshot.telemetry!.memory = { ...signal, failed: true };
  assert.equal(probe(false).start, null);
  snapshot.telemetry!.memory = signal;
  snapshot.candidates = [{ ref: 'b', pools: { provider: 'b' } }];
  assert.equal(probe(true).start, 'b');
});

it('checks host limits for unnamed candidates in a mixed queue', () => {
  for (const resource of ['cpu', 'memory'] as const) {
    const snapshot = adaptive([
      { ref: 'named', pools: { [resource]: 'box' } },
      { ref: 'unnamed' }
    ]);
    const full = { ...signal, available: 0 };
    snapshot.telemetry![resource] = { host: full, box: signal };
    assert.equal(admission(snapshot, implement).start, null, resource);
    snapshot.telemetry![resource] = { host: signal, box: full };
    assert.equal(admission(snapshot, implement).start, 'unnamed');
  }
});

it('requires both host and container headroom and separates disk volumes', () => {
  const pools = { cpu: 'box', memory: 'box', disk: 'scratch' };
  const snapshot = adaptive([{ ref: 'next', pools }]);
  snapshot.attempts = [
    {
      ref: 'live',
      state: 'live',
      pools: { cpu: 'other', memory: 'other', disk: 'archive' }
    }
  ];
  const full = { ...signal, available: 0 };
  const spare = { ...signal, available: 1 };
  const budget = snapshot.telemetry!;
  budget.memory = { host: signal, box: signal };
  budget.disk = { scratch: spare, archive: full };
  for (const resource of ['cpu', 'memory'] as const) {
    budget[resource] = { host: spare, box: signal };
    assert.equal(admission(snapshot, review).start, null);
    budget[resource] = { host: signal, box: full };
    assert.equal(admission(snapshot, review).start, null);
    // Two units net of outside load include the running reservation.
    budget[resource] = { host: signal, box: spare };
    assert.equal(admission(snapshot, review).start, 'next');
  }
  snapshot.attempts[0]!.pools!.disk = 'scratch';
  assert.equal(admission(snapshot, review).start, null);
});

it('carries a provider pool wait through preview while another account proceeds', () => {
  const wait = {
    reason: 'blue slots throttled',
    until: 'retry time',
    wakeAt: 12
  };
  const snapshot = adaptive([{ ref: 'held', wait }, { ref: 'other' }]);

  const decision = admission(snapshot, implement);
  assert.equal(decision.start, 'other');
  assert.deepEqual(decision.waiting, [
    { ref: 'held', reason: wait.reason, until: wait.until }
  ]);
  snapshot.candidates.pop();
  const paused = admission(snapshot, implement);
  assert.equal(paused.start, null);
  assert.equal(paused.wakeAt, 12);
  assert.equal(paused.action, 'wait');
});
