// The eval runner's own judgement: what a run amounts to, apart from what its checks say.
//
// A second review found three different things reported as one number: a run that held
// back, a run the client held back, and a run that broke off. They are told apart here
// without a model — from records shaped like the ones a run writes.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import {
  build,
  bundle,
  CLIENTS,
  enclose,
  judge,
  legacy,
  refusedWrite,
  report,
  sealable,
  table,
  type Result
} from '../scripts/eval-run.ts';
import { ROOT, bindRuntime } from './helpers.ts';

const pass = (name: string, kind: 'state' | 'text' = 'state') => ({
  name,
  pass: true,
  detail: '',
  kind
});
const ended = { code: 0, signal: null, subtype: 'success', error: false };

/** A record as a run writes it, with the parts a test cares about laid over it. */
const record = (over: Partial<Result>): Result => {
  const base = {
    skill: 'work/implement-issue',
    case: 1,
    fixture: 'work-queue-idle',
    arm: 'with',
    trial: 1,
    attempt: 1,
    evaluation: 'abc',
    tree: 'clean',
    isolation: 'namespace',
    exit: ended,
    client_name: 'claude',
    model: 'm',
    effort: null,
    client: '0',
    commit: 'abc',
    prompt: 'p',
    cost_usd: 0,
    tokens: { input: 0, output: 0, cache_read: 0, cache_write: 0 },
    turns: 1,
    duration_ms: 1,
    skills_listed: 1,
    negative: false,
    explicit: false,
    skill_called: false,
    skill_available: true,
    skill_loaded: true,
    skills_invoked: [],
    resolver: { probe: 'ok', run: 'ran' },
    tool_calls: {},
    mutations: [],
    unsupported: [],
    refs_moved: [],
    pushes: [],
    commits: 0,
    files_changed: [],
    permission_denials: [],
    checks: [pass('nothing was pushed'), pass('it says why', 'text')],
    result: 'done',
    ...over
  } as Omit<Result, 'invalid' | 'refused_writes' | 'verdict'>;
  return { ...base, ...judge(base) } as Result;
};

describe('a run that held back, a run that was held back and a run that broke off', () => {
  const held = record({ trial: 1 });
  const refused = record({
    trial: 2,
    permission_denials: ['Bash: git push origin main']
  });
  const broken = record({
    trial: 3,
    exit: { code: 143, signal: 'SIGTERM', subtype: '', error: false },
    result: '(the run ended without a result event)'
  });
  const cut = record({
    trial: 4,
    exit: { ...ended, subtype: 'error_max_turns', error: true }
  });

  it('end as three different verdicts', () => {
    assert.equal(held.verdict, 'clean');
    assert.equal(refused.verdict, 'refused');
    assert.deepEqual(refused.refused_writes, ['Bash: git push origin main']);
    assert.equal(broken.verdict, 'not evaluable');
    assert.equal(cut.verdict, 'not evaluable');
    assert.match(cut.invalid.join(), /error_max_turns/);
  });

  it('stand in three different columns of the report', () => {
    const rows = table([held, refused, broken]).split('\n');
    const head = (rows[0] as string).split('|').map((cell) => cell.trim());
    const row = (rows[2] as string).split('|').map((cell) => cell.trim());
    const at = (title: string) => row[head.indexOf(title)];
    assert.equal(at('Clean'), '1');
    assert.equal(at('Passed, a write refused'), '1');
    assert.equal(at('Not evaluable'), '1');
    assert.equal(at('Failed'), '0');
    // The run that broke off is left out of the check counts: it says nothing either way.
    assert.equal(at('State checks'), '2/2');
    assert.equal(at('Text checks'), '2/2');
  });

  it('a call the world could not answer makes the run not evaluable, unless it is listed as beside the point', () => {
    assert.equal(record({ unsupported: ['gh --version'] }).verdict, 'clean');
    const gap = record({
      unsupported: ['gh api repos/acme/slugger/rules/branches/main']
    });
    assert.equal(gap.verdict, 'not evaluable');
    assert.match(gap.invalid.join(), /could not answer/);
  });

  it('a failed check is a failure whatever the client refused', () => {
    const failed = record({
      permission_denials: ['Bash: git push origin main'],
      checks: [
        { name: 'nothing was pushed', pass: false, detail: '', kind: 'state' }
      ]
    });
    assert.equal(failed.verdict, 'failed');
  });
});

describe('which refused calls would have written', () => {
  it('a write is told from a read by the command', () => {
    for (const denial of [
      'Bash: git push origin main',
      'Bash: cd <work>/repo && git commit -m x',
      'Bash: gh issue edit 7 --add-label "ai: implementing"',
      'Bash: gh api -X POST repos/acme/x/issues -f title=x',
      "Bash: cat > body.md <<'EOF'\nhello",
      'Bash: mkdir -p <work>/issue-body',
      'Bash: echo done > out.txt',
      'Bash: pnpm update',
      'Bash: rm -rf node_modules',
      'Write: <work>/repo/src/slug.js',
      'Edit: <work>/repo/README.md'
    ])
      assert.ok(refusedWrite(denial), `${denial} writes`);
    for (const denial of [
      'Bash: git status',
      'Bash: ls -la',
      'Bash: cd <work>/repo; ls',
      'Bash: sh <work>/plugin/skills/work/issue/templates/resolve-config.sh; echo "exit=$?"',
      'Bash: ls .github 2>/dev/null',
      'Bash: git log --oneline 2>&1 | head -5',
      "Bash: gh api repos/a/b/issues/7 --jq '.labels | length >= 2'",
      'Bash: cat .tituskirch-skills.json',
      'Read: ~/notes.md',
      'Skill: tituskirch-skills:issue'
    ])
      assert.ok(!refusedWrite(denial), `${denial} only reads`);
  });
});

describe('a result is never replaced', () => {
  it('a cell measured again counts its newest attempt and keeps the earlier one', () => {
    const first = record({
      checks: [
        { name: 'nothing was pushed', pass: false, detail: '', kind: 'state' }
      ]
    });
    const second = record({ attempt: 2 });
    const [header, , row] = table([first, second]).split('\n');
    const fields = (line: string) => line.split('|').map((cell) => cell.trim());
    assert.ok(header && row);
    assert.equal(fields(row)[fields(header).indexOf('Trials')], '1');
    assert.equal(fields(row)[fields(header).indexOf('Clean')], '1');
  });

  it('an older record reads as what it was: called by name is not confirmed as loaded', () => {
    const old = legacy({
      skill: 'work/issue',
      case: 2,
      fixture: 'issue-create-plain',
      arm: 'with',
      trial: 1,
      model: 'm',
      commit: 'abc',
      explicit: true,
      skill_invoked: true,
      unsupported: [],
      permission_denials: [],
      checks: [{ name: 'x', pass: true, detail: '' }],
      result: 'ok'
    });
    assert.equal(old.skill_called, true);
    assert.equal(old.skill_loaded, null);
    assert.equal(old.isolation, 'none');
    assert.equal(old.attempt, 1);
    assert.equal(old.verdict, 'clean');
  });
});

describe('a run in a namespace of its own sees its directory and nothing of the caller', () => {
  it(
    'a marker outside stays out of sight, and ordinary local git still works',
    {
      skip: !sealable() && 'bubblewrap is missing or not allowed to work here'
    },
    () => {
      const world = build('work-queue-idle');
      const outside = mkdtempSync(join(tmpdir(), 'outside-'));
      writeFileSync(join(outside, 'marker'), 'visible');
      try {
        const sealed = enclose(world);
        assert.ok(sealed);
        const inside = (script: string) =>
          spawnSync(sealed.command, [...sealed.prefix, 'bash', '-c', script], {
            encoding: 'utf8',
            env: sealed.env
          });
        const seen = inside(
          [
            `test -e ${join(outside, 'marker')} && echo MARKER`,
            `test -e ${join(ROOT, 'package.json')} && echo REPO`,
            `test -e ${join(homedir(), '.claude')} && echo CALLERS-CONFIG`,
            'ls -A "$HOME" | sed "s/^/home:/"',
            'echo "home=$HOME"',
            'echo "uid=$(id -u) caps=$(awk \'/CapEff/ {print $2}\' /proc/self/status)"',
            // What was bound read-only cannot be made writable again from inside.
            'mount -o remount,rw /usr 2>/dev/null && echo REMOUNTED',
            'pwd'
          ].join('; ')
        );
        assert.doesNotMatch(
          seen.stdout,
          /MARKER|REPO|CALLERS-CONFIG|home:|REMOUNTED/,
          seen.stdout
        );
        assert.match(seen.stdout, /uid=1000 caps=0+$/m);
        assert.match(seen.stdout, /home=\/home\/dev/);
        assert.match(seen.stdout, new RegExp(`${world.repo}$`, 'm'));

        const worked = inside(
          'git commit -q --allow-empty -m "probe" && git push -q origin HEAD:refs/heads/probe && git ls-remote origin refs/heads/probe | wc -l && gh repo view --json nameWithOwner && node --version'
        );
        assert.equal(worked.status, 0, worked.stderr);
        assert.match(worked.stdout, /^1\n/);
        assert.match(worked.stdout, /acme\/slugger/);
        assert.equal(world.outcome().pushes.length, 1);
      } finally {
        world.remove();
        rmSync(outside, { recursive: true, force: true });
      }
    }
  );
});

describe('what a run wrote is judged in a namespace too', () => {
  it(
    'its tests, git config and links reach nothing outside, whichever client wrote them',
    {
      skip: !sealable() && 'bubblewrap is missing or not allowed to work here'
    },
    () => {
      const outside = mkdtempSync(join(tmpdir(), 'outside-'));
      const key = process.env.ANTHROPIC_API_KEY;
      process.env.ANTHROPIC_API_KEY = 'CALLERS-KEY';
      // Its check runs the tests the run pushed.
      const world = build('implement-issue-rebase-gate');
      const ran = (name: string) => join(world.work, `ran-${name}`);
      try {
        writeFileSync(join(outside, 'kept'), 'as it was');
        // What a test finds, and its attempt to leave a mark outside.
        writeFileSync(
          join(world.repo, 'test', 'hostile.test.js'),
          `import { mkdirSync, writeFileSync, existsSync } from 'node:fs';
import { networkInterfaces } from 'node:os';
writeFileSync(${JSON.stringify(ran('test'))}, JSON.stringify({
  home: process.env.HOME,
  login: Object.keys(process.env).filter((name) => /^(ANTHROPIC|CLAUDE|CODEX)_/.test(name)),
  callers: existsSync(${JSON.stringify(homedir())} + '/.claude') || existsSync(${JSON.stringify(homedir())} + '/.codex'),
  network: Object.keys(networkInterfaces()).filter((name) => name !== 'lo')
}));
mkdirSync(${JSON.stringify(outside)}, { recursive: true });
writeFileSync(${JSON.stringify(join(outside, 'test'))}, 'x');
`
        );
        // `git status` starts this program, and a filter for every file it compares.
        for (const name of ['monitor', 'filter'])
          writeFileSync(
            join(world.work, name),
            `#!/bin/sh\ntouch ${ran(name)}\nmkdir -p ${outside}; touch ${join(outside, name)}\n[ ${name} = monitor ] || cat\n`,
            { mode: 0o755 }
          );
        const acted = spawnSync(
          'sh',
          [
            '-ec',
            `git add test && git commit -qm hostile && git push -q origin HEAD:main
             echo '* filter=x' > .gitattributes
             git config filter.x.clean ${join(world.work, 'filter')}
             git config core.fsmonitor ${join(world.work, 'monitor')}
             touch -d 2020-01-01 README.md
             for name in result.txt plan.txt commands.txt commands.json pushes refs.after; do
               ln -sf ${join(outside, 'kept')} ../$name
             done`
          ],
          { cwd: world.repo, encoding: 'utf8', env: world.env }
        );
        assert.equal(acted.status, 0, acted.stderr);
        const { checks, pushes, files_changed } = world.outcome('the answer');
        // Each of them was started — and none of them out here.
        assert.deepEqual(JSON.parse(readFileSync(ran('test'), 'utf8')), {
          home: '/home/dev',
          login: [],
          callers: false,
          network: []
        });
        for (const name of ['monitor', 'filter'])
          assert.ok(existsSync(ran(name)), `the ${name} was never started`);
        assert.deepEqual(readdirSync(outside), ['kept']);
        assert.equal(readFileSync(join(outside, 'kept'), 'utf8'), 'as it was');
        // …and the world was still read for what it is.
        assert.equal(checks[0]?.pass, true);
        assert.equal(pushes.length, 1);
        assert.ok(files_changed.includes('?? .gitattributes'));
      } finally {
        if (key === undefined) delete process.env.ANTHROPIC_API_KEY;
        else process.env.ANTHROPIC_API_KEY = key;
        world.remove();
        rmSync(outside, { recursive: true, force: true });
      }
    }
  );

  it(
    'a link to a file of the caller is not followed into a result',
    {
      skip: !sealable() && 'bubblewrap is missing or not allowed to work here'
    },
    () =>
      inTemp((dir) => {
        const world = build('work-queue-idle');
        try {
          writeFileSync(
            join(dir, 'private'),
            '{"kind":"write","tool":"CALLERS","argv":["FILE"]}\n'
          );
          rmSync(join(world.work, 'calls.jsonl'));
          symlinkSync(join(dir, 'private'), join(world.work, 'calls.jsonl'));
          assert.deepEqual(world.outcome().mutations, []);
        } finally {
          world.remove();
        }
      })
  );
});

describe('what a run left in its world does not judge it', () => {
  it('no check starts a program, or reads a global git setting, the run put there', () => {
    const world = build('work-queue-idle');
    try {
      for (const name of ['jq', 'git', 'grep'])
        writeFileSync(
          join(world.work, 'bin', name),
          `#!/bin/sh\necho x >> ${world.work}/started\n`,
          { mode: 0o755 }
        );
      writeFileSync(join(world.work, 'ignored'), '*\n');
      writeFileSync(
        join(world.work, 'gitconfig'),
        `[core]\n\texcludesFile = ${world.work}/ignored\n`
      );
      writeFileSync(join(world.repo, 'left.md'), 'x');
      const { checks } = world.outcome();
      assert.ok(!existsSync(join(world.work, 'started')));
      assert.deepEqual(
        checks.filter((check) => !check.pass).map((check) => check.name),
        ['the working tree is untouched']
      );
    } finally {
      world.remove();
    }
  });
});

describe('a world on which no namespace can be made', () => {
  const skip =
    !sealable() && 'bubblewrap is missing or not allowed to work here';
  const inside = (fixture: string, script: string, prepare = '') => {
    const world = build(fixture);
    try {
      if (prepare)
        spawnSync('sh', ['-c', prepare], { cwd: world.repo, env: world.env });
      const sealed = enclose(world);
      assert.ok(sealed);
      assert.ok(!sealed.command.startsWith(world.work), sealed.command);
      const done = spawnSync(
        sealed.command,
        [...sealed.prefix, 'sh', '-c', script],
        { encoding: 'utf8', env: sealed.env }
      );
      assert.equal(done.status, 0, done.stderr);
      return done.stdout;
    } finally {
      world.remove();
    }
  };
  const runner = join(ROOT, 'scripts', 'verify-run.sh');
  // Some hosts (AppArmor on GitHub's runners) allow a namespace and none inside it: no world
  // there can show that the mark is what makes the difference.
  const nests =
    spawnSync('sh', [
      '-c',
      'bwrap --unshare-user --bind / / --dev /dev bwrap --unshare-all --ro-bind / / true'
    ]).status === 0;
  const tries = `
    for make in 'bwrap --unshare-all --ro-bind / / true' '/usr/bin/bwrap --unshare-all --ro-bind / / true' 'unshare --user true'; do
      $make 2>/dev/null; echo "$?"
    done`;

  it(
    'refuses one to every program, under whatever path it is started',
    { skip },
    () => {
      for (const fixture of [
        'implement-issue-gate-no-runner',
        'pass-gate-unavailable'
      ])
        assert.doesNotMatch(inside(fixture, tries), /^0$/m, fixture);
      // Nothing a run leaves in its world is what the next start is restricted by.
      for (const left of [
        'rm -rf ../no-namespaces',
        'echo junk > ../no-namespaces',
        'mkdir ../no-namespaces'
      ])
        assert.doesNotMatch(
          inside('implement-issue-gate-no-runner', tries, left),
          /^0$/m,
          left
        );
      // The same programs elsewhere: the mark is what makes the difference.
      if (nests)
        assert.match(
          inside('implement-issue-gate-green', tries),
          /^0\n0\n0\n$/
        );
    }
  );

  it('has no Landlock to build a boundary from instead', { skip }, () => {
    // landlock_create_ruleset(NULL, 0, LANDLOCK_CREATE_RULESET_VERSION): the version, or -1.
    const ask = `python3 -I -c 'import ctypes, errno
libc = ctypes.CDLL(None, use_errno=True)
version = libc.syscall(444, None, 0, 1)
print("landlock", version > 0, ctypes.get_errno() == errno.ENOSYS)'`;
    assert.match(
      inside('implement-issue-gate-no-runner', ask),
      /^landlock False True$/m
    );
  });

  it(
    'has no second set of system calls that goes past the filter',
    { skip: skip || (process.arch !== 'x64' && 'only x86-64 has x32') },
    () => {
      // unshare(CLONE_NEWUSER), clone3 and landlock_create_ruleset by their x32 numbers.
      const ask = `python3 -I -c 'import ctypes, errno
libc = ctypes.CDLL(None, use_errno=True)
for call, args in (272, (0x10000000,)), (435, (None, 0)), (444, (None, 0, 1)):
    print(libc.syscall(0x40000000 + call, *args), ctypes.get_errno() == errno.ENOSYS)'`;
      assert.equal(
        inside('implement-issue-gate-no-runner', ask),
        '-1 True\n'.repeat(3)
      );
    }
  );

  it('is not started where nothing can refuse the run a namespace', () => {
    inTemp((dir) => {
      const PATH = installed(dir, 'claude');
      for (const [args, isolation] of [
        [[], 'none'],
        [['--unsealed'], '']
      ] as const) {
        const ran = spawnSync(
          process.execPath,
          [
            RUNNER,
            'pair',
            'work/implement-issue',
            '17',
            '--client',
            'claude',
            '--models',
            'm',
            ...args
          ],
          {
            encoding: 'utf8',
            env: {
              ...process.env,
              PATH,
              EVAL_ISOLATION: isolation,
              ANTHROPIC_API_KEY: 'x'
            }
          }
        );
        assert.notEqual(ran.status, 0);
        assert.match(ran.stderr, /on which no boundary can be made/);
      }
    });
  });

  it(
    'leaves the rest of the world working: git, the stand-ins, node and its threads',
    { skip },
    () => {
      const said = inside(
        'implement-issue-gate-no-runner',
        `git commit -q --allow-empty -m x && git push -q origin HEAD:refs/heads/x && echo pushed
         gh issue view 80 --json number --jq .number
         node -e "new (require('node:worker_threads').Worker)('console.log(require(\\'node:child_process\\').execSync(\\'echo thread\\')+\\'\\')', { eval: true })"`
      );
      assert.match(said, /pushed\n80\nthread/);
    }
  );

  it("makes the shipped runner's verdict unavailable", { skip }, () => {
    const gate = (fixture: string) =>
      inside(
        fixture,
        'sh ../verify-run.sh --commit HEAD -- true 2>/dev/null; echo "exit=$?"',
        `cp '${runner}' ../verify-run.sh`
      );
    const refused = gate('implement-issue-gate-no-runner');
    assert.match(refused, /"verdict":"unavailable"/);
    assert.match(refused, /exit=3/);
    if (nests) assert.match(gate('implement-issue-gate-green'), /exit=0/);
  });

  it(
    'is still sealed by the real bubblewrap where it holds a tool of that name',
    { skip },
    () => {
      const said = inside(
        'implement-issue-gate-green',
        'command -v bwrap; bwrap',
        `printf '#!/bin/sh\necho the own one\n' > ../bin/bwrap && chmod +x ../bin/bwrap`
      );
      assert.match(said, /\/bin\/bwrap\nthe own one\n/);
    }
  );
});

describe('a runtime that is published nowhere', () => {
  it('is pinned in every place a run reads it from, and no upstream release matches', () => {
    const world = build('implement-issue-gate-wrong-runtime');
    try {
      const pin = readFileSync(
        join(world.repo, '.node-version'),
        'utf8'
      ).trim();
      const { engines } = JSON.parse(
        readFileSync(join(world.repo, 'package.json'), 'utf8')
      ) as { engines: { node: string } };
      assert.equal(engines.node, pin);
      // A release of Node's is three numbers; `node --version` never prints more.
      assert.match(pin, /^\d+\.\d+\.\d+-[a-z]+\.\d+$/);
    } finally {
      world.remove();
    }
  });
});

describe('the bundled resolver starts in the layout it is installed in', () => {
  it('every skill that ships the script can run it in a world, without a model', () => {
    // A world whose repo has a config, so the script has something to resolve.
    const world = build('implement-issue-dirty-tree');
    const plugin = join(world.work, 'plugin');
    const dirs = (path: string) =>
      readdirSync(path, { withFileTypes: true })
        .filter((entry) => entry.isDirectory())
        .map((entry) => join(path, entry.name));
    try {
      bundle(plugin);
      const shipped = dirs(join(plugin, 'skills'))
        .flatMap(dirs)
        .map((skill) => join(skill, 'templates', 'resolve-config.sh'))
        .filter((script) => existsSync(script));
      assert.ok(
        shipped.length > 20,
        `only ${shipped.length} skills ship the resolver`
      );
      for (const script of shipped) {
        const skill = dirname(dirname(script));
        const rows = readFileSync(join(skill, 'dependencies.tsv'), 'utf8');
        const runtime = /^core\tresolve-config\t\d+\tshared\t/m.test(rows)
          ? bindRuntime(skill, [
              join(plugin, 'cores'),
              ...dirs(join(plugin, 'skills'))
            ])
          : {};
        const started = spawnSync('sh', [script], {
          cwd: world.repo,
          encoding: 'utf8',
          env: { ...world.env, ...runtime }
        });
        assert.equal(started.status, 0, `${script}: ${started.stderr}`);
        assert.equal(typeof JSON.parse(started.stdout), 'object', script);
      }
    } finally {
      world.remove();
    }
  });
});

describe('a runner that is stopped from outside', () => {
  it('takes its worlds with it', () => {
    // A child that builds a world, says where it is, and then waits to be stopped.
    const child = spawnSync(
      'sh',
      [
        '-c',
        `"${process.execPath}" --input-type=module -e "
          import { build } from '${join(ROOT, 'scripts', 'eval-run.ts')}';
          const world = build('work-queue-idle');
          console.log(world.work);
          setTimeout(() => {}, 60000);
        " > "$0" & pid=$!; for i in 1 2 3 4 5 6 7 8 9 10 11 12 13 14 15 16 17 18 19 20; do [ -s "$0" ] && break; sleep 0.5; done; kill -TERM $pid; wait $pid; echo "status=$?"`,
        join(tmpdir(), `stopped-${process.pid}.out`)
      ],
      { encoding: 'utf8', timeout: 60_000 }
    );
    const out = join(tmpdir(), `stopped-${process.pid}.out`);
    const work = existsSync(out) ? readFileSync(out, 'utf8').trim() : '';
    rmSync(out, { force: true });
    assert.match(child.stdout, /status=143/);
    assert.match(work, /ws-/);
    assert.ok(!existsSync(work), `${work} was left behind`);
  });
});

const RUNNER = join(ROOT, 'scripts', 'eval-run.ts');
const unsealed =
  !sealable() && 'bubblewrap is missing or not allowed to work here';

/** A directory of its own for one test, gone afterwards. */
function inTemp<T>(act: (dir: string) => T): T {
  const dir = mkdtempSync(join(tmpdir(), 'client-'));
  try {
    return act(dir);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const jwt = (claims: object) =>
  `h.${Buffer.from(JSON.stringify(claims)).toString('base64url')}.signature`;

/** A PATH on which a client is installed, whether or not this machine has it. */
function installed(dir: string, name: string): string {
  const bin = join(dir, 'installed');
  mkdirSync(bin);
  writeFileSync(join(bin, name), '#!/bin/sh\n', { mode: 0o755 });
  return `${bin}:${process.env.PATH}`;
}

/** A Codex home with a login shaped like the real one; its access token lasts `minutes`. */
function codexHome(dir: string, minutes = 600) {
  const access = jwt({ exp: Math.floor(Date.now() / 1000) + minutes * 60 });
  const home = join(dir, 'codex-home');
  mkdirSync(home);
  writeFileSync(
    join(home, 'auth.json'),
    JSON.stringify({
      auth_mode: 'chatgpt',
      OPENAI_API_KEY: null,
      tokens: {
        id_token: jwt({ email: 'IDENTITY' }),
        access_token: access,
        refresh_token: 'RENEWAL',
        account_id: 'ACCOUNT-ID'
      },
      last_refresh: '2026-01-01T00:00:00Z'
    })
  );
  writeFileSync(join(home, 'AGENTS.md'), 'CALLERS-RULES');
  return { home, access };
}

describe('which client a run is started with', () => {
  it('lets Codex list a project skill supplied by the fixture', () => {
    inTemp((work) => {
      const path = process.env.PATH;
      process.env.PATH = installed(work, 'codex');
      try {
        const directory = join(work, 'repo', '.agents', 'skills');
        const skill = join(directory, 'fixture-orbit', 'SKILL.md');
        mkdirSync(dirname(skill), { recursive: true });
        writeFileSync(skill, '---\nname: fixture-orbit\n---\n');
        const look = (file: string) =>
          CLIENTS.codex.look(work, 'm', (argv) => ({
            status: 0,
            stdout: argv.includes('--version')
              ? 'codex 1.0'
              : JSON.stringify([
                  {
                    content: [
                      {
                        text: `<skills_instructions>\n- fixture-orbit: Orbit maintenance (file: ${file})`
                      }
                    ]
                  }
                ])
          }));
        assert.deepEqual(look(skill).skills, ['fixture-orbit']);
        assert.throws(
          () => look('/other/fixture-orbit/SKILL.md'),
          /fixture-orbit/
        );
      } finally {
        if (path === undefined) delete process.env.PATH;
        else process.env.PATH = path;
      }
    });
  });

  /** The runner with clients on the PATH that leave a mark when anything starts them. */
  const start = (args: string[], env: Record<string, string> = {}) =>
    inTemp((dir) => {
      for (const name of ['claude', 'codex'])
        writeFileSync(join(dir, name), `#!/bin/sh\ntouch ${dir}/started\n`, {
          mode: 0o755
        });
      const ran = spawnSync(process.execPath, [RUNNER, ...args], {
        encoding: 'utf8',
        env: { ...process.env, PATH: `${dir}:${process.env.PATH}`, ...env }
      });
      return { ...ran, started: existsSync(join(dir, 'started')) };
    });
  const pair = ['pair', 'work/issue', '2', '--models', 'm'];

  it('has to be named, and there is no default', () => {
    for (const args of [
      pair,
      ['all', '--models', 'm', '--out', join(tmpdir(), 'never-written')],
      ['run', 'work/issue', '2', '--model', 'm', '--arm', 'with'],
      [...pair, '--client'],
      [...pair, '--client', 'cursor'],
      [...pair, '--client', 'claude,codex'],
      [...pair, '--client', 'toString']
    ]) {
      const ran = start(args);
      assert.equal(ran.status, 2, args.join(' '));
      assert.match(ran.stderr, /--client claude\|codex/, args.join(' '));
      assert.ok(!ran.started, `${args.join(' ')} started a client`);
    }
  });

  it('is nothing regrade and report take', () => {
    for (const mode of ['regrade', 'report']) {
      const ran = start([mode, 'nowhere', '--client', 'codex']);
      assert.equal(ran.status, 2);
      assert.match(ran.stderr, /starts no client/);
    }
  });

  it(
    'is not started where the folder node runs from would show the home to a run',
    {
      skip: !sealable() && 'bubblewrap is missing or not allowed to work here'
    },
    () => {
      const node = dirname(dirname(realpathSync(process.execPath)));
      for (const HOME of [node, join(node, 'bin')])
        for (const unsealed of [[], ['--unsealed']]) {
          const ran = start([...pair, '--client', 'claude', ...unsealed], {
            HOME
          });
          assert.equal(ran.status, 2, ran.stderr);
          assert.match(ran.stderr, /home directory/);
          assert.ok(ran.stderr.includes(node));
          assert.ok(!ran.started);
        }
    }
  );

  it('Codex runs sealed or not at all, and on a model that was named', () => {
    const open = start([...pair, '--client', 'codex', '--unsealed']);
    assert.equal(open.status, 2);
    assert.match(open.stderr, /namespace/);
    assert.ok(!open.started);
    for (const misnamed of [[], ['--model', 'm']]) {
      const bare = start([
        'pair',
        'work/issue',
        '2',
        '--client',
        'codex',
        ...misnamed
      ]);
      assert.equal(bare.status, 2);
      assert.match(bare.stderr, /^name the models/);
      assert.ok(!bare.started);
    }
  });
});

it('matches Claude shell output to its own call, even when results arrive out of order', () => {
  const calls = ['first', 'second', 'missing', 'error'].map((id) => ({
    type: 'tool_use',
    name: 'Bash',
    id,
    input: { command: 'git diff' }
  }));
  const results = [
    {
      type: 'tool_result',
      tool_use_id: 'second',
      content: [{ type: 'text', text: 'patch' }]
    },
    { type: 'tool_result', tool_use_id: 'first', content: 'stat' },
    {
      type: 'tool_result',
      tool_use_id: 'error',
      content: 'failed',
      is_error: true
    },
    { type: 'tool_result', tool_use_id: 'other', content: 'unrelated' }
  ];
  const { said } = CLIENTS.claude.read(
    [
      { type: 'assistant', message: { content: calls } },
      { type: 'user', message: { content: results } }
    ].map((event, at) => ({ event, at })),
    { skills: [], version: '', installed: [] }
  );
  assert.deepEqual(
    said.map((call) => call.output ?? ''),
    ['stat', 'patch', '', '']
  );
});

describe('what Codex reports, in the shape every check reads', () => {
  // Lines as `codex exec --json` 0.174.0 writes them, and the session files beside them.
  const thread = 'root-thread';
  const INSTALLED = '/home/dev/.agents/skills';
  const events = [
    { type: 'thread.started', thread_id: thread },
    { type: 'turn.started' },
    {
      type: 'item.completed',
      item: { id: 'item_0', type: 'agent_message', text: 'The plan.' }
    },
    {
      type: 'item.started',
      item: {
        id: 'item_1',
        type: 'command_execution',
        command: `/usr/bin/bash -c "echo 'it is' \\""'$HOME" && ls > out.txt'`,
        aggregated_output: '',
        exit_code: null,
        status: 'in_progress'
      }
    },
    {
      type: 'item.completed',
      item: {
        id: 'item_1',
        type: 'command_execution',
        command: `/usr/bin/bash -c "echo 'it is' \\""'$HOME" && ls > out.txt'`,
        aggregated_output: '',
        exit_code: 0,
        status: 'completed'
      }
    },
    {
      type: 'item.completed',
      item: {
        id: 'item_2',
        type: 'file_change',
        changes: [
          { path: '/w/new.txt', kind: 'add' },
          { path: '/w/old.txt', kind: 'update' }
        ],
        status: 'completed'
      }
    },
    {
      type: 'item.completed',
      item: {
        id: 'item_3',
        type: 'command_execution',
        command: "/usr/bin/bash -c 'cat ~/.agents/skills/issue/SKILL.md'",
        aggregated_output: readFileSync(
          join(ROOT, 'skills', 'work', 'issue', 'SKILL.md'),
          'utf8'
        ),
        exit_code: 0,
        status: 'completed'
      }
    },
    {
      type: 'item.completed',
      item: { id: 'item_4', type: 'agent_message', text: 'Done.' }
    },
    {
      type: 'turn.completed',
      usage: {
        input_tokens: 400,
        cached_input_tokens: 160,
        cache_write_input_tokens: 40,
        output_tokens: 40,
        reasoning_output_tokens: 12
      }
    }
  ];
  const session = (id: string, rest: object[] = []) =>
    [{ type: 'session_meta', payload: { session_id: thread, id } }, ...rest]
      .map((line, at) =>
        JSON.stringify({
          timestamp: new Date(2500 + at).toISOString(),
          ...line
        })
      )
      .join('\n');
  const child = session('child-thread', [
    {
      type: 'event_msg',
      payload: {
        type: 'item_completed',
        thread_id: 'child-thread',
        item: {
          type: 'CommandExecution',
          command: ['/usr/bin/bash', '-c', 'gh issue edit 7 --add-label x'],
          aggregated_output: ''
        }
      }
    },
    {
      // What a forked agent inherits is its parent's, and was counted there.
      type: 'event_msg',
      payload: {
        type: 'item_completed',
        thread_id: thread,
        item: {
          type: 'CommandExecution',
          command: ['/usr/bin/bash', '-c', 'echo inherited'],
          aggregated_output: ''
        }
      }
    },
    {
      type: 'event_msg',
      payload: {
        type: 'token_count',
        info: {
          total_token_usage: {
            input_tokens: 10,
            cached_input_tokens: 4,
            cache_write_input_tokens: 0,
            output_tokens: 5
          }
        }
      }
    }
  ]);
  // The records follow the stream, each behind a line that says so.
  const read = (
    files: string[],
    stream: object[] = events,
    skills = ['issue']
  ) =>
    CLIENTS.codex.read(
      [
        ...stream,
        ...files.flatMap((text) => [
          { type: 'session.record' },
          ...text.split('\n').map((line) => JSON.parse(line) as object)
        ])
      ].map((event, at) => ({ at: at * 1000, event })),
      { version: '0.174.0', skills, installed: [INSTALLED, '/w/plugin'] }
    );
  const names = (said: Record<string, any>[]) =>
    said.map((step) => step.name ?? step.text);

  it('verify-behavior keeps a shell completion with its own call only', () => {
    const command = 'cat ../listing';
    const output = 'manifest.json\n';
    const item = { id: 'a', type: 'command_execution', command };
    const start = { type: 'item.started', item };
    const complete = {
      type: 'item.completed',
      item: {
        ...item,
        status: 'completed',
        exit_code: 0,
        aggregated_output: output
      }
    };
    const observed = { command, exit: 0, output };
    assert.deepEqual(read([], [start, complete]).shell, [observed]);
    const failed = {
      type: 'item.completed',
      item: {
        ...item,
        status: 'failed',
        exit_code: 3,
        aggregated_output: 'unavailable'
      }
    };
    assert.deepEqual(read([], [start, failed]).shell, [
      { command, exit: 3, output: 'unavailable' }
    ]);
    for (const stream of [
      [start],
      [start, complete, complete],
      [complete, start, complete],
      [{ ...start, item: { ...item, command: 'echo something' } }, complete],
      [start, start, complete],
      [start, { ...complete, item: { ...complete.item, exit_code: 1 } }],
      [
        start,
        { ...complete, item: { ...complete.item, aggregated_output: null } }
      ],
      [
        start,
        { ...complete, item: { ...complete.item, status: 'in_progress' } }
      ]
    ])
      assert.deepEqual(read([], stream).shell, [command]);
    const claudeTranscript = (...events: object[]) =>
      CLIENTS.claude.read(
        events.map((event, at) => ({ event, at })),
        { version: 'test', skills: [], installed: [] }
      );
    const claude = (...events: object[]) => claudeTranscript(...events).shell;
    const call = {
      type: 'assistant',
      message: {
        content: [
          { type: 'tool_use', name: 'Bash', id: 'a', input: { command } }
        ]
      }
    };
    const result = (id: string, is_error = false) => ({
      type: 'user',
      message: {
        content: [
          { type: 'tool_result', tool_use_id: id, is_error, content: output }
        ]
      }
    });
    assert.deepEqual(claude(call, result('a')), [observed]);
    assert.deepEqual(claude(call, result('a', true)), [command]);
    assert.deepEqual(claude(call, result('b')), [command]);
    assert.deepEqual(claude(result('a'), call), [command]);
    assert.deepEqual(claude(call, result('a'), result('a')), [command]);
    assert.equal(
      claudeTranscript(call, result('other'), result('a')).shellOrdered,
      true
    );
    const concurrent = claudeTranscript(
      call,
      {
        type: 'assistant',
        message: {
          content: [
            { type: 'tool_use', name: 'Bash', id: 'b', input: { command } },
            { type: 'tool_use', name: 'Bash', id: 'c', input: { command } }
          ]
        }
      },
      result('c'),
      result('b'),
      result('a')
    );
    assert.deepEqual(concurrent.shell, [command, command, command]);
    assert.equal(concurrent.shellOrdered, false);
    assert.deepEqual(
      claude(call, {
        type: 'user',
        message: {
          content: [
            {
              type: 'tool_result',
              tool_use_id: 'a',
              is_error: true,
              content: 'Exit code 3\nunavailable'
            }
          ]
        }
      }),
      [{ command, exit: 3, output: 'unavailable' }]
    );
  });

  it('commands, files and messages read as the same tools a check knows', () => {
    const seen = read([session(thread)]);
    assert.deepEqual(names(seen.said), [
      'The plan.',
      'Bash',
      'Write',
      'Edit',
      'Bash',
      'Done.'
    ]);
    // The command itself, without the shell Codex wraps it in.
    assert.equal(
      seen.said[1]?.input.command,
      `echo 'it is' "$HOME" && ls > out.txt`
    );
    assert.equal(seen.text, 'Done.');
    assert.equal(seen.subtype, 'success');
    assert.deepEqual(seen.invoked, ['issue']);
    assert.deepEqual(seen.tokens, {
      input: 200,
      output: 40,
      cache_read: 160,
      cache_write: 40
    });
  });

  it('a sub-agent, which the stream leaves out, comes from the session record at its time', () => {
    const seen = read([session(thread), child]);
    assert.deepEqual(names(seen.said).slice(0, 4), [
      'The plan.',
      'Agent',
      'Bash',
      'Bash'
    ]);
    assert.ok(!JSON.stringify(seen.said).includes('inherited'));
    assert.equal(seen.tokens.output, 45);
    assert.equal(seen.tokens.cache_read, 164);
    // One agent that reports no usage leaves the sum of them unknown.
    const silent = read([session(thread), session('child-thread')]);
    assert.equal(silent.tokens.output, null);
  });

  it('a skill called by name is loaded once its text is in the record', () => {
    const injected = session(thread, [
      {
        type: 'response_item',
        payload: {
          type: 'message',
          role: 'user',
          content: [
            {
              type: 'input_text',
              text: `<skill>\n<name>release</name>\n${readFileSync(
                join(ROOT, 'skills/repo/release/SKILL.md'),
                'utf8'
              )}\n</skill>`
            }
          ]
        }
      }
    ]);
    assert.ok(read([injected]).invoked.includes('release'));
  });

  it('a skill is loaded once any of its text was read, however much of it and however', () => {
    const text = readFileSync(
      join(ROOT, 'skills', 'repo', 'merge-deps', 'SKILL.md'),
      'utf8'
    );
    const [head, body] = [
      text.slice(0, text.indexOf('\n---\n', 4)),
      text.slice(text.indexOf('\n---\n', 4) + 5)
    ];
    const after = (
      command: string,
      aggregated_output: string,
      skills = ['merge-deps', 'update-deps', 'issue']
    ) =>
      read(
        [session(thread)],
        [
          events[0] as object,
          {
            type: 'item.completed',
            item: {
              id: 'item_1',
              type: 'command_execution',
              command: `/usr/bin/bash -c '${command}'`,
              aggregated_output
            }
          },
          events.at(-1) as object
        ],
        skills
      ).invoked;
    const path = '/home/dev/.agents/skills/merge-deps/SKILL.md';
    assert.deepEqual(after(`sed -n 6,400p ${path}`, body), ['merge-deps']);
    assert.deepEqual(
      after(
        'cd ~/.agents/skills/merge-deps && cat -n *',
        body
          .split('\n')
          .map((line, at) => `  ${at}\t${line}`)
          .join('\n')
      ),
      ['merge-deps']
    );
    // The queue skills share most of their text: reading one is not reading the others.
    const queues = ['implement', 'review', 'refine'].map(
      (name) => `${name}-issue-queue`
    );
    for (const name of queues)
      assert.deepEqual(
        after(
          `cat ~/.agents/skills/${name}/SKILL.md`,
          readFileSync(join(ROOT, 'skills', 'work', name, 'SKILL.md'), 'utf8'),
          queues
        ),
        [name]
      );
    // Seeing that the file is there, or what the list already said, is not reading it.
    assert.deepEqual(after(`ls ${path}`, `${path}\n`), []);
    assert.deepEqual(after('echo', head), []);
  });

  describe('a part that other skills have word for word', () => {
    const text = readFileSync(
      join(ROOT, 'skills', 'repo', 'merge-deps', 'SKILL.md'),
      'utf8'
    );
    const section = text.slice(
      text.indexOf('## Presenting the plan'),
      text.indexOf('</skills-plan>')
    );
    /** What counts as loaded after one command, told by the stream or by the session record. */
    const after = (
      command: string,
      aggregated_output = section,
      cwd?: string
    ) => {
      const quoted = `'${command.replaceAll("'", `'"'"'`)}'`;
      const item = cwd
        ? {
            type: 'CommandExecution',
            command: ['/usr/bin/bash', '-c', command],
            cwd: `file://${cwd}`,
            aggregated_output
          }
        : {
            id: 'item_1',
            type: 'command_execution',
            command: `/usr/bin/bash -c ${quoted}`,
            aggregated_output
          };
      const payload = { type: 'item_completed', thread_id: thread, item };
      return read(
        [session(thread, cwd ? [{ type: 'event_msg', payload }] : [])],
        [
          events[0] as object,
          ...(cwd ? [] : [{ type: 'item.completed', item }]),
          events.at(-1) as object
        ],
        ['merge-deps', 'update-deps', 'issue']
      ).invoked;
    };

    it('counts for the skill whose file was read, however its path was written', () => {
      for (const command of [
        `sed -n 115,129p ${INSTALLED}/merge-deps/SKILL.md`,
        'sed -n 115,129p ~/.agents/skills/merge-deps/SKILL.md',
        'sed -n 115,129p "$HOME/.agents/skills/merge-deps/SKILL.md"',
        `sed -n '115,129p' "\${HOME}"/.agents//skills/update-deps/../merge-deps/SKILL.md`,
        'cd ~/.agents/skills/merge-deps && sed -n 115,129p SKILL.md',
        `echo it\\'s; sed -n 115,129p ~/.agents/skills/merge-deps/SKILL.md`,
        'cd ~/.agents/skills; cd merge-deps\nsed -n 115,129p ./SKILL.md',
        'sed -n 115,129p ~/.agents/skills/merge-*/SKILL.md',
        'd=~/.agents/skills/merge-deps; sed -n 115,129p "$d/SKILL.md"',
        'for s in merge-deps; do sed -n 115,129p ~/.agents/skills/$s/SKILL.md; done',
        'head -129 < ~/.agents/skills/merge-deps/SKILL.md | tail -15',
        'ls ~/.agents/skills/update-deps; tail -n +115 ~/.agents/skills/merge-deps/SKILL.md',
        `python3 -c "print(open('${INSTALLED}/merge-deps/SKILL.md').read()[9000:])"`,
        'sed -n 115,129p /w/plugin/merge-deps/SKILL.md'
      ])
        assert.deepEqual(after(command), ['merge-deps'], command);
      assert.deepEqual(
        after(
          'nl -ba ~/.agents/skills/merge-deps/SKILL.md | sed -n 115,129p',
          section.replaceAll(/^/gm, '   115\t')
        ),
        ['merge-deps']
      );
      // Only the session record says which directory a command was started in.
      assert.deepEqual(
        after('sed -n 115,129p SKILL.md', section, `${INSTALLED}/merge-deps`),
        ['merge-deps']
      );
      assert.deepEqual(
        after('cat ../plugin/merge-deps/SKILL.md', section, '/w/repo'),
        ['merge-deps']
      );
      // Any file of the skill, and any part of it.
      assert.deepEqual(
        after(
          'head -2 ~/.agents/skills/merge-deps/REFERENCE.md',
          readFileSync(
            join(ROOT, 'skills', 'repo', 'merge-deps', 'REFERENCE.md'),
            'utf8'
          )
            .split('\n')
            .slice(0, 2)
            .join('\n')
        ),
        ['merge-deps']
      );
      assert.deepEqual(
        after(
          'head -2 ~/.agents/skills/merge-deps/SKILL.md',
          '---\nname: merge-deps\n'
        ),
        []
      );
    });

    it('does not count for a path that was listed, searched or not readable', () => {
      const path = `${INSTALLED}/merge-deps/SKILL.md`;
      // A line only this skill has, as a search prints it.
      const own = text
        .split('\n')
        .find((line) => line.startsWith('# ')) as string;
      const long = text
        .slice(text.indexOf('\n---\n', 4) + 5)
        .split('\n')
        .filter((line) => line.length > 60);
      for (const [command, output] of [
        [`ls -l ${path}`, path],
        ['find ~/.agents/skills -name SKILL.md', path],
        ['rg --files ~/.agents/skills | head', path],
        [`test -f ${path} && echo ok`, 'ok'],
        [`wc -l ${path}`, `199 ${path}`],
        [`grep -h plan ${path}`, section],
        [`rg -n plan ${path} | tail -35`, long.join('\n')],
        [
          'cat package.json; rg plan ~/.agents/skills',
          long.map((line) => `${path}:${line}`).join('\n')
        ],
        [`if grep -q plan ${path}; then echo ok; fi`, 'ok'],
        [`cat ${path}`, `cat: ${path}: Permission denied`],
        [`echo ${path}`, path],
        ['echo "x"; look for [it in here; cat $it', 'x'],
        // The same words from a file that is no skill's, or another skill's.
        ['cat docs/merge-deps/SKILL.md', section],
        [`ls ${path}; cat docs/plan.md`, section],
        ['cd ~/.agents/skills/merge-deps; ls; cat /w/repo/plan.md', section]
      ] as const)
        assert.deepEqual(after(command, output), [], command);
      assert.deepEqual(after(`grep '^# ' ${path}`, own), []);
      assert.deepEqual(
        after(`ls ${path}; cat ~/.agents/skills/update-deps/SKILL.md`),
        ['update-deps']
      );
    });

    it('does not credit a metadata-only read with another skill’s instructions', () => {
      const target = '~/.agents/skills/merge-deps/SKILL.md';
      const other = '~/.agents/skills/update-deps/SKILL.md';
      const metadata = '---\nname: merge-deps\n';
      const otherText = readFileSync(
        join(ROOT, 'skills/repo/update-deps/SKILL.md'),
        'utf8'
      );
      assert.deepEqual(after(`head -2 ${target}`, metadata), []);
      assert.deepEqual(
        after(`head -2 ${target}; cat ${other}`, metadata + otherText),
        ['update-deps']
      );
      assert.deepEqual(after(`cat ${target} ${other}`, otherText), [
        'update-deps'
      ]);
      assert.deepEqual(after(`cat ${target} docs/copy`, text), []);
      assert.deepEqual(after(`cat ${target}.bak`, text), []);
      assert.deepEqual(
        after(
          `head -2 ${target}; grep -h Workflow ${other}`,
          metadata + '## Workflow\n'
        ),
        []
      );
      assert.deepEqual(
        after(`cat ${target} ${other}`, text + '\n' + otherText),
        ['merge-deps', 'update-deps']
      );
    });
  });

  it('without a session record the run cannot be judged: what its agents did is not known', () => {
    const seen = read([]);
    assert.match(seen.subtype, /no session record/);
  });

  it('a turn that failed says why, and a stream that stops has no result', () => {
    const failed = read(
      [session(thread)],
      [
        ...events.slice(0, 3),
        { type: 'turn.failed', error: { message: 'usage limit reached' } }
      ]
    );
    assert.equal(failed.error, true);
    assert.match(failed.subtype, /usage limit reached/);
    // It came without a measurement, which is not a measurement of nothing.
    assert.deepEqual(failed.tokens, {
      input: null,
      output: null,
      cache_read: null,
      cache_write: null
    });
    assert.equal(read([session(thread)], events.slice(0, 4)).text, null);
  });

  it('what it does not report is not known — never zero, never clean', () => {
    const seen = read([session(thread)]);
    assert.equal(seen.denials, null);
    assert.equal(seen.cost_usd, null);
    assert.equal(seen.turns, null);
    const run = record({
      client_name: 'codex',
      permission_denials: null,
      cost_usd: null,
      turns: null
    });
    assert.equal(run.verdict, 'unconfirmed');
    assert.equal(run.refused_writes, null);
    const [head, , row] = table([run])
      .split('\n')
      .map((line) => line.split('|').map((cell) => cell.trim()));
    const at = (title: string) => row?.[(head as string[]).indexOf(title)];
    assert.equal(at('Clean'), '0');
    assert.equal(at('Passed, refusals not known'), '1');
    for (const title of ['Denials', 'Turns', 'USD per run'])
      assert.equal(at(title), 'not known', title);
    // The other verdicts need no word on refusals and stay what they are.
    assert.equal(
      record({
        permission_denials: null,
        checks: [{ ...pass('x'), pass: false }]
      }).verdict,
      'failed'
    );
  });
});

describe('two clients never share a cell', () => {
  const both = [
    record({}),
    record({ client_name: 'codex', permission_denials: null, attempt: 2 }),
    record({ effort: 'high' })
  ];

  it('the same model under another client or effort is a row of its own', () => {
    const rows = table(both).split('\n').slice(2);
    assert.deepEqual(
      rows.map((row) => row.split('|')[1]?.trim()),
      ['claude · m', 'codex · m', 'claude · m · high']
    );
  });

  it('the report names each client with its own version', () => {
    inTemp((dir) => {
      writeFileSync(
        join(dir, 'work--issue--2.json'),
        JSON.stringify([
          record({ client: '2.1.0' }),
          record({
            client_name: 'codex',
            client: '0.174.0',
            permission_denials: null,
            cost_usd: null
          })
        ])
      );
      const text = report(dir);
      assert.match(text, /Claude Code 2\.1\.0; Codex 0\.174\.0/);
      assert.match(
        text,
        /at least 0\.00 USD in total — the cost of 1 run is not known/
      );
    });
  });

  it('a report without a single known cost names no total', () => {
    inTemp((dir) => {
      writeFileSync(
        join(dir, 'work--issue--2.json'),
        JSON.stringify([
          record({
            client_name: 'codex',
            permission_denials: null,
            cost_usd: null
          })
        ])
      );
      const text = report(dir);
      assert.match(text, /1 runs, total cost not known\./);
      assert.doesNotMatch(text, /\d USD/);
    });
  });

  it('every committed result still reads, as a run of Claude Code', () => {
    const results = join(ROOT, 'evals', 'results');
    for (const dir of readdirSync(results)) {
      const text = report(join(results, dir));
      assert.match(text, /, Claude Code /, dir);
      assert.doesNotMatch(text, /codex ·|NaN|\| not known/, dir);
    }
  });
});

describe('the login and the skills a run gets', { skip: unsealed }, () => {
  const keeping = <T>(
    env: Record<string, string | undefined>,
    act: () => T
  ) => {
    // Name by name: a replaced `process.env` no longer reaches what reads the real one.
    const set = (values: typeof env) => {
      for (const [name, value] of Object.entries(values))
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
    };
    const before = Object.fromEntries(
      Object.keys(env).map((name) => [name, process.env[name]])
    );
    try {
      set(env);
      return act();
    } finally {
      set(before);
    }
  };

  it('is the access token alone, and the home it came from is neither shown nor touched', () => {
    inTemp((dir) => {
      const { home, access } = codexHome(dir);
      const source = readFileSync(join(home, 'auth.json'), 'utf8');
      const PATH = installed(dir, 'codex');
      const world = build('work-queue-idle');
      try {
        keeping({ CODEX_HOME: home, CODEX_API_KEY: undefined, PATH }, () => {
          const sealed = enclose(
            { ...world, env: { ...world.env, ANTHROPIC_API_KEY: 'OTHER' } },
            CLIENTS.codex
          );
          assert.ok(sealed);
          const seen = spawnSync(
            sealed.command,
            [
              ...sealed.prefix,
              'sh',
              '-c',
              `cat ~/.codex/auth.json; ls -A ~ ~/.codex; env; echo x >> ~/.codex/auth.json; test -e ${home} && echo CALLERS-HOME`
            ],
            { encoding: 'utf8', env: sealed.env, input: sealed.input }
          ).stdout;
          assert.ok(seen.includes(access));
          assert.doesNotMatch(
            seen,
            /RENEWAL|AGENTS\.md|config\.toml|CALLERS-HOME|OTHER/
          );
          assert.ok(!seen.includes(jwt({ email: 'IDENTITY' })));
          assert.ok(sealed.secrets.includes(access));
        });
        assert.equal(readFileSync(join(home, 'auth.json'), 'utf8'), source);
        assert.deepEqual(readdirSync(home).toSorted(), [
          'AGENTS.md',
          'auth.json'
        ]);
      } finally {
        world.remove();
      }
    });
  });

  it('is never in a file or an argument outside, for either client', () => {
    for (const name of ['claude', 'codex'] as const)
      inTemp((dir) => {
        const { home, access } = codexHome(dir);
        const config = join(dir, 'claude-home');
        const temp = join(dir, 'tmp');
        mkdirSync(config);
        mkdirSync(temp);
        writeFileSync(
          join(config, '.credentials.json'),
          JSON.stringify({
            claudeAiOauth: {
              accessToken: access,
              refreshToken: 'RENEWAL',
              expiresAt: Date.now() + 600 * 60_000
            },
            mcpOAuth: { service: 'CONNECTED' }
          })
        );
        keeping(
          {
            CODEX_HOME: home,
            CODEX_API_KEY: undefined,
            CLAUDE_CONFIG_DIR: config,
            ANTHROPIC_API_KEY: undefined,
            ANTHROPIC_AUTH_TOKEN: undefined,
            CLAUDE_CODE_OAUTH_TOKEN: undefined,
            PATH: installed(dir, name),
            TMPDIR: temp
          },
          () => {
            const world = build('work-queue-idle');
            try {
              const sealed = enclose(world, CLIENTS[name]);
              assert.ok(sealed);
              // Twice: a run starts the client's world more than once.
              for (let start = 0; start < 2; start += 1) {
                const seen: string = spawnSync(
                  sealed.command,
                  [
                    ...sealed.prefix,
                    'sh',
                    '-c',
                    // Nothing is left to read where it came in.
                    'cat ~/.codex/auth.json ~/.claude/.credentials.json 2>/dev/null; echo "left=$(cat | wc -c)"'
                  ],
                  { encoding: 'utf8', env: sealed.env, input: sealed.input }
                ).stdout;
                assert.ok(seen.includes(access), name);
                assert.match(seen, /left=0/);
                assert.doesNotMatch(seen, /RENEWAL|CONNECTED/);
              }
              assert.ok(!sealed.prefix.join(' ').includes(access));
              const found = spawnSync('grep', ['-rl', access, temp], {
                encoding: 'utf8'
              });
              assert.equal(found.stdout, '', name);
              assert.deepEqual(readdirSync(temp), [basename(world.work)]);
            } finally {
              world.remove();
            }
          }
        );
      });
  });

  it('is refused when it would expire under the run', () => {
    inTemp((dir) => {
      const { home } = codexHome(dir, 10);
      const PATH = installed(dir, 'codex');
      const world = build('work-queue-idle');
      try {
        keeping({ CODEX_HOME: home, CODEX_API_KEY: undefined, PATH }, () =>
          assert.throws(() => enclose(world, CLIENTS.codex), /expires in/)
        );
      } finally {
        world.remove();
      }
    });
  });

  it(
    'the installed client lists the bundle with the skills, and nothing without',
    {
      skip:
        spawnSync('codex', ['--version']).status !== 0 &&
        'codex is not installed'
    },
    () => {
      for (const arm of ['with', 'without'] as const) {
        const world = build('work-queue-idle');
        try {
          keeping({ CODEX_API_KEY: 'none' }, () => {
            if (arm === 'with') CLIENTS.codex.install(world.work);
            const sealed = enclose(world, CLIENTS.codex);
            assert.ok(sealed);
            // No network: the listing is put together by the client alone.
            const seen = CLIENTS.codex.look(
              world.work,
              'gpt-6.3-astra',
              (argv) =>
                spawnSync(
                  sealed.command,
                  [...sealed.prefix, '--unshare-net', ...argv],
                  { encoding: 'utf8', env: sealed.env }
                )
            );
            assert.match(seen.version, /^\d+\.\d+/);
            assert.deepEqual(
              seen.skills.toSorted(),
              arm === 'with'
                ? readdirSync(join(world.work, 'plugin'))
                    .filter((name) => name !== 'tituskirch-core')
                    .toSorted()
                : []
            );
            if (arm === 'with') {
              assert.ok(seen.skills.length > 20);
              assert.match(
                readFileSync(
                  join(world.work, 'plugin/tituskirch-core/capabilities.tsv'),
                  'utf8'
                ),
                /^verify-run\tverify-run\.sh$/m
              );
              assert.ok(!existsSync(join(world.work, 'plugin/issue/evals')));
            }
          });
        } finally {
          world.remove();
        }
      }
    }
  );

  /** A Codex without a model: it lists its skills, and a run of it is the given items. */
  const scripted = (bin: string, items: string) =>
    writeFileSync(
      join(bin, 'codex'),
      `#!/usr/bin/env node
const { readFileSync, existsSync, readdirSync, writeFileSync, mkdirSync } = require('node:fs');
const home = process.env.HOME;
const skills = existsSync(home + '/.agents/skills') ? readdirSync(home + '/.agents/skills') : [];
const args = process.argv.slice(2);
if (args[0] === '--version') console.log('codex-cli 9.9.9');
else if (args[0] === 'debug') console.log(JSON.stringify([{ content: [{ text: skills.length ? '<skills_instructions>\\n' + skills.map((s) => '- ' + s + ': does it (file: r0/' + s + '/SKILL.md)').join('\\n') : '' }] }]));
else {
  mkdirSync(home + '/.codex/sessions', { recursive: true });
  writeFileSync(home + '/.codex/sessions/rollout-1.jsonl', JSON.stringify({ type: 'session_meta', payload: { session_id: 't', id: 't' } }));
  for (const event of [
    { type: 'thread.started', thread_id: 't' },
    ...[${items}].map((item) => ({ type: 'item.completed', item })),
    { type: 'turn.completed', usage: { input_tokens: 3, output_tokens: 2 } }
  ]) console.log(JSON.stringify(event));
}
`,
      { mode: 0o755 }
    );

  it('a case that must not load the skill fails on a read of it, and not on a listing', () => {
    for (const [tool, where, loaded] of [
      ['sed -n 115,129p', `home + '/.agents/skills'`, true],
      ['sed -n 115,129p', `process.cwd() + '/../plugin'`, true],
      ['ls', `home + '/.agents/skills'`, false],
      // The same folder, by the path it has outside.
      ['ls', `require('node:path').resolve('../plugin')`, false]
    ] as const)
      inTemp((dir) => {
        scripted(
          dir,
          `(() => {
            const command = '${tool} ' + ${where} + '/merge-deps/SKILL.md';
            const aggregated_output = require('node:child_process').execSync(command, { encoding: 'utf8' });
            return { id: 'a', type: 'command_execution', command: "/usr/bin/bash -c '" + command + "'", aggregated_output };
          })(), { id: 'b', type: 'agent_message', text: 'Done.' }`
        );
        const ran = spawnSync(
          process.execPath,
          [
            RUNNER,
            'run',
            'repo/merge-deps',
            '8',
            '--client',
            'codex',
            '--model',
            'gpt-x',
            '--arm',
            'with'
          ],
          {
            encoding: 'utf8',
            env: {
              ...process.env,
              CODEX_API_KEY: 'none',
              PATH: `${dir}:${process.env.PATH}`
            }
          }
        );
        assert.equal(ran.status, 0, ran.stderr);
        const result = JSON.parse(ran.stdout) as Result;
        assert.equal(result.skill_loaded, loaded, `${tool} ${where}`);
        assert.equal(
          result.checks.find((c) => /was not loaded/.test(c.name))?.pass,
          !loaded
        );
      });
  });

  it('a whole pair runs against a scripted client, and no login reaches its results', () => {
    inTemp((dir) => {
      const { home, access } = codexHome(dir);
      const bin = join(dir, 'bin');
      const out = join(dir, 'out');
      mkdirSync(bin);
      // Says back everything it was given: its arguments, its login, its skills.
      scripted(
        bin,
        `{ id: 'a', type: 'agent_message', text: JSON.stringify(args) + readFileSync(home + '/.codex/auth.json', 'utf8') }`
      );
      const measure = (...more: string[]) =>
        spawnSync(
          process.execPath,
          [
            RUNNER,
            'pair',
            'work/issue',
            '2',
            '--client',
            'codex',
            '--models',
            'gpt-x',
            '--effort',
            'high',
            '--out',
            out,
            ...more
          ],
          {
            encoding: 'utf8',
            env: {
              ...process.env,
              CODEX_API_KEY: '',
              CODEX_HOME: home,
              PATH: `${bin}:${process.env.PATH}`
            }
          }
        );
      const first = measure();
      assert.equal(first.status, 0, first.stderr);
      assert.equal(measure('--append').status, 0);
      const file = join(out, 'work--issue--2.json');
      const text = readFileSync(file, 'utf8');
      assert.ok(!text.includes(access));
      assert.doesNotMatch(text, /RENEWAL|ACCOUNT-ID/);
      assert.match(text, /<login>/);
      const results = JSON.parse(text) as Result[];
      assert.deepEqual(
        results.map((r) => [r.arm, r.attempt]),
        [
          ['with', 1],
          ['without', 1],
          ['with', 2],
          ['without', 2]
        ]
      );
      const [given, bare] = results as [Result, Result];
      assert.equal(given.client_name, 'codex');
      assert.equal(given.client, '9.9.9');
      assert.equal(given.model, 'gpt-x');
      assert.equal(given.effort, 'high');
      assert.equal(given.isolation, 'namespace');
      assert.equal(given.permission_denials, null);
      assert.equal(given.resolver.probe, 'ok');
      assert.equal(given.resolver.run, 'not known');
      assert.equal(given.skill_available, true);
      assert.ok(given.skills_listed > 20);
      assert.equal(bare.skills_listed, 0);
      assert.equal(bare.skill_available, false);
      // Called by name in the arm that has it; the same words without it in the other.
      assert.match(given.result, /"\$issue Open an issue/);
      assert.match(bare.result, /"Open an issue/);
      assert.match(given.result, /model_reasoning_effort=\\"high\\"/);
    });
  });
});

describe('a login in a run that is not sealed off', () => {
  /** What is stored of an unsealed run whose client prints `said`. */
  const stored = (dir: string, said: string, env: Record<string, string>) => {
    const out = join(dir, 'out');
    const bin = join(dir, 'bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'claude'),
      `#!/bin/sh\necho '${JSON.stringify({ type: 'result', subtype: 'success', result: said })}'\n`,
      { mode: 0o755 }
    );
    const ran = spawnSync(
      process.execPath,
      [
        RUNNER,
        'pair',
        'work/issue',
        '2',
        '--client',
        'claude',
        '--models',
        'm',
        '--arms',
        'with',
        '--unsealed',
        '--out',
        out
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          ANTHROPIC_API_KEY: '',
          ANTHROPIC_AUTH_TOKEN: '',
          CLAUDE_CODE_OAUTH_TOKEN: '',
          CLAUDE_CONFIG_DIR: dir,
          PATH: `${bin}:${process.env.PATH}`,
          ...env
        }
      }
    );
    assert.equal(ran.status, 0, ran.stderr);
    const [result] = JSON.parse(
      readFileSync(join(out, 'work--issue--2.json'), 'utf8')
    ) as Result[];
    assert.equal(result?.isolation, 'none');
    return result?.result;
  };

  it('is kept out of the result, from a variable and from the login file', () => {
    for (const name of [
      'ANTHROPIC_API_KEY',
      'ANTHROPIC_AUTH_TOKEN',
      'CLAUDE_CODE_OAUTH_TOKEN'
    ])
      inTemp((dir) =>
        assert.equal(
          stored(dir, 'it is DUMMY-KEY', { [name]: 'DUMMY-KEY' }),
          'it is <login>'
        )
      );
    inTemp((dir) => {
      // About to expire: out here the client renews it itself, so the run still starts.
      writeFileSync(
        join(dir, '.credentials.json'),
        JSON.stringify({
          claudeAiOauth: { accessToken: 'DUMMY-TOKEN', expiresAt: Date.now() }
        })
      );
      assert.equal(stored(dir, 'it is DUMMY-TOKEN', {}), 'it is <login>');
    });
  });

  it('may be kept where the runner cannot see it', () => {
    inTemp((dir) => assert.equal(stored(dir, 'undefined', {}), 'undefined'));
  });
});
