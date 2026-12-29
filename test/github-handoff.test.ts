import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test, type TestContext } from 'node:test';
import { finish } from './fixtures/finish.ts';
import { ROOT, sandbox } from './helpers.ts';

function handoff(t: TestContext, serial = false) {
  const box = sandbox(null);
  t.after(box.cleanup);
  const cwd = box.repo;
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const commit = (n: number) =>
    git(
      '-c',
      'user.name=A',
      '-c',
      'user.email=a@example.test',
      'commit',
      '--allow-empty',
      '-qm',
      'change\n\nRefs #' + n
    );
  commit(1);
  commit(42);
  const head = git('rev-parse', 'HEAD');
  commit(420);
  git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
  const lock = join(ROOT, 'scripts/worklock.sh');
  const worklock = (...args: string[]) =>
    execFileSync('sh', [lock, ...args], { cwd, encoding: 'utf8' }).trim();
  const owner = worklock('id');
  const treeRun = serial ? worklock('id') : owner;
  worklock('acquire', 'tree', treeRun, '42');
  worklock('acquire', 'implement:42', owner, '42');
  const file = join(cwd, 'handoff');
  const brief = join(cwd, 'verified-body');
  writeFileSync(brief, 'approved');
  const body =
    'Head ' + head + '\nRevision 2026-01-02\nDecided 2026-01-02: Keep defaults';
  writeFileSync(file, body);
  const path = join(cwd, 'state');
  const log = join(cwd, 'calls');
  const save = (data: unknown) => {
    writeFileSync(path, JSON.stringify(data));
    writeFileSync(log, '');
  };
  const read = () => {
    const state = JSON.parse(readFileSync(path, 'utf8'));
    for (const call of readFileSync(log, 'utf8').trim().split('\n'))
      if (call) state.calls.push(call.split(' '));
    return state;
  };
  save({
    issue: {
      url: 'https://api.github.com/repos/o/r/issues/42',
      number: 42,
      state: 'open',
      body: 'approved',
      labels: [{ name: 'implementing' }],
      assignees: [{ login: 'me' }]
    },
    comments: [],
    calls: [],
    events: [
      {
        id: 6,
        created_at: '2026-01-03T11:00:00Z',
        actor: { id: 5 },
        event: 'labeled',
        label: { name: 'implementing' }
      },
      { id: 7, event: 'assigned', assignee: { id: 5, login: 'me' } }
    ]
  });
  writeFileSync(
    join(cwd, 'gh'),
    String.raw`#!/bin/sh
set -eu
[ "$1 $2 $3" = 'api --hostname github.com' ]
shift 3
url=$1
shift
op=GET
if [ "$#" -ge 2 ] && [ "$1" = -X ]; then op=$2; shift 2; fi
printf '%s %s\n' "$op" "$url" >> calls
issue=repos/o/r/issues/42
[ "$fault" != "before$op" ] || exit 1
case "$op $url" in
  'GET user') jq '{login:"me", id:(.actor // 5)}' state ;;
  'GET repos/o/r') echo '{"id":9,"full_name":"o/r","html_url":"https://github.com/o/r"}' ;;
  "GET $issue") jq .issue state ;;
  "GET $issue/events") [ "$1" = --paginate ]; jq .events state ;;
  'GET repos/o/r/issues/comments/'*)
    jq -e --arg url "$url" '.comments[] | select("repos/o/r/issues/comments/\(.id)"==$url)' state ;;
  "GET $issue/comments")
    [ "$1" = --paginate ]
    echo '[{"id":11,"user":{"id":4},"issue_url":"https://api.github.com/repos/o/r/issues/42","body":"other"}]'
    jq -e 'if .partial then error("lost page") else .comments end' state ;;
  "POST $issue/comments")
    [ "$1" = -f ]
    jq --arg field "$2" '.comments += [{id:(12+(.comments|length)),user:{id:5},issue_url:.issue.url,
      created_at:"2026-01-03T11:02:00Z",body:($field|ltrimstr("body="))}]' state > next
    mv next state
    [ "$fault" != afterPOST ]
    jq '.comments[-1]' state ;;
  "PATCH $issue")
    [ "$1 $2" = '--input -' ]
    jq --slurpfile patch /dev/stdin '.issue += ($patch[0]
      | .labels |= map({name:.}) | .assignees |= map({login:.}))' state > next
    mv next state
    [ "$fault" != afterPATCH ]
    jq .issue state ;;
  *) exit 2 ;;
esac
`,
    { mode: 0o755 }
  );
  const forge = readFileSync(join(ROOT, 'scripts/forge-block.md'), 'utf8');
  const [actor, guard] = Array.from(
    forge.matchAll(/^```sh\n([\s\S]*?)^```/gm),
    (m) => m[1]
  );
  const recipe = readFileSync(join(box.skill, 'trackers/github.md'), 'utf8')
    .split('# handoff:begin\n')[1]
    ?.split('# handoff:end')[0];
  const run = (fault = '', extra = {}) =>
    finish(
      'sh',
      [
        '-c',
        actor?.split('bound=$')[0] +
          '\n' +
          guard?.split('same_github &&')[0] +
          "\nbound='" +
          JSON.stringify({ host: 'github.com', id: 5, login: 'me' }) +
          "'\n" +
          (recipe ?? 'exit 99')
      ],
      {
        cwd,
        env: {
          ...process.env,
          PATH: cwd + ':' + process.env.PATH,
          host: 'github.com',
          repository: 'o/r',
          destination: JSON.stringify({
            id: 9,
            repository: 'o/r',
            webUrl: 'https://github.com/o/r'
          }),
          approved: 'yes',
          branch: 'dev',
          n: '42',
          head,
          file,
          brief,
          assignment: '7',
          claim: '6',
          owner,
          treeRun,
          lock,
          lifecycle: JSON.stringify(['implementing', 'review', 'blocked']),
          doing: 'implementing',
          waiting: 'review',
          loop: join(ROOT, 'scripts/work-loop.sh'),
          fault,
          ...extra
        }
      }
    );
  return { run, read, save, body, worklock, treeRun, owner, head, file, brief };
}

describe('interrupted shared branch', { concurrency: 4 }, () => {
  for (const [fault, description] of [
    ['beforePOST', 'the comment fails to land'],
    ['afterPOST', 'the comment reply is lost'],
    ['beforePATCH', 'the transition fails to land'],
    ['afterPATCH', 'the transition reply is lost']
  ] as const)
    test('handoff resumes after ' + description, async (t) => {
      const { run, read, save, body } = handoff(t, fault === 'afterPOST');
      const first = await run(fault);
      assert.match(first.stderr, /unresolved/);
      const state = read();
      assert.notEqual(first.status, 0);
      assert.equal(
        state.issue.labels[0].name,
        fault === 'afterPATCH' ? 'review' : 'implementing'
      );
      assert.equal(
        state.comments[0]?.body,
        fault === 'beforePOST' ? undefined : body
      );
      if (fault.endsWith('PATCH'))
        assert.match(first.stdout, /handoff confirmed/);
      state.issue.labels.push({ name: 'other' }, { name: 'ai: hold' });
      state.issue.assignees.push({ login: 'other' });
      save(state);
      const resumed = await run();
      assert.equal(resumed.status, 0, resumed.stderr);
      assert.deepEqual(read().issue.labels, [
        { name: 'review' },
        { name: 'other' },
        { name: 'ai: hold' }
      ]);
      assert.deepEqual(read().issue.assignees, [{ login: 'other' }]);
      assert.deepEqual(
        read().comments.map((c: { body: string }) => c.body),
        [body]
      );
      assert.equal((await run()).status, 0);
      assert.deepEqual(
        read()
          .calls.map(([op]: string[]) => op)
          .filter((op: string) => op !== 'GET'),
        [
          ...(fault === 'beforePOST' ? ['POST'] : []),
          'POST',
          ...(fault === 'beforePATCH' ? ['PATCH'] : []),
          'PATCH'
        ]
      );
    });

  test('ambiguous or incomplete reads, lost authority and unverified edits stop handoff', async (t) => {
    const { run, read, save } = handoff(t);
    await run('afterPOST');
    const state = read();
    const comment = state.comments[0];
    for (const change of [
      { comments: [comment, { ...comment, id: 13 }] },
      { partial: true, comments: [] },
      { actor: 6 },
      {
        events: [{ ...state.events[0], created_at: undefined }, state.events[1]]
      },
      { issue: { ...state.issue, state: 'closed' } },
      {
        events: [
          ...state.events,
          { id: 20, event: 'labeled', label: { name: 'implementing' } }
        ]
      },
      { issue: { ...state.issue, body: 'Decided: stop' } },
      {
        comments: [
          {
            ...comment,
            issue_url: 'https://api.github.com/repos/o/r/issues/99'
          }
        ]
      }
    ]) {
      save({ ...state, ...change, calls: [] });
      const result = await run();
      assert.match(result.stderr, /unresolved/);
      assert.ok(read().calls.every(([op]: string[]) => op === 'GET'));
    }
    save({ ...state, calls: [] });
    for (const extra of [
      { approved: 'no' },
      { owner: 'lost' },
      { head: '0'.repeat(40) }
    ])
      assert.match((await run('', extra)).stderr, /unresolved/);
    assert.ok(read().calls.every(([op]: string[]) => op === 'GET'));
  });

  test('serial drain recovery stops if either lock is missing or replaced', async (t) => {
    const { run, read, worklock, treeRun, owner } = handoff(t, true);
    assert.notEqual(treeRun, owner);
    for (const extra of [
      { treeRun: '' },
      { owner: '' },
      { treeRun: owner },
      { owner: treeRun }
    ])
      assert.match((await run('', extra)).stderr, /unresolved/);
    for (const [name, holder] of [
      ['tree', treeRun],
      ['implement:42', owner]
    ] as const) {
      worklock('release', name, holder);
      assert.match((await run()).stderr, /unresolved/);
      const other = worklock('id');
      worklock('acquire', name, other, '42');
      assert.match((await run()).stderr, /unresolved/);
      worklock('release', name, other);
      worklock('acquire', name, holder, '42');
    }
    assert.ok(read().calls.every(([op]: string[]) => op === 'GET'));
  });

  test('verified post-push edits survive recovery with the original brief record', async (t) => {
    const { run, read, save, body, brief } = handoff(t);
    const state = read();
    state.issue.body = 'Approved.\n';
    save(state);
    writeFileSync(brief, state.issue.body);
    const first = await run('afterPOST');
    assert.match(first.stderr, /unresolved/);
    const posted = read();
    assert.equal(posted.comments[0]?.body, body);

    posted.issue.body += '\nDecided 2026-01-03: Change the default.\n';
    save(posted);
    const stale = await run();
    assert.match(stale.stderr, /unresolved/);
    assert.deepEqual(read().issue, posted.issue);

    writeFileSync(brief, posted.issue.body);
    const resumed = await run();
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.equal(read().issue.body, posted.issue.body);
    assert.deepEqual(read().issue.labels, [{ name: 'review' }]);
    assert.deepEqual(read().comments, posted.comments);
    assert.deepEqual(
      read().calls.filter(([op]: string[]) => op !== 'GET'),
      [
        ['POST', 'repos/o/r/issues/42/comments'],
        ['PATCH', 'repos/o/r/issues/42']
      ]
    );
  });

  test('a lost reply cannot hide incomplete lease cleanup', async (t) => {
    const { run, read, save } = handoff(t);
    await run('afterPATCH');
    const state = read();
    state.issue.assignees = [{ login: 'me' }];
    save({ ...state, calls: [] });
    const result = await run();
    assert.match(result.stderr, /unresolved/);
    assert.ok(read().calls.every(([op]: string[]) => op === 'GET'));
  });

  test('a conflicting lifecycle or a different claim actor stops the transition', async (t) => {
    const { run, read, save } = handoff(t);
    await run('afterPOST');
    const state = read();
    for (const change of [
      {
        issue: {
          ...state.issue,
          labels: [...state.issue.labels, { name: 'Blocked' }]
        }
      },
      { events: [{ ...state.events[0], actor: { id: 6 } }, state.events[1]] }
    ]) {
      save({ ...state, ...change, calls: [] });
      const result = await run();
      assert.match(result.stderr, /unresolved/);
      assert.ok(read().calls.every(([op]: string[]) => op === 'GET'));
    }
  });

  test('a confirmation recovers its own note after an earlier handoff and verdict on the same head', async (t) => {
    const { run, read, save, body, head, file, brief } = handoff(t);
    const state = read();
    state.issue.body += '\nDecided 2026-01-03: No migration.';
    writeFileSync(brief, state.issue.body);
    const earlier = {
      id: 8,
      issue_url: state.issue.url,
      user: { id: 5 },
      created_at: '2026-01-02T18:00:00Z',
      body
    };
    const verdict = {
      ...earlier,
      id: 9,
      created_at: '2026-01-03T10:00:00Z',
      body: 'Changes requested on ' + head
    };
    const confirmation =
      'Confirming the earlier handoff #8\n' +
      body.replace('Revision 2026-01-02', 'Revision 2026-01-03') +
      '\nDecided 2026-01-03: No migration. This head keeps the old format.';
    writeFileSync(file, confirmation);
    save({ ...state, comments: [earlier, verdict] });
    const first = await run('afterPOST');
    assert.match(first.stderr, /unresolved/);
    const posted = read();
    assert.equal(posted.comments[2]?.body, confirmation);
    const resumed = await run();
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.equal((await run()).status, 0);
    assert.deepEqual(posted.comments.slice(0, 2), [earlier, verdict]);
    assert.equal(read().issue.body, state.issue.body);
    assert.deepEqual(read().comments, posted.comments);
    assert.deepEqual(read().issue.labels, [{ name: 'review' }]);
    assert.deepEqual(
      read().calls.filter(([op]: string[]) => op !== 'GET'),
      [
        ['POST', 'repos/o/r/issues/42/comments'],
        ['PATCH', 'repos/o/r/issues/42']
      ]
    );

    save({ ...state, comments: [earlier, { ...verdict, user: { id: 4 } }] });
    const direct = await run();
    assert.equal(direct.status, 0, direct.stderr);
    assert.deepEqual(
      read().comments.map((c: { body: string }) => c.body),
      [body, verdict.body, confirmation]
    );

    for (const competing of [
      { ...earlier, created_at: undefined },
      { ...earlier, created_at: 'unknown' },
      { ...earlier, created_at: state.events[0].created_at },
      { ...earlier, created_at: '2026-01-03T11:01:00Z' },
      { ...posted.comments[2], id: 13 }
    ]) {
      save({ ...posted, calls: [], comments: [competing, posted.comments[2]] });
      assert.match((await run()).stderr, /unresolved/);
      assert.ok(read().calls.every(([op]: string[]) => op === 'GET'));
    }
  });

  test('an edited handoff for this head is not evidence of absence', async (t) => {
    const { run, read, save } = handoff(t);
    await run('afterPOST');
    const state = read();
    const posted = state.comments[0];
    for (const body of [posted.body + '\nCorrection', 'Withdrawn']) {
      const edited = { ...posted, body, updated_at: '2026-01-03T11:03:00Z' };
      save({ ...state, comments: [edited], calls: [] });
      const result = await run();
      assert.match(result.stderr, /unresolved/);
      assert.ok(read().calls.every(([op]: string[]) => op === 'GET'));
    }
  });

  test('returned ID takes precedence and a later reassignment survives', async (t) => {
    const { run, read, save } = handoff(t);
    await run('beforePATCH');
    const state = read();
    state.events.push(
      { id: 8, event: 'unassigned', assignee: { id: 5, login: 'me' } },
      { id: 9, event: 'assigned', assignee: { id: 5, login: 'me' } }
    );
    save({ ...state, partial: true, calls: [] });
    const result = await run('', { id: '12' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(read().issue.assignees, [{ login: 'me' }]);
    assert.deepEqual(
      read().calls.filter(([, url]: string[]) => url?.includes('/comments')),
      [['GET', 'repos/o/r/issues/comments/12']]
    );
  });
});
