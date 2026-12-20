// CI no longer lists the gate's commands a second time. `.github/workflows/ci.yml`
// is a caller stub for `kirchDev/workflows/_ci-check.yml`, and that body DERIVES
// its steps from this package.json — it splits `verify` on `&&`, expands each
// `pnpm <script>` call recursively, and runs the leaves one per log group.
//
// So the drift this suite used to guard against is now structurally impossible:
// there is no second list to keep in step. What is left is the other half of the
// same contract — that the local gate and the one the skills run are the same
// script CI resolves.

import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from './helpers.ts';

const scripts = (
  JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  }
).scripts;

/** A bare `pnpm <script>` call — no flags, which is what the body's resolver matches. */
const CALL = /^pnpm ([\w:-]+)$/;

/**
 * `pnpm verify` flattened to the commands it actually runs, in order — the same
 * expansion `_ci-check.yml` performs. Asserting it here keeps the gate readable
 * from this repo without CI having to restate it.
 */
function gateCommands(name = 'verify', seen = new Set<string>()): string[] {
  const body = scripts[name];
  assert.ok(body, `package.json should define a "${name}" script`);
  assert.ok(!seen.has(name), `the "${name}" script calls itself`);

  const parts = body.split('&&').map((p) => p.trim());
  const calls = parts.map((p) => CALL.exec(p)?.[1]);
  if (!calls.every((c) => c !== undefined && c in scripts))
    return [`pnpm ${name}`];

  return calls.flatMap((c) =>
    gateCommands(c as string, new Set(seen).add(name))
  );
}

describe('the gate resolves to the checks CI runs', () => {
  test('verify expands to the five commands, in order', () => {
    assert.deepEqual(gateCommands(), [
      'pnpm lint',
      'pnpm format',
      'pnpm skills:check',
      'pnpm typecheck',
      'pnpm test'
    ]);
  });
});

describe('the local gate stays the same gate', () => {
  const config = JSON.parse(
    readFileSync(join(ROOT, '.tituskirch-skills.json'), 'utf8')
  ) as { verify?: string; mergeDeps?: { verify?: string } };

  test('the config points at the script CI mirrors', () => {
    assert.equal(config.verify, 'pnpm verify');
  });

  // merge-deps checks a Dependabot PR in a throwaway worktree, where nothing is
  // installed — and installs that head's own lockfile itself before running this
  // command. So the effective value is the gate and nothing else: prepending an
  // install here would install twice and re-teach the pattern the skill removed.
  test("merge-deps gets the gate alone, because the install is the skill's job", () => {
    assert.equal(config.mergeDeps?.verify ?? config.verify, 'pnpm verify');
  });
});

// The reusable workflow runs `check` unless its caller names another script. This repo's
// gate is `verify`; a caller that lost the line would still be green, on half the gate.
describe('CI runs the gate, not the default of the workflow it calls', () => {
  const workflow = readFileSync(
    join(ROOT, '.github', 'workflows', 'ci.yml'),
    'utf8'
  );
  /** The `with:` inputs of the job that calls the reusable check, as key → value. */
  const inputs = (text: string): Record<string, string> => {
    const block = /^ {4}with:\n((?: {6}.*\n|\s*\n)+)/m.exec(text)?.[1] ?? '';
    return Object.fromEntries(
      block
        .split('\n')
        .map((line) => /^ {6}([\w-]+):\s*(.+?)\s*$/.exec(line))
        .filter((match): match is RegExpExecArray => match !== null)
        .map((match) => [
          match[1] as string,
          (match[2] as string).replace(/^['"]|['"]$/g, '')
        ])
    );
  };

  test('the caller passes `verify` as the gate script', () => {
    assert.equal(inputs(workflow)['gate-script'], 'verify');
    assert.ok(
      'verify' in scripts,
      'package.json lost the script CI is told to run'
    );
  });

  test('a caller without the line would be caught', () => {
    const without = workflow.replace(/^ {6}gate-script:.*\n/m, '');
    assert.notEqual(without, workflow);
    assert.equal(inputs(without)['gate-script'], undefined);
  });
});

// A push to dev and a pull request from dev share a head commit, so two runs that
// report under one name are one check to the forge: the push run's result then stands
// in for the required check on a draft promotion PR whose own run never started.
describe('a push run does not answer for the required check', () => {
  const workflow = readFileSync(
    join(ROOT, '.github', 'workflows', 'ci.yml'),
    'utf8'
  );

  test('the caller job is `CI` for a pull request and something else for a push', () => {
    const name = /^ {4}name: (.+)$/m.exec(workflow)?.[1] ?? '';
    assert.match(
      name,
      /github\.event_name == 'push' && '(?!CI')[^']+' \|\| 'CI'/,
      `the job name is ${JSON.stringify(name)}`
    );
  });

  test('dev merge groups request the same required check and all its shards', () => {
    assert.match(
      workflow,
      /^ {2}merge_group:\n {4}types: \[checks_requested\]$/m
    );
    assert.match(
      workflow,
      /github\.event_name != 'merge_group' \|\| github\.event\.merge_group\.base_ref == 'refs\/heads\/dev'/
    );
    assert.match(
      workflow,
      /^ {6}test-shards: '\[1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19\]'$/m
    );
  });
});

// The look-ahead test in test/plugin-version.test.ts merges this tree with the release
// branch. The reusable workflow checks out one commit of one branch unless told otherwise,
// and then there is nothing to merge with: the test skipped in exactly the place it exists
// for.
describe('CI can see the release branch the promotion test merges with', () => {
  const workflow = readFileSync(
    join(ROOT, '.github', 'workflows', 'ci.yml'),
    'utf8'
  );

  test('the caller asks for the whole history', () => {
    assert.match(workflow, /^ {6}fetch-depth: 0$/m);
  });

  test('without the release branch the promotion test fails in CI and only skips outside it', () => {
    // A checkout as the reusable workflow's default leaves it: this tree's files, one
    // commit, no remote branch to merge with.
    const dir = mkdtempSync(join(tmpdir(), 'ci-shallow-'));
    try {
      for (const file of [
        'package.json',
        '.tituskirch-skills.json',
        '.claude-plugin/plugin.json',
        'test/plugin-version.test.ts',
        'test/helpers.ts'
      ])
        cpSync(join(ROOT, file), join(dir, file), { recursive: true });
      const git = (...args: string[]) =>
        spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
      git('init', '-q', '-b', 'dev');
      git('add', '-A');
      git(
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.invalid',
        'commit',
        '-qm',
        'tip'
      );
      const run = (env: Record<string, string | undefined>) =>
        spawnSync(
          process.execPath,
          [
            '--test',
            // Only the look-ahead test: its neighbours need the rest of the repo.
            '--test-name-pattern=the versions still match on the tree a promotion merges',
            'test/plugin-version.test.ts'
          ],
          {
            cwd: dir,
            encoding: 'utf8',
            // Without the parent's test context: a nested run that inherits it reports to
            // the parent and exits 0 whatever its own tests did.
            env: { ...process.env, NODE_TEST_CONTEXT: undefined, ...env }
          }
        );

      const ci = run({ CI: 'true' });
      assert.notEqual(ci.status, 0, ci.stdout);
      assert.match(ci.stdout, /is not in this checkout/);

      const local = run({ CI: undefined });
      assert.equal(local.status, 0, local.stdout + local.stderr);
      assert.match(local.stdout, /is not fetched here/);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
