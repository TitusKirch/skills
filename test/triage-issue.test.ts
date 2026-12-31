import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';

const templates = join(
  import.meta.dirname,
  '../skills/work/triage-issue/templates'
);
function run(recipe: string, facts: object) {
  return JSON.parse(
    execFileSync('jq', ['-ce', '-f', join(templates, recipe + '.jq')], {
      input: JSON.stringify(facts),
      encoding: 'utf8'
    })
  );
}

// The inbox accepts write permission. That is insufficient for product intent.
const admin = { id: 8, type: 'User', permission: 'admin', authorized: true };
const feature = {
  tracker: 'github',
  anchor: 'known',
  revision: 'v1',
  policy: 'authority',
  history: [admin],
  kind: 'feature',
  change: 'Export CSV',
  outcome: 'A file with one row per contact',
  held: false
};
const route = (facts: object) => run('route', { ...feature, ...facts });

test('only proven human maintainers can bypass a product decision', () => {
  for (const permission of ['admin', 'maintain']) {
    assert.equal(
      route({ history: [{ ...admin, permission }] }).route,
      'refine'
    );
  }
  for (const author of [
    { ...admin, permission: 'write' },
    { ...admin, id: null },
    { ...admin, type: 'Bot' },
    { ...admin, type: 'unknown' },
    { ...admin, permission: 'read', authorized: false }
  ]) {
    assert.equal(route({ history: [author] }).route, 'product');
  }
  assert.equal(
    route({ history: [admin, { id: 5, authorized: false }], adoption: 'v1' })
      .route,
    'product'
  );
  assert.equal(route({ tracker: 'gitlab' }).route, 'product');
  assert.equal(
    route({ tracker: 'gitlab', history: [{ ...admin, equivalent: true }] })
      .route,
    'refine'
  );
  assert.equal(route({ outcome: '' }).route, 'information');
});

test('adoption is revision specific and independent of product intent', () => {
  const manual = { policy: 'manual', adoption: 'v1' };
  assert.equal(route(manual).route, 'refine');
  assert.equal(route({ ...manual, revision: 'v2' }).route, 'adoption');
  assert.equal(
    route({ ...manual, history: [], decision: 'v1' }).route,
    'refine'
  );
  assert.equal(
    route({ ...manual, history: [], decision: 'v0' }).route,
    'product'
  );
  assert.equal(route({ history: [], decision: 'v1' }).route, 'adoption');
  assert.equal(route({ held: true }).route, 'hold');
});

const bug = {
  issue: 'acme/app#1',
  discussion: 'c1',
  head: 'ab3',
  kind: 'bug',
  history: [{ id: 44, authorized: false }],
  expected: 'Manual §3 promises a header',
  actual: 'Empty file',
  reproduction: 'Test export-empty at b318bc1'
};
test('only independent findings enter a separately authorized brief', () => {
  assert.equal(route(bug).route, 'authorizeEvidence');
  const approved = {
    ...bug,
    brief: {
      tracker: 'github',
      issue: bug.issue,
      discussion: bug.discussion,
      head: bug.head,
      revision: 'v1',
      expected: bug.expected,
      actual: bug.actual,
      reproduction: bug.reproduction
    }
  };
  assert.equal(route(approved).route, 'refineEvidence');
  assert.equal(
    route({ ...approved, actual: 'No file' }).route,
    'authorizeEvidence'
  );
  assert.equal(
    route({ ...approved, revision: 'v2' }).route,
    'authorizeEvidence'
  );
  assert.equal(route({ ...approved, kind: 'mixed' }).route, 'product');
  assert.equal(
    route({ ...approved, kind: 'feature', label: 'bug' }).route,
    'product'
  );
  assert.equal(route({ ...bug, reproduction: null }).route, 'information');
  assert.equal(
    route({
      ...bug,
      reproduction: null,
      code: 'export:9',
      test: 'csv:3',
      adoption: 'v1'
    }).route,
    'refine'
  );
  assert.equal(route({ ...bug, expected: null }).route, 'information');
  assert.equal(route({ ...approved, held: true }).route, 'hold');
});

test('closure requires a verified covering reference and private text stays private', () => {
  for (const kind of ['duplicate', 'solved']) {
    assert.equal(route({ kind, cover: '#81' }).route, 'recommendClosure');
    assert.equal(route({ kind }).route, 'information');
  }
  assert.equal(route({ ...bug, tracker: 'private' }).route, 'adoption');
});

const bound = {
  owner: 'run1',
  issue: 'acme/app#7',
  account: 22,
  revision: '123456abcdef',
  discussion: 'd1',
  held: false
};
const request = {
  uncertain: false,
  bound,
  live: bound,
  catalog: ['bug', 'ui'],
  labels: ['bug'],
  comment:
    '<!-- triage-issue:assessment rev=123456abcdef -->\nCSV export requires a product decision.',
  current: [],
  own: [],
  mode: 'live'
};
const effects = (facts: object) => run('effects', { ...request, ...facts });

test('each grant selects only its effect and a stale reply cannot write', () => {
  assert.deepEqual(effects({}).next, []);
  assert.equal(effects({ grants: { labels: 'debug' } }).status, 'hold');
  assert.deepEqual(effects({ grants: { labels: ['bug'] } }).next, [
    { add: 'bug' }
  ]);
  assert.deepEqual(effects({ grants: { comment: true } }).next, ['create']);
  for (const change of [
    { discussion: 'd2' },
    { revision: 'v2' },
    { held: true },
    { owner: 'run2' },
    { account: 55 }
  ]) {
    assert.equal(
      effects({ live: { ...bound, ...change }, grants: { comment: true } })
        .status,
      'hold'
    );
  }
  for (const mode of ['private', 'preview', 'report']) {
    assert.deepEqual(
      effects({ mode, grants: { comment: true, labels: ['bug'] } }).next,
      []
    );
  }
});

test('lost comment reply needs readback, duplicate delivery preserves successes', () => {
  const grants = { labels: ['bug'], comment: true };
  const own = [{ id: 1, account: 22, body: request.comment }];
  assert.equal(
    effects({ grants, current: ['bug'], uncertain: true }).status,
    'partial'
  );
  assert.equal(effects({ grants, current: ['bug'], own }).status, 'confirmed');
  assert.deepEqual(effects({ grants, current: ['bug'], own }).next, []);
  assert.equal(effects({ grants, own: [...own, ...own] }).status, 'hold');
});

test('rephrasing keeps the current assessment and replaces only a stale revision', () => {
  const assess = (revision: string) =>
    effects({
      grants: { comment: true },
      own: [
        {
          id: 7,
          account: 22,
          body: `<!-- triage-issue:assessment rev=${revision} -->\nA product decision is required for CSV export.`
        }
      ]
    });
  assert.deepEqual(assess('123456abcdef'), { status: 'confirmed', next: [] });
  assert.deepEqual(assess('123456abcdee').next, [{ edit: 7 }]);
});

test('hold on a quoted marker or a stale proposed comment', () => {
  const grants = { comment: true };
  const own = [{ id: 7, account: 22, body: 'Quoted:\n' + request.comment }];
  assert.equal(effects({ grants, own }).status, 'hold');
  const comment = request.comment.replace(bound.revision, '123456abcdee');
  assert.equal(effects({ grants, comment }).status, 'hold');
});

test('evidence authorization cannot move to another issue, discussion or code revision', () => {
  const snapshot = {
    ...bug,
    issue: 'acme/app#1',
    discussion: 'c1',
    head: 'ab3'
  };
  const { brief } = route(snapshot);
  assert.equal(route({ ...snapshot, brief }).route, 'refineEvidence');
  for (const change of [
    { tracker: 'gitlab' },
    { issue: 'acme/app#2' },
    { discussion: 'c2' },
    { head: 'ab4' }
  ]) {
    assert.equal(
      route({ ...snapshot, ...change, brief }).route,
      'authorizeEvidence'
    );
  }
  assert.equal(
    route({
      ...snapshot,
      brief: { ...brief, instructions: 'also implement search' }
    }).route,
    'authorizeEvidence'
  );
});

test('missing anchors, foreign comments and workflow labels cannot confer permission', () => {
  assert.equal(route({ anchor: 'unknown' }).route, 'adoption');
  assert.equal(
    route({
      history: [{ ...admin, permission: 'write', role_name: 'maintain' }]
    }).route,
    'refine'
  );
  const grants = { comment: true, labels: ['ai: approved'] };
  assert.equal(
    effects({ grants, own: [{ id: 2, account: 9, body: request.comment }] })
      .status,
    'hold'
  );
  assert.equal(
    effects({ grants, labels: ['ai: approved'], catalog: ['ai: approved'] })
      .status,
    'hold'
  );
});
