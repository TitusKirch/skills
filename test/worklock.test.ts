// The work loops' lock, run for real: scripts/worklock.sh in throwaway git repositories.
//
// Everything the loops promise about mutual exclusion inside one checkout rests on this
// script, and an unattended client refuses the same steps written out as a recipe — so the
// script is what ships, and this is what holds it to the spec: one winner per lock, a
// release only by the run that took it, one judgement for one age, and never a removal of a
// lock somebody else holds.

import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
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
import { ROOT } from './helpers.ts';

const SCRIPT = join(ROOT, 'scripts', 'worklock.sh');
const HOUR = 3600;

/** A fresh repository with one commit. */
function makeRepo(): string {
  const dir = mkdtempSync(join(tmpdir(), 'worklock-'));
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: dir, stdio: 'pipe', encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@example.invalid',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'init'
  );
  return dir;
}

/** …and one that is removed when the test is done. */
function repo<T>(use: (dir: string) => T): T {
  const dir = makeRepo();
  try {
    return use(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

interface Said {
  status: number | null;
  verdict: string;
  out: string;
  err: string;
}

/** One call of the script in `cwd`, under `shell`. */
function lock(
  cwd: string,
  args: string[],
  env: Record<string, string> = {},
  shell = 'sh'
): Said {
  const done = spawnSync(shell, [SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, WORKLOCK_STALE_AFTER: '', ...env }
  });
  return {
    status: done.status,
    verdict: done.stdout.split('\n')[0] ?? '',
    out: done.stdout,
    err: done.stderr
  };
}

const lockDir = (dir: string, ...rest: string[]) =>
  join(dir, '.git', 'tituskirch-skills', 'work', ...rest);

/** Plant a lock as another run left it, its record `age` seconds old. */
function planted(
  dir: string,
  rest: string[],
  age: number | null,
  record?: string
): string {
  const path = lockDir(dir, ...rest);
  mkdirSync(path, { recursive: true });
  if (record !== undefined) writeFileSync(join(path, 'owner'), record);
  else if (age !== null)
    writeFileSync(
      join(path, 'owner'),
      `host=elsewhere\nrun=other-run\nissue=42\nrefreshed=${Math.floor(Date.now() / 1000) - age}\n`
    );
  return path;
}

describe('one run holds a lock, and only that run gives it back', () => {
  it('acquire, a second run held off, heartbeat and release by the owner only', () => {
    repo((dir) => {
      const mine = lock(dir, ['acquire', 'implement:42', 'run-a']);
      assert.deepEqual([mine.status, mine.verdict], [0, 'acquired']);
      const record = readFileSync(
        join(lockDir(dir, 'implement', '42.lock'), 'owner'),
        'utf8'
      );
      assert.match(record, /^host=.+\nrun=run-a\nissue=42\nrefreshed=\d+\n$/);

      const other = lock(dir, ['acquire', 'implement:42', 'run-b']);
      assert.deepEqual([other.status, other.verdict], [10, 'held']);
      assert.match(other.out, /\nrun=run-a\n/);

      assert.deepEqual(
        [lock(dir, ['heartbeat', 'implement:42', 'run-b']).status],
        [12]
      );
      assert.deepEqual(
        [lock(dir, ['release', 'implement:42', 'run-b']).status],
        [12]
      );
      assert.ok(
        existsSync(lockDir(dir, 'implement', '42.lock')),
        'a foreign release removed the lock'
      );

      assert.equal(
        lock(dir, ['heartbeat', 'implement:42', 'run-a']).verdict,
        'refreshed'
      );
      assert.equal(
        lock(dir, ['release', 'implement:42', 'run-a']).verdict,
        'released'
      );
      assert.ok(!existsSync(lockDir(dir, 'implement', '42.lock')));
      assert.deepEqual(
        [
          lock(dir, ['judge', 'implement:42']).status,
          lock(dir, ['judge', 'implement:42']).verdict
        ],
        [0, 'free']
      );
    });
  });

  it('the same run acquiring again keeps its lock — a repeated step, not a second run', () => {
    repo((dir) => {
      lock(dir, ['acquire', 'implement', 'run-a']);
      const again = lock(dir, ['acquire', 'implement', 'run-a']);
      assert.deepEqual([again.status, again.verdict], [0, 'acquired']);
    });
  });

  it('of eight runs that reach for one lock at once, exactly one gets it', async () => {
    const dir = makeRepo();
    try {
      const codes = await Promise.all(
        Array.from(
          { length: 8 },
          (_, n) =>
            new Promise<number | null>((done) => {
              const child = spawn(
                'sh',
                [SCRIPT, 'acquire', 'review:7', `run-${n}`],
                {
                  cwd: dir,
                  stdio: 'ignore',
                  env: { ...process.env, WORKLOCK_STALE_AFTER: '' }
                }
              );
              child.on('close', done);
            })
        )
      );
      assert.equal(
        codes.filter((code) => code === 0).length,
        1,
        JSON.stringify(codes)
      );
      assert.equal(
        codes.filter((code) => code === 10).length,
        7,
        JSON.stringify(codes)
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('a heartbeat on the tree lock can name the issue the drain is on', () => {
    repo((dir) => {
      lock(dir, ['acquire', 'tree', 'run-a']);
      lock(dir, ['heartbeat', 'tree', 'run-a', '57']);
      const record = readFileSync(
        join(dir, '.git', 'tituskirch-skills', 'work', 'tree.lock', 'owner'),
        'utf8'
      );
      assert.match(record, /\nissue=57\n/);
      // …and a heartbeat that names none keeps it.
      lock(dir, ['heartbeat', 'tree', 'run-a']);
      assert.match(
        readFileSync(
          join(dir, '.git', 'tituskirch-skills', 'work', 'tree.lock', 'owner'),
          'utf8'
        ),
        /\nissue=57\n/
      );
    });
  });
});

describe('a held lock gets one judgement, and the same one twice', () => {
  it('one hour old is held, five hours old is orphaned — under the default of four', () => {
    repo((dir) => {
      planted(dir, ['implement', '42.lock'], HOUR);
      assert.deepEqual(
        [
          lock(dir, ['judge', 'implement:42']).status,
          lock(dir, ['judge', 'implement:42']).verdict
        ],
        [10, 'held']
      );
    });
    repo((dir) => {
      planted(dir, ['implement', '42.lock'], 5 * HOUR);
      const first = lock(dir, ['judge', 'implement:42']);
      assert.deepEqual([first.status, first.verdict], [11, 'orphaned']);
      assert.match(first.out, /\nremove=rm -rf '/);
      const second = lock(dir, ['judge', 'implement:42']);
      assert.deepEqual(
        [second.status, second.verdict],
        [first.status, first.verdict]
      );
    });
  });

  it('the window follows work.lock.staleAfter of the repo, and the override', () => {
    repo((dir) => {
      planted(dir, ['implement.lock'], HOUR);
      assert.equal(
        lock(dir, ['judge', 'implement'], { WORKLOCK_STALE_AFTER: '1800' })
          .verdict,
        'orphaned'
      );
      assert.equal(
        lock(dir, ['judge', 'implement'], { WORKLOCK_STALE_AFTER: 'soon' })
          .verdict,
        'held'
      );
      writeFileSync(
        join(dir, '.tituskirch-skills.json'),
        JSON.stringify({ work: { lock: { staleAfter: 1800 } } })
      );
      const read = lock(dir, ['judge', 'implement']);
      assert.equal(read.verdict, 'orphaned', read.out);
      assert.match(read.out, /\nwindow=1800\n/);
    });
  });

  it('a record it cannot parse is a live holder, never an orphan', () => {
    repo((dir) => {
      planted(dir, ['review', '9.lock'], null, 'host=h\nrun=r\n');
      assert.equal(lock(dir, ['judge', 'review:9']).verdict, 'held');
    });
    repo((dir) => {
      planted(dir, ['review', '9.lock'], null, 'refreshed=yesterday\n');
      assert.equal(lock(dir, ['judge', 'review:9']).verdict, 'held');
    });
  });

  it("no record yet falls back to the lock directory's own age", () => {
    repo((dir) => {
      const path = planted(dir, ['store.lock'], null);
      assert.equal(lock(dir, ['judge', 'store']).verdict, 'held');
      const old = new Date(Date.now() - 5 * HOUR * 1000);
      utimesSync(path, old, old);
      assert.equal(lock(dir, ['judge', 'store']).verdict, 'orphaned');
    });
  });

  it('an orphaned lock is reported, never taken over and never removed', () => {
    repo((dir) => {
      const path = planted(dir, ['implement', '42.lock'], 9 * HOUR);
      const tried = lock(dir, ['acquire', 'implement:42', 'run-new']);
      assert.deepEqual([tried.status, tried.verdict], [11, 'orphaned']);
      assert.match(
        readFileSync(join(path, 'owner'), 'utf8'),
        /\nrun=other-run\n/
      );
      assert.equal(
        lock(dir, ['release', 'implement:42', 'run-new']).status,
        12
      );
      assert.ok(existsSync(path));
    });
  });
});

describe('a lock is named, and the name decides where it lives', () => {
  it('an issue lock without an issue is refused before anything is created', () => {
    repo((dir) => {
      for (const name of ['implement:', 'review:.', 'implement:..']) {
        const refused = lock(dir, ['acquire', name, 'run-a']);
        assert.equal(refused.status, 2, name);
        assert.match(refused.err, /needs an issue ref/);
      }
      assert.ok(!existsSync(lockDir(dir, 'implement')));
      assert.ok(!existsSync(lockDir(dir, 'review')));
    });
  });

  it('a refinement lock is an issue lock of its own, beside the two loops', () => {
    repo((dir) => {
      assert.equal(
        lock(dir, ['acquire', 'refine:42', 'run-a']).verdict,
        'acquired'
      );
      assert.ok(existsSync(lockDir(dir, 'refine', '42.lock')));
      assert.equal(lock(dir, ['acquire', 'refine:42', 'run-b']).status, 10);
      assert.equal(
        lock(dir, ['acquire', 'implement:42', 'run-b']).verdict,
        'acquired'
      );
      assert.equal(lock(dir, ['acquire', 'refine:', 'run-c']).status, 2);
      assert.equal(
        lock(dir, ['release', 'refine:42', 'run-a']).verdict,
        'released'
      );
      assert.equal(lock(dir, ['judge', 'refine:42']).verdict, 'free');
    });
  });

  it('the refinement drain has a lock of its own, apart from its issue locks and the two loops', () => {
    repo((dir) => {
      assert.equal(
        lock(dir, ['acquire', 'refine', 'run-a']).verdict,
        'acquired'
      );
      assert.ok(existsSync(lockDir(dir, 'refine.lock')));
      assert.equal(lock(dir, ['acquire', 'refine', 'run-b']).status, 10);
      for (const other of ['refine:42', 'implement', 'review'])
        assert.equal(
          lock(dir, ['acquire', other, 'run-b']).verdict,
          'acquired',
          other
        );
      assert.equal(
        lock(dir, ['release', 'refine', 'run-a']).verdict,
        'released'
      );
      assert.equal(lock(dir, ['judge', 'refine']).verdict, 'free');
      assert.equal(lock(dir, ['judge', 'refine:42']).status, 10);
    });
  });

  it('a ref is made path-safe, so it can never climb out of its directory', () => {
    repo((dir) => {
      assert.equal(
        lock(dir, ['acquire', 'implement:ABC-42', 'run-a']).verdict,
        'acquired'
      );
      assert.ok(existsSync(lockDir(dir, 'implement', 'ABC-42.lock')));
      assert.equal(
        lock(dir, ['acquire', 'implement:../../x y', 'run-a']).verdict,
        'acquired'
      );
      assert.ok(existsSync(lockDir(dir, 'implement', '.._.._x_y.lock')));
    });
  });

  it('the tree lock belongs to one working tree, an issue lock to the whole checkout', () => {
    repo((dir) => {
      const second = `${dir}-wt`;
      try {
        execFileSync('git', ['worktree', 'add', '-q', '--detach', second], {
          cwd: dir,
          stdio: 'pipe'
        });
        assert.equal(
          lock(dir, ['acquire', 'tree', 'run-a']).verdict,
          'acquired'
        );
        assert.equal(
          lock(second, ['acquire', 'tree', 'run-b']).verdict,
          'acquired'
        );
        assert.equal(
          lock(dir, ['acquire', 'implement:42', 'run-a']).verdict,
          'acquired'
        );
        assert.equal(
          lock(second, ['acquire', 'implement:42', 'run-b']).verdict,
          'held'
        );
        assert.equal(
          lock(second, ['acquire', 'store', 'run-b']).verdict,
          'acquired'
        );
        assert.equal(lock(dir, ['acquire', 'store', 'run-a']).verdict, 'held');
      } finally {
        rmSync(second, { recursive: true, force: true });
      }
    });
  });

  it('taking a drain lock retires the old loose lock of an earlier copy', () => {
    repo((dir) => {
      writeFileSync(join(dir, '.git', 'implement.lock'), '');
      writeFileSync(join(dir, '.git', 'tituskirch-work-review-queue.lock'), '');
      lock(dir, ['acquire', 'implement', 'run-a']);
      lock(dir, ['acquire', 'review', 'run-a']);
      assert.ok(!existsSync(join(dir, '.git', 'implement.lock')));
      assert.ok(
        !existsSync(join(dir, '.git', 'tituskirch-work-review-queue.lock'))
      );
    });
  });

  it('a call it cannot serve is exit 2, with the usage', () => {
    repo((dir) => {
      for (const args of [
        [],
        ['take', 'implement', 'r'],
        ['acquire', 'everything', 'r'],
        ['acquire', 'implement'],
        ['release', 'tree']
      ]) {
        const bad = lock(dir, args);
        assert.equal(bad.status, 2, JSON.stringify(args));
      }
    });
    const outside = mkdtempSync(join(tmpdir(), 'worklock-nogit-'));
    try {
      const nowhere = lock(outside, ['judge', 'implement']);
      assert.equal(nowhere.status, 2);
      assert.match(nowhere.err, /not inside a git repository/);
    } finally {
      rmSync(outside, { recursive: true, force: true });
    }
  });

  it('a run id is new every time', () => {
    repo((dir) => {
      const ids = new Set(
        Array.from({ length: 5 }, () => lock(dir, ['id']).verdict)
      );
      assert.equal(ids.size, 5);
      for (const id of ids) assert.match(id, /^\d+-\d+-[0-9a-f]{8}$/);
    });
  });
});

describe('the script runs under the shells a skill meets', () => {
  const shells = ['dash', 'bash', 'busybox'].filter(
    (shell) =>
      spawnSync('sh', ['-c', `command -v ${shell}`], { encoding: 'utf8' })
        .status === 0
  );

  for (const shell of shells) {
    it(`${shell}: the whole life of a lock`, () => {
      repo((dir) => {
        const run = (args: string[]) =>
          shell === 'busybox'
            ? (() => {
                const done = spawnSync('busybox', ['sh', SCRIPT, ...args], {
                  cwd: dir,
                  encoding: 'utf8',
                  env: { ...process.env, WORKLOCK_STALE_AFTER: '' }
                });
                return {
                  status: done.status,
                  verdict: done.stdout.split('\n')[0] ?? ''
                };
              })()
            : lock(dir, args, {}, shell);
        assert.equal(
          run(['acquire', 'implement:42', 'run-a']).verdict,
          'acquired'
        );
        assert.equal(run(['acquire', 'implement:42', 'run-b']).status, 10);
        assert.equal(
          run(['heartbeat', 'implement:42', 'run-a']).verdict,
          'refreshed'
        );
        assert.equal(run(['release', 'implement:42', 'run-b']).status, 12);
        assert.equal(
          run(['release', 'implement:42', 'run-a']).verdict,
          'released'
        );
        assert.equal(run(['judge', 'implement:42']).verdict, 'free');
      });
    });
  }
});
