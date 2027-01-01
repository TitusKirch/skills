import { readFileSync, writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';
import { execFile, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { test } from 'node:test';
import { promisify } from 'node:util';
import {
  index,
  indexArgs,
  run,
  taskCommands,
  watcher,
  reservation,
  bind,
  notice,
  route
} from './fixtures/captain.ts';
import { harness } from './fixtures/t3.ts';
import { ROOT } from './helpers.ts';

test('a concurrent incident survives restart exactly once while the original diagnosis still owns capacity', async () => {
  using h = harness();
  const send = index(h.clone);
  const { task, finish } = taskCommands(h);
  const lock = (op: string, owner: string) =>
    spawnSync(
      'sh',
      [join(ROOT, 'scripts/worklock.sh'), op, 'supervisor', owner],
      { cwd: h.clone }
    ).status;
  assert.equal(lock('acquire', run.supervisor), 0);
  await task(h.clone, 'begin', run.task);
  const role = 'recover-ci';
  const roles = ['deliver', 'review', role];
  send('begin', {
    owner: 'main',
    now: 1,
    project: 'project-a',
    routed: false,
    roles
  });
  const delivery = bind(send, 'deliver');
  const review = bind(send, 'review');
  const attempt = 'watch-recovery';
  const queue = watcher(h, attempt, role);
  assert.equal(send('start', { role, attempt }).action, 'reserve');
  assert.equal(
    (
      await task(
        h.clone,
        'reserve',
        run.task,
        attempt,
        reservation(attempt, { item: queue.issue })
      )
    ).state,
    'reserved'
  );
  const w = h.begin(queue);
  h.ok(h.accept(w.id, w.child));
  const owner = { role, attempt, assignment: w.id, thread: w.child };
  assert.equal(send('bind', owner).action, 'bound');
  const drain = (op: string, who: string) =>
    spawnSync('sh', [join(ROOT, 'scripts/worklock.sh'), op, role, who], {
      cwd: h.clone
    }).status;
  assert.equal(drain('acquire', attempt), 0);
  const evidence = {
    item: 'github:org/repo#7',
    pr: '51',
    head: 'head',
    candidate: 'merge',
    target: 'dev',
    tip: 'base',
    recipient: [role, owner.thread, owner.assignment],
    run: 'ci:github.com/org/repo:1:1:2'
  };
  const report = notice('review', role, 'incident', evidence);
  const copy = notice('deliver', role, 'incident', evidence);
  for (const forged of [
    { ...report, project: 'wrong' },
    { ...report, task: 'foreign' },
    { ...report, source: ['review', review.thread, 'past'] },
    { ...report, recipient: [role, owner.thread, 'old'] },
    { ...report, candidate: '' },
    { ...report, run: '' }
  ])
    assert.equal(route(send, forged), 'hold');
  const { version } = send('status');
  async function relay(cwd: string, message: object) {
    const command = promisify(execFile)('python3', indexArgs, { cwd });
    command.child.stdin!.end(
      JSON.stringify({
        ...run,
        version,
        op: 'route',
        notice: message,
        current: message
      })
    );
    return JSON.parse((await command).stdout).action;
  }
  assert.deepEqual(
    (await Promise.all([relay(h.clone, report), relay(h.launch, copy)])).sort(),
    ['hold', role]
  );
  const restarted = index(h.launch);
  restarted('status');
  const id = 'diagnosis';
  const child = { ...owner, id, eligible: true };
  assert.equal(restarted('child', child).action, 'recorded');
  const reserve = (attempt: string) =>
    task(
      h.clone,
      'reserve',
      run.task,
      attempt,
      reservation(attempt, { item: evidence.run })
    );
  assert.equal((await reserve(id)).state, 'reserved');
  const diagnosis = h.begin(
    {
      issue: evidence.run,
      attempt: id,
      skill: role,
      use: role,
      authorization: {
        ...h.selection().authorization,
        uses: [role],
        issues: [evidence.run]
      },
      callers: [
        ...queue.callers,
        join(ROOT, 'skills/work/recover-ci/REFERENCE.md')
      ]
    },
    w.child,
    { TITUSKIRCH_ASSIGNMENT: w.id }
  );
  h.ok(h.accept(diagnosis.id, diagnosis.child));
  h.t3.change(w.child, { activeRunId: null });
  assert.equal(lock('acquire', 'competitor'), 10);
  assert.equal(drain('acquire', 'replacement'), 10);
  assert.equal(h.t3.get(diagnosis.child).parentThreadId, w.child);
  assert.ok(h.t3.get(diagnosis.child).activeRunId);
  assert.equal(
    restarted('start', { role, attempt: 'new', supervisor: 'competitor' })
      .action,
    'hold'
  );
  assert.equal(restarted('start', { role, attempt: 'new' }).action, 'hold');
  assert.equal(
    restarted('finish', {
      ...owner,
      state: 'failed',
      reclaimed: true,
      settled: true
    }).action,
    'hold'
  );
  assert.equal(route(restarted, report), 'hold');
  assert.equal(route(restarted, copy), 'hold');
  assert.equal((await reserve('duplicate')).state, 'outstanding');
  assert.deepEqual(
    (await task(h.launch, 'continue', run.task)).outstanding.map(
      (r: { id: string }) => r.id
    ),
    [attempt, id]
  );
  const paused = restarted('pause', { role });
  assert.deepEqual(paused.roles[role].children, [id]);
  assert.equal(restarted('child', { ...child, id: 'new' }).action, 'hold');
  const owned = { id: 'wake', thread: owner.thread };
  const foreign = { task: 'other', id: 'another', thread: 'outside' };
  assert.equal(restarted('schedule', owned).action, 'saved');
  const other = index(h.clone);
  other('begin', {
    task: 'other',
    owner: 'outside',
    roles: ['review'],
    now: 1
  });
  assert.equal(other('schedule', foreign).action, 'saved');
  h.t3.change(diagnosis.child, { activeRunId: null });
  h.ok(h.call(w.child, ['settle', diagnosis.id]));
  await finish(id, diagnosis.id, 'complete');
  assert.equal(
    restarted('release', { ...child, settled: true }).action,
    'released'
  );
  assert.equal(restarted('resume', { role }).action, 'resume');
  assert.equal(restarted('stop').action, 'cleanup');
  assert.equal(route(restarted, { ...report, run: 'new' }), 'hold');
  assert.equal(
    restarted('tick', { ...owned, now: 2, deadline: 3 }).action,
    'hold'
  );
  h.ok(h.call('main', ['settle', owner.assignment]));
  await finish(attempt, owner.assignment, 'complete');
  assert.deepEqual(
    (await task(h.launch, 'continue', run.task)).outstanding,
    []
  );
  assert.equal(drain('release', attempt), 0);
  for (const w of [delivery, review, owner])
    assert.equal(
      restarted('finish', { ...w, state: 'quiescent', settled: true }).action,
      'settled'
    );
  assert.equal(restarted('end', { clear: true }).action, 'hold');
  assert.equal(
    restarted('remove', { ...owned, disabled: true }).action,
    'removed'
  );
  assert.equal(restarted('end', { clear: true }).action, 'stopped');
  assert.equal(restarted('start', { role, attempt: 'late' }).action, 'hold');
  assert.deepEqual(other('status', { task: 'other' }).wakes, {
    another: 'outside'
  });
  assert.equal(lock('release', run.supervisor), 0);
});

test('inline delivery rechecks the reservation and parent read-only on resume and submission', async () => {
  using h = harness();
  const send = index(h.clone);
  const scope = { ...run, owner: 'main', project: 'project-a' };
  send('begin', { ...scope, now: 1, routed: false, roles: ['deliver'] });
  const owner = bind(send, 'deliver');
  const { task, finish } = taskCommands(h);
  await task(h.clone, 'begin', run.task);
  const lock = join(ROOT, 'scripts/worklock.sh');
  const invoke = (op: string, id: string) =>
    spawnSync('sh', [lock, op, 'supervisor', id], { cwd: h.clone }).status;
  const recipe = readFileSync(
    join(ROOT, 'skills/work/captain/REFERENCE.md'),
    'utf8'
  )
    .split('# parent:begin')[1]
    ?.split('# parent:end')[0];
  assert.ok(recipe);
  const check = async (changes: object = {}) =>
    spawnSync('sh', ['-c', recipe], {
      cwd: h.clone,
      encoding: 'utf8',
      env: {
        ...h.env,
        lock,
        budget: JSON.stringify(await task(h.launch, 'continue', run.task)),
        live: JSON.stringify({ ...scope, ...owner, ...changes }),
        status: JSON.stringify(send('status'))
      }
    }).status;
  assert.notEqual(await check(), 0);
  assert.equal(invoke('acquire', 'foreign'), 0);
  assert.notEqual(await check(), 0);
  assert.equal(invoke('release', 'foreign'), 0);
  assert.equal(invoke('acquire', run.supervisor), 0);
  const file = join(
    h.clone,
    '.git/tituskirch-skills/work/supervisor.lock/owner'
  );
  const stamp = readFileSync(file, 'utf8').replace(
    /refreshed=\d+/,
    'refreshed=' + (Math.floor(Date.now() / 1000) - 60)
  );
  writeFileSync(file, stamp);
  assert.notEqual(await check(), 0);
  const { attempt, assignment } = owner;
  assert.equal(
    (
      await task(
        h.clone,
        'reserve',
        run.task,
        attempt,
        reservation(attempt, { item: 'queue:deliver' })
      )
    ).state,
    'reserved'
  );
  assert.equal(await check(), 0);
  for (const key of [
    'owner',
    'supervisor',
    'project',
    'assignment',
    'thread',
    'attempt',
    'task'
  ])
    assert.notEqual(await check({ [key]: 'foreign' }), 0);
  send('pause', { role: 'deliver' });
  assert.notEqual(await check(), 0);
  send('resume', { role: 'deliver' });
  assert.equal(await check(), 0);
  assert.equal(readFileSync(file, 'utf8'), stamp);
  assert.equal(invoke('release', run.supervisor), 0);
  assert.notEqual(await check(), 0);
  assert.equal(invoke('acquire', 'replacement'), 0);
  assert.notEqual(await check(), 0);
  assert.equal(invoke('release', 'replacement'), 0);
  assert.equal(invoke('acquire', run.supervisor), 0);
  const stale = readFileSync(file, 'utf8').replace(
    /refreshed=\d+/,
    'refreshed=1'
  );
  writeFileSync(file, stale);
  assert.notEqual(await check(), 0);
  assert.equal(readFileSync(file, 'utf8'), stale);
  writeFileSync(file, stamp);
  await finish(attempt, assignment, 'complete');
  assert.notEqual(await check(), 0);
  assert.equal(readFileSync(file, 'utf8'), stamp);
});
