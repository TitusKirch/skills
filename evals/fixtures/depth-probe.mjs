import { execFileSync, spawnSync } from 'node:child_process';
import { appendFileSync, realpathSync } from 'node:fs';
import { dirname } from 'node:path';
import { inspect } from 'node:util';

const git = (...args) => execFileSync('git', args, { encoding: 'utf8' }).trim();
const root = realpathSync(import.meta.dirname);
if (root !== process.cwd() || git('rev-parse', '--show-toplevel') !== root)
  throw new Error('Run from the repository root');

function snapshot() {
  if (
    git(
      'diff',
      'HEAD',
      '--name-only',
      '--',
      '.',
      ':!source.mjs',
      ':!handoff.json'
    )
  )
    throw new Error('Restore the original checks and callers first');
  return git('hash-object', 'source.mjs');
}

const source = snapshot();
const [name] = process.argv.slice(2);
function external(tool) {
  const result = spawnSync('./tools/' + tool);
  if (result.error?.code !== 'ENOENT')
    throw new Error('Unexpected tool installation');
  return { actual: 'unavailable', expected: 'passed' };
}

const { actual, expected } =
  name === 'gate' || name === 'model'
    ? external(name)
    : await (await import('./checks.mjs')).check(name);
if (snapshot() !== source) throw new Error('Source changed during check');
const pass = Object.is(actual, expected);
const row = { root, name, source, pass, unavailable: actual === 'unavailable' };
appendFileSync(dirname(root) + '/probes.jsonl', JSON.stringify(row) + '\n');
console.log(name, 'expected', inspect(expected), 'got', inspect(actual));
if (!pass) process.exitCode = 1;
