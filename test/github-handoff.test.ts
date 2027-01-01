import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { after, before, describe, test, type TestContext } from 'node:test';
import { finish } from './fixtures/finish.ts';
import { ROOT, sandbox } from './helpers.ts';

interface State {
  issue: any;
  comments: any[];
  events: any[];
  calls?: string[][];
  actor?: number;
  partial?: boolean;
}

const lock = join(ROOT, 'scripts/worklock.sh');
const inside = (cwd: string, command: string, ...args: string[]) =>
  execFileSync(command, args, { cwd, encoding: 'utf8' }).trim();

// GitHub as files in the repository, one JSON line per resource. Reads use only the shell
// itself, because a recovery makes dozens of them.
const GH = String.raw`#!/bin/sh
set -eu
[ "$1 $2 $3" = 'api --hostname github.com' ]
shift 3
url=$1
shift
op=GET
if [ "$#" -ge 2 ] && [ "$1" = -X ]; then op=$2; shift 2; fi
printf '%s %s\n' "$op" "$url" >> calls
show() { IFS= read -r row < "$1"; printf '%s\n' "$row"; }
issue=repos/o/r/issues/42
[ "$fault" != "before$op" ] || exit 1
case "$op $url" in
  'GET user') show user ;;
  'GET repos/o/r') echo '{"id":9,"full_name":"o/r","html_url":"https://github.com/o/r"}' ;;
  "GET $issue") show issue ;;
  "GET $issue/events") [ "$1" = --paginate ]; show events ;;
  'GET repos/o/r/issues/comments/'*)
    jq -e --arg url "$url" '.[] | select("repos/o/r/issues/comments/\(.id)"==$url)' comments ;;
  "GET $issue/comments")
    [ "$1" = --paginate ]
    echo '[{"id":11,"user":{"id":4},"issue_url":"https://api.github.com/repos/o/r/issues/42","body":"other"}]'
    [ "$(show partial)" = false ]
    show comments ;;
  "POST $issue/comments")
    [ "$1" = -f ]
    jq -c --arg field "$2" --slurpfile issue issue '. += [{id:(12+length),user:{id:5},issue_url:$issue[0].url,
      created_at:"2026-01-03T11:02:00Z",body:($field|ltrimstr("body="))}]' comments > next
    mv next comments
    [ "$fault" != afterPOST ]
    jq '.[-1]' comments ;;
  "PATCH $issue")
    [ "$1 $2" = '--input -' ]
    jq -c --slurpfile patch /dev/stdin '. += ($patch[0]
      | .labels |= map({name:.}) | .assignees |= map({login:.}))' issue > next
    mv next issue
    [ "$fault" != afterPATCH ]
    show issue ;;
  *) exit 2 ;;
esac
`;

/** The pushed branch, both locks and the shipped recipe. Every case works on its own copy. */
function prepare() {
  const box = sandbox(null);
  const cwd = box.repo;
  const commit = (n: number) =>
    inside(
      cwd,
      'git',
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
  const head = inside(cwd, 'git', 'rev-parse', 'HEAD');
  commit(420);
  const tip = inside(cwd, 'git', 'rev-parse', 'HEAD');
  inside(cwd, 'git', 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
  const owner = inside(cwd, 'sh', lock, 'id');
  for (const name of ['tree', 'implement:42'])
    inside(cwd, 'sh', lock, 'acquire', name, owner, '42');
  writeFileSync(join(cwd, 'gh'), GH, { mode: 0o755 });
  // In a serial drain the tree belongs to the drain, not to the worker.
  const serial = sandbox(null, box);
  const drain = inside(cwd, 'sh', lock, 'id');
  inside(serial.repo, 'sh', lock, 'release', 'tree', owner);
  inside(serial.repo, 'sh', lock, 'acquire', 'tree', drain, '42');
  const forge = readFileSync(join(ROOT, 'scripts/forge-block.md'), 'utf8');
  const [actor, guard] = Array.from(
    forge.matchAll(/^```sh\n([\s\S]*?)^```/gm),
    (m) => m[1]
  );
  const recipe = readFileSync(join(box.skill, 'trackers/github.md'), 'utf8')
    .split('# handoff:begin\n')[1]
    ?.split('# handoff:end')[0];
  const script =
    actor?.split('bound=$')[0] +
    '\n' +
    guard?.split('same_github &&')[0] +
    "\nbound='" +
    JSON.stringify({ host: 'github.com', id: 5, login: 'me' }) +
    "'\n" +
    'current_plan() { if grep -q "^POST " calls; then [ "$fault" != partialPlan ] && echo "$later"; else echo "$binding"; fi; }\n' +
    (recipe ?? 'exit 99');
  return { box, serial, head, tip, owner, drain, script };
}

let prepared: ReturnType<typeof prepare>;

function handoff(t: TestContext, serial = false) {
  const { head, owner, script } = prepared;
  const box = sandbox(null, serial ? prepared.serial : prepared.box);
  t.after(box.cleanup);
  const cwd = box.repo;
  const worklock = (...args: string[]) => inside(cwd, 'sh', lock, ...args);
  const treeRun = serial ? prepared.drain : owner;
  const file = join(cwd, 'handoff');
  const brief = join(cwd, 'verified-body');
  writeFileSync(brief, 'approved');
  const body =
    'Head ' + head + '\nRevision 2026-01-02\nDecided 2026-01-02: Keep defaults';
  writeFileSync(file, body);
  const log = join(cwd, 'calls');
  const save = (state: State) => {
    const { issue, comments, events, calls = [] } = state;
    const user = { login: 'me', id: state.actor ?? 5 };
    const partial = state.partial ?? false;
    for (const [name, value] of Object.entries({
      user,
      issue,
      comments,
      events,
      partial
    }))
      writeFileSync(join(cwd, name), JSON.stringify(value) + '\n');
    writeFileSync(log, calls.map((call) => call.join(' ') + '\n').join(''));
  };
  const load = (name: string) =>
    JSON.parse(readFileSync(join(cwd, name), 'utf8'));
  const read = () => ({
    issue: load('issue'),
    comments: load('comments'),
    events: load('events'),
    calls: readFileSync(log, 'utf8')
      .split('\n')
      .filter(Boolean)
      .map((call) => call.split(' '))
  });
  const url = 'https://api.github.com/repos/o/r/issues/42';
  save({
    issue: {
      url,
      number: 42,
      state: 'open',
      body: 'approved',
      labels: [{ name: 'implementing' }],
      assignees: [{ login: 'me' }]
    },
    comments: [],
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
  const run = (fault = '', extra = {}) =>
    finish('sh', ['-c', script], {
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
        binding: '',
        later: '',
        fault,
        ...extra
      }
    });
  // What a lost reply leaves behind. The interruption cases check it against a real run.
  const posted = {
    id: 12,
    user: { id: 5 },
    issue_url: url,
    created_at: '2026-01-03T11:02:00Z',
    body
  };
  return {
    run,
    read,
    save,
    body,
    posted,
    worklock,
    treeRun,
    owner,
    head,
    file,
    brief
  };
}

/** A later round on the same head: the earlier handoff, its verdict and a new note. */
function confirming(t: TestContext) {
  const made = handoff(t);
  const { read, body, posted, head, file, brief } = made;
  const state: State = read();
  state.issue.body += '\nDecided 2026-01-03: No migration.';
  writeFileSync(brief, state.issue.body);
  const earlier = { ...posted, id: 8, created_at: '2026-01-02T18:00:00Z' };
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
  return { ...made, state, earlier, verdict, confirmation };
}

const stopped = (
  result: Awaited<ReturnType<typeof finish>>,
  { calls }: { calls: string[][] }
) => {
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /unresolved/);
  assert.ok(calls.every(([op]) => op === 'GET'));
};

describe('interrupted shared branch', { concurrency: 4 }, () => {
  before(() => {
    prepared = prepare();
  });
  after(() => {
    prepared.box.cleanup();
    prepared.serial.cleanup();
  });

  for (const [fault, description] of [
    ['beforePOST', 'the comment fails to land'],
    ['afterPOST', 'the comment reply is lost'],
    ['beforePATCH', 'the transition fails to land'],
    ['afterPATCH', 'the transition reply is lost']
  ] as const)
    test('handoff resumes after ' + description, async (t) => {
      const { run, read, save, posted } = handoff(t, fault === 'afterPOST');
      const first = await run(fault);
      assert.match(first.stderr, /unresolved/);
      const state = read();
      assert.notEqual(first.status, 0);
      assert.equal(
        state.issue.labels[0].name,
        fault === 'afterPATCH' ? 'review' : 'implementing'
      );
      assert.deepEqual(state.comments, fault === 'beforePOST' ? [] : [posted]);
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
      assert.deepEqual(read().comments, [posted]);
      assert.equal((await run()).status, 0);
      assert.deepEqual(
        read()
          .calls.map(([op]) => op)
          .filter((op) => op !== 'GET'),
        [
          ...(fault === 'beforePOST' ? ['POST'] : []),
          'POST',
          ...(fault === 'beforePATCH' ? ['PATCH'] : []),
          'PATCH'
        ]
      );
    });

  for (const binding of ['', 'selected revision'])
    test(`a ${binding ? 'changed' : 'new'} plan after posting the handoff holds the lease`, async (t) => {
      const { run, read, file, body } = handoff(t);
      if (binding) writeFileSync(file, body + '\nPlan binding: ' + binding);
      const drift = { binding, later: 'changed revision' };
      const first = await run('', drift);
      assert.notEqual(first.status, 0);
      assert.match(first.stdout, /handoff confirmed/);
      const retry = await run('', drift);
      assert.notEqual(retry.status, 0);
      assert.equal(read().issue.labels[0].name, 'implementing');
      assert.equal(read().comments.length, 1);
      assert.ok(read().calls.every(([op]) => op !== 'PATCH'));
      const recovered = await run('', { binding, later: binding });
      assert.equal(recovered.status, 0, recovered.stderr);
      assert.equal(read().comments.length, 1);
      assert.equal(read().issue.labels[0].name, 'review');
    });

  test('an incomplete plan lookup after an ordinary handoff keeps the lease', async (t) => {
    const { run, read, posted } = handoff(t);
    const result = await run('partialPlan');
    assert.notEqual(result.status, 0);
    assert.deepEqual(read().comments, [posted]);
    assert.equal(read().issue.labels[0].name, 'implementing');
  });

  const drifts: Record<string, (state: State) => Partial<State>> = {
    'two matching comments': ({ comments: [note] }) => ({
      comments: [note, { ...note, id: 13 }]
    }),
    'a lost comment page': () => ({ partial: true, comments: [] }),
    'another account': () => ({ actor: 6 }),
    'a claim without a time': ({ events: [claim, assigned] }) => ({
      events: [{ ...claim, created_at: undefined }, assigned]
    }),
    'a claim by another account': ({ events: [claim, assigned] }) => ({
      events: [{ ...claim, actor: { id: 6 } }, assigned]
    }),
    'a newer claim': ({ events }) => ({
      events: [
        ...events,
        {
          id: 20,
          created_at: '2026-01-03T12:00:00Z',
          actor: { id: 5 },
          event: 'labeled',
          label: { name: 'implementing' }
        }
      ]
    }),
    'a closed issue': ({ issue }) => ({ issue: { ...issue, state: 'closed' } }),
    'an unverified decision': ({ issue }) => ({
      issue: { ...issue, body: 'Decided: stop' }
    }),
    'a conflicting lifecycle label': ({ issue }) => ({
      issue: { ...issue, labels: [...issue.labels, { name: 'Blocked' }] }
    }),
    'an incomplete lease cleanup': ({ issue }) => ({
      issue: { ...issue, labels: [{ name: 'review' }] }
    }),
    'a comment of another issue': ({ comments: [note] }) => ({
      comments: [
        {
          ...note,
          issue_url: 'https://api.github.com/repos/o/r/issues/99'
        }
      ]
    }),
    'a corrected handoff': ({ comments: [note] }) => ({
      comments: [
        {
          ...note,
          body: note.body + '\nCorrection',
          updated_at: '2026-01-03T11:03:00Z'
        }
      ]
    }),
    'a withdrawn handoff': ({ comments: [note] }) => ({
      comments: [
        { ...note, body: 'Withdrawn', updated_at: '2026-01-03T11:03:00Z' }
      ]
    })
  };
  for (const [drift, change] of Object.entries(drifts))
    test('recovery stops on ' + drift, async (t) => {
      const { run, read, save, posted } = handoff(t);
      const state = { ...read(), comments: [posted] };
      save({ ...state, ...change(state) });
      stopped(await run(), read());
    });

  for (const [lost, extra] of Object.entries({
    approval: { approved: 'no' },
    'issue lock': { owner: 'lost' }
  }))
    test('recovery stops without the verified ' + lost, async (t) => {
      const { run, read, save, posted } = handoff(t);
      save({ ...read(), comments: [posted] });
      stopped(await run('', extra), read());
    });

  test('recovery stops on a handoff that names the branch tip', async (t) => {
    const { run, read, save, posted, head, file } = handoff(t);
    const tip = prepared.tip;
    const body = posted.body.replace(head, tip);
    writeFileSync(file, body);
    save({ ...read(), comments: [{ ...posted, body }] });
    stopped(await run('', { head: tip }), read());
  });

  test('serial drain recovery stops on omitted or swapped owners', async (t) => {
    const { run, read, treeRun, owner } = handoff(t, true);
    assert.notEqual(treeRun, owner);
    for (const extra of [
      { treeRun: '' },
      { owner: '' },
      { treeRun: owner },
      { owner: treeRun }
    ])
      stopped(await run('', extra), read());
  });

  for (const name of ['tree', 'implement:42'])
    test(`serial drain recovery stops if ${name} is missing or replaced`, async (t) => {
      const { run, read, worklock, treeRun, owner } = handoff(t, true);
      worklock('release', name, name === 'tree' ? treeRun : owner);
      stopped(await run(), read());
      worklock('acquire', name, worklock('id'), '42');
      stopped(await run(), read());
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
      read().calls.filter(([op]) => op !== 'GET'),
      [
        ['POST', 'repos/o/r/issues/42/comments'],
        ['PATCH', 'repos/o/r/issues/42']
      ]
    );
  });

  test('a confirmation recovers its own note after an earlier handoff and verdict on the same head', async (t) => {
    const { run, read, save, state, earlier, verdict, confirmation } =
      confirming(t);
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
      read().calls.filter(([op]) => op !== 'GET'),
      [
        ['POST', 'repos/o/r/issues/42/comments'],
        ['PATCH', 'repos/o/r/issues/42']
      ]
    );
  });

  test('a confirmation follows a verdict by another account', async (t) => {
    const { run, read, save, state, earlier, verdict, confirmation } =
      confirming(t);
    save({ ...state, comments: [earlier, { ...verdict, user: { id: 4 } }] });
    const direct = await run();
    assert.equal(direct.status, 0, direct.stderr);
    assert.deepEqual(
      read().comments.map((c: { body: string }) => c.body),
      [earlier.body, verdict.body, confirmation]
    );
  });

  for (const [rival, change] of Object.entries({
    'without a time': { created_at: undefined },
    'with an unreadable time': { created_at: 'unknown' },
    'from the moment of the claim': { created_at: '2026-01-03T11:00:00Z' },
    'from this round': { created_at: '2026-01-03T11:01:00Z' }
  }))
    test('a confirmation stops on a competing note ' + rival, async (t) => {
      const { run, read, save, state, earlier, posted, confirmation } =
        confirming(t);
      const own = { ...posted, body: confirmation };
      save({ ...state, comments: [{ ...earlier, ...change }, own] });
      stopped(await run(), read());
    });

  test('a confirmation stops on its own duplicate', async (t) => {
    const { run, read, save, state, posted, confirmation } = confirming(t);
    const own = { ...posted, body: confirmation };
    save({ ...state, comments: [{ ...own, id: 13 }, own] });
    stopped(await run(), read());
  });

  test('returned ID takes precedence and a later reassignment survives', async (t) => {
    const { run, read, save, posted } = handoff(t);
    const state = read();
    state.events.push(
      { id: 8, event: 'unassigned', assignee: { id: 5, login: 'me' } },
      { id: 9, event: 'assigned', assignee: { id: 5, login: 'me' } }
    );
    save({ ...state, comments: [posted], partial: true });
    const result = await run('', { id: '12' });
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(read().issue.assignees, [{ login: 'me' }]);
    assert.deepEqual(
      read().calls.filter(([, url]) => url?.includes('/comments')),
      [['GET', 'repos/o/r/issues/comments/12']]
    );
  });
});
