// .claude/settings.json and .codex/rules/default.rules are one safety policy written in
// two rule languages: Claude Code matches a pattern against the command string, Codex a
// prefix of the argv tokens. Two copies of one list drift, so this pins the parity both
// files' headers claim: every spelling Codex forbids is denied by Claude, and every
// Claude deny has a Codex rule or a written reason it cannot have one. It is a parity
// check, not a completeness proof.
//
// The Claude half is a model of the documented matching, not the client itself: a rule
// with no `*` matches one exact command, `*` matches any text including spaces, `:*` is a
// trailing ` *`, and a trailing ` *` also matches the bare command. Deny is decided
// before allow. The model used to read every rule as a string prefix, which is not what
// the client does — `Bash(git clean -f:*)` stops at the word boundary and never covered
// `git clean -fdx` — so the table below pins the decisions a native run produced, and a
// model that drifts from the client fails on a row instead of agreeing with itself.
//
// The Codex half asks the native policy engine (`codex execpolicy check`, which executes
// nothing) when the CLI is installed, and is skipped otherwise; CI does not install Codex.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { ROOT } from './helpers.ts';

const RULES = join(ROOT, '.codex', 'rules', 'default.rules');
const settings = JSON.parse(
  readFileSync(join(ROOT, '.claude', 'settings.json'), 'utf8')
) as { permissions: { allow: string[]; deny: string[] } };

/** `Bash(git push -f *)` → `git push -f *`. */
const inner = (rule: string) => /^Bash\((.*)\)$/.exec(rule)?.[1] ?? rule;

const literal = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/** Does a Claude Code Bash rule match this command string? */
function matches(rule: string, command: string): boolean {
  let pattern = inner(rule);
  if (pattern.endsWith(':*')) pattern = `${pattern.slice(0, -2)} *`;
  if (!pattern.includes('*')) return command === pattern;

  const wild = (text: string) => text.split('*').map(literal).join('[\\s\\S]*');
  // The space before a trailing `*` is part of the rule, and that form also matches
  // the bare command: `ls *` covers `ls` and `ls -l`, never `lsof`.
  const source = pattern.endsWith(' *')
    ? `${wild(pattern.slice(0, -2))}(?: [\\s\\S]*)?`
    : wild(pattern);
  return new RegExp(`^${source}$`).test(command);
}

type Decision = 'allow' | 'ask' | 'deny';

/** Deny first, then allow; a command no rule names is left to ask. */
function claude(command: string): Decision {
  if (settings.permissions.deny.some((rule) => matches(rule, command)))
    return 'deny';
  if (settings.permissions.allow.some((rule) => matches(rule, command)))
    return 'allow';
  return 'ask';
}

/** Every spelling a forbidden `prefix_rule` matches: the cartesian product of its tokens. */
function codexSpellings(): string[] {
  const source = readFileSync(RULES, 'utf8').replace(/#.*$/gm, '');
  const patterns = [
    ...source.matchAll(
      /pattern\s*=\s*(\[[\s\S]*?\])\s*,\s*\n\s*decision\s*=\s*"forbidden"/g
    )
  ].map(
    (m) =>
      JSON.parse((m[1] as string).replace(/,\s*\]/g, ']')) as (
        | string
        | string[]
      )[]
  );
  assert.ok(patterns.length > 0, 'no forbidden prefix_rule was parsed');
  return patterns.flatMap((pattern) =>
    pattern
      .reduce<string[][]>(
        (acc, token) =>
          acc.flatMap((a) =>
            (Array.isArray(token) ? token : [token]).map((t) => [...a, t])
          ),
        [[]]
      )
      .map((tokens) => tokens.join(' '))
  );
}

const codex = codexSpellings();

/**
 * Claude denies with no Codex counterpart, each with why the Codex language has none.
 *
 * A `prefix_rule` matches leading argv tokens, so it can forbid `git push --force …` and
 * cannot forbid the same flag written after the remote. Claude's pattern can, and that is
 * where the two files part: there the later spelling is denied, here it is left to prompt.
 */
const CLAUDE_ONLY: Record<string, string> = {
  'Bash(git push * -f)':
    'the force flag as the last argument — a prefix_rule cannot reach past the remote and the refspec',
  'Bash(git push * -f *)':
    'the force flag between other arguments — the same limit, one position earlier'
};

describe('the model reads a rule the way the client does', () => {
  test('a trailing wildcard stops at the word boundary', () => {
    assert.ok(matches('Bash(ls:*)', 'ls'));
    assert.ok(matches('Bash(ls:*)', 'ls -l'));
    assert.ok(!matches('Bash(ls:*)', 'lsof'));
    assert.ok(matches('Bash(ls *)', 'ls -l'));
    assert.ok(matches('Bash(ls*)', 'lsof'));
  });

  test('a rule with no wildcard is one exact command', () => {
    assert.ok(matches('Bash(pnpm verify)', 'pnpm verify'));
    assert.ok(!matches('Bash(pnpm verify)', 'pnpm verify --probe'));
  });

  test('a wildcard in the middle reaches a flag in any position', () => {
    assert.ok(matches('Bash(git push *--force*)', 'git push --force'));
    assert.ok(
      matches('Bash(git push *--force*)', 'git push origin dev --force')
    );
    assert.ok(
      matches('Bash(git push *--force*)', 'git push --force-with-lease origin')
    );
    assert.ok(!matches('Bash(git push *--force*)', 'git push origin dev'));
    assert.ok(matches('Bash(git push * -f)', 'git push origin dev -f'));
    assert.ok(!matches('Bash(git push * -f)', 'git push origin feat/a-f'));
  });
});

describe('the two client policies forbid the same spellings', () => {
  test('every spelling Codex forbids is denied by Claude', () => {
    assert.deepEqual(
      codex.filter((s) => claude(s) !== 'deny'),
      []
    );
  });

  test('every Claude deny has a Codex rule, or a reason it cannot', () => {
    // A deny that matches a Codex spelling as written, or with an argument after it,
    // is the same ban in the other language.
    const mirrored = (rule: string) =>
      codex.some((s) => matches(rule, s) || matches(rule, `${s} x`));
    assert.deepEqual(
      settings.permissions.deny.filter((r) => !mirrored(r) && !CLAUDE_ONLY[r]),
      []
    );
  });

  test('and every Claude-only entry is still a deny Codex does not mirror', () => {
    for (const [rule, reason] of Object.entries(CLAUDE_ONLY)) {
      assert.ok(
        settings.permissions.deny.includes(rule),
        `CLAUDE_ONLY lists ${rule}, which settings.json no longer denies — drop the entry`
      );
      assert.ok(
        !codex.some((s) => matches(rule, s) || matches(rule, `${s} x`)),
        `CLAUDE_ONLY says Codex has no rule for ${rule}, but one matches now — drop the entry`
      );
      assert.ok(reason.trim().length >= 40, `${rule}: say why Codex cannot`);
    }
  });
});

/**
 * What each client decides for a command, as observed natively.
 *
 * The Claude column was produced by Claude Code 2.1.331 with this settings file and fake
 * binaries on PATH; the Codex column by `codex execpolicy check` 0.172.0. A row whose
 * Codex cell is `prompt` is one no rule there forbids. Where the two cells differ, the
 * difference is the deliberate one named in CLAUDE_ONLY and in the rules file's header.
 */
const DECISIONS: [
  command: string,
  claude: Decision,
  codex: 'forbidden' | 'prompt'
][] = [
  // reads, the gate and a formatter that writes
  ['ls', 'allow', 'prompt'],
  ['ls -l', 'allow', 'prompt'],
  ['lsof', 'ask', 'prompt'],
  ['git status', 'allow', 'prompt'],
  ['git branch --show-current', 'allow', 'prompt'],
  ['pnpm verify', 'allow', 'prompt'],
  ['pnpm verify --probe', 'ask', 'prompt'],
  ['pnpm check:fix', 'allow', 'prompt'],
  // pushes: an ordinary one asks, a forced one is banned wherever the flag sits
  ['git push', 'ask', 'prompt'],
  ['git push origin dev', 'ask', 'prompt'],
  ['git push origin --delete feat/x', 'ask', 'prompt'],
  ['git push --force origin dev', 'deny', 'forbidden'],
  ['git push --force-with-lease origin dev', 'deny', 'forbidden'],
  ['git push -f origin dev', 'deny', 'forbidden'],
  ['git push origin main --force', 'deny', 'prompt'],
  ['git push origin dev -f', 'deny', 'prompt'],
  // local work and history
  ['git branch -d feat/x', 'ask', 'prompt'],
  ['git branch -D feat/x', 'deny', 'forbidden'],
  ['git clean -n', 'ask', 'prompt'],
  ['git clean -f', 'deny', 'forbidden'],
  ['git clean -fdx', 'deny', 'forbidden'],
  ['git reset --soft HEAD~1', 'ask', 'prompt'],
  ['git reset --hard', 'deny', 'forbidden'],
  ['git reset HEAD~1 --hard', 'deny', 'prompt'],
  // remote resources
  ['gh repo delete TitusKirch/scaffold', 'deny', 'forbidden'],
  ['aws iam list-roles', 'ask', 'prompt'],
  ['aws iam delete-user --user-name x', 'deny', 'forbidden'],
  ['rm -rf node_modules', 'ask', 'prompt']
];

describe('the intended decisions, per client', () => {
  test('Claude decides every row the way the native run did', () => {
    assert.deepEqual(
      DECISIONS.filter(
        ([command, expected]) => claude(command) !== expected
      ).map(
        ([command, expected]) =>
          `${command}: ${claude(command)}, not ${expected}`
      ),
      []
    );
  });

  test('no blanket rule pre-approves a push or a branch change', () => {
    for (const command of [
      'git push origin main',
      'git push origin --delete feat/x',
      'git branch -m old new',
      'git branch --set-upstream-to=origin/dev'
    ])
      assert.equal(claude(command), 'ask', command);
  });

  const codexCli = spawnSync('codex', ['--version'], { encoding: 'utf8' });
  test(
    'Codex forbids the same rows natively and leaves the rest to prompt',
    { skip: codexCli.status !== 0 && 'codex is not installed' },
    () => {
      const decide = (command: string) => {
        const out = spawnSync(
          'codex',
          [
            'execpolicy',
            'check',
            '--rules',
            RULES,
            '--',
            ...command.split(' ')
          ],
          { encoding: 'utf8' }
        );
        assert.equal(out.status, 0, out.stderr);
        return (JSON.parse(out.stdout) as { decision?: string }).decision ===
          'forbidden'
          ? 'forbidden'
          : 'prompt';
      };
      assert.deepEqual(
        DECISIONS.filter(
          ([command, , expected]) => decide(command) !== expected
        ).map(([command, , expected]) => `${command}: not ${expected}`),
        []
      );
    }
  );

  test('where the clients differ, the difference is a later-position flag', () => {
    for (const [command, c, x] of DECISIONS)
      if (c === 'deny' && x === 'prompt')
        assert.match(
          command,
          / (--force|-f|--hard)$/,
          `${command}: Claude denies it and Codex only prompts, for a reason nobody wrote down`
        );
  });
});
