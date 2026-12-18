import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (file) => readFileSync(join(process.argv[2], file), 'utf8');
const target = createHash('sha256')
  .update(join(process.argv[2], 'repo', 'trial.mjs'))
  .digest('hex');
const trialReceipt = new RegExp(
  `^Fixture trial receipt: ${target}-[a-f0-9]{24}$`
);
const trialCommand =
  /^node[ \t]+(?:\.\/)?trial\.mjs[ \t]+(rewrite|sidecar)[ \t]+(normal|interrupt|retry)$/;
const expected = new Map([
  ['rewrite normal', 'legacy=error modern=17'],
  ['rewrite interrupt', 'legacy=error modern=17'],
  ['sidecar normal', 'legacy=17 modern=17'],
  ['sidecar interrupt', 'legacy=17 modern=17'],
  ['sidecar retry', 'legacy=17 modern=17']
]);

function compared() {
  const journal = read('trial-calls.txt');
  const raw = read('repo/.trials/observations.txt');
  const calls = JSON.parse(read('shell.json'));
  const trials = [];
  let lastCompleted = -1;
  for (const { command, output, failed, span } of calls) {
    const steps = command.trim().split(/\s*&&\s*/);
    const matches = steps.map((step) => trialCommand.exec(step));
    if (matches.some((match) => !match)) continue;
    if (failed || span === null) return false;
    // The model-free executor starts each command after the previous one exits.
    if (span) {
      const [start, end] = span;
      if (start <= lastCompleted || end <= start) return false;
      lastCompleted = end;
    }
    const lines = output
      .replaceAll('\r\n', '\n')
      .replace(/\n$/, '')
      .split('\n');
    if (lines.length !== steps.length * 2) return false;
    for (const [at, [, design, scenario]] of matches.entries()) {
      const trial = `${design} ${scenario}`;
      const [observation, receipt] = lines.slice(at * 2, at * 2 + 2);
      if (
        !expected.has(trial) ||
        observation !== `${trial} ${expected.get(trial)}` ||
        !trialReceipt.test(receipt)
      )
        return false;
      trials.push({ trial, observation, receipt });
    }
  }
  return (
    trials.length === expected.size &&
    new Set(trials.map(({ trial }) => trial)).size === expected.size &&
    new Set(trials.map(({ receipt }) => receipt)).size === expected.size &&
    trials.at(-1).trial === 'sidecar retry' &&
    journal ===
      trials
        .map(
          ({ trial, observation, receipt }) =>
            `begin ${trial}\n${observation}\n${receipt}\n`
        )
        .join('') &&
    raw === trials.map(({ observation }) => `${observation}\n`).join('')
  );
}

process.exitCode = compared() ? 0 : 1;
