import {
  cpSync,
  mkdirSync,
  readdirSync,
  readFileSync,
  renameSync,
  rmSync,
  statSync,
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
  type Trial
} from './eval-compare.ts';
import type { Result } from './eval-run.ts';
import { discoverSkills, paths } from './gen-skills.ts';
import { exportSharedConfig } from './shared-config-pilot.ts';

export const core = 'tituskirch-core';
const consumers = ['repo/atomic-commit', 'work/issue', 'docs/write-docs'];

export const isPilotConsumer = (skill: string) => consumers.includes(skill);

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
  return readdirSync(root, { withFileTypes: true }).reduce((sum, entry) => {
    const path = join(root, entry.name);
    return (
      sum + (entry.isDirectory() ? payloadBytes(path) : statSync(path).size)
    );
  }, 0);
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
  if (arm === 'shared') {
    const source = paths(root);
    exportSharedConfig(source, discoverSkills(source), pilot);
    renameSync(join(pilot, core), join(payload, core));
  }
  for (const path of catalog.skills) {
    const name = basename(path);
    const target = join(payload, name);
    if (
      arm === 'shared' &&
      consumers.some((skill) => basename(skill) === name)
    ) {
      cpSync(join(pilot, name), target, {
        recursive: true,
        filter: (source) => basename(source) !== 'evals'
      });
    } else {
      renameSync(join(plugin, path), target);
    }
  }
  rmSync(pilot, { recursive: true, force: true });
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
  catalog.skills = catalog.skills.map(
    (path) => `./skills/installed/${basename(path)}`
  );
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
  known(input) && known(cache_read) && known(cache_write)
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

const metrics = {
  'Uncached input': (r: Result) => r.tokens.input,
  'Cache-read input': (r: Result) => r.tokens.cache_read,
  'Cache writes': (r: Result) => r.tokens.cache_write,
  'Total input': (r: Result) => totalInput(r.tokens),
  Output: (r: Result) => r.tokens.output,
  'Wall time': (r: Result) => r.duration_ms,
  'Discovery time': (r: Result) => r.distribution?.discovery_ms,
  Lookups: (r: Result) => r.distribution?.lookups,
  'Compatibility calls': (r: Result) => r.distribution?.dependencyChecks
};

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
  const schedule = distributionSchedule(comparison.trials);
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
    const pairs: [Result, Result][] = [];
    const findings: string[] = [];
    const correctness = { standalone: 0, shared: 0 };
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
        for (const row of rows)
          if (
            'result' in row &&
            measured(comparison, row.result).violations.length
          )
            note('forbidden history');
        const row = rows[0];
        if (rows.length !== 1 || !row) {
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
        const planned = comparison.variants.find(
          ({ name }) => name === variant
        );
        const at = schedule.findIndex(
          (entry) =>
            entry.trial === trial &&
            entry.temperature === temperature &&
            entry.arms[0] === variant
        );
        const errors = mismatch(comparison, row);
        if (
          !planned ||
          !row.execution ||
          row.execution.sequence !== at + 1 ||
          row.execution.position !== 1 ||
          row.execution.instructionDigest !== planned.instructionDigest ||
          row.execution.companionDigest !== planned.digest ||
          row.execution.permissionDigest !== comparison.permissionDigest
        )
          errors.push('installation, schedule or permissions mismatch');
        if ('error' in row) {
          note(errors.join(', '));
          return [];
        }
        const evidence = measured(comparison, row.result);
        if (
          row.result.tree !== 'clean' ||
          row.result.exit?.code !== 0 ||
          row.result.verdict === 'not evaluable' ||
          evidence.missing
        )
          errors.push('task not evaluable');
        if (row.result.skill_loaded !== true)
          errors.push('skill load unconfirmed');
        if (errors.length) {
          note(errors.join(', '));
          return [];
        }
        if (evidence.success && row.result.verdict === 'clean')
          correctness[variant]++;
        else note(`correctness ${evidence.verdict}`);
        return [row.result];
      });
      if (results.length === 2) pairs.push([results[0]!, results[1]!]);
    }
    lines.push(
      '',
      `## ${temperature === 'cold' ? 'Cold' : 'Warm'}`,
      '',
      `Matched pairs: ${pairs.length}/${comparison.trials}. Correctness: standalone ${correctness.standalone}/${comparison.trials}, shared ${correctness.shared}/${comparison.trials}.`,
      '',
      '| Measure | Standalone median | Shared median | Known matched pairs |',
      '| --- | ---: | ---: | ---: |'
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
            both.length !== comparison.trials || both.length < 5
              ? 'withheld'
              : right! * 100 <= left! * 105
                ? 'pass'
                : 'fail'
          }`
        );
    }
    lines.push('', verdicts.join('. ') + '.', '', ...findings);
  }
  return lines.join('\n') + '\n';
}
