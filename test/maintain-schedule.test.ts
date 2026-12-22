// What maintain-repo's schedule.sh promises, checked against real git repositories. The
// script is the model-free half of a scheduled upkeep: a loop or a scheduler runs `check`
// and starts an agent only on its "due" exit, so the verdict has to come from the run log,
// the clock and git history alone — and has to say "unknown" rather than guess either way.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from './farm.ts';
import { ROOT } from './helpers.ts';

const SKILL = join(ROOT, 'skills', 'repo', 'maintain-repo');
const SCRIPT = join(SKILL, 'templates', 'schedule.sh');
const REFERENCE = join(SKILL, 'REFERENCE.md');

it('scopes batch exhaustion to the bot requests in the maintenance pass', () => {
  const skill = readFileSync(join(SKILL, 'SKILL.md'), 'utf8');
  const workflow =
    /### 3\. Run the steps, one at a time([\s\S]*?)### 4\. Stop/.exec(
      skill
    )?.[1];
  assert.ok(workflow);
  assert.match(
    workflow,
    /Exhaustion stops only the admissions or submissions it governs/
  );
  assert.match(
    workflow,
    /Continue authorized assessments at the merge ceiling and run other authorized steps, including `update-deps`/
  );
});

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
      TITUSKIRCH_SKILLS_PROFILE: '',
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

const scheduled = (schedule: Record<string, number>): Config => ({
  pr: { base: 'dev' },
  maintainRepo: {
    schedule: Object.fromEntries(
      Object.entries(schedule).map(([step, days]) => [step, { days }])
    )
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
    assert.ok(steps(dir).includes('tituskirch-skills-setup every 30 d'));
    assert.equal(run(dir, ['check']).status, DUE);
    commit(dir, '.tituskirch-skills.json', '{}');
    assert.equal(run(dir, ['check']).status, UNKNOWN);
  });

  it('weekly for alerts and dependencies, every 30 days for what the repo has', () => {
    const dir = repo(on);
    assert.deepEqual(steps(dir), [
      'triage-security every 7 d',
      'merge-deps every 7 d',
      'update-deps every 7 d',
      'tituskirch-skills-setup every 30 d',
      'compact-readme every 30 d'
    ]);
    commit(dir, 'docs/index.md');
    commit(dir, 'CLAUDE.md');
    commit(dir, 'CONTRIBUTING.md');
    assert.deepEqual(steps(dir), [
      'triage-security every 7 d',
      'merge-deps every 7 d',
      'update-deps every 7 d',
      'tituskirch-skills-setup every 30 d',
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
      'triage-security every 7 d',
      'merge-deps every 7 d',
      'update-deps every 7 d',
      'tituskirch-skills-setup every 30 d',
      'sync-manifest-links every 30 d',
      'compact-readme every 30 d'
    ]);
  });

  it('wakes on committed config or workspace manifests, and ignores inert fixtures', () => {
    const config = scheduled({ 'sync-manifest-links': 30 });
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
      'tituskirch-skills-setup',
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
  /** The committed config, the one in the working tree, and what both verbs make of them. */
  function drafted(committed: Config | null, draft: Config, ago?: number) {
    const dir = repo(committed);
    if (ago !== undefined) logged(dir, 'compact-readme', 'changed', ago);
    config(dir, draft);
    const check = run(dir, ['check']);
    const status = run(dir, ['status']);
    assert.equal(status.status, check.status, status.out);
    assert.equal(status.verdict, check.verdict);
    return { check, status };
  }

  it('a draft without a committed config is shown as one and never due', () => {
    const { check, status } = drafted(null, scheduled({ 'compact-readme': 7 }));
    assert.equal(check.status, NOTHING, check.out);
    assert.equal(stateOf(status.out, 'compact-readme'), 'not due');
    assert.match(status.out, /not committed/);
  });

  it('a step the draft adds is not due, one it drops is not either', () => {
    const { check } = drafted(
      scheduled({ 'compact-readme': 7, 'write-docs': 7 }),
      scheduled({ 'compact-readme': 7, 'update-deps': 7 })
    );
    assert.equal(check.verdict, 'due: compact-readme');
  });

  it('a draft makes an interval longer, never shorter', () => {
    const at = (committed: number, draft: number) =>
      drafted(
        scheduled({ 'compact-readme': committed }),
        scheduled({ 'compact-readme': draft }),
        5 * DAY
      ).check.status;
    assert.equal(at(7, 2), NOTHING);
    assert.equal(at(2, 7), NOTHING);
    assert.equal(at(2, 3), DUE);
  });

  it('a draft moves the schedule to no other base', () => {
    const moved = { ...scheduled({ 'compact-readme': 7 }), pr: { base: 'x' } };
    const dir = repo(scheduled({ 'compact-readme': 7 }));
    git(dir, 'branch', 'x');
    config(dir, moved);
    assert.equal(run(dir, ['check']).status, NOTHING);
    // A base the caller names is the caller's.
    assert.equal(run(dir, ['check', '--base', 'x']).status, DUE);
  });

  it('a profile only the draft defines schedules nothing', () => {
    const on = scheduled({ 'compact-readme': 7 });
    const off = { pr: { base: 'dev' } };
    const night = { ...off, profiles: { night: on } };
    const as = (committed: Config, draft: Config) => {
      const dir = repo(committed);
      config(dir, draft);
      writeFileSync(
        join(dir, '.tituskirch-skills.local.json'),
        JSON.stringify({ defaultProfile: 'night' })
      );
      return run(dir, ['check']).status;
    };
    assert.equal(as(night, night), DUE);
    assert.equal(as(on, { ...on, ...night }), NOTHING);
  });

  it('a draft that corrects an unreadable committed schedule stays unknown until the commit', () => {
    const good = scheduled({ 'update-deps': 7 });
    for (const maintainRepo of [
      { schedule: { 'update-deps': { days: 7, typo: 1 } } },
      { schedule: { 'update-deps': { days: 7 }, 'update-dep': { days: 7 } } },
      { schedule: { 'update-deps': { days: 7 } }, schedules: {} }
    ]) {
      const { check } = drafted({ ...good, maintainRepo }, good);
      assert.equal(check.status, UNKNOWN, check.out);
      assert.match(check.out, /committed schedule cannot be read/);
    }
  });

  it('a committed config that cannot be read is unknown', () => {
    const dir = repo(null);
    writeFileSync(join(dir, '.tituskirch-skills.json'), '[]');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'broken');
    config(dir, scheduled({ 'compact-readme': 7 }));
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
  });
});

describe('a new clone has no history', () => {
  it('every scheduled step is due on first use, and only scheduled steps take part', () => {
    const dir = repo(scheduled({ 'update-deps': 7, 'write-docs': 30 }));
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
    const dir = repo(scheduled({ 'update-deps': 7 }));
    const done = run(dir, ['check']);
    assert.equal(done.status, DUE);
    assert.deepEqual(done.lines, ['due: update-deps']);
  });
});

describe('a native Windows jq', () => {
  // It ends its lines in CRLF unless it is told -b, and a CR made every interval unreadable.
  it('reads the schedule as any other jq does', () => {
    const dir = repo(scheduled({ 'update-deps': 7 }));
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
    const dir = repo(scheduled({ 'update-deps': 7 }));
    const rec = run(dir, ['record', 'update-deps', 'changed']);
    assert.equal(rec.status, 0, rec.out + rec.err);
    const done = run(dir, ['check']);
    assert.equal(done.status, NOTHING, done.out + done.err);
    assert.match(done.verdict, /nothing due on dev/);
  });

  it('checked-and-unchanged advances it as well', () => {
    const dir = repo(scheduled({ 'write-docs': 30 }));
    assert.equal(run(dir, ['record', 'write-docs', 'unchanged']).status, 0);
    assert.equal(run(dir, ['check']).status, NOTHING);
  });

  it('the interval elapsed since the last completed run → due', () => {
    const dir = repo(scheduled({ 'update-deps': 7 }));
    logged(dir, 'update-deps', 'unchanged', 8 * DAY);
    const done = run(dir, ['status']);
    assert.equal(done.status, DUE, done.out + done.err);
    assert.match(done.out, /interval of 7 d elapsed/);
  });

  it('inside the interval → not due', () => {
    const dir = repo(scheduled({ 'update-deps': 7 }));
    logged(dir, 'update-deps', 'changed', 6 * DAY);
    assert.equal(run(dir, ['check']).status, NOTHING);
  });

  for (const outcome of ['failed', 'declined'])
    it(`a ${outcome} attempt does not advance it — the step stays due`, () => {
      const dir = repo(scheduled({ 'update-deps': 7 }));
      logged(dir, 'update-deps', 'changed', 8 * DAY);
      assert.equal(run(dir, ['record', 'update-deps', outcome]).status, 0);
      const done = run(dir, ['status']);
      assert.equal(done.status, DUE, done.out);
      assert.equal(stateOf(done.out, 'update-deps'), 'due');
      assert.match(done.out, new RegExp(`last attempt: ${outcome}`));
    });

  it('a first-use step whose attempts all failed is still due', () => {
    const dir = repo(scheduled({ 'write-docs': 30 }));
    assert.equal(run(dir, ['record', 'write-docs', 'failed']).status, 0);
    assert.equal(run(dir, ['check']).status, DUE);
  });
});

describe('held work is shown, and does not wake a worker again', () => {
  it('a held step is not due again until its interval elapses from the hold', () => {
    const dir = repo(scheduled({ 'merge-deps': 1 }));
    logged(dir, 'merge-deps', 'unchanged', 3 * DAY);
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
    const dir = repo(scheduled({ 'merge-deps': 1 }));
    assert.equal(run(dir, ['record', 'merge-deps', 'held']).status, 0);
    const done = run(dir, ['status']);
    assert.equal(done.status, NOTHING, done.out);
    assert.match(done.out, /last completed: never/);
  });

  it('a hold taken while origin/<base> was ahead stays quiet; a later relevant change wakes it', () => {
    const dir = repo(scheduled({ 'compact-readme': 30 }));
    const head = git(dir, 'rev-parse', 'HEAD');
    const moved = commit(dir, 'README.md');
    git(dir, 'update-ref', 'refs/remotes/origin/dev', moved);
    git(dir, 'reset', '-q', '--hard', head);
    assert.equal(run(dir, ['record', 'compact-readme', 'held']).status, 0);
    const quiet = run(dir, ['check']);
    assert.equal(quiet.status, NOTHING, quiet.out + quiet.err);
    // A new relevant commit on either history wakes it again.
    commit(dir, 'README.md');
    assert.equal(run(dir, ['check']).status, DUE);
  });

  it('a hold taken while the local base and origin/<base> diverged stays quiet on both', () => {
    const dir = repo(scheduled({ 'compact-readme': 30 }));
    const head = git(dir, 'rev-parse', 'HEAD');
    const remote = commit(dir, 'README.md');
    git(dir, 'update-ref', 'refs/remotes/origin/dev', remote);
    git(dir, 'reset', '-q', '--hard', head);
    commit(dir, 'README.md');
    assert.equal(run(dir, ['record', 'compact-readme', 'held']).status, 0);
    assert.equal(run(dir, ['check']).status, NOTHING);
    git(dir, 'checkout', '-q', '--detach', remote);
    const later = commit(dir, 'README.md');
    git(dir, 'checkout', '-q', 'dev');
    git(dir, 'update-ref', 'refs/remotes/origin/dev', later);
    assert.equal(run(dir, ['check']).status, DUE);
  });

  it('a completed run that held part of its work shows it, and advances the baseline', () => {
    const dir = repo(scheduled({ 'update-deps': 7 }));
    run(dir, ['record', 'update-deps', 'changed', '--note', '2 majors held']);
    const done = run(dir, ['status']);
    assert.equal(done.status, NOTHING, done.out);
    assert.match(done.out, /held: 2 majors held/);
  });
});

describe('a relevant committed change on the base makes a step due', () => {
  it('a change to a step path after its run → due; another path → not', () => {
    const dir = repo(
      scheduled({ 'compact-readme': 30, 'write-docs': 30, 'update-deps': 7 })
    );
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
    const dir = repo(scheduled({ 'triage-security': 3 }));
    const first = run(dir, ['check']);
    assert.equal(first.status, DUE);
    assert.equal(first.verdict, 'due: triage-security');
    logged(dir, 'triage-security', 'unchanged', 2 * DAY);
    commit(dir, 'SECURITY.md');
    commit(dir, 'package.json', '{}');
    assert.equal(run(dir, ['check']).status, NOTHING);
    const held = repo(scheduled({ 'triage-security': 3 }));
    logged(held, 'triage-security', 'held', 3 * DAY);
    assert.equal(run(held, ['check']).verdict, 'due: triage-security');
  });

  it('a change that arrived on origin/<base> counts, without a fetch', () => {
    const dir = repo(scheduled({ 'compact-readme': 30 }));
    run(dir, ['record', 'compact-readme', 'unchanged']);
    const head = git(dir, 'rev-parse', 'HEAD');
    const moved = commit(dir, 'README.md');
    git(dir, 'update-ref', 'refs/remotes/origin/dev', moved);
    git(dir, 'reset', '-q', '--hard', head);
    assert.equal(run(dir, ['check']).status, DUE);
  });

  it('a scheduler started in a subdirectory sees the same work as one at the root', () => {
    const dir = repo(scheduled({ 'compact-readme': 30, 'write-docs': 30 }));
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
    const dir = repo(scheduled({ 'compact-readme': 30 }));
    logged(dir, 'compact-readme', 'unchanged', DAY, 'f'.repeat(40));
    const done = run(dir, ['status']);
    assert.equal(done.status, DUE, done.out);
    assert.match(done.out, /no longer in this clone/);
  });
});

describe('the log is scoped to the maintenance base', () => {
  it('a run on another base says nothing about this one', () => {
    const dir = repo(scheduled({ 'update-deps': 7 }));
    logged(dir, 'update-deps', 'changed', DAY, undefined, 'main');
    assert.equal(run(dir, ['check']).status, DUE);
  });

  it('--base overrides pr.base', () => {
    const dir = repo(scheduled({ 'update-deps': 7 }));
    git(dir, 'branch', 'main');
    run(dir, ['record', 'update-deps', 'changed', '--base', 'main']);
    assert.equal(run(dir, ['check', '--base', 'main']).status, NOTHING);
    assert.equal(run(dir, ['check']).status, DUE);
  });

  it('no base at all → unknown, never a guess', () => {
    const dir = repo({
      maintainRepo: { schedule: { 'update-deps': { days: 7 } } }
    });
    const done = run(dir, ['check']);
    assert.equal(done.status, UNKNOWN, done.out);
    assert.match(done.verdict, /^unknown: no maintenance base/);
  });

  it('a base this clone does not have → unknown', () => {
    const dir = repo({
      ...scheduled({ 'update-deps': 7 }),
      pr: { base: 'nope' }
    });
    assert.equal(run(dir, ['check']).status, UNKNOWN);
  });
});

describe('the log belongs to one clone and stays out of the tree', () => {
  it('lives in the git common dir, shared by every worktree of the clone', () => {
    const dir = repo(scheduled({ 'update-deps': 7 }));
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
    const dir = repo(scheduled({ 'update-deps': 7, 'write-docs': 30 }));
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
    const dir = repo(scheduled({ 'update-deps': 7 }));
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
      const dir = repo(scheduled({ 'compact-readme': 30 }));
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
    'tituskirch-skills-config',
    'configure-tituskirch-skills'
  ]) {
    const step = 'tituskirch-skills-setup';
    it(`keeps the baseline from ${previous} and records under ${step}`, () => {
      const dir = repo(scheduled({ [step]: 30 }));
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
      const dir = repo(scheduled({ 'update-deps': 7 }));
      const rec = run(dir, ['record', previous, 'changed']);
      assert.equal(rec.status, BAD_CALL, rec.out + rec.err);
      const old = repo(scheduled({ [previous]: 7 }));
      const done = run(old, ['check']);
      assert.equal(done.status, UNKNOWN, done.out + done.err);
      assert.match(done.err, /unknown skill.*\btituskirch-skills-setup\b/);
    });
  }
});

describe('calls it cannot serve', () => {
  it('a bad verb, step or outcome exits 2', () => {
    const dir = repo(scheduled({ 'update-deps': 7 }));
    assert.equal(run(dir, ['frobnicate']).status, BAD_CALL);
    assert.equal(run(dir, []).status, BAD_CALL);
    assert.equal(run(dir, ['record', 'nope', 'changed']).status, BAD_CALL);
    assert.equal(run(dir, ['record', 'update-deps', 'great']).status, BAD_CALL);
  });

  it('a schedule naming an unknown step, or no whole days, is unknown', () => {
    assert.equal(
      run(
        repo({
          pr: { base: 'dev' },
          maintainRepo: { schedule: { nope: { days: 1 } } }
        }),
        ['check']
      ).status,
      UNKNOWN
    );
    assert.equal(
      run(repo(scheduled({ 'update-deps': 0 })), ['check']).status,
      UNKNOWN
    );
  });

  const invalid: [string, unknown][] = [
    ['maintainRepo: true', true],
    ['maintainRepo as a string', 'weekly'],
    ['maintainRepo as an array', []],
    ['schedule as an array', { schedule: [] }],
    ['a step entry that is not an object', { schedule: { 'update-deps': 7 } }],
    ['a step entry without days', { schedule: { 'update-deps': {} } }],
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
      { schedule: { 'update-deps ': { days: 7 } } }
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
        maintainRepo: { schedule: { 'update-deps ': { days: 7 } } }
      }),
      ['check']
    );
    assert.match(done.verdict, /"update-deps "/);
  });

  for (const [what, maintainRepo] of [
    ['an empty maintainRepo', {}],
    ['an empty schedule', { schedule: {} }],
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
    assert.ok(table, 'REFERENCE.md has no step table under Schedule');
    const manifestPatterns = table.match(/```text\n([\s\S]*?)\n```/)?.[1];
    assert.ok(manifestPatterns, 'REFERENCE.md has no manifest path patterns');
    const fromReference = table
      .split('\n')
      .map((line) => /^\| `([a-z-]+)` +\| (.*?) +\|/.exec(line))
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
      const dir = repo(scheduled({ 'update-deps': 7, 'write-docs': 30 }));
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

describe('the preflight’s switch to the base', () => {
  const command = /`(git switch [^`]*"\$base")`/.exec(
    readFileSync(REFERENCE, 'utf8')
  )?.[1];
  /** `feat` ignores the `settings.json` that `dev` tracks; the session stands on `feat`. */
  function onFeature() {
    const dir = mkdtempSync(join(tmpdir(), 'maintain-switch-'));
    dirs.push(dir);
    git(dir, 'init', '-q', '-b', 'dev');
    git(dir, 'config', 'user.name', 't');
    git(dir, 'config', 'user.email', 't@example.invalid');
    git(dir, 'config', 'commit.gpgsign', 'false');
    const file = join(dir, 'settings.json');
    writeFileSync(file, 'defaults\n');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'init');
    git(dir, 'switch', '-qc', 'feat');
    git(dir, 'rm', '-q', 'settings.json');
    writeFileSync(join(dir, '.gitignore'), 'settings.json\n');
    git(dir, 'add', '-A');
    git(dir, 'commit', '-qm', 'settings are local');
    const run = () =>
      spawnSync('sh', ['-c', `base=dev\n${command}`], {
        cwd: dir,
        encoding: 'utf8'
      });
    const branch = () =>
      spawnSync('git', ['branch', '--show-current'], {
        cwd: dir,
        encoding: 'utf8'
      }).stdout.trim();
    return { file, run, branch };
  }

  it('is printed, and switches a clean tree', () => {
    assert.ok(command);
    const { run, branch } = onFeature();
    assert.equal(run().status, 0);
    assert.equal(branch(), 'dev');
  });

  it('refuses, naming the file, where the base would overwrite an ignored one', () => {
    const { file, run, branch } = onFeature();
    writeFileSync(file, 'mine\n');
    const done = run();
    assert.equal(done.status, 1);
    assert.match(done.stderr, /settings\.json/);
    assert.equal(readFileSync(file, 'utf8'), 'mine\n');
    assert.equal(branch(), 'feat');
  });
});
