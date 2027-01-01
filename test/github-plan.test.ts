import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';

const url = 'https://github.com/o/r/issues/42';
const report = 'Export as CSV.\r\n\n';
const plan =
  'Decided (2026-01-02)\n\n- **Implementation plan.** Export JSON only.\n';

test('comment intake preserves empty and ordered pages and discards partial reads', () => {
  const source = readFileSync(
    join(ROOT, 'skills/work/implement-issue/REFERENCE.md'),
    'utf8'
  );
  const read = source
    .split('# github-pages:begin\n')[1]
    ?.split('# github-pages:end')[0];
  assert.ok(read, 'missing GitHub comment read');
  function pages(input: string, status = 0) {
    return spawnSync(
      'sh',
      [
        '-c',
        `host=github.com repository=o/r n=42
gh() {
  [ "$*" = "api --hostname github.com repos/o/r/issues/42/comments --paginate" ] || return 2
  cat
  return ${status}
}
${read}`
      ],
      { input, encoding: 'utf8' }
    );
  }
  const empty = pages('[]');
  assert.equal(empty.status, 0, empty.stderr);
  assert.deepEqual(JSON.parse(empty.stdout), [[]]);

  const multiple = pages('[{"id":8}]\n[{"id":12}]');
  assert.equal(multiple.status, 0, multiple.stderr);
  assert.deepEqual(JSON.parse(multiple.stdout), [[{ id: 8 }], [{ id: 12 }]]);

  for (const failed of [pages('[]', 1), pages(''), pages('[]\n{}')]) {
    assert.notEqual(failed.status, 0);
    assert.equal(failed.stdout, '');
  }
});

function tracker() {
  const comments: any[] = [];
  const issue = {
    html_url: url,
    node_id: 'I_42',
    user: { id: 9 },
    title: 'Export',
    body: report,
    comments: 0
  };
  const data = {
    url,
    issue,
    revision: 'edit-1',
    pages: [comments, [] as any[]],
    maintainers: [5],
    edits: {} as Record<number, number>,
    approved: null as { id: number; at: string } | null
  };
  function post(body: string, author = 5) {
    const id = ++issue.comments;
    data.edits[id] = 0;
    const at = '2026-01-02T10:00:0' + id + 'Z';
    const comment = {
      body,
      id,
      user: { id: author, type: 'User' },
      html_url: url + '#issuecomment-' + id,
      created_at: at,
      updated_at: at,
      performed_via_github_app: null
    };
    data.pages[id === 1 ? 0 : 1]!.push(comment);
    return comment;
  }
  function lookup(stage: string, options = {}) {
    const skill = ['implement', 'review'].includes(stage) ? stage : 'refine';
    const source = readFileSync(
      join(ROOT, 'skills/work', skill + '-issue/REFERENCE.md'),
      'utf8'
    );
    const recipe = source
      .split('# github-plan:begin\n')[1]
      ?.split('# github-plan:end')[0];
    assert.ok(recipe, 'missing GitHub plan lookup in ' + skill);
    const result = spawnSync('sh', ['-ec', recipe], {
      input: JSON.stringify({ ...data, stage, ...options }),
      encoding: 'utf8'
    });
    if (result.status !== 0) throw new Error(result.stderr);
    return JSON.parse(result.stdout);
  }
  function publish() {
    const selected = post(lookup('prepare').marker + '\n' + plan);
    const confirmation = post(lookup('confirm').confirmation);
    return { selected, confirmation };
  }
  return { data, post, lookup, publish };
}

test('external report stays intact as the confirmed criterion passes through approval and review', () => {
  const { data, post, lookup, publish } = tracker();
  const { confirmation } = publish();
  post('Thanks for following up.', 9);
  const ready = lookup('refine', {
    expected: [confirmation.body, confirmation.id, confirmation.user.id].join(
      ' '
    )
  });
  assert.equal(ready.text, plan);
  assert.ok(ready.binding);
  data.approved = { id: 5, at: '2026-01-02T11:00:00Z' };
  assert.throws(
    () =>
      lookup('implement', { approved: { id: 9, at: '2026-01-02T11:00:00Z' } }),
    /approval/
  );
  const work = lookup('implement');
  assert.deepEqual(work, ready);
  const review = lookup('review', { expected: work.binding });
  assert.deepEqual(review, work);
  const accepts = (format: string) =>
    review.text.includes('Export ' + format + ' only.');
  assert.ok(accepts('JSON'));
  assert.ok(!accepts('CSV'));
  assert.equal(data.issue.body, report);
});

test('ordinary discussion keeps body precedence, but a pending selection cannot become ready or authorize work', () => {
  const { lookup, data, post } = tracker();
  post('Perhaps export JSON?', 9);
  assert.deepEqual(lookup('implement'), { binding: null, text: report });
  post(lookup('prepare').marker + '\n' + plan);
  assert.throws(() => lookup('refine'), /selection/);
  post(lookup('confirm').confirmation);
  assert.throws(() => lookup('implement'), /approval/);
  data.approved = { id: 5, at: '2026-01-02T10:00:02Z' };
  assert.throws(
    () => lookup('review', { expected: lookup('refine').binding }),
    /approval/
  );
});

test('a later copy, changed report or stale handoff cannot redirect a previously selected plan', () => {
  const { lookup, data, publish, post } = tracker();
  const { selected, confirmation } = publish();
  const { binding } = lookup('refine');
  data.approved = { id: 5, at: '2026-01-02T11:00:00Z' };
  const check = () => lookup('review', { expected: binding });
  assert.deepEqual(check().binding, binding);
  assert.throws(() => lookup('review', { expected: null }), /handoff/);
  assert.throws(() => lookup('review'), /handoff/);
  for (const [object, key, value] of [
    [data.issue, 'title', 'Import'],
    [data.issue, 'body', report.trimEnd()],
    [data, 'revision', 'edit-2'],
    [data.issue, 'html_url', url + '0'],
    [data, 'maintainers', []],
    [selected, 'id', 45],
    [selected, 'body', selected.body.trimEnd()],
    [selected, 'updated_at', data.approved.at],
    [confirmation, 'updated_at', data.approved.at],
    [confirmation, 'body', confirmation.body + ' '],
    [selected.user, 'id', 9],
    [selected, 'performed_via_github_app', {}],
    [selected, 'html_url', url + '0#issuecomment-1'],
    [data, 'pages', [data.pages[0]]]
  ] as [any, string, unknown][]) {
    const saved = object[key];
    object[key] = value;
    assert.throws(check, /plan|report|selection|comments/, key);
    object[key] = saved;
  }
  for (const copy of [selected, confirmation]) {
    post(copy.body, 9);
    assert.throws(check, /selection/);
    data.pages[1]!.pop();
    data.issue.comments--;
  }
  data.pages[0]!.pop();
  data.issue.comments--;
  assert.throws(() => lookup('implement'), /selection/);
  assert.throws(check, /selection/);
});

test('recheck before transition rejects restored edits, lost authority and changes after intake', () => {
  const { lookup, data, publish } = tracker();
  const { selected } = publish();
  const { binding } = lookup('refine');
  data.approved = { id: 5, at: '2026-01-02T11:00:00Z' };
  for (const stage of ['refine', 'implement', 'review']) {
    const check = () => lookup(stage, { expected: binding });
    assert.equal(check().binding, binding);
    assert.throws(
      () => lookup(stage, { expected: binding, edits: { 1: 1, 2: 0 } }),
      /history/
    );
    assert.throws(
      () => lookup(stage, { expected: binding, edits: { 1: 0 } }),
      /history/
    );
    selected.body += ' revised';
    assert.throws(check, /selection/);
    selected.body = selected.body.slice(0, -8);
  }
  data.pages = [[]];
  data.issue.comments = 0;
  assert.throws(() => lookup('implement', { expected: binding }), /selection/);
});
