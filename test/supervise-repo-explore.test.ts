// A requested exploration may run once per build and scope. The receipt decides that across
// supervisors and restarts, and no interrupted run may read as a clean one.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { after, before, describe, it, type TestContext } from 'node:test';
import { finish } from './fixtures/finish.ts';
import { ROOT } from './helpers.ts';

// The two helpers side by side, as an installed skill has them.
const templates = mkdtempSync(join(tmpdir(), 'explore-skill-'));
before(() => {
  for (const file of [
    'scripts/worklock.sh',
    'skills/work/supervise-repo/templates/explore.py'
  ])
    cpSync(join(ROOT, file), join(templates, basename(file)));
});
after(() => rmSync(templates, { recursive: true, force: true }));
const scope = {
  property: 'A retry after a cancel adds no second record',
  start: 'empty log, mode duplicate',
  actions: ['view', 'cancel', 'retry'],
  probe: 'explore-behavior@1'
};
const limits = { actions: 12, seconds: 60 };
const clean = {
  stop: 'completed',
  cleanup: 'clean',
  leftovers: [],
  used: { actions: 9, seconds: 4 },
  findings: [],
  untested: ['parallel retries']
};

function clone(t: TestContext) {
  const root = realpathSync(mkdtempSync(join(tmpdir(), 'explore-')));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const cwd = join(root, 'repo');
  const build = join(root, 'build');
  spawnSync('git', ['init', '-q', cwd]);
  mkdirSync(build);
  writeFileSync(join(build, 'mode'), 'duplicate\n');
  cpSync(
    join(ROOT, 'evals/fixtures/explore-order/trial.cjs'),
    join(build, 'trial.cjs')
  );
  const store = join(cwd, '.git/tituskirch-skills/work/explore');
  const lock = (verb: string, owner: string) =>
    spawnSync(
      'sh',
      [join(templates, 'worklock.sh'), verb, 'supervisor', owner],
      { cwd, encoding: 'utf8' }
    );
  const receipts = () =>
    existsSync(store)
      ? readdirSync(store).filter((name) => name.endsWith('.json'))
      : [];
  const call = (mode: string, input: object) =>
    spawnSync('python3', ['-I', join(templates, 'explore.py'), mode], {
      cwd,
      encoding: 'utf8',
      input: JSON.stringify(input)
    });
  const ok = (mode: string, input: object) => {
    const run = call(mode, input);
    assert.equal(run.status, 0, run.stderr);
    return JSON.parse(run.stdout);
  };
  const ask = (owner: string, more = {}) => ({
    owner,
    build,
    scope,
    limits,
    ...more
  });
  const admit = (owner: string, more = {}) => {
    const input = ask(owner, more);
    return ok('admit', { ...input, key: ok('plan', input).key });
  };
  const end = (
    { key, attempt }: { key: string; attempt: number },
    owner: string,
    result = {}
  ) => ok('finish', { key, attempt, owner, result: { ...clean, ...result } });
  return { root, cwd, build, store, lock, receipts, call, ok, ask, admit, end };
}

describe('one exploration per build and scope', () => {
  it('previews without a record and starts only for the lock owner', async (t) => {
    const w = clone(t);
    const plan = w.ok('plan', w.ask('one'));
    assert.equal(plan.outcome, 'ready');
    assert.ok(!existsSync(w.store));
    assert.equal(w.lock('acquire', 'one').status, 0);
    assert.notEqual(w.lock('acquire', 'two').status, 0);
    const starts = await Promise.all(
      ['one', 'two', 'one', 'two'].map((owner, index) => {
        const input = join(w.root, `${index}.json`);
        writeFileSync(input, JSON.stringify(w.ask(owner, { key: plan.key })));
        return finish(
          'sh',
          [
            '-c',
            'exec python3 -I "$1" admit < "$2"',
            'sh',
            join(templates, 'explore.py'),
            input
          ],
          { cwd: w.cwd }
        );
      })
    );
    const outcomes = starts.map(({ status, stdout }) =>
      status ? 'refused' : JSON.parse(stdout).outcome
    );
    assert.deepEqual(outcomes.sort(), ['held', 'refused', 'refused', 'start']);
    assert.equal(w.receipts().length, 1);
  });

  it('requires a new plan when the build changes before admission', (t) => {
    const w = clone(t);
    w.lock('acquire', 'one');
    const request = w.ask('one');
    const { key } = w.ok('plan', request);
    writeFileSync(join(w.build, 'mode'), 'fixed\n');
    const stale = w.call('admit', { ...request, key });
    assert.equal(stale.status, 1, stale.stdout);
    assert.match(stale.stderr, /plan/i);
    assert.equal(w.call('admit', request).status, 1);
    assert.deepEqual(w.receipts(), []);
    const fresh = w.ok('plan', request);
    assert.notEqual(fresh.key, key);
    assert.equal(
      w.ok('admit', { ...request, key: fresh.key }).outcome,
      'start'
    );
  });

  it('reuses a completed run after a restart and starts for a new build or scope', (t) => {
    const w = clone(t);
    w.lock('acquire', 'one');
    const start = w.admit('one');
    assert.deepEqual(start.limits, limits);
    assert.equal(w.end(start, 'one').outcome, 'complete');
    w.lock('release', 'one');
    w.lock('acquire', 'two');
    const repeat = w.admit('two', {
      limits: { actions: 900, seconds: 900 },
      scope: { ...scope, actions: scope.actions.toReversed() }
    });
    assert.equal(repeat.outcome, 'done');
    assert.deepEqual(repeat.attempts[0].result.untested, clean.untested);
    const probe = w.admit('two', {
      limits: { actions: 900, seconds: 900 },
      scope: { ...scope, probe: 'explore-behavior@2' }
    });
    assert.equal(probe.outcome, 'start');
    const reworded = { ...scope, property: 'No second record after a retry' };
    const { known } = w.ok('plan', w.ask('two', { scope: reworded }));
    assert.equal(known.length, 2);
    assert.ok(known.some((s: typeof scope) => s.property === scope.property));
    assert.deepEqual(probe.limits, { actions: 50, seconds: 300 });
    writeFileSync(join(w.build, 'mode'), 'fixed\n');
    assert.equal(w.admit('two').outcome, 'start');
    assert.equal(w.receipts().length, 3);
  });

  it('takes linked worktrees of one tree for the same build', (t) => {
    const w = clone(t);
    w.lock('acquire', 'one');
    writeFileSync(join(w.build, '.git'), 'gitdir: /srv/one\n');
    const start = w.admit('one');
    w.end(start, 'one');
    const other = join(w.root, 'other');
    cpSync(w.build, other, { recursive: true });
    writeFileSync(join(other, '.git'), 'gitdir: /srv/other\n');
    assert.equal(w.admit('one', { build: other }).outcome, 'done');
  });

  it('withholds a run it cannot pin or afford, and records nothing', (t) => {
    const w = clone(t);
    w.lock('acquire', 'one');
    const { key } = w.ok('plan', w.ask('one'));
    for (const more of [
      { limits: { actions: 0, seconds: 60 } },
      { limits: { actions: 5 } },
      { limits: ['actions', 'seconds'] },
      { build: join(w.root, 'absent') },
      { build: 'build' },
      { scope: { ...scope, probe: '' } },
      { scope: { ...scope, publish: 'yes' } }
    ]) {
      const run = w.call('admit', w.ask('one', { key, ...more }));
      assert.equal(run.status, 1, JSON.stringify(more));
      assert.match(run.stderr, /^explore: .+\n$/);
    }
    assert.deepEqual(w.receipts(), []);
  });
});

describe('an unfinished exploration never reads as a success', () => {
  for (const [name, result, gap] of [
    ['a timeout', { stop: 'timeout' }, 'stopped: timeout'],
    ['a limit', { stop: 'limit' }, 'stopped: limit'],
    [
      'a failed cleanup',
      { cleanup: 'failed', leftovers: ['trial-3'] },
      'cleanup failed'
    ],
    ['an empty run', { used: { actions: 0, seconds: 0 } }, 'nothing explored'],
    ['an overrun', { used: { actions: 13, seconds: 4 } }, 'limit exceeded']
  ] as const)
    it(`keeps ${name} incomplete until that attempt is reconciled`, (t) => {
      const w = clone(t);
      w.lock('acquire', 'one');
      const start = w.admit('one');
      const ended = w.end(start, 'one', result);
      assert.equal(ended.outcome, 'incomplete');
      assert.deepEqual(ended.attempts[0].gaps, [gap]);
      const request = w.ask('one', { key: start.key });
      assert.equal(w.ok('admit', request).outcome, 'held');
      const retry = { ...request, retry: { attempt: 1, cleanup: 'clean' } };
      const next = w.ok('admit', retry);
      assert.equal(next.outcome, 'start');
      w.end(next, 'one', result);
      const again = w.ok('admit', retry);
      assert.equal(again.outcome, 'held');
      assert.equal(again.attempts.length, 2);
    });

  it('ignores a late timeout from the same supervisor during a retry', (t) => {
    const w = clone(t);
    w.lock('acquire', 'one');
    const start = w.admit('one');
    const timeout = {
      key: start.key,
      owner: 'one',
      attempt: start.attempt,
      result: { ...clean, stop: 'timeout' }
    };
    for (const attempt of [undefined, true]) {
      assert.equal(w.call('finish', { ...timeout, attempt }).status, 1);
    }
    const first = w.ok('finish', timeout);
    assert.equal(first.outcome, 'incomplete');
    const retry = w.admit('one', { retry: { attempt: 1, cleanup: 'clean' } });
    assert.equal(retry.outcome, 'start');
    assert.equal(w.call('finish', timeout).status, 1);
    const open = w.ok('plan', w.ask('one'));
    assert.equal(open.outcome, 'held');
    assert.deepEqual(open.attempts, retry.attempts);
    const finished = w.end(retry, 'one');
    assert.equal(finished.outcome, 'complete');
    assert.deepEqual(finished.attempts[0], first.attempts[0]);
    assert.deepEqual(finished.attempts[1].result, clean);
  });

  it('rejects a build that changed during the run', (t) => {
    const w = clone(t);
    w.lock('acquire', 'one');
    const start = w.admit('one');
    symlinkSync(Buffer.from([0x2f, 0xff]), join(w.build, 'odd'));
    const ended = w.end(start, 'one');
    assert.equal(ended.outcome, 'incomplete');
    assert.deepEqual(ended.attempts[0].gaps, ['build changed']);
    assert.deepEqual(ended.attempts[0].result, clean);
  });

  it('holds a run its supervisor never finished, also after a torn write', (t) => {
    const w = clone(t);
    w.lock('acquire', 'one');
    const start = w.admit('one');
    const { key, attempt } = start;
    writeFileSync(join(w.store, `${key}.tmp`), '{"attempts":[{"state":"comp');
    w.lock('release', 'one');
    w.lock('acquire', 'two');
    assert.equal(w.admit('two').outcome, 'held');
    const late = w.call('finish', {
      key,
      attempt,
      owner: 'one',
      result: clean
    });
    assert.equal(late.status, 1);
    const saved = w.end(start, 'two');
    assert.equal(saved.outcome, 'incomplete');
    assert.deepEqual(saved.attempts[0].gaps, ['supervisor changed']);
    const retry = { attempt: 1, cleanup: 'clean' };
    const next = w.admit('two', { retry });
    assert.equal(next.outcome, 'start');
    assert.deepEqual(next.attempts[0].result, clean);
    writeFileSync(join(w.store, `${key}.json`), '{"attempts":');
    assert.equal(w.call('admit', w.ask('two', { key, retry })).status, 1);
  });

  it('keeps a replayed finding and leaves the build and the repository alone', (t) => {
    const w = clone(t);
    const sentinel = join(w.root, 'concurrent');
    writeFileSync(sentinel, 'other run\n');
    w.lock('acquire', 'one');
    const start = w.admit('one');
    const copy = join(w.root, 'copy');
    const replay = ['cancel', 'retry'];
    const observed = [1, 2].map(() => {
      cpSync(w.build, copy, { recursive: true });
      mkdirSync(join(copy, 'runs'));
      const run = spawnSync('node', ['trial.cjs', ...replay], {
        cwd: copy,
        encoding: 'utf8'
      });
      rmSync(copy, { recursive: true });
      return JSON.parse(run.stdout).records as number[];
    });
    assert.deepEqual(observed, [
      [1, 2],
      [1, 2]
    ]);
    const finding = {
      status: 'confirmed',
      expected: 'one record',
      actual: 'two records',
      replay
    };
    const ended = w.end(start, 'one', { findings: [finding] });
    assert.equal(ended.outcome, 'complete');
    assert.deepEqual(ended.attempts[0].result.findings, [finding]);
    assert.equal(readFileSync(sentinel, 'utf8'), 'other run\n');
    assert.deepEqual(readdirSync(w.build).sort(), ['mode', 'trial.cjs']);
    const status = spawnSync('git', ['status', '--porcelain'], {
      cwd: w.cwd,
      encoding: 'utf8'
    });
    assert.equal(status.stdout, '');
  });
});
