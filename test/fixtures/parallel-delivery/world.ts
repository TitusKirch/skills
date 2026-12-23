import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export const pinned = 'c2d8341836fbd6c2d14187c4ade9e684d4a129e4';
const supervisor = 'skills/work/supervise-repo/REFERENCE.md';
const implementation = 'skills/work/implement-issue/REFERENCE.md';
const coordination = 'skills/work/implement-issue/COORDINATION.md';
const report = 'skills/work/report-loop/REFERENCE.md';

export function fixture(root: string, cwd: string, baseline: boolean) {
  const digest = createHash('sha256');
  const helpers = [
    'scripts/work-loop.sh',
    'scripts/worklock.sh',
    'scripts/resolve-config.sh'
  ];
  const files = [...helpers, supervisor];
  if (!baseline)
    files.push(
      implementation,
      coordination,
      report,
      'test/fixtures/parallel-delivery/world.ts',
      'test/fixtures/parallel-delivery/scenario.ts',
      'test/parallel-delivery.test.ts'
    );
  const sources = new Map(
    files.map((file) => [file, readFileSync(join(root, file))])
  );
  for (const bytes of sources.values()) digest.update(bytes);
  const inputs = digest.digest('hex');
  if (baseline)
    assert.equal(
      inputs,
      '42f8a22127e0d886fd6b74c2ea274f6af74c05ca0652143e7dd5e2f8d68bffd2',
      pinned
    );

  const date = '2026-01-01T00:00:00Z';
  const env = {
    LC_ALL: 'C',
    HOME: cwd,
    XDG_CONFIG_HOME: cwd,
    PATH: cwd + ':' + process.env.PATH,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_AUTHOR_DATE: date,
    GIT_COMMITTER_DATE: date,
    GIT_AUTHOR_NAME: 'fixture',
    GIT_AUTHOR_EMAIL: 'test@example.invalid',
    GIT_COMMITTER_NAME: 'fixture',
    GIT_COMMITTER_EMAIL: 'test@example.invalid'
  };
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  git('init', '-q', '-b', 'dev', '--object-format=sha1');
  git('remote', 'add', 'origin', 'https://github.com/acme/shop.git');
  const work = join(
    git('rev-parse', '--path-format=absolute', '--git-common-dir'),
    'tituskirch-skills',
    'work'
  );
  writeFileSync(
    join(cwd, 'gh'),
    `#!/bin/sh
case "$*" in
  'auth status --hostname github.com') exit 0 ;;
  'api repos/acme/shop --hostname github.com')
    echo '{"id":19,"full_name":"acme/shop","html_url":"https://github.com/acme/shop","clone_url":"https://github.com/acme/shop.git","fork":false}' ;;
  'api repos/acme/shop/issues/'*'/timeline '*) echo 2026-01-01T00:00:00Z ;;
  'pr view '*) echo "$tip" ;;
  'api repos/acme/shop/commits/'*) echo 2026-01-01T00:00:00Z ;;
  'pr checks '*) echo '[{"name":"gate","workflow":"verify","event":"pull_request","bucket":"pass","link":"https://github.com/acme/shop/actions/runs/'"$run"'"}]' ;;
  'api repos/acme/shop/actions/runs/'*' '*) echo '{"created_at":"2026-01-01T00:00:01Z","status":"completed","conclusion":"success"}' ;;
  *) exit 99 ;;
esac
`,
    { mode: 0o700 }
  );
  const shell = (
    args: string[],
    input: object = {},
    vars: Record<string, string> = {}
  ) =>
    JSON.parse(
      execFileSync('sh', ['--', ...args], {
        cwd,
        env: { ...env, ...vars },
        input: JSON.stringify(input),
        encoding: 'utf8'
      })
    );
  // Run the same bytes we hashed, even if the export changes during replay.
  const scripts = join(cwd, '.git', 'scripts');
  mkdirSync(scripts);
  for (const helper of helpers)
    writeFileSync(join(cwd, '.git', helper), sources.get(helper)!, {
      flag: 'wx',
      mode: 0o600
    });
  const loop = join(scripts, 'work-loop.sh');
  const task = (action: string, ...args: string[]) =>
    shell([loop, 'task', action, 'delivery', ...args]);

  const effort = (issue: string, action: string, request: object = {}) =>
    shell([loop, 'effort', action, issue], request);
  const worklock = join(scripts, 'worklock.sh');
  const lock = (
    action: 'acquire' | 'release',
    name: string,
    run: string,
    location = cwd,
    ...args: string[]
  ) =>
    execFileSync('sh', [worklock, action, name, run, ...args], {
      cwd: location,
      env
    });
  function holder(name: string, location = cwd) {
    const result = spawnSync('sh', [worklock, 'judge', name], {
      cwd: location,
      env,
      encoding: 'utf8'
    });
    if (result.status === 0) return null;
    assert.equal(result.status, 10, result.stderr);
    const owner = /^run=(.+)$/m.exec(result.stdout);
    assert.ok(owner);
    return owner[1];
  }

  let recipeId = 0;
  function recipe(
    name: string,
    input: object,
    vars: Record<string, string> = {}
  ) {
    const file =
      name === 'eligible-idle'
        ? report
        : ['coordinate-next', 'review-handoff'].includes(name)
          ? supervisor
          : name === 'contribution-next'
            ? coordination
            : implementation;
    const ref = sources.get(file)!.toString('utf8');
    const start = ref.indexOf('# ' + name + ':begin');
    const end = ref.indexOf('# ' + name + ':end');
    assert.ok(start >= 0 && end > start, name);
    // Route the template calls to the corresponding runtime sources in each export.
    const script = join('.git', `recipe-${++recipeId}.sh`);
    writeFileSync(
      join(cwd, script),
      ref.slice(start, end).replaceAll('$skill/templates/', '$scripts/'),
      { flag: 'wx', mode: 0o600 }
    );
    return shell([script], input, { scripts, ...vars });
  }
  function ownerTree(ref: string, revision: string) {
    const location = join(work, 'implement-' + ref);
    const branch = 'ai/' + ref + '-change';
    if (!existsSync(location))
      git('worktree', 'add', '-q', '-b', branch, location, revision);
    assert.equal(git('-C', location, 'branch', '--show-current'), branch);
    assert.equal(git('-C', location, 'rev-parse', 'HEAD'), revision);
    return location;
  }
  function snapshot(
    location: string,
    source: string,
    copy: string,
    ...parents: string[]
  ) {
    const here = (...args: string[]) => git('-C', location, ...args);
    writeFileSync(join(location, 'helper'), source);
    writeFileSync(join(location, 'consumer'), copy);
    here('add', 'helper', 'consumer');
    return here(
      'commit-tree',
      here('write-tree'),
      '-m',
      source,
      ...parents.flatMap((p) => ['-p', p])
    );
  }
  const base = snapshot(cwd, 'v', 'v');
  git('update-ref', 'refs/heads/dev', base);
  // A commit is immutable. Recheck live heads and claims even on repeated returns.
  const blobs = new Map<string, string>();
  function read(id: string, file = 'helper') {
    assert.match(id, /^[a-f0-9]{40}$/);
    const key = id + ':' + file;
    if (!blobs.has(key)) blobs.set(key, git('show', key));
    return blobs.get(key)!;
  }
  function drift(id: string) {
    const [source, copy] = git(
      'rev-parse',
      id + ':helper',
      id + ':consumer'
    ).split('\n');
    return source !== copy;
  }
  // A local process stands in for a contributor. Its exit and detached HEAD
  // are observable independently of the commit it reports on stdout.
  function contribute(
    part: { location: string; id: string; source: string },
    copy: string,
    reply: boolean
  ) {
    const { location, id, source } = part;
    const result = spawnSync(
      'sh',
      [
        '-ec',
        `sh "$3" heartbeat tree "$4" >/dev/null
         printf %s "$1" >helper
         printf %s "$2" >consumer
         git commit -qam "$1"
         git rev-parse HEAD
         sh "$3" release tree "$4" >/dev/null`,
        'part',
        source,
        copy,
        worklock,
        id
      ],
      {
        cwd: location,
        env,
        encoding: 'utf8',
        stdio: ['ignore', reply ? 'pipe' : 'ignore', 'pipe']
      }
    );
    assert.equal(result.status, 0, result.stderr);
    return { exit: result.status, commit: result.stdout?.trim() };
  }

  const ci = new Set<string>();
  function verifyCI(issue: number, sha: string) {
    const poll = shell(
      [loop, 'ci', String(issue + 10), 'github.com/acme/shop', 'verify'],
      {},
      {
        tip: sha,
        run: String(ci.size + 1)
      }
    );
    assert.equal(poll.ci, 'green');
    assert.equal(poll.head, sha);
    ci.add(sha);
  }
  const preview = (
    issue: number,
    sha: string,
    tip: string,
    checked: string,
    accepted: string,
    now: number
  ) => {
    const pr = issue + 10;
    return shell([loop, 'landing', 'preview'], {
      target: {
        host: 'github.com',
        repo: 'acme/shop',
        repoId: 19,
        trunk: 'dev'
      },
      protection: { queue: 'MQ_dev', required: ['verify'] },
      tip,
      candidate: { tip: checked, protected: true },
      requests: [pr],
      members: [
        {
          issue,
          pr,
          node: 'PR_' + pr,
          branch: 'ai/' + issue + '-change',
          base: 'dev',
          sha,
          verdict: { id: 'v' + pr, sha: accepted, at: now },
          stack: null,
          eligible: true,
          requirementsMet: ci.has(sha)
        }
      ]
    }).action;
  };

  function conflict(fixed: string, other: string) {
    const merge = spawnSync(
      'git',
      ['merge-tree', '--write-tree', fixed, other],
      { cwd, env, encoding: 'utf8' }
    );
    assert.equal(merge.status, 1, merge.stderr);
    assert.match(merge.stdout, /CONFLICT.*helper/);
  }
  return {
    inputs,
    git,
    work,
    ownerTree,
    task,
    effort,
    lock,
    holder,
    contribute,
    recipe,
    snapshot,
    base,
    read,
    drift,
    verifyCI,
    preview,
    conflict
  };
}
