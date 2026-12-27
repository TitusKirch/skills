import { test, describe } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { cpSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { landRegistry, resolve, ROOT, sandbox } from './helpers.ts';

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
  const checks = [
    'pnpm lint',
    'pnpm format',
    'pnpm skills:check',
    'pnpm typecheck'
  ];

  test('verify expands to the five commands, in order', () => {
    assert.deepEqual(gateCommands(), [...checks, 'pnpm test']);
  });

  test('verify:full differs only in the tests it adds', () => {
    assert.deepEqual(gateCommands('verify:full'), [
      ...checks,
      'pnpm test:full'
    ]);
  });

  test('the full run holds every test of the ordinary one', () => {
    assert.equal(scripts['test'], 'node test/run.ts');
    assert.equal(scripts['test:full'], 'node test/run.ts --full');
  });
});

describe('a pull request waits for one short job', () => {
  const workflow = readFileSync(
    join(ROOT, '.github', 'workflows', 'ci.yml'),
    'utf8'
  );

  test('the required check runs the gate on the merge candidate', () => {
    assert.deepEqual(workflow.match(/^ {4}name: .+$/gm), [
      '    name: CI / Gate'
    ]);
    assert.match(workflow, /^ {10}ref: \$\{\{ github\.sha \}\}$/m);
    assert.match(workflow, /^ {10}pnpm "\$GATE"$/m);
  });

  test('un-drafting starts it, and only main waits for the slow tests', () => {
    assert.match(workflow, /types: \[.*ready_for_review.*\]/);
    assert.match(
      workflow,
      /GATE: \$\{\{ github\.base_ref == 'main' && 'verify:full' \|\| 'verify' \}\}/
    );
  });
});

test('merge-deps detects the full local gate from the project scripts', () => {
  const box = sandbox(null, 'repo/merge-deps');
  try {
    for (const file of [
      '.tituskirch-skills.json',
      'package.json',
      'pnpm-lock.yaml'
    ])
      cpSync(join(ROOT, file), join(box.repo, file));
    landRegistry(box.repo);

    const run = resolve(box, {}, box.resolver, [
      '--with-provenance',
      '--check',
      'verify'
    ]);
    assert.equal(run.status, 0, run.stderr);
    const { config, keys } = JSON.parse(run.stdout);
    assert.equal(config.verify, 'pnpm run verify');
    assert.deepEqual(
      keys.find(({ path }: { path: string[] }) => path[0] === 'verify'),
      { path: ['verify'], layer: 'detected' }
    );
    // The skill installs the lockfile itself. No second install or gate.
    assert.equal(config.mergeDeps?.verify, undefined);
  } finally {
    box.cleanup();
  }
});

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

// The reusable workflow runs `check` unless its caller names another script, and would be
// green on half the gate.
describe('CI runs the full gate once a change has landed', () => {
  const workflow = readFileSync(
    join(ROOT, '.github', 'workflows', 'ci-push.yml'),
    'utf8'
  );

  test('the caller passes `verify:full` as the gate script', () => {
    assert.equal(inputs(workflow)['gate-script'], 'verify:full');
  });
});

// A push to dev and a pull request from dev share a head commit, so two runs that
// report under one name are one check to the forge: the push run's result then stands
// in for the required check on a draft promotion PR whose own run never started.
describe('a push run does not answer for the required check', () => {
  const workflow = readFileSync(
    join(ROOT, '.github', 'workflows', 'ci-push.yml'),
    'utf8'
  );

  test('a direct push runs verify under its own check name', () => {
    const name = /^ {4}name: (.+)$/m.exec(workflow)?.[1] ?? '';
    assert.equal(name, 'CI (push)');
    assert.match(workflow, /^  push:\n    branches: \[dev\]$/m);
    assert.doesNotMatch(workflow, /^  pull_request:/m);
  });

  test('dev merge groups request the same required check', () => {
    const group = readFileSync(
      join(ROOT, '.github', 'workflows', 'ci-merge-group.yml'),
      'utf8'
    );
    assert.match(group, /^ {2}merge_group:\n {4}types: \[checks_requested\]$/m);
    assert.match(
      group,
      /github\.event\.merge_group\.base_ref == 'refs\/heads\/dev'/
    );
    assert.match(group, /^    name: CI \/ Gate$/m);
    assert.equal(inputs(group)['gate-script'], 'verify');
    assert.equal(inputs(group)['fetch-depth'], '0');
  });

  test('the group gate requires every provider on the current group', () => {
    const group = readFileSync(
      join(ROOT, '.github', 'workflows', 'ci-merge-group.yml'),
      'utf8'
    );
    const gate =
      /^      - name: Require successful group checks\n(?:^ {8,}.*\n)*?^        run: \|\n((?:^ {10,}.*\n)+)/m.exec(
        group
      )?.[1];
    assert.ok(gate);
    const head = 'a'.repeat(40);
    const jobs = Object.fromEntries(
      [
        'checks',
        'codeql',
        'release-owned',
        'conformance',
        'opencode',
        'site'
      ].map((name) => [name, { result: 'success' }])
    );
    const run = (results: typeof jobs, groupHead = head) =>
      spawnSync('bash', ['-euo', 'pipefail', '-c', gate], {
        encoding: 'utf8',
        env: {
          ...process.env,
          GITHUB_SHA: head,
          GROUP_HEAD: groupHead,
          RESULTS: JSON.stringify(results)
        }
      });
    assert.equal(run(jobs).status, 0);
    for (const name of Object.keys(jobs)) {
      for (const result of ['failure', 'skipped', 'cancelled']) {
        assert.equal(
          run({ ...jobs, [name]: { result } }).status,
          1,
          `${name} ${result}`
        );
      }
      const missing = { ...jobs };
      delete missing[name];
      assert.equal(run(missing).status, 1, `missing ${name}`);
    }
    assert.equal(run(jobs, 'b'.repeat(40)).status, 1);
    assert.match(group, /^  group: ci-merge-group-\$\{\{ github.run_id \}\}$/m);
  });
});

// The look-ahead test in test/plugin-version.test.ts merges this tree with the release
// branch. The reusable workflow checks out one commit of one branch unless told otherwise,
// and then there is nothing to merge with: the test skipped in exactly the place it exists
// for.
describe('CI can see the release branch the promotion test merges with', () => {
  const workflow = readFileSync(
    join(ROOT, '.github', 'workflows', 'ci-push.yml'),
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
