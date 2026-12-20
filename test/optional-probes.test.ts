// Which probes need a program this repo does not install, and which of them ran here.
//
// Some tests run a real client — the plugin validator, the policy checker, the installer,
// a namespace — and skip where it is missing. A skip is easy to read as a pass: CI installs
// none of these clients, so there they are skipped on every run, and `AGENTS.md` used to
// name one of them as what keeps CI honest. So one test says, in the run's own output,
// which probes ran and which did not; and another holds this list to the tests: a new skip
// for a missing program has to be named here.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, test } from 'node:test';
import { ROOT } from './helpers.ts';

const runs = (command: string, ...args: string[]) =>
  spawnSync(command, args, { stdio: 'ignore' }).status === 0;

/** A program a probe needs, the word its skip reason uses, and whether it works here. */
const PROBES: {
  name: string;
  word: RegExp;
  here: () => boolean;
  covers: string;
}[] = [
  {
    name: 'claude',
    word: /claude/i,
    here: () => runs('claude', '--version'),
    covers: 'the plugin manifest against the real validator'
  },
  {
    name: 'codex',
    word: /codex/i,
    here: () => runs('codex', '--version'),
    covers:
      'the deny rules against the real policy checker, and the skills an eval run lists'
  },
  {
    name: 'skills',
    word: /skills CLI/i,
    here: () => runs('skills', '--version'),
    covers: 'what the README installer lands'
  },
  {
    name: 'opencode',
    word: /opencode/i,
    here: () => runs(process.env.OPENCODE_BIN ?? 'opencode', '--version'),
    covers: 'the pinned OpenCode against the skills'
  },
  {
    name: 'bubblewrap',
    word: /bubblewrap/i,
    here: () => runs('bwrap', '--unshare-all', '--ro-bind', '/', '/', 'true'),
    covers: 'the verification runner and the eval namespace'
  },
  {
    name: 'strace',
    word: /\bstrace is missing or cannot trace a child process$/,
    here: () => runs('strace', '-e', 'trace=execve', '--', 'sh', '-c', ':'),
    covers: 'the offline distribution refusal probe'
  },
  {
    name: 'glab',
    word: /glab/i,
    here: () => runs('glab', '--version'),
    covers: 'the GitLab recipes against the flags the CLI has'
  },
  {
    name: 'zsh',
    word: /zsh/i,
    here: () => runs('zsh', '-c', 'true'),
    covers: 'a recipe under the shell that refuses an unmatched glob'
  },
  {
    name: 'go',
    word: /\bgo\b/,
    here: () => runs('go', 'version'),
    covers: 'a Go update held below the next major'
  },
  {
    name: 'composer',
    word: /composer/i,
    here: () => runs('composer', '--version'),
    covers: 'a Composer update held to its range and its section'
  },
  {
    name: 'cargo',
    word: /cargo/i,
    here: () => runs('cargo', '--version'),
    covers: 'a Cargo patch of one of two locked versions'
  },
  {
    name: 'bun',
    word: /\bbun\b/,
    here: () => runs('bun', '--version'),
    covers: 'a bun update that keeps the declared constraint'
  }
];

describe('the probes that need a client', () => {
  test('say which of them ran in this run', (t) => {
    const ran = PROBES.filter((probe) => probe.here()).map(
      (probe) => probe.name
    );
    const skipped = PROBES.map((probe) => probe.name).filter(
      (name) => !ran.includes(name)
    );
    t.diagnostic(
      `optional probes — ran: ${ran.join(', ') || 'none'}; skipped: ${skipped.join(', ') || 'none'}`
    );
    assert.equal(ran.length + skipped.length, PROBES.length);
  });

  test('every skip for a missing program is one of them', () => {
    // A skip whose reason says a program is missing, in any test file.
    const reasons = readdirSync(join(ROOT, 'test'))
      .filter(
        (file) =>
          file.endsWith('.test.ts') && file !== 'optional-probes.test.ts'
      )
      .flatMap((file) =>
        [
          ...readFileSync(join(ROOT, 'test', file), 'utf8').matchAll(
            /\bskip\b[^;]{0,160}?[`'"]([^`'"\n]*(?:is not installed|is missing|not allowed to work)[^`'"\n]*)[`'"]/gs
          )
        ].map((match) => `${file}: ${match[1]}`)
      );
    assert.ok(
      reasons.length >= 4,
      `only ${reasons.length} skip reasons were found`
    );
    for (const reason of reasons)
      assert.ok(
        PROBES.some((probe) => probe.word.test(reason)),
        `a skip names a program this list does not know — add it: ${reason}`
      );
    // …and every probe listed is one some test really has.
    for (const probe of PROBES)
      assert.ok(
        reasons.some((reason) => probe.word.test(reason)),
        `no test skips on ${probe.name} any more — drop it from the list`
      );
  });
});
