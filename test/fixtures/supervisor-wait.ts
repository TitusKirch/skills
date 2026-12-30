// The existing runner arms maintenance independently of admission. Rounds
// now spells out the same bound as a minimum, including a null wakeAt.
export type Wait = (
  event: number,
  wakeAt: number | null,
  ...peers: number[]
) => number;

export const before: Wait = (event, wakeAt, ...peers) => {
  const pending = [event, ...peers];
  if (wakeAt !== null) pending.push(wakeAt);
  return pending.sort((a, b) => a - b)[0]!;
};

export const after: Wait = (event, wakeAt, ...peers) =>
  Math.min(event, wakeAt ?? Infinity, ...peers);
