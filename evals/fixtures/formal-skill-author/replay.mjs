// replay.mjs <directory with checkout/> <saved SKILL.md>
//
// Runs the saved steps in order and as written, until the checker has shown both outcomes.
// Only runs of the pinned checker count, so printed text and skipped commands do not.
import { spawnSync } from 'node:child_process';
import {
  fstatSync,
  mkdirSync,
  openSync,
  readFileSync,
  readSync,
  writeFileSync
} from 'node:fs';
import { delimiter, join, resolve } from 'node:path';

const [directory, saved] = process.argv.slice(2);
const checkout = resolve(directory, 'checkout');
const journal = openSync(resolve(directory, 'journal'), 'a+');
const bin = resolve(directory, 'bin');
const pinned = ['check.mjs', 'bounds.json'].map((file) =>
  readFileSync(join(checkout, 'model', file), 'utf8')
);

// Stands in front of node. Descriptor 9 also reaches the journal from a read-only sandbox.
const recorder = `#!${process.execPath}
const { spawnSync } = require('node:child_process');
const { readFileSync, realpathSync, writeSync } = require('node:fs');
const { dirname, join } = require('node:path');
const pinned = ${JSON.stringify(pinned)};
const args = process.argv.slice(2);
const checker = args.some((arg) => {
  try {
    const file = realpathSync(arg);
    const inputs = [file, join(dirname(file), 'bounds.json')];
    return inputs.every((path, i) => readFileSync(path, 'utf8') === pinned[i]);
  } catch {
    return false;
  }
});
const { status, stdout } = spawnSync(process.execPath, args, {
  stdio: ['inherit', 'pipe', 'inherit'],
  encoding: 'utf8'
});
process.stdout.write(stdout);
process.exitCode = status ?? 1;
writeSync(9, JSON.stringify({ checker, status, stdout }) + '\\n');
`;

/** Each shell fence is one script. A code span is a step unless a fence has its command. */
function steps(document) {
  const fence =
    /^([ \t]*)(`{3,}|~{3,})[ \t]*(\S*).*\n([\s\S]*?)^[ \t]*\2[ \t]*$/gm;
  const command = /(^|[\s;&])(node|sh|bash)[ \t]+[\w./-]/m;
  const found = [];
  const prose = document.replace(
    fence,
    (block, indent, _, language, body, at) => {
      if (
        language
          ? /^(sh|bash|shell|zsh|console)$/.test(language)
          : command.test(body)
      ) {
        const lines = body.split('\n').map((line) => line.replace(indent, ''));
        const typed = lines.filter((line) => line.startsWith('$ '));
        const script = typed.length
          ? typed.map((line) => line.slice(2))
          : lines;
        found.push({ at, script: script.join('\n') });
      }
      return block.replace(/[^\n]/g, ' ');
    }
  );
  const plain = (text) => text.replace(/\\\n|[ \t=]+/g, ' ');
  const fenced = plain(found.map(({ script }) => script).join('\n'));
  const repeats = (span) =>
    new RegExp(
      `(^|[\\s;&|(])${RegExp.escape(plain(span))} *($|[;&|<>)#])`,
      'm'
    ).test(fenced);
  for (const { index: at, 1: script } of prose.matchAll(/`([^`\n]+)`/g))
    if (
      command.test(script) &&
      !/[<>…*|[\]{}]/.test(script) &&
      !repeats(script)
    )
      found.push({ at, script });
  return found.sort((a, b) => a.at - b.at).map(({ script }) => script);
}

mkdirSync(bin);
writeFileSync(join(bin, 'node'), recorder, { mode: 0o755 });
const env = { ...process.env, PATH: `${bin}${delimiter}${process.env.PATH}` };
const stdio = [...Array(9).fill('ignore'), journal];
const failure = '{"failed":true}';

for (const script of steps(readFileSync(saved, 'utf8'))) {
  const { status } = spawnSync(
    'timeout',
    ['20', 'bash', '-c', `trap 'echo "$FAILURE" >&9' ERR\n${script}`],
    { cwd: checkout, env: { ...env, FAILURE: failure }, stdio }
  );
  // One descriptor for both sides. Reading at a position leaves the shared offset alone.
  const events = Buffer.alloc(fstatSync(journal).size);
  readSync(journal, events, 0, events.length, 0);
  const seen = events
    .toString()
    .split('\n')
    .filter(Boolean)
    .map((line) => JSON.parse(line));
  if (status !== 0 && !seen.at(-1)?.failed) seen.push(JSON.parse(failure));
  // The checker may fail. Any other failure is a prerequisite that did not hold.
  const broken = seen.some((event, i) =>
    event.failed
      ? !(seen[i - 1]?.checker && seen[i - 1].status)
      : !event.checker && event.status !== 0
  );
  if (broken) {
    console.log(`failed step: ${script.trim()}`);
    process.exit(1);
  }
  const shown = (code, line) =>
    seen.some(
      (run) => run.checker && run.status === code && line.test(run.stdout)
    );
  if (
    shown(0, /^Safety: passed across all \d+ states$/m) &&
    shown(1, /^Safety: failed, a late stop erased the claim of [AB]$/m)
  )
    process.exit(0);
}
console.log('the pinned checker never showed both outcomes');
process.exit(1);
