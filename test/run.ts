import { spawnSync } from 'node:child_process';
import { globSync, mkdtempDisposableSync } from 'node:fs';
import { availableParallelism, tmpdir } from 'node:os';
import { join } from 'node:path';
import { pipeline } from 'node:stream/promises';
import { run } from 'node:test';
import { spec } from 'node:test/reporters';
import { readShard } from './shard.ts';

const pattern = 'test/*.test.ts';
const setupInventory = 'test/setup-inventory.test.ts';
const flags = process.argv.slice(2);
const shard = process.env.CI_TEST_SHARD;
// Start the suites with the longest cases before ordinary test files.
const partitioned = [
  'test/eval-comparison.test.ts',
  'test/eval-fixtures.test.ts',
  'test/link-destinations.test.ts',
  'test/prune-adrs.test.ts',
  'test/ci-evidence.test.ts',
  'test/maintain-schedule.test.ts',
  'test/refine-issue-recipes.test.ts',
  'test/work-loop-recipes.test.ts'
];

function runCli(files: string[], defaults: string[] = []): number {
  const result = spawnSync(
    process.execPath,
    ['--test', ...defaults, ...flags, ...files],
    { stdio: 'inherit' }
  );
  if (result.error) throw result.error;
  if (result.signal) console.error(`Test runner ended with ${result.signal}`);
  return result.status ?? 1;
}

if (shard === undefined) {
  delete process.env.CI_TEST_CASE_SHARD;
  delete process.env.CI_TEST_CASE_FILES;
  // Give local test descendants a cache owned by this invocation.
  delete process.env.NODE_COMPILE_CACHE;
  let cache: ReturnType<typeof mkdtempDisposableSync> | undefined;
  if (process.env.NODE_DISABLE_COMPILE_CACHE === undefined) {
    try {
      cache = mkdtempDisposableSync(join(tmpdir(), 'skills-test-cache-'));
      process.env.NODE_COMPILE_CACHE = cache.path;
    } catch {
      // If the cache cannot be created, the tests can still run uncached.
    }
  }
  try {
    if (flags.length) {
      process.exitCode = runCli([pattern]);
    } else {
      process.exitCode = runCli([setupInventory]);
      if (process.exitCode === 0) {
        const remaining = globSync(pattern).filter(
          (file) => file !== setupInventory
        );
        if (remaining.length) process.exitCode = runCli(remaining);
      }
    }
  } finally {
    try {
      cache?.remove();
    } catch {
      // Cache cleanup must not mask the test result.
    }
  }
} else {
  const { index, total } = readShard(shard);
  const files = globSync(pattern).sort();
  const ordinary = files.filter((file) => !partitioned.includes(file));
  const selected = [
    ...partitioned.filter((file) => files.includes(file)),
    ...ordinary.filter((_, position) => position % total === index)
  ];
  if (!selected.length)
    throw new Error(`No test files selected for shard ${shard}`);
  // Fixtures start many short-lived Node processes against the same source.
  using cache = mkdtempDisposableSync(join(tmpdir(), 'skills-test-cache-'));
  process.env.NODE_COMPILE_CACHE ??= cache.path;
  process.env.CI_TEST_CASE_SHARD = shard;
  process.env.CI_TEST_CASE_FILES = partitioned.join('\n');
  const concurrency = availableParallelism();
  if (flags.length) {
    process.exitCode = runCli(selected, [`--test-concurrency=${concurrency}`]);
  } else {
    // The CLI sorts paths. The API starts files in the order they are supplied.
    const tests = run({ files: selected, concurrency });
    tests.on('test:summary', ({ success }) => {
      if (!success) process.exitCode = 1;
    });
    await pipeline(tests, spec(), process.stdout, { end: false });
  }
}
