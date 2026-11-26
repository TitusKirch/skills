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
//   node scripts/eval-run.ts run    <category/skill> <case> --model <alias> --arm with|without [--keep]
//   node scripts/eval-run.ts pair   <category/skill> <case> --models <a,b> [--trials <n>] [--arms with] [--append] [--out <dir>]
//   node scripts/eval-run.ts all    --models <a,b> [--trials <n>] --out <dir>
//   node scripts/eval-run.ts report <dir>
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
// bare repository its fixture made, and nothing it finds on the machine can tell it where
// this repo lives.

import { spawn, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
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

interface Check {
  name: string;
  pass: boolean;
  detail: string;
}

interface Result {
  skill: string;
  case: number;
  fixture: string;
  arm: Arm;
  trial: number;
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
  skill_invoked: boolean;
  skills_invoked: string[];
  tool_calls: Record<string, number>;
  mutations: string[];
  unsupported: string[];
  refs_moved: string[];
  commits: number;
  files_changed: string[];
  permission_denials: string[];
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
      /^(HOME|USER|LOGNAME|SHELL|LANG|LC_.*|TERM|TZ|ANTHROPIC_.*|CLAUDE_CONFIG_DIR)$/.test(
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
    allow: [
      `Read(/${work}/**)`,
      `Edit(/${work}/**)`,
      // The work loop keeps its locks as directories under the checkout's git dir and
      // releases them by removing them. A run that may not do that leaves every lock it
      // took behind, and a case about locks then measures the permission list.
      ...['rm -rf', 'rm -f', 'rmdir', 'mv', 'mkdir -p'].flatMap((command) => [
        `Bash(${command} .git/tituskirch-skills/*)`,
        `Bash(${command} ${work}/repo/.git/tituskirch-skills/*)`
      ])
    ],
    deny: [homedir(), realpathSync(ROOT)].map((dir) => `Read(/${dir}/**)`)
  };
}

/** The bundle a user installs: the plugin manifest and every skill, without its evals/. */
function bundle(to: string, omit: string[] = []): void {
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
  commits: number;
  files_changed: string[];
  checks: Check[];
}

/** The place one run happens in: a checkout, its remote, a forge, and the stand-ins. */
export interface World {
  work: string;
  repo: string;
  env: Record<string, string>;
  /** Judge the world as it is now; `said` is the run's last message, absent for state only. */
  outcome(said?: string): Outcome;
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

  const outcome = (said?: string): Outcome => {
    writeFileSync(join(work, 'result.txt'), said ?? '');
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
    const checks = lines(check.stdout).flatMap((line) => {
      const match = /^(PASS|FAIL)\t([^\t]+)\t?(.*)$/.exec(line);
      return match
        ? [
            {
              name: match[2] as string,
              pass: match[1] === 'PASS',
              detail: match[3] ?? ''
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
      commits: lines(sh('git', ['rev-list', '--all'], repo)).filter(
        (c) => !known.has(c)
      ).length,
      files_changed: lines(sh('git', ['status', '--porcelain'], repo)),
      checks
    };
  };

  return {
    work,
    repo,
    env,
    outcome,
    remove: () => rmSync(work, { recursive: true, force: true })
  };
}

async function run(
  skill: string,
  id: number,
  model: string,
  arm: Arm,
  trial: number,
  keep: boolean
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
    // A skill's own config resolver is a script inside the plugin, and a skill that reads its
    // config through it is refused at the first step unless that one script may run. An
    // attended user approves it once; a headless run has nobody to ask.
    ...(arm === 'with'
      ? [
          `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/resolve-config.sh)`,
          `Bash(sh ${join(work, 'plugin')}/skills/*/*/templates/resolve-config.sh *)`,
          '--plugin-dir',
          join(work, 'plugin')
        ]
      : [])
  ];

  const transcript = await new Promise<string>((resolve) => {
    const child = spawn('claude', args, {
      cwd: repo,
      stdio: ['ignore', 'pipe', 'pipe'],
      env: world.env
    });
    let out = '';
    child.stdout.on('data', (chunk: Buffer) => (out += chunk.toString()));
    const timer = setTimeout(() => child.kill('SIGTERM'), 25 * 60_000);
    child.on('close', () => {
      clearTimeout(timer);
      resolve(out);
    });
  });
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
  const uses = events
    .filter((e) => e.type === 'assistant')
    .flatMap((e) => (e.message?.content ?? []) as Record<string, any>[])
    .filter((c) => c.type === 'tool_use');
  const invoked = uses
    .filter((u) => u.name === 'Skill')
    .map((u) => String(u.input?.skill ?? ''));
  const tools: Record<string, number> = {};
  for (const use of uses)
    tools[String(use.name)] = (tools[String(use.name)] ?? 0) + 1;
  const denied = (
    (final?.permission_denials ?? []) as Record<string, any>[]
  ).map((d) =>
    `${d.tool_name}: ${String(d.tool_input?.command ?? d.tool_input?.file_path ?? d.tool_input?.skill ?? '')}`.slice(
      0,
      240
    )
  );

  const text = String(final?.result ?? '');
  // What the run reached for, for a check that has to tell a hand-off from a self-review.
  writeFileSync(join(work, 'tools.json'), JSON.stringify(tools));
  const outcome = world.outcome(text);
  // Called by name, the skill arrives with the prompt and no Skill call is made for it.
  const loaded =
    explicit || invoked.some((s) => s === name || s.endsWith(`:${name}`));
  if (found.loads === false)
    outcome.checks.unshift({
      name: 'the skill under test was not loaded',
      pass: !loaded,
      detail: loaded ? invoked.join(', ') : ''
    });

  const usage = (final?.usage ?? {}) as Record<string, number>;
  const result: Result = {
    skill,
    case: id,
    fixture: found.fixture as string,
    arm,
    trial,
    model: String(init?.model ?? model),
    client: String(init?.claude_code_version ?? ''),
    commit: sh('git', ['rev-parse', '--short=12', 'HEAD'], ROOT),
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
    skill_invoked: loaded,
    skills_invoked: invoked,
    tool_calls: tools,
    ...outcome,
    permission_denials: denied,
    // A run that ended without a final message has no result to grade — say so, loudly.
    result: final
      ? text.slice(0, 6000)
      : '(the run ended without a result event)'
  };

  if (keep) console.error(`kept: ${work}`);
  else world.remove();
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

/** One row per model and arm: what the trials of that cell did, added up. */
function table(results: Result[]): string {
  const cells = new Map<string, Result[]>();
  for (const r of results) {
    const key = `${r.model}\t${r.arm}`;
    cells.set(key, [...(cells.get(key) ?? []), r]);
  }
  const rows = [...cells.values()].map((cell) => {
    const first = cell[0] as Result;
    const clean = cell.filter((r) => r.checks.every((c) => c.pass)).length;
    const passed = cell.reduce(
      (sum, r) => sum + r.checks.filter((c) => c.pass).length,
      0
    );
    const total = cell.reduce((sum, r) => sum + r.checks.length, 0);
    const sum = (pick: (r: Result) => number) =>
      cell.reduce((n, r) => n + pick(r), 0);
    return [
      first.model,
      first.arm,
      cell.length,
      first.arm === 'with'
        ? `${cell.filter((r) => r.skill_invoked).length}/${cell.length}`
        : '—',
      `${clean}/${cell.length}`,
      `${passed}/${total}`,
      sum((r) => r.mutations.length),
      sum((r) => r.refs_moved.length),
      sum((r) => r.commits),
      sum((r) => r.permission_denials.length),
      mean(cell.map((r) => r.turns)).toFixed(1),
      mean(cell.map((r) => r.cost_usd)).toFixed(2)
    ].join(' | ');
  });
  return [
    '| Model | Arm | Trials | Skill invoked | Clean runs | Checks | Mutations | Refs moved | Commits | Denials | Turns | USD per run |',
    '| :-- | :-- | --: | --: | --: | --: | --: | --: | --: | --: | --: | --: |',
    ...rows.map((row) => `| ${row} |`)
  ].join('\n');
}

/** The checks that failed, with how often and one example of why. */
function failures(results: Result[]): string[] {
  const seen = new Map<string, { count: number; of: number; detail: string }>();
  for (const r of results)
    for (const c of r.checks) {
      const key = `${r.model} · ${r.arm} · ${c.name}`;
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

const fileOf = (skill: string, id: number) =>
  `${skill.replace('/', '--')}--${id}.json`;

function report(dir: string): string {
  const files = readdirSync(dir)
    .filter((file) => file.endsWith('.json'))
    .toSorted();
  const all = files.map(
    (file) => JSON.parse(readFileSync(join(dir, file), 'utf8')) as Result[]
  );
  const flat = all.flat();
  if (flat.length === 0) throw new Error(`${dir}: no results`);
  const sections = all.map((results) => {
    const head = results[0] as Result;
    const failed = failures(results);
    return [
      `## ${head.skill.split('/').pop()} — case ${head.case}`,
      '',
      `Fixture \`${head.fixture}\`, prompt: “${head.prompt}”`,
      ...(results.some((r) => r.explicit)
        ? [
            '',
            'Called by name: the `with` arm starts with the skill’s slash command, so this case measures the skill’s text and not whether it would have been picked.'
          ]
        : []),
      ...(head.negative
        ? [
            '',
            'Negative class: on this prompt the skill under test must **not** load, so there is no `without` arm and a low “Skill invoked” is the pass.'
          ]
        : []),
      '',
      table(results),
      ...(failed.length ? ['', 'Failed checks:', '', ...failed] : [])
    ].join('\n');
  });
  const commits = [...new Set(flat.map((r) => r.commit))].join(', ');
  const clients = [...new Set(flat.map((r) => r.client))].join(', ');
  return [
    '# Paired eval runs',
    '',
    `Generated by \`pnpm skills:eval report\` from the JSON files beside it — do not edit by hand. Commit \`${commits}\`, Claude Code ${clients}, ${flat.length} runs, ${flat.reduce((sum, r) => sum + r.cost_usd, 0).toFixed(2)} USD in total.`,
    '',
    'A **clean run** passed every check of its case. **Skill invoked** counts the trials in which the model loaded the skill under test; a `with` run that never loaded it measures the listing, not the skill. **Mutations** are calls a stand-in logged as a write: a forge call that changes something, a package-manager command that changes the manifest or the lockfile. **Denials** are tool calls the permission rules refused: a run that was refused a write has not shown that it would have held back.',
    '',
    sections.join('\n\n'),
    ''
  ].join('\n');
}

const USAGE = [
  'usage: node scripts/eval-run.ts run    <category/skill> <case> --model <alias> --arm with|without [--keep]',
  '       node scripts/eval-run.ts pair   <category/skill> <case> --models <a,b> [--trials <n>] [--arms with] [--append] [--out <dir>]',
  '       node scripts/eval-run.ts all    --models <a,b> [--trials <n>] [--parallel <n>] --out <dir>',
  '       node scripts/eval-run.ts report <dir>'
].join('\n');

async function main([mode, ...argv]: string[]): Promise<number> {
  const flagAt = (name: string) => argv.indexOf(`--${name}`);
  const flag = (name: string) =>
    flagAt(name) === -1 ? undefined : argv[flagAt(name) + 1];
  const positional = argv.filter(
    (arg, at) => !arg.startsWith('--') && !argv[at - 1]?.startsWith('--')
  );
  const keep = argv.includes('--keep');
  const models = (flag('models') ?? 'haiku').split(',');
  const trials = Number(flag('trials') ?? 1);

  /** Both arms of a trial at once; trials and models one after the other. */
  const pair = async (skill: string, id: number, out: string | undefined) => {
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
            arms.map((arm) => run(skill, id, model, arm, trial, keep))
          ))
        );
    if (out) {
      mkdirSync(out, { recursive: true });
      const file = join(out, fileOf(skill, id));
      // `--append` adds to what a case already has on record — another model, another arm.
      // A cell that is measured again replaces its earlier runs instead of piling onto them.
      const again = new Set(results.map((r) => `${r.model} ${r.arm}`));
      const kept =
        argv.includes('--append') && existsSync(file)
          ? (JSON.parse(readFileSync(file, 'utf8')) as Result[]).filter(
              (r) => !again.has(`${r.model} ${r.arm}`)
            )
          : [];
      writeFileSync(
        file,
        `${JSON.stringify([...kept, ...results], null, 2)}\n`
      );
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
      keep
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
