import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test, type TestContext } from 'node:test';
import { finish } from './fixtures/finish.ts';
import { ROOT, sandbox } from './helpers.ts';

function handoff(t: TestContext) {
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
  const owner = execFileSync('sh', [lock, 'id'], {
    cwd,
    encoding: 'utf8'
  }).trim();
  for (const name of ['tree', 'implement:42'])
    execFileSync('sh', [lock, 'acquire', name, owner, '42'], { cwd });
  const file = join(cwd, 'brief');
  const body =
    'Head ' + head + '\nRevision 2026-01-02\nDecided 2026-01-02: Keep defaults';
  writeFileSync(file, body);
  const path = join(cwd, 'state');
  const save = (data: unknown) => writeFileSync(path, JSON.stringify(data));
  const read = () => JSON.parse(readFileSync(path, 'utf8'));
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
        actor: { id: 5 },
        event: 'labeled',
        label: { name: 'implementing' }
      },
      { id: 7, event: 'assigned', assignee: { id: 5, login: 'me' } }
    ]
  });
  writeFileSync(
    join(cwd, 'gh'),
    String.raw`#!/usr/bin/env -S python3 -S
import json,sys,os
s=json.load(open('state'))
args=sys.argv[1:]
assert args[:3]==['api','--hostname','github.com']
url=args[3]
op=args[args.index('-X')+1] if '-X' in args else 'GET'
s['calls'].append([op,url])
def finish(value):
    json.dump(s,open('state','w'))
    if value is None: sys.exit(1)
    print(json.dumps(value))
    sys.exit(0)
issue='repos/o/r/issues/42'
if url=='user': finish(dict(login='me',id=s.get('actor',5)))
if url=='repos/o/r/issues/comments/12': finish(s['comments'][0])
if url=='repos/o/r': finish(dict(id=9,full_name='o/r',html_url='https://github.com/o/r'))
if url==issue and op=='GET': finish(s['issue'])
if url==issue+'/events':
    assert '--paginate' in args
    finish(s['events'])
if url==issue+'/comments' and op=='GET':
    assert '--paginate' in args
    print(json.dumps([dict(id=11,user=dict(id=4),issue_url='https://api.github.com/'+issue,body='other')]))
    if s.get('partial'): finish(None)
    finish(s['comments'])
fault=os.getenv('fault')
if fault=='before'+op: finish(None)
if op=='POST' and url==issue+'/comments':
    comment=dict(id=12,user=dict(id=5),issue_url='https://api.github.com/'+issue,body=args[args.index('-f')+1][5:])
    s['comments'].append(comment)
    finish(None if fault=='afterPOST' else comment)
if op=='PATCH' and url==issue:
    patch=json.load(sys.stdin)
    s['issue']['labels']=[dict(name=x) for x in patch['labels']]
    s['issue']['assignees']=[dict(login=x) for x in patch['assignees']]
    finish(None if fault=='afterPATCH' else s['issue'])
raise Exception(args)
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
          brief: 'approved',
          assignment: '7',
          claim: '6',
          owner,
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
  return { run, read, save, body };
}

describe('interrupted shared branch', { concurrency: 4 }, () => {
  for (const [fault, description] of [
    ['beforePOST', 'the comment fails to land'],
    ['afterPOST', 'the comment reply is lost'],
    ['beforePATCH', 'the transition fails to land'],
    ['afterPATCH', 'the transition reply is lost']
  ] as const)
    test('handoff resumes after ' + description, async (t) => {
      const { run, read, save, body } = handoff(t);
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

  test('ambiguous and incomplete reads, changed identity, authority or brief stop handoff', async (t) => {
    const { run, read, save } = handoff(t);
    await run('afterPOST');
    const state = read();
    const comment = state.comments[0];
    for (const change of [
      { comments: [comment, { ...comment, id: 13 }] },
      { partial: true, comments: [] },
      { actor: 6 },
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

  test('an edited handoff for this head is not evidence of absence', async (t) => {
    const { run, read, save } = handoff(t);
    await run('afterPOST');
    const state = read();
    state.comments[0].body += '\nCorrection';
    save({ ...state, calls: [] });
    const result = await run();
    assert.match(result.stderr, /unresolved/);
    assert.ok(read().calls.every(([op]: string[]) => op === 'GET'));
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
