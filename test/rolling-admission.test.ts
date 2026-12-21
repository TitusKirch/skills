import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { it } from 'node:test';

import { ROOT, checkoutRuntime } from './helpers.ts';

type Candidate = {
  ref: string;
  mutex?: string[];
  wait?: { reason: string; until: string };
};

type Attempt = {
  ref: string;
  mutex?: string[];
  state: 'starting' | 'live' | 'ended' | 'noStart';
  priorDrain?: true;
};

type Snapshot = {
  cap: number;
  concurrency: number;
  scope: string[] | null;
  candidates: Candidate[];
  attempts: Attempt[];
  stopped?: string;
};

function admission(snapshot: Snapshot, queue: string) {
  const skill = join(ROOT, 'skills/work', queue);
  const script = join(skill, 'templates/work-loop.sh');
  const result = spawnSync('sh', [script, 'admit'], {
    input: JSON.stringify(snapshot),
    encoding: 'utf8',
    env: { ...process.env, ...checkoutRuntime(skill) }
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

const implement = 'implement-issue-queue';
const review = 'review-issue-queue';

it('refills the same slot beyond starts ten and twenty at fixed concurrency', () => {
  const queue = 'refine-issue-queue';
  for (const count of [9, 10, 11, 25]) {
    const scope = Array.from({ length: count }, (_, i) => `local:${i + 1}`);
    const snapshot: Snapshot = {
      cap: scope.length,
      concurrency: 2,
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
      concurrency: 2,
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
    concurrency: 2,
    scope: ['long', 'short', 'conflict', 'dependent', 'safe'],
    candidates: [
      { ref: 'conflict', mutex: ['group:docs'] },
      dependent,
      { ref: 'safe' }
    ],
    attempts: [long, { ref: 'short', state: 'ended' }]
  };

  assert.deepEqual(admission(snapshot, implement), {
    start: 'safe',
    action: 'start',
    waiting: [
      {
        ref: 'conflict',
        reason: 'mutex with long',
        until: 'that worker releases the slot'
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
    concurrency: 2,
    scope: ['a', 'conflict', 'b'],
    candidates: [
      { ref: 'a' },
      { ref: 'conflict', mutex: surviving.mutex },
      { ref: 'b' }
    ],
    attempts: [surviving]
  };
  assert.deepEqual(admission(snapshot, implement), {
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
        until: 'that worker releases the slot'
      }
    ]
  });

  snapshot.concurrency = 1;
  assert.equal(admission(snapshot, implement).start, null);
  assert.equal(
    admission(snapshot, implement).waiting[2].reason,
    'all worker slots occupied'
  );
  snapshot.attempts = [];
  snapshot.candidates = [{ ref: 'b' }];
  assert.equal(admission(snapshot, implement).start, 'b');
  snapshot.attempts.push({ ref: 'b', state: 'starting' });
  assert.equal(admission(snapshot, implement).start, null);
});

it('admits authorized arrivals and returned reviews only in continuous mode', () => {
  const snapshot: Snapshot = {
    cap: 5,
    concurrency: 2,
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
    concurrency: 2,
    scope: ['first', 'second', 'remaining'],
    candidates: [{ ref: 'first' }, { ref: 'second' }, { ref: 'remaining' }],
    attempts: [first]
  };

  assert.equal(admission(snapshot, implement).start, 'second');
  assert.equal(
    admission(snapshot, implement).waiting[0].reason,
    'worker already owns first'
  );
  first.state = 'ended';
  snapshot.attempts.push(second);
  snapshot.candidates = [{ ref: 'remaining' }];
  assert.equal(admission(snapshot, implement).action, 'wait');
  second.state = 'ended';
  assert.deepEqual(admission(snapshot, implement), {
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
    concurrency: 2,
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
