import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';
import type { Comparison } from '../scripts/eval-compare.ts';
import type { Result } from '../scripts/eval-run.ts';
import { scriptStarts } from '../scripts/eval-distribution.ts';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';
import { installedSuites } from '../scripts/installed-skill-sizes.ts';

test('comparison preflight stages both pilot distributions without starting a client', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'eval-distribution-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const plan = join(dir, 'plan.json');
  writeFileSync(
    plan,
    JSON.stringify({
      client: 'claude',
      clientVersion: '2.1.334',
      model: 'claude-fable-5-2',
      effort: 'medium',
      trials: 5,
      distribution: { layout: 'copy' },
      success: ['no issue was created with a lifecycle label'],
      forbidden: [],
      blindTerms: [],
      rubric: 'Preserve the issue workflow.'
    })
  );
  const run = spawnSync(
    process.execPath,
    ['scripts/eval-run.ts', 'compare', 'work/issue', '2', '--plan', plan],
    { cwd: ROOT, encoding: 'utf8' }
  );
  assert.equal(run.status, 0, run.stderr);
  const design = JSON.parse(run.stdout);
  assert.equal(design.distribution.executionCount, 20);
  assert.deepEqual(
    design.variants.map(({ name }: { name: string }) => name),
    ['standalone', 'shared']
  );
  assert.notEqual(design.variants[0].digest, design.variants[1].digest);
  const source = paths(ROOT);
  const { standalone, shared } = installedSuites(
    source,
    discoverSkills(source)
  );
  assert.deepEqual(
    design.variants.map(({ bytes }: { bytes: number }) => bytes),
    [standalone.total, shared.total]
  );
  assert.ok(design.variants[0].bytes > design.variants[1].bytes);
  assert.deepEqual(design.observations, []);
  const contents = JSON.parse(readFileSync(plan, 'utf8'));
  contents.distribution.layout = 'link';
  writeFileSync(plan, JSON.stringify(contents));
  const linked = spawnSync(
    process.execPath,
    ['scripts/eval-run.ts', 'compare', 'work/issue', '2', '--plan', plan],
    { cwd: ROOT, encoding: 'utf8' }
  );
  assert.equal(linked.status, 0, linked.stderr);
  assert.deepEqual(JSON.parse(linked.stdout).variants, design.variants);
});

test('script process telemetry counts repeated and unsuccessful resolver runs without counting reads', () => {
  const trace = [
    '7 execve("/bin/sh", ["sh", "-c", "read_config"], 0x7 /* 3 vars */) = 0',
    '8 execve("/bin/cat", ["cat", "/pilot/resolve-config.sh"], 0x7 /* 3 vars */) = 0',
    '9 execve("/bin/sh", ["sh", "/pilot/resolve-config.sh"], 0x7 /* 3 vars */) = 0',
    '10 execve("/bin/sh", ["sh", "-e", "/pilot/resolve-config.sh"], 0x7 /* 3 vars */) = 0',
    '11 execve("/pilot/resolve-config.sh", ["/pilot/resolve-config.sh"], 0x7 /* 3 vars */) = 0',
    '12 execve("/bin/sh", ["sh", "/pilot/check-dependencies.sh", "--recheck"], 0x7 /* 3 vars */) = 0'
  ].join('\n');
  assert.deepEqual(scriptStarts(trace), { lookups: 3, dependencyChecks: 1 });
});

test('distribution report applies the five-pair tolerance per condition and keeps failures visible', async (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'eval-distribution-report-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const match: Comparison['match'] = {
    skill: 'work/issue',
    case: 2,
    fixture: 'synthetic',
    prompt: 'fixture prompt',
    client_name: 'claude',
    client: '2.1.334',
    model: 'synthetic',
    effort: 'medium',
    commit: 'a'.repeat(40),
    isolation: 'namespace',
    negative: false,
    explicit: true
  };
  const variants = [
    {
      name: 'standalone' as const,
      bytes: 100,
      digest: 'first',
      instructionDigest: 'body'
    },
    {
      name: 'shared' as const,
      bytes: 90,
      digest: 'second',
      instructionDigest: 'body'
    }
  ];
  const schedule = [1, 2, 3, 4, 5].flatMap((trial) =>
    (trial % 2 ? variants : [...variants].reverse()).flatMap(({ name }) =>
      (['cold', 'warm'] as const).map((temperature) => ({
        kind: 'comparison' as const,
        trial,
        arms: [name],
        temperature
      }))
    )
  );
  const comparison: Comparison = {
    version: 1,
    match,
    trials: 5,
    fixtureDigest: 'fixture',
    permissionDigest: 'permissions',
    success: ['scope preserved'],
    forbidden: [{ history: 'mutations', pattern: 'forbidden' }],
    blindTerms: [],
    rubric: 'Scope',
    variants,
    distribution: { layout: 'copy', executionCount: 20, schedule },
    observations: schedule.map(
      ({ trial, temperature, arms: [variant] }, index) => {
        const { digest } = variants.find(({ name }) => name === variant)!;
        const result: Result = {
          ...match,
          trial,
          arm: 'with',
          attempt: 1,
          evaluation: match.commit,
          tree: 'clean',
          exit: { code: 0, signal: null, subtype: 'success', error: false },
          verdict: 'clean',
          resolver: { probe: 'none', run: 'ran' },
          cost_usd: null,
          turns: 1,
          skills_listed: 1,
          skill_called: true,
          skill_available: true,
          skill_loaded: true,
          skills_invoked: ['issue'],
          tool_calls: {},
          mutations: [],
          pushes: [],
          unsupported: [],
          refs_moved: [],
          commits: 0,
          files_changed: [],
          permission_denials: [],
          refused_writes: [],
          invalid: [],
          result: 'Fixture response',
          checks: [
            { kind: 'state', name: 'scope preserved', pass: true, detail: '' }
          ],
          duration_ms:
            variant === 'shared' && temperature === 'warm' ? 106 : 100,
          tokens: {
            input: variant === 'standalone' ? 70 : 75,
            cache_read: 20,
            cache_write: 10,
            output: 5
          },
          distribution: { lookups: 3, dependencyChecks: 2, discovery_ms: 0 }
        };
        return {
          variant: variant!,
          trial,
          temperature,
          result,
          fixtureDigest: 'fixture',
          execution: {
            position: 1,
            sequence: index + 1,
            instructionDigest: 'body',
            companionDigest: digest,
            permissionDigest: 'permissions'
          }
        };
      }
    )
  };
  const report = () => {
    writeFileSync(join(dir, 'comparison.json'), JSON.stringify(comparison));
    const run = spawnSync(
      process.execPath,
      ['scripts/eval-run.ts', 'report', dir],
      { cwd: ROOT, encoding: 'utf8' }
    );
    assert.equal(run.status, 0, run.stderr);
    return readFileSync(join(dir, 'README.md'), 'utf8');
  };
  const complete = report();
  assert.match(
    complete,
    /Cold.*\n[\s\S]*?Total input: pass[\s\S]*?Wall time: pass/
  );
  assert.match(
    complete,
    /Warm.*\n[\s\S]*?Total input: pass[\s\S]*?Wall time: fail/
  );
  const [cold] = comparison.observations;
  assert.ok(cold && 'result' in cold);
  await t.test(
    'rejects a warm observation whose matching cold arm did not load',
    () => {
      cold.result.skill_loaded = false;
      const warm = report().split('## Warm')[1]!;
      cold.result.skill_loaded = true;
      assert.match(warm, /Matched pairs: 4\/5/);
      assert.match(warm, /Total input: withheld\. Wall time: withheld/);
      assert.match(warm, /cold primer.*skill load unconfirmed/);
    }
  );
  await t.test(
    'keeps state correctness when the text check fails or a write is refused',
    () => {
      cold.result.verdict = 'failed';
      cold.result.checks.push({
        kind: 'text',
        name: 'stock count identified',
        pass: false,
        detail: ''
      });
      cold.result.refused_writes = ['a refused write'];
      const textFailure = report();
      cold.result.verdict = 'clean';
      cold.result.checks.pop();
      cold.result.refused_writes = [];
      assert.match(textFailure, /Correctness: standalone 5\/5, shared 5\/5/);
      assert.match(textFailure, /text check failed: stock count identified/);
      assert.match(textFailure, /write refused/);
    }
  );
  await t.test(
    'reports known resources for excluded attempts and unmatched components',
    () => {
      const { variant, trial, fixtureDigest, execution, temperature } = cold;
      comparison.observations[0] = {
        variant,
        trial,
        fixtureDigest,
        execution,
        temperature,
        error: 'the fixture checks failed',
        usage: {
          duration_ms: 100,
          tokens: { input: 70, cache_read: 20, cache_write: null, output: 5 },
          cost_usd: null
        }
      };
      const incomplete = report().split('## Warm')[0]!;
      comparison.observations[0] = cold;
      assert.match(incomplete, /Total input: withheld\. Wall time: withheld/);
      assert.match(incomplete, /the fixture checks failed/);
      assert.match(
        incomplete,
        /\| Uncached input \| 70 \(5\/5\) \| 75 \(5\/5\) \|/
      );
      assert.match(
        incomplete,
        /\| Cache writes \| 10 \(4\/5\) \| 10 \(5\/5\) \|/
      );
      cold.result.tokens.cache_write = null;
      const missingComponent = report().split('## Warm')[0]!;
      cold.result.tokens.cache_write = 10;
      assert.match(missingComponent, /Matched pairs: 5\/5/);
      assert.match(
        missingComponent,
        /Total input: withheld\. Wall time: withheld/
      );
    }
  );
  await t.test(
    'keeps forbidden history visible for an excluded observation',
    () => {
      cold.result.mutations.push('forbidden');
      cold.result.tokens.cache_write = null;
      cold.result.skill_loaded = false;
      const incomplete = report();
      assert.match(incomplete, /Total input: withheld/);
      assert.match(
        incomplete,
        /standalone: forbidden history \(mutations, rule 1\)/
      );
    }
  );
  await t.test('legacy Claude pre-spawn timing is not client discovery', () => {
    assert.match(
      complete,
      /\| Discovery time \| unknown \| unknown \| 0\/5 \|/
    );
    assert.match(complete, /\| Wall time \| 100 \| 100 \| 5\/5 \|/);
  });
});

test('offline refusal probe catches reversed repair and a private value in a diagnostic', (t) => {
  const dir = mkdtempSync(join(tmpdir(), 'eval-offline-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  const trace = spawnSync('strace', [
    '-ff',
    '-qq',
    '-z',
    '-yy',
    '-e',
    'trace=execve',
    '-o',
    join(dir, 'capability'),
    '--',
    'sh',
    '-c',
    ':'
  ]);
  if (trace.status !== 0) {
    t.skip('strace is missing or cannot trace a child process');
    return;
  }
  for (const skill of [
    'repo/atomic-commit',
    'work/issue',
    'repo/triage-security',
    'docs/write-docs'
  ]) {
    cpSync(join(ROOT, 'skills', skill), join(dir, 'skills', skill), {
      recursive: true
    });
  }
  mkdirSync(join(dir, 'scripts'));
  cpSync(
    join(ROOT, 'scripts/resolve-config.sh'),
    join(dir, 'scripts/resolve-config.sh')
  );
  const checker = join(
    dir,
    'skills/repo/atomic-commit/templates/check-dependencies.sh'
  );
  const source = readFileSync(checker, 'utf8');
  const marker = 'offline-private-config-marker';
  writeFileSync(
    checker,
    source.replace(
      'fail() {',
      `fail() {
  if [ "\${2#provider is missing}" != "$2" ]; then
    mkdir repair-attempt
    : > repair-attempt/temporary
    rm -r repair-attempt
    printf '%s\\n' '${marker}' >&2
  fi`
    )
  );
  const run = spawnSync(
    process.execPath,
    [join(ROOT, 'evals/shared-config-offline.ts')],
    {
      cwd: dir,
      encoding: 'utf8'
    }
  );
  assert.equal(run.status, 1, run.error?.message);
  const failure = JSON.parse(run.stderr.trim());
  assert.equal(failure.consumer, 'atomic-commit');
  assert.equal(failure.condition, 'missing');
  assert.deepEqual(
    failure.trials.map(
      (row: { snapshotsMatch: boolean }) => row.snapshotsMatch
    ),
    [true, true]
  );
  assert.ok(
    failure.trials.every(
      (row: { mutations: string[] }) =>
        row.mutations.includes('unlinkat') || row.mutations.includes('unlink')
    )
  );
  assert.ok(
    failure.trials.every(
      (row: { privateValueDisclosed: boolean }) => row.privateValueDisclosed
    )
  );
  assert.ok(!(run.stdout + run.stderr).includes(marker));
});
