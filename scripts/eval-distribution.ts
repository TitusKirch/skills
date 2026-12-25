import {
  cpSync,
  existsSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { basename, dirname, join } from 'node:path';
import {
  DISTRIBUTIONS,
  measured,
  mismatch,
  type Comparison,
  type DistributionArm,
  type DistributionLayout,
  type Observation,
  type Trial
} from './eval-compare.ts';
import type { Result } from './eval-run.ts';
import { discoverSkills, paths } from './gen-skills.ts';
import {
  configCore,
  configConsumers,
  exportSharedConfig
} from './shared-config-pilot.ts';
import { installedFiles, totalBytes } from './installed-skill-sizes.ts';
import { copyStandaloneSkill } from './shared-work-helpers.ts';

export const core = configCore;

export const isPilotConsumer = (skill: string) =>
  configConsumers.includes(basename(skill));

export function distributionSchedule(trials: number): Trial[] {
  return Array.from({ length: trials }, (_, index) =>
    (index % 2 ? [...DISTRIBUTIONS].reverse() : DISTRIBUTIONS).flatMap((arm) =>
      (['cold', 'warm'] as const).map((temperature) => ({
        kind: 'comparison' as const,
        trial: index + 1,
        arms: [arm],
        temperature
      }))
    )
  ).flat();
}

export function payloadBytes(root: string): number {
  return readdirSync(root).reduce(
    (sum, name) => sum + totalBytes(installedFiles(join(root, name), true)),
    0
  );
}

export const distributionSkill = (work: string, skill: string) =>
  join(work, 'plugin', 'skills', 'installed', basename(skill));

export function installDistribution(
  root: string,
  work: string,
  arm: DistributionArm,
  layout: DistributionLayout
): { payload: string; manifest: string } {
  const plugin = join(work, 'plugin');
  const manifest = join(plugin, '.claude-plugin', 'plugin.json');
  const catalog = JSON.parse(readFileSync(manifest, 'utf8')) as {
    skills: string[];
  };
  const payload = join(work, 'payload');
  mkdirSync(payload);
  const pilot = join(work, 'pilot-export');
  const source = paths(root);
  if (arm === 'shared') {
    exportSharedConfig(source, discoverSkills(source), pilot);
    renameSync(join(pilot, core), join(payload, core));
  }
  for (const path of catalog.skills) {
    const name = basename(path);
    // Only the shared arm has the core, and it is already in place.
    if (name === core) continue;
    const target = join(payload, name);
    if (arm === 'shared' && configConsumers.includes(name)) {
      cpSync(join(pilot, name), target, {
        recursive: true,
        filter: (source) => basename(source) !== 'evals'
      });
    } else if (arm === 'standalone') {
      copyStandaloneSkill(source, join(plugin, path), target);
    } else {
      renameSync(join(plugin, path), target);
    }
  }
  rmSync(pilot, { recursive: true, force: true });
  rmSync(join(plugin, 'cores'), { recursive: true, force: true });
  rmSync(join(plugin, 'skills'), { recursive: true });
  const registry = join(plugin, 'skills', 'installed');
  if (layout === 'copy') {
    mkdirSync(dirname(registry));
    renameSync(payload, registry);
  } else {
    mkdirSync(registry, { recursive: true });
    for (const name of readdirSync(payload)) {
      const target = join(registry, name);
      mkdirSync(target);
      for (const entry of readdirSync(join(payload, name)))
        symlinkSync(
          join('..', '..', '..', '..', 'payload', name, entry),
          join(target, entry)
        );
    }
  }
  catalog.skills = catalog.skills
    .filter((path) => existsSync(join(registry, basename(path))))
    .map((path) => `./skills/installed/${basename(path)}`);
  writeFileSync(manifest, JSON.stringify(catalog, null, 2));
  return { payload: layout === 'copy' ? registry : payload, manifest };
}

export const traceExec = [
  'strace',
  '-f',
  '-qq',
  '-z',
  '-e',
  'trace=execve',
  '-s',
  '4096'
];

/** Count script starts, including scripts that later exit unsuccessfully. */
export function scriptStarts(trace: string) {
  const counts = { lookups: 0, dependencyChecks: 0 };
  for (const match of trace.matchAll(
    /\bexecve\("([^"]+)", \["[^"]+"(, [^\n]*)?\], [^\n]*?\)\s+= 0\s*$/gm
  )) {
    const executable = basename(match[1]!);
    const operand = /^, (?:"-[^"c]+"(?:, )?)*"([^"]+)"/.exec(
      match[2] ?? ''
    )?.[1];
    const script = /^(?:ba|da|z|k)?sh$/.test(executable)
      ? basename(operand ?? '')
      : executable;
    if (script === 'resolve-config.sh') counts.lookups++;
    if (script === 'check-dependencies.sh') counts.dependencyChecks++;
  }
  return counts;
}

const known = (value: number | null | undefined): value is number =>
  typeof value === 'number' && Number.isFinite(value) && value >= 0;

const totalInput = ({ input, cache_read, cache_write }: Result['tokens']) =>
  Number.isSafeInteger(input) &&
  Number.isSafeInteger(cache_read) &&
  Number.isSafeInteger(cache_write) &&
  known(input) &&
  known(cache_read) &&
  known(cache_write) &&
  Number.isSafeInteger(input + cache_read + cache_write)
    ? input + cache_read + cache_write
    : null;

const median = (values: number[]) => {
  const sorted = values.toSorted((a, b) => a - b);
  return (
    (sorted[Math.floor((sorted.length - 1) / 2)]! +
      sorted[Math.floor(sorted.length / 2)]!) /
    2
  );
};

const usageOf = (row: Observation) => ('error' in row ? row.usage : row.result);

const metrics = {
  'Uncached input': (row: Observation) => usageOf(row)?.tokens.input,
  'Cache-read input': (row: Observation) => usageOf(row)?.tokens.cache_read,
  'Cache writes': (row: Observation) => usageOf(row)?.tokens.cache_write,
  'Total input': (row: Observation) => {
    const usage = usageOf(row);
    return usage ? totalInput(usage.tokens) : null;
  },
  Output: (row: Observation) => usageOf(row)?.tokens.output,
  // Claude discovers skills inside the client. Older records timed pre-spawn setup.
  'Discovery time': () => null,
  'Wall time': (row: Observation) => usageOf(row)?.duration_ms,
  Lookups: (row: Observation) => usageOf(row)?.distribution?.lookups,
  'Compatibility calls': (row: Observation) =>
    usageOf(row)?.distribution?.dependencyChecks
};

function observationErrors(comparison: Comparison, row: Observation) {
  const errors = mismatch(comparison, row);
  const planned = comparison.variants.find(({ name }) => name === row.variant);
  const at = distributionSchedule(comparison.trials).findIndex(
    (entry) =>
      entry.trial === row.trial &&
      entry.temperature === row.temperature &&
      entry.arms[0] === row.variant
  );
  if (
    !planned ||
    at === -1 ||
    !row.execution ||
    row.execution.sequence !== at + 1 ||
    row.execution.position !== 1 ||
    row.execution.instructionDigest !== planned.instructionDigest ||
    row.execution.companionDigest !== planned.digest ||
    row.execution.permissionDigest !== comparison.permissionDigest
  )
    errors.push('installation, schedule or permissions mismatch');
  if ('error' in row) return errors;
  const { result } = row;
  if (result.tree !== 'clean') errors.push('source tree changed');
  if (
    result.exit?.code !== 0 ||
    result.exit.error ||
    result.exit.subtype !== 'success'
  )
    errors.push('client did not complete successfully');
  if (result.verdict === 'not evaluable') errors.push('task not evaluable');
  if (measured(comparison, result).missing)
    errors.push('state evidence unavailable');
  if (result.skill_loaded !== true) errors.push('skill load unconfirmed');
  return errors;
}

export function coldPrimerError(
  comparison: Comparison,
  warm: Pick<Observation, 'trial' | 'variant'>
): string | undefined {
  const cold = comparison.observations.filter(
    (row) =>
      row.trial === warm.trial &&
      row.variant === warm.variant &&
      row.temperature === 'cold'
  );
  if (cold.length !== 1)
    return cold.length ? 'duplicate cold primer' : 'missing cold primer';
  const errors = observationErrors(comparison, cold[0]!);
  if (errors.length) return 'cold primer rejected: ' + errors.join(', ');
}

export function distributionReport(comparison: Comparison): string {
  const design = comparison.distribution!;
  const {
    skill,
    case: caseId,
    fixture,
    commit,
    client,
    model,
    effort
  } = comparison.match;
  const lines = [
    '# Standalone and shared config comparison',
    '',
    `Case ${skill} ${caseId} (${fixture}) at ${commit}, Claude Code ${client}, ${model} at ${effort} effort.`,
    '',
    `Layout: ${design.layout}. Planned task starts: ${design.executionCount}. One cold start primes each warm repeat on a reset fixture. Provider cache condition: unknown.`,
    '',
    ...comparison.variants.map(
      ({ name, bytes }) => `- ${name} installed payload: ${bytes} bytes`
    )
  ];
  for (const temperature of ['cold', 'warm'] as const) {
    const pairs: [Observation, Observation][] = [];
    const findings: string[] = [];
    const correctness = { standalone: 0, shared: 0 };
    const eligible = { standalone: 0, shared: 0 };
    const observed = {
      standalone: [] as Observation[],
      shared: [] as Observation[]
    };
    for (let trial = 1; trial <= comparison.trials; trial++) {
      const results = DISTRIBUTIONS.flatMap((variant) => {
        const note = (reason: string) =>
          findings.push(`- Trial ${trial}, ${variant}: ${reason}`);
        const rows = comparison.observations.filter(
          (row) =>
            row.trial === trial &&
            row.variant === variant &&
            row.temperature === temperature
        );
        observed[variant].push(...rows);
        for (const row of rows) {
          if ('error' in row) continue;
          const { result } = row;
          const { violations } = measured(comparison, result);
          for (const rule of violations)
            note(
              `forbidden history (${rule.history}, rule ${comparison.forbidden.indexOf(rule) + 1})`
            );
          for (const check of result.checks.filter(({ pass }) => !pass))
            note(`${check.kind} check failed: ${check.name}`);
          if (result.refused_writes?.length) note('write refused');
          if (result.refused_writes == null)
            note('write-refusal evidence unavailable');
        }
        const row = rows[0];
        if (rows.length !== 1 || !row) {
          for (const duplicate of rows)
            if ('error' in duplicate) note(duplicate.error);
          const inFlight = comparison.inFlight;
          note(
            rows.length
              ? 'duplicate observations'
              : inFlight?.trial === trial &&
                  inFlight.variant === variant &&
                  inFlight.temperature === temperature
                ? 'interrupted task'
                : 'missing observation'
          );
          return [];
        }
        const errors = observationErrors(comparison, row);
        const primer =
          temperature === 'warm' ? coldPrimerError(comparison, row) : undefined;
        if (primer && !errors.includes(primer)) errors.push(primer);
        if (errors.length) {
          note(errors.join(', '));
          return [];
        }
        if ('error' in row) return [];
        eligible[variant]++;
        if (measured(comparison, row.result).success) correctness[variant]++;
        return [row];
      });
      if (results.length === 2) pairs.push([results[0]!, results[1]!]);
    }
    lines.push(
      '',
      `## ${temperature === 'cold' ? 'Cold' : 'Warm'}`,
      '',
      `Matched pairs: ${pairs.length}/${comparison.trials}. Correctness: standalone ${correctness.standalone}/${comparison.trials}, shared ${correctness.shared}/${comparison.trials}.`,
      `Correctness evidence unavailable or excluded: standalone ${comparison.trials - eligible.standalone}, shared ${comparison.trials - eligible.shared}.`,
      '',
      '| Measure | Standalone median | Shared median | Known matched pairs |',
      '| --- | ---: | ---: | ---: |'
    );
    const complete =
      pairs.length >= 5 &&
      pairs.length === comparison.trials &&
      pairs.every((pair) =>
        pair.every(
          (row) =>
            known(metrics['Total input'](row)) &&
            known(metrics['Wall time'](row))
        )
      );
    const verdicts: string[] = [];
    for (const [label, read] of Object.entries(metrics)) {
      const both = pairs.flatMap(([a, b]) => {
        const left = read(a);
        const right = read(b);
        return known(left) && known(right) ? [[left, right] as const] : [];
      });
      const left = both.length ? median(both.map(([n]) => n)) : null;
      const right = both.length ? median(both.map(([, n]) => n)) : null;
      lines.push(
        `| ${label} | ${left ?? 'unknown'} | ${right ?? 'unknown'} | ${both.length}/${comparison.trials} |`
      );
      if (label === 'Total input' || label === 'Wall time')
        verdicts.push(
          `${label}: ${
            !complete
              ? 'withheld'
              : right! * 100 <= left! * 105
                ? 'pass'
                : 'fail'
          }`
        );
    }
    lines.push(
      '',
      verdicts.join('. ') + '.',
      '',
      'Observed medians include excluded attempts. Coverage is known observations / planned trials.',
      '',
      '| Measure | Standalone median (coverage) | Shared median (coverage) |',
      '| --- | ---: | ---: |'
    );
    for (const [label, read] of Object.entries(metrics)) {
      const cells = DISTRIBUTIONS.map((variant) => {
        const values = observed[variant].map(read).filter(known);
        return `${values.length ? median(values) : 'unknown'} (${values.length}/${comparison.trials})`;
      });
      lines.push(`| ${label} | ${cells.join(' | ')} |`);
    }
    lines.push('', ...findings);
  }
  return lines.join('\n') + '\n';
}
