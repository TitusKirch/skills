import { execFileSync } from 'node:child_process';
import {
  existsSync,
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
import { configConsumers, exportSharedConfig } from './shared-config-pilot.ts';
import { exportSharedGuidance } from './shared-guidance.ts';
import { exportStandalone } from './shared-work-helpers.ts';

export const suites = ['standalone', 'shared'] as const;
export type Suite = (typeof suites)[number];

type Files = Map<string, number>;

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

// Before dependency manifests, the regular catalog was the only distribution.
export function legacySuites(paths: Paths, skills: Skill[]) {
  for (const marker of [
    'cores',
    'scripts/shared-work-helpers.ts',
    'scripts/shared-config-pilot.ts',
    'scripts/shared-guidance.ts'
  ])
    if (existsSync(join(paths.root, marker)))
      throw new Error('incomplete distribution metadata');
  const standalone = suite(paths, skills, { legacy: true });
  return { standalone, shared: standalone };
}

function unit(folder: string, name: string, legacy = false) {
  const files = installedFiles(folder, true);
  if (legacy) {
    if (!files.has('SKILL.md') || files.has('dependencies.tsv'))
      throw new Error(`${name}: inconsistent legacy catalog`);
    return { files, required: [] as string[] };
  }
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
  options: {
    legacy?: boolean;
    standalone?: string;
    pilot?: string;
    preview?: string;
    cores?: string;
  } = {}
) {
  const { standalone, pilot, preview, cores } = options;
  const overlay = preview ?? pilot;
  const exported = new Set(overlay ? readdirSync(overlay) : []);
  const units = new Map(
    skills.map(({ name, path }) => [
      name,
      unit(
        standalone
          ? join(standalone, name)
          : overlay && exported.delete(name)
            ? join(overlay, name)
            : join(paths.skills, path),
        name,
        options.legacy
      )
    ])
  );
  const providers = new Map(
    cores
      ? readdirSync(cores)
          .sort()
          .map((name) => [name, join(cores, name)])
      : []
  );
  if (overlay) {
    const [name] = exported;
    if (exported.size !== 1 || !name)
      throw new Error('shared export must contain one core');
    const folder = join(overlay, name);
    const core = providers.get(name);
    if (core) {
      const files = installedFiles(folder, true);
      const shipped = installedFiles(core, true);
      // The preview extends one complete provider. An ordinary pilot must
      // still agree with the entire shipped provider, file for file.
      const conflicts = [...shipped].some(([file, bytes]) => {
        if (!files.has(file)) return true;
        const source = readFileSync(join(core, file));
        const replacement = readFileSync(join(folder, file));
        if (preview && file === 'capabilities.tsv')
          return !replacement.subarray(0, source.length).equals(source);
        return files.get(file) !== bytes || !replacement.equals(source);
      });
      if (conflicts || (!preview && files.size !== shipped.size))
        throw new Error(
          'the staged and default distribution have conflicting cores'
        );
    }
    providers.set(name, folder);
  }
  for (const [name, folder] of providers) {
    const files = installedFiles(folder, true);
    if (
      units.has(name) ||
      !files.has('capabilities.tsv') ||
      !files.has('resolve-config.sh')
    )
      throw new Error(`${name}: incomplete or conflicting shared core`);
    units.set(name, { files, required: [] });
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

interface Layout {
  standalone: string;
  pilot: string;
  preview: string;
}

function exportLocal(paths: Paths, skills: Skill[], layout: Layout) {
  exportStandalone(paths, skills, layout.standalone);
  if (skills.some(({ name }) => configConsumers.includes(name)))
    exportSharedConfig(paths, skills, layout.pilot);
}

export function exportCandidate(paths: Paths, skills: Skill[], layout: Layout) {
  if (!existsSync(join(paths.root, 'scripts', 'shared-guidance.ts'))) {
    exportLocal(paths, skills, layout);
    return;
  }
  exportStandalone(paths, skills, layout.standalone);
  exportSharedGuidance(paths, skills, layout.preview);
}

// Validate the archived declarations and use the exporters from that revision.
export function exportTrusted(paths: Paths, skills: Skill[], layout: Layout) {
  try {
    execFileSync(
      process.execPath,
      [
        '--input-type=module',
        '--eval',
        `import { existsSync, readFileSync } from 'node:fs';
       import { pathToFileURL } from 'node:url';
       const { paths, skills, layout } = JSON.parse(readFileSync(0, 'utf8'));
       const scripts = paths.root + '/scripts/';
       const load = (name) => import(pathToFileURL(scripts + name));
       const { syncDependencies } = await load('skill-dependencies.ts');
       const stale = syncDependencies(paths, skills, true, (file) =>
         existsSync(file) ? readFileSync(file, 'utf8') : undefined
       );
       if (stale.length) {
         console.error('trusted dependencies out of sync: ' + stale.join(', '));
         process.exit(1);
       }
       if (existsSync(scripts + 'shared-work-helpers.ts')) {
         const { exportStandalone } = await load('shared-work-helpers.ts');
         exportStandalone(paths, skills, layout.standalone);
       }
       if (existsSync(scripts + 'shared-guidance.ts')) {
         const { exportSharedGuidance } = await load('shared-guidance.ts');
         exportSharedGuidance(paths, skills, layout.preview);
       } else {
         const { configConsumers, exportSharedConfig } = await load('shared-config-pilot.ts');
         if (!configConsumers || skills.some(({ name }) => configConsumers.includes(name))) {
           exportSharedConfig(paths, skills, layout.pilot);
         }
       }`
      ],
      {
        input: JSON.stringify({ paths, skills, layout }),
        stdio: ['pipe', 'pipe', 'pipe']
      }
    );
  } catch (error) {
    const stderr = (error as { stderr?: Buffer }).stderr?.toString().trim();
    if (stderr) throw new Error(stderr);
    throw error;
  }
}

export function installedSuites(
  paths: Paths,
  skills: Skill[],
  exportLayout = exportLocal
) {
  const scratch = mkdtempSync(join(tmpdir(), 'skill-install-'));
  try {
    const layout = {
      standalone: join(scratch, 'standalone'),
      pilot: join(scratch, 'pilot'),
      preview: join(scratch, 'preview')
    };
    exportLayout(paths, skills, layout);
    const optional = (path: string) => (existsSync(path) ? path : undefined);
    const standalone = suite(paths, skills, {
      standalone: optional(layout.standalone)
    });
    const pilot = optional(layout.pilot);
    const preview = optional(layout.preview);
    const cores = optional(join(paths.root, 'cores'));
    return {
      standalone,
      shared:
        cores || pilot || preview
          ? suite(paths, skills, { cores, pilot, preview })
          : standalone
    };
  } finally {
    rmSync(scratch, { recursive: true, force: true });
  }
}

export function regularInstallation(paths: Paths, skills: Skill[]) {
  const cores = join(paths.root, 'cores');
  return suite(paths, skills, { cores: existsSync(cores) ? cores : undefined });
}

export function fromRevision<T>(
  root: string,
  revision: string,
  measure: (path: string) => T
): T {
  const scratch = mkdtempSync(join(tmpdir(), 'skill-target-'));
  try {
    const cores = execFileSync(
      'git',
      ['ls-tree', '--name-only', revision, 'cores'],
      {
        cwd: root,
        encoding: 'utf8'
      }
    ).trim();
    const archive = execFileSync(
      'git',
      [
        'archive',
        revision,
        'skills',
        'scripts',
        '.claude-plugin/plugin.json',
        ...(cores ? ['cores'] : [])
      ],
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
