import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const schema = JSON.parse(read('tituskirch-skills.schema.json')) as {
  properties: Record<string, { deprecated?: boolean; oneOf?: unknown }>;
};
const keys = Object.entries(schema.properties)
  .filter(
    ([key, value]) =>
      key !== '$schema' && !value.deprecated && !('oneOf' in value)
  )
  .map(([key]) => key)
  .sort();

for (const path of [
  'skills/meta/update-tituskirch-skills/SKILL.md',
  'skills/meta/update-tituskirch-skills/REFERENCE.md'
]) {
  it(path, () => {
    const inventory = read(path)
      .split('\n')
      .find((line) => line.startsWith('Preference keys at the root'))
      ?.split('. ', 1)[0];
    assert.ok(inventory, `${path}: root preferences inventory is missing`);
    const listed = Array.from(
      inventory.matchAll(/`([^`]+)`/g),
      (match) => match[1]
    ).sort();
    // A one-way inclusion check misses removed keys still offered to new users.
    assert.deepEqual(listed, keys, path);
  });
}
