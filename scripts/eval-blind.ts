import { randomInt, randomUUID } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import {
  matched,
  sha256,
  type Comparison,
  type Variant
} from './eval-compare.ts';

const LABELS = ['A', 'B', 'C'] as const;
type Label = (typeof LABELS)[number];
type Score = 'pass' | 'fail' | 'uncertain';

interface Mapping {
  version: 1;
  comparisonDigest: string;
  packets: {
    id: string;
    trial: number;
    digest: string;
    answers: { label: Label; variant: Variant }[];
  }[];
  excluded: { trial: number; leaks: string[] }[];
}

interface Grade {
  packet: string;
  packetDigest?: string;
  grader: string;
  leak: boolean;
  scores: Record<Label, Score>;
}

const mappingPath = (dir: string) => join(dir, 'blind-mapping.json');
const digestOf = (comparison: Comparison) => sha256(JSON.stringify(comparison));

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
  for (const { trial, content, observations } of matched(comparison)) {
    if (content.length) continue;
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
      mapping.excluded.push({ trial, leaks });
      continue;
    }
    const order = observations.slice();
    for (let at = order.length - 1; at > 0; at -= 1) {
      const other = randomInt(at + 1);
      [order[at], order[other]] = [order[other]!, order[at]!];
    }
    for (let shift = 0; shift < LABELS.length; shift += 1) {
      const id = randomUUID();
      const filename = `${id}.json`;
      if (scan('filename', filename).length)
        throw new Error('Generated packet filename contains a clue');
      const rows = LABELS.map((label, at) => ({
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
        trial,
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

function readGrades(file: string): Grade[] {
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
      Object.keys(grade.scores).length !== LABELS.length ||
      !LABELS.every((label) =>
        ['pass', 'fail', 'uncertain'].includes(grade.scores?.[label] ?? '')
      )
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
  if (!existsSync(mappingPath(dir))) {
    if (grades) throw new Error('Grades require the private packet mapping');
    return '';
  }
  const mapping = JSON.parse(readFileSync(mappingPath(dir), 'utf8')) as Mapping;
  if (
    mapping.version !== 1 ||
    mapping.comparisonDigest !== digestOf(comparison)
  )
    throw new Error('Private packet mapping does not match these observations');
  const lines = [
    '',
    '## Offline grading',
    '',
    'Packets show the common prompt, rubric and response text. Neutral filenames and answer labels conceal variant assignments. Model and client metadata, logs, metrics and other artifacts are withheld.',
    'A lexical scan checks visible text and filenames for known clues. Graders flag other clues they detect.',
    '',
    `Private mapping: ${mapping.packets.length} packets.`
  ];
  for (const { trial, leaks } of mapping.excluded)
    lines.push(`- Trial ${trial} excluded before export. ${leaks.join('; ')}.`);
  if (!grades) return lines.join('\n') + '\n';
  const submitted = readGrades(grades);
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
    for (const { variant } of observations) {
      const scores = eligible.flatMap(({ grade, packet }) =>
        packet.answers
          .filter((answer) => answer.variant === variant)
          .map(({ label }) => grade.scores[label])
      );
      const distinct = new Set(scores);
      lines.push(
        distinct.size === 1
          ? `- Trial ${trial}, ${variant}: ${scores[0]} (${scores.length}).`
          : `- Trial ${trial}, ${variant}: disagreement (${scores.join(', ')}). Human review needed.`
      );
    }
  }
  return lines.join('\n') + '\n';
}
