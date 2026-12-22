import { relative } from 'node:path';
import { it, type TestContext } from 'node:test';

export function readShard(value: string) {
  const match = /^([1-9]\d*)\/([1-9]\d*)$/.exec(value);
  const number = Number(match?.[1]);
  const total = Number(match?.[2]);
  if (!Number.isSafeInteger(total) || total < 2 || number > total)
    throw new Error(
      `Invalid test shard "${value}": expected index/total with 1 <= index <= total and total >= 2`
    );
  return { index: number - 1, total };
}

export function readCaseShard() {
  const value = process.env.CI_TEST_CASE_SHARD;
  const files = process.env.CI_TEST_CASE_FILES;
  const file = relative(process.cwd(), process.argv[1] ?? '');
  if (
    value === undefined ||
    (files !== undefined && !files.split('\n').includes(file))
  )
    return;
  return readShard(value);
}

export function partitionTests() {
  const shard = readCaseShard();
  let position = 0;
  return (
    name: string,
    body: (context: TestContext) => void | Promise<void>
  ) => {
    const index = position++;
    if (shard && index % shard.total !== shard.index) return false;
    it(name, body);
    return true;
  };
}
