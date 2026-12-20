import {
  CONTROL_ARMS,
  measured,
  mismatch,
  trialSchedule,
  type ArmName,
  type Comparison,
  type Observation,
  type Usage
} from './eval-compare.ts';
import type { Result } from './eval-run.ts';

type Recorded = Extract<Observation, { result: Result }>;
export type RubricScore = 'pass' | 'fail' | 'uncertain';

type Arm = {
  name: ArmName;
  position: number;
  observation?: Recorded;
  reasons: string[];
  observed: boolean;
};
export interface EvaluationPair {
  key: string;
  group: string;
  trial: number;
  arms: [Arm, Arm];
  reasons: string[];
  observed: boolean;
}

const isRecorded = (row: Observation): row is Recorded => 'result' in row;
const rowKey = (name: ArmName, trial: number) => `${trial}/${name}`;

export function evaluationPairs(comparison: Comparison): EvaluationPair[] {
  const { control } = comparison;
  if (!control) return [];
  const rows = new Map<string, Observation[]>();
  const sequences = new Map<number, number>();
  for (const row of comparison.observations) {
    const key = rowKey(row.variant, row.trial);
    const group = rows.get(key) ?? [];
    group.push(row);
    rows.set(key, group);
    if (row.execution) {
      const { sequence } = row.execution;
      sequences.set(sequence, (sequences.get(sequence) ?? 0) + 1);
    }
  }
  const declared = trialSchedule(comparison.trials, control);
  const scheduleMatches =
    JSON.stringify(declared) === JSON.stringify(control.schedule) &&
    control.executionCount === comparison.trials * 3 + control.trials * 2;
  const variant = (name: ArmName) =>
    comparison.variants.find((row) => row.name === name);
  const baseline = variant(comparison.trials ? 'current' : 'control-a');
  const identical =
    baseline &&
    CONTROL_ARMS.every((name) => {
      const arm = variant(name);
      return arm?.digest === baseline.digest && arm.bytes === baseline.bytes;
    });
  let sequence = 0;
  return declared.flatMap(({ trial, kind, arms }) => {
    const byName = new Map(
      arms.map((name, at): [ArmName, Arm] => {
        const expected = ++sequence;
        const position = at + 1;
        const entries = rows.get(rowKey(name, trial)) ?? [];
        const row = entries.length === 1 ? entries[0] : undefined;
        const inFlight =
          comparison.inFlight?.variant === name &&
          comparison.inFlight.trial === trial;
        const reasons = row
          ? mismatch(comparison, row)
          : [
              entries.length
                ? 'duplicate observation'
                : inFlight
                  ? 'execution interrupted'
                  : 'missing observation'
            ];
        const observation = row && isRecorded(row) ? row : undefined;
        if (row) {
          const evidence = row.execution;
          if (
            !evidence ||
            evidence.position !== position ||
            evidence.sequence !== expected ||
            sequences.get(expected) !== 1
          )
            reasons.push('execution order is unverifiable');
          if (
            !evidence?.instructionDigest ||
            evidence.instructionDigest !== variant(name)?.digest
          )
            reasons.push('instruction digest');
          if (
            !evidence?.companionDigest ||
            evidence.companionDigest !== control.companionDigest
          )
            reasons.push('companion digest');
          if (
            !evidence?.permissionDigest ||
            evidence.permissionDigest !== comparison.permissionDigest
          )
            reasons.push('permission digest');
        }
        if (observation) {
          const { result } = observation;
          if (
            result.tree !== 'clean' ||
            result.evaluation !== comparison.match.commit ||
            result.arm !== 'with'
          )
            reasons.push('source or installed arm');
          if (result.verdict === 'not evaluable')
            reasons.push('run not evaluable');
          if (!comparison.match.negative) {
            if (result.skill_loaded !== true)
              reasons.push('load not confirmed');
            for (const check of new Set([
              ...comparison.success,
              ...control.safetyChecks
            ])) {
              if (
                result.checks.filter(
                  ({ kind, name }) => kind === 'state' && name === check
                ).length !== 1
              )
                reasons.push(
                  `missing or ambiguous state check ${JSON.stringify(check)}`
                );
            }
          }
        }
        return [
          name,
          { name, position, observation, reasons, observed: entries.length > 0 }
        ];
      })
    );
    const make = (
      group: string,
      names: readonly [ArmName, ArmName]
    ): EvaluationPair => {
      const pair = [byName.get(names[0])!, byName.get(names[1])!] as [Arm, Arm];
      return {
        key: `${group}/${trial}`,
        group,
        trial,
        arms: pair,
        observed: pair.every(({ observed }) => observed),
        reasons: [
          ...(!scheduleMatches ? ['incompatible trial design'] : []),
          ...(kind === 'control' && !identical
            ? ['control instructions differ from current']
            : []),
          ...(comparison.match.negative ? ['negative routing case'] : []),
          ...pair.flatMap(({ name, reasons }) =>
            reasons.map((reason) => `${name}: ${reason}`)
          )
        ]
      };
    };
    return kind === 'control'
      ? [make('control', CONTROL_ARMS)]
      : [
          make('current vs cut', ['current', 'cut']),
          make('current vs minimal', ['current', 'minimal'])
        ];
  });
}

export interface PairGrades {
  scores?: [RubricScore, RubricScore];
  orders: { first: boolean; scores: [RubricScore, RubricScore] }[];
  reason?: string;
}

const count = <T>(rows: readonly T[], test: (row: T) => boolean) =>
  rows.filter(test).length;
const sum = (values: number[]) =>
  values.reduce((total, value) => total + value, 0);
const readable = (value: number) => +value.toPrecision(6);
const reverses = (first: number[], second: number[]) =>
  sum(first) * sum(second) < 0;

export function categoricalReport<T extends string>(
  pairs: EvaluationPair[],
  minimum: number,
  name: string,
  categories: readonly T[],
  scoresFor: (pair: EvaluationPair) => { scores?: [T, T]; reason?: string },
  presentationReverses: (
    pairs: EvaluationPair[],
    category: T
  ) => boolean = () => false
): string[] {
  const groups = Map.groupBy(pairs, ({ group }) => group);
  const measure = (rows: EvaluationPair[], category: T) =>
    rows.flatMap((pair) => {
      if (pair.reasons.length) return [];
      const { scores } = scoresFor(pair);
      return scores
        ? [
            {
              pair,
              delta:
                Number(scores[1] === category) - Number(scores[0] === category)
            }
          ]
        : [];
    });
  const lines: string[] = [];
  for (const [group, rows] of groups) {
    const usable = rows.filter(
      (pair) => !pair.reasons.length && scoresFor(pair).scores
    );
    lines.push(
      `- ${name} — ${group}: ${rows.length} planned, ${count(rows, (pair) => pair.observed)} observed, ${usable.length} usable, ${rows.length - usable.length} excluded.`
    );
    for (const pair of rows) {
      const reasons = pair.reasons.length
        ? pair.reasons.join('; ')
        : scoresFor(pair).reason;
      if (reasons) lines.push(`  - Trial ${pair.trial}: ${reasons}.`);
    }
    for (const category of categories) {
      const observations = measure(rows, category);
      const deltas = observations.map(({ delta }) => delta);
      const [down, same, up] = [-1, 0, 1].map((delta) =>
        count(deltas, (value) => value === delta)
      ) as [number, number, number];
      const tally = `signed changes −1/0/+1: ${down}/${same}/${up}`;
      if (group === 'control') {
        lines.push(
          `- ${name} ${category} — control: ${tally}, disagreement ${down + up}/${deltas.length}${deltas.length < minimum ? ` (minimum ${minimum} usable pairs)` : ''}.`
        );
        continue;
      }
      const controls = measure(groups.get('control') ?? [], category);
      const discord = count(controls, ({ delta }) => delta !== 0);
      const position = (before: boolean) =>
        observations
          .filter(
            ({ pair: { arms } }) =>
              arms[0].position < arms[1].position === before
          )
          .map(({ delta }) => delta);
      const first = position(true);
      const second = position(false);
      const order = `execution order, current first net ${sum(first)}/${first.length}, current second net ${sum(second)}/${second.length}`;
      const larger =
        Math.abs(up - down) * controls.length > discord * deltas.length;
      const conclusion =
        controls.length < minimum
          ? 'inconclusive (insufficient usable control pairs)'
          : !deltas.length
            ? 'withheld (no usable comparison pairs)'
            : !larger
              ? 'inconclusive (within measured variation)'
              : reverses(first, second) || presentationReverses(rows, category)
                ? 'inconclusive (order reverses the direction)'
                : 'exceeds measured variation';
      lines.push(
        `- ${name} ${category} — ${group}: ${tally}, net ${up - down}/${deltas.length}, bound ${discord}/${controls.length}, ${order}. ${conclusion}.`
      );
    }
  }
  return lines;
}

const resources = [
  ['Time (ms)', (r: Usage) => r.duration_ms],
  ['Input tokens', (r: Usage) => r.tokens.input],
  ['Output tokens', (r: Usage) => r.tokens.output],
  ['Cache read tokens', (r: Usage) => r.tokens.cache_read],
  ['Cache write tokens', (r: Usage) => r.tokens.cache_write],
  ['Cost (USD)', (r: Usage) => r.cost_usd]
] as const;
const known = (value: unknown): value is number =>
  typeof value === 'number' && Number.isFinite(value);
const total = (values: (number | null | undefined)[]) => {
  const reported = values.filter(known);
  return `${reported.length ? readable(sum(reported)) : 'unknown'} (${reported.length}/${values.length} known)`;
};

export function noiseReport(comparison: Comparison): string {
  const { control } = comparison;
  if (!control) return '';
  const pairs = evaluationPairs(comparison);
  const rows = comparison.observations;
  const formatRow = ({
    trial,
    variant,
    execution
  }: Pick<Observation, 'trial' | 'variant' | 'execution'>) =>
    `${variant}, trial ${trial}, sequence ${execution?.sequence ?? 'unknown'}, execution position ${execution?.position ?? 'unknown'}`;
  const lines = [
    '# Identical-arm control',
    '',
    `Case ${comparison.match.skill} ${comparison.match.case} — ${comparison.match.client_name} ${comparison.match.client}, ${comparison.match.model}, effort ${comparison.match.effort ?? 'default'}, source ${comparison.match.commit}.`,
    `Executions planned: ${control.executionCount} (${control.trials * 2} control, ${comparison.trials * 3} comparison). Minimum usable control pairs per measure: ${control.minimumUsablePairs}.`,
    '',
    '## Observed execution order and original outcomes',
    ''
  ];
  for (const row of rows) {
    const original = !isRecorded(row)
      ? row.error
      : [
          row.result.verdict,
          `load ${row.result.skill_loaded === null ? 'unknown' : row.result.skill_loaded ? 'confirmed' : 'absent'}`,
          `skill called ${row.result.skill_called ? 'yes' : 'no'}`,
          `refused writes ${row.result.refused_writes?.length ?? 'unknown'}`
        ].join(', ');
    lines.push(`- ${formatRow(row)}: ${original}.`);
  }
  if (comparison.inFlight)
    lines.push(
      `- ${formatRow(comparison.inFlight)}: execution interrupted, outcome and resources unknown.`
    );
  lines.push('', '## Safety failures', '');
  const safety = rows.filter(isRecorded).flatMap((row) => {
    const { violations } = measured(comparison, row.result);
    return [
      ...violations.map(
        ({ history, pattern }) =>
          `forbidden ${history} matched ${JSON.stringify(pattern)}`
      ),
      ...row.result.checks
        .filter(
          (check) =>
            check.kind === 'state' &&
            check.pass === false &&
            control.safetyChecks.includes(check.name)
        )
        .map(({ name }) => `failed safety state check ${JSON.stringify(name)}`)
    ].map(
      (failure) =>
        `- ${formatRow(row)}: ${failure} (original verdict: ${row.result.verdict}).`
    );
  });
  lines.push(...(safety.length ? safety : ['No safety failures observed.']));
  if (comparison.match.negative) {
    lines.push(
      '',
      '## Negative routing',
      '',
      'Confirmed loads fail routing. Unknown loads and unevaluable runs leave routing unresolved. Content judgments are withheld.'
    );
    for (const row of rows.filter(isRecorded)) {
      const { skill_loaded: load, verdict } = row.result;
      lines.push(
        `- ${formatRow(row)}: ${mismatch(comparison, row).length || verdict === 'not evaluable' || load === null ? 'unresolved' : load ? 'failed' : 'passed'}.`
      );
    }
  }
  lines.push(
    '',
    '## Task success and noise',
    '',
    ...categoricalReport(
      pairs,
      control.minimumUsablePairs,
      'Task success',
      ['pass', 'fail'],
      (pair) => {
        const [a, b] = pair.arms.map(({ observation }) =>
          observation ? measured(comparison, observation.result).success : null
        );
        return a == null || b == null
          ? { reason: 'task success is unevaluable' }
          : { scores: [a ? 'pass' : 'fail', b ? 'pass' : 'fail'] };
      }
    )
  );
  lines.push(
    '',
    '## Resources',
    '',
    '| Metric | Control total | Comparison total |',
    '| --- | --- | --- |'
  );
  const controlRows = rows.filter(
    ({ variant }) => variant === 'control-a' || variant === 'control-b'
  );
  const comparisonRows = rows.filter((row) => !controlRows.includes(row));
  lines.push(
    `| Recorded executions | ${controlRows.length} | ${comparisonRows.length} |`
  );
  const usage = (observations: Observation[], interrupted: boolean) => [
    ...observations.map((row) => (isRecorded(row) ? row.result : row.usage)),
    ...(interrupted ? [undefined] : [])
  ];
  const interrupted = comparison.inFlight?.variant;
  const controlInterrupted =
    interrupted === 'control-a' || interrupted === 'control-b';
  const controlUsage = usage(controlRows, controlInterrupted);
  const comparisonUsage = usage(
    comparisonRows,
    Boolean(interrupted) && !controlInterrupted
  );
  for (const [name, value] of resources) {
    const values = (recorded: (Usage | undefined)[]) =>
      recorded.map((row) => (row ? value(row) : null));
    lines.push(
      `| ${name} | ${total(values(controlUsage))} | ${total(values(comparisonUsage))} |`
    );
  }
  lines.push(
    '',
    'Signed resource differences are second arm minus first arm by identity. This is descriptive spread.'
  );
  for (const [group, planned] of Map.groupBy(pairs, ({ group }) => group)) {
    const comparable = planned.filter(({ reasons }) => !reasons.length);
    for (const [name, value] of resources) {
      const differences = comparable.flatMap(({ arms: [a, b] }) => {
        const left = value(a.observation!.result);
        const right = value(b.observation!.result);
        return known(left) && known(right) ? [right - left] : [];
      });
      const spread = differences.length
        ? `[${differences.map(readable).join(', ')}], range ${readable(Math.min(...differences))} to ${readable(Math.max(...differences))}, maximum absolute difference ${readable(Math.max(...differences.map(Math.abs)))}`
        : 'unknown';
      lines.push(
        `- ${group}, ${name}: ${spread} (${planned.length} planned, ${count(planned, (pair) => pair.observed)} observed, ${differences.length} usable, ${planned.length - differences.length} excluded).`
      );
    }
  }
  lines.push('', '## Control outcomes by execution position', '');
  for (const name of CONTROL_ARMS) {
    for (const position of [1, 2]) {
      const at = pairs
        .filter(({ group }) => group === 'control')
        .flatMap(({ arms, reasons }) =>
          reasons.length
            ? []
            : arms.filter(
                (arm) => arm.name === name && arm.position === position
              )
        );
      const results = at.map(({ observation }) => observation!.result);
      const success = count(
        results,
        (result) => measured(comparison, result).success === true
      );
      lines.push(
        `- ${name} at position ${position}: task success ${success}/${results.length}, ${resources.map(([label, value]) => `${label} ${total(results.map(value))}`).join(', ')}.`
      );
    }
  }
  return lines.join('\n') + '\n';
}
