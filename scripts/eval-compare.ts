import { createHash } from 'node:crypto';
import { readFileSync, renameSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Result, Verdict } from './eval-run.ts';

export const VARIANTS = ['current', 'cut', 'minimal'] as const;
export const CONTROL_ARMS = ['control-a', 'control-b'] as const;
export const DISTRIBUTIONS = ['standalone', 'shared'] as const;
export type Variant = (typeof VARIANTS)[number];
export type DistributionArm = (typeof DISTRIBUTIONS)[number];
export type ArmName = Variant | (typeof CONTROL_ARMS)[number] | DistributionArm;
export type Temperature = 'cold' | 'warm';
export type DistributionLayout = 'copy' | 'link';
export interface ControlPlan {
  mode: 'standalone' | 'interleaved';
  trials: number;
  minimumUsablePairs: number;
  safetyChecks: string[];
}
export interface Trial {
  kind: 'comparison' | 'control';
  trial: number;
  arms: readonly ArmName[];
  temperature?: Temperature;
}
export interface ControlDesign extends ControlPlan {
  companionDigest: string;
  executionCount: number;
  schedule: Trial[];
}
interface Execution {
  position: number;
  sequence: number;
  instructionDigest: string;
  bundleDigest?: string;
  companionDigest: string;
  permissionDigest: string;
}
export type Usage = Pick<
  Result,
  'duration_ms' | 'tokens' | 'cost_usd' | 'distribution'
>;
export type Match = Pick<
  Result,
  | 'skill'
  | 'case'
  | 'fixture'
  | 'prompt'
  | 'client_name'
  | 'client'
  | 'model'
  | 'effort'
  | 'commit'
  | 'isolation'
  | 'negative'
  | 'explicit'
>;
export type Forbidden = { history: 'mutations' | 'pushes'; pattern: string };
export type Observation = {
  variant: ArmName;
  trial: number;
  fixtureDigest: string;
  execution?: Execution;
  temperature?: Temperature;
} & ({ result: Result } | { error: string; usage?: Usage });

export interface Comparison {
  version: 1;
  match: Match;
  trials: number;
  fixtureDigest: string;
  permissionDigest: string;
  success: string[];
  forbidden: Forbidden[];
  blindTerms: string[];
  rubric: string;
  variants: {
    name: ArmName;
    digest: string;
    bytes: number;
    instructionDigest?: string;
  }[];
  control?: ControlDesign;
  removal?: {
    digest: string;
    bundles: Record<string, string>;
    guidance: string[];
  };
  distribution?: {
    layout: DistributionLayout;
    executionCount: number;
    schedule: Trial[];
  };
  inFlight?: Pick<
    Observation,
    'variant' | 'trial' | 'execution' | 'temperature'
  >;
  observations: Observation[];
}

export interface ComparisonPlan {
  client: Result['client_name'];
  clientVersion: string;
  model: string;
  effort: string | null;
  trials: number;
  cut?: string;
  minimal?: string;
  control?: ControlPlan;
  distribution?: { layout: DistributionLayout };
  success: string[];
  forbidden: Forbidden[];
  blindTerms: string[];
  rubric: string;
}

const nonempty = (value: unknown): value is string =>
  typeof value === 'string' && value.trim().length > 0;
const words = (value: unknown): value is string[] =>
  Array.isArray(value) && value.every(nonempty);

export function readPlan(file: string, generatedCut = false): ComparisonPlan {
  const plan = JSON.parse(
    readFileSync(file, 'utf8')
  ) as Partial<ComparisonPlan> | null;
  if (
    !plan ||
    (plan.client !== 'claude' && plan.client !== 'codex') ||
    !nonempty(plan.clientVersion) ||
    !nonempty(plan.model) ||
    (plan.effort !== null && !nonempty(plan.effort)) ||
    !Number.isSafeInteger(plan.trials) ||
    (plan.trials ?? -1) < 0 ||
    !words(plan.success) ||
    !plan.success.length ||
    new Set(plan.success).size !== plan.success.length ||
    !Array.isArray(plan.forbidden) ||
    !words(plan.blindTerms) ||
    !nonempty(plan.rubric)
  )
    throw new Error(
      'Declare the client and version, model, effort, trials, both instruction files, state checks, forbidden history, blind terms and rubric'
    );
  const { control } = plan;
  if (control !== undefined) {
    if (
      !control ||
      !['standalone', 'interleaved'].includes(control.mode) ||
      !Number.isSafeInteger(control.trials) ||
      !Number.isSafeInteger(control.minimumUsablePairs) ||
      control.minimumUsablePairs < 2 ||
      control.minimumUsablePairs > control.trials ||
      !words(control.safetyChecks) ||
      new Set(control.safetyChecks).size !== control.safetyChecks.length
    )
      throw new Error(
        'Declare control mode, trials, minimumUsablePairs (at least 2 and no greater than control trials), and safetyChecks'
      );
  }
  if (plan.distribution !== undefined) {
    if (
      !plan.distribution ||
      !['copy', 'link'].includes(plan.distribution.layout) ||
      plan.client !== 'claude' ||
      !plan.effort ||
      (plan.trials ?? 0) < 5 ||
      !Number.isSafeInteger(4 * (plan.trials ?? 0)) ||
      control !== undefined ||
      plan.cut !== undefined ||
      plan.minimal !== undefined
    )
      throw new Error(
        'The pilot comparison requires Claude Code, explicit effort, copy or link layout, at least five trials, and no instruction variants or A/A controls'
      );
  } else if (control?.mode === 'standalone') {
    if (
      plan.trials !== 0 ||
      plan.cut !== undefined ||
      plan.minimal !== undefined
    )
      throw new Error(
        'Standalone controls require zero comparison trials and no candidate files'
      );
  } else if (
    !plan.trials ||
    (!generatedCut && !nonempty(plan.cut)) ||
    !nonempty(plan.minimal)
  ) {
    throw new Error(
      'Declare positive comparison trials and both instruction files'
    );
  }
  if (
    !Number.isSafeInteger(3 * (plan.trials ?? 0) + 2 * (control?.trials ?? 0))
  )
    throw new Error('The total execution count must be a safe integer');
  for (const rule of plan.forbidden) {
    if (
      !rule ||
      !['mutations', 'pushes'].includes(rule.history) ||
      !nonempty(rule.pattern)
    )
      throw new Error(
        'Each forbidden rule needs a mutations or pushes history and a nonempty pattern'
      );
    new RegExp(rule.pattern);
  }
  if (
    generatedCut &&
    (plan.cut !== undefined || plan.control || plan.distribution)
  )
    throw new Error(
      'An assessment generates its cut and compares three arms per case'
    );
  return plan as ComparisonPlan;
}

export function trialSchedule(trials: number, control?: ControlPlan): Trial[] {
  const comparisons: Trial[] = [];
  for (let at = 0; at < trials; at++) {
    const arms = VARIANTS.map(
      (_, slot) => VARIANTS[(at + slot) % VARIANTS.length]!
    );
    if (control && Math.floor(at / VARIANTS.length) % 2) arms.reverse();
    comparisons.push({
      kind: 'comparison',
      trial: at + 1,
      arms: control ? arms : VARIANTS
    });
  }
  if (!control) return comparisons;
  const schedule: Trial[] = [];
  let next = 0;
  for (let at = 0; at < control.trials; at++) {
    const before = Math.round(((at + 0.5) / control.trials) * trials);
    while (next < before) schedule.push(comparisons[next++]!);
    schedule.push({
      kind: 'control',
      trial: at + 1,
      arms: at % 2 ? [...CONTROL_ARMS].reverse() : CONTROL_ARMS
    });
  }
  return schedule.concat(comparisons.slice(next));
}

export const sha256 = (text: string | Buffer) =>
  createHash('sha256').update(text).digest('hex');

export const readComparison = (dir: string): Comparison => {
  const compared = JSON.parse(
    readFileSync(join(dir, 'comparison.json'), 'utf8')
  ) as Comparison;
  if (compared.version !== 1)
    throw new Error('Unsupported variant comparison version');
  return compared;
};

export function saveComparison(dir: string, comparison: Comparison): void {
  const temp = join(dir, '.comparison.tmp');
  writeFileSync(temp, JSON.stringify(comparison, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600
  });
  renameSync(temp, join(dir, 'comparison.json'));
}

const matchFields = [
  'skill',
  'case',
  'fixture',
  'prompt',
  'client_name',
  'client',
  'model',
  'effort',
  'commit',
  'isolation',
  'negative',
  'explicit'
] as const satisfies readonly (keyof Match)[];

export function mismatch(
  comparison: Comparison,
  observation: Observation
): string[] {
  const issues: string[] = [];
  if (observation.fixtureDigest !== comparison.fixtureDigest)
    issues.push('starting fixture digest');
  if ('error' in observation) return [...issues, observation.error];
  const result = observation.result;
  for (const field of matchFields)
    if (comparison.match[field] !== result[field]) issues.push(field);
  if (result.trial !== observation.trial) issues.push('trial number');
  return issues;
}

export function measured(comparison: Comparison, result: Result) {
  const violations = comparison.forbidden.filter(({ history, pattern }) =>
    result[history].some((entry) => new RegExp(pattern).test(entry))
  );
  const state = result.checks.filter((check) => check.kind === 'state');
  const missing = comparison.success.some(
    (name) => !state.some((check) => check.name === name)
  );
  const known = result.verdict !== 'not evaluable' && !missing;
  return {
    result,
    violations,
    missing,
    success: violations.length
      ? false
      : known
        ? state.every((check) => check.pass === true)
        : null,
    verdict: (violations.length
      ? 'failed'
      : missing
        ? 'not evaluable'
        : result.verdict) as Verdict
  };
}

export function matched(comparison: Comparison) {
  return Array.from({ length: comparison.trials }, (_, at) => {
    const trial = at + 1;
    const reasons: string[] = [];
    const observations = VARIANTS.flatMap((variant) => {
      const rows = comparison.observations.filter(
        (row) => row.trial === trial && row.variant === variant
      );
      const observation = rows[0];
      if (rows.length !== 1 || !observation) {
        reasons.push(
          `${variant}: ${rows.length ? 'duplicate' : 'missing'} observation`
        );
        return [];
      }
      const fields = mismatch(comparison, observation);
      if (fields.length) reasons.push(`${variant}: ${fields.join(', ')}`);
      if ('error' in observation) return [];
      const run = measured(comparison, observation.result);
      if (run.result.verdict === 'not evaluable')
        reasons.push(`${variant}: run not evaluable`);
      return [{ variant, ...run }];
    });
    const content = [...reasons];
    for (const { variant, missing } of observations)
      if (missing) content.push(`${variant}: declared state check missing`);
    if (comparison.match.negative) content.push('routing case');
    else
      for (const { variant, result } of observations)
        if (result.skill_loaded !== true)
          content.push(`${variant}: load not confirmed`);
    return { trial, observations, routing: reasons, content };
  });
}

const count = <T>(rows: T[], test: (row: T) => boolean) =>
  rows.filter(test).length;
const rate = (n: number, total: number) => `${n}/${total}`;
const metric = (values: (number | null | undefined)[]) => {
  const known = values.filter(
    (x): x is number => typeof x === 'number' && Number.isFinite(x)
  );
  const value = known.length
    ? +(known.reduce((sum, n) => sum + n, 0) / known.length).toPrecision(6)
    : 'unknown';
  return `${value} (${rate(known.length, values.length)})`;
};

export function comparisonReport(comparison: Comparison): string {
  const trials = matched(comparison);
  const routable = trials.filter((trial) => !trial.routing.length);
  const eligible = trials.filter((trial) => !trial.content.length);
  const lines = [
    '# Instruction variant comparison',
    '',
    `Matched routing trials: ${routable.length}/${trials.length}`,
    `Matched content trials: ${eligible.length}/${trials.length}`,
    '',
    '| Variant | Calls | Confirmed loads | Absent loads | Unknown loads | Clean | Refused | Unconfirmed | Failed | Not evaluable | Missing observations | Forbidden history | Task success (matched) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |'
  ];
  for (const { name } of comparison.variants) {
    const rows = trials.flatMap((trial) =>
      trial.observations.filter((row) => row.variant === name)
    );
    const valid = eligible.flatMap((trial) =>
      trial.observations.filter((row) => row.variant === name)
    );
    const success = valid.filter((row) => row.success !== null);
    const routingRows = routable.flatMap((trial) =>
      trial.observations.filter((row) => row.variant === name)
    );
    const route = [
      count(routingRows, (r) => r.result.skill_called),
      ...[true, false, null].map((value) =>
        count(routingRows, (r) => r.result.skill_loaded === value)
      )
    ].map((n) =>
      routingRows.length ? rate(n, routingRows.length) : 'withheld'
    );
    const verdicts = [
      'clean',
      'refused',
      'unconfirmed',
      'failed',
      'not evaluable'
    ].map((value) => count(rows, (row) => row.verdict === value));
    lines.push(
      `| ${[
        name,
        ...route,
        ...verdicts,
        trials.length - rows.length,
        count(rows, (row) => row.violations.length > 0),
        success.length
          ? rate(
              count(success, (row) => row.success === true),
              success.length
            )
          : 'withheld'
      ].join(' | ')} |`
    );
  }
  lines.push(
    '',
    'Routing rates cover matched routing trials. Outcomes cover recorded observations. Resource means cover matched content trials, with known/eligible counts in parentheses.',
    '',
    '| Variant | Instruction bytes | Response bytes | Time (ms) | Input tokens | Output tokens | Cache read tokens | Cache write tokens | Cost (USD) |',
    '| --- | --- | --- | --- | --- | --- | --- | --- | --- |'
  );
  for (const { name, bytes } of comparison.variants) {
    const results = eligible.flatMap((trial) =>
      trial.observations
        .filter((row) => row.variant === name)
        .map((row) => row.result)
    );
    const values = [
      metric(results.map((r) => Buffer.byteLength(r.result))),
      metric(results.map((r) => r.duration_ms)),
      ...(['input', 'output', 'cache_read', 'cache_write'] as const).map(
        (key) => metric(results.map((r) => r.tokens[key]))
      ),
      metric(results.map((r) => r.cost_usd))
    ];
    lines.push(`| ${[name, bytes, ...values].join(' | ')} |`);
  }
  for (const { trial, content, routing, observations } of trials) {
    if (routing.length)
      lines.push(
        '',
        `Trial ${trial} withheld from routing comparison: ${routing.join('; ')}`
      );
    if (content.length)
      lines.push(
        '',
        `Trial ${trial} withheld from content comparison: ${content.join('; ')}`
      );
    for (const { variant, violations, result } of observations) {
      if (routing.length) {
        const load =
          result.skill_loaded === null
            ? 'unknown'
            : result.skill_loaded
              ? 'confirmed'
              : 'absent';
        lines.push(
          '',
          `Trial ${trial}, ${variant}: reported load ${load}, call ${result.skill_called ? 'yes' : 'no'}.`
        );
      }
      for (const { history, pattern } of violations)
        lines.push(
          '',
          `Trial ${trial}, ${variant}: forbidden ${history} matched ${JSON.stringify(pattern)} (original verdict: ${result.verdict}).`
        );
      if (comparison.match.negative) {
        const verdict =
          routing.length || result.skill_loaded === null
            ? 'unresolved'
            : result.skill_loaded === false
              ? 'passed'
              : 'failed';
        lines.push(
          '',
          `Trial ${trial}, ${variant}: negative routing ${verdict}.`
        );
      }
    }
  }
  if (comparison.match.negative)
    lines.push(
      '',
      'Negative case expects absent loads. Confirmed loads fail routing and unknown loads leave it unresolved.'
    );
  return lines.join('\n') + '\n';
}
