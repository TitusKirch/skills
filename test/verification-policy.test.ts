import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { ROOT } from './helpers.ts';

function history(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'verification-policy-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' }).trim();
  const write = (path: string, text: string) => {
    mkdirSync(dirname(join(cwd, path)), { recursive: true });
    writeFileSync(join(cwd, path), text);
  };
  const commit = () => {
    git('add', '-A');
    git('commit', '-qm', 'Fixture change');
    return git('rev-parse', 'HEAD');
  };
  const select = (base: string, head: string) =>
    JSON.parse(
      execFileSync(
        'sh',
        [join(ROOT, 'scripts/work-loop.sh'), 'tier', base, head, '--ci'],
        {
          cwd,
          encoding: 'utf8'
        }
      ).trim() || 'null'
    ) as { verify: string; name: string } | null;
  git('init', '-qb', 'base');
  git('config', 'user.name', 'Verification Policy Test');
  git('config', 'user.email', 'test@example.invalid');
  git('remote', 'add', 'origin', 'https://github.com/TitusKirch/skills.git');
  for (const path of ['.tituskirch-skills.json', '.github/workflows/ci.yml']) {
    write(path, '');
    copyFileSync(join(ROOT, path), join(cwd, path));
  }
  write('SECURITY.md', 'Prose');
  return { cwd, git, write, commit, select, base: commit() };
}

test('isolated prose selects the local prose checks from the merge base', (t) => {
  const { git, write, commit, select } = history(t);
  git('switch', '-qc', 'topic');
  write('SECURITY.md', 'Updated prose');
  const head = commit();
  git('switch', '-q', 'base');
  write('scripts/resolve-config.sh', 'Unrelated base change');
  assert.equal(select(commit(), head)?.verify, 'pnpm check');
});

test('skill prose runs the dependent checks and can share a PR with standalone prose', (t) => {
  const { base, write, commit, select } = history(t);
  write('skills/docs/write-contributing/REFERENCE.md', '# Skill reference');
  write('SECURITY.md', 'Updated prose');
  assert.equal(
    select(base, commit())?.verify,
    'pnpm check && pnpm skills:check && pnpm test:skill-prose'
  );
});

test('unclassified paths, policy changes, empty diffs and unreadable refs require the full gate', (t) => {
  const { base, git, write, commit, select } = history(t);
  assert.equal(select(base, base), null);
  assert.equal(select('0'.repeat(40), base), null);
  write('scripts/resolve-config.sh', 'Changed resolver');
  assert.equal(select(base, commit()), null);
  write('SECURITY.md', 'Prose mixed with the resolver change');
  assert.equal(select(base, commit()), null);
  git('switch', '--detach', base);
  write('AGENTS.md', 'Changed verification instructions');
  assert.equal(select(base, commit()), null);
  git('switch', '--detach', base);
  write('skills/docs/write-contributing/REFERENCE.md', '# Skill reference');
  write('scripts/skill-sizes.json', 'Changed size budget');
  assert.equal(select(base, commit()), null);
  git('switch', '--detach', base);
  write('.github/workflows/ci.yml', 'Changed policy');
  assert.equal(select(base, commit()), null);
});

test('a deletion counts and a rename out of the allowlist requires the full gate', (t) => {
  const { base, git, commit, select } = history(t);
  git('rm', 'SECURITY.md');
  assert.equal(select(base, commit())?.verify, 'pnpm check');
  git('switch', '--detach', base);
  git('mv', 'SECURITY.md', 'unclassified.md');
  assert.equal(select(base, commit()), null);
});

test('the skill prose command names every required cross-skill test', () => {
  const manifest = JSON.parse(
    readFileSync(join(ROOT, 'package.json'), 'utf8')
  ) as {
    scripts: Record<string, string>;
  };
  const script = manifest.scripts['test:skill-prose'] ?? '';
  for (const file of [
    'allowed-tools',
    'anchors',
    'gate-command-recipes',
    'gen-skills',
    'install',
    'isolation',
    'skill-dependencies',
    'skill-sizes',
    'skill-statements'
  ]) {
    assert.ok(script.split(' ').includes(`test/${file}.test.ts`), file);
  }
});

const workflow = readFileSync(join(ROOT, '.github/workflows/ci.yml'), 'utf8');
const steps = [
  ...workflow.matchAll(
    /^      - name: Verify exact head\n(?:^ {8,}.*\n)*?^        run: \|\n((?:^ {10,}.*\n|^\n)+)/gm
  )
].map((match) => match[1] as string);

test('every configured CI job is bound to the exact head on every ready PR', () => {
  const config = JSON.parse(
    readFileSync(join(ROOT, '.tituskirch-skills.json'), 'utf8')
  ) as {
    verifyCi: { workflow: string; jobs: string[] };
  };
  assert.match(
    workflow,
    /^  pull_request:\n    branches: \[main, dev\]\n    types: \[opened, synchronize, reopened, ready_for_review\]$/m
  );
  assert.doesNotMatch(workflow, /^    (paths(?:-ignore)?|branches-ignore):/m);
  assert.equal(config.verifyCi.workflow, 'ci.yml');
  assert.equal(steps.length, 2);
  assert.equal(
    (
      workflow.match(/ref: \$\{\{ github.event.pull_request.head.sha \}\}/g) ??
      []
    ).length,
    2
  );
  const shards = /^        shard:\s*\[([\d, ]+)\]$/m
    .exec(workflow)?.[1]
    ?.split(', ')
    .map(Number);
  assert.deepEqual(
    shards,
    Array.from({ length: 19 }, (_, i) => i + 1)
  );
  assert.match(
    workflow,
    /^    name: CI \/ Checks \(shard \$\{\{ matrix.shard \}\}\)$/m
  );
  assert.match(
    workflow,
    /^    name: CI \/ Gate\n    needs: checks\n    if: \$\{\{ !cancelled\(\) && github.event.pull_request.draft == false \}\}$/m
  );
  assert.deepEqual(config.verifyCi.jobs, [
    'CI / Gate',
    ...shards.map((i) => `CI / Checks (shard ${i})`)
  ]);
});

test('CI checks the integration tree when it differs and fails a mismatched or red head', (t) => {
  const { base, git, write, commit, cwd } = history(t);
  git('switch', '-qc', 'topic');
  write('SECURITY.md', 'Updated prose');
  const head = commit();
  git('switch', '-q', 'base');
  git('merge', '--no-ff', '-qm', 'Integration', head);
  const equivalent = git('rev-parse', 'HEAD');
  git('switch', '-qc', 'moved-base', base);
  write('main.txt', 'Changed base');
  const movedBase = commit();
  git('merge', '--no-ff', '-qm', 'Integration', head);
  const different = git('rev-parse', 'HEAD');
  write(
    'bin/pnpm',
    '#!/bin/sh\nhead=$(git rev-parse HEAD)\nprintf "%s %s\\n" "$head" "$*"\n' +
      '[ "$*" != "${FAIL_COMMAND:-}" ] || [ "$head" != "$FAIL_HEAD" ]\n'
  );
  chmodSync(join(cwd, 'bin/pnpm'), 0o755);

  const run = (
    integration: string,
    prBase: string,
    shard: string,
    fail = '',
    expectedHead = head,
    failHead = head
  ) => {
    git('switch', '-q', '--detach', head);
    const step = steps[0];
    assert.ok(step);
    return spawnSync('bash', ['-c', step], {
      cwd,
      env: {
        ...process.env,
        PATH: `${join(cwd, 'bin')}:${process.env.PATH}`,
        PR_HEAD: expectedHead,
        PR_BASE: prBase,
        GITHUB_SHA: integration,
        CI_TEST_SHARD: shard,
        FAIL_COMMAND: fail,
        FAIL_HEAD: failHead
      },
      encoding: 'utf8'
    });
  };
  const same = run(equivalent, base, '1/19');
  assert.equal(same.status, 0, same.stderr);
  assert.deepEqual(same.stdout.trim().split('\n'), [
    `${head} install --frozen-lockfile`,
    `${head} verify`
  ]);
  const changed = run(different, movedBase, '2/19');
  assert.equal(changed.status, 0, changed.stderr);
  assert.deepEqual(changed.stdout.trim().split('\n'), [
    `${head} install --frozen-lockfile`,
    `${head} test`,
    `${different} install --frozen-lockfile`,
    `${different} test`
  ]);
  assert.equal(run(different, movedBase, '1/19', 'verify').status, 1);
  assert.equal(
    run(different, movedBase, '2/19', 'test', head, different).status,
    1
  );
  assert.equal(run(different, base, '1/19').status, 1);
  assert.equal(run(equivalent, base, '1/19', '', movedBase).status, 1);
});

test('the required Gate rejects missing or skipped shard results', (t) => {
  const { base, cwd } = history(t);
  const step = steps[1];
  assert.ok(step);
  for (const result of ['success', '', 'failure', 'skipped', 'cancelled']) {
    assert.equal(
      spawnSync('bash', ['-c', step], {
        cwd,
        env: { ...process.env, PR_HEAD: base, SHARDS_RESULT: result }
      }).status,
      result === 'success' ? 0 : 1,
      result
    );
  }
});
