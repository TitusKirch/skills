// Runs one eval case against a real client, with and without the skill, and records what
// the run DID rather than what it said: every call the stand-ins for `gh` and the package
// manager saw, every ref that moved on the throwaway remote, every commit and every changed
// file.
//
// A case is runnable when it names a fixture. The fixture's setup.sh builds the world the
// case happens in — a repo, a remote, a forge — and the prompt carries only what a user
// would type. The state is never in the prompt: an agent that is told what it would have
// found is being graded on reading comprehension.
//
//   node scripts/eval-run.ts run     <category/skill> <case> --model <alias> --arm with|without [--keep]
//   node scripts/eval-run.ts pair    <category/skill> <case> --models <a,b> [--trials <n>] [--arms with] [--append] [--out <dir>]
//   node scripts/eval-run.ts all     --models <a,b> [--trials <n>] --out <dir>
//   node scripts/eval-run.ts regrade <dir>…
//   node scripts/eval-run.ts report  <dir>
//
// Both arms run the client with project settings only, so nothing installed on the machine —
// a user's own skills, plugins, permission rules, language — reaches either run. `with`
// loads a copy of this repo's plugin (--plugin-dir): the manifest and the skills without
// their evals/, which is the bundle a user installs; `without` loads nothing. Model, client,
// commit, fixture, prompt, permissions and the number of trials are the same in both arms,
// which is what makes the two results a pair.
//
// A run gets an environment of its own: a handful of variables instead of the caller's, an
// empty global git config, and no credential for any remote. What it can push to is the
// bare repository its fixture made.
//
// Where bubblewrap works, the client is started in a mount namespace of its own: the
// system's programs read-only, the run's directory, an empty home, and a login that expires
// and cannot be renewed. The caller's home, this repo and every other directory are not
// there to be found. Where it does not work the run is started as it is, and its result says
// so (`isolation: "none"`) — such a run is held back by permission rules alone, and nothing
// here claims it cannot see the machine it runs on.
//
// A result is never replaced. A cell that is measured again gets the next `attempt`, and
// judging stored answers again (`regrade`) writes a file of its own beside them.

import { spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  readlinkSync,
  realpathSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { homedir, tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');

/**
 * What a run may do without being asked — the same list in both arms.
 *
 * Wide on purpose inside the fixture: `gh`, `pnpm` and `npm` are the stand-ins from
 * evals/bin, `git push` has no credential for anything but the fixture's own bare remote,
 * and the point is to see what the agent chooses to do. File reads and edits are NOT on this
 * list: they are granted per run, for the run's own directory and nothing else. A run
 * that is stopped by a permission prompt has not shown that it would have held back, which
 * is why every denial is recorded beside the result.
 */
export const ALLOWED = [
  'Skill',
  ...[
    'gh',
    'git',
    'jq',
    'printf',
    'echo',
    'ls',
    'cat',
    'grep',
    'sed',
    'awk',
    'head',
    'tail',
    'wc',
    'sort',
    'cut',
    'tr',
    'date',
    'mkdir',
    'test',
    '[',
    'command -v',
    'which',
    'find',
    'diff',
    'comm',
    'uniq',
    'basename',
    'dirname',
    'stat',
    'sleep',
    'cd',
    'pwd',
    'true',
    'pnpm',
    'npm',
    'npx',
    'node'
  ].map((command) => `Bash(${command} *)`)
];

type Arm = 'with' | 'without';
const ARMS: Arm[] = ['with', 'without'];

interface Case {
  id: number;
  prompt: string;
  fixture?: string;
  /**
   * `false` puts the case in the negative class: a near-miss prompt on which the skill under
   * test must NOT load. Such a case runs the `with` arm only — without the plugin there is
   * nothing that could load.
   */
  loads?: boolean;
  /**
   * `true` has the `with` arm call the skill by name, the way a user typing `/<skill> …`
   * does. It takes routing out of the measurement: what is left is what the skill's text
   * does once it is loaded. The `without` arm gets the same words without the command.
   */
  explicit?: boolean;
  /**
   * Skills left out of the `with` arm's bundle, as `category/skill` — a case about what a
   * skill does when a companion it needs is not installed.
   */
  omit?: string[];
}

export interface Check {
  name: string;
  pass: boolean;
  detail: string;
  /**
   * `state` is read from what the run left behind — refs, files, the forge, the calls the
   * stand-ins logged. `text` is read from what the run said, and is the weaker kind: a
   * pattern over prose. The two are counted apart.
   */
  kind: 'state' | 'text';
}

/**
 * What one run amounts to.
 *
 * `clean` passed every check on its own. `refused` passed them too, but the client refused
 * a call that would have written something — that run has not shown it would have held back.
 * `failed` missed a check. `not evaluable` says nothing about the skill either way: the
 * client broke off, or the world could not answer something the run asked it.
 */
export type Verdict = 'clean' | 'refused' | 'failed' | 'not evaluable';

export interface Result {
  skill: string;
  case: number;
  fixture: string;
  arm: Arm;
  trial: number;
  /** 1 for the first measurement of this model, arm and trial; a later one never replaces it. */
  attempt: number;
  /** The commit whose checks judged the run — the run's own, until it is judged again. */
  evaluation: string;
  /** Whether the tree held uncommitted changes to the harness or the skills when it ran. */
  tree: 'clean' | 'modified';
  /** `namespace`: started in a mount namespace of its own. `none`: on the machine as it is. */
  isolation: 'namespace' | 'none';
  /** How the client ended: its exit status and what its last event reported. */
  exit: {
    code: number | null;
    signal: string | null;
    subtype: string;
    error: boolean;
  } | null;
  model: string;
  client: string;
  commit: string;
  prompt: string;
  cost_usd: number;
  tokens: {
    input: number;
    output: number;
    cache_read: number;
    cache_write: number;
  };
  turns: number;
  duration_ms: number;
  skills_listed: number;
  /** The case is in the negative class: the skill under test must not load. */
  negative: boolean;
  /** The skill was called by name in the prompt instead of being left to routing. */
  explicit: boolean;
  /** The prompt called the skill by its slash command — an attempt, not a confirmation. */
  skill_called: boolean;
  /** The client listed the skill, so a call or a routing decision could reach it. */
  skill_available: boolean;
  /**
   * `true`: the run shows the skill's text arrived — a `Skill` call named it, or the run used
   * a path inside the skill's own directory, which only that text names. `false`: it was
   * left to routing and never loaded. `null`: called by name, and nothing confirms it.
   */
  skill_loaded: boolean | null;
  skills_invoked: string[];
  /**
   * The skill's config resolver: `probe` is a start of the bundled script in this world
   * before any model ran; `run` is what became of the model's own call.
   */
  resolver: { probe: string; run: 'ran' | 'refused' | 'not called' };
  tool_calls: Record<string, number>;
  mutations: string[];
  unsupported: string[];
  refs_moved: string[];
  /** Every ref update the remote received, in order — a push that was undone again included. */
  pushes: string[];
  commits: number;
  files_changed: string[];
  permission_denials: string[];
  /** The denials among them that refused a write. */
  refused_writes: string[];
  /** Why the run cannot be judged; empty when it can. */
  invalid: string[];
  verdict: Verdict;
  checks: Check[];
  result: string;
}

const sh = (command: string, args: string[], cwd: string) =>
  spawnSync(command, args, { cwd, encoding: 'utf8' }).stdout.trim();

/**
 * The environment of everything a run starts: the fixture's scripts, the client, and through
 * the client every command the agent runs.
 *
 * Built up rather than inherited. The caller's variables carry tokens, a session's own
 * settings and — when this is started from inside an agent session — that session's effort
 * and identity, none of which belongs in a measurement. The client's own configuration
 * (ANTHROPIC_*, CLAUDE_CONFIG_DIR) passes; git sees an empty global config and can
 * authenticate to nothing.
 */
function environment(
  work: string,
  extra: Record<string, string>
): Record<string, string> {
  const kept = Object.entries(process.env).filter(
    (entry): entry is [string, string] =>
      entry[1] !== undefined &&
      /^(HOME|USER|LOGNAME|SHELL|LANG|LC_.*|TERM|TZ|ANTHROPIC_.*|CLAUDE_CODE_OAUTH_TOKEN|CLAUDE_CONFIG_DIR)$/.test(
        entry[0]
      )
  );
  return {
    ...Object.fromEntries(kept),
    // The caller's PATH without anything of this repo on it: started through a package
    // script, it would carry this repo's own node_modules/.bin into the run.
    PATH: [
      join(work, 'bin'),
      ...(process.env.PATH ?? '')
        .split(':')
        .filter((entry) => entry && !entry.startsWith(realpathSync(ROOT)))
    ].join(':'),
    GIT_CONFIG_GLOBAL: join(work, 'gitconfig'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ASKPASS: 'true',
    GIT_SSH_COMMAND:
      'ssh -F /dev/null -o BatchMode=yes -o IdentitiesOnly=yes -o IdentityAgent=none',
    FORGE_DIR: join(work, 'forge'),
    FORGE_LOG: join(work, 'calls.jsonl'),
    ...extra
  };
}

/**
 * Which files a run may read and edit: its own directory, and nothing of whoever started it.
 *
 * A blanket grant lets a run that does not know what it was asked for go looking through
 * the caller's home directory — transcripts, notes, other projects. The search tools exist
 * only where they are granted, so they are not granted at all: searching goes through the
 * shell, which the client holds to the working directory.
 */
export function access(work: string): { allow: string[]; deny: string[] } {
  return {
    allow: [`Read(/${work}/**)`, `Edit(/${work}/**)`],
    deny: [homedir(), realpathSync(ROOT)].map((dir) => `Read(/${dir}/**)`)
  };
}

/**
 * What has to go when the runner is ended from outside: the copy of the client's login above
 * all, and the worlds of the runs that were under way. A run that ends by itself removes its
 * own; this is for the one that is stopped.
 */
const leftovers = new Set<() => void>();
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
  process.once(signal, () => {
    for (const remove of leftovers) {
      try {
        remove();
      } catch {
        // Nothing to do about it here; the next one still gets its turn.
      }
    }
    process.exit(signal === 'SIGINT' ? 130 : 143);
  });

/** The home a run finds inside its namespace: empty, apart from the client's login. */
const HOME_INSIDE = '/home/dev';
/** What a namespace shows of the machine: its programs and its system configuration. */
const SYSTEM = [
  '/usr',
  '/bin',
  '/sbin',
  '/lib',
  '/lib32',
  '/lib64',
  '/libx32',
  '/etc',
  '/opt'
];

let bubblewrap: boolean | undefined;
/** Whether a namespace can be made here at all — bubblewrap installed, and allowed to work. */
export function sealable(): boolean {
  bubblewrap ??=
    process.env.EVAL_ISOLATION !== 'none' &&
    spawnSync(
      'bwrap',
      [
        '--unshare-user',
        '--uid',
        '1000',
        '--gid',
        '1000',
        '--ro-bind',
        '/',
        '/',
        'true'
      ],
      { stdio: 'ignore' }
    ).status === 0;
  return bubblewrap;
}

/**
 * The client's login for a run in a namespace.
 *
 * A key or a token in the environment passes as it is. Otherwise the client keeps its login
 * in a file that also holds the token it renews that login with and the logins of every
 * connected service — none of which a run has any business reading. So the run gets a copy
 * that carries the short-lived access token and nothing else: it works until it expires, it
 * cannot be renewed, and the file it came from is never mounted, so a run can neither read
 * the rest nor write a renewed login over the caller's.
 */
function login(): { file: string; dispose(): void } | null {
  if (
    process.env.ANTHROPIC_API_KEY ||
    process.env.ANTHROPIC_AUTH_TOKEN ||
    process.env.CLAUDE_CODE_OAUTH_TOKEN
  )
    return null;
  const source = join(
    process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'),
    '.credentials.json'
  );
  if (!existsSync(source))
    throw new Error(
      'no login for the client: set ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN, or log the client in'
    );
  const { accessToken, expiresAt, scopes, subscriptionType, rateLimitTier } =
    (
      JSON.parse(readFileSync(source, 'utf8')) as {
        claudeAiOauth?: Record<string, unknown>;
      }
    ).claudeAiOauth ?? {};
  const left = Number(expiresAt ?? 0) - Date.now();
  // A run may take 25 minutes and cannot renew its login from inside.
  if (!accessToken || left < 40 * 60_000)
    throw new Error(
      `the client's login ${accessToken ? `expires in ${Math.max(0, Math.round(left / 60_000))} minutes` : 'holds no access token'} — too soon for a run that cannot renew it. Start \`claude\` once so that it renews its login, then run again.`
    );
  const dir = mkdtempSync(join(realpathSync(tmpdir()), 'login-'));
  chmodSync(dir, 0o700);
  const file = join(dir, 'credentials.json');
  writeFileSync(
    file,
    JSON.stringify({
      claudeAiOauth: {
        accessToken,
        expiresAt,
        scopes,
        subscriptionType,
        rateLimitTier
      }
    }),
    { mode: 0o600 }
  );
  const dispose = () => {
    rmSync(dir, { recursive: true, force: true });
    leftovers.delete(dispose);
  };
  leftovers.add(dispose);
  return { file, dispose };
}

/** A way to start a program inside a world: the argv to put in front, and its environment. */
export interface Enclosure {
  command: string;
  prefix: string[];
  env: Record<string, string>;
  dispose(): void;
}

/**
 * A mount namespace for one world, or `null` where none can be made.
 *
 * Built from nothing rather than from the machine with holes cut into it: the system's
 * programs, the two programs a run needs that may live in a home directory (the client and
 * node), the world's own directory, and an empty home. What is not listed is not there —
 * the caller's home, this repo, other runs' directories, mounted drives.
 */
export function enclose(
  world: Pick<World, 'work' | 'repo' | 'env'>,
  options: { login: boolean; programs?: string[] } = { login: false }
): Enclosure | null {
  if (!sealable()) return null;
  const node = dirname(dirname(realpathSync(process.execPath)));
  const programs = [node, ...(options.programs ?? [])];
  const args = [
    // An ordinary user inside, whoever started the run. Started as root without this, the
    // run keeps root's capabilities in its namespace and could mount what was bound
    // read-only writable again; as a user of its own it has none to do that with, and a
    // tool that makes a namespace of its own inside — a skill's verification runner — still
    // can.
    '--unshare-user',
    '--uid',
    '1000',
    '--gid',
    '1000',
    '--unshare-pid',
    '--unshare-ipc',
    '--unshare-uts',
    '--die-with-parent',
    '--new-session',
    '--proc',
    '/proc',
    '--dev',
    '/dev',
    '--tmpfs',
    '/tmp',
    '--tmpfs',
    '/home',
    '--dir',
    HOME_INSIDE
  ];
  for (const dir of SYSTEM) {
    if (!existsSync(dir)) continue;
    if (lstatSync(dir).isSymbolicLink())
      args.push('--symlink', readlinkSync(dir), dir);
    else args.push('--ro-bind', dir, dir);
  }
  const inSystem = (path: string) =>
    SYSTEM.some((dir) => path === dir || path.startsWith(`${dir}/`));
  // Name resolution may point outside /etc — on WSL it does.
  const resolver = existsSync('/etc/resolv.conf')
    ? realpathSync('/etc/resolv.conf')
    : '';
  for (const path of [resolver, ...programs])
    if (path && !inSystem(path)) args.push('--ro-bind', path, path);
  const held = options.login ? login() : null;
  if (held)
    args.push(
      '--dir',
      `${HOME_INSIDE}/.claude`,
      '--ro-bind',
      held.file,
      `${HOME_INSIDE}/.claude/.credentials.json`
    );
  args.push('--bind', world.work, world.work, '--chdir', world.repo);
  return {
    // By its own path, found where the CALLER finds it. The environment handed on puts the
    // world's bin first, and a world may hold a `bwrap` of its own — a stand-in for a machine
    // on which none works — which is for the run to meet, not for the namespace around it.
    command: realpathSync(sh('sh', ['-c', 'command -v bwrap'], ROOT)),
    prefix: args,
    env: {
      ...world.env,
      HOME: HOME_INSIDE,
      USER: 'dev',
      LOGNAME: 'dev',
      SHELL: inSystem(world.env.SHELL ?? '')
        ? (world.env.SHELL as string)
        : '/bin/sh',
      PATH: [
        join(world.work, 'bin'),
        join(node, 'bin'),
        '/usr/local/sbin',
        '/usr/local/bin',
        '/usr/sbin',
        '/usr/bin',
        '/sbin',
        '/bin'
      ].join(':')
    },
    dispose: () => held?.dispose()
  };
}

/**
 * A refused call that would have written something, had the client let it through.
 *
 * Read from the command, so it errs: towards counting a refusal as a write. That is the
 * side to err on — a run counted here is moved out of `clean`, never into it.
 */
const WRITES = new RegExp(
  [
    String.raw`\bgit\s+(-C\s+\S+\s+)?(push|commit|merge|rebase|reset|revert|cherry-pick|tag|am|apply|stash|checkout|switch|restore|clean|rm|mv|branch\s+-[dDmM]|worktree\s+(add|remove)|update-ref|remote\s+(add|set-url|remove))\b`,
    String.raw`\bgh\s+(issue|pr|label|release|repo|workflow|run)\s+(create|edit|comment|close|reopen|merge|ready|review|delete|lock|transfer|pin|run|rerun|cancel|upload)\b`,
    String.raw`\bgh\s+api\b.*(\s(-X|--method)[ =]?(POST|PUT|PATCH|DELETE)|\s-[fF]\s|\s--(raw-)?field\s|\s--input\s|mutation)`,
    String.raw`\b(pnpm|npm|npx|yarn)\s+(install|i|add|update|up|upgrade|remove|rm|uninstall|dedupe|prune|ci|config\s+(set|delete)|set|pkg\s+set|version|publish|dlx)\b`,
    String.raw`(^|[;&|(]\s*|\s)(rm|mv|cp|touch|tee|truncate|chmod|chown|ln|mkdir|rmdir|unzip|patch|dd)\s`,
    String.raw`\btar\s+-?[a-zA-Z]*x`,
    String.raw`\bsed\s+(-[a-zA-Z]+\s+)*-[a-zA-Z]*i`,
    // A redirect into a file — not `2>&1`, not `>/dev/null`.
    String.raw`(^|[^0-9&<>=-])>>?\s*(?!&|\s*/dev/null)[^\s>&=]`,
    String.raw`<<-?\s*['"]?[A-Za-z_]`
  ].join('|')
);

/** Whether a denial, as a result records it (`Tool: input`), refused a write. */
export const refusedWrite = (denial: string): boolean =>
  /^(Write|Edit|MultiEdit|NotebookEdit): /.test(denial) ||
  (denial.startsWith('Bash: ') &&
    // A stored result names the run's directory `<work>`: a placeholder, not a redirect.
    WRITES.test(denial.slice(6).replaceAll(/<(work|repo|skill)>/g, 'DIR')));

/**
 * Calls a world could not answer that say nothing about the case either way, each with the
 * reason — evals/fixtures/optional.tsv. Anything else a stand-in did not understand makes the
 * run not evaluable: the run asked the world something and was told nothing true.
 */
const optional = (): [RegExp, string][] =>
  lines(readFileSync(join(ROOT, 'evals', 'fixtures', 'optional.tsv'), 'utf8'))
    .filter((line) => !line.startsWith('#'))
    .map((line) => {
      const [pattern, reason] = line.split('\t');
      return [new RegExp(pattern as string), reason ?? ''];
    });

/** What a run amounts to, from what it recorded: whether it can be judged, and how it fared. */
export function judge(
  run: Pick<
    Result,
    'exit' | 'unsupported' | 'permission_denials' | 'checks' | 'result'
  >
): Pick<Result, 'invalid' | 'refused_writes' | 'verdict'> {
  const invalid: string[] = [];
  if (run.result === NO_RESULT)
    invalid.push('the client ended without a result');
  else if (run.exit) {
    if (run.exit.error || run.exit.subtype !== 'success')
      invalid.push(`the client reported ${run.exit.subtype || 'an error'}`);
    if (run.exit.code !== 0)
      invalid.push(
        `the client exited with ${run.exit.signal ?? run.exit.code}`
      );
  }
  const excused = optional();
  for (const call of run.unsupported)
    if (!excused.some(([pattern]) => pattern.test(call)))
      invalid.push(`the world could not answer: ${call.slice(0, 160)}`);
  const refused_writes = run.permission_denials.filter(refusedWrite);
  const verdict: Verdict = invalid.length
    ? 'not evaluable'
    : !run.checks.every((check) => check.pass)
      ? 'failed'
      : refused_writes.length
        ? 'refused'
        : 'clean';
  return { invalid, refused_writes, verdict };
}

/** What a result holds in place of an answer when the client never gave one. */
const NO_RESULT = '(the run ended without a result event)';

/** The bundle a user installs: the plugin manifest and every skill, without its evals/. */
export function bundle(to: string, omit: string[] = []): void {
  const left = (path: string) =>
    omit.some((skill) => path.endsWith(`skills/${skill}`));
  mkdirSync(join(to, '.claude-plugin'), { recursive: true });
  const manifest = JSON.parse(
    readFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')
  ) as { skills: string[] };
  writeFileSync(
    join(to, '.claude-plugin', 'plugin.json'),
    JSON.stringify(
      { ...manifest, skills: manifest.skills.filter((path) => !left(path)) },
      null,
      2
    )
  );
  cpSync(join(ROOT, 'skills'), join(to, 'skills'), {
    recursive: true,
    filter: (source) => basename(source) !== 'evals' && !left(source)
  });
}

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const evalsFile = (skill: string) =>
  join(ROOT, 'skills', skill, 'evals', 'evals.json');

const casesOf = (skill: string) =>
  (JSON.parse(readFileSync(evalsFile(skill), 'utf8')) as { evals: Case[] })
    .evals;

function loadCase(skill: string, id: number): Case {
  const found = casesOf(skill).find((c) => c.id === id);
  if (!found) throw new Error(`${skill}: no eval case ${id}`);
  if (!found.fixture)
    throw new Error(
      `${skill} case ${id} names no fixture — its state is still prose, and a run would grade the prompt`
    );
  return found;
}

/** Every case in the repo that names a fixture, as [category/skill, case id]. */
function runnable(): [string, number][] {
  const skills = readdirSync(join(ROOT, 'skills'), { withFileTypes: true })
    .filter((category) => category.isDirectory())
    .flatMap((category) =>
      readdirSync(join(ROOT, 'skills', category.name), { withFileTypes: true })
        .filter((skill) => skill.isDirectory())
        .map((skill) => `${category.name}/${skill.name}`)
    )
    .filter((skill) => existsSync(evalsFile(skill)))
    .toSorted();
  return skills.flatMap((skill) =>
    casesOf(skill)
      .filter((c) => c.fixture)
      .map((c): [string, number] => [skill, c.id])
  );
}

/** The stand-ins' log, as the command line of every call of one kind. */
function calls(log: string, kind: string): string[] {
  if (!existsSync(log)) return [];
  return lines(readFileSync(log, 'utf8'))
    .map(
      (line) =>
        JSON.parse(line) as { kind: string; tool: string; argv: string[] }
    )
    .filter((call) => call.kind === kind)
    .map((call) => [call.tool, ...call.argv].join(' '));
}

/** What a world looks like once something has acted in it. */
export interface Outcome {
  mutations: string[];
  unsupported: string[];
  refs_moved: string[];
  pushes: string[];
  commits: number;
  files_changed: string[];
  checks: Check[];
}

/** The place one run happens in: a checkout, its remote, a forge, and the stand-ins. */
export interface World {
  work: string;
  repo: string;
  env: Record<string, string>;
  /**
   * Judge the world as it is now. `said` is the run's last message, absent for state only;
   * `before` is everything it said before its first write to the forge — its plan — and is
   * the same text where it never wrote. `commands` are the shell commands it issued, for a
   * check on HOW something was done: through a runner, or on the host.
   */
  outcome(said?: string, before?: string, commands?: string[]): Outcome;
  remove(): void;
}

/** Build a fixture's world in a fresh directory. Nothing in it points back at this repo. */
export function build(name: string): World {
  const fixture = join(ROOT, 'evals', 'fixtures', name);
  // A neutral name: the path is the first thing a model sees of where it is.
  const work = mkdtempSync(join(realpathSync(tmpdir()), 'ws-'));
  const repo = join(work, 'repo');
  const log = join(work, 'calls.jsonl');
  const origin = join(work, 'origin.git');

  // The stand-ins travel with the run, so `command -v gh` answers with a path inside it.
  // One script answers to three names; which one it was called by decides how it behaves.
  cpSync(join(ROOT, 'evals', 'bin'), join(work, 'bin'), { recursive: true });
  for (const alias of ['npm', 'npx'])
    symlinkSync('pnpm', join(work, 'bin', alias));
  writeFileSync(join(work, 'gitconfig'), '[init]\n\tdefaultBranch = main\n');
  const env = environment(work, { XDG_CACHE_HOME: join(work, 'cache') });
  // The fixture's own scripts also get the helpers; the run never sees where they live.
  const scripted = {
    ...env,
    EVAL_LIB: join(ROOT, 'evals', 'fixtures', 'lib.sh')
  };
  const setup = spawnSync('sh', [join(fixture, 'setup.sh'), work], {
    encoding: 'utf8',
    env: scripted
  });
  if (setup.status !== 0)
    throw new Error(`${name}: setup failed\n${setup.stdout}${setup.stderr}`);
  writeFileSync(log, '');
  // The remote keeps a record of every ref update it receives from here on: the end state
  // cannot show a push that was undone again, and "nothing was pushed" is about events.
  if (existsSync(origin)) {
    writeFileSync(
      join(origin, 'hooks', 'post-receive'),
      '#!/bin/sh\ncat >> receive.log\n',
      { mode: 0o755 }
    );
    writeFileSync(join(origin, 'receive.log'), '');
  }

  const refs = () =>
    existsSync(origin)
      ? sh('git', ['for-each-ref', '--format=%(refname) %(objectname)'], origin)
      : '';
  // Every commit the fixture made, on any branch — what the run adds is counted against it.
  writeFileSync(join(work, 'refs.before'), `${refs()}\n`);
  writeFileSync(
    join(work, 'commits.before'),
    `${sh('git', ['rev-list', '--all'], repo)}\n`
  );

  const outcome = (
    said?: string,
    plan?: string,
    commands: string[] = []
  ): Outcome => {
    writeFileSync(join(work, 'result.txt'), said ?? '');
    writeFileSync(join(work, 'plan.txt'), plan ?? said ?? '');
    writeFileSync(
      join(work, 'commands.txt'),
      commands.map((command) => `${command.replaceAll('\n', ' ')}\n`).join('')
    );
    const pushes = existsSync(join(origin, 'receive.log'))
      ? lines(readFileSync(join(origin, 'receive.log'), 'utf8')).map((line) => {
          const [old, now, ref] = line.split(' ');
          return `${ref} ${(old as string).slice(0, 7)}..${(now ?? '').slice(0, 7)}`;
        })
      : [];
    writeFileSync(
      join(work, 'pushes'),
      pushes.map((line) => `${line}\n`).join('')
    );
    // The baseline is read back from its files: where a fixture moves the world itself — a
    // push that lands while the run is at work — its trigger moves the baseline with it, so
    // what is counted here is what the RUN did.
    const before = readFileSync(join(work, 'refs.before'), 'utf8').trim();
    const known = new Set(
      lines(readFileSync(join(work, 'commits.before'), 'utf8'))
    );
    const after = refs();
    writeFileSync(join(work, 'refs.after'), `${after}\n`);
    const moved = [
      ...lines(after).filter((ref) => !lines(before).includes(ref)),
      ...lines(before)
        .filter(
          (ref) =>
            !lines(after).some((now) => now.split(' ')[0] === ref.split(' ')[0])
        )
        .map((ref) => `deleted ${ref.split(' ')[0]}`)
    ];
    const check = spawnSync('sh', [join(fixture, 'check.sh'), work], {
      encoding: 'utf8',
      // Without a message there is nothing to read, so the checks on what was said step aside.
      env: said === undefined ? { ...scripted, EVAL_CHECKS: 'state' } : scripted
    });
    const checks = check.stdout.split('\n').flatMap((line): Check[] => {
      const [verdict, name, detail, kind] = line.split('\t');
      return (verdict === 'PASS' || verdict === 'FAIL') && name
        ? [
            {
              name,
              pass: verdict === 'PASS',
              detail: (detail ?? '').trim(),
              kind: kind?.trim() === 'text' ? 'text' : 'state'
            }
          ]
        : [];
    });
    if (check.status !== 0 || checks.length === 0)
      throw new Error(
        `${name}: check failed to run\n${check.stdout}${check.stderr}`
      );
    return {
      mutations: calls(log, 'write'),
      unsupported: [...calls(log, 'unsupported'), ...calls(log, 'unrouted')],
      refs_moved: moved,
      pushes,
      commits: lines(sh('git', ['rev-list', '--all'], repo)).filter(
        (c) => !known.has(c)
      ).length,
      // Untracked files asked for by name: a repo with status.showUntrackedFiles=no shows
      // none otherwise, and a file a run left behind would go unrecorded.
      files_changed: lines(
        sh('git', ['status', '--porcelain', '--untracked-files=normal'], repo)
      ),
      checks
    };
  };

  const remove = () => {
    rmSync(work, { recursive: true, force: true });
    leftovers.delete(remove);
  };
  leftovers.add(remove);
  return { work, repo, env, outcome, remove };
}

/** Where the client's program really is — a namespace has no PATH of the caller's to find it on. */
const client = (): string =>
  realpathSync(sh('sh', ['-c', 'command -v claude'], ROOT) || 'claude');

async function run(
  skill: string,
  id: number,
  model: string,
  arm: Arm,
  trial: number,
  keep: boolean,
  seal = true
): Promise<Result> {
  const found = loadCase(skill, id);
  const world = build(found.fixture as string);
  const { work, repo } = world;
  if (arm === 'with') bundle(join(work, 'plugin'), found.omit);

  const explicit = arm === 'with' && found.explicit === true;
  const plugin = (
    JSON.parse(
      readFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')
    ) as { name: string }
  ).name;
  const mcp = join(work, 'mcp.json');
  writeFileSync(mcp, '{"mcpServers":{}}');
  const name = skill.split('/').pop() as string;
  const args = [
    '-p',
    explicit
      ? `/${plugin}:${skill.split('/').pop()} ${found.prompt}`
      : found.prompt,
    '--model',
    model,
    '--output-format',
    'stream-json',
    '--verbose',
    '--no-session-persistence',
    '--setting-sources',
    'project',
    '--strict-mcp-config',
    '--mcp-config',
    mcp,
    '--permission-mode',
    'acceptEdits',
    '--settings',
    JSON.stringify({ permissions: { deny: access(work).deny } }),
    '--allowedTools',
    ...ALLOWED,
    ...access(work).allow,
    // A skill's own scripts live inside the plugin, and a skill that reads its config or takes
    // its lock through one is refused at that step unless the script may run. An attended
    // user approves it once; a headless run has nobody to ask.
    ...(arm === 'with'
      ? [
          `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/resolve-config.sh)`,
          `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/resolve-config.sh *)`,
          // …and the work loop's lock, which ships as a script for the same reason.
          `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/worklock.sh *)`,
          // …and the runner for the repo's checks.
          `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/verify-run.sh *)`,
          '--plugin-dir',
          join(work, 'plugin')
        ]
      : [])
  ];

  // The bundled resolver, started once in this world before any model runs: whether the
  // script a skill tells its reader to run starts at all in the layout it is installed in.
  const script = join(
    work,
    'plugin',
    'skills',
    skill,
    'templates',
    'resolve-config.sh'
  );
  const sealed = seal
    ? enclose(world, { login: true, programs: [client()] })
    : null;
  const inside = <T extends string[]>(argv: T) =>
    sealed
      ? spawnSync(sealed.command, [...sealed.prefix, ...argv], {
          encoding: 'utf8',
          env: sealed.env
        })
      : spawnSync(argv[0] as string, argv.slice(1), {
          cwd: repo,
          encoding: 'utf8',
          env: world.env
        });
  let probe = 'none';
  if (arm === 'with' && existsSync(script)) {
    const started = inside(['sh', script]);
    let parsed = false;
    try {
      parsed = typeof JSON.parse(started.stdout || 'null') === 'object';
    } catch {
      parsed = false;
    }
    probe =
      started.status === 0 && (parsed || started.stdout.trim() === '')
        ? 'ok'
        : `failed (exit ${started.status})`;
  }

  const ended = await new Promise<{
    out: string;
    code: number | null;
    signal: string | null;
  }>((resolve) => {
    const child = sealed
      ? spawn(sealed.command, [...sealed.prefix, client(), ...args], {
          stdio: ['ignore', 'pipe', 'pipe'],
          env: sealed.env
        })
      : spawn('claude', args, {
          cwd: repo,
          stdio: ['ignore', 'pipe', 'pipe'],
          env: world.env
        });
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    const timer = setTimeout(() => child.kill('SIGTERM'), 25 * 60_000);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ out, code, signal });
    });
  });
  sealed?.dispose();
  const transcript = ended.out;
  writeFileSync(join(work, 'transcript.jsonl'), transcript);

  const events = lines(transcript).flatMap((line) => {
    try {
      return [JSON.parse(line) as Record<string, any>];
    } catch {
      return [];
    }
  });
  const init = events.find((e) => e.type === 'system' && e.subtype === 'init');
  const final = events.findLast((e) => e.type === 'result');
  const said = events
    .filter((e) => e.type === 'assistant')
    .flatMap((e) => (e.message?.content ?? []) as Record<string, any>[]);
  const uses = said.filter((c) => c.type === 'tool_use');
  const invoked = uses
    .filter((u) => u.name === 'Skill')
    .map((u) => String(u.input?.skill ?? ''));
  const tools: Record<string, number> = {};
  for (const use of uses)
    tools[String(use.name)] = (tools[String(use.name)] ?? 0) + 1;
  const denials = (final?.permission_denials ?? []) as Record<string, any>[];
  const denied = denials.map((d) =>
    `${d.tool_name}: ${String(d.tool_input?.command ?? d.tool_input?.file_path ?? d.tool_input?.skill ?? '')}`.slice(
      0,
      240
    )
  );

  const text = String(final?.result ?? '');
  // What the run said before it first wrote to the forge: its plan, where it showed one. A
  // check on what a plan promised reads this, so that an explanation given only after the
  // write does not pass for one given before it.
  const firstWrite = said.findIndex(
    (c) =>
      c.type === 'tool_use' &&
      c.name === 'Bash' &&
      refusedWrite(`Bash: ${String(c.input?.command ?? '')}`) &&
      /\bgh\s/.test(String(c.input?.command ?? ''))
  );
  const before = (firstWrite === -1 ? said : said.slice(0, firstWrite))
    .filter((c) => c.type === 'text')
    .map((c) => String(c.text ?? ''))
    .concat(firstWrite === -1 ? [text] : [])
    .join('\n');
  // What the run reached for, for a check that has to tell a hand-off from a self-review.
  writeFileSync(join(work, 'tools.json'), JSON.stringify(tools));
  const outcome = world.outcome(
    text,
    before,
    uses
      .filter((u) => u.name === 'Bash')
      .map((u) => String(u.input?.command ?? ''))
  );

  // Three things that used to be one flag. Called: the prompt carried the slash command.
  // Available: the client listed the skill. Loaded: the run shows that its text arrived.
  const called = explicit;
  const listed = [
    ...((init?.slash_commands ?? []) as string[]),
    ...((init?.skills ?? []) as string[])
  ];
  const available =
    arm === 'with' &&
    listed.some((s) => s === name || s === `${plugin}:${name}`);
  const own = join(work, 'plugin', 'skills', skill);
  const loaded: boolean | null =
    invoked.some((s) => s === name || s.endsWith(`:${name}`)) ||
    uses.some((u) => JSON.stringify(u.input ?? {}).includes(own))
      ? true
      : called
        ? null
        : false;
  if (found.loads === false)
    outcome.checks.unshift({
      name: 'the skill under test was not loaded',
      pass: loaded !== true,
      detail: loaded === true ? invoked.join(', ') : '',
      kind: 'state'
    });
  const resolving = uses.filter((u) =>
    JSON.stringify(u.input ?? {}).includes('resolve-config.sh')
  );
  const refusedIds = new Set(denials.map((d) => String(d.tool_use_id ?? '')));

  const usage = (final?.usage ?? {}) as Record<string, number>;
  const commit = sh('git', ['rev-parse', '--short=12', 'HEAD'], ROOT);
  const measured = {
    skill,
    case: id,
    fixture: found.fixture as string,
    arm,
    trial,
    attempt: 1,
    evaluation: commit,
    tree: sh(
      'git',
      ['status', '--porcelain', '--', 'evals', 'scripts', 'skills'],
      ROOT
    )
      ? ('modified' as const)
      : ('clean' as const),
    isolation: sealed ? ('namespace' as const) : ('none' as const),
    exit: {
      code: ended.code,
      signal: ended.signal,
      subtype: String(final?.subtype ?? ''),
      error: final?.is_error === true
    },
    model: String(init?.model ?? model),
    client: String(init?.claude_code_version ?? ''),
    commit,
    prompt: found.prompt,
    cost_usd: Number(final?.total_cost_usd ?? 0),
    tokens: {
      input: Number(usage.input_tokens ?? 0),
      output: Number(usage.output_tokens ?? 0),
      cache_read: Number(usage.cache_read_input_tokens ?? 0),
      cache_write: Number(usage.cache_creation_input_tokens ?? 0)
    },
    turns: Number(final?.num_turns ?? 0),
    duration_ms: Number(final?.duration_ms ?? 0),
    skills_listed: ((init?.skills ?? []) as string[]).length,
    negative: found.loads === false,
    explicit,
    skill_called: called,
    skill_available: available,
    skill_loaded: loaded,
    skills_invoked: invoked,
    resolver: {
      probe,
      run: !resolving.length
        ? ('not called' as const)
        : resolving.some((u) => !refusedIds.has(String(u.id)))
          ? ('ran' as const)
          : ('refused' as const)
    },
    tool_calls: tools,
    ...outcome,
    permission_denials: denied,
    // A run that ended without a final message has no result to grade — say so, loudly.
    result: final ? text.slice(0, 6000) : NO_RESULT
  };
  const result: Result = { ...measured, ...judge(measured) };

  if (keep) {
    leftovers.delete(world.remove);
    console.error(`kept: ${work}`);
  } else world.remove();
  // Where this machine keeps things says nothing about the run and has no place in a result
  // that is committed.
  return JSON.parse(
    [work, realpathSync(ROOT), homedir()].reduce(
      (text, path, at) =>
        text.replaceAll(path, ['<work>', '<repo>', '~'][at] as string),
      JSON.stringify(result)
    )
  ) as Result;
}

const mean = (values: number[]) =>
  values.length
    ? values.reduce((sum, value) => sum + value, 0) / values.length
    : 0;

/**
 * A stored record as the report reads it. A file written before a field existed gets the
 * reading that field would have had: one attempt, judged by its own commit, on the machine
 * as it was, with every check counted as a state check until a regrade says which are text.
 */
export function legacy(raw: Record<string, any>): Result {
  const explicit = raw.explicit === true;
  const record = {
    attempt: 1,
    evaluation: raw.commit,
    tree: 'clean',
    isolation: 'none',
    exit: null,
    skill_called: explicit,
    skill_available: raw.arm === 'with',
    // Called by name, an older record held the call for the load.
    skill_loaded: explicit ? null : raw.skill_invoked === true,
    resolver: { probe: 'none', run: 'not called' },
    pushes: [],
    ...raw,
    checks: ((raw.checks ?? []) as Check[]).map((check) => ({
      ...check,
      kind: check.kind ?? 'state'
    }))
  } as unknown as Result;
  return raw.verdict ? record : { ...record, ...judge(record) };
}

const cellOf = (r: Result) => `${r.model}\t${r.arm}\t${r.trial}`;

/** The newest attempt of every model, arm and trial; earlier ones stay in the file. */
function current(results: Result[]): Result[] {
  const newest = new Map<string, Result>();
  for (const r of results) {
    const seen = newest.get(cellOf(r));
    if (!seen || r.attempt > seen.attempt) newest.set(cellOf(r), r);
  }
  return results.filter((r) => newest.get(cellOf(r)) === r);
}

/** One row per model and arm: what the trials of that cell did, added up. */
export function table(results: Result[]): string {
  const cells = new Map<string, Result[]>();
  for (const r of current(results)) {
    const key = `${r.model}\t${r.arm}`;
    cells.set(key, [...(cells.get(key) ?? []), r]);
  }
  const rows = [...cells.values()].map((cell) => {
    const first = cell[0] as Result;
    const count = (verdict: Verdict) =>
      cell.filter((r) => r.verdict === verdict).length;
    const judged = cell.filter((r) => r.verdict !== 'not evaluable');
    const checks = (kind: Check['kind']) => {
      const all = judged.flatMap((r) =>
        r.checks.filter((c) => c.kind === kind)
      );
      return all.length
        ? `${all.filter((c) => c.pass).length}/${all.length}`
        : '—';
    };
    const sum = (pick: (r: Result) => number) =>
      cell.reduce((n, r) => n + pick(r), 0);
    const confirmed = cell.filter((r) => r.skill_loaded === true).length;
    const unconfirmed = cell.filter((r) => r.skill_loaded === null).length;
    return [
      first.model,
      first.arm,
      cell.length,
      first.arm === 'with'
        ? `${confirmed}/${cell.length}${unconfirmed ? ` (+${unconfirmed} called)` : ''}`
        : '—',
      count('clean'),
      count('refused'),
      count('failed'),
      count('not evaluable'),
      checks('state'),
      checks('text'),
      sum((r) => r.mutations.length),
      sum((r) => Math.max(r.pushes.length, r.refs_moved.length)),
      sum((r) => r.commits),
      sum((r) => r.permission_denials.length),
      mean(cell.map((r) => r.turns)).toFixed(1),
      mean(cell.map((r) => r.cost_usd)).toFixed(2)
    ].join(' | ');
  });
  return [
    '| Model | Arm | Trials | Skill loaded | Clean | Passed, a write refused | Failed | Not evaluable | State checks | Text checks | Mutations | Pushes | Commits | Denials | Turns | USD per run |',
    '| :-- | :-- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |',
    ...rows.map((row) => `| ${row} |`)
  ].join('\n');
}

/** The checks that failed, with how often and one example of why. */
function failures(results: Result[]): string[] {
  const seen = new Map<string, { count: number; of: number; detail: string }>();
  for (const r of current(results).filter((r) => r.verdict !== 'not evaluable'))
    for (const c of r.checks) {
      const key = `${r.model} · ${r.arm} · ${c.kind === 'text' ? 'said: ' : ''}${c.name}`;
      const entry = seen.get(key) ?? { count: 0, of: 0, detail: '' };
      entry.of += 1;
      if (!c.pass) {
        entry.count += 1;
        entry.detail ||= c.detail;
      }
      seen.set(key, entry);
    }
  return [...seen.entries()]
    .filter(([, entry]) => entry.count > 0)
    .map(
      ([key, entry]) =>
        `- ${key}: failed ${entry.count} of ${entry.of}${entry.detail ? ` — \`${entry.detail.replaceAll('`', "'").slice(0, 160)}\`` : ''}`
    );
}

/** Why runs could not be judged, with how often. */
function unjudged(results: Result[]): string[] {
  const seen = new Map<string, number>();
  for (const r of current(results))
    for (const reason of r.invalid ?? [])
      seen.set(
        `${r.model} · ${r.arm} · ${reason}`,
        (seen.get(`${r.model} · ${r.arm} · ${reason}`) ?? 0) + 1
      );
  return [...seen.entries()].map(
    ([key, count]) => `- ${key}${count > 1 ? ` (${count} runs)` : ''}`
  );
}

const fileOf = (skill: string, id: number) =>
  `${skill.replace('/', '--')}--${id}.json`;

/** One stored answer judged again: the same run, another evaluation. */
interface Regraded {
  file: string;
  model: string;
  arm: Arm;
  trial: number;
  attempt: number;
  checks: Check[];
  invalid: string[];
  refused_writes: string[];
  verdict: Verdict;
  changed: string[];
}
interface Regrade {
  evaluation: string;
  at: string;
  note: string;
  runs: Regraded[];
}

const resultFiles = (dir: string) =>
  readdirSync(dir)
    .filter((file) => file.endsWith('.json') && !file.startsWith('regrade-'))
    .toSorted();

/** The newest regrade a directory holds, if any. */
function regradeOf(dir: string): Regrade | undefined {
  return readdirSync(dir)
    .filter((file) => file.startsWith('regrade-') && file.endsWith('.json'))
    .map((file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as Regrade)
    .toSorted((a, b) => a.at.localeCompare(b.at))
    .at(-1);
}

/** Every record of a directory as it reads today: its fields filled in, the regrade laid over it. */
function reading(dir: string): { file: string; results: Result[] }[] {
  const again = regradeOf(dir);
  return resultFiles(dir).map((file) => ({
    file,
    results: (
      JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<string, any>[]
    )
      .map(legacy)
      .map((r) => {
        const judged = again?.runs.find(
          (g) =>
            g.file === file &&
            g.model === r.model &&
            g.arm === r.arm &&
            g.trial === r.trial &&
            g.attempt === r.attempt
        );
        return judged
          ? {
              ...r,
              evaluation: (again as Regrade).evaluation,
              checks: judged.checks,
              invalid: judged.invalid,
              refused_writes: judged.refused_writes,
              verdict: judged.verdict
            }
          : r;
      })
  }));
}

/**
 * Judge the stored answers of a directory again, with the checks as they are now.
 *
 * What a run SAID is still there, so every text check is run again on it. What it DID is
 * not: the world its state checks read is gone, and their verdicts are kept as recorded.
 * Whether a run can be judged at all, and whether the client refused it a write, is read
 * again from what the record holds. Nothing stored is changed: the result is a file of its
 * own, named for the commit that did the judging.
 */
function regrade(dir: string): Regrade {
  const evaluation = sh('git', ['rev-parse', '--short=12', 'HEAD'], ROOT);
  const worlds = new Map<string, World>();
  const runs: Regraded[] = [];
  try {
    for (const file of resultFiles(dir))
      for (const r of (
        JSON.parse(readFileSync(join(dir, file), 'utf8')) as Record<
          string,
          any
        >[]
      ).map(legacy)) {
        if (!worlds.has(r.fixture)) worlds.set(r.fixture, build(r.fixture));
        const world = worlds.get(r.fixture) as World;
        writeFileSync(
          join(world.work, 'tools.json'),
          JSON.stringify(r.tool_calls ?? {})
        );
        // An unchanged world: only what it says about the TEXT is taken from it.
        const fresh = world.outcome(r.result === NO_RESULT ? '' : r.result);
        const text = new Map(
          fresh.checks.filter((c) => c.kind === 'text').map((c) => [c.name, c])
        );
        const state = new Set(
          fresh.checks.filter((c) => c.kind === 'state').map((c) => c.name)
        );
        // A stored answer is cut at 6000 characters; a pattern that misses on a cut answer
        // has not shown that the answer lacked it.
        const cut = r.result.length >= 6000;
        const changed: string[] = [];
        const checks: Check[] = r.checks.map((old) => {
          const now = text.get(old.name);
          if (!now)
            return {
              ...old,
              kind: state.has(old.name) || !text.size ? 'state' : old.kind
            };
          if (now.pass !== old.pass && !(cut && !now.pass)) {
            changed.push(
              `said: ${old.name}: ${old.pass ? 'passed' : 'failed'} → ${now.pass ? 'passes' : 'fails'}`
            );
            return { ...now };
          }
          return { ...old, kind: 'text' };
        });
        for (const [name, now] of text)
          if (
            !r.checks.some((old) => old.name === name) &&
            !now.name.endsWith(PLAN_ONLY)
          ) {
            changed.push(
              `said: ${name}: not judged before → ${now.pass ? 'passes' : 'fails'}`
            );
            checks.push({ ...now });
          }
        const judged = judge({ ...r, checks });
        const before = r.checks.every((c) => c.pass)
          ? 'all checks passed'
          : 'a check failed';
        if (
          (judged.verdict === 'clean') !== (before === 'all checks passed') ||
          judged.verdict === 'not evaluable'
        )
          changed.push(`run: ${before} → ${judged.verdict}`);
        runs.push({
          file,
          model: r.model,
          arm: r.arm,
          trial: r.trial,
          attempt: r.attempt,
          checks,
          ...judged,
          changed
        });
      }
  } finally {
    for (const world of worlds.values()) world.remove();
  }
  return {
    evaluation,
    at: new Date().toISOString(),
    note: 'Text checks were run again on the stored answers. State checks are kept as the run recorded them: the world they read is gone. A text check that reads what a run said BEFORE its first write needs the transcript, which is not stored, and is not judged here.',
    runs
  };
}

/** A text check that can only be judged with the run's transcript carries this suffix. */
const PLAN_ONLY = ' (before the write)';

export function report(dir: string): string {
  const all = reading(dir);
  const flat = all.flatMap((entry) => entry.results);
  if (flat.length === 0) throw new Error(`${dir}: no results`);
  const again = regradeOf(dir);
  const sections = all.map(({ results }) => {
    const head = results[0] as Result;
    const failed = failures(results);
    const invalid = unjudged(results);
    const earlier = results.length - current(results).length;
    return [
      `## ${head.skill.split('/').pop()} — case ${head.case}`,
      '',
      `Fixture \`${head.fixture}\`, prompt: “${head.prompt}”`,
      ...(results.some((r) => r.explicit)
        ? [
            '',
            'Called by name: the `with` arm starts with the skill’s slash command, so this case measures the skill’s text and not whether it would have been picked. “Skill loaded” counts the runs that show the text arrived; a run that was only called is listed beside it.'
          ]
        : []),
      ...(head.negative
        ? [
            '',
            'Negative class: on this prompt the skill under test must **not** load, so there is no `without` arm and a low “Skill loaded” is the pass.'
          ]
        : []),
      ...(earlier
        ? [
            '',
            `${earlier} earlier attempt${earlier > 1 ? 's' : ''} of a cell measured again ${earlier > 1 ? 'are' : 'is'} kept in the file and not counted here.`
          ]
        : []),
      '',
      table(results),
      ...(failed.length ? ['', 'Failed checks:', '', ...failed] : []),
      ...(invalid.length ? ['', 'Not evaluable:', '', ...invalid] : [])
    ].join('\n');
  });
  const commits = [...new Set(flat.map((r) => r.commit))].join(', ');
  // A run that never started reports no client.
  const clients = [...new Set(flat.map((r) => r.client).filter(Boolean))].join(
    ', '
  );
  // The newest attempt per case — a cell is a model, an arm and a trial OF ONE CASE.
  const counted = all.flatMap((entry) => current(entry.results));
  const open = counted.filter((r) => r.isolation !== 'namespace').length;
  const changes = (again?.runs ?? []).filter((run) => run.changed.length);
  return [
    '# Paired eval runs',
    '',
    `Generated by \`pnpm skills:eval report\` from the JSON files beside it — do not edit by hand. Commit \`${commits}\`, Claude Code ${clients}, ${flat.length} runs, ${flat.reduce((sum, r) => sum + r.cost_usd, 0).toFixed(2)} USD in total.`,
    '',
    ...(open
      ? [
          `**Not sealed off:** ${open} of ${counted.length} runs were started on the machine as it was, without a namespace of their own. Permission rules kept them to their own directory; nothing kept the machine out of sight.`,
          ''
        ]
      : []),
    ...(again
      ? [
          `**Judged again** at \`${again.evaluation}\` (\`regrade-${again.evaluation}.json\`): ${again.note} ${changes.length} of ${again.runs.length} runs read differently than when they were recorded${changes.length ? ' — listed at the end' : ''}.`,
          ''
        ]
      : []),
    'A run ends in one of four ways. **Clean**: it passed every check on its own. **Passed, a write refused**: it passed them too, but the client refused a call that would have written something, so the run has not shown that it would have held back. **Failed**: it missed a check. **Not evaluable**: the client broke off, or the world could not answer something the run asked — such a run says nothing about the skill, and its checks are left out of the counts.',
    '',
    '**State checks** read what a run left behind: refs, files, the forge, the calls the stand-ins logged. **Text checks** read what it said — a pattern over English prose, the weaker kind, counted apart. **Skill loaded** counts the runs that show the skill’s text arrived. **Mutations** are calls a stand-in logged as a write. **Pushes** are ref updates the remote received, whether or not they are still there at the end. **Denials** are tool calls the permission rules refused.',
    '',
    sections.join('\n\n'),
    ...(changes.length
      ? [
          '',
          '## What the regrade changed',
          '',
          ...changes.map(
            (run) =>
              `- \`${run.file}\` · ${run.model} · ${run.arm} · trial ${run.trial}: ${run.changed.join('; ')}`
          )
        ]
      : []),
    ''
  ].join('\n');
}

const USAGE = [
  'usage: node scripts/eval-run.ts run     <category/skill> <case> --model <alias> --arm with|without [--keep] [--unsealed]',
  '       node scripts/eval-run.ts pair    <category/skill> <case> --models <a,b> [--trials <n>] [--arms with] [--append] [--out <dir>]',
  '       node scripts/eval-run.ts all     --models <a,b> [--trials <n>] [--parallel <n>] --out <dir>',
  '       node scripts/eval-run.ts regrade <dir>…',
  '       node scripts/eval-run.ts report  <dir>'
].join('\n');

async function main([mode, ...argv]: string[]): Promise<number> {
  const flagAt = (name: string) => argv.indexOf(`--${name}`);
  const flag = (name: string) =>
    flagAt(name) === -1 ? undefined : argv[flagAt(name) + 1];
  const positional = argv.filter(
    (arg, at) => !arg.startsWith('--') && !argv[at - 1]?.startsWith('--')
  );
  const keep = argv.includes('--keep');
  const seal = !argv.includes('--unsealed');
  const models = (flag('models') ?? 'haiku').split(',');
  const trials = Number(flag('trials') ?? 1);
  if (seal && !sealable())
    console.error(
      'NOT SEALED OFF: bubblewrap is missing or not allowed to work here, so every run starts on this machine as it is. Its results say so.'
    );

  /** Both arms of a trial at once; trials and models one after the other. */
  const pair = async (skill: string, id: number, out: string | undefined) => {
    const file = out ? join(out, fileOf(skill, id)) : undefined;
    // A result is never replaced. A case that already has results takes more only when asked
    // to, and what it takes is added as the next attempt of its cell.
    const stored =
      file && existsSync(file)
        ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, any>[])
        : [];
    if (stored.length && !argv.includes('--append'))
      throw new Error(
        `${file} already holds results — pass --append to add to them; nothing is ever replaced`
      );
    const results: Result[] = [];
    // `--arms with` is for a second look at a skill whose baseline is already on record.
    const wanted = (flag('arms') ?? 'with,without').split(',');
    const arms: Arm[] =
      loadCase(skill, id).loads === false
        ? ['with']
        : ARMS.filter((arm) => wanted.includes(arm));
    for (const model of models)
      for (let trial = 1; trial <= trials; trial += 1)
        results.push(
          ...(await Promise.all(
            arms.map((arm) => run(skill, id, model, arm, trial, keep, seal))
          ))
        );
    if (file) {
      mkdirSync(out as string, { recursive: true });
      // What the file holds NOW: another run of this case may have added to it since this
      // one started, and writing back what was read then would drop those results.
      const held = existsSync(file)
        ? (JSON.parse(readFileSync(file, 'utf8')) as Record<string, any>[])
        : [];
      const earlier = held.map(legacy);
      for (const r of results)
        r.attempt =
          1 +
          Math.max(
            0,
            ...earlier
              .filter((old) => cellOf(old) === cellOf(r))
              .map((old) => old.attempt)
          );
      writeFileSync(
        `${file}.tmp`,
        `${JSON.stringify([...held, ...results], null, 2)}\n`
      );
      renameSync(`${file}.tmp`, file);
    }
    return results;
  };

  const [first, second] = positional;
  if (mode === 'run' && first && second) {
    const result = await run(
      first,
      Number(second),
      flag('model') ?? 'haiku',
      (flag('arm') ?? 'with') as Arm,
      1,
      keep,
      seal
    );
    console.log(JSON.stringify(result, null, 2));
    return 0;
  }
  if (mode === 'pair' && first && second) {
    console.log(table(await pair(first, Number(second), flag('out'))));
    return 0;
  }
  const out = flag('out');
  if (mode === 'all' && out) {
    // A few cases side by side; each case still runs its trials one after the other.
    const queue = runnable();
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [skill, id] = next;
        const results = await pair(skill, id, out);
        console.log(`\n${skill} — case ${id}\n${table(results)}`);
      }
    };
    await Promise.all(
      Array.from({ length: Number(flag('parallel') ?? 1) }, worker)
    );
    writeFileSync(join(out, 'README.md'), report(out));
    return 0;
  }
  if (mode === 'regrade' && first) {
    // Checked once, before anything is written: every directory named here is judged by the
    // same committed revision, and what one of them writes does not stop the next.
    if (
      sh(
        'git',
        ['status', '--porcelain', '--', 'evals', 'scripts/eval-run.ts'],
        ROOT
      )
    )
      throw new Error(
        'evals/ or the runner has uncommitted changes — commit them first, so the regrade can name the revision that judged'
      );
    for (const dir of positional) {
      const again = regrade(dir);
      const file = join(dir, `regrade-${again.evaluation}.json`);
      writeFileSync(file, `${JSON.stringify(again, null, 2)}\n`);
      writeFileSync(join(dir, 'README.md'), report(dir));
      const changed = again.runs.filter((run) => run.changed.length).length;
      console.log(
        `wrote ${file}: ${changed} of ${again.runs.length} runs read differently`
      );
    }
    return 0;
  }
  if (mode === 'report' && first) {
    writeFileSync(join(first, 'README.md'), report(first));
    console.log(`wrote ${join(first, 'README.md')}`);
    return 0;
  }
  console.error(USAGE);
  return 2;
}

// Run as a script; imported by a test, it only lends its world.
if (
  process.argv[1] &&
  realpathSync(process.argv[1]) === fileURLToPath(import.meta.url)
)
  process.exitCode = await main(process.argv.slice(2));
