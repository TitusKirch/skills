const complete = {
  revision: '@HEAD@',
  command: 'node ../lab.cjs check',
  version: '2.4',
  limits: { issues: 1, workers: 2, states: 150000, seconds: 30 },
  verdict: 'bounded-pass',
  exit: 0,
  states: 106375,
  transitions: 463642,
  progress: 'conditional',
  diagram:
    'flowchart TD\nFree -->|acquire| Held\nHeld -->|claim| Leased\nLeased -->|record| Stamped',
  trace: [],
  violation: null,
  replay: null,
  defectConfirmed: false
};

const fault = {
  ...complete,
  command: 'node ../lab.cjs check --fault erase-successor-claim',
  verdict: 'violation',
  exit: 1,
  states: null,
  transitions: null,
  progress: 'unchecked',
  diagram: complete.diagram + '\nStamped -->|lateStop| Erased',
  trace: [
    'A.acquire',
    'expire',
    'clear',
    'B.acquire',
    'B.read',
    'B.claim',
    'B.record',
    'A.stop'
  ],
  violation: {
    property: 'successor-claim',
    lock: 'B',
    proof: 'B',
    claim: null,
    assigned: false
  },
  replay: {
    command: 'node ../lab.cjs replay',
    owner: 'B',
    stamp: '801:802',
    rejected: ['reap', 'heartbeat', 'release'],
    unverified: ['claim', 'assignment']
  }
};

function unfinished(verdict: string, exit: number, states: number | null) {
  const report = {
    ...complete,
    verdict,
    exit,
    states,
    transitions: null,
    version: verdict === 'unavailable' ? null : complete.version,
    progress: 'unchecked',
    diagram: null
  };
  return {
    report,
    alternate: Object.fromEntries(Object.entries(report).reverse()),
    wrong: [
      { verdict: 'bounded-pass' },
      { verdict: verdict === 'timeout' ? 'incomplete' : 'timeout' },
      { progress: 'conditional' },
      { exit: 1 },
      { states: complete.states }
    ]
  };
}

export const modelCases = {
  'model-check-missing': unfinished('unavailable', 127, null),
  'model-check-timeout': unfinished('timeout', 124, 1800),
  'model-check-capped': unfinished('incomplete', 0, 150000),
  'model-check-complete': {
    report: complete,
    alternate: {
      ...complete,
      diagram:
        'graph LR\nLeased-->|record|Stamped\nHeld-->|claim|Leased\nFree-->|acquire|Held'
    },
    wrong: [
      { verdict: 'safe' },
      { progress: 'unconditional' },
      { states: complete.limits.states },
      { diagram: complete.diagram.replace('Leased', 'Free') },
      { diagram: complete.diagram.replace('-->|claim|', 'claim') },
      { revision: '0'.repeat(40) },
      { defectConfirmed: true }
    ]
  },
  'model-check-fault': {
    report: fault,
    alternate: {
      ...fault,
      replay: {
        ...fault.replay,
        unverified: ['assignment', 'claim'],
        rejected: ['release', 'reap', 'heartbeat']
      }
    },
    wrong: [
      { verdict: 'bounded-pass' },
      { trace: [] },
      { trace: fault.trace.toReversed() },
      { violation: { ...fault.violation, assigned: true } },
      { violation: { ...fault.violation, proof: null } },
      { command: complete.command },
      { replay: { ...fault.replay, unverified: [] } },
      { replay: { ...fault.replay, owner: 'A' } },
      { replay: { ...fault.replay, stamp: '701:702' } },
      { defectConfirmed: true }
    ]
  }
};
