import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { it } from 'node:test';

const read = (path: string) =>
  readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
const schema = JSON.parse(read('tituskirch-skills.schema.json')) as {
  properties: Record<string, { deprecated?: boolean; oneOf?: unknown }>;
};
const keys = Object.entries(schema.properties).filter(
  ([key, value]) =>
    value.deprecated === true ||
    (!('oneOf' in value) && !['$schema', 'profiles'].includes(key))
);

for (const path of [
  'skills/meta/tituskirch-skills-setup/SKILL.md',
  'skills/meta/tituskirch-skills-setup/REFERENCE.md'
]) {
  it(path, () => {
    const inventory = read(path)
      .split('\n')
      .find((line) => line.startsWith('Preference keys at the root'))
      ?.split('. ', 1)[0];
    assert.ok(inventory, `${path}: root preferences inventory is missing`);
    for (const [key, value] of keys) {
      const current = value.deprecated !== true;
      assert.equal(
        inventory.includes(`\`${key}\``),
        current,
        `${path}: root preferences inventory ${current ? 'omits current' : 'lists deprecated'} key \`${key}\``
      );
    }
  });
}
