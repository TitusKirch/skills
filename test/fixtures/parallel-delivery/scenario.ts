import assert from 'node:assert/strict';

export const events = {
  first: 2,
  wake: 4,
  second: 5,
  integration: [3, 1],
  gate: 2,
  feedback: 1,
  decision: 15,
  baseChangeAfter: 1,
  capacity: 4,
  limit: 6,
  starts: [6, 2]
} as const;

export const a = 'github:acme/shop#1',
  b = 'github:acme/shop#2';
export const needs = { cpu: 1, memory: 1, disk: 1, provider: 1 };
export function budget(now: number) {
  const signal = {
    available: events.capacity,
    observedAt: now,
    expiresAt: now + 120
  };
  return {
    reconciled: true,
    deadline: now + 120,
    telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal }
  };
}

// Only freshness uses the wall clock. The same capacities cover workers
// and actual gates, including the gates requested by reviewers.
export function reservation(
  ids: string[],
  item?: string,
  kind: 'workers' | 'checks' = 'workers'
) {
  return JSON.stringify({
    ...budget(Math.floor(Date.now() / 1000)),
    item,
    mutex: [],
    needs: Object.fromEntries(
      Object.keys(needs).map((key) => [key, ids.length])
    ),
    [kind]: ids
  });
}

export function worker(n: number, station = 'implement', question?: string) {
  return {
    id: '1767225600-' + n + '-00000000',
    station,
    kind: 'start',
    worker: 'codex:fixture-' + station + '@high',
    ...(question ? { extra: true, question } : {})
  };
}
export type Worker = ReturnType<typeof worker>;
export const owner = worker(1);
export const left = worker(
  2,
  'implement',
  'Does the first field survive generation?'
);
export const right = worker(
  3,
  'implement',
  'Can the consumer read the second field?'
);
export const batch = [owner, left, right];
export const history = {
  baseline: {
    counts: { starts: 0, attempts: 0 },
    evidence: 'new fixture issue'
  },
  models: ['codex:fixture-implement@high', 'codex:fixture-review@high']
};

export function admission(run: Worker, issue: string, revision: string) {
  return [
    run.id,
    run.station,
    issue,
    revision,
    'drain',
    '[]',
    reservation([run.id])
  ];
}

export const proofFor = (
  git: (...args: string[]) => string,
  head: string,
  authority: string
) => {
  const [tree, base, generated] = git(
    'rev-parse',
    head + '^{tree}',
    'dev',
    head + ':consumer'
  ).split('\n');
  assert.ok(tree && base && generated);
  return {
    head,
    tree,
    base,
    generated,
    command: 'verify',
    dependencies: 'lock-v1',
    toolchain: 'v1',
    refs: 'dev',
    isolation: 'disposable',
    authority
  };
};

export const state = {
  active: false,
  phase: null,
  returned: false,
  integrated: false,
  reviewable: false,
  wait: null
};
