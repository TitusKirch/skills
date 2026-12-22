import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  closeSync,
  constants,
  cpSync,
  fstatSync,
  mkdirSync,
  mkdtempSync,
  openSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { core, scriptStarts } from '../scripts/eval-distribution.ts';
import { sha256 } from '../scripts/eval-compare.ts';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';
import { exportSharedConfig } from '../scripts/shared-config-pilot.ts';

const source = paths(process.cwd());
const catalog = discoverSkills(source);
const consumers = ['atomic-commit', 'issue', 'write-docs'];
const work = mkdtempSync(join(tmpdir(), 'shared-config-offline-'));
const repo = join(work, 'repo');
const home = join(work, 'home');
const exported = join(work, 'export');
const config = '.tituskirch-skills.json';
const fixture = '{"language":"de"}\n';
const privateMarker = 'offline-private-config-marker';
const env = {
  PATH: process.env.PATH,
  HOME: home,
  TMPDIR: work,
  TITUSKIRCH_SKILLS_UNATTENDED: '1',
  GIT_CONFIG_NOSYSTEM: '1'
};

function entries(root: string): string[][] {
  return readdirSync(root, { withFileTypes: true })
    .sort((a, b) => (a.name < b.name ? -1 : a.name > b.name ? 1 : 0))
    .flatMap((entry) => {
      const { name } = entry;
      const path = join(root, name);
      if (entry.isDirectory())
        return [
          [name + '/', ''],
          ...entries(path).map(([file, value]) => [name + '/' + file!, value!])
        ];
      if (entry.isSymbolicLink()) return [[name, readlinkSync(path)]];
      const fd = openSync(
        path,
        constants.O_RDONLY | constants.O_NOFOLLOW | constants.O_NONBLOCK
      );
      try {
        assert.ok(fstatSync(fd).isFile(), 'Snapshot requires a regular file');
        return [[name, sha256(readFileSync(fd))]];
      } finally {
        closeSync(fd);
      }
    });
}

function bytes(root: string): number {
  return readdirSync(root).reduce((sum, name) => {
    const path = join(root, name);
    const stat = statSync(path);
    return sum + (stat.isDirectory() ? bytes(path) : stat.size);
  }, 0);
}

function snapshots(roots: string[]): string | null {
  try {
    return JSON.stringify(roots.map(entries));
  } catch {
    return null;
  }
}

function inspectTrace(calls: string) {
  const mutations = new Set<string>();
  let readConfig =
    /^execve\(.*"cat-file", "blob", "[a-f0-9]{40,64}:\.tituskirch-skills\.json"/m.test(
      calls
    );
  for (const line of calls.split('\n')) {
    const syscall = /^(\w+)\(/.exec(line)?.[1];
    if (!syscall) continue;
    if (/^open(?:at2?|_by_handle_at)?$/.test(syscall)) {
      if (
        /(?:["<])(?:[^">]*\/)?(?:\.tituskirch-skills(?:\.local)?|tituskirch-skills\/config)\.(?:json|yaml|yml)(?=[">])/.test(
          line
        )
      )
        readConfig = true;
      if (
        /\bO_(?:WRONLY|RDWR|CREAT|TRUNC|TMPFILE)\b/.test(line) &&
        !/ = \d+<\/dev\/null(?:<[^>]*>)?>$/.test(line)
      )
        mutations.add(syscall);
    } else if (
      /^(?:creat|(?:unlink|mkdir|mknod)(?:at)?|(?:link|symlink)(?:at)?|rename(?:at2?)?|rmdir|(?:f|l)?(?:truncate|chmod|chown|setxattr|removexattr)(?:at2?)?|utime(?:s|nsat)?|futimesat|fallocate)$/.test(
        syscall
      )
    ) {
      mutations.add(syscall);
    } else if (
      /(?:\(|, )\d+<\/(?!dev\/null[<>])/.test(line) &&
      (/^(?:writev?|pwrite(?:64|v2?)|copy_file_range|sendfile|splice)$/.test(
        syscall
      ) ||
        (syscall === 'mmap' &&
          line.includes('PROT_WRITE') &&
          line.includes('MAP_SHARED')))
    ) {
      mutations.add(syscall);
    }
  }
  return {
    readConfig,
    mutations: [...mutations].sort(),
    ...scriptStarts(calls)
  };
}

function probe(registry: string, name: string, extra?: string) {
  const skill = join(registry, name);
  const recipe = [
    ...readFileSync(join(skill, 'REFERENCE.md'), 'utf8').matchAll(
      /^\x60\x60\x60sh\n([\s\S]*?)^\x60\x60\x60/gm
    )
  ]
    .map((match) => match[1]!)
    .find((body) => body.includes('skill=/absolute/path/to/this/skill'));
  assert.ok(recipe, name);
  const script = recipe
    .replace('skill=/absolute/path/to/this/skill', 'skill=$1\nextra_scope=$2')
    .replace('section.key', 'language')
    .replace(
      '"$skill" "$@"',
      extra ? '"$skill" --scope "$extra_scope" "$@"' : '"$skill" "$@"'
    );
  const roots = [repo, registry, home, ...(extra ? [extra] : [])];
  const before = snapshots(roots);
  const repeats = [];
  for (const condition of ['first', 'repeat']) {
    const traces = mkdtempSync(join(work, 'trace-'));
    const began = performance.now();
    const call = spawnSync(
      'strace',
      [
        // Per-process files keep simultaneous syscalls on complete lines.
        '-ff',
        '-qq',
        '-z',
        '-yy',
        '-s',
        '4096',
        '-e',
        'trace=%file,ftruncate,fchmod,fchown,fsetxattr,fremovexattr,fallocate,write,writev,pwrite64,pwritev,pwritev2,copy_file_range,sendfile,splice,mmap',
        '-o',
        join(traces, 'calls'),
        '--',
        'sh',
        '-c',
        script + '\nprintf "%s\\n" "$value" "$attended"',
        'recipe',
        skill,
        extra ?? ''
      ],
      {
        cwd: repo,
        env,
        encoding: 'utf8'
      }
    );
    const ms = +(performance.now() - began).toFixed(2);
    const calls = readdirSync(traces)
      .map((file) => readFileSync(join(traces, file), 'utf8'))
      .join('\n');
    rmSync(traces, { recursive: true });
    repeats.push({
      condition,
      status: call.status,
      stdout: call.stdout,
      stderr: call.stderr,
      traced: !call.error && /^execve\(.*\)\s+= 0\s*$/m.test(calls),
      snapshotsMatch: before !== null && snapshots(roots) === before,
      privateValueDisclosed: [call.stdout, call.stderr].some((text) =>
        text?.includes(privateMarker)
      ),
      ...inspectTrace(calls),
      ms
    });
  }
  return repeats;
}

class ProbeFailure extends Error {}

function verifyProbe(
  consumer: string,
  condition: string,
  trials: ReturnType<typeof probe>,
  expected: { status: number; stdout: string; stderr: string }
) {
  const evidence = trials.map(({ stdout, stderr, ...row }) => ({
    ...row,
    outputMatches: stdout === expected.stdout && stderr === expected.stderr
  }));
  const refused = expected.status === 1;
  if (
    evidence.some(
      (row) =>
        !row.traced ||
        !row.snapshotsMatch ||
        row.mutations.length > 0 ||
        row.privateValueDisclosed ||
        row.status !== expected.status ||
        !row.outputMatches ||
        (refused
          ? row.readConfig || row.lookups !== 0
          : !row.readConfig || row.lookups === 0)
    )
  )
    throw new ProbeFailure(
      JSON.stringify({ consumer, condition, trials: evidence })
    );
}

const resolved = { status: 0, stdout: 'de\nfalse\n', stderr: '' };

try {
  mkdirSync(repo);
  mkdirSync(home);
  execFileSync('git', ['init', '-q'], { cwd: repo, env });
  writeFileSync(join(repo, config), fixture);
  execFileSync('git', ['add', '--', config], { cwd: repo, env });
  execFileSync(
    'git',
    [
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.org',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      'Seed the committed language'
    ],
    { cwd: repo, env }
  );
  writeFileSync(join(repo, config), '{"language":"en"}\n');
  writeFileSync(
    join(repo, '.tituskirch-skills.local.json'),
    JSON.stringify({
      agents: { 'implement-issue': { run: `claude:${privateMarker}` } }
    })
  );
  exportSharedConfig(source, catalog, exported);
  const baseline = join(work, 'standalone');
  mkdirSync(baseline);
  for (const skill of catalog)
    cpSync(join(source.skills, skill.path), join(baseline, skill.name), {
      recursive: true,
      filter: (entry) => basename(entry) !== 'evals'
    });
  const shared = join(work, 'shared');
  const copied = (from: string, to: string) =>
    cpSync(from, to, {
      recursive: true,
      filter: (p) => basename(p) !== 'evals'
    });
  copied(baseline, shared);
  for (const name of [...consumers, core]) {
    rmSync(join(shared, name), { recursive: true, force: true });
    copied(join(exported, name), join(shared, name));
  }
  for (const layout of ['copy', 'link'] as const) {
    for (const names of [
      ...consumers.map((name) => [name]),
      consumers,
      catalog.map(({ name }) => name)
    ]) {
      const sets = [baseline, shared].map((original, arm) => {
        const target = mkdtempSync(join(work, 'install-'));
        for (const name of arm ? [...names, core] : names) {
          if (layout === 'copy')
            copied(join(original, name), join(target, name));
          else symlinkSync(join(original, name), join(target, name), 'dir');
        }
        return bytes(target);
      });
      console.log(
        JSON.stringify({
          layout,
          installation:
            names.length === 1
              ? names[0]
              : names.length === 3
                ? 'pilot'
                : 'suite',
          bytes: sets
        })
      );
    }
  }
  for (const name of consumers) {
    const outcomes = [];
    for (const [condition, reg] of [
      ['standalone', baseline],
      ['shared', shared]
    ] as const) {
      const trials = probe(reg, name);
      verifyProbe(name, condition, trials, resolved);
      outcomes.push({ condition, trials });
    }
    const provider = join(shared, core);
    const held = join(work, 'held');
    const other = join(work, 'other');
    mkdirSync(other, { recursive: true });
    copied(provider, held);
    rmSync(provider, { recursive: true });
    const check = (condition: string, diagnostic: string, scope?: string) => {
      const trials = probe(shared, name, scope);
      verifyProbe(name, condition, trials, {
        status: 1,
        stdout: '',
        stderr: `${name} -> resolve-config${diagnostic}. Restore this installation or use the standalone distribution.\n`
      });
      outcomes.push({ condition, trials });
    };
    const version = /^# skill-capability: resolve-config (\d+)$/m.exec(
      readFileSync(join(held, 'resolve-config.sh'), 'utf8')
    )?.[1];
    assert.ok(version);
    const incompatible = Number(version) + 1;
    check(
      'missing',
      ` (requires resolve-config interface ${version} from ${core}): provider is missing`
    );
    copied(held, provider);
    const entry = join(provider, 'resolve-config.sh');
    writeFileSync(
      entry,
      readFileSync(entry, 'utf8').replace(
        `skill-capability: resolve-config ${version}`,
        `skill-capability: resolve-config ${incompatible}`
      )
    );
    check(
      'incompatible',
      `: requires resolve-config interface ${version} from ${core}, observed ${incompatible}`
    );
    rmSync(provider, { recursive: true });
    copied(held, provider);
    copied(held, join(other, core));
    check(
      'ambiguous',
      ` (requires resolve-config interface ${version} from ${core}): ambiguous installation`,
      other
    );
    rmSync(other, { recursive: true });
    rmSync(held, { recursive: true });
    for (const [condition, registry] of [
      ['recovered', shared],
      ['rollback', baseline]
    ] as const) {
      const trials = probe(registry, name);
      verifyProbe(name, condition, trials, resolved);
      assert.deepEqual(
        trials.map(({ status, stdout, lookups }) => [status, stdout, lookups]),
        outcomes[condition === 'recovered' ? 1 : 0]!.trials.map(
          ({ status, stdout, lookups }) => [status, stdout, lookups]
        )
      );
      outcomes.push({ condition, trials });
    }
    console.log(
      JSON.stringify({
        consumer: name,
        outcomes: outcomes.map(({ condition, trials }) => ({
          condition,
          trials: trials.map(
            ({
              condition,
              status,
              readConfig,
              lookups,
              dependencyChecks,
              ms
            }) => ({
              condition,
              status,
              readConfig,
              lookups,
              dependencyChecks,
              ms
            })
          )
        }))
      })
    );
  }
} catch (error) {
  if (!(error instanceof ProbeFailure)) throw error;
  console.error(error.message);
  process.exitCode = 1;
} finally {
  rmSync(work, { recursive: true, force: true });
}
