// Nothing leaves a config unless the issue calls it automatic or an answered question names it.
//
// The cases combine every retired or refusing setting with its kinds of values, at every place it
// can stand. Every answer has one exact result, computed here from the table in issue #855. What the
// tool prints about itself is never part of the expectation, and a refused answer has to be expected.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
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
  answered: [
    row: number,
    choice: string,
    result: Doc | null,
    observe: Doc | null
  ][];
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
// `on` is what remains when a custom value ends, `off` when a question also offers `false`, and
// `moves` which values of a profile the root may take over. Without it, none may.
interface Setting {
  former: string[];
  same: Record<string, Json>;
  absent: Json | undefined;
  on?: true;
  off?: 'always' | 'refused';
  moves?: 'false' | 'plain';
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
  setting(former, [[name, true], [true, true], [false, false], [null, false]], true, { on: true, off: 'always', moves: 'false' }); // prettier-ignore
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
      on: true,
      off: 'always',
      moves: 'false',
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
// Current settings, where only a profile can lose something. The root takes over no more than
// these plain ones. Permissions, limits, destinations and whole sections are set there on purpose.
const PLAIN: Record<string, Json> = {
  $schema: 'https://example.test/schema.json',
  language: { title: 'de', body: 'en' },
  'commit.language': 'de',
  'commit.scopes': true,
  'commit.scopeVocab': ['core'],
  'pr.language': 'de',
  'pr.title': { convention: 'plain' },
  'issue.language': 'de',
  'issue.title': { convention: 'plain' },
  'docs.language': 'de',
  'docs.url': 'https://example.test/docs',
  links: { chat: 'https://example.test/chat' }
};
const current = (value: Json, more: Partial<Setting> = {}) =>
  setting([], [[value, value], [false, false]], undefined, { values: value ? [value, false] : [false], ...more }); // prettier-ignore
for (const [key, value] of Object.entries(PLAIN))
  SETTINGS[key] = current(value, { moves: 'plain' });
for (const [key, value] of Object.entries<Json>({
  'work.refine.append': true,
  'release.promote': 'auto',
  'release.stages': ['dev', 'main'],
  'mergeDeps.confirm': 'major',
  'mergeDeps.gitlab': { bot: { id: 4, login: 'renovate' } },
  'pr.base': 'next',
  'work.labels.repo': 'repo: a',
  'work.tracker': 'gitlab',
  'maintainRepo.schedule': true,
  mergeDeps: false,
  work: false,
  taskAllowance: 2,
  trustedBots: [{ id: 4, login: 'renovate' }],
  verifyCi: { workflow: 'ci.yml', jobs: ['test'] }
}))
  SETTINGS[key] = current(value);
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
    { off: 'refused', moves: 'false' }
  );

function put(doc: Doc, path: string, value: Json) {
  const keys = path.split('.');
  let at = doc;
  for (const key of keys.slice(0, -1)) at = (at[key] ??= {}) as Doc;
  at[keys.at(-1)!] = value;
  return doc;
}

const within = (leaf: string, path: string) =>
  leaf === path || leaf.startsWith(path + '.');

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

interface Value {
  path: string;
  value: Json;
}
interface Case {
  doc: Doc;
  alone: Doc;
  /** The exact result of every answer, or null where the tool has to refuse it. */
  answers: Record<string, Doc | null>;
}
const cases: Case[] = [];
const equal = (a: Json | undefined, b: Json | undefined) =>
  a !== undefined && JSON.stringify(a) === JSON.stringify(b);
const build = (...values: Value[]) =>
  values.reduce<Doc>(
    (doc, { path, value }) => put(doc, path, structuredClone(value)),
    {}
  );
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

for (const [path, rule] of Object.entries(SETTINGS)) {
  const spelled = [path, ...rule.former].flatMap((name) =>
    rule.values.map((value) => ({ path: name, value }))
  );
  const refuses = ({ value }: Value) => value === null || value === false;
  // A refusal is only plain as `false` under the current name, or on a renamed step.
  const plain = (at: Value) =>
    says(rule, at) !== undefined &&
    (path.includes('.schedule.') ||
      !refuses(at) ||
      (at.path === path && at.value === false));
  const roots: Value[][] = [[], ...spelled.map((at) => [at])];
  // Numbers and lists say as little as a custom name does.
  const pair = rule.values.filter(
    (value) => typeof value !== 'number' && !Array.isArray(value)
  );
  if (rule.former.length)
    for (const first of pair)
      for (const second of pair)
        roots.push([
          { path, value: first },
          { path: rule.former[0]!, value: second }
        ]);
  const write = (value: Json | undefined): Value[] =>
    value === undefined || value === DEFAULT ? [] : [{ path, value }];
  for (const list of roots) {
    // What the root says when all its spellings agree.
    const [first, ...rest] = list.map((at) => says(rule, at));
    const root = !list.length
      ? rule.absent
      : rest.every((other) => equal(first, other))
        ? first
        : undefined;
    const settled = root !== undefined && list.every(plain);
    const kept = settled && list.length ? write(root) : list;
    // Without an answer the root keeps what nobody may change, and each answer has one result.
    const choices: Record<string, Value[]> = {};
    if (list.length && !settled) {
      choices.take = write(root === false ? false : rule.on);
      if (
        root !== false &&
        (rule.off === 'always' || (rule.off && list.some(refuses)))
      )
        choices.off = write(false);
    }
    const answered = (rest: Value[]) =>
      Object.entries(choices).map(([choice, values]) => [
        `root ${choice}`,
        build(...values, ...rest)
      ]);
    if (list.length)
      cases.push({
        doc: build(...list),
        alone: build(...kept),
        answers: Object.fromEntries(answered([]))
      });
    // The same setting in a profile, against every way the root can say it.
    if (list.length > 1 && !FULL.includes(path)) continue;
    for (const at of spelled) {
      if (list.length > 1 && !pair.includes(at.value)) continue;
      const own = { ...at, path: `profiles.ci.${at.path}` };
      const meant = says(rule, at);
      const redundant =
        (list.length === 1 && isDeepStrictEqual(list[0], at)) ||
        equal(meant, root);
      const rest = redundant ? [] : [own];
      const answers: Case['answers'] = Object.fromEntries(answered(rest));
      if (!redundant) {
        answers['profile take'] = build(...kept);
        const off = rule.moves === 'false' && refuses(at);
        if (off || (rule.moves === 'plain' && !refuses(at))) {
          const value = off ? false : meant!;
          // An open question about this very key at the root comes first.
          const open =
            !settled &&
            list.some((it) => it.path === path && !equal(it.value, value));
          answers['profile move'] = open
            ? null
            : build(...kept, { path, value });
        }
      }
      cases.push({
        doc: build(...list, own),
        alone: build(...kept, ...rest),
        answers
      });
    }
  }
}

/** Every answer the tool offers with its result, by layer. */
const offered = ({ rows, answered }: Verdict) =>
  Object.fromEntries(
    answered.map(([row, choice, result]) => {
      const [scope, path] = rows[row - 1]!;
      return [
        `${scope === 'repo' ? 'root' : 'profile'} ${choice}`,
        { path, result }
      ];
    })
  );

function wrong({ alone, answers }: Case, verdict: Verdict) {
  if (!isDeepStrictEqual(verdict.alone, alone)) return 'unasked result';
  if (!isDeepStrictEqual(verdict.again, alone)) return 'second run';
  const found = offered(verdict);
  if (verdict.answered.length !== Object.keys(answers).length)
    return 'offered answers';
  return Object.entries(answers).find(
    ([key, result]) =>
      !(key in found) || !isDeepStrictEqual(found[key]!.result, result)
  )?.[0];
}

test('without an answer only what the issue calls automatic goes, and every answer has its one result', () => {
  assert.ok(cases.length > 2000, String(cases.length));
  assert.ok(
    cases.some(({ answers }) => Object.values(answers).includes(null)),
    'no refused answer'
  );
  for (const [index, verdict] of judge(cases).entries()) {
    const found = cases[index]!;
    const why = verdict.gaps[0] ?? wrong(found, verdict);
    if (why)
      assert.fail(
        `${why}\n${JSON.stringify(found, null, 1)}\n${JSON.stringify(verdict, null, 1)}`
      );
  }
});

test('no setting of the schema moves out of a profile unless the table lists it', () => {
  const schema = JSON.parse(
    readFileSync(join(ROOT, 'tituskirch-skills.schema.json'), 'utf8')
  ) as Doc;
  const settings = new Set<string>();
  const walk = (node: Doc, path: string) => {
    if (typeof node.$ref === 'string')
      walk((schema.$defs as Doc)[node.$ref.split('/').at(-1)!] as Doc, path);
    for (const kind of ['oneOf', 'anyOf', 'allOf'])
      for (const part of (node[kind] ?? []) as Doc[]) walk(part, path);
    for (const [key, inner] of Object.entries((node.properties ?? {}) as Doc)) {
      settings.add(path + key);
      walk(inner as Doc, `${path}${key}.`);
    }
  };
  walk(schema, '');
  assert.ok(settings.size > 100, String(settings.size));
  // A part of a plain object moves with it. Everything else stays behind, whatever it holds.
  const plain = (path: string) =>
    Object.keys(PLAIN).some((name) => within(path, name));
  const all = [...settings].flatMap((path) =>
    ['x', true, { enabled: true }, 5].map((value) => ({ path, value }))
  );
  const verdicts = judge(
    all.map(({ path, value }) => ({ doc: build({ path: `profiles.ci.${path}`, value }) })) // prettier-ignore
  );
  for (const [index, verdict] of verdicts.entries()) {
    if (verdict.gaps.length) continue;
    const { path, value } = all[index]!;
    const { 'profile move': move } = offered(verdict);
    assert.equal(
      Boolean(move),
      plain(path),
      `${path}: ${JSON.stringify(value)}`
    );
    if (move) assert.deepEqual(move.result, build({ path, value }));
  }
});

test('what belongs together in a profile is one question', () => {
  const units = {
    'mergeDeps.gitlab': { bot: { id: 4, login: 'renovate' } },
    verifyCi: { workflow: 'ci.yml', jobs: ['test'] },
    'work.review.githubLabelMirror': { id: 4, login: 'mirror' }
  };
  const docs = Object.entries(units).map(([path, value]) => ({
    doc: build({ path: `profiles.ci.${path}`, value })
  }));
  for (const [index, verdict] of judge(docs).entries())
    assert.deepEqual(offered(verdict), {
      'profile take': { path: Object.keys(units)[index], result: {} }
    });
});

test('Linear ignored a priority order only where it was the work tracker of that very run', () => {
  const order = ['high', 'urgent', 'medium', 'low'];
  const on = (work: Json, issue: Json, priorityLabels?: Json): Doc => ({
    work: { tracker: work, ...(priorityLabels ? { priorityLabels } : {}) },
    issue: { tracker: issue }
  });
  const intake = (priorityLabels: Json): Doc => ({
    issue: { tracker: 'linear' },
    work: { priorityLabels }
  });
  const table: [root: Doc, profile: Doc, asked: string[]][] = [
    // The profile repeats only the intake tracker. The work tracker of the root still wins.
    ...['github', 'gitlab', 'local'].map((work): [Doc, Doc, string[]] => [
      on(work, 'linear'),
      intake(order),
      ['work.priorityLabels']
    ]),
    [on('linear', 'github'), { work: { priorityLabels: order } }, []],
    [{ issue: { tracker: 'linear' } }, intake(order), []],
    [
      { issue: { tracker: 'linear' } },
      on('github', 'linear', order),
      ['work.priorityLabels', 'work.tracker']
    ],
    [on('github', 'github'), on('linear', 'github', order), ['work.tracker']],
    // The order of the root counts as soon as one profile works elsewhere.
    [
      intake(order),
      { work: { tracker: 'github' } },
      ['work.priorityLabels', 'work.tracker']
    ],
    // No tracker, or none that can be read, is no evidence for Linear.
    [{}, { work: { priorityLabels: order } }, ['work.priorityLabels']],
    [on(3, 'linear'), intake(order), ['work.priorityLabels']]
  ];
  const verdicts = judge(
    table.map(([root, ci]) => ({ doc: { ...root, profiles: { ci } } }))
  );
  for (const [index, { rows, alone }] of verdicts.entries()) {
    const [root, ci, asked] = table[index]!;
    const why = JSON.stringify(table[index]);
    const found = rows.filter((row) => row[2] === 'question');
    assert.deepEqual(found.map((row) => row[1]).sort(), asked, why);
    assert.deepEqual(
      alone,
      // One open question keeps the whole map, and then nothing else changed either.
      asked.length ? { ...root, profiles: { ci } } : root,
      why
    );
  }
});

test('an answer needs tracker evidence for exactly the names it changes', () => {
  const approved = 'work.labels.approved';
  const priority = 'work.priorityLabels';
  const labels = (value: Doc): Doc => ({ work: { labels: value } });
  const ci = (value: Doc): Doc => ({ profiles: { ci: value } });
  const order = { work: { priorityLabels: ['P1'] } };
  const standard = { [approved]: LABELS.approved! };
  const table: [Doc, Record<string, Doc>][] = [
    [
      labels({ approved: 'ready-for-work', ready: false }),
      { 'root take': standard, 'root off': { [approved]: false } }
    ],
    [labels({ ready: 'go' }), { 'root take': standard }],
    [
      labels({ approved: null }),
      { 'root take': standard, 'root off': { [approved]: false } }
    ],
    // The same refusal under its current name changes nothing on the tracker.
    [labels({ ready: false }), { 'root take': {} }],
    [
      ci(labels({ ready: false })),
      { 'profile take': standard, 'profile move': { [approved]: false } }
    ],
    [ci(labels({ approved: 'go' })), { 'profile take': standard }],
    [order, { 'root take': { [priority]: ORDER } }],
    [ci(order), { 'profile take': { [priority]: ORDER } }],
    [{ work: { concurrency: 2 } }, { 'root take': {} }]
  ];
  for (const [index, verdict] of judge(
    table.map(([doc]) => ({ doc }))
  ).entries()) {
    const found = Object.fromEntries(
      verdict.answered.map(([row, choice, , observe]) => [
        `${verdict.rows[row - 1]![0] === 'repo' ? 'root' : 'profile'} ${choice}`,
        observe
      ])
    );
    assert.deepEqual(found, table[index]![1], JSON.stringify(table[index]));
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
