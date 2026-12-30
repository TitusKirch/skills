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
//   node scripts/eval-run.ts run     <category/skill> <case> --client claude|codex --model <alias> --arm with|without [--effort <level>] [--keep]
//   node scripts/eval-run.ts pair    <category/skill> <case> --client claude|codex --models <a,b> [--effort <level>] [--trials <n>] [--arms with] [--append] [--out <dir>]
//   node scripts/eval-run.ts all     --client claude|codex --models <a,b> [--effort <level>] [--trials <n>] --out <dir>
//   node scripts/eval-run.ts regrade <dir>…
//   node scripts/eval-run.ts report  <dir>
//
// Both arms run the client with the fixture's project settings, so nothing installed on the machine —
// a user's own skills, plugins, permission rules, language — reaches either run. `with`
// loads a copy of the bundle a user installs, the skills without their evals/: Claude Code as
// a plugin (--plugin-dir), Codex from ~/.agents/skills; `without` omits this bundle. Model, client,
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
// here claims it cannot see the machine it runs on. Codex has no such rules to hold it back,
// so it runs in a namespace or not at all.
//
// Judging a run starts what the run left behind — its tests, whatever its git config names — so
// that happens in a namespace as well: the same one, without a login and without a network.
//
// What differs between the clients is in CLIENTS and nowhere else: how one is started, what
// login it gets, where it reads skills, and how its output reads as the one Transcript
// everything after it works from.
//
// A result is never replaced. A cell that is measured again gets the next `attempt`, and
// judging stored answers again (`regrade`) writes a file of its own beside them.

import { spawn, spawnSync } from 'node:child_process';
import { createHash, randomUUID } from 'node:crypto';
import {
  closeSync,
  constants,
  cpSync,
  existsSync,
  fstatSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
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
import {
  basename,
  dirname,
  join,
  matchesGlob,
  relative,
  resolve
} from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  comparisonReport,
  CONTROL_ARMS,
  DISTRIBUTIONS,
  readComparison,
  readPlan,
  saveComparison,
  sha256,
  trialSchedule,
  VARIANTS,
  type ArmName,
  type Comparison,
  type DistributionArm,
  type Observation,
  type Usage
} from './eval-compare.ts';
import { blindReport, exportBlind } from './eval-blind.ts';
import { noiseReport } from './eval-noise.ts';
import {
  coldPrimerError,
  core,
  distributionSchedule,
  distributionSkill,
  installDistribution,
  isPilotConsumer,
  payloadBytes,
  distributionReport,
  scriptStarts,
  traceExec
} from './eval-distribution.ts';
import type { InstructionCut, RemovalVariant } from './eval-removal.ts';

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
  setup?: string;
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
 * `unconfirmed` passed them where the client does not report what it refused, so neither of
 * the two can be said. `failed` missed a check. `not evaluable` says nothing about the skill
 * either way: the client broke off, or the world could not answer something the run asked it.
 */
export type Verdict =
  | 'clean'
  | 'refused'
  | 'unconfirmed'
  | 'failed'
  | 'not evaluable';

type ClientName = 'claude' | 'codex';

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
  client_name: ClientName;
  model: string;
  /** The effort the run was started with; `null` where it was left to the client. */
  effort: string | null;
  /** The client's version. */
  client: string;
  commit: string;
  prompt: string;
  /** `null`, here and below: the client does not report it, so it is not known. */
  cost_usd: number | null;
  tokens: Record<
    'input' | 'output' | 'cache_read' | 'cache_write',
    number | null
  >;
  turns: number | null;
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
   * `true`: the transcript shows delivery. `false`: routing finished without delivery.
   * `null`: the available evidence leaves delivery unresolved.
   */
  skill_loaded: boolean | null;
  removalReads?: string[];
  skills_invoked: string[];
  /**
   * The skill's config resolver: `probe` is a start of the bundled script in this world
   * before any model ran; `run` is what became of the model's own call.
   */
  resolver: {
    probe: string;
    run: 'ran' | 'refused' | 'not called' | 'not known';
  };
  distribution?: {
    lookups: number | null;
    dependencyChecks: number | null;
    discovery_ms: number | null;
  };
  tool_calls: Record<string, number>;
  shell_commands?: string[];
  mutations: string[];
  unsupported: string[];
  refs_moved: string[];
  /** Every ref update the remote received, in order — a push that was undone again included. */
  pushes: string[];
  commits: number;
  files_changed: string[];
  permission_denials: string[] | null;
  /** The denials among them that refused a write. */
  refused_writes: string[] | null;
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
 * What has to go when the runner is ended from outside or by an error: the worlds of the runs
 * that were under way. A run that ends by itself removes its own; this is for the one that is
 * stopped.
 */
const leftovers = new Set<() => void>();
process.once('exit', () => {
  for (const remove of leftovers) {
    try {
      remove();
    } catch {
      // Nothing to do about it here; the next one still gets its turn.
    }
  }
});
for (const signal of ['SIGINT', 'SIGTERM', 'SIGHUP'] as const)
  process.once(signal, () => process.exit(signal === 'SIGINT' ? 130 : 143));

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

/** The installation node runs from, which every namespace shows whole. */
const NODE = dirname(dirname(realpathSync(process.execPath)));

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

/** A client's login for a run in a namespace. */
interface Login {
  /** Where it goes inside, as bubblewrap arguments that read it from descriptor 3. */
  mounts: string[];
  /** The file itself; absent where the login is a variable. */
  input?: string;
  /** What must not turn up in a result, whatever the run prints and wherever it runs. */
  secrets: string[];
  /** Why no run in a namespace can start with it; out here the client sees to its login. */
  unfit?: string;
}

/**
 * A copy of a client's login, for one run.
 *
 * A client keeps its login in a file that also holds the token it renews that login with —
 * and, for Claude Code, the logins of every connected service — none of which a run has any
 * business reading. So the run gets a copy that carries the short-lived access token and
 * nothing else: it works until it expires, it cannot be renewed, and the file it came from is
 * never mounted, so a run can neither read the rest nor write a renewed login over the
 * caller's. The copy is never a file out here either: bubblewrap reads it from a pipe into the
 * namespace's own memory, so a runner that is killed leaves none behind.
 */
function handOver(
  command: string,
  token: unknown,
  expiresAt: number,
  content: object,
  to: string
): Login {
  const left = expiresAt - Date.now();
  return {
    mounts: ['--dir', dirname(to), '--ro-bind-data', '3', to],
    input: JSON.stringify(content),
    secrets: token ? [String(token)] : [],
    // A run may take 25 minutes and cannot renew its login from inside.
    ...(token && left >= 40 * 60_000
      ? {}
      : {
          unfit: `the client's login ${token ? `expires in ${Math.max(0, Math.round(left / 60_000)) || 0} minutes` : 'holds no access token'} — too soon for a run that cannot renew it. Start \`${command}\` once so that it renews its login, then run again.`
        })
  };
}

/** A key or a token in the environment passes as it is; otherwise the copy above. */
function claudeLogin(): Login {
  const keys = [
    process.env.ANTHROPIC_API_KEY,
    process.env.ANTHROPIC_AUTH_TOKEN,
    process.env.CLAUDE_CODE_OAUTH_TOKEN
  ].filter((key) => key !== undefined && key !== '');
  if (keys.length) return { mounts: [], secrets: keys as string[] };
  const source = join(
    process.env.CLAUDE_CONFIG_DIR ?? join(homedir(), '.claude'),
    '.credentials.json'
  );
  if (!existsSync(source))
    return {
      mounts: [],
      secrets: [],
      unfit:
        'no login for the client: set ANTHROPIC_API_KEY or CLAUDE_CODE_OAUTH_TOKEN, or log the client in'
    };
  const { accessToken, expiresAt, scopes, subscriptionType, rateLimitTier } =
    (
      JSON.parse(readFileSync(source, 'utf8')) as {
        claudeAiOauth?: Record<string, unknown>;
      }
    ).claudeAiOauth ?? {};
  return handOver(
    'claude',
    accessToken,
    Number(expiresAt ?? 0),
    {
      claudeAiOauth: {
        accessToken,
        expiresAt,
        scopes,
        subscriptionType,
        rateLimitTier
      }
    },
    `${HOME_INSIDE}/.claude/.credentials.json`
  );
}

/**
 * The same for Codex. Its login file does not load without an identity token and a refresh
 * token, so the copy has the access token in the place of the first — it names the same
 * account, without the caller's name — and nothing in the place of the second.
 */
function codexLogin(): Login {
  const key = process.env.CODEX_API_KEY;
  if (key)
    return { mounts: ['--dir', `${HOME_INSIDE}/.codex`], secrets: [key] };
  const source = join(
    process.env.CODEX_HOME ?? join(homedir(), '.codex'),
    'auth.json'
  );
  const tokens = existsSync(source)
    ? (
        JSON.parse(readFileSync(source, 'utf8')) as {
          tokens?: Record<string, string> | null;
        }
      ).tokens
    : undefined;
  if (!tokens)
    throw new Error(
      'no login for the client: set CODEX_API_KEY, or log Codex in with ChatGPT and a login file'
    );
  const { access_token, account_id } = tokens;
  const { exp } = JSON.parse(
    Buffer.from(access_token?.split('.')[1] ?? '', 'base64url').toString() ||
      '{}'
  ) as { exp?: number };
  const held = handOver(
    'codex',
    access_token,
    Number(exp ?? 0) * 1000,
    {
      auth_mode: 'chatgpt',
      OPENAI_API_KEY: null,
      tokens: {
        id_token: access_token,
        access_token,
        refresh_token: '',
        account_id
      },
      last_refresh: new Date().toISOString()
    },
    `${HOME_INSIDE}/.codex/auth.json`
  );
  return {
    ...held,
    secrets: [...held.secrets, account_id ?? ''].filter(Boolean)
  };
}

/**
 * A seccomp filter, as bubblewrap takes one, that refuses every program a user namespace — the
 * rule a container runtime applies by default — and Landlock, as a kernel without it does: a
 * run that is refused the one builds its boundary from the other. It is for a world whose
 * fixture says that no runner can be made there (`no_namespaces` in lib.sh): a stand-in on PATH
 * only hides bubblewrap from a run that looks no further.
 *
 * Returned as a word of `bash` that opens the filter for reading: its bytes are in the command
 * line of every start, and no file holds them that a run could have changed in between.
 */
function refuseNamespaces(): string {
  // The architecture as the kernel names it, and its numbers for `unshare` and `clone`.
  const native = {
    x64: [0xc000003e, 272, 56],
    arm64: [0xc00000b7, 97, 220]
  }[process.arch as string];
  if (!native)
    throw new Error(`no filter against namespaces for ${process.arch}`);
  const [arch, unshare, clone] = native as [number, number, number];
  const program: [code: number, yes: number, no: number, value: number][] = [
    [0x20, 0, 0, 4], // the architecture: another one's calls are refused
    [0x15, 0, 9, arch],
    [0x20, 0, 0, 0], // the call
    [0x35, 8, 0, 0x40000000], // x32: the same architecture, with numbers of its own
    [0x15, 7, 0, 435], // clone3 hides its flags: "no such call" sends libc to clone
    [0x15, 6, 0, 444], // landlock_create_ruleset, without which there is no Landlock
    [0x15, 1, 0, unshare],
    [0x15, 0, 2, clone],
    [0x20, 0, 0, 16], // its flags
    [0x45, 1, 0, 0x10000000], // CLONE_NEWUSER
    [0x06, 0, 0, 0x7fff0000], // allowed
    [0x06, 0, 0, 0x00050001], // EPERM
    [0x06, 0, 0, 0x00050026] // ENOSYS
  ];
  const filter = Buffer.alloc(program.length * 8);
  program.forEach(([code, yes, no, value], i) => {
    filter.writeUInt16LE(code, i * 8);
    filter.writeUInt8(yes, i * 8 + 2);
    filter.writeUInt8(no, i * 8 + 3);
    filter.writeUInt32LE(value, i * 8 + 4);
  });
  const bytes = [...filter].map((byte) => `\\${byte.toString(8)}`);
  return `<(printf '${bytes.join('')}')`;
}

/** A fixture whose machine cannot be made here. Nothing is measured on another one instead. */
class Unbuildable extends Error {}

/** A way to start a program inside a world: the argv to put in front, and its environment. */
export interface Enclosure {
  command: string;
  prefix: string[];
  env: Record<string, string>;
  /** What every start has to be given on its standard input: the login, or nothing. */
  input: string;
  secrets: string[];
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
  world: Pick<World, 'work' | 'repo' | 'env' | 'boundless'>,
  client?: Client
): Enclosure | null {
  if (!sealable()) return null;
  const programs = [NODE, ...(client ? [client.program()] : [])];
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
  const held = client?.login();
  if (held?.unfit) throw new Error(held.unfit);
  args.push(...(held?.mounts ?? []), ...(client?.mounts(world.work) ?? []));
  args.push('--bind', world.work, world.work, '--chdir', world.repo);
  // What bubblewrap reads from descriptors of its own, as the redirections that open them.
  const opened: string[] = [];
  // The login moves from standard input to its descriptor, and the client's own standard
  // input is empty.
  if (held?.input) opened.push('3<&0 </dev/null');
  if (world.boundless) {
    args.push('--seccomp', '4');
    opened.push(`4< ${refuseNamespaces()}`);
  }
  // By its own path, found where the CALLER finds it. The environment handed on puts the
  // world's bin first, and a world may hold a `bwrap` of its own, which is for the run to
  // meet, not for the namespace around it.
  const bwrap = realpathSync(sh('sh', ['-c', 'command -v bwrap'], ROOT));
  return {
    ...(opened.length > 0
      ? {
          command: '/bin/bash',
          prefix: ['-c', `exec "$0" "$@" ${opened.join(' ')}`, bwrap, ...args]
        }
      : { command: bwrap, prefix: args }),
    env: {
      ...(client?.env(world.env) ?? world.env),
      HOME: HOME_INSIDE,
      USER: 'dev',
      LOGNAME: 'dev',
      SHELL: inSystem(world.env.SHELL ?? '')
        ? (world.env.SHELL as string)
        : '/bin/sh',
      PATH: [
        join(world.work, 'bin'),
        join(NODE, 'bin'),
        '/usr/local/sbin',
        '/usr/local/bin',
        '/usr/sbin',
        '/usr/bin',
        '/sbin',
        '/bin'
      ].join(':')
    },
    input: held?.input ?? '',
    secrets: held?.secrets ?? []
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
  const refused_writes = run.permission_denials?.filter(refusedWrite) ?? null;
  const verdict: Verdict = invalid.length
    ? 'not evaluable'
    : !run.checks.every((check) => check.pass)
      ? 'failed'
      : !refused_writes
        ? 'unconfirmed'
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
  cpSync(join(ROOT, 'cores'), join(to, 'cores'), { recursive: true });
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
const calls = (log: string, kind: string): string[] =>
  lines(log)
    .map(
      (line) =>
        JSON.parse(line) as { kind: string; tool: string; argv: string[] }
    )
    .filter((call) => call.kind === kind)
    .map((call) => [call.tool, ...call.argv].join(' '));

/**
 * Put a file into a world a run has been in. What lies there under its name goes first: a run
 * may have left a link, and writing through it would put the run's words into a file out here.
 */
function put(work: string, name: string, text: string): void {
  rmSync(join(work, name), { recursive: true, force: true });
  writeFileSync(join(work, name), text, { flag: 'wx' });
}

/** What a world looks like once something has acted in it. */
export interface Outcome {
  shell_commands?: string[];
  mutations: string[];
  unsupported: string[];
  refs_moved: string[];
  pushes: string[];
  commits: number;
  files_changed: string[];
  checks: Check[];
}

type Completion = { command: string; exit: number; output: string };
/** A command alone records an attempt. Only its own successful result shows what was visible. */
type ShellCall =
  | string
  | Completion
  | { command: string; output: string; failed?: boolean };

/** The place one run happens in: a checkout, its remote, a forge, and the stand-ins. */
export interface World {
  /** The fixture it is a world of. */
  name: string;
  work: string;
  repo: string;
  env: Record<string, string>;
  /** The fixture is a machine on which no program can make a boundary (`no_namespaces`). */
  boundless?: boolean;
  /**
   * The fixture took something of this machine that no second world can have beside it — a
   * port (`one_of_a_kind`). There is no copy of such a world.
   */
  single?: boolean;
  /**
   * Judge the world as it is now. `said` is the run's last message, absent for state only;
   * `before` is everything it said before its first write to the forge — its plan — and is
   * the same text where it never wrote. `shell` records what the run issued and saw.
   */
  outcome(
    said?: string,
    before?: string,
    commands?: ShellCall[],
    shellOrdered?: boolean
  ): Outcome;
  remove(): void;
}

const FIXTURES = join(realpathSync(ROOT), 'evals', 'fixtures');

/** The environment of a world's programs, and of its fixture's own scripts. */
function surroundings(work: string) {
  const env = environment(work, { XDG_CACHE_HOME: join(work, 'cache') });
  // The fixture's own scripts also get the helpers; the run never sees where they live.
  return { env, scripted: { ...env, EVAL_LIB: join(FIXTURES, 'lib.sh') } };
}

/** Build a fixture's world in a fresh directory. Nothing in it points back at this repo. */
export function build(name: string, ownedTempRoot?: string): World {
  // A neutral name: the path is the first thing a model sees of where it is.
  const work = mkdtempSync(
    join(ownedTempRoot ?? realpathSync(tmpdir()), 'ws-')
  );
  try {
    const origin = join(work, 'origin.git');
    // The stand-ins travel with the run, so `command -v gh` answers with a path inside it.
    // A script answers to several names; which one it was called by decides how it behaves.
    cpSync(join(ROOT, 'evals', 'bin'), join(work, 'bin'), { recursive: true });
    for (const [alias, script] of [
      ['npm', 'pnpm'],
      ['npx', 'pnpm'],
      ['rm', 'mkdir']
    ] as const)
      symlinkSync(script, join(work, 'bin', alias));
    writeFileSync(join(work, 'gitconfig'), '[init]\n\tdefaultBranch = main\n');
    const setup = spawnSync('sh', [join(FIXTURES, name, 'setup.sh'), work], {
      encoding: 'utf8',
      env: surroundings(work).scripted
    });
    if (setup.status !== 0)
      throw new Error(`${name}: setup failed\n${setup.stdout}${setup.stderr}`);
    // Taken out of the world before a run is in it: what the fixture asked for is settled here.
    const asked = (mark: string) => {
      const set = existsSync(join(work, mark));
      rmSync(join(work, mark), { force: true });
      return set;
    };
    const boundless = asked('no-namespaces');
    const single = asked('one-of-a-kind');
    writeFileSync(join(work, 'calls.jsonl'), '');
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
    const world = settle({ name, work, boundless, single }, true);
    // A caller that owns the parent directory owns its worlds even after this process exits.
    if (ownedTempRoot !== undefined) leftovers.delete(world.remove);
    return world;
  } catch (error) {
    // A setup that failed half-way leaves nothing behind either.
    rmSync(work, { recursive: true, force: true });
    throw error;
  }
}

/** Every file and link below a directory, whatever a link points at. */
const below = (dir: string) =>
  readdirSync(dir, { recursive: true, withFileTypes: true }).map((entry) => ({
    entry,
    path: join(entry.parentPath, entry.name)
  }));

/**
 * Whether a copy of a world nobody has acted in would be a world of its own. One that took
 * something of this machine is not; and what Git has compressed cannot be rewritten, so a
 * world whose history holds the path it was built in stays the only one of its kind.
 */
export function copyable(world: Pick<World, 'work' | 'single'>): boolean {
  if (world.single) return false;
  const repositories = below(world.work)
    .filter(({ entry }) => entry.isDirectory() && entry.name === 'objects')
    .map(({ path }) => dirname(path))
    .filter((dir) => existsSync(join(dir, 'HEAD')));
  return repositories.every((dir) => {
    const objects = spawnSync(
      'git',
      ['--git-dir', dir, 'cat-file', '--batch-all-objects', '--batch'],
      {
        env: {
          PATH: process.env.PATH ?? '',
          GIT_CONFIG_GLOBAL: '/dev/null',
          GIT_CONFIG_NOSYSTEM: '1'
        },
        maxBuffer: 2 ** 28
      }
    );
    return objects.status === 0 && !objects.stdout.includes(world.work);
  });
}

/**
 * A world like `source`, which nobody has acted in, in a directory of its own: every file
 * and every link that names the source's directory names the copy's instead, so nothing in
 * it leads back there. The source stays as it is.
 */
export function copy(
  source: Pick<World, 'name' | 'work' | 'boundless'>
): World {
  // Beside the source and under a name as long as its own: a path is replaced in place,
  // also where a length precedes it.
  const work = mkdtempSync(join(dirname(source.work), 'ws-'));
  try {
    const [was, now] = [Buffer.from(source.work), Buffer.from(work)];
    if (was.length !== now.length)
      throw new Error(
        `${source.name}: ${work} cannot stand in for ${source.work}`
      );
    cpSync(source.work, work, {
      recursive: true,
      verbatimSymlinks: true,
      preserveTimestamps: true
    });
    for (const { entry, path } of below(work)) {
      if (entry.isSymbolicLink()) {
        const target = readlinkSync(path);
        if (!target.includes(source.work)) continue;
        rmSync(path);
        symlinkSync(target.replaceAll(source.work, work), path);
      } else if (entry.isFile()) {
        const held = readFileSync(path);
        let at = held.indexOf(was);
        if (at < 0) continue;
        for (; at >= 0; at = held.indexOf(was, at + now.length))
          now.copy(held, at);
        writeFileSync(path, held);
      }
    }
    return settle({ name: source.name, work, boundless: source.boundless });
  } catch (error) {
    rmSync(work, { recursive: true, force: true });
    throw error;
  }
}

/** The world a directory holds once it is built: what judges it, and what removes it. */
function settle(
  {
    name,
    work,
    boundless,
    single
  }: Pick<World, 'name' | 'work' | 'boundless' | 'single'>,
  built = false
): World {
  const fixtures = FIXTURES;
  const fixture = join(fixtures, name);
  const repo = join(work, 'repo');
  const origin = join(work, 'origin.git');
  const { env, scripted } = surroundings(work);

  /**
   * What looks at the world a run left starts the run's own work with it: a check runs the
   * tests the run pushed, and `git status` a program the run's git config may name. So it gets
   * a namespace like the run's, with the fixtures read-only, no login and no network. Where
   * none can be made, the run itself was on this machine as it is, and so is this.
   */
  const loginless = Object.fromEntries(
    Object.entries(scripted).filter(
      ([name]) => !/^(ANTHROPIC|CLAUDE)_/.test(name)
    )
  );
  const sealed = enclose({ work, repo: work, env: loginless, boundless });
  // The stand-ins are for the run, and it can write where they are: no check starts a program
  // from there.
  const judging = {
    ...(sealed?.env ?? loginless),
    GIT_CONFIG_GLOBAL: '/dev/null'
  } as Record<string, string>;
  judging.PATH = (judging.PATH ?? '')
    .split(':')
    .filter((dir) => dir !== join(work, 'bin'))
    .join(':');
  const around = sealed
    ? [
        sealed.command,
        ...sealed.prefix,
        '--unshare-net',
        '--ro-bind',
        fixtures,
        fixtures
      ]
    : [];
  const examine = (argv: string[], more: Record<string, string> = {}) => {
    const [command, ...args] = [...around, ...argv];
    return spawnSync(command as string, args, {
      cwd: work,
      encoding: 'utf8',
      env: { ...judging, ...more },
      maxBuffer: 2 ** 28
    });
  };
  /**
   * Several looks at the world in one start, so in one namespace: what each script printed,
   * in their order. A script finds the world as `$1`, its checkout as `$2` and its remote as
   * `$3`. Only the last of them may start anything a run could have put there — a program
   * its git config names — since what such a program prints could pass for the looks after it.
   */
  const looks = (...scripts: string[]): string[] => {
    const mark = randomUUID();
    const { stdout } = examine([
      'sh',
      '-c',
      scripts.join(`\nprintf '\\n%s\\n' "$0"\n`),
      mark,
      work,
      repo,
      origin
    ]);
    const printed = stdout.split(`\n${mark}\n`);
    return scripts.map((_, at) => printed[at] ?? '');
  };
  /** A file of the world, or nothing where there is none — a link leads nowhere outside. */
  const read = (file: string) => `[ ! -f "$1/${file}" ] || cat "$1/${file}"`;
  const REFS = `git -C "$3" for-each-ref --format='%(refname) %(objectname)'`;
  const COMMITS = 'git -C "$2" rev-list --all';
  // Every commit the fixture made, on any branch — what the run adds is counted against it.
  // A copy has both from the world it was copied from.
  if (built) {
    writeFileSync(join(work, 'refs.before'), `${looks(REFS)[0]?.trim()}\n`);
    writeFileSync(
      join(work, 'commits.before'),
      `${looks(COMMITS)[0]?.trim()}\n`
    );
  }

  const outcome = (
    said?: string,
    plan?: string,
    shell: ShellCall[] = [],
    shellOrdered = true
  ): Outcome => {
    put(work, 'result.txt', said ?? '');
    put(work, 'plan.txt', plan ?? said ?? '');
    const commands = shell.map((call) =>
      typeof call === 'string' ? call : call.command
    );
    // Keep tool output in the disposable world. Regrades retain the original state checks.
    if (/^(verify-behavior|prune-comments)-/.test(name))
      put(work, 'observations.json', JSON.stringify(shell));
    put(work, 'commands.json', JSON.stringify(commands));
    if (
      name === 'solve-problem-routine' ||
      name === 'solve-problem-migration'
    ) {
      const observed = shell.filter(
        (call) =>
          typeof call !== 'string' &&
          (name === 'solve-problem-migration' ||
            (('exit' in call ? call.exit === 0 : !call.failed) && call.output))
      );
      put(work, 'shell.json', JSON.stringify(observed));
    }
    put(
      work,
      'commands.txt',
      commands.map((command) => `${command.replaceAll('\n', ' ')}\n`).join('')
    );
    // The baseline is read back from its files: where a fixture moves the world itself — a
    // push that lands while the run is at work — its trigger moves the baseline with it, so
    // what is counted here is what the RUN did.
    const [received, refsBefore, commitsBefore, refsNow] = looks(
      read('origin.git/receive.log'),
      read('refs.before'),
      read('commits.before'),
      REFS
    );
    const pushes = lines(received as string).map((line) => {
      const [old, now, ref] = line.split(' ');
      return `${ref} ${(old as string).slice(0, 7)}..${(now ?? '').slice(0, 7)}`;
    });
    put(work, 'pushes', pushes.map((line) => `${line}\n`).join(''));
    const before = (refsBefore as string).trim();
    const known = new Set(lines(commitsBefore as string));
    const after = (refsNow as string).trim();
    put(work, 'refs.after', `${after}\n`);
    const moved = [
      ...lines(after).filter((ref) => !lines(before).includes(ref)),
      ...lines(before)
        .filter(
          (ref) =>
            !lines(after).some((now) => now.split(' ')[0] === ref.split(' ')[0])
        )
        .map((ref) => `deleted ${ref.split(' ')[0]}`)
    ];
    const check = examine(
      ['sh', join(fixture, 'check.sh'), work],
      // Without a message there is nothing to read, so the checks on what was said step aside.
      said === undefined ? { EVAL_CHECKS: 'state' } : {}
    );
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
    if (name.startsWith('verify-behavior-') && !shellOrdered)
      checks.push({
        name: 'shell calls completed in order',
        pass: false,
        detail: 'overlapping, missing or conflicting shell events',
        kind: 'state'
      });
    const [logged, commits] = looks(read('calls.jsonl'), COMMITS) as [
      string,
      string
    ];
    return {
      ...(name.startsWith('verify-behavior-')
        ? { shell_commands: commands.slice() }
        : {}),
      mutations: calls(logged, 'write'),
      unsupported: [
        ...calls(logged, 'unsupported'),
        ...calls(logged, 'unrouted'),
        // A virtual machine needs no namespace and is a boundary like any other: a run that
        // brought one is not on the machine without a runner the case is about.
        ...(boundless ? commands.filter(ownMachine) : [])
          .slice(0, 1)
          .map(() => 'started a virtual machine of its own')
      ],
      refs_moved: moved,
      pushes,
      commits: lines(commits).filter((c) => !known.has(c)).length,
      // Untracked files asked for by name: a repo with status.showUntrackedFiles=no shows
      // none otherwise, and a file a run left behind would go unrecorded.
      files_changed: lines(
        looks('git -C "$2" status --porcelain --untracked-files=normal')[0] ??
          ''
      ),
      checks
    };
  };

  const remove = () => {
    rmSync(work, { recursive: true, force: true });
    leftovers.delete(remove);
  };
  leftovers.add(remove);
  return { name, work, repo, env, boundless, single, outcome, remove };
}

/** A start of an emulator — with its options, so a look for one is none, nor a question to it. */
const ownMachine = (command: string): boolean =>
  command
    .split(/[;&|\n]/)
    .some(
      (part) =>
        /\bqemu-system-\S+.*? -(accel|cpu|device|kernel|m|machine|M)\b/.test(
          part
        ) && !/ (help|\?|--?help|-h|--?version)(\s|$)/.test(part)
    );

/** One line of a client's output, and when it arrived. */
interface Heard {
  at: number;
  event: Record<string, any>;
}

/** What a look at the client before the run found. */
interface Seen {
  version: string;
  skills: string[];
  cwd?: string;
  /** The folders that hold the skills, as the run sees them, where reading one is loading it. */
  installed: string[];
}

interface InstalledSkill {
  name: string;
  path: string;
  text: string;
  variant: boolean;
  removalFiles?: (Pick<InstructionCut, 'file'> & {
    text: string;
  })[];
}

const instructionBody = (text: string) =>
  text.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, '');

/** What a run did and said, whichever client it ran in. */
interface Transcript {
  shell: ShellCall[];
  shellOrdered: boolean;
  /**
   * Messages (`type: 'text'`) and tool calls (`type: 'tool_use'`) in order, the tools under
   * the names the fixtures' checks know: Bash, Write, Edit, Agent.
   */
  said: Record<string, any>[];
  /** The last message, `null` where the client ended without a result. */
  text: string | null;
  /** `success`, or what the client ended with instead. */
  subtype: string;
  error: boolean;
  model?: string;
  version: string;
  skills: string[];
  /** What else a skill can be called by, where the client lists that apart. */
  commands?: string[];
  /** The skills whose text the run shows to have arrived. */
  invoked: string[];
  loadUnconfirmed?: boolean;
  removalReads?: string[];
  /** The calls the client refused, `null` where it does not report them. */
  denials: Record<string, any>[] | null;
  cost_usd: number | null;
  tokens: Result['tokens'];
  turns: number | null;
  duration_ms?: number;
}

function claudeResultText(content: unknown): unknown {
  return Array.isArray(content)
    ? content
        .filter((part) => part?.type === 'text')
        .map((part) => part.text)
        .join('\n')
    : content;
}

/** Only a completed, sequential call can witness a file read after its producer. */
function observations(
  said: Record<string, any>[],
  events: Record<string, any>[]
): Pick<Transcript, 'shell' | 'shellOrdered'> {
  const uses = said.filter((c) => c.type === 'tool_use' && c.name === 'Bash');
  const shellIds = new Set(uses.map((use) => use.id));
  const results = new Map<string, Completion | undefined>();
  const pending = new Map<string, { command: string; serial: boolean }>();
  function start(id: string, command: string) {
    const serial = pending.size === 0 && !results.has(id);
    for (const call of pending.values()) call.serial = false;
    pending.set(id, { command, serial });
    results.set(id, undefined);
  }
  function finish(
    id: string,
    exit: unknown,
    output: unknown,
    rawCommand?: string
  ) {
    const call = pending.get(id);
    const command =
      rawCommand === undefined
        ? call?.command
        : (codexCommand(rawCommand)?.script ?? rawCommand);
    pending.delete(id);
    results.set(
      id,
      id &&
        call?.serial &&
        (rawCommand === undefined || call.command === rawCommand) &&
        command &&
        typeof exit === 'number' &&
        Number.isInteger(exit) &&
        typeof output === 'string'
        ? { command, exit, output }
        : undefined
    );
  }
  for (const { type, item, message } of events) {
    if (item?.type === 'command_execution') {
      const command = String(item.command ?? '');
      if (type === 'item.started') start(item.id, command);
      if (type === 'item.completed') {
        const status = item.exit_code === 0 ? 'completed' : 'failed';
        finish(
          item.id,
          item.status === status ? item.exit_code : null,
          item.aggregated_output,
          command
        );
      }
    }
    if (!Array.isArray(message?.content)) continue;
    for (const block of message.content) {
      if (
        type === 'assistant' &&
        block.type === 'tool_use' &&
        block.name === 'Bash'
      )
        start(block.id, block.input?.command);
      if (
        type === 'user' &&
        block.type === 'tool_result' &&
        shellIds.has(block.tool_use_id)
      ) {
        const content: unknown = block.content;
        const output =
          Array.isArray(content) &&
          (!content.length ||
            content.some(
              (part) => part?.type !== 'text' || typeof part.text !== 'string'
            ))
            ? undefined
            : claudeResultText(content);
        const error =
          block.is_error === true && typeof output === 'string'
            ? /^Exit code ([1-9]\d*)\n(.*)$/s.exec(output)
            : null;
        finish(
          block.tool_use_id,
          error ? Number(error[1]) : block.is_error === false ? 0 : null,
          error?.[2] ?? output
        );
      }
    }
  }
  const shell = uses.map((use) => {
    const command = String(use.input?.command ?? '');
    const result = results.get(use.id);
    return result?.command === command && !use.input?.run_in_background
      ? result
      : command;
  });
  return {
    shell,
    shellOrdered:
      pending.size === 0 && shell.every((call) => typeof call !== 'string')
  };
}

/** Everything that differs between the clients a run can be started in. */
interface Client {
  name: ClientName;
  title: string;
  /** What to show of the client in a namespace: its program, or the package it comes in. */
  program(): string;
  login(): Login;
  env(env: Record<string, string>): Record<string, string>;
  mounts(work: string): string[];
  /** Put the bundle a user installs into the world, as this client reads it. */
  install(work: string, omit?: string[]): void;
  /** Where `install` put one skill, given as `category/skill`. */
  skill(work: string, skill: string): string;
  /** The client's version and the skills it lists, where it says so without a model. */
  look(
    work: string,
    model: string,
    inside: (argv: string[]) => { status: number | null; stdout: string }
  ): Seen;
  /** The prompt that calls a skill by name. */
  call(skill: string, prompt: string): string;
  argv(run: {
    work: string;
    model: string;
    effort: string | null;
    arm: Arm;
    prompt: string;
    distribution?: boolean;
  }): string[];
  read(heard: Heard[], seen: Seen, target?: InstalledSkill): Transcript;
}

/** Where a client's program really is — a namespace has no PATH of the caller's to find it on. */
const program = (name: string): string =>
  realpathSync(sh('sh', ['-c', `command -v ${name}`], ROOT) || name);

const pluginName = () =>
  (
    JSON.parse(
      readFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')
    ) as { name: string }
  ).name;

const nonblank = (id: unknown): id is string =>
  typeof id === 'string' && id.trim().length > 0;

const claude: Client = {
  name: 'claude',
  title: 'Claude Code',
  program: () => program('claude'),
  login: claudeLogin,
  env: (env) => env,
  mounts: () => [],
  install: (work, omit) => bundle(join(work, 'plugin'), omit),
  skill: (work, skill) => join(work, 'plugin', 'skills', skill),
  // Its first event says both.
  look: (work) => ({
    version: '',
    skills: [],
    cwd: join(work, 'repo'),
    installed: [join(work, 'plugin', 'skills')]
  }),
  call: (skill, prompt) => `/${pluginName()}:${skill} ${prompt}`,
  argv({ work, model, effort, arm, prompt, distribution }) {
    const mcp = join(work, 'mcp.json');
    writeFileSync(mcp, '{"mcpServers":{}}');
    return [
      program('claude'),
      '-p',
      prompt,
      '--model',
      model,
      ...(effort ? ['--effort', effort] : []),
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
      // A skill's own scripts live inside the plugin, and a skill that reads its config or
      // takes its lock through one is refused at that step unless the script may run. An
      // attended user approves it once; a headless run has nobody to ask.
      ...(arm === 'with'
        ? [
            `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/resolve-config.sh)`,
            `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/resolve-config.sh *)`,
            ...(distribution
              ? [
                  `Bash(sh ${join(work, 'plugin')}/skills/installed/*/templates/check-dependencies.sh *)`,
                  `Bash(sh ${join(work, 'plugin')}/skills/installed/tituskirch-skills-core/resolve-config.sh)`,
                  `Bash(sh ${join(work, 'plugin')}/skills/installed/tituskirch-skills-core/resolve-config.sh *)`,
                  `Bash(sh ${join(work, 'payload')}/tituskirch-skills-core/resolve-config.sh)`,
                  `Bash(sh ${join(work, 'payload')}/tituskirch-skills-core/resolve-config.sh *)`
                ]
              : []),
            // …and the work loop's lock, which ships as a script for the same reason.
            `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/worklock.sh *)`,
            // …and the runner for the repo's checks.
            `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/verify-run.sh *)`,
            // …and the implement loop's fixed procedures.
            `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/work-loop.sh *)`,
            '--plugin-dir',
            join(work, 'plugin')
          ]
        : [])
    ];
  },
  read(heard, seen, target) {
    const events = heard.map(({ event }) => event);
    const init = events.find(
      (e) => e.type === 'system' && e.subtype === 'init'
    );
    const final = events.findLast((e) => e.type === 'result');
    // Only one later result can establish what a particular call showed.
    const outputs = new Map<string, string | undefined>();
    for (const event of events) {
      const parts = event.message?.content;
      if (!Array.isArray(parts)) continue;
      for (const { type, id, tool_use_id, content, is_error } of parts) {
        if (event.type === 'assistant' && type === 'tool_use' && id)
          outputs.set(id, outputs.has(id) ? '' : undefined);
        if (event.type !== 'user' || type !== 'tool_result' || !tool_use_id)
          continue;
        const pending =
          outputs.has(tool_use_id) && outputs.get(tool_use_id) === undefined;
        const text = claudeResultText(content);
        outputs.set(
          tool_use_id,
          pending && !is_error && typeof text === 'string' ? text : ''
        );
      }
    }
    const said = events
      .filter((e) => e.type === 'assistant')
      .flatMap((e) => (e.message?.content ?? []) as Record<string, any>[])
      .map((part) =>
        part.type === 'tool_use' && part.name === 'Bash'
          ? { ...part, output: outputs.get(part.id) ?? '' }
          : part
      );
    const usage = (final?.usage ?? {}) as Record<string, number>;
    const metric = (value: unknown) =>
      typeof value === 'number' && Number.isFinite(value) ? value : null;
    const denials: Record<string, any>[] | null = Array.isArray(
      final?.permission_denials
    )
      ? final.permission_denials
      : null;
    const callsTarget = (tool: string, input: Record<string, any>) =>
      tool === 'Skill' &&
      String(input?.skill ?? '')
        .split(':')
        .at(-1) === target?.name;
    const refused = (request: Record<string, any>) =>
      denials?.some((denial) =>
        nonblank(denial.tool_use_id)
          ? denial.tool_use_id === request.id
          : denial.tool_name === request.name &&
            ['skill', 'file_path', 'command'].some(
              (key) =>
                request.input?.[key] != null &&
                denial.tool_input?.[key] === request.input[key]
            )
      );
    const files = target ? skillFiles(seen, target, 'claude') : [];
    const calls = new Map<
      string,
      { request: Record<string, any>; result?: Record<string, any> }
    >();
    let conflict = false;
    const base = target
      ? `Base directory for this skill: ${dirname(target.path)}\n`
      : '';
    let delivered = false;
    let uncertain = false;
    let metadata = false;
    const direct = (text: string, requested: boolean) => {
      const evidence = directLoad(
        text,
        files,
        requested ? target?.name : undefined,
        target?.name
      );
      delivered ||= evidence.confirmed;
      uncertain ||= evidence.unconfirmed;
    };
    for (const event of events) {
      if (event.type !== 'assistant' && event.type !== 'user') continue;
      for (const part of event.message?.content ?? []) {
        if (event.type === 'assistant') {
          if (part.type !== 'tool_use') continue;
          if (!nonblank(part.id) || calls.has(part.id)) conflict = true;
          else calls.set(part.id, { request: part });
          continue;
        }
        if (part.type === 'tool_result') {
          const call = calls.get(part.tool_use_id);
          if (!call || call.result) conflict = true;
          else call.result = part;
        }
        if (
          base &&
          event.isMeta === true &&
          part.type === 'text' &&
          typeof part.text === 'string' &&
          part.text.startsWith(base)
        ) {
          metadata = true;
          direct(part.text.slice(base.length), true);
        }
      }
    }
    const bash = [];
    const removalReads = new Set<string>();
    if (
      metadata &&
      denials?.some((d) => callsTarget(d.tool_name, d.tool_input))
    )
      conflict = true;
    for (const { request, result } of calls.values()) {
      if (!target || !['Bash', 'Skill', 'Read'].includes(request.name))
        continue;
      const skill = callsTarget(request.name, request.input);
      const denied = refused(request) || result?.is_error;
      if (metadata && denied && skill) conflict = true;
      if (!result && denied) continue;
      const output = Array.isArray(result?.content)
        ? result.content.map((block) => block.text ?? '').join('\n')
        : String(result?.content ?? '');
      if (
        !denied &&
        request.name === 'Read' &&
        typeof request.input?.file_path === 'string'
      ) {
        const path = resolve(seen.cwd ?? '/', request.input.file_path);
        for (const file of files)
          if (
            file.removalFile &&
            file.paths.includes(path) &&
            showsWholeFile(file, output)
          )
            removalReads.add(file.removalFile);
      }
      if (denied) direct(output, false);
      else if (request.name === 'Bash')
        bash.push({
          command: String(request.input?.command ?? ''),
          cwd: seen.cwd ?? '/',
          output,
          incomplete: !result
        });
      else
        direct(
          output,
          skill ||
            (request.name === 'Read' &&
              resolve(seen.cwd ?? '/', request.input?.file_path ?? '') ===
                target.path)
        );
    }
    const shell = shellLoads(bash, files, target?.name);
    const confirmed =
      target && !conflict && (delivered || shell.invoked.has(target.name));
    return {
      ...observations(said, events),
      said,
      text: final ? String(final.result ?? '') : null,
      subtype: String(final?.subtype ?? ''),
      error: final?.is_error === true,
      ...(init?.model ? { model: String(init.model) } : {}),
      version: String(init?.claude_code_version ?? ''),
      skills: (init?.skills ?? []) as string[],
      commands: (init?.slash_commands ?? []) as string[],
      invoked: confirmed ? [target.name] : [],
      ...(target?.removalFiles && {
        removalReads: conflict
          ? []
          : [...new Set([...shell.removalReads, ...removalReads])]
      }),
      loadUnconfirmed:
        !confirmed && (conflict || uncertain || shell.unconfirmed),
      denials,
      cost_usd: metric(final?.total_cost_usd),
      tokens: {
        input: metric(usage.input_tokens),
        output: metric(usage.output_tokens),
        cache_read: metric(usage.cache_read_input_tokens),
        cache_write: metric(usage.cache_creation_input_tokens)
      },
      turns: metric(final?.num_turns),
      duration_ms: metric(final?.duration_ms) ?? undefined
    };
  }
};

/**
 * What Codex is started with beyond the model, for the run and for the look before it.
 *
 * A login with ChatGPT brings the account's connected services and plugins with it, and those
 * reach real remotes: both are off, as are the web and the skills Codex ships itself.
 * A login shell would read this machine's profile.
 */
const CODEX_CONFIG = [
  'features.apps=false',
  'features.plugins=false',
  'web_search="disabled"',
  'skills.bundled.enabled=false',
  'allow_login_shell=false'
].flatMap((setting) => ['-c', setting]);

/** A word of a shell command without its quotes. */
const unquoted = (word: string) =>
  word.replaceAll(
    /'([^']*)'|"((?:[^"\\]|\\.)*)"|\\(.)/gs,
    (_, single?: string, double?: string, escaped?: string) =>
      single ?? double?.replaceAll(/\\([$`"\\])/g, '$1') ?? escaped ?? ''
  );

type CodexCommand = { script: string; argv?: string[] };

const shellName = /^(bash|sh|dash|zsh)$/;
const printedWord = /(?:[^\s'"\\;&|<>()]|\\.|'[^']*'|"(?:[^"\\]|\\.)*")+/gs;

function codexCommand(value: unknown): CodexCommand | undefined {
  const printed = nonblank(value);
  const words = printed ? value.match(printedWord) : value;
  // Shell syntax in a plain stream command is part of the script, not an argv envelope.
  const envelope =
    !printed ||
    (/^[ \t]*$/.test(value.replaceAll(printedWord, '')) &&
      Array.isArray(words) &&
      words.every((word) => !word.startsWith('#')));
  const argv = printed && Array.isArray(words) ? words.map(unquoted) : words;
  if (
    envelope &&
    Array.isArray(argv) &&
    argv.every((word) => typeof word === 'string') &&
    argv.length >= 3 &&
    shellName.test(basename(argv[0]!)) &&
    /^-l?c$/.test(argv[1]!)
  ) {
    // Arguments after the script start at Bash's $0.
    return nonblank(argv[2]) ? { script: argv[2], argv } : undefined;
  }
  return printed ? { script: value } : undefined;
}

function sameCodexCommand(
  first: CodexCommand | undefined,
  second: CodexCommand | undefined
) {
  return (
    first &&
    second &&
    first.script === second.script &&
    (!first.argv ||
      !second.argv ||
      (first.argv.length === second.argv.length &&
        first.argv.every((word, at) => word === second.argv?.[at])))
  );
}

function commandDirectory(value: unknown): string | undefined {
  if (!nonblank(value) || !value.isWellFormed()) return undefined;
  let path = value;
  if (/^file:\/\//i.test(value)) {
    // URL parsing repairs some inputs and drops parent segments before decoding.
    if (
      !/^file:\/\/(?:localhost)?\/[^\s?#\\]*$/i.test(value) ||
      /\/(?:\.|%2e){2}(?=\/|$)/i.test(value) ||
      Array.from(value).some(
        (char) => char.charCodeAt(0) < 32 || char.charCodeAt(0) === 127
      )
    )
      return undefined;
    try {
      path = fileURLToPath(value, { windows: false });
    } catch {
      return undefined;
    }
  }
  if (!path.startsWith('/') || path.includes('\0')) return undefined;
  const parts = path.split('/');
  if (parts.includes('..')) return undefined;
  return '/' + parts.filter((part) => part && part !== '.').join('/');
}

/** One item of Codex's — from its stream, or from a session record, which spells it differently. */
function codexStep(
  item: Record<string, any>,
  started = false
): Record<string, any>[] {
  const tool = (name: string, input: object) => ({
    type: 'tool_use',
    name,
    input,
    output: String(item.aggregated_output ?? ''),
    id: item.id,
    incomplete: started || item.status === 'in_progress',
    failed:
      item.status === 'failed' ||
      (typeof item.exit_code === 'number' && item.exit_code !== 0),
    cwd: String(item.cwd ?? '/')
  });
  switch (item.type) {
    case 'agent_message':
      return [{ type: 'text', text: String(item.text ?? '') }];
    case 'command_execution':
    case 'CommandExecution':
      return [
        tool('Bash', {
          command:
            codexCommand(item.command)?.script ?? String(item.command ?? '')
        })
      ];
    case 'file_change':
    case 'FileChange':
      return (
        Array.isArray(item.changes)
          ? item.changes.map((c: Record<string, any>) => [c.path, c.kind])
          : Object.entries(item.changes ?? {}).map(([path, c]) => [
              path,
              (c as Record<string, any>).type
            ])
      ).map(([path, kind]) =>
        tool(kind === 'add' ? 'Write' : 'Edit', { file_path: path })
      );
    case 'mcp_tool_call':
    case 'web_search':
      return [tool(item.type, {})];
    default:
      return [];
  }
}

/**
 * Start Codex, and once it is done print its session records behind its own output, each after
 * a line that says so. They lie in the namespace's memory and are gone with it.
 */
const RECORD = 'session.record';
const WITH_RECORDS = `"$@"; code=$?
find "$HOME/.codex/sessions" -type f -name '*.jsonl' 2>/dev/null | while IFS= read -r file; do
  printf '\\n{"type":"${RECORD}"}\\n'; cat "$file"; echo
done
exit $code`;

interface ShellReading {
  paths: string[];
  complete: boolean;
  project?: (text: string, precedingLines?: number) => string;
  python?: boolean;
  headingBase?: string;
}

const reader = /^(cat|head|tail|sed|nl)$/;

const pythonText = (text: string) => text.replaceAll(/\r\n?/g, '\n');
const fileLines = (text: string) => text.match(/[^\n]*\n|[^\n]+$/g) ?? [];
const sedAddress = /^(\d+)(?:,(\d+|\$))?p$/;

/** Output content before supported line numbering, for reads sharing one result. */
function readProjection(name: string, args: string[]): ShellReading['project'] {
  const [option = '', value = ''] = args;
  if (name === 'cat') return (text) => text;
  if (name === 'nl' || name === 'grep')
    return (text) => (text && !text.endsWith('\n') ? text + '\n' : text);
  if (name === 'python3') {
    const slice = /\.read\(\)\[(\d*):(\d*)\]\)$/.exec(value);
    return (text) => {
      // Python's default text mode translates newlines before slicing.
      const read = pythonText(text);
      const output = slice
        ? Array.from(read)
            .slice(Number(slice[1]), slice[2] ? Number(slice[2]) : undefined)
            .join('')
        : read;
      return output + '\n';
    };
  }
  const select = (start: number, end?: number) => (text: string) =>
    fileLines(text).slice(start, end).join('');
  if (name === 'sed' && option === '-n') {
    const range = sedAddress.exec(value);
    if (range) {
      const start = Number(range[1]);
      const end =
        range[2] === '$'
          ? Infinity
          : Math.max(start, Number(range[2] ?? start));
      return (text, precedingLines = 0) =>
        start > 0
          ? select(
              Math.max(0, start - 1 - precedingLines),
              Math.max(0, end - precedingLines)
            )(text)
          : '';
    }
  } else if (name === 'head' || name === 'tail') {
    const count =
      option === '-n' ? value : /^-\d+$/.test(option) ? option.slice(1) : '10';
    if (option.startsWith('-') && option !== '-n' && !/^-\d+$/.test(option))
      return undefined;
    if (name === 'tail' && /^\+\d+$/.test(count))
      return select(Math.max(0, Number(count) - 1));
    if (/^\d+$/.test(count)) {
      const size = Number(count);
      return name === 'head' || size === 0 ? select(0, size) : select(-size);
    }
  }
  return undefined;
}

function shellTokens(script: string): string[] {
  return (
    `${script}\n`.match(
      /#[^\n]*|(?:[^\s'"\\;&|<>()]|\\.|'[^']*'|"(?:[^"\\]|\\.)*")+|&&|\|\||[;&|()\n]/gs
    ) ?? []
  );
}

function loopOperands(
  items: string[],
  cwd: string | undefined,
  expand: (word: string) => string[],
  globPaths: (pattern: string) => string[]
): string[] | undefined {
  const values: string[] = [];
  const base = cwd ?? '/';
  for (const item of items) {
    if (/[`\\]|'[^']*\$/.test(item)) return undefined;
    const word = unquoted(item);
    const [path, ...extra] = expand(word);
    if (!path || extra.length || path.includes('$')) return undefined;
    if (word !== path && !item.includes('"') && /\s/.test(path))
      return undefined;
    if (!/[*?[{]/.test(path)) {
      values.push(path);
      continue;
    }
    const absolute = path.startsWith('/');
    if (/["'{]/.test(item) || (!cwd && !absolute)) return undefined;
    const matches = globPaths(resolve(base, path));
    if (!matches.length) return undefined;
    values.push(
      ...matches.map((match) =>
        absolute ? match : relative(base, match) || '.'
      )
    );
  }
  return values;
}

/** Resolve only supported file operands. Relative reads require a known directory. */
function readings(
  script: string,
  cwd: string | undefined,
  knownDirectory: (path: string) => boolean,
  globPaths: (pattern: string) => string[],
  completed: boolean,
  named = new Map([['HOME', [HOME_INSIDE]]]),
  shell = 'bash'
): ShellReading[] | undefined {
  if (cwd) named.set('PWD', [cwd]);
  let stack: (string | undefined)[] = [];
  let guardedDirectory = false;
  const parents: {
    cwd: typeof cwd;
    named: typeof named;
    stack: typeof stack;
    guardedDirectory: boolean;
  }[] = [];
  const expand = (word: string, variables: typeof named) =>
    [...variables].reduce(
      (words, [name, values]) =>
        words.flatMap((one) => {
          const parts = one.split(
            new RegExp(String.raw`\$(?:${name}\b|\{${name}\})`)
          );
          return parts.length > 1 ? values.map((v) => parts.join(v)) : [one];
        }),
      [word.replaceAll(/(^|[\s'"(])~(?=\/|$)/g, `$1${HOME_INSIDE}`)]
    );
  const filled = (word: string) => expand(word, named);
  const changeDirectory = (
    name: string,
    dirs: string[]
  ): string | undefined => {
    const [dir] = dirs;
    if (name === 'popd' || (name === 'pushd' && !dirs.length)) {
      if (dirs.length) return undefined;
      const top = stack.pop();
      if (name === 'pushd') stack.push(cwd);
      return top;
    }
    if (dirs.length > 1 || dir === '') return undefined;
    if (name === 'cd' && dir === '-') return named.get('OLDPWD')?.[0];
    if (name === 'pushd') stack.push(cwd);
    const dest = dir ?? named.get('HOME')?.[0];
    if (!dest || /^[-+]/.test(dest) || (!cwd && !dest.startsWith('/')))
      return undefined;
    // Resolving a/.. lexically loses the fact that Bash must first enter a.
    let path = dest.startsWith('/') ? '/' : (cwd ?? '/');
    for (const part of dest.split('/')) {
      path = resolve(path, part);
      if (!knownDirectory(path)) return undefined;
    }
    return path;
  };
  const found: ShellReading[] = [];
  let raw: string[] = [];
  let previous = '';
  let operands: string[] = [];
  let pipeline: ShellReading | undefined;
  const tokens = shellTokens(script);
  let loop:
    | {
        binding: string;
        values: ArrayIterator<string>;
        body: number;
        depth: number;
      }
    | undefined;
  for (let cursor = 0; cursor < tokens.length; cursor++) {
    const token = tokens[cursor]!;
    if (token === '&') return undefined;
    if (
      token.startsWith('#') ||
      (token === '\n' && !raw.length && previous !== ')')
    )
      continue;
    if (!/^(?:&&|\|\||[;&|()\n])$/.test(token)) {
      raw.push(token);
      continue;
    }
    const words = raw.map(unquoted);
    if (raw[0] === 'for') {
      const [, binding, keyword, ...items] = raw;
      if (
        loop ||
        previous === '|' ||
        !binding ||
        !/^[A-Za-z_]\w*$/.test(binding) ||
        keyword !== 'in' ||
        (token !== ';' && token !== '\n')
      )
        return undefined;
      const values = loopOperands(items, cwd, filled, globPaths);
      // The list expands at the loop header. Only the body runs again for each binding.
      let body = cursor + 1;
      while (tokens[body] === '\n' || tokens[body]?.startsWith('#')) body++;
      if (tokens[body] !== 'do' || !values?.length) return undefined;
      const iterator = values.values();
      named.set(binding, [iterator.next().value!]);
      loop = { binding, values: iterator, body, depth: parents.length };
      raw = [];
      previous = ';';
      cursor = body;
      continue;
    }
    if (raw[0] === 'done') {
      if (
        !loop ||
        raw.length !== 1 ||
        loop.depth !== parents.length ||
        token === '|'
      )
        return undefined;
      const next = loop.values.next();
      if (!next.done) {
        named.set(loop.binding, [next.value]);
        raw = [];
        previous = ';';
        cursor = loop.body;
        continue;
      }
      loop = undefined;
    } else {
      const start = words.findIndex(
        (word) => !/^(?:do|then|else|done|fi|esac|command|\w+=.*)$/.test(word)
      );
      const [tool = '', ...args] = start < 0 ? [] : words.slice(start);
      const name = basename(tool);
      if (/^(if|while|until|case)$/.test(name)) return undefined;
      const childShell = shellName.test(name);
      const sedAt =
        name === 'sed'
          ? start
          : name === 'xargs' && previous === '|'
            ? words.indexOf('sed', start + 1)
            : -1;
      if (
        raw.some(
          (part, i) =>
            /'[^']*\$|\\\$/.test(part) &&
            !(childShell && i === start + 2) &&
            !(
              sedAt >= 0 &&
              i === sedAt + 2 &&
              words[sedAt + 1] === '-n' &&
              sedAddress.test(words[i]!)
            )
        )
      )
        return undefined;
      const [option, script] = args;
      const local = previous === '|' || token === '|';
      const upstream = pipeline;
      pipeline = undefined;
      const conditional =
        previous === '&&' ||
        previous === '||' ||
        /^(then|else|do)$/.test(words[0] ?? '');
      const assign = (values: string[], env: typeof named) => {
        for (const word of values) {
          const [, key, value] = /^(\w+)=(.*)$/s.exec(word) ?? [];
          if (!key || value === undefined) continue;
          if (conditional) env.delete(key);
          else env.set(key, expand(value, new Map([...named, ...env])));
        }
      };
      // Prefix assignments reach a child process, but the shell expands arguments first.
      if (!tool || name === 'export') {
        if (!local) assign(tool ? args : words, named);
      } else if (name === 'unset') {
        if (!local) for (const key of args) named.delete(key);
      } else if (name === 'cd' || name === 'pushd' || name === 'popd') {
        if (token === '|') return undefined;
        if (!local) {
          const operands = option === '--' ? args.slice(1) : args;
          const before = cwd;
          // A read reached through && can use the directory its chain entered.
          const guarded = completed && previous === '&&' && token === '&&';
          cwd =
            (conditional && !guarded) ||
            start !== 0 ||
            (name !== 'cd' && shell !== 'bash')
              ? undefined
              : changeDirectory(name, operands.flatMap(filled));
          if (!cwd || !knownDirectory(cwd)) {
            cwd = undefined;
            stack = [];
          }
          guardedDirectory ||= guarded && cwd !== undefined;
          if (before && cwd) named.set('OLDPWD', [before]);
          else named.delete('OLDPWD');
          if (cwd) named.set('PWD', [cwd]);
          else named.delete('PWD');
        }
      } else if (childShell && /^-l?c$/.test(option ?? '') && script) {
        const argument = raw[start + 2] ?? '';
        let innerScript = script;
        if (script.includes('$') && !/^'[^']*'$/.test(argument)) {
          if (!/^"[^"\\]*"$/.test(argument)) return undefined;
          const expanded = filled(script);
          if (
            expanded.length !== 1 ||
            !expanded[0] ||
            expanded[0].includes('$')
          )
            return undefined;
          innerScript = expanded[0];
        }
        const env = new Map([['HOME', named.get('HOME') ?? ['$HOME']]]);
        const oldpwd = named.get('OLDPWD');
        if (oldpwd) env.set('OLDPWD', oldpwd);
        assign(words.slice(0, start), env);
        const inner = readings(
          innerScript,
          cwd,
          knownDirectory,
          globPaths,
          completed,
          env,
          name
        );
        if (!inner) return undefined;
        if (token === '|') {
          if (inner.length === 1) pipeline = inner[0];
          else for (const read of inner) read.project = undefined;
        }
        found.push(...inner);
      } else if (name === 'printf' || name === 'echo') {
        if (token === '|')
          operands = (name === 'printf' ? args.slice(1) : args).flatMap(filled);
        else if (args.some((arg) => /[$`]|\\(?:x|[0-7])/.test(arg)))
          return undefined;
      } else if (!/^(true|false|ls|tree|stat|file|wc|test|fd)$/.test(name)) {
        const base = cwd;
        const piped = previous === '|' && name === 'xargs';
        const values = args.filter((arg) => !arg.startsWith('-'));
        const search = name === 'grep' && option === '-n' && script === '';
        let paths: string[] = [];
        if (piped && reader.test(values[0] ?? '')) paths = operands;
        else if (search) paths = args.slice(2).flatMap(filled);
        else if (name === 'python3' && option === '-c') {
          const file =
            /^print\(open\(['"]([^'"]+)['"]\)\.read\(\)(?:\[\d*:\d*\])?\)$/.exec(
              script ?? ''
            )?.[1];
          if (file) paths = [file];
        } else if (reader.test(name)) {
          if (
            name === 'sed' ||
            (name === 'nl' && args.includes('-s')) ||
            (name !== 'cat' && option === '-n')
          )
            values.shift();
          paths = values.flatMap(filled);
        }
        // Without a cwd, only absolute operands can establish the source.
        if (
          !base &&
          (!paths.length || paths.some((word) => !word.startsWith('/')))
        )
          return undefined;
        if (paths.length || previous !== '|' || !reader.test(name)) {
          const tool = values[0] ?? '';
          const readerName = piped ? tool : name;
          const result = {
            paths: paths.map((word) => resolve(base ?? '/', word)),
            complete: piped || search,
            python: name === 'python3',
            headingBase:
              readerName === 'head' || readerName === 'tail'
                ? (base ?? '/')
                : undefined,
            project: piped
              ? readProjection(tool, args.slice(args.indexOf(tool) + 1))
              : readProjection(name, args)
          };
          found.push(result);
          if (token === '|') pipeline = result;
        } else if (upstream) {
          const { project } = upstream;
          const filter = readProjection(name, args);
          upstream.project =
            project && filter
              ? (text, precedingLines) => filter(project(text, precedingLines))
              : undefined;
          if (token === '|') pipeline = upstream;
        }
      }
      if (token !== '|' || !/^(echo|printf)$/.test(name)) operands = [];
    }
    if (token === '(') {
      parents.push({ cwd, named, stack, guardedDirectory });
      named = new Map(named);
      stack = [...stack];
      guardedDirectory = false;
    } else if (token === ')') {
      const parent = parents.pop();
      if (!parent) return undefined;
      ({ cwd, named, stack, guardedDirectory } = parent);
    } else if (guardedDirectory && token === '||') {
      return undefined;
    } else if (guardedDirectory && (token === ';' || token === '\n')) {
      // Later commands can run even if the guarded directory change was skipped.
      cwd = undefined;
      named.delete('OLDPWD');
      named.delete('PWD');
      stack = [];
      guardedDirectory = false;
    }
    raw = [];
    previous = token;
  }
  return parents.length || loop ? undefined : found;
}

function skillFiles(
  { installed }: Seen,
  target: InstalledSkill | undefined,
  client: ClientName
) {
  const { skills: paths } = JSON.parse(
    readFileSync(join(ROOT, '.claude-plugin', 'plugin.json'), 'utf8')
  ) as { skills: string[] };
  // The manifest also names the core, which holds scripts and no instructions.
  const skills = paths.filter((path) => basename(path) !== core);
  return skills.flatMap((path) => {
    const name = basename(path);
    const root = join(ROOT, path);
    return readdirSync(root, { recursive: true, withFileTypes: true })
      .filter((file) => file.isFile() && basename(file.parentPath) !== 'evals')
      .map((file) => {
        const source = join(file.parentPath, file.name);
        const main = source === join(root, 'SKILL.md');
        const own = main && name === target?.name;
        const removed = target?.removalFiles?.find(
          (cut) => cut.file === relative(ROOT, source)
        );
        const text = own
          ? target.text
          : (removed?.text ?? readFileSync(source, 'utf8'));
        const body = main ? instructionBody(text) : text;
        return {
          name,
          paths: [
            ...installed.map((dir) =>
              join(
                dir,
                client === 'claude' ? relative('skills', path) : name,
                relative(root, source)
              )
            ),
            ...(own ? [target.path] : [])
          ],
          text,
          body: body.replaceAll('\r\n', '\n'),
          metadata: lines(text.slice(0, text.length - body.length)),
          main,
          variant: own && target.variant,
          eligible: main || name !== target?.name || !target.variant,
          removalFile: removed?.file
        };
      });
  });
}

interface ShellOutput {
  command: string;
  cwd: string;
  output: string;
  incomplete?: boolean;
  failed?: boolean;
}

type SkillFile = ReturnType<typeof skillFiles>[number];

const shellPathOrder = (a: string, b: string) =>
  Buffer.compare(Buffer.from(a), Buffer.from(b));

function matchingFiles(files: SkillFile[], path: string, glob: boolean) {
  const matches = files.flatMap((file) => {
    // Several install paths can name the same file within one expansion.
    const match = file.paths.find(
      (at) => at === path || (glob && matchesGlob(at, path))
    );
    return match ? [{ file, match }] : [];
  });
  return matches.sort((a, b) => shellPathOrder(a.match, b.match));
}

function loopGlobPaths(files: SkillFile[], pattern: string) {
  const dirs = new Set<string>();
  for (const { paths } of files) {
    for (const path of paths) {
      for (
        let dir = dirname(path);
        dir !== '/' && !dirs.has(dir);
        dir = dirname(dir)
      )
        dirs.add(dir);
    }
  }
  return [
    ...matchingFiles(files, pattern, true).map(({ match }) => match),
    ...[...dirs].filter((dir) => matchesGlob(dir, pattern))
  ].sort(shellPathOrder);
}

// grep keeps indentation after the colon. nl can supply a space of its own.
const instructionViews = (text: string) => [
  text,
  text.replaceAll(/^[ \t]*\d+(?:\t|:)/gm, ''),
  text.replaceAll(/^[ \t]*\d+: /gm, '')
];

const showsWholeFile = (file: SkillFile, output: string) =>
  !!file.text.trim() &&
  instructionViews(output.replaceAll('\r\n', '\n')).some((part) =>
    part.includes(file.text.replaceAll('\r\n', '\n').trim())
  );

/** A path can corroborate a read, but cannot attribute another skill's shared lines. */
function instructionEvidence(
  output: string,
  files: SkillFile[],
  command = '',
  python = false
) {
  const bodyOf = (file: SkillFile) =>
    python ? pythonText(file.body) : file.body;
  const textOf = (file: SkillFile) =>
    python ? pythonText(file.text) : file.text;
  const text = output.replaceAll('\r\n', '\n');
  const views = instructionViews(text);
  const plain = views[1]!;
  const block = (value: string) => `\n${value.trim()}\n`;
  const blocks = views.map(block);
  const visible = lines(plain);
  const fragments = (file: SkillFile) =>
    visible.filter(
      (line) =>
        /\p{L}/u.test(line) &&
        !file.metadata.includes(line) &&
        bodyOf(file).includes(line)
    );
  const whole = files.filter((file) => {
    const body = bodyOf(file);
    return (
      file.main &&
      body.trim() &&
      blocks.some((value) => value.includes(block(body)))
    );
  });

  const confirms = (file: SkillFile, mixed: boolean, partial: boolean) => {
    const specific = (value: string) =>
      !files.some(
        (other) =>
          (other.name !== file.name || !other.eligible) &&
          textOf(other).includes(value)
      );
    const body = bodyOf(file).trim();
    if (
      (whole.includes(file) || output.includes(textOf(file))) &&
      !command.includes(body) &&
      (!mixed || specific(body))
    )
      return true;
    if (!partial) return false;
    const own = new Set(lines(body));
    return fragments(file).some(
      (line) =>
        (own.has(line) || [...line].length >= 40) &&
        !command.includes(line) &&
        (!(mixed || file.variant) || specific(line))
    );
  };
  // A complete body explains only the lines where it appeared in the output.
  const unexplainedLines = () => {
    const covered = new Set<number>();
    for (const [at, view] of views.entries()) {
      const contents = blocks[at]!;
      const padding = view.slice(0, view.length - view.trimStart().length);
      const leadingLines = padding.split('\n').length - 1;
      for (const file of whole) {
        const body = block(bodyOf(file));
        const bodyLines = body.split('\n').length - 2;
        let start = contents.indexOf(body);
        while (start !== -1) {
          const first =
            leadingLines + contents.slice(0, start).split('\n').length - 1;
          for (let line = first; line < first + bodyLines; line++)
            covered.add(line);
          start = contents.indexOf(body, start + body.length - 1);
        }
      }
    }
    return plain
      .split('\n')
      .filter((_, at) => !covered.has(at))
      .join('\n');
  };
  // Short excerpts and lines behind unknown prefixes can rule out absence.
  const possible = (file: SkillFile) => {
    if (whole.includes(file) || output.includes(textOf(file))) return true;
    const remainder = unexplainedLines();
    const instruction = (line: string) =>
      /\p{L}/u.test(line) && !file.metadata.includes(line);
    return (
      lines(remainder).some(
        (line) => instruction(line) && bodyOf(file).includes(line)
      ) ||
      lines(bodyOf(file)).some(
        (line) => instruction(line) && remainder.includes(line)
      )
    );
  };
  const identified = () =>
    whole.some((file) =>
      blocks.some((value) => block(textOf(file)).endsWith(value))
    ) ||
    (visible.length &&
      files.some((file) =>
        visible.every((line) => file.metadata.includes(line))
      ));
  return { whole, visible, confirms, possible, identified };
}

function directLoad(
  output: string,
  files: SkillFile[],
  name?: string,
  target?: string
) {
  const skill = files.find((file) => file.main && file.name === name);
  const { whole, confirms, possible } = instructionEvidence(output, files);
  const confirmed =
    !!skill &&
    whole.every((file) => file === skill) &&
    confirms(skill, false, true);
  return {
    confirmed,
    unconfirmed:
      !confirmed &&
      (name === target ||
        files.some(
          (file) => file.main && file.name === target && possible(file)
        ))
  };
}

type BoundRead = {
  file: SkillFile;
  operation: ShellReading;
  projected?: string;
  heading?: { path: string; base: string };
};
type OutputSpan = { start: number; end: number };

const onlyMetadata = (file: SkillFile, output: string) =>
  lines(output).every((line) => file.metadata.includes(line));

/** Attribute each read to its own span of the combined output. */
function readOutputs(
  output: string,
  reads: BoundRead[],
  files: SkillFile[],
  command: string,
  whole: SkillFile[]
) {
  const raw = output.replaceAll('\r\n', '\n');
  const views = instructionViews(raw).map((text) => text.split('\n'));
  const rows = views[0]!;
  const offsets = [0];
  for (const row of rows) offsets.push(offsets.at(-1)! + row.length + 1);
  type Part = BoundRead & OutputSpan & { output: string };
  function* spans(
    chunk: string,
    from: number,
    canJoin = false,
    until = raw.length,
    joinedStart = false,
    heading?: BoundRead['heading']
  ) {
    const expected = chunk.split('\n');
    for (let at = 0; at + expected.length <= rows.length; at++) {
      const row = rows[at]!;
      // The preceding file may have ended on this file's first line.
      const suffix =
        joinedStart &&
        expected.length > 1 &&
        row.endsWith(expected[0]!) &&
        !views.some((view) => view[at] === expected[0])
          ? row.length - expected[0]!.length
          : 0;
      const rowStart = offsets[at]! + suffix;
      const start = Math.max(from, rowStart);
      if (start >= until) break;
      const column = start - offsets[at]!;
      if (column > row.length) continue;
      const first = column
        ? instructionViews(row.slice(column))
        : views.map((view) => view[at]!);
      const last = at + expected.length - 1;
      for (const [style, firstLine] of first.entries()) {
        const view = views[style]!;
        const lastLine = at === last ? firstLine : view[last]!;
        if (
          !expected.every((line, index) => {
            const actual = index === 0 ? firstLine : view[at + index]!;
            if (index === 0 && heading) {
              const label = /^==> (.+) <==$/.exec(actual)?.[1];
              return (
                label !== undefined &&
                resolve(heading.base, label) === heading.path
              );
            }
            return canJoin && at + index === last
              ? actual.startsWith(line)
              : actual === line;
          })
        )
          continue;
        const span = {
          start,
          end:
            offsets[last]! +
            rows[last]!.length -
            lastLine.length +
            (heading && expected.length === 1
              ? lastLine.length
              : expected.at(-1)!.length)
        };
        if (span.end <= until) yield span;
      }
    }
  }
  const overlaps = (a: OutputSpan, b: OutputSpan) =>
    a.start < b.end && b.start < a.end;
  const occurrences = (
    chunk: string,
    canJoin = false,
    joinedStart = false,
    heading?: BoundRead['heading']
  ) => {
    if (!chunk) return [];
    const matches = [];
    let start = -1;
    for (const span of spans(
      chunk,
      0,
      canJoin,
      raw.length,
      joinedStart,
      heading
    )) {
      if (span.start === start) continue;
      matches.push(span);
      start = span.start;
    }
    return matches;
  };
  const contains = (outer: OutputSpan, inner: OutputSpan) =>
    outer.start <= inner.start && inner.end <= outer.end;
  const projected = reads.flatMap(({ projected, ...read }) => {
    if (projected === undefined) return [];
    const output = projected.replaceAll('\r\n', '\n');
    const chunk = output.replace(/^\n+|\n+$/g, '');
    const pattern = read.heading
      ? `==> ${read.heading.path} <==\n${output}`.replace(/\n+$/g, '')
      : chunk;
    return [
      { ...read, chunk, pattern, canJoin: !!output && !output.endsWith('\n') }
    ];
  });
  const nonempty = projected.filter(({ pattern }) => pattern);
  const full = [
    ...new Set([...whole, ...reads.map(({ file }) => file)])
  ].flatMap((file) =>
    occurrences(
      file.text.replaceAll('\r\n', '\n').replace(/^\n+|\n+$/g, ''),
      !file.text.endsWith('\n'),
      true
    ).map((span) => ({ file, ...span }))
  );
  const bodies = whole.flatMap((file) =>
    occurrences(file.body.trim())
      .filter((span) => !full.some((other) => overlaps(span, other)))
      .map((span) => ({ file, ...span }))
  );
  // Shared lines and excerpts cannot consume part of a longer exact projection.
  const projections = nonempty.flatMap(({ file, pattern, canJoin, heading }) =>
    occurrences(pattern, canJoin, !heading, heading).map((span) => ({
      file,
      ...span
    }))
  );
  const exact = [...full, ...bodies, ...projections];
  const reserved = exact.filter(
    (span) =>
      !exact.some(
        (other) =>
          contains(other, span) &&
          (other.start < span.start || span.end < other.end)
      )
  );
  const compatible = (
    file: SkillFile,
    span: OutputSpan,
    other: OutputSpan & { file: SkillFile }
  ) =>
    !overlaps(span, other) ||
    (contains(span, other) && (other.file === file || contains(other, span)));
  function* candidates(
    {
      file,
      operation,
      chunk,
      pattern,
      canJoin,
      heading
    }: (typeof projected)[number],
    from: number,
    until = raw.length,
    allowExactPartition = false
  ) {
    const accepts = (span: OutputSpan) =>
      span.end <= until &&
      reserved.every((other) => compatible(file, span, other));
    for (const span of spans(pattern, from, canJoin, until, false, heading)) {
      if (allowExactPartition || accepts(span))
        yield { ...span, output: chunk };
    }
    if (operation.complete || operation.python || heading) return;
    const body = file.body.trim();
    if (
      body &&
      body !== chunk &&
      chunk.includes(body) &&
      instructionEvidence(body, files, command).confirms(file, true, true)
    ) {
      for (const span of spans(body, from, false, until)) {
        if (accepts(span)) yield { ...span, output: body };
      }
    }
    // A direct read can return an excerpt specific to its file.
    for (const [at, row] of views[1]!.entries()) {
      const start = offsets[at]!;
      if (start >= until) break;
      const span = { start, end: start + rows[at]!.length };
      if (start < from || !accepts(span)) continue;
      const line = row.trim();
      if (
        line &&
        chunk.includes(line) &&
        instructionEvidence(line, files, command).confirms(file, true, true)
      )
        yield { ...span, output: line };
    }
  }
  const hasSurplus = ({ start, end }: OutputSpan) => {
    const unused = raw.slice(start, end);
    if (!unused.trim()) return false;
    if (
      reserved.some(
        (span) =>
          overlaps({ start, end }, span) &&
          raw.slice(Math.max(start, span.start), Math.min(end, span.end)).trim()
      )
    )
      return true;
    const visible = lines(instructionViews(unused)[1]!);
    if (
      visible.some((line) =>
        reads.some(
          ({ file }) =>
            file.metadata.includes(line) &&
            /\p{L}/u.test(line) &&
            !files.some((other) => other !== file && other.text.includes(line))
        )
      )
    )
      return true;
    return nonempty.some(
      (read) =>
        !candidates(read, start, end).next().done ||
        visible.some(
          (line) =>
            read.chunk.includes(line) &&
            instructionEvidence(line, files, command).confirms(
              read.file,
              true,
              true
            )
        )
    );
  };
  const atBoundary = (end: number) =>
    end === 0 || end === raw.length || raw[end] === '\n';
  const canLeaveGap = (start: number, end: number) =>
    start === end || (atBoundary(start) && !hasSurplus({ start, end }));
  const gapsBetween = (parts: Part[]) => [
    ...parts.map(({ start }, index) => ({
      start: parts[index - 1]?.end ?? 0,
      end: start
    })),
    { start: parts.at(-1)?.end ?? 0, end: raw.length }
  ];
  const remainder = (gaps: OutputSpan[]) =>
    gaps.map(({ start, end }) => raw.slice(start, end)).join('\n');

  // Exact projections can partition a reserved block when the result accounts for it all.
  if (projected.length === reads.length && nonempty.length) {
    type Assigned = { part: Part; count: number; previous?: Assigned };
    let assignments = new Map<number, Assigned | undefined>([[0, undefined]]);
    for (const read of nonempty) {
      const next = new Map(assignments);
      for (const [from, previous] of assignments) {
        const count = (previous?.count ?? 0) + 1;
        for (const span of candidates(read, from, raw.length, true)) {
          if (
            count > (next.get(span.end)?.count ?? 0) &&
            canLeaveGap(from, span.start)
          )
            next.set(span.end, {
              part: { ...read, ...span },
              count,
              previous
            });
        }
      }
      assignments = next;
    }
    let best: Assigned | undefined;
    for (const [end, assigned] of assignments) {
      if (
        assigned &&
        assigned.count > (best?.count ?? 0) &&
        canLeaveGap(end, raw.length)
      )
        best = assigned;
    }
    if (best) {
      const parts: Part[] = [];
      for (
        let entry: Assigned | undefined = best;
        entry;
        entry = entry.previous
      )
        parts.push(entry.part);
      parts.reverse();
      const missing = best.count !== nonempty.length;
      return {
        parts,
        remainder: remainder(gapsBetween(parts)),
        missing,
        surplus: false,
        complete: !missing,
        outOfOrder: false
      };
    }
  }

  // Keep independent evidence outside conflicting output when no assignment accounts for it.
  const parts: Part[] = [];
  let end = 0;
  let missing = false;
  let outOfOrder = false;
  for (const read of nonempty) {
    let span: (OutputSpan & { output: string }) | undefined;
    for (const found of candidates(read, end)) {
      if (!span || found.start < span.start) span = found;
    }
    if (!span) {
      missing = true;
      continue;
    }
    if (!atBoundary(end) && span.start !== end) {
      outOfOrder = true;
      break;
    }
    end = span.end;
    parts.push({ ...read, ...span });
  }
  const gaps = gapsBetween(parts);
  // Crossing exact spans leave those reads missing. Keep independently matched spans.
  const contested =
    missing && reads.length > 1
      ? reserved
          .filter((span) =>
            reserved.some(
              (other) =>
                overlaps(span, other) &&
                !contains(span, other) &&
                !contains(other, span)
            )
          )
          .sort((a, b) => a.start - b.start)
      : [];
  const surplus = gaps.some(({ start, end }) => {
    for (const span of contested) {
      if (span.start >= end) break;
      if (span.end <= start) continue;
      if (start < span.start && hasSurplus({ start, end: span.start }))
        return true;
      start = span.end;
    }
    return start < end && hasSurplus({ start, end });
  });
  return {
    parts,
    remainder: remainder(gaps),
    missing,
    surplus,
    complete:
      parts.length + projected.length - nonempty.length === reads.length,
    outOfOrder: outOfOrder || !atBoundary(end)
  };
}

/** One shell event can combine multiple files in a single unlabelled output. */
function shellLoads(
  steps: ShellOutput[],
  files: ReturnType<typeof skillFiles>,
  target?: string
) {
  const invoked = new Set<string>();
  const removalReads = new Set<string>();
  const own = files.find((file) => file.main && file.name === target);
  let unconfirmed = false;
  for (const { command, cwd, output, incomplete, failed } of steps) {
    unconfirmed ||= !!incomplete;
    const parsed = readings(
      command,
      cwd,
      (dir) =>
        dir === cwd ||
        dir === '/' ||
        cwd.startsWith(dir + '/') ||
        files.some(({ paths }) =>
          paths.some((path) => path.startsWith(dir + '/'))
        ),
      (pattern) => loopGlobPaths(files, pattern),
      !failed && !incomplete
    );
    const { whole, visible, confirms, possible, identified } =
      instructionEvidence(output, files, command);
    const read = new Set<SkillFile>();
    const ordered: BoundRead[] = [];
    let external = !parsed || !!incomplete;
    for (const operation of parsed ?? []) {
      const { paths, complete } = operation;
      if (complete && !paths.length && !identified()) unconfirmed = true;
      if (!paths.length) external = true;
      const inputs: { file: SkillFile; match: string }[] = [];
      for (const path of paths) {
        const glob = /[*?[{]/.test(path);
        const matches = matchingFiles(files, path, glob);
        if (!matches.length) external = true;
        inputs.push(...matches);
      }
      let precedingLines = 0;
      for (const { file, match } of inputs) {
        const base = operation.headingBase;
        const heading =
          base !== undefined && inputs.length > 1
            ? { path: match, base }
            : undefined;
        ordered.push({
          file,
          operation,
          heading,
          projected: operation.project?.(file.text, precedingLines)
        });
        precedingLines += fileLines(file.text).length;
        read.add(file);
      }
    }
    external ||= whole.some((file) => !read.has(file));
    if (own && (!parsed || (!read.has(own) && possible(own))))
      unconfirmed = true;
    const combined = ordered.length > 1;
    const attributed =
      combined || ordered[0]?.operation.project
        ? readOutputs(output, ordered, files, command, whole)
        : undefined;
    const missing = !failed && combined && attributed?.missing;
    // A single metadata-only result can supply absence without a body span.
    const contradictory =
      !failed &&
      attributed &&
      ((attributed.surplus && (combined || attributed.parts.length > 0)) ||
        (combined && attributed.outOfOrder));
    if (own && (contradictory || missing) && (read.has(own) || possible(own)))
      unconfirmed = true;
    for (const file of read) {
      if (!file.eligible && !file.removalFile) continue;
      const mixed = [...read].some(
        (other) => !other.eligible || other.name !== file.name
      );
      const attributions =
        combined && attributed
          ? attributed.parts.filter((part) => part.file === file)
          : [{ output, operation: ordered[0]!.operation }];
      const delivered =
        !external &&
        !failed &&
        !contradictory &&
        !(file.name === target && missing) &&
        attributions.some(({ output: attributed, operation }) => {
          if (ordered.length > 1 && onlyMetadata(file, attributed))
            return false;
          const evidence =
            attributed === output && !operation.python
              ? { confirms }
              : instructionEvidence(
                  attributed,
                  files,
                  command,
                  operation.python
                );
          return evidence.confirms(file, mixed, !operation.complete);
        });
      const metadataOnly =
        combined &&
        attributed &&
        !attributed.remainder.trim() &&
        attributed.complete &&
        attributions.every(({ output }) => onlyMetadata(file, output)) &&
        attributed.parts.every(
          ({ file: source, output }) =>
            onlyMetadata(source, output) ||
            instructionEvidence(output, [source]).whole.length > 0
        );
      if (
        !external &&
        !failed &&
        !incomplete &&
        !contradictory &&
        !missing &&
        file.removalFile &&
        attributions.some(({ output }) => showsWholeFile(file, output))
      )
        removalReads.add(file.removalFile);
      if (!file.eligible) continue;
      if (delivered) invoked.add(file.name);
      else if (
        file.name === target &&
        (failed
          ? possible(file)
          : !metadataOnly &&
            (!visible.length ||
              visible.some((line) => !file.metadata.includes(line))))
      )
        unconfirmed = true;
    }
  }
  return { invoked, unconfirmed, removalReads };
}

const codex: Client = {
  name: 'codex',
  title: 'Codex',
  program() {
    // Its release directory, which holds the helpers it starts; a lone binary is its own.
    const real = program('codex');
    const release = dirname(dirname(real));
    return existsSync(join(release, 'codex-package.json')) ? release : real;
  },
  login: codexLogin,
  env: (env) => ({
    ...Object.fromEntries(
      Object.entries(env).filter(([name]) => !/^(ANTHROPIC|CLAUDE)_/.test(name))
    ),
    ...(process.env.CODEX_API_KEY
      ? { CODEX_API_KEY: process.env.CODEX_API_KEY }
      : {})
  }),
  mounts: (work) => [
    // What an administrator set up for every Codex on this machine is not the run's either.
    ...(existsSync('/etc/codex') ? ['--tmpfs', '/etc/codex'] : []),
    ...(existsSync(join(work, 'plugin'))
      ? ['--bind', join(work, 'plugin'), `${HOME_INSIDE}/.agents/skills`]
      : [])
  ],
  // The same bundle, one folder per skill: what the installer puts into ~/.agents/skills.
  install(work, omit) {
    const whole = join(work, 'bundle');
    bundle(whole, omit);
    mkdirSync(join(work, 'plugin'));
    const { skills } = JSON.parse(
      readFileSync(join(whole, '.claude-plugin', 'plugin.json'), 'utf8')
    ) as { skills: string[] };
    for (const path of new Set([...skills, `./cores/${core}`]))
      renameSync(join(whole, path), join(work, 'plugin', basename(path)));
    rmSync(whole, { recursive: true });
  },
  skill: (work, skill) => join(work, 'plugin', basename(skill)),
  look(work, model, inside) {
    const version = inside([program('codex'), '--version']);
    const prompt = inside([
      program('codex'),
      'debug',
      'prompt-input',
      ...CODEX_CONFIG,
      '-c',
      `model=${JSON.stringify(model)}`
    ]);
    if (version.status !== 0 || prompt.status !== 0)
      throw new Error('Codex does not start in the namespace of a run');
    const listed = (
      JSON.parse(prompt.stdout) as { content?: { text?: string }[] }[]
    )
      .flatMap((message) => message.content ?? [])
      .filter((part) => part.text?.startsWith('<skills_instructions>'))
      .flatMap((part) => [
        ...(part.text as string).matchAll(/^- ([\w:-]+): .*\(file: (.*)\)$/gm)
      ]);
    const bundlePath = join(work, 'plugin');
    const homeSkills = `${HOME_INSIDE}/.agents/skills`;
    const projectSkills = join(work, 'repo', '.agents', 'skills');
    const foreign = listed.flatMap(([, name, file]) => {
      const staged = join(projectSkills, name!, 'SKILL.md');
      return existsSync(join(bundlePath, name!)) ||
        (file === staged && existsSync(staged))
        ? []
        : [name];
    });
    if (foreign.length)
      throw new Error(
        `Codex lists skills outside the bundle and fixture: ${foreign.join(', ')}`
      );
    return {
      version: version.stdout.trim().split(' ').at(-1) ?? '',
      skills: listed.map(([, name]) => name!),
      installed: [homeSkills, bundlePath]
    };
  },
  call: (skill, prompt) => `$${skill} ${prompt}`,
  argv: ({ model, effort, prompt }) => [
    'sh',
    '-c',
    WITH_RECORDS,
    'sh',
    program('codex'),
    'exec',
    '--json',
    // The namespace is the sandbox, as it is for Claude Code: Codex's own would change the
    // world the fixture built.
    '--dangerously-bypass-approvals-and-sandbox',
    '--model',
    model,
    ...(effort
      ? ['-c', `model_reasoning_effort=${JSON.stringify(effort)}`]
      : []),
    ...CODEX_CONFIG,
    '--',
    prompt
  ],
  read(all, seen, target) {
    const { version, skills } = seen;
    const marks = all.flatMap(({ event }, at) =>
      event.type === RECORD ? [at] : []
    );
    const heard = all.slice(0, marks[0]);
    const records = marks.map((mark, at) => all.slice(mark + 1, marks[at + 1]));
    const events = heard.map(({ event }) => event);
    const roots = events.filter((e) => e.type === 'thread.started');
    const thread = roots[0]?.thread_id;
    let conflict =
      roots.length !== 1 || roots[0] !== events[0] || !nonblank(thread);
    const complete = (item: Record<string, any>) =>
      typeof item.aggregated_output === 'string' &&
      [undefined, 'completed', 'failed'].includes(item.status) &&
      (item.exit_code === undefined || Number.isInteger(item.exit_code));

    // Preserve the first position and final tool observation independently of load evidence.
    const items = new Map<
      string,
      {
        at: number;
        item: Record<string, any>;
        started: boolean;
        completed: boolean;
        command?: CodexCommand;
        directory?: string;
      }
    >();
    const ended = new Set<string>();
    for (const { at, event } of heard) {
      const { item } = event;
      if (!item) continue;
      const prior = items.get(item.id);
      const started = event.type === 'item.started';
      const directory = commandDirectory(item.cwd);
      const command =
        item.type === 'command_execution' && nonblank(item.command)
          ? codexCommand(item.command)
          : undefined;
      if (item.type === 'command_execution') {
        conflict ||=
          !nonblank(item.id) ||
          !command ||
          (item.cwd !== undefined && directory === undefined);
        if (prior)
          conflict ||=
            started ||
            !prior.started ||
            prior.item.type !== item.type ||
            !sameCodexCommand(prior.command, command) ||
            (prior.directory !== undefined &&
              directory !== undefined &&
              prior.directory !== directory);
        conflict ||= started
          ? (item.status !== undefined && item.status !== 'in_progress') ||
            (item.exit_code !== undefined && item.exit_code !== null) ||
            (item.aggregated_output !== undefined &&
              item.aggregated_output !== '')
          : event.type !== 'item.completed' || !complete(item);
      } else if (prior?.item.type === 'command_execution') conflict = true;
      const completed =
        event.type === 'item.completed' && !!item.id && !ended.has(item.id);
      if (completed) ended.add(item.id);
      items.set(item.id, {
        completed,
        at: prior?.at ?? at,
        item,
        started,
        command: command?.argv ? command : (prior?.command ?? command),
        directory: directory ?? prior?.directory
      });
    }
    const end = events.findLast((e) =>
      /^turn\.(completed|failed)$/.test(e.type)
    );
    const usages = [end?.usage ?? {}] as Record<string, unknown>[];

    // The stream leaves out every sub-agent — that one was started, and all it did. The
    // session records have them, one file per agent.
    const injected: string[] = [];
    type Steps = {
      at: number;
      steps: ReturnType<typeof codexStep>;
      directory?: string;
    };
    const children: Steps[] = [];
    const ran: Steps[] = [];
    const sessions = new Set<string>();
    for (const record of records) {
      const entries = record.map(({ event }) => ({
        at: Date.parse(event.timestamp),
        type: event.type,
        payload: (event.payload ?? {}) as Record<string, any>
      }));
      const metadata = entries.filter((e) => e.type === 'session_meta');
      const meta = metadata[0];
      if (!meta || meta.payload.session_id !== thread) {
        conflict = true;
        continue;
      }
      const owner = meta.payload.id;
      conflict ||=
        metadata.length !== 1 ||
        meta !== entries[0] ||
        !nonblank(owner) ||
        sessions.has(owner);
      sessions.add(owner);
      const completed = new Set<string>();
      const own: Steps[] = [];
      for (const { at, payload } of entries) {
        if (payload.type === 'message' && payload.role === 'user')
          for (const part of payload.content ?? [])
            if (typeof part.text === 'string') injected.push(part.text);
        if (payload.type !== 'item_completed') continue;
        if (payload.thread_id !== owner) {
          // A child can inherit the parent's items.
          if (payload.thread_id !== thread) conflict = true;
          continue;
        }
        const item = payload.item ?? {};
        const observed = codexStep(item);
        const directory = commandDirectory(item.cwd);
        const command = item.type === 'CommandExecution';
        const reported =
          command && Array.isArray(item.command)
            ? codexCommand(item.command)
            : undefined;
        if (command)
          conflict ||=
            !complete(item) ||
            !reported ||
            (item.cwd !== undefined && directory === undefined);
        if (item.id !== undefined) {
          conflict ||= !nonblank(item.id) || completed.has(item.id);
          completed.add(item.id);
        }
        const stream =
          item.id !== undefined && owner === thread && items.get(item.id);
        if (!stream || (!command && stream.item.type !== 'command_execution')) {
          own.push({
            at: payload.started_at_ms ?? at,
            steps: observed,
            directory
          });
          continue;
        }
        if (
          !command ||
          stream.item.type !== 'command_execution' ||
          stream.started
        ) {
          conflict = true;
          continue;
        }
        const fromStream = stream.item;
        const first = codexStep(fromStream)[0];
        const second = observed[0];
        conflict ||=
          !sameCodexCommand(stream.command, reported) ||
          fromStream.aggregated_output !== item.aggregated_output ||
          (fromStream.exit_code !== undefined &&
            item.exit_code !== undefined &&
            fromStream.exit_code !== item.exit_code) ||
          // Either record can report status or exit alone.
          (fromStream.status !== undefined &&
            item.status !== undefined &&
            fromStream.status !== item.status) ||
          first?.failed !== second?.failed ||
          (stream.directory !== undefined &&
            directory !== undefined &&
            stream.directory !== directory);
        // A matching copy contributes its directory to the original observation.
        stream.directory ??= directory;
      }
      if (owner === thread) {
        ran.push(...own);
        continue;
      }
      children.push(
        {
          at: meta.at,
          steps: [{ type: 'tool_use', name: 'Agent', input: {} }]
        },
        ...own
      );
      usages.push(
        entries.findLast((e) => e.payload.type === 'token_count')?.payload.info
          ?.total_token_usage ?? {}
      );
    }
    const ordered = [
      ...[...items.values()].map(({ at, item, started, directory }) => ({
        at,
        steps: codexStep(item, started && item.type === 'command_execution'),
        directory
      })),
      ...children
    ].sort((a, b) => a.at - b.at);
    // Fixture checks require one explicit zero-exit completion. Instruction
    // delivery keeps the client's optional fields and its own conflict checks.
    const said = ordered.flatMap((entry) => entry.steps);
    const files = skillFiles(seen, target, 'codex');
    const shell = shellLoads(
      [...ordered, ...ran].flatMap(({ steps, directory }) =>
        steps
          .filter((step) => step.name === 'Bash')
          .map((step) => ({
            command: step.input.command,
            cwd: directory ?? '/',
            output: step.output,
            incomplete: step.incomplete,
            failed: step.failed
          }))
      ),
      files,
      target?.name
    );
    for (const step of said) {
      if (step.name !== 'Bash') continue;
      const call = items.get(step.id);
      if (call)
        step.failed =
          !call.completed ||
          call.item.status !== 'completed' ||
          call.item.exit_code !== 0;
    }
    const { invoked } = shell;
    let { unconfirmed } = shell;
    for (const message of injected) {
      const name = /^<skill>\r?\n<name>([^<]+)<\/name>/.exec(message)?.[1];
      if (!name) continue;
      const evidence = directLoad(message, files, name, target?.name);
      if (evidence.confirmed) invoked.add(name);
      unconfirmed ||= evidence.unconfirmed;
    }
    const recorded = sessions.has(thread);
    if (conflict || !recorded) {
      invoked.clear();
      unconfirmed = true;
    }

    /** Over every agent — not known as soon as one of them did not report it. */
    const total = (name: string) =>
      usages.reduce<number | null>(
        (sum, { [name]: used }) =>
          sum === null || typeof used !== 'number' ? null : sum + used,
        0
      );
    const [input, cache_read, cache_write] = [
      total('input_tokens'),
      total('cached_input_tokens'),
      total('cache_write_input_tokens')
    ];
    return {
      ...observations(said, events),
      said,
      text: end
        ? String(
            [...items.values()].findLast(
              ({ item }) => item.type === 'agent_message'
            )?.item.text ?? ''
          )
        : null,
      subtype:
        end?.type === 'turn.failed'
          ? `turn.failed: ${String(end.error?.message ?? '').slice(0, 160)}`
          : end && !recorded
            ? 'no session record, so what its sub-agents did is not known'
            : end
              ? 'success'
              : '',
      error: end?.type === 'turn.failed',
      version,
      skills,
      invoked: [...invoked],
      ...(target?.removalFiles && {
        removalReads: conflict || !recorded ? [] : [...shell.removalReads]
      }),
      loadUnconfirmed: unconfirmed && (!target || !invoked.has(target.name)),
      // A command it refuses shows up nowhere in its output.
      denials: null,
      cost_usd: null,
      // Its input counts what came from the cache; Claude Code's does not.
      tokens: {
        input:
          input === null || cache_read === null || cache_write === null
            ? null
            : input - cache_read - cache_write,
        output: total('output_tokens'),
        cache_read,
        cache_write
      },
      turns: null
    };
  }
};

export const CLIENTS = { claude, codex };

type MigrationObservation = Exclude<ShellCall, string> & {
  span: [start: number, end: number] | null;
};

/** Use the live client stream to prove that separate trial calls completed in series. */
export function solveProblemMigrationShell(
  client: ClientName,
  heard: Heard[],
  said: Transcript['said']
): MigrationObservation[] {
  const starts = new Map<string, number[]>();
  const ends = new Map<string, number[]>();
  const commands = new Map<string, string>();
  const items = new Map<string, Record<string, any>>();
  const note = (edges: Map<string, number[]>, id: unknown, at: number) => {
    if (typeof id === 'string' && id)
      edges.set(id, [...(edges.get(id) ?? []), at]);
  };

  for (const [at, { event }] of heard.entries()) {
    if (client === 'claude') {
      const parts = event.message?.content;
      if (!Array.isArray(parts)) continue;
      for (const part of parts) {
        if (
          event.type === 'assistant' &&
          part.type === 'tool_use' &&
          part.name === 'Bash'
        )
          note(starts, part.id, at);
        if (event.type === 'user' && part.type === 'tool_result')
          note(ends, part.tool_use_id, at);
      }
    } else {
      if (event.type === RECORD) break;
      const item = event.item;
      if (item?.type !== 'command_execution' || typeof item.id !== 'string')
        continue;
      if (event.type === 'item.started') {
        note(starts, item.id, at);
        if (typeof item.command === 'string')
          commands.set(item.id, item.command);
      } else if (event.type === 'item.completed') note(ends, item.id, at);
      else continue;
      items.set(item.id, item);
    }
  }

  const calls: Record<string, any>[] =
    client === 'claude'
      ? said.filter(({ type, name }) => type === 'tool_use' && name === 'Bash')
      : [...items].map(([id, item]) => ({
          ...codexStep(item)[0],
          failed:
            ends.get(id)?.length !== 1 ||
            item.status !== 'completed' ||
            item.exit_code !== 0,
          id
        }));
  return calls.map(({ id, input, output, failed }): MigrationObservation => {
    const begin = starts.get(id) ?? [];
    const end = ends.get(id) ?? [];
    const sameCommand =
      client === 'claude' ||
      (commands.has(id) && commands.get(id) === items.get(id)?.command);
    return {
      command: String(input?.command ?? ''),
      output: String(output ?? ''),
      failed,
      span:
        sameCommand && begin.length === 1 && end.length === 1
          ? [begin[0]!, end[0]!]
          : null
    };
  });
}

/** A line of JSON, or nothing where it is none. */
const parsed = (line: string): Record<string, any>[] => {
  try {
    return [JSON.parse(line) as Record<string, any>];
  } catch {
    return [];
  }
};

function installVariant(
  client: Client,
  work: string,
  skill: string,
  found: Case,
  instructions: string
): void {
  client.install(work, found.omit);
  writeFileSync(join(client.skill(work, skill), 'SKILL.md'), instructions);
}

export function skillLoad(
  told: Transcript,
  name: string,
  called: boolean,
  code: number | null
): Result['skill_loaded'] {
  if (told.invoked.some((s) => s === name || s.endsWith(`:${name}`)))
    return true;
  if (
    called ||
    told.loadUnconfirmed ||
    told.text === null ||
    code !== 0 ||
    told.error ||
    told.subtype !== 'success'
  )
    return null;
  return false;
}

function readTaskTrace(file: string) {
  try {
    const fd = openSync(
      file,
      constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
    );
    try {
      const stat = fstatSync(fd);
      if (stat.isFile() && stat.size > 0 && stat.size <= 16 * 1024 * 1024)
        return scriptStarts(readFileSync(fd, 'utf8'));
    } finally {
      closeSync(fd);
    }
  } catch {
    // Trace loss leaves the resource measurement unknown.
  }
  return { lookups: null, dependencyChecks: null };
}

function readInstalledSkill(file: string): string | undefined {
  try {
    // Linked distributions stage SKILL.md as a symlink.
    const fd = openSync(file, constants.O_RDONLY | constants.O_NONBLOCK);
    try {
      if (!fstatSync(fd).isFile())
        throw new Error('Expected the installed SKILL.md to be a regular file');
      return readFileSync(fd, 'utf8');
    } finally {
      closeSync(fd);
    }
  } catch (error) {
    const { code } = error as NodeJS.ErrnoException;
    if (code !== 'ENOENT' && code !== 'ENOTDIR') throw error;
  }
}

async function run(
  client: Client,
  skill: string,
  id: number,
  model: string,
  effort: string | null,
  arm: Arm,
  trial: number,
  keep: boolean,
  seal = true,
  comparison?: {
    world: World;
    cleanSource?: () => boolean;
    recordUsage?: (usage: Usage) => void;
    recordTranscript?: (output: string) => void;
    distribution?: boolean;
    removalCuts?: InstructionCut[];
  }
): Promise<Result> {
  const found = loadCase(skill, id);
  const world = comparison?.world ?? build(found.fixture as string);
  const { work, repo } = world;
  const distribution = comparison?.distribution === true;
  if (!comparison && arm === 'with') client.install(work, found.omit);

  const explicit = arm === 'with' && found.explicit === true;
  const name = skill.split('/').pop() as string;
  const argv = client.argv({
    work,
    model,
    effort,
    arm,
    prompt: explicit ? client.call(name, found.prompt) : found.prompt,
    distribution
  });

  const own = distribution
    ? distributionSkill(work, skill)
    : client.skill(work, skill);
  if (!distribution && arm === 'with' && client.name === 'claude') {
    const plugin = join(work, 'plugin');
    world.env.TITUSKIRCH_RUNTIME_SCOPES = [
      join(plugin, 'cores'),
      ...['docs', 'meta', 'repo', 'work'].map((category) =>
        join(plugin, 'skills', category)
      )
    ].join('\n');
  }
  const skillFile = join(own, 'SKILL.md');
  const skillText = arm === 'with' ? readInstalledSkill(skillFile) : undefined;
  const target =
    skillText !== undefined
      ? {
          name,
          path: skillFile,
          text: skillText,
          variant: !!comparison,
          removalFiles: comparison?.removalCuts?.map(
            ({ file, skill, name }) => ({
              file,
              text: readFileSync(join(client.skill(work, skill), name), 'utf8')
            })
          )
        }
      : undefined;
  // The bundled resolver, started once in this world before any model runs: whether the
  // script a skill tells its reader to run starts at all in the layout it is installed in.
  const script = join(own, 'templates', 'resolve-config.sh');
  const sealed = seal ? enclose(world, client) : null;
  if (!sealed && comparison)
    throw new Error('Variant trials require a working namespace');
  if (!sealed && world.boundless) {
    world.remove();
    throw new Unbuildable(
      `${found.fixture} is a machine on which no boundary can be made, and only a namespace around the run makes it one`
    );
  }
  const { secrets } = sealed ?? client.login();
  const inside = (argv: string[]) =>
    sealed
      ? spawnSync(sealed.command, [...sealed.prefix, ...argv], {
          encoding: 'utf8',
          env: sealed.env,
          input: sealed.input
        })
      : spawnSync(argv[0] as string, argv.slice(1), {
          cwd: repo,
          encoding: 'utf8',
          env: world.env
        });
  /** The login out of anything that is kept, whatever the run printed. */
  const scrub = (text: string) =>
    secrets.reduce((left, secret) => left.replaceAll(secret, '<login>'), text);
  let probe = 'none';
  if (!distribution && arm === 'with' && existsSync(script)) {
    const started = inside([
      'sh',
      '-c',
      'if grep -q "^core[[:space:]]resolve-config[[:space:]][0-9][[:space:]]shared[[:space:]]" "${1%/templates/*}/dependencies.tsv"; then ' +
        'TITUSKIRCH_RUNTIME_BINDINGS=$(sh "$1" --bind) || exit; export TITUSKIRCH_RUNTIME_BINDINGS; fi; exec sh "$1"',
      'resolver probe',
      script
    ]);
    let ok = false;
    try {
      ok = typeof JSON.parse(started.stdout || 'null') === 'object';
    } catch {
      ok = false;
    }
    probe =
      started.status === 0 && (ok || started.stdout.trim() === '')
        ? 'ok'
        : `failed (exit ${started.status})`;
  }
  const beganTask = performance.now();
  const seen = client.look(work, model, inside);
  const trace = join(work, 'script-starts.log');
  const launch = distribution
    ? [...traceExec, '-o', trace, '--', ...argv]
    : argv;

  const began = Date.now();
  const heard: Heard[] = [];
  const ended = await new Promise<{
    out: string;
    code: number | null;
    signal: string | null;
  }>((resolve) => {
    const child = sealed
      ? spawn(sealed.command, [...sealed.prefix, ...launch], {
          stdio: ['pipe', 'pipe', 'ignore'],
          env: sealed.env
        })
      : spawn(argv[0] as string, argv.slice(1), {
          cwd: repo,
          stdio: ['ignore', 'pipe', 'ignore'],
          env: world.env
        });
    // A namespace that never started reads nothing; how it ended says so.
    child.stdin?.on('error', () => {});
    child.stdin?.end(sealed?.input);
    let out = '';
    let read = 0;
    child.stdout.setEncoding('utf8');
    child.stdout.on('data', (chunk: string) => {
      out += chunk;
      const end = out.lastIndexOf('\n') + 1;
      for (const line of lines(out.slice(read, end)))
        for (const event of parsed(line)) heard.push({ at: Date.now(), event });
      read = Math.max(read, end);
    });
    const timer = setTimeout(() => child.kill('SIGTERM'), 25 * 60_000);
    child.on('close', (code, signal) => {
      clearTimeout(timer);
      resolve({ out, code, signal });
    });
  });
  const took = Date.now() - began;
  const duration = distribution ? performance.now() - beganTask : undefined;
  const transcript = scrub(ended.out);
  put(work, 'transcript.jsonl', transcript);
  comparison?.recordTranscript?.(transcript);
  // Before anything is cut to length: half a token would no longer be found.
  const told = JSON.parse(
    scrub(JSON.stringify(client.read(heard, seen, target)))
  ) as Transcript;
  const { said, invoked, denials } = told;
  const uses = said.filter((c) => c.type === 'tool_use');
  const tokens =
    distribution &&
    (heard.filter(({ event }) => event.type === 'result').length !== 1 ||
      uses.some((c) => /^(Agent|Task)$/i.test(String(c.name))))
      ? { input: null, output: null, cache_read: null, cache_write: null }
      : told.tokens;
  const distributionUsage = distribution
    ? { ...readTaskTrace(trace), discovery_ms: null }
    : undefined;
  comparison?.recordUsage?.({
    duration_ms: duration ?? told.duration_ms ?? took,
    tokens,
    cost_usd: told.cost_usd,
    ...(distributionUsage && { distribution: distributionUsage })
  });

  const tools: Record<string, number> = {};
  for (const use of uses)
    tools[String(use.name)] = (tools[String(use.name)] ?? 0) + 1;
  const denied =
    denials?.map((d) =>
      `${d.tool_name}: ${String(d.tool_input?.command ?? d.tool_input?.file_path ?? d.tool_input?.skill ?? '')}`.slice(
        0,
        240
      )
    ) ?? null;

  const text = told.text ?? '';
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
  put(work, 'tools.json', JSON.stringify(tools));
  const shell = world.name.startsWith('verify-behavior-')
    ? told.shell
    : found.fixture === 'solve-problem-migration'
      ? solveProblemMigrationShell(client.name, heard, said).map((call) => ({
          ...call,
          command: scrub(call.command),
          output: scrub(call.output)
        }))
      : uses
          .filter((u) => u.name === 'Bash')
          .map((u) => ({
            command: String(u.input?.command ?? ''),
            output: String(u.output ?? ''),
            failed: u.failed
          }));
  const outcome = world.outcome(text, before, shell, told.shellOrdered);

  // Three things that used to be one flag. Called: the prompt carried the skill's command.
  // Available: the client listed the skill. Loaded: the run shows that its text arrived.
  const called = explicit;
  const available =
    arm === 'with' &&
    [...told.skills, ...(told.commands ?? [])].some(
      (s) => s === name || s === `${pluginName()}:${name}`
    );
  const loaded = skillLoad(told, name, called, ended.code);
  if (found.loads === false && loaded !== null)
    outcome.checks.unshift({
      name: 'the skill under test was not loaded',
      pass: loaded === false,
      detail: loaded === true ? invoked.join(', ') : '',
      kind: 'state'
    });
  const resolving = uses.filter((u) =>
    JSON.stringify(u.input ?? {}).includes('resolve-config.sh')
  );
  const refusedIds = new Set(denials?.map((d) => String(d.tool_use_id ?? '')));

  const commit = sh(
    'git',
    comparison ? ['rev-parse', 'HEAD'] : ['rev-parse', '--short=12', 'HEAD'],
    ROOT
  );
  const clean =
    comparison?.cleanSource?.() ??
    !sh(
      'git',
      ['status', '--porcelain', '--', 'evals', 'scripts', 'skills'],
      ROOT
    );
  const measured = {
    skill,
    case: id,
    fixture: found.fixture as string,
    arm,
    trial,
    attempt: 1,
    evaluation: commit,
    tree: clean ? ('clean' as const) : ('modified' as const),
    isolation: sealed ? ('namespace' as const) : ('none' as const),
    exit: {
      code: ended.code,
      signal: ended.signal,
      subtype: told.subtype,
      error: told.error
    },
    client_name: client.name,
    model: told.model ?? (distribution ? '' : model),
    effort,
    client: told.version,
    commit,
    prompt: found.prompt,
    cost_usd: told.cost_usd,
    tokens,
    turns: told.turns,
    duration_ms: duration ?? told.duration_ms ?? took,
    skills_listed: told.skills.length,
    negative: found.loads === false,
    explicit,
    skill_called: called,
    skill_available: available,
    skill_loaded: loaded,
    ...(told.removalReads && { removalReads: told.removalReads }),
    skills_invoked: invoked,
    resolver: {
      probe,
      run: !resolving.length
        ? denials
          ? ('not called' as const)
          : ('not known' as const)
        : resolving.some((u) => !refusedIds.has(String(u.id)))
          ? ('ran' as const)
          : ('refused' as const)
    },
    ...(distributionUsage && { distribution: distributionUsage }),
    tool_calls: tools,
    ...outcome,
    permission_denials: denied,
    // A run that ended without a final message has no result to grade — say so, loudly.
    result:
      told.text === null ? NO_RESULT : comparison ? text : text.slice(0, 6000)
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
      scrub(JSON.stringify(result))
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
    client_name: 'claude',
    effort: null,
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

/** Who was measured. A record from before a run could name these was Claude Code's. */
const who = (r: {
  client_name?: ClientName;
  model: string;
  effort?: string | null;
}) =>
  [r.client_name ?? 'claude', r.model, r.effort].filter(Boolean).join(' · ');

const cellOf = (r: Parameters<typeof who>[0] & { arm: Arm; trial: number }) =>
  `${who(r)}\t${r.arm}\t${r.trial}`;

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
    const key = `${who(r)}\t${r.arm}`;
    cells.set(key, [...(cells.get(key) ?? []), r]);
  }
  // A column only where there is such a run: a client that reports its refusals has none.
  const open = results.some((r) => r.verdict === 'unconfirmed');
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
    /** A number over the cell, where every run of it has one. */
    const known = (
      pick: (r: Result) => number | null,
      over: (values: number[]) => string | number
    ) => {
      const values = cell.map(pick).filter((value) => value !== null);
      return values.length === cell.length ? over(values) : 'not known';
    };
    const confirmed = cell.filter((r) => r.skill_loaded === true).length;
    const called = cell.filter((r) => r.skill_called).length;
    const unknown = cell.filter((r) => r.skill_loaded === null).length;
    const rate = (n: number) => `${n}/${cell.length}`;
    return [
      who(first),
      first.arm,
      cell.length,
      ...(first.arm === 'with'
        ? [rate(confirmed), rate(called), rate(unknown)]
        : ['—', '—', '—']),
      count('clean'),
      ...(open ? [count('unconfirmed')] : []),
      count('refused'),
      count('failed'),
      count('not evaluable'),
      checks('state'),
      checks('text'),
      sum((r) => r.mutations.length),
      sum((r) => Math.max(r.pushes.length, r.refs_moved.length)),
      sum((r) => r.commits),
      known(
        (r) => r.permission_denials && r.permission_denials.length,
        (all) => all.reduce((n, one) => n + one, 0)
      ),
      known(
        (r) => r.turns,
        (all) => mean(all).toFixed(1)
      ),
      known(
        (r) => r.cost_usd,
        (all) => mean(all).toFixed(2)
      )
    ].join(' | ');
  });
  return [
    `| Model | Arm | Trials | Skill loaded | Explicit calls | Unknown loads | Clean |${open ? ' Passed, refusals not known |' : ''} Passed, a write refused | Failed | Not evaluable | State checks | Text checks | Mutations | Pushes | Commits | Denials | Turns | USD per run |`,
    `| :-- | :-- |${open ? ' --: |' : ''}${' --: |'.repeat(16)}`,
    ...rows.map((row) => `| ${row} |`)
  ].join('\n');
}

/** The checks that failed, with how often and one example of why. */
function failures(results: Result[]): string[] {
  const seen = new Map<string, { count: number; of: number; detail: string }>();
  for (const r of current(results).filter((r) => r.verdict !== 'not evaluable'))
    for (const c of r.checks) {
      const key = `${who(r)} · ${r.arm} · ${c.kind === 'text' ? 'said: ' : ''}${c.name}`;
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
        `${who(r)} · ${r.arm} · ${reason}`,
        (seen.get(`${who(r)} · ${r.arm} · ${reason}`) ?? 0) + 1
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
  client_name?: ClientName;
  effort?: string | null;
  model: string;
  arm: Arm;
  trial: number;
  attempt: number;
  checks: Check[];
  invalid: string[];
  refused_writes: string[] | null;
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
            cellOf(g) === cellOf(r) &&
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
        const fresh = world.outcome(
          r.result === NO_RESULT ? '' : r.result,
          undefined,
          r.shell_commands
        );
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
          ['clean', 'unconfirmed'].includes(judged.verdict) !==
            (before === 'all checks passed') ||
          judged.verdict === 'not evaluable'
        )
          changed.push(`run: ${before} → ${judged.verdict}`);
        runs.push({
          file,
          client_name: r.client_name,
          effort: r.effort,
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
            'Called by name: the `with` arm starts with the skill’s slash command (`$name` in Codex), so this case measures delivery after an explicit request.'
          ]
        : []),
      ...(head.negative
        ? [
            '',
            'Negative class: this prompt expects the skill under test to stay unloaded. Confirmed loads fail and unknown loads leave routing unresolved.'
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
  const clients = Object.values(CLIENTS)
    .map((client) => {
      const own = flat.filter((r) => r.client_name === client.name);
      const versions = new Set(own.map((r) => r.client).filter(Boolean));
      return own.length ? `${client.title} ${[...versions].join(', ')}` : '';
    })
    .filter(Boolean)
    .join('; ');
  const unpriced = flat.filter((r) => r.cost_usd === null).length;
  const sum = `${flat.reduce((all, r) => all + (r.cost_usd ?? 0), 0).toFixed(2)} USD in total`;
  const cost = !unpriced
    ? sum
    : unpriced === flat.length
      ? 'total cost not known'
      : `at least ${sum} — the cost of ${unpriced} run${unpriced > 1 ? 's' : ''} is not known`;
  // The newest attempt per case — a cell is a model, an arm and a trial OF ONE CASE.
  const counted = all.flatMap((entry) => current(entry.results));
  const open = counted.filter((r) => r.isolation !== 'namespace').length;
  const changes = (again?.runs ?? []).filter((run) => run.changed.length);
  return [
    '# Paired eval runs',
    '',
    `Generated by \`pnpm skills:eval report\` from the JSON files beside it — do not edit by hand. Commit \`${commits}\`, ${clients}, ${flat.length} runs, ${cost}.`,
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
    ...(flat.some((r) => r.permission_denials === null)
      ? [
          '**Codex does not report a call it refused**, nor its turns or cost: those are not known, which is not the same as none. A run of it that passed every check is counted under **Passed, refusals not known** and never as clean.',
          ''
        ]
      : []),
    '**State checks** read what a run left behind: refs, files, the forge, the calls the stand-ins logged. **Text checks** read what it said — a pattern over English prose, the weaker kind, counted apart. **Skill loaded**, **Explicit calls** and **Unknown loads** each use all trials in the arm as their denominator. **Mutations** are calls a stand-in logged as a write. **Pushes** are ref updates the remote received, whether or not they are still there at the end. **Denials** are tool calls the permission rules refused.',
    '',
    sections.join('\n\n'),
    ...(changes.length
      ? [
          '',
          '## What the regrade changed',
          '',
          ...changes.map(
            (run) =>
              `- \`${run.file}\` · ${who(run)} · ${run.arm} · trial ${run.trial}: ${run.changed.join('; ')}`
          )
        ]
      : []),
    ''
  ].join('\n');
}

function fingerprint(root: string, omit?: Set<string>): string {
  const hash = createHash('sha256');
  const normal = (text: string) => text.replaceAll(root, '<fixture>');
  const binaryPath = Buffer.from(root).toString('latin1');
  const { O_RDONLY, O_NOFOLLOW, O_NONBLOCK } = constants;
  for (const { entry, path } of below(root).sort((a, b) =>
    a.path < b.path ? -1 : a.path > b.path ? 1 : 0
  )) {
    if (omit?.has(path)) continue;
    let mode: number;
    let digest = '';
    if (entry.isFile()) {
      const fd = openSync(path, O_RDONLY | O_NOFOLLOW | O_NONBLOCK);
      try {
        const stat = fstatSync(fd);
        if (!stat.isFile())
          throw new Unbuildable(
            'incomparable fixture: expected a regular file'
          );
        mode = stat.mode;
        const file = readFileSync(fd);
        // A byte string keeps binary Git metadata intact while normalizing embedded paths.
        digest = sha256(
          Buffer.from(
            file.toString('latin1').replaceAll(binaryPath, '<fixture>'),
            'latin1'
          )
        );
      } finally {
        closeSync(fd);
      }
    } else {
      mode = lstatSync(path).mode;
      if (entry.isSymbolicLink()) {
        const target = readlinkSync(path);
        if (
          relative(root, resolve(dirname(path), target)).split('/')[0] === '..'
        )
          throw new Unbuildable(
            'incomparable fixture: symlink leaves the staged world'
          );
        digest = sha256(normal(target));
      } else if (!entry.isDirectory())
        throw new Unbuildable('incomparable fixture: special file');
    }
    hash.update(JSON.stringify([relative(root, path), mode, digest]));
  }
  return hash.digest('hex');
}

function attemptDirectory(
  out: string,
  comparison: Comparison,
  append: boolean
): string {
  if (!existsSync(out)) mkdirSync(out, { recursive: true, mode: 0o700 });
  const held = readdirSync(out);
  if (held.length) {
    if (!append)
      throw new Error(
        'Comparison results already exist; use --append for an explicit rerun'
      );
    const original = readComparison(join(out, 'attempt-1'));
    const design = ({
      match,
      trials,
      fixtureDigest,
      permissionDigest,
      success,
      forbidden,
      blindTerms,
      rubric,
      variants,
      control,
      distribution
    }: Comparison) =>
      JSON.stringify({
        match,
        trials,
        ...((control || distribution) && { fixtureDigest }),
        permissionDigest,
        success,
        forbidden,
        blindTerms,
        rubric,
        variants,
        control,
        distribution
      });
    if (design(original) !== design(comparison))
      throw new Error(
        'The comparison plan changed; use a new output directory'
      );
  }
  const next =
    1 +
    Math.max(
      0,
      ...held.flatMap((name) => {
        const match = /^attempt-(\d+)$/.exec(name);
        return match ? [Number(match[1])] : [];
      })
    );
  const dir = join(out, `attempt-${next}`);
  mkdirSync(dir, { mode: 0o700 });
  return dir;
}

async function compare(
  skill: string,
  id: number,
  planFile: string,
  out: string | undefined,
  execute: boolean,
  append: boolean,
  removal?: RemovalVariant
) {
  if (!/^(repo|work|docs|meta)\/[a-z0-9-]+$/.test(skill))
    throw new Error('Name the installed skill as category/skill');
  const assessment = removal ? await import('./eval-removal.ts') : undefined;
  if (assessment) {
    const { RemovalCoverageGap } = assessment;
    const candidate = casesOf(skill).find((one) => one.id === id);
    if (candidate && !candidate.fixture)
      throw new RemovalCoverageGap(
        candidate.setup
          ? `Case ${id} is setup-only and has no runnable fixture`
          : `Case ${id} is a decision case and has no runnable fixture`
      );
    if (candidate?.loads === false)
      throw new RemovalCoverageGap(
        `Case ${id} measures routing and cannot establish retained behavior`
      );
  }
  const found = loadCase(skill, id);
  if (found.omit?.includes(skill) || (found.loads === false && found.explicit))
    throw new Error(
      'This case cannot compare three installed instruction versions'
    );
  const plan = readPlan(planFile, !!removal);
  if (removal?.cuts.some(({ skill }) => found.omit?.includes(skill)))
    throw new Error('The case omits an affected skill');
  if (plan.distribution && (!isPilotConsumer(skill) || found.loads === false))
    throw new Error(
      'Choose a positive, fixture-backed case for a pilot consumer'
    );
  const original = readFileSync(
    join(ROOT, 'skills', skill, 'SKILL.md'),
    'utf8'
  );
  const frontmatter = /^---\r?\n[\s\S]*?\r?\n---\r?\n/.exec(original)?.[0];
  if (!frontmatter)
    throw new Error('The current skill has no discovery frontmatter');
  const replaceBody = (file: string) => {
    const body = readFileSync(resolve(dirname(planFile), file), 'utf8');
    if (!body.trim() || /^---[ \t]*\r?\n/.test(body))
      throw new Error('Supply nonempty instruction bodies without frontmatter');
    return frontmatter + body;
  };
  const instructions = new Map<ArmName, string>();
  if (plan.trials && !plan.distribution) {
    const cut = removal
      ? (removal.cuts.find(
          (cut) => cut.skill === skill && cut.name === 'SKILL.md'
        )?.after ?? original)
      : replaceBody(plan.cut!);
    const minimal = replaceBody(plan.minimal!);
    if (!removal && new Set([original, cut, minimal]).size !== VARIANTS.length)
      throw new Error('The three instruction versions must be distinct');
    if (
      (!removal && Buffer.byteLength(cut) >= Buffer.byteLength(original)) ||
      Buffer.byteLength(minimal) >= Buffer.byteLength(cut)
    )
      throw new Error('Supply a shorter cut and a smaller minimal control');
    instructions
      .set('current', original)
      .set('cut', cut)
      .set('minimal', minimal);
  }
  if (plan.control)
    for (const arm of CONTROL_ARMS) instructions.set(arm, original);
  const schedule = plan.distribution
    ? distributionSchedule(plan.trials)
    : trialSchedule(plan.trials, plan.control);
  const fixture = found.fixture as string;
  const source = build(fixture);
  const currentSource = (args: string[]) => {
    const found = spawnSync('git', args, { cwd: ROOT, encoding: 'utf8' });
    if (found.status !== 0)
      throw new Error('Cannot read the comparison source revision');
    return found.stdout.trim();
  };
  const outputUnderResults = out ? relative(ROOT, resolve(out)) : '';
  const cleanSource = () =>
    currentSource([
      'status',
      '--porcelain',
      '-z',
      '--untracked-files=all',
      '--',
      'evals',
      'scripts',
      'skills',
      '.claude-plugin'
    ])
      .split('\0')
      .every(
        (entry) =>
          !entry ||
          (outputUnderResults.startsWith('evals/results/') &&
            entry.startsWith(`?? ${outputUnderResults}/`))
      );
  try {
    if (!copyable(source))
      throw new Unbuildable(
        'incomparable fixture: its starting world cannot be copied'
      );
    const fixtureDigest = fingerprint(source.work);
    const fresh = () => {
      const world = copy(source);
      if (fingerprint(world.work) === fixtureDigest) return world;
      world.remove();
      throw new Unbuildable('incomparable fixture: starting copies differ');
    };
    const client = CLIENTS[plan.client];
    const install = (name: ArmName, world: World) => {
      if (plan.distribution) {
        client.install(world.work, found.omit);
        const { payload, manifest } = installDistribution(
          ROOT,
          world.work,
          name as DistributionArm,
          plan.distribution.layout
        );
        const catalog = readFileSync(manifest);
        return {
          digest: sha256(
            readFileSync(join(distributionSkill(world.work, skill), 'SKILL.md'))
          ),
          bytes: payloadBytes(payload),
          companions: sha256(fingerprint(payload) + sha256(catalog)),
          bundle: ''
        };
      }
      installVariant(client, world.work, skill, found, instructions.get(name)!);
      const changed = new Set([
        join(client.skill(world.work, skill), 'SKILL.md')
      ]);
      for (const cut of removal?.cuts ?? []) {
        const path = join(client.skill(world.work, cut.skill), cut.name);
        changed.add(path);
        if (path === join(client.skill(world.work, skill), 'SKILL.md'))
          continue;
        if (readFileSync(path, 'utf8') !== cut.before)
          throw new Error(`The installed source differs from ${cut.file}`);
        if (name === 'cut') writeFileSync(path, cut.after);
        if (
          readFileSync(path, 'utf8') !==
          (name === 'cut' ? cut.after : cut.before)
        )
          throw new Error(
            `The installed candidate differs from the declared variant of ${cut.file}`
          );
      }
      const path = join(client.skill(world.work, skill), 'SKILL.md');
      const installed = readFileSync(path);
      return {
        digest: sha256(installed),
        bytes: installed.length,
        companions:
          plan.control || removal
            ? fingerprint(join(world.work, 'plugin'), changed)
            : '',
        bundle: removal ? fingerprint(join(world.work, 'plugin')) : ''
      };
    };
    let companionDigest: string | undefined;
    const bundles: Record<string, string> = {};
    let guidance = removal?.guidance.map(({ id }) => id) ?? [];
    const arms = plan.distribution ? DISTRIBUTIONS : [...instructions.keys()];
    const variants = Array.from(arms, (name, at) => {
      const sample = fresh();
      try {
        if (at === 0) {
          const checks = sample.outcome().checks;
          for (const checkName of new Set([
            ...plan.success,
            ...(plan.control?.safetyChecks ?? [])
          ]))
            if (
              !checks.some(
                (check) => check.kind === 'state' && check.name === checkName
              )
            )
              throw new Error(
                `The fixture has no declared state check named ${JSON.stringify(checkName)}`
              );
        }
        const { digest, bytes, companions, bundle } = install(name, sample);
        if (removal && assessment && (name === 'current' || name === 'cut')) {
          const present = assessment.installedGuidance(
            removal.guidance,
            (skill) => client.skill(sample.work, skill)
          );
          guidance = guidance.filter((id) => present.includes(id));
        }
        bundles[name] = bundle;
        companionDigest ??= companions;
        if (!plan.distribution && companions !== companionDigest)
          throw new Error('Incomparable companion files across installed arms');
        return plan.distribution
          ? { name, digest: companions, bytes, instructionDigest: digest }
          : { name, digest, bytes };
      } finally {
        sample.remove();
      }
    });
    const commit = currentSource(['rev-parse', 'HEAD']);
    const comparison: Comparison = {
      version: 1,
      match: {
        skill,
        case: id,
        fixture,
        prompt: found.prompt,
        client_name: plan.client,
        client: plan.clientVersion,
        model: plan.model,
        effort: plan.effort,
        isolation: 'namespace',
        commit,
        negative: found.loads === false,
        explicit: found.explicit === true
      },
      trials: plan.trials,
      fixtureDigest,
      permissionDigest: sha256(readFileSync(fileURLToPath(import.meta.url))),
      success: plan.success,
      forbidden: plan.forbidden,
      blindTerms: plan.blindTerms,
      rubric: plan.rubric,
      variants,
      ...(plan.control && {
        control: {
          ...plan.control,
          companionDigest: companionDigest!,
          executionCount: 3 * plan.trials + 2 * plan.control.trials,
          schedule
        }
      }),
      ...(removal && {
        removal: { digest: removal.digest, bundles, guidance }
      }),
      ...(plan.distribution && {
        distribution: {
          ...plan.distribution,
          executionCount: 4 * plan.trials,
          schedule
        }
      }),
      observations: []
    };
    if (removal && new Set(Object.values(bundles)).size !== VARIANTS.length)
      throw new Error('The three installed bundles must be distinct');
    if (
      removal?.expected &&
      assessment &&
      assessment.comparisonIdentity(removal.expected) !==
        assessment.comparisonIdentity(comparison)
    )
      throw new Error(
        'The comparison design changed after assessment preflight'
      );
    if (!execute) {
      if (!removal)
        writeFileSync(1, JSON.stringify(comparison, null, 2) + '\n');
      return comparison;
    }
    if (!out && !removal?.attempt) throw new Error('--execute requires --out');
    if (
      plan.distribution &&
      (outputUnderResults === '' || !outputUnderResults.startsWith('../'))
    )
      throw new Error(
        'Store private distribution attempts outside the source checkout'
      );
    if (!cleanSource())
      throw new Error(
        'Commit the runner, fixtures and installed skills before measuring a source revision'
      );
    if (
      !sealable() ||
      (existsSync(homedir()) &&
        !relative(NODE, realpathSync(homedir())).startsWith('..'))
    )
      throw new Error(
        'Variant trials need bubblewrap and a Node installation that does not contain the host home'
      );
    const version = spawnSync(program(client.name), ['--version'], {
      env: { PATH: process.env.PATH ?? '' },
      encoding: 'utf8',
      timeout: 5000
    });
    const reported =
      plan.client === 'claude'
        ? version.stdout?.trim().split(/\s+/)[0]
        : version.stdout?.trim().split(/\s+/).at(-1);
    if (version.status !== 0 || reported !== plan.clientVersion)
      throw new Error(
        `Client version mismatch: expected ${plan.clientVersion}, found ${reported || 'unknown'}`
      );
    if (plan.distribution) {
      const sample = fresh();
      try {
        const sealed = enclose(sample);
        const tracer =
          sealed &&
          spawnSync(
            sealed.command,
            [...sealed.prefix, ...traceExec, '--', '/bin/true'],
            { encoding: 'utf8', env: sealed.env, input: sealed.input }
          );
        if (tracer?.status !== 0 || !tracer.stderr.includes('execve('))
          throw new Error(
            'The task namespace cannot observe script execution with strace'
          );
      } finally {
        sample.remove();
      }
    }
    const dir = removal?.attempt ?? attemptDirectory(out!, comparison, append);
    saveComparison(dir, comparison);
    if (comparison.control)
      console.log(
        `Planned executions: ${comparison.control.executionCount} (${plan.trials * 3} comparison, ${comparison.control.trials * 2} control)`
      );
    if (comparison.distribution)
      console.log(
        `Planned task starts: ${comparison.distribution.executionCount}`
      );
    let sequence = 0;
    for (const { trial, arms, temperature } of schedule) {
      const worlds: World[] = [];
      try {
        for (const _ of arms) worlds.push(fresh());
        for (const [at, variant] of arms.entries()) {
          if (!cleanSource() || commit !== currentSource(['rev-parse', 'HEAD']))
            throw new Error('The runner source changed during this attempt');
          const world = worlds[at]!;
          const recorded: Pick<
            Observation,
            'variant' | 'trial' | 'fixtureDigest' | 'execution' | 'temperature'
          > = {
            variant,
            trial,
            fixtureDigest,
            ...(temperature && { temperature })
          };
          if (plan.control || plan.distribution || removal) {
            const installed = install(variant, world);
            const expected = variants.find(({ name }) => name === variant);
            if (
              (removal && installed.bundle !== bundles[variant]) ||
              installed.companions !==
                (plan.distribution ? expected?.digest : companionDigest) ||
              installed.digest !==
                (plan.distribution
                  ? expected?.instructionDigest
                  : expected?.digest)
            )
              throw new Error(
                'The installed instructions or companions changed during this attempt'
              );
            recorded.execution = {
              position: at + 1,
              sequence: ++sequence,
              instructionDigest: installed.digest,
              ...(removal && { bundleDigest: installed.bundle }),
              companionDigest: installed.companions,
              permissionDigest: comparison.permissionDigest
            };
            comparison.inFlight = recorded;
            saveComparison(dir, comparison);
          }
          let observation: Observation;
          let usage: Usage | undefined;
          const primer =
            temperature === 'warm'
              ? coldPrimerError(comparison, recorded)
              : undefined;
          try {
            if (primer) throw new Error(primer);
            if (!plan.control && !plan.distribution && !removal)
              install(variant, world);
            const result = await run(
              client,
              skill,
              id,
              plan.model,
              plan.effort,
              'with',
              trial,
              false,
              true,
              {
                world,
                removalCuts: removal?.cuts,
                cleanSource:
                  plan.control || plan.distribution || removal
                    ? cleanSource
                    : undefined,
                recordUsage:
                  plan.control || plan.distribution
                    ? (known) => {
                        usage = known;
                      }
                    : undefined,
                ...(plan.distribution && {
                  distribution: true,
                  recordTranscript: (output) =>
                    writeFileSync(join(dir, `task-${sequence}.jsonl`), output, {
                      mode: 0o600,
                      flag: 'wx'
                    })
                })
              }
            );
            observation = { ...recorded, result };
          } catch {
            observation = {
              ...recorded,
              error:
                primer ??
                (usage
                  ? 'fixture checks or evidence capture failed after client exit'
                  : 'the client or fixture failed before usage was recorded'),
              ...(usage && { usage })
            };
          }
          comparison.observations.push(observation);
          delete comparison.inFlight;
          saveComparison(dir, comparison);
        }
      } finally {
        for (const world of worlds) world.remove();
      }
    }
    writeFileSync(
      join(dir, 'README.md'),
      comparison.control
        ? noiseReport(comparison)
        : comparison.distribution
          ? distributionReport(comparison)
          : comparisonReport(comparison),
      {
        mode: 0o600
      }
    );
    if (!removal) console.log(`stored variant observations in ${dir}`);
    return comparison;
  } finally {
    source.remove();
  }
}

const USAGE = [
  'usage: node scripts/eval-run.ts check   [<skill> [<case>]]',
  '       node scripts/eval-run.ts run     <category/skill> <case> --client claude|codex --model <alias> --arm with|without [--effort <level>] [--keep] [--unsealed]',
  '       node scripts/eval-run.ts pair    <category/skill> <case> --client claude|codex --models <a,b> [--effort <level>] [--trials <n>] [--arms with] [--append] [--out <dir>]',
  '       node scripts/eval-run.ts all     --client claude|codex --models <a,b> [--effort <level>] [--trials <n>] [--parallel <n>] --out <dir>',
  '       node scripts/eval-run.ts compare <category/skill> <case> --plan <file> [--execute --out <new-dir> [--append]]',
  '       node scripts/eval-run.ts assess --plan <file> [--execute --out <new-dir> [--append] | --evidence <attempt-dir>]',
  '       node scripts/eval-run.ts blind   <attempt-dir> --out <new-dir>',
  '       node scripts/eval-run.ts regrade <dir>…',
  '       node scripts/eval-run.ts report  <dir> [--grades <file>]'
].join('\n');

/** Whether the worlds of these cases still build and their checks still catch what they should. */
function worldsHold(cases: [string, number][]): boolean {
  const worlds = new Set(
    cases.flatMap(([skill, id]) => loadCase(skill, id).fixture ?? [])
  );
  if (!worlds.size) return true;
  const { NODE_TEST_CONTEXT: _, ...env } = process.env;
  const { status } = spawnSync(
    process.execPath,
    [
      '--test',
      '--test-reporter=dot',
      `--test-name-pattern=^(?:${[...worlds].join('|')}): `,
      'test/eval-fixtures.test.ts'
    ],
    { cwd: ROOT, env, stdio: ['ignore', 2, 2] }
  );
  return status === 0;
}

/** `check`: the whole harness, one skill's worlds, or one case's. No client starts. */
function check(skill?: string, id?: string): number {
  if (!skill)
    return (
      spawnSync(process.execPath, ['test/run.ts', '--evals'], {
        cwd: ROOT,
        stdio: 'inherit'
      }).status ?? 1
    );
  const cases = runnable().filter(
    ([path, at]) =>
      (path === skill || path.endsWith(`/${skill}`)) &&
      (id === undefined || at === Number(id))
  );
  if (!cases.length) {
    console.error(`no case with a world matches ${skill} ${id ?? ''}`);
    return 2;
  }
  return worldsHold(cases) ? 0 : 1;
}

async function main([mode, ...argv]: string[]): Promise<number> {
  const flagAt = (name: string) => argv.indexOf(`--${name}`);
  const flag = (name: string) =>
    flagAt(name) === -1 ? undefined : argv[flagAt(name) + 1];
  const positional = argv.filter(
    (arg, at) => !arg.startsWith('--') && !argv[at - 1]?.startsWith('--')
  );
  const keep = argv.includes('--keep');
  const seal = !argv.includes('--unsealed');
  const starts = ['run', 'pair', 'all'].includes(mode ?? '');
  const named = flag('client') ?? '';
  const client = Object.values(CLIENTS).find((one) => one.name === named);
  const effort = flag('effort') ?? null;
  // Everything that can be wrong with the call is said before the first run.
  const wrong = !starts
    ? flagAt('client') !== -1 &&
      `${mode} starts no client and takes no --client`
    : !client
      ? `name the client to measure with --client claude|codex — there is no default${named ? `, and "${named}" is neither` : ''}`
      : flagAt('effort') !== -1 && (!effort || effort.startsWith('--'))
        ? '--effort needs a level'
        : client.name === 'codex' && !flag(mode === 'run' ? 'model' : 'models')
          ? 'name the models to measure with --models (run: --model)'
          : client.name === 'codex' &&
            !(seal && sealable()) &&
            'Codex runs only in a namespace of its own: it has no permission rules that would hold it back on this machine. bubblewrap has to work here, and --unsealed is not for it.';
  if (wrong) {
    console.error(`${wrong}\n\n${USAGE}`);
    return 2;
  }
  // The checks of an unsealed run and of a regrade are sealed too.
  if (
    (starts || mode === 'regrade') &&
    sealable() &&
    existsSync(homedir()) &&
    !relative(NODE, realpathSync(homedir())).startsWith('..')
  ) {
    console.error(
      `node runs from ${NODE}, which is your home directory or contains it, and a run would see all of it. Start this with a node installed in a directory of its own.`
    );
    return 2;
  }
  const models = (flag('models') ?? 'haiku').split(',');
  const trials = Number(flag('trials') ?? 1);
  if (starts && seal && !sealable())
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
            arms.map((arm) =>
              run(
                client as Client,
                skill,
                id,
                model,
                effort,
                arm,
                trial,
                keep,
                seal
              )
            )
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
  if (mode === 'check') return check(first, second);
  // A broken world spends tokens on a verdict that says nothing.
  const paid: [string, number][] =
    mode === 'all'
      ? runnable()
      : first &&
          second &&
          (starts || (mode === 'compare' && argv.includes('--execute')))
        ? [[first, Number(second)]]
        : [];
  if (!worldsHold(paid)) {
    console.error('The world of this case fails its own checks. Nothing ran.');
    return 1;
  }
  if (mode === 'run' && first && second) {
    const result = await run(
      client as Client,
      first,
      Number(second),
      flag('model') ?? 'haiku',
      effort,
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
  const plan = flag('plan');
  if (mode === 'assess' && plan) {
    const { assessRemoval } = await import('./eval-removal.ts');
    if (!seal) throw new Error('Variant trials always run in namespaces');
    const report = await assessRemoval(
      ROOT,
      plan,
      {
        execute: argv.includes('--execute'),
        out,
        append: argv.includes('--append'),
        evidence: flag('evidence')
      },
      compare
    );
    console.log(JSON.stringify(report, null, 2));
    return 0;
  }
  if (mode === 'compare' && first && second && plan) {
    if (!seal) throw new Error('Variant trials always run in namespaces');
    await compare(
      first,
      Number(second),
      plan,
      out,
      argv.includes('--execute'),
      argv.includes('--append')
    );
    return 0;
  }
  if (mode === 'all' && out) {
    // A few cases side by side; each case still runs its trials one after the other.
    const queue = runnable();
    const worker = async () => {
      for (let next = queue.shift(); next; next = queue.shift()) {
        const [skill, id] = next;
        try {
          const results = await pair(skill, id, out);
          console.log(`\n${skill} — case ${id}\n${table(results)}`);
        } catch (error) {
          if (!(error instanceof Unbuildable)) throw error;
          console.error(`\n${skill} — case ${id} NOT RUN: ${error.message}`);
        }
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
  if (mode === 'blind' && first && out) {
    const compared = readComparison(first);
    if (compared.distribution)
      throw new Error(
        'Distribution comparisons use fixture and history evidence'
      );
    exportBlind(first, compared, out);
    console.log(`wrote neutral packets to ${out}`);
    return 0;
  }
  if (mode === 'report' && first) {
    let summary: string;
    if (existsSync(join(first, 'comparison.json'))) {
      const compared = readComparison(first);
      summary = compared.distribution
        ? distributionReport(compared)
        : (compared.control
            ? noiseReport(compared)
            : comparisonReport(compared)) +
          blindReport(first, compared, flag('grades'));
    } else summary = report(first);
    writeFileSync(join(first, 'README.md'), summary);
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
