// What maintain-repo's schedule.sh promises, checked against real git repositories. The
// script is the model-free half of a scheduled upkeep: a loop or a scheduler runs `check`
// and starts an agent only on its "due" exit, so the verdict has to come from the run log,
// the clock and git history alone — and has to say "unknown" rather than guess either way.

import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { after, describe, it } from './farm.ts';
import { harness } from './fixtures/t3.ts';
import { ROOT, checkoutRuntime } from './helpers.ts';

const SKILL = join(ROOT, 'skills', 'repo', 'maintain-repo');
const SCRIPT = join(SKILL, 'templates', 'schedule.sh');
const REFERENCE = join(SKILL, 'REFERENCE.md');

const DUE = 0;
const NOTHING = 10;
const UNKNOWN = 11;
const BAD_CALL = 2;
const DAY = 86400;

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

type Config = Record<string, unknown>;

const git = (dir: string, ...args: string[]) => {
  const done = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
  return done.stdout.trim();
};

/** A repo on `dev` with one commit, the given config committed at its root. */
function repo(config: Config | null): string {
  const dir = mkdtempSync(join(tmpdir(), 'maintain-schedule-'));
  dirs.push(dir);
  git(dir, 'init', '-q', '-b', 'dev');
  git(dir, 'config', 'user.email', 'test@example.invalid');
  git(dir, 'config', 'user.name', 'test');
  git(dir, 'config', 'commit.gpgsign', 'false');
  if (config)
    writeFileSync(join(dir, '.tituskirch-skills.json'), JSON.stringify(config));
  writeFileSync(join(dir, 'README.md'), '# r\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'init');
  return dir;
}

function commit(dir: string, path: string, body = `${Math.random()}\n`) {
  mkdirSync(dirname(join(dir, path)), { recursive: true });
  writeFileSync(join(dir, path), body);
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', `touch ${path}`);
  return git(dir, 'rev-parse', 'HEAD');
}

function run(
  dir: string,
  args: string[],
  shell = 'sh',
  env: Record<string, string> = {}
) {
  const argv =
    shell === 'busybox' ? ['sh', SCRIPT, ...args] : [SCRIPT, ...args];
  const done = spawnSync(shell, argv, {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      TITUSKIRCH_RUNTIME_SCOPES: join(ROOT, 'cores'),
      TITUSKIRCH_RUNTIME_BINDINGS: '',
      TITUSKIRCH_SKILLS_PROFILE: undefined,
      CI: '',
      ...env
    }
  });
  return {
    status: done.status,
    out: done.stdout,
    err: done.stderr,
    lines: done.stdout.split('\n').filter(Boolean),
    verdict: done.stdout.trim().split('\n').pop() ?? ''
  };
}

/** The log as the script keeps it: in the git common dir, never in the tree. */
const logPath = (dir: string) =>
  join(
    git(dir, 'rev-parse', '--path-format=absolute', '--git-common-dir'),
    'tituskirch-skills',
    'maintain-repo',
    'runs.log'
  );

/** Write a log line by hand, for a run that happened `ago` seconds before now. */
function logged(
  dir: string,
  step: string,
  outcome: string,
  ago: number,
  commitSha = git(dir, 'rev-parse', 'HEAD'),
  base = 'dev',
  note = ''
) {
  const at = Math.floor(Date.now() / 1000) - ago;
  mkdirSync(dirname(logPath(dir)), { recursive: true });
  appendFileSync(
    logPath(dir),
    ['1', at, base, step, outcome, commitSha, note].join('\t') + '\n'
  );
}

const scheduled = (...steps: string[]): Config => ({
  pr: { base: 'dev' },
  maintainRepo: {
    schedule: Object.fromEntries(steps.map((step) => [step, true]))
  }
});

/** The status line of one step: `<step>\t<state>\t<reason>…`. */
const stateOf = (out: string, step: string) =>
  out
    .split('\n')
    .find((line) => line.startsWith(`${step}\t`))
    ?.split('\t')[1];

describe('schedule: true is the default schedule', () => {
  const on: Config = { pr: { base: 'dev' }, maintainRepo: { schedule: true } };
  const steps = (dir: string) =>
    run(dir, ['status'])
      .lines.filter((line) => line.includes('\t'))
      .map((line) => line.split('\t'))
      .map(([step, , , every]) => `${step} ${every}`);

  it('schedules upkeep from YAML committed at HEAD', () => {
    const dir = repo(null);
    commit(
      dir,
      '.tituskirch-skills.yml',
      'pr:\n  base: dev\nmaintainRepo:\n  schedule: true\n'
    );
    assert.ok(steps(dir).includes('update-tituskirch-skills every 30 d'));
    assert.equal(run(dir, ['check']).status, DUE);
    commit(dir, '.tituskirch-skills.json', '{}');
    assert.equal(run(dir, ['check']).status, UNKNOWN);
  });

  it('weekly for dependencies, every 30 days for alerts and other applicable steps', () => {
    const dir = repo(on);
    assert.deepEqual(steps(dir), [
      'triage-security every 30 d',
      'merge-deps every 7 d',
      'update-deps every 7 d',
      'update-tituskirch-skills every 30 d',
      'compact-readme every 30 d'
    ]);
    commit(dir, 'docs/index.md');
    commit(dir, 'CLAUDE.md');
    commit(dir, 'CONTRIBUTING.md');
    assert.deepEqual(steps(dir), [
      'triage-security every 30 d',
      'merge-deps every 7 d',
      'update-deps every 7 d',
      'update-tituskirch-skills every 30 d',
      'write-agent-instructions every 30 d',
      'write-contributing every 30 d',
      'compact-readme every 30 d',
      'write-docs every 30 d'
    ]);
  });

  it('schedules manifest links after skills config when a workspace manifest exists', () => {
    const dir = repo(on);
    commit(dir, 'package.json', '{"workspaces":["packages/*"]}');
    commit(dir, 'packages/widget/package.json', '{"name":"widget"}');
    assert.deepEqual(steps(dir), [
      'triage-security every 30 d',
      'merge-deps every 7 d',
      'update-deps every 7 d',
      'update-tituskirch-skills every 30 d',
      'sync-manifest-links every 30 d',
      'compact-readme every 30 d'
    ]);
  });

  it('wakes on committed config or workspace manifests, and ignores inert fixtures', () => {
    const config = scheduled('sync-manifest-links');
    const dir = repo(config);
    commit(dir, 'package.json', '{"workspaces":["packages/*"]}');
    commit(dir, 'packages/my package/package.json', '{"name":"widget"}');
    assert.equal(
      run(dir, ['record', 'sync-manifest-links', 'unchanged']).status,
      0
    );
    commit(dir, 'test/fixtures/example/package.json', '{}');
    assert.equal(run(dir, ['check']).status, NOTHING);
    commit(
      dir,
      'packages/my package/package.json',
      '{"name":"widget","homepage":"https://example.com"}'
    );
    assert.equal(run(dir, ['check']).verdict, 'due: sync-manifest-links');
    assert.equal(
      run(dir, ['record', 'sync-manifest-links', 'changed']).status,
      0
    );
    commit(
      dir,
      '.tituskirch-skills.json',
      JSON.stringify({ ...config, links: { chat: 'https://example.com/chat' } })
    );
    assert.equal(run(dir, ['check']).verdict, 'due: sync-manifest-links');
  });

  it('a repo without docs goes quiet once its own steps ran', () => {
    const dir = repo(on);
    assert.equal(run(dir, ['check']).status, DUE);
    for (const step of [
      'triage-security',
      'merge-deps',
      'update-deps',
      'update-tituskirch-skills',
      'compact-readme'
    ])
      assert.equal(run(dir, ['record', step, 'unchanged']).status, 0);
    assert.equal(run(dir, ['check']).status, NOTHING);
  });

  it('is found from a folder inside the repo, and waits for its commit', () => {
    const dir = repo({ pr: { base: 'dev' } });
    commit(dir, 'docs/index.md');
    writeFileSync(join(dir, '.tituskirch-skills.json'), JSON.stringify(on));
    assert.equal(run(dir, ['check']).status, NOTHING);
    git(dir, 'commit', '-qam', 'schedule');
    const check = run(join(dir, 'docs'), ['check']);
    assert.equal(check.status, DUE, check.out + check.err);
    assert.match(check.verdict, /write-docs/);
  });
});

describe('only a committed schedule wakes a worker', () => {
  const config = (dir: string, value: Config) =>
    writeFileSync(join(dir, '.tituskirch-skills.json'), JSON.stringify(value));
  it('ignores draft additions, removals, intervals and base changes', () => {
    const dir = repo(scheduled('compact-readme', 'write-docs'));
    logged(dir, 'compact-readme', 'changed', 8 * DAY);
    config(dir, {
      pr: { base: 'other' },
      maintainRepo: {
        schedule: { 'compact-readme': { days: 7 }, 'update-deps': true }
      }
    });
    const status = run(dir, ['status']);
    assert.equal(status.verdict, 'due: write-docs');
    assert.equal(stateOf(status.out, 'compact-readme'), 'not due');
    assert.equal(stateOf(status.out, 'update-deps'), undefined);
    assert.equal(run(dir, ['check']).verdict, status.verdict);
    assert.equal(run(dir, ['record', 'write-docs', 'unchanged']).status, 0);
    assert.equal(run(dir, ['check']).status, NOTHING);
  });

  it('ignores private layers and holds a leftover selector', () => {
    const dir = repo(scheduled('merge-deps'));
    const folder = join(dir, 'tituskirch-skills');
    mkdirSync(folder);
    writeFileSync(join(folder, 'config.json'), '{"maintainRepo":false}');
    writeFileSync(
      join(dir, '.tituskirch-skills.local.json'),
      '{"maintainRepo":false}'
    );
    const env = {
      HOME: dir,
      XDG_CONFIG_HOME: dir,
      TITUSKIRCH_SKILLS_UNATTENDED: '1'
    };
    assert.equal(run(dir, ['check'], 'sh', env).verdict, 'due: merge-deps');
    const held = run(dir, ['check'], 'sh', {
      ...env,
      TITUSKIRCH_SKILLS_PROFILE: 'night'
    });
    assert.equal(held.status, UNKNOWN);
    assert.match(held.err, /TITUSKIRCH_SKILLS_PROFILE/);
  });

  it('holds a mixed legacy schedule until its migration is committed', () => {
    const dir = repo({
      pr: { base: 'dev' },
      maintainRepo: {
        schedule: { 'merge-deps': true, 'update-deps': { days: 7 } }
      }
    });
    config(dir, scheduled('merge-deps', 'update-deps'));
    for (const args of [
      ['check'],
      ['status'],
      ['record', 'merge-deps', 'changed']
    ]) {
      const result = run(dir, args);
      assert.equal(result.status, UNKNOWN);
      assert.match(result.err, /HOLD maintenance.*update-tituskirch-skills/);
    }
    assert.equal(existsSync(logPath(dir)), false);
    git(dir, 'commit', '-qam', 'migrate');
    assert.equal(run(dir, ['check']).verdict, 'due: merge-deps update-deps');
  });

  it('keeps launch and write holds separate from the due verdict', () => {
    const dir = repo({
      ...scheduled('update-deps'),
      launcher: 'hc',
      attended: false
    });
    assert.equal(run(dir, ['check']).verdict, 'due: update-deps');
    const result = run(dir, ['record', 'update-deps', 'changed']);
    assert.equal(result.status, UNKNOWN);
    assert.match(result.err, /HOLD write/);
    assert.equal(existsSync(logPath(dir)), false);
  });

  it('a committed config that cannot be read is unknown', () => {
    const dir = repo(null);
    writeFileSync(join(dir, '.tituskirch-skills.json'), '[]');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'broken');
    config(dir, scheduled('compact-readme'));
    assert.equal(run(dir, ['check']).status, UNKNOWN);
  });
});

describe('with nothing scheduled the check asks for no run', () => {
  it('no config at all → nothing to act on, and it says why', () => {
    const dir = repo(null);
    const done = run(dir, ['check']);
    assert.equal(done.status, NOTHING, done.out + done.err);
    assert.match(done.verdict, /no schedule/);
  });

  it('maintainRepo: false → nothing to act on, and it says the skill is off', () => {
    const dir = repo({ pr: { base: 'dev' }, maintainRepo: false });
    const done = run(dir, ['check']);
    assert.equal(done.status, NOTHING, done.out + done.err);
    assert.match(done.verdict, /switched off/);
    assert.equal(
      run(dir, ['record', 'update-deps', 'changed']).status,
      UNKNOWN
    );
    assert.equal(existsSync(logPath(dir)), false);
  });
});

describe('a new clone has no history', () => {
  it('every scheduled step is due on first use, and only scheduled steps take part', () => {
    const dir = repo({
      pr: { base: 'dev' },
      maintainRepo: {
        schedule: {
          'triage-security': false,
          'update-deps': true,
          'write-docs': true
        }
      }
    });
    const done = run(dir, ['status']);
    assert.equal(done.status, DUE, done.out + done.err);
    assert.equal(stateOf(done.out, 'update-deps'), 'due');
    assert.equal(stateOf(done.out, 'write-docs'), 'due');
    assert.equal(stateOf(done.out, 'triage-security'), undefined);
    assert.equal(stateOf(done.out, 'merge-deps'), undefined);
    assert.equal(stateOf(done.out, 'compact-readme'), undefined);
    assert.match(done.verdict, /^due: update-deps write-docs$/);
  });

  it('check prints the verdict alone', () => {
    const dir = repo(scheduled('update-deps'));
    const done = run(dir, ['check']);
    assert.equal(done.status, DUE);
    assert.deepEqual(done.lines, ['due: update-deps']);
  });
});

function taskEnv(dir: string) {
  return {
    ...process.env,
    ...checkoutRuntime(SKILL),
    XDG_STATE_HOME: join(dir, '.git', 'state')
  };
}

// The task tests cover merge accounting alone. A held bot step must leave
// the independent dependency update due in the same clone.
it('keeps update-deps due after reaching the merge ceiling', () => {
  const dir = repo({
    ...scheduled('merge-deps', 'update-deps'),
    mergeDeps: { merge: 'patch', cap: 1 }
  });
  const env = taskEnv(dir);
  const task = (action: string, ...args: string[]) => {
    const result = spawnSync(
      'sh',
      [join(SKILL, 'templates/work-loop.sh'), 'task', action, 't', ...args],
      { cwd: dir, env, encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  task('begin');
  const head = git(dir, 'rev-parse', 'HEAD');
  for (const id of ['1', '2']) {
    const item = `github:org/repo#${id}`;
    const admitted = task('admit', id, 'mergeDeps', item, head, 'drain');
    assert.equal(admitted.state, 'admitted');
    const submission = task('reserve-merge', id, id, head);
    if (id === '1') {
      assert.equal(submission.state, 'reserved');
      task('resolve-merge', id, 'queued');
    } else assert.equal(submission.limit, 'mergeDeps.cap');
    task('finish', id);
  }
  const record = run(dir, [
    'record',
    'merge-deps',
    'unchanged',
    '--note',
    'second merge held at cap'
  ]);
  assert.equal(record.status, 0, record.err);
  assert.equal(run(dir, ['check']).verdict, 'due: update-deps');
});

describe('a native Windows jq', () => {
  // It ends its lines in CRLF unless it is told -b, and a CR made every interval unreadable.
  it('reads the schedule as any other jq does', () => {
    const dir = repo(scheduled('update-deps'));
    const bin = mkdtempSync(join(tmpdir(), 'maintain-schedule-jq-'));
    dirs.push(bin);
    const real = spawnSync('sh', ['-c', 'command -v jq'], {
      encoding: 'utf8'
    }).stdout.trim();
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
    const env = { PATH: `${bin}:${process.env.PATH ?? ''}` };
    const due = run(dir, ['check'], 'sh', env);
    assert.equal(due.status, DUE, due.out);
    assert.equal(due.out, run(dir, ['check']).out);
    assert.equal(
      run(dir, ['record', 'update-deps', 'changed'], 'sh', env).status,
      0
    );
    assert.equal(run(dir, ['check'], 'sh', env).status, NOTHING);
  });
});

describe('the baseline: what a run advances, and what it does not', () => {
  it('a recorded completed run makes the step not due', () => {
    const dir = repo(scheduled('update-deps'));
    const rec = run(dir, ['record', 'update-deps', 'changed']);
    assert.equal(rec.status, 0, rec.out + rec.err);
    const done = run(dir, ['check']);
    assert.equal(done.status, NOTHING, done.out + done.err);
    assert.match(done.verdict, /nothing due on dev/);
  });

  it('checked-and-unchanged advances it as well', () => {
    const dir = repo(scheduled('write-docs'));
    assert.equal(run(dir, ['record', 'write-docs', 'unchanged']).status, 0);
    assert.equal(run(dir, ['check']).status, NOTHING);
  });

  it('the interval elapsed since the last completed run → due', () => {
    const dir = repo(scheduled('update-deps'));
    logged(dir, 'update-deps', 'unchanged', 8 * DAY);
    const done = run(dir, ['status']);
    assert.equal(done.status, DUE, done.out + done.err);
    assert.match(done.out, /interval of 7 d elapsed/);
  });

  it('inside the interval → not due', () => {
    const dir = repo(scheduled('update-deps'));
    logged(dir, 'update-deps', 'changed', 6 * DAY);
    assert.equal(run(dir, ['check']).status, NOTHING);
  });

  for (const outcome of ['failed', 'declined'])
    it(`a ${outcome} attempt does not advance it — the step stays due`, () => {
      const dir = repo(scheduled('update-deps'));
      logged(dir, 'update-deps', 'changed', 8 * DAY);
      assert.equal(run(dir, ['record', 'update-deps', outcome]).status, 0);
      const done = run(dir, ['status']);
      assert.equal(done.status, DUE, done.out);
      assert.equal(stateOf(done.out, 'update-deps'), 'due');
      assert.match(done.out, new RegExp(`last attempt: ${outcome}`));
    });

  it('a first-use step whose attempts all failed is still due', () => {
    const dir = repo(scheduled('write-docs'));
    assert.equal(run(dir, ['record', 'write-docs', 'failed']).status, 0);
    assert.equal(run(dir, ['check']).status, DUE);
  });
});

describe('held work is shown, and does not wake a worker again', () => {
  it('a held step is not due again until its interval elapses from the hold', () => {
    const dir = repo(scheduled('merge-deps'));
    logged(dir, 'merge-deps', 'unchanged', 7 * DAY);
    assert.equal(run(dir, ['check']).status, DUE);
    const rec = run(dir, [
      'record',
      'merge-deps',
      'held',
      '--note',
      'merges held for a human'
    ]);
    assert.equal(rec.status, 0, rec.out + rec.err);
    const done = run(dir, ['status']);
    assert.equal(done.status, NOTHING, done.out);
    assert.match(done.out, /held: merges held for a human/);
    // …and the hold did not advance the baseline: the last completed run is still the old one.
    assert.doesNotMatch(done.out, /last completed: never/);
  });

  it('a hold on a step that never completed stops it waking as well', () => {
    const dir = repo(scheduled('merge-deps'));
    assert.equal(run(dir, ['record', 'merge-deps', 'held']).status, 0);
    const done = run(dir, ['status']);
    assert.equal(done.status, NOTHING, done.out);
    assert.match(done.out, /last completed: never/);
  });

  it('a hold taken while the local base was behind stays quiet; a later remote change wakes it', () => {
    const dir = repo(scheduled('compact-readme'));
    const head = git(dir, 'rev-parse', 'HEAD');
    const publish = () => {
      const moved = commit(dir, 'README.md');
      git(dir, 'update-ref', 'refs/remotes/origin/dev', moved);
      git(dir, 'reset', '-q', '--hard', head);
    };
    publish();
    assert.equal(run(dir, ['record', 'compact-readme', 'held']).status, 0);
    const quiet = run(dir, ['check']);
    assert.equal(quiet.status, NOTHING, quiet.out + quiet.err);
    publish();
    assert.equal(run(dir, ['check']).status, DUE);
  });

  it('an unpushed commit on the local base wakes nothing, since no pass would see it', () => {
    const dir = repo(scheduled('compact-readme'));
    git(dir, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
    assert.equal(run(dir, ['record', 'compact-readme', 'held']).status, 0);
    commit(dir, 'README.md');
    const done = run(dir, ['check']);
    assert.equal(done.status, NOTHING, done.out + done.err);
  });

  it('an old line with two commits still reads, and either one covers a change', () => {
    const dir = repo(scheduled('compact-readme'));
    const head = git(dir, 'rev-parse', 'HEAD');
    const remote = commit(dir, 'README.md');
    git(dir, 'reset', '-q', '--hard', head);
    const local = commit(dir, 'README.md');
    logged(dir, 'compact-readme', 'held', DAY, `${local},${remote}`);
    for (const seen of [local, remote]) {
      git(dir, 'update-ref', 'refs/remotes/origin/dev', seen);
      const done = run(dir, ['check']);
      assert.equal(done.status, NOTHING, done.out + done.err);
    }
  });

  it('a completed run that held part of its work shows it, and advances the baseline', () => {
    const dir = repo(scheduled('update-deps'));
    run(dir, ['record', 'update-deps', 'changed', '--note', '2 majors held']);
    const done = run(dir, ['status']);
    assert.equal(done.status, NOTHING, done.out);
    assert.match(done.out, /held: 2 majors held/);
  });
});

describe('a relevant committed change on the base makes a step due', () => {
  it('a change to a step path after its run → due; another path → not', () => {
    const dir = repo(scheduled('compact-readme', 'write-docs', 'update-deps'));
    for (const step of ['compact-readme', 'write-docs', 'update-deps'])
      assert.equal(run(dir, ['record', step, 'unchanged']).status, 0);
    commit(dir, 'docs/guide.md');
    commit(dir, 'package.json', '{}\n');
    const done = run(dir, ['status']);
    assert.equal(done.status, DUE, done.out);
    assert.equal(stateOf(done.out, 'write-docs'), 'due');
    assert.match(done.out, /relevant change on dev/);
    assert.equal(stateOf(done.out, 'compact-readme'), 'not due');
    // update-deps is driven by outside events: due by interval only, whatever the manifest does.
    assert.equal(stateOf(done.out, 'update-deps'), 'not due');
    assert.match(done.verdict, /^due: write-docs$/);
  });

  it('keeps an alert-only schedule independent of source changes and the dependency clock', () => {
    const dir = repo(scheduled('triage-security'));
    const first = run(dir, ['check']);
    assert.equal(first.status, DUE);
    assert.equal(first.verdict, 'due: triage-security');
    logged(dir, 'triage-security', 'unchanged', 29 * DAY);
    commit(dir, 'SECURITY.md');
    commit(dir, 'package.json', '{}');
    assert.equal(run(dir, ['check']).status, NOTHING);
    const held = repo(scheduled('triage-security'));
    logged(held, 'triage-security', 'held', 30 * DAY);
    assert.equal(run(held, ['check']).verdict, 'due: triage-security');
  });

  it('a change that arrived on origin/<base> counts, without a fetch', () => {
    const dir = repo(scheduled('compact-readme'));
    run(dir, ['record', 'compact-readme', 'unchanged']);
    const head = git(dir, 'rev-parse', 'HEAD');
    const moved = commit(dir, 'README.md');
    git(dir, 'update-ref', 'refs/remotes/origin/dev', moved);
    git(dir, 'reset', '-q', '--hard', head);
    assert.equal(run(dir, ['check']).status, DUE);
  });

  it('a scheduler started in a subdirectory sees the same work as one at the root', () => {
    const dir = repo(scheduled('compact-readme', 'write-docs'));
    commit(dir, 'sub/keep.txt');
    run(dir, ['record', 'compact-readme', 'unchanged']);
    run(dir, ['record', 'write-docs', 'unchanged']);
    commit(dir, 'README.md');
    const atRoot = run(dir, ['check']);
    const inSub = run(join(dir, 'sub'), ['check']);
    assert.equal(atRoot.status, DUE, atRoot.out + atRoot.err);
    assert.equal(inSub.status, DUE, inSub.out + inSub.err);
    assert.equal(inSub.verdict, atRoot.verdict);
    assert.match(inSub.verdict, /^due: compact-readme$/);
  });

  it('the commit the last run recorded is gone → due, never silently not', () => {
    const dir = repo(scheduled('compact-readme'));
    logged(dir, 'compact-readme', 'unchanged', DAY, 'f'.repeat(40));
    const done = run(dir, ['status']);
    assert.equal(done.status, DUE, done.out);
    assert.match(done.out, /no longer in this clone/);
  });
});

describe('the log is scoped to the maintenance base', () => {
  it('a run on another base says nothing about this one', () => {
    const dir = repo(scheduled('update-deps'));
    logged(dir, 'update-deps', 'changed', DAY, undefined, 'main');
    assert.equal(run(dir, ['check']).status, DUE);
  });

  it('--base overrides pr.base', () => {
    const dir = repo(scheduled('update-deps'));
    git(dir, 'branch', 'main');
    run(dir, ['record', 'update-deps', 'changed', '--base', 'main']);
    assert.equal(run(dir, ['check', '--base', 'main']).status, NOTHING);
    assert.equal(run(dir, ['check']).status, DUE);
  });

  it('no base at all → unknown, never a guess', () => {
    const dir = repo({
      maintainRepo: { schedule: { 'update-deps': true } }
    });
    const done = run(dir, ['check']);
    assert.equal(done.status, UNKNOWN, done.out);
    assert.match(done.verdict, /^unknown: no maintenance base/);
  });

  it('uses the single remote HEAD for an unambiguous base without fetching', () => {
    const dir = repo({ maintainRepo: { schedule: { 'merge-deps': true } } });
    git(dir, 'remote', 'add', 'origin', 'https://example.invalid/repo.git');
    git(dir, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
    git(
      dir,
      'symbolic-ref',
      'refs/remotes/origin/HEAD',
      'refs/remotes/origin/dev'
    );
    assert.equal(run(dir, ['check']).verdict, 'due: merge-deps');
    assert.equal(run(dir, ['record', 'merge-deps', 'unchanged']).status, 0);
    assert.equal(run(dir, ['check', '--base', 'dev']).status, NOTHING);
    git(dir, 'remote', 'add', 'mirror', 'https://example.invalid/mirror.git');
    assert.equal(run(dir, ['check']).status, UNKNOWN);
  });

  it('a base this clone does not have → unknown', () => {
    const dir = repo({
      ...scheduled('update-deps'),
      pr: { base: 'nope' }
    });
    assert.equal(run(dir, ['check']).status, UNKNOWN);
  });
});

describe('the log belongs to one clone and stays out of the tree', () => {
  it('lives in the git common dir, shared by every worktree of the clone', () => {
    const dir = repo(scheduled('update-deps'));
    const wt = join(dir, '..', `${dir.split('/').pop()}-wt`);
    dirs.push(wt);
    git(dir, 'worktree', 'add', '-q', '-b', 'side', wt);
    assert.equal(run(wt, ['record', 'update-deps', 'changed']).status, 0);
    assert.ok(existsSync(logPath(dir)));
    assert.equal(run(dir, ['check']).status, NOTHING);
    assert.equal(
      git(dir, 'status', '--porcelain', '--untracked-files=all'),
      ''
    );
  });

  it('check and status write nothing — no log, no directory, no ref', () => {
    const dir = repo(scheduled('update-deps', 'write-docs'));
    const before = git(dir, 'for-each-ref');
    const listing = () =>
      readdirSync(join(dir, '.git'), { recursive: true }).sort().join('\n');
    const files = listing();
    run(dir, ['check']);
    run(dir, ['status']);
    assert.equal(listing(), files);
    assert.equal(git(dir, 'for-each-ref'), before);
    assert.equal(existsSync(logPath(dir)), false);
  });

  it('a corrupt log is reported, not treated as missing', () => {
    const dir = repo(scheduled('update-deps'));
    logged(dir, 'update-deps', 'changed', DAY);
    appendFileSync(logPath(dir), 'garbage\n');
    const done = run(dir, ['check']);
    assert.equal(done.status, UNKNOWN, done.out);
    assert.match(done.verdict, /corrupt at line 2/);
    // …and nothing is appended to a log nobody can read.
    const rec = run(dir, ['record', 'update-deps', 'changed']);
    assert.equal(rec.status, UNKNOWN);
    assert.equal(readFileSync(logPath(dir), 'utf8').split('\n').length, 3);
  });

  const malformed: [string, (dir: string) => void][] = [
    [
      'a step the catalogue does not know',
      (dir) => logged(dir, 'compact-readmX', 'unchanged', DAY)
    ],
    [
      'a commit that is not a full object id',
      (dir) => logged(dir, 'compact-readme', 'unchanged', DAY, 'abc1234')
    ],
    [
      'a commit list with an empty entry',
      (dir) =>
        logged(dir, 'compact-readme', 'unchanged', DAY, `${'a'.repeat(40)},`)
    ]
  ];
  for (const [what, write] of malformed)
    it(`a record with ${what} is corrupt, for check, status and record alike`, () => {
      const dir = repo(scheduled('compact-readme'));
      logged(dir, 'compact-readme', 'unchanged', DAY);
      write(dir);
      for (const verb of ['check', 'status']) {
        const done = run(dir, [verb]);
        assert.equal(done.status, UNKNOWN, `${verb}: ${done.out}${done.err}`);
        assert.match(done.verdict, /corrupt at line 2/);
      }
      const rec = run(dir, ['record', 'compact-readme', 'changed']);
      assert.equal(rec.status, UNKNOWN, rec.out + rec.err);
      assert.match(rec.out, /corrupt at line 2/);
      assert.equal(readFileSync(logPath(dir), 'utf8').split('\n').length, 3);
    });
});

describe('a step renamed after its runs were logged', () => {
  for (const previous of [
    'tituskirch-skills-setup',
    'tituskirch-skills-config',
    'configure-tituskirch-skills'
  ]) {
    const step = 'update-tituskirch-skills';
    it(`keeps the baseline from ${previous} and records under ${step}`, () => {
      const dir = repo(scheduled(step));
      logged(dir, previous, 'unchanged', DAY);
      const done = run(dir, ['status']);
      assert.equal(done.status, NOTHING, done.out + done.err);
      assert.equal(stateOf(done.out, step), 'not due');
      const rec = run(dir, ['record', step, 'changed']);
      assert.equal(rec.status, 0, rec.out + rec.err);
      assert.ok(
        readFileSync(logPath(dir), 'utf8')
          .trimEnd()
          .split('\n')
          .at(-1)
          ?.includes(`\t${step}\t`)
      );
    });

    it(`refuses to record or schedule ${previous}`, () => {
      const dir = repo(scheduled('update-deps'));
      const rec = run(dir, ['record', previous, 'changed']);
      assert.equal(rec.status, BAD_CALL, rec.out + rec.err);
      const old = repo(scheduled(previous));
      const done = run(old, ['check']);
      assert.equal(done.status, UNKNOWN, done.out + done.err);
      assert.match(done.err, /HOLD maintenance.*update-tituskirch-skills/);
    });
  }
});

describe('calls it cannot serve', () => {
  it('a bad verb, step or outcome exits 2', () => {
    const dir = repo(scheduled('update-deps'));
    assert.equal(run(dir, ['frobnicate']).status, BAD_CALL);
    assert.equal(run(dir, []).status, BAD_CALL);
    assert.equal(run(dir, ['record', 'nope', 'changed']).status, BAD_CALL);
    assert.equal(run(dir, ['record', 'update-deps', 'great']).status, BAD_CALL);
  });

  const invalid: [string, unknown][] = [
    ['maintainRepo: true', true],
    ['maintainRepo as a string', 'weekly'],
    ['maintainRepo as an array', []],
    ['null schedule', { schedule: null }],
    ['schedule as an array', { schedule: [] }],
    ['a disabled unknown step', { schedule: { nope: false } }],
    ['a numeric step entry', { schedule: { 'update-deps': 7 } }],
    ['an empty step object', { schedule: { 'update-deps': {} } }],
    ['days as a string', { schedule: { 'update-deps': { days: '7' } } }],
    ['days that are not whole', { schedule: { 'update-deps': { days: 1.5 } } }],
    ['days below one', { schedule: { 'update-deps': { days: -3 } } }],
    // Keys the schema does not know are read before anything is converted to shell fields,
    // so a typo is reported rather than dropped, ignored or trimmed into a valid name.
    ['a misspelt schedule key', { schedules: { 'update-deps': { days: 7 } } }],
    [
      'a step entry with a key beside days',
      { schedule: { 'write-docs': { days: 30, paths: ['guide'] } } }
    ],
    [
      'a step name with a trailing space',
      { schedule: { 'update-deps ': true } }
    ]
  ];
  for (const [what, maintainRepo] of invalid)
    it(`${what} is a schedule it cannot read → unknown, for check, status and record`, () => {
      const dir = repo({ pr: { base: 'dev' }, maintainRepo });
      const done = run(dir, ['check']);
      assert.equal(done.status, UNKNOWN, done.out + done.err);
      assert.match(done.verdict, /^unknown: /);
      const status = run(dir, ['status']);
      assert.equal(status.status, UNKNOWN, status.out + status.err);
      assert.match(status.verdict, /^unknown: /);
      assert.equal(
        run(dir, ['record', 'update-deps', 'changed']).status,
        UNKNOWN
      );
      assert.equal(existsSync(logPath(dir)), false);
    });

  it('an unreadable schedule leaves an existing run log as it was', () => {
    const dir = repo({
      pr: { base: 'dev' },
      maintainRepo: {
        schedule: { 'write-docs': { days: 30, paths: ['guide'] } }
      }
    });
    logged(dir, 'write-docs', 'unchanged', DAY);
    const before = readFileSync(logPath(dir), 'utf8');
    for (const args of [
      ['check'],
      ['status'],
      ['record', 'write-docs', 'changed']
    ])
      assert.equal(run(dir, args).status, UNKNOWN, args.join(' '));
    assert.equal(readFileSync(logPath(dir), 'utf8'), before);
  });

  it('a step name with a trailing space is named as it was written', () => {
    const done = run(
      repo({
        pr: { base: 'dev' },
        maintainRepo: { schedule: { 'update-deps ': true } }
      }),
      ['check']
    );
    assert.match(done.verdict, /"update-deps "/);
  });

  for (const [what, maintainRepo] of [
    ['an empty maintainRepo', {}],
    ['an empty schedule', { schedule: {} }],
    ['disabled steps', { schedule: { 'update-deps': false } }],
    ['schedule: false, the recorded decline', { schedule: false }]
  ] as const)
    it(`${what} is genuinely no schedule → nothing to act on`, () => {
      const done = run(repo({ pr: { base: 'dev' }, maintainRepo }), ['check']);
      assert.equal(done.status, NOTHING, done.out + done.err);
      assert.match(done.verdict, /no schedule/);
    });
});

describe('the catalogue the script uses is the one the reference documents', () => {
  it('same steps, same order, same paths', () => {
    const fromScript = run(repo(null), ['steps'])
      .lines.map((line) => line.split('\t'))
      .map(([step, paths]) => [step, (paths ?? '').split(' ').filter(Boolean)]);
    const table = readFileSync(REFERENCE, 'utf8')
      .split('### The steps and what makes them due')[1]
      ?.split('\n#')[0];
    assert.ok(table, 'REFERENCE.md has no step list under Schedule');
    const manifestPatterns = table.match(/```text\n([\s\S]*?)\n```/)?.[1];
    assert.ok(manifestPatterns, 'REFERENCE.md has no manifest path patterns');
    const fromReference = table
      .split('\n')
      .map((line) => /^- `([a-z-]+)`: (.*)/.exec(line))
      .filter((m): m is RegExpExecArray => m !== null)
      .map(([, step, cell]) => {
        const paths = [...(cell ?? '').matchAll(/`([^`]+)`/g)].map((m) => m[1]);
        if (step === 'sync-manifest-links')
          paths.push(...manifestPatterns.split(/\s+/));
        return [step, paths];
      });
    assert.deepEqual(fromReference, fromScript);
  });
});

describe('the script runs under the shells a skill meets', () => {
  const shells = ['dash', 'bash', 'busybox'].filter(
    (shell) =>
      spawnSync('sh', ['-c', `command -v ${shell}`], { encoding: 'utf8' })
        .status === 0
  );
  for (const shell of shells)
    it(`${shell}: due, recorded, nothing due`, () => {
      const dir = repo(scheduled('update-deps', 'write-docs'));
      const call = (args: string[], status: number) => {
        const result = run(dir, args, shell);
        assert.equal(result.status, status, result.out + result.err);
      };
      call(['check'], DUE);
      call(['record', 'update-deps', 'changed'], 0);
      call(['record', 'write-docs', 'unchanged'], 0);
      call(['status'], NOTHING);
    });
});

describe('a pass runs in a worktree of its own', () => {
  const text = readFileSync(REFERENCE, 'utf8');
  const recipe = (name: string) => {
    const block = text.split(`# ${name}:begin`)[1]?.split(`# ${name}:end`)[0];
    assert.ok(block, `${name} is gone`);
    return block;
  };
  const forward = /\*\*After a bot merge\*\* run `([^`]*)`/.exec(text)?.[1];

  /** A clone standing on `main`, whose origin also has `dev`. Neither has a config. */
  function clone() {
    const box = mkdtempSync(join(tmpdir(), 'maintain-pass-'));
    dirs.push(box);
    const origin = join(box, 'origin.git');
    const dir = join(box, 'work');
    git(box, 'init', '-q', '--bare', '-b', 'main', origin);
    git(box, 'init', '-q', '-b', 'main', dir);
    git(dir, 'config', 'user.name', 't');
    git(dir, 'config', 'user.email', 't@example.invalid');
    git(dir, 'config', 'commit.gpgsign', 'false');
    git(dir, 'remote', 'add', 'origin', origin);
    writeFileSync(join(dir, '.gitignore'), 'local.env\n');
    commit(dir, 'README.md', '# r\n');
    git(dir, 'push', '-q', 'origin', 'main');
    git(dir, 'branch', '-q', 'dev');
    /** Move `branch` on the remote, from a clone that is not this one. */
    const land = (branch: string, path = 'docs/a.md') => {
      const other = mkdtempSync(join(box, 'other-'));
      git(box, 'clone', '-q', '-b', 'main', origin, other);
      git(other, 'config', 'user.name', 'o');
      git(other, 'config', 'user.email', 'o@example.invalid');
      git(other, 'config', 'commit.gpgsign', 'false');
      if (spawnSync('git', ['switch', '-q', branch], { cwd: other }).status)
        git(other, 'switch', '-q', '-c', branch);
      const sha = commit(other, path);
      git(other, 'push', '-q', 'origin', branch);
      return sha;
    };
    const dev = land('dev');
    const sh = (script: string, vars: Record<string, string> = {}) => {
      const done = spawnSync('sh', ['-c', script], {
        cwd: dir,
        encoding: 'utf8',
        env: {
          ...process.env,
          ...checkoutRuntime(SKILL),
          skill: SKILL,
          named: '',
          ...vars
        }
      });
      return {
        status: done.status,
        out: done.stdout + done.stderr,
        said: done.stdout
      };
    };
    const show = '\nprintf "%s|%s|%s\\n" "$base" "$source" "$from"';
    const choose = (named = '') =>
      sh(`${recipe('pass-base')}${show}`, { named });
    const start = (base = 'dev') => {
      const done = sh(`${recipe('pass-worktree')}\nprintf '%s' "$branch"`, {
        from: `refs/remotes/origin/${base}`,
        base
      });
      const branch = done.said.trim().split('\n').pop() ?? '';
      const path = join(
        dir,
        '.git/tituskirch-skills/work',
        branch.replace('/', '-')
      );
      return { ...done, branch, path };
    };
    const end = (branch: string, path: string) =>
      sh(recipe('pass-files') + recipe('pass-end'), {
        branch,
        path,
        from: 'refs/remotes/origin/dev'
      });
    /** A hook of the repository, which every worktree of it runs. */
    const hook = (name: string, body: string) =>
      writeFileSync(join(dir, '.git/hooks', name), `#!/bin/sh\n${body}\n`, {
        mode: 0o755
      });
    /** What `git clone --single-branch -b main` leaves: every fetch brings `main` alone. */
    const narrow = () =>
      git(
        dir,
        'config',
        'remote.origin.fetch',
        '+refs/heads/main:refs/remotes/origin/main'
      );
    return {
      box,
      dir,
      origin,
      dev,
      land,
      sh,
      choose,
      start,
      end,
      hook,
      narrow
    };
  }

  /** Everything a user would notice in their checkout, byte for byte. */
  const checkout = (dir: string) => ({
    head: readFileSync(join(dir, '.git/HEAD'), 'utf8'),
    index: readFileSync(join(dir, '.git/index'), 'base64'),
    files: readdirSync(dir)
      .filter((name) => name !== '.git' && !name.startsWith('docs'))
      .map((name) => [name, readFileSync(join(dir, name), 'utf8')]),
    status: git(
      dir,
      '--no-optional-locks',
      'status',
      '--porcelain',
      '--ignored'
    ),
    bases: git(dir, 'for-each-ref', 'refs/heads/main', 'refs/heads/dev')
  });

  it('commits on a branch from origin/dev and leaves a dirty checkout on main as it was', () => {
    const c = clone();
    writeFileSync(join(c.dir, 'README.md'), 'half an idea\n');
    writeFileSync(join(c.dir, 'notes.md'), 'mine\n');
    writeFileSync(join(c.dir, 'local.env'), 'KEY=1\n');
    const before = checkout(c.dir);
    const chosen = c.choose();
    assert.equal(chosen.status, 0, chosen.out);
    assert.match(chosen.out, /dev\|remote dev\|refs\/remotes\/origin\/dev/);
    assert.match(chosen.out, new RegExp(`at ${c.dev}`));
    assert.match(chosen.out, /left out: +M README\.md/);
    assert.match(chosen.out, /left out: \?\? notes\.md/);
    const { status, out, branch, path } = c.start();
    assert.equal(status, 0, out);
    assert.equal(branch, 'maintain/1');
    assert.equal(git(path, 'rev-parse', 'HEAD'), c.dev);
    const made = commit(path, 'docs/upkeep.md');
    assert.equal(c.end(branch, path).status, 0);
    assert.equal(git(c.dir, 'rev-parse', branch), made);
    assert.ok(existsSync(join(path, 'docs/upkeep.md')));
    assert.deepEqual(checkout(c.dir), before);
    assert.equal(git(c.origin, 'branch', '--list', 'maintain/*'), '');
    const next = c.choose().out;
    assert.match(next, /earlier: maintain\/1 at .*maintain-1, 1 commits not/);
  });

  it('skips a number any branch, remote branch or path already has', () => {
    const c = clone();
    c.choose();
    git(c.dir, 'branch', '-q', 'maintain/1');
    git(c.dir, 'update-ref', 'refs/remotes/origin/maintain/2', 'HEAD');
    const taken = join(c.dir, '.git/tituskirch-skills/work/maintain-3');
    mkdirSync(taken, { recursive: true });
    writeFileSync(join(taken, 'kept'), 'x');
    const { out, branch } = c.start();
    assert.equal(branch, 'maintain/4', out);
    assert.equal(readFileSync(join(taken, 'kept'), 'utf8'), 'x');
    // A name Git can never create ends the search instead of counting on forever.
    const blocked = clone();
    blocked.choose();
    git(blocked.dir, 'branch', '-q', 'maintain');
    assert.equal(blocked.start().status, 1);
  });

  it('skips a published number that a single-branch clone never fetched', () => {
    const c = clone();
    c.narrow();
    c.land('maintain/1');
    const chosen = c.choose();
    assert.match(chosen.out, new RegExp(`dev \\(remote dev\\) at ${c.dev}`));
    // The base moves between the plan and the start, and a plain fetch would not show it.
    const moved = c.land('dev', 'docs/b.md');
    const first = c.start();
    assert.equal(first.branch, 'maintain/2', first.out);
    assert.equal(git(first.path, 'rev-parse', 'HEAD'), moved);
    // Without the remote the names fetched so far decide, and the output says so.
    git(c.dir, 'remote', 'set-url', 'origin', join(c.box, 'nowhere.git'));
    const offline = c.start();
    assert.equal(offline.branch, 'maintain/3', offline.out);
    assert.match(offline.out, /fetch failed/);
  });

  it('takes a merged request by fast-forward only', () => {
    assert.ok(forward, 'the fast-forward is gone');
    const c = clone();
    c.choose();
    const { path } = c.start();
    const vars = { path, base: 'dev' };
    const merged = c.land('dev', 'docs/b.md');
    assert.equal(c.sh(forward, vars).status, 0);
    assert.equal(git(path, 'rev-parse', 'HEAD'), merged);
    const own = commit(path, 'docs/c.md');
    c.land('dev', 'docs/d.md');
    assert.notEqual(c.sh(forward, vars).status, 0);
    assert.equal(git(path, 'rev-parse', 'HEAD'), own);
  });

  it('keeps an unpushed local base where a fetch mapping names it, with and without dev', () => {
    const c = clone();
    const mine = commit(c.dir, 'mine.md');
    git(c.dir, 'switch', '-q', '-c', 'feature');
    git(c.dir, 'branch', '-f', 'dev', 'main');
    for (const name of ['main', 'dev']) {
      c.land(name, 'docs/remote.md');
      const mapping = `+refs/heads/${name}:refs/heads/${name}`;
      git(c.dir, 'config', '--add', 'remote.origin.fetch', mapping);
    }
    git(c.origin, 'tag', 'theirs', 'main');
    const whole = checkout(c.dir);
    const untouched = (out: string) => {
      assert.deepEqual(checkout(c.dir), whole, out);
      assert.equal(git(c.dir, 'tag', '--list'), '', out);
    };
    const chosen = c.choose();
    untouched(chosen.out);
    assert.match(chosen.out, /left out: 1 unpushed commits on the local dev/);
    const { path, out } = c.start();
    untouched(out);
    c.land('dev', 'docs/bot.md');
    assert.equal(c.sh(forward ?? 'exit 9', { path, base: 'dev' }).status, 0);
    untouched('after the fast-forward');
    git(c.origin, 'branch', '-D', 'dev');
    const fallback = c.choose();
    untouched(fallback.out);
    assert.match(
      fallback.out,
      /left out: 1 unpushed commits on the local main/
    );
    assert.equal(git(c.dir, 'rev-parse', 'main'), mine);
  });

  it('takes the merged request, not a local branch called origin/dev', () => {
    const c = clone();
    c.choose();
    const { path, branch } = c.start();
    const merged = c.land('dev', 'docs/bot.md');
    git(c.dir, 'switch', '-q', '--no-track', '-c', 'origin/dev', branch);
    const shadow = commit(c.dir, 'docs/mine.md');
    const done = c.sh(forward ?? 'exit 9', { path, base: 'dev' });
    assert.equal(done.status, 0, done.out);
    assert.equal(git(path, 'rev-parse', 'HEAD'), merged);
    assert.notEqual(merged, shadow);
  });

  for (const [from, to] of [
    ['dev', 'dev/stable'],
    ['dev/team', 'dev']
  ] as const)
    it(`goes on when the remote replaced ${from} by ${to}`, () => {
      const c = clone();
      if (from !== 'dev') git(c.origin, 'branch', '-m', 'dev', from);
      git(c.dir, 'fetch', '-q', '--prune', 'origin');
      git(c.origin, 'branch', '-m', from, to);
      git(c.origin, 'symbolic-ref', 'HEAD', `refs/heads/${to}`);
      const chosen = c.choose();
      assert.equal(chosen.status, 0, chosen.out);
      assert.match(
        chosen.out,
        new RegExp(`^base: ${to} \\(.*at ${c.dev}`, 'm')
      );
      const { status, out, path } = c.start(to);
      assert.equal(status, 0, out);
      assert.equal(git(path, 'rev-parse', 'HEAD'), c.dev);
    });

  it('removes what it created only after a clean end without a commit', () => {
    const c = clone();
    c.choose();
    const first = c.start();
    writeFileSync(join(first.path, 'left.md'), 'x');
    assert.notEqual(c.end(first.branch, first.path).status, 0);
    assert.ok(existsSync(join(first.path, 'left.md')));
    git(c.dir, 'rev-parse', '--verify', first.branch);
    const second = c.start();
    assert.equal(c.end(second.branch, second.path).status, 0);
    assert.equal(existsSync(second.path), false);
    assert.equal(git(c.dir, 'branch', '--list', second.branch), '');
  });

  it('keeps a pass without a commit when Git status hides a file of it', () => {
    const c = clone();
    c.choose();
    const { branch, path } = c.start();
    const kept = (name: string) => {
      const done = c.end(branch, path);
      assert.notEqual(done.status, 0, `${name}: ${done.out}`);
      assert.match(done.out, /kept: maintain\/1 at /, name);
      assert.equal(git(path, 'symbolic-ref', 'HEAD'), `refs/heads/${branch}`);
    };
    const readme = readFileSync(join(path, 'README.md'));
    for (const flag of ['skip-worktree', 'assume-unchanged']) {
      git(path, 'update-index', `--${flag}`, 'README.md');
      writeFileSync(join(path, 'README.md'), 'mine\n');
      kept(flag);
      assert.equal(readFileSync(join(path, 'README.md'), 'utf8'), 'mine\n');
      writeFileSync(join(path, 'README.md'), readme);
      git(path, 'update-index', `--no-${flag}`, 'README.md');
    }
    mkdirSync(join(c.dir, '.git/info'), { recursive: true });
    writeFileSync(join(c.dir, '.git/info/exclude'), 'notes.md\n');
    writeFileSync(join(path, 'notes.md'), 'mine\n');
    kept('a file only this clone ignores');
    rmSync(join(path, 'notes.md'));
    assert.equal(c.end(branch, path).status, 0);
    assert.equal(existsSync(path), false);
  });

  it('keeps branch and worktree together when Git refuses to remove either', () => {
    const c = clone();
    c.choose();
    const { branch, path } = c.start();
    const whole = () => {
      const done = c.end(branch, path);
      assert.notEqual(done.status, 0, done.out);
      assert.match(done.out, /kept: maintain\/1 at /);
      assert.equal(git(c.dir, 'rev-parse', branch), c.dev);
      assert.equal(git(path, 'symbolic-ref', 'HEAD'), `refs/heads/${branch}`);
      assert.equal(git(path, 'status', '--porcelain'), '');
    };
    const lock = join(c.dir, `.git/refs/heads/${branch}.lock`);
    writeFileSync(lock, '');
    whole();
    rmSync(lock);
    git(c.dir, 'worktree', 'lock', path);
    whole();
    git(c.dir, 'worktree', 'unlock', path);
    assert.equal(c.end(branch, path).status, 0);
    assert.equal(existsSync(path), false);
  });

  it('runs under the deny rules this repository gives its clients', () => {
    const settings = JSON.parse(
      readFileSync(join(ROOT, '.claude/settings.json'), 'utf8')
    ) as { permissions: { deny: string[] } };
    const denied = settings.permissions.deny
      .map((rule) => /^Bash\((git .*)\)$/.exec(rule)?.[1])
      .filter((rule) => rule !== undefined)
      .map(
        (rule) =>
          new RegExp(
            rule
              .replace(/:\*$/, '')
              .split('*')
              .map((part) => part.replace(/[.+?^${}()|[\]\\]/g, '\\$&'))
              .join('.*')
          )
      );
    assert.ok(denied.length > 0);
    for (const name of [
      'pass-base',
      'pass-worktree',
      'pass-files',
      'major-try',
      'major-end',
      'pass-end'
    ])
      for (const rule of denied) assert.doesNotMatch(recipe(name), rule);
  });

  it('stops where the config of the base commit names another base', () => {
    const c = clone();
    const publish = (value: Config) => {
      git(c.dir, 'switch', '-q', '-C', 'edit', 'refs/remotes/origin/dev');
      commit(c.dir, '.tituskirch-skills.json', JSON.stringify(value));
      git(c.dir, 'push', '-q', 'origin', 'edit:dev');
      git(c.dir, 'switch', '-q', 'main');
    };
    c.choose();
    publish({ pr: { base: 'main' } });
    for (const named of ['', 'dev']) {
      const done = c.choose(named);
      assert.equal(done.status, 1, `named '${named}': ${done.out}`);
      assert.match(done.out, /names another base/);
    }
    publish({ pr: { base: 'dev' } });
    assert.match(c.choose('dev').out, /dev\|request\|/);
  });

  it('stops on a configured base the remote lacks, and falls back where dev was deleted', () => {
    const c = clone();
    const config = (value: Config) =>
      commit(c.dir, '.tituskirch-skills.json', JSON.stringify(value));
    c.choose();
    git(c.origin, 'branch', '-D', 'dev');
    assert.match(c.choose().out, /main\|remote HEAD\|/);
    config({ pr: { base: 'dev' } });
    const gone = c.choose();
    assert.equal(gone.status, 1, gone.out);
    assert.match(gone.out, /dev\b.* is not on origin/);
    assert.match(c.choose('main').out, /main\|request\|/);
    // The base's own config decides as well.
    config({ maintainRepo: false });
    git(c.dir, 'push', '-q', 'origin', 'main');
    config({});
    assert.match(c.choose().out, /disables the pass or names another base/);
  });

  it('tells a deleted branch from an unreachable remote in a clone that fetches nothing else', () => {
    const c = clone();
    c.choose();
    git(
      c.dir,
      'config',
      'remote.origin.fetch',
      '+refs/heads/dev:refs/remotes/origin/dev'
    );
    git(c.origin, 'branch', '-D', 'dev');
    const named = c.choose('dev');
    assert.equal(named.status, 1, named.out);
    assert.match(named.out, /dev\b.* is not on origin/);
    const chosen = c.choose();
    assert.equal(chosen.status, 0, chosen.out);
    assert.match(chosen.out, /main\|remote HEAD\|/);
    const { status, out, path } = c.start('main');
    assert.equal(status, 0, out);
    assert.equal(
      git(path, 'rev-parse', 'HEAD'),
      git(c.origin, 'rev-parse', 'main')
    );
  });

  for (const [change, base] of [
    ['dev is deleted', 'main'],
    ['the default branch changes', 'trunk']
  ] as const)
    it(`keeps the next offline check on the base the pass used after ${change}`, () => {
      const c = clone();
      const only = scheduled('update-deps');
      delete only.pr;
      commit(c.dir, '.tituskirch-skills.json', JSON.stringify(only));
      git(c.dir, 'push', '-q', 'origin', 'main');
      if (base === 'trunk') git(c.origin, 'branch', '-D', 'dev');
      else git(c.dir, 'fetch', '-q', 'origin');
      git(c.dir, 'remote', 'set-head', 'origin', 'main');
      if (base === 'trunk') {
        c.land('trunk');
        git(c.origin, 'symbolic-ref', 'HEAD', 'refs/heads/trunk');
      } else git(c.origin, 'branch', '-D', 'dev');
      const chosen = c.choose();
      assert.match(chosen.out, new RegExp(`${base}\\|remote HEAD\\|`));
      const { path, out } = c.start(base);
      const recorded = run(path, [
        'record',
        'update-deps',
        'unchanged',
        '--base',
        base,
        '--commit',
        'HEAD'
      ]);
      assert.equal(recorded.status, 0, out + recorded.out);
      const next = run(c.dir, ['status']);
      assert.equal(next.status, NOTHING, next.out);
      assert.equal(next.verdict, `nothing due on ${base}`);
    });

  it('checks a worker without a worktree before the plan and on the real one before the start', () => {
    using h = harness();
    const path = join(h.clone, '.git/tituskirch-skills/work/maintain-1');
    const selection = JSON.stringify(
      h.selection({
        use: 'maintenance',
        skill: 'update-deps',
        issue: 'maintenance:update-deps',
        phase: 'update-deps'
      })
    );
    const check = (vars: Record<string, string>) =>
      spawnSync('sh', ['-c', recipe('pass-worker')], {
        cwd: h.clone,
        encoding: 'utf8',
        env: {
          ...h.env,
          T3CODE_THREAD_ID: 'main',
          TITUSKIRCH_SKILLS_UNATTENDED: '1',
          guard: h.guard,
          selection,
          ...vars
        }
      });
    const early = check({ path: '' });
    assert.equal(early.status, 0, early.stderr);
    assert.equal(existsSync(path), false);
    assert.equal(check({ path }).status, 1);
    h.git(h.clone, 'worktree', 'add', '-q', '-b', 'maintain/1', path);
    const ready = check({ path });
    assert.equal(ready.status, 0, ready.stderr);
    assert.equal(JSON.parse(ready.stdout).restricted, false);
  });

  it('goes on from the last fetched base when the remote cannot be reached', () => {
    const c = clone();
    c.choose();
    git(c.dir, 'remote', 'set-url', 'origin', join(c.box, 'nowhere.git'));
    const done = c.choose();
    assert.equal(done.status, 0, done.out);
    assert.match(done.out, /fetch failed.*skip bot requests/);
    assert.match(done.out, /dev\|remote dev\|/);
    git(c.dir, 'remote', 'remove', 'origin');
    assert.equal(c.choose().status, 1);
    assert.match(c.choose('main').out, /main\|request\|refs\/heads\/main/);
  });

  it('goes on from the last fetched base when the connection breaks off, not after a bot merge', () => {
    const c = clone();
    c.choose();
    const cached = git(c.dir, 'rev-parse', 'refs/remotes/origin/dev');
    c.land('dev', 'docs/b.md');
    /** The remote still lists its branches, and every transfer fails. */
    const breakOff = () => {
      writeFileSync(join(c.box, 'calls'), '');
      writeFileSync(
        join(c.box, 'pack.sh'),
        'cd "${0%/*}" || exit 1\nprintf x >> calls\n[ "$(wc -c < calls)" -le 1 ] || exit 1\nexec git-upload-pack "$@"\n'
      );
      git(
        c.dir,
        'config',
        'remote.origin.uploadpack',
        `sh '${join(c.box, 'pack.sh')}'`
      );
    };
    for (const named of ['', 'dev']) {
      breakOff();
      const done = c.choose(named);
      assert.equal(done.status, 0, done.out);
      assert.match(done.out, /fetch failed.*skip bot requests/);
      assert.match(done.out, new RegExp(`base: dev .* at ${cached}`));
    }
    breakOff();
    const { status, out, path } = c.start();
    assert.equal(status, 0, out);
    assert.match(out, /skip bot requests/);
    assert.equal(git(path, 'rev-parse', 'HEAD'), cached);
    // The merged request is on the remote, so the last fetched base would lack it.
    breakOff();
    assert.ok(forward);
    assert.notEqual(c.sh(forward, { base: 'dev', path }).status, 0);
    // The remote named a base this clone has no copy of. Another base is no substitute.
    git(c.dir, 'branch', '-q', '-d', '-r', 'origin/dev');
    git(c.dir, 'remote', 'set-head', 'origin', 'main');
    breakOff();
    const missing = c.choose();
    assert.equal(missing.status, 1, missing.out);
    assert.match(missing.out, /dev is not in this clone/);
  });

  const NEW = '{"vitest":"^3.2.0"}\n';
  type Attempt = ReturnType<ReturnType<typeof major>['attempt']>;

  /** The maintenance worktree with files to break, and settings that hide or restyle changes. */
  function major() {
    const c = clone();
    c.choose();
    const { branch, path } = c.start();
    const writer = (root: string) => (name: string, body: string) => {
      mkdirSync(dirname(join(root, name)), { recursive: true });
      writeFileSync(join(root, name), body);
    };
    const mine = writer(path);
    for (const name of ['gone.txt', 'old name.txt', 'run.sh', 'dir/in.txt'])
      mine(name, `${name}\n`);
    mine('blob.bin', 'a\0b');
    mine('.gitattributes', '*.txt diff=shout\n');
    mine('.gitignore', 'local.env\n*.log\ncache/\n');
    const before = commit(path, 'package.json', '{"vitest":"^2.0.5"}\n');
    // What Git status does not show: ignored files and a tracked file it was told to skip.
    mine('local.env', 'KEY=1\n');
    mine('old.log', 'from before\n');
    git(path, 'update-index', '--skip-worktree', 'gone.txt');
    for (const [key, value] of [
      ['status.showUntrackedFiles', 'no'],
      ['diff.external', 'false'],
      ['diff.shout.command', 'false'],
      ['diff.noprefix', 'true'],
      ['diff.ignoreSubmodules', 'all'],
      ['color.ui', 'always']
    ])
      git(c.dir, 'config', key!, value!);
    const own = { path, branch, before };
    const begin = (options = '') =>
      c.sh(`${options}\n${recipe('pass-files')}${recipe('major-try')}`, {
        path,
        branch
      });
    /** One attempt in a worktree of its own, as the pass's steps make it. */
    const attempt = (options = '') => {
      const begun = begin(options);
      const [, root = ''] = /attempt at (\S+) from \w+$/m.exec(begun.out) ?? [];
      assert.ok(root && begun.status === 0, begun.out);
      let gated = '';
      const write = writer(root);
      return {
        root,
        write,
        /** The gate passes on the commit as it is now. */
        gate: () => {
          gated = git(root, 'rev-parse', 'HEAD');
        },
        /** The update, its one commit and the green gate on that commit. */
        bump() {
          write('package.json', NEW);
          const tip = commit(root, 'package.json', NEW);
          this.gate();
          return tip;
        },
        end: (result: string, vars: Record<string, string> = {}) =>
          c.sh(`${options}\n${recipe('pass-files')}${recipe('major-end')}`, {
            ...own,
            try: root,
            gated,
            result,
            ...vars
          })
      };
    };
    /** Every file of the pass's worktree by its bytes, whatever Git says about it. */
    const bytes = () =>
      Object.fromEntries(
        readdirSync(path, { recursive: true, withFileTypes: true })
          .filter((entry) => entry.isFile() && entry.name !== '.git')
          .map((entry) => join(entry.parentPath, entry.name))
          .toSorted()
          .map((file) => [
            relative(path, file),
            readFileSync(file).toString('base64')
          ])
      );
    return { ...c, path, before, own, mine, begin, attempt, bytes };
  }

  const op = (id: string, write: string[] = [], read = ['manifest']) => ({
    id,
    write,
    read,
    after: [] as string[],
    state: 'pending',
    mode: write.length ? 'trial' : 'read'
  });
  function next(
    rows: object[],
    parallel = true,
    current: unknown = 'base',
    stopped = false
  ) {
    const result = spawnSync('sh', ['-c', recipe('pass-next')], {
      env: {
        ...process.env,
        plan: JSON.stringify({ rows, parallel, current, stopped })
      },
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim().split('\n').filter(Boolean);
  }

  // Wait for the process to reach its input barrier before starting the next operation.
  async function paused(cwd: string, command: string) {
    const child = spawn(
      'sh',
      ['-ec', command + '\necho ready; read -r release'],
      { cwd, timeout: 15000 }
    );
    const exit = new Promise((resolve) => child.once('close', resolve));
    const ready = new Promise((resolve) => child.stdout.once('data', resolve));
    assert.equal(String(await Promise.race([ready, exit])), 'ready\n');
    return async () => {
      child.stdin.end('go\n');
      assert.equal(await exit, 0);
    };
  }

  it('overlaps independent reads but shares capacity and consumes results in order', async () => {
    const m = major();
    const env = taskEnv(m.dir);
    const task = (verb: string, ...args: string[]) => {
      const result = spawnSync(
        'sh',
        [join(SKILL, 'templates/work-loop.sh'), 'task', verb, 'pass', ...args],
        { cwd: m.path, encoding: 'utf8', env }
      );
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    task('begin');
    const start = async (id: string) => {
      const now = Math.floor(Date.now() / 1000);
      const signal = { available: 2, observedAt: now, expiresAt: now + 60 };
      const reservation = task(
        'reserve',
        id,
        JSON.stringify({
          item: id,
          checks: [id],
          reconciled: true,
          deadline: now + 60,
          needs: { cpu: 1, memory: 1, disk: 0, provider: 0 },
          telemetry: { cpu: signal, memory: signal }
        })
      );
      assert.equal(reservation.state, 'reserved');
      const release = await paused(
        m.path,
        `git show ${m.before}:package.json >/dev/null`
      );
      return async () => {
        await release();
        task(
          'finish',
          id,
          'complete',
          JSON.stringify([{ id, state: 'ended', proof: 'check exited' }])
        );
      };
    };
    const a = op('a'),
      b = op('b');
    assert.deepEqual(next([a, b], false), ['start a']);
    const first = await start('a');
    a.state = 'live';
    assert.deepEqual(next([a, b], false), []);
    assert.deepEqual(next([a, b]), ['start b']);
    const second = await start('b');
    assert.equal(task('continue').outstanding.length, 2);
    await second();
    const ready = { ...b, state: 'ready', at: 'base' };
    assert.deepEqual(next([a, ready]), []);
    await first();
    assert.deepEqual(next([{ ...ready, id: 'a' }, ready]), ['use a']);
    assert.equal(task('continue').outstanding.length, 0);
    assert.ok(!existsSync(logPath(m.dir)));
  });

  it('keeps independent reads eligible when a trial lacks isolation', () => {
    const first = op('first');
    const rest = [
      { ...op('trial', ['cache']), mode: 'missing' },
      op('independent'),
      { ...op('dependent'), after: ['trial'] }
    ];
    const plan = [first, ...rest];
    assert.deepEqual(next(plan), ['start first', 'start independent']);
    first.state = 'live';
    assert.deepEqual(next(plan), ['start independent']);
    assert.deepEqual(next(plan, false), []);
    assert.deepEqual(next(rest), ['hold trial']);
  });

  it('orders conflicting trials and isolates a cache-writing check even on failure', async () => {
    const m = major();
    const user = checkout(m.dir),
      files = m.bytes();
    const upgrade = { ...op('upgrade', ['lock']), state: 'live' };
    const lock = op('other', ['lock']);
    const dependent = { ...op('peer', ['peer.lock']), after: ['upgrade'] };
    const reader = op('consumer', [], ['lock']);
    const cache = op('check', ['cache']);
    const plan = [upgrade, lock, dependent, reader, cache];
    assert.deepEqual(next(plan), ['start check']);
    assert.deepEqual(next([upgrade, { ...cache, mode: 'serial' }]), []);
    assert.deepEqual(next([{ ...upgrade, mode: 'serial' }, cache]), []);
    const unavailable = { ...cache, mode: 'missing' };
    assert.deepEqual(next([unavailable]), ['hold check']);
    assert.deepEqual(next([unavailable], false), ['hold check']);
    assert.deepEqual(next([upgrade, unavailable]), []);
    assert.deepEqual(next([upgrade, { ...cache, mode: 'serial' }], false), []);
    assert.deepEqual(next([lock, { ...dependent, after: ['other'] }]), [
      'start other'
    ]);
    assert.deepEqual(next([{ ...dependent, after: [] }]), ['start peer']);
    const broken = m.attempt(),
      check = m.attempt();
    const fail = await paused(broken.root, 'echo broken >lock');
    const finish = await paused(
      check.root,
      'mkdir cache; echo private >cache/data'
    );
    await fail();
    assert.match(broken.end('red').said, /held/);
    assert.equal(readFileSync(join(broken.root, 'lock'), 'utf8'), 'broken\n');
    upgrade.state = 'held';
    assert.deepEqual(next([upgrade, dependent, cache]), ['hold peer']);
    await finish();
    assert.equal(
      readFileSync(join(check.root, 'cache/data'), 'utf8'),
      'private\n'
    );
    assert.deepEqual(
      next([
        upgrade,
        { ...dependent, state: 'held' },
        { ...cache, state: 'ready', at: 'base' }
      ]),
      ['use check']
    );
    assert.deepEqual(m.bytes(), files);
    assert.deepEqual(checkout(m.dir), user);
  });

  it('repeats a stale successful trial only at its turn and stops after a red pass gate', async () => {
    const m = major();
    const a = op('a', ['a.lock']),
      b = op('b', ['b.lock']);
    a.state = 'live';
    assert.deepEqual(next([a, b]), ['start b']);
    const first = m.attempt(),
      second = m.attempt();
    const finishA = await paused(first.root, 'echo one >a.lock');
    const finishB = await paused(second.root, 'echo two >b.lock');
    await finishB();
    const stale = commit(second.root, 'b.lock', 'two\n');
    second.gate();
    const ready = { ...b, state: 'ready', at: m.before };
    assert.deepEqual(next([a, ready], true, m.before), []);
    await finishA();
    const tip = commit(first.root, 'a.lock', 'one\n');
    first.gate();
    assert.match(first.end('green').said, /took/);
    assert.deepEqual(next([ready], true, tip), ['repeat b']);
    assert.notEqual(second.end('green').status, 0);
    assert.equal(git(m.path, 'rev-parse', 'HEAD'), tip);
    assert.equal(git(second.root, 'rev-parse', 'HEAD'), stale);
    const fresh = m.attempt();
    const final = commit(fresh.root, 'b.lock', 'two\n');
    fresh.gate();
    assert.deepEqual(next([{ ...ready, at: tip }], true, tip), ['use b']);
    assert.match(fresh.end('green', { before: tip }).said, /took/);
    assert.equal(git(m.path, 'rev-parse', 'HEAD'), final);
    assert.equal(git(m.path, 'rev-list', '--count', m.before + '..HEAD'), '2');
    assert.equal(git(m.path, 'rev-parse', 'HEAD^'), tip);

    const trial = m.attempt();
    const forwardBase = git(m.dir, 'rev-parse', 'origin/dev');
    const base = m.land('dev');
    git(m.dir, 'fetch', 'origin', 'dev');
    trial.bump();
    assert.equal(git(m.dir, 'rev-parse', 'origin/dev'), base);
    assert.deepEqual(
      next([{ ...ready, at: [final, forwardBase] }], true, [final, base]),
      ['repeat b']
    );
    m.mine('README.md', 'failed gate\n');
    const gate = m.sh('git -C "$path" diff --quiet HEAD -- README.md', {
      path: m.path
    });
    const stopped = gate.status !== 0;
    assert.equal(gate.status, 1);
    assert.deepEqual(next([ready, op('later')], true, m.before, stopped), []);
    assert.equal(git(m.path, 'rev-parse', 'HEAD'), final);
    assert.equal(
      readFileSync(join(m.path, 'README.md'), 'utf8'),
      'failed gate\n'
    );
    assert.ok(existsSync(trial.root));
  });

  it('never retries a shared effect on drift or a trial with missing evidence', () => {
    const ready = {
      ...op('bot'),
      state: 'ready',
      mode: 'serial',
      at: 'original'
    };
    assert.deepEqual(next([ready, op('later')], true, 'moved'), ['stop bot']);
    assert.deepEqual(next([{ ...ready, mode: 'trial', at: null }]), [
      'stop bot'
    ]);
    assert.deepEqual(next([{ ...ready, mode: 'read' }], true, 'moved'), [
      'repeat bot'
    ]);
  });

  it('reconciles an integrated commit before recording a lost completion once', () => {
    const m = major();
    const trial = m.attempt();
    const tip = trial.bump();
    assert.match(trial.end('green').said, /took/);
    const resume = () =>
      m.sh(recipe('pass-files') + recipe('pass-resume'), {
        ...m.own,
        tip,
        base: 'dev',
        step: 'update-deps',
        log: logPath(m.dir)
      });
    assert.equal(resume().said.trim(), 'record');
    assert.equal(
      run(m.path, [
        'record',
        'update-deps',
        'changed',
        '--base',
        'dev',
        '--commit',
        tip
      ]).status,
      0
    );
    assert.equal(resume().said.trim(), 'recorded');
    assert.equal(
      readFileSync(logPath(m.dir), 'utf8').trim().split('\n').length,
      1
    );
    assert.equal(git(m.path, 'rev-list', '--count', m.before + '..HEAD'), '1');
    m.mine('README.md', 'uncertain\n');
    assert.notEqual(resume().status, 0);
    assert.equal(
      readFileSync(join(m.path, 'README.md'), 'utf8'),
      'uncertain\n'
    );
  });

  it('leaves the pass untouched by a failed major and keeps all of the attempt', () => {
    const m = major();
    const user = checkout(m.dir);
    const files = m.bytes();
    const a = m.attempt();
    a.write('package.json', NEW);
    rmSync(join(a.root, 'gone.txt'));
    a.write('new/deep.js', 'x\n');
    a.write('cache/deep/x.js', 'x\n');
    // Staged against an ignore rule and unstaged again, as a hook that rejects a commit can do.
    a.write('new.log', 'x\n');
    git(a.root, 'add', '-f', 'new.log', 'package.json');
    git(a.root, 'rm', '-q', '--cached', 'new.log');
    const status = git(a.root, 'status', '--porcelain');
    const done = a.end('red');
    assert.equal(done.status, 0, done.out);
    assert.match(
      done.said.trim(),
      new RegExp(`^held: .*attempt kept at ${a.root}$`)
    );
    for (const name of ['new/deep.js', 'cache/deep/x.js', 'new.log'])
      assert.equal(readFileSync(join(a.root, name), 'utf8'), 'x\n');
    assert.equal(git(a.root, 'status', '--porcelain'), status);
    assert.doesNotMatch(git(m.dir, 'worktree', 'list'), /clean/);
    assert.deepEqual(m.bytes(), files);
    assert.equal(git(m.path, 'rev-parse', 'HEAD'), m.before);
    assert.deepEqual(checkout(m.dir), user);
    // The next one starts from the pass, not from what failed.
    const tip = m.attempt().bump();
    assert.notEqual(tip, m.before);
  });

  it('takes a green major over as its one commit', () => {
    const m = major();
    const files = m.bytes();
    const a = m.attempt();
    const tip = a.bump();
    a.write('local.env', 'KEY=2\n');
    const done = a.end('green');
    assert.equal(done.status, 0, done.out);
    assert.match(done.out, new RegExp(`^took ${tip}$`, 'm'));
    assert.equal(git(m.path, 'rev-parse', 'refs/heads/maintain/1'), tip);
    assert.equal(existsSync(a.root), false);
    assert.deepEqual(m.bytes(), {
      ...files,
      'package.json': Buffer.from(NEW).toString('base64')
    });
  });

  it('works in a sparse checkout and under a shell that stops at errors', () => {
    const m = major();
    git(m.path, 'update-index', '--no-skip-worktree', 'gone.txt');
    git(m.path, 'sparse-checkout', 'set', 'docs');
    assert.equal(existsSync(join(m.path, 'dir')), false);
    const a = m.attempt('set -eu');
    assert.equal(existsSync(join(a.root, 'dir')), false);
    const tip = a.bump();
    const done = a.end('green');
    assert.equal(done.status, 0, done.out);
    assert.equal(git(m.path, 'rev-parse', 'HEAD'), tip);
  });

  it('leaves an attempt that holds more than the commit taken over', () => {
    const m = major();
    const cases: [string, (a: Attempt) => void, string][] = [
      ['a leftover file', (a) => a.write('left.js', 'x\n'), 'left.js'],
      [
        'a nested repository',
        (a) => {
          const path = join(a.root, 'vendored');
          git(a.root, 'init', '-q', path);
          writeFileSync(join(path, 'theirs.txt'), 'x\n');
        },
        'vendored/theirs.txt'
      ],
      [
        'a new file only this clone ignores',
        (a) => {
          mkdirSync(join(m.dir, '.git/info'), { recursive: true });
          writeFileSync(join(m.dir, '.git/info/exclude'), 'mine.js\n');
          a.write('mine.js', 'x\n');
        },
        'mine.js'
      ],
      [
        'a new file only this account ignores',
        (a) => {
          const own = join(m.box, '.gitignore');
          writeFileSync(own, 'account.js\n');
          git(m.dir, 'config', 'core.excludesFile', own);
          a.write('account.js', 'x\n');
        },
        'account.js'
      ],
      [
        'a name that a rule covers only without regard to case',
        (a) => {
          git(m.dir, 'config', 'core.ignoreCase', 'true');
          a.write('Local.env', 'x\n');
        },
        'Local.env'
      ],
      [
        'an edit that is hidden',
        (a) => {
          git(a.root, 'update-index', '--skip-worktree', 'run.sh');
          a.write('run.sh', 'mine\n');
        },
        'run.sh'
      ],
      [
        'a staged file the commit lacks',
        (a) => {
          a.write('new.log', 'x\n');
          git(a.root, 'add', '-f', 'new.log');
        },
        'new.log'
      ]
    ];
    for (const [index, [name, change, file]] of cases.entries()) {
      const a = m.attempt();
      const body = `{"vitest":"^3.${index}.0"}\n`;
      const tip = commit(a.root, 'package.json', body);
      a.gate();
      change(a);
      const done = a.end('green', { before: git(m.path, 'rev-parse', 'HEAD') });
      assert.equal(done.status, 0, `${name}: ${done.out}`);
      assert.match(done.out, new RegExp(`took ${tip}, attempt left at`), name);
      assert.ok(existsSync(join(a.root, file)), name);
      assert.equal(existsSync(join(m.path, 'left.js')), false);
    }
  });

  /** What Git's settings keep out of a commit, though a user sees it. */
  const UNSEEN: [string, (dir: string, root: string) => void, string][] = [
    [
      'a second file whose name differs only in case',
      (dir, root) => {
        git(dir, 'config', 'core.ignoreCase', 'true');
        writeFileSync(join(root, 'Package.json'), 'mine\n');
      },
      'Package.json'
    ],
    [
      'bytes that a clean filter rewrites',
      (dir, root) => {
        git(dir, 'config', 'filter.mirror.clean', 'sed s/mirror/public/g');
        writeFileSync(join(root, 'pnpm-lock.yaml'), 'from: mirror\n');
      },
      'pnpm-lock.yaml'
    ],
    [
      'an executable bit',
      (dir, root) => {
        git(dir, 'config', 'core.fileMode', 'false');
        chmodSync(join(root, 'run.sh'), 0o755);
      },
      'run.sh'
    ]
  ];
  const ATTRIBUTES = 'pnpm-lock.yaml filter=mirror\n';
  for (const [name, change, file] of UNSEEN) {
    it(`takes the commit over and leaves an attempt with ${name}`, () => {
      const m = major();
      m.mine('pnpm-lock.yaml', 'from: public\n');
      const before = commit(m.path, '.gitattributes', ATTRIBUTES);
      const a = m.attempt();
      change(m.dir, a.root);
      const seen = readFileSync(join(a.root, file), 'utf8');
      const tip = a.bump();
      const done = a.end('green', { before });
      assert.equal(done.status, 0, done.out);
      assert.match(done.out, new RegExp(`took ${tip}, attempt left at`));
      assert.equal(readFileSync(join(a.root, file), 'utf8'), seen);
    });

    it(`keeps a pass without a commit but with ${name}`, () => {
      const c = clone();
      writeFileSync(join(c.dir, '.gitattributes'), ATTRIBUTES);
      writeFileSync(join(c.dir, 'pnpm-lock.yaml'), 'from: public\n');
      writeFileSync(join(c.dir, 'package.json'), '{}\n');
      commit(c.dir, 'run.sh');
      git(c.dir, 'push', '-q', '-f', 'origin', 'main:dev');
      c.choose();
      const { branch, path } = c.start();
      assert.ok(existsSync(join(path, 'run.sh')));
      change(c.dir, path);
      const done = c.end(branch, path);
      assert.notEqual(done.status, 0, done.out);
      assert.match(done.out, /kept: maintain\/1 at /);
      assert.ok(existsSync(join(path, file)));
    });
  }

  it('holds a green major whose one commit is not what the gate passed on', () => {
    const m = major();
    const files = m.bytes();
    const cases: [string, (a: Attempt) => void][] = [
      ['no commit', (a) => a.gate()],
      ['two commits', (a) => [commit(a.root, 'more.js', 'x\n'), a.bump()]],
      [
        'another commit after the gate',
        (a) => [a.bump(), commit(a.root, 'more.js', 'x\n')]
      ],
      [
        'a commit rewritten after the gate',
        (a) => {
          a.bump();
          a.write('package.json', '{"vitest":"^9.0.0"}\n');
          git(a.root, 'commit', '-qa', '--amend', '--no-edit');
        }
      ],
      // The pass's own ignored file stands where the commit wants to write.
      [
        'an ignored file in the way',
        (a) => {
          a.write('old.log', 'new\n');
          git(a.root, 'add', '-f', 'old.log');
          a.bump();
        }
      ]
    ];
    for (const [name, change] of cases) {
      const a = m.attempt();
      change(a);
      const done = a.end('green');
      assert.equal(done.status, 0, `${name}: ${done.out}`);
      assert.match(done.out, /^held: commit \w+ .*attempt kept at/m, name);
      assert.ok(existsSync(a.root), name);
      assert.equal(git(m.path, 'rev-parse', 'HEAD'), m.before, name);
      assert.deepEqual(m.bytes(), files, name);
    }
    assert.notEqual(m.attempt().end('green', { gated: '' }).status, 0);
  });

  for (const [name, body] of [
    ['edits the pass', 'echo "{}" > package.json'],
    [
      'edits the pass and hides it',
      'git update-index --skip-worktree package.json; echo "{}" > package.json'
    ],
    [
      'adds a commit',
      'echo "{}" > package.json && git commit -qam "chore: more"'
    ],
    ['leaves the branch', 'git switch -q --detach']
  ] as const)
    it(`stops after a takeover when a hook ${name}`, () => {
      const m = major();
      const a = m.attempt();
      a.bump();
      m.hook('post-merge', body);
      const done = a.end('green');
      assert.notEqual(done.status, 0, done.out);
      assert.match(done.out, /stopped: .*attempt is at/);
      assert.doesNotMatch(done.out, /took/);
      assert.ok(existsSync(a.root));
    });

  it('stops where a hidden file of the pass differs from its last commit', () => {
    const m = major();
    const a = m.attempt();
    a.write('package.json', NEW);
    for (const flag of ['skip-worktree', 'assume-unchanged']) {
      git(m.path, 'update-index', `--${flag}`, 'package.json');
      m.mine('package.json', '{"vitest":"7"}\n');
      const files = m.bytes();
      for (const done of [a.end('red'), m.begin()]) {
        assert.notEqual(done.status, 0, `${flag}: ${done.out}`);
        assert.match(done.out, /stopped: /, flag);
      }
      assert.ok(existsSync(join(a.root, 'package.json')), flag);
      assert.deepEqual(m.bytes(), files, flag);
      m.mine('package.json', '{"vitest":"^2.0.5"}\n');
      git(m.path, 'update-index', `--no-${flag}`, 'package.json');
    }
    m.hook('post-checkout', 'echo "{}" > package.json');
    const begun = m.begin();
    assert.notEqual(begun.status, 0, begun.out);
    assert.match(begun.out, /starts with changes/);
  });

  it('stops when the pass itself changed during an attempt, and removes only attempts', () => {
    const m = major();
    writeFileSync(join(m.dir, 'README.md'), 'half an idea\n');
    const user = checkout(m.dir);
    const a = m.attempt();
    a.write('package.json', '{"vitest":"^3.2.0"}\n');
    for (const vars of [
      { path: '' },
      { branch: '' },
      { before: '' },
      { result: '' },
      { path: m.dir },
      { try: '' },
      { try: m.dir },
      { try: m.path }
    ] as Record<string, string>[])
      assert.notEqual(a.end('red', vars).status, 0, JSON.stringify(vars));
    const stops = () => {
      const done = a.end('red');
      assert.notEqual(done.status, 0, done.out);
      assert.match(done.out, /stopped: .* is not at \w+ without changes/);
      assert.ok(existsSync(join(a.root, 'package.json')));
    };
    m.mine('stray.js', 'x\n');
    stops();
    rmSync(join(m.path, 'stray.js'));
    git(m.path, 'switch', '-q', '--detach');
    stops();
    git(m.path, 'switch', '-q', 'maintain/1');
    commit(m.path, 'other.js', 'x\n');
    stops();
    assert.deepEqual(checkout(m.dir), user);
  });

  it(
    'goes on when Git cannot remove an attempt it took over',
    { skip: process.getuid?.() === 0 && 'root writes everywhere' },
    () => {
      const m = major();
      const a = m.attempt();
      const tip = a.bump();
      chmodSync(join(a.root, 'dir'), 0o555);
      const done = a.end('green');
      chmodSync(join(a.root, 'dir'), 0o755);
      assert.equal(done.status, 0, done.out);
      assert.match(done.out, new RegExp(`took ${tip}, attempt left at`));
      assert.equal(git(m.path, 'rev-parse', 'HEAD'), tip);
    }
  );

  it('is not due again once it ran, before and after its branch lands', () => {
    const c = clone();
    c.land('dev', 'docs/b.md');
    const other = scheduled('write-docs');
    delete other.pr;
    commit(c.dir, '.tituskirch-skills.json', JSON.stringify(other));
    c.choose();
    assert.equal(run(c.dir, ['check']).verdict, 'due: write-docs');
    const { path, branch } = c.start();
    commit(path, '.tituskirch-skills.json', JSON.stringify(other));
    commit(path, 'docs/upkeep.md');
    const recorded = run(path, [
      'record',
      'write-docs',
      'changed',
      '--base',
      'dev',
      '--commit',
      'HEAD'
    ]);
    assert.equal(recorded.status, 0, recorded.out);
    assert.equal(run(c.dir, ['check']).status, NOTHING);
    git(c.dir, 'push', '-q', 'origin', `${branch}:dev`);
    git(c.dir, 'fetch', '-q', 'origin');
    assert.equal(run(c.dir, ['check']).status, NOTHING);
    c.land('dev', 'docs/z.md');
    git(c.dir, 'fetch', '-q', 'origin');
    assert.equal(run(c.dir, ['check']).status, DUE);
  });
});
