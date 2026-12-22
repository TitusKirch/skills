import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  cpSync,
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
import { main as generateSkills } from '../scripts/gen-skills.ts';

const standaloneGate = 'pnpm check && node --test test/line-endings.test.ts';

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
  write('CODE_OF_CONDUCT.md', 'Prose');
  write('SECURITY.md', 'Prose');
  return { cwd, git, write, commit, select, base: commit() };
}

for (const path of ['CODE_OF_CONDUCT.md', 'SECURITY.md']) {
  test(`${path} selects the local prose and line-ending checks from the merge base`, (t) => {
    const { git, write, commit, select } = history(t);
    git('switch', '-qc', 'topic');
    write(path, 'Updated prose');
    const head = commit();
    git('switch', '-q', 'base');
    write('scripts/resolve-config.sh', 'Unrelated base change');
    assert.equal(select(commit(), head)?.verify, standaloneGate);
  });
}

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
  assert.equal(select(base, commit())?.verify, standaloneGate);
  git('switch', '--detach', base);
  git('mv', 'SECURITY.md', 'unclassified.md');
  assert.equal(select(base, commit()), null);
});

const scripts = (
  JSON.parse(readFileSync(join(ROOT, 'package.json'), 'utf8')) as {
    scripts: Record<string, string>;
  }
).scripts;

test('the selected skill prose checks reject an unsupported flag in a design example', (t) => {
  const { base, cwd, write, commit, select } = history(t);
  const design = 'skills/docs/write-contributing/DESIGN.md';
  write(design, '# Design\n\n`glab api projects --jq .`\n');
  const selected = select(base, commit())?.verify;
  assert.ok(selected);
  const task = /^pnpm (\S+)$/.exec(selected.split(' && ').at(-1) ?? '')?.[1];
  assert.ok(task);
  const recipe = 'test/work-loop-recipes.test.ts';
  const [runner, mode, ...files] = scripts[task]?.split(' ') ?? [];
  assert.equal(runner, 'node');
  assert.equal(mode, '--test');
  const focused = files.filter((file) => file === recipe);
  assert.deepEqual(focused, [recipe], `${task} omits ${recipe}`);

  for (const dir of ['skills', 'scripts', 'test'])
    cpSync(join(ROOT, dir), join(cwd, dir), { recursive: true });
  const {
    CI_TEST_CASE_SHARD: _shard,
    CI_TEST_CASE_FILES: _files,
    NODE_TEST_CONTEXT: _context,
    ...env
  } = process.env;
  const run = () =>
    spawnSync(
      process.execPath,
      [mode, '--test-name-pattern=no skill prints', ...focused],
      { cwd, encoding: 'utf8', env }
    );
  write(design, '# Design\n\n`glab api projects`\n');
  const valid = run();
  assert.equal(valid.status, 0, valid.stdout + valid.stderr);
  write(design, '# Design\n\n`glab api projects --jq .`\n');
  const invalid = run();
  assert.equal(invalid.status, 1, invalid.stdout + invalid.stderr);
  assert.ok(invalid.stdout.includes(`${design}:3`), invalid.stdout);
});

test('the skill prose command names every required cross-skill test', () => {
  const script = scripts['test:skill-prose'] ?? '';
  for (const file of [
    'allowed-tools',
    'anchors',
    'eval-removal',
    'gate-command-recipes',
    'gen-skills',
    'install',
    'isolation',
    'line-endings',
    'skill-dependencies',
    'skill-sizes',
    'skill-statements',
    'work-loop-recipes'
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

test('CI requires clean checks on the reviewed head and the integration candidate', (t) => {
  const { git, write, commit, cwd } = history(t);
  cpSync(join(ROOT, 'test/fixtures/registry'), cwd, { recursive: true });
  git('update-ref', 'refs/remotes/origin/dev', commit());
  const generated = generateSkills(['--write'], cwd);
  assert.equal(generated.code, 0, generated.stderr);
  for (const script of [
    'gen-skills.ts',
    'installed-skill-sizes.ts',
    'shared-config-pilot.ts',
    'shared-work-helpers.ts',
    'skill-dependencies.ts',
    'skill-size-baseline.ts'
  ])
    copyFileSync(join(ROOT, 'scripts', script), join(cwd, 'scripts', script));
  const base = commit();
  git('config', 'remote.origin.url', '.');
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
  git('switch', '-qc', 'target-tip', movedBase);
  write('main.txt', 'Target advanced again');
  const targetTip = commit();
  write(
    '.git/bin/pnpm',
    `#!/bin/sh
head=$(git rev-parse HEAD)
printf '%s %s\\n' "$head" "$*"
[ "$*" != "$FAIL_COMMAND" ] || [ "$head" != "$FAIL_HEAD" ] || exit 1
case "$1" in
  verify|skills:check) exec node scripts/gen-skills.ts --check ;;
esac
exit 0
`
  );
  chmodSync(join(cwd, '.git/bin/pnpm'), 0o755);

  const eventEnv = (integration: string, prBase: string, reviewed: string) => {
    const eventPath = '.git/event.json';
    write(
      eventPath,
      JSON.stringify({
        pull_request: {
          base: { ref: 'dev', sha: prBase },
          head: { sha: reviewed }
        }
      })
    );
    return {
      GITHUB_ACTIONS: 'true',
      GITHUB_EVENT_NAME: 'pull_request',
      GITHUB_EVENT_PATH: join(cwd, eventPath),
      GITHUB_SHA: integration
    };
  };
  const run = (
    integration: string,
    prBase: string,
    shard: string,
    {
      target = prBase,
      reviewed = head,
      expectedHead = reviewed,
      fail = '',
      failHead = reviewed
    }: {
      target?: string;
      reviewed?: string;
      expectedHead?: string;
      fail?: string;
      failHead?: string;
    } = {}
  ) => {
    git('update-ref', 'refs/heads/dev', target);
    git('update-ref', 'refs/remotes/origin/dev', target);
    git('switch', '-q', '--detach', reviewed);
    const step = steps[0];
    assert.ok(step);
    return spawnSync('bash', ['-c', step], {
      cwd,
      env: {
        ...process.env,
        PATH: `${join(cwd, '.git/bin')}:${process.env.PATH}`,
        PR_HEAD: expectedHead,
        PR_TARGET: 'dev',
        ...eventEnv(integration, prBase, reviewed),
        CI_TEST_SHARD: shard,
        FAIL_COMMAND: fail,
        FAIL_HEAD: failHead
      },
      encoding: 'utf8'
    });
  };
  const gate = (checks: ReturnType<typeof run>, reviewed = head) => {
    git('switch', '-q', '--detach', reviewed);
    const step = steps[1];
    assert.ok(step);
    return spawnSync('bash', ['-c', step], {
      cwd,
      env: {
        ...process.env,
        PR_HEAD: reviewed,
        SHARDS_RESULT: checks.status === 0 ? 'success' : 'failure'
      }
    }).status;
  };
  for (const [candidate, target] of [
    [equivalent, base],
    [different, movedBase]
  ] as const) {
    const clean = run(candidate, target, '1/19');
    assert.equal(clean.status, 0, clean.stderr);
    assert.equal(gate(clean), 0);
    assert.ok(clean.stdout.includes(`${head} check\n`));
    assert.ok(clean.stdout.includes(`${head} typecheck\n`));
    assert.ok(clean.stdout.includes(`${head} test\n`));
  }
  const changed = run(different, base, '2/19', { target: targetTip });
  assert.equal(changed.status, 0, changed.stderr);
  assert.equal(gate(changed), 0);
  assert.deepEqual(changed.stdout.trim().split('\n'), [
    `${head} install --frozen-lockfile`,
    `${head} test`,
    `${different} install --frozen-lockfile`,
    `${different} test`
  ]);
  assert.equal(run(different, movedBase, '1/19', { fail: 'check' }).status, 1);
  assert.equal(
    run(different, movedBase, '2/19', { fail: 'test', failHead: different })
      .status,
    1
  );
  for (const shard of ['1/19', '2/19']) {
    const foreign = run(different, movedBase, shard, { target: base });
    assert.equal(foreign.status, 1, foreign.stdout + foreign.stderr);
    assert.equal(foreign.stdout, '');
    assert.equal(gate(foreign), 1);
  }
  const missingParent = '1'.repeat(40);
  write(
    '.git/candidate',
    `tree ${git('rev-parse', `${different}^{tree}`)}
parent ${missingParent}
parent ${head}
author Verification Policy Test <test@example.invalid> 1 +0000
committer Verification Policy Test <test@example.invalid> 1 +0000

Integration with a missing parent
`
  );
  const unreadable = git('hash-object', '-t', 'commit', '-w', '.git/candidate');
  const missing = run(unreadable, missingParent, '2/19', { target: targetTip });
  assert.ok(
    missing.status !== null && missing.status > 0,
    missing.stdout + missing.stderr
  );
  assert.equal(missing.stdout, '');
  assert.equal(gate(missing), 1);
  assert.equal(
    run(equivalent, base, '1/19', { expectedHead: movedBase }).status,
    1
  );

  for (const [file, drift, diagnostic] of [
    [
      '.claude-plugin/plugin.json',
      '{"skills":[]}\n',
      /plugin\.json skills array/
    ],
    [
      'scripts/skill-sizes.json',
      '{"aboveLimit":{},"blocks":{"retired-block.md":100000},"skills":{}}\n',
      /scripts\/skill-sizes\.json/
    ]
  ] as const) {
    const correct = readFileSync(join(cwd, file), 'utf8');
    git('switch', '-q', '--detach', base);
    write(file, drift);
    const staleBase = commit();
    write('SECURITY.md', 'Updated prose');
    const staleHead = commit();
    git('switch', '-q', '--detach', staleBase);
    write(file, correct);
    write('main.txt', 'Changed base');
    const fixedBase = commit();
    git('merge', '--no-ff', '-qm', 'Integration', staleHead);
    const cleanCandidate = git('rev-parse', 'HEAD');
    git('update-ref', 'refs/remotes/origin/dev', fixedBase);
    const candidateCheck = generateSkills(
      ['--check'],
      cwd,
      eventEnv(cleanCandidate, fixedBase, staleHead)
    );
    assert.equal(candidateCheck.code, 0, candidateCheck.stderr);
    const redHead = run(cleanCandidate, fixedBase, '1/19', {
      reviewed: staleHead
    });
    assert.equal(redHead.status, 1, redHead.stdout + redHead.stderr);
    assert.match(redHead.stderr, diagnostic);
    assert.equal(gate(redHead, staleHead), 1);

    git('switch', '-q', '--detach', movedBase);
    write(file, drift);
    const badBase = commit();
    git('merge', '--no-ff', '-qm', 'Integration', head);
    const badCandidate = git('rev-parse', 'HEAD');
    const redCandidate = run(badCandidate, badBase, '1/19');
    assert.equal(
      redCandidate.status,
      1,
      redCandidate.stdout + redCandidate.stderr
    );
    assert.match(redCandidate.stderr, diagnostic);
    assert.ok(redCandidate.stdout.includes(`${badCandidate} verify\n`));
    assert.equal(gate(redCandidate), 1);
  }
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

test('work-loop pages include the landing suite when its tests change', (t) => {
  const { base, write, commit, select } = history(t);
  write('docs/2.ai-work-loop/1.run-the-ai-work-loop.md', '# Work loop');
  assert.equal(
    select(base, commit())?.verify ?? '',
    'pnpm check && node --test test/line-endings.test.ts test/skill-statements.test.ts'
  );

  write('test/work-loop-landing.test.ts', '// Landing example');
  const landing = select(base, commit());
  assert.match(landing?.verify ?? '', /test\/work-loop-landing\.test\.ts/);

  write('test/helpers.ts', 'Changed test infrastructure');
  assert.equal(select(base, commit()), null);
});

test('decision and supervision edits run both recipe suites until runtime changes', (t) => {
  const { base, write, commit, select } = history(t);
  for (const path of [
    'README.md',
    'skills/work/README.md',
    'skills/work/decide/SKILL.md',
    'skills/work/supervise-repo/REFERENCE.md',
    'skills/work/supervise-repo/evals/evals.json',
    'scripts/skill-sizes.json',
    'test/decide-recipes.test.ts',
    'test/supervise-repo-recipes.test.ts'
  ])
    write(path, 'Updated');
  const guidance = select(base, commit());
  assert.equal(
    guidance?.verify,
    'pnpm check && pnpm skills:check && pnpm typecheck && pnpm test:work-guidance'
  );
  const tests = scripts['test:work-guidance']?.split(' ') ?? [];
  for (const name of [
    'decide-recipes',
    'supervise-repo-recipes',
    'eval-inventory',
    'skill-sizes'
  ])
    assert.ok(tests.includes(`test/${name}.test.ts`), name);

  write('scripts/work-loop.sh', 'Changed runtime');
  assert.equal(select(base, commit()), null);
});
