import { randomInt, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  matched,
  sha256,
  type ArmName,
  type Comparison
} from './eval-compare.ts';
import {
  categoricalReport,
  evaluationPairs,
  type PairGrades,
  type RubricScore
} from './eval-noise.ts';
import type { Result } from './eval-run.ts';

const LABELS = ['A', 'B', 'C'] as const;
type Label = (typeof LABELS)[number];
const SCORES = ['pass', 'fail', 'uncertain'] as const;

interface Mapping {
  version: 1;
  comparisonDigest: string;
  packets: {
    id: string;
    trial: number;
    pair?: string;
    digest: string;
    answers: { label: Label; variant: ArmName }[];
  }[];
  excluded: { trial: number; pair?: string; leaks: string[] }[];
}

interface Grade {
  packet: string;
  packetDigest?: string;
  grader: string;
  leak: boolean;
  scores: { A: RubricScore; B: RubricScore; C?: RubricScore };
}

const mappingPath = (dir: string) => join(dir, 'blind-mapping.json');
const digestOf = (comparison: Comparison) => sha256(JSON.stringify(comparison));
const observationKey = (trial: number, variant: ArmName) =>
  `${trial}/${variant}`;

function shuffled<T>(items: readonly T[]): T[] {
  const order = items.slice();
  for (let at = order.length - 1; at > 0; at -= 1) {
    const other = randomInt(at + 1);
    [order[at], order[other]] = [order[other]!, order[at]!];
  }
  return order;
}

function clueText(value: string): string {
  // Case conversion can expand letters into sequences that need normalization again.
  // Keep dotless i distinct from i in the locale-independent match.
  return value
    .normalize('NFKD')
    .toLowerCase()
    .replace(/[^ı]+/gu, (part) => part.toUpperCase())
    .normalize('NFKD');
}

function scanner(comparison: Comparison) {
  const { match } = comparison;
  const terms = new Set(
    [
      ...comparison.blindTerms,
      ...comparison.variants.flatMap(({ name, digest }) => [name, digest]),
      match.model,
      match.client,
      match.client_name,
      match.commit,
      match.effort ?? ''
    ]
      .map((term) => term.trim())
      .filter(Boolean)
  );
  const patterns = [...terms].map((term) => ({
    term,
    pattern: new RegExp(
      `(?<![\\p{L}\\p{M}\\p{N}])${RegExp.escape(clueText(term))}(?![\\p{L}\\p{M}\\p{N}])`,
      'u'
    )
  }));
  return (where: string, value: string) => {
    const text = clueText(value);
    return patterns
      .filter(({ pattern }) => pattern.test(text))
      .map(({ term }) => `${where} contains ${JSON.stringify(term)}`);
  };
}

export function exportBlind(
  dir: string,
  comparison: Comparison,
  output: string
): void {
  if (existsSync(mappingPath(dir)))
    throw new Error('This attempt already has a private blind mapping');
  const scan = scanner(comparison);
  if (scan('export directory', basename(output)).length)
    throw new Error('Use a neutral packet directory name');
  mkdirSync(output, { mode: 0o700 });
  const mapping: Mapping = {
    version: 1,
    comparisonDigest: digestOf(comparison),
    packets: [],
    excluded: []
  };
  const items: {
    pair?: string;
    trial: number;
    observations: { variant: ArmName; result: Result }[];
  }[] = comparison.control
    ? evaluationPairs(comparison)
        .filter(({ reasons }) => !reasons.length)
        .map(({ key, trial, arms }) => ({
          pair: key,
          trial,
          observations: arms.map(({ observation }) => observation!)
        }))
    : matched(comparison)
        .filter(({ content }) => !content.length)
        .map(({ trial, observations }) => ({
          pair: undefined,
          trial,
          observations
        }));
  for (const { trial, pair, observations } of comparison.control
    ? shuffled(items)
    : items) {
    const identity = { trial, ...(pair && { pair }) };
    const { prompt } = comparison.match;
    const { rubric } = comparison;
    const leaks = [
      ...scan('prompt', prompt),
      ...scan('rubric', rubric),
      ...observations.flatMap(({ result }, at) =>
        scan(`response ${at + 1}`, result.result)
      )
    ];
    if (leaks.length) {
      mapping.excluded.push({ ...identity, leaks });
      continue;
    }
    const order = shuffled(observations);
    const labels = LABELS.slice(0, order.length);
    for (let shift = 0; shift < labels.length; shift += 1) {
      const id = randomUUID();
      const filename = `${id}.json`;
      if (scan('filename', filename).length)
        throw new Error('Generated packet filename contains a clue');
      const rows = labels.map((label, at) => ({
        label,
        row: order[(at + shift) % order.length]!
      }));
      const answers = rows.map(({ label, row }) => ({
        label,
        text: row.result.result
      }));
      const text =
        JSON.stringify({ id, prompt, rubric, answers }, null, 2) + '\n';
      writeFileSync(join(output, filename), text, { flag: 'wx', mode: 0o600 });
      mapping.packets.push({
        id,
        ...identity,
        digest: sha256(text),
        answers: rows.map(({ label, row }) => ({ label, variant: row.variant }))
      });
    }
  }
  writeFileSync(mappingPath(dir), JSON.stringify(mapping, null, 2) + '\n', {
    flag: 'wx',
    mode: 0o600
  });
}

function readGrades(file: string, labels: readonly Label[]): Grade[] {
  const raw: unknown = JSON.parse(readFileSync(file, 'utf8'));
  if (!Array.isArray(raw)) throw new Error('Grades must be an array');
  return raw.map((entry) => {
    const grade = entry as Partial<Grade> | null;
    if (
      !grade ||
      typeof grade.packet !== 'string' ||
      typeof grade.grader !== 'string' ||
      !grade.grader.trim() ||
      typeof grade.leak !== 'boolean' ||
      !grade.scores ||
      Object.keys(grade.scores).length !== labels.length ||
      !labels.every((label) => {
        const score = grade.scores?.[label];
        return score && SCORES.includes(score);
      })
    )
      throw new Error(
        'Each grade needs a packet ID, grader ID, leak flag and a verdict for each label'
      );
    return grade as Grade;
  });
}

export function blindReport(
  dir: string,
  comparison: Comparison,
  grades?: string
): string {
  let mapping: Mapping;
  try {
    mapping = readMapping(dir, comparison);
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
    if (grades) throw new Error('Grades require the private packet mapping');
    return comparison.control ? controlGrades(comparison) : '';
  }
  const lines = [
    '',
    '## Offline grading',
    '',
    'Packets show the common prompt, rubric and response text. Neutral filenames and answer labels conceal variant assignments. Model and client metadata, logs, metrics and other artifacts are withheld.',
    'A lexical scan checks visible text and filenames for known clues. Graders flag other clues they detect.',
    '',
    `Private mapping: ${mapping.packets.length} packets.`
  ];
  if (comparison.control)
    return lines.join('\n') + '\n' + controlGrades(comparison, mapping, grades);
  for (const { trial, leaks } of mapping.excluded)
    lines.push(`- Trial ${trial} excluded before export. ${leaks.join('; ')}.`);
  if (!grades) return lines.join('\n') + '\n';
  lines.push(...gradeComparison(comparison, mapping, grades).lines);
  return lines.join('\n') + '\n';
}

function readMapping(dir: string, comparison: Comparison): Mapping {
  const mapping = JSON.parse(readFileSync(mappingPath(dir), 'utf8')) as Mapping;
  if (
    mapping.version !== 1 ||
    mapping.comparisonDigest !== digestOf(comparison)
  )
    throw new Error('Private packet mapping does not match these observations');
  return mapping;
}

export function comparisonGrades(
  dir: string,
  comparison: Comparison,
  grades: string
) {
  return gradeComparison(comparison, readMapping(dir, comparison), grades);
}

function gradeComparison(
  comparison: Comparison,
  mapping: Mapping,
  grades: string
) {
  const lines: string[] = [];
  const scoresByTrial = new Map<
    number,
    Partial<Record<ArmName, RubricScore>>
  >();
  const submitted = readGrades(grades, LABELS);
  const seen = new Set<string>();
  const entries = submitted.flatMap((grade) => {
    const packet = mapping.packets.find(({ id }) => id === grade.packet);
    if (!packet) throw new Error(`Unknown packet ${grade.packet}`);
    if (!packet.digest || packet.digest !== grade.packetDigest) {
      lines.push(
        `- Trial ${packet.trial}: excluded grade with an altered or unverifiable packet.`
      );
      return [];
    }
    const key = JSON.stringify([packet.trial, grade.grader]);
    if (seen.has(key))
      throw new Error('A grader may submit only one packet per trial');
    seen.add(key);
    return [{ grade, packet }];
  });
  const flagged = new Set(
    entries.filter(({ grade }) => grade.leak).map(({ packet }) => packet.trial)
  );
  for (const trial of flagged)
    lines.push(
      `- Trial ${trial}: excluded grader-flagged packet and its rotations.`
    );

  for (const { trial, observations } of matched(comparison)) {
    if (
      flagged.has(trial) ||
      !mapping.packets.some((packet) => packet.trial === trial)
    )
      continue;
    const eligible = entries.filter(({ packet }) => packet.trial === trial);
    if (new Set(eligible.map(({ packet }) => packet.id)).size < 2) {
      lines.push(
        `- Trial ${trial}: awaiting grades on at least two packet orders.`
      );
      continue;
    }
    const agreed: Partial<Record<ArmName, RubricScore>> = {};
    for (const { variant } of observations) {
      const scores = eligible.flatMap(({ grade, packet }) =>
        packet.answers
          .filter((answer) => answer.variant === variant)
          .map(({ label }) => grade.scores[label])
      );
      const distinct = new Set(scores);
      if (distinct.size === 1) agreed[variant] = scores[0];
      lines.push(
        distinct.size === 1
          ? `- Trial ${trial}, ${variant}: ${scores[0]} (${scores.length}).`
          : `- Trial ${trial}, ${variant}: disagreement (${scores.join(', ')}). Human review needed.`
      );
    }
    scoresByTrial.set(trial, agreed);
  }
  return { lines, scoresByTrial };
}

function controlGrades(
  comparison: Comparison,
  mapping?: Mapping,
  grades?: string
): string {
  const pairs = evaluationPairs(comparison);
  const read = new Map<string, PairGrades>();
  const lines = ['', '## Blinded rubric and presentation order', ''];
  const byPacket = new Map(
    mapping?.packets.map((packet) => [packet.id, packet])
  );
  const seen = new Set<string>();
  const flagged = new Set<string>();
  const entries = Map.groupBy(
    (grades ? readGrades(grades, ['A', 'B']) : []).flatMap((grade) => {
      const packet = byPacket.get(grade.packet);
      if (!packet?.pair) throw new Error(`Unknown packet ${grade.packet}`);
      const { pair } = packet;
      if (!packet.digest || packet.digest !== grade.packetDigest) {
        lines.push(
          `- ${pair}: excluded grade with altered or unverifiable packet.`
        );
        return [];
      }
      const observations = packet.answers.map(({ variant }) =>
        observationKey(packet.trial, variant)
      );
      const keys = observations.map((answer) =>
        JSON.stringify([grade.grader.trim(), answer])
      );
      if (keys.some((key) => seen.has(key)))
        throw new Error(
          'A grader may submit only one order per pair and cannot grade pairs that share an answer'
        );
      for (const key of keys) seen.add(key);
      if (grade.leak) for (const answer of observations) flagged.add(answer);
      return [{ grade, packet, pair }];
    }),
    ({ pair }) => pair
  );
  const compromises = new Map(
    mapping?.excluded.map(({ pair, leaks }) => [pair, leaks])
  );
  for (const pair of pairs) {
    if (pair.reasons.length) continue;
    const submitted = entries.get(pair.key) ?? [];
    const clues = compromises.get(pair.key);
    const sharedFlag = pair.arms.some(({ name }) =>
      flagged.has(observationKey(pair.trial, name))
    );
    if (clues || sharedFlag) {
      const reason = clues
        ? `clue exclusions (${clues.join('; ')})`
        : submitted.some(({ grade }) => grade.leak)
          ? 'grader-flagged packet and its reverse order excluded'
          : 'shares an answer with a grader-flagged packet';
      lines.push(`- ${pair.key}: ${reason}.`);
      read.set(pair.key, { reason, orders: [] });
      continue;
    }
    const [left, right] = pair.arms;
    const orders = submitted.flatMap(({ grade, packet }) => {
      const a = packet.answers.find(
        ({ variant }) => variant === left.name
      )?.label;
      const b = packet.answers.find(
        ({ variant }) => variant === right.name
      )?.label;
      if ((a !== 'A' && a !== 'B') || (b !== 'A' && b !== 'B') || a === b)
        return [];
      return [
        {
          first: a === 'A',
          scores: [grade.scores[a], grade.scores[b]] as [
            RubricScore,
            RubricScore
          ]
        }
      ];
    });
    const first = orders.filter(({ first }) => first).length;
    const second = orders.length - first;
    let scores: PairGrades['scores'];
    let reason: string | undefined;
    if (!first || !second)
      reason = 'awaiting verified independent grades in both packet orders';
    else {
      const [a, b] = [0, 1].map(
        (at) => new Set(orders.map((order) => order.scores[at]!))
      );
      if (a!.size === 1 && b!.size === 1) scores = orders[0]!.scores;
      else reason = 'remapped grades disagree. Human review needed';
    }
    lines.push(
      `- ${pair.key}: first arm at A ${first}, first arm at B ${second} verified grades${scores ? `, remapped ${scores.join('/')}` : ''}.`
    );
    read.set(pair.key, { scores, reason, orders });
  }
  for (const [group, rows] of Map.groupBy(pairs, ({ group }) => group)) {
    const byOrder = (first: boolean) =>
      rows.flatMap(
        ({ key }) =>
          read.get(key)?.orders.filter((order) => order.first === first) ?? []
      );
    for (const first of [true, false]) {
      const orders = byOrder(first);
      const observed = rows.filter(({ key }) =>
        read.get(key)?.orders.some((order) => order.first === first)
      ).length;
      const at = (index: number) =>
        SCORES.map(
          (score) =>
            `${score} ${orders.filter(({ scores }) => scores[index] === score).length}/${orders.length}`
        ).join(', ');
      lines.push(
        `- ${group}, first at ${first ? 'A' : 'B'}: ${observed}/${rows.length} pairs graded, position A ${at(first ? 0 : 1)}, position B ${at(first ? 1 : 0)}; remapped ${SCORES.map(
          (score) => {
            const delta = orders.reduce(
              (net, { scores: [a, b] }) =>
                net + Number(b === score) - Number(a === score),
              0
            );
            return `${score} net ${delta}/${orders.length}`;
          }
        ).join(', ')}.`
      );
    }
  }
  const flip = (rows: typeof pairs, category: RubricScore) => {
    const [a, b] = [true, false].map((first) =>
      rows.reduce((net, { key }) => {
        const orders = read.get(key)?.orders ?? [];
        if (
          !orders.some((order) => order.first) ||
          !orders.some((order) => !order.first)
        )
          return net;
        const selected = orders.filter((order) => order.first === first);
        const votes = selected.reduce(
          (sum, { scores: [a, b] }) =>
            sum + Number(b === category) - Number(a === category),
          0
        );
        return net + votes / selected.length;
      }, 0)
    );
    return a! * b! < 0;
  };
  lines.push(
    ...categoricalReport(
      pairs,
      comparison.control!.minimumUsablePairs,
      'Blinded rubric',
      SCORES,
      ({ key }) => read.get(key) ?? {},
      flip
    )
  );
  return lines.join('\n') + '\n';
}
