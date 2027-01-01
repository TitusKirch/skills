// Shared scaffolding for the integration tests.
//
// Both suites work against a *copy* of a skill rather than the repo tree, because
// that is the only arrangement that proves what the skills claim: each one is
// installable on its own. A symlink would still resolve `../..` back into this
// repo and pass for the wrong reason.

import { execFileSync, spawnSync } from 'node:child_process';
import {
  closeSync,
  constants,
  cpSync,
  fstatSync,
  lstatSync,
  mkdtempSync,
  mkdirSync,
  openSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { createRequire } from 'node:module';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

export function repositoryPreferences(root = ROOT): Record<string, unknown> {
  const file = join(root, '.tituskirch-skills.json');
  let text: string;
  try {
    text = readFileSync(file, 'utf8');
  } catch (error) {
    // A dangling link is a broken config, not a missing one.
    if (lstatSync(file, { throwIfNoEntry: false })) throw error;
    return {};
  }
  return JSON.parse(text) as Record<string, unknown>;
}

/** Observe both the permissions and the bytes of a single fixture file. */
export function readWithMode(path: string) {
  const fd = openSync(path, constants.O_RDONLY | constants.O_NOFOLLOW);
  try {
    return { mode: fstatSync(fd).mode & 0o777, bytes: readFileSync(fd) };
  } finally {
    closeSync(fd);
  }
}

export function copyStandalone(skillPath: string, target: string) {
  // Some fixtures copy this scaffolding without the registry generator.
  const load = createRequire(import.meta.url);
  const { paths } = load(
    '../scripts/gen-skills.ts'
  ) as typeof import('../scripts/gen-skills.ts');
  const { copyStandaloneSkill } = load(
    '../scripts/shared-work-helpers.ts'
  ) as typeof import('../scripts/shared-work-helpers.ts');
  copyStandaloneSkill(paths(ROOT), join(ROOT, 'skills', skillPath), target);
}

export function bindRuntime(skill: string, scopes: string[] = []) {
  const TITUSKIRCH_RUNTIME_SCOPES = scopes.join('\n');
  const TITUSKIRCH_RUNTIME_BINDINGS = execFileSync(
    'sh',
    [join(skill, 'templates/resolve-config.sh'), '--bind'],
    { encoding: 'utf8', env: { ...process.env, TITUSKIRCH_RUNTIME_SCOPES } }
  ).trimEnd();
  return { TITUSKIRCH_RUNTIME_SCOPES, TITUSKIRCH_RUNTIME_BINDINGS };
}

export const checkoutScopes = [
  'cores',
  'skills/repo',
  'skills/work',
  'skills/docs',
  'skills/meta'
].map((root) => join(ROOT, root));

const checkoutBindings = new Map<string, ReturnType<typeof bindRuntime>>();

export function checkoutRuntime(skill: string) {
  const known = checkoutBindings.get(skill);
  if (known) return known;
  const rows = readFileSync(join(skill, 'dependencies.tsv'), 'utf8');
  if (!/^core\tresolve-config\t\d+\tshared\t/m.test(rows)) return {};
  const bound = bindRuntime(skill, checkoutScopes);
  checkoutBindings.set(skill, bound);
  return bound;
}

/** A provider returns only the repository identities provisioned in this fixture. */
export function forgeIdentity(
  provider: 'github' | 'gitlab',
  targets: string[],
  forks: string[] = []
): string {
  const quote = (value: string) => "'" + value.replaceAll("'", "'\\''") + "'";
  const cases: string[] = [];
  for (const [index, target] of targets.entries()) {
    const slash = target.indexOf('/');
    const host = target.slice(0, slash);
    const project = target.slice(slash + 1);
    const web = `https://${target}`;
    const ssh = `git@${host}:${project}.git`;
    const id = index + 1;
    const row =
      provider === 'github'
        ? {
            id,
            full_name: project,
            html_url: web,
            clone_url: `${web}.git`,
            ssh_url: ssh,
            fork: forks.includes(target)
          }
        : {
            id,
            path_with_namespace: project,
            web_url: web,
            http_url_to_repo: `${web}.git`,
            ssh_url_to_repo: ssh
          };
    const api =
      provider === 'github'
        ? `repos/${project}`
        : `projects/${encodeURIComponent(project)}`;
    cases.push(
      `${quote(`api ${api} --hostname ${host}`)}) printf '%s\\n' ${quote(JSON.stringify(row))}; exit 0 ;;`
    );
  }
  const hosts = [...new Set(targets.map((target) => target.split('/')[0]))];
  if (hosts.length)
    cases.push(
      `${hosts.map((host) => quote(`auth status --hostname ${host}`)).join('|')}) exit 0 ;;`
    );
  cases.push('auth\\ status\\ *) exit 1 ;;');
  return `case "$*" in\n${cases.join('\n')}\nesac\n`;
}

/** `text` with `added` as new lines directly below its first one. */
export function belowFirstLine(text: string, added: string): string {
  const [first, ...rest] = text.split('\n');
  return [first, added, ...rest].join('\n');
}

/**
 * Directories inside a skill folder that hold something other than branch files.
 *
 * `templates/` holds assets the agent *fills in or runs* rather than recipes it drives —
 * a document skeleton's placeholder text is not a call — and `evals/` is dev-only fixture
 * data stripped before install. Everything else one level down is a branch directory
 * (`skills/README.md`, **Branch files**).
 *
 * Shared rather than answered per suite: two readers disagreeing about what a branch
 * directory is would leave a real one checked by neither.
 */
export const NOT_BRANCH_DIRS = new Set(['templates', 'evals']);

/** The branch directories a skill ships, named relative to the skill folder. */
export function branchDirsOf(skillDir: string): string[] {
  return readdirSync(skillDir, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && !NOT_BRANCH_DIRS.has(entry.name))
    .map((entry) => entry.name)
    .sort();
}

/**
 * Every branch file a skill ships, as a path relative to the skill folder — the form a
 * markdown link target in `SKILL.md` takes, so the two compare directly.
 */
export function branchFilesOf(skillDir: string): string[] {
  return branchDirsOf(skillDir).flatMap((dir) =>
    readdirSync(join(skillDir, dir))
      .filter((file) => file.endsWith('.md'))
      .sort()
      .map((file) => `${dir}/${file}`)
  );
}

export interface Sandbox {
  /** A real git repo — the resolver locates the config via `git rev-parse`. */
  repo: string;
  /** One skill, copied out of the tree as an install would deliver it. */
  skill: string;
  /** The resolver as the installed skill ships it. */
  resolver: string;
  /** XDG_CONFIG_HOME for a run: the global layer lives in `tituskirch-skills/config.json` here. */
  xdg: string;
  cleanup: () => void;
}

/**
 * Build a throwaway repo with `fixture` as its config, plus an isolated copy of
 * a skill path (e.g. "work/implement-issue") or a pristine sandbox.
 */
export function sandbox(
  fixture: string | null,
  source: string | Sandbox = 'work/implement-issue'
): Sandbox {
  const base = mkdtempSync(join(tmpdir(), 'tituskirch-skills-test-'));
  const repo = join(base, 'repo');
  const path = typeof source === 'string' ? source : source.skill;
  const skill = join(base, 'installed', basename(path));
  mkdirSync(dirname(skill), { recursive: true });
  if (typeof source === 'string') {
    mkdirSync(repo);
    execFileSync('git', ['init', '-q'], { cwd: repo });
    copyStandalone(source, skill);
  } else {
    // Copy an untouched installation and empty repository. Tests edit both.
    cpSync(source.repo, repo, { recursive: true, verbatimSymlinks: true });
    cpSync(source.skill, skill, { recursive: true, verbatimSymlinks: true });
  }

  if (fixture) {
    cpSync(
      join(ROOT, 'test', 'fixtures', fixture),
      join(repo, '.tituskirch-skills.json')
    );
  }

  return {
    repo,
    skill,
    resolver: join(skill, 'templates', 'resolve-config.sh'),
    xdg: join(base, 'xdg'),
    cleanup: () => rmSync(base, { recursive: true, force: true })
  };
}

export interface Registry {
  /** The fixture tree, copied so a `--write` run may rewrite it. */
  root: string;
  cleanup: () => void;
}

/**
 * Copy `test/fixtures/registry` — a miniature of this repo's own shape — into a
 * throwaway directory the generator may write to. The fixture is deliberately out of
 * sync, so a run has both something to report and something to fix.
 */
export function registry(): Registry {
  const base = mkdtempSync(join(tmpdir(), 'tituskirch-skills-registry-'));
  const root = join(base, 'repo');
  cpSync(join(ROOT, 'test', 'fixtures', 'registry'), root, { recursive: true });
  for (const script of [
    'shared-config-pilot.ts',
    'skill-dependencies.ts',
    'shared-work-helpers.ts'
  ])
    cpSync(join(ROOT, 'scripts', script), join(root, 'scripts', script));
  execFileSync('git', ['init', '-q'], { cwd: root });
  landRegistry(root);
  return {
    root,
    cleanup: () => rmSync(base, { recursive: true, force: true })
  };
}

export function landRegistry(root: string) {
  const git = (...args: string[]) => execFileSync('git', args, { cwd: root });
  git('add', '.');
  git(
    '-c',
    'user.name=Fixture',
    '-c',
    'user.email=fixture@example.test',
    '-c',
    'commit.gpgsign=false',
    'commit',
    '-qm',
    'Fixture integration'
  );
  git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
}

export interface Run {
  status: number;
  stdout: string;
  stderr: string;
}

/**
 * Run the resolver the way a skill would: from inside the repo, by absolute path.
 *
 * spawnSync, not execFileSync — the latter discards stderr on success, which would
 * hide the warning a missing detected `ci` profile is supposed to print while still exiting 0.
 */
export function resolve(
  box: Sandbox,
  env: Record<string, string> = {},
  script = box.resolver,
  args: string[] = []
): Run {
  const run = spawnSync('sh', [script, ...args], {
    cwd: box.repo,
    encoding: 'utf8',
    // A bare env keeps the host's CI= or TITUSKIRCH_SKILLS_PROFILE= out of the result, and
    // the sandbox's XDG_CONFIG_HOME keeps the host's own global config out of it.
    env: {
      PATH: process.env.PATH ?? '',
      HOME: process.env.HOME ?? '',
      XDG_CONFIG_HOME: box.xdg,
      ...env
    }
  });
  return {
    status: run.status ?? -1,
    stdout: run.stdout ?? '',
    stderr: run.stderr ?? ''
  };
}

/**
 * What to put before a command so that file permissions bind it. Root reads and writes past
 * them, so its command runs without the two capabilities that let it. Null where that cannot
 * be arranged here.
 */
export function boundByPermissions(): string[] | null {
  if (process.getuid?.() !== 0) return [];
  const prefix = [
    'setpriv',
    '--bounding-set=-dac_override,-dac_read_search',
    '--'
  ];
  const works =
    spawnSync('setpriv', [...prefix.slice(1), 'true'], { stdio: 'ignore' })
      .status === 0;
  return works ? prefix : null;
}

/** A PATH that has everything the resolver needs except jq. */
export function pathWithoutJq(box: Sandbox): string {
  const bin = join(box.repo, '..', 'bin-no-jq');
  mkdirSync(bin, { recursive: true });
  for (const tool of ['sh', 'dash', 'git', 'cat', 'printf', 'sed', 'grep']) {
    try {
      const real = execFileSync('command', ['-v', tool], {
        encoding: 'utf8',
        shell: '/bin/sh'
      }).trim();
      if (real)
        writeFileSync(join(bin, tool), `#!/bin/sh\nexec ${real} "$@"\n`, {
          mode: 0o755
        });
    } catch {
      // tool absent on this host; the resolver does not require all of them
    }
  }
  return bin;
}
