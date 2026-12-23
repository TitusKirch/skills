// Nothing leaves a config unless the issue calls it automatic or an answered question names it.
//
// The cases combine every retired or refusing setting with its kinds of values, at every place it
// can stand. What to expect is computed here, from the table in issue #855, never by the tool.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { isDeepStrictEqual } from 'node:util';
import { ROOT } from './helpers.ts';

type Json = null | boolean | number | string | Json[] | { [key: string]: Json };
type Doc = { [key: string]: Json };
interface Verdict {
  gaps: string[];
  rows: [scope: string, path: string, status: string, reason: string][];
  alone: Doc;
  again: Doc;
  answered: [row: number, choice: string, result: Doc | null][];
}

const LABELS: Record<string, string> = {
  approved: 'ai: approved',
  implementing: 'ai: implementing',
  awaitingReview: 'ai: awaiting review',
  reviewing: 'ai: reviewing',
  changesRequested: 'ai: changes requested',
  escalated: 'ai: escalated',
  accepted: 'ai: accepted',
  blocked: 'ai: blocked',
  needsTriage: 'needs triage',
  refining: 'ai: refining',
  awaitingApproval: 'ai: awaiting approval',
  hold: 'ai: hold'
};
const STEP = 'update-tituskirch-skills';
const ORDER = ['urgent', 'high', 'medium', 'low'];

// A setting by its current name, with its former names. `same` maps a value, as JSON, to what it
// says today. `true` and an absent key mean the same for a switch, but not for a schedule.
interface Setting {
  former: string[];
  same: Record<string, Json>;
  absent: Json | undefined;
  off?: true;
  values: Json[];
}
const kinds: Json[] = [false, null, true, 3, 'custom', []];
const setting = (
  former: string[],
  same: [Json, Json][],
  absent: Json | undefined,
  more: Partial<Setting> = {}
): Setting => ({
  former,
  same: Object.fromEntries(same.map(([a, b]) => [JSON.stringify(a), b])),
  absent,
  values: [...kinds, ...same.map(([value]) => value)],
  ...more
});
const DEFAULT = 'today’s default';
const unused = setting([], [['custom', DEFAULT], [true, DEFAULT]], DEFAULT); // prettier-ignore
const limit = setting([], [], DEFAULT);
const switches = (name: string, ...former: string[]) =>
  setting(former, [[name, true], [true, true], [false, false], [null, false]], true, { off: true }); // prettier-ignore
const step = (days: number, ...former: string[]) =>
  setting(
    former,
    [
      [{ days }, true],
      [true, true],
      [false, false]
    ],
    undefined,
    {
      off: true,
      values: [...kinds, { days }, { days: 14 }]
    }
  );
const SETTINGS: Record<string, Setting> = {
  grilling: switches('grilling', 'grillWith'),
  'work.resolveConflicts': switches(
    'resolving-merge-conflicts',
    'work.resolveConflictsWith'
  ),
  'work.diagnosingBugs': switches('diagnosing-bugs', 'work.diagnoseWith'),
  'work.priorityLabels': setting(
    [],
    [
      [ORDER, DEFAULT],
      [ORDER.map((name) => 'priority: ' + name), DEFAULT]
    ],
    DEFAULT
  ),
  'work.parallel': setting([], [[true, DEFAULT]], DEFAULT),
  'work.loop': setting([], [[{}, DEFAULT]], DEFAULT),
  'work.lock': setting([], [[{}, DEFAULT]], DEFAULT),
  // The verified origin confirms this one value of the committed file.
  forge: setting([], [['custom', DEFAULT]], undefined, {
    values: [false, null, 'custom']
  }),
  [`maintainRepo.schedule.${STEP}`]: step(
    30,
    'maintainRepo.schedule.tituskirch-skills-setup',
    'maintainRepo.schedule.tituskirch-skills-config',
    'maintainRepo.schedule.configure-tituskirch-skills'
  ),
  'maintainRepo.schedule.merge-deps': step(7),
  'maintainRepo.schedule.write-docs': step(30),
  agents: setting([], [], DEFAULT, {
    values: [
      ...kinds,
      { 'implement-issue': { run: 'a', hard: 'b' } },
      { roles: { refine: { consensus: true, rounds: 2 } } }
    ]
  }),
  'work.refine.scope': setting([], [], DEFAULT, {
    values: [...kinds, [{ host: 'b', repo: 'a' }]]
  })
};
for (const key of [
  'preset',
  'docs.preset',
  'docs.render',
  'work.admission',
  'work.loop.mode'
])
  SETTINGS[key] = unused;
for (const key of [
  'attended',
  'launcher',
  'forgeHost',
  'pruneBranches.age',
  'work.concurrency',
  'work.loop.wait',
  'work.loop.maxWait',
  'work.lock.staleAfter',
  'work.review.hardCap',
  'work.review.maxRounds',
  'work.review.timeout'
])
  SETTINGS[key] = limit;
// Current settings, where only a profile can lose something. `false` restricts, so it may move.
for (const [key, value] of [
  ['work.refine.append', true],
  ['release.promote', 'auto'],
  ['mergeDeps', false],
  ['taskAllowance', 2]
] as const)
  SETTINGS[key] = setting(
    [],
    [
      [value, value],
      [false, false]
    ],
    undefined,
    { off: true, values: value ? [value, false] : [false] }
  );
const names: Record<string, string> = {
  approved: 'ready',
  implementing: 'working',
  awaitingReview: 'reviewRequested',
  escalated: 'needsHuman',
  accepted: 'done'
};
for (const [key, label] of Object.entries(LABELS))
  SETTINGS['work.labels.' + key] = setting(
    names[key] ? ['work.labels.' + names[key]] : [],
    [[label, DEFAULT], [false, false]], // prettier-ignore
    DEFAULT,
    { off: true }
  );

function put(doc: Doc, path: string, value: Json) {
  const keys = path.split('.');
  let at = doc;
  for (const key of keys.slice(0, -1)) at = (at[key] ??= {}) as Doc;
  at[keys.at(-1)!] = value;
  return doc;
}

// Lists are one value, because no rule takes a part of one.
function leaves(doc: Json, path = ''): Map<string, string> {
  const inner =
    doc && typeof doc === 'object' && !Array.isArray(doc)
      ? Object.entries(doc)
      : [];
  if (!inner.length) return new Map([[path, JSON.stringify(doc)]]);
  return new Map(
    inner.flatMap(([key, value]) => [
      ...leaves(value, path ? `${path}.${key}` : key)
    ])
  );
}

function judge(cases: { doc: Doc; records?: Doc }[]): Verdict[] {
  const run = spawnSync(
    'python3',
    [
      join(ROOT, 'test/fixtures/migrate-cases.py'),
      join(ROOT, 'skills/meta/update-tituskirch-skills/templates'),
      join(ROOT, 'tituskirch-skills.schema.json')
    ],
    { input: JSON.stringify(cases), encoding: 'utf8', maxBuffer: 1 << 28 }
  );
  assert.equal(run.status, 0, run.stderr);
  return JSON.parse(run.stdout) as Verdict[];
}

/** Leaves of one place that went or changed, and leaves that came. */
function changes(doc: Doc, result: Doc) {
  const [before, after] = [leaves(doc), leaves(result)];
  if (!Object.keys(result).length) after.clear();
  return {
    gone: [...before].filter(([key, value]) => after.get(key) !== value),
    came: [...after].filter(([key, value]) => before.get(key) !== value)
  };
}

const within = (leaf: string, path: string) =>
  leaf === path || leaf.startsWith(path + '.');

/** Every leaf a question names: its own, those decided with it, and what its choices write. */
function named(verdict: Verdict, row: number) {
  const [scope, path, , reason] = verdict.rows[row - 1]!;
  const inside = /\[/.test(scope);
  const own = [
    path,
    ...(/, with (.+?) → /.exec(reason)?.[1]?.split(', ') ?? [])
  ];
  const joined = verdict.rows
    .filter((other) => other[3] === `decided with ${path}`)
    .map((other) => other[1]);
  return [
    ...own.map((name) => (inside ? `profiles.ci.${name}` : name)),
    ...joined,
    ...[...reason.matchAll(/(?:take|off|move): ([\w.-]+)/g)].map((m) => m[1]!)
  ];
}

interface Value {
  path: string;
  value: Json;
}
interface Case {
  doc: Doc;
  automatic: Set<string>;
  refused: string[];
  now: [path: string, value: string][];
}
const cases: Case[] = [];
// A former integration key held a skill name, so `true` there says nothing the table knows.
const says = (rule: Setting, { path, value }: Value): Json | undefined =>
  value === true && path.endsWith('With')
    ? undefined
    : rule.same[JSON.stringify(value)];
// Every pair of spellings meets every profile value once per family.
const FULL = [
  'grilling',
  'work.labels.approved',
  `maintainRepo.schedule.${STEP}`
];

for (const [current, rule] of Object.entries(SETTINGS)) {
  const spelled = [current, ...rule.former].flatMap((path) =>
    rule.values.map((value) => ({ path, value }))
  );
  const kept = ({ path, value }: Value) =>
    path === current &&
    JSON.stringify(says(rule, { path, value })) === JSON.stringify(value);
  const refuses = ({ value }: Value) => value === null || value === false;
  const step = current.includes('.schedule.');
  // A refusal is only plain as `false` under the current name, or on a renamed step.
  const plain = (at: Value) =>
    says(rule, at) !== undefined &&
    (step || !refuses(at) || (at.path === current && at.value === false));
  const roots: (typeof spelled)[] = [[], ...spelled.map((at) => [at])];
  // Numbers and lists say as little as a custom name does.
  const pair = rule.values.filter(
    (value) => typeof value !== 'number' && !Array.isArray(value)
  );
  if (rule.former.length)
    for (const first of pair)
      for (const second of pair)
        roots.push([
          { path: current, value: first },
          { path: rule.former[0]!, value: second }
        ]);
  // What the root says when all its spellings agree.
  const root = (list: typeof spelled) => {
    const [first, ...rest] = list.map((at) => says(rule, at));
    if (!list.length) return rule.absent;
    return rest.every((other) => other === first) ? first : undefined;
  };
  for (const list of roots) {
    const base = {};
    for (const { path, value } of list) put(base, path, value);
    const settled = root(list) !== undefined && list.every(plain);
    // What the root says stays true under the current name.
    const now: Case['now'] =
      settled && list.length && root(list) !== DEFAULT
        ? [[current, JSON.stringify(root(list))]]
        : [];
    const automatic = new Set((settled ? list : []).map(({ path }) => path));
    const asked = (at: Value) =>
      rule.off && refuses(at) && !kept(at) && !settled;
    if (list.length)
      cases.push({
        doc: base,
        automatic,
        now,
        refused: list.some(asked) ? [current] : []
      });
    // The same setting in a profile, against every way the root can say it.
    if (list.length > 1 && !FULL.includes(current)) continue;
    for (const at of spelled) {
      if (list.length > 1 && !pair.includes(at.value)) continue;
      const doc = put(
        structuredClone(base) as Doc,
        `profiles.ci.${at.path}`,
        at.value
      );
      const identical =
        list.length === 1 &&
        list[0]!.path === at.path &&
        JSON.stringify(list[0]!.value) === JSON.stringify(at.value);
      const meant = says(rule, at);
      const redundant =
        identical || (meant !== undefined && meant === root(list));
      cases.push({
        doc,
        now,
        automatic: new Set([
          ...automatic,
          ...(redundant ? [`profiles.ci.${at.path}`] : [])
        ]),
        refused:
          rule.off && refuses(at) && !redundant && (settled || !list.length)
            ? [current]
            : []
      });
    }
  }
}

const holds = (paths: Iterable<string>, leaf: string) =>
  [...paths].some((path) => within(leaf, path));

/** The first broken promise of one verdict, if any. */
function broken({ doc, automatic, refused, now }: Case, verdict: Verdict) {
  const { rows, alone, again, answered } = verdict;
  const lost = changes(doc, alone).gone.find(
    ([leaf]) => !holds(automatic, leaf)
  );
  if (lost) return `${lost[0]} went without a question`;
  const asked = rows.some((row) => row[2] === 'question');
  if (asked && [...leaves(doc).keys()].every((leaf) => holds(automatic, leaf)))
    return 'asked although nothing is lost';
  for (const [path, value] of now)
    if (leaves(alone).get(path) !== value) return `${path} is not ${value}`;
  if (!isDeepStrictEqual(again, alone)) return 'a second run changes more';
  for (const [row, choice, result] of answered) {
    if (!result) continue;
    const allowed = named(verdict, row);
    const { gone, came } = changes(alone, result);
    // The last answer about a profile also ends its redundant values.
    const other = [...gone, ...came].find(
      ([leaf]) =>
        !holds(allowed, leaf) &&
        !(leaf.startsWith('profiles.') && holds(automatic, leaf))
    );
    if (other) return `answer ${row} ${choice} also changed ${other[0]}`;
  }
  const off = answered.map(([, , result]) => result && leaves(result));
  const ended = refused.find(
    (path) => !off.some((result) => result && result.get(path) === 'false')
  );
  return ended && `no answer keeps ${ended} off`;
}

test('every value that leaves a config was automatic or named in an answered question', () => {
  assert.ok(cases.length > 2000, String(cases.length));
  for (const [index, verdict] of judge(cases).entries()) {
    const found = cases[index]!;
    const why = verdict.gaps[0] ?? broken(found, verdict);
    if (why)
      assert.fail(
        `${why}\n${JSON.stringify(found.doc)}\n${JSON.stringify(verdict, null, 1)}`
      );
  }
});

test('a name without a rule is a gap wherever it stands', () => {
  const unknown: Doc[] = [
    { paralel: true },
    { 'work.parallel': true },
    { work: { extra: 1 } },
    { work: { parallel: { extra: 1 } } },
    { work: { concurrency: [{ extra: 1 }] } },
    { work: { labels: { review: 'x' } } },
    { work: { refine: { scope: [{ extra: 1 }] } } },
    { work: { refine: { 'scope[]': { repo: 'a' } } } },
    { agents: { 'implement-issue': { newLimit: 3 } } },
    { agents: { roles: { implement: { newLimit: 3 } } } },
    { agents: { stranger: { run: 'a' } } },
    { maintainRepo: { schedule: { stranger: true } } },
    { maintainRepo: { schedule: { 'merge-deps': { at: 5 } } } },
    { verifyTiers: [{ paths: ['a'], verify: 'b', extra: 1 }] }
  ];
  const root: { doc: Doc; records?: Doc }[] = [
    ...unknown.map((doc) => ({ doc })),
    { doc: { syncTemplate: { tag: 'v1.0.0', extra: 1 } } },
    { doc: { syncTemplate: { deviations: [{ item: 'a', extra: 1 }] } } },
    { doc: {}, records: { extra: 1 } },
    { doc: {}, records: { syncTemplate: { extra: 1 } } },
    { doc: {}, records: { preset: 'x' } },
    { doc: { profiles: [] } },
    { doc: { profiles: { ci: [] } } }
  ];
  const profiles = [
    ...unknown,
    // These belong to the file, never to a profile.
    { syncTemplate: { tag: 'v1.0.0' } },
    { featuresOffered: '0.31.0' },
    { defaultProfile: 'ci' },
    { profiles: {} }
  ].map((ci) => ({ doc: { profiles: { ci } } as Doc }));
  const all = [...root, ...profiles];
  for (const [index, verdict] of judge(all).entries())
    assert.equal(verdict.gaps.length, 1, JSON.stringify(all[index]));
});
