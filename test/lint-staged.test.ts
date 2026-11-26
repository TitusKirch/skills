// The commit hook hands staged paths to oxfmt and oxlint. Two ways that goes wrong
// without anything failing: a task string built by joining paths splits a name with a
// space into two arguments, and an exclusion written as a substring test catches files
// it was never meant for. This runs the real lint-staged with the repo's own config in a
// throwaway repository and records the arguments each tool would have received.
//
// lint-staged runs its tasks side by side. The recorder used to append to one log, a field
// at a time, so two tools writing at once tore each other's lines apart and the suite went
// red now and then for no reason in the config. Each call now writes ONE file, whole, and
// the records are put together afterwards — and the suite shows both halves of that: a
// recorder that dawdles changes nothing, and a config that really splits a path is caught.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './helpers.ts';

const dirs: string[] = [];
after(() =>
  dirs.forEach((dir) => rmSync(dir, { recursive: true, force: true }))
);

const FILES = [
  'CLI notes.md',
  'CHANGELOG.md',
  'docs/CHANGELOG.md',
  'MYCHANGELOG.md',
  'pnpm-lock.yaml',
  'pnpm-lock.yaml.examples/preset.json',
  'a.ts'
];

/**
 * Stage the files in a throwaway repository and run lint-staged over them.
 *
 * `config` is the config file's text; `delay` makes every recorded call wait that long
 * between receiving its arguments and writing them down.
 */
function staged(config: string, delay = '0') {
  // A directory with spaces in its name, so the absolute paths carry them too.
  const dir = mkdtempSync(join(tmpdir(), 'skills lint staged '));
  dirs.push(dir);
  const bin = join(dir, 'bin');
  const records = join(dir, 'records');
  mkdirSync(bin);
  mkdirSync(records);
  // `pnpm exec <tool> <args…>` → one record per call: a file of its own, written in one go.
  // The fields are joined in memory first; nothing another call could interleave with.
  writeFileSync(
    join(bin, 'pnpm'),
    [
      '#!/bin/sh',
      'shift',
      'record=$1',
      'shift',
      'for a do record="$record\t$a"; done',
      `sleep ${delay}`,
      `out=$(mktemp "${records}/call.XXXXXX")`,
      'printf \'%s\\n\' "$record" > "$out.part" && mv "$out.part" "$out.done"',
      'rm -f "$out"',
      ''
    ].join('\n'),
    { mode: 0o755 }
  );

  const repo = join(dir, 'repo');
  mkdirSync(join(repo, 'docs'), { recursive: true });
  mkdirSync(join(repo, 'pnpm-lock.yaml.examples'), { recursive: true });
  writeFileSync(join(repo, 'lint-staged.config.js'), config);
  for (const f of FILES) writeFileSync(join(repo, f), 'x\n');
  const env = { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` };
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: repo, encoding: 'utf8', env });
  git('init', '-q');
  git('add', '-A');
  const run = spawnSync(
    process.execPath,
    [
      join(ROOT, 'node_modules', 'lint-staged', 'bin', 'lint-staged.js'),
      '--no-stash',
      '--config',
      join(repo, 'lint-staged.config.js')
    ],
    { cwd: repo, encoding: 'utf8', env }
  );
  const calls = readdirSync(records)
    .filter((name) => name.endsWith('.done'))
    .map((name) =>
      readFileSync(join(records, name), 'utf8').replace(/\n$/, '').split('\t')
    );
  /** The arguments a tool received, as paths relative to the repository, sorted. */
  const argsTo = (tool: string) =>
    calls
      .filter(([t]) => t === tool)
      .flatMap(([, ...args]) =>
        args.map((arg) =>
          arg.startsWith(repo) ? arg.slice(repo.length + 1) : arg
        )
      )
      .toSorted();
  return { run, calls, argsTo };
}

const CONFIG = readFileSync(join(ROOT, 'lint-staged.config.js'), 'utf8');

describe("the repo's own lint-staged config", () => {
  const { run, calls, argsTo } = staged(CONFIG);

  test('lint-staged runs the configured tools', () => {
    assert.equal(run.status, 0, run.stdout + run.stderr);
  });

  test('a path with a space reaches the formatter as one argument', () => {
    assert.ok(argsTo('oxfmt').includes('CLI notes.md'), JSON.stringify(calls));
  });

  test('only the exact CHANGELOG.md and pnpm-lock.yaml are left out', () => {
    const formatted = argsTo('oxfmt');
    assert.ok(!formatted.includes('CHANGELOG.md'));
    assert.ok(!formatted.includes('docs/CHANGELOG.md'));
    assert.ok(!formatted.includes('pnpm-lock.yaml'));
    assert.ok(formatted.includes('MYCHANGELOG.md'));
    assert.ok(formatted.includes('pnpm-lock.yaml.examples/preset.json'));
  });

  test('code goes through the linter and the formatter', () => {
    assert.ok(argsTo('oxlint').includes('a.ts'));
    assert.ok(argsTo('oxfmt').includes('a.ts'));
  });

  test('a recorder that takes its time records the same calls', () => {
    const slow = staged(CONFIG, '0.4');
    assert.equal(slow.run.status, 0, slow.run.stdout + slow.run.stderr);
    for (const tool of ['oxfmt', 'oxlint'])
      assert.deepEqual(slow.argsTo(tool), argsTo(tool), tool);
    // Every record is one whole call: a tool name first, never a torn line.
    for (const call of slow.calls)
      assert.match(call[0] as string, /^ox(fmt|lint)$/);
  });
});

describe('what the suite is there to catch', () => {
  test('a config that joins the paths into one string splits the name with a space', () => {
    const joining = staged(
      "export default { '*.md': (files) => `pnpm exec oxfmt ${files.join(' ')}` };\n"
    );
    const formatted = joining.argsTo('oxfmt');
    assert.ok(
      !formatted.includes('CLI notes.md'),
      JSON.stringify(joining.calls)
    );
    assert.ok(
      formatted.some(
        (arg) => arg.endsWith('notes.md') && arg !== 'CLI notes.md'
      )
    );
  });
});
