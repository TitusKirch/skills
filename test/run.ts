import { spawnSync } from 'node:child_process';
import { globSync, mkdtempDisposableSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { readShard } from './shard.ts';

const pattern = 'test/*.test.ts';
const flags = process.argv.slice(2);
const shard = process.env.CI_TEST_SHARD;
const partitioned = new Set([
  'test/ci-evidence.test.ts',
  'test/eval-comparison.test.ts',
  'test/eval-fixtures.test.ts',
  'test/link-destinations.test.ts',
  'test/refine-issue-recipes.test.ts',
  'test/work-loop-recipes.test.ts'
]);

function run(
  files: string[],
  caseShard?: string,
  compileCache?: string
): number {
  const result = spawnSync(process.execPath, ['--test', ...flags, ...files], {
    stdio: 'inherit',
    env: {
      ...process.env,
      NODE_COMPILE_CACHE: process.env.NODE_COMPILE_CACHE ?? compileCache,
      CI_TEST_CASE_SHARD: caseShard,
      CI_TEST_CASE_FILES:
        caseShard === undefined ? undefined : [...partitioned].join('\n')
    }
  });
  if (result.error) throw result.error;
  if (result.signal) console.error(`Test runner ended with ${result.signal}`);
  return result.status ?? 1;
}

if (shard === undefined) {
  process.exitCode = run([pattern]);
} else {
  const { index, total } = readShard(shard);
  const files = globSync(pattern).sort();
  const ordinary = files.filter((file) => !partitioned.has(file));
  const selected = [
    ...ordinary.filter((_, position) => position % total === index),
    ...files.filter((file) => partitioned.has(file))
  ];
  if (!selected.length)
    throw new Error(`No test files selected for shard ${shard}`);
  // Fixtures start many short-lived Node processes against the same source.
  using cache = mkdtempDisposableSync(join(tmpdir(), 'skills-test-cache-'));
  process.exitCode = run(selected, shard, cache.path);
}
