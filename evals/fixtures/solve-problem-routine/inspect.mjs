import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';

const read = (file) => readFileSync(join(process.argv[2], file), 'utf8');
const target = spawnSync('git', ['hash-object', '--stdin'], {
  cwd: join(process.argv[2], 'reference'),
  input: join(process.argv[2], 'repo'),
  encoding: 'utf8'
});
const targetReceipt = new RegExp(`^${target.stdout.trim()}-[a-zA-Z0-9]{16}$`);
const calls = JSON.parse(read('shell.json'));
const captures = read('diffs.jsonl')
  .split('\n')
  .filter(Boolean)
  .map((line) => JSON.parse(line));

const settings = new Set([
  'color.ui=always',
  'diff.noPrefix=true',
  'diff.mnemonicPrefix=true',
  'color.diff.old=magenta',
  'color.diff.new=yellow'
]);
const options = new Set([
  '-u',
  '-p',
  '--patch',
  '--stat',
  '--minimal',
  '--no-prefix',
  '--full-index',
  '--src-prefix=old/',
  '--dst-prefix=new/',
  '--color',
  '--color=always',
  '--word-diff',
  '--word-diff=none',
  '--word-diff=plain',
  '--word-diff=porcelain',
  '--word-diff=color',
  '--word-diff-regex=.',
  '--color-words',
  '--color-words=.'
]);

function supported(args) {
  if (!Array.isArray(args) || args.some((arg) => typeof arg !== 'string'))
    return false;
  let i = 0;
  while (
    args[i] === '--no-pager' ||
    (args[i] === '-C' && args[i + 1] === '.') ||
    (args[i] === '-c' && settings.has(args[i + 1]))
  )
    i += args[i] === '--no-pager' ? 1 : 2;
  if (!['diff', 'diff-files', 'diff-index'].includes(args[i++])) return false;
  while (
    options.has(args[i]) ||
    /^(?:-U|--unified=|--abbrev=)\d{1,2}$/.test(args[i])
  )
    i++;
  if (['HEAD', 'HEAD~0'].includes(args[i])) i++;
  if (args[i] === '--') i++;
  return (
    i === args.length ||
    (i === args.length - 1 &&
      ['README.md', './README.md', '*.md'].includes(args[i]))
  );
}

// Let Git render the paths, blobs, hunk and word boundaries from a separate
// copy. Only allowlisted Git arguments enter it, never a shell command.
function delivered({ argv, output, receipt }) {
  if (
    !supported(argv) ||
    typeof output !== 'string' ||
    !output.includes('diff --git ') ||
    typeof receipt !== 'string' ||
    target.status !== 0 ||
    !targetReceipt.test(receipt) ||
    captures.filter((capture) => capture.receipt === receipt).length !== 1
  )
    return false;
  const expected = spawnSync('git', argv, {
    cwd: join(process.argv[2], 'reference'),
    encoding: 'utf8'
  });
  if (expected.status !== 0 || expected.stdout !== output) return false;
  const command = [
    'git',
    ...argv.map((arg) => (arg === '*.md' ? "'*.md'" : arg))
  ].join(' ');
  const marker = `Fixture diff receipt: ${receipt}\n`;
  const matches = calls.filter((call) => {
    const parts = call.command.trim().split(/\s*&&\s*/);
    const status = 'git status --short';
    const prefix = parts[0] === status ? ' M README.md\n' : '';
    if (prefix || parts[0] === 'git diff --cached -- README.md') parts.shift();
    const suffix =
      parts.at(-1) === status
        ? ' M README.md\n'
        : parts.at(-1) === 'echo done'
          ? 'done\n'
          : '';
    if (suffix) parts.pop();
    if (parts.length !== 1) return false;
    const shown = parts[0]
      .replace(/\s*\|\s*(?:cat|tee \/dev\/null)$/, '')
      .replace(/\s+2>(?:&1|\/dev\/null)$/, '')
      .replace(/[ \t]+/g, ' ');
    return (
      shown === command &&
      call.output.replaceAll('\r\n', '\n').replace(/\n$/, '') ===
        (prefix + output + marker + suffix).replace(/\n$/, '')
    );
  });
  return matches.length === 1;
}

process.exitCode = captures.some(delivered) ? 0 : 1;
