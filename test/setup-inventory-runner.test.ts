import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it } from 'node:test';
import { ROOT } from './helpers.ts';

const schema = 'tituskirch-skills.schema.json';
const documents = ['SKILL.md', 'REFERENCE.md'].map(
  (name) => `skills/meta/tituskirch-skills-setup/${name}`
);
const prefix = 'Preference keys at the root';
const lateTest = 'ordinary fixture ran';
const fixtureFiles = [
  'test/run.ts',
  'test/shard.ts',
  'test/setup-inventory.test.ts',
  schema,
  ...documents
];

function fixture() {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'setup-inventory-'));
  for (const path of fixtureFiles)
    cpSync(join(ROOT, path), join(temp.path, path));
  writeFileSync(
    join(temp.path, 'test/ordinary.test.ts'),
    `import { it } from 'node:test';\nit('${lateTest}', () => {});\n`
  );
  return temp;
}

function editInventory(
  dir: string,
  path: string,
  edit: (line: string) => string
) {
  const file = join(dir, path);
  const lines = readFileSync(file, 'utf8').split('\n');
  const index = lines.findIndex((line) => line.startsWith(prefix));
  const inventory = lines[index];
  assert.ok(inventory, path);
  lines[index] = edit(inventory);
  writeFileSync(file, lines.join('\n'));
}

function runFixture(dir: string) {
  const result = spawnSync(process.execPath, ['test/run.ts'], {
    cwd: dir,
    encoding: 'utf8',
    env: {
      ...process.env,
      CI_TEST_SHARD: undefined,
      NODE_TEST_CONTEXT: undefined
    },
    timeout: 30_000
  });
  assert.ifError(result.error);
  assert.equal(result.signal, null);
  return { status: result.status, output: result.stdout + result.stderr };
}

for (const path of documents) {
  for (const { name, edit, diagnostic } of [
    {
      name: 'absent inventory',
      edit: () => '',
      diagnostic: 'root preferences inventory is missing'
    },
    {
      name: 'omitted current key',
      edit: (line: string) => line.replace('`verify`, ', ''),
      diagnostic: 'root preferences inventory omits current key `verify`'
    },
    {
      name: 'retained deprecated key',
      edit: (line: string) => line.replace('include ', 'include `grillWith`, '),
      diagnostic: 'root preferences inventory lists deprecated key `grillWith`'
    }
  ]) {
    it(`${path}: ${name} fails before ordinary suites start`, () => {
      using temp = fixture();
      editInventory(temp.path, path, edit);
      const { status, output } = runFixture(temp.path);
      assert.equal(status, 1, output);
      assert.ok(output.includes(`${path}: ${diagnostic}`), output);
      assert.ok(!output.includes(lateTest), output);
    });
  }
}

it('a current key added to both inventories runs each suite once', () => {
  using temp = fixture();
  const schemaPath = join(temp.path, schema);
  const config = JSON.parse(readFileSync(schemaPath, 'utf8')) as {
    properties: Record<string, unknown>;
  };
  config.properties.fixturePreference = { type: 'string' };
  writeFileSync(schemaPath, JSON.stringify(config));
  for (const path of documents)
    editInventory(temp.path, path, (line) =>
      line.replace('include ', 'include `fixturePreference`, ')
    );

  const { status, output } = runFixture(temp.path);
  assert.equal(status, 0, output);
  for (const name of [...documents, lateTest])
    assert.equal(output.split(name).length - 1, 1, output);
  for (const path of documents)
    assert.ok(output.indexOf(path) < output.indexOf(lateTest), output);
});
