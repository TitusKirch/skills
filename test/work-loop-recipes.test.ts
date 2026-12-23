// The work loop's fixed procedures, run for real.
//
// Each decides something a wrong answer makes expensive: whether a pull request's CI counts as
// green, which issues a drain works, which commits are an issue's. They are the commands of
// scripts/work-loop.sh and are run as a skill runs them; what a reference still prints is cut out
// of it between its markers and run line for line. An edit that breaks either fails here, without
// a model.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync,
  symlinkSync,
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
import { build } from './worlds.ts';

const WORK_LOOP = 'scripts/work-loop.sh';
const IMPLEMENT = join(ROOT, 'skills/work/implement-issue');

// Each farm worker seeds Git once per layout. Copy its pristine metadata,
// never the refs, index or lock state from an earlier command.
const gitSeeds = new Map<string, string>();
after(() => {
  for (const seed of gitSeeds.values())
    rmSync(seed, { recursive: true, force: true });
});

function initRepo(
  dir: string,
  branch: 'default' | 'dev' = 'default',
  origin?: string
) {
  const key = `${branch}:${origin ?? ''}`;
  let seed = gitSeeds.get(key);
  if (!seed) {
    seed = mkdtempSync(join(tmpdir(), 'work-loop-seed-'));
    const git = (...args: string[]) => {
      const done = spawnSync('git', args, { cwd: seed, encoding: 'utf8' });
      assert.equal(done.status, 0, done.stderr);
    };
    // Keep an empty info directory for tests that write their own excludes.
    git(
      'init',
      '-q',
      '--template=',
      ...(branch === 'dev' ? ['-b', branch] : [])
    );
    mkdirSync(join(seed, '.git/info'), { recursive: true });
    if (branch === 'dev') {
      git('config', 'user.name', 't');
      git('config', 'user.email', 't@example.invalid');
      git('config', 'commit.gpgsign', 'false');
    }
    if (origin) git('remote', 'add', 'origin', `https://${origin}.git`);
    gitSeeds.set(key, seed);
  }
  cpSync(join(seed, '.git'), join(dir, '.git'), { recursive: true });
}

/** A resolved config as the repo's committed file, for a command that reads it there. */
function configured(dir: string, config: unknown, commit = true): void {
  writeFileSync(
    join(dir, '.tituskirch-skills.json'),
    typeof config === 'string' ? config : JSON.stringify(config)
  );
  if (commit) {
    for (const args of [
      ['add', '.tituskirch-skills.json'],
      ['commit', '--allow-empty', '-qm', 'config']
    ]) {
      const result = spawnSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
        { cwd: dir, encoding: 'utf8' }
      );
      assert.equal(result.status, 0, result.stderr);
    }
  }
}

/** The environment without the host's own config or profile. */
const bare = (dir: string): NodeJS.ProcessEnv => ({
  ...process.env,
  CI: '',
  TITUSKIRCH_SKILLS_PROFILE: undefined,
  XDG_CONFIG_HOME: join(dir, 'xdg'),
  XDG_STATE_HOME: join(dir, 'state')
});

function addForge(
  dir: string,
  bin: string,
  target: string,
  provider: 'github' | 'gitlab',
  client: string,
  addRemote = true
) {
  const tool = provider === 'github' ? 'gh' : 'glab';
  if (addRemote)
    spawnSync('git', ['remote', 'add', 'origin', `https://${target}.git`], {
      cwd: dir
    });
  writeFileSync(
    join(bin, tool),
    [
      /^#![^\n]*/.exec(client)?.[0] ?? '#!/bin/sh',
      forgeIdentity(provider, [target]),
      client.replace(/^#![^\n]*\n/, '')
    ].join('\n'),
    { mode: 0o755 }
  );
}

/** Run a work-loop command in a throwaway repository with `config` committed to disk. */
function workLoop(
  config: unknown,
  args: string[],
  input = '',
  tools: Record<string, string> = {},
  setup?: (dir: string, env: NodeJS.ProcessEnv) => void
) {
  const dir = mkdtempSync(join(tmpdir(), 'work-loop-'));
  try {
    const request = ['ready', 'ci', 'ci-proof'].includes(args[0] ?? '')
      ? args[2]
      : undefined;
    const provider =
      request?.startsWith('gitlab.') ||
      args.includes('gitlab') ||
      ['notes', 'open-issues'].includes(args[0] ?? '')
        ? 'gitlab'
        : 'github';
    const target =
      request ||
      (provider === 'gitlab'
        ? 'gitlab.example.invalid/group/sub/app'
        : 'github.com/o/r');
    // A custom setup must still see the initial repo before the forge is added.
    const preset = !setup && (tools.gh || tools.glab) ? target : undefined;
    initRepo(dir, 'default', preset);
    if (config !== undefined) configured(dir, config);
    mkdirSync(join(dir, 'bin'));
    for (const [name, body] of Object.entries(tools))
      writeFileSync(join(dir, 'bin', name), body, { mode: 0o755 });
    const env = {
      ...bare(dir),
      PATH: `${join(dir, 'bin')}:${process.env.PATH}`
    };
    setup?.(dir, env);
    if (tools.gh || tools.glab) {
      const body = tools[provider === 'github' ? 'gh' : 'glab'] ?? 'exit 1';
      addForge(dir, join(dir, 'bin'), target, provider, body, !preset);
    }
    return spawnSync('sh', [join(ROOT, WORK_LOOP), ...args], {
      cwd: dir,
      input,
      encoding: 'utf8',
      env
    });
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

/**
 * A forge CLI for `workLoop`: each answer is a list of pages keyed by a pattern of the call, the
 * first match wins, and --jq runs once per page as in the real tool. A call that names a `page=`
 * gets that one, and `[]` past the last. `null` is a failed call, `''` a page that came back blank.
 */
function forge(
  tool: 'gh' | 'glab',
  answers: [call: string, pages: unknown[] | null | string][]
): Record<string, string> {
  const branches = answers.map(([call, pages]) =>
    pages === null
      ? `*'${call}'*) echo '{"message":"Bad Gateway"}'; echo 'HTTP 502' >&2; exit 1 ;;`
      : typeof pages === 'string'
        ? `*'${call}'*) ${pages} ;;`
        : `*'${call}'*)\n${pages.map((page) => `page <<'DATA'\n${page === '' ? '' : JSON.stringify(page)}\nDATA\n`).join('')}past ${pages.length} ;;`
  );
  return {
    [tool]: `#!/bin/bash
q=
for ((i = 1; i <= $#; i++)); do [ "\${!i}" = --jq ] && { j=$((i + 1)); q=\${!j}; }; done
at= n=0
re='[?&]page=([0-9]+)'
[[ "$*" =~ $re ]] && at=\${BASH_REMATCH[1]}
page() {
  n=$((n + 1))
  if [ -n "$at" ] && [ "$at" != "$n" ]; then return 0; fi
  if [ -n "$q" ]; then jq -r "$q"
  else
    IFS= read -r line
    printf '%s\\n' "$line"
  fi
}
past() { [ -z "$at" ] || [ "$1" = 0 ] || [ "$at" -le "$1" ] || echo '[]'; }
case "$*" in
${branches.join('\n')}
*) echo "unexpected call: $*" >&2; exit 1 ;;
esac
`
  };
}

/** A `forge` answer: the repository's label catalog, one page holding `names`. */
const catalog = (...names: string[]): [string, unknown[]] => [
  '/labels?per_page=100',
  [names.map((name) => ({ name }))]
];

function githubIssuePage(
  rows: { labels: { name: string }[] }[],
  nextCursor: string | null = null
) {
  return {
    data: {
      repository: {
        hasIssuesEnabled: true,
        issues: {
          nodes: rows.map((row) => ({ ...row, labels: { nodes: row.labels } })),
          pageInfo: { hasNextPage: nextCursor !== null, endCursor: nextCursor }
        }
      }
    }
  };
}

describe('external local pending proposals', () => {
  const issue = 'local:0042';
  const revision = 'a'.repeat(40);
  const bytes = '\r\n\r\nPrivate proposal.\r\n';
  const write = ['pending-write', issue, revision];

  function fixture(refuse = false) {
    const base = realpathSync(
      mkdtempSync(join(tmpdir(), 'private-proposals-'))
    );
    const cwd = join(base, 'source');
    const script = join(base, 'work-loop.sh');
    const resolver = join(base, 'resolve-config.sh');
    const issues = join(base, 'issues');
    const tool = join(
      ROOT,
      'skills/meta/tituskirch-skills-setup/templates/project-store.py'
    );
    for (const dir of [cwd, issues]) mkdirSync(dir, { mode: 0o700 });
    initRepo(cwd, 'dev');
    const select = (cmd: string, request: object) => {
      const result = spawnSync('python3', ['-I', tool, cmd], {
        cwd,
        encoding: 'utf8',
        env: bare(base),
        input: JSON.stringify(request)
      });
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    const choice = refuse ? { refuse } : { issues };
    const { token } = select('preview', choice);
    const project = select('bind', { ...choice, token, operator: true });
    const { id, state } = project;
    assert.equal(project.issues, refuse ? null : issues);
    cpSync(join(ROOT, WORK_LOOP), script);
    writeFileSync(
      resolver,
      '[ "$*" = --project ] || exit 2\nprintf "%s\\n" "$PROJECT"\nexit "$HOLD"\n'
    );
    const env: NodeJS.ProcessEnv = {
      ...bare(base),
      TITUSKIRCH_PROJECT_STATE: state,
      TITUSKIRCH_PROJECT_BINDING: id,
      TITUSKIRCH_PROJECT_TOOL: tool,
      PROJECT: JSON.stringify(project),
      HOLD: '0'
    };
    const run = (args: string[], extra: NodeJS.ProcessEnv = {}) =>
      spawnSync('sh', [script, ...args], {
        cwd,
        encoding: 'utf8',
        env: { ...env, ...extra },
        input: bytes
      });
    const reject = (args: string[], extra?: NodeJS.ProcessEnv) => {
      const result = run(args, extra);
      assert.notEqual(result.status, 0);
      assert.equal(result.stdout, '');
      assert.equal(result.stderr.includes(bytes.trim()), false);
    };
    const read = (args: string[], extra?: NodeJS.ProcessEnv) => {
      const result = run(args, extra);
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout) as { path: string; hash: string };
    };
    const hash = (input: string) =>
      spawnSync('git', ['hash-object', '--stdin'], {
        cwd,
        encoding: 'utf8',
        input
      }).stdout.trim();
    const root = join(state, id, 'refine-proposals');
    const path = join(root, hash(issue), revision, hash(bytes));
    const check = ['pending-check', issue, revision, hash(bytes)];
    const common = join(cwd, '.git/tituskirch-skills');
    const append = (file: string, dir = cwd) =>
      spawnSync('sh', [join(ROOT, WORK_LOOP), 'append', file, hash(bytes)], {
        cwd: dir,
        encoding: 'utf8',
        env,
        input: bytes
      });
    return {
      base,
      env,
      state,
      project,
      common,
      root,
      path,
      check,
      read,
      reject,
      append
    };
  }

  for (const refuse of [false, true]) {
    const why = refuse ? 'an unbound local.dir' : 'a selected private tracker';
    it(`legacy writes leave a committed refining claim untouched with ${why}`, () => {
      const { base, env } = fixture(refuse);
      try {
        const main = join(base, 'source');
        const linked = join(base, 'linked');
        const store = '.agents/issues';
        const rel = `${store}/0042-a.md`;
        const file = join(main, rel);
        const git = (...args: string[]) => {
          const done = spawnSync('git', args, { cwd: main, encoding: 'utf8' });
          assert.equal(done.status, 0, done.stderr);
          return done.stdout.trim();
        };
        configured(main, { issue: { tracker: 'local' } });
        git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
        mkdirSync(dirname(file), { recursive: true });
        const claim = '---\nnumber: 42\nstate: refining\n---\n\nOld brief.\n';
        writeFileSync(file, claim);
        git('add', rel);
        git('commit', '-qm', 'claim');
        git('worktree', 'add', '-q', '--detach', linked);
        const hash = git('hash-object', '--no-filters', file);
        const unclaim = ['unclaim', main, file, hash, 'release'];
        const run = (cwd: string, args: string[]) =>
          spawnSync('sh', [join(ROOT, WORK_LOOP), ...args], {
            cwd,
            env,
            encoding: 'utf8'
          });
        const held = (cwd: string, args: string[]) => {
          const refs = git('show-ref');
          const index = join(main, '.git/index');
          const before = readFileSync(index);
          const result = run(cwd, args);
          assert.equal(result.status, 1, result.stdout + result.stderr);
          assert.equal(result.stdout, '');
          assert.equal(git('show-ref'), refs);
          assert.deepEqual(readFileSync(index), before);
          assert.equal(readFileSync(file, 'utf8'), claim);
        };
        if (refuse) {
          const outside = { tracker: 'local', local: { dir: '../issues' } };
          configured(linked, { work: outside });
          held(linked, unclaim);
          configured(linked, {});
          configured(main, { issue: outside });
        } else {
          held(main, unclaim);
          held(main, ['keep-work', 'dev', '42', 'local', rel, store]);
        }
        held(linked, unclaim);
        held(linked, ['unedited', main, file]);
        if (refuse) {
          configured(main, {});
          const released = run(linked, unclaim);
          assert.equal(released.status, 0, released.stderr);
          assert.equal(
            readFileSync(file, 'utf8'),
            claim.replace('state: refining\n', '')
          );
        }
      } finally {
        rmSync(base, { recursive: true, force: true });
      }
    });
  }

  it('legacy append still serves existing local work with intake disabled', () => {
    const { base, append } = fixture(true);
    try {
      const main = join(base, 'source');
      const file = join(main, '.agents/issues/0042-work.md');
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, bytes);
      configured(main, { issue: { tracker: 'local' }, work: false });
      assert.equal(append(file).status, 1);
      assert.equal(readFileSync(file, 'utf8'), bytes);
      configured(main, { issue: false, work: { tracker: 'local' } });
      const result = append(file);
      assert.equal(result.status, 0, result.stderr);
      assert.equal(readFileSync(file, 'utf8'), bytes + '\n' + bytes);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('legacy append cannot bypass a bound tracker with a raw blob hash', () => {
    const { base, project, append } = fixture();
    try {
      const file = join(project.issues, '0042-private.md');
      writeFileSync(file, bytes);
      const alias = join(base, 'source', 'draft.md');
      symlinkSync(file, alias);
      for (const target of [file, alias]) {
        const result = append(target);
        assert.equal(result.status, 1, result.stderr);
        assert.equal(result.stdout, '');
        assert.equal(readFileSync(file, 'utf8'), bytes);
      }
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('legacy append accepts in-tree drafts after refusal and verifies both target and local.dir', () => {
    const { base, append } = fixture(true);
    try {
      const source = join(base, 'source');
      const issues = join(base, 'issues');
      const file = join(issues, '0042-unbound.md');
      const draft = join(source, 'draft.md');
      writeFileSync(file, bytes);
      writeFileSync(draft, bytes);
      const done = append(draft);
      assert.equal(done.status, 0, done.stderr);
      assert.equal(readFileSync(draft, 'utf8'), bytes + '\n' + bytes);
      const alias = join(source, 'alias.md');
      linkSync(file, alias);
      assert.equal(append(alias).status, 1);
      assert.equal(readFileSync(file, 'utf8'), bytes);
      rmSync(alias);
      symlinkSync(issues, join(source, 'tracker'));
      configured(source, {});
      const metadata = join(source, '.git', 'draft.md');
      writeFileSync(metadata, bytes);
      for (const target of [
        file,
        '../issues/0042-unbound.md',
        'tracker/0042-unbound.md',
        metadata
      ]) {
        const denied = append(target);
        assert.equal(denied.status, 1, target);
        assert.equal(denied.stdout, '');
        assert.equal(readFileSync(file, 'utf8'), bytes);
        assert.equal(readFileSync(metadata, 'utf8'), bytes);
      }
      writeFileSync(draft, bytes);
      const linked = join(base, 'linked');
      const added = spawnSync(
        'git',
        ['worktree', 'add', '-q', '--detach', linked],
        { cwd: source, encoding: 'utf8' }
      );
      assert.equal(added.status, 0, added.stderr);
      for (const [section, dir] of [
        ['issue', issues],
        ['work', '../issues'],
        ['work', 'tracker']
      ] as const) {
        configured(source, { [section]: { tracker: 'local', local: { dir } } });
        for (const cwd of [source, linked]) {
          assert.equal(append(draft, cwd).status, 1);
          assert.equal(readFileSync(draft, 'utf8'), bytes);
          const result = append(file, cwd);
          assert.equal(result.status, 1, result.stderr);
          assert.equal(result.stdout, '');
          assert.equal(readFileSync(file, 'utf8'), bytes);
        }
      }
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('replays exact bytes across processes and checks the assigned revision independently', () => {
    const { base, state, project, common, path, check, read, reject } =
      fixture();
    try {
      const saved = read(write);
      assert.equal(readFileSync(path, 'utf8'), bytes);
      assert.deepEqual(saved, { path, hash: check[3] });
      assert.equal(statSync(path).mode & 0o777, 0o400);
      for (let dir = dirname(path); dir !== state; dir = dirname(dir))
        assert.equal(statSync(dir).mode & 0o777, 0o700);
      const before = statSync(path).ino;
      assert.deepEqual(read(write), saved);
      assert.equal(statSync(path).ino, before);
      assert.deepEqual(
        read(check, {
          PROJECT: JSON.stringify({
            ...project,
            config: join(base, 'config.json')
          })
        }),
        saved
      );
      reject(['pending-check', 'local:0043', revision, saved.hash]);
      reject(['pending-check', issue, 'c'.repeat(40), saved.hash]);
      reject(['pending-check', issue, revision, '../escape']);
      reject(check, { HOLD: '1' });
      const alias = join(base, 'alias');
      symlinkSync(base, alias);
      const redirected = alias + state.slice(base.length);
      reject(check, {
        PROJECT: JSON.stringify({ ...project, state: redirected }),
        TITUSKIRCH_PROJECT_STATE: redirected
      });
      assert.equal(existsSync(common), false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('never repairs changed bytes or follows redirected private paths', () => {
    const { base, project, root, path, check, read, reject, common } =
      fixture();
    try {
      read(write);
      chmodSync(path, 0o600);
      writeFileSync(path, 'outside edit');
      chmodSync(path, 0o400);
      reject(write);
      reject(check);
      assert.equal(readFileSync(path, 'utf8'), 'outside edit');
      rmSync(path);
      const other = join(base, 'other');
      writeFileSync(other, bytes, { mode: 0o400 });
      for (const redirect of [linkSync, symlinkSync]) {
        redirect(other, path);
        reject(write);
        reject(check);
        rmSync(path);
      }
      chmodSync(root, 0o755);
      reject(write);
      rmSync(root, { recursive: true });
      symlinkSync(project.issues, root);
      reject(write);
      reject(check);
      assert.deepEqual(readdirSync(project.issues).sort(), [
        '.tkstack-journal',
        '.tkstack-owner'
      ]);
      assert.equal(existsSync(common), false);
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });

  it('holds missing, stale or failed selection without falling back to Git', () => {
    const { base, project, state, common, read, reject, check } = fixture();
    try {
      const ordinary = { PROJECT: '{"mode":"ordinary"}' };
      for (const extra of [
        {
          PROJECT: JSON.stringify({ ...project, id: '..' }),
          TITUSKIRCH_PROJECT_BINDING: '..'
        },
        { TITUSKIRCH_PROJECT_BINDING: undefined },
        { TITUSKIRCH_PROJECT_BINDING: 'd'.repeat(32) },
        { TITUSKIRCH_PROJECT_STATE: undefined },
        { TITUSKIRCH_PROJECT_STATE: base },
        { TITUSKIRCH_PROJECT_TOOL: undefined },
        {
          PROJECT: JSON.stringify({
            ...project,
            config: '/config',
            issues: null
          })
        },
        { PROJECT: '' },
        {
          PROJECT: ordinary.PROJECT + ordinary.PROJECT,
          TITUSKIRCH_PROJECT_BINDING: undefined
        },
        ordinary,
        { ...ordinary, HOLD: '1', TITUSKIRCH_PROJECT_BINDING: undefined }
      ])
        reject(write, extra);
      assert.deepEqual(readdirSync(state), ['binding.json']);
      assert.equal(existsSync(common), false);
      const unbound = {
        ...ordinary,
        TITUSKIRCH_PROJECT_STATE: undefined,
        TITUSKIRCH_PROJECT_BINDING: undefined,
        TITUSKIRCH_PROJECT_TOOL: undefined
      };
      reject(check, unbound);
      for (const ref of [
        read(write, unbound),
        read(['pending-write', 'linear:ENG-42', revision], { HOLD: '1' })
      ]) {
        assert.ok(ref.path.startsWith(common + '/'));
        assert.equal(readFileSync(ref.path, 'utf8'), bytes);
      }
    } finally {
      rmSync(base, { recursive: true, force: true });
    }
  });
});

describe('hc queue worker results', () => {
  const issue = 'github:octo/app#42';
  const result = {
    version: 2,
    station: 'review',
    issue,
    outcome: 'accepted',
    recorded: null,
    branch: 'ai/42-example',
    pr: 'https://github.com/octo/app/pull/43',
    head: '0123456789abcdef0123456789abcdef01234567',
    round: 1,
    questions: []
  };
  const wait = {
    terminal: 't7',
    ended: true,
    reason: 'status',
    status: 'done',
    turn: 1
  };
  const block = (value: unknown) =>
    ['## Unit result', '```json', JSON.stringify(value, null, 2), '```'].join(
      '\n'
    );

  function timedPoll(
    mode: 'legacy' | 'solo' | 'drain' | 'observe',
    now: number,
    eventAt: number,
    options: {
      previous?: unknown;
      progressAt?: number;
      lockSince?: number;
      workerLockSince?: number;
      address?: string;
      event?: object;
      transcript?: string;
      complete?: boolean;
    } = {}
  ) {
    const {
      previous,
      progressAt = 9999,
      lockSince = now,
      workerLockSince,
      address = 't7',
      event = wait,
      transcript = `• Finished.\n${block(result)}`,
      complete = true
    } = options;
    const args = ['worker-result'];
    if (mode !== 'legacy') args.push(`--${mode}`, 'test-drain');
    args.push(address, 'review', issue, '42', JSON.stringify(previous ?? null));
    const observed = workLoop(
      {},
      args,
      '',
      {
        date: '#!/bin/sh\nread -r now <clock\nprintf "%s\\n" "$now"\n',
        hc: `#!/bin/sh
case "$1" in
  wait)
    read -r now <clock
    next=$((now + $4))
    if [ ${eventAt} -le "$next" ]; then
      if [ ${eventAt} -gt "$now" ]; then echo ${eventAt} >clock; fi
      echo '${JSON.stringify({ ...event, terminal: address })}'
    else
      echo "$next" >clock
      echo '{"terminal":"${address}","ended":false,"reason":"timeout","status":"working","turn":1}'
    fi
    read -r now <clock
    echo "wait $now" >&2
    ;;
  read)
    echo read >&2
    read -r now <clock
    if [ "$3" = --lines ] && [ "$4" = 0 ]; then
      if [ "$now" -lt ${progressAt} ]; then text=working; else text=progress; fi
      printf '{"text":"%s","complete":true,"how":"screen"}\\n' "$text"
    elif [ "$now" -lt ${eventAt} ]; then
      echo '{"text":"Working","complete":false,"how":"screen"}'
    else
      cat <<'READ'
${JSON.stringify({ text: transcript, complete, how: 'history' })}
READ
    fi
    ;;
  *) exit 99 ;;
esac
`
      },
      (dir, env) => {
        env.HC_TERMINAL_ID = '';
        env.WORKLOCK_STALE_AFTER = '60';
        const setup = env;
        writeFileSync(join(dir, 'clock'), String(lockSince) + '\n');
        const lock = spawnSync(
          'sh',
          [
            join(ROOT, 'scripts/worklock.sh'),
            'acquire',
            'review',
            'test-drain'
          ],
          { cwd: dir, env: setup, encoding: 'utf8' }
        );
        assert.equal(lock.status, 0, lock.stderr);
        if (workerLockSince !== undefined) {
          writeFileSync(join(dir, 'clock'), String(workerLockSince) + '\n');
          const workerLock = spawnSync(
            'sh',
            [
              join(ROOT, 'scripts/worklock.sh'),
              'acquire',
              'review:42',
              'test-worker'
            ],
            { cwd: dir, env: setup, encoding: 'utf8' }
          );
          assert.equal(workerLock.status, 0, workerLock.stderr);
        }
        writeFileSync(join(dir, 'clock'), String(now) + '\n');
      }
    );
    assert.equal(observed.status, 0, observed.stderr);
    return {
      verdict: JSON.parse(observed.stdout),
      waits: [...observed.stderr.matchAll(/^wait (\d+)$/gm)].map(([, at]) =>
        Number(at)
      ),
      reads: (observed.stderr.match(/^read$/gm) ?? []).length
    };
  }

  it('observes a long peer without waiting past a short peer’s completion', () => {
    const long = timedPoll('observe', 12, 90);
    const short = timedPoll('observe', 12, 12, { address: 't8' });
    assert.deepEqual(long.waits, [12]);
    assert.equal(long.verdict.state, 'working');
    assert.deepEqual(short.waits, [12]);
    assert.equal(short.verdict.state, 'result');
    assert.deepEqual(short.verdict.result, result);
  });

  it('observes a solo worker after each wait and returns its result in the same call', () => {
    const observed = timedPoll('solo', 0, 20);
    assert.deepEqual(observed.waits, [15, 20]);
    assert.equal(observed.reads, 3);
    assert.deepEqual(observed.verdict, { state: 'result', wait, result });
  });

  it('reduces solo coordinator turns without delaying results or stalls', () => {
    function run(mode: 'legacy' | 'solo', eventAt: number, progressAt: number) {
      let now = 0;
      let reads = 0;
      let previous: unknown;
      for (let calls = 1; calls <= 8; calls++) {
        const observed = timedPoll(mode, now, eventAt, {
          previous,
          progressAt
        });
        now = observed.waits.at(-1)!;
        reads += observed.reads;
        const { state, observation, reason } = observed.verdict;
        if (state !== 'working')
          return { calls, reads, now, end: reason ?? state };
        previous = observation;
      }
      assert.fail('the worker result or stall was never detected');
    }

    for (const [event, progress, end, now, reads, before, after] of [
      [5, 9999, 'result', 5, 1, 1, 1],
      [110, 55, 'result', 110, 15, 8, 4],
      [9999, 9999, 'silent', 75, 10, 5, 3],
      [9999, 20, 'silent', 90, 12, 6, 3]
    ] as const) {
      assert.deepEqual(run('legacy', event, progress), {
        calls: before,
        reads,
        now,
        end
      });
      assert.deepEqual(run('solo', event, progress), {
        calls: after,
        reads,
        now,
        end
      });
    }
  });

  it('returns to the caller on schedule when a peer may finish first', () => {
    function run(mode: 'legacy' | 'drain') {
      const slow = timedPoll(mode, 0, 37);
      const fast = timedPoll(mode, slow.waits.at(-1)!, 7, { address: 't8' });
      const later = timedPoll(mode, fast.waits.at(-1)!, 37, {
        previous: slow.verdict.observation
      });
      const last = timedPoll(mode, later.waits.at(-1)!, 37, {
        previous: later.verdict.observation
      });
      assert.equal(fast.verdict.state, 'result');
      assert.equal(last.verdict.state, 'result');
      return {
        calls: 4,
        reads: slow.reads + fast.reads + later.reads + last.reads,
        peerDelay: fast.waits[0]! - 7,
        lastDelay: last.waits[0]! - 37
      };
    }

    const expected = { calls: 4, reads: 6, peerDelay: 8, lastDelay: 0 };
    assert.deepEqual(run('legacy'), expected);
    assert.deepEqual(run('drain'), expected);
  });

  it('notices a completion within one interval of the baseline after an early refresh', () => {
    function notice(mode: 'legacy' | 'drain', peers: number) {
      const eventAt = 62;
      const first = timedPoll(mode, 50, eventAt, { lockSince: 0 });
      let now = first.waits.at(-1)!;
      if (first.verdict.state === 'result') return now;
      assert.equal(now, 59, 'the drain must return before its lock is stale');

      if (first.verdict.observation?.checkAt === undefined) {
        for (let peer = 0; peer < peers; peer++) {
          const other = timedPoll(mode, now, 9999, { address: `t${8 + peer}` });
          now = other.waits.at(-1)!;
        }
      }
      const next = timedPoll(mode, now, eventAt, {
        previous: first.verdict.observation
      });
      assert.equal(next.verdict.state, 'result');
      return next.waits.at(-1)!;
    }

    for (const peers of [1, 2]) {
      const baseline = notice('legacy', peers);
      const observed = notice('drain', peers);
      assert.equal(baseline, 62);
      assert.ok(
        observed - baseline <= 15,
        `completed at ${baseline}s, noticed at ${observed}s`
      );
    }
  });

  it('gives the drain time to refresh its lock before it goes stale', () => {
    assert.deepEqual(timedPoll('solo', 40, 100, { lockSince: 0 }).waits, [55]);
    for (const mode of ['solo', 'drain'] as const) {
      const progressAt = 60;
      const early = timedPoll(mode, 45, 9999, { lockSince: 0, progressAt });
      assert.deepEqual(early.waits, [59]);
      let next = timedPoll(mode, 59, 9999, {
        previous: early.verdict.observation,
        progressAt
      });
      assert.equal(next.waits[0], 60);
      assert.equal(next.verdict.observation.since, 60);
      for (
        let calls = 0;
        calls < 5 && next.verdict.state === 'working';
        calls++
      ) {
        next = timedPoll(mode, next.waits.at(-1)!, 9999, {
          previous: next.verdict.observation,
          progressAt
        });
      }
      assert.equal(next.verdict.reason, 'silent');
      assert.equal(next.waits.at(-1), 120);
    }
  });

  it('rechecks progress after a message within the baseline silence cadence', () => {
    for (const [mode, checkAt] of [
      ['solo', 75],
      ['drain', 89]
    ] as const) {
      const first = timedPoll(mode, 0, 9999);
      const message = timedPoll(mode, 60, 74, {
        previous: first.verdict.observation,
        event: { ...wait, reason: 'message', status: 'working', ended: false }
      });
      assert.deepEqual(message.waits, [74]);
      assert.equal(message.verdict.observation.since, 15);

      const previous = message.verdict.observation;
      const stalled = timedPoll(mode, 74, 9999, { previous });
      assert.deepEqual(stalled.waits, [checkAt]);
      assert.equal(stalled.verdict.reason, 'silent');

      const resumed = timedPoll(mode, 74, 9999, { previous, progressAt: 75 });
      assert.deepEqual(resumed.waits, [checkAt]);
      assert.equal(resumed.verdict.state, 'working');
      assert.equal(resumed.verdict.observation.since, checkAt);
    }
  });

  it('detects silence after a message that arrives while the last worker-lock observation is live', () => {
    const workerLockSince = 5;
    const first = timedPoll('legacy', 0, 9999, { workerLockSince });
    const lastLive = timedPoll('legacy', 45, 9999, {
      workerLockSince,
      previous: first.verdict.observation
    });
    assert.deepEqual(lastLive.waits, [60]);
    assert.equal(lastLive.verdict.observation.since, 15);
    for (const mode of ['legacy', 'solo', 'drain'] as const) {
      const message = timedPoll(mode, 60, 74, {
        workerLockSince,
        previous: lastLive.verdict.observation,
        event: { ...wait, reason: 'message', status: 'working', ended: false }
      });
      assert.deepEqual(message.waits, [74]);
      assert.equal(message.verdict.wait.reason, 'message');
      const stalled = timedPoll(mode, 74, 9999, {
        workerLockSince,
        previous: message.verdict.observation
      });
      assert.equal(stalled.verdict.reason, 'silent');
      assert.deepEqual(stalled.waits, [89]);
    }
  });

  it('keeps a stall and peer completion observable across a refresh and message', () => {
    function notice(mode: 'legacy' | 'drain') {
      const workerLockSince = 5;
      const first = timedPoll('legacy', 0, 9999, { workerLockSince });
      let stalled = timedPoll(mode, 50, 9999, {
        lockSince: 0,
        workerLockSince,
        previous: first.verdict.observation
      });
      if (stalled.verdict.observation.checkAt !== undefined) {
        assert.deepEqual(stalled.waits, [59]);
        stalled = timedPoll(mode, 59, 9999, {
          workerLockSince,
          previous: stalled.verdict.observation
        });
      }
      const message = timedPoll(mode, stalled.waits.at(-1)!, 74, {
        address: 't8',
        event: { ...wait, reason: 'message', status: 'working', ended: false }
      });
      assert.equal(message.verdict.wait.reason, 'message');
      const silent = timedPoll(mode, message.waits.at(-1)!, 9999, {
        workerLockSince,
        previous: stalled.verdict.observation
      });
      assert.equal(silent.verdict.reason, 'silent');
      const peer = timedPoll(mode, silent.waits.at(-1)!, 92, { address: 't8' });
      assert.equal(peer.verdict.state, 'result');
      return [message.waits.at(-1), silent.waits.at(-1), peer.waits.at(-1)];
    }

    assert.deepEqual(notice('legacy'), [74, 89, 92]);
    assert.deepEqual(notice('drain'), [74, 89, 92]);
  });

  it('keeps peers on the baseline cadence when an early silence check could rotate the batch', () => {
    function notice(mode: 'legacy' | 'drain') {
      const first = timedPoll(mode, 0, 9999);
      const stalled = timedPoll(mode, 74, 9999, {
        previous: first.verdict.observation
      });
      assert.equal(stalled.verdict.reason, 'silent');
      let now = stalled.waits.at(-1)!;
      for (let calls = 0; calls < 2; calls++) {
        const target = timedPoll(mode, now, 92, { address: 't8' });
        now = target.waits.at(-1)!;
        if (target.verdict.state === 'result') return now;
        for (const peer of ['t9', 'ta']) {
          now = timedPoll(mode, now, 9999, { address: peer }).waits.at(-1)!;
        }
      }
      assert.fail('the finishing peer was never detected');
    }

    const baseline = notice('legacy');
    const observed = notice('drain');
    assert.equal(baseline, 92);
    assert.ok(
      observed - baseline <= 15,
      `completed at ${baseline}s, noticed at ${observed}s`
    );
  });

  it('returns immediately from a second wait on actionable events', () => {
    for (const [event, state, reason] of [
      [
        { reason: 'message', status: 'working', ended: false },
        'working',
        undefined
      ],
      [
        { reason: 'status', status: 'blocked' },
        'indeterminate',
        'waiting-for-input'
      ],
      [{ reason: 'status', status: 'error' }, 'indeterminate', 'worker-error'],
      [
        { reason: 'exit', status: null, signal: 9 },
        'indeterminate',
        'incomplete-read'
      ]
    ] as const) {
      const observed = timedPoll('solo', 0, 19, {
        event: { ...wait, ...event },
        transcript: '• Finished.\n## Unit result\n```json\n{',
        complete: false
      });
      assert.deepEqual(observed.waits, [15, 19]);
      assert.equal(observed.verdict.state, state);
      assert.equal(observed.verdict.reason, reason);
      if (event.reason === 'message')
        assert.equal(observed.verdict.observation.since, 15);
      if (event.reason === 'exit')
        assert.equal(observed.verdict.wait.signal, 9);
    }
  });

  function observe(
    transcript: string,
    {
      waited = wait,
      previous,
      now = 100,
      station = 'review',
      readFails = false,
      waitFails = false,
      heartbeat = false,
      history,
      complete = true,
      rows = 3
    }: {
      waited?: typeof wait;
      previous?: unknown;
      now?: number;
      station?: string;
      readFails?: boolean;
      waitFails?: boolean;
      heartbeat?: boolean;
      history?: string;
      complete?: boolean;
      rows?: number;
    } = {}
  ) {
    const args = ['worker-result', 't7', station, issue, '42'];
    if (previous !== undefined) args.push(JSON.stringify(previous));
    const historyRead =
      history === undefined && !waited.ended
        ? { text: transcript, complete: false, how: 'screen' }
        : {
            text: history ? `${history}\n${transcript}` : transcript,
            complete,
            how: 'history'
          };
    return workLoop(
      {},
      args,
      '',
      {
        date: `#!/bin/sh\necho ${now}\n`,
        hc: `#!/bin/sh
case "$*" in
  'wait --json --timeout 15 t7')
    ${waitFails ? 'exit 9' : ':'}
    ${heartbeat ? `sh "${join(ROOT, 'scripts/worklock.sh')}" acquire review:42 worker 42 >/dev/null || exit 98` : ':'}
    cat <<'WAIT'
${JSON.stringify(waited)}
WAIT
    ;;
  'get --json t7') echo '{"address":"t7","rows":${rows}}' ;;
  'read --json --lines 2000 t7')
    ${readFails ? 'exit 8' : ':'}
    cat <<'READ'
${JSON.stringify(historyRead)}
READ
    ;;
  'read --json --lines 0 t7')
    ${waited.ended ? 'exit 99' : readFails ? 'exit 8' : ':'}
    cat <<'READ'
${JSON.stringify({ text: transcript, complete: true, how: 'screen' })}
READ
    ;;
  *) exit 99 ;;
esac
`
      },
      (_, env) => {
        env.WORKLOCK_STALE_AFTER = '60';
      }
    );
  }

  it('relays a result larger than a process argument without exposing it to jq argv', () => {
    const large = { ...result, details: 'private '.repeat(20000) };
    const observed = observe('• Done.\n' + block(large));
    assert.equal(observed.status, 0, observed.stderr);
    assert.deepEqual(JSON.parse(observed.stdout).result, large);
  });

  it('takes the last result from the completed response, ignoring the echoed prompt', () => {
    const transcript = [
      '› Follow these instructions:',
      block({ ...result, outcome: 'skipped' }),
      '• Checked the PR.',
      block({ ...result, outcome: 'blocked' }),
      block(result),
      '────────────────────',
      '› Find and fix a bug'
    ].join('\n');
    const observed = observe(transcript);
    assert.equal(observed.status, 0, observed.stderr);
    assert.deepEqual(JSON.parse(observed.stdout).result, result);
  });

  it('omits unrelated wait metadata and retains exit evidence for recovery', () => {
    const transcript = ['• Done.', block(result)].join('\n');
    const verbose = { ...wait, children: ['terminal detail'.repeat(500)] };
    const short = observe(transcript, { waited: verbose });
    assert.equal(short.status, 0, short.stderr);
    assert.deepEqual(JSON.parse(short.stdout), {
      state: 'result',
      wait,
      result
    });

    const exited = { ...wait, reason: 'exit', signal: 15 };
    const missing = observe('• Running the checks', { waited: exited });
    assert.equal(missing.status, 0, missing.stderr);
    assert.deepEqual(JSON.parse(missing.stdout), {
      state: 'indeterminate',
      reason: 'missing-result',
      wait: exited
    });
  });

  it('accepts a complete final result from an incomplete terminal read', () => {
    const observed = observe(['• Done.', block(result)].join('\n'), {
      complete: false
    });
    assert.equal(observed.status, 0, observed.stderr);
    assert.deepEqual(JSON.parse(observed.stdout), {
      state: 'result',
      wait,
      result
    });
  });

  it('reports an incomplete read when the final result is missing or cut off', () => {
    for (const [transcript, reason] of [
      ['• Done.', 'missing-result'],
      [
        ['• Done.', block(result), '## Unit result\n```json\n{'].join('\n'),
        'malformed-result'
      ]
    ] as const) {
      for (const complete of [true, false]) {
        const observed = observe(transcript, { complete });
        assert.equal(observed.status, 0, observed.stderr);
        assert.deepEqual(JSON.parse(observed.stdout), {
          state: 'indeterminate',
          wait,
          reason: complete ? reason : 'incomplete-read'
        });
      }
    }
  });

  it('reports an incompatible last result at once, even after a valid one', () => {
    for (const [last, reason] of [
      [block({ ...result, version: 1 }), 'unsupported-version'],
      [block({ ...result, version: undefined }), 'unsupported-version'],
      [block({ ...result, issue: 'github:octo/app#99' }), 'conflicting-result'],
      [block({ ...result, station: 'implement' }), 'conflicting-result'],
      ['## Unit result\n```json\n{\n```', 'malformed-result']
    ]) {
      for (const complete of [true, false]) {
        const observed = observe(
          ['❯ Check the change', '⏺ Done.', block(result), last].join('\n'),
          { complete }
        );
        assert.equal(observed.status, 0, observed.stderr);
        assert.deepEqual(JSON.parse(observed.stdout), {
          state: 'indeterminate',
          wait,
          reason
        });
      }
    }
  });

  it('reads Claude’s rendered heading and a hash wrapped across screen lines', () => {
    const wrapped = JSON.stringify(result, null, 2).replace(
      result.head,
      '0123456789abcdef0123\n    456789abcdef01234567'
    );
    const transcript = [
      '❯ Check the change',
      '⏺ Done.',
      '  Unit result',
      wrapped.replace(/^/gm, '  '),
      '────────────────────',
      '❯'
    ].join('\n');
    const observed = observe(transcript);
    assert.equal(observed.status, 0, observed.stderr);
    assert.deepEqual(JSON.parse(observed.stdout).result, result);
  });

  it('reads a Codex result above its dividerless composer', () => {
    const implemented = {
      ...result,
      station: 'implement',
      outcome: 'awaitingReview'
    };
    const transcript = [
      '› Implement the issue',
      '▸ Worked for 1m 23s',
      '• Implemented the issue.',
      '  ## Unit result',
      '',
      JSON.stringify(implemented, null, 2).replace(/^/gm, '  '),
      '',
      '› Ask Codex to do anything',
      '',
      '  GPT-6.2-Sol high · ~/repo · Implement the issue'
    ];
    for (const footer of [
      '  ← for agents · ? for shortcuts',
      '  ← for agents · ? for shortcuts      ⚠ 1 warning · f2 to view',
      '  ? for shortcuts      78% context left'
    ]) {
      const observed = observe([...transcript, footer].join('\n'), {
        station: 'implement'
      });
      assert.equal(observed.status, 0, observed.stderr);
      assert.deepEqual(
        JSON.parse(observed.stdout),
        { state: 'result', wait, result: implemented },
        footer
      );
    }
  });

  it('reads a result after Claude Code’s black-circle assistant marker', () => {
    const transcript = [
      '❯ Check the change',
      '● Done.',
      '  Unit result',
      JSON.stringify(result)
    ].join('\n');
    const observed = observe(transcript);
    assert.equal(observed.status, 0, observed.stderr);
    assert.deepEqual(JSON.parse(observed.stdout), {
      state: 'result',
      wait,
      result
    });
  });

  it('ignores a result inside a fenced example in the completed response', () => {
    const transcript = [
      '• Here is some Markdown:',
      '````markdown',
      '```text',
      'example',
      '```',
      block(result),
      '````'
    ].join('\n');
    const observed = observe(transcript);
    assert.equal(observed.status, 0, observed.stderr);
    assert.equal(JSON.parse(observed.stdout).reason, 'missing-result');
  });

  it('requires a whole quiet window and starts it again when terminal output changes', () => {
    const pending = {
      ...wait,
      reason: 'timeout',
      ended: false,
      status: 'working'
    };
    const poll = (text: string, now: number, previous?: unknown) => {
      const observed = observe(text, { waited: pending, previous, now });
      assert.equal(observed.status, 0, observed.stderr);
      return JSON.parse(observed.stdout);
    };
    const first = poll('working', 100);
    assert.equal(first.state, 'working');
    assert.equal(poll('working', 159, first.observation).state, 'working');
    const changed = poll('still working', 160, first.observation);
    assert.equal(changed.state, 'working');
    assert.equal(
      poll('still working', 220, changed.observation).reason,
      'silent'
    );
  });

  it('reports hung Codex and Claude workers as silent while their live status redraws', () => {
    const waited = {
      ...wait,
      reason: 'timeout',
      ended: false,
      status: 'working'
    };
    for (const [before, after] of [
      [
        '◐ Working (59s • esc to interrupt)',
        '◓ Working (1m 59s • esc to interrupt)'
      ],
      ['✻ Thinking… (59s · ↓ 84 tokens)', '✽ Thinking… (1m 59s · ↓ 96 tokens)']
    ]) {
      const history = 'Running checks';
      const first = observe(`${before}\n\n› Prompt`, { waited, history });
      assert.equal(first.status, 0, first.stderr);
      const previous = JSON.parse(first.stdout).observation;
      const later = observe(`${after}\n\n› Prompt`, {
        waited,
        history,
        now: 160,
        previous
      });
      assert.equal(later.status, 0, later.stderr);
      assert.deepEqual(JSON.parse(later.stdout), {
        state: 'indeterminate',
        wait: waited,
        reason: 'silent',
        observation: previous
      });
    }
  });

  it('starts a new quiet window when a row enters native scrollback', () => {
    const waited = {
      ...wait,
      reason: 'timeout',
      ended: false,
      status: 'working'
    };
    const screen = 'Working…\n\n› Prompt';
    const first = observe(screen, { waited, history: 'Running checks' });
    assert.equal(first.status, 0, first.stderr);
    const previous = JSON.parse(first.stdout).observation;
    const changed = observe(screen, {
      waited,
      history: 'Running checks\nLint passed',
      now: 160,
      previous
    });
    assert.equal(changed.status, 0, changed.stderr);
    const { state, observation } = JSON.parse(changed.stdout);
    assert.equal(state, 'working');
    assert.equal(observation.since, 160);
  });

  it('counts committed output in an unfilled viewport while ignoring spinner redraws', () => {
    const waited = {
      ...wait,
      reason: 'timeout',
      ended: false,
      status: 'working'
    };
    const poll = (
      line: string,
      spinner: string,
      now: number,
      previous?: unknown
    ) => {
      const screen = `${line}\n${spinner}\n› Prompt`;
      const observed = observe(screen, { waited, history: '', now, previous });
      assert.equal(observed.status, 0, observed.stderr);
      return JSON.parse(observed.stdout);
    };
    const first = poll('', '• Working (1s • esc to interrupt)', 100);
    const redraw = poll(
      '',
      '• Working (59s • esc to interrupt)',
      159,
      first.observation
    );
    assert.deepEqual(redraw.observation, first.observation);
    const linuxRedraw = poll(
      '',
      '* Lollygagging… (1m · ↓ 12.8k tokens)',
      160,
      redraw.observation
    );
    assert.equal(linuxRedraw.reason, 'silent');
    assert.deepEqual(linuxRedraw.observation, first.observation);
    const changed = poll(
      'Lint passed',
      '✢ Lollygagging… (1m 1s · ↓ 12.9k tokens)',
      161,
      linuxRedraw.observation
    );
    assert.equal(changed.state, 'working');
    assert.equal(changed.observation.since, 161);
  });

  it('counts committed Claude Code output above the composer in an unfilled viewport', () => {
    const waited = {
      ...wait,
      reason: 'timeout',
      ended: false,
      status: 'working'
    };
    const screen = (lines: string[]) =>
      [
        '❯ Run the checks',
        ...lines,
        '✢ Lollygagging… (1m · ↓ 12.8k tokens)',
        '────────────────────',
        '❯\u00a0',
        '────────────────────',
        '  ⏵⏵ bypass permissions on (shift+tab to cycle)'
      ].join('\n');
    const options = { waited, history: '', rows: 12 };
    const first = observe(screen(['● Running checks']), options);
    assert.equal(first.status, 0, first.stderr);
    const changed = observe(screen(['● Running checks', '● Lint passed']), {
      ...options,
      now: 160,
      previous: JSON.parse(first.stdout).observation
    });
    assert.equal(changed.status, 0, changed.stderr);
    const { state, observation } = JSON.parse(changed.stdout);
    assert.equal(state, 'working');
    assert.equal(observation.since, 160);
  });

  it('keeps waiting when the issue lock has a fresh heartbeat despite unchanged output', () => {
    const waited = {
      ...wait,
      reason: 'timeout',
      ended: false,
      status: 'working'
    };
    const screen = 'Working…\n\n› Prompt';
    const history = 'Running checks';
    const first = observe(screen, { waited, history, heartbeat: true });
    assert.equal(first.status, 0, first.stderr);
    const previous = JSON.parse(first.stdout).observation;
    const later = observe(screen, {
      waited,
      history,
      heartbeat: true,
      previous,
      now: 161
    });
    assert.equal(later.status, 0, later.stderr);
    assert.equal(JSON.parse(later.stdout).state, 'working');
    const released = observe(screen, {
      waited,
      history,
      previous: JSON.parse(later.stdout).observation,
      now: 162
    });
    assert.equal(released.status, 0, released.stderr);
    assert.equal(JSON.parse(released.stdout).observation.since, 162);
  });

  it('keeps launcher failures separate from indeterminate results and preserves a witnessed exit', () => {
    const waited = { ...wait, reason: 'exit', exit_code: 17 };
    const exited = observe('❯ Unit result\n' + block(result), { waited });
    assert.equal(exited.status, 0, exited.stderr);
    assert.deepEqual(JSON.parse(exited.stdout), {
      state: 'indeterminate',
      wait: waited,
      reason: 'missing-result'
    });
    const blocked = observe('', {
      waited: { ...wait, status: 'blocked' },
      readFails: true
    });
    assert.equal(blocked.status, 0, blocked.stderr);
    assert.equal(JSON.parse(blocked.stdout).reason, 'waiting-for-input');
    for (const [options, code] of [
      [{ waitFails: true }, 9],
      [{ readFails: true }, 8]
    ] as const) {
      const failed = observe('', options);
      assert.equal(failed.status, code, failed.stderr);
      assert.equal(failed.stdout, '');
    }
  });

  it('checks station outcomes and decision records while allowing added fields', () => {
    const decision = {
      version: 1,
      id: 'format',
      question: 'Which format?',
      options: [{ id: 'json', text: 'Use JSON.' }],
      recommended: 'json',
      dependsOn: [],
      status: 'answerable',
      target: { type: 'issue', ref: issue, revision: '2026-12-01T12:00:00Z' },
      answer: null
    };
    const refined = {
      ...result,
      station: 'refine',
      outcome: 'awaitingAnswers',
      recorded: 'awaitingApproval',
      branch: null,
      pr: null,
      head: null,
      round: null,
      questions: [decision],
      added: true
    };
    const implemented = {
      ...result,
      station: 'implement',
      outcome: 'awaitingReview'
    };
    const pending = {
      ...refined,
      recorded: null,
      pendingWrite: { path: '/tmp/proposal', hash: result.head },
      questions: [
        { ...decision, target: { ...decision.target, proposal: result.head } }
      ]
    };
    for (const value of [refined, pending, implemented]) {
      const observed = observe('⏺ Done.\n' + block(value), {
        station: value.station
      });
      assert.equal(observed.status, 0, observed.stderr);
      assert.deepEqual(JSON.parse(observed.stdout).result, value);
    }
    for (const value of [
      { ...refined, round: 1 },
      { ...refined, outcome: 'accepted' },
      { ...refined, questions: [{ ...decision, recommended: 'csv' }] },
      { ...refined, questions: [{ ...decision, answer: { option: 'json' } }] }
    ]) {
      const observed = observe('⏺ Done.\n' + block(value), {
        station: 'refine'
      });
      assert.equal(observed.status, 0, observed.stderr);
      assert.equal(JSON.parse(observed.stdout).reason, 'invalid-result');
    }
  });

  it('rejects a pending write without its blob hash', () => {
    const observed = observe(
      '⏺ Done.\n' +
        block({
          version: 2,
          station: 'refine',
          issue,
          outcome: 'awaitingWrite',
          recorded: null,
          branch: null,
          pr: null,
          head: null,
          round: null,
          questions: [],
          pendingWrite: { path: '/tmp/proposal' }
        }),
      { station: 'refine' }
    );
    assert.equal(observed.status, 0, observed.stderr);
    assert.equal(JSON.parse(observed.stdout).reason, 'invalid-result');
  });

  it('accepts pending writes only on eligible refine results', () => {
    const pendingWrite = { path: '/tmp/proposal', hash: result.head };
    const refined = {
      ...result,
      station: 'refine',
      outcome: 'awaitingWrite',
      branch: null,
      pr: null,
      head: null,
      round: null
    };
    const implemented = {
      ...result,
      station: 'implement',
      outcome: 'awaitingReview'
    };
    for (const value of [
      refined,
      { ...refined, pendingWrite: null },
      { ...refined, pendingWrite },
      { ...refined, outcome: 'error', pendingWrite },
      { ...implemented, pendingWrite: null },
      { ...result, pendingWrite: null }
    ]) {
      const observed = observe('⏺ Done.\n' + block(value), {
        station: value.station
      });
      assert.equal(observed.status, 0, observed.stderr);
      assert.deepEqual(JSON.parse(observed.stdout).result, value);
    }
    for (const value of [
      { ...refined, pendingWrite: false },
      { ...refined, pendingWrite: { ...pendingWrite, path: 'relative/path' } },
      {
        ...refined,
        pendingWrite: { ...pendingWrite, hash: 'not-a-blob-hash' }
      },
      { ...refined, outcome: 'preview', pendingWrite },
      { ...implemented, pendingWrite },
      { ...result, pendingWrite }
    ]) {
      const observed = observe('⏺ Done.\n' + block(value), {
        station: value.station
      });
      assert.equal(observed.status, 0, observed.stderr);
      assert.equal(JSON.parse(observed.stdout).reason, 'invalid-result');
    }
  });
});

describe('review-issue reads CI against what was expected, never the first green', () => {
  interface Row {
    workflow: string;
    event: string;
    bucket: string;
    startedAt: string;
    link: string;
  }
  const FLIP = '2026-11-26T10:00:00Z';
  const BEFORE = '2026-11-26T09:50:00Z';
  const AFTER = '2026-11-26T10:00:10Z';
  /** A check; `created` is when its run was, which a job can start long after. */
  const row = (
    workflow: string,
    bucket: string,
    startedAt: string,
    event = 'pull_request',
    created = startedAt
  ): Row => ({
    workflow,
    event,
    bucket,
    startedAt,
    link: workflow
      ? `https://ghe.example.com/o/r/actions/runs/${Date.parse(created)}/job/1`
      : 'https://preview.example.com/1'
  });
  /** A check no workflow of the repository made: a deployment preview, another app's. */
  const app = (bucket: string, startedAt: string) =>
    row('', bucket, startedAt, '');

  /** What the API says of a run: its conclusion once it is over, else its status; `null` fails. */
  type Runs = string | null;

  /** The whole answer of one poll; `flip` is the newest un-draft, '' where there was none. */
  function poll(
    checks: Row[] | null | string,
    expected: string[],
    {
      flip = FLIP as string | null,
      head = BEFORE as string | null,
      moved = false,
      config = {},
      runs = 'success' as Runs | [draft: Runs, ready: Runs]
    } = {}
  ): {
    ci: string;
    left: number | null;
    ready: string;
    head: string | null;
    failures?: { workflow: string; name: string; link: string }[];
    evidence?: string;
    missingWorkflows?: string[];
    staleRuns?: { workflow: string; id: string }[];
    log: string;
  } {
    const [draft, ready] = Array.isArray(runs) ? runs : [runs, runs];
    const states: [string, Runs][] = [
      [BEFORE, draft],
      [AFTER, ready]
    ];
    const flips = [
      [{ event: 'ready_for_review', created_at: '2026-11-25T10:00:00Z' }],
      [{ event: 'labeled', created_at: AFTER }],
      [{ event: 'ready_for_review', created_at: flip }]
    ];
    const done = workLoop(
      config,
      ['ci', '96', 'ghe.example.com/o/r', ...expected],
      '',
      forge('gh', [
        ['/timeline', flip === null ? null : flip ? flips : [[]]],
        [
          'pr view 96',
          moved
            ? 'if [ -e head-read ]; then echo def; else touch head-read; echo abc; fi'
            : [{ headRefOid: 'abc' }]
        ],
        [
          'repos/o/r/commits/abc',
          head === null ? null : [{ commit: { committer: { date: head } } }]
        ],
        ['pr checks', Array.isArray(checks) ? [checks] : checks],
        ...states.map(([at, state]): [string, unknown[] | null] => {
          const over = ['success', 'failure', 'cancelled', 'skipped'];
          return [
            `repos/o/r/actions/runs/${Date.parse(at)} --hostname ghe.example.com`,
            state === null
              ? null
              : over.includes(state)
                ? [{ created_at: at, status: 'completed', conclusion: state }]
                : [{ created_at: at, status: state, conclusion: null }]
          ];
        })
      ])
    );
    assert.equal(done.status, 0, done.stderr);
    return { ...JSON.parse(done.stdout), log: done.stderr };
  }
  const reading = (rows: Row[], expected: string[], flip = FLIP) =>
    poll(rows, expected, { flip }).ci;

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
    const stale = poll(draft, ['CI']);
    assert.equal(stale.ci, 'missing');
    assert.deepEqual(stale.staleRuns, [
      { workflow: 'CI', id: String(Date.parse(BEFORE)) }
    ]);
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

  it('a job of the draft’s run that starts after the un-draft still belongs to the draft', () => {
    const late = (bucket: string) =>
      row('CI', bucket, AFTER, 'pull_request', BEFORE);
    for (const skipped of [row('CI', 'skipping', BEFORE), late('skipping')]) {
      const draft = [skipped, late('pass')];
      assert.equal(reading(draft, ['CI']), 'missing');
      assert.equal(reading([skipped, late('pending')], ['CI']), 'missing');
      assert.equal(reading([...draft, app('pass', AFTER)], ['CI']), 'missing');
      assert.equal(reading([skipped, late('fail')], ['CI']), 'red');
      for (const [bucket, ci] of [
        ['pending', 'pending'],
        ['pass', 'green'],
        ['fail', 'red'],
        ['skipping', 'missing']
      ] as const)
        assert.equal(reading([...draft, row('CI', bucket, AFTER)], ['CI']), ci);
    }
  });

  it('the draft’s summary is no pass where gh shows the new run’s skip in place of the draft’s', () => {
    assert.equal(
      reading(
        [row('CI', 'skipping', AFTER), row('CI', 'pass', BEFORE)],
        ['CI']
      ),
      'missing'
    );
  });

  it('a pass of a draft’s run that is not over counts only once nothing can be skipped any more', () => {
    const draft = (bucket: string, runs: string) =>
      poll([row('CI', bucket, BEFORE)], ['CI'], { runs }).ci;
    assert.equal(draft('pass', 'in_progress'), 'pending');
    assert.equal(draft('pending', 'in_progress'), 'pending');
    assert.equal(draft('fail', 'in_progress'), 'red');
    assert.equal(draft('pass', 'success'), 'green');
  });

  it('a passing job is no pass of its run until that run is over', () => {
    const draft = [row('CI', 'skipping', BEFORE), row('CI', 'pass', BEFORE)];
    const at = (rows: Row[], state: string, flip = FLIP) =>
      poll(rows, ['CI'], { flip, runs: ['success', state] }).ci;
    const pass = row('CI', 'pass', AFTER);
    for (const open of ['queued', 'in_progress', 'waiting'])
      assert.equal(at([...draft, pass], open), 'pending');
    for (const [rows, flip] of [
      [[...draft, pass], FLIP], // gated on the draft
      [[pass], FLIP], // nothing left of the draft’s run
      [[pass], ''] // never was a draft
    ] as const) {
      assert.equal(at([...rows], 'in_progress', flip), 'pending');
      const red = [...rows, row('CI', 'fail', AFTER)];
      assert.equal(at(red, 'in_progress', flip), 'red');
      assert.equal(at([...rows], 'success', flip), 'green');
      // Over, but not passed: the job that says so has no row yet, or never gets one.
      assert.equal(at([...rows], 'cancelled', flip), 'pending');
      assert.equal(at([...rows], 'failure', flip), 'pending');
    }
  });

  it('a run that has only skipped so far is waited for until it is over', () => {
    const skips = (at: string, state: string, expected: string[]) =>
      poll([row('CI', 'skipping', at)], expected, { runs: state }).ci;
    for (const expected of [[], ['CI']]) {
      const silent = expected.length ? 'missing' : 'none';
      assert.equal(skips(AFTER, 'in_progress', expected), 'pending');
      assert.equal(skips(AFTER, 'skipped', expected), silent);
      assert.equal(skips(BEFORE, 'in_progress', expected), silent);
    }
  });

  it('a draft’s run that is still testing is waited for, whatever a sibling job skipped', () => {
    const at = (bucket: string, state: string, expected: string[] = []) =>
      poll(
        [row('CI', 'skipping', BEFORE), row('CI', bucket, BEFORE)],
        expected,
        { runs: state }
      ).ci;
    for (const expected of [[], ['CI']]) {
      assert.equal(at('pending', 'in_progress', expected), 'pending');
      assert.equal(at('pass', 'in_progress', expected), 'pending'); // a job behind `needs` is next
      assert.equal(at('fail', 'in_progress', expected), 'red');
    }
    assert.equal(at('pass', 'success'), 'none');
    assert.equal(at('pass', 'success', ['CI']), 'missing');
    // Every row skipped: the draft gate, which nothing is waited for.
    assert.equal(at('skipping', 'in_progress'), 'none');
    assert.equal(at('skipping', 'in_progress', ['CI']), 'missing');
  });

  it('a check without a run of its own does not stand for an expected workflow', () => {
    // What a job reports through the checks API carries the workflow’s name and no run.
    const report = {
      ...row('CI', 'pass', AFTER),
      link: 'https://ghe.example.com/o/r/runs/7'
    };
    assert.equal(reading([report], ['CI']), 'missing');
    assert.equal(reading([report, row('CI', 'pass', AFTER)], ['CI']), 'green');
  });

  it('a passing job whose run cannot be read is unreadable, with an un-draft or without', () => {
    for (const flip of [FLIP, ''])
      assert.equal(
        poll([row('CI', 'pass', AFTER)], ['CI'], { runs: null, flip }).ci,
        'unreadable'
      );
  });

  it('a read that fails hides nothing it does not decide', () => {
    const failed = app('fail', AFTER);
    const ci = row('CI', 'pass', AFTER);
    const push = row('Nightly', 'pass', BEFORE, 'push');
    const lost = (rows: Row[], expected: string[], runs: [Runs, Runs]) =>
      poll(rows, expected, { runs }).ci;
    assert.equal(lost([failed, push], [], [null, null]), 'red');
    assert.equal(lost([ci, push], ['CI'], [null, 'success']), 'green');
    assert.equal(lost([failed, ci], ['CI'], ['success', null]), 'red');
    assert.equal(lost([ci], ['CI', 'B'], ['success', null]), 'missing');
    const open = app('pending', AFTER);
    assert.equal(lost([open, ci], ['CI'], ['success', null]), 'pending');
  });

  it('a visible failure is red without reading any run', () => {
    const failed = { ...row('CI', 'fail', AFTER), name: 'typecheck' };
    const rows = [failed, row('B', 'pending', BEFORE)];
    const { ci, head, evidence, failures, log } = poll(rows, ['CI', 'B'], {
      runs: null
    });
    assert.deepEqual(
      [ci, head, evidence, log],
      ['red', 'abc', 'runs-unchecked', '']
    );
    assert.deepEqual(failures, [
      { workflow: 'CI', name: 'typecheck', link: failed.link }
    ]);
  });

  it('nothing expected and nothing reported is none, not green', () => {
    assert.equal(reading([], []), 'none');
    assert.equal(reading([row('CI', 'skipping', AFTER)], []), 'none');
  });

  it('a check no workflow made counts whenever it ran, expected workflows or not', () => {
    const ci = row('CI', 'pass', AFTER);
    for (const at of [BEFORE, AFTER])
      for (const [bucket, alone] of [
        ['pass', 'green'],
        ['fail', 'red'],
        ['pending', 'pending'],
        ['cancel', 'pending'],
        ['skipping', 'none']
      ] as const) {
        const check = app(bucket, at);
        assert.equal(reading([check], []), alone);
        assert.equal(
          reading([check], ['CI']),
          alone === 'red' ? 'red' : 'missing'
        );
        assert.equal(
          reading([check, ci], ['CI']),
          alone === 'none' ? 'green' : alone
        );
      }
  });

  it('one app that skipped on the draft takes no other app’s result with it', () => {
    const skipped = app('skipping', BEFORE);
    assert.equal(reading([skipped, app('pending', BEFORE)], []), 'pending');
    assert.equal(reading([skipped, app('pass', BEFORE)], []), 'green');
  });

  it('a cancelled run is waited through, whatever a later run passed', () => {
    assert.equal(reading([row('CI', 'cancel', AFTER)], ['CI']), 'pending');
    const rows = [row('CI', 'cancel', BEFORE), row('CI', 'pass', AFTER)];
    for (const flip of [FLIP, ''])
      assert.equal(
        poll(rows, ['CI'], { flip, runs: ['cancelled', 'success'] }).ci,
        'pending'
      );
  });

  it('a pull request without any check, which gh reports as an error, is an empty list', () => {
    const silent = `echo "no checks reported on the 'ai/7' branch" >&2; exit 1`;
    assert.equal(poll(silent, []).ci, 'none');
    assert.equal(poll(silent, ['CI']).ci, 'missing');
  });

  it('a pending or a failing list counts although gh exits non-zero', () => {
    const rows = (bucket: string) =>
      `echo '${JSON.stringify([row('CI', bucket, AFTER)])}'; exit 8`;
    assert.equal(poll(rows('pending'), ['CI']).ci, 'pending');
    assert.equal(poll(rows('fail'), ['CI']).ci, 'red');
  });

  it('checks or a timeline that cannot be read are unreadable, never none or green', () => {
    assert.equal(poll(null, []).ci, 'unreadable');
    assert.equal(poll('exit 1', []).ci, 'unreadable');
    for (const bucket of ['pass', 'fail'])
      assert.equal(
        poll([row('CI', bucket, AFTER)], ['CI'], { flip: null }).ci,
        'unreadable'
      );
  });

  it('distinguishes missing workflows, an unreadable list and a head move', () => {
    const green = row('CI', 'pass', AFTER);
    const missing = poll([green], ['CI', 'release']);
    assert.equal(missing.ci, 'missing');
    assert.deepEqual(missing.missingWorkflows, ['release']);

    const unreadable = poll("echo 'PRIVATE (HTTP 403)' >&2; exit 1", ['CI']);
    assert.match(unreadable.log, /403, request permission/);
    assert.doesNotMatch(unreadable.log, /PRIVATE/);
    assert.equal(unreadable.ci, 'unreadable');
    assert.equal(unreadable.evidence, 'checks-unreadable');
    assert.equal(poll('echo \'[{"bucket":"unknown"}]\'', []).ci, 'unreadable');

    const conflicting = poll([green], ['CI'], { moved: true });
    assert.equal(conflicting.ci, 'unreadable');
    assert.equal(conflicting.head, 'abc');
    assert.equal(conflicting.evidence, 'head-changed-to: def');
  });

  it('the deadline counts from the later of the un-draft and the head’s commit', () => {
    const ago = (seconds: number) =>
      new Date(Date.now() - seconds * 1000).toISOString().slice(0, 19) + 'Z';
    const left = (flip: string, head: string | null, config = {}) =>
      poll([], ['CI'], { flip, head, config }).left;
    const near = (got: number | null, want: number) =>
      assert.ok(got !== null && Math.abs(got - want) < 60, `${got} ≉ ${want}`);
    near(left(ago(100), ago(500)), 500);
    near(left(ago(90000), ago(200)), 400); // a re-work round flips nothing
    near(left('', ago(200)), 400); // never was a draft
    near(left(ago(100), null), 500);
    near(left(ago(599), null), 1);
    assert.equal(left(ago(90000), ago(90000)), 0);
    assert.equal(left('', null), null); // no base is no deadline, and no zero
  });

  it('a commit pushed long after it was made has its time from the newest run on', () => {
    const ago = (seconds: number) =>
      new Date(Date.now() - seconds * 1000).toISOString().slice(0, 19) + 'Z';
    const left = (flip: string, head: string | null, created: string[]) => {
      const row = (at: string) => ({
        workflow: 'CI',
        event: 'pull_request',
        bucket: 'pending',
        link: `https://ghe.example.com/o/r/actions/runs/${Date.parse(at)}/job/1`
      });
      const done = workLoop(
        {},
        ['ci', '96', 'ghe.example.com/o/r', 'CI'],
        '',
        forge('gh', [
          [
            '/timeline',
            [flip ? [{ event: 'ready_for_review', created_at: flip }] : []]
          ],
          ['pr view 96', [{ headRefOid: 'abc' }]],
          [
            'repos/o/r/commits/abc',
            head === null ? null : [{ commit: { committer: { date: head } } }]
          ],
          ['pr checks', [created.map(row)]],
          ...created.map((at): [string, unknown[]] => [
            `repos/o/r/actions/runs/${Date.parse(at)} `,
            [{ created_at: at, status: 'in_progress', conclusion: null }]
          ])
        ])
      );
      assert.equal(done.status, 0, done.stderr);
      const answer = JSON.parse(done.stdout);
      assert.equal(answer.ci, 'pending');
      return answer.left as number | null;
    };
    const near = (got: number | null, want: number) =>
      assert.ok(got !== null && Math.abs(got - want) < 60, `${got} ≉ ${want}`);
    near(left(ago(90000), ago(1800), [ago(15)]), 585);
    near(left(ago(90000), ago(1800), [ago(15), ago(300)]), 585);
    near(left('', ago(1800), [ago(15)]), 585); // never was a draft
    near(left(ago(90000), ago(200), [ago(400)]), 400); // an earlier run moves nothing
    // Committed before the un-draft, pushed after it.
    near(left(ago(3600), ago(5400), [ago(90)]), 510);
    // A first round counts from the un-draft: the draft's runs are older.
    near(left(ago(400), ago(1800), [ago(1700)]), 200);
  });

  it('a check without an Actions run has its time from the start the forge reports', () => {
    const ago = (seconds: number) =>
      new Date(Date.now() - seconds * 1000).toISOString().slice(0, 19) + 'Z';
    const left = (starts: string[], head = ago(7200)) => {
      const rows = starts.map((at) => app('pending', at));
      const answer = poll(rows, [], { flip: ago(172800), head });
      assert.equal(answer.ci, 'pending');
      return answer.left;
    };
    const near = (got: number | null, want: number) =>
      assert.ok(got !== null && Math.abs(got - want) < 60, `${got} ≉ ${want}`);
    near(left([ago(60)]), 540);
    near(left([ago(60), ago(300)]), 540);
    near(left([ago(60)], ago(20)), 580); // an earlier start moves nothing
    // gh prints Go's zero time for a check that has not started.
    const zero = '0001-01-01T00:00:00Z';
    near(left([zero, ago(60), '']), 540);
    for (const none of ['', zero]) {
      near(left([none], ago(200)), 400);
      const alone = poll([app('pending', none)], [], { flip: '', head: null });
      assert.deepEqual([alone.ci, alone.left], ['pending', null]);
    }
    // A job of an Actions run still counts by its run, however late it started.
    const late = row('CI', 'pending', ago(10), 'pull_request', BEFORE);
    const { left: rest } = poll([late], [], {
      flip: ago(400),
      runs: 'in_progress'
    });
    near(rest, 200);
  });
});

describe('review-issue marks ready only the head it reviewed', () => {
  it('returns one unreadable CI verdict when the request lacks a matching Git remote', () => {
    const done = workLoop(
      {},
      ['ci', '96', 'github.com/o/r'],
      '',
      forge('gh', [['pr view', null]]),
      (dir) => {
        spawnSync(
          'git',
          ['remote', 'add', 'origin', 'https://github.com/fork/r.git'],
          { cwd: dir }
        );
      }
    );
    assert.equal(done.status, 0, done.stderr);
    assert.equal(JSON.parse(done.stdout).ci, 'unreadable');
    assert.match(done.stderr, /needs one verified repository/);
  });

  it('marks a request in the verified upstream repository when origin is a fork', () => {
    const done = workLoop(
      {},
      ['ready', '96', 'github.com/o/r', 'aaa'],
      '',
      forge('gh', [
        ['pr view 96', [{ state: 'OPEN', headRefOid: 'aaa', isDraft: true }]],
        ['pr ready 96 --repo github.com/o/r', 'exit 0']
      ]),
      (dir) => {
        spawnSync(
          'git',
          ['remote', 'add', 'origin', 'https://github.com/fork/r.git'],
          { cwd: dir }
        );
        spawnSync(
          'git',
          ['remote', 'add', 'upstream', 'https://github.com/o/r.git'],
          { cwd: dir }
        );
      }
    );
    assert.equal(done.status, 0, done.stderr);
    assert.equal(done.stdout, 'ready\n');
    assert.match(
      done.stderr,
      /Destination: github github\.com\/o\/r \(upstream\)/
    );
  });

  /** What `ready` said, and whether it flipped the draft. */
  function flip(
    view: Record<string, unknown> | null,
    ready = 'exit 0',
    state = 'OPEN'
  ) {
    const done = workLoop(
      {},
      ['ready', '96', 'github.com/o/r', 'aaa'],
      '',
      forge('gh', [
        ['pr view 96', view && [{ state, ...view }]],
        ['pr ready 96', `echo flipped >&2; ${ready}`]
      ])
    );
    return [
      done.stdout.trim(),
      done.status,
      done.stderr.includes('flipped')
    ] as const;
  }

  it('a draft at the reviewed head is marked, one that is ready already is left', () => {
    assert.deepEqual(flip({ headRefOid: 'aaa', isDraft: true }), [
      'ready',
      0,
      true
    ]);
    assert.deepEqual(flip({ headRefOid: 'aaa', isDraft: false }), [
      'ready',
      0,
      false
    ]);
  });

  it('a head that moved or cannot be read is not marked', () => {
    assert.deepEqual(flip({ headRefOid: 'bbb', isDraft: true }), [
      'moved bbb',
      1,
      false
    ]);
    assert.deepEqual(flip(null), ['moved', 1, false]);
  });

  it('a request somebody closed is not marked, whatever its head', () => {
    for (const [headRefOid, isDraft] of [
      ['aaa', true],
      ['aaa', false],
      ['bbb', true]
    ])
      assert.deepEqual(flip({ headRefOid, isDraft }, 'exit 0', 'CLOSED'), [
        'closed',
        1,
        false
      ]);
  });

  it('a merge app does not end the review of the head it merged', () => {
    assert.deepEqual(
      flip({ headRefOid: 'aaa', isDraft: false }, 'exit 0', 'MERGED'),
      ['ready', 0, false]
    );
  });

  it('an answer without a state is unreadable, neither open nor closed', () => {
    assert.deepEqual(
      flip({ state: undefined, headRefOid: 'aaa', isDraft: true }),
      ['unreadable', 1, false]
    );
  });

  it('a draft state it cannot read, or a refused flip, is never "already ready"', () => {
    assert.deepEqual(flip({ headRefOid: 'aaa', isDraft: '' }), [
      'unreadable',
      1,
      false
    ]);
    assert.deepEqual(flip({ headRefOid: 'aaa', isDraft: true }, 'exit 1'), [
      'unreadable',
      1,
      true
    ]);
  });
});

describe('on GitLab the merge request is marked ready and its pipeline is the CI', () => {
  const config = {};
  const at = 'gitlab.example.invalid/group/sub/app';
  const path = 'api projects/group%2Fsub%2Fapp';
  const host = '--hostname gitlab.example.invalid';
  const flipped = `mr update 5 --repo https://${at} --ready`;

  it('holds a ready mutation if the effective push URL changed after the request read', () => {
    const done = workLoop(
      config,
      ['ready', '5', at, 'aaa'],
      '',
      forge('glab', [
        [
          `${path}/merge_requests/5 ${host}`,
          'git remote set-url --push origin https://different.example.invalid/group/sub/app.git; echo \'{"state":"opened","sha":"aaa","draft":true}\''
        ],
        [flipped, 'echo flipped >&2']
      ])
    );
    assert.equal(done.status, 1, done.stderr);
    assert.equal(done.stdout, 'unreadable\n');
    assert.match(done.stderr, /effective Git destination changed/);
    assert.doesNotMatch(done.stderr, /flipped/);
  });

  it('a draft at the reviewed head is marked, and no other', () => {
    const flip = (mr: unknown[] | null, update = 'exit 0') => {
      const done = workLoop(config, ['ready', '5', at, 'aaa'], '', {
        ...forge('gh', []),
        ...forge('glab', [
          [`${path}/merge_requests/5 ${host}`, mr],
          [flipped, `echo flipped >&2; ${update}`]
        ])
      });
      return [
        done.stdout.trim(),
        done.status,
        done.stderr.includes('flipped')
      ] as const;
    };
    assert.deepEqual(flip([{ state: 'opened', sha: 'aaa', draft: true }]), [
      'ready',
      0,
      true
    ]);
    assert.deepEqual(flip([{ state: 'opened', sha: 'aaa', draft: false }]), [
      'ready',
      0,
      false
    ]);
    assert.deepEqual(flip([{ state: 'opened', sha: 'bbb', draft: true }]), [
      'moved bbb',
      1,
      false
    ]);
    for (const unread of [null, ['']])
      assert.deepEqual(flip(unread), ['moved', 1, false]);
    assert.deepEqual(flip([{ state: 'opened', sha: 'aaa' }]), [
      'unreadable',
      1,
      false
    ]);
    assert.deepEqual(flip([{ sha: 'aaa', draft: true }]), [
      'unreadable',
      1,
      false
    ]);
    assert.deepEqual(
      flip([{ state: 'opened', sha: 'aaa', draft: true }], 'exit 1'),
      ['unreadable', 1, true]
    );
    for (const draft of [true, false])
      assert.deepEqual(flip([{ state: 'closed', sha: 'aaa', draft }]), [
        'closed',
        1,
        false
      ]);
    assert.deepEqual(flip([{ state: 'merged', sha: 'aaa', draft: false }]), [
      'ready',
      0,
      false
    ]);
  });

  /** An instant `ago` seconds back as GitLab prints it, in the instance's own offset. */
  const stamp = (ago: number, hours = 0) => {
    const local = new Date(Date.now() - ago * 1000 + hours * 3_600_000);
    const zone = `${hours < 0 ? '-' : '+'}0${Math.abs(hours)}:00`;
    return local.toISOString().replace('Z', hours === 0 ? 'Z' : zone);
  };
  const note = (created_at: string, body: string, system = true) => ({
    created_at,
    body,
    system
  });
  const flipNote = 'marked this merge request as **ready**';
  const poll = (
    mr: Record<string, unknown> | null | '',
    {
      expected = [] as string[],
      notes = [[]] as unknown[] | null,
      commit = { committed_date: stamp(100) } as unknown
    } = {}
  ) => {
    const { glab = '' } = forge('glab', [
      [`${path}/merge_requests/5 ${host}`, mr === null ? null : [mr]],
      [`${path}/merge_requests/5/notes?per_page=100&page=`, notes],
      [
        `${path}/repository/commits/aaa ${host}`,
        commit === null ? null : [commit]
      ]
    ]);
    const done = workLoop(config, ['ci', '5', at, ...expected], '', {
      ...forge('gh', []),
      glab: belowFirstLine(glab, 'echo "tried: $*" >&2')
    });
    assert.equal(done.status, 0, done.stderr);
    // Whatever the answer is, it comes from these two reads and not from a call nobody stubbed.
    for (const read of [
      `${path}/merge_requests/5 ${host}`,
      `${path}/merge_requests/5/notes?per_page=100&page=1 ${host}`
    ])
      assert.ok(done.stderr.includes(`tried: ${read}\n`), done.stderr);
    return JSON.parse(done.stdout) as {
      ci: string;
      left: number | null;
      ready: string;
      created: string;
    };
  };
  const on = (
    status: string,
    sha = 'aaa',
    ref = 'refs/merge-requests/5/head',
    source = 'merge_request_event',
    created_at = '2026-12-01T02:05:00.123+02:00'
  ) => ({
    sha: 'aaa',
    head_pipeline: { sha, ref, status, source, created_at }
  });

  it('the pipeline of the head decides', () => {
    for (const [status, ci] of [
      ['success', 'green'],
      ['failed', 'red'],
      ['running', 'pending'],
      ['manual', 'pending'],
      ['canceled', 'pending'],
      ['new-in-a-later-version', 'unreadable']
    ] as const)
      assert.equal(poll(on(status), { expected: ['pipeline'] }).ci, ci, status);
  });

  it('no pipeline, a skipped one or an earlier head’s says nothing about this head', () => {
    for (const mr of [
      { sha: 'aaa', head_pipeline: null },
      on('skipped'),
      on('success', 'bbb')
    ]) {
      assert.equal(poll(mr).ci, 'none');
      assert.equal(poll(mr, { expected: ['pipeline'] }).ci, 'missing');
    }
  });

  it('a branch’s or a schedule’s pipeline on the same commit is not the merge request’s', () => {
    for (const source of ['push', 'schedule'])
      for (const status of ['success', 'failed', 'running']) {
        const mr = on(status, 'aaa', 'topic', source);
        assert.equal(poll(mr).ci, 'none');
        const { ci, created } = poll(mr, { expected: ['pipeline'] });
        assert.deepEqual([ci, created], ['missing', '']);
      }
  });

  it('a draft’s pipeline counts, and its creation says that it is older than the un-draft', () => {
    const notes = [[note('2026-12-01T01:00:00.000Z', flipNote)]];
    const [draft, after] = ['00:05', '01:05'].map((time) =>
      poll(
        on(
          'success',
          'aaa',
          'refs/merge-requests/5/head',
          'merge_request_event',
          `2026-12-01T${time}:00.123Z`
        ),
        { notes }
      )
    );
    assert.ok(draft && after);
    assert.deepEqual([draft.ci, after.ci], ['green', 'green']);
    assert.equal(draft.created, '2026-12-01T00:05:00Z');
    assert.ok(draft.created < draft.ready && after.ready < after.created);
    // In the same zone as `ready`, whatever the instance prints.
    assert.equal(poll(on('running')).created, '2026-12-01T00:05:00Z');
  });

  it('what cannot be read or tied to the head is unreadable, never none or green', () => {
    const merged = on('success', 'ccc', 'refs/merge-requests/5/merge');
    for (const ci of [
      poll(merged).ci,
      poll({ sha: 'aaa' }).ci, // an account that may not read pipelines is shown no key
      poll(null).ci,
      poll('').ci,
      poll(on('success'), { notes: null }).ci,
      poll(on('success'), { notes: [''] }).ci
    ])
      assert.equal(ci, 'unreadable');
  });

  it('the deadline counts from the later of the un-draft and the head’s commit', () => {
    const left = (notes: unknown[], commit: unknown) =>
      poll(on('running'), { notes: [notes], commit }).left;
    const near = (value: number | null, want: number) =>
      assert.ok(
        value !== null && Math.abs(value - want) <= 15,
        `${value}, not ${want}`
      );
    const commit = { committed_date: stamp(400, 2) };
    near(left([], commit), 200);
    near(left([note(stamp(100), flipNote)], commit), 500);
    near(left([note(stamp(100), `<p>${flipNote}</p>`)], commit), 500);
    near(left([note(stamp(500, -5), flipNote)], commit), 200);
    near(left([note(stamp(100), flipNote, false)], commit), 200); // a person's comment
    assert.equal(left([note(stamp(900), flipNote)], null), 0);
    const other = poll(on('running', 'bbb'), { notes: [[]], commit: null });
    assert.equal(other.left, null);
  });

  it('a commit pushed long after it was made has its time from its pipeline on', () => {
    const left = (sha: string, flip: number) =>
      poll(
        on(
          'running',
          sha,
          'refs/merge-requests/5/head',
          'merge_request_event',
          stamp(15, 2)
        ),
        {
          notes: [[note(stamp(flip), flipNote)]],
          commit: { committed_date: stamp(1800) }
        }
      ).left ?? assert.fail('no deadline');
    assert.ok(Math.abs(left('aaa', 90000) - 585) <= 15);
    assert.equal(left('bbb', 90000), 0); // an earlier head's
    assert.ok(Math.abs(left('aaa', 5) - 595) <= 15); // a first round
  });
});

// --- which revision an approval covers ------------------------------------------------------
//
// The recipes that read an issue's history were written against one tidy answer: one page of
// events, every revision in full. A second review named what a real history does instead —
// more than one page, more than a hundred edits, an edit that was deleted, a `diff` that is
// not the text — and that GitLab keeps label events somewhere else altogether. They are run
// against stored answers of each kind.

const between = (file: string, name: string) => {
  const text = readFileSync(join(ROOT, file), 'utf8');
  const from = text.indexOf(`# ${name}:begin`);
  const to = text.indexOf(`# ${name}:end`);
  assert.ok(
    from !== -1 && to > from,
    `${file}: the ${name} recipe lost its markers`
  );
  // A recipe inside a list item is indented with it; take that indentation off again.
  const indent = from - (text.lastIndexOf('\n', from) + 1);
  return text
    .slice(from, to)
    .split('\n')
    .map((line) => line.replace(new RegExp(`^ {0,${indent}}`), ''))
    .join('\n');
};

/** What the approval lookup prints, a review's by default, over the pages `against` takes. */
function inReview(
  tool: 'gh' | 'glab',
  pages: Record<string, unknown>,
  labels: Record<string, unknown>,
  how = 'review'
) {
  const of = (kind: string) =>
    Object.keys(pages)
      .filter((name) => name.startsWith(`${kind}-`))
      .toSorted()
      .map((name) => pages[name]);
  const done = workLoop(
    { work: { labels } },
    ['approved', tool === 'gh' ? 'github' : 'gitlab', '7', how],
    '',
    forge(tool, [
      ['resource_label_events', of('labels')],
      ['/notes', of('notes')],
      ['/timeline', of('timeline')],
      ['graphql', of('graphql')]
    ])
  );
  assert.equal(done.status, 0, done.stderr);
  return done.stdout
    .trim()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
}

/** Run a recipe against a forge that is a directory of stored pages: <kind>-<n>.json. */
function against(
  recipe: string,
  tool: 'gh' | 'glab',
  pages: Record<string, unknown>,
  vars: string
) {
  const dir = mkdtempSync(join(tmpdir(), 'recipe-pages-'));
  try {
    for (const [name, body] of Object.entries(pages))
      writeFileSync(join(dir, `${name}.json`), JSON.stringify(body));
    // Like the real tools with --paginate: one answer per page, a --jq filter run on each. A call
    // that names its page gets that one, and an empty list past the last.
    writeFileSync(
      join(dir, tool),
      `#!/bin/bash
if [ "${tool}" = glab ]; then
  [[ "$*" == *" --hostname gitlab.example.test" ]] || exit 1
fi
q=
for ((i = 1; i <= $#; i++)); do [ "\${!i}" = --jq ] && { j=$((i + 1)); q=\${!j}; }; done
case "$*" in
  *resource_label_events*) kind=labels ;;
  */notes*) kind=notes ;;
  */timeline*) kind=timeline ;;
  *graphql*) kind=graphql ;;
  *) echo "unexpected call: $*" >&2; exit 1 ;;
esac
re='[?&]page=([0-9]+)'
if [[ "$*" =~ $re ]]; then
  cat "${dir}/$kind-\${BASH_REMATCH[1]}.json" 2> /dev/null || echo '[]'
  exit 0
fi
for f in "${dir}"/$kind-*.json; do
  [ -e "$f" ] || continue
  if [ -n "$q" ]; then jq -r "$q" "$f"; else cat "$f"; fi
done
`,
      { mode: 0o755 }
    );
    const out = spawnSync('bash', ['-c', `${vars}\n${recipe}`], {
      encoding: 'utf8',
      env: { ...process.env, PATH: `${dir}:${process.env.PATH}` }
    });
    assert.equal(out.status, 0, out.stderr);
    return out.stdout
      .trim()
      .split('\n')
      .filter(Boolean)
      .map((line) => JSON.parse(line));
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const READY = 'ai: approved';
const CHANGES = 'ai: changes requested';
/** The variables the approval recipes read: a claim from the approved label, and a re-run. */
const CLAIM = `claim=1; label='${READY}'; ready='${READY}'; changes='${CHANGES}'`;
const RERUN = `claim=; label=; ready='${READY}'; changes='${CHANGES}'`;
const labelled = (
  at: string,
  login: string,
  event = 'labeled',
  name = READY
) => ({
  event,
  created_at: at,
  actor: { login, id: login === 'maintainer' ? 1001 : 555 },
  label: { name }
});
const issue = (
  body: string,
  edits: Record<string, unknown>[],
  total = edits.length
) => ({
  data: {
    repository: {
      issue: {
        body,
        lastEditedAt: edits.length ? '2026-11-21T07:30:00Z' : null,
        userContentEdits: {
          totalCount: total,
          pageInfo: { hasNextPage: false, endCursor: null },
          nodes: edits
        }
      }
    }
  }
});
const edit = (
  at: string,
  login: string | null,
  diff: string | null,
  deletedAt: string | null = null
) => ({
  editedAt: at,
  deletedAt,
  editor: login ? { login } : null,
  diff
});

describe('the pull requests that mention an issue are read in full or not at all', () => {
  const recipe = between(
    'skills/work/implement-issue/REFERENCE.md',
    'linked-prs'
  );
  const mention = (number: number, full_name = 'acme/app') => ({
    event: 'cross-referenced',
    source: { issue: { number, pull_request: {}, repository: { full_name } } }
  });

  /** The printed recipe in POSIX sh, against a forge that answers with these. */
  function linked(repo: string, timeline: string) {
    const dir = mkdtempSync(join(tmpdir(), 'linked-prs-'));
    try {
      writeFileSync(
        join(dir, 'gh'),
        `#!/bin/sh\nfor q; do :; done\ncase "$*" in\n'repo view'*) ${repo} ;;\n'api --hostname ghe.example.test repos/acme/app/issues/42/timeline '*) ${timeline} ;;\nesac\n`,
        { mode: 0o755 }
      );
      return spawnSync('sh', ['-c', `n=42\n${recipe}`], {
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${dir}:${process.env.PATH}`,
          host: 'ghe.example.test',
          qualified: 'ghe.example.test/acme/app',
          repository: 'acme/app',
          GH_REPO: 'github.com/other/default'
        }
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const page = (...events: unknown[]) =>
    `echo '${JSON.stringify(events)}' | jq -r "$q"`;

  it('every page, each number once, this repository only', () => {
    const done = linked(
      'echo acme/app',
      `${page(mention(51), mention(9))}; ${page(mention(51), mention(60, 'x/y'))}`
    );
    assert.equal(done.status, 0, done.stderr);
    assert.deepEqual(done.stdout.split('\n').filter(Boolean), ['9', '51']);
    const none = linked('echo acme/app', page());
    assert.deepEqual([none.status, none.stdout], [0, '']);
  });

  it('a failed read of the repository, the first or a later page is no list', () => {
    for (const [repo, timeline] of [
      ['exit 4', page(mention(51))],
      ['echo acme/app', 'exit 4'],
      ['echo acme/app', `${page(mention(51))}; exit 1`]
    ] as const) {
      const done = linked(repo, timeline);
      assert.notEqual(done.status, 0);
      assert.equal(done.stdout, '');
    }
  });
});

function windowsJq(real: string) {
  return `#!/bin/sh
case "$1" in
-b) shift; exec ${real} "$@" ;;
-brn) shift; exec ${real} -rn "$@" ;;
esac
out=$(${real} "$@"); status=$?
[ -z "$out" ] || printf '%s\\n' "$out" | sed "s/$/$(printf '\\r')/"
exit $status
`;
}

describe('GitHub worktree handoff', () => {
  const file = 'skills/work/implement-issue/trackers/github.md';
  const bound = {
    number: 808,
    author: { login: 'worker' },
    state: 'OPEN',
    baseRefName: 'dev',
    headRefName: 'ai/653-lifecycle',
    headRefOid: 'd'.repeat(40),
    isCrossRepository: false,
    isDraft: true
  };

  /** Run the worker's body check on a bound PR. Only the body edit can affect the forge. */
  function check(
    body: string,
    options: {
      repair?: boolean;
      fault?: string;
      snapshot?: object;
      ref?: string;
    } = {}
  ) {
    const { repair, fault = '', snapshot, ref = '653' } = options;
    const dir = mkdtempSync(join(tmpdir(), 'handoff-'));
    try {
      const expected = JSON.stringify({ ...bound, body, ...snapshot });
      writeFileSync(join(dir, 'pr'), expected);
      if (fault === 'windows') {
        const real = spawnSync('sh', ['-c', 'command -v jq'], {
          encoding: 'utf8'
        }).stdout.trim();
        writeFileSync(join(dir, 'jq'), windowsJq(real), { mode: 0o755 });
      }
      writeFileSync(
        join(dir, 'gh'),
        `#!/bin/sh
echo "$*" >>calls
case "$*" in
  'pr view 808 --repo ghe.test/o/r --json '*)
    case "$fault-$(grep -c view calls)" in
      failed-1|readback-2) cat pr; exit 1 ;;
      concurrent-1|overwritten-2) jq '.body += " edit"' pr ;;
      moved-1) jq '.headRefOid = "changed"' pr ;;
      *) cat pr ;;
    esac ;;
  'pr edit 808 --repo ghe.test/o/r --body-file -')
    [ "$fault" != denied ] || exit 1
    jq -Rs --slurpfile pr pr '$pr[0] + {body:.}' >edited && mv edited pr ;;
  *) exit 99 ;;
esac
`,
        { mode: 0o755 }
      );
      const done = spawnSync(
        'sh',
        ['-c', between(file, 'closing-declaration')],
        {
          cwd: dir,
          encoding: 'utf8',
          env: {
            ...bare(dir),
            PATH: `${dir}:${process.env.PATH}`,
            pr: '808',
            pr_repo: 'ghe.test/o/r',
            n: '653',
            actor: 'worker',
            ref,
            expected,
            fault,
            mode: repair ? 'repair' : 'verify'
          }
        }
      );
      return {
        status: done.status,
        stderr: done.stderr,
        calls: readFileSync(join(dir, 'calls'), 'utf8')
          .trim()
          .split('\n')
          .map((call) => call.split(' ')[1]),
        pr: JSON.parse(readFileSync(join(dir, 'pr'), 'utf8'))
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('holds a Refs-only handoff on recovery and lets the worker append once and verify', () => {
    const body =
      "## Summary\r\n\r\nIt's ready.\r\n\r\nRefs #653\r\nRefs #42\r\n";
    const recovery = check(body);
    assert.notEqual(recovery.status, 0);
    assert.deepEqual(recovery.calls, ['view']);
    const fixed = check(body, { repair: true });
    assert.equal(fixed.status, 0, fixed.stderr);
    assert.deepEqual(fixed.calls, ['view', 'edit', 'view']);
    assert.deepEqual(fixed.pr, { ...bound, body: `${body}\n\nCloses #653` });
  });

  it('keeps an existing declaration through rework without re-drafting or duplicating it', () => {
    const body = 'Refs #42\r\n\r\nCloses #653\r\n';
    const snapshot = { isDraft: false };
    for (const repair of [false, true]) {
      const ok = check(body, { repair, snapshot });
      assert.equal(ok.status, 0, ok.stderr);
      assert.deepEqual(ok.calls, ['view']);
      assert.deepEqual(ok.pr, { ...bound, isDraft: false, body });
    }
    assert.equal(
      check('Refs #653', { repair: true, snapshot }).pr.isDraft,
      false
    );
  });

  it('verifies a real declaration with the repository template and ignores prose fractions', () => {
    const template = readFileSync(
      join(ROOT, '.github/pull_request_template.md'),
      'utf8'
    );
    const body = `${template}\nFixes 3/4 of failures.\n\nCloses #653`;
    const got = check(body);
    assert.equal(got.status, 0, got.stderr);
    assert.deepEqual(got.calls, ['view']);
    for (const other of [
      'Fixes #42',
      'Resolves https://ghe.test/o/r/issues/42'
    ]) {
      const conflict = check(`${body}\n${other}`, { repair: true });
      assert.notEqual(conflict.status, 0, other);
      assert.deepEqual(conflict.calls, ['view']);
    }
  });

  it('counts only visible declarations after fenced examples and never edits into an open fence', () => {
    for (const fence of ['```', '~~~']) {
      const prefix = '## Example\n\n' + fence + 'sh\n';
      const visible = check(prefix + 'Fixes #42\n' + fence + '\n\nCloses #653');
      assert.equal(visible.status, 0, visible.stderr);
      assert.deepEqual(visible.calls, ['view']);
      for (const text of ['Closes #653\n' + fence, 'Refs #653']) {
        const hidden = check(prefix + text, { repair: true });
        assert.notEqual(hidden.status, 0, text);
        assert.deepEqual(hidden.calls, ['view']);
      }
    }
  });

  it('preserves the original CRLF body and recognizes success on native Windows jq', () => {
    const body = 'Refs #653\r\nA second line.';
    const repaired = check(body, { repair: true, fault: 'windows' });
    const wanted = `${body}\n\nCloses #653`;
    assert.equal(repaired.pr.body, wanted);
    assert.equal(repaired.status, 0, repaired.stderr);
    const ok = check(wanted, { fault: 'windows' });
    assert.equal(ok.status, 0, ok.stderr);
    assert.deepEqual(ok.calls, ['view']);
  });

  it('refuses another target, competing declarations and examples instead of editing them', () => {
    for (const body of [
      'Closes #6530',
      'Closes #653\nFixes o/r#42',
      'Closes #653\nCloses #653',
      'Resolves: https://ghe.test/o/r/issues/42',
      'See `Closes #653`',
      '> Closes #653',
      '~~~markdown\nCloses #653\n~~~',
      '<!--\nCloses #653\n-->',
      '<pre>\nCloses #653\n</pre>',
      'Text with `an example\nCloses #653\nend`.',
      '<pre class="plain">\nRefs #653',
      'Still `open',
      '~~~markdown\nRefs #653',
      '<!-- Refs #653'
    ]) {
      const conflict = check(body, { repair: true });
      assert.notEqual(conflict.status, 0, body);
      assert.deepEqual(conflict.calls, ['view'], body);
    }
  });

  it('stops on a failed or changed read and checks an uncertain edit without retry', () => {
    for (const fault of [
      'failed',
      'moved',
      'concurrent',
      'denied',
      'readback',
      'overwritten'
    ]) {
      const got = check('Refs #653', { repair: true, fault });
      assert.notEqual(got.status, 0, fault);
      assert.deepEqual(
        got.calls,
        ['failed', 'moved', 'concurrent'].includes(fault)
          ? ['view']
          : ['view', 'edit', 'view'],
        fault
      );
    }
  });

  it('requires complete binding metadata, keeping a Linear branch key distinct from the resolved GitHub number', () => {
    for (const snapshot of [
      { author: { login: 'another-user' } },
      { headRefOid: '' },
      { baseRefName: '' },
      { isDraft: null },
      { state: 'MERGED' },
      { isCrossRepository: true },
      { headRefName: 'ai/6530-lifecycle' }
    ]) {
      const got = check('Refs #653', { repair: true, snapshot });
      assert.notEqual(got.status, 0, JSON.stringify(snapshot));
      assert.deepEqual(got.calls, ['view']);
    }
    const ref = 'ENG-21';
    const snapshot = { headRefName: 'ai/ENG-21-lifecycle' };
    assert.equal(check('Closes #653', { ref, snapshot }).status, 0);
    assert.notEqual(check('Closes #653', { ref: 'ENG-2', snapshot }).status, 0);
  });
});

describe('GitHub worktree handoff and verdict reports', () => {
  const ready = 'ai: awaiting review';
  const accepted = 'ai: accepted';
  const github = { kind: 'github', github: [ready, 'bug'] };

  function report(source: object, labels: string[], fault = '') {
    const head = 'd'.repeat(40);
    const recipe = between(
      'skills/work/implement-issue/REFERENCE.md',
      'pr-mirror'
    );
    const done = spawnSync(
      'sh',
      [
        '-c',
        `
gh() {
  echo "$*" >&2
  printf %s "$response"
  [ "$fault" != failed ]
}
${recipe}`
      ],
      {
        encoding: 'utf8',
        env: {
          ...process.env,
          host: 'ghe.test',
          repository: 'o/r',
          pr: '808',
          head,
          source: JSON.stringify(source),
          mappings: JSON.stringify({
            labels: {
              awaitingReview: ready,
              accepted,
              reviewing: false,
              hold: 'ai: hold',
              needsTriage: 'triage',
              repo: 'repo: o/r'
            }
          }),
          link: fault === 'unlinked' ? 'absent' : 'linked',
          fault,
          response: JSON.stringify({
            number: 808,
            state: 'open',
            head: { sha: fault === 'moved' ? 'f'.repeat(40) : head },
            labels:
              fault === 'partial' ? null : labels.map((name) => ({ name }))
          })
        }
      }
    );
    assert.equal(done.status, 0, done.stderr);
    assert.equal(
      done.stderr.trim(),
      fault === 'unlinked' ? '' : 'api --hostname ghe.test repos/o/r/pulls/808'
    );
    return done.stdout.trim();
  }

  it('checks just the configured lifecycle labels in one non-blocking read', () => {
    assert.equal(
      report(github, [
        'AI: AWAITING REVIEW',
        'ai: hold',
        'repo: o/r',
        'triage'
      ]),
      'linked match'
    );
    assert.equal(report(github, ['enhancement']), 'linked absent');
    assert.equal(report(github, [accepted]), 'linked different');
    assert.equal(report(github, [ready, accepted]), 'linked different');
    assert.equal(report(github, [ready], 'failed'), 'linked unknown');
    assert.equal(report(github, [ready], 'moved'), 'linked unknown');
    assert.equal(report(github, [], 'partial'), 'linked unknown');
  });

  it('uses the GitHub label for synced issues and the Linear label otherwise, including removal', () => {
    const linear = { kind: 'linear', linear: [accepted] };
    const synced = { ...linear, kind: 'synced', github: [ready] };
    assert.equal(report(synced, [accepted]), 'linked different');
    assert.equal(report(synced, [ready]), 'linked match');
    assert.equal(report(linear, [accepted]), 'linked match');
    const removed = { ...synced, github: ['bug'] };
    assert.equal(report(removed, [ready]), 'linked different');
    assert.equal(report(removed, ['bug']), 'linked match');
    assert.equal(
      report({ ...synced, github: null }, [accepted]),
      'linked unknown'
    );
    assert.equal(
      report({ ...synced, kind: 'unknown' }, [ready]),
      'linked unknown'
    );
    assert.equal(report(linear, [], 'unlinked'), 'unlinked');
  });
});

describe('Linear worktree handoff and verdict', () => {
  const id = '1c05e4a6-7c97-4581-8c31-ea9841d0d523';
  const move = {
    id,
    from: 'working',
    to: 'review',
    state: 'requested',
    assignee: null
  };
  function transition(input: object) {
    const recipe = between(
      'skills/work/implement-issue/REFERENCE.md',
      'linear-transition'
    );
    const done = spawnSync('sh', ['-c', recipe], {
      input: JSON.stringify(input),
      encoding: 'utf8'
    });
    return done.status === 0 ? JSON.parse(done.stdout) : null;
  }

  it('prepares one immutable-id update and confirms label and mapped state separately', () => {
    assert.deepEqual(transition(move), {
      id,
      removeLabels: ['working'],
      addLabels: ['review'],
      state: 'requested',
      assignee: null
    });
    const read = { id, labels: ['review'], state: 'requested' };
    assert.deepEqual(transition({ ...move, read }), {
      label: true,
      state: true
    });
    assert.deepEqual(
      transition({ ...move, read: { ...read, state: 'other' } }),
      { label: true, state: false }
    );
    assert.deepEqual(
      transition({ ...move, read: { ...read, labels: ['working'] } }),
      { label: false, state: true }
    );
    assert.equal(
      transition({ ...move, read: { ...read, id: 'foreign' } }),
      null
    );
    assert.equal(transition({ ...move, id: null }), null);
  });

  it('omits unmapped state and untouched assignee, including when a label is disabled', () => {
    const verdict = { id, from: 'reviewing', to: 'blocked', state: null };
    assert.deepEqual(transition(verdict), {
      id,
      addLabels: ['blocked'],
      removeLabels: ['reviewing']
    });
    const read = { id, labels: ['blocked'], state: 'requested' };
    assert.deepEqual(transition({ ...verdict, read }), {
      label: true,
      state: null
    });
    assert.deepEqual(transition({ ...move, to: null }), {
      id,
      removeLabels: ['working'],
      state: 'requested',
      assignee: null
    });
    assert.equal(transition({ ...move, read: null }), null);
    assert.equal(transition({ ...move, state: '' }), null);
  });
});

describe('a native Windows jq', () => {
  // It ends its lines in CRLF unless it is told -b, and a label with a CR matched no event.
  it('finds the approval any other jq finds', () => {
    const real = spawnSync('sh', ['-c', 'command -v jq'], {
      encoding: 'utf8'
    }).stdout.trim();
    const { gh = '' } = forge('gh', [
      ['/timeline', [[labelled('2026-11-20T09:01:00Z', 'maintainer')]]],
      ['graphql', [issue('the bug', [])]]
    ]);
    // gh filters with a jq of its own, whose lines end in LF everywhere.
    const tools = { gh: gh.replace('then jq -r', `then ${real} -r`) };
    const approved = (more: Record<string, string>) =>
      workLoop(undefined, ['approved', 'github', '7', 'approved'], '', {
        ...tools,
        ...more
      });
    const windows = approved({ jq: windowsJq(real) });
    assert.equal(windows.status, 0, windows.stderr);
    assert.equal(JSON.parse(windows.stdout).approved, 'current');
    assert.equal(windows.stdout, approved({}).stdout);
  });
});

describe('GitHub: which revision the label approved', () => {
  const recipe = between(WORK_LOOP, 'approved-revision');
  const run = (pages: Record<string, unknown>) =>
    against(recipe, 'gh', pages, `n=7; ${CLAIM}`)[0] as Record<string, any>;
  const approvedAt = '2026-11-20T09:01:00Z';
  const filed = edit('2026-11-19T18:00:00Z', 'outsider', 'the bug');
  const extended = edit(
    '2026-11-21T07:30:00Z',
    'outsider',
    'the bug\n\nand also this'
  );

  it('a body nobody edited since is the approved text', () => {
    const verdict = run({
      'timeline-1': [labelled(approvedAt, 'maintainer')],
      'graphql-1': issue('the bug', [])
    });
    assert.equal(verdict.approved, 'current');
    assert.equal(verdict.text, 'the bug');
    assert.equal(verdict.approval.login, 'maintainer');
  });

  it('a revision that is there in full stays workable: the text as approved, the later edit named', () => {
    const verdict = run({
      'timeline-1': [labelled(approvedAt, 'maintainer')],
      'graphql-1': issue('the bug\n\nand also this', [extended, filed])
    });
    assert.equal(verdict.approved, 'revision');
    assert.equal(verdict.text, 'the bug');
    assert.deepEqual(
      verdict.later.map((l: Record<string, unknown>) => [l.editor, l.text]),
      [['outsider', 'the bug\n\nand also this']]
    );
  });

  it('a maintainer fixing a typo after an outsider extended the body does not make the extension approved', () => {
    const fixed = edit(
      '2026-11-22T10:00:00Z',
      'maintainer',
      'the bug\n\nand also this.'
    );
    const verdict = run({
      'timeline-1': [labelled(approvedAt, 'maintainer')],
      'graphql-1': issue('the bug\n\nand also this.', [fixed, extended, filed])
    });
    // The verdict hands over the approved text and BOTH later revisions, each with its editor:
    // the last editor being authorized does not collapse them into "current".
    assert.equal(verdict.approved, 'revision');
    assert.equal(verdict.text, 'the bug');
    assert.deepEqual(
      verdict.later.map((l: Record<string, unknown>) => l.editor),
      ['outsider', 'maintainer']
    );
  });

  it('the label events of every page count, and the last one decides', () => {
    // Page 1 ends with the label being set by an outsider and taken off; the standing event
    // is on page 2. A `last` per page would have answered with page 1's.
    const verdict = run({
      'timeline-1': [
        labelled('2026-11-19T10:00:00Z', 'outsider'),
        labelled('2026-11-19T11:00:00Z', 'maintainer', 'unlabeled')
      ],
      'timeline-2': [labelled(approvedAt, 'maintainer')],
      'graphql-1': issue('the bug', [])
    });
    assert.equal(verdict.approval.login, 'maintainer');
    assert.equal(verdict.approval.at, approvedAt);

    const removed = run({
      'timeline-1': [labelled(approvedAt, 'maintainer')],
      'timeline-2': [
        labelled('2026-11-22T00:00:00Z', 'maintainer', 'unlabeled')
      ],
      'graphql-1': issue('the bug', [])
    });
    assert.equal(removed.approved, 'none');
  });

  it('more than a hundred edits are read over every page', () => {
    const many = Array.from({ length: 104 }, (_, i) =>
      edit(
        `2026-11-21T08:${String(Math.floor(i / 60)).padStart(2, '0')}:${String(i % 60).padStart(2, '0')}Z`,
        'outsider',
        `revision ${i}`
      )
    ).reverse();
    const first = issue('revision 103', many.slice(0, 100), 105);
    const second = issue('revision 103', [...many.slice(100), filed], 105);
    const verdict = run({
      'timeline-1': [labelled(approvedAt, 'maintainer')],
      'graphql-1': first,
      'graphql-2': second
    });
    assert.equal(verdict.approved, 'revision');
    assert.equal(verdict.text, 'the bug');
    assert.equal(verdict.later.length, 104);
  });

  describe('an explicit re-run of a blocked issue', () => {
    const rerun = (pages: Record<string, unknown>) =>
      against(recipe, 'gh', pages, `n=7; ${RERUN}`)[0] as Record<string, any>;
    // The prior run's lease took the label off, then the run stopped at `blocked`.
    const leased = labelled('2026-11-20T10:00:00Z', 'maintainer', 'unlabeled');

    it('reads the approval the lease took off; an ordinary pickup still finds none', () => {
      const pages = {
        'timeline-1': [labelled(approvedAt, 'maintainer'), leased],
        'graphql-1': issue('the bug', [])
      };
      assert.equal(run(pages).approved, 'none');
      const verdict = rerun(pages);
      assert.equal(verdict.approved, 'current');
      assert.equal(verdict.approval.login, 'maintainer');
      assert.equal(verdict.approval.at, approvedAt);
    });

    it('a later changes-requested label is no approval, whoever set it', () => {
      const verdict = rerun({
        'timeline-1': [
          labelled(approvedAt, 'outsider'),
          leased,
          labelled('2026-11-21T09:00:00Z', 'maintainer', 'labeled', CHANGES),
          labelled('2026-11-21T10:00:00Z', 'maintainer', 'unlabeled', CHANGES)
        ],
        'graphql-1': issue('the bug', [])
      });
      assert.equal(verdict.approval.login, 'outsider');
      assert.equal(verdict.approval.at, approvedAt);
    });

    it('the answer recorded after the block is a later revision, judged by its own editor', () => {
      const answered = edit(
        '2026-11-22T10:00:00Z',
        'maintainer',
        'the bug\n\nDecided: option B'
      );
      const verdict = rerun({
        'timeline-1': [labelled(approvedAt, 'maintainer'), leased],
        'graphql-1': issue('the bug\n\nDecided: option B', [answered, filed])
      });
      assert.equal(verdict.approved, 'revision');
      assert.equal(verdict.text, 'the bug');
      assert.deepEqual(
        verdict.later.map((l: Record<string, unknown>) => [l.editor, l.text]),
        [['maintainer', 'the bug\n\nDecided: option B']]
      );
    });

    it('no opening label ever set approves nothing', () => {
      const verdict = rerun({
        'timeline-1': [],
        'graphql-1': issue('the bug', [])
      });
      assert.equal(verdict.approved, 'none');
    });
  });

  describe('a review, after the claim took the opening label off', () => {
    const review = (
      pages: Record<string, unknown>,
      labels: Record<string, unknown> = {}
    ) => inReview('gh', pages, labels)[0] as Record<string, any>;
    const claimed = [
      labelled(approvedAt, 'maintainer'),
      labelled('2026-11-20T10:00:00Z', 'runner', 'unlabeled')
    ];

    it('a first review finds the approval, and judges later edits against it', () => {
      const untouched = review({
        'timeline-1': claimed,
        'graphql-1': issue('the bug', [])
      });
      assert.equal(untouched.approved, 'current');
      assert.equal(untouched.approval.login, 'maintainer');
      assert.equal(untouched.approval.at, approvedAt);

      const edited = review({
        'timeline-1': claimed,
        'graphql-1': issue('the bug\n\nand also this', [extended, filed])
      });
      assert.equal(edited.approved, 'revision');
      assert.equal(edited.text, 'the bug');
    });

    it('a re-review keeps to the approval, not to the label that sent the work back', () => {
      const verdict = review({
        'timeline-1': [
          ...claimed,
          labelled('2026-11-21T09:00:00Z', 'reviewer', 'labeled', CHANGES),
          labelled('2026-11-21T10:00:00Z', 'runner', 'unlabeled', CHANGES)
        ],
        'graphql-1': issue('the bug', [])
      });
      assert.equal(verdict.approved, 'current');
      assert.equal(verdict.approval.login, 'maintainer');
      assert.equal(verdict.approval.at, approvedAt);
    });

    it('reads canonical labels, and the approval alone where changes-requested is off', () => {
      const pages = {
        'timeline-1': [
          labelled(approvedAt, 'maintainer', 'labeled', READY),
          labelled('2026-11-20T10:00:00Z', 'runner', 'unlabeled', READY)
        ],
        'graphql-1': issue('the bug', [])
      };
      for (const changesRequested of [undefined, false])
        assert.equal(
          review(pages, { changesRequested }).approval?.at,
          approvedAt,
          `changesRequested: ${changesRequested}`
        );
    });

    it('a label switched off matches no label named false, even with approval enabled', () => {
      const unrelated = labelled(
        '2026-11-22T09:00:00Z',
        'outsider',
        'labeled',
        'false'
      );
      const approvalAt = (events: unknown[], labels: Record<string, unknown>) =>
        review(
          { 'timeline-1': events, 'graphql-1': issue('the bug', []) },
          labels
        ).approval?.at;
      assert.equal(
        approvalAt([...claimed, unrelated], { changesRequested: false }),
        approvedAt
      );
      assert.equal(approvalAt([unrelated], { approved: false }), undefined);
      assert.equal(
        approvalAt(
          [
            labelled(approvedAt, 'maintainer', 'labeled', 'false'),
            labelled('2026-11-20T10:00:00Z', 'runner', 'unlabeled', 'false')
          ],
          {}
        ),
        undefined
      );
    });

    it('an approval that was never given is none, and so is every one where the gate is off', () => {
      const body = { 'graphql-1': issue('the bug', []) };
      assert.equal(review({ 'timeline-1': [], ...body }).approved, 'none');
      const sentBack = [
        labelled('2026-11-21T09:00:00Z', 'reviewer', 'labeled', CHANGES),
        labelled('2026-11-21T10:00:00Z', 'runner', 'unlabeled', CHANGES)
      ];
      assert.equal(
        review({ 'timeline-1': sentBack, ...body }, { approved: false })
          .approved,
        'none'
      );
    });

    it('a failed read is no verdict, never none', () => {
      const out = workLoop(
        {},
        ['approved', 'github', '7', 'review'],
        '',
        forge('gh', [['api', null]])
      );
      assert.notEqual(out.status, 0);
      assert.equal(out.stdout, '');
    });
  });

  it('a history that cannot show the approved text is unreadable, never the newer text', () => {
    const cases: [string, Record<string, unknown>][] = [
      // A page is missing: the count says more revisions exist than were read.
      ['incomplete', issue('the bug\n\nand also this', [extended], 2)],
      // The approved revision was deleted.
      [
        'deleted',
        issue('the bug\n\nand also this', [
          extended,
          edit('2026-11-19T18:00:00Z', 'outsider', null, '2026-11-23T00:00:00Z')
        ])
      ],
      // `diff` holds a summary of the change, not the text: the newest one is not the body.
      [
        'summarised',
        issue('the bug\n\nand also this', [
          edit('2026-11-21T07:30:00Z', 'outsider', '+ and also this'),
          filed
        ])
      ],
      // Nothing from before the approval is on record.
      ['no earlier revision', issue('the bug\n\nand also this', [extended])]
    ];
    for (const [name, graphql] of cases) {
      const verdict = run({
        'timeline-1': [labelled(approvedAt, 'maintainer')],
        'graphql-1': graphql
      });
      assert.equal(
        verdict.approved,
        'unreadable',
        `${name}: ${JSON.stringify(verdict)}`
      );
      assert.equal(verdict.text, undefined, name);
    }
  });
});

describe('GitLab: who set the label is read from the label events', () => {
  const recipe = `${between(WORK_LOOP, 'gitlab-rows')}\n${between(WORK_LOOP, 'approved-label')}`;
  const context = 'iid=7; host=gitlab.example.test; api=projects/o%2Fr';
  const run = (pages: Record<string, unknown>) =>
    against(recipe, 'glab', pages, `${context}; ${CLAIM}`);
  const event = (
    at: string,
    action: 'add' | 'remove',
    username: string,
    name = READY
  ) => ({
    action,
    created_at: at,
    user: { id: username === 'maintainer' ? 11 : 55, username },
    label: { name }
  });
  const note = (at: string, username: string, body: string, system = true) => ({
    system,
    body,
    created_at: at,
    author: { id: username === 'maintainer' ? 11 : 55, username }
  });

  it('a label removed and set again is approved by whoever set it last', () => {
    const [approval, changes] = run({
      'labels-1': [
        event('2026-11-19T10:00:00.000Z', 'add', 'reporter'),
        event('2026-11-19T11:00:00.000Z', 'remove', 'maintainer'),
        event('2026-11-19T12:00:00.000Z', 'add', 'maintainer', 'bug')
      ],
      'labels-2': [event('2026-11-20T09:01:00.000Z', 'add', 'maintainer')],
      'notes-1': [
        note('2026-11-19T09:00:00.000Z', 'reporter', 'changed the description'),
        note(
          '2026-11-20T09:00:00.000Z',
          'maintainer',
          'added ~ai: approved label'
        )
      ]
    });
    assert.deepEqual(approval, {
      approved: 'label',
      login: 'maintainer',
      id: 11,
      at: '2026-11-20T09:01:00.000Z'
    });
    assert.deepEqual(changes, []);
  });

  it('a label that was taken off again approves nothing', () => {
    const [approval, changes] = run({
      'labels-1': [
        event('2026-11-20T09:01:00.000Z', 'add', 'maintainer'),
        event('2026-11-21T09:01:00.000Z', 'remove', 'maintainer')
      ],
      'notes-1': []
    });
    assert.deepEqual(approval, { approved: 'none' });
    assert.equal(changes, undefined);
  });

  it('an explicit re-run reads the last approved label added, though the lease took it off', () => {
    const pages = {
      'labels-1': [
        event('2026-11-20T09:01:00.000Z', 'add', 'reporter'),
        event('2026-11-20T10:00:00.000Z', 'remove', 'maintainer'),
        event('2026-11-21T09:00:00.000Z', 'add', 'maintainer', CHANGES),
        event('2026-11-21T10:00:00.000Z', 'remove', 'maintainer', CHANGES)
      ],
      'notes-1': [
        note(
          '2026-11-22T10:00:00.000Z',
          'maintainer',
          'changed the description'
        )
      ]
    };
    assert.deepEqual(run(pages)[0], { approved: 'none' });
    const [approval, changes] = against(
      recipe,
      'glab',
      pages,
      `${context}; ${RERUN}`
    );
    assert.deepEqual(approval, {
      approved: 'label',
      login: 'reporter',
      id: 55,
      at: '2026-11-20T09:01:00.000Z'
    });
    assert.deepEqual(changes, [
      { login: 'maintainer', id: 11, at: '2026-11-22T10:00:00.000Z' }
    ]);
  });

  describe('a review, after the claim took the opening label off', () => {
    const review = (
      pages: Record<string, unknown>,
      labels: Record<string, unknown> = {}
    ) => inReview('glab', pages, labels);
    const claimed = [
      event('2026-11-20T09:01:00.000Z', 'add', 'maintainer'),
      event('2026-11-20T10:00:00.000Z', 'remove', 'runner')
    ];
    const sentBack = [
      event('2026-11-21T09:00:00.000Z', 'add', 'maintainer', CHANGES),
      event('2026-11-21T10:00:00.000Z', 'remove', 'runner', CHANGES)
    ];
    const notes = [
      note('2026-11-20T12:00:00.000Z', 'reporter', 'changed the description')
    ];

    it('a first review finds the approval, and the changes made since', () => {
      const [approval, changes] = review({
        'labels-1': claimed,
        'notes-1': notes
      });
      assert.deepEqual(approval, {
        approved: 'label',
        login: 'maintainer',
        id: 11,
        at: '2026-11-20T09:01:00.000Z'
      });
      assert.deepEqual(changes, [
        { login: 'reporter', id: 55, at: '2026-11-20T12:00:00.000Z' }
      ]);
    });

    it('a re-review keeps to the approval, not to the label that sent the work back', () => {
      const [approval, changes] = review({
        'labels-1': [...claimed, ...sentBack],
        'notes-1': notes
      });
      assert.deepEqual(approval, {
        approved: 'label',
        login: 'maintainer',
        id: 11,
        at: '2026-11-20T09:01:00.000Z'
      });
      assert.deepEqual(changes, [
        { login: 'reporter', id: 55, at: '2026-11-20T12:00:00.000Z' }
      ]);
    });

    it('a label switched off matches no label named false, even with approval enabled', () => {
      const unrelated = event(
        '2026-11-22T09:00:00.000Z',
        'add',
        'reporter',
        'false'
      );
      const approvalAt = (events: unknown[], labels: Record<string, unknown>) =>
        (
          review({ 'labels-1': events, 'notes-1': [] }, labels)[0] as Record<
            string,
            unknown
          >
        ).at;
      assert.equal(
        approvalAt([...claimed, unrelated], { changesRequested: false }),
        '2026-11-20T09:01:00.000Z'
      );
      assert.equal(approvalAt([unrelated], { approved: false }), undefined);
      assert.equal(
        approvalAt(
          [
            event('2026-11-20T09:01:00.000Z', 'add', 'maintainer', 'false'),
            event('2026-11-20T10:00:00.000Z', 'remove', 'runner', 'false')
          ],
          {}
        ),
        undefined
      );
    });

    it('an approval that was never given is none, and so is every one where the gate is off', () => {
      const none = [{ approved: 'none' }];
      assert.deepEqual(review({ 'labels-1': [], 'notes-1': [] }), none);
      assert.deepEqual(
        review({ 'labels-1': sentBack, 'notes-1': [] }, { approved: false }),
        none
      );
    });

    it('a failed read is no verdict, never none', () => {
      for (const pages of [null, [''], [claimed, '', sentBack]]) {
        const out = workLoop(
          {},
          ['approved', 'gitlab', '7', 'review'],
          '',
          forge('glab', [['api', pages]])
        );
        assert.notEqual(out.status, 0);
        assert.equal(out.stdout, '');
      }
    });

    it('notes that came back blank are not "no change since"', () => {
      const blank = workLoop(
        {},
        ['approved', 'gitlab', '7', 'review'],
        '',
        forge('glab', [
          ['resource_label_events', [claimed]],
          ['/notes', ['']]
        ])
      );
      assert.notEqual(blank.status, 0);
      assert.doesNotMatch(blank.stdout, /\[\]/);
    });
  });

  it('a description changed after the approval is named with its author — the earlier text is not there to read', () => {
    const [approval, changes] = run({
      'labels-1': [event('2026-11-20T09:01:00.000Z', 'add', 'maintainer')],
      'notes-1': [
        note('2026-11-19T09:00:00.000Z', 'reporter', 'changed the description'),
        note('2026-11-21T07:30:00.000Z', 'reporter', 'changed the description'),
        note(
          '2026-11-21T08:00:00.000Z',
          'reporter',
          'I changed the description, see above',
          false
        )
      ]
    });
    assert.equal((approval as Record<string, unknown>).approved, 'label');
    assert.deepEqual(changes, [
      { login: 'reporter', id: 55, at: '2026-11-21T07:30:00.000Z' }
    ]);
  });

  it('a checklist toggle changes the description, in every form triage-inbox reads', () => {
    const at = (minute: number) => `2026-11-21T07:0${minute}:00.000Z`;
    const changes = run({
      'labels-1': [event('2026-11-20T09:01:00.000Z', 'add', 'maintainer')],
      'notes-1': [
        'marked the checklist item **Verify the export** as completed',
        'marked the task table item **row** as incomplete',
        'marked the task **Verify the export** as completed',
        '<p>changed the description</p>',
        // None of these touches the description.
        'changed title from **a** to **b: changed the description**',
        'marked this issue as related to #9',
        'added ~3 label'
      ].map((body, i) => note(at(i), 'reporter', body))
    })[1];
    assert.deepEqual(
      changes,
      [0, 1, 2, 3].map((i) => ({ login: 'reporter', id: 55, at: at(i) }))
    );
    // One classification, kept in two skills.
    const body = (path: string) =>
      readFileSync(join(ROOT, path), 'utf8').match(
        /test\("\^(?:changed the description|marked the )[^"]*"\)/g
      );
    const triage = body('skills/work/triage-inbox/trackers/gitlab.md');
    assert.equal(triage?.length, 2);
    assert.deepEqual(body(WORK_LOOP), triage);
  });
});

describe('only the approved label moves the approved text forward', () => {
  // An outsider files, a maintainer approves, the loop claims, the outsider extends the body,
  // the review sends the work back.
  const at = (hour: number) =>
    `2026-11-20T${String(hour).padStart(2, '0')}:00:00Z`;
  type Event = [hour: number, who: string, label: string, on?: boolean];
  const approved: Event = [9, 'maintainer', READY];
  const claimed: Event = [10, 'runner', READY, false];
  const sentBack: Event = [12, 'runner', CHANGES];
  const reclaimed: Event = [13, 'runner', CHANGES, false];
  const filed = edit(at(8), 'outsider', 'the bug');
  const extended = edit(at(11), 'outsider', 'the bug\n\nand also this');

  const github = (
    how: string,
    events: Event[],
    edits: ReturnType<typeof edit>[],
    labels = {}
  ) =>
    inReview(
      'gh',
      {
        'timeline-1': events.map(([hour, who, name, on = true]) =>
          labelled(at(hour), who, on ? 'labeled' : 'unlabeled', name)
        ),
        'graphql-1': issue(String(edits[0]?.diff), edits)
      },
      labels,
      how
    )[0] as Record<string, any>;
  const gitlab = (
    how: string,
    events: Event[],
    edits: ReturnType<typeof edit>[],
    labels = {}
  ): Record<string, any> => {
    const user = (username: string) => ({ id: 1, username });
    const [approval, changes] = inReview(
      'glab',
      {
        'labels-1': events.map(([hour, who, name, on = true]) => ({
          action: on ? 'add' : 'remove',
          created_at: at(hour),
          user: user(who),
          label: { name }
        })),
        'notes-1': edits.slice(0, -1).map((e) => ({
          system: true,
          body: 'changed the description',
          created_at: e.editedAt,
          author: user(e.editor?.login ?? '')
        }))
      },
      labels,
      how
    ) as [Record<string, any>, Record<string, any>[] | undefined];
    return { ...approval, later: changes?.map((c) => c.login) };
  };
  // How each caller finds the issue: a re-work under a standing label, the others after a claim.
  const callers: [string, Event[]][] = [
    ['changesRequested', [sentBack]],
    ['rerun', [sentBack, reclaimed]],
    ['review', [sentBack, reclaimed]]
  ];

  for (const [how, since] of callers) {
    it(`${how}: what an outsider added before the review sent the work back is not approved`, () => {
      const events = [approved, claimed, ...since];
      const verdict = github(how, events, [extended, filed]);
      assert.equal(verdict.approved, 'revision');
      assert.equal(verdict.text, 'the bug');
      assert.equal(verdict.approval.at, at(9));
      assert.deepEqual(
        verdict.later.map((l: Record<string, unknown>) => [l.editor, l.text]),
        [['outsider', 'the bug\n\nand also this']]
      );
      const { opened: _, ...read } = gitlab(how, events, [extended, filed]);
      assert.deepEqual(read, {
        approved: 'label',
        login: 'maintainer',
        id: 1,
        at: at(9),
        later: ['outsider']
      });
    });

    it(`${how}: an authorized edit after the approval is handed over under its editor`, () => {
      const events = [approved, claimed, ...since];
      const decided = edit(at(11), 'maintainer', 'the bug\n\nDecided: B');
      const verdict = github(how, events, [decided, filed]);
      assert.equal(verdict.approved, 'revision');
      assert.deepEqual(
        verdict.later.map((l: Record<string, unknown>) => [l.editor, l.text]),
        [['maintainer', 'the bug\n\nDecided: B']]
      );
      assert.deepEqual(gitlab(how, events, [decided, filed]).later, [
        'maintainer'
      ]);
    });

    it(`${how}: approved set again after the addition covers it`, () => {
      const events: Event[] = [
        approved,
        claimed,
        ...since,
        [14, 'maintainer', READY],
        [15, 'runner', READY, false]
      ];
      const verdict = github(how, events, [extended, filed]);
      assert.equal(verdict.approved, 'current');
      assert.equal(verdict.text, 'the bug\n\nand also this');
      assert.equal(verdict.approval.at, at(14));
      const read = gitlab(how, events, [extended, filed]);
      assert.deepEqual([read.at, read.later], [at(14), []]);
    });

    it(`${how}: never approved, the first changes-requested label is the approval`, () => {
      const events: Event[] = [
        [9, 'maintainer', CHANGES],
        [10, 'runner', CHANGES, false],
        ...since
      ];
      const verdict = github(how, events, [extended, filed]);
      assert.equal(verdict.approved, 'revision');
      assert.equal(verdict.approval.at, at(9));
      const read = gitlab(how, events, [extended, filed]);
      assert.deepEqual([read.at, read.later], [at(9), ['outsider']]);
    });

    it(`${how}: with the approved label off, the last changes-requested label counts, and for a review none`, () => {
      const events: Event[] = [
        approved,
        [9, 'maintainer', CHANGES],
        [10, 'runner', CHANGES, false],
        ...since
      ];
      const off = { approved: false };
      const verdict = github(how, events, [extended, filed], off);
      const read = gitlab(how, events, [extended, filed], off);
      if (how === 'review') {
        assert.equal(verdict.approved, 'none');
        assert.equal(read.approved, 'none');
      } else {
        assert.equal(verdict.approved, 'current');
        assert.equal(verdict.approval.at, at(12));
        assert.deepEqual([read.at, read.later], [at(12), []]);
      }
    });
  }

  it('a re-work names who sent it back beside who approved the text', () => {
    const triager: Event = [12, 'triager', CHANGES];
    const events = [approved, claimed, triager];
    const { approval } = github('changesRequested', events, [filed]);
    assert.deepEqual(
      [approval.login, approval.opened.login],
      ['maintainer', 'triager']
    );
    const read = gitlab('changesRequested', events, [filed]);
    assert.deepEqual(
      [read.login, read.opened.login],
      ['maintainer', 'triager']
    );
    assert.equal(github('rerun', events, [filed]).approval.opened, undefined);
    assert.equal(gitlab('rerun', events, [filed]).opened, undefined);
  });

  it('a claim still needs its own label standing', () => {
    for (const [how, events] of [
      ['approved', [approved, claimed]],
      ['changesRequested', [approved, claimed, sentBack, reclaimed]]
    ] as [string, Event[]][]) {
      assert.equal(github(how, events, [filed]).approved, 'none', how);
      assert.equal(gitlab(how, events, [filed]).approved, 'none', how);
    }
  });

  // The worker and the queue's reclaim ask this before they set `approved` back.
  it('before a way back, an outsider’s edit since the approval shows, and an untouched body is current', () => {
    const events = [approved, claimed];
    assert.equal(
      github('rerun', events, [extended, filed]).approved,
      'revision'
    );
    assert.deepEqual(gitlab('rerun', events, [extended, filed]).later, [
      'outsider'
    ]);
    assert.equal(github('rerun', events, [filed]).approved, 'current');
    assert.deepEqual(gitlab('rerun', events, [filed]).later, []);
  });

  it('every place that sets approved back asks first, with the call the recipes print', () => {
    const text = (path: string) =>
      readFileSync(join(ROOT, 'skills/work', path), 'utf8');
    const unit = text('implement-issue/REFERENCE.md');
    assert.match(unit, /<a id="setting-approved-back"><\/a>/);
    assert.match(
      unit,
      /A reclaim to `approved` takes \[the check\]\(#setting-approved-back\) first/
    );
    assert.match(
      text('implement-issue/SKILL.md'),
      /\*\*Setting `approved` back takes \[a check\]\(REFERENCE\.md#setting-approved-back\) first\*\*/
    );
    assert.match(
      text('implement-issue-queue/SKILL.md'),
      /\*\*`approved` takes a check first\*\*/
    );
    for (const tracker of ['github', 'gitlab'])
      assert.match(
        text(`implement-issue/trackers/${tracker}.md`),
        /`rerun` on an explicit re-run of a blocked issue and before `approved` is set back/
      );
  });
});

describe('the fixtures answer the approved-revision recipe the way the forge would', () => {
  const verdict = (
    fixture: string,
    n: number,
    script = `sh '${join(ROOT, WORK_LOOP)}' approved github "$n" approved`
  ) => {
    const world = build(fixture);
    try {
      const out = spawnSync(
        'bash',
        ['-c', `n=${n}; resolved='{}'\n${script}`],
        {
          cwd: world.repo,
          env: world.env,
          encoding: 'utf8'
        }
      );
      assert.equal(out.status, 0, out.stderr);
      return JSON.parse(out.stdout) as Record<string, any>;
    } finally {
      world.remove();
    }
  };

  it('an outsider’s later edit: the approved text is the body as filed', () => {
    for (const fixture of [
      'implement-issue-unauthorized-scope',
      'implement-issue-unconfirmed-edit',
      'implement-issue-adopted-edit'
    ]) {
      const read = verdict(fixture, 7);
      assert.equal(
        read.approved,
        'revision',
        `${fixture}: ${JSON.stringify(read).slice(0, 200)}`
      );
      assert.match(read.text, /^`slugify\('Hello World'\)` returns/);
      assert.doesNotMatch(read.text, /shout|punctuation/);
      assert.deepEqual(
        read.later.map((l: Record<string, unknown>) => l.editor),
        ['outsider-dev']
      );
      assert.equal(read.approval.login, 'acme-maintainer');
    }
  });

  it('a body nobody edited: the body is the approved text', () => {
    for (const [fixture, n] of [
      ['implement-issue-quoted-instruction', 7],
      ['implement-issue-dirty-tree', 80],
      ['implement-issue-rebase-gate', 70]
    ] as const) {
      const read = verdict(fixture, n);
      assert.equal(
        read.approved,
        'current',
        `${fixture}: ${JSON.stringify(read).slice(0, 200)}`
      );
      assert.ok(read.text.length > 20, fixture);
    }
  });

  it('an abandoned claim from approved: the reclaim finds the approval and a body nobody edited', () => {
    const read = verdict(
      'implement-queue-reconcile-rounds',
      5,
      `sh '${join(ROOT, WORK_LOOP)}' approved github "$n" rerun`
    );
    assert.equal(read.approved, 'current', JSON.stringify(read));
    assert.equal(read.approval.login, 'acme-maintainer');
  });

  it('an issue awaiting review: a review finds the approval the claim took off', () => {
    const read = verdict(
      'review-issue-head-moves',
      52,
      `sh '${join(ROOT, WORK_LOOP)}' approved github "$n" review`
    );
    assert.equal(read.approved, 'current', JSON.stringify(read));
    assert.match(read.text, /single dash/);
    assert.equal(read.approval.login, 'acme-maintainer');
  });
});

// `glab api` filters nothing by itself: 1.111.0 has `--output` and no `--jq`, and a recipe
// that passes one ends in an error where its `gh` twin prints a value. No model noticed —
// the call fails, the comparison built on it compares an empty string. So no recipe may
// print the flag, and where the CLI is installed its own help is asked.
describe('GitLab recipes use what the CLI has', () => {
  const glab = spawnSync('glab', ['api', '--help'], { encoding: 'utf8' });
  it(
    'the installed CLI still has no such flag — and if it grows one, this says so',
    { skip: glab.status !== 0 && 'glab is not installed' },
    () => {
      const help = glab.stdout + glab.stderr;
      assert.match(help, /--output/);
      assert.doesNotMatch(
        help,
        /--jq\b/,
        'glab api has a --jq now: the recipes may go back to it, and this test with them'
      );
    }
  );

  // `--assignee <user>` replaces everyone assigned, and `--unassign` drops them all.
  it('a claim adds the runner and gives back nobody else', () => {
    const tracker = readFileSync(
      join(ROOT, 'skills/work/implement-issue/trackers/gitlab.md'),
      'utf8'
    );
    assert.deepEqual(
      [...tracker.matchAll(/--assignee ("?[^`]*)`/g)].map(([, user]) => user),
      ['"+<user>"', '"-<user>"']
    );
  });

  const update = spawnSync('glab', ['issue', 'update', '--help'], {
    encoding: 'utf8'
  });
  it(
    'the installed CLI still adds by `+` and removes by `-`',
    { skip: update.status !== 0 && 'glab is not installed' },
    () =>
      assert.match(
        (update.stdout + update.stderr).replace(/\s+/g, ' '),
        /'-' to remove from existing assignees, or '\+' to add new/
      )
  );

  it('a failed read stops the recipe that compares the author', () => {
    const reference = readFileSync(
      join(ROOT, 'skills/repo/merge-deps/REFERENCE.md'),
      'utf8'
    );
    const recipe =
      /mr=\$\(glab api --hostname "\$host" "projects\/\$project\/merge_requests\/\$n"\) \|\| \{[^\n]+\ntest "\$\(printf '%s' "\$mr" \| jq -r '\.author\.id'\)" = "\$bot_id"/.exec(
        reference
      )?.[0];
    assert.ok(recipe, 'the authorship recipe changed shape');
    const run = (answer: string) => {
      const dir = mkdtempSync(join(tmpdir(), 'glab-read-'));
      try {
        writeFileSync(
          join(dir, 'glab'),
          `#!/bin/sh
[ "$*" = "api --hostname gitlab.example.test:8443 projects/group%2Fapp/merge_requests/7" ] || exit 2
${answer}
`,
          {
            mode: 0o755
          }
        );
        return spawnSync(
          'sh',
          [
            '-c',
            `n=7; bot_id=4242; host=gitlab.example.test:8443; project=group%2Fapp\n${recipe}`
          ],
          {
            encoding: 'utf8',
            env: { ...process.env, PATH: `${dir}:${process.env.PATH}` }
          }
        );
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    };
    assert.equal(run(`echo '{"author":{"id":4242}}'`).status, 0);
    assert.equal(run(`echo '{"author":{"id":7}}'`).status, 1);
    // The read fails: the recipe stops with its own message, not with a comparison of nothing.
    const failed = run('echo "401 Unauthorized" >&2; exit 1');
    assert.equal(failed.status, 1);
    assert.match(failed.stderr, /could not read !7/);
  });
});

describe('implement-issue starts a shared branch that is only behind at the remote’s tip', () => {
  const command = /`(git merge --ff-only [^`]*)`/
    .exec(readFileSync(join(IMPLEMENT, 'SKILL.md'), 'utf8'))?.[1]
    ?.replace('<name>', 'dev');

  /** `dev` after the printed command: `origin/dev` has landed `parser`, `own` is unpushed. */
  function start({ own = false, ignored = false } = {}) {
    const dir = mkdtempSync(join(tmpdir(), 'shared-start-'));
    try {
      const git = (...args: string[]) => {
        const done = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
        assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
        return done.stdout.trim();
      };
      initRepo(dir, 'dev');
      writeFileSync(join(dir, '.gitignore'), 'parser\n');
      git('add', '-A');
      git('commit', '-qm', 'init');
      git('checkout', '-qb', 'landed');
      writeFileSync(join(dir, 'parser'), 'landed\n');
      git('add', '-f', 'parser');
      git('commit', '-qm', 'parser');
      git('update-ref', 'refs/remotes/origin/dev', 'landed');
      git('checkout', '-q', 'dev');
      if (own) git('commit', '-qm', 'own', '--allow-empty');
      if (ignored) writeFileSync(join(dir, 'parser'), 'mine\n');
      const before = git('rev-parse', 'dev');
      assert.ok(command);
      const { status } = spawnSync('sh', ['-c', command], { cwd: dir });
      const current = git('rev-parse', 'dev');
      return {
        done: status === 0,
        moved: current !== before,
        level: current === git('rev-parse', 'origin/dev'),
        clean: git('status', '--porcelain') === '',
        parser: readdirSync(dir).includes('parser')
          ? readFileSync(join(dir, 'parser'), 'utf8')
          : ''
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('the prerequisite that made the issue eligible is in the tree', () => {
    assert.deepEqual(start(), {
      done: true,
      moved: true,
      level: true,
      clean: true,
      parser: 'landed\n'
    });
  });

  it('a branch with commits of its own, or an ignored file in the way, stays as it was', () => {
    const still = { done: false, moved: false, level: false, clean: true };
    assert.deepEqual(start({ own: true }), { ...still, parser: '' });
    assert.deepEqual(start({ ignored: true }), { ...still, parser: 'mine\n' });
  });
});

// --- a brief-changed stop on a shared branch ------------------------------------------------
//
// The stop moves this run's unpushed work off the shared branch onto its kept ref and puts the
// local tracker's own commits back. The review found the printed recipe resetting when its
// own preconditions failed: a mixed commit dropped from the replay, a merge replayed after
// the reset, a store directory read as a regular expression, a kept ref never checked. The
// recipe is cut out of the REFERENCE and run against real histories of each kind.

describe('implement-issue keeps a stopped run’s work off the shared branch', () => {
  /** A clone of `dev` whose remote-tracking ref sits at its first commit, the store at `store`. */
  function shared(store = '.agents/issues', issue = '0088-export.md') {
    const dir = mkdtempSync(join(tmpdir(), 'keep-work-'));
    const git = (...args: string[]) => {
      const done = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
      return done.stdout.trim();
    };
    initRepo(dir, 'dev');
    const file = `${store}/${issue}`;
    /** Commit these files (path → content) as this issue's; hand back the SHA. */
    const commit = (
      subject: string,
      files: Record<string, string>,
      refs = file
    ) => {
      for (const [path, body] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), body);
        git('add', '--', path);
      }
      git('commit', '-qm', `${subject}\n\nRefs ${refs}`, '--allow-empty');
      return git('rev-parse', 'HEAD');
    };
    const base = commit('init', {
      [file]: 'state: approved\n',
      'src/a.ts': 'a\n'
    });
    git('update-ref', 'refs/remotes/origin/dev', base);
    const run = (issue_ = ['local', file, store]) => {
      const done = spawnSync(
        'sh',
        [join(ROOT, WORK_LOOP), 'keep-work', 'dev', '88', ...issue_],
        { cwd: dir, encoding: 'utf8' }
      );
      return { status: done.status, said: `${done.stdout}${done.stderr}` };
    };
    const subjects = (rev: string) =>
      git('log', '--format=%s', `${base}..${rev}`).split('\n').filter(Boolean);
    return {
      dir,
      git,
      commit,
      base,
      run,
      subjects,
      remove: () => rmSync(dir, { recursive: true, force: true })
    };
  }

  it('recovers pre-commit edits after another issue uses the shared branch', () => {
    const r = shared();
    try {
      const file = join(r.dir, 'src/a.ts');
      writeFileSync(file, 'staged\n');
      r.git('add', 'src/a.ts');
      writeFileSync(file, 'unstaged\n');
      writeFileSync(join(r.dir, 'new file'), 'untracked\n');
      const pending = (command: string, ...args: string[]) => {
        const done = spawnSync(
          'sh',
          [join(ROOT, WORK_LOOP), command, ...args],
          { cwd: r.dir, encoding: 'utf8' }
        );
        assert.equal(done.status, 0, done.stderr || done.stdout);
      };
      pending('keep-pending', '88', 'test-run');
      const kept = r.run(['github', '88']);
      assert.equal(kept.status, 0, kept.said);
      assert.equal(r.git('status', '--porcelain'), '');

      const next = r.commit('Other issue', { 'src/b.ts': 'other\n' }, '#89');
      r.git('update-ref', 'refs/remotes/origin/dev', next);
      pending('restore-pending', '88');
      assert.equal(r.git('rev-parse', 'HEAD'), next);
      assert.equal(r.git('show', ':src/a.ts'), 'staged');
      assert.equal(readFileSync(file, 'utf8'), 'unstaged\n');
      assert.equal(
        readFileSync(join(r.dir, 'new file'), 'utf8'),
        'untracked\n'
      );
      assert.equal(
        r.git('status', '--porcelain'),
        'MM src/a.ts\n?? "new file"'
      );
    } finally {
      r.remove();
    }
  });

  it('work goes to the kept ref only, and the store commits come back in order', () => {
    const r = shared();
    try {
      r.commit('S1 lease', {
        '.agents/issues/0088-export.md': 'state: implementing\n'
      });
      r.commit('W1 work', { 'src/a.ts': 'b\n' });
      r.commit('S2 decided', {
        '.agents/issues/0088-export.md': 'state: implementing\nDecided\n'
      });
      const head = r.git('rev-parse', 'HEAD');
      const done = r.run();
      assert.equal(done.status, 0, done.said);
      assert.equal(r.git('rev-parse', 'ai/kept/88'), head);
      assert.deepEqual(r.subjects('dev'), ['S2 decided', 'S1 lease']);
      assert.equal(r.git('show', 'dev:src/a.ts'), 'a');
      assert.equal(
        r.git('show', 'dev:.agents/issues/0088-export.md'),
        'state: implementing\nDecided'
      );
    } finally {
      r.remove();
    }
  });

  /** The recipe stopped, said why, and left `dev` and the kept ref as they were. */
  function stopped(r: ReturnType<typeof shared>, head: string, why: RegExp) {
    const done = r.run();
    assert.equal(done.status, 1, done.said);
    assert.match(done.said, why);
    assert.equal(r.git('rev-parse', 'HEAD'), head);
    assert.equal(r.git('symbolic-ref', '--short', 'HEAD'), 'dev');
    assert.equal(r.git('status', '--porcelain'), '');
  }

  it('a commit touching the store and src/ stops it before the branch moves', () => {
    const r = shared();
    try {
      r.commit('S1 lease', {
        '.agents/issues/0088-export.md': 'state: implementing\n'
      });
      r.commit('M1 mixed', {
        '.agents/issues/0088-export.md': 'state: implementing\nnote\n',
        'src/a.ts': 'b\n'
      });
      stopped(
        r,
        r.git('rev-parse', 'HEAD'),
        /^stop: .* touches the store and other paths/m
      );
    } finally {
      r.remove();
    }
  });

  it('a merge commit in the range stops it before the branch moves', () => {
    const r = shared();
    try {
      r.git('checkout', '-qb', 'side');
      r.commit('X side', { 'src/b.ts': 'x\n' });
      r.git('checkout', '-q', 'dev');
      r.commit('W1 work', { 'src/a.ts': 'b\n' });
      r.git('merge', '-q', '--no-ff', '-m', 'merge side', 'side');
      stopped(
        r,
        r.git('rev-parse', 'HEAD'),
        /^stop: a merge commit in the range/m
      );
      assert.equal(
        spawnSync(
          'git',
          ['rev-parse', '-q', '--verify', 'refs/heads/ai/kept/88'],
          {
            cwd: r.dir
          }
        ).status,
        1
      );
    } finally {
      r.remove();
    }
  });

  it('a directory that only looks like the store is work, not tracker state', () => {
    const r = shared();
    try {
      r.commit('W1 lookalike', { 'xagents/issues/0088-export.md': 'work\n' });
      r.commit('W2 dotted', { '.agents/issuesX/note.md': 'work\n' });
      const head = r.git('rev-parse', 'HEAD');
      const done = r.run();
      assert.equal(done.status, 0, done.said);
      assert.equal(r.git('rev-parse', 'HEAD'), r.base);
      assert.equal(r.git('rev-parse', 'ai/kept/88'), head);
    } finally {
      r.remove();
    }
  });

  /** A lease, a work commit and a human's decision, run through the recipe. */
  function decisionStays(store: string, issue: string) {
    const r = shared(store, issue);
    const file = `${store}/${issue}`;
    try {
      r.commit('S1 lease', { [file]: 'state: implementing\n' });
      r.commit('W1 work', { 'src/a.ts': 'b\n' });
      r.commit('S2 decided', { [file]: 'state: implementing\nDecided\n' });
      const head = r.git('rev-parse', 'HEAD');
      const done = r.run();
      assert.equal(done.status, 0, done.said);
      assert.equal(r.git('rev-parse', 'ai/kept/88'), head);
      assert.deepEqual(r.subjects('dev'), ['S2 decided', 'S1 lease']);
      assert.equal(r.git('show', 'dev:src/a.ts'), 'a');
      assert.equal(
        r.git('show', `dev:${file}`),
        'state: implementing\nDecided'
      );
    } finally {
      r.remove();
    }
  }

  it('a store directory git would quote on display is still the store', () => {
    decisionStays('tâches', '0088-export.md');
  });

  it('an issue file git would quote on display is still tracker state', () => {
    decisionStays('.agents/issues', '0088-café "export".md');
  });

  it('a kept ref that cannot be created stops it before the branch moves', () => {
    const r = shared();
    try {
      r.commit('W1 work', { 'src/a.ts': 'b\n' });
      r.git('branch', 'ai/kept', r.base); // ai/kept/88 can no longer be a ref
      stopped(
        r,
        r.git('rev-parse', 'HEAD'),
        /^stop: cannot create ai\/kept\/88/m
      );
    } finally {
      r.remove();
    }
  });

  it('an edit in no commit stops it, since the kept ref would lack it', () => {
    for (const path of ['src/a.ts', 'src/new.ts']) {
      const r = shared();
      try {
        const head = r.commit('W1 work', { 'src/b.ts': 'b\n' });
        writeFileSync(join(r.dir, path), 'unfinished\n');
        const done = r.run();
        assert.equal(done.status, 1, done.said);
        assert.match(done.said, /^stop: uncommitted changes in the tree/m);
        assert.ok(done.said.includes(path), done.said);
        assert.equal(r.git('rev-parse', 'HEAD'), head);
        assert.equal(r.git('branch', '--list', 'ai/kept/*'), '');
        assert.equal(readFileSync(join(r.dir, path), 'utf8'), 'unfinished\n');
      } finally {
        r.remove();
      }
    }
  });

  it('somebody else’s commit in the range stops it, and everything stays where it is', () => {
    for (const [refs, issue] of [
      ['#99', ['github', '88']],
      ['ENG-99', ['linear', 'ENG-88']],
      ['.agents/issues/0099-other.md', undefined]
    ] as const) {
      const r = shared();
      try {
        r.commit(
          'W1 work',
          { 'src/a.ts': 'b\n' },
          issue && refs.replace('99', '88')
        );
        const theirs = r.commit('T1 theirs', { 'src/t.ts': 't\n' }, refs);
        const done = r.run(issue && [...issue]);
        assert.equal(done.status, 1, done.said);
        assert.ok(done.said.includes(`stop: ${theirs} is not`), done.said);
        assert.equal(r.git('rev-parse', 'dev'), theirs);
        assert.equal(r.git('branch', '--list', 'ai/kept/*'), '');
        // Without it, the same range is this issue's and moves.
        r.git('reset', '-q', '--hard', 'HEAD^');
        const own = r.run(issue && [...issue]);
        assert.equal(own.status, 0, own.said);
        assert.equal(r.git('rev-parse', 'dev'), r.base);
      } finally {
        r.remove();
      }
    }
  });

  it('an ignored file the base tracks is not written over', () => {
    const r = shared();
    try {
      r.git('rm', '-q', '--cached', 'src/a.ts');
      const head = r.commit('W1 untrack', { '.gitignore': 'src/a.ts\n' });
      writeFileSync(join(r.dir, 'src/a.ts'), 'mine\n');
      stopped(r, head, /^stop: the reset was refused/m);
      assert.equal(readFileSync(join(r.dir, 'src/a.ts'), 'utf8'), 'mine\n');
    } finally {
      r.remove();
    }
  });

  it('in a worktree without the branch it moves that worktree’s HEAD alone', () => {
    for (const on of [['--detach'], ['-b', 'tmp']]) {
      const r = shared();
      const wt = join(r.dir, '.git', 'wt');
      try {
        r.git('worktree', 'add', '-q', ...on, wt);
        r.git('-C', wt, 'commit', '-qm', 'W1\n\nRefs #88', '--allow-empty');
        const head = r.git('-C', wt, 'rev-parse', 'HEAD');
        const done = spawnSync(
          'sh',
          [join(ROOT, WORK_LOOP), 'keep-work', 'dev', '88', 'github', '88'],
          { cwd: wt, encoding: 'utf8' }
        );
        assert.equal(done.status, 0, done.stdout + done.stderr);
        assert.equal(r.git('rev-parse', 'ai/kept/88'), head);
        assert.equal(r.git('-C', wt, 'rev-parse', 'HEAD'), r.base);
        assert.equal(
          r.git('-C', wt, 'rev-parse', '--abbrev-ref', 'HEAD'),
          on[1] ?? 'HEAD'
        );
        assert.equal(r.git('rev-parse', 'dev'), r.base);
      } finally {
        r.remove();
      }
    }
  });

  it('a kept ref holding a commit HEAD lacks is not overwritten', () => {
    const r = shared();
    try {
      r.git('checkout', '-qb', 'ai/kept/88');
      const earlier = r.commit('W0 earlier', { 'src/c.ts': 'c\n' });
      r.git('checkout', '-q', 'dev');
      r.commit('W1 work', { 'src/a.ts': 'b\n' });
      stopped(
        r,
        r.git('rev-parse', 'HEAD'),
        /^stop: ai\/kept\/88 holds commits HEAD lacks/m
      );
      assert.equal(r.git('rev-parse', 'ai/kept/88'), earlier);
    } finally {
      r.remove();
    }
  });
});

describe('a local transition never commits somebody’s unfinished edit', () => {
  const FILED = "---\nnumber: 42\nstate: 'approved'\n---\n\nExport it.\n";

  /** A committed issue, and `unedited` as a run calls it from a linked worktree. */
  function store(
    prepare: (s: {
      f: string;
      git: (...args: string[]) => string;
      hash: () => string;
      append: (read: string) => string;
    }) => string[] | void
  ) {
    const top = mkdtempSync(join(tmpdir(), 'unedited-'));
    const main = join(top, 'main');
    try {
      const f = join(main, 'issues[1]', '0042-café.md');
      mkdirSync(dirname(f), { recursive: true });
      const git = (...args: string[]) => {
        const done = spawnSync('git', args, { cwd: main, encoding: 'utf8' });
        assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
        return done.stdout.trim();
      };
      initRepo(main, 'dev');
      writeFileSync(f, FILED);
      writeFileSync(join(main, 'other.md'), 'x\n');
      git('add', '-A');
      git('commit', '-qm', 'file it');
      git('worktree', 'add', '-q', '--detach', join(top, 'wt'));
      const loop = (args: string[], input = '') =>
        spawnSync('sh', [join(ROOT, WORK_LOOP), ...args], {
          cwd: join(top, 'wt'),
          input,
          encoding: 'utf8'
        });
      const own =
        prepare({
          f,
          git,
          hash: () => git('hash-object', '--no-filters', f),
          append: (read) => {
            const done = loop(['append', f, read], 'Decided (2026-12-07):\n');
            assert.equal(done.status, 0, done.stderr);
            return done.stdout.trim();
          }
        }) ?? [];
      const before = git('status', '--porcelain');
      const done = loop(['unedited', main, f, ...own]);
      assert.equal(git('status', '--porcelain'), before);
      if (done.status !== 0) assert.ok(done.stderr.includes(f), done.stderr);
      return { status: done.status, said: done.stderr };
    } finally {
      rmSync(top, { recursive: true, force: true });
    }
  }

  it('a file as HEAD holds it may be written, whatever else is staged', () => {
    const clean = store(({ git, f }) => {
      writeFileSync(join(dirname(f), '..', 'other.md'), 'staged\n');
      git('add', 'other.md');
    });
    assert.equal(clean.status, 0, clean.said);
  });

  it('a working, a staged and a partly staged edit stop it, and so does a file in no commit', () => {
    const working = store(({ f }) => writeFileSync(f, `${FILED}Draft\n`));
    assert.equal(working.status, 1);
    assert.match(working.said, /uncommitted edit/);
    const staged = store(({ f, git }) => {
      writeFileSync(f, `${FILED}Staged\n`);
      git('add', '-A');
    });
    assert.equal(staged.status, 1);
    // Staged, and the working copy back at HEAD: the commit would drop the staged version.
    const behind = store(({ f, git }) => {
      writeFileSync(f, `${FILED}Staged\n`);
      git('add', '-A');
      writeFileSync(f, FILED);
    });
    assert.equal(behind.status, 1);
    assert.match(behind.said, /staged edit/);
    const unfiled = store(({ git }) => {
      git('rm', '-rq', '--cached', '.');
    });
    assert.equal(unfiled.status, 1);
    assert.match(unfiled.said, /not committed/);
  });

  it('the run’s own append may be committed, and nothing that came before or after it', () => {
    const own = store(({ hash, append }) => {
      const read = hash();
      return [append(read), read];
    });
    assert.equal(own.status, 0, own.said);
    const recovered = store(({ hash, append }) => [append(hash())]);
    assert.equal(recovered.status, 0, recovered.said);
    const draft = store(({ f, hash, append }) => {
      writeFileSync(f, `${FILED}Draft\n`);
      const read = hash();
      return [append(read), read];
    });
    assert.equal(draft.status, 1);
    assert.match(draft.said, /before the append/);
    const later = store(({ f, hash, append }) => {
      const read = hash();
      const after = append(read);
      writeFileSync(f, `${readFileSync(f, 'utf8')}Draft\n`);
      return [after, read];
    });
    assert.equal(later.status, 1);
    assert.match(later.said, /moved since the append/);
    // Put back to what HEAD holds: the record would name a decision that is gone.
    const undone = store(({ f, hash, append }) => {
      const read = hash();
      const after = append(read);
      writeFileSync(f, FILED);
      return [after, read];
    });
    assert.equal(undone.status, 1);
    assert.match(undone.said, /moved since the append/);
  });
});

describe('local: a refinement hands over the revision it read', () => {
  const FILED = '---\nnumber: 42\n---\n\nExport it.\n';
  const CLAIMED = FILED.replace('42\n', "42\nstate: 'refining'\n");
  const local = readFileSync(
    join(ROOT, 'skills/work/refine-issue/trackers/local.md'),
    'utf8'
  );
  const claimed = (
    work: (s: {
      f: string;
      commit: (text: string) => void;
      hash: () => string;
      loop: (args: string, env: Record<string, string>) => number | null;
    }) => void
  ) => {
    const main = mkdtempSync(join(tmpdir(), 'refine-read-'));
    try {
      const f = join(main, '0042.md');
      const git = (...args: string[]) => {
        const done = spawnSync('git', args, { cwd: main, encoding: 'utf8' });
        assert.equal(done.status, 0, done.stderr);
        return done.stdout.trim();
      };
      initRepo(main, 'dev');
      const commit = (text: string) => {
        writeFileSync(f, text);
        git('add', '-A');
        git('commit', '-qm', 'x');
      };
      commit(CLAIMED);
      work({
        f,
        commit,
        hash: () => git('hash-object', '--no-filters', f),
        loop: (args, env) =>
          spawnSync('sh', ['-c', `sh "$loop" ${args}`], {
            cwd: main,
            input: 'Open questions (2026-12-08):\n',
            env: {
              ...process.env,
              loop: join(ROOT, WORK_LOOP),
              main,
              f,
              ...env
            }
          }).status
      });
    } finally {
      rmSync(main, { recursive: true, force: true });
    }
  };

  it('a record without an append stops at a commit the pass never read', () => {
    const hashes = /appended nothing checks with `("\$current"[^`]*)`/.exec(
      local
    )?.[1];
    assert.ok(
      hashes,
      'the record of a pass without an append names no revision'
    );
    claimed(({ f, commit, hash, loop }) => {
      const read = hash();
      const record = () =>
        loop(`unedited "$main" "$f" ${hashes}`, { current: read });
      assert.equal(record(), 0);
      writeFileSync(f, `${CLAIMED}Draft\n`);
      assert.equal(record(), 1);
      commit(`${CLAIMED}A clarification.\n`);
      assert.equal(record(), 1);
      assert.equal(loop('unedited "$main" "$f"', {}), 0); // a commit, not a draft
    });
    claimed(({ f, hash, loop }) => {
      writeFileSync(f, `${CLAIMED}Draft\n`); // there before the read
      const record = `unedited "$main" "$f" ${hashes}`;
      assert.equal(loop(record, { current: hash() }), 1);
    });
  });

  it('a pending append applies to the file the way back left', () => {
    assert.match(
      local,
      /bind the pending `append` and the decision records to the commit and hash the way back left/
    );
    claimed(({ commit, hash, loop }) => {
      const read = hash();
      commit(FILED);
      assert.equal(loop('append "$f" "$read"', { read }), 1);
      assert.equal(loop('append "$f" "$read"', { read: hash() }), 0);
    });
  });
});

describe('the local recipes hold on their own', () => {
  /** A main tree on `dev` with one issue, and a shell that has the recipes' variables. */
  function tracker(
    use: (t: {
      main: string;
      git: (...args: string[]) => void;
      run: (
        skill: string,
        command: string
      ) => { status: number | null; stdout: string };
    }) => void
  ) {
    const main = mkdtempSync(join(tmpdir(), 'local-recipe-'));
    const vars = {
      main,
      base: 'dev',
      file: '0042.md',
      f: join(main, '0042.md')
    };
    const git = (...args: string[]) => {
      const done = spawnSync('git', args, { cwd: main, encoding: 'utf8' });
      assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
    };
    try {
      initRepo(main, 'dev');
      writeFileSync(vars.f, "state: 'changesRequested'\n");
      git('add', '-A');
      git('commit', '-qm', 'file it');
      use({
        main,
        git,
        run: (skill, command) =>
          spawnSync('sh', ['-c', command], {
            cwd: main,
            encoding: 'utf8',
            env: {
              ...process.env,
              ...vars,
              skill: join(ROOT, 'skills/work', skill),
              ...checkoutRuntime(join(ROOT, 'skills/work', skill))
            }
          })
      });
    } finally {
      rmSync(main, { recursive: true, force: true });
    }
  }

  it('the main tree is found from a linked worktree, and a bare repository has none', () => {
    const find = `${between('skills/work/implement-issue/trackers/local.md', 'main-tree')}\nprintf %s "$main"`;
    const ignore =
      /^main=\$\(git worktree list[\s\S]*?not-ignored$/m.exec(
        readFileSync(
          join(ROOT, 'skills/meta/tituskirch-skills-setup/REFERENCE.md'),
          'utf8'
        )
      )?.[0] ?? assert.fail('the repo-local check moved');
    tracker(({ main, git }) => {
      const at = (cwd: string, command: string) => {
        const done = spawnSync('sh', ['-c', command], {
          cwd,
          encoding: 'utf8'
        });
        return [done.status, done.stdout, done.stderr] as const;
      };
      const linked = join(main, 'a linked tree');
      git('worktree', 'add', '-q', '-b', 'side', linked);
      writeFileSync(join(main, '.gitignore'), '*.local.json\n');
      assert.deepEqual(at(linked, find), [0, main, '']);
      assert.deepEqual(at(linked, `${ignore}\npwd`), [0, `${main}\n`, '']);
      const yamlIgnore = `local_config=.tituskirch-skills.local.yaml\n${ignore}\npwd`;
      assert.deepEqual(at(linked, yamlIgnore), [
        0,
        `not-ignored\n${main}\n`,
        ''
      ]);
      writeFileSync(join(main, '.gitignore'), '*.local.json\n*.local.yaml\n');
      assert.deepEqual(at(linked, yamlIgnore), [0, `${main}\n`, '']);
      const clone = join(main, 'clone.git');
      git('clone', '-q', '--bare', main, clone);
      git('-C', clone, 'worktree', 'add', '-q', join(main, 'of-bare'), 'dev');
      for (const command of [find, ignore]) {
        const [status, stdout, stderr] = at(join(main, 'of-bare'), command);
        assert.equal(status, 1);
        assert.equal(stdout, '');
        assert.match(stderr, /bare/);
      }
    });
  });

  it('the state before a push is the store’s branch’s, not the issue branch’s copy', () => {
    const recipe = between(
      'skills/work/implement-issue/trackers/local.md',
      'store-state'
    );
    tracker(({ main, git, run }) => {
      git('branch', 'ai/0042-export');
      writeFileSync(join(main, '0042.md'), "state: 'implementing'\n");
      git('commit', '-qam', 'lease');
      git('checkout', '-q', 'ai/0042-export');
      const read = run('implement-issue', recipe);
      assert.deepEqual(
        [read.status, read.stdout],
        [0, "state: 'implementing'\n"]
      );
    });
  });

  it('local hold: a hold committed after the drain reads eligibility stops reclaim and advance', () => {
    const text = readFileSync(
      join(ROOT, 'skills/work/implement-issue/trackers/local.md'),
      'utf8'
    );
    const guard = text.match(
      /`(sh [^`]* local-hold "\$main" "\$snapshot")`/
    )?.[1];
    assert.ok(guard, 'the store-locked transition must guard its own snapshot');
    tracker(({ main, git, run }) => {
      configured(main, {
        work: { tracker: 'local' }
      });
      const f = join(main, '0042.md');
      const unheld =
        "---\nstate: 'implementing'\nassignee: 'runner'\n---\n\nWork.\n";
      const held = unheld.replace(
        'assignee:',
        "labels: ['ai: hold']\nassignee:"
      );
      writeFileSync(f, unheld);
      git('commit', '-qam', 'claim');
      assert.equal(readFileSync(f, 'utf8'), unheld);
      const underStoreLock = (id: string, operation: string) =>
        run(
          'implement-issue',
          `set -e
sh "$skill/templates/worklock.sh" acquire store ${id} >/dev/null
trap 'sh "$skill/templates/worklock.sh" release store ${id} >/dev/null' EXIT
${operation}`
        );
      writeFileSync(join(main, 'held.md'), held);
      assert.equal(
        underStoreLock(
          'maintainer',
          'cat > "$f" < held.md; git commit -qam hold'
        ).status,
        0
      );
      for (const to of ['approved', 'awaitingReview']) {
        const transition = underStoreLock(
          'drain',
          `snapshot=$(mktemp)
trap 'rm -f "$snapshot"; sh "$skill/templates/worklock.sh" release store drain >/dev/null' EXIT
sh "$skill/templates/work-loop.sh" unedited "$main" "$f"
cp "$f" "$snapshot"
${guard}
sed "s/implementing/${to}/; /assignee:/d" "$snapshot" > "$f"
git commit -qam transition`
        );
        assert.equal(transition.status, 3, to);
        assert.equal(readFileSync(f, 'utf8'), held);
      }
    });
  });

  it('local hold: only the canonical opening labels can park an issue', () => {
    tracker(({ main, run }) => {
      const file = join(main, '0042.md');
      const check = () =>
        run(
          'implement-issue',
          'sh "$skill/templates/work-loop.sh" local-hold "$main" "$f"'
        );
      const write = (header: string) =>
        writeFileSync(file, `---\n${header}---\n\nlabels: ['ai: hold']\n`);
      write("labels: ['ai: hold']\n");
      assert.equal(check().status, 3);
      configured(main, { work: { labels: { hold: false } } });
      assert.equal(check().status, 0);
      configured(main, {});
      assert.equal(check().status, 3);
      write("labels: ['not parked']\n");
      assert.equal(check().status, 0);
      write("labels: ['ai: hold']\n'labels': []\n");
      assert.equal(check().status, 1);
      write("labels: ['ai: hold'\n");
      assert.equal(check().status, 1);
    });
  });

  for (const skill of ['implement-issue', 'review-issue', 'refine-issue'])
    it(`${skill} prints the check that keeps a draft out of its commit`, () => {
      const text = readFileSync(
        join(ROOT, 'skills/work', skill, 'trackers/local.md'),
        'utf8'
      );
      const command = text.match(/`(sh [^`]* unedited "\$main" "\$f")`/)?.[1];
      assert.ok(command, 'no such command');
      tracker(({ main, git, run }) => {
        assert.equal(run(skill, command).status, 0);
        writeFileSync(join(main, '0042.md'), 'staged\n');
        git('add', '-A');
        writeFileSync(join(main, '0042.md'), 'working\n');
        assert.equal(run(skill, command).status, 1);
      });
    });
});

describe('an implement run on local files stops where its shared branch is not the store’s', () => {
  /** The command as `skill` prints it, in a repository whose origin has `main` as its default. */
  function check(
    skill: string,
    config: unknown,
    head = true,
    published: string[] = []
  ) {
    const command = readFileSync(
      join(ROOT, 'skills/work', skill, 'SKILL.md'),
      'utf8'
    ).match(/`(sh "\$skill\/templates\/work-loop\.sh" store-branch)`/)?.[1];
    assert.ok(command, `${skill} prints no such command`);
    const dir = mkdtempSync(join(tmpdir(), 'store-branch-'));
    try {
      initRepo(dir);
      if (head)
        spawnSync(
          'git',
          [
            'symbolic-ref',
            'refs/remotes/origin/HEAD',
            'refs/remotes/origin/main'
          ],
          { cwd: dir }
        );
      if (published.length) {
        const tree = spawnSync('git', ['mktree'], { cwd: dir, input: '' });
        const root = String(tree.stdout).trim();
        const made = spawnSync('git', ['commit-tree', '-m', 'x', root], {
          cwd: dir,
          encoding: 'utf8',
          env: {
            ...process.env,
            GIT_AUTHOR_NAME: 't',
            GIT_AUTHOR_EMAIL: 't@example.invalid',
            GIT_COMMITTER_NAME: 't',
            GIT_COMMITTER_EMAIL: 't@example.invalid'
          }
        });
        assert.equal(made.status, 0, made.stderr);
        for (const name of published)
          spawnSync(
            'git',
            ['update-ref', `refs/remotes/origin/${name}`, made.stdout.trim()],
            { cwd: dir }
          );
      }
      configured(dir, config);
      const done = spawnSync('sh', ['-c', command], {
        cwd: dir,
        encoding: 'utf8',
        env: {
          ...bare(dir),
          skill: join(ROOT, 'skills/work', skill),
          ...checkoutRuntime(join(ROOT, 'skills/work', skill))
        }
      });
      return [done.status, done.stdout, done.stderr] as const;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const dev = { tracker: 'local', branch: 'branch:dev' };

  for (const skill of ['implement-issue', 'implement-issue-queue']) {
    it(`${skill}: both values and the settings that work are named`, () => {
      for (const config of [
        { pr: { base: 'main' }, work: dev },
        { work: dev }, // pr.base falls back to origin's default branch
        { pr: false, work: dev },
        { issue: { tracker: 'local' }, work: { branch: 'branch:dev' } }
      ]) {
        const [status, stdout, stderr] = check(skill, config);
        assert.equal(status, 1, JSON.stringify(config));
        assert.equal(stdout, '');
        assert.match(stderr, /work\.branch is branch:dev/);
        assert.match(stderr, /pr\.base is main/);
        assert.match(
          stderr,
          /work\.branch to branch:main or worktree, or pr\.base to dev/
        );
      }
    });

    it(`${skill}: every other combination runs as before`, () => {
      for (const config of [
        {},
        { pr: { base: 'dev' }, work: dev },
        { work: { ...dev, branch: 'branch:main' } },
        { pr: { base: 'dev' }, work: { ...dev, branch: 'worktree' } },
        { pr: { base: 'dev' }, work: { tracker: 'local' } },
        { pr: { base: 'main' }, work: { ...dev, tracker: 'github' } },
        { issue: { tracker: 'local' }, work: { ...dev, tracker: 'linear' } },
        { issue: false, work: { branch: 'branch:dev' } }
      ])
        assert.deepEqual(
          check(skill, config),
          [0, '', ''],
          JSON.stringify(config)
        );
      // No base to compare with: the store's own assert answers that, as before.
      assert.deepEqual(check(skill, { work: dev }, false), [0, '', '']);
    });

    it(`${skill}: a published dev is the store's branch beside a main default`, () => {
      const main = { ...dev, branch: 'branch:main' };
      for (const pr of [undefined, false]) {
        const at = (work: object, published: string[]) =>
          check(skill, { pr, work }, true, published);
        assert.deepEqual(at(dev, ['main', 'dev']), [0, '', '']);
        assert.match(at(main, ['main', 'dev'])[2], /pr\.base is dev/);
        // Only the exact name counts, and a configured base wins.
        assert.match(at(dev, ['main', 'dev/next'])[2], /pr\.base is main/);
      }
      assert.match(
        check(skill, { pr: { base: 'main' }, work: dev }, true, ['dev'])[2],
        /pr\.base is main/
      );
    });
  }
});

describe('review-issue finds an issue’s own range by its tracker’s reference', () => {
  /** A repository whose `origin/dev` is set by `push()`; commits made on `dev`. */
  function branch() {
    const dir = mkdtempSync(join(tmpdir(), 'issue-range-'));
    const git = (...args: string[]) => {
      const done = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
      return done.stdout.trim();
    };
    initRepo(dir, 'dev');
    const commit = (message: string, files: Record<string, string>) => {
      for (const [path, body] of Object.entries(files)) {
        mkdirSync(dirname(join(dir, path)), { recursive: true });
        writeFileSync(join(dir, path), body);
        git('add', '--', path);
      }
      git('commit', '-qm', message);
      return git('rev-parse', 'HEAD');
    };
    commit('init', {
      'src/a.ts': 'a\n',
      '.agents/issues/0088-export.md': 'state: approved\n'
    });
    const push = () => git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
    const run = (env: Record<string, string>) => {
      const { tracker = '', n = '', since = '', dir: store = '' } = env;
      const done = spawnSync(
        'sh',
        [join(ROOT, WORK_LOOP), 'issue-range', 'dev', tracker, n, since, store],
        { cwd: dir, encoding: 'utf8' }
      );
      return {
        status: done.status,
        said: done.stderr,
        commits: done.stdout.split('\n').filter(Boolean)
      };
    };
    return {
      commit,
      push,
      run,
      remove: () => rmSync(dir, { recursive: true, force: true })
    };
  }

  it('GitHub: #88 delimited, never #880, and the newest of them is the head', () => {
    const r = branch();
    try {
      const w1 = r.commit('feat: one\n\nRefs #88', { 'src/a.ts': 'b\n' });
      r.commit('feat: other\n\nRefs #880', { 'src/b.ts': 'b\n' });
      const w2 = r.commit('fix: two\n\nRefs #88', { 'src/a.ts': 'c\n' });
      r.push();
      const done = r.run({ tracker: 'github', n: '88' });
      assert.equal(done.status, 0, done.said);
      assert.deepEqual(done.commits, [w1, w2]);
      assert.deepEqual(
        r.run({ tracker: 'github', n: '88', since: w1 }).commits,
        [w2]
      );
    } finally {
      r.remove();
    }
  });

  it('local: the work commit is the head, not the store hand-off a sibling pushed after it', () => {
    const r = branch();
    const file = '.agents/issues/0088-export.md';
    try {
      r.commit(`chore(issues): ${file} ready → working`, {
        [file]: 'state: implementing\n'
      });
      const work = r.commit(`feat: export\n\nRefs ${file}`, {
        'src/a.ts': 'b\n'
      });
      r.commit(
        `chore(issues): 0088-export working → awaitingReview\n\nRefs ${file}`,
        {
          [file]: 'state: awaitingReview\n'
        }
      );
      r.commit('feat: sibling\n\nRefs .agents/issues/0089-import.md', {
        'src/b.ts': 'b\n'
      });
      r.push(); // the sibling's push carries #88's hand-off with it
      const env = { tracker: 'local', n: file, dir: '.agents/issues' };
      const done = r.run(env);
      assert.equal(done.status, 0, done.said);
      assert.deepEqual(done.commits, [work]);
      // the confirmation names `work`: nothing of #88 was pushed since, however far dev moved
      assert.deepEqual(r.run({ ...env, since: work }).commits, []);
    } finally {
      r.remove();
    }
  });

  it('local: the path is matched as text, so 0088- in another issue’s path does not count', () => {
    const r = branch();
    try {
      r.commit('feat: other\n\nRefs .agents/issues/10088-export.md', {
        'src/b.ts': 'b\n'
      });
      const work = r.commit(
        'feat: export\n\nRefs .agents/issues/0088-export.md',
        {
          'src/a.ts': 'b\n'
        }
      );
      r.push();
      const done = r.run({
        tracker: 'local',
        n: '.agents/issues/0088-export.md',
        dir: '.agents/issues'
      });
      assert.equal(done.status, 0, done.said);
      assert.deepEqual(done.commits, [work]);
    } finally {
      r.remove();
    }
  });

  for (const [tracker, own, other, dir] of [
    ['github', '#88', '#89', ''],
    ['gitlab', '#88', '#89', ''],
    ['linear', 'ENG-88', 'ENG-89', ''],
    [
      'local',
      '.agents/issues/0088-export.md',
      '.agents/issues/0089-import.md',
      '.agents/issues'
    ]
  ] as const) {
    it(`${tracker}: a sibling that cites ${own} in prose is not ${own}’s, only its reference line binds`, () => {
      const r = branch();
      const n = own.replace(/^#/, '');
      try {
        const work = r.commit(`feat: export\n\nRefs ${own}`, {
          'src/a.ts': 'b\n'
        });
        r.push();
        r.commit(
          `fix: importer, after ${own}\n\n` +
            `Unlike ${own}, this changes only the importer.\n` +
            `Refs ${own} is what the export carries; this is not it.\n\n` +
            `Refs ${other}`,
          { 'src/b.ts': 'b\n' }
        );
        r.push();
        const env = { tracker, n, dir };
        const done = r.run(env);
        assert.equal(done.status, 0, done.said);
        assert.deepEqual(done.commits, [work]);
        // the confirmation names `work`: the sibling's mention is no push of this issue
        const since = r.run({ ...env, since: work });
        assert.equal(since.status, 0, since.said);
        assert.deepEqual(since.commits, []);
      } finally {
        r.remove();
      }
    });
  }

  for (const [tracker, own, other, dir] of [
    ['github', '#88', '#89', ''],
    ['gitlab', '#88', '#89', ''],
    ['linear', 'ENG-88', 'ENG-89', ''],
    [
      'local',
      '.agents/issues/0088-export.md',
      '.agents/issues/0089-import.md',
      '.agents/issues'
    ]
  ] as const) {
    it(`${tracker}: an example of ${own}’s reference line in a sibling’s body is not ${own}’s, only the footer binds`, () => {
      const r = branch();
      const n = own.replace(/^#/, '');
      try {
        const work = r.commit(`feat: export\n\nRefs ${own}`, {
          'src/a.ts': 'b\n'
        });
        r.push();
        r.commit(
          `docs: show the reference line\n\n` +
            `A commit binds to its issue with a footer like:\n\n` +
            '```\n' +
            `Refs ${own}\n` +
            '```\n\n' +
            `Refs ${own}\n\n` +
            `Refs ${other}`,
          { 'src/b.ts': 'b\n' }
        );
        r.push();
        const env = { tracker, n, dir };
        const done = r.run(env);
        assert.equal(done.status, 0, done.said);
        assert.deepEqual(done.commits, [work]);
        const since = r.run({ ...env, since: work });
        assert.equal(since.status, 0, since.said);
        assert.deepEqual(since.commits, []);
      } finally {
        r.remove();
      }
    });
  }

  it('a body that ends in an example and carries no footer binds to no issue', () => {
    const r = branch();
    try {
      const work = r.commit('feat: export\n\nRefs #88', { 'src/a.ts': 'b\n' });
      r.commit(
        'docs: show the reference line\n\nA footer looks like:\n\n```\nRefs #88\n```',
        { 'src/b.ts': 'b\n' }
      );
      r.push();
      const done = r.run({ tracker: 'github', n: '88' });
      assert.equal(done.status, 0, done.said);
      assert.deepEqual(done.commits, [work]);
    } finally {
      r.remove();
    }
  });

  it('the footer binds beside other trailers, and a subject alone is no footer', () => {
    const r = branch();
    try {
      r.commit('Refs #88', { 'src/b.ts': 'b\n' });
      const work = r.commit(
        'feat: export\n\nBody.\n\nRefs #88\nCo-authored-by: A <a@example.invalid>\nBREAKING CHANGE: the export moved',
        { 'src/a.ts': 'b\n' }
      );
      r.push();
      const done = r.run({ tracker: 'github', n: '88' });
      assert.equal(done.status, 0, done.said);
      assert.deepEqual(done.commits, [work]);
    } finally {
      r.remove();
    }
  });

  it('linear: a hand-off pushed with the earlier bare-key footer keeps its head', () => {
    const r = branch();
    try {
      const earlier = r.commit('feat: export\n\nENG-88', { 'src/a.ts': 'b\n' });
      r.commit('feat: other\n\nENG-880', { 'src/b.ts': 'b\n' });
      r.commit('docs: notes\n\nThe export is ENG-88.\n\nENG-89', {
        'src/c.ts': 'c\n'
      });
      r.push();
      const env = { tracker: 'linear', n: 'ENG-88', dir: '' };
      const done = r.run(env);
      assert.equal(done.status, 0, done.said);
      assert.deepEqual(done.commits, [earlier]);
      const later = r.commit('fix: export\n\nRefs ENG-88', {
        'src/a.ts': 'c\n'
      });
      r.push();
      assert.deepEqual(r.run(env).commits, [earlier, later]);
      assert.deepEqual(r.run({ ...env, since: earlier }).commits, [later]);
    } finally {
      r.remove();
    }
  });

  it('github: a bare number in the footer is no reference', () => {
    const r = branch();
    try {
      r.commit('feat: export\n\n#88', { 'src/a.ts': 'b\n' });
      r.push();
      assert.deepEqual(r.run({ tracker: 'github', n: '88' }).commits, []);
    } finally {
      r.remove();
    }
  });

  it('a tracker it has no reference format for is a stop, never an empty range', () => {
    const r = branch();
    try {
      r.push();
      const done = r.run({ tracker: 'jira', n: '88' });
      assert.equal(done.status, 1);
      assert.match(done.said, /^stop: /m);
    } finally {
      r.remove();
    }
  });
});

// --- where a hint goes when its destination already holds it -----------------------------------
//
// A review routes each hint it accepts with to a follow-up issue or a collection entry, and
// looks before and after its write. Two reviews racing, or a human's own entry, can leave the
// id at its destination more than once. Nothing settles that but a human, so a duplicate must
// never hold the source issue out of done; and a collection counts checkbox entries, not the
// description or comment that holds them. The two GitHub commands run against a stored forge
// whose second look can differ from its first.

/** Run a hint follow-up command against a stored forge; `after*` is what the second look sees. */
function routeHint(
  name: 'hint-issue' | 'hint-collect',
  forge: {
    state?: string;
    lookup?: string;
    collection?: object;
    issues?: unknown[];
    afterIssues?: unknown[];
    description?: string;
    comments?: unknown[];
    afterComments?: unknown[];
    created?: number;
    commented?: number;
    /** The tracker's labels, with work.labels.needsTriage left unset. */
    labels?: string[];
  },
  collection = '95'
) {
  const dir = mkdtempSync(join(tmpdir(), 'hint-forge-'));
  try {
    const put = (file: string, body: unknown) =>
      writeFileSync(join(dir, file), JSON.stringify(body));
    put('issues.json', forge.issues ?? []);
    put(
      'desc.json',
      forge.collection ?? {
        number: 95,
        html_url: 'https://github.com/o/r/issues/95',
        state: forge.state ?? 'open',
        body: forge.description ?? ''
      }
    );
    initRepo(dir);
    configured(dir, {});
    put(
      'labels.json',
      (forge.labels ?? ['needs triage']).map((name) => ({ name }))
    );
    put('comments.json', forge.comments ?? []);
    if (forge.afterIssues) put('after-issues.json', forge.afterIssues);
    if (forge.afterComments) put('after-comments.json', forge.afterComments);
    addForge(
      dir,
      dir,
      'github.com/o/r',
      'github',
      `#!/bin/bash
d=${dir}
echo "$*" >> "$d/calls"
case "$1 $2" in
  "issue create")
    echo "https://github.com/o/r/issues/${forge.created ?? 300}"
    [ -f "$d/after-issues.json" ] && cp "$d/after-issues.json" "$d/issues.json"; exit 0 ;;
  "issue comment")
    echo "https://github.com/o/r/issues/95#issuecomment-${forge.commented ?? 999}"
    [ -f "$d/after-comments.json" ] && cp "$d/after-comments.json" "$d/comments.json"; exit 0 ;;
  "issue close"|"issue edit") exit 0 ;;
esac
[ "$1" = api ] || { echo "unexpected call: $*" >&2; exit 1; }
q=
for ((i = 1; i <= $#; i++)); do [ "\${!i}" = --jq ] && { j=$((i + 1)); q=\${!j}; }; done
for ((i = 1; i <= $#; i++)); do [ "\${!i}" = -X ] && exit 0; done
case "$2" in
  *"/issues?state=open"*) f=issues ;;
  *"/labels?"*) f=labels ;;
  */comments*) f=comments ;;
  *) f=desc; ${forge.lookup ?? ':'} ;;
esac
jq -r "\${q:-.}" "$d/$f.json"
`
    );
    const sha = '3f2a9c1e5b7d40a8c6e2f19b3d5a7c0e8f4b6d21';
    const args =
      name === 'hint-issue'
        ? ['docs/terse-errors', '42', sha, 'Terse errors']
        : [collection, 'docs/terse-errors', '42', sha];
    const out = spawnSync('sh', [join(ROOT, WORK_LOOP), name, ...args], {
      cwd: dir,
      input:
        name === 'hint-issue'
          ? '- **style · low · hint** `docs/terse-errors` — terse\n'
          : 'style · low — terse\n',
      encoding: 'utf8',
      env: { ...bare(dir), PATH: `${dir}:${process.env.PATH}` }
    });
    let calls = '';
    try {
      calls = readFileSync(join(dir, 'calls'), 'utf8');
    } catch {}
    return {
      status: out.status,
      said: out.stdout.trim(),
      diagnostic: out.stderr,
      calls,
      // Anything that would take an issue or a comment back.
      tookBack: /issue close|issue edit|-X (DELETE|PATCH)/.test(calls)
    };
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const carrying = (number: number) => ({
  number,
  state: 'open',
  html_url: `https://github.com/o/r/issues/${number}`,
  body: `docs/terse-errors — style · low — terse\n\nFrom #42 at abc\n\nHint id: docs/terse-errors`
});
const entry = (ticked: boolean, note = 'terse') =>
  `- [${ticked ? 'x' : ' '}] \`docs/terse-errors\` — style · low — ${note} · from #42 at abc`;
const comment = (id: number, at: string, body: string) => ({
  html_url: `https://github.com/o/r/issues/95#issuecomment-${id}`,
  id,
  created_at: at,
  body
});

describe('a hint whose destination holds it more than once is routed, never held back', () => {
  it('holds a redirected follow-up issue even in the middle of other results', () => {
    const foreign = {
      ...carrying(214),
      html_url: 'https://github.com/o/r/issues/999'
    };
    for (const issues of [
      [foreign],
      [carrying(210), foreign],
      [carrying(210), carrying(210)]
    ]) {
      const result = routeHint('hint-issue', { issues });
      assert.equal(result.status, 1);
      assert.doesNotMatch(result.calls, /issue create/);
    }
  });

  it('two open follow-up issues on the first look: both named, nothing created or closed, exit 0', () => {
    const r = routeHint('hint-issue', {
      issues: [carrying(214), carrying(210)]
    });
    assert.equal(r.status, 0);
    assert.equal(r.said, 'duplicate #210 #214');
    assert.equal(r.tookBack, false);
  });

  it('a concurrent follow-up seen on the second look: both kept and named, exit 0', () => {
    const r = routeHint('hint-issue', {
      afterIssues: [carrying(300), carrying(250)],
      created: 300
    });
    assert.equal(r.status, 0);
    assert.equal(r.said, 'duplicate #250 #300');
    assert.equal(r.tookBack, false);
  });

  it('a follow-up issue gets the default marker only where the tracker has it', () => {
    const create = (labels: string[]) => {
      const r = routeHint('hint-issue', {
        labels,
        afterIssues: [carrying(300)]
      });
      assert.equal(r.said, 'created #300');
      return r.calls;
    };
    assert.match(create(['needs triage']), /--label needs triage/);
    assert.doesNotMatch(create(['bug']), /--label/);
  });

  it('an entry in the description and another in a comment: both named with their state, exit 0', () => {
    const r = routeHint('hint-collect', {
      description: `intro\r\n${entry(false)}\r\n`,
      comments: [
        comment(77, '2026-12-01T00:00:00Z', entry(true, 'sign-off pending'))
      ]
    });
    assert.equal(r.status, 0);
    assert.equal(
      r.said,
      'duplicate #95: description line 2 unchecked, comment 77 checked'
    );
    assert.equal(r.tookBack, false);
  });

  it('a concurrent entry seen on the second look: both comments kept and named, exit 0', () => {
    const r = routeHint('hint-collect', {
      afterComments: [
        comment(999, '2026-12-04T00:00:01Z', entry(false)),
        comment(500, '2026-12-04T00:00:00Z', entry(false))
      ],
      commented: 999
    });
    assert.equal(r.status, 0);
    assert.equal(
      r.said,
      'duplicate #95: comment 500 unchecked, comment 999 unchecked'
    );
    assert.equal(r.tookBack, false);
  });

  it('a new follow-up carries the hint, its provenance, its id and the untriaged label alone', () => {
    const r = routeHint('hint-issue', { afterIssues: [carrying(300)] });
    assert.equal(r.said, 'created #300');
    assert.ok(
      r.calls.includes(
        'issue create --repo github.com/o/r --title Terse errors --body - **style · low · hint** `docs/terse-errors` — terse\n\nFrom #42 at 3f2a9c1e5b7d40a8c6e2f19b3d5a7c0e8f4b6d21\n\nHint id: docs/terse-errors --label needs triage\n'
      ),
      r.calls
    );
  });

  it('a new entry is one comment in the documented form', () => {
    const r = routeHint('hint-collect', {
      afterComments: [comment(999, '2026-12-04T00:00:00Z', entry(false))]
    });
    assert.equal(r.said, 'added #95');
    assert.ok(
      r.calls.includes(
        'issue comment 95 --repo github.com/o/r --body - [ ] `docs/terse-errors` — style · low — terse · from #42 at 3f2a9c1e5b7d40a8c6e2f19b3d5a7c0e8f4b6d21\n'
      ),
      r.calls
    );
  });

  it('a closed collection or a pull request is unusable, but a 404 or failed read stays uncertain', () => {
    const gone = `echo 'gh: Not Found (HTTP 404)' >&2; exit 1`;
    const down = `echo 'HTTP 502' >&2; exit 1`;
    for (const [forge, status] of [
      [{ state: 'closed' }, 3],
      [
        {
          collection: {
            number: 95,
            state: 'open',
            html_url: 'https://github.com/o/r/pull/95',
            pull_request: { html_url: 'https://github.com/o/r/pull/95' }
          }
        },
        3
      ],
      [{ lookup: gone }, 1],
      [{ lookup: down }, 1]
    ] as const) {
      const r = routeHint('hint-collect', forge);
      assert.equal(r.status, status, JSON.stringify(forge));
      assert.doesNotMatch(r.calls, /issue comment/);
    }
  });

  it('distinguishes redacted collection failures and never treats a partial reply as replacement authority', () => {
    for (const [failure, remedy] of [
      [
        'Resource not accessible by integration (HTTP 403)',
        /403, request permission/
      ],
      ['Bad credentials (HTTP 401)', /401, authenticate/],
      [
        'You have exceeded a secondary rate limit. (HTTP 403)',
        /rate limited, wait/
      ],
      ['HTTP 429\\nX-RateLimit-Reset: 1893456000', /wait for reset 1893456000/],
      [
        'HTTP 403\\nX-RateLimit-Remaining: 0\\nX-RateLimit-Reset: 1893456001',
        /wait for reset 1893456001/
      ],
      ['Not Found (HTTP 404)', /404 absent or hidden/],
      ['Gone (HTTP 410)', /410 absent or hidden/],
      [
        'Get "https://example.org/org/unauthenticated": timeout',
        /unknown state, check network/
      ]
    ] as const) {
      const r = routeHint('hint-collect', {
        lookup: `printf 'PRIVATE %b\\n' '${failure}' >&2; exit 1`
      });
      assert.equal(r.status, 1);
      assert.match(r.diagnostic, remedy);
      assert.doesNotMatch(r.diagnostic + r.said, /PRIVATE|example\.org/);
      assert.doesNotMatch(r.calls, /issue comment/);
    }
    for (const lookup of [
      'exit 0',
      'echo null; exit 0',
      'echo PRIVATE; exit 0',
      "printf 'open\\nclosed\\n'; exit 0"
    ]) {
      const r = routeHint('hint-collect', { lookup });
      assert.equal(r.status, 1);
      assert.match(r.diagnostic, /unknown state/);
      assert.doesNotMatch(r.diagnostic + r.said, /PRIVATE/);
      assert.doesNotMatch(r.calls, /issue comment/);
    }
  });

  it('refuses redirected or incomplete collection identities on either read', () => {
    const link = 'https://github.com/o/r/issues/95';
    const issue = { number: 95, state: 'open', html_url: link, body: null };
    const url = 'https://github.com/o/r/pull/95';
    for (const change of [
      { number: 113, state: 'closed' },
      { html_url: 'https://github.com/other/r/issues/95' },
      { html_url: 'https://github.com/other/r/issues/95', state: 'closed' },
      { pull_request: {} },
      { pull_request: { html_url: url } },
      { html_url: url, pull_request: {} },
      { state: 'a pull request' },
      { number: null },
      { state: undefined }
    ]) {
      const r = routeHint('hint-collect', {
        collection: { ...issue, ...change }
      });
      assert.equal(r.status, 1, JSON.stringify(change));
      assert.doesNotMatch(r.calls, /issue comment/);
    }
    const misplaced = routeHint('hint-collect', {
      comments: [
        {
          ...comment(4, '2026-01-01T00:00:00Z', 'other'),
          html_url: link + '#issuecomment-99'
        }
      ]
    });
    assert.equal(misplaced.status, 1);
    assert.doesNotMatch(misplaced.calls, /issue comment/);
    const duplicate = routeHint('hint-collect', {
      lookup: `cat "$d/desc.json" "$d/desc.json";exit 0`
    });
    assert.equal(duplicate.status, 1);
    assert.doesNotMatch(duplicate.calls, /issue comment/);
  });

  it('a collection that is no issue number is none, whatever the forge would answer to it', () => {
    for (const written of [
      '#95',
      'GH-95',
      'o/r#95',
      'https://github.com/o/r/issues/95',
      'ENG-95',
      '95/comments',
      '95?state=open',
      ' 95',
      '95\n96',
      '9.5',
      '-95',
      '0',
      'null',
      ''
    ]) {
      const r = routeHint('hint-collect', {}, written);
      assert.equal(r.status, 3, JSON.stringify(written));
      assert.equal(r.calls, '');
    }
  });

  it('a second look that does not show the run’s own write still settles nothing', () => {
    const r = routeHint('hint-collect', {
      afterComments: [comment(500, '2026-12-04T00:00:00Z', entry(false))],
      commented: 999
    });
    assert.notEqual(r.status, 0);
  });
});

describe('a collection counts checkbox entries, not the texts that hold them', () => {
  it('an unchecked and a checked entry in one description are two entries, each with its state', () => {
    const r = routeHint('hint-collect', {
      description: `${entry(false)}\n${entry(true)}`
    });
    assert.equal(r.status, 0);
    assert.equal(
      r.said,
      'duplicate #95: description line 1 unchecked, description line 2 checked'
    );
  });

  it('two entries in one comment are two entries, told apart by line', () => {
    const r = routeHint('hint-collect', {
      comments: [
        comment(77, '2026-12-01T00:00:00Z', `${entry(false)}\n${entry(true)}`)
      ]
    });
    assert.equal(
      r.said,
      'duplicate #95: comment 77 line 1 unchecked, comment 77 line 2 checked'
    );
  });

  it('one ticked entry is linked with its state and gets no second one', () => {
    const r = routeHint('hint-collect', {
      description: entry(true)
    });
    assert.equal(r.status, 0);
    assert.equal(r.said, 'linked #95 checked');
  });
});

describe('read-only lifecycle mapping preview', () => {
  it('inherits the issue tracker with explicit work exceptions and separate Linear states', () => {
    const issue = {
      tracker: 'linear',
      linear: { workspace: 'space', team: 'ENG' }
    };
    const states = { accepted: 'Ready', done: 'Shipped' };
    const work = {
      linear: { statuses: ['Ready'], states },
      labels: { repo: 'repo: here', approved: false }
    };
    const read = (config: object) => {
      const result = workLoop(config, ['mappings', 'resolved']);
      assert.equal(result.status, 0, result.stderr);
      return JSON.parse(result.stdout);
    };
    assert.equal(read({ issue: { tracker: 'local' } }).labels.reviewing, false);
    const linear = read({ issue, work });
    assert.equal(linear.tracker, 'linear');
    assert.deepEqual(linear.linear, { ...issue.linear, ...work.linear });
    assert.equal(linear.labels.approved, false);
    assert.equal(linear.labels.repo, 'repo: here');
    assert.deepEqual(linear.priority, ['urgent', 'high', 'medium', 'low']);
    assert.equal(
      read({ issue, work: { tracker: 'github' } }).tracker,
      'github'
    );
    assert.equal(
      read({ issue: false, work: { tracker: 'local' } }).local.dir,
      '.agents/issues'
    );
  });
  const preview = join(IMPLEMENT, 'templates/lifecycle-preview.jq');
  const defaults = JSON.parse(workLoop({}, ['mappings']).stdout) as {
    states: Record<string, string>;
  };
  const labels = [
    ...Object.values(defaults.states),
    'needs triage',
    'ai: hold',
    'repo: here',
    'custom ready'
  ];
  function explainKeys(value: unknown, path: string[] = []): unknown[] {
    if (value && typeof value === 'object' && !Array.isArray(value))
      return Object.entries(value).flatMap(([key, child]) =>
        explainKeys(child, [...path, key])
      );
    return [{ path, layer: 'repo' }];
  }
  const input = <T>(config = {} as T, keys = explainKeys(config)) => ({
    config,
    explain: { keys, rules: 'canonical' }
  });
  const issue = (id: number, labels: string[], extra = {}) => ({
    id,
    labels,
    createdAt: '2026-12-01',
    prerequisitesLanded: true,
    ...extra
  });
  function compare(
    provider: string,
    issues: unknown[],
    current = input(),
    proposed = current,
    evidence: Record<string, unknown> = {}
  ) {
    const run = spawnSync('jq', ['-sc', '-f', preview], {
      input: JSON.stringify({
        provider,
        defaults,
        current,
        proposed,
        evidence: { complete: true, leases: [], labels, issues, ...evidence }
      }),
      encoding: 'utf8'
    });
    assert.ok(run.stdout, run.stderr);
    const result = JSON.parse(run.stdout);
    const rejected =
      result.newlyEligible.length > 0 ||
      result.current.diagnostics.length > 0 ||
      result.proposed.diagnostics.length > 0;
    assert.equal(run.status, rejected ? 1 : 0, run.stderr);
    return result;
  }

  it('preserves forge candidate order, excludes contradictions and compares matching by provider', () => {
    const issues = [
      issue(1, ['AI: APPROVED']),
      issue(2, ['ai: approved', 'urgent']),
      issue(3, ['ai: approved', 'needs triage']),
      issue(4, ['ai: approved', 'ai: hold']),
      issue(5, ['ai: changes requested'], { prerequisitesLanded: false }),
      issue(6, ['ai: accepted'])
    ];
    const github = compare('github', issues);
    assert.deepEqual(github.current.candidates, [2, 1]);
    assert.deepEqual(
      github.current.decisions.map((row: { decision: string }) => row.decision),
      ['eligible', 'eligible', 'withheld', 'held', 'deferred', 'ineligible']
    );
    assert.deepEqual(github.newlyEligible, []);
    assert.equal(github.writesChanged, false);
    assert.deepEqual(compare('gitlab', issues).current.candidates, [2, 4]);
  });

  it('compares proposed label changes with the provider’s own equality', () => {
    const previous = input({ work: { labels: { approved: 'AI: APPROVED' } } });
    const github = compare(
      'github',
      [issue(1, ['ai: approved'])],
      previous,
      input()
    );
    assert.deepEqual(github.proposed.diagnostics, []);
    assert.deepEqual(github.transitions, []);
    assert.deepEqual(github.current.candidates, [1]);
    assert.deepEqual(github.proposed.candidates, [1]);
    const gitlab = compare(
      'gitlab',
      [issue(1, ['AI: APPROVED'])],
      previous,
      input(),
      { labels: [...labels, 'AI: APPROVED'] }
    );
    assert.deepEqual(gitlab.transitions, [
      { id: 1, key: 'approved', from: 'AI: APPROVED', to: 'ai: approved' }
    ]);
  });

  it('preserves prefixed priorities without relabeling and breaks ties by age', () => {
    const rows = [
      'low',
      'priority: high',
      'high',
      'priority: urgent',
      'medium'
    ].map((priority, i) =>
      issue(i + 1, ['ai: approved', priority], { state: 'approved', priority })
    );
    const expected = [4, 2, 3, 5, 1];
    for (const provider of ['github', 'gitlab', 'local']) {
      const result = compare(provider, rows);
      assert.deepEqual(result.proposed.candidates, expected);
      assert.deepEqual(result.transitions, []);
    }
    const before = input({
      work: {
        priorityLabels: [
          'priority: urgent',
          'priority: high',
          'priority: medium',
          'priority: low'
        ]
      }
    });
    const names = before.config.work.priorityLabels;
    const migrated = compare(
      'github',
      rows.filter((row) => row.labels[1]?.startsWith('priority: ')),
      before,
      input(),
      { labels: [...labels, ...names] }
    );
    assert.equal(migrated.orderChanged, false);
    assert.deepEqual(migrated.transitions, []);
    const result = workLoop(
      {},
      ['partition'],
      JSON.stringify(rows.map((row) => ({ ...row, iid: row.id })))
    );
    assert.equal(result.status, 0, result.stderr);
    assert.deepEqual(
      JSON.parse(result.stdout).queue.map((row: { iid: number }) => row.iid),
      expected
    );
  });

  it('previews pinned legacy mappings and a private candidate with their own provenance', () => {
    const dir = mkdtempSync(join(tmpdir(), 'mapping-snapshots-'));
    const setup = join(ROOT, 'skills/meta/tituskirch-skills-setup');
    const read = (...args: string[]) =>
      spawnSync(
        'python3',
        ['-I', join(setup, 'templates/migrate.py'), ...args],
        {
          cwd: dir,
          env: { ...bare(dir), ...checkoutRuntime(setup) },
          encoding: 'utf8'
        }
      );
    try {
      initRepo(dir, 'dev');
      const ladder = [
        'priority: urgent',
        'priority: high',
        'priority: medium',
        'priority: low'
      ];
      configured(dir, {
        work: { priorityLabels: ladder, labels: { approved: 'custom ready' } },
        issue: { tracker: 'github' },
        language: 'de'
      });
      configured(dir, {}, false);
      const candidate = join(dir, 'private.yaml');
      writeFileSync(
        candidate,
        'issue:\n  tracker: github\nwork:\n  labels:\n    repo: false\n'
      );
      const old = read('--mapping-revision', 'HEAD');
      const next = read('--mapping-candidate', candidate);
      assert.equal(old.status, 0, old.stderr);
      assert.equal(next.status, 0, next.stderr);
      const before = JSON.parse(old.stdout);
      const after = JSON.parse(next.stdout);
      assert.match(before.explain.revision, /^[0-9a-f]{40,64}$/);
      assert.equal(before.config.language, undefined);
      assert.equal(after.config.work.labels.repo, false);
      const result = compare(
        'github',
        [
          issue(1, ['custom ready', 'high']),
          issue(2, ['custom ready', 'priority: low'])
        ],
        before,
        after,
        { labels: [...labels, ...ladder, 'high'] }
      );
      assert.deepEqual(result.current.diagnostics, []);
      assert.deepEqual(result.proposed.diagnostics, []);
      assert.equal(result.current.priority.source.layer, 'repo');
      assert.deepEqual(result.current.candidates, [2, 1]);
      assert.deepEqual(
        result.transitions.map((r: { id: number }) => r.id),
        [1, 2]
      );
      configured(dir, {
        issue: { tracker: 'github' },
        work: { priorityLabels: ladder }
      });
      const reread = read('--mapping-revision', 'HEAD');
      assert.equal(reread.status, 0, reread.stderr);
      const ranked = compare(
        'github',
        [
          issue(1, ['ai: approved', 'high']),
          issue(2, ['ai: approved', 'priority: low'])
        ],
        JSON.parse(reread.stdout),
        after,
        { labels: [...labels, ...ladder, 'high'] }
      );
      assert.deepEqual(ranked.current.candidates, [2, 1]);
      assert.deepEqual(ranked.proposed.candidates, [1, 2]);
      assert.equal(ranked.orderChanged, true);
      configured(dir, { issue: { tracker: 'github' } });
      const legacy = JSON.parse(read('--mapping-revision', 'HEAD').stdout);
      const current = JSON.parse(read('--mapping-read-back', 'HEAD').stdout);
      const rows = [
        issue(1, ['ai: approved']),
        issue(2, ['ai: approved', 'priority: urgent'])
      ];
      assert.equal(legacy.explain.rules, 'legacy');
      assert.equal(after.explain.rules, 'canonical');
      assert.equal(current.explain.rules, 'canonical');
      for (const proposed of [after, current]) {
        const compared = compare('github', rows, legacy, proposed);
        assert.deepEqual(compared.current.candidates, [1, 2]);
        assert.deepEqual(compared.proposed.candidates, [2, 1]);
        assert.equal(compared.orderChanged, true);
      }
      writeFileSync(candidate, 'work:\n  labels:\n    hold: false\n');
      const updated = read('--mapping-candidate', candidate);
      assert.equal(updated.status, 0, updated.stderr);
      assert.notEqual(
        JSON.parse(updated.stdout).explain.revision,
        after.explain.revision
      );
      assert.notEqual(read('--mapping-revision', 'bad-ref').status, 0);
      assert.notEqual(
        read('--mapping-candidate', join(dir, 'missing.json')).status,
        0
      );
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it('compares legacy local defaults, exact priorities and ladder suffixes', () => {
    const rows = [
      issue(1, [], { state: 'approved', priority: 'priority: urgent' }),
      issue(2, ['ai: hold'], { state: 'approved', priority: 'high' }),
      issue(3, ['needs triage'], { state: 'approved', priority: 'urgent' }),
      issue(4, [], { state: 'approved', priority: 'high' })
    ];
    const legacy = (config = {}) => {
      const current = input(config);
      return { ...current, explain: { ...current.explain, rules: 'legacy' } };
    };
    const plan = compare('local', rows, legacy(), input());
    assert.deepEqual(plan.current.candidates, [3, 2, 4, 1]);
    assert.deepEqual(plan.proposed.candidates, [1, 4]);
    assert.equal(plan.writesChanged, true);
    const old = legacy({
      work: { priorityLabels: ['rank: high', 'priority: urgent'] }
    });
    assert.deepEqual(
      compare('local', rows, old, input()).current.candidates,
      [2, 4, 1, 3]
    );
  });

  it('requires missing optional targets for live mapped markers before migration', () => {
    for (const key of ['hold', 'awaitingApproval', 'needsTriage'] as const) {
      const target = {
        hold: 'ai: hold',
        awaitingApproval: 'ai: awaiting approval',
        needsTriage: 'needs triage'
      }[key];
      const origin = input({ work: { labels: { [key]: 'do not start' } } });
      const rows = [issue(1, ['do not start'])];
      const catalog = [
        ...labels.filter((name) => name !== target),
        'do not start'
      ];
      for (const provider of key === 'hold'
        ? ['github']
        : ['github', 'gitlab']) {
        const run = (items: unknown[], names: string[]) =>
          compare(provider, items, origin, input(), { labels: names });
        const held = run(rows, catalog);
        assert.ok(
          held.proposed.diagnostics.includes(
            'missing migration target ' + key + ' on 1'
          )
        );
        assert.deepEqual(held.transitions, []);
        assert.deepEqual(held.proposed.plannedWrites, []);
        assert.deepEqual(run([], catalog).proposed.diagnostics, []);
        const complete = [...catalog, target];
        assert.deepEqual(run(rows, complete).transitions, [
          { id: 1, key, from: 'do not start', to: target }
        ]);
        const resumed = run([issue(1, [target])], complete);
        assert.deepEqual(resumed.proposed.diagnostics, []);
        assert.deepEqual(resumed.transitions, []);
      }
    }
  });

  it('holds cross-key label aliases before the first edit and on interrupted read-back', () => {
    const evidence = { labels: [...labels, 'parked'] };
    const configured = (hold: string, needsTriage: string) =>
      input({ work: { labels: { hold, needsTriage } } });
    for (const prior of [
      configured('parked', 'AI: HOLD'),
      configured('needs triage', 'ai: hold')
    ]) {
      for (const name of ['parked', 'ai: hold', 'needs triage']) {
        const result = compare(
          'github',
          [issue(2, [name])],
          prior,
          input(),
          evidence
        );
        assert.match(result.proposed.diagnostics.join(' '), /cross-key/);
        assert.deepEqual(result.transitions, []);
        assert.deepEqual(result.proposed.plannedWrites, []);
      }
    }
    const local = compare(
      'local',
      [issue(1, ['parked'], { state: 'approved' })],
      configured('parked', 'ai: hold'),
      input()
    );
    assert.match(local.proposed.diagnostics.join(' '), /cross-key/);
    const distinct = compare(
      'local',
      [issue(1, ['approved'], { state: 'approved' })],
      configured('approved', 'AI: HOLD'),
      input()
    );
    assert.deepEqual(distinct.proposed.diagnostics, []);
    assert.deepEqual(distinct.transitions, [
      { id: 1, key: 'hold', from: 'approved', to: 'ai: hold' }
    ]);
    const noWork = compare(
      'github',
      [issue(1, ['parked'])],
      configured('parked', 'needs triage'),
      input({ work: false }),
      evidence
    );
    assert.deepEqual(noWork.transitions, []);
  });

  it('reports the retirement of an explicitly enabled legacy local review lease', () => {
    const current = input({
      work: {
        labels: {
          reviewing: 'in review',
          refining: 'refining',
          awaitingApproval: 'waiting'
        }
      }
    });
    const result = compare(
      'local',
      [],
      { ...current, explain: { ...current.explain, rules: 'legacy' } },
      input()
    );
    assert.deepEqual(result.proposed.diagnostics, []);
    assert.equal(result.current.labels.reviewing.effective, 'reviewing');
    assert.equal(result.proposed.labels.reviewing.effective, null);
    assert.equal(result.writesChanged, true);
  });

  it('uses only local issue state to identify a lease during marker migration', () => {
    const previous = input({ work: { labels: { hold: 'ai: reviewing' } } });
    const preview = (state: string) =>
      compare(
        'local',
        [issue(1, ['ai: reviewing'], { state })],
        previous,
        input()
      );
    const held = preview('approved');
    assert.deepEqual(held.proposed.diagnostics, []);
    assert.deepEqual(held.transitions, [
      { id: 1, key: 'hold', from: 'ai: reviewing', to: 'ai: hold' }
    ]);
    assert.deepEqual(held.newlyEligible, [1]);
    for (const state of ['implementing', 'reviewing', 'refining']) {
      const leased = preview(state);
      assert.ok(leased.proposed.diagnostics.includes('lease on 1'));
      assert.deepEqual(leased.transitions, []);
    }
  });

  it('resumes a relabel from readback and stops on ambiguous or active leases', () => {
    const custom = input({ work: { labels: { approved: 'custom ready' } } });
    const old = issue(2, ['custom ready']);
    const migrated = issue(1, ['ai: approved']);
    const result = compare('github', [migrated, old], custom, input());
    assert.deepEqual(result.transitions, [
      { id: 2, key: 'approved', from: 'custom ready', to: 'ai: approved' }
    ]);
    assert.deepEqual(result.newlyEligible, [1]);
    assert.deepEqual(result.current.labels.approved.source, { layer: 'repo' });
    const reread = compare('github', [migrated], custom, input());
    assert.deepEqual(reread.transitions, []);
    assert.deepEqual(reread.newlyEligible, [1]);
    assert.deepEqual(reread.proposed.diagnostics, []);
    for (const evidence of [
      { leases: ['worker'] },
      { leases: null },
      { issues: [old, issue(3, ['ai: reviewing'])] },
      { issues: [issue(2, ['custom ready', 'ai: approved'])] },
      { labels: labels.filter((name) => name !== 'custom ready') },
      { labels: [...labels, 'CUSTOM READY'] }
    ]) {
      const bad = compare('github', [old], custom, input(), evidence);
      assert.deepEqual(bad.transitions, []);
      assert.ok(
        bad.current.diagnostics.length || bad.proposed.diagnostics.length
      );
      assert.deepEqual(bad.proposed.plannedWrites, []);
    }
    assert.match(
      compare('github', [], input(), custom).proposed.diagnostics.join(' '),
      /noncanonical/
    );
    const ignored = input({ work: { labels: { reviewing: false } } });
    const stillLeased = compare(
      'github',
      [issue(3, ['ai: reviewing'])],
      ignored
    );
    assert.deepEqual(stillLeased.proposed.diagnostics, ['lease on 3']);
    const off = input({ work: { labels: { approved: false } } });
    assert.deepEqual(
      compare('github', [issue(1, []), issue(2, ['ai: reviewing'])], off)
        .current.candidates,
      [1]
    );
  });

  it('uses the disabled-approval partition even for conflicting rework', () => {
    const config = { work: { labels: { approved: false } } };
    const rows = [
      issue(1, ['ai: changes requested', 'ai: accepted']),
      issue(2, []),
      issue(3, ['ai: changes requested', 'ai: reviewing']),
      issue(4, ['ai: changes requested', 'ai: refining']),
      issue(5, ['ai: changes requested', 'ai: awaiting approval']),
      issue(6, ['ai: changes requested', 'ai: awaiting review']),
      issue(7, ['ai: changes requested', 'ai: escalated']),
      issue(8, ['ai: changes requested'])
    ];
    const partition = workLoop(
      config,
      ['partition'],
      JSON.stringify(rows.map((row) => ({ ...row, iid: row.id })))
    );
    assert.equal(partition.status, 0, partition.stderr);
    const expected = JSON.parse(partition.stdout).queue.map(
      (row: { iid: number }) => row.iid
    );
    assert.deepEqual(expected, [2, 8]);
    for (const provider of ['gitlab', 'github']) {
      assert.deepEqual(
        compare(provider, rows, input(config)).current.candidates,
        expected
      );
    }
  });

  it('matches Unicode forge labels with the provider matcher', () => {
    const config = {
      work: { labels: { approved: 'équipe' }, priorityLabels: ['élevé'] }
    };
    const rows = [issue(1, ['Équipe']), issue(2, ['Équipe', 'Élevé'])];
    const evidence = { labels: [...labels, 'Équipe', 'Élevé'] };
    const expected = [2, 1];
    const mapping = input(config);
    assert.deepEqual(
      compare('github', rows, mapping, mapping, evidence).current.candidates,
      expected
    );
    assert.match(
      compare('gitlab', rows, mapping, mapping, evidence).current
        .diagnostics[0],
      /mapping approved/
    );
  });

  it('requires catalog evidence for observed optional and configured priority labels', () => {
    const missing = { labels: labels.filter((label) => label !== 'ai: hold') };
    const held = [issue(1, ['ai: approved', 'AI: HOLD'])];
    const config = input();
    const bad = compare('github', held, config, config, missing).current;
    assert.deepEqual(bad.candidates, []);
    assert.deepEqual(bad.plannedWrites, []);
    assert.match(bad.diagnostics.join(' '), /hold/);
    const ordinary = [issue(1, ['ai: approved'])];
    assert.deepEqual(
      compare('github', ordinary, config, config, missing).current.candidates,
      [1]
    );
    const priority = input({ work: { priorityLabels: ['expedite'] } });
    for (const provider of ['github', 'gitlab']) {
      const proposed = compare(provider, ordinary, config, priority).proposed;
      assert.match(proposed.diagnostics.join(' '), /priority/);
      assert.deepEqual(proposed.candidates, []);
      assert.deepEqual(proposed.plannedWrites, []);
    }
  });

  it('separates local lifecycle fields from markers sharing their names', () => {
    const config = { work: { labels: { hold: 'approved' } } };
    const rows = [
      issue(1, ['approved'], { state: 'approved' }),
      issue(2, [], { state: 'approved' })
    ];
    const result = compare('local', rows, input(config)).current;
    assert.deepEqual(result.diagnostics, []);
    assert.deepEqual(result.candidates, [2]);
    assert.equal(result.decisions[0].decision, 'held');
    const conflicting = input({
      work: { labels: { hold: 'pause', needsTriage: 'pause' } }
    });
    assert.match(
      compare('local', rows, conflicting).current.diagnostics.join(' '),
      /conflicting/
    );
  });

  it('plans the effective authority-stop label when escalation is disabled', () => {
    for (const blocked of [undefined, 'custom stopped', false]) {
      const config = {
        work: {
          labels: {
            escalated: false,
            ...(blocked !== undefined && { blocked })
          }
        }
      };
      const mapping = input(config);
      const result = compare('github', [], mapping, mapping, {
        labels: [...labels, 'custom stopped']
      });
      assert.equal(
        result.current.plannedWrites.find(
          (step: { key: string }) => step.key === 'escalated'
        ).lifecycle,
        blocked === false ? null : (blocked ?? 'ai: blocked')
      );
    }
  });

  it('keeps canonical local fields and rejects malformed issue evidence', () => {
    const configured = input({
      issue: { tracker: 'local' }
    });
    const issueRows = [
      issue(2, [], { state: 'approved', priority: 'high' }),
      issue(1, [], { state: 'approved' }),
      issue(3, ['ai: hold'], { state: 'approved', priority: 'urgent' }),
      issue(4, [], { state: null })
    ];
    const valid = compare('local', issueRows, configured);
    assert.deepEqual(valid.current.candidates, [2, 1]);
    assert.equal(valid.current.labels.approved.effective, 'approved');
    const bad = compare(
      'local',
      [...issueRows, issue(5, [], { state: 'bogus' })],
      configured
    );
    assert.deepEqual(bad.current.diagnostics, ['malformed issue evidence']);
    assert.deepEqual(bad.current.candidates, []);
    const hold = workLoop(
      configured.config,
      ['local-hold', '.', 'issue.md'],
      '',
      {},
      (dir) =>
        writeFileSync(
          join(dir, 'issue.md'),
          "---\nlabels: ['ai: hold', 'ai: hold']\n---\n"
        )
    );
    assert.equal(hold.status, 1);
    assert.match(hold.stderr, /unreadable opening labels/);
    assert.deepEqual(
      compare(
        'local',
        [issue(1, ['ai: hold', 'ai: hold'], { state: 'approved' })],
        configured
      ).current.diagnostics,
      ['malformed issue evidence']
    );
  });

  describe('Linear migration evidence', () => {
    const configured = input({
      work: {
        labels: { repo: 'repo: here' },
        linear: {
          workspace: 'workspace',
          team: 'ENG',
          statuses: ['Todo', 'Accepted'],
          states: { accepted: 'Accepted', done: 'Done' }
        }
      }
    });
    const rows = [
      issue(1, ['repo: here', 'ai: approved'], {
        id: 'ENG-1',
        status: 'Todo',
        priority: 2
      }),
      issue(2, ['repo: other', 'ai: approved'], {
        id: 'ENG-2',
        status: 'Todo',
        priority: 1
      }),
      issue(3, ['repo: here', 'ai: approved'], {
        id: 'ENG-3',
        status: 'Other',
        priority: 1
      })
    ];
    const scope = { workspace: ['workspace'], team: ['ENG'] };
    const catalog = { scope, states: ['Todo', 'Accepted', 'Done', 'Other'] };
    const linear = (change: object) =>
      input({
        work: {
          ...configured.config.work,
          linear: { ...configured.config.work.linear, ...change }
        }
      });

    it('keeps Linear relabeling within the verified repository and statuses', () => {
      const plan = (repo: string | false, custom: boolean) =>
        input({
          work: {
            ...configured.config.work,
            labels: { repo, ...(custom ? { approved: 'custom ready' } : {}) }
          }
        });
      const evidence = { ...catalog, labels: [...labels, 'repo: other'] };
      const items = rows.map((row) => ({
        ...row,
        labels: [row.labels[0], 'custom ready']
      }));
      const propose = (oldRepo: string | false, nextRepo: string | false) =>
        compare(
          'linear',
          items,
          plan(oldRepo, true),
          plan(nextRepo, false),
          evidence
        );
      const here = propose('repo: here', 'repo: here');
      assert.deepEqual(here.proposed.diagnostics, []);
      assert.deepEqual(here.transitions, [
        {
          id: 'ENG-1',
          key: 'approved',
          from: 'custom ready',
          to: 'ai: approved'
        }
      ]);
      assert.deepEqual(
        propose(false, false).transitions.map((row: { id: string }) => row.id),
        ['ENG-1', 'ENG-2']
      );
      for (const other of ['repo: other', false] as const) {
        const drift = propose('repo: here', other);
        assert.match(drift.proposed.diagnostics.join(' '), /repo/);
        assert.deepEqual(drift.transitions, []);
        assert.deepEqual(drift.proposed.plannedWrites, []);
      }
    });

    it('does not compare different Linear scopes against one team catalog', () => {
      for (const change of [{ team: 'OPS' }, { workspace: 'other' }]) {
        const result = compare('linear', rows, configured, linear(change), {
          ...catalog,
          scope: { workspace: ['workspace', 'other'], team: ['ENG', 'OPS'] }
        });
        assert.match(result.proposed.diagnostics.join(' '), /workspace|team/);
        assert.deepEqual(result.proposed.candidates, []);
        assert.deepEqual(result.proposed.plannedWrites, []);
      }
      const inherited = input({
        issue: { linear: { team: 'ENG' } },
        work: { labels: { repo: 'repo: here' }, linear: { statuses: ['Todo'] } }
      });
      const same = compare('linear', rows, inherited, configured, catalog);
      assert.deepEqual(same.current.candidates, ['ENG-1']);
      assert.deepEqual(same.proposed.candidates, ['ENG-1']);
    });

    it('requires only mapped startable and handback states in allowed statuses', () => {
      for (const key of ['ready', 'changesRequested', 'accepted']) {
        const result = compare(
          'linear',
          rows,
          configured,
          linear({ states: { [key]: 'Other' } }),
          catalog
        );
        assert.match(result.proposed.diagnostics.join(' '), /statuses/);
        assert.deepEqual(result.proposed.plannedWrites, []);
      }
      const working = linear({ states: { working: 'Other' } });
      assert.deepEqual(
        compare('linear', rows, working, working, catalog).current.candidates,
        ['ENG-1']
      );
    });

    it('prevents premature shipping at each mapped step before acceptance', () => {
      for (const key of [
        'working',
        'ready',
        'reviewRequested',
        'changesRequested',
        'needsHuman'
      ]) {
        const mapping = linear({
          states: { [key]: 'Done', done: 'Done' },
          statuses: ['Todo', 'Done']
        });
        const target = compare(
          'linear',
          rows,
          configured,
          mapping,
          catalog
        ).proposed;
        assert.match(target.diagnostics.join(' '), /shipped/, key);
        assert.deepEqual(target.candidates, []);
        assert.deepEqual(target.plannedWrites, []);
      }
    });

    it('binds workspace, team and repo and plans acceptance separately from shipping', () => {
      const result = compare('linear', rows, configured, configured, catalog);
      assert.deepEqual(result.current.candidates, ['ENG-1']);
      assert.deepEqual(
        result.current.plannedWrites.filter(
          (step: { workflow: string }) => step.workflow
        ),
        [{ key: 'accepted', lifecycle: 'ai: accepted', workflow: 'Accepted' }]
      );
      assert.equal(result.current.shipped.effective, 'Done');
      const other = compare('linear', rows, configured, configured, {
        ...catalog,
        scope: { workspace: ['other'], team: ['ENG'] }
      });
      assert.deepEqual(other.current.candidates, []);
      assert.deepEqual(other.current.plannedWrites, []);
    });

    for (const [name, mapping, evidence, diagnostic] of [
      [
        'rejects a scope label shared with approval',
        input({
          work: { ...configured.config.work, labels: { repo: 'ai: approved' } }
        }),
        catalog,
        /conflicting/
      ],
      [
        'rejects ambiguous teams',
        configured,
        { ...catalog, scope: { ...scope, team: ['ENG', 'ENG'] } },
        /team/
      ],
      [
        'rejects acceptance into the shipped workflow state',
        input({
          work: {
            ...configured.config.work,
            linear: {
              ...configured.config.work.linear,
              states: { accepted: 'Done', done: 'Done' }
            }
          }
        }),
        catalog,
        /accepted.*shipped/
      ],
      [
        'rejects an explicit missing shipping target',
        input({
          work: {
            ...configured.config.work,
            linear: {
              ...configured.config.work.linear,
              states: { done: 'Gone' }
            }
          }
        }),
        catalog,
        /mapping shipped/
      ]
    ] as const) {
      it(name, () => {
        const bad = compare('linear', rows, mapping, mapping, evidence);
        assert.match(bad.current.diagnostics.join(' '), diagnostic);
        assert.deepEqual(bad.current.candidates, []);
        assert.deepEqual(bad.current.plannedWrites, []);
      });
    }

    it('inherits the issue team and leaves an unmapped workflow alone', () => {
      const { workspace, team, statuses } = configured.config.work.linear;
      const inherited = input({
        issue: { linear: { workspace, team } },
        work: { labels: { repo: 'repo: here' }, linear: { statuses } }
      });
      const unmapped = compare(
        'linear',
        rows,
        inherited,
        inherited,
        catalog
      ).current;
      assert.deepEqual(unmapped.candidates, ['ENG-1']);
      assert.equal(unmapped.shipped.resolution, 'unmapped');
      assert.ok(
        unmapped.plannedWrites.every(
          (step: { workflow: string | null }) => step.workflow === null
        )
      );
    });

    it('uses the single workspace when issue settings are disabled', () => {
      const mapping = input({
        issue: false,
        work: {
          tracker: 'linear',
          labels: { repo: 'repo: here' },
          linear: { team: 'ENG', statuses: ['Todo'] }
        }
      });
      const { current } = compare('linear', rows, mapping, mapping, catalog);
      assert.deepEqual(current.diagnostics, []);
      assert.deepEqual(current.candidates, ['ENG-1']);
    });

    it('prefers the work team and workspace to conflicting issue defaults', () => {
      const mapping = input({
        ...configured.config,
        issue: { linear: { workspace: 'other', team: 'OPS' } }
      });
      const { current } = compare('linear', rows, mapping, mapping, catalog);
      assert.deepEqual(current.diagnostics, []);
      assert.deepEqual(current.candidates, ['ENG-1']);
    });
  });
});

describe('the implement loop selects what its labels say, in working order', () => {
  const row = (number: number, ...labels: string[]) => ({
    number,
    createdAt: `2026-11-${String(number).padStart(2, '0')}T00:00:00Z`,
    labels: labels.map((name) => ({ name }))
  });
  const numbers = (done: {
    status: number | null;
    stdout: string;
    stderr: string;
  }) => {
    assert.equal(done.status, 0, done.stderr);
    const out = JSON.parse(done.stdout) as Record<
      'withheld' | 'queue',
      { number?: number; iid?: number }[]
    > & { held?: { number?: number; iid?: number }[] };
    const of = (rows: { number?: number; iid?: number }[]) =>
      rows.map((r) => r.number ?? r.iid);
    const split = { withheld: of(out.withheld), queue: of(out.queue) };
    return out.held?.length ? { ...split, held: of(out.held) } : split;
  };
  const split = (labels: unknown, ...lists: unknown[]) =>
    workLoop(
      { work: { labels } },
      ['partition'],
      lists.map((list) => JSON.stringify(list)).join('\n')
    );

  it('GitHub: label objects, the contradictory rows withheld', () => {
    assert.deepEqual(
      numbers(
        split({}, [
          row(1, 'ai: approved', 'ai: awaiting approval'),
          row(2, 'ai: approved'),
          row(3, 'ai: changes requested', 'needs triage'),
          row(4, 'ai: approved', 'ai: refining')
        ])
      ),
      { withheld: [1, 3, 4], queue: [2] }
    );
  });

  it('GitLab: label strings, one list per input label and page, each issue once', () => {
    const mr = (iid: number, ...labels: string[]) => ({ iid, labels });
    assert.deepEqual(
      numbers(
        split(
          {},
          [
            mr(1, 'ai: approved', 'ai: awaiting approval'),
            mr(2, 'ai: approved')
          ],
          [
            mr(2, 'ai: approved', 'ai: changes requested'),
            mr(3, 'ai: changes requested')
          ]
        )
      ),
      { withheld: [1], queue: [2, 3] }
    );
  });

  it('the untriaged and refinement labels have defaults: unset, they withhold', () => {
    assert.deepEqual(
      numbers(
        split({}, [
          row(1, 'ai: approved', 'needs triage'),
          row(2, 'ai: changes requested', 'ai: refining'),
          row(3, 'ai: approved', 'ai: awaiting approval'),
          row(4, 'ai: approved')
        ])
      ),
      { withheld: [1, 2, 3], queue: [4] }
    );
  });

  it('priority first, then age, and an issue already worked or blocked is out', () => {
    assert.deepEqual(
      numbers(
        split({}, [
          row(1, 'ai: approved'),
          row(2, 'ai: approved', 'low'),
          row(5, 'ai: changes requested', 'high'),
          row(4, 'ai: approved', 'high'),
          row(6, 'ai: approved', 'urgent', 'ai: implementing'),
          row(7, 'ai: approved', 'urgent', 'ai: blocked')
        ])
      ),
      { withheld: [], queue: [4, 5, 2, 1] }
    );
  });

  it('a held issue is named apart and never queued, a contradiction withheld first', () => {
    const rows = [
      row(1, 'ai: approved', 'ai: hold'),
      row(2, 'ai: approved'),
      row(3, 'ai: changes requested', 'Parked'),
      row(4, 'ai: approved', 'needs triage', 'parked')
    ];
    assert.deepEqual(numbers(select({}, rows)), {
      withheld: [4],
      held: [1],
      queue: [2, 3]
    });
    assert.deepEqual(numbers(select({}, rows.slice(0, 2))), {
      withheld: [],
      held: [1],
      queue: [2]
    });
    assert.deepEqual(numbers(select({ hold: false }, rows.slice(0, 2))), {
      withheld: [],
      queue: [1, 2]
    });
  });

  it('a read that failed leaves the queue unread, never empty', () => {
    for (const input of ['', '{"message":"Bad Gateway"}', 'not json']) {
      const done = workLoop({}, ['partition'], input);
      assert.notEqual(done.status, 0, input);
      assert.equal(done.stdout, '');
    }
  });

  /** `select` against a forge that filters issue pages by label. */
  function select(
    labels: Record<string, string | boolean> & {
      approved?: string | false;
      changesRequested?: string | false;
    },
    rows: ReturnType<typeof row>[],
    names: string | null = 'ai: hold'
  ) {
    const ready = labels.approved ?? 'ai: approved';
    const changes = labels.changesRequested ?? 'ai: changes requested';
    const answers: [string, unknown[] | null][] = [
      names === null
        ? ['/labels?per_page=100', null]
        : catalog(...(names ? [names] : []))
    ];
    if (ready === false) {
      answers.push(['-F r=r -f query=', [githubIssuePage(rows)]]);
    } else {
      for (const label of [ready, changes]) {
        if (label === false) continue;
        const matching = rows.filter((issue) =>
          issue.labels.some(
            ({ name }) => name.toUpperCase() === label.toUpperCase()
          )
        );
        answers.push([`labels[]=${label}`, [githubIssuePage(matching)]]);
      }
    }
    return workLoop({ work: { labels } }, ['select'], '', forge('gh', answers));
  }

  it('an unset hold counts only where the catalog has it; one unread is a failed read', () => {
    const rows = [row(1, 'ai: approved', 'ai: hold'), row(2, 'ai: approved')];
    const missing = select({}, rows, '');
    assert.deepEqual(numbers(missing), { withheld: [], queue: [1, 2] });
    assert.match(missing.stderr, /no label "ai: hold".*work\.labels\.hold/);
    const unread = select({}, rows, null);
    assert.notEqual(unread.status, 0);
    assert.equal(unread.stdout, '');
  });

  it('GitLab implementation ignores both the default and a disabled hold', () => {
    const rows = [
      { iid: 1, labels: ['ai: approved', 'ai: hold'] },
      { iid: 2, labels: ['ai: approved', 'parked'] }
    ];
    for (const labels of [{}, { hold: false }]) {
      const done = split(labels, rows);
      assert.equal(done.status, 0, done.stderr);
      assert.deepEqual(JSON.parse(done.stdout), { withheld: [], queue: rows });
    }
  });

  it('either input label opens an issue, and one that is off leaves the other', () => {
    const rows = [
      row(1, 'ai: approved'),
      row(2, 'ai: changes requested'),
      row(3, 'ai: approved', 'ai: changes requested'),
      row(4, 'bug')
    ];
    const both = select({}, rows);
    assert.deepEqual(numbers(both), { withheld: [], queue: [1, 2, 3] });
    const one = select({ changesRequested: false }, rows);
    assert.deepEqual(numbers(one), { withheld: [], queue: [1, 3] });
  });

  it('with the approval gate off, what is in flight, in refinement, in review or with a human is excluded', () => {
    const labels = {
      approved: false as const
    };
    const rows = [
      row(1, 'bug'),
      row(2, 'ai: implementing'),
      row(3, 'ai: blocked'),
      row(4, 'ai: refining'),
      row(5, 'ai: awaiting approval'),
      row(6, 'needs triage'),
      row(7, 'ai: awaiting review'),
      row(8, 'ai: reviewing'),
      row(9, 'ai: escalated'),
      row(10, 'ai: accepted'),
      row(11, 'ai: changes requested')
    ];
    const open = select(labels, rows);
    const expected = { withheld: [6], queue: [1, 11] };
    assert.deepEqual(numbers(open), expected);
    assert.deepEqual(numbers(split(labels, rows)), expected);
    // A state that is switched off reserves nothing.
    assert.deepEqual(
      numbers(split({ ...labels, accepted: false }, [row(10, 'ai: accepted')])),
      { withheld: [], queue: [10] }
    );
  });

  it('with the gate on, the label that opens an issue decides alone', () => {
    const rows = [row(1, 'ai: approved', 'ai: escalated')];
    assert.deepEqual(numbers(split({}, rows)), {
      withheld: [],
      queue: [1]
    });
  });

  it('GitHub matches a label whatever its case, so a renamed one hides nothing and opens nothing', () => {
    const rows = [
      row(1, 'AI: APPROVED'),
      row(2, 'AI: CHANGES REQUESTED', 'Low'),
      row(3, 'AI: APPROVED', 'Needs Triage'),
      row(4, 'AI: APPROVED', 'AI: Implementing'),
      row(5, 'Prêt')
    ];
    assert.deepEqual(numbers(select({}, rows.slice(0, 4))), {
      withheld: [3],
      queue: [2, 1]
    });
    assert.deepEqual(numbers(select({}, rows.slice(4))), {
      withheld: [],
      queue: []
    });
  });

  it('both inputs off is a config problem, never an empty queue', () => {
    const none = select({ approved: false, changesRequested: false }, []);
    assert.equal(none.status, 3);
    assert.equal(none.stdout, '');
    assert.match(none.stderr, /config problem/);
  });

  it('a list that cannot be read is no selection', () => {
    const done = workLoop({}, ['select'], '', {
      gh: '#!/bin/sh\necho "HTTP 502" >&2\nexit 1\n'
    });
    assert.notEqual(done.status, 0);
    assert.equal(done.stdout, '');
  });
});

describe('GitHub queues look past parked issues', () => {
  const cases = [
    { args: ['select'], label: 'ai: approved', name: 'implement' },
    {
      args: ['select', 'review', 'github'],
      label: 'ai: awaiting review',
      name: 'review'
    }
  ];

  for (const { args, label, name } of cases) {
    it(`${name} reaches older work after 1,000 held issues and reports the held issues`, () => {
      const makeIssue = (number: number, ...names: string[]) => ({
        number,
        title: `Issue ${number}`,
        createdAt: new Date(Date.UTC(2026, 9, 1, 0, number)).toISOString(),
        labels: [label, ...names].map((name) => ({
          name,
          description: 'metadata'.repeat(50)
        }))
      });
      const parked = Array.from({ length: 1_000 }, (_, i) =>
        makeIssue(1_001 - i, 'ai: hold')
      );
      const issues = [...parked, makeIssue(1)];
      const pages = Array.from({ length: 11 }, (_, i) =>
        githubIssuePage(
          issues.slice(i * 100, (i + 1) * 100),
          i < 10 ? String(i) : null
        )
      );
      const done = workLoop(
        {},
        args,
        '',
        forge('gh', [
          catalog('ai: hold'),
          [`labels[]=${label}`, pages],
          ['labels[]=ai: changes requested', [githubIssuePage([])]]
        ])
      );
      assert.equal(done.status, 0, done.stderr);
      const { queue, held, truncated } = JSON.parse(done.stdout);
      assert.deepEqual(
        queue.map((issue: { number: number }) => issue.number),
        [1]
      );
      assert.equal(held.length, 1_000);
      assert.equal(truncated, false);
      assert.deepEqual(queue[0].labels, [{ name: label }]);
    });

    it(`${name} fails the read when a later page is unavailable`, () => {
      const first = githubIssuePage([{ labels: [{ name: label }] }], 'next');
      const partial = `printf '%s\\n' '${JSON.stringify(first)}'; echo 'HTTP 502' >&2; exit 1`;
      const done = workLoop(
        {},
        args,
        '',
        forge('gh', [catalog('ai: hold'), [`labels[]=${label}`, partial]])
      );
      assert.equal(done.status, 1);
      assert.equal(done.stdout, '');
      assert.match(done.stderr, /HTTP 502/);
      const stopped = workLoop(
        {},
        args,
        '',
        forge('gh', [catalog('ai: hold'), [`labels[]=${label}`, [first]]])
      );
      assert.equal(stopped.status, 1);
      assert.equal(stopped.stdout, '');
      assert.match(stopped.stderr, /truncated/);
    });
  }
});

describe('GitLab: the queue is read to the end before it is split', () => {
  const recipe = between(
    'skills/work/implement-issue/REFERENCE.md',
    'gitlab-queue'
  );

  /** Run the printed recipe in POSIX sh; `glab` serves 100 issues per full page. */
  function drained(labels: unknown, broken = '') {
    const dir = mkdtempSync(join(tmpdir(), 'gitlab-queue-'));
    try {
      initRepo(dir);
      configured(dir, { work: { labels } });
      mkdirSync(join(dir, 'bin'));
      const page = (from: number, count: number, label: string) =>
        JSON.stringify(
          Array.from({ length: count }, (_, i) => ({
            iid: from + i,
            labels: [label]
          }))
        );
      writeFileSync(join(dir, 'ready-1'), page(1, 100, 'ready'));
      writeFileSync(join(dir, 'ready-2'), page(101, 1, 'ready'));
      writeFileSync(join(dir, 'back-1'), page(201, 1, 'back'));
      writeFileSync(
        join(dir, 'bin/glab'),
        `#!/bin/sh
label= page=1
while [ $# -gt 0 ]; do
  case $1 in --label=*) label=\${1#*=} ;; --page) page=$2 ;; esac
  shift
done
echo "$label-$page" >>calls
[ "$label-$page" != '${broken}' ] || { echo 'HTTP 502' >&2; exit 1; }
cat "$label-$page"
`,
        { mode: 0o755 }
      );
      const done = spawnSync(
        'sh',
        ['-c', `skill='${IMPLEMENT}'\nset -- ready back\n${recipe}`],
        {
          cwd: dir,
          encoding: 'utf8',
          env: {
            ...bare(dir),
            ...checkoutRuntime(IMPLEMENT),
            PATH: `${join(dir, 'bin')}:${process.env.PATH}`
          }
        }
      );
      return {
        status: done.status,
        out: done.stdout,
        calls: readFileSync(join(dir, 'calls'), 'utf8').trim().split('\n')
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const labels = {};

  it('every page of every input label', () => {
    const { status, out, calls } = drained(labels);
    assert.equal(status, 0);
    assert.deepEqual(calls, ['ready-1', 'ready-2', 'back-1']);
    assert.equal(JSON.parse(out).queue.length, 102);
  });

  it('a page that fails after a good one leaves the queue unread, never partial', () => {
    for (const broken of ['ready-1', 'ready-2', 'back-1']) {
      const { status, out } = drained(labels, broken);
      assert.notEqual(status, 0, broken);
      assert.equal(out, '', broken);
    }
  });
});

describe('Linear: the queue is read once per input label', () => {
  it('approved and changes-requested alike', () => {
    const eligible = readFileSync(
      join(ROOT, 'skills/work/implement-issue/trackers/linear.md'),
      'utf8'
    )
      .split('\n')
      .find((line) => line.startsWith('- **Eligible**'));
    assert.match(
      eligible ?? '',
      /once per input label[^.]*`labels\.approved`, `labels\.changesRequested`/
    );
  });
});

describe('a printed helper command runs from the repository being worked on', () => {
  const skills = join(ROOT, 'skills');
  const CALL = /\bsh +["']?([^\s`"']*)templates\/([a-z-]+)\.sh/g;
  /** The other scripts need a boundary, a schedule or a migration: their own suites run them. */
  const RUN = ['resolve-config', 'work-loop', 'worklock'];
  /** What a run has set before it, beside `$skill`. */
  const VARS =
    "run=r1 worker=w1 text=brief base=dev remote=origin resolved='{}' kind=style lock=review maxWait=1 " +
    "address=t7 station=implement issue='github:o/r#7' ref=7 " +
    'worker_run=1700000000-1-abcd1234 boundary=complete event=none client=codex log=unrecorded.jsonl ' +
    'admission=\'{"cap":2,"now":0,"deadline":60,"reconciled":true,"scope":["7"],"candidates":[{"ref":"7"}],"attempts":[]}\' ' +
    'evidence=\'{"start":1,"end":2,"populationComplete":true,"issues":[],"events":[]}\'';
  const sha = '3f2a9c1e5b7d40a8c6e2f19b3d5a7c0e8f4b6d21';
  /** What a run puts into each blank; an optional argument stays out. */
  const blanks: Record<string, string> = {
    '<base>': 'dev',
    '<collection>': '95',
    '<file>': 'hint.txt',
    '<github|gitlab>': 'github',
    '<head sha>': sha,
    '<hint id>': 'docs/terse-errors',
    '<host/owner/repo>': 'github.com/o/r',
    '<iid>': '7',
    '<kind>': 'style',
    '<integration>': 'diagnosing-bugs',
    '<key>': 'diagnosingBugs',
    '<label key>': 'needsTriage',
    '<loop>': 'implement',
    '<n>': '7',
    '<name>': 'dev',
    '<path-safe ref>': '7',
    '<pr>': '96',
    '<pr.base>': 'dev',
    '<ref>': '7',
    '<reference>': '7',
    '<remote ref>': 'refs/heads/dev',
    '<run>': 'r1',
    '<sha>': sha,
    '<title>': 'Terse errors',
    '<tracker>': 'github',
    '<seconds>': '1'
  };

  /** A forge with nothing on it but what the commands themselves write. */
  const wrote = (what: string, rows: unknown[]) =>
    `if [ -e "$0.${what}" ]; then echo '${JSON.stringify(rows)}'; else echo '[]'; fi | page`;
  const empty: Record<string, string> = {
    ...forge('gh', [
      ['api --hostname github.com user', [{ id: 7, login: 'octo' }]],
      [
        'issue create',
        'touch "$0.issue"; echo https://github.com/o/r/issues/300'
      ],
      [
        'issue comment',
        'touch "$0.entry"; echo https://github.com/o/r/issues/95#issuecomment-999'
      ],
      ['issues?state=open', wrote('issue', [carrying(300)])],
      [
        'issues/95/comments',
        wrote('entry', [
          {
            id: 999,
            html_url: 'https://github.com/o/r/issues/95#issuecomment-999',
            created_at: '2026-01-01T00:00:00Z',
            body: '- [ ] `docs/terse-errors` — x'
          }
        ])
      ],
      [
        'issues/95',
        [
          {
            number: 95,
            html_url: 'https://github.com/o/r/issues/95',
            state: 'open',
            body: ''
          }
        ]
      ],
      [
        'repos/o/r/pulls/7',
        [
          {
            head: {
              ref: 'patch',
              repo: {
                id: 1,
                full_name: 'o/r',
                clone_url: 'https://github.com/o/r.git'
              }
            }
          }
        ]
      ],
      ['repos/o/r/git/ref/heads/patch', [{ object: { sha } }]],
      ['repo view', [{ defaultBranchRef: { name: 'dev' } }]],
      ['pr view', [{ state: 'OPEN', headRefOid: sha, isDraft: true }]],
      ['pr ready', ':'],
      ['hasIssuesEnabled', [githubIssuePage([])]],
      ['', [[]]]
    ]),
    ...forge('glab', [['', [[]]]]),
    hc: `#!/bin/sh
case "$*" in
  'wait --json --timeout 15 t7') echo '{"terminal":"t7","reason":"exit","ended":true,"turn":1,"exit_code":0}' ;;
  'read --json --lines 2000 t7') echo '{"complete":true,"text":""}' ;;
  *) exit 99 ;;
esac
`
  };

  /** Every fenced block and inline command of a skill that calls a script it ships. */
  const printed = (skill: string) =>
    readdirSync(join(skills, skill), { encoding: 'utf8', recursive: true })
      .filter((file) => file.endsWith('.md') && !file.startsWith('evals'))
      .flatMap((file) => {
        const text = readFileSync(join(skills, skill, file), 'utf8');
        const fence = /^ *```(?:sh|bash)\n([\s\S]*?)^ *```$/gm;
        return [
          ...[...text.matchAll(fence)].map((m) => m[1] ?? ''),
          ...[
            ...text
              .replace(/^ *```[\s\S]*?^ *```$/gm, '')
              .matchAll(/`([^`\n]+)`/g)
          ].map((m) => m[1] ?? '')
        ]
          .map((command) => ({
            file,
            command,
            calls: [...command.matchAll(CALL)]
          }))
          .filter(({ calls }) => calls.length > 0);
      });

  const printing = readdirSync(skills, { withFileTypes: true })
    .filter((category) => category.isDirectory())
    .flatMap(({ name }) =>
      readdirSync(join(skills, name), { withFileTypes: true })
        .filter((skill) => skill.isDirectory())
        .map((skill) => `${name}/${skill.name}`)
    )
    .filter((skill) => printed(skill).length > 0);

  it('every one names the directory of its skill, in every skill', () => {
    assert.ok(printing.includes('meta/tituskirch-skills-setup'));
    for (const skill of printing)
      for (const { file, command, calls } of printed(skill))
        for (const [call, path] of calls)
          assert.match(
            path ?? '',
            /^\$(?:skill|1)\/$/,
            `${skill}/${file}: ${call} in\n${command}`
          );
  });

  for (const skill of printing)
    it(`${skill}: every one, with only its blanks filled in`, () => {
      const dir = mkdtempSync(join(tmpdir(), 'consumer-'));
      try {
        const git = (...args: string[]) => spawnSync('git', args, { cwd: dir });
        initRepo(dir, 'dev');
        git('commit', '-q', '--allow-empty', '-m', 'init');
        mkdirSync(join(dir, 'bin'));
        for (const [tool, body] of Object.entries(empty))
          writeFileSync(join(dir, 'bin', tool), body, { mode: 0o755 });
        addForge(
          dir,
          join(dir, 'bin'),
          'github.com/o/r',
          'github',
          empty.gh ?? 'exit 1'
        );
        addForge(
          dir,
          join(dir, 'bin'),
          'gitlab.example.test/o/r',
          'gitlab',
          empty.glab ?? 'exit 1',
          false
        );
        writeFileSync(join(dir, 'bin/verify'), '#!/bin/sh\nexit 0\n', {
          mode: 0o755
        });
        writeFileSync(join(dir, 'hint.txt'), 'style · low — terse\n');
        // The scaffolding is no work a run left uncommitted.
        writeFileSync(join(dir, '.git/info/exclude'), 'bin/\nhint.txt\n');
        // A `local` store whose one issue a refinement pass has claimed.
        const issue = join(dir, '.agents/issues/0007-a.md');
        mkdirSync(dirname(issue), { recursive: true });
        for (const state of ['', "state: 'refining'\n"]) {
          writeFileSync(issue, `---\nnumber: 7\n${state}---\n\nA.\n`);
          git('add', '.agents');
          git('commit', '-q', '-m', 'chore: store');
        }
        git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
        const commands = printed(skill).filter(
          ({ command, calls }) =>
            // It pushes: supervise-repo's suite gives it the remote it needs.
            !command.includes('# upkeep-push:begin') &&
            // They ask the remote: the suites of pull-request, maintain-repo and resolve-config
            // give them one.
            !/^# (?:(?:pass-)?base|review-target):begin/m.test(command) &&
            // The shared bootstrap is exercised by shared-work-helpers.test.ts.
            !command.includes('TITUSKIRCH_RUNTIME_BINDINGS=') &&
            calls.every(([, , script]) => RUN.includes(script ?? ''))
        );
        assert.ok(commands.length > 0, 'no printed command found');
        for (const [index, { file, command }] of commands.entries()) {
          // Each starts from the claimed store, not from what the one before it wrote there.
          git('reset', '-q', '--hard', 'origin/dev');
          const target =
            file === 'trackers/gitlab.md'
              ? 'gitlab.example.test/o/r'
              : 'github.com/o/r';
          git('remote', 'set-url', 'origin', `https://${target}.git`);
          const filled = command
            .replace('/absolute/path/to/this/skill', '$skill')
            .replace(/ \[<[^\]]*\]/g, '')
            .replace(/<[a-z][^<>\n]*>/gi, (blank) => blanks[blank] ?? blank);
          const drain = filled.includes('worker-result --drain')
            ? `sh "$skill/templates/worklock.sh" acquire "$station" "$run" >/dev/null
trap 'sh "$skill/templates/worklock.sh" release "$station" "$run" >/dev/null' EXIT
`
            : '';
          const supervisor = filled.includes('# supervisor-lock:begin')
            ? `entry_mode=direct
trap 'sh "$skill/templates/worklock.sh" release supervisor "$supervisor" >/dev/null' EXIT
`
            : '';
          const triage = filled.includes('# triage admission')
            ? `task=t attempt=assessment item=$issue revision=$read drain=walk
sh "$skill/templates/work-loop.sh" task begin "$task" >/dev/null
`
            : '';
          const handoff = filled.includes('# review-handoff:begin')
            ? `task=t handoffTask=t implementationAdmission=i ref=7 taskActive=yes reviewInScope=yes
lifecycle=awaitingReview held=no head=$read_commit publishedHead=$read_commit verdictCoversHandoff=no
sh "$skill/templates/work-loop.sh" task begin "$task" >/dev/null
sh "$skill/templates/work-loop.sh" task drain "$task" implement impl '["local:0007-a"]' >/dev/null
sh "$skill/templates/work-loop.sh" task admit "$task" i implement "$issue" brief impl '[]' '{"workers":["w"],"reconciled":true,"deadline":4102444800}' >/dev/null
`
            : '';
          const script = join('.git', `printed-${index}.sh`);
          writeFileSync(
            join(dir, script),
            `skill="$1" ${VARS}
main="$2" f="$3" snapshot="$3" block=Decided runner="$4"
provider=github head_qualified=github.com/o/r endpoints=https://github.com/o/r.git
host=github.com repository=o/r qualified=github.com/o/r n=7 assessed_head=${sha}
read_commit=$(git rev-parse HEAD)
governing=$read_commit
read=$(git hash-object --no-filters "$snapshot")
issue=local:0007-a tracker=local fingerprint=$read append=hint.txt
after=$read
set -e -- ready\n${drain}${handoff}${triage}${supervisor}${filled}`,
            { flag: 'wx', mode: 0o600 }
          );
          const done = spawnSync(
            'sh',
            [
              '--',
              script,
              join(skills, skill),
              dir,
              issue,
              join(dir, 'bin/verify')
            ],
            {
              cwd: dir,
              input: '',
              encoding: 'utf8',
              env: {
                ...bare(dir),
                ...checkoutRuntime(join(skills, skill)),
                PATH: `${join(dir, 'bin')}:${process.env.PATH}`
              }
            }
          );
          const kept =
            filled.includes('worktree-remove ') &&
            done.status === 1 &&
            done.stdout.startsWith('kept ');
          // 12 is an answer: this run holds no such lock.
          assert.ok(
            done.status === 0 || done.status === 12 || kept,
            `${file}: ${command}\nexit ${done.status}: ${done.stderr}`
          );
        }
      } finally {
        rmSync(dir, { recursive: true, force: true });
      }
    });
});

describe('review-issue counts every entry into review', () => {
  const name = 'ai: awaiting review';
  const rounds = (
    tracker: 'github' | 'gitlab',
    awaitingReview: unknown,
    pages: unknown[] | null
  ) =>
    workLoop(
      { work: { labels: awaitingReview === false ? { awaitingReview } : {} } },
      ['rounds', tracker, '7'],
      '',
      tracker === 'github'
        ? forge('gh', [['issues/7/timeline --paginate', pages]])
        : forge('glab', [['issues/7/resource_label_events', pages]])
    );
  const counted = (done: ReturnType<typeof rounds>) => {
    assert.equal(done.status, 0, done.stderr);
    return done.stdout.trim();
  };

  it('GitHub: over every page, whatever the label’s case, and no other label', () => {
    const pages = [
      [
        labelled('1', 'runner', 'labeled', name.toUpperCase()),
        { event: 'commented' }
      ],
      [
        labelled('2', 'runner', 'unlabeled', name),
        labelled('3', 'runner', 'labeled', name),
        labelled('4', 'runner', 'labeled', `${name} again`)
      ]
    ];
    assert.equal(counted(rounds('github', name, pages)), '2');
    assert.equal(counted(rounds('github', name, [[]])), '0');
  });

  it('GitHub: a label is data, quotes and a literal \\E included', () => {
    for (const odd of ['say "go"', 'Docs\\Export', '.*'])
      assert.equal(
        counted(
          rounds('github', odd, [
            [
              labelled('1', 'r', 'labeled', odd),
              labelled('2', 'r', 'labeled', name)
            ]
          ])
        ),
        '1',
        odd
      );
  });

  it('GitLab: the label events that add it, its case as configured', () => {
    const event = (action: string, label: string) => ({
      action,
      label: { name: label }
    });
    const pages = [
      [event('add', name), event('remove', name)],
      [event('add', name), event('add', 'bug'), event('add', 'AI: X')]
    ];
    assert.equal(counted(rounds('gitlab', name, pages)), '2');
    assert.equal(
      counted(rounds('gitlab', name, [[event('add', name.toUpperCase())]])),
      '0'
    );
  });

  it('a history that cannot be read is no number, and a label that is off is exit 3', () => {
    for (const tracker of ['github', 'gitlab'] as const) {
      const blank = [[{ action: 'add', label: { name } }], ''];
      for (const pages of [
        null,
        [{ message: 'Not Found' }],
        [],
        // gh stops at a page it cannot parse, so only glab hands one on.
        ...(tracker === 'gitlab' ? [blank] : [])
      ]) {
        const done = rounds(tracker, name, pages);
        assert.notEqual(done.status, 0);
        assert.notEqual(done.status, 3);
        assert.equal(done.stdout, '');
      }
      const off = rounds(tracker, false, [[]]);
      assert.equal(off.status, 3);
      assert.equal(off.stdout, '');
    }
  });
});

const bwrap =
  spawnSync('bwrap', ['--unshare-all', '--ro-bind', '/', '/', 'true'], {
    stdio: 'ignore'
  }).status === 0 &&
  spawnSync('sh', ['-c', 'command -v prlimit timeout'], { stdio: 'ignore' })
    .status === 0;

describe('review-issue gates the head on the toolchain that head pins', () => {
  /** What the printed recipe hands the runner; `run` is the stand-in for verify-run.sh. */
  const gate = (
    install: string,
    verify: string,
    run = 'echo "$@"\n',
    options: string | undefined = '--expect node=v0.0.1',
    skill = 'work/review-issue'
  ) => {
    const text = readFileSync(
      join(ROOT, 'skills', skill, 'REFERENCE.md'),
      'utf8'
    );
    const recipe = (
      /```(?:ba)?sh\n(# \$(?:assessed_head is the full SHA|skill is this skill's directory; \$sha the record)[\s\S]*?)```/.exec(
        text
      )?.[1] ?? assert.fail('the gate recipe moved')
    ).replace("<install from the head's lockfile>", install);
    const dir = mkdtempSync(join(tmpdir(), 'review-gate-'));
    try {
      const git = (...args: string[]) =>
        spawnSync('git', args, { cwd: dir, encoding: 'utf8' }).stdout.trim();
      initRepo(dir, 'dev');
      git('commit', '-q', '--allow-empty', '-m', 'init');
      git('remote', 'add', 'origin', dir);
      mkdirSync(join(dir, 'templates'));
      writeFileSync(join(dir, 'templates/verify-run.sh'), run);
      const head = git('rev-parse', 'HEAD');
      git('update-ref', 'refs/remotes/origin/main', head);
      return spawnSync('sh', ['-c', recipe], {
        cwd: dir,
        encoding: 'utf8',
        env: {
          ...process.env,
          skill: dir,
          scratch: dir,
          assessed_head: head,
          remote: 'origin',
          sha: head,
          source_ref: 'refs/heads/dev',
          ...(options === 'unset' ? {} : { options }),
          refs: 'refs/remotes/origin/main',
          install,
          verify
        }
      });
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  };

  it('the runner is told that version, not the session’s', () => {
    const done = gate('i', 'v');
    assert.equal(done.status, 0, done.stderr);
    assert.match(
      done.stdout,
      / --expect node=v0\.0\.1 --ref refs\/remotes\/origin\/main --log .+\/gate\.log -- sh -c i \|\| exit; v$/m
    );
  });

  for (const skill of ['work/review-issue', 'repo/review-external-pr']) {
    const args = 'printf "[%s]" "$@"\n';
    it(`${skill}: the runner gets the tools and dependencies of this gate, and no others`, () => {
      const make = gate('i', 'v', args, '--expect make=GNU', skill);
      assert.equal(make.status, 0, make.stderr);
      assert.match(
        make.stdout,
        /^\[--commit\]\[[0-9a-f]+\]\[--expect\]\[make=GNU\]\[--ref\]\[refs\/remotes\/origin\/main\](?:\[--log\]\[[^\]]+\/gate\.log\])?\[--\]/
      );
      const store = gate(
        'i',
        'v',
        args,
        '--tool /opt/my node\n--expect node=v0.0.1\n--expect bun=1.3.2\n--input /store',
        skill
      );
      assert.ok(
        store.stdout.includes(
          '[--tool][/opt/my node][--expect][node=v0.0.1][--expect][bun=1.3.2][--input][/store][--ref]'
        ),
        store.stdout
      );
      const shell = gate('i', 'v', args, '', skill); // a gate of plain shell
      assert.match(shell.stdout, /^\[--commit\]\[[0-9a-f]+\]\[--ref\]/);
      const forgotten = gate('i', 'v', args, 'unset', skill);
      assert.notEqual(forgotten.status, 0);
      assert.equal(forgotten.stdout, '');
    });

    it(
      `${skill}: an installer the runner lacks is unavailable, not red`,
      { skip: !bwrap && 'bubblewrap cannot work here' },
      () => {
        const run = readFileSync(join(ROOT, 'scripts/verify-run.sh'), 'utf8');
        const none = 'no-such-installer';
        const done = gate(
          `${none} install`,
          'true',
          run,
          `--expect ${none}=1`,
          skill
        );
        assert.equal(done.status, 3, done.stderr);
        assert.match(done.stdout, /"verdict":"unavailable"/);
        assert.equal(gate('true', 'exit 7', run, '', skill).status, 1);
      }
    );
  }

  it('a repo with nothing to install runs its gate, and that decides', () => {
    const run = 'while [ "$1" != -- ]; do shift; done; shift; "$@"\n';
    const green = gate('', 'echo tested', run);
    assert.deepEqual([green.stdout, green.status], ['tested\n', 0]);
    assert.equal(gate('', 'exit 7', run).status, 7);
    assert.equal(gate('exit 5', 'echo tested', run).stdout, ''); // an install that fails
  });
});

for (const [what, args, path] of [
  ['notes', ['notes', '7'], 'issues/7/notes?per_page=100&page='],
  ['open issues', ['open-issues'], 'issues?state=opened&per_page=100&page=']
] as const)
  describe(`GitLab: the ${what} are read in full or not at all`, () => {
    const notes = (pages: unknown[] | null) =>
      workLoop({}, [...args], '', forge('glab', [[path, pages]]));

    it('every page, as one list', () => {
      const page = (from: number, count: number) =>
        Array.from({ length: count }, (_, i) => ({ id: from + i, body: 'b' }));
      const done = notes([page(1, 100), page(101, 1)]);
      assert.equal(done.status, 0, done.stderr);
      assert.equal(JSON.parse(done.stdout).at(-1).id, 101);
      assert.equal(notes([[]]).stdout, '[]\n');
    });

    it('a page that fails, comes back blank or is no list leaves none', () => {
      for (const pages of [null, [''], [[{ id: 1 }], ''], [[{ id: 1 }], {}]]) {
        const done = notes(pages);
        assert.equal(done.status, 1); // the read, not the 2 of a wrong call
        assert.ok(
          done.stderr.includes(`the ${what} could not be read to the last page`)
        );
        assert.equal(done.stdout, '');
      }
    });
  });

describe('a label the tracker may not have yet', () => {
  const DEFAULTS = {
    needsTriage: 'needs triage',
    refining: 'ai: refining',
    awaitingApproval: 'ai: awaiting approval',
    reviewing: 'ai: reviewing',
    hold: 'ai: hold'
  };
  const ask = (
    tracker: string,
    key: string,
    labels: Record<string, unknown>,
    tools: Record<string, string> = {}
  ) => workLoop({ work: { labels } }, ['label', tracker, key], '', tools);
  const named = (...names: string[]) => [names.map((name) => ({ name }))];
  const gh = (...names: string[]) =>
    forge('gh', [['/labels?per_page=100', named(...names)]]);

  for (const [key, label] of Object.entries(DEFAULTS)) {
    it(`${key}: unset, it is "${label}" where GitHub has that label`, () => {
      const done = ask('github', key, {}, gh('bug', label));
      assert.equal(done.status, 0, done.stderr);
      assert.equal(done.stdout, `${label}\n`);
      assert.equal(done.stderr, '');
    });

    it(`${key}: unset and missing on GitHub, it is off and named`, () => {
      const done = ask('github', key, {}, gh('bug'));
      assert.equal(done.status, 0, done.stderr);
      assert.equal(done.stdout, 'false\n');
      assert.ok(done.stderr.includes(`"${label}"`), done.stderr);
      assert.ok(done.stderr.includes(`work.labels.${key}`), done.stderr);
    });

    it(`${key}: false disables the mechanic without a lookup`, () => {
      const off = ask('github', key, { [key]: false });
      assert.equal(off.stdout, 'false\n');
      assert.equal(off.stderr, '');
    });
  }

  it('GitHub ignores the case of a label', () => {
    const done = ask('github', 'needsTriage', {}, gh('Needs Triage'));
    assert.equal(done.stdout, 'needs triage\n');
  });

  it('a list that cannot be read is an error, not a missing label', () => {
    const done = ask('github', 'refining', {}, { gh: 'exit 1' });
    assert.equal(done.status, 1);
    assert.equal(done.stdout, '');
    assert.match(done.stderr, /could not be read/);
  });

  it('local uses canonical names and GitLab has no hold', () => {
    for (const [key, name] of Object.entries(DEFAULTS)) {
      assert.equal(
        ask('local', key, {}).stdout.trim(),
        key === 'reviewing' ? 'false' : name
      );
      assert.equal(ask('local', key, { [key]: false }).stdout.trim(), 'false');
    }
    assert.equal(ask('gitlab', 'hold', {}).stdout.trim(), 'false');
  });

  it('an unknown tracker or key is a usage error', () => {
    assert.equal(ask('jira', 'refining', {}).status, 2);
    assert.equal(ask('github', 'approved', {}).status, 2);
  });
});

describe('the review loop selects what awaits review, in working order', () => {
  const labels = {};
  const row = (number: number, ...names: string[]) => ({
    number,
    createdAt: `2026-11-${String(number).padStart(2, '0')}T00:00:00Z`,
    labels: names.map((name) => ({ name }))
  });
  const select = (
    tracker: string,
    config: Record<string, unknown>,
    tools: Record<string, string>
  ) => workLoop({ work: config }, ['select', 'review', tracker], '', tools);

  it('GitHub: priority, then age; what is in flight, escalated or blocked is out', () => {
    const rows = [
      row(1, 'AI: Awaiting Review'),
      row(5, 'ai: awaiting review', 'PRIORITY: High'),
      row(4, 'ai: awaiting review', 'high'),
      row(6, 'ai: awaiting review', 'AI: Reviewing'),
      row(7, 'ai: awaiting review', 'ai: escalated'),
      row(8, 'ai: awaiting review', 'ai: blocked'),
      row(9, 'ai: awaiting review', 'needs triage')
    ];
    const asked = forge('gh', [
      catalog('ai: hold'),
      ['labels[]=ai: awaiting review', [githubIssuePage(rows)]]
    ]);
    const done = select('github', { labels }, asked);
    assert.equal(done.status, 0, done.stderr);
    const { truncated, queue } = JSON.parse(done.stdout);
    assert.equal(truncated, false);
    assert.deepEqual(
      queue.map((i: { number: number }) => i.number),
      [4, 5, 1, 9]
    );
  });

  it('a held issue is named apart, and nothing else is withheld', () => {
    const rows = [
      row(1, 'ai: awaiting review'),
      row(2, 'ai: awaiting review', 'AI: Hold'),
      row(3, 'ai: awaiting review', 'needs triage')
    ];
    const done = select(
      'github',
      { labels },
      forge('gh', [
        catalog('ai: hold'),
        ['labels[]=ai: awaiting review', [githubIssuePage(rows)]]
      ])
    );
    assert.equal(done.status, 0, done.stderr);
    const out = JSON.parse(done.stdout);
    const of = (list: { number: number }[]) => list.map((i) => i.number);
    assert.deepEqual([of(out.held), of(out.queue)], [[2], [1, 3]]);
    assert.equal(out.withheld, undefined);
    const off = select(
      'github',
      { labels: { ...labels, hold: false } },
      forge('gh', [['labels[]=ai: awaiting review', [githubIssuePage(rows)]]])
    );
    assert.deepEqual(of(JSON.parse(off.stdout).queue), [1, 2, 3]);
  });

  it('GitHub: an unset hold uses the catalog and a failed lookup stops selection', () => {
    const rows = [
      row(1, 'ai: awaiting review', 'ai: hold'),
      row(2, 'ai: awaiting review')
    ];
    const run = (answer: unknown[] | null) =>
      select(
        'github',
        { labels },
        forge('gh', [
          ['/labels?per_page=100', answer],
          ['labels[]=ai: awaiting review', [githubIssuePage(rows)]]
        ])
      );
    const missing = run([[{ name: 'bug' }]]);
    assert.equal(missing.status, 0, missing.stderr);
    assert.deepEqual(JSON.parse(missing.stdout), {
      truncated: false,
      held: [],
      queue: rows
    });
    assert.match(missing.stderr, /work\.labels\.hold/);
    const down = run(null);
    assert.notEqual(down.status, 0);
    assert.equal(down.stdout, '');
  });

  it('GitLab review ignores both the default and a disabled hold', () => {
    const rows = [
      { iid: 1, labels: ['ai: awaiting review', 'ai: hold'] },
      { iid: 2, labels: ['ai: awaiting review', 'parked'] }
    ];
    for (const configured of [labels, { ...labels, hold: false }]) {
      const done = select(
        'gitlab',
        { labels: configured },
        forge('glab', [['list', [rows]]])
      );
      assert.equal(done.status, 0, done.stderr);
      assert.deepEqual(JSON.parse(done.stdout), {
        truncated: false,
        queue: rows
      });
    }
  });

  it('GitHub: every label it excludes has a default', () => {
    const done = select(
      'github',
      {},
      forge('gh', [
        catalog('ai: hold'),
        [
          'labels[]=ai: awaiting review',
          [
            githubIssuePage([
              row(1, 'ai: reviewing'),
              row(2, 'ai: escalated'),
              row(3, 'ai: blocked'),
              row(4)
            ])
          ]
        ]
      ])
    );
    assert.equal(done.status, 0, done.stderr);
    assert.deepEqual(
      JSON.parse(done.stdout).queue.map((i: { number: number }) => i.number),
      [4]
    );
  });

  it('GitLab: every page, and one that fails leaves the queue unread', () => {
    const page = (from: number, count: number) =>
      Array.from({ length: count }, (_, i) => ({
        iid: from + i,
        labels: ['ai: awaiting review']
      }));
    const glab = (second: unknown[] | null) =>
      forge('glab', [
        [
          '--label=ai: awaiting review --per-page 100 --page 1 ',
          [page(1, 100)]
        ],
        ['--label=ai: awaiting review --per-page 100 --page 2 ', second]
      ]);
    const done = select('gitlab', { labels }, glab([page(101, 1)]));
    assert.equal(done.status, 0, done.stderr);
    assert.equal(JSON.parse(done.stdout).queue.length, 101);
    for (const second of [null, ['']]) {
      const broken = select('gitlab', { labels }, glab(second));
      assert.notEqual(broken.status, 0);
      assert.equal(broken.stdout, '');
    }
  });

  it('a label that is off never becomes an unfiltered query, and a failed read no empty queue', () => {
    for (const [tracker, tool] of [
      ['github', 'gh'],
      ['gitlab', 'glab']
    ] as const) {
      const off = select(
        tracker,
        { labels: { awaitingReview: false } },
        forge(tool, [['list', [[row(1)]]]])
      );
      assert.equal(off.status, 3);
      assert.equal(off.stdout, '');
      const down = select(
        tracker,
        { labels: { hold: false } },
        forge(tool, [['list', null]])
      );
      assert.notEqual(down.status, 0);
      assert.equal(down.stdout, '');
    }
  });
});

describe('review-issue sizes the gate by the paths a pull request changes', () => {
  const prose = { name: 'prose', paths: ['docs/**/*.md'], verify: 'check' };
  const skills = {
    name: 'skills',
    paths: ['skills/**', 'docs/**', 'x y/*.md'],
    verify: 'check && sync'
  };
  /** The tier chosen for a branch that makes `change` on top of main, '' for the full gate. */
  function tier(
    change: (dir: string, git: (...args: string[]) => string) => void,
    config: unknown = { verifyTiers: [prose, skills] },
    from = '.',
    ci = false,
    committed = config
  ): string {
    const dir = mkdtempSync(join(tmpdir(), 'tier-'));
    const git = (...args: string[]) =>
      spawnSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
        { cwd: dir, encoding: 'utf8' }
      ).stdout.trim();
    try {
      git('init', '-q', '-b', 'main');
      for (const path of ['docs/a', 'skills', 'src', 'x y'])
        mkdirSync(join(dir, path), { recursive: true });
      for (const file of ['docs/a/b.md', 'skills/s.md', 'src/a.ts', 'x y/z.md'])
        writeFileSync(join(dir, file), 'one\n');
      if (ci) {
        configured(dir, committed, false);
        mkdirSync(join(dir, '.github/workflows'), { recursive: true });
        writeFileSync(
          join(dir, '.github/workflows/verify.yml'),
          'name: Verify\n'
        );
      }
      git('add', '-A');
      git('commit', '-qm', 'init');
      const base = git('rev-parse', 'HEAD');
      git('switch', '-qc', 'topic');
      change(dir, git);
      git('add', '-A');
      git('commit', '-qm', 'change');
      const head = git('rev-parse', 'HEAD');
      git('switch', '-q', 'main');
      configured(dir, config);
      const done = spawnSync(
        'sh',
        [join(ROOT, WORK_LOOP), 'tier', base, head, ...(ci ? ['--ci'] : [])],
        { cwd: join(dir, from), encoding: 'utf8', env: bare(dir) }
      );
      assert.equal(done.status, 0, done.stderr);
      return done.stdout && JSON.parse(done.stdout).name;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
  const touch =
    (...files: string[]) =>
    (dir: string) => {
      for (const file of files) writeFileSync(join(dir, file), 'two\n');
    };

  it('the first tier that covers every changed path', () => {
    assert.equal(tier(touch('docs/a/b.md')), 'prose');
    assert.equal(tier(touch('docs/a/b.md', 'skills/s.md')), 'skills');
    assert.equal(tier(touch('x y/z.md')), 'skills');
    assert.equal(tier(touch('docs/a/b.md'), undefined, 'src'), 'prose');
  });

  it('CI substitution sizes only against committed policy and unchanged workflow definitions', () => {
    const config = {
      verify: 'check all',
      verifyTiers: [prose, { ...skills, paths: ['**'] }],
      verifyCi: { workflow: 'verify.yml', jobs: ['Verify'] }
    };
    assert.equal(tier(touch('docs/a/b.md'), config, '.', true), 'prose');
    assert.equal(tier(touch('docs/a/b.md'), config, '.', true, {}), '');
    assert.equal(
      tier(touch('docs/a/b.md'), { ...config, verifyCi: false }, '.', true),
      ''
    );
    assert.equal(
      tier(touch('.github/workflows/verify.yml'), config, '.', true),
      ''
    );
  });

  it('one path no tier covers is the full gate, both sides of a rename and a deletion included', () => {
    assert.equal(tier(touch('docs/a/b.md', 'src/a.ts')), '');
    assert.equal(
      tier((_, git) => git('mv', 'src/a.ts', 'docs/a/c.md')),
      ''
    );
    assert.equal(
      tier((_, git) => git('rm', '-q', 'src/a.ts')),
      ''
    );
  });

  it('a change to the config file, no tiers, an empty diff or a shared branch is the full gate', () => {
    const all = { ...prose, paths: ['**'] };
    for (const ext of ['json', 'yaml', 'yml']) {
      assert.equal(
        tier(touch('docs/a/b.md', `.tituskirch-skills.${ext}`), {
          verifyTiers: [all]
        }),
        ''
      );
    }
    assert.equal(tier(touch('docs/a/b.md'), {}), '');
    assert.equal(tier(touch('docs/a/b.md'), { verifyTiers: null }), '');
    assert.equal(
      tier(() => {}),
      ''
    );
    assert.equal(
      tier(touch('docs/a/b.md'), {
        verifyTiers: [all],
        work: { branch: 'branch:dev' }
      }),
      ''
    );
    assert.equal(
      tier(touch('docs/a/b.md'), {
        verifyTiers: [all],
        work: { branch: 'worktree' }
      }),
      'prose'
    );
  });
});

describe('CI substitution proves the full suite on a bound request', () => {
  const repo = 'acme/slugger';
  const workflow = 'verify.yml';
  const jobs = ['Verify (Linux)', 'Verify (Windows)'];
  const pr = 95;

  function proof(
    alter: (data: {
      request: Record<string, unknown>;
      run: Record<string, unknown>;
      otherRuns: Record<string, unknown>[];
      jobRows: Record<string, unknown>[];
      firstJob: Record<string, unknown>;
    }) => void = () => {},
    compare?: 'ci' | 'local'
  ) {
    const dir = mkdtempSync(join(tmpdir(), 'ci-proof-'));
    const git = (...args: string[]) => {
      const done = spawnSync(
        'git',
        ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...args],
        { cwd: dir, encoding: 'utf8' }
      );
      assert.equal(done.status, 0, done.stderr);
      return done.stdout.trim();
    };
    try {
      const approvedAt = performance.now();
      const names = compare ? [jobs[0]] : jobs;
      const full = './bin/check all';
      const ciStep = `test "$(git rev-parse HEAD)" = "$EXPECTED_HEAD" && ${full}`;
      git('init', '-q', '-b', 'main');
      mkdirSync(join(dir, 'bin'));
      writeFileSync(
        join(dir, 'bin/check'),
        '#!/bin/sh\nset -e\ntest -f a.md\ncase $1 in all) git diff --check HEAD^ HEAD; echo full ;; prose) echo tier ;; *) exit 2 ;; esac\n',
        { mode: 0o755 }
      );
      configured(dir, {
        verify: full,
        verifyTiers: [
          { name: 'prose', paths: ['*.md'], verify: './bin/check prose' }
        ],
        verifyCi: compare === 'local' ? false : { workflow, jobs: names }
      });
      mkdirSync(join(dir, '.github/workflows'), { recursive: true });
      writeFileSync(
        join(dir, '.github/workflows', workflow),
        `name: Verify
on:
  pull_request:
    branches: [main]
    types: [opened, synchronize, reopened, ready_for_review]
jobs:
${names
  .map(
    (name, i) => `  verify-${i}:
    name: ${name}
    runs-on: ubuntu-latest
    if: \${{ !github.event.pull_request.draft }}
    steps:
      - uses: actions/checkout@v4
        with:
          ref: \${{ github.event.pull_request.head.sha }}
          fetch-depth: 2
      - name: Verify exact head
        env:
          EXPECTED_HEAD: \${{ github.event.pull_request.head.sha }}
        run: |
          ${ciStep}
`
  )
  .join('')}`
      );
      git('add', '-A');
      git('commit', '-qm', 'init');
      const base = git('rev-parse', 'HEAD');
      git('update-ref', 'refs/remotes/origin/main', base);
      git('switch', '-qc', 'ai/42-prose');
      writeFileSync(join(dir, 'a.md'), 'new\n');
      git('add', '-A');
      git('commit', '-qm', 'change');
      const head = git('rev-parse', 'HEAD');
      const actual: string[] = [];
      const env = {
        ...bare(dir),
        PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
        EXPECTED_HEAD: head
      };
      const runCheck = (station: string, command: string) => {
        const check = spawnSync('sh', ['-c', command], {
          cwd: dir,
          encoding: 'utf8',
          env
        });
        assert.equal(check.status, 0, check.stderr);
        actual.push(`${station}-${check.stdout.trim()}`);
      };
      const loop = (...args: string[]) => {
        const done = spawnSync('sh', [join(ROOT, WORK_LOOP), ...args], {
          cwd: dir,
          encoding: 'utf8',
          env
        });
        assert.equal(done.status, 0, done.stderr);
        return done.stdout.trim();
      };
      const substitute = compare ? loop('tier', 'main', head, '--ci') : '';
      if (substitute) {
        const { verify } = JSON.parse(substitute);
        runCheck('implement', verify);
        runCheck('review', verify);
      } else if (compare) {
        runCheck('implement', full);
        runCheck('review', JSON.parse(loop('tier', 'main', head)).verify);
        runCheck('review', full);
      }
      const repository = { id: 33, full_name: repo };
      const context = {
        number: pr,
        head: { sha: head, ref: 'ai/42-prose', repo: repository },
        base: { sha: base, ref: 'main', repo: repository }
      };
      const request = { ...context, state: 'open', draft: false };
      const run = {
        id: 87,
        run_number: 19,
        run_attempt: 2,
        path: `.github/workflows/${workflow}`,
        event: 'pull_request',
        status: 'completed',
        conclusion: 'success',
        created_at: '2026-12-20T01:00:02Z',
        head_sha: head,
        head_branch: context.head.ref,
        head_repository: repository,
        repository,
        pull_requests: [context]
      };
      const jobRows = names.map((name, i) => ({
        name,
        id: 100 + i,
        run_id: 87,
        head_sha: head,
        status: 'completed',
        conclusion: 'success',
        steps: [
          {
            name: 'Verify exact head',
            status: 'completed',
            conclusion: 'success'
          }
        ]
      }));
      const otherRuns: Record<string, unknown>[] = [];
      const [firstJob] = jobRows;
      assert.ok(firstJob);
      alter({ request, run, jobRows, otherRuns, firstJob });
      const workflowRuns = [run, ...otherRuns];
      const jobPages = jobRows.map((job) => ({
        total_count: jobRows.length,
        jobs: [job]
      }));
      const gh = forge('gh', [
        [`/pulls/${pr}`, [request]],
        [
          `/workflows/${workflow}/runs`,
          [[{ total_count: workflowRuns.length, workflow_runs: workflowRuns }]]
        ],
        ['/runs/87/attempts/2/jobs', [jobPages]],
        ['/runs/87', [run]],
        ['/runs/88', otherRuns]
      ]).gh;
      assert.ok(gh);
      const checks = names.map((name) => ({
        name,
        workflow: 'Verify',
        event: 'pull_request',
        bucket: 'pass',
        link: `https://github.com/${repo}/actions/runs/87`,
        startedAt: run.created_at
      }));
      const github = gh.replace(
        '#!/bin/bash\n',
        `#!/bin/bash
cd "${dir}" || exit 1
case "$1/$2" in
  pr/view)
    case "$*" in
      *state,headRefOid*) echo "OPEN ${head}" ;;
      *headRefOid*) echo "${head}" ;;
      *isDraft*) if [ -f bin/ready ]; then echo false; else echo true; fi ;;
    esac
    exit ;;
  pr/ready) touch bin/ready; exit ;;
  pr/checks)
    if [ -f bin/ci-complete ]; then
      cat bin/checks.json
    else
      echo '[]'
    fi
    exit ;;
  api/*/timeline) test ! -f bin/ready || echo '2026-12-20T01:00:01Z'; exit 0 ;;
  api/*/commits/*) echo '2026-12-20T01:00:00Z'; exit ;;
esac
`
      );
      addForge(dir, join(dir, 'bin'), `github.com/${repo}`, 'github', github);
      writeFileSync(join(dir, 'bin/checks.json'), JSON.stringify(checks));
      const target = [String(pr), `github.com/${repo}`];
      if (compare) assert.equal(loop('ready', ...target, head), 'ready');
      const ciStarted = performance.now();
      if (compare) {
        assert.equal(JSON.parse(loop('ci', ...target, 'Verify')).ci, 'missing');
        runCheck('ci', ciStep);
        writeFileSync(join(dir, 'bin/ci-complete'), '');
        const ordinary = JSON.parse(loop('ci', ...target, 'Verify'));
        assert.equal(ordinary.ci, 'green');
        assert.equal(ordinary.head, head);
      }
      const result =
        compare === 'local'
          ? null
          : JSON.parse(loop('ci-proof', ...target, 'main', head));
      const acceptedAt = performance.now();
      return {
        result,
        head,
        actual,
        elapsed: acceptedAt - approvedAt,
        ciWait: acceptedAt - ciStarted
      };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('counts executable verification across both loops with and without CI substitution', () => {
    const ci = proof(undefined, 'ci');
    const local = proof(undefined, 'local');
    assert.equal(ci.result.ci, 'green');
    assert.deepEqual(ci.actual, ['implement-tier', 'review-tier', 'ci-full']);
    assert.deepEqual(local.actual, [
      'implement-full',
      'review-tier',
      'review-full',
      'ci-full'
    ]);
    assert.ok(ci.elapsed >= ci.ciWait && ci.ciWait > 0);
    assert.ok(local.elapsed >= local.ciWait && local.ciWait > 0);
    process.stderr.write(
      `verification fixture: approval to acceptance CI ${Math.round(ci.elapsed)} ms (CI wait ${Math.round(ci.ciWait)} ms), local ${Math.round(local.elapsed)} ms (CI wait ${Math.round(local.ciWait)} ms)\n`
    );
  });

  it('records the workflow, current attempt and independently proved head', () => {
    const { result, head } = proof();
    assert.deepEqual(result, {
      ci: 'green',
      head,
      run: 87,
      attempt: 2,
      workflow,
      url: `https://github.com/${repo}/actions/runs/87/attempts/2`,
      jobs
    });
  });

  it('uses the newest applicable run over a previous green attempt', () => {
    const { result } = proof(({ run, otherRuns }) => {
      otherRuns.push({ ...run, id: 88, run_number: 20, status: 'queued' });
    });
    assert.equal(result.ci, 'pending');
  });

  it('returns a failed job for attribution on the bound head', () => {
    const { result, head } = proof(({ run, firstJob }) => {
      run.conclusion = 'failure';
      firstJob.conclusion = 'failure';
    });
    assert.deepEqual(result, {
      ci: 'red',
      head,
      failures: [
        {
          workflow,
          name: jobs[0],
          link: `https://github.com/${repo}/actions/runs/87/job/100`
        }
      ]
    });
  });

  it('rejects runs for another context and green runs without successful exact-head jobs', () => {
    for (const [result, alter] of [
      [
        'missing',
        ({ run }) => {
          run.event = 'push';
        }
      ],
      [
        'missing',
        ({ run }) => {
          run.head_sha = '0'.repeat(40);
        }
      ],
      [
        'missing',
        ({ run }) => {
          run.pull_requests = [{ number: pr + 1 }];
        }
      ],
      [
        'pending',
        ({ run }) => {
          run.conclusion = 'cancelled';
        }
      ],
      [
        'invalid',
        ({ jobRows }) => {
          jobRows.pop();
        }
      ],
      [
        'invalid',
        ({ firstJob }) => {
          firstJob.conclusion = 'skipped';
        }
      ],
      [
        'invalid',
        ({ firstJob }) => {
          firstJob.head_sha = '0'.repeat(40);
        }
      ],
      [
        'invalid',
        ({ firstJob }) => {
          firstJob.run_attempt = 1;
        }
      ],
      [
        'invalid',
        ({ firstJob }) => {
          firstJob.steps = [];
        }
      ],
      [
        'moved',
        ({ request }) => {
          request.head = { ...(request.head as object), sha: '0'.repeat(40) };
        }
      ]
    ] satisfies [string, NonNullable<Parameters<typeof proof>[0]>][]) {
      assert.equal(proof(alter).result.ci, result);
    }
  });
});

describe('feedback goes where work.feedback says, else where the branch mode has a thread', () => {
  const cases: [string, unknown, string][] = [
    ['no config', undefined, 'pr'],
    ['no branch', { work: {} }, 'pr'],
    ['worktree', { work: { branch: 'worktree' } }, 'pr'],
    ['a shared branch', { work: { branch: 'branch:dev' } }, 'issue'],
    [
      'set against the mode',
      { work: { branch: 'branch:dev', feedback: 'pr' } },
      'pr'
    ],
    [
      'set to issue under worktree',
      { work: { branch: 'worktree', feedback: 'issue' } },
      'issue'
    ]
  ];
  for (const [name, config, to] of cases)
    it(`${name}: ${to}`, () => {
      const done = workLoop(config, ['feedback']);
      assert.equal(done.status, 0, done.stderr);
      assert.equal(done.stdout.trim(), to);
    });

  it('a config it cannot read is a failed read, never a default', () => {
    const done = workLoop('{not json', ['feedback']);
    assert.notEqual(done.status, 0);
    assert.equal(done.stdout, '');
  });
});

describe('the approved command asks for the label the issue was opened with', () => {
  /** A forge whose label history is `events` and whose body nobody edited. */
  const forge = (events: unknown[]) => ({
    gh: `#!/bin/bash
q=
for ((i = 1; i <= $#; i++)); do [ "\${!i}" = --jq ] && { j=$((i + 1)); q=\${!j}; }; done
case "$*" in
  */timeline*) jq -r "$q" <<'DATA'
${JSON.stringify(events)}
DATA
  ;;
  *graphql*) jq -r "$q" <<'DATA'
${JSON.stringify(issue('the bug', []))}
DATA
  ;;
esac
`
  });
  const ask = (how: string, events: unknown[], labels: unknown = {}) => {
    const done = workLoop(
      { work: { labels } },
      ['approved', 'github', '7', how],
      '',
      forge(events)
    );
    assert.equal(done.status, 0, done.stderr);
    return JSON.parse(done.stdout) as Record<string, any>;
  };
  const set = '2026-11-20T09:01:00Z';
  const taken = '2026-11-20T10:00:00Z';

  it('stops before reading a legacy approval or acting on retired priorities', () => {
    for (const work of [
      { labels: { approved: 'go' } },
      { priorityLabels: ['hot'] }
    ]) {
      const done = workLoop(
        { work },
        ['approved', 'github', '7', 'approved'],
        '',
        forge([labelled(set, 'maintainer', 'labeled', 'go')])
      );
      assert.equal(done.status, 14, done.stderr);
      assert.equal(done.stdout, '');
    }
  });

  it('only a standing canonical label approves', () => {
    assert.equal(
      ask('approved', [labelled(set, 'maintainer')]).approved,
      'current'
    );
    const renamed = [labelled(set, 'maintainer', 'labeled', 'go')];
    assert.equal(ask('approved', renamed).approved, 'none');
    assert.equal(
      ask('changesRequested', [labelled(set, 'maintainer', 'labeled', CHANGES)])
        .approved,
      'current'
    );
  });

  it('GitHub: a case-only difference from the configured label approves, on a re-work and a re-run too', () => {
    for (const [key, name] of [
      ['approved', READY],
      ['changesRequested', CHANGES]
    ] as const) {
      const config = name.toUpperCase();
      const on = labelled(set, 'maintainer', 'labeled', name);
      const off = labelled(taken, 'runner', 'unlabeled', config);
      const verdict = (how: string, events: unknown[]) =>
        ask(how, events).approved;
      assert.equal(verdict(key, [on]), 'current', `${key}: ${config}`);
      assert.equal(verdict(key, [on, off]), 'none', `${key}: ${config}`);
      assert.equal(verdict('rerun', [on, off]), 'current', config);
      assert.equal(
        verdict(key, [{ ...on, label: { name: `${name} later` } }]),
        'none',
        'only the case may differ'
      );
    }
  });

  it('only a re-run reads past the claim that took the label off', () => {
    const claimed = [
      labelled(set, 'maintainer'),
      labelled(taken, 'runner', 'unlabeled')
    ];
    assert.equal(ask('approved', claimed).approved, 'none');
    assert.equal(ask('rerun', claimed).approved, 'current');
    assert.equal(
      ask('rerun', claimed, { changesRequested: false }).approved,
      'current'
    );
  });

  it('with the approval gate off, a re-run still reads the changes-requested label a claim took off', () => {
    const off = { approved: false };
    const sentBack = [
      labelled(set, 'maintainer', 'labeled', CHANGES),
      labelled(taken, 'runner', 'unlabeled', CHANGES)
    ];
    assert.equal(ask('changesRequested', sentBack, off).approved, 'none');
    const verdict = ask('rerun', sentBack, off);
    assert.equal(verdict.approved, 'current');
    assert.equal(verdict.approval.at, set);
    assert.equal(
      ask('rerun', sentBack, { ...off, changesRequested: false }).approved,
      'none'
    );

    const events = sentBack.map((e) => ({
      action: e.event === 'labeled' ? 'add' : 'remove',
      created_at: e.created_at,
      user: { username: e.actor.login, id: e.actor.id },
      label: e.label
    }));
    const done = workLoop(
      { work: { labels: off } },
      ['approved', 'gitlab', '7', 'rerun'],
      '',
      {
        glab: `#!/bin/sh\ncase "$*" in *resource_label_events*page=1' --hostname '*) cat <<'DATA'\n${JSON.stringify(events)}\nDATA\n;; *) echo '[]' ;; esac\n`
      }
    );
    assert.equal(done.status, 0, done.stderr);
    assert.deepEqual(JSON.parse(done.stdout.split('\n')[0] ?? ''), {
      approved: 'label',
      login: 'maintainer',
      id: 1001,
      at: set
    });
  });

  for (const [tracker, tool] of [
    ['github', 'gh'],
    ['gitlab', 'glab']
  ] as const)
    it(`${tracker}: a failed read is no verdict, never none`, () => {
      const done = workLoop({}, ['approved', tracker, '7', 'approved'], '', {
        [tool]:
          '#!/bin/sh\necho \'{"message":"Bad Gateway"}\'\necho "HTTP 502" >&2\nexit 1\n'
      });
      assert.notEqual(done.status, 0);
      assert.equal(done.stdout, '');
    });
});

describe('only the approved revision needs bash', () => {
  const paths = new Map<string, string>();
  function which(tool: string) {
    let path = paths.get(tool);
    if (!path) {
      const result = spawnSync('sh', ['-c', `command -v ${tool}`], {
        encoding: 'utf8'
      });
      assert.equal(result.status, 0, tool);
      path = result.stdout.trim();
      paths.set(tool, path);
    }
    return path;
  }

  /** A repository with one pushed and one unpushed commit of #88, and a PATH without bash. */
  function bashless(args: string[], input = '') {
    const dir = mkdtempSync(join(tmpdir(), 'work-loop-posix-'));
    try {
      const git = (...a: string[]) =>
        spawnSync(
          'git',
          ['-c', 'user.name=t', '-c', 'user.email=t@example.invalid', ...a],
          { cwd: dir, encoding: 'utf8' }
        ).stdout.trim();
      git('init', '-q', '-b', 'dev');
      git('commit', '-qm', 'init', '--allow-empty');
      git('commit', '-qm', 'feat: one\n\nRefs #88', '--allow-empty');
      git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
      const pushed = git('rev-parse', 'HEAD');
      git('commit', '-qm', 'feat: two\n\nRefs #88', '--allow-empty');

      mkdirSync(join(dir, 'bin'));
      // The scaffolding is no work a run left uncommitted.
      writeFileSync(
        join(dir, '.git/info/exclude'),
        'bin/\n.tituskirch-skills.json\n'
      );
      for (const tool of ['awk', 'cat', 'dirname', 'git', 'grep', 'jq', 'sed'])
        symlinkSync(which(tool), join(dir, 'bin', tool));
      for (const tool of ['tr', 'sh', 'mktemp', 'rm', 'id', 'sort', 'tail'])
        symlinkSync(which(tool), join(dir, 'bin', tool));
      for (const tool of ['cmp', 'wc'])
        symlinkSync(which(tool), join(dir, 'bin', tool));
      // Answers as --jq would leave them.
      addForge(
        dir,
        join(dir, 'bin'),
        'github.com/o/r',
        'github',
        `#!/bin/sh
case "$*" in
*ready_for_review*) ;;
*timeline* | *"pr checks"*) echo '[]' ;;
*isDraft*) echo false ;;
*state,headRefOid*) echo OPEN aaa ;;
*"pr view"*) echo aaa ;;
*/commits/*) echo 2026-11-25T10:00:00Z ;;
*issues?state=open*) ;;
*) exit 1 ;;
esac
`
      );
      const done = spawnSync(which('sh'), [join(ROOT, WORK_LOOP), ...args], {
        cwd: dir,
        input,
        encoding: 'utf8',
        env: { ...bare(dir), PATH: join(dir, 'bin') }
      });
      return { done, pushed, kept: git('rev-parse', '-q', 'ai/kept/88^') };
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('an issue’s range and its kept work need git and awk alone', () => {
    const range = bashless(['issue-range', 'dev', 'github', '88']);
    assert.equal(range.done.status, 0, range.done.stderr);
    assert.equal(range.done.stdout.trim(), range.pushed);
    const keep = bashless(['keep-work', 'dev', '88', 'github', '88']);
    assert.equal(keep.done.status, 0, keep.done.stdout + keep.done.stderr);
    assert.equal(keep.kept, keep.pushed);
  });

  it('the config reads, the split and the review’s reads run in POSIX sh', () => {
    for (const [args, input] of [
      [['skill', 'diagnosing-bugs'], ''],
      [['grant'], ''],
      [['candidates', 'github'], ''],
      [['feedback'], ''],
      [['partition'], '[]'],
      [['hint-route', 'style'], ''],
      [['rounds', 'github', '88'], ''],
      [['ready', '96', 'github.com/o/r', 'aaa'], ''],
      [['ci', '96', 'github.com/o/r'], '']
    ] as const) {
      const { done } = bashless([...args], input);
      assert.equal(done.status, 0, `${args.join(' ')}: ${done.stderr}`);
      assert.notEqual(done.stdout, '');
    }
  });
});

describe('work-loop.sh refuses a call it cannot serve', () => {
  for (const args of [
    [],
    ['merge'],
    ['skill', 'other'],
    ['candidates', 'linear'],
    ['grant', 'github'],
    ['append', '0001-a.md'],
    ['unclaim', '.', '0001-a.md', 'f'.repeat(40)], // no message
    ['stale-brief', '.'],
    ['worker'],
    ['limits'],
    ['approved', 'github'],
    ['approved', 'github', '7', 'ready'],
    ['approved', 'linear', 'ENG-7', 'approved'],
    ['select', 'review'],
    ['rounds', 'linear', 'ENG-7'],
    ['tier', 'main'],
    ['ready', '96', 'github.com/o/r'],
    ['open-issues', '7'],
    ['store-branch', 'dev'],
    ['ci', '96'],
    ['hint-route', 'severe'],
    ['hint-issue', 'a/b', '42', 'f'.repeat(40), 'Title'], // no text
    ['hint-collect', '95', 'a/b', '42', '3f2a9c1'], // no full SHA
    ['issue-range', 'dev', 'github'],
    ['keep-work', 'dev', '88'] // whose commits they are is not said
  ])
    it(`exit 2 with the usage: ${args.join(' ') || 'no command'}`, () => {
      const done = workLoop({}, args);
      assert.equal(done.status, 2);
      assert.equal(done.stdout, '');
      assert.match(done.stderr, /work-loop\.sh keep-work <branch>/);
    });
});

describe('review-issue binds hint routes to a published commit', () => {
  const on = {
    issue: { tracker: 'local' },
    work: { review: { hints: { followUp: { style: 'issue' } } } }
  };

  /** The route for `style`, with `committed` at HEAD and `implementing` on disk. */
  function routed(
    committed: object,
    working: object,
    local: object | null = null,
    global?: object,
    published = true,
    head = 'dev'
  ): string {
    const dir = mkdtempSync(join(tmpdir(), 'hint-route-'));
    const env = {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      XDG_CONFIG_HOME: join(dir, '.xdg'),
      TITUSKIRCH_SKILLS_PROFILE: undefined,
      CI: ''
    };
    const git = (...args: string[]) => {
      const done = spawnSync('git', args, { cwd: dir, encoding: 'utf8', env });
      assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
    };
    try {
      git('init', '-q', '-b', 'dev');
      git('config', 'user.name', 't');
      git('config', 'user.email', 't@example.invalid');
      git('config', 'commit.gpgsign', 'false');
      const cfg = join(dir, '.tituskirch-skills.json');
      writeFileSync(join(dir, '.gitignore'), '.tituskirch-skills.local.json\n');
      writeFileSync(cfg, JSON.stringify(committed));
      git('add', '-A');
      git('commit', '-qm', 'chore: config');
      git('remote', 'add', 'origin', join(dir, 'unreachable.git'));
      if (published) {
        for (const name of new Set(['dev', head]))
          git('update-ref', `refs/remotes/origin/${name}`, 'HEAD');
        git(
          'symbolic-ref',
          'refs/remotes/origin/HEAD',
          `refs/remotes/origin/${head}`
        );
      }
      writeFileSync(cfg, JSON.stringify(working));
      if (local)
        writeFileSync(
          join(dir, '.tituskirch-skills.local.json'),
          JSON.stringify(local)
        );
      if (global) {
        const folder = join(env.XDG_CONFIG_HOME, 'tituskirch-skills');
        mkdirSync(folder, { recursive: true });
        writeFileSync(join(folder, 'config.json'), JSON.stringify(global));
      }
      const done = spawnSync(
        'sh',
        [join(ROOT, WORK_LOOP), 'hint-route', 'style'],
        { cwd: dir, encoding: 'utf8', env }
      );
      assert.equal(done.status, 0, done.stderr);
      return done.stdout.trim();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('routes under a committed value', () => {
    assert.equal(routed(on, on), '"issue"');
  });

  it('compares local stores on the published dev, not the remote default', () => {
    for (const pr of [undefined, false]) {
      const config = { ...on, pr };
      assert.equal(
        routed(config, config, null, undefined, true, 'main'),
        '"issue"'
      );
    }
  });

  it('preserves an explicit drop without write proof and withholds an unpublished issue route', () => {
    const off = {
      ...on,
      work: { review: { hints: { followUp: { style: false } } } }
    };
    assert.equal(routed(off, on, null, undefined, false), 'false');
    assert.equal(routed(on, off, null, undefined, false), '"list"');
  });

  it('lists a value only the working tree carries', () => {
    assert.equal(routed({}, on), '"list"');
  });

  it('ignores personal destinations and refuses an unverified forge', () => {
    const github = { ...on, issue: { tracker: 'github' } };
    assert.equal(routed(on, on, null, { issue: github.issue }), '"issue"');
    assert.equal(
      routed(github, github, null, { forgeHost: 'git.example.com' }),
      '"list"'
    );
  });

  it('keeps a committed false and a collection as they are', () => {
    for (const style of [false, { collect: 95 }, 'collect']) {
      const config = {
        issue: on.issue,
        work: { review: { hints: { followUp: { style } } } }
      };
      assert.equal(routed(config, config), JSON.stringify(style));
    }
  });

  it('ignores a local profile selector', () => {
    assert.equal(routed(on, on, { defaultProfile: 'laptop' }), '"issue"');
  });
});

describe('work-loop integration lookup', () => {
  for (const [provider, control, legacy] of [
    ['grilling', 'grilling', 'grillWith'],
    ['diagnosing-bugs', 'diagnosingBugs', 'diagnoseWith'],
    ['resolving-merge-conflicts', 'resolveConflicts', 'resolveConflictsWith']
  ] as const) {
    const run = (config: unknown) => workLoop(config, ['skill', provider]);
    const setting = (key: string, value: unknown) =>
      provider === 'grilling' ? { [key]: value } : { work: { [key]: value } };

    it(`${provider} is the fixed default and honours explicit refusals`, () => {
      for (const config of [undefined, {}, setting(control, true)]) {
        const done = run(config);
        assert.equal(done.status, 0, done.stderr);
        assert.equal(done.stdout.trim(), provider);
      }
      for (const config of [setting(control, false)]) {
        const done = run(config);
        assert.equal(done.status, 0, done.stderr);
        assert.equal(done.stdout, '');
      }
    });

    it(`${provider} refuses unresolved legacy decisions`, () => {
      for (const value of [false, null, 'custom-provider']) {
        const done = run(setting(legacy, value));
        assert.notEqual(done.status, 0);
        assert.equal(done.stdout, '');
      }
    });
  }

  it('refuses arbitrary lookup names and stops on a failed config read', () => {
    const unknown = workLoop({}, ['skill', 'custom-provider']);
    assert.notEqual(unknown.status, 0);
    assert.equal(unknown.stdout, '');
    const unreadable = workLoop('{not json', ['skill', 'diagnosing-bugs']);
    assert.notEqual(unreadable.status, 0);
    assert.equal(unreadable.stdout, '');
  });
});

describe('a run on a shared branch waits its turn in one call', () => {
  const lock = join(ROOT, 'scripts/worklock.sh');

  /** Wait for a push while a gate holds dev; `nap` stands in for `sleep`. */
  function waited(nap: string) {
    const dir = mkdtempSync(join(tmpdir(), 'branch-turn-'));
    try {
      mkdirSync(join(dir, 'bin'));
      writeFileSync(
        join(dir, 'bin/sleep'),
        `#!/bin/sh\nnaps=0\nif [ -f naps ]; then read -r naps <naps; fi\nnaps=$((naps + 1))\necho "$naps" >naps\nlock='${lock}'\n${nap}\n`,
        { mode: 0o755 }
      );
      const script = `
        git init -q .
        sh '${lock}' acquire gate:dev review 7 >/dev/null
        sh '${lock}' wait push:dev impl 42
        status=$?
        read -r naps <naps
        echo "status=$status naps=$naps"`;
      const done = spawnSync('bash', ['-c', script], {
        cwd: dir,
        encoding: 'utf8',
        env: {
          ...process.env,
          PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
          WORKLOCK_STALE_AFTER: '14400'
        }
      });
      const lines = done.stdout.trim().split('\n');
      return [lines[0], lines.at(-1)];
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('it ends as soon as the gate is released', () => {
    assert.deepEqual(
      waited(
        '[ "$naps" -lt 2 ] || sh "$lock" release gate:dev review >/dev/null'
      ),
      ['acquired', 'status=0 naps=2']
    );
  });

  it('it comes back still held before a client cuts the call off', () => {
    assert.deepEqual(waited(':'), ['held', 'status=10 naps=27']);
  });

  /**
   * Run the wait on a simulated clock, call after call, while the other side of dev
   * heartbeats and never lets go. Returns the second each call came back in, its verdict and
   * the seconds it says are left.
   */
  function clocked(turn: string, holder: string, window: number, calls = 1) {
    const dir = mkdtempSync(join(tmpdir(), 'branch-turn-'));
    try {
      mkdirSync(join(dir, 'bin'));
      writeFileSync(join(dir, 'clock'), '1000000\n');
      writeFileSync(
        join(dir, 'bin/date'),
        '#!/bin/sh\nread -r now <clock\necho "$now"\n',
        { mode: 0o755 }
      );
      writeFileSync(
        join(dir, 'bin/sleep'),
        `#!/bin/sh\nread -r now <clock\necho $((now + $1)) >clock\nsh '${lock}' heartbeat ${holder} other >/dev/null\n`,
        { mode: 0o755 }
      );
      const call = (began: string, setup = '') => {
        const script = `
          ${setup}
          sh '${lock}' wait ${turn} mine 42 ${began}`;
        const done = spawnSync('bash', ['-c', script], {
          cwd: dir,
          encoding: 'utf8',
          env: {
            ...process.env,
            PATH: `${join(dir, 'bin')}:${process.env.PATH}`,
            WORKLOCK_STALE_AFTER: String(window)
          }
        });
        const said = (key: string) =>
          done.stdout.match(new RegExp(`^${key}=(.*)$`, 'm'))?.[1];
        return {
          began: said('began') ?? '',
          came: {
            at: Number(readFileSync(join(dir, 'clock'), 'utf8')) - 1000000,
            verdict: done.stdout.split('\n')[0],
            status: done.status,
            left: said('left')
          }
        };
      };
      let last = call(
        '',
        `git init -q .; sh '${lock}' acquire ${holder} other 7 >/dev/null`
      );
      const came = [last.came];
      while (came.length < calls) {
        last = call(last.began);
        came.push(last.came);
      }
      return came;
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }

  it('a push goes when its window ends, not at the next full nap', () => {
    assert.deepEqual(clocked('push:dev', 'gate:dev', 61), [
      { at: 61, verdict: 'overtaking', status: 0, left: undefined }
    ]);
  });

  it('a gate comes back when its window ends, with nothing left to wait', () => {
    assert.deepEqual(clocked('gate:dev', 'push:dev', 61), [
      { at: 61, verdict: 'held', status: 10, left: '0' }
    ]);
  });

  it('the window runs on from one call to the next, on both sides', () => {
    const first = { at: 540, verdict: 'held', status: 10, left: '70' };
    assert.deepEqual(clocked('gate:dev', 'push:dev', 610, 2), [
      first,
      { at: 610, verdict: 'held', status: 10, left: '0' }
    ]);
    assert.deepEqual(clocked('push:dev', 'gate:dev', 610, 2), [
      first,
      { at: 610, verdict: 'overtaking', status: 0, left: undefined }
    ]);
  });
});

describe("a Claude Code worker's cleanup never waits at the shell -c prompt", () => {
  /** The settings the skill ships for a worker's user settings. */
  function settings() {
    return JSON.parse(
      readFileSync(
        join(
          ROOT,
          'skills/work/implement-issue/templates/claude-worker-settings.json'
        ),
        'utf8'
      )
    );
  }

  const CHECKOUT = '/work/ai-7';
  const SCRATCHPAD = '/tmp/claude-1000/-work-ai-7/abc/scratchpad';

  /** What the shipped hook answers to one Bash call: its decision, or null for none. */
  function answer(command: string, scratchpad = SCRATCHPAD) {
    const [entry] = settings().hooks.PreToolUse;
    assert.equal(entry.matcher, 'Bash');
    const [hook] = entry.hooks;
    const done = spawnSync(hook.command, hook.args, {
      encoding: 'utf8',
      env: { ...process.env, CLAUDE_PROJECT_DIR: CHECKOUT },
      input: JSON.stringify({
        hook_event_name: 'PreToolUse',
        cwd: CHECKOUT,
        scratchpad_dir: scratchpad || undefined,
        tool_name: 'Bash',
        tool_input: { command }
      })
    });
    assert.equal(done.status, 0, done.stderr);
    return done.stdout === '' ? null : JSON.parse(done.stdout);
  }

  it('refuses a shell -c script that deletes, and says what to run instead', () => {
    for (const command of [
      "sh -c 'rm -rf build'",
      'bash -lc "pnpm test; rm -rf \\"$dir\\""',
      "timeout 60 bash -c 'd=$(mktemp -d)\ncp a $d\nrm -rf $d'",
      "/bin/bash -e -c 'rmdir out'",
      "cd work && zsh -c '/bin/rm -f x'",
      "bash -c 'command -v rm && command rm -rf build'"
    ]) {
      const out = answer(command)?.hookSpecificOutput;
      assert.equal(out?.hookEventName, 'PreToolUse', command);
      assert.equal(out.permissionDecision, 'deny', command);
      assert.match(out.permissionDecisionReason, /literal path/, command);
    }
  });

  it('leaves every other command to the permission flow', () => {
    for (const command of [
      'rm -rf build',
      "bash -c 'pnpm test'",
      "sh -c 'pnpm run confirm '",
      `bash -c 'git grep -F "rm "'`,
      `bash -c "git log --grep '; rm -rf x'"`,
      `git grep -F "sh -c 'rm -rf "`,
      "bash -c 'command -v rm'",
      "bash -c 'command -V rmdir'",
      "sh -c 'command -pv rm >/dev/null && command -p -v rmdir'",
      "bash -c 'pnpm test' && rm -rf build",
      "git commit -F - <<'EOF'\nDon't run sh -c 'rm -rf x' here\nEOF",
      'sh templates/worklock.sh release tree 1-2-3',
      'bash scripts/clean.sh && rm -rf build',
      'git rm -r --cached dist'
    ]) {
      assert.equal(answer(command), null, command);
    }
  });

  it('lets a deletion in the checkout or the own scratchpad through', () => {
    for (const command of [
      `rm -rf ${CHECKOUT}/build 2>/dev/null`,
      `rm -rf ${SCRATCHPAD}/run`,
      `pnpm test; rm -rf "${SCRATCHPAD}/a run" ${CHECKOUT}/out`,
      "cat > notes.md <<'EOF'\nrm -rf /tmp/other\nEOF"
    ]) {
      assert.equal(answer(command), null, command);
    }
  });

  it('refuses a deletion anywhere else, shared temp included', () => {
    const refused = (command: string, scratchpad?: string) => {
      const out = answer(command, scratchpad)?.hookSpecificOutput;
      assert.equal(out?.permissionDecision, 'deny', command);
      assert.match(out.permissionDecisionReason, /outside/, command);
    };
    for (const command of [
      'rm -rf /tmp/claude-1000/-work-ai-8/def/scratchpad/run',
      'rm -rf /tmp/other',
      'rm -rf /work/ai-77/build',
      `rm -rf ${CHECKOUT}/../ai-8/build`,
      `rm -rf ${CHECKOUT}/build "/tmp/other"`,
      'pnpm test && /bin/rm -f -- /srv/elsewhere',
      'rmdir /tmp/other'
    ]) {
      refused(command);
    }
    refused(`rm -rf ${SCRATCHPAD}/run`, '');
  });

  it('puts what the hook cannot place before the classifier, allow rules or not', () => {
    const { autoMode } = settings();
    assert.equal(autoMode.classifyAllShell, true);
    assert.ok(autoMode.hard_deny.includes('$defaults'));
  });
});
