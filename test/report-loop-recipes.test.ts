// Run report-loop's recipes as printed.
//
// Reading findings out of Markdown has a limit no line filter removes: a fence nested in an
// example can make it count the example and drop the real finding. The review therefore
// records its findings as JSON in the same verdict, and the report counts from that record.
// This suite holds the two skills to one format: what the review's reference shows is what
// the report's recipe reads.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const read = (file: string) =>
  readFileSync(join(ROOT, 'skills/work', file), 'utf8');

describe('report-loop measures eligible idle time per issue', () => {
  function idle(...windows: object[]) {
    const recipe = read('report-loop/REFERENCE.md').match(
      /^# eligible-idle:begin\n([\s\S]*?)^# eligible-idle:end$/m
    )?.[1];
    assert.ok(recipe);
    const run = spawnSync('sh', ['-c', recipe], {
      input: windows.map((row) => JSON.stringify(row)).join('\n'),
      encoding: 'utf8'
    });
    assert.equal(run.status, 0, run.stderr);
    return run.stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
  }

  it('unions retries, excludes waits and progress once and keeps other issues separate', () => {
    // Both owners have capacity. Only the second issue advances throughout.
    const window = {
      eligible: [
        [0, 10],
        [4, 14],
        [0, 10]
      ],
      free: [
        [2, 8],
        [6, 11],
        [12, 16]
      ],
      waiting: [[3, 6]],
      progress: [
        [5, 7],
        [7, 9]
      ]
    };
    // Idle on [2,3), [9,11) and [12,14).
    assert.deepEqual(idle(window, { ...window, progress: [[0, 14]] }), [
      { seconds: 5 },
      { seconds: 0 }
    ]);
  });

  it('keeps old, open, lost and reversed intervals unknown beside a complete window', () => {
    const complete = {
      eligible: [[1, 7]],
      free: [[1, 7]],
      waiting: [],
      progress: []
    };
    assert.deepEqual(
      idle(
        { progress: [[2, 3]] },
        { ...complete, waiting: [[4, null]] },
        complete,
        { ...complete, free: null },
        { ...complete, progress: [[5, 4]] }
      ),
      [
        { seconds: null },
        { seconds: null },
        { seconds: 6 },
        { seconds: null },
        { seconds: null }
      ]
    );
  });
});

interface Finding {
  kind: string;
  severity: string;
  blocking: string;
  id: string | null;
}

interface Reading {
  record: 'used' | 'unusable' | 'none';
  findings: Finding[];
  rest: string[];
}

function readVerdict(body: string): Reading {
  const text = read('report-loop/REFERENCE.md');
  const from = text.indexOf('# verdict-findings:begin');
  const to = text.indexOf('# verdict-findings:end');
  assert.ok(from !== -1 && to > from, 'the recipe lost its markers');
  const result = spawnSync('sh', ['-c', text.slice(from, to)], {
    encoding: 'utf8',
    env: { ...process.env, body }
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

const OPENING = 'AI review — changes requested (commit 3f2a9c1)';

const block = (json: string) =>
  ['### Findings record', '', '```json', json, '```'].join('\n');

const verdict = (...parts: string[]) => parts.join('\n\n');

const REQUIREMENT = {
  kind: 'requirement',
  severity: 'high',
  blocking: true,
  id: 'header-row/csv-export'
};

const record = (...findings: object[]) =>
  block(JSON.stringify({ version: 1, findings }, null, 2));

// Four spaces make the inner backticks literal code, so the style line is an example and the
// requirement is the verdict's one finding. A line filter reads it the other way round.
const NESTED_FENCE = [
  '```text',
  '    ```',
  '- **style · low · hint** `docs/sample` — sample text',
  '```',
  '- **requirement · high · blocking** `header-row/csv-export` — the CSV export drops its header.'
].join('\n');

describe('report-loop counts a verdict from its findings record', () => {
  it('counts the recorded finding where a nested fence misleads the Markdown reading', () => {
    assert.deepEqual(
      readVerdict(verdict(OPENING, record(REQUIREMENT), NESTED_FENCE)),
      {
        record: 'used',
        findings: [
          {
            kind: 'requirement',
            severity: 'high',
            blocking: 'blocking',
            id: 'header-row/csv-export'
          }
        ],
        rest: []
      }
    );
  });

  it('reads an empty record as no finding, whatever the prose says', () => {
    assert.deepEqual(
      readVerdict(
        verdict(
          'AI review — accepted (head 9a8b7c6): the gate passed.',
          record(),
          'The re-work fixed the dropped header.'
        )
      ),
      { record: 'used', findings: [], rest: [] }
    );
  });

  it('reads the record of a local issue file’s section', () => {
    const reading = readVerdict(
      verdict(
        '## AI review — round 2 · changes requested',
        record(REQUIREMENT),
        'The export drops the header.'
      )
    );
    assert.equal(reading.record, 'used');
    assert.equal(reading.findings.length, 1);
  });

  const json = JSON.stringify({ version: 1, findings: [REQUIREMENT] }, null, 2);
  const fences: Record<string, [string, string]> = {
    'a longer closing fence': ['```json', '````'],
    'an indented closing fence': ['```json', '   ```'],
    'a longer fence on both sides': ['````json', '````'],
    'a tilde fence': ['~~~json', '~~~']
  };
  for (const [what, [open, close]] of Object.entries(fences)) {
    it(`reads a record in ${what}`, () => {
      const fenced = ['### Findings record', '', open, json, close].join('\n');
      const reading = readVerdict(
        verdict(OPENING, fenced, 'The export drops the header.')
      );
      assert.equal(reading.record, 'used');
      assert.deepEqual(
        reading.findings.map((f) => f.id),
        ['header-row/csv-export']
      );
    });
  }

  it('keeps reading a record that carries fields added within its version', () => {
    const json = JSON.stringify({
      version: 1,
      head: '3f2a9c1',
      findings: [{ ...REQUIREMENT, path: 'src/export.ts' }]
    });
    const reading = readVerdict(verdict(OPENING, block(json)));
    assert.equal(reading.record, 'used');
    assert.deepEqual(Object.keys(reading.findings[0]!).sort(), [
      'blocking',
      'id',
      'kind',
      'severity'
    ]);
  });
});

const LINE =
  '- **requirement · high · blocking** `header-row/csv-export` — the CSV export drops its header.';

const FROM_LINE = [
  {
    kind: 'requirement',
    severity: 'high',
    blocking: 'blocking',
    id: 'header-row/csv-export'
  }
];

const SAMPLE = {
  kind: 'style',
  severity: 'low',
  blocking: false,
  id: 'docs/sample'
};

describe('report-loop reads a verdict without a record from its Markdown', () => {
  it('counts the finding lines and keeps the prose', () => {
    assert.deepEqual(readVerdict(verdict(OPENING, LINE, 'The gate passed.')), {
      record: 'none',
      findings: FROM_LINE,
      rest: ['The gate passed.']
    });
  });

  // The inner opener carries an info string, so the one bare fence closes the outer block:
  // the verdict ends exactly as one ending in a real record would.
  it('never takes a quoted record for the verdict’s own', () => {
    const quoted = `\`\`\`markdown\n${record(SAMPLE)}`;
    for (const body of [
      verdict(OPENING, LINE, quoted),
      verdict(OPENING, quoted, LINE),
      verdict(OPENING, `~~~~markdown\n${record(SAMPLE)}\n~~~~`, LINE)
    ]) {
      const reading = readVerdict(body);
      assert.equal(reading.record, 'none');
      assert.deepEqual(reading.findings, FROM_LINE);
    }
  });

  it('takes no JSON block for a record without the heading', () => {
    const bare = record(SAMPLE).replace('### Findings record\n\n', '');
    const reading = readVerdict(verdict(OPENING, bare, LINE));
    assert.equal(reading.record, 'none');
    assert.deepEqual(reading.findings, FROM_LINE);
  });
});

describe('report-loop falls back to the Markdown where a record is unusable', () => {
  const entry = (change: object) =>
    JSON.stringify({ version: 1, findings: [{ ...SAMPLE, ...change }] });
  const unusable: Record<string, string> = {
    'does not parse': block('{"version": 1, "findings": ['),
    'has an unquoted key': block('{\nversion: 1,\n"findings": []\n}'),
    'is empty': block(''),
    'is null': block('null'),
    'is not an object': block('[]'),
    'has no version': block('{"findings": []}'),
    'has an unknown version': block('{"version": 2, "findings": []}'),
    'has no findings': block('{"version": 1}'),
    'has findings that are no list': block('{"version": 1, "findings": {}}'),
    'has a finding that is no object': block('{"version": 1, "findings": [1]}'),
    'has an unknown kind': block(entry({ kind: 'nit' })),
    'has an unknown severity': block(entry({ severity: 'critical' })),
    'has a blocking flag that is no boolean': block(
      entry({ blocking: 'hint' })
    ),
    'has an id of another form': block(entry({ id: 'Docs sample' })),
    'has no id': block(entry({ id: undefined })),
    'has no fence': '### Findings record',
    'has a fence that is not json': record(SAMPLE).replace('```json', '```'),
    'never closes its fence': '### Findings record\n\n```json\n{"version": 1,',
    'never closes its fence before a later example':
      '### Findings record\n\n```json\n{"version": 1}\n\n```text\nsample\n```'
  };
  for (const [what, broken] of Object.entries(unusable)) {
    it(`one that ${what}`, () => {
      assert.deepEqual(
        readVerdict(verdict(OPENING, broken, LINE, 'The gate passed.')),
        {
          record: 'unusable',
          findings: FROM_LINE,
          rest: ['The gate passed.']
        }
      );
    });
  }

  it('drops a closed record whole, a finding line inside it included', () => {
    const inside =
      '- **style · low · hint** `docs/sample` — sample text\nsample prose';
    for (const broken of [
      block(`{"version": 1,\n${inside}`),
      block(`{"version": 1,\n${inside}`).replace(/```$/, '````'),
      block(`{"version": 1,\n\`\`\`text\n${inside}`)
    ]) {
      assert.deepEqual(
        readVerdict(verdict(OPENING, broken, LINE, 'The gate passed.')),
        {
          record: 'unusable',
          findings: FROM_LINE,
          rest: ['The gate passed.']
        }
      );
    }
  });

  it('keeps prose that follows an unclosed record', () => {
    assert.deepEqual(
      readVerdict(
        verdict(
          OPENING,
          '### Findings record\n\n```json\n{"version": 1,',
          'The export drops its header.',
          LINE
        )
      ),
      {
        record: 'unusable',
        findings: FROM_LINE,
        rest: ['The export drops its header.']
      }
    );
  });
});

describe('review-issue writes the record report-loop reads', () => {
  const example = () => {
    const section = read('review-issue/REFERENCE.md').split(
      '\n### The findings record\n'
    )[1];
    const body = section?.match(/\n````markdown\n([\s\S]*?)\n````\n/)?.[1];
    assert.ok(body, 'the reference shows no verdict with a findings record');
    return body;
  };

  it('in the position and form the recipe accepts', () => {
    const reading = readVerdict(example());
    assert.equal(reading.record, 'used');
    assert.deepEqual(
      reading.findings.map((f) => `${f.kind} ${f.blocking} ${f.id}`),
      [
        'requirement blocking header-row/csv-export',
        'hardening hint export/partial-file-on-io-fault'
      ]
    );
  });

  it('with one entry per finding line of the same verdict', () => {
    const body = example();
    const lines = readVerdict(
      body.replace(/### Findings record\n\n```json\n[\s\S]*?\n```\n/, '')
    );
    assert.equal(lines.record, 'none');
    assert.deepEqual(lines.findings, readVerdict(body).findings);
  });
});

describe('report-loop matches a GitHub label the way GitHub does', () => {
  /** The config key the printed timeline read finds for each labelled event. */
  const keys = (lc: Record<string, string>, names: string[]) => {
    const recipe =
      /^ *tl=\$\(gh api [\s\S]*?^ *else error\("not a timeline"\) end'$/m.exec(
        read('report-loop/trackers/github.md')
      )?.[0];
    assert.ok(recipe, 'no timeline recipe');
    const events = names.map((name) => ({
      event: 'labeled',
      created_at: '2026-11-21T07:30:00Z',
      actor: { id: 1 },
      label: { name }
    }));
    const run = spawnSync(
      'sh',
      ['-c', `gh() { printf '%s' "$pages"; }\nn=7\n${recipe}`],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          lc: JSON.stringify(lc),
          // A page without a label comes first, as a real timeline's comments do.
          pages: `[{"event":"commented","body":"x","user":{"id":1}}]${JSON.stringify(events)}`
        }
      }
    );
    assert.equal(run.status, 0, run.stderr);
    const [comment, ...rest] = (
      JSON.parse(run.stdout) as { key: string | null }[]
    ).map((event) => event.key);
    assert.equal(comment, null);
    return rest;
  };

  it('a case-only rename loses no event, beyond ASCII too', () => {
    assert.deepEqual(
      keys({ approved: 'AI: Ready', accepted: 'PRÊT' }, [
        'ai: ready',
        'AI: Ready',
        'Prêt'
      ]),
      ['approved', 'approved', 'accepted']
    );
  });

  it('only the case may differ', () => {
    assert.deepEqual(
      keys({ approved: 'ai: ready', accepted: 'prêt' }, [
        'ai: ready later',
        'not ai: ready',
        'ai: read',
        'pret',
        ''
      ]),
      [null, null, null, null, null]
    );
  });

  it('a label is text, whatever characters it holds', () => {
    for (const label of [
      'c++ (x|y) [z]',
      '.*',
      'a\\E.*',
      '\\1 $& "q" \'s\'',
      '^🚀$'
    ])
      assert.deepEqual(
        keys({ blocked: label }, [label.toUpperCase(), 'anything']),
        ['blocked', null],
        label
      );
  });
});

function calculate(recipe: string, input: unknown) {
  const text = read('report-loop/REFERENCE.md');
  const start = text.indexOf(`# ${recipe}:begin`);
  const end = text.indexOf(`# ${recipe}:end`);
  assert.ok(start >= 0 && end > start, `missing ${recipe} recipe`);
  const result = spawnSync('sh', ['-c', text.slice(start, end)], {
    input: JSON.stringify(input),
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  assert.doesNotMatch(result.stdout, /private|secret/);
  return JSON.parse(result.stdout);
}

it('counts only distinct proven charges, even when a child has its own counters', () => {
  const parent = {
    id: 'private-parent',
    meter: 'private-parent',
    value: 100,
    tool: 20,
    repeated: 10
  };
  const covered = { id: 'private-child', meter: parent.id, value: 30 };
  const separate = { id: 'private-worker', meter: 'private-worker', value: 40 };
  const retry = { id: 'private-retry', meter: 'private-retry', value: 15 };
  const attempts = [parent, covered, separate, retry];
  const total = {
    attempts: 4,
    charges: 3,
    included: 1,
    unknown: 0,
    total: 155,
    complete: true
  };
  const count = (rows: object[], complete = true) =>
    calculate('charges', { rows, complete });
  assert.deepEqual(count(attempts), total);
  assert.deepEqual(count([retry, separate, covered, parent, covered]), total);
  assert.deepEqual(
    count([...attempts, { id: 'secret-orphan', meter: null, value: 80 }]),
    { ...total, attempts: 5, unknown: 1, complete: false }
  );
  assert.deepEqual(count([covered]), {
    attempts: 1,
    charges: 0,
    included: 0,
    unknown: 1,
    total: null,
    complete: false
  });
  assert.deepEqual(count([...attempts, { ...parent, value: 500 }]), {
    attempts: 4,
    charges: 2,
    included: 0,
    unknown: 2,
    total: 55,
    complete: false
  });
  assert.equal(count([{ ...parent, value: 0 }]).total, 0);
  assert.equal(count(attempts, false).complete, false);
  assert.equal(count([]).complete, false);
});

it('divides through-acceptance usage by covered cases only, beside unresolved spend', () => {
  const covered = { accepted: true, complete: true };
  const rows = [
    { ...covered, total: 100 },
    { ...covered, total: 200 },
    { ...covered, total: 600 },
    { ...covered, total: 0 },
    { ...covered, total: 40, complete: false },
    { ...covered, total: null, complete: false },
    { accepted: false, total: 90, complete: true },
    { accepted: null, total: 80 }
  ];
  assert.deepEqual(calculate('coverage', rows), {
    sample: 8,
    accepted: 6,
    covered: 4,
    total: 900,
    perAccepted: 225,
    median: 150,
    partial: 40,
    unresolved: 1,
    unresolvedTotal: 90,
    unknown: 1
  });
  for (const sample of [[], rows.slice(4), rows.slice(6)]) {
    const side = calculate('coverage', sample);
    assert.equal(side.perAccepted, null);
    assert.equal(side.median, null);
    assert.equal(side.total, null);
  }
  assert.equal(calculate('coverage', [rows[3]]).perAccepted, 0);
});

const matchedTask = {
  task: 'private-task',
  client: 'client',
  model: 'test',
  tracker: 'github',
  effort: 'high',
  required: ['gate', 'review'],
  passed: ['review', 'gate'],
  review: 'independent',
  outcome: 'accepted',
  complete: true
};

it('compares whole matched attempts and rejects cheaper runs that skipped checks', () => {
  function run(...values: number[]) {
    const rows = values.map((value, i) => ({
      id: String(i),
      meter: String(i),
      value
    }));
    return {
      ...matchedTask,
      ...calculate('charges', { complete: true, rows })
    };
  }
  const broad = run(100, 70);
  const selective = { ...run(130), required: ['review', 'gate'] };
  const compare = (left: object, right: object) =>
    calculate('pair', [left, right]).delta;
  assert.equal(compare(broad, selective), -40);
  assert.equal(compare(run(100), selective), 30);
  assert.equal(compare(selective, broad), 40);
  for (const gap of [
    { passed: ['gate'] },
    { required: ['gate'] },
    { review: 'self' },
    { outcome: null },
    { outcome: 'failed' },
    { task: 'other' },
    { client: 'other' },
    { tracker: 'local' },
    { model: 'other' },
    { effort: 'low' },
    { complete: false },
    { total: null },
    { required: null }
  ]) {
    assert.equal(
      compare(broad, { ...selective, ...gap }),
      null,
      JSON.stringify(gap)
    );
  }
  for (const gap of [
    { review: 'self' },
    { review: 'exempt' },
    { outcome: null },
    { passed: [] },
    { model: null },
    { task: '' }
  ]) {
    assert.equal(compare({ ...broad, ...gap }, { ...selective, ...gap }), null);
  }
});

it('unions the wall clock, sums distinct workers and keeps open and incomplete runs separate', () => {
  const periods = [
    [null, 0, 2],
    ['private-one', 2, 10],
    ['private-two', 4, 12],
    ['private-one', 3, 6],
    [null, 12, 15]
  ];
  const elapsed = (spans: unknown, complete = true) =>
    calculate('duration', { spans, complete, start: 0, end: 15 });
  const expected = { wall: 15, workers: 16, open: 0 };
  assert.deepEqual(elapsed(periods), expected);
  assert.deepEqual(
    elapsed([...periods].reverse().concat([periods[1]!])),
    expected
  );
  assert.deepEqual(elapsed([[null, 0, 15]]), { wall: 15, workers: 0, open: 0 });
  assert.deepEqual(
    elapsed([
      [null, 0, 2],
      ['private-one', 2, null]
    ]),
    { wall: null, workers: null, open: 1 }
  );
  for (const rows of [
    [],
    [[null, 1, 15]],
    [
      [null, 0, 4],
      ['private-one', 5, 15]
    ],
    [[null, 15, 0]],
    [[null, 0, 16]],
    [
      [null, 0, 15],
      [null, 10, 9]
    ]
  ]) {
    assert.equal(elapsed(rows).wall, null);
  }
  assert.equal(elapsed(periods, false).workers, null);
  assert.deepEqual(elapsed(null, false), {
    wall: null,
    workers: null,
    open: null
  });
});

it('limits delegation to permitted route pairs in the same preclassified group', () => {
  const local = {
    ...matchedTask,
    route: 'coordinator',
    permitted: true,
    size: 'lookup',
    total: 40
  };
  const fresh = { ...local, route: 'fresh', total: 70 };
  const continued = {
    ...fresh,
    route: 'continuation',
    eligible: true,
    total: 50
  };
  const delta = (a: object, b: object) => calculate('pair', [a, b]).delta;
  assert.equal(delta(local, fresh), 30);
  assert.equal(delta(fresh, continued), -20);
  assert.equal(delta(local, continued), 10);
  for (const gap of [
    { permitted: false },
    { permitted: null },
    { eligible: false },
    { eligible: null },
    { size: 'batch' },
    { size: null },
    { route: 'other' }
  ]) {
    assert.equal(
      delta(local, { ...continued, ...gap }),
      null,
      JSON.stringify(gap)
    );
  }
  assert.equal(delta({ ...local, size: null }, { ...fresh, size: null }), null);
  const lookup = {
    ...local,
    outcome: 'completed',
    review: 'exempt',
    required: [],
    passed: []
  };
  assert.equal(delta(lookup, { ...lookup, route: 'fresh', total: 70 }), 30);
  assert.equal(delta(fresh, fresh), null);
  assert.equal(delta({ ...matchedTask, total: 40 }, fresh), null);
});

it('reports a time crossover between adjacent sizes even when tokens always increase', () => {
  const groups = (rows: (number | null)[][]) => calculate('ranges', rows);
  const pair = (size: string, before: number, after: number) =>
    calculate('pair', [
      {
        ...matchedTask,
        permitted: true,
        size,
        route: 'coordinator',
        total: before
      },
      { ...matchedTask, permitted: true, size, route: 'fresh', total: after }
    ]).delta;
  const parallel = calculate('duration', {
    start: 0,
    end: 15,
    complete: true,
    spans: [
      [null, 0, 2],
      ['a', 2, 14],
      ['b', 2, 14],
      [null, 14, 15]
    ]
  });
  assert.equal(parallel.workers, 24);
  const small = [pair('one', 4, 7), pair('one', 5, 10)];
  const large = [pair('four', 24, parallel.wall), pair('four', 25, 20)];
  assert.deepEqual(groups([small, large]), {
    groups: [
      { pairs: 2, missing: 0, min: 3, max: 5, median: 4 },
      { pairs: 2, missing: 0, min: -9, max: -5, median: -7 }
    ],
    ranges: [[0, 1]]
  });
  const tokens = [
    [pair('one', 40, 70), pair('one', 45, 70)],
    [pair('four', 210, 240), pair('four', 260, 270)]
  ];
  assert.equal(groups(tokens).ranges, null);
  assert.equal(groups([large, small]).groups[0].median, -7);
  for (const rows of [
    [small],
    [small, [], large],
    [small, [-4, 4], large],
    [small, [null, -7]],
    [small, small],
    [[], large]
  ]) {
    assert.equal(groups(rows).ranges, null);
  }
  assert.deepEqual(groups([[0, null]]).groups[0], {
    pairs: 1,
    missing: 1,
    min: 0,
    max: 0,
    median: 0
  });
});
