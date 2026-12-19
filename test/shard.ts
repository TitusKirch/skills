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
