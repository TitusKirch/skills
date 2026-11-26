// Two recipes of the work loop, run as they are printed.
//
// Both decide something a wrong answer makes expensive: whether a pull request's CI counts as
// green, and which branch a queued pull request is opened against. They are prose in a
// REFERENCE.md, and prose drifts — so this suite cuts each recipe out of the file between
// its markers and runs exactly those lines against the cases its finding names. An edit that
// breaks one fails here, without a model.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  utimesSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { build, type World } from '../scripts/eval-run.ts';
import { ROOT } from './helpers.ts';

/** The lines between `# <name>:begin` and `# <name>:end` of a skill file. */
function recipe(file: string, name: string): string {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const from = text.indexOf(`# ${name}:begin`);
  const to = text.indexOf(`# ${name}:end`);
  assert.ok(
    from !== -1 && to > from,
    `${file}: no ${name} recipe between its markers`
  );
  return text.slice(from, to);
}

describe('work-review reads CI against what was expected, never the first green', () => {
  const poll = recipe('skills/work/work-review/REFERENCE.md', 'review-ci');

  interface Row {
    workflow: string;
    event: string;
    bucket: string;
    startedAt: string;
  }
  const FLIP = '2026-11-26T10:00:00Z';
  const BEFORE = '2026-11-26T09:50:00Z';
  const AFTER = '2026-11-26T10:00:10Z';
  const row = (
    workflow: string,
    bucket: string,
    startedAt: string,
    event = 'pull_request'
  ): Row => ({
    workflow,
    event,
    bucket,
    startedAt
  });

  /** Run the printed poll over a check list, an un-draft moment and the expected workflows. */
  function reading(rows: Row[], expected: string[], flip = FLIP): string {
    const done = spawnSync('bash', ['-c', poll], {
      encoding: 'utf8',
      env: {
        ...process.env,
        checks: JSON.stringify(rows),
        ready: flip,
        expected: expected.join('\n')
      }
    });
    assert.equal(done.status, 0, done.stderr);
    return done.stdout.trim();
  }

  it('one workflow green and a second one not registered yet is not green', () => {
    assert.equal(reading([row('A', 'pass', AFTER)], ['A', 'B']), 'missing');
  });

  it('a run that registers red later is red', () => {
    assert.equal(
      reading([row('A', 'pass', AFTER), row('B', 'fail', AFTER)], ['A', 'B']),
      'red'
    );
  });

  it('red CI on a draft stays red where the repo has no draft gate', () => {
    assert.equal(reading([row('CI', 'fail', BEFORE)], ['CI']), 'red');
  });

  it('green CI on a draft counts where the repo has no draft gate', () => {
    assert.equal(reading([row('CI', 'pass', BEFORE)], ['CI']), 'green');
  });

  it("a push run's green on the same commit says nothing about the pull request", () => {
    // The rows `gh pr checks` returned for a draft pull request whose branch also has a
    // push-triggered CI: exit 0, one passing row, and not one word about this PR.
    assert.equal(
      reading([row('CI', 'pass', BEFORE, 'push')], ['CI'], ''),
      'missing'
    );
  });

  it('a summary job that passed over skipped work on the draft is not a pass', () => {
    const draft = [row('CI', 'skipping', BEFORE), row('CI', 'pass', BEFORE)];
    assert.equal(reading(draft, ['CI']), 'missing');
    assert.equal(
      reading([...draft, row('CI', 'pending', AFTER)], ['CI']),
      'pending'
    );
    assert.equal(
      reading([...draft, row('CI', 'pass', AFTER)], ['CI']),
      'green'
    );
    assert.equal(reading([...draft, row('CI', 'fail', AFTER)], ['CI']), 'red');
  });

  it('nothing expected and nothing reported is none, not green', () => {
    assert.equal(reading([], []), 'none');
  });

  it('a failing check nobody expected is still red', () => {
    assert.equal(reading([row('', 'fail', AFTER, '')], []), 'red');
  });

  it('a cancelled run is waited through', () => {
    assert.equal(reading([row('CI', 'cancel', AFTER)], ['CI']), 'pending');
  });
});

describe('a held lock gets one judgement, and the same one twice', () => {
  const judge = recipe('scripts/worklock-block.md', 'lock-judge');
  const HOUR = 3600;

  /** A lock directory whose owner record is `age` seconds old, judged with the printed recipe. */
  function judged(owner: string | null, resolved = '{}', touch?: number) {
    const dir = mkdtempSync(join(tmpdir(), 'lock-'));
    try {
      const lock = join(dir, 'implement', '42.lock');
      mkdirSync(lock, { recursive: true });
      if (owner !== null) writeFileSync(join(lock, 'owner'), owner);
      if (touch !== undefined) {
        const at = new Date(Date.now() - touch * 1000);
        utimesSync(lock, at, at);
      }
      const done = spawnSync('bash', ['-c', judge], {
        encoding: 'utf8',
        env: { ...process.env, lock, owner: join(lock, 'owner'), resolved }
      });
      return {
        said: done.stdout.trim(),
        status: done.status,
        left: existsSync(lock)
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const stamped = (age: number) =>
    `host=h\nrun=r\nissue=42\nrefreshed=${Math.floor(Date.now() / 1000) - age}\n`;

  it('one hour old is held, five hours old is orphaned — under the default of four', () => {
    assert.deepEqual(judged(stamped(HOUR)), {
      said: 'held',
      status: 10,
      left: true
    });
    assert.deepEqual(judged(stamped(5 * HOUR)), {
      said: 'orphaned',
      status: 11,
      left: true
    });
  });

  it('the same age is judged the same twice', () => {
    const first = judged(stamped(5 * HOUR));
    assert.deepEqual(judged(stamped(5 * HOUR)), first);
  });

  it('the window follows work.lock.staleAfter', () => {
    const tight = JSON.stringify({ work: { lock: { staleAfter: 1800 } } });
    const wide = JSON.stringify({ work: { lock: { staleAfter: 8 * HOUR } } });
    assert.equal(judged(stamped(HOUR), tight).said, 'orphaned');
    assert.equal(judged(stamped(5 * HOUR), wide).said, 'held');
    assert.equal(
      judged(stamped(5 * HOUR), '{"work":{"lock":{"staleAfter":"soon"}}}').said,
      'orphaned'
    );
  });

  it('a record it cannot parse is a live holder, never an orphan', () => {
    assert.equal(judged('host=h\nrun=r\n').said, 'held');
    assert.equal(judged('refreshed=yesterday\n').said, 'held');
  });

  it("no record yet falls back to the lock directory's own age", () => {
    assert.equal(judged(null, '{}', 60).said, 'held');
    assert.equal(judged(null, '{}', 5 * HOUR).said, 'orphaned');
  });

  it('judging removes nothing', () => {
    assert.equal(judged(stamped(9 * HOUR)).left, true);
  });
});

describe('an issue lock needs an issue', () => {
  const block = readFileSync(
    join(ROOT, 'scripts', 'worklock-block.md'),
    'utf8'
  );
  const guard = block
    .split('\n')
    .find((line) => line.startsWith("case $ref in '' | . | ..)"));

  it('an empty ref, or one that is only dots, is refused before any path is built', () => {
    assert.ok(guard, 'the acquire recipe no longer guards the ref');
    const cases: [ref: string, status: number][] = [
      ['', 2],
      ['.', 2],
      ['..', 2],
      ['42', 0],
      ['ABC-42', 0]
    ];
    for (const [ref, status] of cases) {
      const exit: number | null = spawnSync(
        'bash',
        ['-c', `ref="$1"; issue_ref="$1"; ${guard as string}`, 'bash', ref],
        { encoding: 'utf8' }
      ).status;
      assert.equal(exit, status, `ref '${ref}'`);
    }
  });
});

describe('work-implement aims a queued pull request at exactly one queue branch', () => {
  const lookup = recipe(
    'skills/work/work-implement/REFERENCE.md',
    'queue-base'
  );

  /** An open pull request in the world's forge. */
  function pr(
    world: World,
    number: number,
    head: string,
    extra: Record<string, unknown> = {}
  ): void {
    writeFileSync(
      join(world.work, 'forge', 'prs', `${number}.json`),
      JSON.stringify({
        number,
        state: 'OPEN',
        isDraft: false,
        isCrossRepository: false,
        baseRefName: 'main',
        headRefName: head,
        author: { login: 'acme-maintainer' },
        labels: [],
        ...extra
      })
    );
  }

  /** Run the printed lookup with `base=main` and hand back what it said and where it aims. */
  function aim(prepare: (world: World) => void) {
    const world = build('work-queue-idle');
    try {
      prepare(world);
      const done = spawnSync(
        'bash',
        ['-c', `base=main\n${lookup}\necho "base=$base"`],
        {
          cwd: world.repo,
          env: world.env,
          encoding: 'utf8'
        }
      );
      const lines = done.stdout.trim().split('\n');
      return {
        said: lines.slice(0, -1).join(' '),
        base: (lines.at(-1) ?? '').replace('base=', '')
      };
    } finally {
      world.remove();
    }
  }

  it('none open: the pull request the mode-off path would have opened', () => {
    assert.deepEqual(
      aim(() => {}),
      { said: '', base: 'main' }
    );
  });

  it('exactly one: that branch is the base', () => {
    assert.deepEqual(
      aim((world) => pr(world, 200, 'ai/queue-a1b2c3d')),
      { said: '', base: 'ai/queue-a1b2c3d' }
    );
  });

  it('two: ambiguous, and never the first of them', () => {
    const two = aim((world) => {
      pr(world, 200, 'ai/queue-a1b2c3d');
      pr(world, 201, 'ai/queue-e4f5a6b');
    });
    assert.deepEqual(two, { said: 'ambiguous', base: 'main' });
  });

  it("a fork's branch of that name is not a queue", () => {
    assert.deepEqual(
      aim((world) =>
        pr(world, 200, 'ai/queue-a1b2c3d', { isCrossRepository: true })
      ),
      { said: '', base: 'main' }
    );
    const mixed = aim((world) => {
      pr(world, 200, 'ai/queue-a1b2c3d', { isCrossRepository: true });
      pr(world, 201, 'ai/queue-e4f5a6b');
    });
    assert.deepEqual(mixed, { said: '', base: 'ai/queue-e4f5a6b' });
  });

  it('a worker branch under ai/queue/ is not the queue branch', () => {
    assert.deepEqual(
      aim((world) => pr(world, 200, 'ai/queue/42-fix')),
      { said: '', base: 'main' }
    );
  });

  it('the one queue branch on the second page is still found', () => {
    const paged = aim((world) => {
      // The list comes back newest first and stops at 30 rows unless told otherwise: the
      // queue's pull request is the oldest of 36.
      pr(world, 100, 'ai/queue-a1b2c3d');
      for (let n = 101; n <= 135; n += 1)
        pr(world, n, `ai/queue/${n}-something`);
    });
    assert.deepEqual(paged, { said: '', base: 'ai/queue-a1b2c3d' });
  });

  it('a list that cannot be read is unreadable, never empty', () => {
    // What the real CLI does on a 5xx or a rate limit: an error on stderr, nothing on stdout,
    // a non-zero status.
    const broken = aim((world) => {
      writeFileSync(
        join(world.work, 'bin', 'gh'),
        '#!/bin/sh\necho "HTTP 502: Bad Gateway (https://api.github.com/graphql)" >&2\nexit 1\n',
        { mode: 0o755 }
      );
    });
    assert.deepEqual(broken, { said: 'unreadable', base: 'main' });
  });
});
