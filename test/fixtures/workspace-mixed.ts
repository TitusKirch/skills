import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join, relative } from 'node:path';
import { copyStandalone } from '../helpers.ts';
import { observed, type Visit, type world } from './workspace.ts';

export const names = [
  'alpha-queue',
  'beta-quiet',
  'gamma-owned',
  'delta-committed',
  'epsilon-sibling'
] as const;
type Name = (typeof names)[number];
type World = ReturnType<typeof world>;

export function install(w: World) {
  const [, , busy, committed, sibling] = names;
  const skill = join(w.home, 'supervise-repo');
  const setup = join(w.home, 'update-tituskirch-skills');
  copyStandalone('work/supervise-repo', skill);
  copyStandalone('meta/update-tituskirch-skills', setup);
  const tool = join(setup, 'templates/project-store.py');
  const helper = (file: string) => join(skill, 'templates', file);
  const env = {
    HOME: w.home,
    PATH: w.env.PATH,
    XDG_STATE_HOME: w.env.XDG_STATE_HOME,
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_ALLOW_PROTOCOL: ''
  };
  const path = (name: Name) => join(w.cwd, name);
  function run(
    name: Name,
    command: 'git' | 'python3' | 'sh',
    args: string[],
    input?: object,
    extra: NodeJS.ProcessEnv = {}
  ) {
    return execFileSync(command, args, {
      cwd: path(name),
      env: { ...env, ...extra },
      encoding: 'utf8',
      input: JSON.stringify(input)
    }).trim();
  }
  for (const name of names) {
    if (name === committed) {
      const file = '.tituskirch-skills.json';
      writeFileSync(
        join(path(name), file),
        JSON.stringify({ taskAllowance: 1, work: { tracker: 'github' } })
      );
      run(name, 'git', ['add', file]);
    }
    run(
      name,
      'git',
      ['commit', '--allow-empty', '-qm', 'Initial fixture'],
      undefined,
      {
        GIT_AUTHOR_NAME: 'Synthetic',
        GIT_AUTHOR_EMAIL: 'test@example.invalid',
        GIT_COMMITTER_NAME: 'Synthetic',
        GIT_COMMITTER_EMAIL: 'test@example.invalid'
      }
    );
  }

  // This is a separate, prior setup decision in the fixture user's private state.
  const config = path(sibling) + '.tkstack/config.json';
  mkdirSync(path(sibling) + '.tkstack');
  writeFileSync(
    config,
    JSON.stringify({
      work: { tracker: 'github' },
      superviseRepo: { implement: false, closeAccepted: true }
    })
  );
  const project = (op: string, data: object) =>
    JSON.parse(run(sibling, 'python3', ['-I', tool, op], data));
  const { token } = project('preview', { config });
  const bound = project('bind', { config, token, operator: true });
  assert.equal(bound.mode, 'external');
  assert.equal(bound.config, config);
  const selection = {
    TITUSKIRCH_PROJECT_TOOL: tool,
    TITUSKIRCH_PROJECT_STATE: bound.state,
    TITUSKIRCH_PROJECT_BINDING: bound.id
  };
  const reference = readFileSync(join(skill, 'REFERENCE.md'), 'utf8');
  const lock = reference.match(
    /# supervisor-lock:begin[\s\S]*?# supervisor-lock:end/
  )?.[0];
  assert.ok(lock);
  const entryScript = join(w.home, 'enter.sh');
  writeFileSync(entryScript, lock + '\nprintf "%s" "$supervisor"', {
    flag: 'wx',
    mode: 0o600
  });
  run(busy, 'sh', [
    helper('worklock.sh'),
    'acquire',
    'supervisor',
    'other-owner'
  ]);

  function repo(name: Name, confirmed: boolean) {
    const vars = {
      ...(name === sibling ? selection : {}),
      ...(confirmed ? { TITUSKIRCH_SKILLS_UNATTENDED: '1' } : {})
    };
    return {
      owner() {
        const file = join(
          path(name),
          '.git/tituskirch-skills/work/supervisor.lock/owner'
        );
        return readFileSync(file, 'utf8').split('\n');
      },
      visit: (mode: string, data: object) =>
        JSON.parse(
          run(name, 'python3', ['-I', helper('visit.py'), mode], data, vars)
        ),
      enter: (entry: Visit, read: object) =>
        run(name, 'sh', ['--', entryScript], undefined, {
          ...vars,
          skill,
          entry_mode: 'workspace',
          visit: JSON.stringify({ entry, read })
        })
          .split('\n')
          .at(-1),
      task: (op: string, task: string, ...args: string[]) =>
        JSON.parse(
          run(
            name,
            'sh',
            [helper('work-loop.sh'), 'task', op, task, ...args],
            undefined,
            vars
          )
        ),
      release: (id: string) =>
        run(
          name,
          'sh',
          [helper('worklock.sh'), 'release', 'supervisor', id],
          undefined,
          vars
        )
    };
  }
  return repo;
}

// T3 Code as the coordinator sees it. Records outlive a coordinator restart.
export function threads() {
  const starts: Visit[] = [];
  const seen = new Map<string, ReturnType<typeof observed>>();
  function start(e: Visit) {
    for (const prior of seen.values())
      assert.equal(prior.thread.activeRunId, null);
    const record = observed(e, 'thread:' + (20 + starts.length));
    starts.push(e);
    record.thread.activeRunId = record.receipt.run;
    seen.set(record.receipt.thread, record);
    return record.receipt;
  }
  function finish(id: string) {
    const { thread, status } = seen.get(id)!;
    thread.activeRunId = null;
    return { thread, status };
  }
  return { starts, start, finish, get: (id: string) => seen.get(id)!.thread };
}

// Capture worktrees, Git data, the sibling and its original private binding.
export function snapshot(w: World) {
  const files = new Map<string, Buffer>();
  const projects = join(w.env.XDG_STATE_HOME, 'tituskirch-skills/projects');
  for (const root of [w.cwd, projects])
    for (const file of readdirSync(root, {
      recursive: true,
      withFileTypes: true
    })) {
      if (file.isDirectory()) continue;
      const path = join(file.parentPath, file.name);
      files.set(relative(w.cwd, path), readFileSync(path));
    }
  return files;
}
