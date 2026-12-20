// `test/farm.ts` moves the tests of a file onto several processes. What a reader of the gate
// relies on stays: the same tests under the same names, and a failure that says what failed.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

/**
 * Run a test file that takes its `describe` and `it` from the farm, as the gate would — or
 * several files with the same tests, under one runner.
 */
function farmed(body: string, files = 1, flags: string[] = [], shard?: string) {
  const dir = mkdtempSync(join(tmpdir(), 'farm-'));
  const mask = process.umask(0o022);
  try {
    symlinkSync(join(ROOT, 'test', 'farm.ts'), join(dir, 'farm.ts'));
    const cases = Array.from({ length: files }, (_, at) => {
      const file = join(dir, `case-${at}.test.ts`);
      writeFileSync(
        file,
        [
          "import assert from 'node:assert/strict';",
          "import { spawnSync } from 'node:child_process';",
          "import { writeFileSync } from 'node:fs';",
          "import { basename, join as joinPath } from 'node:path';",
          "import { after, describe, each, it, serial, test } from './farm.ts';",
          "const FILE = Number(basename(import.meta.filename, '.test.ts').slice('case-'.length));",
          'const seen = (name: string, text = String(process.pid)) => writeFileSync(joinPath(import.meta.dirname, name), text);',
          'void assert; void spawnSync; void seen; void after; void each; void serial; void test; void FILE;',
          body
        ].join('\n')
      );
      return file;
    });
    const { NODE_TEST_CONTEXT: _, ...env } = process.env;
    const done = spawnSync(
      process.execPath,
      ['--test', '--test-reporter=tap', ...flags, ...cases],
      {
        encoding: 'utf8',
        env: {
          ...env,
          TMPDIR: dir,
          CI_TEST_CASE_SHARD: shard,
          CI_TEST_CASE_FILES: undefined
        }
      }
    );
    const verdicts = [
      ...done.stdout.matchAll(/^ {4}(ok|not ok) \d+ - (.*)$/gm),
      ...done.stdout.matchAll(/^(ok|not ok) \d+ - (it .*)$/gm)
    ].map(([, verdict, name]) => `${verdict}: ${name}`);
    const count = (what: string) =>
      Number(new RegExp(`^# ${what} (\\d+)$`, 'm').exec(done.stdout)?.[1]);
    const pids = Object.fromEntries(
      readdirSync(dir)
        .filter((name) => !name.endsWith('.ts'))
        .map((name) => [name, readFileSync(join(dir, name), 'utf8')])
    );
    return { ...done, verdicts, count, pids };
  } finally {
    process.umask(mask);
    rmSync(dir, { recursive: true, force: true });
  }
}

it('shards the same named cases once, including skips and all parts of a case', () => {
  const cases = `
    describe('partition', () => {
      it('duplicate', () => seen('one'));
      it('duplicate', () => seen('two'));
      it('skipped', { skip: true }, () => assert.fail());
      each('all parts', [1, 2], (part) => seen('part' + part));
      serial('shared setup', () => it('serial case', () => seen('serial')));
      serial('another setup', () => {
        it('first in a serial suite', () => seen('serial-first'));
        it('second in a serial suite', () => seen('serial-second'));
      });
    });
  `;
  const baseline = farmed(cases);
  const first = farmed(cases, 1, [], '1/2');
  const second = farmed(cases, 1, [], '2/2');
  assert.equal(baseline.status, 0, baseline.stdout + baseline.stderr);
  assert.equal(first.status, 0, first.stdout + first.stderr);
  assert.equal(second.status, baseline.status, second.stdout + second.stderr);
  assert.deepEqual(
    [...Object.keys(first.pids), ...Object.keys(second.pids)].sort(),
    Object.keys(baseline.pids).sort()
  );
  assert.ok(first.pids.serial);
  assert.ok(!first.pids['serial-first']);
  assert.ok(second.pids['serial-first']);
  assert.equal(second.pids['serial-first'], second.pids['serial-second']);
  assert.equal(
    first.count('tests') + second.count('tests'),
    7,
    first.stdout + second.stdout
  );
  assert.equal(first.count('skipped') + second.count('skipped'), 1);
});

describe('a file whose tests run on several processes', () => {
  it('reports the same tests under the same names, and a failure with its message', () => {
    const run = farmed(`
      describe('a suite', () => {
        it('passes', () => assert.equal(1, 1));
        it('fails', () => assert.equal(1, 2, 'one is not two'));
        it('waits for what it started', async () => {
          await new Promise((resolve) => setTimeout(resolve, 10));
          assert.fail('late, and still heard');
        });
      });
      it('it stands outside a suite', () => {});
    `);
    assert.deepEqual(run.verdicts, [
      'ok: passes',
      'not ok: fails',
      'not ok: waits for what it started',
      'ok: it stands outside a suite'
    ]);
    assert.equal(run.count('tests'), 4);
    assert.equal(run.count('pass'), 2);
    assert.equal(run.count('fail'), 2);
    assert.match(run.stdout, /one is not two/);
    assert.match(run.stdout, /late, and still heard/);
    assert.equal(run.status, 1);
  });

  it('runs them side by side, none of them in the process the runner started', () => {
    const run = farmed(`
      describe('a suite', () => {
        seen('registering.' + process.pid);
        for (const name of ['a', 'b', 'c', 'd'])
          it(name, () => {
            spawnSync('sleep', ['1']);
            seen(name);
          });
      });
    `);
    assert.equal(run.status, 0, run.stdout);
    const { a, b, c, d, ...registering } = run.pids;
    const workers = new Set([a, b, c, d]);
    assert.equal(workers.size, Math.min(4, availableParallelism()));
    for (const pid of workers) assert.ok(`registering.${pid}` in registering);
    // The runner loaded the file too, and ran none of the four tests.
    assert.equal(Object.keys(registering).length, workers.size + 1);
  });

  it('a test that takes its process down fails alone', () => {
    const run = farmed(`
      describe('a suite', () => {
        it('ends its process', () => process.exit(7));
        it('the next one', () => {});
        it('and one more', () => {});
      });
    `);
    assert.deepEqual(run.verdicts, [
      'not ok: ends its process',
      'ok: the next one',
      'ok: and one more'
    ]);
    assert.match(run.stdout, /the process running this test ended with 7/);
  });

  it('leaves no process behind', () => {
    const run = farmed(`
      describe('a suite', () => {
        for (const name of ['a', 'b'])
          it(name, () => seen(name));
      });
    `);
    assert.equal(run.status, 0, run.stdout);
    for (const pid of [run.pids.a, run.pids.b])
      assert.equal(
        spawnSync('kill', ['-0', pid as string]).status,
        1,
        `process ${pid} is still there`
      );
  });

  it('keeps the shared pool records private while a test runs', () => {
    const run = farmed(`
      import { readdirSync, statSync } from 'node:fs';
      import { tmpdir } from 'node:os';
      import { join } from 'node:path';
      it('it has private pool records', () => {
        const temp = tmpdir();
        const directories = readdirSync(temp, { withFileTypes: true })
          .filter((entry) => entry.isDirectory());
        assert.equal(directories.length, 1);
        const records = join(temp, directories[0].name);
        assert.equal(statSync(records).mode & 0o777, 0o700, 'pool directory mode');
        const files = readdirSync(records);
        assert.ok(files.length > 0);
        for (const file of files)
          assert.equal(statSync(join(records, file)).mode & 0o777, 0o600, 'pool record mode');
      });
    `);
    assert.equal(run.status, 0, run.stdout);
  });

  it('a test in parts is one test, and fails with what its first failing part says', () => {
    const run = farmed(`
      describe('a suite', () => {
        each('every part holds', ['a', 'b', 'c'], (part) => {
          spawnSync('sleep', ['1']);
          seen(part);
        });
        each('one part does not', [1, 2, 3, 4], (part) =>
          assert.ok(part % 2, 'part ' + part + ' is even'));
      });
    `);
    assert.deepEqual(run.verdicts, [
      'ok: every part holds',
      'not ok: one part does not'
    ]);
    assert.equal(run.count('tests'), 2);
    assert.match(run.stdout, /part 2 is even/);
    assert.doesNotMatch(run.stdout, /part 4 is even/);
    const { a, b, c } = run.pids;
    assert.equal(new Set([a, b, c]).size, Math.min(3, availableParallelism()));
  });

  it('what the file tidies up is tidied in every process that ran a test, before it is over', () => {
    const run = farmed(`
      after(() => seen('tidied.' + process.pid));
      describe('a suite', () => {
        for (const name of ['a', 'b'])
          it(name, () => {
            spawnSync('sleep', ['0.3']);
            seen(name);
          });
      });
    `);
    assert.equal(run.status, 0, run.stdout);
    const { a, b, ...tidied } = run.pids;
    assert.ok(a && b);
    const workers = new Set([a, b]);
    assert.equal(workers.size, Math.min(2, availableParallelism()));
    assert.ok(`tidied.${a}` in tidied, 'the process of the first test');
    assert.ok(`tidied.${b}` in tidied, 'the process of the second test');
    // And the process the runner started, which loaded the file as well.
    assert.equal(Object.keys(tidied).length, workers.size + 1);
  });

  it('a failing worker teardown fails the file and lets the remaining teardown finish', () => {
    const run = farmed(`
      let worked = false;
      after(() => {
        if (worked) throw new Error('the worker could not tear down');
      });
      after(async () => {
        await new Promise((resolve) => setTimeout(resolve, 10));
        if (worked) seen('finished');
      });
      it('it leaves work to tear down', () => {
        worked = true;
        seen('worked');
      });
    `);
    assert.equal(run.status, 1, run.stdout);
    assert.match(run.stdout, /the worker could not tear down/);
    assert.equal(run.pids.finished, run.pids.worked);
  });

  it('a test the file skips is skipped, and the ones after it keep their place', () => {
    const run = farmed(`
      describe('a suite', () => {
        test('first', () => seen('first'));
        it('not here', { skip: 'nothing here runs it' }, () => seen('skipped'));
        it('here', { skip: false }, () => seen('here'));
        test('last', () => assert.fail('the last one'));
      });
    `);
    assert.deepEqual(run.verdicts, [
      'ok: first',
      'ok: not here # SKIP nothing here runs it',
      'ok: here',
      'not ok: last'
    ]);
    assert.equal(run.count('skipped'), 1);
    assert.deepEqual(Object.keys(run.pids).toSorted(), ['first', 'here']);
    assert.match(run.stdout, /the last one/);
  });

  it('files under one runner share the cores: no more tests run at once than there are', () => {
    const width = availableParallelism();
    const run = farmed(
      `
      import { availableParallelism } from 'node:os';
      describe('a suite', () => {
        const width = availableParallelism();
        for (let n = 0; n < width; n++)
          it('test ' + n, () => {
            const from = Date.now();
            spawnSync('sleep', ['0.4']);
            seen('span.' + FILE + '.' + n, from + ' ' + Date.now());
          });
      });
    `,
      2
    );
    assert.equal(run.status, 0, run.stdout);
    const spans = Object.entries(run.pids)
      .filter(([name]) => name.startsWith('span.'))
      .map(([, span]) => span.split(' ').map(Number) as [number, number]);
    assert.equal(spans.length, 2 * width);
    const most = Math.max(
      ...spans.map(
        ([at]) => spans.filter(([from, to]) => from <= at && at < to).length
      )
    );
    assert.ok(most <= width, `${most} tests at once on ${width} cores`);
    assert.ok(most > 1 || width === 1, 'and still side by side');
  });

  it('the suites of a file do not wait for one another', () => {
    const run = farmed(`
      for (const suite of ['one', 'two'])
        describe(suite, () => {
          it('takes a while', () => {
            const from = Date.now();
            spawnSync('sleep', ['0.5']);
            seen('span.' + suite, from + ' ' + Date.now());
          });
        });
    `);
    assert.equal(run.status, 0, run.stdout);
    assert.deepEqual(run.verdicts, ['ok: takes a while', 'ok: takes a while']);
    const [one, two] = ['span.one', 'span.two'].map((name) =>
      (run.pids[name] as string).split(' ').map(Number)
    ) as [[number, number], [number, number]];
    const overlap = Math.max(one[0], two[0]) < Math.min(one[1], two[1]);
    assert.equal(
      overlap,
      availableParallelism() > 1,
      'overlap matches pool capacity'
    );
  });

  it('asked for some tests by name, runs no other', () => {
    const run = farmed(
      `
      describe('a suite', () => {
        it('wanted', () => seen('wanted'));
        it('left out', () => seen('left-out'));
        each('left out in parts', [1, 2], (part) => seen('part-' + part));
      });
    `,
      1,
      ['--test-name-pattern=wanted']
    );
    assert.equal(run.status, 0, run.stdout);
    assert.deepEqual(Object.keys(run.pids), ['wanted']);
  });

  it('a suite whose tests share what it set up stays in one process, in its order', () => {
    const run = farmed(`
      serial('sharing', () => {
        let steps = 0;
        it('first', () => {
          steps++;
          seen('first');
        });
        it('second', () => {
          assert.equal(steps, 1, 'the first one ran before, here');
          seen('second');
        });
        each('third, in parts', [2, 3], (part) => assert.equal(steps++, part - 1));
        it('fails', () => assert.equal(steps, 0, 'three steps were taken'));
      });
      describe('apart', () => {
        it('elsewhere', () => seen('elsewhere'));
      });
    `);
    assert.deepEqual(run.verdicts, [
      'ok: first',
      'ok: second',
      'ok: third, in parts',
      'not ok: fails',
      'ok: elsewhere'
    ]);
    assert.match(run.stdout, /three steps were taken/);
    assert.equal(run.pids.first, run.pids.second);
    assert.notEqual(run.pids.elsewhere, run.pids.first);
  });
});
