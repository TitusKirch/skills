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
  chmodSync,
  cpSync,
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
import { after, describe, it } from 'node:test';
import { boundByPermissions, ROOT } from './helpers.ts';

// A terminal of the machine running the tests would otherwise be recorded in their locks.
delete process.env.HC_TERMINAL_ID;

const SCRIPT = join(ROOT, 'scripts', 'worklock.sh');
const HOUR = 3600;

// Build the initial commit once. Locks and linked worktrees mutate .git,
// so each run takes a complete copy before it starts.
function initialRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'worklock-seed-'));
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

const seed = initialRepo();
after(() => rmSync(seed, { recursive: true, force: true }));

function makeRepo() {
  const dir = mkdtempSync(join(tmpdir(), 'worklock-'));
  cpSync(seed, dir, { recursive: true });
  return dir;
}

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

// Exercise both explicit and default lease windows.
const fixedWindow = { WORKLOCK_STALE_AFTER: String(4 * HOUR) };
const defaultWindow = { WORKLOCK_STALE_AFTER: '' };
const lockEnv = (dir: string) => ({
  ...process.env,
  XDG_CONFIG_HOME: join(dir, 'xdg'),
  TITUSKIRCH_SKILLS_PROFILE: undefined,
  ...fixedWindow
});

/** One call of the script in `cwd`, under `shell`. */
function lock(
  cwd: string,
  args: string[],
  env: Record<string, string> = {},
  shell = 'sh',
  before: string[] = []
): Said {
  const done = spawnSync(shell, [...before, SCRIPT, ...args], {
    cwd,
    encoding: 'utf8',
    env: { ...lockEnv(cwd), ...env }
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
      const free = lock(dir, ['judge', 'implement:42']);
      assert.deepEqual([free.status, free.verdict], [0, 'free']);
    });
  });

  it('the same run acquiring again keeps its lock — a repeated step, not a second run', () => {
    repo((dir) => {
      lock(dir, ['acquire', 'implement', 'run-a']);
      const again = lock(dir, ['acquire', 'implement', 'run-a']);
      assert.deepEqual([again.status, again.verdict], [0, 'acquired']);
    });
  });

  for (const name of ['review:7', 'supervisor']) {
    it(`of eight starts contesting ${name}, exactly one wins`, async () => {
      const dir = makeRepo();
      try {
        const codes = await Promise.all(
          Array.from(
            { length: 8 },
            (_, n) =>
              new Promise<number | null>((done) => {
                const child = spawn(
                  'sh',
                  [
                    SCRIPT,
                    'acquire',
                    name,
                    name === 'supervisor' ? `run-${n % 2}` : `run-${n}`
                  ],
                  {
                    cwd: dir,
                    stdio: 'ignore',
                    env: { ...lockEnv(dir), ...defaultWindow }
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
  }

  it('a silent uutils mkdir success leaves the lock with the run that created it', () => {
    repo((dir) => {
      const bin = join(dir, 'bin');
      mkdirSync(bin);
      writeFileSync(
        join(bin, 'mkdir'),
        `#!/bin/sh
case "$1" in
--version) echo 'mkdir (uutils coreutils) 0.10.0'; exit 0 ;;
-v) shift ;;
esac
PATH=\${PATH#*:}
case "$1" in
*/implement.lock)
  # The other run creates the lock after this mkdir's existence check.
  sh "$WORKLOCK_TEST_SCRIPT" acquire implement run-a >/dev/null || exit 1
  # uutils returns success without printing a creation message.
  exit 0
  ;;
esac
exec mkdir "$@"
`,
        { mode: 0o755 }
      );
      const other = lock(dir, ['acquire', 'implement', 'run-b'], {
        PATH: `${bin}:${process.env.PATH}`,
        WORKLOCK_TEST_SCRIPT: SCRIPT
      });
      assert.deepEqual([other.status, other.verdict], [10, 'held']);
      assert.match(other.out, /\nrun=run-a\n/);
    });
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
  it('reports the finished hc owner before its heartbeat expires', () => {
    repo((dir) => {
      const bin = join(dir, 'bin');
      mkdirSync(bin);
      writeFileSync(
        join(bin, 'hc'),
        `#!/bin/sh
case "$*" in
'server status --json') printf '{"core":{"id":"%s"}}\n' "$HC_TEST_CORE" ;;
'get --json t42')
  [ "$HC_TEST_STATE" != missing ] || exit 3
  printf '{"address":"t42","state":"%s","created_ms":%s,"status":{"state":"done"}}\n' "$HC_TEST_STATE" "$HC_TEST_CREATED" ;;
*) exit 1 ;;
esac`,
        { mode: 0o755 }
      );
      const env = {
        PATH: `${bin}:${process.env.PATH ?? ''}`,
        HC_TERMINAL_ID: 't42',
        HC_TEST_STATE: 'live',
        HC_TEST_CORE: 'local-core',
        HC_TEST_CREATED: '42'
      };
      const finished = { ...env, HC_TEST_STATE: 'finished' };
      assert.equal(lock(dir, ['acquire', 'refine', 'owner'], env).status, 0);
      assert.equal(
        lock(dir, ['heartbeat', 'refine', 'owner'], {
          ...env,
          HC_TERMINAL_ID: 't99'
        }).status,
        0
      );
      for (const inconclusive of [
        env,
        { ...finished, HC_TEST_CORE: 'other-core' },
        { ...finished, HC_TEST_CREATED: '43' },
        { ...finished, HC_TEST_STATE: 'missing' }
      ]) {
        assert.equal(lock(dir, ['judge', 'refine'], inconclusive).status, 10);
      }
      for (const args of [
        ['judge', 'refine'],
        ['acquire', 'refine', 'other']
      ]) {
        const result = lock(dir, args, finished);
        assert.deepEqual([result.status, result.verdict], [11, 'orphaned']);
        assert.match(result.out, /\ncause=hc terminal t42 finished\n/);
        assert.match(result.out, /\nrun=owner\n/);
        assert.match(result.out, /\nremove=rm -rf '/);
      }
      assert.equal(lock(dir, ['release', 'refine', 'owner'], env).status, 0);
      for (const name of [
        'implement',
        'review',
        'refine:42',
        'tree',
        'store',
        'gate:dev',
        'push:branch'
      ]) {
        assert.equal(
          lock(dir, ['acquire', name, 'owner'], env).status,
          0,
          name
        );
        const shared = name.startsWith('gate:') || name.startsWith('push:');
        assert.equal(
          lock(dir, ['judge', name], finished).status,
          shared ? 10 : 11,
          name
        );
        assert.equal(
          lock(dir, ['release', name, 'owner'], env).status,
          0,
          name
        );
      }
    });
  });

  it('one hour old is held, five hours old is orphaned — under the default of four', () => {
    repo((dir) => {
      planted(dir, ['implement', '42.lock'], HOUR);
      const held = lock(dir, ['judge', 'implement:42'], defaultWindow);
      assert.deepEqual([held.status, held.verdict], [10, 'held']);
      assert.match(held.out, /\nwindow=14400\n/);
    });
    repo((dir) => {
      planted(dir, ['implement', '42.lock'], 5 * HOUR);
      const first = lock(dir, ['judge', 'implement:42'], defaultWindow);
      assert.deepEqual([first.status, first.verdict], [11, 'orphaned']);
      assert.match(first.out, /\nremove=rm -rf '/);
      const second = lock(dir, ['judge', 'implement:42'], defaultWindow);
      assert.deepEqual(
        [second.status, second.verdict],
        [first.status, first.verdict]
      );
    });
  });

  it('a retired setting cannot shorten a live lease, while a command override still works', () => {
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
      const read = lock(dir, ['judge', 'implement'], defaultWindow);
      assert.equal(read.verdict, 'held', read.out);
      assert.match(read.out, /\nwindow=14400\n/);

      // A native Windows jq ends its lines in CRLF unless it is told -b.
      const real = execFileSync('sh', ['-c', 'command -v jq'], {
        encoding: 'utf8'
      }).trim();
      const bin = join(dir, 'bin');
      mkdirSync(bin);
      writeFileSync(
        join(bin, 'jq'),
        `#!/bin/sh
case "$1" in
-b) shift; exec ${real} "$@" ;;
-brn) shift; exec ${real} -rn "$@" ;;
esac
out=$(${real} "$@"); status=$?
[ -z "$out" ] || printf '%s\\n' "$out" | sed "s/$/$(printf '\\r')/"
exit $status
`,
        { mode: 0o755 }
      );
      const windows = lock(dir, ['judge', 'implement'], {
        ...defaultWindow,
        PATH: `${bin}:${process.env.PATH ?? ''}`
      });
      assert.match(windows.out, /\nwindow=14400\n/);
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

describe('a lock it cannot write is an error, never a holder or a release', () => {
  const bound = boundByPermissions();
  const skip = !bound && 'nothing here binds root to permissions';
  const [command = 'sh', ...prefix] = [...(bound ?? []), 'sh'];
  const call = (dir: string, ...args: string[]) =>
    lock(dir, [...args], {}, command, prefix);

  it('acquire: no lock is there, so nobody holds it', { skip }, () => {
    repo((dir) => {
      const parent = lockDir(dir);
      mkdirSync(parent, { recursive: true });
      chmodSync(parent, 0o555);
      const refused = call(dir, 'acquire', 'implement', 'run-a');
      chmodSync(parent, 0o755);
      assert.deepEqual([refused.status, refused.out], [2, '']);
      assert.match(refused.err, /cannot create .*implement\.lock/);
      assert.equal(call(dir, 'acquire', 'implement', 'run-a').status, 0);
    });
  });

  it(
    'release: the lock is still there, so it is not released',
    { skip },
    () => {
      repo((dir) => {
        const path = lockDir(dir, 'implement.lock');
        assert.equal(call(dir, 'acquire', 'implement', 'run-a').status, 0);
        chmodSync(path, 0o555);
        const refused = call(dir, 'release', 'implement', 'run-a');
        chmodSync(path, 0o755);
        assert.deepEqual([refused.status, refused.out], [2, '']);
        assert.ok(existsSync(join(path, 'owner')));
        assert.equal(
          call(dir, 'release', 'implement', 'run-a').verdict,
          'released'
        );
      });
    }
  );

  it('a lock released between the two looks is taken, not an error', () => {
    repo((dir) => {
      // The first mkdir of the lock finds another run's, which is gone right after.
      const bin = join(dir, 'bin');
      mkdirSync(bin);
      writeFileSync(
        join(bin, 'mkdir'),
        `#!/bin/sh
case "$*" in
*/implement.lock) [ -e "${bin}/raced" ] || { : > "${bin}/raced"; exit 1; } ;;
esac
PATH=\${PATH#*:} exec mkdir "$@"
`,
        { mode: 0o755 }
      );
      const taken = lock(dir, ['acquire', 'implement', 'run-a'], {
        PATH: `${bin}:${process.env.PATH}`
      });
      assert.ok(existsSync(join(bin, 'raced')));
      assert.deepEqual([taken.status, taken.verdict], [0, 'acquired']);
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
        assert.equal(lock(dir, ['acquire', 'supervisor', 'direct']).status, 0);
        assert.equal(
          lock(second, ['acquire', 'supervisor', 'workspace']).status,
          10
        );
        assert.equal(
          lock(second, ['release', 'supervisor', 'workspace']).status,
          12
        );
        assert.equal(lock(dir, ['release', 'supervisor', 'direct']).status, 0);
        assert.equal(
          lock(second, ['acquire', 'store', 'run-b']).verdict,
          'acquired'
        );
        assert.equal(lock(dir, ['acquire', 'store', 'run-a']).verdict, 'held');
        assert.equal(
          lock(second, ['release', 'store', 'run-b']).verdict,
          'released'
        );
        assert.equal(
          lock(dir, ['acquire', 'store', 'run-a']).verdict,
          'acquired'
        );
        assert.equal(
          lock(second, ['acquire', 'implement:42', 'run-b']).verdict,
          'held'
        );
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

describe('a shared branch paces its pushes around its review gates', () => {
  it('several gates hold the branch at once, and a push waits until none does', () => {
    repo((dir) => {
      for (const run of ['review-a', 'review-b'])
        assert.deepEqual(
          [lock(dir, ['acquire', 'gate:dev', run, '7']).verdict],
          ['acquired'],
          run
        );

      const early = lock(dir, ['acquire', 'push:dev', 'impl', '42']);
      assert.deepEqual([early.status, early.verdict], [10, 'held']);
      assert.match(early.out, /\nrun=review-a\n/);
      assert.match(early.out, /\nrun=review-b\n/);

      assert.equal(
        lock(dir, ['release', 'gate:dev', 'review-a']).verdict,
        'released'
      );
      assert.equal(lock(dir, ['acquire', 'push:dev', 'impl']).status, 10);
      assert.equal(
        lock(dir, ['release', 'gate:dev', 'review-b']).verdict,
        'released'
      );
      assert.deepEqual(
        [lock(dir, ['acquire', 'push:dev', 'impl']).status],
        [0]
      );
    });
  });

  it('no new gate starts while a push waits or lands, and a running one keeps its hold', () => {
    repo((dir) => {
      lock(dir, ['acquire', 'gate:dev', 'review-a']);
      assert.equal(lock(dir, ['acquire', 'push:dev', 'impl', '42']).status, 10);

      const late = lock(dir, ['acquire', 'gate:dev', 'review-b']);
      assert.deepEqual([late.status, late.verdict], [10, 'held']);
      assert.match(late.out, /\nrun=impl\nissue=42\n/);
      assert.equal(
        lock(dir, ['acquire', 'gate:dev', 'review-a']).verdict,
        'acquired'
      );

      // The refused gate holds nothing: the running one was the push's only wait.
      lock(dir, ['release', 'gate:dev', 'review-a']);
      assert.equal(
        lock(dir, ['acquire', 'push:dev', 'impl']).verdict,
        'acquired'
      );
      assert.equal(lock(dir, ['acquire', 'gate:dev', 'review-b']).status, 10);
      assert.equal(
        lock(dir, ['release', 'push:dev', 'impl']).verdict,
        'released'
      );
      assert.equal(
        lock(dir, ['acquire', 'gate:dev', 'review-b']).verdict,
        'acquired'
      );
    });
  });

  it('a push waits one stale window at most, then goes and names the gate it overtakes', () => {
    repo((dir) => {
      const waitingSince = (age: number) => {
        const owner = join(lockDir(dir, 'push', 'dev', 'impl.lock'), 'owner');
        const since = Math.floor(Date.now() / 1000) - age;
        const record = readFileSync(owner, 'utf8');
        assert.match(record, /^since=\d+$/m);
        writeFileSync(owner, record.replace(/^since=\d+$/m, `since=${since}`));
      };
      // The gate stays live throughout: what ends the wait is the wait, not the gate's age.
      lock(dir, ['acquire', 'gate:dev', 'review-a', '7']);
      assert.equal(lock(dir, ['acquire', 'push:dev', 'impl', '42']).status, 10);

      waitingSince(3 * HOUR);
      assert.equal(
        lock(dir, ['heartbeat', 'push:dev', 'impl']).verdict,
        'refreshed'
      );
      const still = lock(dir, ['acquire', 'push:dev', 'impl'], defaultWindow);
      assert.equal(still.status, 10);
      // Waiting again is the same wait, not a new one.
      const since = /^since=(\d+)$/m.exec(
        readFileSync(
          join(lockDir(dir, 'push', 'dev', 'impl.lock'), 'owner'),
          'utf8'
        )
      );
      assert.ok(Number(since?.[1]) <= Date.now() / 1000 - 3 * HOUR);

      waitingSince(4 * HOUR);
      const past = lock(dir, ['acquire', 'push:dev', 'impl'], defaultWindow);
      assert.deepEqual([past.status, past.verdict], [0, 'overtaking']);
      assert.match(past.out, /\nrun=review-a\nissue=7\n/);
      assert.equal(
        lock(dir, ['heartbeat', 'gate:dev', 'review-a']).verdict,
        'refreshed',
        'the overtaken gate lost its record'
      );
    });
  });

  it('a crashed gate holds no push and a crashed push no gate; both are named, neither is removed', () => {
    repo((dir) => {
      const gate = planted(dir, ['gate', 'dev', 'other-run.lock'], 5 * HOUR);
      const push = lock(dir, ['acquire', 'push:dev', 'impl', '42']);
      assert.deepEqual([push.status, push.verdict], [0, 'acquired']);
      assert.match(push.out, /\nrun=other-run\n/);
      assert.match(push.out, /\nremove=rm -rf '/);
      assert.ok(existsSync(gate));
    });
    repo((dir) => {
      const push = planted(dir, ['push', 'dev', 'other-run.lock'], 5 * HOUR);
      const gate = lock(dir, ['acquire', 'gate:dev', 'review-a', '7']);
      assert.deepEqual([gate.status, gate.verdict], [0, 'acquired']);
      assert.match(gate.out, /\nremove=rm -rf '/);
      assert.ok(existsSync(push));
    });
  });

  it('one live gate among crashed ones still holds the push', () => {
    repo((dir) => {
      planted(dir, ['gate', 'dev', 'a-crashed.lock'], 5 * HOUR);
      planted(dir, ['gate', 'dev', 'b-live.lock'], HOUR);
      planted(dir, ['gate', 'dev', 'c-crashed.lock'], 5 * HOUR);
      assert.equal(lock(dir, ['acquire', 'push:dev', 'impl']).verdict, 'held');
    });
  });

  it('judge answers for the whole branch, and needs no run', () => {
    repo((dir) => {
      assert.deepEqual(
        [lock(dir, ['judge', 'gate:dev']).status],
        [0],
        'nothing there yet'
      );
      planted(dir, ['gate', 'dev', 'other-run.lock'], 5 * HOUR);
      const crashed = lock(dir, ['judge', 'gate:dev']);
      assert.deepEqual([crashed.status, crashed.verdict], [11, 'orphaned']);
      lock(dir, ['acquire', 'gate:dev', 'review-a', '7']);
      const live = lock(dir, ['judge', 'gate:dev']);
      assert.deepEqual([live.status, live.verdict], [10, 'held']);
      assert.match(live.out, /\nrun=review-a\nissue=7\n/);
      assert.equal(lock(dir, ['judge', 'push:dev']).verdict, 'free');
    });
  });

  it('paces one branch, from every worktree of the checkout', () => {
    repo((dir) => {
      const second = `${dir}-wt`;
      try {
        execFileSync('git', ['worktree', 'add', '-q', '--detach', second], {
          cwd: dir,
          stdio: 'pipe'
        });
        lock(dir, ['acquire', 'gate:release/1.x', 'review-a']);
        assert.equal(
          lock(second, ['acquire', 'push:release/1.x', 'impl']).verdict,
          'held'
        );
        assert.equal(
          lock(second, ['acquire', 'push:dev', 'impl']).verdict,
          'acquired'
        );
        for (const [gated, other] of [
          ['release/1.x', 'release_1.x'],
          ['release/2.x', 'release%2F2.x'],
          ['fix/ä', 'fix/ö']
        ] as const) {
          lock(dir, ['acquire', `gate:${gated}`, 'review-b']);
          assert.equal(
            lock(second, ['acquire', `push:${other}`, 'impl']).verdict,
            'acquired',
            `${gated} held up ${other}`
          );
          assert.equal(
            lock(second, ['acquire', `push:${gated}`, 'impl']).verdict,
            'held',
            gated
          );
        }
        for (const name of ['gate:', 'push:..']) {
          const refused = lock(dir, ['acquire', name, 'run-a']);
          assert.equal(refused.status, 2, name);
          assert.match(refused.err, /needs a branch/);
        }
      } finally {
        rmSync(second, { recursive: true, force: true });
      }
    });
  });

  it('paces every branch Git can create, however long its encoded name', () => {
    repo((dir) => {
      const gated =
        '機能/共有ブランチのレビュー中は実装ワーカーからのプッシュを待機する';
      const other = gated.replace(/する$/, 'した');
      for (const branch of [gated, other])
        execFileSync('git', ['branch', branch], { cwd: dir, stdio: 'pipe' });

      const gate = lock(dir, ['acquire', `gate:${gated}`, 'review']);
      assert.deepEqual([gate.status, gate.verdict], [0, 'acquired'], gate.err);
      assert.equal(
        lock(dir, ['acquire', `push:${gated}`, 'impl']).verdict,
        'held'
      );
      assert.equal(
        lock(dir, ['acquire', `push:${other}`, 'impl']).verdict,
        'acquired'
      );
      assert.equal(
        lock(dir, ['release', `gate:${gated}`, 'review']).verdict,
        'released'
      );
      assert.equal(
        lock(dir, ['acquire', `push:${gated}`, 'impl']).verdict,
        'acquired'
      );
    });
  });

  it('a gate and a push that arrive together never both go', async () => {
    const dir = makeRepo();
    const go = (name: string, run: string) =>
      new Promise<number | null>((done) => {
        spawn('sh', [SCRIPT, 'acquire', name, run], {
          cwd: dir,
          stdio: 'ignore',
          env: lockEnv(dir)
        }).on('close', done);
      });
    try {
      for (let round = 0; round < 12; round++) {
        const branch = `b${round}`;
        // oxlint-disable-next-line no-await-in-loop -- one race at a time
        const [gate, push] = await Promise.all([
          go(`gate:${branch}`, 'review'),
          go(`push:${branch}`, 'impl')
        ]);
        assert.ok(
          gate === 10 || push === 10,
          `round ${round}: gate ${gate}, push ${push}`
        );
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// A drain that started a worker and saw it end knows more than the stamp does: the window is
// for owners nobody can see. What it may free is that worker's own record and nothing else.
describe('a drain reaps the lock of a worker it saw end', () => {
  it('the dead worker’s issue lock goes at once, however fresh its stamp', () => {
    repo((dir) => {
      for (const name of ['implement:42', 'review:42', 'refine:42']) {
        lock(dir, ['acquire', name, 'worker-1']);
        assert.equal(lock(dir, ['judge', name]).verdict, 'held', name);

        const reaped = lock(dir, ['reap', name, 'worker-1']);
        assert.deepEqual([reaped.status, reaped.verdict], [0, 'reaped'], name);
        assert.match(reaped.out, /\npath=.+\/42\.lock\n/, name);
        assert.match(reaped.out, /\nrun=worker-1\nissue=42\n/, name);
        assert.equal(lock(dir, ['judge', name]).verdict, 'free', name);
        assert.equal(
          lock(dir, ['acquire', name, 'drain']).verdict,
          'acquired',
          name
        );
      }
    });
  });

  it('a replacement holder survives it, and so does its record', () => {
    repo((dir) => {
      lock(dir, ['acquire', 'implement:42', 'direct-run']);
      const path = join(lockDir(dir, 'implement', '42.lock'), 'owner');
      const before = readFileSync(path, 'utf8');

      const tried = lock(dir, ['reap', 'implement:42', 'worker-1']);
      assert.deepEqual([tried.status, tried.verdict], [12, 'foreign']);
      assert.match(tried.out, /\nrun=direct-run\n/);
      assert.equal(readFileSync(path, 'utf8'), before);
      assert.equal(
        lock(dir, ['heartbeat', 'implement:42', 'direct-run']).verdict,
        'refreshed'
      );
    });
  });

  it('replays a witnessed exit after the successor records its claim in a linked worktree', () => {
    repo((dir) => {
      const name = 'implement:42';
      const successor = join(dir, 'successor');
      execFileSync('git', ['worktree', 'add', '-q', '--detach', successor], {
        cwd: dir,
        stdio: 'pipe'
      });

      assert.equal(
        lock(dir, ['acquire', name, 'worker-a']).verdict,
        'acquired'
      );
      assert.equal(
        lock(dir, ['heartbeat', name, 'worker-a', '42', '701:702']).verdict,
        'refreshed'
      );
      const path = lockDir(dir, 'implement', '42.lock');
      const owner = join(path, 'owner');
      writeFileSync(
        owner,
        readFileSync(owner, 'utf8').replace(/^refreshed=\d+$/m, 'refreshed=1')
      );
      assert.equal(lock(dir, ['judge', name]).status, 11);
      rmSync(path, { recursive: true }); // The human clearance in the model trace.
      assert.equal(
        lock(dir, ['acquire', name, 'ordinary-drain']).verdict,
        'acquired'
      );
      assert.equal(
        lock(dir, ['release', name, 'ordinary-drain']).verdict,
        'released'
      );

      assert.equal(
        lock(successor, ['acquire', name, 'worker-b']).verdict,
        'acquired'
      );
      assert.equal(
        lock(successor, ['heartbeat', name, 'worker-b', '42', '801:802'])
          .verdict,
        'refreshed'
      );
      const reap = lock(dir, ['reap', name, 'worker-a']);
      assert.deepEqual([reap.status, reap.verdict], [12, 'foreign']);
      assert.equal(lock(dir, ['heartbeat', name, 'worker-a']).status, 12);
      assert.equal(lock(dir, ['release', name, 'worker-a']).status, 12);
      assert.equal(
        lock(successor, ['heartbeat', name, 'worker-b']).verdict,
        'refreshed'
      );

      const current = lock(dir, ['judge', name]);
      assert.equal(current.status, 10);
      assert.match(current.out, /^run=worker-b$/m);
      assert.match(current.out, /^claim=801:802$/m);
    });
  });

  it('a replacement acquired during reap still holds the lock and can heartbeat', () => {
    repo((dir) => {
      const name = 'implement:42';
      assert.equal(
        lock(dir, ['acquire', name, 'worker-1']).verdict,
        'acquired'
      );
      const bin = join(dir, 'bin');
      mkdirSync(bin);
      writeFileSync(
        join(bin, 'rm'),
        `#!/bin/sh
/bin/rm -rf "$WORKLOCK_TEST_PATH" || exit
(cd "$WORKLOCK_TEST_REPO" && sh "$WORKLOCK_TEST_SCRIPT" acquire implement:42 direct-run) >&2 || exit
exec /bin/rm "$@"
`,
        { mode: 0o755 }
      );

      const tried = lock(dir, ['reap', name, 'worker-1'], {
        PATH: `${bin}:${process.env.PATH}`,
        WORKLOCK_TEST_PATH: lockDir(dir, 'implement', '42.lock'),
        WORKLOCK_TEST_REPO: dir,
        WORKLOCK_TEST_SCRIPT: SCRIPT
      });

      assert.match(tried.err, /^acquired$/m);
      assert.deepEqual([tried.status, tried.verdict], [12, 'foreign']);
      assert.equal(
        lock(dir, ['heartbeat', name, 'direct-run']).verdict,
        'refreshed'
      );
    });
  });

  it('a failed owner read keeps the lock and reports where recovery stopped', () => {
    repo((dir) => {
      const name = 'implement:42';
      assert.equal(
        lock(dir, ['acquire', name, 'worker-1']).verdict,
        'acquired'
      );
      const path = join(lockDir(dir, 'implement', '42.lock'), 'owner');
      const before = readFileSync(path, 'utf8');
      const bin = join(dir, 'bin');
      mkdirSync(bin);
      writeFileSync(join(bin, 'cat'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });

      const tried = lock(dir, ['reap', name, 'worker-1'], {
        PATH: `${bin}:${process.env.PATH}`
      });

      assert.equal(tried.status, 2);
      assert.match(tried.err, /cannot read .+\/42\.lock\/owner/);
      assert.equal(readFileSync(path, 'utf8'), before);
      assert.equal(lock(dir, ['judge', name]).verdict, 'held');
    });
  });

  it('reap returns the original claim id after later heartbeats', () => {
    repo((dir) => {
      const name = 'refine:42';
      assert.equal(
        lock(dir, ['acquire', name, 'worker-1']).verdict,
        'acquired'
      );
      assert.equal(
        lock(dir, ['heartbeat', name, 'worker-1', '42', 'event-701']).verdict,
        'refreshed'
      );
      assert.equal(
        lock(dir, ['heartbeat', name, 'worker-1']).verdict,
        'refreshed'
      );
      assert.equal(
        lock(dir, ['acquire', name, 'worker-1']).verdict,
        'acquired'
      );
      assert.equal(
        lock(dir, ['heartbeat', name, 'worker-1', '42', 'event-703']).status,
        2
      );

      const reaped = lock(dir, ['reap', name, 'worker-1']);
      assert.equal(reaped.verdict, 'reaped');
      assert.match(reaped.out, /\nclaim=event-701\n/);
    });
  });

  it('a lock the worker never took, or gave back, is free and nothing is removed', () => {
    repo((dir) => {
      lock(dir, ['acquire', 'implement:7', 'worker-1']);
      const none = lock(dir, ['reap', 'implement:42', 'worker-1']);
      assert.deepEqual([none.status, none.verdict], [0, 'free']);
      assert.ok(existsSync(lockDir(dir, 'implement', '7.lock')));
    });
  });

  it('a record of another machine, or one it cannot attribute, stays under the window', () => {
    repo((dir) => {
      const now = Math.floor(Date.now() / 1000);
      const elsewhere = planted(
        dir,
        ['implement', '42.lock'],
        null,
        `host=elsewhere\nrun=worker-1\nissue=42\nrefreshed=${now}\n`
      );
      const garbled = planted(
        dir,
        ['review', '42.lock'],
        null,
        'worker-1 was here\n'
      );
      const unstamped = planted(dir, ['refine', '42.lock'], null);
      for (const name of ['implement:42', 'review:42', 'refine:42']) {
        const tried = lock(dir, ['reap', name, 'worker-1']);
        assert.deepEqual([tried.status, tried.verdict], [12, 'foreign'], name);
      }
      for (const path of [elsewhere, garbled, unstamped])
        assert.ok(existsSync(path), path);
    });
  });

  it('on a shared branch the dead worker’s own record goes, and its peers’ stay', () => {
    repo((dir) => {
      lock(dir, ['acquire', 'push:dev', 'worker-1', '42']);
      assert.equal(
        lock(dir, ['acquire', 'gate:dev', 'review-a', '7']).status,
        10
      );

      const reaped = lock(dir, ['reap', 'push:dev', 'worker-1']);
      assert.deepEqual([reaped.status, reaped.verdict], [0, 'reaped']);
      assert.match(reaped.out, /\nrun=worker-1\nissue=42\n/);
      assert.equal(
        lock(dir, ['acquire', 'gate:dev', 'review-a', '7']).verdict,
        'acquired'
      );
    });
    repo((dir) => {
      lock(dir, ['acquire', 'gate:dev', 'worker-1', '7']);
      lock(dir, ['acquire', 'gate:dev', 'review-b', '8']);
      assert.equal(
        lock(dir, ['reap', 'gate:dev', 'worker-1']).verdict,
        'reaped'
      );
      assert.equal(lock(dir, ['reap', 'gate:dev', 'worker-1']).verdict, 'free');

      const push = lock(dir, ['acquire', 'push:dev', 'impl', '42']);
      assert.deepEqual([push.status, push.verdict], [10, 'held']);
      assert.match(push.out, /\nrun=review-b\n/);
      assert.doesNotMatch(push.out, /\nrun=worker-1\n/);
    });
  });

  it('a drain, tree or store lock is never reaped: those keep the window', () => {
    repo((dir) => {
      for (const name of [
        'implement',
        'review',
        'refine',
        'tree',
        'store',
        'supervisor'
      ]) {
        lock(dir, ['acquire', name, 'worker-1']);
        const tried = lock(dir, ['reap', name, 'worker-1']);
        assert.equal(tried.status, 2, name);
        assert.equal(lock(dir, ['judge', name]).verdict, 'held', name);
      }
      assert.equal(lock(dir, ['reap', 'implement:42']).status, 2);
    });
  });
});

describe('a driver watches the counterpart in one call', () => {
  /** Watch the review drain's lock for `seconds`, `nap` run in place of each sleep. */
  const watch = (dir: string, seconds: string, nap: string) => {
    mkdirSync(join(dir, 'bin'));
    writeFileSync(
      join(dir, 'bin/sleep'),
      `#!/bin/sh\necho nap >>naps\n${nap}\n`,
      { mode: 0o755 }
    );
    const done = spawnSync('sh', [SCRIPT, 'watch', 'review', seconds], {
      cwd: dir,
      encoding: 'utf8',
      timeout: 20_000,
      env: {
        ...lockEnv(dir),
        PATH: `${join(dir, 'bin')}:${process.env.PATH}`
      }
    });
    return [done.status, done.stdout.trim()];
  };
  const held = (dir: string, name = 'review', run = 'them') =>
    assert.equal(lock(dir, ['acquire', name, run]).verdict, 'acquired');
  const OWNER = '.git/tituskirch-skills/work/review.lock/owner';

  it('a new stamp ends it: the counterpart finished an issue', () => {
    repo((dir) => {
      held(dir);
      assert.deepEqual(
        watch(dir, '600', `sed -i.bak 's/^refreshed=.*/refreshed=1/' ${OWNER}`),
        [0, 'moved']
      );
    });
  });

  it('a released lock ends it, and an absent one never starts it', () => {
    repo((dir) => {
      held(dir);
      assert.deepEqual(
        watch(dir, '600', `sh '${SCRIPT}' release review them >/dev/null`),
        [0, 'released']
      );
    });
    repo((dir) => {
      assert.deepEqual(watch(dir, '600', ':'), [0, 'absent']);
      assert.ok(!existsSync(join(dir, 'naps')));
    });
  });

  it('a direct worker is the counterpart too: its issue lock alone is watched', () => {
    const direct = (dir: string, ref = '7') => held(dir, `review:${ref}`);
    const owner = (ref: string) =>
      `.git/tituskirch-skills/work/review/${ref}.lock/owner`;
    const restamp = (ref: string) =>
      `sed -i.bak 's/^refreshed=.*/refreshed=1/' ${owner(ref)}`;
    repo((dir) => {
      direct(dir);
      assert.deepEqual(watch(dir, '600', restamp('7')), [0, 'moved']);
    });
    repo((dir) => {
      direct(dir);
      assert.deepEqual(
        watch(dir, '600', `sh '${SCRIPT}' release review:7 them >/dev/null`),
        [0, 'released']
      );
    });
    // Beside a drain, and beside a second worker, any one of them wakes the driver.
    repo((dir) => {
      held(dir);
      direct(dir);
      direct(dir, '8');
      assert.deepEqual(watch(dir, '600', restamp('8')), [0, 'moved']);
    });
    // The other loop's worker is not the counterpart.
    repo((dir) => {
      held(dir, 'implement:7', 'us');
      assert.deepEqual(watch(dir, '600', ':'), [0, 'absent']);
    });
  });

  it('a worker that starts during the wait counts, beside a drain or another worker', () => {
    for (const there of ['review', 'review:7'])
      repo((dir) => {
        held(dir, there);
        assert.deepEqual(
          watch(
            dir,
            '600',
            `[ "$(wc -l <naps)" -lt 2 ] || sh '${SCRIPT}' acquire review:8 other >/dev/null`
          ),
          [0, 'moved'],
          there
        );
        assert.equal(readFileSync(join(dir, 'naps'), 'utf8'), 'nap\nnap\n');
      });
  });

  it('a lock without a readable stamp is no heartbeat to wait on, and one beside it still is', () => {
    repo((dir) => {
      mkdirSync(join(dir, OWNER, '..'), { recursive: true });
      assert.deepEqual(watch(dir, '600', ':'), [0, 'unreadable']);
      assert.ok(!existsSync(join(dir, 'naps')));
    });
    repo((dir) => {
      mkdirSync(join(dir, OWNER, '..'), { recursive: true });
      held(dir, 'review:7');
      assert.deepEqual(
        watch(dir, '600', `sh '${SCRIPT}' release review:7 them >/dev/null`),
        [0, 'released']
      );
    });
  });

  it('its seconds are the ceiling, the last nap included', () => {
    for (const [seconds, naps] of [
      ['1', ['1']],
      ['25', ['10', '10', '5']]
    ] as const)
      repo((dir) => {
        held(dir);
        mkdirSync(join(dir, 'bin'));
        writeFileSync(join(dir, 'clock'), '1000000');
        writeFileSync(join(dir, 'bin/date'), '#!/bin/sh\ncat clock\n', {
          mode: 0o755
        });
        writeFileSync(
          join(dir, 'bin/sleep'),
          '#!/bin/sh\necho "$1" >>naps\necho $(($(cat clock) + $1)) >clock\n',
          { mode: 0o755 }
        );
        const done = spawnSync('sh', [SCRIPT, 'watch', 'review', seconds], {
          cwd: dir,
          encoding: 'utf8',
          env: {
            ...lockEnv(dir),
            PATH: `${join(dir, 'bin')}:${process.env.PATH}`
          }
        });
        assert.equal(done.stdout.trim(), 'quiet');
        assert.deepEqual(
          readFileSync(join(dir, 'naps'), 'utf8').trim().split('\n'),
          naps
        );
      });
  });

  it('it comes back quiet once its seconds are over, and takes nothing', () => {
    repo((dir) => {
      held(dir);
      const before = readFileSync(join(dir, OWNER), 'utf8');
      assert.deepEqual(watch(dir, '0', ':'), [0, 'quiet']);
      assert.equal(readFileSync(join(dir, OWNER), 'utf8'), before);
    });
  });

  it('a call without a number of seconds, or a wait without a shared branch, is exit 2', () => {
    repo((dir) => {
      for (const args of [
        ['watch', 'review'],
        ['watch', 'review', 'soon'],
        ['wait', 'tree', 'me', '42'],
        ['wait', 'push:dev', 'me']
      ])
        assert.equal(
          spawnSync('sh', [SCRIPT, ...args], { cwd: dir }).status,
          2,
          args.join(' ')
        );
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
          lock(
            dir,
            args,
            defaultWindow,
            shell,
            shell === 'busybox' ? ['sh'] : []
          );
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

        run(['acquire', 'implement:42', 'run-a']);
        assert.equal(run(['reap', 'implement:42', 'run-b']).status, 12);
        assert.equal(run(['reap', 'implement:42', 'run-a']).verdict, 'reaped');
        assert.equal(run(['reap', 'implement:42', 'run-a']).verdict, 'free');

        assert.equal(run(['acquire', 'gate:dev', 'run-a']).verdict, 'acquired');
        assert.equal(run(['acquire', 'push:dev', 'run-b']).status, 10);
        assert.equal(run(['acquire', 'gate:dev', 'run-c']).status, 10);
        assert.equal(run(['release', 'gate:dev', 'run-a']).verdict, 'released');
        assert.equal(run(['acquire', 'push:dev', 'run-b']).verdict, 'acquired');
        assert.equal(run(['judge', 'push:dev']).status, 10);
      });
    });
  }
});
