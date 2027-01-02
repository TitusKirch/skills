// The commands `refine-issue` runs before and during its writes, run as the skill ships them.
//
// The grant check read the calling worktree's `HEAD`, while a `local` append lands in the
// main worktree's store: a linked worktree cut while the grant stood still granted it after
// the revocation was committed and pushed on the tracker's branch. It also compared every
// tracker's destination keys at once, so a changed forge host refused a `local` grant whose
// store had not moved. And the `local` append hashed the file through git's filters at the
// read and its raw bytes at the read-back: in a CRLF checkout a clean append reported that
// the body had moved. And on `local` it read the fetched tip only through the branch's
// upstream, so a base branch with none granted on ancestry while `origin/<pr.base>` had revoked.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  appendFileSync,
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';

import { after, describe, it } from './farm.ts';
import {
  belowFirstLine,
  checkoutRuntime,
  forgeIdentity,
  ROOT
} from './helpers.ts';

const skill = join(ROOT, 'skills/work/refine-issue');
const dirs: string[] = [];

it('continues productive evidence, cross and independent draft checks but stops cycles and missing confirmation', () => {
  const decide = (phase: string, rounds: string[][], confirmed = true) => {
    const result = spawnSync(
      'jq',
      ['-er', '-f', join(skill, 'templates/progress.jq')],
      { input: JSON.stringify({ phase, rounds, confirmed }), encoding: 'utf8' }
    );
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  };
  const narrowing = [
    ['scope', 'role', 'format', 'owner', 'policy'],
    ['scope', 'role', 'format', 'owner'],
    ['role', 'format', 'owner'],
    ['format', 'owner'],
    ['owner']
  ];
  assert.equal(decide('evidence', narrowing), 'continue');
  assert.equal(decide('cross', narrowing.slice(0, 4)), 'continue');
  assert.equal(
    decide('cross', [['role', 'scope'], ['role'], ['scope', 'role']]),
    'stop'
  );
  assert.equal(decide('evidence', [['scope'], ['scope']]), 'stop');
  const fixes = [
    ['missing', 'wrong', 'extra'],
    ['missing', 'wrong'],
    ['wrong']
  ];
  assert.equal(decide('check', fixes), 'continue');
  assert.equal(decide('check', [...fixes, ['extra']]), 'stop');
  assert.equal(decide('check', [...fixes, []], false), 'stop');
  assert.equal(decide('check', [...fixes, []]), 'done');
  assert.equal(decide('check', [['']]), 'stop');
  assert.equal(decide('cross', [['scope'], ['other']]), 'stop');
  assert.equal(decide('check', [['scope'], ['scope'], []]), 'stop');
  assert.equal(decide('unknown', [[]]), 'stop');
});

after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** One command of the skill's own copy of `work-loop.sh`, made in `cwd`. */
const run = (
  cwd: string,
  args: string[],
  input = '',
  env: Record<string, string> = {}
) =>
  spawnSync('sh', [join(skill, 'templates/work-loop.sh'), ...args], {
    cwd,
    input,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      TITUSKIRCH_SKILLS_PROFILE: undefined,
      TITUSKIRCH_SKILLS_UNATTENDED: '0',
      ...checkoutRuntime(skill),
      CI: '',
      PATH: `${join(dirname(cwd), 'forge-bin')}:${process.env.PATH}`,
      ...env
    }
  });

const git = (cwd: string, ...args: string[]) => {
  const result = spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1'
    }
  });
  assert.equal(result.status, 0, `git ${args.join(' ')}: ${result.stderr}`);
  return result.stdout.trim();
};

/**
 * A `PATH` on which `tool` does `instead` for every call whose arguments hold `call`. There
 * `real` is the tool itself, with the call's arguments.
 */
const broken = (
  dir: string,
  tool: string,
  call = '',
  instead = 'exit 1'
): { PATH: string } => {
  const bin = mkdtempSync(join(dir, 'bin-'));
  const path = spawnSync('sh', ['-c', `command -v ${tool}`], {
    encoding: 'utf8'
  }).stdout.trim();
  writeFileSync(
    join(bin, tool),
    `#!/bin/sh\nreal() { '${path}' "$@"; }\ncase "$*" in *'${call}'*) ${instead} ;; esac\nexec '${path}' "$@"\n`,
    { mode: 0o755 }
  );
  return { PATH: `${bin}:${process.env.PATH}` };
};

/** A repository with an `origin`, cloned once, whose committed config grants the append. */
function repo(config: Record<string, unknown>) {
  const base = mkdtempSync(join(tmpdir(), 'refine-grant-'));
  dirs.push(base);
  const origin = join(base, 'origin.git');
  const main = join(base, 'main');
  const forgeBin = join(base, 'forge-bin');
  mkdirSync(forgeBin);
  writeFileSync(
    join(forgeBin, 'gh'),
    `#!/bin/sh\n${forgeIdentity('github', [
      'github.com/octo/project',
      'github.com/octo/other',
      'github.com/octo/unpublished',
      'github.com/octopus/project',
      'github.example/octo/project',
      'github.example/octo/app',
      'elsewhere.example/octo/app'
    ])}\nexit 1\n`,
    { mode: 0o755 }
  );
  writeFileSync(
    join(forgeBin, 'glab'),
    `#!/bin/sh\n${forgeIdentity('gitlab', ['gitlab.com/octo/project'])}\nexit 1\n`,
    { mode: 0o755 }
  );
  writeFileSync(
    join(forgeBin, 'git'),
    `#!/bin/sh
if [ "$1" = ls-remote ]; then
  case $(PATH=\${PATH#*:} git remote get-url origin) in
    git@gitlab.com:octo/project.git | git@github.com:octo/project.git | git@github.com:octo/other.git | git@github.example:octo/app.git)
      set -- "$1" "$2" "$3" "${origin}" ;;
    "${origin}") ;;
    git@github.com:octo/unpublished.git) exit 0 ;;
    *) exit 1 ;;
  esac
fi
PATH=\${PATH#*:}
export PATH
exec git "$@"
`,
    { mode: 0o755 }
  );
  git(base, 'init', '-q', '--bare', '-b', 'main', origin);
  git(base, 'clone', '-q', origin, main);
  for (const [key, value] of [
    ['user.name', 't'],
    ['user.email', 't@example.invalid'],
    ['commit.gpgsign', 'false']
  ] as const)
    git(main, 'config', key, value);
  mkdirSync(join(main, '.agents/issues'), { recursive: true });
  writeFileSync(
    join(main, '.agents/issues/0001-a.md'),
    '---\nnumber: 1\n---\n\nA.\n'
  );
  const write = (cwd: string, value: Record<string, unknown>) =>
    writeFileSync(
      join(cwd, '.tituskirch-skills.json'),
      `${JSON.stringify(value, null, 2)}\n`
    );
  const commit = (cwd: string, message: string) => {
    git(cwd, 'add', '-A');
    git(cwd, 'commit', '-q', '-m', message);
  };
  write(main, config);
  commit(main, 'chore: config');
  git(main, 'push', '-q', '-u', 'origin', 'main');
  // A clone of an empty repository records no remote default; a usual clone does.
  git(main, 'remote', 'set-head', 'origin', 'main');
  let why = '';
  const granted = (cwd: string) => {
    const result = run(cwd, ['grant']);
    assert.equal(result.status, 0, result.stderr);
    // A successful grant may also report migration notices.
    if (result.stdout === 'false\n') assert.match(result.stderr, /no grant:/);
    why = result.stderr;
    return `granted=${result.stdout.trim()}`;
  };
  return { base, origin, main, write, commit, granted, why: () => why };
}

const local = {
  issue: { tracker: 'local' },
  pr: { base: 'main' },
  work: { refine: { append: true } }
};

describe('refinement queue dispatch preflight', () => {
  const queue = join(ROOT, 'skills/work/refine-issue-queue');
  const preflight = readFileSync(join(queue, 'SKILL.md'), 'utf8').match(
    /^```sh\n(launch_context\(\) \([\s\S]*?)^```$/m
  )?.[1];
  assert.ok(preflight);

  const dispatch = (
    cwd: string,
    scope: string,
    unattended = '0',
    launchAttendance = unattended,
    operation = '',
    profile?: string,
    replacement = ''
  ) =>
    spawnSync(
      'sh',
      [
        '-c',
        `${preflight}
context=$(launch_context) || exit
[ -z "$replacement" ] || git remote set-url origin "$replacement" || exit
export TITUSKIRCH_SKILLS_UNATTENDED=$2
mode=$(refine_preflight "$context" "$1" "$3") || exit
printf 'start %s\\n' "$mode"`,
        'refine-dispatch',
        scope,
        launchAttendance,
        operation
      ],
      {
        cwd,
        encoding: 'utf8',
        env: {
          ...process.env,
          skill: queue,
          replacement,
          XDG_CONFIG_HOME: join(dirname(cwd), 'config'),
          GIT_CONFIG_GLOBAL: '/dev/null',
          GIT_CONFIG_NOSYSTEM: '1',
          TITUSKIRCH_SKILLS_PROFILE: profile,
          TITUSKIRCH_SKILLS_UNATTENDED: unattended,
          ...checkoutRuntime(queue),
          CI: '',
          PATH: `${join(dirname(cwd), 'forge-bin')}:${process.env.PATH}`
        }
      }
    );

  it('binds private dispatch to live store authority even when repository grants disagree', () => {
    // The ordinary local preflight cannot distinguish two stores with identical mappings.
    const { base } = repo(local);
    const templates = join(base, 'templates');
    mkdirSync(templates);
    writeFileSync(
      join(templates, 'resolve-config.sh'),
      `case "$1" in
--attended) echo true ;;
'') echo '{}' ;;
--committed-only) echo "$policy" ;;
--check) echo "$effective" ;;
*) exit 1 ;;
esac`
    );
    writeFileSync(
      join(templates, 'work-loop.sh'),
      `[ "$1" = mappings ] || exit 1
echo '{"tracker":"local"}'`
    );
    const tool = join(base, 'store.py');
    writeFileSync(
      tool,
      `import json,os,sys
env=os.environ
req=json.load(sys.stdin)
if sys.argv[1]=='resolve':
    assert req=={}
    print(json.dumps(dict(mode='external',id=env['store'],state=env['TITUSKIRCH_PROJECT_STATE'],issues=env['issues'] or None)))
else:
    assert sys.argv[1]=='can-append' and req=={'governing':env['governing']}
    print(json.dumps(dict(binding=env['store'],allowed=env['grant']=='yes')))
`
    );
    const start = (scope: string, env: Record<string, string> = {}) =>
      spawnSync(
        'sh',
        [
          '-c',
          `${preflight}
context=$(launch_context) || exit
export store="$next" TITUSKIRCH_PROJECT_BINDING="$next"
refine_preflight "$context" "$1" ''`,
          'sh',
          scope
        ],
        {
          cwd: base,
          encoding: 'utf8',
          env: {
            PATH: process.env.PATH,
            skill: base,
            governing: 'a'.repeat(40),
            TITUSKIRCH_PROJECT_TOOL: tool,
            TITUSKIRCH_PROJECT_BINDING: 'first',
            TITUSKIRCH_PROJECT_STATE: base,
            store: 'first',
            next: 'first',
            issues: '/private',
            grant: 'yes',
            policy: '{}',
            ...env
          }
        }
      );
    assert.equal(
      start('required', {
        policy: '{"issue":false,"work":{"tracker":"local"}}'
      }).stdout,
      'publish\n'
    );
    const allowed = start('required');
    assert.notEqual(start('replace').status, 0);
    assert.equal(allowed.status, 0, allowed.stderr);
    assert.equal(allowed.stdout, 'publish\n');
    assert.equal(start('proposal').stdout, 'proposal\n');
    assert.equal(
      start('auto', { grant: 'no', policy: JSON.stringify(local) }).stdout,
      'proposal\n'
    );
    const changes: Record<string, string>[] = [
      { grant: 'no' },
      { next: 'second' },
      { effective: '{"work":{"refine":{"append":false}}}' },
      { TITUSKIRCH_PROJECT_TOOL: '' },
      { issues: '' },
      { policy: '{"work":{"refine":{"append":false}}}' }
    ];
    for (const change of changes) {
      const denied = start('required', change);
      assert.notEqual(denied.status, 0);
      assert.equal(denied.stdout, '');
      assert.doesNotMatch(denied.stderr, /private/);
    }
  });

  it('takes the verified origin without a configured tracker and keeps opt-outs', () => {
    const cases = [
      ['github', undefined],
      ['gitlab', { language: 'de', pr: { base: 'main' } }],
      ['github', { work: { refine: { replaceBody: true } } }]
    ] as const;
    for (const [provider, config] of cases) {
      const r = repo(config ?? {});
      if (!config) {
        git(r.main, 'rm', '.tituskirch-skills.json');
        r.commit(r.main, 'chore: use defaults');
        git(r.main, 'push', '-q', 'origin', 'main');
      }
      const url = `git@${provider}.com:octo/project.git`;
      git(r.main, 'remote', 'set-url', 'origin', url);
      const mapped = run(r.main, ['mappings', 'resolved']);
      assert.equal(mapped.status, 0, mapped.stderr);
      const { tracker, origin } = JSON.parse(mapped.stdout);
      assert.equal(tracker, provider);
      assert.equal(origin.repository, 'octo/project');
      // The default selects a tracker. Only a pushed grant publishes.
      const grants = config !== undefined && 'work' in config;
      assert.equal(
        dispatch(r.main, 'auto').stdout,
        grants ? 'start publish\n' : 'start proposal\n'
      );
      assert.equal(dispatch(r.main, 'required').status === 0, grants);
      const moved = 'git@github.com:octo/other.git';
      const drift = dispatch(
        r.main,
        'proposal',
        '0',
        '0',
        '',
        undefined,
        moved
      );
      assert.notEqual(drift.status, 0);
      assert.equal(drift.stdout, '');
    }
    for (const [settings, url, want, unread] of [
      [local, 'git@github.com:octo/project.git', 'local', false],
      [{ work: false }, 'git@github.com:octo/project.git', 'github', false],
      [{ issue: false }, 'git@github.com:octo/project.git', null, false],
      [{}, 'git@github.com:octo/unknown.git', null, true]
    ] as const) {
      const r = repo(settings);
      git(r.main, 'remote', 'set-url', 'origin', url);
      const mapped = run(r.main, ['mappings', 'resolved']);
      assert.equal(mapped.status, 0, mapped.stderr);
      const found = JSON.parse(mapped.stdout);
      assert.equal(found.tracker, want);
      assert.equal(found.origin?.id !== undefined, want === 'github');
      assert.equal(/no tracker is configured/.test(mapped.stderr), unread);
      if (want !== 'local')
        assert.notEqual(dispatch(r.main, 'proposal').status, 0);
    }
  });

  it('refuses a default destination after the pushed policy turns intake off', () => {
    const grants = { work: { refine: { replaceBody: true } } };
    const r = repo(grants);
    git(r.main, 'checkout', '-q', '-b', 'side');
    git(r.main, 'push', '-q', '-u', 'origin', 'side');
    r.write(r.main, { ...grants, issue: false });
    r.commit(r.main, 'chore: turn intake off');
    git(r.main, 'push', '-q');
    git(r.main, 'reset', '-q', '--hard', 'HEAD~1');
    git(
      r.main,
      'remote',
      'set-url',
      'origin',
      'git@github.com:octo/project.git'
    );
    const result = run(r.main, ['grant', 'replace']);
    assert.equal(result.stdout, 'false\n', result.stderr);
    assert.match(result.stderr, /names another destination/);
  });

  it('respects a linked caller refusing the main store append grant', () => {
    const settings = { ...local, pr: { base: 'main' } };
    const r = repo(settings);
    const linked = join(r.base, 'linked');
    git(r.main, 'worktree', 'add', '-q', '-b', 'side', linked);
    r.write(linked, { ...settings, work: { refine: { append: false } } });
    r.commit(linked, 'chore: decline publication from this worktree');
    assert.equal(r.granted(r.main), 'granted=true');
    const proof = run(linked, ['grant', '--proof']);
    assert.equal(proof.status, 0, proof.stderr);
    assert.equal(proof.stdout, 'false\n');
    assert.equal(dispatch(linked, 'auto').stdout, 'start proposal\n');
    const forced = dispatch(linked, 'required');
    assert.notEqual(forced.status, 0);
    assert.equal(forced.stdout, '');
    assert.match(forced.stderr, /publication requires work\.refine\.append/);
  });

  it('preserves explicit attendance and rejects changed or obsolete launch signals', () => {
    const r = repo(local);
    for (const attendance of ['0', '1']) {
      const done = dispatch(r.main, 'required', attendance);
      assert.equal(done.status, 0, done.stderr);
      assert.equal(done.stdout, 'start publish\n');
      const mismatch = dispatch(
        r.main,
        'proposal',
        attendance,
        attendance === '1' ? '0' : '1'
      );
      assert.notEqual(mismatch.status, 0);
      assert.equal(mismatch.stdout, '');
      assert.match(mismatch.stderr, /launch context mismatch/);
    }
    const legacy = dispatch(r.main, 'auto', '0', '0', '', 'unattended');
    assert.equal(legacy.status, 11);
    assert.equal(legacy.stdout, '');
    assert.match(legacy.stderr, /unset TITUSKIRCH_SKILLS_PROFILE/);
  });

  it('stops before dispatch for disabled work or unresolved launch, bound and mapping migrations', () => {
    for (const work of [
      false,
      { concurrency: 2 },
      { labels: { refining: 'old' } }
    ]) {
      const result = dispatch(repo({ ...local, work }).main, 'proposal');
      assert.notEqual(result.status, 0);
      assert.equal(result.stdout, '');
    }
    const legacy = repo({ ...local, attended: false });
    assert.equal(dispatch(legacy.main, 'proposal').stdout, 'start proposal\n');
    const blocked = dispatch(legacy.main, 'required');
    assert.equal(blocked.status, 14);
    assert.equal(blocked.stdout, '');
    assert.match(blocked.stderr, /HOLD write.*attended/);
    for (const retired of [
      { launcher: 'hc' },
      { agents: { 'refine-issue': { run: 'codex:private-model@high' } } }
    ]) {
      const result = dispatch(repo({ ...local, ...retired }).main, 'auto');
      assert.equal(result.status, 14);
      assert.equal(result.stdout, '');
      assert.doesNotMatch(result.stderr, /private-model/);
    }
  });

  it('uses the actual Linear operation and requires GitLab replacement permission', () => {
    const linear = repo({
      issue: { tracker: 'linear', linear: { workspace: 'octo', team: 'ENG' } },
      work: { labels: { repo: 'repo: project' }, refine: { append: true } }
    });
    const check = (operation: string) =>
      dispatch(linear.main, 'required', '1', '1', operation);
    assert.equal(check('append').stdout, 'start publish\n');
    assert.notEqual(
      dispatch(linear.main, 'replace', '0', '0', 'append').status,
      0
    );
    assert.match(check('replace').stderr, /requires work.refine.replaceBody/);
    assert.match(check('').stderr, /operation is unknown/);
    for (const replaceBody of [false, true]) {
      const r = repo({
        issue: { tracker: 'gitlab' },
        work: { refine: { append: true, replaceBody } }
      });
      git(
        r.main,
        'remote',
        'set-url',
        'origin',
        'git@gitlab.com:octo/project.git'
      );
      const result = dispatch(r.main, 'auto');
      assert.equal(result.status, 0, result.stderr);
      assert.equal(
        result.stdout,
        replaceBody ? 'start publish\n' : 'start proposal\n'
      );
    }
  });

  it('distinguishes attended replacement consent from a request to publish', () => {
    const r = repo({});
    git(
      r.main,
      'remote',
      'set-url',
      'origin',
      'git@github.com:octo/project.git'
    );
    const consent = dispatch(r.main, 'replace');
    assert.equal(consent.status, 0, consent.stderr);
    assert.match(consent.stdout, /^start replace [a-f0-9]{40}\n$/);
    assert.equal(dispatch(r.main, 'auto').stdout, 'start proposal\n');
    assert.equal(dispatch(r.main, 'proposal').stdout, 'start proposal\n');
    assert.notEqual(dispatch(r.main, 'required').status, 0);
    assert.notEqual(dispatch(r.main, 'replace', '1').status, 0);
    assert.equal(
      run(r.main, ['grant', 'replace', '--proof']).stdout,
      'false\n'
    );
  });

  function assignedReplacement(cwd: string, issue: string, ref: string) {
    const recipe = readFileSync(join(skill, 'REFERENCE.md'), 'utf8').match(
      /^```sh\n(queue_replace\(\) \([\s\S]*?)^```$/m
    )?.[1];
    assert.ok(recipe);
    const lock = (...args: string[]) => {
      const result = spawnSync(
        'sh',
        [join(skill, 'templates/worklock.sh'), ...args],
        {
          cwd,
          encoding: 'utf8',
          env: { ...process.env, ...checkoutRuntime(skill) }
        }
      );
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    const drain = lock('id');
    const worker = lock('id');
    const revision = git(cwd, 'hash-object', '.agents/issues/0001-a.md');
    const start = dispatch(cwd, 'replace', '0', '0', 'replace');
    assert.equal(start.status, 0, start.stderr);
    assert.match(start.stdout, /^start replace [a-f0-9]{40}\n$/);
    const binding = start.stdout.trim().split(' ')[2];
    const check = (action: string, changes: Record<string, string> = {}) =>
      spawnSync(
        'sh',
        ['-c', recipe + '\nqueue_replace "$1"', 'worker', action],
        {
          cwd,
          encoding: 'utf8',
          env: {
            ...process.env,
            ...checkoutRuntime(skill),
            skill,
            drain,
            worker,
            issue,
            revision,
            binding,
            operation: 'replace',
            TITUSKIRCH_SKILLS_UNATTENDED: '0',
            GIT_CONFIG_GLOBAL: '/dev/null',
            GIT_CONFIG_NOSYSTEM: '1',
            PATH: `${join(dirname(cwd), 'forge-bin')}:${process.env.PATH}`,
            ...changes
          }
        }
      );
    lock('acquire', 'refine', drain);
    assert.notEqual(check('check').status, 0);
    const assigned = check('assign');
    assert.equal(assigned.status, 0, assigned.stderr);
    lock('acquire', `refine:${ref}`, worker);
    const live = check('check');
    assert.equal(live.status, 0, live.stderr);
    return { check, lock, drain, worker };
  }

  for (const branch of ['main', 'worker']) {
    it(`withholds Linear replacement at dispatch and worker recheck after another clone refuses it on ${branch}`, () => {
      const config = {
        issue: {
          tracker: 'linear',
          linear: { workspace: 'octo', team: 'ENG' }
        },
        work: { labels: { repo: 'repo: project' } }
      };
      const r = repo(config);
      git(r.main, 'push', '-q', 'origin', 'HEAD:worker');
      const stale = join(r.base, 'stale');
      git(r.base, 'clone', '-q', r.origin, stale);
      git(stale, 'switch', '-q', 'worker');
      const { check } = assignedReplacement(stale, 'linear:ENG-1', 'ENG-1');
      r.write(r.main, {
        ...config,
        work: { ...config.work, refine: { replaceBody: false } }
      });
      r.commit(r.main, 'chore: refuse replacement');
      git(r.main, 'push', '-q', 'origin', `HEAD:${branch}`);

      const worker = check('check');
      const queue = dispatch(stale, 'replace', '0', '0', 'replace');
      assert.deepEqual([worker.status, queue.status], [1, 1]);
    });
  }

  it('expires the assigned replacement on cancellation or drain exit, including late workers', () => {
    const r = repo({});
    git(
      r.main,
      'remote',
      'set-url',
      'origin',
      'git@github.com:octo/project.git'
    );
    const { check, lock, drain, worker } = assignedReplacement(
      r.main,
      'github:octo/project#1',
      '1'
    );
    const changes: Record<string, string>[] = [
      { drain: worker },
      { worker: drain },
      { issue: 'github:octo/project#2' },
      { revision: git(r.main, 'rev-parse', 'HEAD') },
      { operation: 'append' },
      { TITUSKIRCH_SKILLS_UNATTENDED: '1' }
    ];
    for (const change of changes)
      assert.notEqual(check('check', change).status, 0);
    git(r.main, 'remote', 'set-url', 'origin', 'git@github.com:octo/other.git');
    assert.notEqual(check('check').status, 0);
    git(
      r.main,
      'remote',
      'set-url',
      'origin',
      'git@github.com:octo/project.git'
    );
    assert.equal(check('cancel').status, 0);
    assert.notEqual(check('check').status, 0);
    assert.equal(check('assign').status, 0);
    const original = git(r.main, 'rev-parse', 'HEAD');
    r.write(r.main, { work: { refine: { replaceBody: false } } });
    r.commit(r.main, 'chore: refuse replacement');
    git(r.main, 'push', '-q', r.origin, 'main');
    assert.notEqual(dispatch(r.main, 'replace').status, 0);
    // Keep an unset HEAD on a branch tracking the newly restrictive upstream.
    git(r.main, 'switch', '-qc', 'worker', original);
    git(r.main, 'branch', '--set-upstream-to=origin/main');
    assert.notEqual(check('check').status, 0);
    git(r.main, 'branch', '--unset-upstream');
    assert.notEqual(
      check('check').status,
      0,
      'a worker without an upstream still has a governing base'
    );
    git(r.main, 'switch', '-q', 'main');
    r.write(r.main, {});
    r.commit(r.main, 'chore: restore defaults');
    git(r.main, 'push', '-q', r.origin, 'main');
    assert.equal(check('check').status, 0);
    lock('release', 'refine', drain);
    lock('acquire', 'refine', lock('id'));
    assert.notEqual(check('check').status, 0);
  });

  it('requires replacement authority on GitHub and keeps proposal-only work unpublished', () => {
    const config = (replaceBody: boolean) => ({
      work: { tracker: 'github', refine: { append: true, replaceBody } }
    });
    const r = repo(config(false));
    git(
      r.main,
      'remote',
      'set-url',
      'origin',
      'git@github.com:octo/project.git'
    );
    const unavailable = dispatch(r.main, 'required');
    assert.notEqual(unavailable.status, 0);
    assert.equal(unavailable.stdout, '');
    assert.match(
      unavailable.stderr,
      /publication requires work\.refine\.replaceBody/
    );
    for (const scope of ['proposal', 'auto']) {
      const proposal = dispatch(r.main, scope);
      assert.equal(proposal.status, 0, proposal.stderr);
      assert.equal(proposal.stdout, 'start proposal\n');
    }

    const pushGrant = (allowed: boolean) => {
      r.write(r.main, config(allowed));
      r.commit(r.main, 'chore: update replacement grant');
      git(r.main, 'push', '-q', r.origin, 'main');
    };
    pushGrant(true);
    const publish = dispatch(r.main, 'required');
    assert.equal(publish.status, 0, publish.stderr);
    assert.equal(publish.stdout, 'start publish\n');
    assert.equal(dispatch(r.main, 'proposal').stdout, 'start proposal\n');

    pushGrant(false);
    const recheck = run(r.main, ['grant', 'replace', '--proof']);
    assert.equal(recheck.status, 0, recheck.stderr);
    assert.equal(recheck.stdout, 'false\n');
    const append = '\n\nDecided:\n\n- A proposed change.\n';
    const revision = join(r.base, 'issue-revision');
    writeFileSync(revision, 'Title\nThe original brief.');
    const fingerprint = git(r.main, 'hash-object', revision);
    const pending = run(
      r.main,
      ['pending-write', 'github:octo/project#1', fingerprint],
      append
    );
    assert.equal(pending.status, 0, pending.stderr);
    const { path, hash } = JSON.parse(pending.stdout) as {
      path: string;
      hash: string;
    };
    assert.equal(readFileSync(path, 'utf8'), append);
    assert.equal(git(r.main, 'hash-object', path), hash);
  });
});

it('ignores legacy personal grants and binds only pushed replacement proof to the verified origin', () => {
  const r = repo({ issue: { tracker: 'github' } });
  const xdg = join(r.base, 'config');
  const dir = join(xdg, 'tituskirch-skills');
  mkdirSync(dir, { recursive: true });
  const legacy = JSON.stringify({
    work: {
      refine: {
        replaceBody: true,
        scope: [{ tracker: 'github', host: 'github.com', namespace: 'octo' }]
      }
    }
  });
  const file = join(dir, 'config.json');
  writeFileSync(file, legacy);
  const grant = () =>
    run(r.main, ['grant', 'replace', '--proof'], '', { XDG_CONFIG_HOME: xdg });
  const origin = (project: string) =>
    git(
      r.main,
      'remote',
      'set-url',
      'origin',
      `git@github.com:octo/${project}.git`
    );
  origin('project');
  assert.equal(grant().stdout, 'false\n');
  for (const replaceBody of [true, false]) {
    r.write(r.main, {
      issue: { tracker: 'github' },
      work: { refine: { append: true, replaceBody } }
    });
    r.commit(r.main, 'chore: decide replacement');
    git(r.main, 'push', '-q', r.origin, 'main');
    const proof = grant();
    assert.equal(proof.status, 0, proof.stderr);
    if (replaceBody) {
      assert.match(proof.stdout, /"source":"repo","binding":"[a-f0-9]+"/);
      assert.match(proof.stderr, /append.*github.*replaceBody.*authorized/);
      assert.equal(run(r.main, ['grant']).stdout, 'false\n');
      origin('other');
      const changed = grant();
      assert.match(changed.stdout, /"source":"repo"/);
      assert.notEqual(changed.stdout, proof.stdout);
      origin('project');
    } else {
      assert.equal(proof.stdout, 'false\n');
      assert.match(proof.stderr, /refuses/);
    }
  }
  assert.equal(readFileSync(file, 'utf8'), legacy);
});

it('personal profiles cannot supply local or Linear grants or change the committed author policy', () => {
  for (const tracker of ['local', 'linear']) {
    const r = repo({
      issue: { tracker, linear: { workspace: 'octo', team: 'ENG' } },
      trust: { refine: 'manual' }
    });
    const xdg = join(r.base, 'config');
    const dir = join(xdg, 'tituskirch-skills');
    mkdirSync(dir, { recursive: true });
    const settings = {
      trust: { refine: 'authority' },
      trustedBots: [{ id: 1, login: 'other' }],
      work: {
        refine: {
          append: true,
          scope: [
            { tracker: 'local', store: join(r.main, '.agents/issues') },
            { tracker: 'linear', workspace: 'octo', team: 'ENG' }
          ]
        }
      }
    };
    writeFileSync(
      join(dir, 'config.json'),
      JSON.stringify({ defaultProfile: 'old', profiles: { old: settings } })
    );
    writeFileSync(
      join(r.main, '.tituskirch-skills.local.json'),
      JSON.stringify(settings)
    );
    r.write(r.main, settings);
    const grant = run(r.main, ['grant', '--proof'], '', {
      XDG_CONFIG_HOME: xdg
    });
    assert.equal(grant.stdout, 'false\n', grant.stderr);
    const policy = spawnSync(
      'sh',
      [
        join(skill, 'templates/resolve-config.sh'),
        '--revision',
        'origin/main',
        '--committed-only',
        '--check',
        'refine'
      ],
      {
        cwd: r.main,
        encoding: 'utf8',
        env: {
          ...process.env,
          ...checkoutRuntime(skill),
          XDG_CONFIG_HOME: xdg,
          TITUSKIRCH_SKILLS_PROFILE: undefined
        }
      }
    );
    assert.equal(policy.status, 0, policy.stderr);
    const config = JSON.parse(policy.stdout);
    assert.deepEqual(config.trust, { refine: 'manual' });
    assert.equal(config.trustedBots, undefined);
  }
});

it('a pushed whole-body grant is separate from the native append grant', () => {
  const config = {
    work: {
      tracker: 'linear',
      linear: { workspace: 'octo' },
      refine: { append: true, replaceBody: false }
    }
  };
  const r = repo(config);
  const replacement = () => run(r.main, ['grant', 'replace']);
  assert.equal(replacement().stdout, 'false\n');

  r.write(r.main, {
    work: { ...config.work, refine: { append: false, replaceBody: true } }
  });
  assert.equal(replacement().stdout, 'false\n', 'a local edit grants nothing');
  r.commit(r.main, 'chore: grant the replacement');
  assert.equal(
    replacement().stdout,
    'false\n',
    'an unpushed commit grants nothing'
  );
  git(r.main, 'push', '-q');
  assert.equal(replacement().stdout, 'true\n');
  assert.equal(r.granted(r.main), 'granted=false');
});

it('binds a GitHub replacement grant to the forge of origin', () => {
  const config = {
    issue: { tracker: 'github' },
    forgeHost: 'github.example',
    work: { refine: { replaceBody: true } }
  };
  const r = repo(config);
  git(r.main, 'remote', 'set-url', 'origin', 'git@github.example:octo/app.git');
  const replacement = () => run(r.main, ['grant', 'replace']);
  assert.equal(replacement().stdout, 'true\n');
  git(
    r.main,
    'remote',
    'set-url',
    'origin',
    'git@elsewhere.example:octo/app.git'
  );
  const result = replacement();
  assert.equal(result.stdout, 'false\n');
  assert.match(result.stderr, /forgeHost conflicts with verified destination/);
});

it('requires published grant and hint config from the current origin despite cached refs', () => {
  const r = repo({
    work: {
      tracker: 'github',
      refine: { replaceBody: true },
      review: { hints: { followUp: { style: 'issue' } } }
    }
  });
  const grant = () => run(r.main, ['grant', 'replace']).stdout.trim();
  const route = () => run(r.main, ['hint-route', 'style']).stdout.trim();
  git(
    r.main,
    'config',
    'remote.origin.fetch',
    '+refs/heads/main:refs/remotes/origin/published'
  );
  git(r.main, 'update-ref', 'refs/remotes/origin/published', 'HEAD');
  git(r.main, 'remote', 'set-url', 'origin', 'git@github.com:octo/project.git');
  assert.equal(grant(), 'true');
  assert.equal(route(), '"issue"');
  const cached = git(r.main, 'rev-parse', 'origin/main');
  git(
    r.main,
    'remote',
    'set-url',
    'origin',
    'git@github.com:octo/unpublished.git'
  );
  assert.equal(git(r.main, 'rev-parse', 'origin/main'), cached);
  assert.equal(grant(), 'false');
  assert.equal(route(), '"list"');
});

it('keeps exact pending append bytes under the common directory across passes', () => {
  const r = repo(local);
  const linked = join(r.base, 'linked');
  git(r.main, 'worktree', 'add', '-q', '--detach', linked);
  const revision = 'a'.repeat(40);
  const issue = 'github:octo/app#42';
  const bytes =
    '\r\n\r\nDecided:\r\n\r\n- Keep the original line endings.\r\n\r\n';
  const save = (cwd: string, proposal: string) => {
    const result = run(cwd, ['pending-write', issue, revision], proposal);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout) as { path: string; hash: string };
  };

  const pending = save(linked, bytes);
  assert.ok(pending.path.startsWith(join(r.main, '.git') + '/'));
  assert.equal(readFileSync(pending.path, 'utf8'), bytes);
  assert.equal(pending.hash, git(r.main, 'hash-object', pending.path));
  assert.deepEqual(save(r.main, bytes), pending);
  assert.notEqual(
    save(r.main, '\n\nA different proposal.\n').path,
    pending.path
  );
  assert.equal(readFileSync(pending.path, 'utf8'), bytes);

  chmodSync(pending.path, 0o600);
  writeFileSync(pending.path, 'different bytes');
  const mismatch = run(r.main, ['pending-write', issue, revision], bytes);
  assert.equal(mismatch.status, 1);
  assert.equal(mismatch.stdout, '');
  assert.match(mismatch.stderr, /hash verification/);
  assert.equal(readFileSync(pending.path, 'utf8'), 'different bytes');
});

// Keep the tracked upstream unchanged while publishing HEAD. An uncommitted
// edit would exercise neither destination comparison nor revocation at the tip.
function publishSeparateHead(
  r: ReturnType<typeof repo>,
  config: Record<string, unknown>
) {
  r.write(r.main, config);
  r.commit(r.main, 'chore: publish candidate settings');
  git(r.main, 'push', '-q', 'origin', 'HEAD:refs/heads/candidate');
}

describe('the grant is read from the config that governs the destination', () => {
  it('grants a committed, pushed key on the main working tree', () => {
    const r = repo(local);
    assert.equal(r.granted(r.main), 'granted=true');
  });

  it('reads the grant from YAML at HEAD and a different format upstream', () => {
    const r = repo(local);
    git(r.main, 'rm', '.tituskirch-skills.json');
    const yaml =
      'issue:\n  tracker: local\npr:\n  base: main\nwork:\n  refine:\n    append: true\n';
    writeFileSync(join(r.main, '.tituskirch-skills.yaml'), yaml);
    r.commit(r.main, 'chore: switch the config to YAML');
    git(r.main, 'push', '-q', 'origin', 'HEAD:refs/heads/yaml');
    assert.equal(r.granted(r.main), 'granted=true');

    // YAML needs a byte-preserving snapshot. Failure cannot supply a grant.
    const unavailable = run(r.main, ['grant'], '', {
      TMPDIR: join(r.base, 'none')
    });
    assert.notEqual(unavailable.status, 0);
    assert.equal(unavailable.stdout, '');

    r.write(r.main, local);
    r.commit(r.main, 'chore: add a conflicting config');
    git(r.main, 'push', '-q', 'origin', 'HEAD:refs/heads/yaml');
    git(r.main, 'rm', '.tituskirch-skills.json');
    const conflict = run(r.main, ['grant']);
    assert.equal(conflict.status, 12);
    assert.equal(conflict.stdout, '');
    assert.match(conflict.stderr, /conflicting repo config files/);
  });

  it('a worktree of a bare repository has no main tree, so local grants nothing', () => {
    const r = repo(local);
    const clone = join(r.base, 'bare.git');
    const linked = join(r.base, 'of-bare');
    git(r.base, 'clone', '-q', '--bare', r.origin, clone);
    git(
      clone,
      'config',
      'remote.origin.fetch',
      '+refs/heads/*:refs/remotes/origin/*'
    );
    git(clone, 'fetch', '-q', 'origin');
    git(clone, 'remote', 'set-head', 'origin', 'main');
    git(clone, 'worktree', 'add', '-q', linked, 'main');
    assert.equal(r.granted(linked), 'granted=false');
    assert.match(r.why(), /bare repository/);
  });

  it('a linked worktree cut before the revocation does not keep the grant', () => {
    const r = repo(local);
    const linked = join(r.base, 'linked');
    git(r.main, 'worktree', 'add', '-q', '-b', 'side', linked);
    assert.equal(r.granted(linked), 'granted=true');
    // The revocation lands on the tracker's branch in the main tree, and is pushed.
    r.write(r.main, { ...local, work: { refine: { append: false } } });
    r.commit(r.main, 'chore: revoke the append');
    git(r.main, 'push', '-q');
    // The linked worktree's own HEAD still carries the grant, and is on origin.
    assert.equal(r.granted(linked), 'granted=false');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('a revocation fetched from origin wins over a checkout that has not pulled it', () => {
    const r = repo(local);
    const other = join(r.base, 'other');
    git(r.base, 'clone', '-q', r.origin, other);
    git(other, 'config', 'user.name', 't');
    git(other, 'config', 'user.email', 't@example.invalid');
    r.write(other, { ...local, work: { refine: { append: false } } });
    r.commit(other, 'chore: revoke the append');
    git(other, 'push', '-q');
    git(r.main, 'fetch', '-q');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  /** Revoke the grant from a second clone and push it, so origin says false. */
  const revokeElsewhere = (r: ReturnType<typeof repo>, config: object) => {
    const other = join(r.base, 'other');
    git(r.base, 'clone', '-q', r.origin, other);
    git(other, 'config', 'user.name', 't');
    git(other, 'config', 'user.email', 't@example.invalid');
    r.write(other, { ...config, work: { refine: { append: false } } });
    r.commit(other, 'chore: revoke the append');
    git(other, 'push', '-q');
  };

  it('local: a base branch with no upstream still reads the fetched origin tip of pr.base', () => {
    const r = repo(local);
    git(r.main, 'branch', '--unset-upstream');
    assert.equal(r.granted(r.main), 'granted=true');
    revokeElsewhere(r, local);
    git(r.main, 'fetch', '-q');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('local: a pr.base whose origin tip cannot be read leaves the append pending', () => {
    const r = repo({ ...local, pr: { base: 'dev' } });
    git(r.main, 'branch', '--unset-upstream');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('local: a base nobody committed grants nothing, however it was detected', () => {
    const r = repo({ ...local, pr: {} });
    assert.equal(r.granted(r.main), 'granted=false');
    assert.match(r.why(), /pr\.base/);
    // A clone standing on a published dev, with no upstream and no remote default.
    git(r.main, 'switch', '-q', '-c', 'dev');
    git(r.main, 'push', '-q', 'origin', 'dev');
    git(r.main, 'remote', 'set-head', 'origin', '--delete');
    const proof = run(r.main, ['grant', '--proof']);
    assert.equal(proof.stdout.trim(), 'false', proof.stderr);
    // The same clone with the base committed and pushed.
    r.write(r.main, { ...local, pr: { base: 'dev' } });
    r.commit(r.main, 'chore: name the base');
    assert.equal(r.granted(r.main), 'granted=false');
    git(r.main, 'push', '-q', 'origin', 'dev');
    assert.equal(r.granted(r.main), 'granted=true');
  });

  /** A store commit on the main tree, not pushed: a pass's claim or a worker's hand-off. */
  const stored = (
    r: ReturnType<typeof repo>,
    file: string,
    state: string,
    alsoConfig?: Record<string, unknown>,
    store = '.agents/issues'
  ) => {
    mkdirSync(join(r.main, store), { recursive: true });
    writeFileSync(
      join(r.main, store, file),
      `---\nnumber: 1\nstate: '${state}'\n---\n\nA.\n`
    );
    if (alsoConfig) r.write(r.main, alsoConfig);
    r.commit(r.main, `chore: ${state} ${file}`);
    return git(r.main, 'rev-parse', 'HEAD');
  };

  it('local: the pass’s own claim commit keeps a pushed grant standing', () => {
    const r = repo(local);
    stored(r, '0001-a.md', 'refining');
    assert.equal(r.granted(r.main), 'granted=true');
  });

  it('local: a sibling worker’s unpushed hand-off keeps a pushed grant standing', () => {
    const r = repo(local);
    // The first worker of a drain commits its hand-off; the second checks its grant after it.
    stored(r, '0001-a.md', 'awaitingApproval');
    assert.equal(r.granted(r.main), 'granted=true');
    stored(r, '0002-b.md', 'refining');
    stored(r, '0002-b.md', 'awaitingApproval');
    assert.equal(r.granted(r.main), 'granted=true');
  });

  // The store is matched by Git's path semantics, not by the spelling of the configured key.
  for (const [dir, store] of [
    ['./.agents/issues/', '.agents/issues'],
    ['Vorgänge', 'Vorgänge']
  ] as const) {
    const spelled = { ...local, work: { ...local.work, local: { dir } } };

    it(`local: a sibling’s hand-off keeps the grant under the store spelled ${dir}`, () => {
      const r = repo(spelled);
      stored(r, '0001-a.md', 'awaitingApproval', undefined, store);
      assert.equal(r.granted(r.main), 'granted=true');
      stored(r, '0002-b.md', 'refining', undefined, store);
      assert.equal(r.granted(r.main), 'granted=true');
    });

    it(`local: a commit beside the store spelled ${dir} still grants nothing`, () => {
      const r = repo(spelled);
      writeFileSync(join(r.main, 'README.md'), 'x\n');
      stored(r, '0001-a.md', 'refining', undefined, store);
      assert.equal(r.granted(r.main), 'granted=false');
    });
  }

  it('local: an unpushed commit outside the store still grants nothing', () => {
    const r = repo(local);
    writeFileSync(join(r.main, 'README.md'), 'x\n');
    r.commit(r.main, 'docs: readme');
    assert.equal(r.granted(r.main), 'granted=false');
    stored(r, '0001-a.md', 'refining');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('local: a store commit that also touches the config grants nothing', () => {
    const r = repo(local);
    stored(r, '0001-a.md', 'refining', {
      ...local,
      issue: { tracker: 'local', x: 1 }
    });
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('local: a commit landed on top of the claim grants nothing', () => {
    const r = repo(local);
    stored(r, '0001-a.md', 'refining');
    r.write(r.main, { ...local, work: { refine: { append: false } } });
    r.commit(r.main, 'chore: revoke the append');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('local: store commits behind which origin revoked still grant nothing', () => {
    const r = repo(local);
    stored(r, '0001-a.md', 'awaitingApproval');
    stored(r, '0002-b.md', 'refining');
    revokeElsewhere(r, local);
    git(r.main, 'fetch', '-q');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('local: a merge of store commits is no store commit', () => {
    const r = repo(local);
    git(r.main, 'checkout', '-q', '-b', 'side');
    stored(r, '0002-b.md', 'refining');
    git(r.main, 'checkout', '-q', 'main');
    stored(r, '0001-a.md', 'refining');
    git(r.main, 'merge', '-q', '--no-ff', '-m', 'merge', 'side');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('holds legacy committed profiles and scopes without letting personal files select grants', () => {
    for (const config of [
      {
        ...local,
        profiles: { laptop: { work: { refine: { append: true } } } }
      },
      { ...local, work: { refine: { append: true, scope: [] } } }
    ]) {
      const r = repo(config);
      writeFileSync(
        join(r.main, '.tituskirch-skills.local.json'),
        JSON.stringify({ defaultProfile: 'laptop' })
      );
      const result = run(r.main, ['grant']);
      assert.equal(result.status, 14);
      assert.equal(result.stdout, '');
      assert.match(result.stderr, /update-tituskirch-skills/);
    }
  });

  it('an unpushed revocation on the main tree leaves the append pending', () => {
    const r = repo(local);
    r.write(r.main, { ...local, work: { refine: { append: false } } });
    r.commit(r.main, 'chore: revoke the append');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('a grant only the working tree or another remote holds is none', () => {
    const off = { ...local, work: { refine: { append: false } } };
    const r = repo(off);
    r.write(r.main, local);
    assert.equal(r.granted(r.main), 'granted=false');
    r.commit(r.main, 'chore: grant the append');
    git(r.base, 'init', '-q', '--bare', 'fork.git');
    git(r.main, 'remote', 'add', 'fork', join(r.base, 'fork.git'));
    git(r.main, 'push', '-q', 'fork', 'main');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('a config that is absent or off grants nothing', () => {
    const r = repo(local);
    const file = join(r.main, '.tituskirch-skills.json');
    writeFileSync(file, '{"work": false, "issue": {"tracker": "local"}}');
    assert.equal(r.granted(r.main), 'granted=true');
    r.commit(r.main, 'chore: disable work');
    git(r.main, 'push', '-q');
    assert.equal(r.granted(r.main), 'granted=false');
    rmSync(file);
    r.commit(r.main, 'chore: remove config');
    git(r.main, 'push', '-q');
    assert.equal(r.granted(r.main), 'granted=false');
  });

  it('a config that does not resolve stops the run, with no verdict', () => {
    const r = repo(local);
    writeFileSync(join(r.main, '.tituskirch-skills.json'), '{');
    r.commit(r.main, 'chore: break config');
    const done = run(r.main, ['grant']);
    assert.equal(done.status, 12, 'the resolver’s own status');
    assert.equal(done.stdout, '');
  });

  it('a config broken at the commit only is no consent there', () => {
    const r = repo(local);
    writeFileSync(join(r.main, '.tituskirch-skills.json'), '{');
    r.commit(r.main, 'chore: break the config');
    git(r.main, 'push', '-q');
    git(r.main, 'checkout', '-q', '--detach', 'HEAD^');
    assert.equal(r.granted(r.main), 'granted=false');
    assert.match(r.why(), /no config resolves at/);
  });

  it('an upstream whose tip is gone or was never fetched leaves the append pending', () => {
    const linear = {
      issue: { tracker: 'linear', linear: { workspace: 'acme' } },
      work: { refine: { append: true } }
    };
    for (const config of [local, linear])
      for (const never of [false, true]) {
        const r = repo(config);
        git(r.main, 'checkout', '-q', '-b', 'topic');
        assert.equal(r.granted(r.main), 'granted=true', 'no upstream at all');
        git(r.main, 'push', '-q', '-u', 'origin', 'topic');
        assert.equal(r.granted(r.main), 'granted=true');
        if (never)
          git(
            r.main,
            'config',
            'remote.origin.fetch',
            '+refs/heads/main:refs/remotes/origin/main'
          );
        git(r.main, 'update-ref', '-d', 'refs/remotes/origin/topic');
        assert.equal(r.granted(r.main), 'granted=false');
        assert.match(r.why(), /origin.*topic/);
        git(r.main, 'checkout', '-q', '--detach');
        assert.equal(r.granted(r.main), 'granted=true', 'a detached HEAD');
      }
  });

  it('a git read that fails is no verdict, and never the answer of another tree', () => {
    const r = repo(local);
    const linked = join(r.base, 'linked');
    git(r.main, 'worktree', 'add', '-q', '-b', 'side', linked);
    for (const call of [
      'worktree list',
      'for-each-ref --contains',
      'upstream',
      'cat-file'
    ]) {
      const done = run(linked, ['grant'], '', broken(r.base, 'git', call));
      assert.notEqual(done.status, 0, call);
      assert.equal(done.stdout, '', call);
    }
    // A committed JSON grant can be read without scratch, even from a linked tree.
    const done = run(linked, ['grant'], '', { TMPDIR: join(r.base, 'none') });
    assert.equal(done.status, 0, done.stderr);
    assert.equal(done.stdout.trim(), 'true');
  });

  it('a refusal names its cause, as the report has to', () => {
    const off = { ...local, work: { refine: { append: false } } };
    const why = (
      change: (r: ReturnType<typeof repo>) => void,
      config: Record<string, unknown> = local
    ) => {
      const r = repo(config);
      change(r);
      assert.equal(r.granted(r.main), 'granted=false');
      return r.why();
    };
    const commit =
      (config: Record<string, unknown>) => (r: ReturnType<typeof repo>) => {
        r.write(r.main, config);
        r.commit(r.main, 'chore: config');
      };
    const none = () => {};
    assert.match(
      why(none, off),
      /work\.refine\.append is not true at [0-9a-f]/
    );
    assert.match(why(commit({ ...local, x: 1 })), /no branch of origin/);
    assert.match(
      why((r) => {
        revokeElsewhere(r, local);
        git(r.main, 'fetch', '-q');
      }),
      /not true at [0-9a-f]/
    );
    assert.match(why(none, { ...local, pr: { base: 'dev' } }), /origin\/dev/);
    assert.match(why(none, { ...local, pr: {} }), /pr\.base/);
    assert.match(
      why((r) =>
        publishSeparateHead(r, {
          ...local,
          work: { ...local.work, local: { dir: 'elsewhere' } }
        })
      ),
      /another destination/
    );
    for (const tracker of ['github', 'gitlab'])
      assert.match(
        why(none, { ...local, issue: { tracker } }),
        /takes no append/,
        tracker
      );
    assert.match(
      why(none, { ...local, issue: { tracker: 'linear' } }),
      /workspace/
    );
  });
});

describe('only the keys that select the active tracker’s destination are compared', () => {
  it('local: a changed forge host leaves the grant standing', () => {
    const r = repo(local);
    publishSeparateHead(r, { ...local, forgeHost: 'git.example.invalid' });
    assert.equal(r.granted(r.main), 'granted=true');
  });

  it('local: a changed store refuses it', () => {
    const r = repo(local);
    publishSeparateHead(r, {
      ...local,
      work: { ...local.work, local: { dir: 'elsewhere' } }
    });
    assert.equal(r.granted(r.main), 'granted=false');
  });

  const linear = {
    issue: { tracker: 'linear', linear: { workspace: 'acme', team: 'ENG' } },
    work: { refine: { append: true } }
  };

  it('linear: a changed forge host or store leaves the grant standing', () => {
    const r = repo(linear);
    publishSeparateHead(r, {
      ...linear,
      forgeHost: 'git.example.invalid',
      work: { ...linear.work, local: { dir: 'elsewhere' } }
    });
    assert.equal(r.granted(r.main), 'granted=true');
  });

  it('linear: another workspace or team refuses it', () => {
    const r = repo(linear);
    publishSeparateHead(r, {
      ...linear,
      issue: { ...linear.issue, linear: { workspace: 'other', team: 'ENG' } }
    });
    assert.equal(r.granted(r.main), 'granted=false');
    publishSeparateHead(r, {
      ...linear,
      issue: { ...linear.issue, linear: { workspace: 'acme', team: 'OPS' } }
    });
    assert.equal(r.granted(r.main), 'granted=false');
  });
});

describe('the local append compares raw bytes at the read and at the read-back', () => {
  /** A checkout whose issue files are written with CRLF line endings. */
  function crlf() {
    const dir = mkdtempSync(join(tmpdir(), 'refine-append-'));
    dirs.push(dir);
    git(dir, 'init', '-q', '-b', 'main');
    git(dir, 'config', 'user.name', 't');
    git(dir, 'config', 'user.email', 't@example.invalid');
    git(dir, 'config', 'commit.gpgsign', 'false');
    writeFileSync(join(dir, '.gitattributes'), '*.md text eol=crlf\n');
    writeFileSync(
      join(dir, '0001-a.md'),
      '---\nnumber: 1\n---\n\nThe brief.\n'
    );
    git(dir, 'add', '-A');
    git(dir, 'commit', '-q', '-m', 'docs: an issue');
    rmSync(join(dir, '0001-a.md'));
    git(dir, 'checkout', '--', '0001-a.md');
    const file = join(dir, '0001-a.md');
    assert.match(readFileSync(file, 'utf8'), /\r\n/, 'the checkout is CRLF');
    const read = git(dir, 'hash-object', '--no-filters', '0001-a.md');
    const append = (
      block = 'Decided (agent-decided):\n',
      env: Record<string, string> = {}
    ) => run(dir, ['append', '0001-a.md', read], block, env);
    return { dir, file, read, append };
  }

  it('a clean append with no other writer reports nothing', () => {
    const w = crlf();
    const result = w.append();
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.match(
      readFileSync(w.file, 'utf8'),
      /The brief\.\r\n\nDecided \(agent-decided\):\n$/
    );
    // The hash `unclaim` and the report name: the bytes on disk after the append.
    assert.equal(
      result.stdout.trim(),
      git(w.dir, 'hash-object', '--no-filters', w.file)
    );
  });

  it('a line saved between the comparison and the append is kept and reported', () => {
    const w = crlf();
    const result = w.append(
      undefined,
      broken(
        w.dir,
        'git',
        'hash-object',
        `real "$@" || exit; [ -e "$0.ran" ] || { touch "$0.ran"; printf 'A maintainer’s line.\\n' >> '${w.file}'; }; exit 0`
      )
    );
    assert.equal(result.status, 3);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /landed beside the block/);
    assert.match(
      readFileSync(w.file, 'utf8'),
      /The brief\.\r\nA maintainer’s line\.\n\nDecided \(agent-decided\):\n$/
    );
  });

  it('the block’s own bytes are appended, its blank last lines included', () => {
    const w = crlf();
    const before = readFileSync(w.file, 'utf8');
    const result = w.append('Decided:\n\n\n');
    assert.equal(result.status, 0, result.stderr);
    assert.equal(readFileSync(w.file, 'utf8'), `${before}\nDecided:\n\n\n`);
    const open = crlf();
    assert.equal(open.append('Decided:').status, 0);
    assert.equal(readFileSync(open.file, 'utf8'), `${before}\nDecided:\n`);
  });

  it('a blank line that landed behind the block is other text', () => {
    const w = crlf();
    const result = w.append(
      undefined,
      broken(w.dir, 'cmp', '', `echo >> '${w.file}'; real "$@"; exit`)
    );
    assert.equal(result.status, 3);
    assert.equal(result.stdout, '');
  });

  it('a step that fails before the write leaves the file as it was', () => {
    const steps: [tool: string, call?: string, instead?: string][] = [
      ['mktemp'],
      ['cp'],
      ['cp', '', 'real "$@"; exit 1'],
      ['git', 'hash-object'],
      // The second hash is the one it prints.
      [
        'git',
        'hash-object',
        '[ -e "$0.ran" ] && exit 1; touch "$0.ran"; real "$@"; exit'
      ],
      // Input that breaks off.
      ['cat', '', "printf 'Deci'; exit 1"]
    ];
    for (const [tool, call, instead] of steps) {
      const w = crlf();
      const before = readFileSync(w.file, 'utf8');
      const result = w.append(undefined, broken(w.dir, tool, call, instead));
      assert.equal(result.status, 1, `${tool} ${instead}`);
      assert.equal(result.stdout, '', tool);
      assert.match(result.stderr, /nothing written/, tool);
      assert.equal(readFileSync(w.file, 'utf8'), before, tool);
    }
  });

  it('a write that failed or cannot be read back is no revision', () => {
    const w = crlf();
    const cut = w.append(
      undefined,
      broken(
        w.dir,
        'cat',
        '',
        `[ /dev/stdout -ef '${w.file}' ] && { printf '\\nDeci'; exit 1; }`
      )
    );
    assert.equal(cut.status, 3);
    assert.equal(cut.stdout, '');
    assert.match(readFileSync(w.file, 'utf8'), /\nDeci$/);
    const unread = crlf();
    const result = unread.append(
      undefined,
      broken(unread.dir, 'cmp', '', 'exit 2')
    );
    assert.equal(result.status, 3);
    assert.equal(result.stdout, '');
  });

  it('an empty block is no append', () => {
    const w = crlf();
    const before = readFileSync(w.file, 'utf8');
    assert.equal(w.append('\n').status, 2);
    assert.equal(readFileSync(w.file, 'utf8'), before);
  });

  it('a file that moved since the read is still refused', () => {
    const w = crlf();
    appendFileSync(w.file, 'A maintainer’s line.\r\n');
    const result = w.append();
    assert.equal(result.status, 1);
    assert.equal(result.stdout, '');
    assert.match(result.stderr, /moved since it was read/);
    assert.doesNotMatch(readFileSync(w.file, 'utf8'), /Decided/);
  });
});

/**
 * A store with one issue file, filed with the `filed` frontmatter and then committed in the
 * `refining` claim, and the claim's commit. `store` is the issue directory, `sibling` a file
 * tracked since before the claim, `alongside` a file the claim's commit also writes. `attributes` is committed as `.gitattributes`, and the file is
 * checked out again so it holds the checkout's bytes.
 */
function claimedStore({
  filed = 'number: 1',
  claimed = "number: 1\nstate: 'refining'",
  body = '\nThe brief.\n',
  attributes = '',
  store = '.agents/issues',
  sibling = '',
  alongside = ''
} = {}) {
  const dir = mkdtempSync(join(tmpdir(), 'refine-claim-'));
  dirs.push(dir);
  git(dir, 'init', '-q', '-b', 'main');
  git(dir, 'config', 'user.name', 't');
  git(dir, 'config', 'user.email', 't@example.invalid');
  git(dir, 'config', 'commit.gpgsign', 'false');
  if (attributes) writeFileSync(join(dir, '.gitattributes'), attributes);
  mkdirSync(join(dir, store), { recursive: true });
  const rel = `${store}/0001-a.md`;
  const file = join(dir, rel);
  writeFileSync(file, `---\n${filed}\n---\n${body}`);
  if (sibling) {
    mkdirSync(dirname(join(dir, sibling)), { recursive: true });
    writeFileSync(join(dir, sibling), 'Another store.\n');
  }
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'docs: file 0001');
  writeFileSync(file, `---\n${claimed}\n---\n${body}`);
  if (alongside) writeFileSync(join(dir, alongside), 'unrelated\n');
  git(dir, 'add', '-A');
  git(dir, 'commit', '-q', '-m', 'chore: claim 0001');
  rmSync(file);
  git(dir, 'checkout', '--', rel);
  const day = git(dir, 'log', '-1', '--format=%cs');
  return { dir, file, rel, claim: git(dir, 'rev-parse', 'HEAD'), day };
}

function holdStore() {
  const filed = "number: 1\nlabels: ['feature']";
  const s = claimedStore({ filed, claimed: `${filed}\nstate: 'refining'` });
  const original = readFileSync(s.file, 'utf8');
  const held = original.replace("['feature']", "['feature', 'ai: hold']");
  const commit = (text: string) => {
    writeFileSync(s.file, text);
    git(s.dir, 'commit', '-qm', 'change issue', '--', s.rel);
  };
  return { ...s, commit, original, held };
}

it('local hold: a worker appends to the committed file and releases its own held claim', () => {
  const s = holdStore();
  const read = git(s.dir, 'hash-object', '--no-filters', s.file);
  s.commit(s.held);
  const block = decided(s.day);
  const appended = run(s.dir, ['append', s.file, read, s.claim], block);
  assert.equal(appended.status, 0, appended.stderr);
  const after = appended.stdout.trim();
  assert.equal(readFileSync(s.file, 'utf8'), `${s.held}\n${block}\n`);
  const release = run(s.dir, [
    'unclaim',
    s.dir,
    s.file,
    after,
    'chore: refine 0001 done'
  ]);
  assert.equal(release.status, 0, release.stderr);
  const released = s.held.replace("state: 'refining'\n", '');
  assert.equal(raw(s.dir, 'show', `HEAD:${s.rel}`), released);
  assert.equal(readFileSync(s.file, 'utf8'), `${released}\n${block}\n`);
});

it('local hold: the record accepts the worker’s append against the new committed file', () => {
  const s = holdStore();
  const read = git(s.dir, 'hash-object', '--no-filters', s.file);
  s.commit(s.held);
  const current = run(s.dir, ['local-revision', s.dir, s.file, s.claim, read]);
  assert.equal(current.status, 0, current.stderr);
  const append = run(s.dir, ['append', s.file, read, s.claim], decided(s.day));
  assert.equal(append.status, 0, append.stderr);
  const guard = () =>
    run(s.dir, [
      'unedited',
      s.dir,
      s.file,
      append.stdout.trim(),
      current.stdout.trim()
    ]);
  assert.equal(guard().status, 0);
  git(s.dir, 'add', '--', s.rel);
  assert.equal(guard().status, 1);
});

it('local hold: matching endpoints cannot hide a substantive commit', () => {
  const s = holdStore();
  const read = git(s.dir, 'hash-object', '--no-filters', s.file);
  s.commit(`${s.held}Change the brief.\n`);
  s.commit(s.original);
  const append = run(s.dir, ['append', s.file, read, s.claim], decided(s.day));
  assert.equal(append.status, 1);
  assert.equal(readFileSync(s.file, 'utf8'), s.original);
  const stale = run(s.dir, ['stale-brief', s.dir, s.file]);
  assert.equal(stale.stdout, 'human\n');
});

/** A git command's stdout as it is, not trimmed. */
const raw = (cwd: string, ...args: string[]) =>
  spawnSync('git', args, {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1'
    }
  }).stdout;

/** The two blocks the autonomous pass appends, dated `day`. */
const decided = (day: string) =>
  `Decided (autonomous refine-issue pass, ${day}, agent-decided):\n\n- **agent-decided: Writes go through \`ContactStore\`.** Settled by the repo rule.`;
const questions = (day: string) =>
  `Open questions (autonomous refine-issue pass, ${day}):\n\n- **OQ-1** — Skip a bad row or reject the file?\n  - **a** (recommended) — skip the row\n  - **b** — reject the file`;

/** The two blocks a consensus pass appends, dated `day`. */
const consensusDecided = (day: string) =>
  `Decided (consensus refine-issue pass, ${day}, agent-decided):\n\n- **agent-decided: Writes go through \`ContactStore\`.** Settled by the repo rule; both workers agree.`;
const consensusQuestions = (day: string) =>
  `Open questions (consensus refine-issue pass, ${day}):\n\n- **OQ-1** — Skip a bad row or reject the file? (disputed)\n  - **a** — skip the row (worker 1: partial data is useful)\n  - **b** — reject the file (worker 2: a partial import half-updates the book)\n- **OQ-2** — Which encodings does the import accept? (open on both sides)\n  - **a** — UTF-8 only\n  - **b** — UTF-8 and Latin-1\n  - Found: the existing export writes UTF-8.`;

describe('implementation plans in the existing refinement write paths', () => {
  const disputedRows = `- **OQ-2** — Which row survives a conflicting ID? (disputed)
  - **a** — keep the old row (worker 1: the source remains authoritative)
  - **b** — keep the new row (worker 2: the import may carry corrections)`;
  const cases = [
    {
      mode: 'attended',
      plan: '- **agent-decided: The label reuses the badge component.** Other counts use it.\n- **Implementation plan.** Keep zero-count categories visible. Remove the positive-count filter. The list shows a zero-count category with the label “0”.',
      markers: [
        'zero-count categories visible',
        'positive-count filter',
        'label “0”'
      ]
    },
    {
      mode: 'autonomous',
      plan: `- **agent-decided: Implementation plan.** Add pagination to GET /contacts.
  - Keep the current response when no cursor is supplied. Change only the contacts endpoint.
  - Reuse the cursor codec and add response contract tests. An invalid cursor returns 400.
  - Verify the old request returns the same schema, a next cursor resumes after the last row and an invalid cursor returns 400.`,
      markers: [
        'no cursor is supplied',
        'same schema',
        'resumes after the last row',
        'returns 400'
      ]
    },
    {
      mode: 'consensus',
      plan: `- **agent-decided: Implementation plan.** Move contacts to the new store.
  - The new table must ship before copy and cutover.
  - Compare counts and IDs after copying. If verification fails, keep reads on the old store and retry the copy. Switch reads back before dropping either table.
  - Verify that seeded IDs survive cutover and an interrupted copy leaves old reads available. OQ-2 still decides the treatment of conflicting rows.`,
      markers: [
        'before copy and cutover',
        'seeded IDs survive',
        'interrupted copy',
        'OQ-2 still decides'
      ]
    }
  ] as const;
  const authorText = '\nKeep existing contacts.\n';
  const original = `${authorText}\n${questions('2001-01-01')}\n\nDecided (interview, 2001-01-02):\n\n- **OQ-1 → a.** Skip the bad row.\n`;

  for (const { mode, plan, markers } of cases) {
    const proposal = (day: string) => {
      const source = mode === 'attended' ? '' : ', agent-decided';
      const open =
        mode === 'consensus'
          ? `\n\nOpen questions (consensus refine-issue pass, ${day}):\n\n${disputedRows}`
          : '';
      return `Decided (${mode} refine-issue pass, ${day}${source}):\n\n${plan}${open}\n`;
    };

    it(`${mode}: the issue retains the plan, prior answer and applicable open choice`, () => {
      const s = claimedStore({ body: original });
      const before = readFileSync(s.file, 'utf8');
      const read = git(s.dir, 'hash-object', '--no-filters', s.file);
      const append = () =>
        run(s.dir, ['append', s.file, read, s.claim], proposal(s.day));
      const written = append();
      assert.equal(written.status, 0, written.stderr);
      const stored = readFileSync(s.file, 'utf8');
      assert.equal(stored, `${before}\n${proposal(s.day)}`);
      for (const marker of markers) assert.ok(stored.includes(marker), marker);
      assert.equal(
        append().status,
        1,
        'a stale original read cannot append the plan again'
      );
      assert.equal(readFileSync(s.file, 'utf8'), stored);
      assert.equal(
        stored.match(/^- \*\*(?:agent-decided: )?Implementation plan\.\*\*/gm)
          ?.length,
        1
      );
      if (mode === 'attended') {
        assert.match(
          stored,
          /^Decided \(attended refine-issue pass, [^,]+\):$/m
        );
        assert.match(stored, /^- \*\*Implementation plan\.\*\*/m);
      } else {
        assert.match(stored, /^Decided \(.+, agent-decided\):$/m);
        assert.match(
          stored,
          /^- \*\*agent-decided: Implementation plan\.\*\*/m
        );
      }
      assert.equal(stored.split('**OQ-1**').length, 2);
      assert.equal(stored.includes('**OQ-2**'), mode === 'consensus');
      const recovered = run(s.dir, ['stale-brief', s.dir, s.file]);
      assert.equal(recovered.status, 0, recovered.stderr);
      assert.equal(recovered.stdout, `stored ${written.stdout.trim()}\n`);
    });

    it(`${mode}: a stale plan proposal leaves later amendments in place`, () => {
      const s = claimedStore({ body: original });
      const read = git(s.dir, 'hash-object', '--no-filters', s.file);
      appendFileSync(
        s.file,
        '\nDecided (maintainer, 2001-01-03):\n\n- Keep an audit record.\n'
      );
      const revised = readFileSync(s.file, 'utf8');
      const result = run(
        s.dir,
        ['append', s.file, read, s.claim],
        proposal(s.day)
      );
      assert.equal(result.status, 1, result.stderr);
      assert.equal(readFileSync(s.file, 'utf8'), revised);
    });

    it(`${mode}: absent write authority leaves the exact proposal available`, () => {
      const r = repo({
        issue: { tracker: 'local' },
        work: { refine: { append: false } }
      });
      assert.equal(r.granted(r.main), 'granted=false');
      const file = join(r.main, '.agents/issues/0001-a.md');
      const before = readFileSync(file, 'utf8');
      const fingerprint = git(r.main, 'hash-object', file);
      const payload = `\n${proposal('2001-01-03')}`;
      const save = () => {
        const pending = run(
          r.main,
          ['pending-write', 'local:0001', fingerprint],
          payload
        );
        assert.equal(pending.status, 0, pending.stderr);
        return JSON.parse(pending.stdout) as { path: string; hash: string };
      };
      const pending = save();
      assert.equal(readFileSync(pending.path, 'utf8'), payload);
      assert.deepEqual(save(), pending);
      assert.equal(readFileSync(file, 'utf8'), before);
    });
  }

  it('a fresh migration pass keeps OQ-2 and its dissent after a plan amendment', () => {
    const body = `${original}\nDecided (consensus refine-issue pass, 2001-01-03, agent-decided):\n\n${cases[2].plan}\n\nOpen questions (consensus refine-issue pass, 2001-01-03):\n\n${disputedRows}\n`;
    const s = claimedStore({ body });
    const amendment = `Decided (consensus refine-issue pass, ${s.day}, agent-decided):

- **agent-decided: Implementation plan amendment.** Supersedes only verification in the 2001-01-03 plan. Verify seeded IDs and inject a copy interruption to confirm old reads stay available. OQ-2 still decides the treatment of conflicting rows.
`;
    const append = (store: typeof s, block: string) =>
      run(
        store.dir,
        [
          'append',
          store.file,
          git(store.dir, 'hash-object', '--no-filters', store.file),
          store.claim
        ],
        block
      );
    const written = append(s, amendment);
    assert.equal(written.status, 0, written.stderr);
    const frontmatter = "---\nnumber: 1\nstate: 'refining'\n---\n";
    const expected = `${frontmatter}${body}\n${amendment}`;
    const stored = readFileSync(s.file, 'utf8');
    assert.equal(stored, expected);
    const fresh = claimedStore({ body: stored.slice(frontmatter.length) });
    const closure =
      /Only a later authorized answer in\s+`Decided` that settles the\s+choice closes the entry\. A plan or amendment may cite an open id\./;
    for (const carrier of [skill, join(ROOT, 'skills/work/decide')]) {
      const reference = readFileSync(join(carrier, 'REFERENCE.md'), 'utf8');
      assert.match(reference, closure);
      assert.match(
        reference,
        /\[issue closure rule\]\(#where-the-records-live\)/
      );
    }
    const instructions = readFileSync(join(skill, 'SKILL.md'), 'utf8');
    assert.match(
      instructions,
      /requires a complete plan and closed decisions in the body/
    );

    // Replay the fixture's committed issue reads, including its human interview entries.
    const exportFrom = (store: typeof s) => {
      const revision = git(store.dir, 'rev-parse', `HEAD:${store.rel}`);
      const text = git(store.dir, 'show', `HEAD:${store.rel}`);
      const open = new Map<
        string,
        {
          version: number;
          id: string;
          question: string;
          options: { id: string; text: string }[];
          recommended: string | null;
          dependsOn: string[];
          status: string;
          target: { type: string; ref: string; revision: string };
          answer: null;
        }
      >();
      for (const block of text.split(/(?=^(?:Decided|Open questions) \()/m)) {
        if (block.startsWith('Open questions (')) {
          for (const [entry, id, question] of block.matchAll(
            /^- \*\*(OQ-\d+)\*\* — (.+)\n(?:  - .+\n?)*/gm
          )) {
            assert.ok(id && question);
            const options = [
              ...entry.matchAll(
                /^  - \*\*([a-z])\*\*( \(recommended\))? — (.+)$/gm
              )
            ];
            open.set(id, {
              version: 1,
              id,
              question,
              options: options.map(([, id, , text]) => {
                assert.ok(id && text);
                return { id, text };
              }),
              recommended:
                options.find(([, , recommended]) => recommended)?.[1] ?? null,
              dependsOn: [],
              status: 'answerable',
              target: { type: 'issue', ref: 'local:0001', revision },
              answer: null
            });
          }
        }
        if (block.startsWith('Decided (interview, ')) {
          for (const [, id, selected] of block.matchAll(
            /^- \*\*(OQ-\d+) → ([a-z])\.\*\* \S/gm
          )) {
            if (id && open.get(id)?.options.some(({ id }) => id === selected))
              open.delete(id);
          }
        }
      }
      const records = [...open.values()];
      return {
        outcome: records.length ? 'awaitingAnswers' : 'recommendReady',
        records
      };
    };

    const reread = readFileSync(fresh.file, 'utf8');
    assert.equal(reread, expected);
    assert.equal(reread.split(disputedRows).length, 2);
    assert.equal(reread.split('**OQ-2**').length, 2);
    assert.equal(reread.split('Implementation plan.**').length, 2);
    assert.equal(reread.split('Implementation plan amendment.**').length, 2);
    assert.doesNotMatch(reread, /^- \*\*OQ-2\s*→/m);
    assert.match(reread, /inject a copy interruption/);
    const amended = exportFrom(fresh);
    assert.deepEqual(amended, {
      outcome: 'awaitingAnswers',
      records: [
        {
          version: 1,
          id: 'OQ-2',
          question: 'Which row survives a conflicting ID? (disputed)',
          options: [
            {
              id: 'a',
              text: 'keep the old row (worker 1: the source remains authoritative)'
            },
            {
              id: 'b',
              text: 'keep the new row (worker 2: the import may carry corrections)'
            }
          ],
          recommended: null,
          dependsOn: [],
          status: 'answerable',
          answer: null,
          target: {
            type: 'issue',
            ref: 'local:0001',
            revision: written.stdout.trim()
          }
        }
      ]
    });
    const unchanged = run(fresh.dir, ['stale-brief', fresh.dir, fresh.file]);
    assert.equal(unchanged.status, 0, unchanged.stderr);
    assert.equal(unchanged.stdout, 'none\n');
    assert.equal(readFileSync(fresh.file, 'utf8'), reread);
    assert.deepEqual(exportFrom(fresh), amended);

    const answer = `Decided (interview, ${fresh.day}):\n\n- **OQ-2 → a.** Keep the old row. Supersedes OQ-2.\n`;
    const answered = append(fresh, answer);
    assert.equal(answered.status, 0, answered.stderr);
    assert.equal(readFileSync(fresh.file, 'utf8'), `${expected}\n${answer}`);
    git(
      fresh.dir,
      'commit',
      '-qm',
      'docs: maintainer settles conflicting rows',
      '--',
      fresh.rel
    );
    assert.deepEqual(exportFrom(fresh), {
      outcome: 'recommendReady',
      records: []
    });
  });
});

describe('local: taking the claim back after the append commits the state alone', () => {
  const unclaim = (
    dir: string,
    after: string,
    file = join(dir, '.agents/issues/0001-a.md'),
    env: Record<string, string> = {}
  ) => {
    const done = run(
      dir,
      ['unclaim', dir, file, after, 'chore: refine 0001 done'],
      '',
      env
    );
    // Released is 0 and the hash; anything else names what a report has to say.
    assert.equal(done.status === 0, done.stdout !== '', done.stderr);
    return { ...done, stdout: done.stdout.trimEnd() };
  };

  it('the commit drops the state line, the append stays uncommitted, other staged work stays staged', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    writeFileSync(join(s.dir, 'other.txt'), 'staged\n');
    git(s.dir, 'add', 'other.txt');
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const result = unclaim(s.dir, after);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.equal(
      git(s.dir, 'show', 'HEAD:.agents/issues/0001-a.md'),
      '---\nnumber: 1\n---\n\nThe brief.'
    );
    assert.equal(
      readFileSync(s.file, 'utf8'),
      `---\nnumber: 1\n---\n\nThe brief.\n\n${decided(s.day)}\n`
    );
    assert.equal(
      git(s.dir, 'diff', '--name-only', 'HEAD^', 'HEAD'),
      '.agents/issues/0001-a.md'
    );
    assert.equal(git(s.dir, 'diff', '--cached', '--name-only'), 'other.txt');
    assert.equal(git(s.dir, 'diff', '--name-only'), '.agents/issues/0001-a.md');
    assert.equal(
      result.stdout,
      git(s.dir, 'hash-object', '--no-filters', s.file)
    );
  });

  it('a step that fails before the commit leaves the claim and the file as they were', () => {
    for (const [tool, call] of [
      ['mktemp', ''],
      ['cp', ''],
      ['awk', 'fm = 1'],
      ['tail', ''],
      ['wc', ''],
      ['git', 'ls-files'],
      ['git', 'ls-tree HEAD --'],
      ['git', 'hash-object'],
      ['git', 'cat-file blob']
    ] as const) {
      // Without a final newline, so the copies are cut to length too.
      const s = claimedStore({ body: '\nThe brief.' });
      const before = readFileSync(s.file, 'utf8');
      const after = git(s.dir, 'hash-object', '--no-filters', s.file);
      const result = unclaim(
        s.dir,
        after,
        undefined,
        broken(s.dir, tool, call)
      );
      assert.equal(result.status, 1, tool + call);
      assert.match(result.stderr, /still carries refining/, tool + call);
      assert.equal(git(s.dir, 'rev-parse', 'HEAD'), s.claim, tool + call);
      assert.equal(readFileSync(s.file, 'utf8'), before, tool + call);
    }
  });

  it('the hash printed is of the file it wrote, not of a later edit', () => {
    const s = claimedStore();
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const edit = `real "$@" || exit; printf 'A maintainer’s line.\\n' >> '${s.file}'; exit 0`;
    const result = unclaim(
      s.dir,
      after,
      undefined,
      broken(s.dir, 'mv', s.file, edit)
    );
    assert.equal(result.status, 0, result.stderr);
    const written = spawnSync('git', ['hash-object', '--stdin'], {
      input: '---\nnumber: 1\n---\n\nThe brief.\n',
      encoding: 'utf8'
    }).stdout.trim();
    assert.equal(result.stdout, written);
  });

  it('a commit that landed although git reported a failure is not called a standing claim', () => {
    const s = claimedStore();
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const result = unclaim(
      s.dir,
      after,
      undefined,
      broken(s.dir, 'git', 'commit -q', 'real "$@"; exit 128')
    );
    assert.equal(result.status, 0, result.stderr);
    assert.doesNotMatch(git(s.dir, 'show', `HEAD:${s.rel}`), /refining/);
  });

  it('a file that moved since the read-back is left as it is', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    appendFileSync(s.file, 'A maintainer’s line.\n');
    const result = unclaim(s.dir, after);
    assert.notEqual(result.stderr, '');
    assert.equal(git(s.dir, 'rev-parse', 'HEAD'), s.claim);
    assert.match(readFileSync(s.file, 'utf8'), /state: 'refining'/);
  });
  it('a staged draft of the issue stops the release before anything is written', () => {
    const s = claimedStore();
    writeFileSync(
      s.file,
      `---\nnumber: 1\nstate: 'refining'\n---\n\nA staged draft.\n`
    );
    git(s.dir, 'add', '.agents/issues/0001-a.md');
    const staged = git(s.dir, 'ls-files', '-s', '.agents/issues/0001-a.md');
    writeFileSync(
      s.file,
      `---\nnumber: 1\nstate: 'refining'\n---\n\nThe brief.\n\n${decided(s.day)}\n`
    );
    const before = readFileSync(s.file, 'utf8');
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const result = unclaim(s.dir, after);
    assert.notEqual(result.stderr, '');
    assert.equal(result.stdout, '');
    assert.equal(git(s.dir, 'rev-parse', 'HEAD'), s.claim);
    assert.equal(
      git(s.dir, 'ls-files', '-s', '.agents/issues/0001-a.md'),
      staged
    );
    assert.equal(readFileSync(s.file, 'utf8'), before);
  });

  it('an edit saved while the commit runs is kept', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    writeFileSync(
      join(s.dir, '.git/hooks/pre-commit'),
      `#!/bin/sh\nprintf 'A maintainer’s line.\\n' >> '${s.file}'\n`,
      { mode: 0o755 }
    );
    const result = unclaim(s.dir, after);
    assert.notEqual(result.stderr, '');
    assert.equal(result.stdout, '');
    assert.match(readFileSync(s.file, 'utf8'), /A maintainer’s line\.\n$/);
  });

  it('a stopped release leaves a sibling file of the same name alone', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    appendFileSync(s.file, 'A maintainer’s line.\n');
    writeFileSync(`${s.file}.unclaim`, 'A saved draft.\n');
    const result = unclaim(s.dir, after);
    assert.notEqual(result.stderr, '');
    assert.equal(readFileSync(`${s.file}.unclaim`, 'utf8'), 'A saved draft.\n');
    assert.deepEqual(readdirSync(join(s.dir, '.agents/issues')).sort(), [
      '0001-a.md',
      '0001-a.md.unclaim'
    ]);
  });

  it('a released claim leaves no file of its own beside the issue', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const result = unclaim(s.dir, after);
    assert.equal(result.stderr, '');
    assert.deepEqual(readdirSync(join(s.dir, '.agents/issues')), ['0001-a.md']);
  });

  it('a staged mode change stops the release before anything is written', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    git(
      s.dir,
      'update-index',
      '--cacheinfo',
      `100755,${git(s.dir, 'rev-parse', 'HEAD:.agents/issues/0001-a.md')},.agents/issues/0001-a.md`
    );
    const staged = git(s.dir, 'ls-files', '-s', '.agents/issues/0001-a.md');
    const before = readFileSync(s.file, 'utf8');
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const result = unclaim(s.dir, after);
    assert.notEqual(result.stderr, '');
    assert.equal(result.stdout, '');
    assert.equal(git(s.dir, 'rev-parse', 'HEAD'), s.claim);
    assert.equal(
      git(s.dir, 'ls-files', '-s', '.agents/issues/0001-a.md'),
      staged
    );
    assert.equal(readFileSync(s.file, 'utf8'), before);
  });

  it('the working copy keeps its permissions', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    chmodSync(s.file, 0o600);
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const result = unclaim(s.dir, after);
    assert.equal(result.stderr, '');
    assert.notEqual(result.stdout, '');
    assert.equal(statSync(s.file).mode & 0o777, 0o600);
  });

  it('a body with no final newline keeps it missing, so the commit changes the state alone', () => {
    const s = claimedStore({ body: '\nThe brief.' });
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const result = unclaim(s.dir, after);
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stderr, '');
    assert.equal(
      raw(s.dir, 'show', 'HEAD:.agents/issues/0001-a.md'),
      '---\nnumber: 1\n---\n\nThe brief.'
    );
    assert.equal(
      git(s.dir, 'diff', '--numstat', 'HEAD^', 'HEAD'),
      '0\t1\t.agents/issues/0001-a.md'
    );
  });
  it('a mode changed while the commit runs is kept', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    chmodSync(s.file, 0o644);
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    writeFileSync(
      join(s.dir, '.git/hooks/pre-commit'),
      `#!/bin/sh\nchmod 755 '${s.file}'\n`,
      { mode: 0o755 }
    );
    const result = unclaim(s.dir, after);
    assert.notEqual(result.stderr, '');
    assert.equal(result.stdout, '');
    assert.equal(statSync(s.file).mode & 0o777, 0o755);
  });

  it('a store whose path git would quote is released like any other', () => {
    const s = claimedStore({ store: 'Vorgänge' });
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const result = unclaim(s.dir, after, s.file);
    assert.equal(result.stderr, '');
    assert.equal(
      raw(s.dir, 'show', `HEAD:${s.rel}`),
      '---\nnumber: 1\n---\n\nThe brief.\n'
    );
    assert.equal(
      result.stdout,
      git(s.dir, 'hash-object', '--no-filters', s.file)
    );
  });

  it('a store path holding pathspec characters releases its own issue, not the one it globs', () => {
    const s = claimedStore({
      store: 'issues[1]',
      sibling: 'issues1/0001-a.md'
    });
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    const after = git(s.dir, 'hash-object', '--no-filters', s.file);
    const result = unclaim(s.dir, after, s.file);
    assert.equal(result.stderr, '');
    assert.equal(
      raw(s.dir, 'show', `HEAD:${s.rel}`),
      '---\nnumber: 1\n---\n\nThe brief.\n'
    );
    assert.equal(git(s.dir, 'diff', '--name-only', 'HEAD^', 'HEAD'), s.rel);
    assert.equal(
      readFileSync(s.file, 'utf8'),
      `---\nnumber: 1\n---\n\nThe brief.\n\n${decided(s.day)}\n`
    );
    assert.equal(
      result.stdout,
      git(s.dir, 'hash-object', '--no-filters', s.file)
    );
  });
});

describe('local: a stale claim is read against the revision the claim committed', () => {
  const judge = (dir: string, file = join(dir, '.agents/issues/0001-a.md')) => {
    const done = run(dir, ['stale-brief', dir, file]);
    assert.equal(done.status, 0, done.stderr);
    const [stdout, hash] = done.stdout.trimEnd().split(' ');
    // The revision a stored brief was found in, and none beside another answer.
    assert.equal(
      hash,
      stdout === 'stored'
        ? git(dir, 'hash-object', '--no-filters', file)
        : undefined
    );
    return { ...done, stdout, hash };
  };

  it('a claim is taken back only from the revision its brief was found in', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    const { hash = '' } = judge(s.dir);
    const release = () =>
      run(s.dir, ['unclaim', s.dir, s.file, hash, 'chore: refine 0001 done']);
    const stored = readFileSync(s.file, 'utf8');
    appendFileSync(s.file, 'A maintainer’s line.\n');
    assert.equal(release().status, 1);
    assert.equal(git(s.dir, 'rev-parse', 'HEAD'), s.claim);
    writeFileSync(s.file, stored);
    assert.equal(release().status, 0);
  });

  it('the hash is of the text that was judged, not of an edit saved meanwhile', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    const judged = git(s.dir, 'hash-object', '--no-filters', s.file);
    for (const tool of ['awk', 'cmp', 'tail']) {
      const before = readFileSync(s.file, 'utf8');
      const done = run(
        s.dir,
        ['stale-brief', s.dir, s.file],
        '',
        broken(
          s.dir,
          tool,
          tool === 'awk' ? 'exit substr' : '',
          `echo x >> '${s.file}'`
        )
      );
      assert.equal(done.stdout, `stored ${judged}\n`, tool);
      writeFileSync(s.file, before);
    }
  });

  it('a step that fails is no answer', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    for (const [tool, call = ''] of [
      ['mktemp'],
      ['cp'],
      ['awk'],
      ['cmp'],
      ['grep'],
      ['head'],
      ['tail'],
      ['wc'],
      ['git', 'ls-files'],
      ['git', 'log'],
      ['git', 'diff-tree'],
      ['git', 'cat-file'],
      ['git', 'hash-object']
    ] as const) {
      const done = run(
        s.dir,
        ['stale-brief', s.dir, s.file],
        '',
        broken(s.dir, tool, call, 'exit 2')
      );
      assert.equal(done.status, 1, `${tool} ${call}: ${done.stdout}`);
      assert.equal(done.stdout, '', tool + call);
    }
    const gone = { TMPDIR: join(s.dir, 'none') };
    const done = run(s.dir, ['stale-brief', s.dir, s.file], '', gone);
    assert.equal(done.status, 1);
    assert.equal(done.stdout, '');
  });

  it('the file as the claim left it: no brief was stored', () => {
    const s = claimedStore();
    assert.equal(judge(s.dir).stdout, 'none');
  });

  it('local hold: a crashed claim waits for release and then resumes', () => {
    const s = holdStore();
    s.commit(s.held);
    assert.equal(judge(s.dir).stdout, 'held');
    s.commit(s.original);
    assert.equal(judge(s.dir).stdout, 'none');
  });

  it('whole blocks appended after the claim: the crashed pass stored its brief', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day)}\n\n${questions(s.day)}\n`);
    assert.equal(judge(s.dir).stdout, 'stored');
  });

  it('a consensus pass’s whole blocks: the crashed pass stored its brief', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\n${consensusDecided(s.day)}\n\n${consensusQuestions(s.day)}\n`
    );
    assert.equal(judge(s.dir).stdout, 'stored');
  });

  it('a consensus question cut off after its first option is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (consensus refine-issue pass, ${s.day}):\n\n- **OQ-1** — Skip a bad row or reject the file? (disputed)\n  - **a** — skip the row (worker 1: partial data is useful)\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('an open-on-both-sides question without its Found line is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (consensus refine-issue pass, ${s.day}):\n\n- **OQ-1** — Which encodings? (open on both sides)\n  - **a** — UTF-8 only\n  - **b** — UTF-8 and Latin-1\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('an autonomous question ending in a consensus marker still keeps its recommended option', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (autonomous refine-issue pass, ${s.day}):\n\n- **OQ-1** — Is the rule disputed? (disputed)\n  - **a** (recommended) — yes\n  - **b** — no\n`
    );
    assert.equal(judge(s.dir).stdout, 'stored');
  });

  it('an autonomous question ending in a consensus marker without a recommendation is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (autonomous refine-issue pass, ${s.day}):\n\n- **OQ-1** — Is the rule disputed? (disputed)\n  - **a** — yes\n  - **b** — no\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('an autonomous question carries what was ruled out on its own line, never on a Found line', () => {
    const note = 'The storage rule excludes keeping a bad row.';
    const inline = claimedStore();
    appendFileSync(
      inline.file,
      `\n${questions(inline.day).replace('the file?', `the file? ${note}`)}\n`
    );
    assert.equal(judge(inline.dir).stdout, 'stored');
    const separate = claimedStore();
    appendFileSync(
      separate.file,
      `\n${questions(separate.day)}\n  - Found: ${note}\n`
    );
    assert.equal(judge(separate.dir).stdout, 'human');
  });

  it('a consensus question without its marker is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (consensus refine-issue pass, ${s.day}):\n\n- **OQ-1** — Skip a bad row or reject the file?\n  - **a** (recommended) — skip the row\n  - **b** — reject the file\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a consensus question that recommends an option is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (consensus refine-issue pass, ${s.day}):\n\n- **OQ-1** — Skip a bad row or reject the file? (disputed)\n  - **a** (recommended) — skip the row\n  - **b** — reject the file\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a question cut off before its recommended option is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (autonomous refine-issue pass, ${s.day}):\n\n- **OQ-1** — Skip a bad row or reject the file?\n  - **a** — reject the file\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a block cut off mid-line is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided(s.day).slice(0, -10)}`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a change above the claim revision leaves the claim for a human', () => {
    const s = claimedStore();
    writeFileSync(
      s.file,
      `---\nnumber: 1\nstate: 'refining'\n---\n\nThe brief, edited.\n\n${decided(s.day)}\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a block dated before the claim is not the claiming pass’s', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${decided('2001-01-01')}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a file whose last commit is not a refining claim leaves it for a human', () => {
    const s = claimedStore({ claimed: "number: 1\nstate: 'approved'" });
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });
  it('a body edit committed behind the claim is not the claim', () => {
    const s = claimedStore();
    writeFileSync(
      s.file,
      `---\nnumber: 1\nstate: 'refining'\n---\n\nThe brief, edited.\n`
    );
    git(s.dir, 'commit', '-q', '-am', 'docs: edit 0001');
    assert.equal(judge(s.dir).stdout, 'human');
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a commit that wrote refining and also changed the body is not a claim', () => {
    const s = claimedStore();
    writeFileSync(s.file, `---\nnumber: 1\n---\n\nThe brief.\n`);
    git(s.dir, 'commit', '-q', '-am', 'chore: take the claim back');
    writeFileSync(
      s.file,
      `---\nnumber: 1\nstate: 'refining'\n---\n\nAnother brief.\n`
    );
    git(s.dir, 'commit', '-q', '-am', 'chore: claim 0001');
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a claim that also added trailing blank lines is not a claim', () => {
    const s = claimedStore();
    writeFileSync(s.file, `---\nnumber: 1\n---\n\nThe brief.\n`);
    git(s.dir, 'commit', '-q', '-am', 'chore: take the claim back');
    writeFileSync(
      s.file,
      `---\nnumber: 1\nstate: 'refining'\n---\n\nThe brief.\n\n\n`
    );
    git(s.dir, 'commit', '-q', '-am', 'chore: claim 0001');
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a claim that also added the missing final newline is not a claim', () => {
    const s = claimedStore({ body: '\nThe brief.' });
    writeFileSync(s.file, `---\nnumber: 1\n---\n\nThe brief.`);
    git(s.dir, 'commit', '-q', '-am', 'chore: take the claim back');
    writeFileSync(
      s.file,
      `---\nnumber: 1\nstate: 'refining'\n---\n\nThe brief.\n`
    );
    git(s.dir, 'commit', '-q', '-am', 'chore: claim 0001');
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a decision entry without its text is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nDecided (autonomous refine-issue pass, ${s.day}, agent-decided):\n\n- \n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('an empty question with empty options is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (autonomous refine-issue pass, ${s.day}):\n\n- \n  - (recommended)\n  - \n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a question without its id or option letters is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (autonomous refine-issue pass, ${s.day}):\n\n- Skip a bad row or reject the file?\n  - (recommended) — skip the row\n  - reject the file\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a CRLF checkout is compared in its own bytes', () => {
    const s = claimedStore({ attributes: '*.md text eol=crlf\n' });
    assert.match(readFileSync(s.file, 'utf8'), /\r\n/);
    assert.equal(judge(s.dir).stdout, 'none');
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    assert.equal(judge(s.dir).stdout, 'stored');
  });

  it('a CRLF block appended to a CRLF checkout is a whole block', () => {
    const s = claimedStore({ attributes: '*.md text eol=crlf\n' });
    appendFileSync(
      s.file,
      `\r\n${questions(s.day)}\r\n`.replace(/(?<!\r)\n/g, '\r\n')
    );
    assert.equal(judge(s.dir).stdout, 'stored');
  });

  it('a claim that moved an approved issue out of its approved state is not a claim', () => {
    const s = claimedStore({ filed: "number: 1\nstate: 'approved'" });
    assert.equal(judge(s.dir).stdout, 'human');
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a claim commit that also changed another file is not a claim', () => {
    const s = claimedStore({ alongside: 'unrelated.txt' });
    assert.equal(judge(s.dir).stdout, 'human');
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  for (const mode of ['100755', '120000']) {
    it(`a claim commit that also changed the file’s mode to ${mode} is not a claim`, () => {
      const s = claimedStore();
      const blob = git(s.dir, 'rev-parse', `HEAD:${s.rel}`);
      git(s.dir, 'update-index', '--cacheinfo', `${mode},${blob},${s.rel}`);
      git(s.dir, 'commit', '-q', '--amend', '-m', 'chore: claim 0001');
      assert.equal(judge(s.dir).stdout, 'human');
      appendFileSync(s.file, `\n${decided(s.day)}\n`);
      assert.equal(judge(s.dir).stdout, 'human');
    });
  }

  it('an issue file that was executable before the claim is judged like any other', () => {
    const s = claimedStore();
    git(s.dir, 'reset', '-q', '--hard', 'HEAD^');
    chmodSync(s.file, 0o755);
    git(s.dir, 'commit', '-q', '-am', 'chore: make 0001 executable');
    writeFileSync(
      s.file,
      `---\nnumber: 1\nstate: 'refining'\n---\n\nThe brief.\n`
    );
    git(s.dir, 'commit', '-q', '-am', 'chore: claim 0001');
    assert.equal(judge(s.dir).stdout, 'none');
  });

  it('a working copy whose permissions changed is still the claim’s revision', () => {
    const s = claimedStore();
    chmodSync(s.file, 0o755);
    assert.equal(judge(s.dir).stdout, 'none');
  });

  it('a second pass claimed out of awaitingApproval is a claim', () => {
    const s = claimedStore({ filed: 'number: 1\nstate: awaitingApproval' });
    assert.equal(judge(s.dir).stdout, 'none');
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    assert.equal(judge(s.dir).stdout, 'stored');
  });

  it('a claim that replaced an empty state in place is a claim', () => {
    const s = claimedStore({ filed: 'number: 1\nstate: null' });
    assert.equal(judge(s.dir).stdout, 'none');
  });

  it('a store whose path git would quote is judged like any other', () => {
    const s = claimedStore({ store: 'Vorgänge' });
    assert.equal(judge(s.dir, s.file).stdout, 'none');
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    assert.equal(judge(s.dir, s.file).stdout, 'stored');
  });

  it('a store path holding pathspec characters is judged on its own issue, not the one it globs', () => {
    const s = claimedStore({
      store: 'issues[1]',
      sibling: 'issues1/0001-a.md'
    });
    assert.equal(judge(s.dir, s.file).stdout, 'none');
    writeFileSync(join(s.dir, 'issues1/0001-a.md'), 'Edited since.\n');
    git(s.dir, 'commit', '-q', '-am', 'docs: edit the other store');
    assert.equal(judge(s.dir, s.file).stdout, 'none');
    appendFileSync(s.file, `\n${decided(s.day)}\n`);
    assert.equal(judge(s.dir, s.file).stdout, 'stored');
  });

  it('an option whose text is only whitespace is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (autonomous refine-issue pass, ${s.day}):\n\n- **OQ-1** — Skip a bad row or reject the file?\n  - **a** (recommended) — skip the row\n  - **b** — \t\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a question whose text is only whitespace is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (autonomous refine-issue pass, ${s.day}):\n\n- **OQ-1** — \t\n  - **a** (recommended) — skip the row\n  - **b** — reject the file\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('a disputed consensus question with no text before its marker is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (consensus refine-issue pass, ${s.day}):\n\n- **OQ-1** — (disputed)\n  - **a** — skip the row (worker 1: partial data is useful)\n  - **b** — reject the file (worker 2: a partial import half-updates the book)\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('an open-on-both-sides consensus question with no text before its marker is not a whole block', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\nOpen questions (consensus refine-issue pass, ${s.day}):\n\n- **OQ-1** — (open on both sides)\n  - **a** — UTF-8 only\n  - **b** — UTF-8 and Latin-1\n  - Found: the existing export writes UTF-8.\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  const asked = (id: string, letters = ['a', 'b']) =>
    `- **${id}** — Skip a bad row or reject the file?\n  - **${letters[0]}** (recommended) — skip the row\n  - **${letters[1]}** — reject the file`;
  const open = (day: string, ...entries: string[]) =>
    `Open questions (autonomous refine-issue pass, ${day}):\n\n${entries.join('\n')}`;

  it('two appended questions with one id leave the claim for a human', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${open(s.day, asked('OQ-1'), asked('OQ-1'))}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('one id in two appended blocks leaves the claim for a human', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\n${open(s.day, asked('OQ-1'))}\n\n${open(s.day, asked('OQ-1'))}\n`
    );
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('two options of one question with one letter leave the claim for a human', () => {
    const s = claimedStore();
    appendFileSync(s.file, `\n${open(s.day, asked('OQ-1', ['a', 'a']))}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('one letter under two questions is no reuse', () => {
    const s = claimedStore();
    appendFileSync(
      s.file,
      `\n${open(s.day, asked('OQ-1'), asked('OQ-2'), asked('OQ-12'))}\n`
    );
    assert.equal(judge(s.dir).stdout, 'stored');
  });

  it('an appended question reusing an id of the claimed body leaves the claim for a human', () => {
    const s = claimedStore({
      body: `\nThe brief.\n\n${open('2001-01-01', asked('OQ-1'))}\n`
    });
    assert.equal(judge(s.dir).stdout, 'none');
    appendFileSync(s.file, `\n${open(s.day, asked('OQ-1'))}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('an appended question continuing the claimed body’s ids is stored', () => {
    const s = claimedStore({
      body: `\nThe brief.\n\n${open('2001-01-01', asked('OQ-1'))}\n`
    });
    appendFileSync(s.file, `\n${open(s.day, asked('OQ-2'))}\n`);
    assert.equal(judge(s.dir).stdout, 'stored');
  });

  it('an id the claimed body already reused leaves the claim for a human', () => {
    for (const entries of [
      [asked('OQ-1'), asked('OQ-1')],
      [asked('OQ-1', ['a', 'a'])]
    ]) {
      const s = claimedStore({
        body: `\nThe brief.\n\n${open('2001-01-01', ...entries)}\n`
      });
      assert.equal(judge(s.dir).stdout, 'human');
      appendFileSync(s.file, `\n${decided(s.day)}\n`);
      assert.equal(judge(s.dir).stdout, 'human');
    }
  });

  it('a reused id in a CRLF checkout leaves the claim for a human', () => {
    const s = claimedStore({
      attributes: '*.md text eol=crlf\n',
      body: `\nThe brief.\n\n${open('2001-01-01', asked('OQ-1'))}\n`
    });
    appendFileSync(s.file, `\n${open(s.day, asked('OQ-1'))}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  it('an answer naming a question’s id is no second question', () => {
    const s = claimedStore({
      body: `\nThe brief.\n\n${open('2001-01-01', asked('OQ-1'), asked('OQ-2'))}\n\nDecided (2001-01-02):\n\n- **OQ-1 → a.** Skip the bad rows. Supersedes OQ-1.\n- **OQ-2** — option a. Supersedes OQ-2.\n`
    });
    assert.equal(judge(s.dir).stdout, 'none');
    appendFileSync(s.file, `\n${open(s.day, asked('OQ-3'))}\n`);
    assert.equal(judge(s.dir).stdout, 'stored');
  });

  for (const mention of [
    '- **OQ-1** was reserved for the format question.',
    '- **OQ-1** — the format question, dropped before it was asked.',
    '- **OQ-1** was reserved, with two drafts:\n  - **a** — skip the row\n  - **a** — skip it and log'
  ]) {
    it(`a bullet that only mentions an id is no question: ${mention.split('\n')[0]}`, () => {
      const s = claimedStore({
        body: `\nThe brief.\n\n## History\n\n${mention}\n`
      });
      assert.equal(judge(s.dir).stdout, 'none');
      appendFileSync(s.file, `\n${open(s.day, asked('OQ-1'))}\n`);
      assert.equal(judge(s.dir).stdout, 'stored');
      appendFileSync(s.file, `\n${open(s.day, asked('OQ-1'))}\n`);
      assert.equal(judge(s.dir).stdout, 'human');
    });
  }

  it('a question quoted in a code fence counts like any other', () => {
    const quoted = `\nThe brief.\n\n\`\`\`markdown\n${asked('OQ-1')}\n\`\`\`\n`;
    const s = claimedStore({ body: quoted });
    assert.equal(judge(s.dir).stdout, 'none');
    appendFileSync(s.file, `\n${open(s.day, asked('OQ-2'))}\n`);
    assert.equal(judge(s.dir).stdout, 'stored');
    appendFileSync(s.file, `\n${open(s.day, asked('OQ-1'))}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
    const twice = claimedStore({ body: `${quoted}${quoted}` });
    assert.equal(judge(twice.dir).stdout, 'human');
  });

  for (const [where, fence] of [
    ['opened on a bullet', '- ```sh\n  run\n  ```'],
    ['opened on a numbered item', '10. ```sh\n    run\n    ```'],
    ['under a bullet', '- Run:\n\n  ```sh\n  run\n  ```'],
    ['left open under a bullet', '- Run:\n\n  ```sh\n  run']
  ]) {
    it(`a list item’s fence ${where} hides no question after it`, () => {
      const s = claimedStore({
        body: `\nThe brief.\n\n${fence}\n\n${open('2001-01-01', asked('OQ-1'))}\n`
      });
      assert.equal(judge(s.dir).stdout, 'none');
      appendFileSync(s.file, `\n${open(s.day, asked('OQ-1'))}\n`);
      assert.equal(judge(s.dir).stdout, 'human');
    });
  }

  it('an indented fence with an unindented closer hides no question after it', () => {
    const s = claimedStore({
      body: `\nThe brief.\n\n  \`\`\`\nexample\n\`\`\`\n\n${open('2001-01-01', asked('OQ-1'))}\n`
    });
    assert.equal(judge(s.dir).stdout, 'none');
    appendFileSync(s.file, `\n${open(s.day, asked('OQ-1'))}\n`);
    assert.equal(judge(s.dir).stdout, 'human');
  });

  for (const [where, body] of [
    [
      'after two code blocks',
      `- \`\`\`sh\n  echo sample\n\n\`\`\`\nexample\n\`\`\`\n\n${open('2001-01-01', asked('OQ-1'))}`
    ],
    [
      'inside the second code block',
      `- \`\`\`sh\n  echo sample\n\n\`\`\`\n${open('2001-01-01', asked('OQ-1'))}\n\`\`\``
    ],
    [
      'after a quoted Decided header',
      `  \`\`\`\nDecided (2001-01-02):\n  \`\`\`\n\n${asked('OQ-1')}`
    ],
    [
      'with a code block before its options',
      belowFirstLine(asked('OQ-1'), '```\n1;2\n```')
    ],
    [
      'with a bullet in a code block before its options',
      belowFirstLine(asked('OQ-1'), '```\n- x\n```')
    ],
    [
      'with another bullet before its options',
      belowFirstLine(asked('OQ-1'), '- x')
    ]
  ]) {
    it(`an appended question reusing the id of one ${where} leaves the claim for a human`, () => {
      const s = claimedStore({ body: `\nThe brief.\n\n${body}\n` });
      assert.equal(judge(s.dir).stdout, 'none');
      appendFileSync(s.file, `\n${open(s.day, asked('OQ-1'))}\n`);
      assert.equal(judge(s.dir).stdout, 'human');
    });
  }

  for (const [where, between] of [
    ['a bullet in a code block', '```\n- x\n```'],
    ['another bullet', '- x']
  ]) {
    it(`two options of one question with one letter and ${where} between them leave the claim for a human`, () => {
      const s = claimedStore({
        body: `\nThe brief.\n\n${asked('OQ-1', ['a', 'a']).replace('\n  - **a** —', `\n${between}\n  - **a** —`)}\n`
      });
      assert.equal(judge(s.dir).stdout, 'human');
    });
  }

  it('an unrelated list with lettered options after a question counts as that question’s options', () => {
    const s = claimedStore({
      body: `\nThe brief.\n\n${open('2001-01-01', asked('OQ-1'))}\n\n## Formats\n\n- Drafts:\n  - **a** — CSV\n`
    });
    assert.equal(judge(s.dir).stdout, 'human');
  });
});

describe('the candidate list is the whole list or none', () => {
  /**
   * A forge CLI that answers the issue list, then exits with `status`: `gh` every page in one
   * call, `glab` the one asked for and `[]` past the last. A string is a page sent as it is.
   */
  const candidates = (
    tracker: 'github' | 'gitlab',
    pages: (unknown[] | string)[],
    {
      status = 0,
      labels = {} as Record<string, unknown>,
      enabled = false,
      triage = false
    } = {}
  ) => {
    const dir = mkdtempSync(join(tmpdir(), 'refine-candidates-'));
    dirs.push(dir);
    git(dir, 'init', '-q');
    writeFileSync(
      join(dir, '.tituskirch-skills.json'),
      JSON.stringify({ work: { labels, triage: { enabled } } })
    );
    git(dir, 'add', '.tituskirch-skills.json');
    git(
      dir,
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.invalid',
      'commit',
      '-qm',
      'config'
    );
    writeFileSync(join(dir, 'calls'), '');
    pages.forEach((page, i) =>
      writeFileSync(
        join(dir, `page-${i + 1}.json`),
        typeof page === 'string' ? page : JSON.stringify(page)
      )
    );
    const tool = tracker === 'github' ? 'gh' : 'glab';
    const target =
      tracker === 'github'
        ? 'github.com/octo/project'
        : 'gitlab.example.test/octo/project';
    git(dir, 'remote', 'add', 'origin', `https://${target}.git`);
    writeFileSync(
      join(dir, tool),
      `#!/bin/sh
${forgeIdentity(tracker, [target])}
echo "$*" >> "${dir}/calls"
case $0:$* in
*glab:*--paginate*) cat "${dir}"/page-*.json; exit ${status} ;;
*glab:*)
  f="${dir}/page-$(echo "$*" | sed 's/.*[?&]page=\\([0-9]*\\).*/\\1/').json"
  if [ -e "$f" ]; then exec cat "$f"; fi
  echo '[]'; exit ${status} ;;
esac
q=.
while [ $# -gt 0 ]; do [ "$1" != --jq ] || q=$2; shift; done
for f in "${dir}"/page-*.json; do [ -e "$f" ] && jq -c "$q" "$f"; done
exit ${status}
`
    );
    chmodSync(join(dir, tool), 0o755);
    const done = run(
      dir,
      ['candidates', tracker, ...(triage ? ['triage'] : [])],
      '',
      {
        PATH: `${dir}:${process.env.PATH}`
      }
    );
    return { ...done, calls: readFileSync(join(dir, 'calls'), 'utf8') };
  };
  const issue = (number: number, labels: string[] = [], pr = false) => ({
    number,
    title: `#${number}`,
    labels: labels.map((name) => ({ name })),
    created_at: '2026-12-01T00:00:00Z',
    ...(pr ? { pull_request: {} } : {})
  });
  const row = (iid: number, labels: string[] = []) => ({
    id: 9000 + iid,
    iid,
    title: `#${iid}`,
    labels,
    created_at: '2026-12-01T00:00:00Z'
  });
  const numbers = (out: { status: number | null; stdout: string }) => {
    assert.equal(out.status, 0);
    return JSON.parse(out.stdout).map((i: { number: number }) => i.number);
  };

  it('triage pages include waiting replies and exclude active or conflicting states', () => {
    const pages = [
      [issue(1, ['needs triage']), issue(2, ['ai: triaging'])],
      [
        issue(3, ['ai: awaiting decision']),
        issue(4, ['needs more information']),
        issue(5, ['ai: hold', 'needs triage'])
      ],
      [
        issue(6, ['ai: needs refinement']),
        issue(7, ['ai: approved', 'needs triage']),
        issue(8, ['needs triage', 'ai: awaiting decision'])
      ]
    ];
    assert.deepEqual(
      numbers(candidates('github', pages, { enabled: true, triage: true })),
      [1, 3, 4, 6]
    );
    assert.deepEqual(
      numbers(candidates('github', pages, { enabled: false, triage: true })),
      []
    );
  });

  it('routed refinement prefilters every page and disabled intake keeps the original marker', () => {
    const pages = [
      [issue(1, ['needs triage']), issue(2)],
      [
        issue(3, ['AI: NEEDS REFINEMENT']),
        issue(4, ['ai: needs refinement', 'ai: approved']),
        issue(5, ['ai: awaiting decision', 'ai: needs refinement']),
        issue(6, ['ai: hold', 'ai: needs refinement'])
      ]
    ];
    assert.deepEqual(
      numbers(candidates('github', pages, { enabled: true })),
      [3]
    );
    assert.deepEqual(
      numbers(candidates('github', pages, { enabled: false })),
      [1, 2, 3, 5, 6]
    );
    assert.deepEqual(
      numbers(
        candidates('github', pages, {
          enabled: true,
          labels: { needsRefinement: false }
        })
      ),
      []
    );
  });

  it('reads every page and drops pull requests and the lifecycle', () => {
    const out = candidates('github', [
      [issue(1, ['needs triage']), issue(2, ['ai: approved'])],
      [issue(3, [], true), issue(4)]
    ]);
    assert.deepEqual(numbers(out), [1, 4]);
    assert.match(
      out.calls,
      /issues\?state=open&per_page=100 --hostname github\.com --paginate/
    );
    assert.deepEqual(JSON.parse(out.stdout)[0], {
      number: 1,
      title: '#1',
      labels: ['needs triage'],
      createdAt: '2026-12-01T00:00:00Z'
    });
  });

  it('GitLab: the same over its own endpoint, by iid', () => {
    const out = candidates('gitlab', [
      [row(1), row(2, ['ai: blocked'])],
      [row(4, ['bug'])]
    ]);
    assert.deepEqual(numbers(out), [1, 4]);
    assert.match(out.calls, /issues\?state=opened&per_page=100/);
    assert.deepEqual(JSON.parse(out.stdout)[1], {
      number: 4,
      title: '#4',
      labels: ['bug'],
      createdAt: '2026-12-01T00:00:00Z'
    });
  });

  it('excludes every state the config enables, and none it switched off', () => {
    const all = {
      approved: 'ai: approved',
      implementing: 'ai: implementing',
      awaitingReview: 'ai: awaiting review',
      reviewing: 'ai: reviewing',
      changesRequested: 'ai: changes requested',
      escalated: 'ai: escalated',
      accepted: 'ai: accepted',
      blocked: 'ai: blocked',
      refining: 'ai: refining',
      awaitingApproval: 'ai: awaiting approval'
    };
    const names = Object.values(all);
    for (const [tracker, make] of [
      ['github', issue],
      ['gitlab', row]
    ] as const) {
      const pages = [names.map((name, i) => make(i + 1, [name]))];
      assert.deepEqual(numbers(candidates(tracker, pages)), []);
      const off = Object.fromEntries(
        names.map((_, i) => [Object.keys(all)[i], false])
      );
      assert.deepEqual(
        numbers(candidates(tracker, pages, { labels: off })),
        names.map((_, i) => i + 1)
      );
    }
    // Neither the untriaged marker nor the repo scope is a state.
    assert.deepEqual(
      numbers(
        candidates(
          'github',
          [[issue(1, ['needs triage']), issue(2, ['repo: x'])]],
          {
            labels: { repo: 'repo: x' }
          }
        )
      ),
      [1, 2]
    );
  });

  it('matches a label as its tracker does: GitHub ignores case, GitLab does not', () => {
    const other = 'AI: BLOCKED';
    assert.deepEqual(
      numbers(candidates('github', [[issue(1, [other]), issue(2)]])),
      [2]
    );
    assert.deepEqual(
      numbers(candidates('gitlab', [[row(1, [other]), row(2)]])),
      [1, 2]
    );
  });

  it('holds custom lifecycle spellings before fetching a misleading candidate list', () => {
    const result = candidates('github', [[issue(1, ['stuck'])]], {
      labels: { blocked: 'stuck' }
    });
    assert.equal(result.status, 14);
    assert.equal(result.stdout, '');
    assert.equal(result.calls, '');
    assert.match(result.stderr, /work.labels.blocked/);
  });

  it('an empty backlog is an empty list', () => {
    assert.deepEqual(numbers(candidates('github', [[]])), []);
    assert.deepEqual(numbers(candidates('gitlab', [[]])), []);
  });

  it('a page that failed after the first yields no list', () => {
    for (const out of [
      candidates('github', [[issue(1)]], { status: 1 }),
      candidates('gitlab', [[row(1)]], { status: 1 })
    ]) {
      assert.notEqual(out.status, 0);
      assert.equal(out.stdout, '');
    }
  });

  it('GitLab: a page that came back without a list yields no list', () => {
    for (const page of [
      '',
      '\n',
      '<html>',
      '{"message":"x"}',
      'null',
      '[] []'
    ]) {
      const out = candidates('gitlab', [[row(1)], page, [row(3)]]);
      assert.notEqual(out.status, 0, page);
      assert.equal(out.stdout, '', page);
    }
  });
});

describe('the attended write is printed behind a re-read that has to succeed', () => {
  const trackers = {
    github: { tool: 'gh', view: 'issue view', field: 'body' },
    gitlab: { tool: 'glab', view: 'issue view', field: 'description' }
  };
  /**
   * The tracker file's printed block, run from a foreign repo. `answer` is what the forge CLI
   * does on the re-read; a write leaves the bytes it was given in `sent`.
   */
  const write = (
    tracker: keyof typeof trackers,
    {
      read = '',
      preview = `${read}\nDecided:\n\n\n` as string | null,
      number = 7
    } = {},
    answer = '',
    env: Record<string, string> = {}
  ) => {
    const { tool, view } = trackers[tracker];
    const webUrl = 'https://code.example.test:8443/group/kit';
    const qualified = 'ghe.example.test/octo/kit';
    const target = tracker === 'github' ? qualified : webUrl;
    const text = readFileSync(join(skill, `trackers/${tracker}.md`), 'utf8');
    const block = [...text.matchAll(/^```sh\n([\s\S]*?)^```$/gm)]
      .map((m) => m[1] ?? '')
      .filter((code) => code.includes('"$read"'));
    assert.equal(block.length, 1, tracker);
    const dir = mkdtempSync(join(tmpdir(), 'refine-write-'));
    dirs.push(dir);
    git(dir, 'init', '-q');
    writeFileSync(join(dir, 'read'), read);
    if (preview !== null) writeFileSync(join(dir, 'new'), preview);
    mkdirSync(join(dir, 'bin'));
    writeFileSync(
      join(dir, 'bin', tool),
      `#!/bin/sh
case "$*" in '${view} --repo ${target} ${number} '*) ${answer}
exit ;; esac
for last; do :; done
case "$*" in
'issue edit --repo ${qualified} ${number} --body-file '*) cp "$last" '${dir}/sent' ;;
'api --hostname code.example.test:8443 --method PUT projects/group%2Fkit/issues/${number} --field description=@'*) cp "\${last#description=@}" '${dir}/sent' ;;
*) echo "unexpected call: $*" >&2; touch '${dir}/sent'; exit 1 ;;
esac
`,
      { mode: 0o755 }
    );
    const done = spawnSync(
      'sh',
      ['-c', `n=${number} read='${dir}/read' new='${dir}/new'\n${block[0]}`],
      {
        cwd: dir,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
          GH_REPO: 'github.com/other/default',
          GITLAB_HOST: 'other.example.test',
          qualified,
          webUrl,
          host: 'code.example.test:8443',
          project: 'group%2Fkit',
          ...env
        }
      }
    );
    const sent = readdirSync(dir).includes('sent')
      ? readFileSync(join(dir, 'sent'), 'utf8')
      : null;
    return { ...done, sent };
  };
  const json = (value: unknown) =>
    `cat <<'JSON'\n${JSON.stringify(value)}\nJSON`;

  for (const tracker of ['github', 'gitlab'] as const) {
    const { field } = trackers[tracker];

    it(`${tracker}: an unmoved body is replaced by the preview, byte for byte`, () => {
      for (const read of ['', 'A.', 'A.\r\n\n']) {
        const done = write(tracker, { read }, json({ [field]: read }));
        assert.equal(done.status, 0, done.stderr);
        assert.equal(done.sent, `${read}\nDecided:\n\n\n`);
      }
    });

    it(`${tracker}: a re-read that failed writes nothing, also over an empty body`, () => {
      for (const answer of [
        'exit 1',
        `${json({ [field]: '' })}\nexit 1`,
        ':',
        json({ [field]: null }),
        json({ error: { message: 'x' } }),
        `printf '{"${field}":""'`
      ]) {
        const done = write(tracker, {}, answer);
        assert.notEqual(done.status, 0, answer);
        assert.equal(done.sent, null, answer);
        assert.match(done.stderr, /nothing written/, answer);
      }
      const done = write(tracker, {}, json({ [field]: '' }), {
        TMPDIR: '/nonexistent'
      });
      assert.notEqual(done.status, 0);
      assert.equal(done.sent, null);
    });

    it(`${tracker}: a body that moved, by a last newline too, is left as it is`, () => {
      for (const now of ['A.\n', 'B.', '']) {
        const done = write(tracker, { read: 'A.' }, json({ [field]: now }));
        assert.notEqual(done.status, 0, now);
        assert.equal(done.sent, null, now);
        assert.match(done.stderr, /nothing written/);
      }
    });

    it(`${tracker}: a preview that cannot be read is no write`, () => {
      const done = write(tracker, { preview: null }, json({ [field]: '' }));
      assert.notEqual(done.status, 0);
      assert.equal(done.sent, null);
    });
  }

  it('a stale shared-answer target leaves the confirmed sibling intact', () => {
    const first =
      'Report downloads.\n\nOpen questions\n\n- OQ-1. Export format?';
    const second =
      'Report archives.\n\nOpen questions\n\n- OQ-3. Export format?';
    const firstPreview = `${first}\n\nDecided\n\n- OQ-1. CSV.\n`;
    const secondPreview = `${second}\n\nDecided\n\n- OQ-3. CSV.\n`;
    const recorded = write(
      'github',
      { read: first, preview: firstPreview },
      json({ body: first })
    );
    assert.equal(recorded.status, 0, recorded.stderr);
    assert.equal(recorded.sent, firstPreview);

    const edited = `${second}\n\nThe archive now needs nested records.`;
    const pending = write(
      'github',
      { read: second, preview: secondPreview, number: 8 },
      json({ body: edited })
    );
    assert.notEqual(pending.status, 0);
    assert.equal(pending.sent, null);
    assert.match(pending.stderr, /nothing written/);
  });
});

describe('local: a printed block stops where its read fails', () => {
  const local = readFileSync(join(skill, 'trackers/local.md'), 'utf8');
  /** Run the selected blocks in order, then inspect their result. */
  const block = (
    s: ReturnType<typeof claimedStore>,
    parts: string[],
    then: string,
    env: Record<string, string> = {}
  ) => {
    const printed = [...local.matchAll(/^```sh\n([\s\S]*?)^```$/gm)].map(
      (m) => m[1] ?? ''
    );
    const code = parts
      .map((part) => {
        const matches = printed.filter((text) => text.includes(part));
        assert.equal(matches.length, 1, part);
        return matches[0];
      })
      .join('\n');
    return spawnSync(
      'sh',
      [
        '-c',
        `skill='${skill}' main='${s.dir}' f='${s.file}' snapshot='${s.file}' block='Decided:\n\n'\n${code}\n${then}`
      ],
      {
        cwd: s.dir,
        encoding: 'utf8',
        env: { ...process.env, ...checkoutRuntime(skill), ...env }
      }
    );
  };

  it('when the issue was filed: a history that cannot be read is not “never committed”', () => {
    const s = claimedStore();
    const then = 'echo "since=$since"';
    assert.match(block(s, ['since='], then).stdout, /^since=\d{4}-/);
    const failed = block(s, ['since='], then, broken(s.dir, 'git', 'log'));
    assert.notEqual(failed.status, 0);
    assert.equal(failed.stdout, '');
    const untracked = { ...s, file: join(s.dir, '.agents/issues/0002-b.md') };
    writeFileSync(untracked.file, 'B.\n');
    assert.equal(block(untracked, ['since='], then).stdout, 'since=\n');
  });

  it('the append: the block’s bytes, its hash, and nothing after a failed read', () => {
    const s = claimedStore();
    const before = readFileSync(s.file, 'utf8');
    const then = 'echo "$after"';
    const parts = ['read=$(', 'after=$('];
    const failed = block(s, parts, then, broken(s.dir, 'git', 'hash-object'));
    assert.notEqual(failed.status, 0);
    assert.equal(failed.stdout, '');
    assert.equal(readFileSync(s.file, 'utf8'), before);
    const done = block(s, parts, then);
    assert.equal(done.status, 0, done.stderr);
    assert.equal(readFileSync(s.file, 'utf8'), `${before}\nDecided:\n\n\n`);
    assert.equal(
      done.stdout.trim(),
      git(s.dir, 'hash-object', '--no-filters', s.file)
    );
  });
});

// A saved append can be valid even when only the body half of publication landed.
describe('publishing a saved refinement', () => {
  const marker = 'needs triage';
  const inbox = 'ai: awaiting approval';
  const original = { title: 'Feature', body: 'Original', revision: 'r1' };
  const proposal = {
    original,
    append: '\n\nPlan\nOQ-1?',
    decisions: '\n\nDecided OQ-1: A',
    confirmed: true,
    held: false,
    ready: true,
    authorized: true,
    open: [],
    marker,
    inbox,
    labels: ['feature', marker],
    live: original,
    opening: null,
    state: null,
    phase: 'publish',
    key: 'issue',
    revision: 'base',
    proposal: 'hash'
  };
  function plan(input: object) {
    const source = readFileSync(join(skill, 'REFERENCE.md'), 'utf8');
    const filter = source
      .split('<!-- publication -->')[1]
      ?.split('```jq')[1]
      ?.split('```')[0];
    assert.ok(filter);
    const result = spawnSync('jq', ['-ce', filter], {
      input: JSON.stringify(input),
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  }

  const workflow = readFileSync(join(skill, 'SKILL.md'), 'utf8');
  function enter(section: string, input: object) {
    const filter = section
      .split('<!-- refinement-entry -->')[1]
      ?.split('```jq')[1]
      ?.split('```')[0];
    assert.ok(filter, 'handoff did not reach a publication entry');
    const result = spawnSync('jq', ['-er', filter], {
      input: JSON.stringify(input),
      encoding: 'utf8'
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }

  it('publishes a second pass in its original approval inbox without relabeling', () => {
    const draft = {
      ...proposal,
      saved: true,
      refining: 'ai: refining',
      decisions: '',
      append: '\n\nPlan',
      opening: inbox,
      state: inbox,
      labels: [inbox, 'feature']
    };
    const publish = (input: object) =>
      plan({ ...input, phase: enter(workflow, input) });
    const body = publish(draft);
    assert.deepEqual(body, { body: 'Original\n\nPlan' });
    const live = { ...original, ...body, revision: 'r2' };
    assert.deepEqual(publish({ ...draft, live, successor: true }), {});
    for (const change of [
      { opening: null },
      { state: null, labels: ['feature'] },
      { labels: ['feature'] },
      { open: ['OQ-2'] }
    ]) {
      assert.deepEqual(publish({ ...draft, ...change }), {});
    }
    for (const state of ['ai: approved', 'ai: implementing', 'ai: reviewing']) {
      assert.deepEqual(
        publish({ ...draft, opening: state, state, labels: [state] }),
        {}
      );
    }
  });

  it('routes direct question-free publication and retry before an enabled claim', () => {
    const intake = workflow.split('### 4.')[0] ?? '';
    const draft = {
      ...proposal,
      decisions: '',
      append: '\n\nPlan',
      refining: 'ai: refining'
    };
    const route = (live: typeof original, saved = true) =>
      enter(intake, { ...draft, live, saved });
    assert.equal(route(original, false), 'claim');
    const first = plan({ ...draft, phase: route(original) });
    assert.deepEqual(first, { body: 'Original\n\nPlan' });
    const live = { ...original, ...first, revision: 'r2' };
    // A refused label write leaves the published body and intake labels in place.
    const retry = plan({ ...draft, live, successor: true, phase: route(live) });
    assert.deepEqual(retry, { labels: ['feature', inbox] });
  });

  for (const file of ['SKILL.md', 'REFERENCE.md']) {
    it(`publishes the answered proposal through the handoff in decide/${file}`, () => {
      const caller = readFileSync(join(skill, '../decide', file), 'utf8');
      const step = caller.match(/`refine-issue` step (\d+)/)?.[1];
      const entry = workflow
        .split(/^### /m)
        .find((part) => part.startsWith(`${step}. `));
      const publish = (input: object) =>
        plan({ ...input, phase: enter(entry ?? '', input) });
      for (const opening of [null, inbox]) {
        const draft = {
          ...proposal,
          saved: true,
          refining: 'ai: refining',
          opening,
          state: opening,
          labels: opening ? ['feature', marker, inbox] : ['feature', marker]
        };
        assert.deepEqual(publish({ ...draft, open: ['OQ-2'] }), {});
        const body = publish(draft);
        assert.deepEqual(body, {
          body: 'Original\n\nPlan\nOQ-1?\n\nDecided OQ-1: A'
        });
        const live = { ...original, ...body, revision: 'r2' };
        const record = { ...draft, live, successor: true };
        const state = publish(record);
        assert.deepEqual(
          { ...state, labels: state.labels?.toSorted() },
          {
            labels: [inbox, 'feature']
          }
        );
        assert.deepEqual(publish({ ...record, ...state, state: inbox }), {});
      }
    });
  }

  it('repairs only the missing label change after either partial write', () => {
    const record = {
      ...proposal,
      saved: true,
      append: '\n\nPlan',
      decisions: '',
      live: { ...original, body: 'Original\n\nPlan', revision: 'r2' },
      successor: true
    };
    const phase = enter(workflow, record);
    for (const partial of [
      { state: inbox, labels: [inbox, 'urgent', marker, 'feature'] },
      { state: null, labels: ['urgent', 'feature'] }
    ]) {
      const retry = { ...record, ...partial, phase };
      assert.deepEqual(plan({ ...retry, confirmed: false }), {});
      assert.deepEqual(plan({ ...retry, successor: false }), {});
      assert.deepEqual(plan({ ...retry, ledger: {} }), {});
      const next = plan(retry);
      assert.deepEqual(
        { ...next, labels: next.labels?.toSorted() },
        {
          labels: [inbox, 'feature', 'urgent']
        }
      );
      assert.deepEqual(plan({ ...retry, ...next, state: inbox }), {});
    }
  });

  it('recovers a failed label write without repeating the body or answers', () => {
    const body = 'Original\n\nPlan\nOQ-1?\n\nDecided OQ-1: A';
    const writes = [];
    const publish = plan(proposal);
    assert.deepEqual(publish, { body });
    writes.push(publish);
    const retry = {
      ...proposal,
      phase: 'record',
      live: { ...original, ...publish, revision: 'r2' },
      successor: true
    };
    const labels = ['feature', inbox];
    const failed = plan(retry);
    assert.deepEqual(failed, { labels });
    // The tracker refused the label operation. A fresh read still shows intake.
    assert.deepEqual(plan({ ...retry, confirmed: false }), {});
    const recovered = plan(retry);
    writes.push(recovered);
    assert.deepEqual(writes, [{ body }, { labels }]);
    const entry = { revision: 'base', proposal: 'hash' };
    const other = { ...entry, proposal: 'new' };
    const done = {
      ...retry,
      ...recovered,
      state: inbox,
      recorded: 'r2',
      ledger: { issue: entry, other }
    };
    assert.deepEqual(plan(done), { ledger: { other } });
    assert.deepEqual(plan({ ...done, labels: [inbox, marker] }), {});
    assert.deepEqual(plan({ ...done, ledger: { issue: other } }), {});
    assert.deepEqual(plan({ ...done, ledger: { other } }), {});
  });

  it('reconciles an exact handoff after human approval without reopening the issue', () => {
    const approved = 'ai: approved';
    const entry = { revision: 'base', proposal: 'hash' };
    const other = { ...entry, proposal: 'another' };
    const live = {
      ...original,
      body: 'Original\n\nPlan\nOQ-1?\n\nDecided OQ-1: A',
      revision: 'r2'
    };
    const drain = {
      ...proposal,
      phase: 'record',
      live,
      successor: true,
      confirmed: false,
      state: approved,
      labels: ['feature', approved, 'urgent'],
      recorded: 'r2',
      ledger: { issue: entry, other }
    };
    assert.deepEqual(plan(drain), { ledger: { other } });
    for (const change of [
      { recorded: undefined },
      { recorded: 'r1' },
      { successor: false },
      { authorized: false },
      { held: true },
      { ready: false },
      { open: ['OQ-2'] },
      { live: { ...live, title: 'Edited' } },
      { live: { ...live, body: live.body + ' edit' } },
      { live: { ...live, revision: 'r3' } },
      { decisions: '\n\nDecided OQ-1: B' },
      { ledger: { issue: other } },
      { ledger: { issue: { ...entry, revision: 'newer' } } },
      { ledger: { other } }
    ]) {
      assert.deepEqual(plan({ ...drain, ...change }), {});
    }
    const { ledger, ...retry } = drain;
    assert.deepEqual(plan({ ...retry, confirmed: true }), {});
    assert.deepEqual(plan({ ...proposal, ledger }), {});
  });

  it('requires fresh confirmation and exact publication before changing state', () => {
    const draft = { ...proposal, decisions: '', append: '\n\nPlan' };
    const body = 'Original\n\nPlan';
    assert.deepEqual(plan(draft), { body });
    assert.deepEqual(plan({ ...draft, inbox: null }), { body });
    const unread = { title: original.title, revision: original.revision };
    assert.deepEqual(plan({ ...draft, original: unread, live: unread }), {});
    const record = {
      ...draft,
      phase: 'record',
      live: { ...original, body, revision: 'r2' },
      successor: true
    };
    assert.deepEqual(plan({ ...record, marker: null }), {
      labels: ['feature', marker, inbox]
    });
    for (const change of [
      { confirmed: false },
      { opening: undefined },
      { state: undefined },
      { labels: undefined },
      { decisions: undefined },
      { proposal: undefined },
      { append: '' },
      { open: ['OQ-1'] },
      { held: true },
      { ready: false },
      { authorized: false },
      { state: 'ai: approved' },
      { live: { ...original, body: 'edited' } },
      { live: { ...original, revision: 'undo' } }
    ]) {
      assert.deepEqual(plan({ ...draft, ...change }), {});
      assert.deepEqual(plan({ ...record, ...change }), {});
    }
    for (const change of [
      { successor: false },
      { live: original },
      { inbox: null },
      { live: { ...record.live, title: 'changed' } },
      { live: { ...record.live, body: 'Original\n\nPl' } },
      { live: { ...record.live, body: body + ' edit' } },
      { decisions: '\nMissing answer' },
      {
        state: inbox,
        labels: [marker, inbox],
        ledger: { issue: { revision: 'base', proposal: 'hash' } }
      }
    ])
      assert.deepEqual(plan({ ...record, ...change }), {});
  });
});
