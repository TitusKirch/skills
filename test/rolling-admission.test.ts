import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  cpSync,
  mkdirSync,
  mkdtempDisposableSync,
  mkdtempSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, it } from 'node:test';

import {
  after as revised,
  before,
  type Wait
} from './fixtures/supervisor-wait.ts';
import {
  ROOT,
  bindRuntime,
  checkoutRuntime,
  copyStandalone
} from './helpers.ts';
import { granted, hash, linked, type Linked } from './fixtures/placement.ts';
import {
  completion,
  review as reviewSelection
} from './fixtures/worker-result.ts';
import { dry } from './fixtures/t3.ts';

type Candidate = {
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

it('previews delegated placement with a pinned destination and no claims or starts', () => {
  using h = linked();
  const west = h.offer;
  // Machine preferences are ordered. A busy coordinator and a manual-only
  // machine must not consume the last eligible slot.
  const ref = h.source.issue;
  const job = { ref, needs: { ...needs, cpu: 2 } };
  const host = adaptive([job]);
  west.start = admission(host, implement).start;
  host.attempts.push({ ref: 'busy', state: 'live', needs });
  const busy = {
    ...west,
    environmentId: 'local',
    start: admission(host, implement).start
  };
  assert.equal(busy.start, null);
  host.candidates = [{ ref, needs }];
  assert.equal(admission(host, implement).start, ref);
  const manual = { ...west, environmentId: 'manual', manualOnly: true };
  const plan = h.preview({
    targets: [busy, manual, west],
    allowed: ['local', 'manual', 'west']
  });
  assert.equal(plan.environmentId, 'west');
  assert.equal(plan.projectId, 'west-project');
  assert.equal(plan.method, 'explicit');
  assert.match(plan.binding, /^[a-f0-9]{64}$/);
  assert.deepEqual(h.ok(h.call('main', ['status'])).assignments, []);
  assert.equal(
    h.git(h.clone, 'worktree', 'list', '--porcelain').match(/worktree /g)
      ?.length,
    2
  );
});

it('uses a verified native selection, otherwise pins explicit delegation or defers', () => {
  using h = linked();
  const offer = h.offer;
  const native = {
    environmentId: offer.environmentId,
    projectId: offer.projectId,
    reservable: true
  };
  const shared = { ...offer, common: h.placement.common };
  assert.equal(
    h.preview({ targets: [shared], exception: null }).environmentId,
    'west'
  );
  const exact = h.preview({ native });
  assert.equal(exact.method, 'native');
  assert.equal(
    h.preview({ native: { ...native, reservable: false } }).method,
    'explicit'
  );
  assert.equal(
    h.preview({ native: { ...native, environmentId: 'other' } }).method,
    'explicit'
  );
  assert.notEqual(h.preview({ revision: 'edit-8' }).binding, exact.binding);
  const defer = (patch: object) =>
    h.held(
      dry(h, { placement: { ...h.placement, ...patch } }),
      /linked target/
    );
  defer({ pin: 'east' });
  for (const [gap, reason] of [
    [{ manualOnly: true }, /policy/],
    [{ expiresAt: 0 }, /capacity/],
    [{ identity: {} }, /compatibility/],
    [{ available: false }, /provider/]
  ] as const) {
    const placement = { ...h.placement, targets: [{ ...offer, ...gap }] };
    h.held(dry(h, { placement }), reason);
  }
  defer({ allowed: [] });
  defer({ exception: null });
  defer({ targets: [{ ...offer, common: 'shared' }] });
  defer({
    targets: [{ ...offer, explicit: false }],
    native: { ...native, reservable: 1 }
  });
  defer({ review: null });
  h.held(
    dry(h, {
      placement: {
        ...h.placement,
        targets: [{ ...offer, manualOnly: undefined }]
      }
    }),
    /[Rr]efresh.*manualOnly/
  );
  for (const other of [
    { phase: 'pair' },
    { use: 'refine', writes: true },
    { nested: true }
  ])
    h.held(dry(h, { placement: h.placement, ...other }));
  for (const mismatch of [
    { manualOnly: true },
    { linked: false },
    { authorized: false },
    { available: false },
    { anchor: [] },
    { explicit: false, desktop: true },
    { isolation: 'shared' },
    { expiresAt: 1 },
    { observedAt: offer.expiresAt },
    { start: null },
    ...Object.keys(offer.identity).map((field) => ({
      identity: { ...offer.identity, [field]: 'other' }
    }))
  ])
    defer({ targets: [{ ...offer, ...mismatch }] });
  assert.deepEqual(h.ok(h.call('main', ['status'])).assignments, []);
});

for (const use of ['review', 'refine']) {
  it(`fences read-only linked ${use} in the installed guard without a tracker lease`, () => {
    using temp = mkdtempDisposableSync(join(tmpdir(), 'placement '));
    const skill = join(temp.path, 'implement-issue');
    copyStandalone('work/implement-issue', skill);
    using h = linked(skill);
    const head = h.source.worktree.base;
    if (use === 'review') h.sharedCheckout();
    const checkout = h.offer.checkout;
    h.offer.isolation = 'shared';
    const selection = {
      use,
      skill: use + '-issue',
      reviewed: head,
      fresh: true,
      readOnly: true,
      independent: true
    };
    const g = granted(h, selection, null);
    const w = g.launch();
    assert.equal(w.arguments.isolation, 'shared');
    h.ok(h.call('main', ['receipt', w.id], w.reply));
    h.ok(h.accept(w.id, w.child));
    const enter = () => h.call(w.child, ['enter', w.id]);
    assert.equal(enter().status, 0);
    h.t3.change(w.child, { worktreePath: h.launch });
    h.held(enter());
    h.t3.change(w.child, { worktreePath: checkout });
    if (use === 'review') {
      assert.equal(
        h.ok(h.call(w.child, ['verdict', w.id, head])).tree,
        'unchanged'
      );
      h.held(h.call(w.child, ['verdict', w.id, 'b'.repeat(40)]));
    }
    const check = () => h.call('main', ['tree', w.id]);
    assert.equal(h.ok(check()).tree, 'unchanged');
    g.duringShow('main', { current: false });
    h.held(check());
    g.publish();
    const changed = {
      prepared: { ...g.refresh().prepared, tree: { head: hash('wrong') } }
    };
    g.publish(changed);
    h.held(check());
    h.held(enter());
    g.publish();
    writeFileSync(join(checkout, 'file.txt'), 'unexpected edit');
    h.held(enter());
    writeFileSync(join(checkout, 'file.txt'), 'one\n');
    h.t3.replaceDuring(
      w.child,
      'configure',
      join(checkout, 'file.txt'),
      'late edit'
    );
    h.held(enter());
    writeFileSync(join(checkout, 'file.txt'), 'one\n');
    assert.equal(enter().status, 0);
    const s = completion(h, w);
    const artifact = hash('findings');
    const binding = g.placement.binding;
    writeFileSync(join(g.vault, w.id + '.artifact'), 'findings', {
      mode: 0o600
    });
    s.say({ placement: binding, artifact });
    const proof = {
      task: h.source.task,
      binding,
      reconciled: true,
      survivors: [],
      proof: 'verified subtree',
      completion: { task: s.done, rows: [s.idle] },
      artifact
    };
    const verdict = (sha = head, change = {}) =>
      h.call('main', ['verdict', w.id, sha], { ...proof, ...change });
    h.held(verdict());
    h.t3.change(w.child, {
      activeRunId: null,
      status: 'completed',
      pendingBackgroundTasks: []
    });
    if (use === 'review') {
      h.held(h.call(w.child, ['verdict', w.id, head]));
      const before = h.record(w.id);
      assert.equal(h.ok(verdict()).tree, 'unchanged');
      h.held(verdict('b'.repeat(40)));
      h.held(verdict(head, { artifact: hash('other') }));
      h.held(verdict(head, { completion: { task: s.done, rows: [] } }));
      h.held(
        verdict(head, {
          completion: {
            task: s.done,
            rows: [{ ...s.idle, parentThreadId: 'other' }]
          }
        })
      );
      h.held(h.call('main', ['verdict', w.id, head]));
      g.publish({ current: false });
      g.duringShow(w.child, { current: true });
      h.held(verdict());
      g.publish({
        prepared: {
          ...g.refresh().prepared,
          tree: { head, dirty: { file: 'changed' } }
        }
      });
      h.held(verdict());
      g.publish();
      g.duringShow(w.child, changed);
      h.held(verdict());
      g.publish();
      assert.equal(h.ok(verdict()).tree, 'unchanged');
      assert.deepEqual(h.record(w.id), before);
      assert.equal(h.ok(h.call('main', ['status'])).assignments[0].id, w.id);
    } else h.held(verdict());
    h.ok(h.call('main', ['settle', w.id], proof));
    h.held(verdict());
  });
}

function linkedWatcher(h: Linked, use: string) {
  const skill = use + '-issue';
  const queue = skill + '-queue';
  for (const name of [queue, ...(use === 'implement' ? [] : [skill])])
    cpSync(join(ROOT, 'skills/work', name), join(h.registry, name), {
      recursive: true
    });
  const installed = join(h.registry, queue);
  const runtime = bindRuntime(installed, [h.registry]);
  const watcher = h.begin(
    {
      use: 'watch',
      attempt: 'watcher',
      issue: 'queue:' + use,
      skill: queue,
      phase: 'drain',
      nested: true,
      authorization: { ...h.source.authorization, uses: ['watch'] }
    },
    'main',
    runtime
  );
  h.ok(h.accept(watcher.id, watcher.child));
  return {
    ...watcher,
    vars: { ...runtime, TITUSKIRCH_ASSIGNMENT: watcher.id }
  };
}

// The two guards use real locks. Pause the preview after its watcher check,
// then return the child's configuration as the preview requests the vault.
const concurrentGuards = `
import fcntl, os, runpy, sys
sys.argv.pop(0)
def meet(name, mode):
    with open(os.path.join(os.environ["HOME"], name), mode):
        pass
def schedule(event, args):
    if sys.argv[1] == "preflight":
        if event == "subprocess.Popen" and args[1][3:5] == ["worktree", "list"]:
            meet("preview", "w")
            meet("configure", "r")
        if event == "fcntl.flock" and args[1] == fcntl.LOCK_EX and os.path.samefile(
                args[0], os.path.join(os.environ["XDG_STATE_HOME"], "tituskirch-worker-guard")):
            meet("assign", "w")
    elif event == "subprocess.Popen" and args[1][:3] == ["t3", "thread", "configure"]:
        meet("configure", "w")
        meet("assign", "r")
if sys.argv[1] == "accept":
    meet("preview", "r")
sys.addaudithook(schedule)
runpy.run_path(sys.argv[0], run_name="__main__")
`;

for (const source of ['coordinator', 'watcher']) {
  it(`allows a ${source} preview during linked acceptance in the same clone`, async () => {
    using h = linked('linked');
    h.sharedCheckout();
    h.offer.isolation = 'shared';
    const reviewer = linkedWatcher(h, 'review');
    const preview =
      source === 'watcher'
        ? linkedWatcher(h, 'implement')
        : { child: 'main', vars: { TITUSKIRCH_RUNTIME_SCOPES: h.registry } };
    const head = h.source.worktree.base;
    const until = h.offer.observedAt + 60;
    const g = granted(
      h,
      {
        ...reviewSelection,
        reviewed: head,
        authorization: { ...h.source.authorization, until }
      },
      null,
      reviewer
    );
    const w = g.launch();
    h.ok(h.call(reviewer.child, ['receipt', w.id], w.reply, reviewer.vars));
    execFileSync('mkfifo', ['preview', 'configure', 'assign'], {
      cwd: h.env.HOME
    });
    const run = async (
      id: string,
      args: string[],
      vars = {},
      data?: object
    ) => {
      const proc = spawn(
        'python3',
        ['-I', '-c', concurrentGuards, h.guard, ...args],
        {
          cwd: h.t3.get(id).worktreePath,
          env: {
            ...h.env,
            T3CODE_THREAD_ID: id,
            TITUSKIRCH_SKILLS_UNATTENDED: '1',
            ...vars
          },
          timeout: 8000,
          killSignal: 'SIGKILL'
        }
      );
      let out = '',
        err = '';
      proc.stdout.on('data', (chunk) => {
        out += chunk;
      });
      proc.stderr.on('data', (chunk) => {
        err += chunk;
      });
      proc.stdin.end(JSON.stringify(data));
      const [code, signal] = await once(proc, 'close');
      return { code, signal, out, err };
    };
    const [plan, acceptance] = await Promise.all([
      run(
        preview.child,
        ['preflight', '--dry-run'],
        preview.vars,
        h.selection({
          issue: 'github:org/project#826',
          ref: '826',
          attempt: 'other'
        })
      ),
      run(w.child, ['accept', w.id, '0'])
    ]);
    assert.deepEqual(
      [plan.code, acceptance.code],
      [0, 0],
      JSON.stringify({ plan, acceptance })
    );
    assert.equal(JSON.parse(plan.out).restricted, false);
    assert.equal(JSON.parse(acceptance.out).accepted, w.id);
    const worker = (cmd: string, ...args: string[]) =>
      h.call(w.child, [cmd, w.id, ...args], {});
    const owner = (cmd: string, data?: object, ...args: string[]) =>
      h.call(reviewer.child, [cmd, w.id, ...args], data, reviewer.vars);
    assert.equal(worker('enter').status, 0);
    assert.equal(h.ok(worker('verdict', head)).tree, 'unchanged');

    // Expiry still bars worker access and use of an accepted return.
    const s = completion(h, w);
    const artifact = hash('findings');
    const binding = g.placement.binding;
    writeFileSync(join(g.vault, w.id + '.artifact'), 'findings', {
      mode: 0o600
    });
    s.say({ placement: binding, artifact });
    const exit = {
      task: h.source.task,
      binding,
      reconciled: true,
      survivors: [],
      proof: 'verified exit'
    };
    const delivered = {
      ...exit,
      artifact,
      completion: {
        task: s.done,
        rows: [{ ...s.idle, parentThreadId: reviewer.child }]
      }
    };
    h.guardTime(until);
    for (const cmd of ['enter', 'input', 'paid', 'result'])
      h.held(worker(cmd), /expired/);
    h.held(worker('verdict', head), /expired/);
    h.t3.change(w.child, { activeRunId: null, pendingBackgroundTasks: [] });
    h.held(owner('tree'), /expired/);
    h.held(owner('verdict', delivered, head), /expired/);
    h.held(owner('settle', delivered), /expired/);
    h.ok(owner('revoke-assignment'));
    h.held(owner('settle', delivered));
    h.ok(owner('settle', exit));
  });
}

for (const outcome of ['noStart', 'cancelled']) {
  it(`reconciles a revoked linked worker after its deadline with proof of ${outcome}`, () => {
    using h = linked('linked');
    const watcher = linkedWatcher(h, 'implement');
    const until = h.offer.observedAt + 60;
    const g = granted(
      h,
      {
        authorization: { ...h.source.authorization, until }
      },
      '701',
      watcher
    );
    g.publish();
    const launch = outcome === 'cancelled' ? g.launch() : null;
    const id = launch?.id ?? h.ok(g.dispatch()).assignment;
    const owner = (command: string, data?: object) =>
      h.call(watcher.child, [command, id], data, watcher.vars);
    h.ok(owner('revoke-assignment'));
    h.guardTime(until);
    g.publish({}, g.refresh());
    assert.equal(h.call(watcher.child, ['enter', watcher.id]).status, 0);
    const proof = {
      task: h.source.task,
      binding: g.placement.binding,
      reconciled: true,
      survivors: [],
      proof: 'request, commands and descendants verified'
    };
    const refusal = { noStart: 'refusedBeforeStart', request: 'w-' + id };
    const settle = (extra = {}) => owner('settle', { ...proof, ...extra });
    const preview = () =>
      dry(
        h,
        { attempt: 'retry', placement: h.placement },
        watcher.child,
        watcher.vars
      );
    h.held(settle());
    h.held(preview(), /unresolved/);
    if (launch) {
      const receipt = () => owner('receipt', launch.reply);
      h.held(settle(refusal));
      g.publish({ grant: {} });
      h.held(receipt());
      g.publish();
      h.ok(receipt());
      h.ok(receipt());
      h.held(h.accept(id, launch.child), /revoked/);
      h.held(settle());
      h.t3.change(launch.child, {
        activeRunId: null,
        status: 'cancelled',
        pendingBackgroundTasks: ['command']
      });
      h.held(settle());
      h.t3.change(launch.child, { pendingBackgroundTasks: [] });
    } else {
      h.held(settle({ ...refusal, request: 'other' }));
    }
    const evidence = launch ? {} : refusal;
    for (const change of [
      { current: false },
      { expiresAt: until },
      { admission: {} },
      { lease: 'old' }
    ]) {
      g.publish(change);
      h.held(settle(evidence));
    }
    for (const dir of [h.clone, h.target])
      assert.equal(g.loop(dir, 'continue').outstanding[0].id, g.attempt);
    g.publish({}, g.refresh());
    h.ok(settle(evidence));
    const settlement = {
      id: g.attempt,
      state: launch ? 'ended' : 'noStart',
      proof: id
    };
    g.publish({ settlement });
    for (const dir of [h.clone, h.target]) {
      g.loop(
        dir,
        'finish',
        g.attempt,
        launch ? 'error' : 'noStart',
        JSON.stringify([settlement])
      );
      assert.deepEqual(g.loop(dir, 'continue').outstanding, []);
    }
    h.ok(settle(evidence));
    h.ok(preview());
    h.held(settle({ ...evidence, proof: 'different exit' }), /conflict/);
    h.held(preview(), /unresolved/);
  });
}

for (const use of ['implement', 'review', 'refine']) {
  it(`settles a linked return under the shared ${use} queue's own bindings`, () => {
    using h = linked('linked');
    const skill = use + '-issue';
    const installed = join(h.registry, skill + '-queue');
    const watcher = linkedWatcher(h, use);
    const { vars } = watcher;
    const call = (args: string[], input: object) =>
      h.call(watcher.child, args, input, vars);
    if (use !== 'implement') h.offer.isolation = 'shared';
    const g = granted(
      h,
      {
        use,
        skill,
        reviewed: h.source.worktree.base,
        fresh: true,
        readOnly: use !== 'implement',
        independent: true
      },
      null,
      watcher
    );
    const w = g.launch();
    const receipt = () => call(['receipt', w.id], w.reply);
    g.duringShow(w.child, { effort: {} });
    h.held(receipt());
    g.publish();
    h.ok(receipt());
    g.publish({ admission: {} });
    h.held(receipt());
    g.publish();
    h.ok(receipt());
    g.duringShow(w.child, { current: false });
    h.held(h.accept(w.id, w.child));
    g.duringShow(w.child, { current: true });
    h.held(h.accept(w.id, w.child));
    g.publish();
    h.ok(h.accept(w.id, w.child));
    const enter = () => h.call(w.child, ['enter', w.id]);
    g.duringShow(w.child, { current: false });
    h.held(enter());
    // Both samples must authorize the action, but a legitimate refresh may differ.
    g.duringShow(w.child, { expiresAt: h.offer.expiresAt + 1 });
    h.held(enter());
    g.publish();
    assert.equal(enter().status, 0);
    for (const change of [
      { worktreePath: h.launch },
      { activeRunId: 'other' },
      { runtimeMode: 'approval-required' }
    ]) {
      h.t3.changeDuringConfigure(w.child, change);
      h.held(enter());
      h.t3.change(w.child, {});
    }
    h.t3.changeDuringConfigure(w.child, {
      updatedAt: new Date().toISOString()
    });
    assert.equal(enter().status, 0);
    h.t3.change(w.child, { worktreePath: w.cwd });
    const s = completion(h, w);
    const artifact = hash('work');
    const binding = g.placement.binding;
    writeFileSync(join(g.vault, w.id + '.artifact'), 'work', { mode: 0o600 });
    s.say({ placement: binding, artifact });
    h.t3.change(w.child, { activeRunId: null, pendingBackgroundTasks: [] });
    const returned = {
      task: s.done,
      rows: [{ ...s.idle, parentThreadId: watcher.child }]
    };
    const read = spawnSync(
      'sh',
      [join(installed, 'templates/work-loop.sh'), 'worker-result', w.id],
      {
        cwd: h.clone,
        env: { ...h.env, ...vars },
        encoding: 'utf8',
        input: JSON.stringify(returned)
      }
    );
    assert.equal(h.ok(read).state, 'result');
    const proof = {
      task: h.source.task,
      binding,
      artifact,
      reconciled: true,
      survivors: [],
      proof: 'verified subtree',
      completion: returned
    };
    h.held(call(['settle', w.id], { ...proof, artifact: hash('other') }));
    const args = ['verdict', w.id, h.source.worktree.base];
    h.held(h.call('main', args, proof));
    if (use === 'review')
      assert.equal(h.ok(call(args, proof)).tree, 'unchanged');
    else h.held(call(args, proof));
    for (const change of [{ expiresAt: 0 }, { grant: {} }]) {
      g.duringShow(w.child, change);
      h.held(call(['settle', w.id], proof));
      assert.equal(h.record(w.id).settled, null);
      g.publish();
    }
    h.ok(call(['settle', w.id], proof));
    assert.deepEqual(
      h
        .ok(h.call('main', ['status']))
        .assignments.map((a: { id: string }) => a.id),
      [watcher.id]
    );
  });
}

it('defers when the coordinator lock changed hands after the last adapter read', () => {
  using h = linked();
  const g = granted(h);
  g.publish();
  assert.equal(g.lock('release', g.attempt).status, 0);
  assert.equal(g.lock('acquire', '2-2-00000001', h.source.ref).status, 0);
  h.held(g.dispatch());
  assert.deepEqual(h.ok(h.call('main', ['status'])).assignments, []);
  assert.match(g.lock('judge').stdout, /run=2-2-00000001/);
});

for (const valid of [true, false]) {
  it(
    `checks linked private binding and ` +
      (valid ? 'confirms the stored result' : 'rejects another assignment'),
    async () => {
      using h = linked();
      const state = join(h.base, 'private');
      mkdirSync(state, { mode: 0o700 });
      mkdirSync(join(h.base, 'templates'), { mode: 0o700 });
      const tool = join(h.base, 'templates', 'project-store.py');
      const binding = 'ab'.repeat(16);
      const resolved = JSON.stringify({ mode: 'external', state, id: binding });
      writeFileSync(tool, `print('${resolved}')`, { mode: 0o600 });
      Object.assign(h.env, { resolved });
      h.offer.start = 'local:7';
      h.placement.state = h.offer.identity.state = hash(
        'private operational state'
      );
      const request = {
        issue: h.offer.start,
        ref: '7',
        project: { state, binding, tool },
        private: true,
        storedOutput: true,
        prompt: undefined,
        input: { brief: 'private details' }
      };
      const g = granted(h, request, null);
      const w = g.launch();
      const text = JSON.stringify(w.arguments);
      for (const hidden of [request.issue, state, binding, request.input.brief])
        assert.ok(!text.includes(hidden), hidden);
      h.ok(h.call('main', ['receipt', w.id], w.reply));
      h.held(
        h.call(w.child, ['accept', w.id, '0'], undefined, {
          resolved: '{"mode":"ordinary"}'
        })
      );
      h.ok(h.accept(w.id, w.child));
      g.publish({ identity: { ...h.offer.identity, state: hash('changed') } });
      h.held(h.call(w.child, ['input', w.id]));
      g.publish();
      assert.deepEqual(h.ok(h.call(w.child, ['input', w.id])), request.input);
      const s = completion(h, w);
      const result = {
        placement: g.placement.binding,
        artifact: hash('private patch')
      };
      writeFileSync(join(g.vault, w.id + '.artifact'), 'private patch', {
        mode: 0o600
      });
      const assignment = valid ? w.id : 'another-assignment';
      if (valid) {
        const writer = spawn('python3', ['-I', h.guard, 'result', w.id], {
          cwd: w.cwd,
          env: { ...h.env, T3CODE_THREAD_ID: w.child }
        });
        const closed = once(writer, 'close');
        // Fill the pipe so the guard has to start reading before we withdraw the grant.
        assert.equal(writer.stdin.write(' '.repeat(2 ** 22)), false);
        await once(writer.stdin, 'drain');
        g.publish({ grant: {} });
        writer.stdin.end(JSON.stringify({ assignment, ...result }));
        assert.equal((await closed)[0], 1);
        assert.equal(h.record(w.id).result, null);
        g.publish();
      }
      h.ok(h.call(w.child, ['result', w.id], { assignment, ...result }));
      s.say({});
      if (valid)
        assert.deepEqual(s.read().result, { assignment: w.id, ...result });
      else assert.equal(s.read().state, 'indeterminate');
    }
  );
}
