// The verification runner a skill ships: scripts/verify-run.sh.
//
// The verify block asks for an OS-enforced runner before any install or check, and used to
// leave building one to each run. One run improvised a sandbox in which `node` resolved to
// another version than the session's; another reported "tests not isolated" and pushed all
// the same. The template is the answer to both, so what is tested here is what those runs got
// wrong: which source it ran on, which toolchain, and that "could not run" never reads as a
// verdict about the change.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import {
  bindRuntime,
  boundByPermissions,
  copyStandalone,
  ROOT
} from './helpers.ts';

const SCRIPT = join(ROOT, 'scripts', 'verify-run.sh');
const NODE = dirname(dirname(process.execPath));
const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

const usable =
  spawnSync('bwrap', ['--unshare-all', '--ro-bind', '/', '/', 'true'], {
    stdio: 'ignore'
  }).status === 0 &&
  spawnSync('sh', ['-c', 'command -v prlimit timeout'], { stdio: 'ignore' })
    .status === 0;
const skip =
  !usable &&
  'bubblewrap, prlimit or timeout is missing or not allowed to work here';

/** A repository with one commit: a gate script, an ignore rule, a lockfile. */
function repo(files: Record<string, string> = {}): string {
  const dir = mkdtempSync(join(tmpdir(), 'verify-run-'));
  dirs.push(dir);
  const all = {
    'gate.js': 'console.log("gate ran on " + process.version);\n',
    '.gitignore': 'ignored.txt\nnode_modules\n',
    'pnpm-lock.yaml': 'lockfileVersion: 9\n',
    ...files
  };
  for (const [path, body] of Object.entries(all)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@example.invalid');
  git('add', '-A');
  git('commit', '-qm', 'init');
  return dir;
}

function run(
  dir: string,
  args: string[],
  env: Record<string, string> = {},
  prefix: string[] = [],
  script = SCRIPT
) {
  const [command = 'sh', ...rest] = [...prefix, 'sh', script, ...args];
  const out = spawnSync(command, rest, {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, ...env },
    timeout: 120_000
  });
  const line = out.stdout.trim().split('\n').at(-1) ?? '';
  let record: Record<string, any> = {};
  try {
    record = JSON.parse(line) as Record<string, any>;
  } catch {
    record = {};
  }
  // What the command printed, without the record's own line — which quotes the command.
  const stdout = out.stdout.slice(0, out.stdout.lastIndexOf(line));
  return { status: out.status, stdout, stderr: out.stderr, record };
}

const head = (dir: string) =>
  spawnSync('git', ['rev-parse', 'HEAD'], {
    cwd: dir,
    encoding: 'utf8'
  }).stdout.trim();

it('shared and standalone runners produce independent evidence for the requested head', () => {
  const dir = repo();
  const skill = 'repo/verify-behavior';
  const shared = join(ROOT, 'skills', skill);
  const standalone = join(dir, 'standalone', 'verify-behavior');
  copyStandalone(skill, standalone);
  const env = bindRuntime(shared, [join(ROOT, 'cores')]);
  const checked = head(dir);
  for (const [command, code, verdict] of [
    [
      'printf "%s\\n" verified',
      usable ? 0 : 3,
      usable ? 'green' : 'unavailable'
    ],
    ['exit 7', usable ? 1 : 3, usable ? 'red' : 'unavailable']
  ] as const) {
    const args = ['--commit', checked, '--', 'sh', '-c', command];
    const first = run(
      dir,
      args,
      env,
      [],
      join(shared, 'templates/verify-run.sh')
    );
    const second = run(
      dir,
      args,
      {},
      [],
      join(standalone, 'templates/verify-run.sh')
    );
    assert.equal(first.status, code, first.stderr);
    assert.equal(first.record.verdict, verdict);
    assert.deepEqual(second, first);
    if (usable)
      assert.deepEqual(first.record.source, {
        kind: 'commit',
        commit: checked
      });
    if (usable && code === 0) assert.equal(first.stdout.trimEnd(), 'verified');
  }
});

it(
  'shortens equivalent green, red and timed-out runs while retaining their evidence',
  { skip },
  () => {
    const noise = 'routine check output\n'.repeat(2500);
    const lateError =
      'src/gate.ts:42: error TS2322: boolean is not assignable to string';
    const cases = [
      { name: 'green', status: 0, after: '', diagnostic: null },
      {
        name: 'red',
        status: 1,
        after: 'echo "$1" >&2; cat noise.txt; exit 7',
        diagnostic: lateError
      },
      {
        name: 'unavailable',
        status: 3,
        after: 'exec sleep 10',
        diagnostic: null
      }
    ];
    const dir = repo({ 'noise.txt': noise });
    for (const { name, status, after, diagnostic } of cases) {
      const log = join(dir, `${name}.log`);
      const args = [
        '--timeout',
        '2',
        '--',
        'sh',
        '-c',
        `cat noise.txt; ${after}`,
        'gate',
        lateError
      ];
      const verbose = run(dir, args);
      const short = run(dir, ['--log', log, ...args]);
      assert.equal(verbose.status, status);
      assert.equal(short.status, status, short.stderr);
      assert.equal(short.record.verdict, name);
      assert.deepEqual(short.record, verbose.record);
      assert.ok(
        Buffer.byteLength(short.stdout + short.stderr) <
          Buffer.byteLength(verbose.stdout + verbose.stderr),
        name
      );
      assert.match(short.stderr, /log complete/);
      assert.ok(short.stderr.includes(log));
      const captured = readFileSync(log, 'utf8');
      assert.ok(captured.startsWith(noise));
      if (diagnostic) {
        assert.match(short.stderr, /error TS2322/);
        assert.ok(captured.includes(diagnostic));
      }
    }
  }
);

it(
  'reports actionable pnpm check failures and identifies inconclusive output',
  { skip },
  () => {
    const cases = [
      {
        check: '$ oxlint . --deny-warnings',
        failure: [
          '  \x1b[38;2;225;80;80;1m× eslint(no-debugger): `debugger` statement is not allowed\x1b[0m',
          '   ╭─[scripts/zz-probe.ts:1:1]',
          '   ╰────'
        ],
        evidence: /\[oxlint .*eslint\(no-debugger\).*scripts\/zz-probe\.ts:1:1/
      },
      {
        check: '$ oxfmt --check .',
        failure: [
          'Checking formatting...',
          'scripts/zz-probe.ts (0ms)',
          'Format issues found in above 1 files. Run without `--check` to fix.'
        ],
        evidence:
          /\[oxfmt --check \.\].*scripts\/zz-probe\.ts[\s\S]*Format issues found/
      },
      {
        check: '$ node scripts/gen-skills.ts --check',
        failure: [
          'skills registry out of sync: skills/work/implement-issue/templates/verify-run.sh'
        ],
        evidence:
          /\[node scripts\/gen-skills\.ts --check\].*skills registry out of sync:/
      },
      {
        check: '$ tsc',
        failure: [
          "scripts/zz-probe.ts(1,14): error TS2322: Type 'boolean' is not assignable to type 'number'."
        ],
        evidence: /\[tsc\].*scripts\/zz-probe\.ts.*error TS2322/
      },
      {
        check: '$ unknown-check',
        failure: ['something broke'],
        evidence: /inconclusive.*unknown-check.*captured log/i
      },
      {
        check: '$ node --test import.test.mjs',
        failure: [
          '✖ failing tests:',
          'test at import.test.mjs:1:1',
          '✖ import.test.mjs (161.197384ms)',
          "  'test failed'"
        ],
        evidence: /inconclusive.*node --test import\.test\.mjs.*captured log/i
      },
      {
        check: '$ cargo test --locked',
        failure: [
          'error: could not compile `gate-probe` due to 1 previous error',
          'error: test failed, to rerun pass `--lib`'
        ],
        evidence: /inconclusive.*cargo test --locked.*captured log/i
      }
    ];
    for (const { check, failure, evidence } of cases) {
      const dir = repo({
        'output.txt': [
          '$ pnpm check && pnpm skills:check && pnpm typecheck && pnpm test',
          check,
          ...failure,
          '[ELIFECYCLE] Command failed with exit code 1.',
          '[ELIFECYCLE] Command failed with exit code 1.'
        ].join('\n')
      });
      const log = join(dir, 'gate.log');
      const result = run(dir, [
        '--log',
        log,
        '--',
        'sh',
        '-c',
        'cat output.txt; exit 1'
      ]);
      assert.equal(result.status, 1, result.stderr);
      assert.match(result.stderr, evidence, check);
      assert.doesNotMatch(result.stderr, /ELIFECYCLE/);
      assert.ok(result.stderr.includes(log));
    }
  }
);

it(
  'reports multiple Node failures with their locations and errors amid passing and skipped tests',
  { skip },
  () => {
    const noise =
      '✔ reports an example: error TS2322: when appropriate (0.18ms)\n﹣ font test (npm font download unavailable) (0.13ms) # SKIP\n'.repeat(
        2500
      );
    const failure = (line: number, name: string, value: number) =>
      [
        `test at test/zz-probe.test.ts:${line}:1`,
        `✖ ${name} (2.036016ms)`,
        '  AssertionError [ERR_ASSERTION]: Expected values to be strictly equal:',
        '',
        `  ${value} !== 1`,
        '',
        `      at TestContext.<anonymous> (file:///work/src/test/zz-probe.test.ts:${line}:45)`,
        "    code: 'ERR_ASSERTION',",
        ''
      ].join('\n');
    const output = [
      "$ node --test 'test/*.test.ts'",
      noise,
      '✖ the export keeps its header row (2.036016ms)',
      noise,
      '✖ the export keeps its order (1.896073ms)',
      'ℹ fail 2',
      '✖ failing tests:',
      '',
      failure(3, 'the export keeps its header row', 2),
      failure(4, 'the export keeps its order', 3),
      '[ELIFECYCLE] Command failed with exit code 1.'
    ].join('\n');
    const dir = repo({ 'output.txt': output });
    const log = join(dir, 'gate.log');
    const result = run(dir, [
      '--log',
      log,
      '--',
      'sh',
      '-c',
      'cat output.txt; exit 1'
    ]);
    assert.equal(result.status, 1, result.stderr);
    assert.match(
      result.stderr,
      /\[node --test .*zz-probe\.test\.ts:3:1.*header row.*AssertionError.*2 !== 1/
    );
    assert.match(
      result.stderr,
      /\[node --test .*zz-probe\.test\.ts:4:1.*order.*AssertionError.*3 !== 1/
    );
    assert.doesNotMatch(result.stderr, /font test|when appropriate|ELIFECYCLE/);
    assert.ok(Buffer.byteLength(result.stderr) < Buffer.byteLength(output));
    assert.equal(readFileSync(log, 'utf8'), output);
  }
);

it(
  'reports the Node import error before the test-file failure summary',
  { skip },
  () => {
    const dir = repo({ 'import.test.mjs': 'import "./missing-module.mjs";\n' });
    const log = join(dir, 'gate.log');
    const args = [
      '--tool',
      NODE,
      '--',
      'node',
      '--test',
      '--test-reporter=spec',
      'import.test.mjs'
    ];
    const result = run(dir, ['--log', log, ...args]);
    assert.equal(result.status, 1, result.stderr);
    const captured = readFileSync(log, 'utf8');
    assert.match(captured, /Error \[ERR_MODULE_NOT_FOUND\]/);
    assert.match(
      result.stderr,
      /\[node --test .+\].*Error \[ERR_MODULE_NOT_FOUND\].*missing-module\.mjs/
    );
    assert.ok(result.stderr.includes(log));
  }
);

it(
  'reports Cargo compiler errors and test panics with their source locations',
  { skip },
  () => {
    const cases = [
      {
        output: [
          'error[E0308]: mismatched types',
          ' --> src/lib.rs:1:24',
          '  |',
          '  | expected `i32`, found `bool`',
          'error: could not compile `gate-probe` (lib) due to 1 previous error'
        ],
        evidence: /\[cargo test --locked\].*error\[E0308\].*src\/lib\.rs:1:24/
      },
      {
        output: [
          '---- tests::keeps_header_row stdout ----',
          '',
          "thread 'tests::keeps_header_row' (53) panicked at src/lib.rs:2:25:",
          'assertion `left == right` failed',
          '  left: 2',
          ' right: 1',
          'note: run with `RUST_BACKTRACE=1` environment variable to display a backtrace',
          'error: test failed, to rerun pass `--lib`'
        ],
        evidence:
          /\[cargo test --locked\].*keeps_header_row.*src\/lib\.rs:2:25.*assertion.*left: 2.*right: 1/
      }
    ];
    for (const { output, evidence } of cases) {
      const dir = repo({
        'output.txt': ['$ cargo test --locked', ...output].join('\n')
      });
      const log = join(dir, 'gate.log');
      const result = run(dir, [
        '--log',
        log,
        '--',
        'sh',
        '-c',
        'cat output.txt; exit 101'
      ]);
      assert.equal(result.status, 1, result.stderr);
      assert.equal(result.record.exit, 101);
      assert.match(result.stderr, evidence);
      assert.doesNotMatch(
        result.stderr,
        /error: could not compile|error: test failed/
      );
      assert.ok(result.stderr.includes(log));
    }
  }
);

it(
  'preserves the command status when the log is missing or truncated',
  { skip },
  () => {
    const dir = repo();
    const existing = join(dir, 'existing.log');
    writeFileSync(existing, 'another attempt\n');
    const missing = run(dir, [
      '--log',
      existing,
      '--',
      'sh',
      '-c',
      'echo diagnostic; exit 7'
    ]);
    assert.equal(missing.status, 1, missing.stderr);
    assert.equal(missing.record.exit, 7);
    assert.match(missing.stderr, /log missing/);
    assert.equal(readFileSync(existing, 'utf8'), 'another attempt\n');

    const log = join(dir, 'large.log');
    const truncated = run(dir, [
      '--log',
      log,
      '--filesize',
      '1',
      '--',
      'sh',
      '-c',
      'head -c 2097152 /dev/zero; exit 7'
    ]);
    assert.equal(truncated.status, 1, truncated.stderr);
    assert.equal(truncated.record.exit, 7);
    assert.match(truncated.stderr, /log truncated.*omitted bytes unknown/);
    assert.equal(readFileSync(log).length, 1_048_576);
  }
);

describe('green, red and "could not run" are three different answers', () => {
  it(
    'green: the command ran on the commit and the toolchain it names',
    { skip },
    () => {
      const dir = repo();
      const out = run(dir, [
        '--tool',
        NODE,
        '--expect',
        `node=${process.version}`,
        '--',
        'node',
        'gate.js'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.match(out.stdout, new RegExp(`gate ran on ${process.version}`));
      assert.equal(out.record.verdict, 'green');
      assert.deepEqual(out.record.source, {
        kind: 'commit',
        commit: head(dir)
      });
      assert.deepEqual(out.record.toolchain, [
        { tool: 'node', expected: process.version, resolved: process.version }
      ]);
      assert.equal(out.record.exit, 0);
      assert.equal(out.record.limits.wall_s, 900);
    }
  );

  it(
    'red: a failing command is a failure of the change, with its own status',
    { skip },
    () => {
      const out = run(repo(), [
        '--tool',
        NODE,
        '--',
        'node',
        '-e',
        'process.exit(3)'
      ]);
      assert.equal(out.status, 1);
      assert.equal(out.record.verdict, 'red');
      assert.equal(out.record.exit, 3);
    }
  );

  it(
    'another runtime than the expected one stops before the command, and is not red',
    { skip },
    () => {
      const dir = repo({
        'gate.js': 'require("fs").writeFileSync("ran", "1");\n'
      });
      const out = run(dir, [
        '--tool',
        NODE,
        '--expect',
        'node=v0.',
        '--',
        'node',
        'gate.js'
      ]);
      assert.equal(out.status, 3);
      assert.equal(out.record.verdict, 'unavailable');
      assert.match(
        out.record.reason,
        /wrong toolchain: node resolves to v\d+\S* inside the runner, expected v0\./
      );
      assert.equal(out.record.exit, null);
      assert.doesNotMatch(out.stdout, /gate ran/);
    }
  );

  it('a tool that does not resolve at all is the same stop', { skip }, () => {
    const out = run(repo(), ['--expect', 'no-such-tool=1', '--', 'true']);
    assert.equal(out.status, 3);
    assert.match(out.record.reason, /no-such-tool resolves to nothing/);
  });

  it(
    'a number the expectation ends in ends in the resolved version too',
    { skip },
    () => {
      const dir = repo();
      const expecting = (printed: string, version: string) => {
        const bin = mkdtempSync(join(tmpdir(), 'verify-run-tool-'));
        dirs.push(bin);
        for (const [tool, line] of [
          ['first', 'first 1.0'],
          ['tool', printed]
        ] as const) {
          writeFileSync(join(bin, tool), `#!/bin/sh\necho '${line}'\n`);
          chmodSync(join(bin, tool), 0o755);
        }
        const expect = ['--expect', 'first=first 1', '--expect'];
        return run(dir, [
          '--tool',
          bin,
          ...expect,
          `tool=${version}`,
          '--',
          'true'
        ]);
      };
      for (const [printed, version] of [
        ['Python 3.10.12', 'Python 3.10.1'],
        ['v220.1.0', 'v22']
      ] as const) {
        const out = expecting(printed, version);
        assert.equal(out.status, 3, `${version} took ${printed}`);
        assert.equal(
          out.record.reason,
          `wrong toolchain: tool resolves to ${printed} inside the runner, expected ${version}`
        );
      }
      for (const [printed, version] of [
        ['v22.14.0', 'v22.14.0'],
        ['v22.14.0', 'v22.'],
        ['v22.14.0', 'v'],
        ['1.3.2', '1.3'],
        ['1.3.2+abc123', '1.3.2'],
        ['GNU Make 4.4', 'GNU Make 4.4'],
        ['GNU Make 4.4.1', 'GNU Make 4.4'],
        ['rustc 1.100.1 (20ddd0171 2026-11-25)', 'rustc 1.100.1']
      ] as const) {
        const out = expecting(printed, version);
        assert.equal(out.status, 0, `${version} refused ${printed}`);
      }
    }
  );

  it(
    'an expected version may hold a space, and each expectation stays one',
    { skip },
    () => {
      const dir = repo();
      const bin = mkdtempSync(join(tmpdir(), 'verify-run-tool-'));
      dirs.push(bin);
      // It reads its input, which must not be the list of expectations.
      writeFileSync(
        join(bin, 'rustc'),
        '#!/bin/sh\ncat > /dev/null\necho "rustc 1.100.1 (20ddd0171 2026-11-25)"\n'
      );
      chmodSync(join(bin, 'rustc'), 0o755);
      const expecting = (version: string) =>
        run(dir, [
          '--tool',
          bin,
          '--tool',
          NODE,
          '--expect',
          `rustc=${version}`,
          '--expect',
          `node=${process.version}`,
          '--',
          'true'
        ]);
      const out = expecting('rustc 1.100.1');
      assert.equal(out.status, 0, out.stderr);
      assert.deepEqual(
        out.record.toolchain.map((entry: any) => [entry.tool, entry.expected]),
        [
          ['rustc', 'rustc 1.100.1'],
          ['node', process.version]
        ]
      );
      const other = expecting('rustc 1.99.');
      assert.equal(other.status, 3);
      assert.match(
        other.record.reason,
        /rustc resolves to rustc 1\.100\.1 .* expected rustc 1\.99\./
      );
    }
  );

  it(
    'a command the runner cannot start is no verdict, and is named',
    { skip },
    () => {
      const dir = repo({ 'gate.sh': 'true\n' });
      // `cd` is a builtin of the runner's shell, and no program; `gate.sh` is not executable.
      for (const command of ['no-such-manager', 'cd', './none', './gate.sh']) {
        const out = run(dir, ['--', command, 'test']);
        assert.equal(out.status, 3, command);
        assert.equal(out.record.verdict, 'unavailable');
        assert.ok(out.record.reason.includes(command), out.record.reason);
        assert.equal(out.record.exit, null);
      }
      chmodSync(join(dir, 'gate.sh'), 0o755);
      assert.equal(run(dir, ['--tree', '--', './gate.sh']).status, 0);
    }
  );

  it(
    'a command that started keeps its status, also one the runner uses itself',
    { skip },
    () => {
      const dir = repo();
      for (const status of [96, 97, 98, 127]) {
        const out = run(dir, ['--', 'sh', '-c', `exit ${status}`]);
        assert.equal(out.status, 1, String(status));
        assert.equal(out.record.verdict, 'red');
        assert.equal(out.record.exit, status);
      }
    }
  );

  it(
    'a command that does not finish hits the wall clock and is unknown, not red',
    { skip },
    () => {
      const out = run(repo(), ['--timeout', '2', '--', 'sleep', '30']);
      assert.equal(out.status, 3);
      assert.match(out.record.reason, /limit was hit/);
    }
  );

  it('without a way to make the boundary there is no verdict at all', () => {
    // Everything the script needs except bubblewrap.
    const bin = mkdtempSync(join(tmpdir(), 'verify-run-bin-'));
    dirs.push(bin);
    for (const tool of [
      'sh',
      'git',
      'tar',
      'sha256sum',
      'sed',
      'tr',
      'cut',
      'head',
      'mktemp',
      'cat',
      'prlimit',
      'timeout',
      'awk',
      'grep',
      'sort',
      'cmp',
      'readlink',
      'rm',
      'mkdir'
    ]) {
      const real = spawnSync('sh', ['-c', `command -v ${tool}`], {
        encoding: 'utf8'
      }).stdout.trim();
      if (real) symlinkSync(real, join(bin, tool));
    }
    const out = run(repo(), ['--', 'true'], { PATH: bin });
    assert.equal(out.status, 3, out.stderr);
    assert.equal(out.record.verdict, 'unavailable');
    assert.match(out.record.reason, /no OS-enforced runner: bubblewrap/);
  });

  it('a call it cannot read is a usage error, before anything runs', () => {
    assert.equal(run(repo(), ['--']).status, 2);
    assert.equal(run(repo(), ['--timeout', 'soon', '--', 'true']).status, 2);
    assert.equal(
      run(repo(), ['--deps', 'node_modules', '--', 'true']).status,
      2
    );
  });
});

describe('the boundary', () => {
  it(
    'nothing of the caller is inside: no network, no home, no way to write the source',
    { skip },
    () => {
      const dir = repo();
      const outside = mkdtempSync(join(tmpdir(), 'verify-run-outside-'));
      dirs.push(outside);
      writeFileSync(join(outside, 'marker'), 'x');
      const out = run(
        dir,
        [
          '--tool',
          NODE,
          '--',
          'sh',
          '-c',
          [
            `test -e ${join(outside, 'marker')} && echo MARKER`,
            `test -e ${join(dir, '.git')} && echo GIT-DIR`,
            `test -e ${join(ROOT, 'package.json')} && echo REPO`,
            'echo x > /source/y 2>/dev/null && echo SOURCE-WRITABLE',
            'echo x > new.txt && echo scratch-ok',
            `node -e "require('net').connect(53, '1.1.1.1').on('connect', () => { console.log('NETWORK'); process.exit(0); }).on('error', () => process.exit(0)); setTimeout(() => process.exit(0), 1500);"`,
            'echo "env:$(env | cut -d= -f1 | sort | tr "\\n" " ")"'
          ].join('; ')
        ],
        { SECRET_TOKEN: 'do-not-pass', SSH_AUTH_SOCK: '/tmp/agent.sock' }
      );
      assert.equal(out.status, 0, out.stderr);
      assert.doesNotMatch(
        out.stdout,
        /MARKER|GIT-DIR|REPO|SOURCE-WRITABLE|NETWORK/
      );
      assert.match(out.stdout, /scratch-ok/);
      assert.match(out.stdout, /env:CI HOME LANG OLDPWD PATH PWD TMPDIR \n/);
      // What the command wrote stayed in the scratch that is gone.
      assert.ok(!existsSync(join(dir, 'new.txt')));
    }
  );

  it(
    'a filter the checkout configures is not run to make the snapshot',
    { skip },
    () => {
      const dir = repo({ '.gitattributes': '*.js filter=marker\n' });
      const ran = join(dir, 'filter-ran');
      spawnSync(
        'git',
        ['config', 'filter.marker.smudge', `sh -c 'touch ${ran}; cat'`],
        { cwd: dir }
      );
      spawnSync('git', ['config', 'filter.marker.required', 'true'], {
        cwd: dir
      });
      const out = run(dir, ['--tool', NODE, '--', 'node', 'gate.js']);
      assert.equal(out.status, 0, out.stderr);
      assert.ok(
        !existsSync(ran),
        'the smudge filter ran while the snapshot was written'
      );
    }
  );

  it(
    'the command cannot forge what the runner reports about it',
    { skip },
    () => {
      const out = run(repo(), [
        '--tool',
        NODE,
        '--expect',
        `node=${process.version}`,
        '--',
        'sh',
        '-c',
        'printf "node\\tv0.\\tv0.0.0\\n" >&3; echo forged >&4; exit 0'
      ]);
      // Both descriptors are closed before the command starts: its writes fail, the record holds.
      assert.equal(out.record.toolchain.length, 1);
      assert.equal(out.record.toolchain[0].resolved, process.version);
    }
  );
});

describe('the source', () => {
  it(
    '--tree is the working tree as it stands: the uncommitted change and the untracked file, not the ignored one',
    { skip },
    () => {
      const dir = repo();
      writeFileSync(join(dir, 'gate.js'), 'console.log("changed gate");\n');
      writeFileSync(join(dir, 'untracked.txt'), 'new\n');
      writeFileSync(join(dir, 'ignored.txt'), 'no\n');
      const out = run(dir, [
        '--tree',
        '--tool',
        NODE,
        '--',
        'sh',
        '-c',
        'node gate.js; ls'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.match(out.stdout, /changed gate/);
      assert.match(out.stdout, /untracked\.txt/);
      assert.doesNotMatch(out.stdout, /ignored\.txt/);
      assert.equal(out.record.source.kind, 'tree');
      assert.equal(out.record.source.head, head(dir));
      assert.match(out.record.source.content, /^sha256:[0-9a-f]{64}$/);

      // The identity follows the content: another change is another source.
      writeFileSync(join(dir, 'untracked.txt'), 'newer\n');
      const again = run(dir, ['--tree', '--', 'true']);
      assert.notEqual(again.record.source.content, out.record.source.content);
    }
  );

  it(
    '--tree: a name that is not ASCII is a name like any other, and one with a quote still stops',
    { skip },
    () => {
      const dir = repo({
        'docs/Einführung.md': 'tracked\n',
        'docs/Überholt.md': 'deleted\n'
      });
      writeFileSync(join(dir, 'docs/Größe.md'), 'untracked\n');
      rmSync(join(dir, 'docs/Überholt.md'));
      const out = run(dir, ['--tree', '--', 'ls', 'docs']);
      assert.equal(out.status, 0, out.stderr);
      assert.deepEqual(out.stdout.trim().split('\n').toSorted(), [
        'Einführung.md',
        'Größe.md'
      ]);
      writeFileSync(join(dir, 'a "quote"'), 'x\n');
      const quoted = run(dir, ['--tree', '--', 'true']);
      assert.equal(quoted.status, 3);
      assert.match(quoted.record.reason, /a file name holds/);
    }
  );

  it(
    'a red without the files of a submodule names it; a gate that passes is green',
    { skip },
    () => {
      const dir = repo();
      const lib = repo();
      const git = (...args: string[]) =>
        assert.equal(spawnSync('git', args, { cwd: dir }).status, 0);
      git(
        '-c',
        'protocol.file.allow=always',
        'submodule',
        '--quiet',
        'add',
        lib,
        'vendor/größe'
      );
      git('commit', '-qm', 'submodule');
      const needs = ['--', 'test', '-f', 'vendor/größe/gate.js'];
      const fails = ['--', 'false'];
      const lacking = (...args: string[]) => {
        const out = run(dir, args);
        assert.equal(out.status, 1, args.join(' '));
        assert.equal(out.record.verdict, 'red');
        assert.match(
          out.record.reason,
          /exited 1 .*, without the files of a submodule: vendor\/größe$/
        );
      };
      lacking('--commit', 'HEAD', ...needs);
      lacking('--commit', 'HEAD', '--ref', 'main', ...needs);
      assert.equal(run(dir, ['--commit', 'HEAD', '--', 'true']).status, 0);

      // The working tree has it checked out: the files are there, and a failure is one.
      assert.equal(run(dir, ['--tree', ...needs]).status, 0);
      assert.doesNotMatch(
        run(dir, ['--tree', ...fails]).record.reason,
        /submodule/
      );
      git('submodule', '--quiet', 'deinit', '-f', 'vendor/größe');
      lacking('--tree', ...needs);
      assert.equal(run(dir, ['--tree', '--', 'true']).status, 0);

      // A commit from before the submodule lacks nothing.
      assert.doesNotMatch(
        run(dir, ['--commit', 'HEAD~1', ...fails]).record.reason,
        /submodule/
      );
    }
  );

  it(
    '--tree: a tracked file a sparse checkout leaves out is missing, not deleted',
    { skip },
    () => {
      const dir = repo({
        'app/main.js': '\n',
        'app/old.js': '\n',
        'tests/main.test.js': 'process.exit(1);\n'
      });
      const sparse = (...args: string[]) =>
        assert.equal(
          spawnSync('git', ['sparse-checkout', ...args], { cwd: dir }).status,
          0
        );
      sparse('init', '--cone');
      sparse('set', 'app');
      assert.ok(!existsSync(join(dir, 'tests')));
      const out = run(dir, ['--tree', '--', 'echo', 'ran']);
      assert.equal(out.status, 3, out.stderr);
      assert.equal(out.record.verdict, 'unavailable');
      assert.match(out.record.reason, /sparse.*tests\/main\.test\.js/);
      assert.doesNotMatch(out.stdout, /ran/);

      // With every tracked file selected, a deletion is part of the change as ever.
      sparse('set', 'app', 'tests');
      rmSync(join(dir, 'app/old.js'));
      const whole = run(dir, ['--tree', '--', 'ls', 'app', 'tests']);
      assert.equal(whole.status, 0, whole.stderr);
      assert.match(whole.stdout, /main\.test\.js/);
      assert.doesNotMatch(whole.stdout, /old\.js/);
    }
  );

  /**
   * A working tree with a submodule that has one of its own, and a repository it does not track.
   * Each holds a file tracked although a rule ignores it, a changed, a deleted, an untracked and an ignored file, and a directory that a link
   * out of the repository has replaced.
   */
  const nesting = () => {
    const git = (cwd: string, ...args: string[]) => {
      const out = spawnSync(
        'git',
        ['-c', 'protocol.file.allow=always', ...args],
        { cwd, encoding: 'utf8' }
      );
      assert.equal(out.status, 0, `git ${args.join(' ')}: ${out.stderr}`);
    };
    const outside = mkdtempSync(join(tmpdir(), 'verify-run-'));
    dirs.push(outside);
    writeFileSync(join(outside, 'b.txt'), 'outside\n');
    const files = {
      'deep/a.txt': 'old\n',
      'gone.txt': 'x\n',
      'moved/b.txt': 'x\n'
    };
    const library = () => {
      const at = repo(files);
      writeFileSync(join(at, 'deep/ignored.txt'), 'tracked\n');
      git(at, 'add', '-f', 'deep/ignored.txt');
      git(at, 'commit', '-qm', 'tracked all the same');
      return at;
    };
    const inner = library();
    const lib = library();
    git(lib, 'submodule', '--quiet', 'add', inner, 'inner');
    git(lib, 'commit', '-qm', 'submodule');
    const dir = repo();
    git(dir, 'submodule', '--quiet', 'add', lib, 'lib');
    git(dir, 'submodule', '--quiet', 'update', '--init', '--recursive');
    git(dir, 'commit', '-qm', 'submodule');
    git(dir, 'clone', '-q', inner, 'own');
    for (const nested of ['lib', 'lib/inner', 'own']) {
      const at = join(dir, nested);
      writeFileSync(join(at, 'deep/a.txt'), 'changed\n');
      writeFileSync(join(at, 'deep/new "q"\t\\n\n.txt'), 'x\n');
      symlinkSync('deep', join(at, 'link'));
      rmSync(join(at, 'gone.txt'));
      rmSync(join(at, 'moved'), { recursive: true });
      symlinkSync(outside, join(at, 'moved'));
      writeFileSync(join(at, 'ignored.txt'), 'local\n');
      mkdirSync(join(at, 'node_modules'));
      writeFileSync(join(at, 'node_modules/dep.js'), 'local\n');
    }
    return dir;
  };

  for (const refs of [[], ['--ref', 'main']])
    it(
      `--tree: a nested repository brings the files its own Git lists, nothing it ignores and no metadata (${refs.join(' ') || 'no ref'})`,
      { skip },
      () => {
        const dir = nesting();
        const list =
          'find lib own ! -type d -print0 | LC_ALL=C sort -z | tr "\\n\\0" "?\\n"; cat lib/deep/a.txt lib/inner/deep/a.txt own/deep/a.txt; find . -mindepth 2 -name .git';
        const args = ['--tree', ...refs, '--', 'sh', '-c', list];
        const expected = [
          ...['lib', 'lib/inner', 'own'].flatMap((at) =>
            [
              '.gitignore',
              'deep/a.txt',
              'deep/ignored.txt',
              'deep/new "q"\t\\n?.txt',
              'gate.js',
              'link',
              'moved',
              'pnpm-lock.yaml'
            ].map((file) => `${at}/${file}`)
          ),
          'lib/.gitmodules'
        ].toSorted();
        // A hook's environment names the outer repository, which is not the one to ask.
        const hook: Record<string, string> = {
          GIT_DIR: join(dir, '.git'),
          GIT_INDEX_FILE: join(dir, '.git/index')
        };
        for (const env of [{}, hook]) {
          const out = run(dir, args, env);
          assert.equal(out.status, 0, out.stderr);
          assert.deepEqual(out.stdout.trim().split('\n'), [
            ...expected,
            'changed',
            'changed',
            'changed'
          ]);
        }
      }
    );

  it(
    '--tree: listing a nested repository starts nothing it configures',
    { skip },
    () => {
      const dir = nesting();
      const ran = join(dir, 'own/.git/ran');
      const hook = join(dir, 'own/.git/monitor');
      writeFileSync(hook, `#!/bin/sh\ntouch '${ran}'\n`, { mode: 0o755 });
      for (const args of [
        ['config', 'core.fsmonitor', hook],
        ['update-index', '--fsmonitor']
      ])
        spawnSync('git', args, { cwd: join(dir, 'own') });
      rmSync(ran, { force: true });
      const out = run(dir, ['--tree', '--', 'test', '-f', 'own/gate.js']);
      assert.equal(out.status, 0, out.stderr);
      assert.ok(!existsSync(ran));
    }
  );

  it(
    '--tree: a nested repository whose files cannot be listed is no verdict',
    { skip },
    () => {
      for (const nested of ['lib', 'lib/inner']) {
        // A pointer to nothing, and a directory that is no repository: Git would go on to the
        // one around it.
        for (const broken of ['file', 'directory']) {
          const dir = nesting();
          const at = join(dir, nested, '.git');
          rmSync(at);
          if (broken === 'file') writeFileSync(at, 'gitdir: ../nowhere\n');
          else mkdirSync(at);
          const out = run(dir, ['--tree', '--', 'echo', 'ran']);
          assert.equal(out.status, 3, `${nested}, ${broken}: ${out.stderr}`);
          assert.equal(out.record.verdict, 'unavailable');
          assert.match(
            out.record.reason,
            new RegExp(`cannot list .* nested repository ${nested}: .+`)
          );
          assert.doesNotMatch(out.stdout, /ran/);
        }
      }
    }
  );

  it(
    '--tree: a link replaced by a directory of repositories brings no more than they list',
    { skip },
    () => {
      const dir = nesting();
      const git = (...args: string[]) =>
        assert.equal(spawnSync('git', args, { cwd: dir }).status, 0);
      symlinkSync('deep', join(dir, 'vendor'));
      git('add', 'vendor');
      git('commit', '-qm', 'link');
      rmSync(join(dir, 'vendor'));
      mkdirSync(join(dir, 'vendor'));
      writeFileSync(join(dir, 'vendor/plain.txt'), 'x\n');
      git('clone', '-q', 'own', 'vendor/widget');
      writeFileSync(join(dir, 'vendor/widget/ignored.txt'), 'local\n');
      for (const refs of [[], ['--ref', 'main']]) {
        const list = 'ls -A vendor vendor/widget';
        const out = run(dir, ['--tree', ...refs, '--', 'sh', '-c', list]);
        assert.equal(out.status, 0, out.stderr);
        assert.match(out.stdout, /^plain\.txt$/m);
        assert.match(out.stdout, /^gate\.js$/m);
        assert.doesNotMatch(out.stdout, /^(\.git|ignored\.txt)$/m);
      }
    }
  );

  it(
    '--tree: a submodule of a nested repository turned into plain files is no verdict',
    { skip },
    () => {
      const dir = nesting();
      // A tracked file turned into a directory is an ordinary edit: its files are listed.
      rmSync(join(dir, 'lib/gate.js'));
      mkdirSync(join(dir, 'lib/gate.js'));
      writeFileSync(join(dir, 'lib/gate.js/part.js'), 'x\n');
      const split = run(dir, ['--tree', '--', 'cat', 'lib/gate.js/part.js']);
      assert.equal(split.status, 0, split.stderr);
      rmSync(join(dir, 'lib/inner/.git'));
      const out = run(dir, ['--tree', '--', 'echo', 'ran']);
      assert.equal(out.status, 3, out.stderr);
      assert.match(out.record.reason, /nested repository lib: .*lib\/inner/);
      assert.doesNotMatch(out.stdout, /ran/);
    }
  );

  const bound = boundByPermissions();
  // Git cannot open the first, and sees the names in the second without reaching the files.
  for (const mode of [0o000, 0o600])
    it(
      `--tree: a directory of a nested repository that cannot be read is no verdict (${mode.toString(8)})`,
      { skip: skip || (!bound && 'nothing here binds root to permissions') },
      () => {
        const dir = nesting();
        const tree = () =>
          run(dir, ['--tree', '--', 'echo', 'ran'], {}, bound ?? []);
        // One the repository ignores is not part of it.
        chmodSync(join(dir, 'lib/node_modules'), 0o000);
        const whole = tree();
        chmodSync(join(dir, 'lib/deep'), mode);
        const out = tree();
        chmodSync(join(dir, 'lib/deep'), 0o755);
        chmodSync(join(dir, 'lib/node_modules'), 0o755);
        assert.equal(whole.status, 0, whole.stderr);
        assert.equal(out.status, 3, out.stderr);
        assert.match(out.record.reason, /nested repository lib: .*deep/);
        assert.doesNotMatch(out.stdout, /ran/);
      }
    );

  for (const locked of ['locked.txt', 'locked'])
    it(
      `--tree: a source that cannot be read in full is no verdict (${locked})`,
      { skip: skip || (!bound && 'nothing here binds root to permissions') },
      () => {
        const dir = repo({
          'locked.txt': 'x\n',
          'locked/deep/file.txt': 'x\n'
        });
        const tree = () =>
          run(dir, ['--tree', '--', 'echo', 'ran'], {}, bound ?? []);
        const whole = tree();
        assert.equal(whole.status, 0, whole.stderr);

        chmodSync(join(dir, locked), 0o000);
        const out = tree();
        chmodSync(join(dir, locked), 0o755);
        assert.equal(out.status, 3, out.stderr);
        assert.equal(out.record.verdict, 'unavailable');
        assert.match(
          out.record.reason,
          /cannot copy the working tree: .*locked/
        );
        assert.doesNotMatch(out.stdout, /ran/);
      }
    );

  it(
    '--tree: the identity follows an executable bit and a link, and a link to nothing is no obstacle',
    { skip },
    () => {
      const dir = repo({ 'tool.sh': 'true\n', 'sub/a.txt': 'x\n' });
      symlinkSync('nowhere', join(dir, 'dangling'));
      symlinkSync('sub', join(dir, 'to-directory'));
      const content = () => {
        const out = run(dir, ['--tree', '--', 'true']);
        assert.equal(out.status, 0, out.stderr);
        return out.record.source.content as string;
      };
      const before = content();
      assert.equal(content(), before);
      chmodSync(join(dir, 'tool.sh'), 0o755);
      const executable = content();
      assert.notEqual(executable, before);
      rmSync(join(dir, 'dangling'));
      symlinkSync('elsewhere', join(dir, 'dangling'));
      assert.notEqual(content(), executable);
    }
  );

  it(
    '--commit is that commit, whatever the working tree holds now',
    { skip },
    () => {
      const dir = repo();
      writeFileSync(join(dir, 'gate.js'), 'process.exit(1);\n');
      const out = run(dir, [
        '--commit',
        'HEAD',
        '--tool',
        NODE,
        '--',
        'node',
        'gate.js'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.match(out.stdout, /gate ran on/);
    }
  );

  it(
    'dependencies come along read-only, and only for the lockfile they were installed from',
    { skip },
    () => {
      const dir = repo();
      mkdirSync(join(dir, 'node_modules', 'dep'), { recursive: true });
      writeFileSync(
        join(dir, 'node_modules', 'dep', 'index.js'),
        'module.exports = "dep-ok";\n'
      );
      const args = [
        '--deps',
        'node_modules',
        '--lock',
        'pnpm-lock.yaml',
        '--tool',
        NODE
      ];
      const out = run(dir, [
        ...args,
        '--',
        'sh',
        '-c',
        'node -e "console.log(require(\'dep\'))"; echo x > node_modules/dep/new 2>/dev/null && echo DEPS-WRITABLE; true'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.match(out.stdout, /dep-ok/);
      assert.doesNotMatch(out.stdout, /DEPS-WRITABLE/);

      // The working tree's lockfile moved on: what is installed there is not this commit's.
      writeFileSync(
        join(dir, 'pnpm-lock.yaml'),
        'lockfileVersion: 9\n# changed\n'
      );
      const stale = run(dir, [...args, '--', 'true']);
      assert.equal(stale.status, 3);
      assert.match(stale.record.reason, /do not match the selected lockfile/);

      // …and with --tree the changed lockfile IS the source's, so they match again.
      assert.equal(run(dir, ['--tree', ...args, '--', 'true']).status, 0);

      rmSync(join(dir, 'node_modules'), { recursive: true });
      const missing = run(dir, ['--tree', ...args, '--', 'true']);
      assert.equal(missing.status, 3);
      assert.match(missing.record.reason, /missing dependency input/);
    }
  );
});

describe('other inputs', () => {
  it(
    '--input exposes a directory read-only at its own path, and a missing one is no verdict',
    { skip },
    () => {
      const store = mkdtempSync(join(tmpdir(), 'verify-run-store-'));
      dirs.push(store);
      writeFileSync(join(store, 'pkg.tgz'), 'artifact');
      const out = run(repo(), [
        '--input',
        store,
        '--',
        'sh',
        '-c',
        `cat ${join(store, 'pkg.tgz')}; echo x > ${join(store, 'new')} 2>/dev/null && echo STORE-WRITABLE; true`
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.match(out.stdout, /artifact/);
      assert.doesNotMatch(out.stdout, /STORE-WRITABLE/);
      const missing = run(repo(), [
        '--input',
        join(store, 'nope'),
        '--',
        'true'
      ]);
      assert.equal(missing.status, 3);
      assert.match(missing.record.reason, /missing input/);
    }
  );
});

describe('the Git history a gate needs', () => {
  const git = (dir: string, ...args: string[]) => {
    const out = spawnSync('git', ['-c', 'tag.gpgsign=false', ...args], {
      cwd: dir,
      encoding: 'utf8'
    });
    assert.equal(out.status, 0, `git ${args.join(' ')}: ${out.stderr}`);
    return out.stdout.trim();
  };

  it(
    'a carried ref resolves inside to the commit it names outside, under its full name, with its history',
    { skip },
    () => {
      const dir = repo();
      const first = head(dir);
      git(dir, 'commit', '-q', '--allow-empty', '-m', 'release');
      const release = head(dir);
      git(dir, 'update-ref', 'refs/remotes/origin/main', release);
      git(dir, 'reset', '-q', '--hard', first);
      git(dir, 'commit', '-q', '--allow-empty', '-m', 'work');

      const out = run(dir, [
        '--ref',
        'origin/main',
        '--',
        'sh',
        '-c',
        'git rev-parse refs/remotes/origin/main; git merge-base HEAD origin/main; git rev-list --count origin/main'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.deepEqual(out.stdout.trim().split('\n'), [release, first, '2']);
    }
  );

  it(
    "--tree: HEAD is the checkout's, and the index lists the files the snapshot took",
    { skip },
    () => {
      const dir = repo({ 'gone.txt': 'x\n' });
      git(dir, 'update-ref', 'refs/remotes/origin/main', 'HEAD');
      writeFileSync(join(dir, 'gate.js'), 'console.log("changed");\n');
      writeFileSync(join(dir, 'untracked.txt'), 'new\n');
      writeFileSync(join(dir, 'ignored.txt'), 'no\n');
      rmSync(join(dir, 'gone.txt'));

      const out = run(dir, [
        '--tree',
        '--ref',
        'origin/main',
        '--',
        'sh',
        '-c',
        'git rev-parse HEAD; git ls-files; echo --; git diff-files --name-only; git diff-index --cached --name-status HEAD'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.deepEqual(out.stdout.trim().split('\n'), [
        head(dir),
        '.gitignore',
        'gate.js',
        'pnpm-lock.yaml',
        'untracked.txt',
        '--',
        'M\tgate.js',
        'D\tgone.txt',
        'A\tuntracked.txt'
      ]);
    }
  );

  it(
    'the carried repository stands alone: no hook, no remote, no credential helper, no alternates, no other ref or object',
    { skip },
    () => {
      const origin = repo();
      const dir = mkdtempSync(join(tmpdir(), 'verify-run-clone-'));
      const template = mkdtempSync(join(tmpdir(), 'verify-run-template-'));
      dirs.push(dir, template);
      git(dir, 'clone', '-q', '--shared', origin, '.');
      git(dir, 'config', 'user.name', 't');
      git(dir, 'config', 'user.email', 't@example.invalid');
      git(dir, 'config', 'credential.helper', 'store');
      mkdirSync(join(template, 'hooks'));
      for (const hooks of [join(dir, '.git', 'hooks'), join(template, 'hooks')])
        writeFileSync(join(hooks, 'pre-commit'), '#!/bin/sh\n', {
          mode: 0o755
        });
      const main = head(dir);
      git(dir, 'checkout', '-q', '-b', 'private');
      git(dir, 'commit', '-q', '--allow-empty', '-m', 'not carried');
      const unrelated = head(dir);
      git(dir, 'checkout', '-q', '-');
      writeFileSync(join(dir, 'gate.js'), 'stashed\n');
      git(dir, 'stash', 'push', '-q');

      for (const source of [['--commit', 'HEAD'], ['--tree']]) {
        const out = run(
          dir,
          [
            ...source,
            '--ref',
            'origin/main',
            '--',
            'sh',
            '-c',
            [
              'git for-each-ref --format="%(refname)"',
              'git config --local --name-only --list | grep -v "^core\\."',
              'find .git -path "*hooks*" -o -name alternates -o -name logs -o -type l',
              `git cat-file -e ${unrelated} 2>/dev/null && echo UNRELATED`,
              `grep -rlF -e ${dir} -e ${origin} .git`,
              'git fsck --full --unreachable --no-progress 2>&1',
              'git rev-parse HEAD'
            ].join('; ')
          ],
          // What a caller started by a Git hook, or with a template of its own, has set.
          { GIT_DIR: join(dir, '.git'), GIT_TEMPLATE_DIR: template }
        );
        assert.equal(out.status, 0, out.stderr);
        assert.deepEqual(
          out.stdout.trim().split('\n'),
          ['refs/remotes/origin/main', main],
          source.join(' ')
        );
      }
      assert.equal(git(dir, 'config', 'credential.helper'), 'store');
      assert.equal(head(dir), main);
    }
  );

  it(
    'the record names every carried ref with its commit, and none where none was asked for',
    { skip },
    () => {
      const dir = repo();
      const main = head(dir);
      git(dir, 'update-ref', 'refs/remotes/origin/main', main);
      git(dir, 'tag', '-a', 'v1', '-m', 'release');
      git(dir, 'commit', '-q', '--allow-empty', '-m', 'work');
      const out = run(dir, [
        '--ref',
        'origin/main',
        '--ref',
        'v1',
        '--',
        'git',
        'rev-parse',
        'v1^{commit}'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.equal(out.stdout.trim(), main);
      assert.deepEqual(out.record.refs, [
        { ref: 'refs/remotes/origin/main', commit: main },
        { ref: 'refs/tags/v1', commit: main }
      ]);
      assert.deepEqual(out.record.source, {
        kind: 'commit',
        commit: head(dir)
      });

      const without = run(dir, ['--', 'sh', '-c', 'test ! -e .git']);
      assert.equal(without.status, 0, without.stderr);
      assert.deepEqual(without.record.refs, []);
    }
  );

  it(
    'an annotated tag stays one, so a check can describe the source by it',
    { skip },
    () => {
      const dir = repo();
      git(dir, 'tag', '-a', 'v1.0', '-m', 'release');
      git(dir, 'tag', 'light');
      const out = run(dir, [
        '--ref',
        'v1.0',
        '--ref',
        'light',
        '--',
        'sh',
        '-c',
        'git describe HEAD; git rev-parse v1.0; git cat-file -t light'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.deepEqual(out.stdout.trim().split('\n'), [
        'v1.0',
        git(dir, 'rev-parse', 'v1.0'),
        'commit'
      ]);
    }
  );

  it(
    'a ref that does not resolve is no verdict, and the command never runs without it',
    { skip },
    () => {
      const dir = repo();
      for (const ref of ['origin/main', 'HEAD~0', head(dir), 'refs/heads/*']) {
        const out = run(dir, [
          '--ref',
          'main',
          '--ref',
          ref,
          '--',
          'echo',
          'ran'
        ]);
        assert.equal(out.status, 3, ref);
        assert.equal(out.record.verdict, 'unavailable');
        assert.ok(out.record.reason.includes(ref), out.record.reason);
        assert.doesNotMatch(out.stdout, /ran/);
      }
      assert.equal(run(dir, ['--ref']).status, 2);
      assert.equal(run(dir, ['--ref', '', '--', 'true']).status, 2);
    }
  );

  it(
    'a checkout that does not hold the whole history cannot carry it',
    { skip },
    () => {
      const origin = repo();
      git(origin, 'commit', '-q', '--allow-empty', '-m', 'second');
      const dir = mkdtempSync(join(tmpdir(), 'verify-run-shallow-'));
      dirs.push(dir);
      git(dir, 'clone', '-q', '--depth', '1', `file://${origin}`, '.');
      const out = run(dir, ['--ref', 'origin/main', '--', 'true']);
      assert.equal(out.status, 3);
      assert.match(out.record.reason, /cannot carry the Git history/);
    }
  );

  it(
    'an incomplete history is named by the ref it belongs to, not by the ones that are whole',
    { skip },
    () => {
      const origin = repo();
      git(origin, 'config', 'uploadpack.allowFilter', 'true');
      git(origin, 'checkout', '-q', '-b', 'old');
      for (const body of ['one', 'two']) {
        writeFileSync(join(origin, 'gate.js'), `${body}\n`);
        git(origin, 'commit', '-qam', body);
      }
      git(origin, 'checkout', '-q', 'main');
      const beforeOld = git(origin, 'rev-parse', 'old~1').trim();

      for (const [lacking, source] of [
        ['--depth=1', 'HEAD'],
        ['--filter=blob:none', 'HEAD'],
        // The source itself lacks an object, so the run ends before anything is carried.
        ['--filter=blob:none', 'origin/old'],
        ['--filter=tree:0', 'origin/old'],
        ['--depth=1', beforeOld]
      ] as const) {
        const which = `${lacking} at ${source}`;
        const dir = mkdtempSync(join(tmpdir(), 'verify-run-incomplete-'));
        dirs.push(dir);
        git(
          dir,
          'clone',
          '-q',
          '--no-single-branch',
          lacking,
          `file://${origin}`,
          '.'
        );
        const out = run(dir, [
          '--commit',
          source,
          '--ref',
          'origin/main',
          '--ref',
          'origin/old',
          '--',
          'echo',
          'ran'
        ]);
        assert.equal(out.status, 3, which);
        assert.match(out.record.reason, /refs\/remotes\/origin\/old/, which);
        assert.doesNotMatch(out.record.reason, /origin\/main|source/, which);
        assert.doesNotMatch(out.stdout, /ran/, which);
      }
    }
  );

  it(
    'a partial clone is left as it is: what it lacks is not fetched, and there is no verdict',
    { skip },
    () => {
      const origin = repo();
      git(origin, 'config', 'uploadpack.allowFilter', 'true');
      git(origin, 'config', 'uploadpack.allowAnySHA1InWant', 'true');
      const dir = mkdtempSync(join(tmpdir(), 'verify-run-partial-'));
      dirs.push(dir);
      git(
        dir,
        'clone',
        '-q',
        '--no-checkout',
        '--filter=blob:none',
        `file://${origin}`,
        '.'
      );
      git(origin, 'commit', '-q', '--allow-empty', '-m', 'never fetched');
      const missing = () =>
        git(dir, 'rev-list', '--objects', '--missing=print', 'HEAD')
          .split('\n')
          .filter((line) => line.startsWith('?'));
      assert.equal(missing().length, 3);

      for (const args of [
        ['--commit', 'HEAD', '--ref', 'origin/main'],
        ['--commit', 'HEAD'],
        ['--commit', head(origin)]
      ]) {
        const out = run(dir, [...args, '--', 'echo', 'ran']);
        assert.equal(out.status, 3, args.join(' '));
        assert.equal(out.record.verdict, 'unavailable');
        assert.doesNotMatch(out.stdout, /ran/);
        assert.equal(missing().length, 3, args.join(' '));
      }
    }
  );

  it(
    '--tree: a submodule is the commit the checkout has it at, without a way back to its repository',
    { skip },
    () => {
      const dir = repo();
      const sub = repo();
      git(
        dir,
        '-c',
        'protocol.file.allow=always',
        'submodule',
        '--quiet',
        'add',
        sub,
        'sub'
      );
      git(dir, 'commit', '-qm', 'submodule');
      const out = run(dir, [
        '--tree',
        '--ref',
        'main',
        '--',
        'sh',
        '-c',
        'git status --short && git ls-files --stage sub && ls -A sub'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.deepEqual(out.stdout.trim().split('\n'), [
        `160000 ${head(sub)} 0\tsub`,
        '.gitignore',
        'gate.js',
        'pnpm-lock.yaml'
      ]);
    }
  );

  it(
    '--tree: the files of an untracked nested repository are in the index, as they are in the snapshot',
    { skip },
    () => {
      const dir = repo();
      const nested = join(dir, 'nested');
      mkdirSync(join(nested, 'deep'), { recursive: true });
      writeFileSync(join(nested, 'sample'), 'x\n');
      writeFileSync(join(nested, 'deep', 'ünï "q"'), 'x\n');
      symlinkSync('sample', join(nested, 'link'));
      git(nested, 'init', '-q');
      const out = run(dir, [
        '--tree',
        '--ref',
        'main',
        '--',
        'sh',
        '-c',
        'git -c core.quotePath=false ls-files -z nested | tr "\\0" "\\n"; echo --; git ls-files --others; git diff-files --name-only'
      ]);
      assert.equal(out.status, 0, out.stderr);
      assert.deepEqual(out.stdout.trim().split('\n'), [
        'nested/deep/ünï "q"',
        'nested/link',
        'nested/sample',
        '--'
      ]);
    }
  );
});

describe('the script itself', () => {
  it('parses under the shells a skill may meet', () => {
    for (const shell of ['sh', 'dash', 'bash', 'busybox']) {
      const found = spawnSync('sh', ['-c', `command -v ${shell}`], {
        encoding: 'utf8'
      }).stdout.trim();
      if (!found) continue;
      const args = shell === 'busybox' ? ['sh', '-n', SCRIPT] : ['-n', SCRIPT];
      const out = spawnSync(found, args, { encoding: 'utf8' });
      assert.equal(out.status, 0, `${shell}: ${out.stderr}`);
    }
    chmodSync(SCRIPT, 0o755);
  });
});
