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
  triaging: 'ai: triaging',
  needsRefinement: 'ai: needs refinement',
  awaitingDecision: 'ai: awaiting decision',
  needsInformation: 'needs more information',
  refining: 'ai: refining',
  awaitingApproval: 'ai: awaiting approval',
  hold: 'ai: hold'
};
const STEP = 'update-tituskirch-skills';
const ORDER = ['urgent', 'high', 'medium', 'low'];

// A setting by its current name, with its former names. `same` maps a value, as JSON, to what it
// says today. `true` and an absent key mean the same for a switch, but not for a schedule.
// `on` is what remains when a custom value ends, `off` when a question also offers `false`, and
// `moves` which values of a profile the root may take over. Without it, only a supported refusal may.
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
  'issue.template': '.github/ISSUE_TEMPLATE/task.md',
  'docs.language': 'de',
  'docs.url': 'https://example.test/docs',
  'docs.locales': ['de-DE'],
  links: { chat: 'https://example.test/chat' }
};
// Why every other setting stays behind. A key that is new in the schema has to join one of the lists.
const BEHIND: Record<string, string> = {
  verify: 'runs a command',
  verifyRefs: 'part of the gate',
  verifyTiers: 'part of the gate',
  verifyCi: 'part of the gate',
  trustedBots: 'permission',
  grilling: 'on by default, so only the refusal says something',
  preview: 'destination',
  'commit.instructions': 'free text can permit anything',
  'pr.base': 'destination',
  'pr.instructions': 'free text can permit anything',
  'release.promote': 'permission',
  'release.stages': 'destination',
  'release.timeout': 'limit',
  'mergeDeps.merge': 'permission',
  'mergeDeps.confirm': 'permission',
  'mergeDeps.verify': 'runs a command',
  'mergeDeps.cap': 'limit',
  'mergeDeps.zeroMinorIsMajor': 'permission',
  'mergeDeps.gitlab': 'permission',
  'pruneBranches.protect': 'limit',
  'maintainRepo.schedule': 'permission',
  'issue.tracker': 'destination',
  'issue.linear': 'destination',
  'issue.local': 'destination',
  'issue.labels': 'object',
  'issue.github': 'object, and retired',
  'issue.instructions': 'free text can permit anything',
  'docs.instructions': 'free text can permit anything',
  taskAllowance: 'limit',
  'work.tracker': 'destination',
  'work.cap': 'limit',
  'work.branch': 'destination',
  'work.feedback': 'destination',
  'work.resolveConflicts': 'on by default, so only the refusal says something',
  'work.diagnosingBugs': 'on by default, so only the refusal says something',
  'work.labels': 'only the refusal is supported, and a scope is a limit',
  'work.review.githubLabelMirror': 'permission',
  'work.review.blockOn': 'part of the gate',
  'work.review.hints': 'object',
  'work.triage.enabled': 'changes intake for every tracker',
  'work.refine.append': 'permission',
  'work.refine.replaceBody': 'permission',
  'work.local': 'destination',
  'work.linear': 'destination',
  trust: 'permission',
  triageInbox: 'permission',
  superviseRepo: 'permission'
};
// Refusals that allow more than they forbid.
const WIDER: Record<string, string> = {
  verify: 'lets detection choose the check',
  'work.labels.repo': 'opens the queue to issues of other repositories',
  'mergeDeps.zeroMinorIsMajor': 'merges more without a question'
};
/** Every setting of the schema with the refusals it takes. */
const SCHEMA = new Map<string, Set<Json>>();
{
  const schema = JSON.parse(
    readFileSync(join(ROOT, 'tituskirch-skills.schema.json'), 'utf8')
  ) as Doc;
  const walk = (node: Doc, path: string) => {
    const refusals = SCHEMA.get(path);
    const types = [node.type].flat();
    const values = [node.const, ...((node.enum ?? []) as Json[])];
    if (types.includes('boolean') || values.includes(false))
      refusals?.add(false);
    if (types.includes('null') || values.includes(null)) refusals?.add(null);
    if (typeof node.$ref === 'string')
      walk((schema.$defs as Doc)[node.$ref.split('/').at(-1)!] as Doc, path);
    for (const kind of ['oneOf', 'anyOf', 'allOf'])
      for (const part of (node[kind] ?? []) as Doc[]) walk(part, path);
    for (const [key, inner] of Object.entries((node.properties ?? {}) as Doc)) {
      const at = path ? `${path}.${key}` : key;
      if (!SCHEMA.has(at)) SCHEMA.set(at, new Set());
      walk(inner as Doc, at);
    }
  };
  walk(schema, '');
}
const handsOver = (path: string, refusal: Json) =>
  Boolean(SCHEMA.get(path)?.has(refusal)) && !(path in WIDER);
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
  'mergeDeps.merge': 'all',
  'mergeDeps.zeroMinorIsMajor': true,
  docs: false,
  issue: false,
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

/** `evidence` also asks which tracker names each answer changes, which costs more than the rest. */
function judge(
  cases: { doc: Doc; records?: Doc; evidence?: boolean }[]
): Verdict[] {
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
        const off =
          refuses(at) && (rule.moves === 'false' || handsOver(path, at.value));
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

test('every setting of the schema has a place, and only a plain one or a refusal leaves a profile', () => {
  assert.ok(SCHEMA.size > 100, String(SCHEMA.size));
  const listed = [...Object.keys(PLAIN), ...Object.keys(BEHIND)];
  const part = (path: string) => listed.some((name) => within(path, name));
  const section = (path: string) => listed.some((name) => within(name, path));
  assert.deepEqual(
    [...SCHEMA.keys()].filter((path) => !part(path) && !section(path)),
    [],
    'neither plain nor left behind with a reason'
  );
  assert.deepEqual(
    listed.filter((name) => !SCHEMA.has(name)),
    []
  );
  // A part of a plain object moves with it. A part of another object stays behind with it.
  const plain = (path: string) =>
    Object.keys(PLAIN).some((name) => within(path, name));
  const whole = (path: string) =>
    listed.includes(path) ||
    !part(path) ||
    /^(trust|triageInbox|superviseRepo|work\.labels)\./.test(path);
  const all = [...SCHEMA.keys()].flatMap((path) =>
    ['x', true, { enabled: true }, 5, false, null].map((value) => ({
      path,
      value
    }))
  );
  const verdicts = judge(
    all.map(({ path, value }) => ({ doc: build({ path: `profiles.ci.${path}`, value }) })) // prettier-ignore
  );
  let refusals = 0;
  for (const [index, verdict] of verdicts.entries()) {
    const { path, value } = all[index]!;
    const refusal = whole(path) && (value === false || value === null);
    // What `null` said for a switch is part of the table above.
    if (verdict.gaps.length || (value === null && SETTINGS[path]?.moves === 'false')) continue; // prettier-ignore
    const { 'profile move': move } = offered(verdict);
    const expected = refusal ? handsOver(path, value) : plain(path);
    assert.equal(Boolean(move), expected, `${path}: ${JSON.stringify(value)}`);
    if (move) assert.deepEqual(move.result, build({ path, value }));
    if (move && refusal) refusals += 1;
  }
  assert.ok(refusals > 30, String(refusals));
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
  const on = (tracker: string): Doc => ({ issue: { tracker } });
  const order = { work: { priorityLabels: ['P1'] } };
  const hold = { 'work.labels.hold': LABELS.hold! };
  const standard = { [approved]: LABELS.approved! };
  const table: [Doc, Record<string, Doc>][] = [
    [
      labels({ approved: 'ready-for-work', ready: false }),
      { 'root take': standard, 'root off': { [approved]: false } }
    ],
    [labels({ ready: 'go' }), { 'root take': standard }],
    // `null` always meant the default, so only switching the label off changes anything.
    [
      labels({ approved: null }),
      { 'root take': {}, 'root off': { [approved]: false } }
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
    [{ work: { concurrency: 2 } }, { 'root take': {} }],
    // Every tracker has its own idea of what a setting does there.
    [
      { ...on('github'), ...ci(labels({ approved: 'AI: Approved' })) },
      { 'profile take': {} }
    ],
    [
      { ...on('gitlab'), ...ci(labels({ approved: 'AI: Approved' })) },
      { 'profile take': standard }
    ],
    [{ ...on('gitlab'), ...ci(labels({ hold: 'pause' })) }, { 'profile take': {} }], // prettier-ignore
    [
      { ...on('local'), ...ci(labels({ hold: 'pause' })) },
      { 'profile take': hold }
    ],
    [{ ...on('local'), ...ci(labels({ approved: 'go' })) }, { 'profile take': {} }], // prettier-ignore
    [{ ...on('github'), ...ci(labels({ repo: 'a' })) }, { 'profile take': {} }], // prettier-ignore
    [
      { ...on('linear'), ...ci(labels({ repo: 'a' })) },
      { 'profile take': { 'work.labels.repo': null } }
    ],
    // Linear ignored the order, so it goes without an answer.
    [{ ...on('linear'), ...ci(order) }, {}],
    // Another queue is another set of issues.
    [
      { ...on('github'), ...ci({ work: { tracker: 'gitlab' } }) },
      { 'profile take': { 'work.tracker': 'github' } }
    ],
    [
      { ...on('local'), ...ci({ work: { local: { dir: 'todo' } } }) },
      { 'profile take': { 'work.local.dir': '.agents/issues' } }
    ],
    [
      { ...on('github'), ...ci({ work: false }) },
      { 'profile take': { work: true }, 'profile move': { work: false } }
    ],
    // A name the root still has under its former key is no change.
    [
      { work: { labels: { ready: 'go' } }, ...ci(labels({ approved: 'go' })) },
      { 'root take': standard, 'profile take': {} }
    ],
    // Both layers change to the same name, which is one change and no conflict.
    [
      { ...labels({ approved: 'go' }), ...ci(labels({ approved: 'go' })) },
      { 'root take': standard }
    ]
  ];
  for (const [index, verdict] of judge(
    table.map(([doc]) => ({ doc, evidence: true }))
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
