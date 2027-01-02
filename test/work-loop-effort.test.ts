import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';

const script = join(ROOT, 'scripts/work-loop.sh');
const worklock = join(ROOT, 'scripts/worklock.sh');
const issue = 'github:test/repo#1';
const first = '1797662521-1234-aabbccdd';
const second = '1797662521-1234-aabbccde';
const third = '1797662521-1234-aabbccdf';
const reviewer = 'codex:reviewer@medium';

function inClone(body: (dir: string) => void) {
  const dir = mkdtempSync(join(tmpdir(), 'work-loop-effort-'));
  try {
    execFileSync('git', ['init', '-q', dir]);
    body(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

function effort(dir: string, operation: string, input: object) {
  const result = spawnSync('sh', [script, 'effort', operation, issue], {
    cwd: dir,
    input: JSON.stringify(input),
    encoding: 'utf8'
  });
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}

function start(id: string, station = 'review', worker = reviewer) {
  return { id, station, worker, kind: 'start' };
}

test('only the active worker can spend a retry while its original action stays outstanding', () => {
  for (const [station, kind] of [
    ['implement', 'start'],
    ['review', 'start'],
    ['refine', 'attempt'],
    ['triage', 'start']
  ]) {
    inClone((dir) => {
      const active = { ...start(first, station), kind };
      const retry = {
        parent: first,
        actions: [{ ...start(second, station), kind: 'attempt' }]
      };
      assert.equal(
        effort(dir, 'reserve', {
          actions: [active],
          limits: { starts: 1, attempts: 2 },
          baseline: {
            counts: { starts: 0, attempts: 0 },
            evidence: 'new-issue-history'
          }
        }).decision,
        'reserved'
      );
      assert.equal(effort(dir, 'check', active).decision, 'reserved');
      assert.equal(effort(dir, 'reserve', retry).decision, 'stop');
      execFileSync('sh', [worklock, 'acquire', station + ':1', third], {
        cwd: dir
      });
      assert.equal(effort(dir, 'reserve', retry).decision, 'stop');
      execFileSync('sh', [worklock, 'release', station + ':1', third], {
        cwd: dir
      });
      execFileSync('sh', [worklock, 'acquire', station + ':1', first], {
        cwd: dir
      });
      assert.equal(
        effort(dir, 'reserve', { actions: retry.actions }).decision,
        'stop'
      );
      assert.equal(
        effort(dir, 'reserve', {
          ...retry,
          actions: [{ ...retry.actions[0], worker: 'claude:other@high' }]
        }).decision,
        'stop'
      );
      if (station === 'triage') {
        assert.equal(
          spawnSync('sh', [worklock, 'acquire', 'refine:1', third], {
            cwd: dir
          }).status,
          10
        );
      }
      const allowed = effort(dir, 'reserve', retry);
      assert.equal(allowed.decision, 'reserved');
      assert.deepEqual(allowed.entries, [
        { ...active, state: 'reserved' },
        { ...retry.actions[0], state: 'reserved', parent: first }
      ]);
      assert.equal(allowed.remaining.attempts, 0);
      assert.equal(allowed.remaining.starts, kind === 'start' ? 0 : 1);
      const settlement = {
        id: first,
        state: 'complete',
        proof: 'witnessed-exit'
      };
      assert.equal(effort(dir, 'finish', settlement).decision, 'stop');
      assert.equal(
        effort(dir, 'finish', {
          id: second,
          state: 'failed',
          proof: 'gate-failed'
        }).decision,
        'recorded'
      );
      const exhausted = effort(dir, 'reserve', {
        parent: first,
        retry: [second],
        actions: [{ ...retry.actions[0], id: third }]
      });
      assert.match(exhausted.reason, /attempts.*exhausted/);
      assert.equal(exhausted.entries[0].state, 'reserved');
      assert.equal(exhausted.entries[1].proof, 'gate-failed');
      assert.equal(effort(dir, 'finish', settlement).decision, 'recorded');
      execFileSync('sh', [worklock, 'release', station + ':1', first], {
        cwd: dir
      });
    });
  }
});

test('routine work reserves only the planned independent reviewer and discloses unknown history', () => {
  inClone((dir) => {
    const result = effort(dir, 'reserve', { actions: [start(first)] });
    assert.equal(result.decision, 'reserved');
    assert.deepEqual(result.entries, [{ ...start(first), state: 'reserved' }]);
    assert.deepEqual(result.prior, {});
    assert.deepEqual(result.remaining, {});
    assert.deepEqual(effort(dir, 'status', {}).entries, result.entries);
    effort(dir, 'finish', {
      id: first,
      state: 'complete',
      proof: 'witnessed-review'
    });
    const panel = effort(dir, 'reserve', {
      actions: [start(second), start(third)]
    });
    assert.match(panel.reason, /one independent reviewer/);
  });
});

test('competing stations cannot both reserve the last available start', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'work-loop-effort-race-'));
  try {
    execFileSync('git', ['init', '-q', dir]);
    function reserve(action: ReturnType<typeof start>) {
      return new Promise<boolean>((resolve, reject) => {
        const child = spawn('sh', [script, 'effort', 'reserve', issue], {
          cwd: dir
        });
        let output = '';
        let errors = '';
        child.stdout.setEncoding('utf8').on('data', (text: string) => {
          output += text;
        });
        child.stderr.setEncoding('utf8').on('data', (text: string) => {
          errors += text;
        });
        child.on('error', reject);
        child.on('close', (status) => {
          if (status === 0) {
            try {
              resolve(JSON.parse(output).decision === 'reserved');
            } catch (error) {
              reject(error);
            }
          } else if (
            status === 1 &&
            errors.includes('effort history changed')
          ) {
            resolve(false);
          } else {
            reject(new Error(errors));
          }
        });
        child.stdin.end(
          JSON.stringify({
            actions: [action],
            limits: { starts: 1 },
            baseline: { counts: { starts: 0 }, evidence: 'new-issue-history' }
          })
        );
      });
    }
    const reservations = await Promise.all([
      reserve(start(first, 'implement')),
      reserve(start(second, 'review'))
    ]);
    assert.equal(reservations.filter(Boolean).length, 1);
    assert.equal(effort(dir, 'status', {}).entries.length, 1);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test('a disputed point can use the configured refinement pair only within its authorization', () => {
  inClone((dir) => {
    const pair = [
      start(first, 'refine', 'codex:worker1@high'),
      start(second, 'refine', 'claude:worker2@high')
    ];
    const specialist = { ...pair[1], extra: true };
    const missingQuestion = effort(dir, 'reserve', {
      actions: [pair[0], specialist]
    });
    assert.match(missingQuestion.reason, /question/);
    assert.deepEqual(missingQuestion.entries, []);
    const actions = [
      pair[0],
      {
        ...specialist,
        question: 'Does the disputed migration preserve old data?'
      }
    ];
    const request = {
      actions,
      baseline: { counts: { starts: 0 }, evidence: 'new-issue-history' }
    };
    const short = effort(dir, 'reserve', { ...request, limits: { starts: 1 } });
    assert.equal(short.decision, 'stop');
    assert.deepEqual(short.entries, []);
    const allowed = effort(dir, 'reserve', {
      ...request,
      renewal: { id: 'human-approval-1', limits: { starts: 2 } }
    });
    assert.equal(allowed.decision, 'reserved');
    assert.equal(allowed.remaining.starts, 0);
    assert.deepEqual(
      allowed.entries.map((entry: { id: string }) => entry.id),
      [first, second]
    );
  });
});

test('a model restriction stays with the issue and checks the actual worker without substitution', () => {
  inClone((dir) => {
    const invalid = effort(dir, 'reserve', {
      actions: [start(first, 'review', 'codex:reviewer@high')],
      models: [reviewer]
    });
    assert.match(invalid.reason, /model.*effort/);
    assert.equal(
      effort(dir, 'reserve', {
        actions: [start(first, 'review', 'claude:reviewer@medium')]
      }).decision,
      'stop'
    );
    assert.equal(
      effort(dir, 'reserve', { actions: [start(first)] }).decision,
      'reserved'
    );
    assert.equal(
      effort(dir, 'check', {
        ...start(first),
        worker: 'claude:reviewer@medium'
      }).decision,
      'stop'
    );
    assert.equal(effort(dir, 'check', start(first)).decision, 'reserved');
  });
});

test('a pending or failed attempt consumes a start across worktrees and restarted batches', () => {
  inClone((dir) => {
    const linked = join(dir, 'linked');
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Test',
        '-c',
        'user.email=test@example.com',
        'commit',
        '--allow-empty',
        '-qm',
        'init'
      ],
      { cwd: dir }
    );
    execFileSync('git', ['worktree', 'add', '-qb', 'worker', linked], {
      cwd: dir
    });
    const request = {
      actions: [start(first, 'implement')],
      baseline: { counts: { starts: 1 }, evidence: 'verified-before-ledger' },
      limits: { starts: 2 }
    };
    assert.equal(effort(dir, 'reserve', request).remaining.starts, 0);
    const pending = effort(linked, 'reserve', {
      actions: [start(second, 'implement')]
    });
    assert.equal(pending.decision, 'stop');
    assert.equal(pending.remaining.starts, 0);
    effort(dir, 'finish', {
      id: first,
      state: 'failed',
      proof: 'witnessed-launch-error'
    });
    const restarted = effort(linked, 'reserve', {
      actions: [start(second, 'implement')],
      retry: [first]
    });
    assert.match(restarted.reason, /starts/);
    assert.deepEqual(restarted.entries, [
      {
        ...start(first, 'implement'),
        state: 'failed',
        proof: 'witnessed-launch-error'
      }
    ]);
  });
});

test('exhaustion and unknown costs stop reservations with evidence', () => {
  inClone((dir) => {
    const unknown = effort(dir, 'reserve', {
      actions: [start(first)],
      limits: { starts: 1 }
    });
    assert.match(unknown.reason, /prior.*starts.*unknown/);
    assert.equal(unknown.remaining.starts, null);
    const reserved = effort(dir, 'reserve', {
      actions: [start(first)],
      baseline: {
        counts: { starts: 0 },
        evidence: 'verified-before-first-attempt'
      }
    });
    assert.equal(reserved.decision, 'reserved');
    effort(dir, 'finish', {
      id: first,
      state: 'complete',
      proof: 'independent-verdict'
    });
    const exhausted = effort(dir, 'reserve', { actions: [start(second)] });
    assert.equal(exhausted.decision, 'stop');
    assert.equal(exhausted.remaining.starts, 0);
    assert.equal(exhausted.entries[0].proof, 'independent-verdict');
    const cost = effort(dir, 'reserve', {
      actions: [start(third)],
      limits: { dollars: 1.25 }
    });
    assert.match(cost.unknown.join(' '), /dollars/);
    assert.equal(cost.remaining.dollars, null);
  });
});

test('a refinement coordinator reserves both starts and retains its own attempt across phases', () => {
  inClone((dir) => {
    const coordinator = { ...start(first, 'refine'), kind: 'attempt' };
    const pair = [start(second, 'refine'), start(third, 'refine')];
    const result = effort(dir, 'reserve', {
      actions: [coordinator, ...pair],
      coordinator: first
    });
    assert.equal(result.decision, 'reserved');
    assert.deepEqual(
      result.entries.slice(1).map((entry: { parent: string }) => entry.parent),
      [first, first]
    );
    const settlement = {
      id: first,
      state: 'complete',
      proof: 'witnessed-exit'
    };
    assert.match(effort(dir, 'finish', settlement).reason, /reconciliation/);
    effort(dir, 'finish', {
      id: second,
      state: 'complete',
      proof: 'witnessed-exit'
    });
    effort(dir, 'finish', {
      id: third,
      state: 'noStart',
      proof: 'launcher-never-called'
    });
    execFileSync('sh', [worklock, 'acquire', 'refine:1', first], { cwd: dir });
    const next = start('1797662521-1234-aabbcce0', 'refine');
    assert.equal(
      effort(dir, 'reserve', { actions: [next], parent: first }).decision,
      'reserved'
    );
    effort(dir, 'finish', {
      id: next.id,
      state: 'indeterminate',
      proof: 'lost-worker-observation'
    });
    assert.match(effort(dir, 'finish', settlement).reason, /reconciliation/);
    execFileSync('sh', [worklock, 'release', 'refine:1', first], { cwd: dir });
  });
});

test('tracker round evidence blocks a new hand-off while allowing review of the last entry', () => {
  inClone((dir) => {
    const limits = { rounds: 2 };
    assert.match(
      effort(dir, 'reserve', { actions: [start(first, 'implement')], limits })
        .reason,
      /rounds.*unknown/
    );
    const rounds = { used: 2, next: 1, evidence: 'tracker-entry-history' };
    const implementation = effort(dir, 'reserve', {
      actions: [start(first, 'implement')],
      rounds
    });
    assert.match(implementation.reason, /rounds.*exhausted/);
    const review = effort(dir, 'reserve', {
      actions: [start(second)],
      rounds: { ...rounds, next: 0 }
    });
    assert.equal(review.decision, 'reserved');
    assert.equal(review.remaining.rounds, 0);
  });
});

test('retry IDs alone cannot replay a failed attempt or reuse evidence after restart', () => {
  inClone((dir) => {
    const fail = (id: string) =>
      effort(dir, 'finish', { id, state: 'failed', proof: 'red gate' });
    const retry = (id: string, prior: string, progress?: string) =>
      effort(dir, 'reserve', {
        actions: [start(id)],
        retry: [prior],
        progress
      });
    effort(dir, 'reserve', { actions: [start(first)] });
    fail(first);
    for (const evidence of [undefined, ' ', 'red gate']) {
      assert.equal(retry(second, first, evidence).decision, 'stop');
    }
    assert.equal(retry(second, first, 'fixed lockfile').decision, 'reserved');
    fail(second);
    assert.equal(retry(third, second, 'fixed lockfile').decision, 'stop');
    assert.equal(
      retry(third, second, 'restored missing input').decision,
      'reserved'
    );
  });
});
