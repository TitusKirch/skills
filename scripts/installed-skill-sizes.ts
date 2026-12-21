import { execFileSync } from 'node:child_process';
import {
  mkdtempSync,
  readdirSync,
  readFileSync,
  realpathSync,
  rmSync,
  statSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, sep } from 'node:path';
import type { Paths, Skill } from './gen-skills.ts';
import {
  configCore,
  configConsumers,
  exportSharedConfig
} from './shared-config-pilot.ts';

export const suites = ['standalone', 'shared'] as const;
export type Suite = (typeof suites)[number];

type Files = Map<string, number>;
type SharedConfig = { consumers: string[]; core: string };

export function installedFiles(root: string, omitEvals = false): Files {
  const scope = realpathSync(root);
  const files: Files = new Map();

  function walk(directory: string, prefix: string, ancestors: Set<string>) {
    for (const name of readdirSync(directory).sort()) {
      if (omitEvals && !prefix && name === 'evals') continue;
      const path = join(directory, name);
      const logical = prefix + name;
      const physical = realpathSync(path);
      if (!physical.startsWith(scope + sep) || ancestors.has(physical))
        throw new Error(
          `${path}: payload link escapes its skill or forms a cycle`
        );
      const entry = statSync(physical);
      if (entry.isDirectory()) {
        walk(physical, logical + '/', new Set([...ancestors, physical]));
      } else if (entry.isFile()) {
        files.set(logical, entry.size);
      } else {
        throw new Error(`${path}: expected an installed file or directory`);
      }
    }
  }

  walk(scope, '', new Set([scope]));
  return files;
}

export const totalBytes = (files: Files) =>
  [...files.values()].reduce((sum, bytes) => sum + bytes, 0);

function unit(folder: string, name: string) {
  const files = installedFiles(folder, true);
  if (!files.has('SKILL.md') || !files.has('dependencies.tsv'))
    throw new Error(`${name}: missing SKILL.md or dependencies.tsv`);
  const declaration = readFileSync(join(folder, 'dependencies.tsv'), 'utf8');
  const [header, ...rows] = declaration.trimEnd().split('\n');
  if (header !== `skill\t${name}`)
    throw new Error(`${name}: inconsistent dependency declaration`);
  const required: string[] = [];
  for (const row of rows) {
    const [kind, field, , mode, entry] = row.split('\t');
    const file =
      kind === 'file' ? field : mode === 'standalone' ? entry : undefined;
    if (file !== undefined && !files.has(file))
      throw new Error(`${name}: missing declared payload ${file}`);
    if (kind === 'required') required.push(field!);
    if (kind === 'core' && mode === 'shared') required.push(entry!);
  }
  return { files, required };
}

function suite(
  paths: Paths,
  skills: Skill[],
  pilot?: SharedConfig & { directory: string }
) {
  const units = new Map(
    skills.map(({ name, path }) => [
      name,
      unit(
        pilot?.consumers.includes(name)
          ? join(pilot.directory, name)
          : join(paths.skills, path),
        name
      )
    ])
  );
  if (pilot) {
    const files = installedFiles(join(pilot.directory, pilot.core), true);
    if (
      !files.has('capabilities.tsv') ||
      !files.has('resolve-config.sh') ||
      units.has(pilot.core)
    )
      throw new Error('incomplete or conflicting shared core');
    units.set(pilot.core, { files, required: [] });
  }

  const files: Files = new Map();
  for (const [name, unit] of units)
    for (const [file, bytes] of unit.files) files.set(`${name}/${file}`, bytes);
  const single: Record<string, number> = {};
  for (const { name } of skills) {
    const seen = new Set<string>();
    const add = (dependency: string, chain: string[]): number => {
      if (chain.includes(dependency))
        throw new Error(
          `Required skill cycle: ${[...chain, dependency].join(' -> ')}`
        );
      if (seen.has(dependency)) return 0;
      const unit = units.get(dependency);
      if (!unit)
        throw new Error(
          `Missing required installation: ${[...chain, dependency].join(' -> ')}`
        );
      seen.add(dependency);
      return unit.required.reduce(
        (sum, item) => sum + add(item, [...chain, dependency]),
        totalBytes(unit.files)
      );
    };
    single[name] = add(name, []);
  }
  return { total: totalBytes(files), files, single };
}

// The previous revision's exporter determines what its shared installs shipped.
export function exportTrustedSharedConfig(
  paths: Paths,
  skills: Skill[],
  output: string
): SharedConfig | undefined {
  const metadata = execFileSync(
    process.execPath,
    [
      '--input-type=module',
      '--eval',
      `import { readFileSync } from 'node:fs';
       import { pathToFileURL } from 'node:url';
       const { paths, skills, output } = JSON.parse(readFileSync(0, 'utf8'));
       const entry = pathToFileURL(paths.root + '/scripts/shared-config-pilot.ts');
       const { configConsumers, configCore, exportSharedConfig } = await import(entry);
       if (skills.some(({ name }) => configConsumers.includes(name))) {
         exportSharedConfig(paths, skills, output);
         process.stdout.write(JSON.stringify({ consumers: configConsumers, core: configCore }));
       }`
    ],
    {
      input: JSON.stringify({ paths, skills, output }),
      stdio: ['pipe', 'pipe', 'pipe'],
      encoding: 'utf8'
    }
  );
  return metadata ? JSON.parse(metadata) : undefined;
}

function exportLocalSharedConfig(
  paths: Paths,
  skills: Skill[],
  output: string
) {
  if (!skills.some(({ name }) => configConsumers.includes(name))) return;
  exportSharedConfig(paths, skills, output);
  return { consumers: configConsumers, core: configCore };
}

export function installedSuites(
  paths: Paths,
  skills: Skill[],
  exportShared = exportLocalSharedConfig
) {
  const standalone = suite(paths, skills);
  const scratch = mkdtempSync(join(tmpdir(), 'skill-shared-'));
  try {
    const directory = join(scratch, 'pilot');
    const pilot = exportShared(paths, skills, directory);
    return {
      standalone,
      shared: pilot ? suite(paths, skills, { ...pilot, directory }) : standalone
    };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function fromRevision<T>(
  root: string,
  revision: string,
  measure: (path: string) => T
): T {
  const scratch = mkdtempSync(join(tmpdir(), 'skill-target-'));
  try {
    const archive = execFileSync(
      'git',
      ['archive', revision, 'skills', 'scripts', '.claude-plugin/plugin.json'],
      {
        cwd: root,
        maxBuffer: 64 * 1024 * 1024
      }
    );
    execFileSync('tar', ['-xf', '-', '-C', scratch], { input: archive });
    return measure(scratch);
  } catch (error) {
    throw new Error(
      `Cannot reconstruct installed skill payload at ${revision}: ${(error as Error).message}`
    );
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function sizeReport(
  target: ReturnType<typeof installedSuites>,
  candidate: ReturnType<typeof installedSuites>
) {
  const report = {} as Record<Suite, object>;
  for (const variant of suites) {
    const before = target[variant];
    const after = candidate[variant];
    const names = new Set([...before.files.keys(), ...after.files.keys()]);
    const files = [...names].sort().flatMap((file) => {
      const was = before.files.get(file) ?? null;
      const now = after.files.get(file) ?? null;
      return was === now
        ? []
        : [{ file, before: was, after: now, delta: (now ?? 0) - (was ?? 0) }];
    });
    report[variant] = {
      before: before.total,
      after: after.total,
      delta: after.total - before.total,
      files,
      single: { before: before.single, after: after.single }
    };
  }
  return report;
}
