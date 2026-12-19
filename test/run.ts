import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { readShard } from './shard.ts';

const pattern = 'test/*.test.ts';
const flags = process.argv.slice(2);
const shard = process.env.CI_TEST_SHARD;
const partitioned = new Set([
  'test/ci-evidence.test.ts',
  'test/eval-comparison.test.ts',
  'test/eval-fixtures.test.ts',
  'test/link-destinations.test.ts',
  'test/work-loop-recipes.test.ts'
]);

function run(files: string[], caseShard?: string): number {
  const result = spawnSync(process.execPath, ['--test', ...flags, ...files], {
    stdio: 'inherit',
    env: {
      ...process.env,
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
  process.exitCode = run(selected, shard);
}
