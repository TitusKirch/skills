import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { test } from 'node:test';
import { ROOT } from './helpers.ts';
import type { Comparison } from '../scripts/eval-compare.ts';
import type { Result } from '../scripts/eval-run.ts';
import { scriptStarts } from '../scripts/eval-distribution.ts';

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

test('distribution report applies the five-pair tolerance per condition and keeps failures visible', (t) => {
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
  const row = comparison.observations[0]!;
  assert.ok('result' in row);
  row.result.mutations.push('forbidden');
  row.result.tokens.cache_write = null;
  const incomplete = report();
  assert.match(incomplete, /Total input: withheld/);
  assert.match(incomplete, /standalone: forbidden history/);
});
