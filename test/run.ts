import { spawnSync } from 'node:child_process';
import { globSync } from 'node:fs';
import { readShard } from './shard.ts';

const pattern = 'test/*.test.ts';
const flags = process.argv.slice(2);
const shard = process.env.CI_TEST_SHARD;
const partitioned = new Set([
  'test/eval-comparison.test.ts',
  'test/eval-fixtures.test.ts',
  'test/link-destinations.test.ts',
  'test/work-loop-recipes.test.ts'
]);

function run(files: string[], caseShard?: string): number {
  const result = spawnSync(process.execPath, ['--test', ...flags, ...files], {
    stdio: 'inherit',
    env: { ...process.env, CI_TEST_CASE_SHARD: caseShard }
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
  const selected = ordinary.filter((_, position) => position % total === index);
  const withinFiles = files.filter((file) => partitioned.has(file));
  // Run the two groups under separate Node runners so only the opted-in files
  // inherit the case partition. An empty argv would rediscover the full suite.
  const ordinaryStatus = selected.length ? run(selected) : 0;
  const caseStatus = withinFiles.length ? run(withinFiles, shard) : 0;
  if (selected.length + withinFiles.length === 0)
    throw new Error(`No test files selected for shard ${shard}`);
  process.exitCode = ordinaryStatus || caseStatus;
}
