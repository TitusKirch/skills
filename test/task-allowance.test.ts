import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  appendFileSync,
  cpSync,
  linkSync,
  renameSync,
  symlinkSync,
  mkdirSync,
  mkdtempDisposableSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { DatabaseSync } from 'node:sqlite';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { promisify } from 'node:util';
import {
  checkoutRuntime,
  copyStandalone,
  forgeIdentity,
  ROOT
} from './helpers.ts';

import { harness, issue } from './fixtures/t3.ts';
import { block, verdict } from './fixtures/worker-result.ts';

const resolver = join(ROOT, 'scripts/resolve-config.sh');

const scratch = mkdtempSync(join(tmpdir(), 'task-allowance-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

// Copy a closed repository, including any admissions made by the real CLI.
// Each continuation gets its own Git directory and task database.
function preparedClone(prepare?: (dir: string) => void) {
  let template: string | undefined;
  const state = mkdtempSync(join(scratch, 'state-'));
  return async (body: (dir: string) => void | Promise<void>) => {
    if (!template) {
      const dir = mkdtempSync(join(scratch, 'template-'));
      execFileSync('git', ['init', '-q', dir]);
      process.env.XDG_STATE_HOME = state;
      prepare?.(dir);
      template = dir;
    }
    using clone = mkdtempDisposableSync(join(scratch, 'clone-'));
    cpSync(template, clone.path, { recursive: true });
    process.env.XDG_STATE_HOME = mkdtempSync(join(scratch, 'state-'));
    cpSync(state, process.env.XDG_STATE_HOME, { recursive: true });
    await body(clone.path);
  };
}

const inClone = preparedClone();

function limits(dir: string, profile?: string, global?: string) {
  const env = {
    ...process.env,
    CI: '',
    XDG_CONFIG_HOME: global,
    TITUSKIRCH_SKILLS_PROFILE: profile
  };
  const result = spawnSync('sh', [resolver, '--task-limits'], {
    cwd: dir,
    env,
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

test('an absent allowance leaves ordinary tasks unbounded across drains', async () => {
  await inClone((dir) => {
    assert.equal(limits(dir).taskAllowance, null);
  });
});

const script = join(ROOT, 'scripts/work-loop.sh');

function reservation(workers: string[], available = 32) {
  const now = Math.floor(Date.now() / 1000);
  const signal = { available, observedAt: now, expiresAt: now + 60 };
  return {
    workers,
    deadline: now + 60,
    reconciled: true,
    needs: {
      cpu: workers.length,
      memory: workers.length,
      disk: workers.length,
      provider: workers.length
    },
    telemetry: { cpu: signal, memory: signal, disk: signal, provider: signal }
  };
}
const proof = (id: string) =>
  JSON.stringify([{ id, state: 'ended', proof: 'witnessed exit' }]);

function task(dir: string, ...args: string[]) {
  return spawnSync('sh', [script, 'task', ...args], {
    cwd: dir,
    encoding: 'utf8'
  });
}

function readTask(dir: string, ...args: string[]) {
  const [action, , id, stage] = args;
  if (
    action === 'admit' &&
    ['implement', 'refine', 'review', 'triage'].includes(stage!) &&
    args.length <= 8
  ) {
    if (args.length === 7) args.push('[]');
    args.push(JSON.stringify(reservation([id!])));
  }
  const result = task(dir, ...args);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

for (const managed of [false, true])
  test(`recovers one writer after losing the launch acknowledgement (${managed ? 'managed' : 'standalone'})`, () => {
    using h = harness();
    const { task: taskId, run, attempt, authorization } = h.selection();
    const read = (op: string, ...args: string[]) =>
      h.ok(
        spawnSync('sh', [script, 'task', op, taskId, ...args], {
          cwd: h.clone,
          env: h.env,
          encoding: 'utf8'
        })
      );
    read('begin', '1');
    read('drain', 'implement', run, JSON.stringify([issue]));
    const watcher = managed
      ? h.begin({
          use: 'watch',
          issue: 'queue:implement',
          skill: 'implement-issue-queue',
          phase: 'drain',
          attempt: 'watch-a',
          nested: true,
          authorization: { ...authorization, uses: ['watch'] }
        })
      : null;
    if (watcher) h.ok(h.accept(watcher.id, watcher.child));
    const owner = watcher?.child ?? 'main';
    const revision = h.git(h.launch, 'rev-parse', 'HEAD');
    const admit = (id: string) =>
      read(
        'admit',
        id,
        'implement',
        issue,
        revision,
        run,
        '[]',
        JSON.stringify(reservation([id]))
      );
    assert.equal(admit(attempt).state, 'admitted');
    const plan = h.preflight({}, owner, { TITUSKIRCH_ASSIGNMENT: watcher?.id });
    const reply = h.t3.start(plan, owner);
    // The reply reached the receipt writer. The watcher lost the acknowledgement.
    assert.equal(h.call(owner, ['receipt', plan.assignment], reply).status, 0);
    h.ok(h.accept(plan.assignment, reply.childThreadId));
    const status = () => h.ok(h.call(owner, ['status'])).assignments;
    const live = read('continue');
    const [worker] = status().filter(
      (row: { issue: string }) => row.issue === issue
    );
    assert.equal(status().length, managed ? 2 : 1);
    assert.deepEqual(
      [worker.task, worker.run, worker.parent, worker.head, worker.attempt],
      [
        taskId,
        run,
        owner,
        live.outstanding[0].revision,
        live.outstanding[0].workers[0]
      ]
    );
    const child = worker.receipt.thread;
    assert.equal(worker.cwd, h.t3.get(child).worktreePath);
    const wake = h.ok(
      spawnSync('sh', [script, 'admit'], {
        cwd: h.clone,
        env: h.env,
        encoding: 'utf8',
        input: JSON.stringify({
          cap: 2,
          scope: null,
          now: 1,
          deadline: 30,
          stopped: 'paused',
          candidates: [{ ref: 'github:org/project#826' }],
          attempts: [{ ref: worker.issue, state: 'live' }]
        })
      })
    );
    assert.equal(wake.start, null);
    assert.equal(wake.waiting[0].reason, 'paused');
    assert.equal(admit('replacement').state, 'outstanding');
    assert.equal(live.used, 1);
    const result = {
      ...verdict,
      assignment: worker.id,
      station: 'implement',
      head: revision,
      outcome: 'awaitingReview'
    };
    h.t3.say(child, block(result));
    const row = h.t3.change(child, { activeRunId: null });
    const delivery = (busy: boolean) =>
      h.ok(
        spawnSync('sh', [script, 'worker-result', worker.id], {
          cwd: h.clone,
          env: h.env,
          encoding: 'utf8',
          input: JSON.stringify({
            task: {
              ...reply,
              status: 'completed',
              workState: 'result_available',
              latestTerminalRunId: reply.childRunId,
              latestTerminalStatus: 'completed',
              hasPendingChildRuns: false,
              hasPendingQuestion: false,
              pendingApproval: null
            },
            rows: [
              {
                ...row,
                waitingForInput: false,
                pendingBackgroundTasks: busy ? [{ taskId: 'build' }] : []
              }
            ]
          })
        })
      );
    assert.equal(delivery(true).state, 'working');
    assert.equal(read('continue').outstanding.length, 1);
    for (let i = 0; i < 2; i++) {
      const seen = delivery(false);
      assert.deepEqual(seen.result, result);
      if (read('continue').outstanding.length) {
        h.ok(h.call(owner, ['settle', worker.id]));
        read('finish', attempt, seen.result.outcome, proof(attempt));
      }
    }
    assert.equal(read('continue').used, 1);
    assert.deepEqual(
      read('drain', 'implement', run).drain.attempts.map(
        (row: { outcome: string }) => row.outcome
      ),
      ['awaitingReview']
    );
    assert.equal(status().length, managed ? 1 : 0);
    h.held(h.call(child, ['enter', worker.id]), /finished/);
  });

test('a triage wake and competing refinement share one outstanding task charge', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't', '2');
    const start = (id: string, stage: string) =>
      readTask(dir, 'admit', 't', id, stage, 'local:42', 'rev', 'd');
    assert.equal(start('a', 'triage').state, 'disabled');
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      '{"work":{"triage":{"enabled":true}}}'
    );
    commitConfig(dir);
    assert.equal(start('a', 'triage').state, 'admitted');
    assert.equal(start('a', 'triage').state, 'outstanding');
    assert.equal(start('b', 'refine').state, 'outstanding');
    readTask(dir, 'finish', 't', 'a', 'complete', proof('a'));
    assert.equal(start('a', 'triage').state, 'finished');
    assert.equal(start('b', 'refine').state, 'admitted');
  });
});

test('reserves an entire worker group with the task charge and restores its occupancy', async () => {
  await inClone(async (dir) => {
    readTask(dir, 'begin', 'capacity', '2');
    const reserve = (
      id: string,
      available: number,
      workers: string[],
      stage = 'refine'
    ) => [
      script,
      'task',
      'admit',
      'capacity',
      id,
      stage,
      `local:${id}`,
      'rev',
      'drain',
      '[]',
      JSON.stringify(reservation(workers, available))
    ];
    const run = (args: string[]) => readTask(dir, ...args.slice(2));
    const pair = reserve('pair', 2, ['first', 'second']);
    assert.equal(
      run(reserve('pair', 1, ['first', 'second'])).state,
      'capacity'
    );
    assert.equal(run(pair).state, 'admitted');
    const restored = readTask(dir, 'continue', 'capacity');
    assert.equal(restored.used, 1);
    assert.deepEqual(restored.outstanding[0].workers, ['first', 'second']);
    assert.equal(run(pair).state, 'outstanding');
    assert.equal(
      run(reserve('next', 2, ['third'], 'review')).state,
      'capacity'
    );

    const first = { id: 'first', state: 'ended', proof: 'launcher exit 0' };
    const second = {
      id: 'second',
      state: 'noStart',
      proof: 'launcher rejected before invocation'
    };
    assert.notEqual(
      task(dir, 'finish', 'capacity', 'pair', JSON.stringify([first])).status,
      0
    );
    assert.equal(
      run(reserve('next', 2, ['third'], 'review')).state,
      'capacity'
    );
    readTask(
      dir,
      'finish',
      'capacity',
      'pair',
      'error',
      JSON.stringify([first, second])
    );
    const exec = promisify(execFile);
    const settlements = await Promise.all(
      ['left', 'right'].map(async (id) => {
        const { stdout } = await exec('sh', reserve(id, 2, [id], 'implement'), {
          cwd: dir
        });
        return JSON.parse(stdout).state;
      })
    );
    assert.deepEqual(settlements.sort(), ['admitted', 'exhausted']);
    assert.equal(readTask(dir, 'continue', 'capacity').used, 2);
  });
});

for (const issueLocal of [false, true]) {
  test(`settles a bound pair atomically (issue-local: ${issueLocal})`, async () => {
    await inClone((dir) => {
      const pair = issueLocal ? 'github:TitusKirch/skills#764' : 'local:pair';
      const next = issueLocal ? 'github:org/repos#765' : 'local:next';
      const drain = ['drain', 'weighted', 'refine', 'old'];
      readTask(dir, 'begin', 'weighted', '2');
      if (issueLocal) {
        const invalid = task(
          dir,
          ...drain,
          JSON.stringify(['github:acme/work tree#764'])
        );
        assert.equal(invalid.status, 1, invalid.stdout);
        assert.match(invalid.stderr, /requires unique qualified items/);
        assert.equal(readTask(dir, 'continue', 'weighted').used, 0);
      }
      readTask(dir, ...drain, JSON.stringify([pair, next]));
      readTask(dir, 'drain', 'weighted', 'refine', 'new', '["local:peer"]');
      const start = readTask(
        dir,
        'admit',
        'weighted',
        'pair',
        'refine',
        pair,
        'rev',
        'old',
        '["group:docs"]',
        JSON.stringify(reservation(['one', 'two'], 3))
      );
      assert.equal(start.state, 'admitted');
      const outstanding = readTask(dir, ...drain);
      assert.equal(outstanding.used, 1);
      assert.equal(outstanding.outstanding[0].item, pair);
      assert.deepEqual(outstanding.outstanding[0].workers, ['one', 'two']);
      const peer = () =>
        readTask(
          dir,
          'admit',
          'weighted',
          'peer',
          'refine',
          'local:peer',
          'rev',
          'new',
          '["group:docs"]',
          JSON.stringify(reservation(['three'], 3))
        );
      assert.equal(peer().state, 'mutex');
      assert.notEqual(
        task(dir, 'finish', 'weighted', 'pair', 'error').status,
        0
      );
      const outcome = issueLocal ? ['error', 'issue-local'] : ['error'];
      const first = { id: 'one', state: 'ended', proof: 'observed exit' };
      const second = { id: 'two', state: 'noStart', proof: 'not invoked' };
      assert.notEqual(
        task(
          dir,
          'finish',
          'weighted',
          'pair',
          ...outcome,
          JSON.stringify([first])
        ).status,
        0
      );
      assert.equal(peer().state, 'mutex');
      readTask(
        dir,
        'finish',
        'weighted',
        'pair',
        ...outcome,
        JSON.stringify([first, second])
      );
      const resumed = readTask(dir, 'drain', 'weighted', 'refine', 'old');
      assert.equal(resumed.drain.attempts[0].item, pair);
      assert.deepEqual(resumed.drain.remainingItems, [next]);
      assert.equal(
        resumed.drain.stopped?.outcome ?? null,
        issueLocal ? null : 'error'
      );
      assert.equal(
        readTask(
          dir,
          'admit',
          'weighted',
          'next',
          'refine',
          next,
          'rev',
          'old',
          '[]'
        ).state,
        issueLocal ? 'admitted' : 'stopped'
      );
      assert.equal(peer().state, issueLocal ? 'exhausted' : 'admitted');
      assert.equal(readTask(dir, 'continue', 'weighted').used, 2);
    });
  });
}

const implementation = ['t', 'implement', 'd'];
const backlog = Array.from({ length: 13 }, (_, i) => `local:${i + 1}`);

function admitImplementation(
  dir: string,
  n: number,
  id = `p${n}`,
  mutex: string[] = []
) {
  return readTask(
    dir,
    'admit',
    't',
    id,
    'implement',
    `local:${n}`,
    'rev',
    'd',
    JSON.stringify(mutex),
    JSON.stringify(reservation([id], 2))
  );
}

const afterNineCompletions = preparedClone((dir) => {
  readTask(dir, 'begin', 't');
  assert.notEqual(task(dir, 'drain', ...implementation).status, 0);
  readTask(dir, 'drain', ...implementation, JSON.stringify(backlog));
  assert.equal(admitImplementation(dir, 14).state, 'outsideScope');
  for (let n = 1; n <= 9; n++) {
    assert.equal(admitImplementation(dir, n).state, 'admitted');
    readTask(dir, 'finish', 't', `p${n}`, 'complete', proof(`p${n}`));
  }
});

test('both continuous and finite work can pass ten starts', async () => {
  await afterNineCompletions((dir) => {
    const items = backlog.slice(0, 11);
    readTask(dir, 'begin', 'ordinary');
    for (const [i, item] of items.entries()) {
      const state = readTask(
        dir,
        'admit',
        'ordinary',
        `ordinary${i}`,
        'implement',
        item,
        'rev',
        'd'
      ).state;
      assert.equal(state, 'admitted');
      readTask(
        dir,
        'finish',
        'ordinary',
        `ordinary${i}`,
        'complete',
        proof(`ordinary${i}`)
      );
    }

    for (let n = 10; n <= backlog.length; n++) {
      assert.equal(admitImplementation(dir, n).state, 'admitted');
      readTask(dir, 'finish', 't', `p${n}`, 'complete', proof(`p${n}`));
    }
    const completed = readTask(dir, 'drain', ...implementation);
    assert.equal(completed.stages.implement.used, backlog.length);
    assert.deepEqual(completed.drain.remainingItems, []);
    assert.deepEqual(completed.outstanding, []);

    for (const stage of ['review', 'refine']) {
      const drain = ['t', stage, 'd'];
      readTask(dir, 'drain', ...drain, JSON.stringify(items));
      const admit = (item: string) =>
        readTask(dir, 'admit', 't', stage, stage, item, 'rev', 'd', '[]');
      assert.equal(admit('local:12').state, 'outsideScope');
      assert.equal(admit('local:1').state, 'admitted');
      readTask(dir, 'finish', 't', stage, 'complete', proof(stage));
      const status = readTask(dir, 'drain', ...drain);
      assert.equal(status.stages[stage].used, 1);
      assert.deepEqual(status.drain.remainingItems, items.slice(1));
      assert.deepEqual(status.outstanding, []);
    }
  });
});

test('a resumed bounded drain retains slot and mutex reservations for an uncertain launch', async () => {
  await afterNineCompletions((dir) => {
    const admit = (n: number, id?: string, mutex?: string[]) =>
      admitImplementation(dir, n, id, mutex);
    assert.equal(admit(10).state, 'admitted');
    assert.equal(admit(11, 'p11', ['group:docs']).state, 'admitted');
    const lease = (action: string) =>
      execFileSync(
        'sh',
        [join(ROOT, 'scripts/worklock.sh'), action, 'implement:11', 'p11'],
        {
          cwd: dir,
          encoding: 'utf8'
        }
      ).trim();
    assert.equal(lease('acquire'), 'acquired');
    const recovered = readTask(dir, 'drain', ...implementation);
    assert.equal(recovered.used, 11);
    assert.deepEqual(
      recovered.outstanding.map((row: { id: string }) => row.id),
      ['p10', 'p11']
    );
    assert.deepEqual(recovered.drain.attempts.at(-1), {
      id: 'p11',
      stage: 'implement',
      item: 'local:11',
      revision: 'rev',
      drain: 'd',
      finished: false,
      workers: ['p11'],
      needs: reservation(['p11']).needs,
      pools: {},
      mutex: ['group:docs']
    });
    assert.equal(admit(11, 'replacement').state, 'outstanding');
    assert.notEqual(
      task(dir, 'admit', 't', 'p11', 'implement', 'local:11', 'rev', 'other')
        .status,
      0
    );
    assert.equal(admit(12).state, 'capacity');
    readTask(dir, 'finish', 't', 'p10', 'complete', proof('p10'));
    assert.equal(admit(12, 'p12', ['group:docs']).state, 'mutex');
    assert.equal(admit(13).state, 'admitted');
    assert.equal(readTask(dir, 'drain', ...implementation).used, 12);
    assert.equal(lease('release'), 'released');
    assert.notEqual(
      task(dir, 'finish', 't', 'p11', 'error', 'issue-local', proof('p11'))
        .status,
      0
    );
    readTask(dir, 'finish', 't', 'p11', 'error', proof('p11'));
    assert.equal(admit(12).state, 'stopped');
  });
});

test('a request limit of ten binds even with a larger authorized backlog', async () => {
  await inClone((dir) => {
    const items = Array.from({ length: 11 }, (_, i) => `local:${i + 1}`);
    readTask(dir, 'begin', 't', '10');
    readTask(dir, 'drain', 't', 'review', 'd', JSON.stringify(items));
    for (const [i, item] of items.entries()) {
      const result = readTask(
        dir,
        'admit',
        't',
        `p${i}`,
        'review',
        item,
        'rev',
        'd',
        '[]'
      );
      assert.equal(result.state, i < 10 ? 'admitted' : 'exhausted');
      if (i === 10) assert.equal(result.limit, 'request');
    }
    const result = readTask(dir, 'drain', 't', 'review', 'd');
    assert.equal(result.used, 10);
    assert.deepEqual(result.drain.remainingItems, ['local:11']);
  });
});

const afterRefinementStart = (body: (dir: string) => void) =>
  inClone((dir) => {
    readTask(dir, 'begin', 't');
    readTask(dir, 'drain', 't', 'refine', 'd', '["local:1","local:2"]');
    assert.equal(
      readTask(dir, 'admit', 't', 'a', 'refine', 'local:1', 'rev', 'd', '[]')
        .state,
      'admitted'
    );
    body(dir);
  });

test('a confirmed issue-local refinement error permits refill after same-ID resume', async () => {
  await afterRefinementStart((dir) => {
    const admit = (id: string, item: string) =>
      readTask(
        dir,
        'admit',
        't',
        id,
        'refine',
        item,
        'rev',
        'd',
        '[]',
        JSON.stringify(reservation([id], 1))
      );
    assert.equal(admit('b', 'local:2').state, 'capacity');
    readTask(dir, 'finish', 't', 'a', 'error', 'issue-local', proof('a'));
    readTask(dir, 'finish', 't', 'a', 'error', 'issue-local', proof('a'));
    assert.notEqual(
      task(dir, 'finish', 't', 'a', 'error', proof('a')).status,
      0
    );

    readTask(dir, 'continue', 't');
    const resumed = readTask(dir, 'drain', 't', 'refine', 'd');
    assert.equal(resumed.drain.stopped, null);
    assert.equal(resumed.drain.attempts[0].outcome, 'error');
    assert.deepEqual(resumed.outstanding, []);
    assert.equal(resumed.used, 1);
    assert.equal(admit('a', 'local:1').state, 'finished');
    assert.equal(admit('new-a', 'local:1').state, 'attempted');
    assert.equal(admit('b', 'local:2').state, 'admitted');
    assert.equal(readTask(dir, 'drain', 't', 'refine', 'd').used, 2);
  });
});

test('bounded refinement keeps hard errors, no-start and unavailable gates stopped on resume', async () => {
  for (const outcome of ['error', 'noStart', 'gateUnavailable']) {
    await afterRefinementStart((dir) => {
      assert.notEqual(
        task(
          dir,
          'finish',
          't',
          'a',
          outcome,
          outcome === 'error' ? 'unknown' : 'issue-local',
          proof('a')
        ).status,
        0
      );
      readTask(dir, 'finish', 't', 'a', outcome, proof('a'));
      assert.notEqual(
        task(dir, 'finish', 't', 'a', 'error', 'issue-local', proof('a'))
          .status,
        0
      );
      readTask(dir, 'continue', 't');
      const resumed = readTask(dir, 'drain', 't', 'refine', 'd');
      assert.equal(resumed.drain.stopped.outcome, outcome);
      assert.equal(
        readTask(dir, 'admit', 't', 'b', 'refine', 'local:2', 'rev', 'd', '[]')
          .state,
        'stopped'
      );
      assert.equal(resumed.used, 1);
    });
  }
});

function commitConfig(dir: string) {
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: dir, encoding: 'utf8' }).trim();
  git('add', '.tituskirch-skills.json');
  git(
    '-c',
    'user.name=Tester',
    '-c',
    'user.email=test@example.test',
    'commit',
    '-qm',
    'Governing config'
  );
  return git('rev-parse', 'HEAD');
}

test('the printed triage admission keeps one uncapped drain across a resume', async () => {
  const skill = join(ROOT, 'skills/work/triage-inbox');
  const recipe = readFileSync(join(skill, 'REFERENCE.md'), 'utf8')
    .split('# triage admission\n')[1]!
    .split('\n```')[0]!;
  assert.ok(recipe);
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    const admit = (n: number) =>
      JSON.parse(
        execFileSync('sh', ['-ec', recipe], {
          cwd: dir,
          encoding: 'utf8',
          env: {
            ...process.env,
            ...checkoutRuntime(skill),
            skill,
            task: 't',
            attempt: 'a' + n,
            item: 'local:' + n,
            revision: 'r',
            drain: 'batch-one',
            mutex: '[]',
            reservation: JSON.stringify({
              ...reservation(['a' + n]),
              queue: 'triageInbox'
            })
          }
        })
      ).state;
    for (let n = 1; n <= 10; n++) {
      assert.equal(admit(n), 'admitted');
      if (n === 4) {
        readTask(dir, 'continue', 't');
        assert.equal(admit(n), 'outstanding');
      }
      readTask(dir, 'finish', 't', 'a' + n, 'complete', proof('a' + n));
    }
    assert.equal(admit(4), 'finished');
    assert.equal(
      readTask(
        dir,
        'admit',
        't',
        'replacement',
        'triageInbox',
        'local:4',
        'r',
        'batch-one'
      ).state,
      'attempted'
    );
    assert.equal(admit(11), 'admitted');
    assert.equal(readTask(dir, 'continue', 't').used, 11);
  });
});

for (const [section, stage] of [
  ['work', 'implement'],
  ['triageInbox', 'triageInbox']
] as const) {
  test(`${section}.cap binds across drains`, async () => {
    await inClone((dir) => {
      writeFileSync(
        join(dir, '.tituskirch-skills.json'),
        JSON.stringify({
          taskAllowance: 30,
          [section]: { cap: 18 }
        })
      );
      commitConfig(dir);
      readTask(dir, 'begin', 't');
      const admit = (n: number, drain: string) =>
        readTask(dir, 'admit', 't', `p${n}`, stage, `local:${n}`, 'rev', drain);
      for (let n = 1; n <= 10; n++)
        assert.equal(admit(n, 'd1').state, 'admitted');
      assert.equal(admit(11, 'd1').state, 'admitted');
      readTask(dir, 'continue', 't');
      for (let n = 12; n <= 18; n++)
        assert.equal(admit(n, 'd2').state, 'admitted');
      assert.equal(admit(19, 'd3').limit, `${section}.cap`);
    });
  });
}

test('private overrides cannot re-enable a disabled stage or change committed ceilings', async () => {
  await inClone((dir) => {
    const global = join(dir, 'global');
    mkdirSync(join(global, 'tituskirch-skills'), { recursive: true });
    writeFileSync(
      join(global, 'tituskirch-skills', 'config.json'),
      '{"work":{"cap":12},"triageInbox":false}'
    );
    writeFileSync(
      join(dir, '.tituskirch-skills.local.json'),
      '{"work":{"cap":2},"taskAllowance":10}'
    );
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      '{"work":false,"taskAllowance":8,"triageInbox":{"cap":4}}'
    );
    commitConfig(dir);
    assert.deepEqual(limits(dir, undefined, global), {
      taskAllowance: 8,
      work: null,
      triageInbox: 4,
      mergeDeps: null,
      disabled: ['work']
    });
    const result = spawnSync('sh', [resolver, '--task-limits'], {
      cwd: dir,
      env: { ...process.env, TITUSKIRCH_SKILLS_PROFILE: 'narrow' },
      encoding: 'utf8'
    });
    assert.notEqual(result.status, 0);
    assert.equal(result.stdout, '');
  });
});

test('six authorized dependency submissions survive uncertain replies and queue settlement', async () => {
  await inClone((dir) => {
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      '{"mergeDeps":{"merge":"patch"}}'
    );
    const base = commitConfig(dir);
    assert.equal(readTask(dir, 'begin', 't').merges.limit, null);
    for (const id of ['1', '2', '3', '4', '5', '6']) {
      readTask(
        dir,
        'admit',
        't',
        id,
        'mergeDeps',
        'github:org/repo#' + id,
        'head',
        'd'
      );
      const reserve = (suffix: string) =>
        readTask(dir, 'reserve-merge', 't', id, id + suffix, base);
      assert.equal(reserve('1').state, 'reserved');
      assert.equal(reserve('2').state, 'pending');
      readTask(dir, 'resolve-merge', 't', id + '1', 'queued');
      assert.equal(reserve('2').state, 'queued');
      readTask(dir, 'resolve-merge', 't', id + '1', 'merged');
    }
    assert.notEqual(task(dir, 'reserve-merge', 't', '7', 'm7', base).status, 0);
    const resumed = readTask(dir, 'continue', 't');
    assert.deepEqual(
      [resumed.merges.used, resumed.merges.remaining, resumed.merges.queued],
      [6, null, []]
    );
  });
});

test('an explicit five remains binding across resumed dependency submissions', async () => {
  await inClone((dir) => {
    const path = join(dir, '.tituskirch-skills.json');
    writeFileSync(
      path,
      JSON.stringify({ mergeDeps: { cap: 5, merge: 'patch' } })
    );
    const governing = commitConfig(dir);
    writeFileSync(
      path,
      JSON.stringify({ mergeDeps: { cap: 8, merge: 'patch' } })
    );
    const looser = commitConfig(dir);
    assert.equal(readTask(dir, 'begin', 't').merges.limit, 8);
    for (let i = 1; i <= 6; i++) {
      const id = String(i);
      if (i === 6)
        assert.equal(readTask(dir, 'continue', 't').merges.remaining, 0);
      assert.equal(
        readTask(
          dir,
          'admit',
          't',
          id,
          'mergeDeps',
          `github:org/repo#${id}`,
          'head',
          `d${i}`
        ).state,
        'admitted'
      );
      const reservation = readTask(
        dir,
        'reserve-merge',
        't',
        id,
        `m${i}`,
        i === 1 ? governing : looser
      );
      if (i === 6) assert.equal(reservation.limit, 'mergeDeps.cap');
      else {
        assert.equal(reservation.state, 'reserved');
        readTask(dir, 'resolve-merge', 't', `m${i}`, 'queued');
      }
    }
  });
});

test('a verified target ceiling tightens the task and survives a restart', async () => {
  await inClone((dir) => {
    const path = join(dir, '.tituskirch-skills.json');
    writeFileSync(
      path,
      JSON.stringify({ mergeDeps: { cap: 1, merge: 'patch' } })
    );
    const governing = commitConfig(dir);
    writeFileSync(
      path,
      JSON.stringify({ mergeDeps: { cap: 5, merge: 'patch' } })
    );
    const looser = commitConfig(dir);
    assert.equal(readTask(dir, 'begin', 't').merges.limit, 5);
    const admit = (id: string, drain: string) =>
      readTask(
        dir,
        'admit',
        't',
        id,
        'mergeDeps',
        `github:org/repo#${id}`,
        'head',
        drain
      );
    assert.equal(admit('1', 'd1').state, 'admitted');
    assert.equal(
      readTask(dir, 'reserve-merge', 't', '1', 'm1', governing).state,
      'reserved'
    );
    readTask(dir, 'resolve-merge', 't', 'm1', 'queued');
    assert.equal(readTask(dir, 'continue', 't').merges.remaining, 0);
    assert.equal(admit('2', 'd2').state, 'admitted');
    const result = readTask(dir, 'reserve-merge', 't', '2', 'm2', looser);
    assert.equal(result.limit, 'mergeDeps.cap');
    assert.equal(result.merges.limit, 1);
  });
});

test('recovery of an interrupted admission keeps its charge and a smaller request includes it', async () => {
  await inClone((dir) => {
    assert.equal(readTask(dir, 'begin', 'task1', '3').remaining, 3);
    const item = ['task1', 'pass1', 'implement', 'github:org/repo#1', 'rev1'];
    assert.equal(readTask(dir, 'admit', ...item, 'drain1').state, 'admitted');
    const resumed = readTask(dir, 'continue', 'task1', '1');
    assert.equal(resumed.remaining, 0);
    assert.deepEqual(
      resumed.outstanding.map((entry: { id: string }) => entry.id),
      ['pass1']
    );
    assert.equal(
      readTask(dir, 'admit', ...item, 'drain1').state,
      'outstanding'
    );
    assert.equal(
      readTask(dir, 'finish', 'task1', 'pass1', 'complete', proof('pass1'))
        .used,
      1
    );
    assert.equal(
      readTask(
        dir,
        'admit',
        'task1',
        'pass2',
        'review',
        'github:org/repo#1',
        'rev2',
        'drain2'
      ).limit,
      'request'
    );
    assert.notEqual(task(dir, 'continue', 'unknown').status, 0);
  });
});

test('a tighter committed allowance survives later relaxation and restart', async () => {
  await inClone((dir) => {
    for (const n of [8, 2, 11]) {
      writeFileSync(
        join(dir, '.tituskirch-skills.json'),
        JSON.stringify({
          taskAllowance: n,
          work: { cap: n },
          mergeDeps: { cap: n }
        })
      );
      commitConfig(dir);
      const result = readTask(dir, n === 8 ? 'begin' : 'continue', 't');
      for (const key of ['taskAllowance', 'work', 'mergeDeps'])
        assert.equal(result.limits[key], n === 8 ? 8 : 2);
    }
  });
});

test('scoped exhaustion preserves other stages and report-only assessments count', async () => {
  await inClone((dir) => {
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      JSON.stringify({
        taskAllowance: 20,
        work: { cap: 1 },
        triageInbox: { cap: 2, comment: false }
      })
    );
    commitConfig(dir);
    readTask(dir, 'begin', 't', '100');
    assert.equal(
      readTask(dir, 'admit', 't', 'i1', 'implement', 'local:1', 'v1', 'd1')
        .state,
      'admitted'
    );
    readTask(dir, 'finish', 't', 'i1', 'complete', proof('i1'));
    assert.equal(
      readTask(dir, 'admit', 't', 'i2', 'implement', 'local:2', 'v1', 'd2')
        .limit,
      'work.cap'
    );
    assert.equal(
      readTask(dir, 'admit', 't', 'r1', 'review', 'local:1', 'v1', 'd3').state,
      'admitted'
    );
    assert.equal(
      readTask(dir, 'admit', 't', 't1', 'triageInbox', 'local:3', 'v1', 'd4')
        .state,
      'admitted'
    );
    readTask(dir, 'finish', 't', 't1');
    assert.equal(
      readTask(dir, 'admit', 't', 't2', 'triageInbox', 'local:3', 'v2', 'd5')
        .state,
      'admitted'
    );
    const result = readTask(
      dir,
      'admit',
      't',
      't3',
      'triageInbox',
      'local:4',
      'v1',
      'd5'
    );
    assert.equal(result.limit, 'triageInbox.cap');
    assert.equal(result.used, 4);
    assert.equal(result.remaining, 16);
    assert.equal(
      execFileSync('git', ['status', '--short'], {
        cwd: dir,
        encoding: 'utf8'
      }),
      ''
    );
  });
});

const verified = ['adapter', 'account', 'scope', 'slots'];
function healthy(sample: { observedAt: number; expiresAt: number }, slots = 1) {
  return {
    ...sample,
    available: 'unreported',
    verified,
    overlap: {
      verified,
      slots,
      observedAt: sample.observedAt,
      expiresAt: sample.expiresAt
    }
  };
}

test('recent verified overlap permits growth across tasks but expiry, pressure and account drift need idle', async () => {
  await inClone((dir) => {
    for (const name of ['old', 'new']) readTask(dir, 'begin', name);
    const start = (id: string, changes: object = {}, name = 'new') => {
      const { telemetry } = reservation([id]);
      const provider = { ...healthy(telemetry.provider, 2), ...changes };
      return readTask(
        dir,
        ...queued(name, id, 'implement', id, {
          telemetry: { ...telemetry, provider }
        })
      );
    };
    assert.equal(start('first', { overlap: null }, 'old').state, 'admitted');
    for (const change of [
      { overlap: null },
      { overlap: 'unreadable' },
      { pressure: true },
      { verified: ['adapter', 'other', 'scope', 'slots'] },
      { overlap: { verified, slots: 3, observedAt: 1, expiresAt: 2 } }
    ]) {
      assert.equal(start('second', change).state, 'capacity');
    }
    assert.equal(start('second').state, 'admitted');
    assert.equal(start('third').state, 'admitted');
    assert.equal(start('fourth').state, 'capacity');
    assert.equal(readTask(dir, 'continue', 'new').used, 2);
  });
});

function queued(
  taskName: string,
  id: string,
  stage: string,
  item = id,
  options = {}
) {
  const request = reservation([id]);
  return [
    'admit',
    taskName,
    id,
    stage,
    `local:${item}`,
    'rev',
    stage,
    '[]',
    JSON.stringify({
      ...request,
      queue: stage,
      telemetry: {
        ...request.telemetry,
        provider: healthy(request.telemetry.provider)
      },
      ...options
    })
  ];
}

// A fresh drain would hide the ordinary cutoff. Keep the same task and drain
// while a restarted caller reconciles its last worker and sees new arrivals.
for (const caller of ['standalone', 'supervised']) {
  for (const intake of ['continuous', 'finite', 'capped']) {
    test(`${caller} one-slot continuation with ${intake} intake`, async () => {
      await inClone((dir) => {
        const standalone = caller === 'standalone';
        const skill = standalone
          ? join(dir, 'queue')
          : join(ROOT, 'skills/work/supervise-repo');
        if (standalone) copyStandalone('work/implement-issue-queue', skill);
        const env = { ...process.env, ...checkoutRuntime(skill) };
        const run = (args: string[], input?: object) =>
          JSON.parse(
            execFileSync(
              'sh',
              [join(skill, 'templates/work-loop.sh'), ...args],
              {
                cwd: dir,
                env,
                encoding: 'utf8',
                input: JSON.stringify(input)
              }
            )
          );
        const ledger = (action: string, ...args: string[]) =>
          run(['task', action, 't', ...args]);
        const item = (n: number) => `gitlab:org/repo#${n}`;
        const initial = Array.from({ length: 12 }, (_, i) => i + 1);
        const capped = intake === 'capped';
        const finite = intake === 'finite';
        ledger('begin', ...(capped ? ['3'] : []));
        if (finite)
          ledger('drain', 'implement', 'd', JSON.stringify(initial.map(item)));

        const admit = (n: number) =>
          ledger(
            'admit',
            `p${n}`,
            'implement',
            item(n),
            'rev',
            'd',
            '[]',
            JSON.stringify({
              ...reservation([`p${n}`]),
              queue: 'implement',
              slotLimit: 1
            })
          );
        const starts: string[][] = [];
        const start = (n: number) => {
          const result = admit(n);
          assert.equal(result.state, 'admitted', `${item(n)}: ${result.state}`);
          const { id, item: ref } = result.admission;
          starts.push([id, ref]);
          assert.equal(result.used, starts.length);
          assert.deepEqual(result.outstanding, [result.admission]);
        };
        const finish = (n: number) => {
          const done = ledger('finish', `p${n}`, 'complete', proof(`p${n}`));
          assert.equal(done.used, starts.length);
          assert.deepEqual(done.outstanding, []);
        };

        const boundary = capped ? 3 : 10;
        for (let n = 1; n <= boundary; n++) {
          start(n);
          if (n === 1) assert.equal(admit(2).state, 'capacity');
          if (n < boundary) finish(n);
        }

        for (const wake of ['restart', 'duplicate']) {
          const resumed = ledger('continue');
          assert.equal(resumed.task, 't', wake);
          assert.equal(resumed.requestLimit, capped ? 3 : null, wake);
          assert.equal(resumed.used, boundary, wake);
          assert.equal(resumed.remaining, capped ? 0 : null, wake);
          const replay = admit(boundary);
          assert.equal(replay.state, 'outstanding', wake);
          assert.equal(replay.admission.id, `p${boundary}`, wake);
          assert.deepEqual(replay.admission.workers, [`p${boundary}`], wake);
          assert.deepEqual(resumed.outstanding, [replay.admission], wake);
          assert.equal(replay.used, boundary, wake);
        }
        finish(boundary);
        assert.equal(admit(boundary).state, 'finished');

        const arrivals = run(
          ['partition'],
          [
            { iid: 13, labels: ['ai: approved'] },
            { iid: 14, labels: ['ai: approved', 'ai: awaiting approval'] }
          ]
        );
        const ids = (rows: { iid: number }[]) => rows.map((row) => row.iid);
        assert.deepEqual(ids(arrivals.withheld), [14]);
        assert.deepEqual(ids(arrivals.queue), [13]);
        const pending = initial.slice(boundary);
        if (capped) {
          for (const n of [pending[0]!, ...ids(arrivals.queue)]) {
            const denied = admit(n);
            assert.equal(denied.state, 'exhausted');
            assert.equal(denied.limit, 'request');
            assert.equal(denied.used, 3);
          }
        } else {
          if (finite) assert.equal(admit(13).state, 'outsideScope');
          else pending.push(...ids(arrivals.queue));
          for (const n of pending) {
            start(n);
            finish(n);
          }
        }

        const expected = initial.slice(0, capped ? 3 : 12);
        if (intake === 'continuous') expected.push(13);
        assert.deepEqual(
          starts,
          expected.map((n) => [`p${n}`, item(n)])
        );
        const final = ledger('continue');
        assert.equal(final.used, expected.length);
        assert.equal(final.stages.implement.used, expected.length);
        assert.equal(final.remaining, capped ? 0 : null);
        assert.deepEqual(final.outstanding, []);
      });
    });
  }
}

for (const resource of ['cpu', 'memory'] as const) {
  test(`dispatch charges neither named nor unnamed workers on a host out of ${resource}`, async () => {
    await inClone((dir) => {
      readTask(dir, 'begin', 't');
      const { telemetry } = reservation(['worker']);
      const box = telemetry[resource];
      const host = { ...box, available: 0 };
      for (const [id, pools] of [
        ['named', { [resource]: 'box' }],
        ['unnamed', {}]
      ] as const) {
        const args = queued('t', id, 'implement', id, {
          pools,
          telemetry: { ...telemetry, [resource]: { host, box } }
        });
        const result = readTask(dir, ...args);
        assert.deepEqual([result.state, result.used], ['capacity', 0], id);
      }
    });
  });
}

test('linked queues race for one unreported slot across tasks and resume without double charging', async () => {
  await inClone(async (dir) => {
    writeFileSync(join(dir, '.tituskirch-skills.json'), '{}');
    commitConfig(dir);
    const linked = join(dir, 'linked');
    execFileSync('git', ['worktree', 'add', '--detach', linked], {
      cwd: dir,
      stdio: 'ignore'
    });
    const installed = join(scratch, 'review');
    copyStandalone('work/review-issue-queue', installed);
    for (const name of ['old', 'impl', 'rev']) readTask(dir, 'begin', name);
    const first = queued('old', 'a', 'implement');
    first[7] = '["docs"]';
    assert.equal(readTask(dir, ...first).state, 'admitted');
    const conflict = queued('impl', 'conflict', 'implement');
    conflict[7] = first[7];
    assert.equal(readTask(linked, ...conflict).state, 'mutex');
    assert.equal(
      readTask(dir, ...queued('rev', 'r', 'review', 'a')).state,
      'outstanding'
    );
    const requests = [
      queued('impl', 'b', 'implement'),
      queued('rev', 'c', 'review')
    ];
    const results = await Promise.all(
      requests.map(async (args, i) => {
        const helper = i ? join(installed, 'templates/work-loop.sh') : script;
        const result = await promisify(execFile)(
          'sh',
          [helper, 'task', ...args],
          { cwd: i ? linked : dir }
        );
        return JSON.parse(result.stdout);
      })
    );
    assert.deepEqual(results.map((r) => r.state).sort(), [
      'admitted',
      'capacity'
    ]);
    for (const [i, result] of results.entries()) {
      const won = result.state === 'admitted';
      const resumed = readTask(linked, 'continue', result.task);
      assert.equal(resumed.used, won ? 1 : 0);
      assert.equal(resumed.outstanding.length, resumed.used);
      assert.equal(
        readTask(dir, ...requests[i]!).state,
        won ? 'outstanding' : 'capacity'
      );
    }
    assert.notEqual(
      task(linked, 'finish', 'old', 'a', 'awaitingReview', '[]').status,
      0
    );
    const reviewA = queued('rev', 'review-a', 'review', 'a');
    assert.equal(readTask(dir, ...reviewA).state, 'outstanding');
    assert.equal(
      readTask(linked, 'finish', 'old', 'a', 'awaitingReview', proof('a')).used,
      1
    );
    assert.equal(readTask(dir, ...reviewA).state, 'admitted');
    const total = ['impl', 'rev', 'old'].map(
      (name) => readTask(linked, 'continue', name).used
    );
    assert.equal(total[0] + total[1] + total[2], 3);
  });
});

function raceAdmissions(dir: string, requests: string[][]) {
  return Promise.all(
    requests.map(async (args) => {
      const { stdout } = await promisify(execFile)(
        'sh',
        [script, 'task', ...args],
        { cwd: dir }
      );
      return JSON.parse(stdout);
    })
  );
}

test('refinement and triage race for the same last slot beside implementation', async () => {
  await inClone(async (dir) => {
    for (const name of ['old', 'refine', 'triageInbox'])
      readTask(dir, 'begin', name);
    readTask(dir, ...queued('old', 'live', 'implement'));
    const requests = ['refine', 'triageInbox'].map((stage) =>
      queued(stage, stage, stage)
    );
    const results = await raceAdmissions(dir, requests);
    assert.deepEqual(results.map((r) => r.state).sort(), [
      'admitted',
      'capacity'
    ]);
    const loser = results.findIndex((r) => r.state === 'capacity');
    assert.equal(results[loser].used, 0);
    assert.equal(results[loser].reason, 'provider fallback 2/2');
    readTask(dir, 'finish', 'old', 'live', 'complete', proof('live'));
    assert.equal(readTask(dir, ...requests[loser]!).state, 'admitted');
    assert.equal(
      readTask(dir, ...queued('old', 'extra', 'implement')).state,
      'capacity'
    );
  });
});

test('a surviving assessment owns intake through verified handoff and duplicate wakes', async () => {
  await inClone(async (dir) => {
    const queue = readFileSync(
      join(ROOT, 'skills/work/refine-issue-queue/SKILL.md'),
      'utf8'
    );
    const filter = queue
      .split('<!-- intake-handoff -->')[1]
      ?.split('```jq')[1]
      ?.split('```')[0];
    assert.ok(filter);
    const current = {
      revision: 'rev',
      discussion: 'reply',
      decision: 'adopted'
    };
    // The tracker accepts every write, including duplicates. Lose the reply
    // after publishing so recovery has to find the original effect on disk.
    const tracker = join(dir, 'effects.jsonl');
    writeFileSync(tracker, '');
    const publish = (owner: string, kind: string) => {
      const row = { owner, kind, item: 'local:42', revision: 'rev' };
      appendFileSync(tracker, JSON.stringify(row) + '\n');
    };
    const readback = () =>
      readFileSync(tracker, 'utf8')
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line));
    const contenders = (stage: string) =>
      ['left', 'right'].map((task) => queued(task, task + stage, stage, '42'));
    for (const task of ['left', 'right']) readTask(dir, 'begin', task);
    const assessments = contenders('triageInbox');
    const briefs = contenders('refine');
    const starts = await raceAdmissions(dir, assessments);
    for (const start of starts)
      if (start.state === 'admitted') publish(start.admission.id, 'comment');
    assert.equal(readback().length, 1);
    assert.deepEqual(starts.map((row) => row.state).sort(), [
      'admitted',
      'outstanding'
    ]);

    const resume = () =>
      ['left', 'right'].map((task) => readTask(dir, 'continue', task));
    const [survivor] = resume().flatMap((task) => task.outstanding);
    const writer = survivor.id;
    const assessment = assessments.find((args) => args[2] === writer)!;
    const owner = assessment[1]!;
    const legacy = [
      'admit',
      owner,
      'old',
      'triageInbox',
      'local:42',
      'rev',
      'old'
    ];
    assert.equal(readTask(dir, ...legacy).state, 'outstanding');
    const blocked = await raceAdmissions(dir, [
      queued('left', 'new-assessment', 'triageInbox', '42'),
      ...briefs
    ]);
    for (const row of blocked) {
      assert.equal(row.state, 'outstanding');
      assert.equal(row.admission.id, writer);
    }

    const check = (patch: object = {}) => {
      const effects = readback();
      const matches = (kind: string) =>
        effects.filter(
          (row) =>
            row.owner === writer &&
            row.kind === kind &&
            row.item === survivor.item &&
            row.revision === survivor.revision
        ).length === 1;
      return execFileSync('jq', ['-r', filter], {
        encoding: 'utf8',
        input: JSON.stringify({
          eligible: true,
          current,
          assessed: current,
          verified: matches('comment') && matches('handoff'),
          routed: matches('handoff'),
          pending: effects.some((row) => row.kind === 'proposal'),
          ...patch
        })
      }).trim();
    };
    assert.equal(check({ routed: true }), 'hold');
    assert.deepEqual(readback(), [
      { owner: writer, kind: 'comment', item: 'local:42', revision: 'rev' }
    ]);
    const recover = () => {
      const task = readTask(dir, 'continue', owner);
      if (!task.outstanding.some((row: { id: string }) => row.id === writer))
        return;
      if (!readback().some((row) => row.kind === 'handoff'))
        publish(writer, 'handoff');
      assert.equal(check(), 'refine');
    };
    recover();
    // Restart after the handoff landed but before settling its writer.
    recover();
    assert.equal(check({ eligible: false }), 'hold');
    assert.equal(
      check({ current: { ...current, decision: 'withdrawn' } }),
      'reassess'
    );
    assert.equal(
      check({ current: { ...current, discussion: 'reply edited' } }),
      'reassess'
    );
    assert.equal(check({ current: null, assessed: null }), 'hold');
    assert.equal(check({ routed: false }), 'hold');
    assert.equal(check(), 'refine');
    const finish = ['finish', owner, writer, 'complete', proof(writer)];
    readTask(dir, ...finish);
    const refine = async (requests: string[][]) => {
      if (check() !== 'refine') return;
      const results = await raceAdmissions(dir, requests);
      for (const row of results) {
        if (row.state !== 'admitted') continue;
        const id = row.admission.id;
        publish(id, 'proposal');
        publish(id, 'edit');
        assert.equal(readTask(dir, ...legacy).state, 'outstanding');
        readTask(dir, 'finish', row.task, id, 'awaitingAnswers', proof(id));
      }
    };
    await refine(briefs);
    for (const wake of ['restart', 'late']) {
      recover();
      readTask(dir, ...finish);
      assert.equal(readTask(dir, ...assessment).state, 'finished');
      await refine([queued('left', wake, 'refine', '42')]);
      assert.equal(check(), 'hold');
    }
    const settled = resume();
    assert.deepEqual(
      settled.flatMap((task) => task.outstanding),
      []
    );
    for (const stage of ['triageInbox', 'refine'])
      assert.equal(
        settled.reduce((n, task) => n + task.stages[stage].used, 0),
        1
      );
    assert.deepEqual(
      readback().map((row) => row.kind),
      ['comment', 'handoff', 'proposal', 'edit']
    );
  });
});

test('measured slots refill across both intake stages and a pair settles as one charge', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    const launch = (id: string, stage: string, workers = [id]) =>
      readTask(dir, ...queued('t', id, stage, id, reservation(workers, 3)));
    for (const [id, stage] of [
      ['impl', 'implement'],
      ['slow', 'refine'],
      ['fast', 'refine']
    ] as const)
      assert.equal(launch(id, stage).state, 'admitted');
    assert.equal(launch('a', 'triageInbox').state, 'capacity');
    readTask(dir, 'finish', 't', 'fast', 'recommendReady', proof('fast'));
    assert.equal(launch('a', 'triageInbox').state, 'admitted');
    readTask(dir, 'finish', 't', 'a', 'complete', proof('a'));
    const pair = () => launch('pair', 'refine', ['left', 'right']);
    assert.equal(pair().state, 'capacity');
    readTask(dir, 'finish', 't', 'slow', 'awaitingAnswers', proof('slow'));
    assert.equal(pair().used, 5);
    assert.notEqual(
      task(dir, 'finish', 't', 'pair', 'awaitingWrite', proof('left')).status,
      0
    );
    assert.equal(launch('b', 'triageInbox').state, 'capacity');
    const both = JSON.stringify(
      ['left', 'right'].map((id) => JSON.parse(proof(id))[0])
    );
    assert.equal(
      readTask(dir, 'finish', 't', 'pair', 'awaitingWrite', both).used,
      5
    );
    assert.equal(launch('b', 'triageInbox').state, 'admitted');
  });
});

test('intake probes share one throttle and require an evidenced successful finish', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    for (const [stage, outcome] of [
      ['triageInbox', 'complete'],
      ['refine', 'awaitingWrite']
    ] as const) {
      readTask(dir, 'throttle', 't', '1');
      const start = readTask(dir, ...queued('t', stage, stage));
      assert.equal(start.throttle.probe, stage);
      assert.equal(
        readTask(dir, ...queued('t', 'peer', 'implement')).state,
        'capacity'
      );
      const done = readTask(dir, 'finish', 't', stage, outcome, proof(stage));
      assert.equal(done.throttle, null);
    }
  });
});

test('a configured lower cap also limits overlap between independent pools', async () => {
  await inClone((dir) => {
    writeFileSync(join(dir, '.tituskirch-skills.json'), '{"work":{"cap":1}}');
    commitConfig(dir);
    readTask(dir, 'begin', 't');
    const start = (id: string, stage: string) => {
      const { telemetry } = reservation([id]);
      return queued('t', id, stage, id, {
        pools: { provider: id },
        telemetry: {
          ...telemetry,
          provider: { [id]: { ...telemetry.provider, available: 'unreported' } }
        }
      });
    };
    assert.equal(readTask(dir, ...start('a', 'implement')).state, 'admitted');
    const other = start('b', 'review');
    assert.equal(readTask(dir, ...other).state, 'capacity');
    assert.equal(readTask(dir, 'continue', 't').used, 1);
    readTask(dir, 'finish', 't', 'a', 'complete', proof('a'));
    assert.equal(readTask(dir, ...other).state, 'admitted');
  });
});

function previewNext(dir: string, request: string[], attempt: object) {
  const snapshot = JSON.parse(request[8]!);
  return JSON.parse(
    execFileSync('sh', [script, 'admit'], {
      cwd: dir,
      encoding: 'utf8',
      input: JSON.stringify({
        ...snapshot,
        cap: 3,
        scope: null,
        now: Math.floor(Date.now() / 1000),
        candidates: [
          { ref: request[4], needs: snapshot.needs, pools: snapshot.pools }
        ],
        attempts: [attempt]
      })
    })
  );
}

test('a cold probe uses its own provider pool and still needs global headroom', async () => {
  for (const [first, next, slotLimit, cpu, fits] of [
    ['west', 'west', 4, 8, false],
    [undefined, 'east', 4, 8, false],
    ['west', undefined, 4, 8, false],
    ['west', 'east', 1, 8, false],
    ['west', 'east', 4, 1, false],
    ['west', 'east', 4, 8, true]
  ] as const) {
    await inClone((dir) => {
      readTask(dir, 'begin', 't');
      const request = (id: string, pool?: string) => {
        const { telemetry } = reservation([id], 8);
        const reading = {
          ...telemetry.provider,
          available: 'unreported',
          verified: pool && ['adapter', pool, 'scope', 'slots']
        };
        return queued('t', id, 'review', id, {
          pools: { provider: pool },
          slotLimit,
          telemetry: {
            ...telemetry,
            cpu: { ...telemetry.cpu, available: cpu },
            provider: pool ? { [pool]: reading } : reading
          }
        });
      };
      const a = readTask(dir, ...request('a', first));
      assert.equal(a.state, 'admitted');
      const b = request('b', next);
      const preview = previewNext(dir, b, {
        ...a.admission,
        ref: 'a',
        state: 'live'
      });
      const result = readTask(dir, ...b);
      assert.deepEqual(
        [preview.start, result.state, result.used],
        fits ? ['local:b', 'admitted', 2] : [null, 'capacity', 1],
        result.reason
      );
      if (!fits) assert.equal(preview.waiting[0].reason, result.reason);
    });
  }
});

for (const stage of ['review', 'refine', 'triageInbox'])
  test(`${stage} preview and reservation honor the same pressure, authorization and explicit limits`, async () => {
    await inClone((dir) => {
      if (stage === 'triageInbox') {
        writeFileSync(
          join(dir, '.tituskirch-skills.json'),
          '{"triageInbox":{"cap":1}}'
        );
        commitConfig(dir);
      }
      readTask(dir, 'begin', 't');
      const active = readTask(dir, ...queued('t', 'a', 'implement')).admission;
      const { telemetry, needs } = reservation(['b']);
      const provider = healthy(telemetry.provider);
      const memory = { ...telemetry.memory, available: 1 };
      const attempt = {
        ...active,
        ref: active.item,
        state: 'starting',
        priorDrain: true
      };
      for (const [options, fits] of [
        [{ telemetry: { ...telemetry, provider, memory } }, false],
        [{ telemetry: { ...telemetry, provider: undefined } }, false],
        [
          {
            telemetry: { ...telemetry, provider: { ...provider, expiresAt: 0 } }
          },
          false
        ],
        [
          {
            telemetry: { ...telemetry, provider: { ...provider, available: 0 } }
          },
          false
        ],
        [
          {
            telemetry: { ...telemetry, provider: { ...provider, failed: true } }
          },
          false
        ],
        [{ needs: { ...needs, disk: undefined } }, false],
        [{ needs: { ...needs, provider: undefined } }, false],
        [{ slotLimit: 1 }, false],
        [{ reconciled: false }, false],
        [{ queue: undefined }, false],
        [{}, true]
      ] as const) {
        const request = queued('t', 'b', stage, 'b', options);
        const snapshot = JSON.parse(request[8]!);
        const preview = JSON.parse(
          execFileSync('sh', [script, 'admit'], {
            cwd: dir,
            encoding: 'utf8',
            input: JSON.stringify({
              ...snapshot,
              cap: 3,
              scope: null,
              now: Math.floor(Date.now() / 1000),
              candidates: [{ ref: 'local:b', needs: snapshot.needs }],
              attempts: [attempt]
            })
          })
        );
        assert.equal(preview.start, fits ? 'local:b' : null);
        const result = readTask(dir, ...request);
        assert.equal(result.state, fits ? 'admitted' : 'capacity');
        assert.equal(result.used, fits ? 2 : 1);
        if (!fits) assert.equal(result.reason, preview.waiting[0].reason);
      }
      readTask(dir, 'finish', 't', 'b', 'complete', proof('b'));
      readTask(dir, 'finish', 't', 'a', 'awaitingReview', proof('a'));
      if (stage === 'triageInbox') {
        const second = readTask(dir, ...queued('t', 'second', stage));
        assert.equal(second.state, 'exhausted');
        assert.equal(second.limit, 'triageInbox.cap');
        assert.equal(second.used, 2);
      }
      const denied = queued('t', 'c', 'implement', 'c', {
        slotLimit: 0,
        telemetry: {}
      });
      assert.equal(readTask(dir, ...denied).state, 'capacity');
    });
  });

test('a provider refusal survives restart and only the current successful probe restores overlap', async () => {
  const helper = join(ROOT, 'skills/work/implement-issue-queue');
  await inClone((dir) => {
    const installed = (...args: string[]) =>
      JSON.parse(
        execFileSync(
          'sh',
          [join(helper, 'templates/work-loop.sh'), 'task', ...args],
          {
            cwd: dir,
            env: { ...process.env, ...checkoutRuntime(helper) },
            encoding: 'utf8'
          }
        )
      );
    for (const name of ['old', 'new']) readTask(dir, 'begin', name);
    const start = (id: string) => installed(...queued('new', id, 'implement'));
    const other = (id: string) => readTask(dir, ...queued('old', id, 'review'));
    const finish = (id: string) =>
      readTask(dir, 'finish', 'new', id, 'complete', proof(id));
    const retry = Math.floor(Date.now() / 1000) - 1;
    readTask(dir, 'throttle', 'old', String(retry));
    assert.equal(installed('continue', 'new').throttle.retryAt, retry);
    const stale = reservation(['stale']);
    const refused = installed(
      ...queued('new', 'stale', 'implement', 'stale', {
        telemetry: {
          ...stale.telemetry,
          memory: { ...stale.telemetry.memory, observedAt: retry - 1 }
        }
      })
    );
    assert.equal(refused.state, 'capacity');
    assert.equal(start('first').state, 'admitted');
    assert.equal(other('waiting').state, 'capacity');
    readTask(dir, 'throttle', 'old');
    finish('first');
    assert.equal(installed('continue', 'new').throttle.manual, true);
    assert.equal(start('second').state, 'capacity');
    installed('throttle', 'new', 'clear');
    assert.equal(start('second').state, 'admitted');
    assert.equal(other('waiting').state, 'capacity');
    finish('second');
    assert.equal(other('waiting').state, 'admitted');
    assert.equal(start('third').state, 'admitted');
    assert.equal(installed('continue', 'new').used, 3);
    const future = Math.floor(Date.now() / 1000) + 30;
    installed('throttle', 'new', String(future));
    readTask(dir, 'finish', 'old', 'waiting', 'accepted', proof('waiting'));
    finish('third');
    assert.equal(other('paused').wakeAt, future);
    assert.equal(installed('continue', 'new').throttle.retryAt, future);
    assert.notEqual(task(dir, 'throttle', 'new', 'clear').status, 0);
    assert.equal(other('paused').wakeAt, future);
  });
});

test('a failed probe releases its slot but cannot clear the provider hold', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    readTask(dir, 'throttle', 't', '1');
    const launch = queued('t', 'one', 'review');
    assert.equal(readTask(dir, ...launch).state, 'admitted');
    const result = readTask(dir, 'finish', 't', 'one', 'error', proof('one'));
    assert.equal(result.used, 1);
    assert.deepEqual(result.outstanding, []);
    assert.equal(result.throttle.manual, true);
    const next = (options = {}) =>
      readTask(dir, ...queued('t', 'two', 'implement', 'two', options)).state;
    assert.equal(next(), 'capacity');
    const { telemetry } = reservation(['two']);
    const memory = { ...telemetry.memory };
    memory.observedAt -= 1;
    readTask(dir, 'throttle', 't', 'clear');
    assert.equal(next({ telemetry: { ...telemetry, memory } }), 'capacity');
    assert.equal(next(), 'admitted');
  });
});

test('parallel worktrees cannot both spend the final task admission', async () => {
  await inClone(async (dir) => {
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Tester',
        '-c',
        'user.email=test@example.test',
        'commit',
        '--allow-empty',
        '-qm',
        'initial'
      ],
      { cwd: dir }
    );
    const linked = join(dir, 'linked');
    execFileSync('git', ['worktree', 'add', '--detach', linked], {
      cwd: dir,
      stdio: 'ignore'
    });
    readTask(dir, 'begin', 't', '1');
    const run = promisify(execFile);
    const results = await Promise.all(
      [dir, linked].map(async (cwd, index) => {
        const result = await run(
          'sh',
          [
            script,
            'task',
            'admit',
            't',
            `p${index}`,
            index === 0 ? 'implement' : 'review',
            `local:${index}`,
            'rev',
            `d${index}`,
            '[]',
            JSON.stringify(reservation([`p${index}`]))
          ],
          { cwd }
        );
        return JSON.parse(result.stdout).state;
      })
    );
    assert.deepEqual(results.sort(), ['admitted', 'exhausted']);
    const saved = readTask(linked, 'continue', 't');
    assert.equal(saved.used, 1);
    const [owner] = saved.outstanding;
    assert.equal(
      readTask(dir, 'finish', 't', owner.id, 'complete', proof(owner.id)).used,
      1
    );
    assert.deepEqual(readTask(linked, 'continue', 't').outstanding, []);
    const next = readTask(
      dir,
      'admit',
      't',
      'extra',
      'refine',
      'local:3',
      'rev',
      'd3'
    );
    assert.equal(next.limit, 'request');
  });
});

for (const bounded of [false, true]) {
  test(`parallel stages share the final task admission (bounded: ${bounded})`, async () => {
    await inClone(async (dir) => {
      writeFileSync(
        join(dir, '.tituskirch-skills.json'),
        '{"taskAllowance":1}'
      );
      commitConfig(dir);
      const linked = join(dir, 'linked');
      execFileSync('git', ['worktree', 'add', '--detach', linked], {
        cwd: dir,
        stdio: 'ignore'
      });

      readTask(dir, 'begin', 't');
      const stages = ['implement', 'review'];
      if (bounded) {
        for (const [i, stage] of stages.entries()) {
          readTask(dir, 'drain', 't', stage, `d${i}`, `["local:${i}"]`);
        }
      }

      const run = promisify(execFile);
      const results = await Promise.all(
        stages.map(async (stage, i) => {
          const result = await run(
            'sh',
            [
              script,
              'task',
              'admit',
              't',
              `p${i}`,
              stage,
              `local:${i}`,
              'rev',
              `d${i}`,
              '[]',
              JSON.stringify(reservation([`p${i}`]))
            ],
            { cwd: i === 0 ? dir : linked }
          );
          return JSON.parse(result.stdout).state;
        })
      );
      assert.deepEqual(results.sort(), ['admitted', 'exhausted']);

      const saved = readTask(linked, 'continue', 't');
      assert.equal(saved.used, 1);
      const [owner] = saved.outstanding;
      const outcome = ['complete', proof(owner.id)];
      assert.equal(readTask(dir, 'finish', 't', owner.id, ...outcome).used, 1);
      assert.deepEqual(readTask(linked, 'continue', 't').outstanding, []);
      const next = readTask(
        dir,
        'admit',
        't',
        'extra',
        'refine',
        'local:3',
        'rev',
        'd3'
      );
      assert.equal(next.limit, 'taskAllowance');
    });
  });
}

test('uncertain and queued submissions reserve a merge slot without blocking assessments', async () => {
  await inClone((dir) => {
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      JSON.stringify({ work: false, mergeDeps: { cap: 1 } })
    );
    const governing = commitConfig(dir);
    readTask(dir, 'begin', 't');
    assert.equal(
      readTask(dir, 'admit', 't', 'i1', 'implement', 'local:1', 'rev', 'd1')
        .state,
      'disabled'
    );
    readTask(
      dir,
      'admit',
      't',
      'a',
      'mergeDeps',
      'github:org/repo#1',
      'head1',
      'd1'
    );
    assert.equal(
      readTask(dir, 'reserve-merge', 't', 'a', 'm1', governing).state,
      'reserved'
    );
    assert.equal(
      readTask(dir, 'reserve-merge', 't', 'a', 'm1', governing).state,
      'pending'
    );
    const resumed = readTask(dir, 'continue', 't');
    assert.equal(resumed.merges.used, 0);
    assert.equal(resumed.merges.remaining, 0);
    assert.equal(resumed.merges.uncertain.length, 1);
    readTask(dir, 'resolve-merge', 't', 'm1', 'refused');
    assert.equal(
      readTask(dir, 'reserve-merge', 't', 'a', 'm2', governing).state,
      'reserved'
    );
    readTask(dir, 'resolve-merge', 't', 'm2', 'queued');
    readTask(dir, 'finish', 't', 'a');
    assert.equal(
      readTask(
        dir,
        'admit',
        't',
        'b',
        'mergeDeps',
        'github:org/repo#2',
        'head2',
        'd2'
      ).state,
      'admitted'
    );
    assert.equal(
      readTask(dir, 'reserve-merge', 't', 'b', 'm3', governing).limit,
      'mergeDeps.cap'
    );
    const landed = readTask(dir, 'resolve-merge', 't', 'm2', 'merged');
    assert.equal(landed.used, 2);
    assert.equal(landed.merges.used, 1);
    assert.equal(landed.merges.queued.length, 0);
    assert.notEqual(task(dir, 'resolve-merge', 't', 'm2', 'refused').status, 0);
  });
});

test('a refinement drain keeps charging the same task past ten', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    for (let n = 1; n <= 10; n++) {
      const result = readTask(
        dir,
        'admit',
        't',
        `p${n}`,
        'refine',
        `local:${n}`,
        'rev',
        'd1'
      );
      assert.equal(result.state, 'admitted');
    }
    const next = ['t', 'p11', 'refine', 'local:11', 'rev'];
    const continued = readTask(dir, 'admit', ...next, 'd1');
    assert.equal(continued.state, 'admitted');
    assert.equal(continued.used, 11);
    assert.equal(continued.remaining, null);
    assert.notEqual(task(dir, 'begin', 't').status, 0);
    assert.equal(readTask(dir, 'continue', 't').used, 11);
  });
});

test('tracker-held candidates leave the next admission available', async () => {
  await inClone((dir) => {
    execFileSync(
      'git',
      ['remote', 'add', 'origin', 'https://github.com/org/repo.git'],
      { cwd: dir }
    );
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      JSON.stringify({
        taskAllowance: 1,
        work: { labels: { changesRequested: false } }
      })
    );
    commitConfig(dir);
    const nodes = [
      {
        number: 1,
        labels: { nodes: [{ name: 'ai: approved' }, { name: 'ai: hold' }] }
      },
      { number: 2, labels: { nodes: [{ name: 'ai: approved' }] } }
    ];
    const page = JSON.stringify({
      data: {
        repository: {
          hasIssuesEnabled: true,
          issues: { nodes, pageInfo: { hasNextPage: false } }
        }
      }
    });
    writeFileSync(
      join(dir, 'gh'),
      `#!/bin/sh
${forgeIdentity('github', ['github.com/org/repo'])}
case "$*" in *labels?per_page=100*) echo '{"name":"ai: hold"}'; exit ;; esac
[ "$#" -gt 1 ] && [ "$1" = api ] && [ "$2" = graphql ] || exit 99
cat <<'PAGE'
${page}
PAGE
`,
      { mode: 0o700 }
    );
    readTask(dir, 'begin', 't');
    const result = spawnSync('sh', [script, 'select'], {
      cwd: dir,
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` },
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    const selection = JSON.parse(result.stdout);
    assert.deepEqual(
      selection.held.map((row: { number: number }) => row.number),
      [1]
    );
    assert.deepEqual(
      selection.queue.map((row: { number: number }) => row.number),
      [2]
    );
    assert.equal(readTask(dir, 'continue', 't').used, 0);
    const ready = readTask(
      dir,
      'admit',
      't',
      'p2',
      'implement',
      'github:org/repo#2',
      'rev',
      'd1'
    );
    assert.equal(ready.state, 'admitted');
    assert.equal(ready.remaining, 0);
  });
});

test('two tasks race a check and a worker group for the same measured budget', async () => {
  await inClone(async (dir) => {
    for (const taskName of ['one', 'two']) readTask(dir, 'begin', taskName);
    const check = {
      ...reservation(['check'], 2),
      workers: undefined,
      checks: ['check'],
      item: 'verify'
    };
    const run = promisify(execFile);
    const results = await Promise.all(
      [
        [
          'admit',
          'one',
          'group',
          'refine',
          'local:1',
          'rev',
          'drain',
          '[]',
          JSON.stringify(reservation(['a', 'b'], 2))
        ],
        ['reserve', 'two', 'gate', JSON.stringify(check)]
      ].map(async (args) =>
        JSON.parse(
          (await run('sh', [script, 'task', ...args], { cwd: dir })).stdout
        )
      )
    );
    assert.equal(results.filter((r) => r.state === 'capacity').length, 1);
    const won = results.find((r) => r.state !== 'capacity');
    assert.ok(['admitted', 'reserved'].includes(won.state));
    assert.equal(won.used, won.state === 'admitted' ? 1 : 0);
    assert.equal(readTask(dir, 'continue', won.task).outstanding.length, 1);
    assert.equal(
      readTask(
        dir,
        'reserve',
        'two',
        'second',
        JSON.stringify({
          ...check,
          item: 'next',
          checks: ['another'],
          telemetry: {}
        })
      ).state,
      'capacity'
    );
  });
});

test('missing metrics require reconciled idle, whole pairs and a live deadline', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    const req = {
      item: 'first',
      workers: ['a'],
      deadline: 4102444800,
      reconciled: true
    };
    const reserve = (data: object) =>
      readTask(
        dir,
        'reserve',
        't',
        'first',
        JSON.stringify({ ...req, ...data })
      );
    for (const data of [
      { reconciled: false },
      { deadline: 1 },
      { workers: ['a', 'b'] }
    ]) {
      assert.equal(reserve(data).state, 'capacity');
    }
    assert.notEqual(
      task(dir, 'admit', 't', 'bad', 'implement', 'local:1', 'rev', 'd').status,
      0
    );
    assert.equal(reserve({}).state, 'reserved');
    assert.equal(
      readTask(
        dir,
        'reserve',
        't',
        'next',
        JSON.stringify({ ...req, item: 'next', workers: ['other'] })
      ).state,
      'capacity'
    );
    assert.equal(readTask(dir, 'continue', 't').outstanding.length, 1);
  });
});

test('only changed, authorized retries of a check can reserve after a failed exit', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    const reserve = (id: string, retry?: object) =>
      readTask(
        dir,
        'reserve',
        't',
        id,
        JSON.stringify({
          item: 'gate',
          checks: [id],
          reconciled: true,
          deadline: 4102444800,
          retry
        })
      );
    assert.equal(reserve('a').state, 'reserved');
    assert.notEqual(task(dir, 'finish', 't', 'a', 'complete', '[]').status, 0);
    readTask(dir, 'finish', 't', 'a', 'error', proof('a'));
    const retry = { id: 'a', authorized: true, evidence: 'new head' };
    for (const stale of [
      undefined,
      { ...retry, authorized: false },
      { ...retry, id: 'b' },
      { ...retry, evidence: 'witnessed exit' }
    ]) {
      assert.equal(reserve('b', stale).state, 'retryDenied');
    }
    assert.equal(reserve('b', retry).state, 'reserved');
    readTask(dir, 'finish', 't', 'b', 'error', proof('b'));
    assert.equal(reserve('c', { ...retry, id: 'b' }).state, 'retryDenied');
  });
});

test('legacy admissions keep their charge and hold capacity until reconciled', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't', '2');
    // Simulate an interrupted pre-cutover drain with no resource measurements.
    execFileSync(
      'python3',
      [
        '-c',
        `import sqlite3,json
with sqlite3.connect(".git/tituskirch-skills/work/task-allowance.sqlite3") as db:
    record=json.loads(db.execute("SELECT record FROM tasks").fetchone()[0])
    record["drains"]={"implement":{"old":{"scope":["local:1","local:2"],"concurrency":1}}}
    record["admissions"]={"prior":{"stage":"implement","drain":"old","item":"local:1","revision":"r","id":"prior","finished":False,"mutex":[]}}
    db.execute("UPDATE tasks SET record=?",(json.dumps(record),))`
      ],
      { cwd: dir }
    );
    const old = readTask(dir, 'drain', 't', 'implement', 'old');
    assert.equal(old.remaining, 1);
    assert.deepEqual(old.drain.remainingItems, ['local:2']);
    const next = (drain: string) => [
      'admit',
      't',
      'next',
      'implement',
      'local:2',
      'r',
      drain,
      '[]',
      JSON.stringify(reservation(['worker']))
    ];
    assert.notEqual(task(dir, ...next('old')).status, 0);
    assert.equal(readTask(dir, ...next('new')).state, 'capacity');
    readTask(dir, 'finish', 't', 'prior', 'complete');
    assert.equal(readTask(dir, ...next('new')).remaining, 0);
    assert.equal(readTask(dir, 'continue', 't').used, 2);
  });
});

test('unreconciled review bounds block only affected starts before charging', async () => {
  await inClone((dir) => {
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      '{"work":{"review":{"maxRounds":2}}}'
    );
    commitConfig(dir);
    readTask(dir, 'begin', 't', '1');
    const blocked = task(
      dir,
      'admit',
      't',
      'review',
      'review',
      'local:1',
      'head',
      'd',
      '[]',
      JSON.stringify(reservation(['reviewer']))
    );
    assert.equal(blocked.status, 14, blocked.stderr);
    assert.equal(readTask(dir, 'continue', 't').used, 0);
    assert.equal(
      readTask(dir, 'admit', 't', 'other', 'implement', 'local:2', 'head', 'd')
        .state,
      'admitted'
    );
  });
});

test('a retired launcher holds direct and auxiliary workers but allows an independent check', async () => {
  await inClone((dir) => {
    writeFileSync(join(dir, '.tituskirch-skills.json'), '{"agents":{}}');
    commitConfig(dir);
    readTask(dir, 'begin', 't');
    const worker = JSON.stringify({ ...reservation(['worker']), item: 'aux' });
    for (const args of [
      ['admit', 't', 'impl', 'implement', 'local:1', 'head', 'd', '[]', worker],
      ['reserve', 't', 'aux', worker]
    ]) {
      const blocked = task(dir, ...args);
      assert.equal(blocked.status, 14, blocked.stderr);
      assert.match(blocked.stderr, /agents/);
    }
    const check = readTask(
      dir,
      'reserve',
      't',
      'verify',
      JSON.stringify({
        item: 'gate',
        checks: ['gate'],
        reconciled: true,
        deadline: Math.floor(Date.now() / 1000) + 60
      })
    );
    assert.equal(check.state, 'reserved');
    assert.equal(check.used, 0);
    assert.deepEqual(
      check.outstanding.map((r: { id: string }) => r.id),
      ['verify']
    );
  });
});

function twoClones(seed: string) {
  writeFileSync(join(seed, '.tituskirch-skills.json'), '{}');
  commitConfig(seed);
  const clone = (name: string) => {
    const dir = mkdtempSync(join(scratch, name));
    execFileSync('git', ['clone', '-q', '--no-local', seed, dir]);
    return dir;
  };
  return [clone('first-'), clone('second-')] as const;
}

for (const resource of ['memory', 'cpu', 'disk'] as const) {
  test(`separate clones cannot spend the same ${resource}, even with identical attempt IDs`, async () => {
    await inClone(async (dir) => {
      const clones = twoClones(dir);
      for (const cwd of clones) readTask(cwd, 'begin', 't', '1');
      const req = reservation(['pair-a', 'pair-b']);
      req.telemetry[resource] = { ...req.telemetry[resource], available: 2 };
      const args = [
        'admit',
        't',
        'same',
        'refine',
        'local:1',
        'rev',
        'd',
        '[]',
        JSON.stringify(req)
      ];
      const states = await Promise.all(
        clones.map(async (cwd) => {
          const result = await promisify(execFile)(
            'sh',
            [script, 'task', ...args],
            { cwd }
          );
          return JSON.parse(result.stdout).state;
        })
      );
      assert.deepEqual(states.toSorted(), ['admitted', 'capacity']);
      const winner = clones[states.indexOf('admitted')]!;
      const loser = clones[states.indexOf('capacity')]!;
      assert.equal(readTask(loser, 'continue', 't').used, 0);
      assert.equal(readTask(winner, ...args).state, 'outstanding');
      assert.equal(readTask(loser, ...args).state, 'capacity');
      const finish = [
        'finish',
        't',
        'same',
        'complete',
        JSON.stringify(req.workers.map((id) => JSON.parse(proof(id))[0]))
      ];
      readTask(winner, ...finish);
      assert.equal(readTask(loser, ...args).state, 'admitted');
      readTask(winner, ...finish);
      assert.equal(readTask(loser, 'continue', 't').outstanding.length, 1);
    });
  });
}

test('standalone workers and managed checks share only local capacity across repositories', async () => {
  await inClone(async (dir) => {
    const other = mkdtempSync(join(scratch, 'private-project-'));
    execFileSync('git', ['init', '-q', other]);
    const queue = join(scratch, 'solo');
    copyStandalone('work/implement-issue-queue', queue);
    const managed = join(ROOT, 'skills/work/supervise-repo');
    const run = promisify(execFile);
    for (const cwd of [dir, other]) readTask(cwd, 'begin', 't', '1');
    const req = reservation(['same-member']);
    const signal = { ...req.telemetry.disk, available: 1 };
    const shared = {
      ...req,
      telemetry: {
        ...req.telemetry,
        disk: { cache: signal, other: signal },
        provider: signal
      },
      pools: { disk: 'cache' }
    };
    const check = (disk: string) => [
      'reserve',
      't',
      'gate',
      JSON.stringify({
        ...shared,
        workers: undefined,
        checks: req.workers,
        item: 'secret-check',
        pools: { disk }
      })
    ];
    const start = queued('t', 'worker', 'implement', 'private-ticket', shared);
    const race = await Promise.all(
      [
        [queue, dir, ...start],
        [managed, other, ...check('cache')]
      ].map(async ([helper, cwd, ...args]) => {
        const { stdout } = await run(
          'sh',
          [join(helper!, 'templates/work-loop.sh'), 'task', ...args],
          {
            cwd,
            env:
              helper === managed
                ? { ...process.env, ...checkoutRuntime(managed) }
                : process.env
          }
        );
        return JSON.parse(stdout);
      })
    );
    const won = race[0].state === 'admitted';
    assert.equal(race[1].state, won ? 'capacity' : 'reserved');
    const loser = race[won ? 1 : 0];
    assert.equal(loser.state, 'capacity');
    assert.equal(loser.used, 0);
    assert.deepEqual(loser.outstanding, []);
    assert.match(loser.reason, /disk/);
    assert.deepEqual(loser.headroom, { disk: 0 });
    assert.doesNotMatch(
      JSON.stringify(loser),
      /private-project|private-ticket|secret-check|same-member|cache/
    );
    if (won) assert.equal(readTask(other, ...check('other')).state, 'reserved');
    else
      assert.equal(
        readTask(
          dir,
          ...queued('t', 'worker', 'implement', 'private-ticket', {
            ...shared,
            pools: { disk: 'other' }
          })
        ).state,
        'admitted'
      );
    const file = join(
      process.env.XDG_STATE_HOME!,
      'tituskirch-capacity',
      'holds'
    );
    assert.doesNotMatch(
      readFileSync(file, 'utf8'),
      /private-project|private-ticket|secret-check|same-member|cache/
    );
    for (const cwd of [dir, other]) {
      assert.equal(
        execFileSync(
          'sh',
          [
            join(ROOT, 'scripts/worklock.sh'),
            'acquire',
            'implement:1',
            'runner'
          ],
          { cwd, encoding: 'utf8' }
        ).trim(),
        'acquired'
      );
    }
  });
});

test('a lost grant reply retains survivor demand and rejects conflicting reuse', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    const args = queued('t', 'id', 'review');
    assert.equal(task(dir, ...args).status, 0);
    assert.equal(readTask(dir, ...args).state, 'outstanding');
    for (const change of [
      { workers: ['other'] },
      { needs: {} },
      { pools: { disk: 'other' } }
    ]) {
      assert.notEqual(
        task(dir, ...queued('t', 'id', 'review', 'id', change)).status,
        0
      );
    }
    assert.equal(readTask(dir, 'continue', 't').used, 1);
  });
});

test('interrupted writes retain capacity until reconciliation, even after a remount', async () => {
  await inClone((dir) => {
    const other = mkdtempSync(join(scratch, 'peer-'));
    execFileSync('git', ['init', '-q', other]);
    for (const cwd of [dir, other]) {
      readTask(cwd, 'begin', 't');
      readTask(cwd, 'continue', 't');
    }
    const req = reservation(['id'], 1);
    const args = [
      'admit',
      't',
      'id',
      'implement',
      'local:x',
      'rev',
      'drain',
      '[]',
      JSON.stringify(req)
    ];
    const settle = ['finish', 't', 'id', 'complete', proof('id')];
    // Exit at the filesystem boundary, leaving SQLite to recover its own journal.
    const bin = mkdtempSync(join(scratch, 'exit-'));
    const python = execFileSync(
      'python3',
      ['-c', 'import sys;print(sys.executable)'],
      { encoding: 'utf8' }
    ).trim();
    writeFileSync(
      join(bin, 'python3'),
      `#!${python}
import os,sys
replace=os.replace
def interrupt(*args):
    if os.getenv("AFTER")=="yes": replace(*args)
    os._exit(79)
if os.getenv("AFTER"): os.replace=interrupt
if os.getenv("REMOUNT"):
    original=os.stat
    def remounted(path,*args,**kwargs):
        st=original(path,*args,**kwargs)
        if str(path).endswith("/tituskirch-skills/work"):
            return os.stat_result((*st[:2],st.st_dev+1,*st[3:]))
        return st
    os.stat=remounted
if sys.argv[1]=="-":
    sys.argv=sys.argv[1:]
    exec(sys.stdin.read())
else:
    os.execv(sys.executable,[sys.executable,*sys.argv[1:]])
`,
      { mode: 0o700 }
    );
    let remount = false;
    const replay = (args: string[], after?: string) =>
      spawnSync('sh', [script, 'task', ...args], {
        cwd: dir,
        env: {
          ...process.env,
          PATH: bin + ':' + process.env.PATH,
          AFTER: after,
          REMOUNT: remount ? '1' : ''
        },
        encoding: 'utf8'
      });
    const crash = (args: string[], after: string) => {
      const result = replay(args, after);
      assert.equal(result.status, 79, result.stderr);
      assert.equal(result.stdout, '');
    };
    crash(args, 'yes');
    assert.equal(readTask(other, ...args).state, 'capacity');
    assert.equal(readTask(dir, 'continue', 't').used, 0);
    assert.equal(readTask(dir, ...args).state, 'admitted');
    assert.equal(readTask(other, ...args).state, 'capacity');
    remount = true;
    const resumed = replay(['continue', 't']);
    assert.equal(resumed.status, 0, resumed.stderr);
    assert.deepEqual(JSON.parse(resumed.stdout).outstanding[0].workers, ['id']);
    crash(settle, 'no');
    assert.equal(readTask(other, ...args).state, 'capacity');
    const done = readTask(dir, 'continue', 't');
    assert.deepEqual(done.outstanding, []);
    assert.equal(done.used, 1);
    assert.equal(readTask(other, ...args).state, 'admitted');
    readTask(dir, ...settle);
    assert.equal(
      readTask(
        dir,
        ...queued('t', 'new', 'review', 'next', reservation(['new'], 1))
      ).state,
      'capacity'
    );
  });
});

test('damaged, incompatible or linked state cannot start an independent pool', async () => {
  await inClone((dir) => {
    const peer = mkdtempSync(join(scratch, 'peer-'));
    execFileSync('git', ['init', '-q', peer]);
    for (const cwd of [dir, peer]) readTask(cwd, 'begin', 't');
    const args = queued(
      't',
      'worker',
      'review',
      'private-item',
      reservation(['worker'], 1)
    );
    assert.equal(readTask(dir, ...args).state, 'admitted');
    const root = join(process.env.XDG_STATE_HOME!, 'tituskirch-capacity');
    const file = join(root, 'holds');
    const saved = file + '-backup';
    const refuse = () => {
      const result = task(peer, ...args);
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /capacity unknown/);
      assert.doesNotMatch(result.stderr, /private-item|state-|holds|peer-/);
    };
    chmodSync(root, 0o755);
    refuse();
    chmodSync(root, 0o700);
    renameSync(file, saved);
    refuse();
    for (const damage of [
      'private-item',
      JSON.stringify([[2, 'private-item', {}], 'new'])
    ]) {
      writeFileSync(file, damage, { mode: 0o600 });
      refuse();
      rmSync(file);
    }
    symlinkSync(saved, file);
    refuse();
    rmSync(file);
    linkSync(saved, file);
    refuse();
    rmSync(file);
    renameSync(saved, file);
    assert.equal(readTask(peer, 'continue', 't').used, 0);
    assert.equal(readTask(peer, ...args).state, 'capacity');
    readTask(dir, 'finish', 't', 'worker', 'accepted', proof('worker'));
    assert.equal(readTask(peer, ...args).state, 'admitted');
  });
});

test('a live ledger cannot switch to a fresh state root during rollback', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    const start = queued('t', 'first', 'implement');
    assert.equal(readTask(dir, ...start).state, 'admitted');
    const original = process.env.XDG_STATE_HOME!;
    try {
      process.env.XDG_STATE_HOME = mkdtempSync(join(scratch, 'rollback-'));
      const next = task(dir, ...queued('t', 'second', 'implement'));
      assert.notEqual(next.status, 0);
      assert.match(next.stderr, /capacity unknown/);
    } finally {
      process.env.XDG_STATE_HOME = original;
    }
    assert.equal(readTask(dir, 'continue', 't').used, 1);
    assert.equal(readTask(dir, ...start).state, 'outstanding');
    readTask(dir, 'finish', 't', 'first', 'complete', proof('first'));
    assert.equal(readTask(dir, ...start).state, 'finished');
  });
});

test('only the refused pool needs an idle probe while memory stays shared', async () => {
  await inClone((dir) => {
    for (const name of ['managed', 'standalone']) readTask(dir, 'begin', name);
    const start = (pool: string, id: string, memory = 2) => {
      const { telemetry } = reservation([id], 8);
      const name = pool === 'a' ? 'managed' : 'standalone';
      return readTask(
        dir,
        ...queued(name, id, 'review', id, {
          pools: { provider: pool },
          telemetry: {
            ...telemetry,
            memory: { ...telemetry.memory, available: memory },
            provider: { [pool]: telemetry.provider }
          }
        })
      );
    };
    readTask(dir, 'throttle', 'managed', '--pool', 'a');
    assert.equal(start('a', 'probe').state, 'capacity');
    assert.equal(start('b', 'peer').state, 'admitted');
    readTask(dir, 'throttle', 'managed', '--pool', 'a', 'clear');
    assert.equal(start('a', 'probe', 1).reason, 'insufficient memory');
    assert.equal(start('a', 'probe').state, 'admitted');
    assert.equal(start('b', 'extra').reason, 'insufficient memory');
    assert.equal(start('a', 'other').state, 'capacity');
    readTask(dir, 'throttle', 'managed', '--pool', 'a', '1');
    const late = readTask(
      dir,
      'finish',
      'managed',
      'probe',
      'complete',
      proof('probe')
    );
    assert.equal(late.throttles.a.probe, null);
    assert.equal(start('a', 'retry').state, 'admitted');
    const failed = readTask(
      dir,
      'finish',
      'managed',
      'retry',
      'error',
      proof('retry')
    );
    assert.equal(failed.throttles.a.manual, true);
    assert.equal(start('b', 'extra').used, 2);
  });
});

test('one competing start protects a waiting review across wakes without parking unrelated checks', async () => {
  await inClone((dir) => {
    for (const name of ['managed', 'standalone']) readTask(dir, 'begin', name);
    const review = ['managed', 'heavy', 'rev'];
    const start = (id: string, extra = {}) => {
      const heavy = id === 'heavy';
      const { telemetry, needs } = reservation([id]);
      return readTask(
        dir,
        ...queued(
          heavy ? 'managed' : 'standalone',
          id,
          heavy ? 'review' : 'implement',
          id,
          {
            ready: [review, ['standalone', 'next', 'rev']],
            needs: { ...needs, memory: heavy ? 2 : 1 },
            telemetry: {
              ...telemetry,
              memory: { ...telemetry.memory, available: 2 }
            },
            ...extra
          }
        )
      );
    };
    const finish = (id: string) =>
      readTask(dir, 'finish', 'standalone', id, 'complete', proof(id));
    assert.equal(start('running').state, 'admitted');
    assert.equal(start('heavy').state, 'capacity');
    assert.equal(start('small').state, 'admitted');
    finish('running');
    assert.equal(finish('running').used, 2);
    assert.equal(readTask(dir, 'continue', 'managed').used, 0);
    assert.equal(start('heavy').state, 'capacity');
    const blocked = start('next');
    assert.equal(blocked.state, 'capacity');
    assert.equal(blocked.used, 2);
    assert.match(blocked.reason, /heavy/);
    const check = {
      ...reservation(['lint']),
      item: 'lint',
      workers: undefined,
      checks: ['lint'],
      ready: [review, ['standalone', 'next', 'rev']],
      needs: { cpu: 1, memory: 0, disk: 1, provider: 0 }
    };
    check.telemetry.memory = { ...check.telemetry.memory, available: 2 };
    assert.equal(
      readTask(dir, 'reserve', 'managed', 'lint', JSON.stringify(check)).state,
      'reserved'
    );
    finish('small');
    assert.equal(start('next').state, 'capacity');
    assert.equal(start('heavy').state, 'admitted');
    assert.equal(start('heavy').state, 'outstanding');
  });
});

test('checks compete for memory even when a review also lacks a worker slot', async () => {
  await inClone((dir) => {
    for (const name of ['managed', 'standalone']) readTask(dir, 'begin', name);
    const { telemetry, needs } = reservation(['live']);
    telemetry.memory = { ...telemetry.memory, available: 2 };
    const ready = [['managed', 'review', 'rev']];
    const start = () =>
      readTask(
        dir,
        ...queued('managed', 'review', 'review', 'review', {
          telemetry,
          ready,
          slotLimit: 1,
          needs: { ...needs, memory: 2 }
        })
      );
    const check = (id: string, memory: number) =>
      readTask(
        dir,
        'reserve',
        'standalone',
        id,
        JSON.stringify({
          ...reservation([id]),
          workers: undefined,
          checks: [id],
          item: id,
          revision: 'rev',
          telemetry,
          ready,
          needs: { ...needs, memory, provider: 0 }
        })
      );
    assert.equal(
      readTask(
        dir,
        ...queued('standalone', 'live', 'implement', 'a', { telemetry })
      ).state,
      'admitted'
    );
    assert.equal(start().state, 'capacity');
    assert.equal(check('lint', 1).state, 'reserved');
    readTask(dir, 'finish', 'standalone', 'lint', 'complete', proof('lint'));
    const build = check('build', 1);
    assert.equal(build.state, 'capacity');
    assert.match(build.reason, /review/);
    ready.push(['standalone', 'build', 'rev']);
    assert.equal(check('format', 0).state, 'reserved');
    readTask(dir, 'finish', 'standalone', 'live', 'complete', proof('live'));
    assert.equal(start().state, 'admitted');
  });
});

function diskQueue(dir: string, disk: number, ready: string[][]) {
  for (const name of ['managed', 'standalone']) readTask(dir, 'begin', name);
  const { telemetry, needs, deadline } = reservation(['live']);
  telemetry.disk = { ...telemetry.disk, available: disk };
  const snapshot = { telemetry, ready, reconciled: true };
  return {
    start(id: string, units: number, stage = 'implement') {
      const owner = stage === 'review' ? 'managed' : 'standalone';
      return readTask(
        dir,
        ...queued(owner, id, stage, id, {
          ...snapshot,
          slotLimit: 1,
          needs: { ...needs, disk: units }
        })
      );
    },
    check(id: string) {
      return readTask(
        dir,
        'reserve',
        'standalone',
        id,
        JSON.stringify({
          ...snapshot,
          deadline,
          checks: [id],
          item: id,
          revision: 'rev',
          needs: { ...needs, provider: 0 }
        })
      );
    },
    finish: (id: string) =>
      readTask(dir, 'finish', 'standalone', id, 'complete', proof(id)),
    status: () =>
      readTask(dir, 'status', 'managed', JSON.stringify(snapshot)).waiting
  };
}

for (const disk of [2, 3]) {
  test(`a stage turn that displaces a fitting review protects its disk (${disk} available)`, async () => {
    await inClone((dir) => {
      const { start, check, finish, status } = diskQueue(dir, disk, [
        ['managed', 'review', 'rev'],
        ['standalone', 'build', 'rev']
      ]);
      assert.equal(start('first', 0, 'review').state, 'admitted');
      assert.equal(start('review', 2, 'review').state, 'capacity');
      readTask(dir, 'finish', 'managed', 'first', 'complete', proof('first'));
      assert.equal(status()[0].reason, null);
      assert.equal(start('implementation', 0).state, 'admitted');
      assert.equal(status()[0].reason, 'slot limit 1/1');
      const build = check('build');
      assert.equal(build.state, disk === 2 ? 'capacity' : 'reserved');
      if (disk === 2) assert.match(build.reason, /review/);
      finish('implementation');
      assert.equal(start('review', 2, 'review').state, 'admitted');
    });
  });
}

test('a review keeps its released slot while a check still holds disk', async () => {
  await inClone((dir) => {
    const { start, check, finish, status } = diskQueue(dir, 2, [
      ['managed', 'review', 'rev'],
      ['standalone', 'next', 'rev']
    ]);
    assert.equal(start('live', 1).state, 'admitted');
    assert.equal(start('review', 2, 'review').state, 'capacity');
    assert.equal(check('check').state, 'reserved');
    finish('live');
    assert.equal(start('review', 2, 'review').reason, 'insufficient disk');
    assert.equal(start('next', 0).state, 'capacity');
    const ledger = join(
      dir,
      '.git/tituskirch-skills/work/task-allowance.sqlite3'
    );
    const before = readFileSync(ledger);
    const waiting = status();
    assert.equal(waiting[0].reason, 'insufficient disk');
    assert.match(waiting[1].reason, /review/);
    assert.deepEqual(readFileSync(ledger), before);
    assert.equal(start('next', 0).reason, waiting[1].reason);
    finish('check');
    assert.equal(start('review', 2, 'review').state, 'admitted');
  });
});

test('only disk beyond the surplus spends a bypass while the slot is occupied', async () => {
  await inClone((dir) => {
    const { start, check, finish } = diskQueue(dir, 3, [
      ['managed', 'review', 'rev'],
      ['standalone', 'next', 'rev']
    ]);
    assert.equal(start('live', 0).state, 'admitted');
    assert.equal(start('review', 2, 'review').state, 'capacity');
    assert.equal(check('surplus').state, 'reserved');
    assert.equal(check('bypass').state, 'reserved');
    finish('bypass');
    assert.match(check('next').reason, /review/);
    assert.match(check('next').reason, /review/);
    finish('surplus');
    assert.equal(check('next').state, 'reserved');
    finish('live');
    assert.equal(start('review', 2, 'review').state, 'admitted');
  });
});

test('an older protected job keeps its turn ahead of a younger protected review', async () => {
  await inClone((dir) => {
    const { start, check, finish } = diskQueue(dir, 3, [
      ['standalone', 'older', 'rev'],
      ['managed', 'younger', 'rev']
    ]);
    assert.equal(start('live', 2).state, 'admitted');
    assert.equal(start('older', 3).state, 'capacity');
    assert.equal(start('younger', 2, 'review').state, 'capacity');
    assert.equal(check('check').state, 'reserved');
    finish('live');
    assert.match(start('younger', 2, 'review').reason, /older/);
    finish('check');
    assert.match(start('younger', 2, 'review').reason, /older/);
    assert.equal(start('older', 3).state, 'admitted');
    finish('older');
    assert.equal(start('younger', 2, 'review').state, 'admitted');
  });
});

test('a fitting queue gets its turn before another review, but loses it on a hold', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    const ready = [
      ['t', 'first', 'rev'],
      ['t', 'older', 'rev'],
      ['t', 'again', 'rev']
    ];
    const start = (id: string, stage = 'review', extra = {}) =>
      readTask(
        dir,
        ...queued('t', id, stage, id, { ready, slotLimit: 1, ...extra })
      );
    const finish = (id: string) =>
      readTask(dir, 'finish', 't', id, 'complete', proof(id));
    assert.equal(start('running', 'refine').state, 'admitted');
    assert.equal(start('older', 'implement').state, 'capacity');
    assert.equal(start('first').state, 'capacity');
    finish('running');
    assert.equal(start('older', 'implement').state, 'capacity');
    assert.equal(start('first').state, 'admitted');
    finish('first');
    assert.equal(start('again').state, 'capacity');
    assert.equal(start('older', 'implement').state, 'admitted');
    finish('older');
    assert.equal(
      start('again', 'review', { wait: { reason: 'hold', until: 'removed' } })
        .state,
      'capacity'
    );
    assert.equal(start('other', 'implement', { ready: [] }).state, 'admitted');
  });
});

test('status explains shared headroom and the next turn without changing the ledger', async () => {
  await inClone((dir) => {
    for (const name of ['managed', 'standalone']) readTask(dir, 'begin', name);
    const { telemetry } = reservation(['check'], 2);
    const ready = [['managed', 'review', 'rev']];
    const start = () =>
      readTask(
        dir,
        ...queued('managed', 'review', 'review', 'r', {
          ready,
          telemetry,
          needs: { cpu: 1, memory: 2, disk: 1, provider: 1 }
        })
      );
    readTask(
      dir,
      ...queued('standalone', 'live', 'implement', 'a', { ready, telemetry })
    );
    assert.equal(start().reason, 'insufficient memory');
    const ledger = join(
      dir,
      '.git/tituskirch-skills/work/task-allowance.sqlite3'
    );
    const before = readFileSync(ledger);
    const status = (samples: object) =>
      readTask(
        dir,
        'status',
        'managed',
        JSON.stringify({ telemetry: samples, ready, reconciled: true })
      );
    const current = status(telemetry);
    assert.deepEqual(current.resources.memory, {
      available: 2,
      reserved: 1,
      headroom: 1
    });
    assert.equal(current.waiting[0].reason, 'insufficient memory');
    assert.ok(current.waiting[0].until);
    assert.deepEqual(current.waiting[0].key, ready[0]);
    assert.equal(status({}).resources.memory.headroom, null);
    assert.deepEqual(readFileSync(ledger), before);
    readTask(dir, 'finish', 'standalone', 'live', 'complete', proof('live'));
    assert.equal(status(telemetry).waiting[0].reason, null);
    assert.equal(start().state, 'admitted');
    assert.deepEqual(status(telemetry).waiting, []);
  });
});

test('status and admission skip a withdrawn review without status changing the queue', async () => {
  await inClone((dir) => {
    for (const name of ['managed', 'standalone']) readTask(dir, 'begin', name);
    const { telemetry } = reservation(['live']);
    const review = ['managed', 'review', 'rev'];
    const next = ['standalone', 'next', 'rev'];
    const snapshot = {
      telemetry,
      reconciled: true,
      slotLimit: 1,
      ready: [review, next]
    };
    const start = (options = snapshot) =>
      readTask(dir, ...queued('standalone', 'next', 'implement', 'b', options));
    readTask(dir, ...queued('standalone', 'live', 'implement', 'a', snapshot));
    assert.equal(
      readTask(dir, ...queued('managed', 'review', 'review', 'r', snapshot))
        .state,
      'capacity'
    );
    assert.equal(start().state, 'capacity');
    readTask(dir, 'finish', 'standalone', 'live', 'complete', proof('live'));

    const status = (options: object) =>
      readTask(dir, 'status', 'managed', JSON.stringify(options)).waiting;
    const before = status(snapshot);
    assert.equal(before.length, 2);
    const changed = { ...snapshot, ready: [next], withdrawn: [review] };
    const waiting = status(changed);
    assert.deepEqual(
      waiting.map((job: { key: string[] }) => job.key),
      [next]
    );
    assert.equal(waiting[0].reason, null);
    assert.deepEqual(status(snapshot), before);
    assert.equal(start(changed).state, 'admitted');
  });
});

test('a stale dispatch cannot erase a wait or reserve for an exhausted task', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 'review', '1');
    readTask(dir, 'begin', 'other');
    const ready = [['review', 'heavy', 'rev']];
    const start = (id: string, extra = {}) => {
      const review = id === 'heavy' || id === 'alternate';
      const { telemetry, needs } = reservation([id]);
      return readTask(
        dir,
        ...queued(
          review ? 'review' : 'other',
          id,
          review ? 'review' : 'implement',
          id,
          {
            ready,
            needs: { ...needs, memory: id === 'heavy' ? 2 : 1 },
            telemetry: {
              ...telemetry,
              memory: { ...telemetry.memory, available: 2 }
            },
            ...extra
          }
        )
      );
    };
    assert.equal(start('running').state, 'admitted');
    assert.equal(start('heavy').state, 'capacity');
    assert.equal(start('peer', { ready: [] }).state, 'capacity');
    assert.equal(start('alternate').state, 'admitted');
    readTask(
      dir,
      'finish',
      'review',
      'alternate',
      'complete',
      proof('alternate')
    );
    assert.equal(start('heavy').state, 'exhausted');
    assert.equal(start('peer').state, 'admitted');
  });
});

test('an unscoped refusal still needs an idle probe after upgrading the ledger', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    execFileSync(
      'python3',
      [
        '-c',
        `import sqlite3
with sqlite3.connect(".git/tituskirch-skills/work/task-allowance.sqlite3") as db:
    db.execute("DROP TABLE throttle")
    db.execute("CREATE TABLE throttle(retry INTEGER, manual INTEGER, probe TEXT)")
    db.execute("INSERT INTO throttle VALUES (1,1,NULL)")`
      ],
      { cwd: dir }
    );
    readTask(dir, 'throttle', 't', '--pool', 'a', '1');
    const start = (pool: string) => {
      const { telemetry } = reservation([pool]);
      return readTask(
        dir,
        ...queued('t', pool, 'review', pool, {
          pools: { provider: pool },
          telemetry: { ...telemetry, provider: { [pool]: telemetry.provider } }
        })
      );
    };
    const local = reservation(['local']);
    local.needs.provider = 0;
    assert.equal(
      readTask(
        dir,
        ...queued('t', 'local', 'review', 'offline', {
          ...local,
          queue: undefined
        })
      ).state,
      'admitted'
    );
    const done = readTask(
      dir,
      'finish',
      't',
      'local',
      'complete',
      proof('local')
    );
    assert.equal(done.throttle?.manual, true);
    assert.equal(start('b').state, 'capacity');
    readTask(dir, 'throttle', 't', 'clear');
    assert.equal(start('a').state, 'admitted');
    assert.equal(start('b').state, 'capacity');
    const result = readTask(dir, 'finish', 't', 'a', 'accepted', proof('a'));
    assert.equal(result.throttle, null);
    assert.deepEqual(result.throttles, {});
  });
});

test('provider recovery across clones waits for shared memory without sharing the probe', async () => {
  await inClone((seed) => {
    const [owner, peer] = twoClones(seed);
    for (const dir of [owner, peer]) readTask(dir, 'begin', 't');
    readTask(owner, 'throttle', 't', '--pool', 'a', '1');
    const { telemetry } = reservation(['probe']);
    const snapshot = {
      pools: { provider: 'a' },
      telemetry: {
        ...telemetry,
        memory: { ...telemetry.memory, available: 1 },
        provider: { a: telemetry.provider }
      },
      ready: [['t', 'probe', 'rev']],
      reconciled: true
    };
    const start = (dir: string, id: string) =>
      readTask(dir, ...queued('t', id, 'review', id, snapshot));
    assert.equal(start(peer, 'live').state, 'admitted');
    const wait = start(owner, 'probe');
    assert.equal(wait.reason, 'insufficient memory');
    assert.equal(wait.used, 0);
    const status = () =>
      readTask(owner, 'status', 't', JSON.stringify(snapshot));
    const current = status();
    assert.equal(current.resources.memory.headroom, 0);
    assert.equal(current.resources.provider.reserved, 0);
    assert.equal(current.waiting[0].reason, wait.reason);
    assert.equal(current.throttles.a.probe, null);
    readTask(peer, 'finish', 't', 'live', 'complete', proof('live'));
    assert.equal(status().waiting[0].reason, null);
    assert.equal(start(owner, 'probe').throttles.a.probe, 'probe');
    assert.equal(start(owner, 'probe').state, 'outstanding');
    assert.deepEqual(
      readTask(owner, 'finish', 't', 'probe', 'accepted', proof('probe'))
        .throttles,
      {}
    );
  });
});

test('a provider wait preserves tighter committed limits across restart without charging either probe', async () => {
  const { west, db, policy, instance, sample, publish, configure } =
    providerFixture();
  try {
    configure(8);
    await west.call('begin', 't');
    await west.call('throttle', 't', '100');
    await west.call('throttle', 't', 'pool', 'blue', '100');
    configure(1);
    instance.pools.push('red');
    const slots = { ...sample, dimension: 'slots', ceiling: 1 };
    policy.limits.red = { ...slots, available: 0 };
    const amounts = { blue: 1, red: 1 };
    const req = west.request('probe', amounts, ['probe'], {
      queue: 'implement'
    });
    const wait = await west.call(...req);
    assert.deepEqual([wait.pool, wait.remainingCapacity], ['red', 0]);
    configure(8);
    const resumed = await west.call('continue', 't');
    assert.deepEqual(
      [resumed.used, resumed.outstanding, resumed.throttle.probe],
      [0, [], null]
    );
    assert.deepEqual(
      [resumed.limits.taskAllowance, resumed.limits.work],
      [1, 1]
    );
    policy.limits.red = slots;
    publish();
    assert.equal((await west.call(...req)).state, 'admitted');
    await west.call('finish', 't', 'probe', 'complete', proof('probe'));
    const next = await west.call(...west.request('next', amounts));
    assert.deepEqual(
      [next.state, next.limit, next.used],
      ['exhausted', 'taskAllowance', 1]
    );
  } finally {
    db.close();
  }
});

// The designated owner runs both task transactions on its own local disks.
function providerFixture() {
  const root = mkdtempSync(join(scratch, 'owner-'));
  const path = join(root, 'private.sqlite');
  const db = new DatabaseSync(path);
  db.exec(
    'CREATE TABLE policy(data); CREATE TABLE holds(id TEXT PRIMARY KEY,data); CREATE TABLE pauses(pool TEXT PRIMARY KEY,retry,manual,probe)'
  );
  const now = 100;
  const sample = { observedAt: now, expiresAt: 200, available: 1 };
  const instance = { epoch: 'one', expiresAt: 200, pools: ['blue'] };
  const policy = {
    owner: 'operator',
    instances: { west: instance, east: instance } as Record<string, object>,
    limits: { blue: { dimension: 'slots', ceiling: 4, ...sample } } as Record<
      string,
      object
    >,
    permits: {} as Record<string, object>
  };
  function publish() {
    db.prepare('INSERT OR REPLACE INTO policy(rowid,data) VALUES(1,?)').run(
      JSON.stringify(policy)
    );
  }
  publish();
  const clock = (tick: number) =>
    writeFileSync(
      join(root, 'sitecustomize.py'),
      'import time\ntime.time=lambda: ' + tick + '\n'
    );
  clock(now);
  const local = join(root, 'implement-issue');
  copyStandalone('work/implement-issue', local);
  const shared = join(ROOT, 'skills/work/implement-issue');
  function host(name: string, skill: string) {
    const cwd = join(root, name);
    execFileSync('git', ['init', '-q', cwd]);
    const env = {
      ...process.env,
      ...(skill === shared ? checkoutRuntime(shared) : {}),
      XDG_STATE_HOME: join(root, name + '-state'),
      PYTHONPATH: root,
      PYTHONDONTWRITEBYTECODE: '1',
      TITUSKIRCH_PROVIDER_OWNER: path,
      TITUSKIRCH_PROVIDER_INSTANCE: name
    };
    const call = async (...args: string[]) => {
      const result = await promisify(execFile)(
        'sh',
        [join(skill, 'templates/work-loop.sh'), 'task', ...args],
        { cwd, env }
      );
      assert.doesNotMatch(result.stdout + result.stderr, /CANARY/);
      return JSON.parse(result.stdout);
    };
    function request(
      id: string,
      amounts: Record<string, number> = { blue: 1 },
      workers = [id],
      extra: object = {}
    ) {
      const stage = workers.length === 1 ? 'implement' : 'refine';
      policy.permits[id] = {
        target: ['t', stage, 'local:' + id, 'rev', workers],
        instance: name,
        epoch: 'one',
        expiresAt: 200,
        amounts
      };
      publish();
      const signal = { ...sample, available: 10 };
      const req = {
        ...reservation(workers),
        deadline: 190,
        telemetry: {
          cpu: signal,
          disk: signal,
          memory: signal,
          provider: signal
        },
        ...extra
      };
      return [
        'admit',
        't',
        id,
        stage,
        'local:' + id,
        'rev',
        'd',
        '[]',
        JSON.stringify(req)
      ];
    }
    return { call, request, env, cwd };
  }
  const west = host('west', local);
  const east = host('east', shared);
  const configure = (n: number) => {
    writeFileSync(
      join(west.cwd, '.tituskirch-skills.json'),
      JSON.stringify({ taskAllowance: n, work: { cap: n } })
    );
    commitConfig(west.cwd);
  };
  const interrupt = (after?: boolean) => {
    clock(100);
    if (after !== undefined)
      writeFileSync(
        join(root, 'sitecustomize.py'),
        `
import os
replace = os.replace
def interrupt(src, dst):
    if str(dst).endswith("/tituskirch-capacity/holds"):
        if ${after ? 'True' : 'False'}: replace(src, dst)
        os._exit(79)
    replace(src, dst)
os.replace = interrupt
`,
        { flag: 'a' }
      );
  };
  return {
    west,
    east,
    db,
    policy,
    publish,
    clock,
    instance,
    sample,
    path,
    configure,
    interrupt
  };
}

test('one provider slot across independent standalone and shared task stores', async () => {
  const { west, east, db } = providerFixture();
  try {
    await Promise.all([west.call('begin', 't'), east.call('begin', 't')]);
    const a = west.request('first'),
      b = east.request('second');
    const results = await Promise.all([west.call(...a), east.call(...b)]);
    assert.deepEqual(results.map((r) => r.state).sort(), [
      'admitted',
      'capacity'
    ]);
    const [winner, loser, id, winning, waiting] =
      results[0].state === 'admitted'
        ? ([west, east, 'first', a, b] as const)
        : ([east, west, 'second', b, a] as const);
    assert.equal((await winner.call(...winning)).state, 'outstanding');
    assert.equal((await loser.call('continue', 't')).used, 0);
    assert.equal((await loser.call(...waiting)).remainingCapacity, 0);
    await winner.call('finish', 't', id, 'complete', proof(id));
    assert.equal((await loser.call(...waiting)).state, 'admitted');
  } finally {
    db.close();
  }
});

test('pool owner keeps spend through settlement and binds verified scope across instances', async () => {
  const { west, east, db, instance, policy, publish, clock, sample } =
    providerFixture();
  try {
    const scope = ['adapter', 'CANARY', 'weekly', 'spend'];
    const spend = {
      dimension: 'spend',
      ceiling: 7,
      resetAt: 120,
      ...sample,
      available: 10,
      verified: scope
    };
    policy.limits.gold = spend;
    policy.limits.red = { ...policy.limits.blue };
    policy.instances.west = { ...instance, verified: [scope] };
    policy.instances.east = {
      ...instance,
      pools: ['red', 'gold'],
      verified: [scope]
    };
    publish();
    await west.call('begin', 't');
    await east.call('begin', 't');
    const requests = [
      west.request('a', { blue: 1, gold: 7 }),
      east.request('b', { red: 1, gold: 7 })
    ];
    const results = await Promise.all([
      west.call(...requests[0]!),
      east.call(...requests[1]!)
    ]);
    assert.deepEqual(results.map((r) => r.state).sort(), [
      'admitted',
      'capacity'
    ]);
    const [winner, loser, id, next] =
      results[0].state === 'admitted'
        ? ([west, east, 'a', requests[1]!] as const)
        : ([east, west, 'b', requests[0]!] as const);
    const finish = ['finish', 't', id, 'complete', proof(id)];
    await winner.call(...finish);
    await winner.call(...finish);
    const wait = await loser.call(...next);
    assert.deepEqual(
      [wait.pool, wait.dimension, wait.remainingCapacity, wait.wakeAt],
      ['gold', 'spend', 0, 120]
    );
    clock(120);
    assert.equal((await loser.call(...next)).reason, 'unknown');
    policy.limits.gold = { ...spend, observedAt: 120, resetAt: 140 };
    publish();
    assert.equal((await loser.call(...next)).state, 'admitted');
    await winner.call(...finish);
    assert.equal((await loser.call('continue', 't')).outstanding.length, 1);
  } finally {
    db.close();
  }
});

for (const dimension of ['usage', 'spend']) {
  test(`completion retains ${dimension} across a reset and releases the slot once`, async () => {
    const { west, east, db, instance, policy, publish, clock, sample } =
      providerFixture();
    try {
      instance.pools.push('gold');
      const window = (observedAt: number, resetAt: number) => {
        clock(observedAt);
        policy.limits.gold = {
          ...sample,
          dimension,
          observedAt,
          resetAt,
          available: 7,
          ceiling: 7
        };
        publish();
      };
      window(100, 120);
      await west.call('begin', 't');
      await east.call('begin', 't');
      const amounts = { blue: 1, gold: 7 };
      const next = east.request('next', { gold: 7, blue: 1 });
      assert.equal(
        (await west.call(...west.request('first', amounts))).state,
        'admitted'
      );
      window(120, 180);
      assert.equal((await east.call(...next)).pool, 'gold');
      clock(130);
      const finish = ['finish', 't', 'first', 'complete', proof('first')];
      await west.call(...finish);
      await west.call(...finish);
      const wait = await east.call(...next);
      assert.deepEqual(
        [wait.state, wait.dimension, wait.remainingCapacity, wait.wakeAt],
        ['capacity', dimension, 0, 180]
      );
      window(180, 240);
      await west.call(...finish);
      assert.equal((await east.call(...next)).state, 'admitted');
    } finally {
      db.close();
    }
  });
}

test('a late sample bounds settled spend without holding slots or charging a proven non-start', async () => {
  const { west, east, db, instance, policy, publish, clock, sample } =
    providerFixture();
  try {
    policy.instances.west = { ...instance, pools: ['blue', 'gold'] };
    const spend = { ...sample, dimension: 'spend', ceiling: 1, resetAt: 120 };
    policy.limits.gold = spend;
    await west.call('begin', 't');
    await east.call('begin', 't');
    const amounts = { blue: 1, gold: 1 };
    assert.equal(
      (await west.call(...west.request('old', amounts))).state,
      'admitted'
    );
    clock(130);
    policy.limits.gold = {
      ...spend,
      observedAt: 130,
      resetAt: 140,
      conflict: true
    };
    publish();
    await west.call('finish', 't', 'old', 'complete', proof('old'));
    assert.equal((await east.call(...east.request('slot'))).state, 'admitted');
    await east.call('finish', 't', 'slot', 'complete', proof('slot'));
    const req = west.request('held', amounts);
    assert.equal((await west.call(...req)).reason, 'unknown');
    policy.limits.gold = { ...spend, observedAt: 130, resetAt: 150 };
    publish();
    assert.equal((await west.call(...req)).remainingCapacity, 0);
    clock(140);
    assert.equal((await west.call(...req)).remainingCapacity, 0);
    clock(150);
    policy.limits.gold = { ...spend, observedAt: 150, resetAt: 160 };
    publish();
    assert.equal((await west.call(...req)).state, 'admitted');
    clock(160);
    policy.limits.gold = { ...spend, observedAt: 160, resetAt: 180 };
    publish();
    await west.call(
      'finish',
      't',
      'held',
      'noStart',
      JSON.stringify([
        { id: 'held', state: 'noStart', proof: 'never dispatched' }
      ])
    );
    policy.instances.east = policy.instances.west!;
    assert.equal(
      (await east.call(...east.request('after', amounts))).state,
      'admitted'
    );
  } finally {
    db.close();
  }
});

test('pool owner holds stale, conflicting and failed reads apart from zero and bounded fallback', async () => {
  const { west, east, db, instance, policy, publish, sample } =
    providerFixture();
  try {
    await west.call('begin', 't');
    await east.call('begin', 't');
    const next = west.request('next', { blue: 1 }, ['next'], {
      queue: 'implement'
    });
    const base = policy.limits.blue!;
    for (const [changes, reason] of [
      [{ expiresAt: 100 }, 'unknown'],
      [{ failed: true }, 'unavailable'],
      [{ available: 0 }, 'exhausted'],
      [{ available: 'unreported', retryAt: 110 }, 'unavailable'],
      [{ ceiling: null }, 'unknown']
    ] as const) {
      policy.limits.blue = { ...base, ...changes };
      publish();
      assert.equal((await west.call(...next)).reason, reason);
    }
    policy.limits.blue = { ...base, available: 'unreported' };
    publish();
    assert.equal((await west.call(...next)).state, 'admitted');
    const capped = east.request('capped', { blue: 1 }, ['capped'], {
      queue: 'implement',
      slotLimit: 1
    });
    assert.equal((await east.call(...capped)).remainingCapacity, 0);
    const queued = (id: string) =>
      east.request(id, { blue: 1 }, [id], { queue: 'implement' });
    assert.equal((await east.call(...queued('two'))).remainingCapacity, 0);
    policy.limits.blue = { ...base, ...healthy(sample) };
    publish();
    assert.equal((await east.call(...queued('two'))).state, 'admitted');
    assert.equal((await east.call(...queued('three'))).remainingCapacity, 0);
    policy.instances.east = { ...instance, epoch: 'two' };
    publish();
    await assert.rejects(east.call(...queued('drift')), /reconcile binding/);
    policy.instances.east = instance;
    policy.limits.blue = {
      ...base,
      ...sample,
      available: 2,
      includes: ['next', 'two']
    };
    publish();
    assert.equal((await east.call(...queued('three'))).state, 'admitted');
  } finally {
    db.close();
  }
});

test('pool owner gates one recovery probe and ignores success before a newer refusal', async () => {
  const { west, east, db, instance, policy, publish, clock, sample } =
    providerFixture();
  try {
    await west.call('begin', 't');
    await east.call('begin', 't');
    const a = west.request('probe'),
      b = east.request('next');
    await west.call('throttle', 't', 'pool', 'blue', '110');
    const wait = await east.call(...b);
    assert.deepEqual([wait.reason, wait.wakeAt], ['throttled', 110]);
    clock(110);
    assert.equal((await east.call(...b)).reason, 'unknown');
    policy.limits.blue = {
      ...policy.limits.blue,
      ...sample,
      observedAt: 110,
      available: 4
    };
    publish();
    assert.equal((await west.call(...a)).state, 'admitted');
    assert.equal((await east.call(...b)).reason, 'recovery');
    await east.call('throttle', 't', 'pool', 'blue');
    await west.call('finish', 't', 'probe', 'complete', proof('probe'));
    assert.equal((await east.call(...b)).until, 'explicit clearance');
    policy.limits.green = policy.limits.blue!;
    policy.instances.west = { ...instance, pools: ['green'] };
    assert.equal(
      (await west.call(...west.request('independent', { green: 1 }))).state,
      'admitted'
    );
    await east.call('throttle', 't', 'pool', 'blue', 'clear');
    assert.equal((await east.call(...b)).state, 'admitted');
    await east.call('finish', 't', 'next', 'complete', proof('next'));
    assert.equal((await east.call(...east.request('after'))).state, 'admitted');
    assert.equal((await east.call(...east.request('also'))).state, 'admitted');
  } finally {
    db.close();
  }
});

test('pool owner rejects changed targets, partial groups and unresolved releases across restarts', async () => {
  const { west, east, db, instance, policy, publish, path, sample } =
    providerFixture();
  try {
    policy.limits.blue = {
      ...sample,
      available: 2,
      dimension: 'slots',
      ceiling: 2
    };
    policy.limits.daily = {
      ...sample,
      available: 2,
      dimension: 'usage',
      ceiling: 2,
      resetAt: 180
    };
    policy.instances.west = policy.instances.east = {
      ...instance,
      pools: ['blue', 'daily']
    };
    publish();
    await west.call('begin', 't', '1');
    await east.call('begin', 't');
    const pair = west.request('pair', { blue: 2, daily: 2 }, ['one', 'two']);
    await assert.rejects(east.call(...pair), /reconcile binding/);
    await assert.rejects(
      west.call(...pair.map((v) => (v === 'rev' ? 'new' : v))),
      /reconcile binding/
    );
    const group = west.request('oversize', { blue: 2, daily: 3 }, [
      'one',
      'two'
    ]);
    assert.equal((await west.call(...group)).dimension, 'usage');
    const low = west.request('low', { blue: 1, daily: 1 }, ['one'], {
      queue: 'implement',
      slotLimit: 0
    });
    assert.equal((await west.call(...low)).state, 'capacity');
    const offline = path + '-CANARY';
    west.env.TITUSKIRCH_PROVIDER_OWNER = offline;
    await assert.rejects(west.call(...pair), /reconcile owner/);
    west.env.TITUSKIRCH_PROVIDER_OWNER = path;
    assert.equal((await west.call(...pair)).state, 'admitted');
    const other = east.request('other', { blue: 1, daily: 1 });
    const finish = [
      'finish',
      't',
      'pair',
      'noStart',
      JSON.stringify(
        ['one', 'two'].map((id) => ({
          id,
          state: 'noStart',
          proof: 'dispatch ruled out'
        }))
      )
    ];
    await assert.rejects(
      west.call('finish', 't', 'pair', 'complete', proof('one')),
      /incomplete worker/
    );
    west.env.TITUSKIRCH_PROVIDER_OWNER = offline;
    await assert.rejects(west.call(...finish), /reconcile owner/);
    assert.equal((await west.call('continue', 't')).outstanding.length, 1);
    assert.equal((await east.call(...other)).state, 'capacity');
    west.env.TITUSKIRCH_PROVIDER_OWNER = path;
    policy.instances.west = { ...instance, epoch: 'new' };
    publish();
    await west.call(...finish);
    assert.equal((await east.call(...other)).state, 'admitted');
    await west.call(...finish);
    assert.equal((await west.call(...pair)).state, 'finished');
    assert.equal(
      (await west.call(...west.request('over-cap'))).state,
      'exhausted'
    );
    Reflect.deleteProperty(east.env, 'TITUSKIRCH_PROVIDER_OWNER');
    await assert.rejects(east.call(...east.request('wake')), /restore owner/);
  } finally {
    db.close();
  }
});

test('pool owner rejects a conflicting quota and rolls back a lost local commit', async () => {
  const { west, east, db, instance, policy, publish } = providerFixture();
  try {
    const key = ['adapter', 'CANARY', 'day', 'slots'];
    policy.instances.west = { ...instance, pools: [], verified: [key] };
    policy.limits.blue = { ...policy.limits.blue, verified: key };
    policy.limits.duplicate = policy.limits.blue;
    await west.call('begin', 't');
    await east.call('begin', 't');
    const req = west.request('lost');
    await assert.rejects(west.call(...req), /reconcile binding/);
    delete policy.limits.duplicate;
    publish();
    await west.call('throttle', 't', 'pool', 'blue', '100');
    db.exec(
      "CREATE TRIGGER disconnect AFTER INSERT ON holds BEGIN SELECT RAISE(FAIL,'CANARY'); END"
    );
    await assert.rejects(west.call(...req), /reconcile binding/);
    db.exec('DROP TRIGGER disconnect');
    assert.equal((await west.call('continue', 't')).used, 0);
    const eastReq = east.request('control');
    assert.equal((await east.call(...eastReq)).state, 'admitted');
    assert.equal((await west.call(...req)).state, 'capacity');
    await east.call('finish', 't', 'control', 'complete', proof('control'));
    policy.limits.blue = { ...policy.limits.blue, conflict: true };
    publish();
    assert.equal((await west.call(...req)).reason, 'unknown');
  } finally {
    db.close();
  }
});

for (const failure of [
  'expiry',
  'binding',
  'reconcile owner',
  'restore owner',
  'reconcile receipt'
]) {
  test(`provider refusal at ${failure} preserves tighter limits across restart`, async () => {
    const { west, db, policy, instance, publish, path, clock, configure } =
      providerFixture();
    try {
      configure(8);
      await west.call('begin', 't');
      await west.call('throttle', 't', '100');
      await west.call('throttle', 't', 'pool', 'blue', '100');
      const req = west.request('probe');
      const finish = ['finish', 't', 'probe', 'complete', proof('probe')];
      const receipt = failure === 'reconcile receipt';
      if (receipt) {
        assert.equal((await west.call(...req)).state, 'admitted');
        db.exec(
          "CREATE TRIGGER disconnect AFTER UPDATE ON holds BEGIN SELECT RAISE(FAIL,'CANARY'); END"
        );
      }
      configure(1);
      if (failure === 'expiry')
        Object.assign(policy.permits.probe!, { expiresAt: 105 });
      if (failure === 'binding') instance.epoch = 'two';
      if (failure === 'reconcile owner')
        west.env.TITUSKIRCH_PROVIDER_OWNER = path + '-CANARY';
      if (failure === 'restore owner')
        Reflect.deleteProperty(west.env, 'TITUSKIRCH_PROVIDER_OWNER');
      publish();
      clock(106);
      const ownerState = () => [
        db.prepare('SELECT * FROM holds').all(),
        db.prepare('SELECT * FROM pauses').all()
      ];
      const prior = ownerState();
      await assert.rejects(
        west.call(...(receipt ? finish : req)),
        failure === 'binding' || failure === 'expiry'
          ? /reconcile binding/
          : new RegExp(failure)
      );
      assert.deepEqual(ownerState(), prior);
      configure(8);
      west.env.TITUSKIRCH_PROVIDER_OWNER = path;
      const resumed = await west.call('continue', 't');
      assert.deepEqual(
        [resumed.limits.taskAllowance, resumed.limits.work],
        [1, 1]
      );
      assert.deepEqual(
        [resumed.used, resumed.outstanding.length, resumed.throttle.probe],
        receipt ? [1, 1, 'probe'] : [0, 0, null]
      );
      if (receipt) db.exec('DROP TRIGGER disconnect');
      else {
        instance.epoch = 'one';
        assert.equal(
          (await west.call(...west.request('probe'))).state,
          'admitted'
        );
      }
      await west.call(...finish);
      assert.equal(
        (await west.call(...west.request('next'))).state,
        'exhausted'
      );
    } finally {
      db.close();
    }
  });
}

test('the last host slot and provider spend are reserved together across clones', async () => {
  const { west, east, db, policy, instance, sample, publish, clock } =
    providerFixture();
  try {
    east.env.XDG_STATE_HOME = west.env.XDG_STATE_HOME;
    instance.pools.push('gold');
    policy.limits.gold = {
      ...sample,
      dimension: 'spend',
      ceiling: 1,
      resetAt: 120
    };
    publish();
    const demand = {
      needs: { cpu: 1, memory: 10, disk: 1, provider: 1 },
      ready: []
    };
    const hosts = [west, east];
    await Promise.all(hosts.map((host) => host.call('begin', 't')));
    const requests = hosts.map((host, i) =>
      host.request('job' + i, { blue: 1, gold: 1 }, ['job' + i], demand)
    );
    const results = await Promise.all(
      hosts.map((host, i) => host.call(...requests[i]!))
    );
    assert.deepEqual(results.map((r) => r.state).sort(), [
      'admitted',
      'capacity'
    ]);
    const win = results.findIndex((r) => r.state === 'admitted');
    const lose = 1 - win;
    const winner = hosts[win]!,
      loser = hosts[lose]!;
    assert.equal(results[lose].reason, 'insufficient memory');
    assert.equal((await loser.call('continue', 't')).used, 0);
    const id = 'job' + win;
    const finish = ['finish', 't', id, 'complete', proof(id)];
    await winner.call(...finish);
    const stale = await loser.call(
      'status',
      't',
      JSON.stringify({ reconciled: true, ready: [] })
    );
    assert.match(stale.waiting[0].reason, /capacity unknown/);
    const denied = await loser.call(...requests[lose]!);
    assert.deepEqual([denied.pool, denied.remainingCapacity], ['gold', 0]);
    const status = await loser.call('status', 't', requests[lose]!.at(-1)!);
    assert.deepEqual(
      status.waiting.map((job: { key: string[] }) => job.key),
      [['t', 'job' + lose, 'rev']]
    );
    await winner.call(...finish);
    clock(120);
    policy.limits.gold = {
      ...policy.limits.gold,
      observedAt: 120,
      resetAt: 180
    };
    publish();
    assert.equal((await loser.call(...requests[lose]!)).state, 'admitted');
    assert.equal((await loser.call(...requests[lose]!)).state, 'outstanding');
  } finally {
    db.close();
  }
});

test('interrupted host publication and release recover with the original provider receipt', async () => {
  const { west, east, db, interrupt } = providerFixture();
  try {
    east.env.XDG_STATE_HOME = west.env.XDG_STATE_HOME;
    for (const host of [west, east]) {
      await host.call('begin', 't');
      await host.call('continue', 't');
    }
    const start = west.request('first');
    const waiting = east.request('peer', { blue: 1 }, ['peer'], {
      needs: { cpu: 1, memory: 10, disk: 1, provider: 1 }
    });
    const finish = ['finish', 't', 'first', 'complete', proof('first')];
    const crash = async (args: string[], after: boolean, host = west) => {
      interrupt(after);
      await assert.rejects(host.call(...args), { code: 79 });
      interrupt();
    };
    for (const after of [false, true]) {
      await crash(start, after);
      if (after)
        assert.equal(
          (await east.call(...waiting)).reason,
          'insufficient memory'
        );
      assert.equal((await west.call('continue', 't')).used, 0);
    }
    assert.equal((await west.call(...start)).state, 'admitted');
    assert.equal((await west.call(...start)).state, 'outstanding');
    assert.equal(
      (await east.call(...east.request('small'))).remainingCapacity,
      0
    );
    await crash(finish, false);
    assert.equal((await east.call(...waiting)).reason, 'insufficient memory');
    const resumed = await west.call('continue', 't');
    assert.deepEqual([resumed.used, resumed.outstanding], [1, []]);
    await west.call(...finish);
    assert.equal((await east.call(...waiting)).state, 'admitted');
    await crash(['finish', 't', 'peer', 'complete', proof('peer')], true, east);
    assert.equal((await west.call(...west.request('next'))).state, 'admitted');
    assert.deepEqual((await east.call('continue', 't')).outstanding, []);
  } finally {
    db.close();
  }
});

test('a visit holds its first group across clones and charges the item only on transfer', async () => {
  await inClone((seed) => {
    const [a, b] = twoClones(seed);
    for (const dir of [a, b]) readTask(dir, 'begin', 't', '1');
    const start = (dir: string) =>
      readTask(
        dir,
        'reserve',
        't',
        'visit',
        JSON.stringify({ ...reservation(['visit'], 3), item: 'workspace:t' })
      );
    const first = (change: object) => [
      'admit',
      't',
      'first',
      'refine',
      'local:42',
      'rev',
      'visit',
      '[]',
      JSON.stringify({ ...reservation(['p', 'q'], 3), ...change })
    ];
    const hold = first({ workspace: 'hold' });
    const launch = first({ workspace: 'transfer' });
    assert.equal(start(a).state, 'reserved');
    const held = readTask(a, ...hold);
    assert.equal(held.state, 'reserved');
    assert.equal(held.used, 0);
    assert.equal(held.stages.refine.used, 0);
    // A competing ordinary drain might have headroom, yet must leave the
    // supervisor's last authorized item intact until transfer.
    const competing = readTask(
      a,
      'admit',
      't',
      'different',
      'implement',
      'local:43',
      'rev',
      'other'
    );
    assert.equal(competing.state, 'outstanding');
    assert.equal(competing.used, 0);
    assert.equal(start(b).state, 'capacity');
    assert.equal(readTask(a, ...hold).state, 'outstanding');
    assert.equal(readTask(a, 'continue', 't').outstanding.length, 2);
    assert.notEqual(task(b, ...launch).status, 0);
    assert.notEqual(
      task(a, ...first({ workspace: 'transfer', workers: ['else'] })).status,
      0
    );
    assert.notEqual(
      task(a, 'finish', 't', 'visit', 'complete', proof('visit')).status,
      0
    );
    const transferred = readTask(a, ...launch);
    assert.equal(transferred.state, 'admitted');
    assert.equal(transferred.used, 1);
    assert.equal(readTask(a, ...launch).state, 'outstanding');
    assert.equal(start(b).state, 'capacity');
    const ended = JSON.stringify(
      ['p', 'q'].map((id) => JSON.parse(proof(id))[0])
    );
    readTask(a, 'finish', 't', 'first', 'complete', ended);
    assert.equal(start(b).state, 'reserved');
    readTask(a, 'finish', 't', 'visit', 'complete', proof('visit'));
    assert.equal(readTask(b, ...hold).state, 'reserved');
    assert.notEqual(
      task(b, 'finish', 't', 'first', 'complete', ended).status,
      0
    );
    const unused = JSON.stringify(
      ['p', 'q'].map((id) => ({
        id,
        state: 'noStart',
        proof: 'never dispatched'
      }))
    );
    readTask(b, 'finish', 't', 'first', 'noStart', unused);
    assert.equal(
      readTask(b, 'finish', 't', 'visit', 'complete', proof('visit')).used,
      0
    );
  });
});

test('a visit transfer rechecks its provider grant and fresh overlap without making another reservation', async () => {
  const { west, east, db, policy, publish, sample } = providerFixture();
  try {
    await west.call('begin', 't', '1');
    await east.call('begin', 't');
    const verified = ['codex', 'account', 'scope', 'slots'];
    const limits = {
      dimension: 'slots',
      ceiling: 2,
      ...sample,
      available: 2,
      verified
    };
    policy.limits.blue = limits;
    policy.permits.d = {
      target: ['t', 'aux', 'workspace:t', null, ['d']],
      instance: 'west',
      epoch: 'one',
      expiresAt: 200,
      amounts: { blue: 1 }
    };
    const args = west.request('worker');
    const req = JSON.parse(args.pop()!);
    const supervisor = { ...req, workers: ['d'], item: 'workspace:t' };
    assert.equal(
      (await west.call('reserve', 't', 'd', JSON.stringify(supervisor))).state,
      'reserved'
    );
    const hold = await west.call(
      ...args,
      JSON.stringify({ ...req, workspace: 'hold' })
    );
    assert.equal(hold.state, 'reserved');
    assert.equal(hold.used, 0);
    const transfer = () =>
      west.call(...args, JSON.stringify({ ...req, workspace: 'transfer' }));
    for (const override of [
      { available: 1 },
      { available: 'unreported' },
      {
        available: 'unreported',
        overlap: {
          ...sample,
          slots: 1,
          verified: ['codex', 'other', 'scope', 'slots']
        }
      }
    ]) {
      policy.limits.blue = { ...limits, ...override };
      publish();
      assert.equal((await transfer()).state, 'capacity');
      assert.equal((await west.call('continue', 't')).used, 0);
    }
    policy.limits.blue = {
      ...limits,
      available: 'unreported',
      overlap: { ...sample, slots: 1, verified }
    };
    publish();
    const launch = await transfer();
    assert.equal(launch.state, 'admitted');
    assert.equal(launch.admission.grant, hold.admission.grant);
    assert.equal((await transfer()).state, 'outstanding');
    assert.equal(
      (
        await east.call(
          ...east.request('waiting', { blue: 1 }, ['waiting'], {
            queue: 'implement'
          })
        )
      ).state,
      'capacity'
    );
    await west.call('finish', 't', 'worker', 'complete', proof('worker'));
    assert.equal(
      (await west.call('finish', 't', 'd', 'complete', proof('d'))).used,
      1
    );
    assert.equal(
      (
        await east.call(
          ...east.request('waiting', { blue: 1 }, ['waiting'], {
            queue: 'implement'
          })
        )
      ).state,
      'admitted'
    );
  } finally {
    db.close();
  }
});

// A hold wins a recovery turn but cannot produce a successful exit until the
// very same worker transfers it. Exercise the clone ledger and quota owner separately.
for (const flag of ['--pool', 'pool'])
  for (const outcome of ['complete', 'noStart', 'charged noStart', 'renewed']) {
    test(`a held recovery probe survives transfer (${flag}, ${outcome})`, async () => {
      const { west, east, db, policy, publish, sample, instance } =
        providerFixture();
      try {
        const local = flag === '--pool';
        const capacity = { ...sample, available: 4 };
        policy.limits.green = policy.limits.blue = {
          ...capacity,
          dimension: 'slots',
          ceiling: 4
        };
        policy.instances.parent = { ...instance, pools: ['green'] };
        policy.permits.d = {
          target: ['t', 'aux', 'workspace:t', null, ['d']],
          instance: 'parent',
          epoch: 'one',
          expiresAt: 200,
          amounts: { green: 1 }
        };
        policy.permits.peer = {
          target: ['t', 'aux', 'other', null, ['peer']],
          instance: local ? 'west' : 'east',
          epoch: 'one',
          expiresAt: 200,
          amounts: { blue: 1 }
        };
        publish();
        await west.call('begin', 't');
        await east.call('begin', 't');
        const args = west.request('probe');
        const req = JSON.parse(args.pop()!);
        const route = (pool: string, id: string, change = {}) => ({
          ...req,
          workers: [id],
          pools: { provider: pool },
          telemetry: {
            ...req.telemetry,
            provider: { [pool]: { ...capacity, ...change } }
          }
        });
        west.env.TITUSKIRCH_PROVIDER_INSTANCE = 'parent';
        const parent = await west.call(
          'reserve',
          't',
          'd',
          JSON.stringify({ ...route('green', 'd'), item: 'workspace:t' })
        );
        assert.equal(parent.state, 'reserved');
        west.env.TITUSKIRCH_PROVIDER_INSTANCE = 'west';
        const refuse = () => west.call('throttle', 't', flag, 'blue', '100');
        await refuse();
        const start = (workspace: string, change = {}) => {
          if (!local) {
            policy.limits.blue = {
              ...capacity,
              dimension: 'slots',
              ceiling: 4,
              ...change
            };
            publish();
          }
          return west.call(
            ...args,
            JSON.stringify({
              ...route('blue', 'probe', local ? change : {}),
              workspace
            })
          );
        };
        const other = () =>
          (local ? west : east).call(
            'reserve',
            't',
            'peer',
            JSON.stringify({ ...route('blue', 'peer'), item: 'other' })
          );
        assert.equal(
          (await start('hold', { observedAt: 99 })).state,
          'capacity'
        );
        const held = await start('hold');
        assert.equal(held.state, 'reserved');
        assert.equal(held.used, 0);
        const marker = async () =>
          local
            ? (await west.call('continue', 't')).throttles.blue.probe
            : db.prepare("SELECT probe FROM pauses WHERE pool='blue'").get()!
                .probe;
        assert.equal(await marker(), 'probe');
        assert.equal((await other()).state, 'capacity');
        if (outcome === 'complete') {
          for (const change of [
            { available: 0 },
            { failed: true },
            { observedAt: 99 },
            { pressure: true },
            { retryAt: 150 }
          ])
            assert.equal((await start('transfer', change)).state, 'capacity');
          assert.equal(await marker(), 'probe');
          const sent = await start('transfer');
          assert.equal(sent.state, 'admitted');
          assert.equal(sent.admission.grant, held.admission.grant);
          assert.equal((await start('transfer')).state, 'outstanding');
          assert.equal((await other()).state, 'capacity');
          assert.equal(
            (
              await west.call(
                'finish',
                't',
                'probe',
                'complete',
                proof('probe')
              )
            ).used,
            1
          );
        } else {
          if (outcome === 'charged noStart')
            assert.equal((await start('transfer')).state, 'admitted');
          if (outcome === 'renewed') {
            await refuse();
            assert.equal(await marker(), null);
            assert.equal((await start('transfer')).state, 'capacity');
          }
          const unused = JSON.stringify([
            { id: 'probe', state: 'noStart', proof: 'no dispatch' }
          ]);
          const final = await west.call(
            'finish',
            't',
            'probe',
            'noStart',
            unused
          );
          assert.equal(final.used, Number(outcome === 'charged noStart'));
          assert.equal(await marker(), null);
        }
        assert.equal((await other()).state, 'reserved');
        if (outcome !== 'complete') assert.equal(await marker(), 'peer');
        await west.call('finish', 't', 'd', 'complete', proof('d'));
      } finally {
        db.close();
      }
    });
  }

test('a workspace supervisor cannot claim the idle fallback without shared evidence', async () => {
  await inClone((dir) => {
    readTask(dir, 'begin', 't');
    const req = { ...reservation(['sid']), item: 'workspace:t' };
    const start = (change: object) =>
      readTask(
        dir,
        'reserve',
        't',
        'sid',
        JSON.stringify({ ...req, ...change })
      );
    assert.equal(start({ telemetry: {} }).state, 'capacity');
    assert.equal(start({}).state, 'reserved');
    const request = (flags: object) => [
      'admit',
      't',
      'unit',
      'implement',
      'local:1',
      'rev',
      'sid',
      '[]',
      JSON.stringify({ ...reservation(['unit']), ...flags })
    ];
    const held = readTask(dir, ...request({ workspace: 'hold' }));
    assert.equal(held.state, 'reserved');
    const paused = readTask(
      dir,
      ...request({ workspace: 'transfer', stopped: 'reconcile eligibility' })
    );
    assert.deepEqual([paused.state, paused.used], ['capacity', 0]);
    assert.equal(
      readTask(dir, ...request({ workspace: 'transfer' })).state,
      'admitted'
    );
  });
});
