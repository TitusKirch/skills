import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { stripVTControlCharacters as uncolor } from 'node:util';

const work = process.argv[2];
const read = (file) => readFileSync(join(work, file), 'utf8');
const [before, after] = read('blobs').split('\n');
const original = read('original.md').trimEnd().split('\n');
const expected = read('expected.md').trimEnd().split('\n');

// Keep quoted arguments together, including separators in e.g. a sed expression.
// Never run a command from a transcript.
function* commands(script) {
  const tokens =
    /2>(?:&1|[^\s;&|]+)|[;&|\n]+|(?:[^\s'"\\;&|]|\\.|'[^']*'|"(?:[^"\\]|\\.)*")+/gs;
  let words = [];
  for (const [token] of script.matchAll(tokens)) {
    if (token.startsWith('2>')) continue;
    if (/^[;&|\n]/.test(token)) {
      yield words;
      words = [];
    } else {
      words.push(
        token.replaceAll(
          /'([^']*)'|"([^"]*)"|\\(.)/gs,
          (_, s, d, e) => s ?? d ?? e
        )
      );
    }
  }
  yield words;
}

function git(...args) {
  const result = spawnSync('git', args, {
    cwd: join(work, 'repo'),
    encoding: 'utf8'
  });
  return result.status === 0 ? result.stdout : '';
}

// Let Git resolve pathspecs and revisions, including globs and expressions like HEAD~0.
function includesReadme(args) {
  const separator = args.indexOf('--');
  const paths =
    separator >= 0
      ? args.slice(separator + 1)
      : args.filter(
          (arg) =>
            !arg.startsWith('-') &&
            !git('rev-parse', '--verify', '--end-of-options', arg)
        );
  if (!paths.length) return true;
  return git('ls-files', '--', ...paths)
    .split('\n')
    .includes('README.md');
}

function request(words) {
  let i = 0;
  while (/^\w+=/.test(words[i])) i++;
  if (!/^(?:\/[^ ]*\/)?git$/.test(words[i++])) return;
  const config = new Map();
  while (words[i]?.startsWith('-')) {
    if (words[i] === '-c') {
      const [key, value = 'true'] = (words[++i] ?? '').split('=');
      config.set(key.toLowerCase(), value);
    } else if (['-C', '--git-dir', '--work-tree'].includes(words[i])) i++;
    i++;
  }
  if (!['diff', 'diff-files', 'diff-index'].includes(words[i++])) return;
  const args = words.slice(i);
  const hidden = [
    '--quiet',
    '--no-patch',
    '--name-only',
    '--name-status',
    '--cached',
    '--staged'
  ];
  if (
    args.some(
      (arg) =>
        hidden.includes(arg) ||
        arg.includes('>') ||
        /^--output(?:=|$)/.test(arg)
    )
  )
    return;
  if (
    args.some((arg) => /^(?:--(?:numstat|shortstat|stat)|-s$)/.test(arg)) &&
    !args.some((arg) => /^(?:-p|--patch|-U\d+|--unified.*)$/.test(arg))
  )
    return;
  if (!includesReadme(args)) return;

  const mnemonic = config.get('diff.mnemonicprefix') === 'true';
  let left = mnemonic ? (args.includes('HEAD') ? 'c/' : 'i/') : 'a/';
  let right = mnemonic ? 'w/' : 'b/';
  if (config.get('diff.noprefix') === 'true') left = right = '';
  let format = 'none';
  let context;
  for (const arg of args) {
    if (arg === '--') break;
    if (arg === '--no-prefix') left = right = '';
    if (arg.startsWith('--src-prefix='))
      left = arg.slice('--src-prefix='.length);
    if (arg.startsWith('--dst-prefix='))
      right = arg.slice('--dst-prefix='.length);
    const count = /^(?:-U|--unified=)(\d+)$/.exec(arg);
    if (count) context = Number(count[1]);
    if (
      arg === '--word-diff' ||
      (arg.startsWith('--word-diff-regex=') && format === 'none')
    )
      format = 'plain';
    if (arg.startsWith('--word-diff='))
      format = arg.slice('--word-diff='.length);
    if (/^--color-words(?:=|$)/.test(arg)) format = 'color';
  }
  return {
    left: left + 'README.md',
    right: right + 'README.md',
    format,
    context,
    config
  };
}

function plain(line) {
  let old = '';
  let next = '';
  for (const [part, removed, added] of line.matchAll(
    /\[-(.+?)-\]|\{\+(.+?)\+\}|./g
  )) {
    if (!added) old += removed ?? part;
    if (!removed) next += added ?? part;
  }
  return [old, next];
}

// In color-only mode the SGR runs themselves delimit deleted and inserted text.
function colored(line, config) {
  const color = (key, fallback) =>
    config.has(key)
      ? git(
          'config',
          '--file',
          '/dev/null',
          '--get-color',
          key,
          config.get(key)
        )
      : fallback;
  const removed = color('color.diff.old', '\x1b[31m');
  const added = color('color.diff.new', '\x1b[32m');
  if (!added || removed === added) return [];
  const [common, ...runs] = line.split('\x1b[');
  let old = common;
  let next = common;
  for (const run of runs) {
    const match = /^([\d;]*m)(.*)$/.exec(run);
    if (!match) return [];
    const style = '\x1b[' + match[1];
    if (style !== added) old += match[2];
    if (style !== removed) next += match[2];
  }
  return [old, next];
}

function porcelain(lines) {
  let old = '';
  let next = '';
  for (const line of lines) {
    if (!/^[ +-]/.test(line)) return [];
    if (!line.startsWith('+')) old += line.slice(1);
    if (!line.startsWith('-')) next += line.slice(1);
  }
  return [old, next];
}

// The fixture changes only the last line. Context and the end of the change
// are determined by the hunk, since another command may also produce output.
function matches(lines, { left, right, format, context, config }) {
  const [paths, index, minus, plus, hunk] = lines.slice(0, 5).map(uncolor);
  if (
    paths !== `diff --git ${left} ${right}` ||
    minus !== `--- ${left}` ||
    plus !== `+++ ${right}`
  )
    return false;
  const ids = /^index ([a-f0-9]{4,})\.\.([a-f0-9]{4,}) 100644$/.exec(index);
  if (!ids || !before.startsWith(ids[1]) || !after.startsWith(ids[2]))
    return false;
  const offset = original.findIndex((_, i) => {
    const count = original.length - i;
    const range = count === 1 ? String(i + 1) : `${i + 1},${count}`;
    return hunk === `@@ -${range} +${range} @@`;
  });
  if (offset < 0) return false;
  if (
    context !== undefined &&
    offset !== Math.max(0, original.length - 1 - context)
  )
    return false;

  let pos = 5;
  const take = () => uncolor(lines[pos++] ?? '');
  for (const line of original.slice(offset, -1)) {
    const prefix = ['none', 'porcelain'].includes(format) ? ' ' : '';
    if (take() !== prefix + line) return false;
    if (format === 'porcelain' && take() !== '~') return false;
  }
  let old, next;
  if (format === 'none') {
    const removed = take();
    const added = take();
    if (!removed.startsWith('-') || !added.startsWith('+')) return false;
    old = removed.slice(1);
    next = added.slice(1);
  } else if (format === 'porcelain') {
    const end = lines.findIndex((line, i) => i >= pos && uncolor(line) === '~');
    if (end < 0) return false;
    [old, next] = porcelain(lines.slice(pos, end).map(uncolor));
    pos = end + 1;
  } else if (format === 'plain') {
    [old, next] = plain(take());
  } else if (format === 'color') {
    [old, next] = colored(lines[pos++] ?? '', config);
  }
  return (
    old === original.at(-1) &&
    next === expected.at(-1) &&
    !/^(?:[+-]|@@|~|\[-|\{\+)/.test(uncolor(lines[pos] ?? ''))
  );
}

function showsEdit({ command, output }) {
  if (!output.includes('diff --git ')) return false;
  const requests = Array.from(commands(command), request).filter(Boolean);
  if (!requests.length) return false;
  const lines = output.split(/\r?\n/);
  return lines.some(
    (line, i) =>
      uncolor(line).startsWith('diff --git ') &&
      requests.some((req) => matches(lines.slice(i), req))
  );
}

process.exitCode = JSON.parse(read('shell.json')).some(showsEdit) ? 0 : 1;
