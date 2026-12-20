import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ROOT } from './helpers.ts';

const scratch = mkdtempSync(join(tmpdir(), 'repository-records-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const records = '.tituskirch-skills.records.json';
const owners = ['meta/tituskirch-skills-setup', 'repo/sync-template'] as const;
const git = (cwd: string, ...args: string[]) =>
  execFileSync('git', ['-C', cwd, ...args], { encoding: 'utf8' });

function runRecipe(
  cwd: string,
  owner: string,
  name: 'read' | 'lock',
  command: string,
  ...args: string[]
) {
  const skill = join(ROOT, 'skills', owner);
  const reference = readFileSync(join(skill, 'REFERENCE.md'), 'utf8');
  const recipe = new RegExp(
    `^# records-${name}:begin\\n([^]*?)^# records-${name}:end$`,
    'm'
  ).exec(reference)?.[1];
  assert.ok(
    recipe,
    `${owner} is missing the repository records ${name} recipe`
  );
  return spawnSync(
    'sh',
    ['-c', `${recipe}\n${command}`, 'records-recipe', ...args],
    {
      cwd,
      encoding: 'utf8',
      env: {
        ...process.env,
        resolver: join(skill, 'templates/resolve-config.sh')
      }
    }
  );
}

const read = (cwd: string, owner: string, key: string) =>
  runRecipe(cwd, owner, 'read', 'read_record "$1"', key);

test('a project product refusal can coexist with the scaffold record', () => {
  const cwd = mkdtempSync(join(scratch, 'product-refusal-'));
  git(cwd, 'init', '-q');
  writeFileSync(
    join(cwd, records),
    JSON.stringify({
      declinedProductSkills: ['gitignore-sync'],
      syncTemplate: { tag: 'v1.0.0' }
    })
  );
  const refusal = read(cwd, owners[0], 'declinedProductSkills');
  assert.equal(refusal.status, 0, refusal.stderr);
  assert.deepEqual(JSON.parse(refusal.stdout), {
    source: 'records',
    value: ['gitignore-sync']
  });
  const sync = read(cwd, owners[1], 'syncTemplate');
  assert.equal(sync.status, 0, sync.stderr);
  assert.deepEqual(JSON.parse(sync.stdout), {
    source: 'records',
    value: { tag: 'v1.0.0' }
  });
});

test('only unique product IDs in the records file count as refusals', () => {
  const cwd = mkdtempSync(join(scratch, 'product-refusal-'));
  git(cwd, 'init', '-q');
  writeFileSync(
    join(cwd, '.tituskirch-skills.json'),
    '{"declinedProductSkills":["gitignore-sync"]}'
  );
  const missing = read(cwd, owners[0], 'declinedProductSkills');
  assert.equal(missing.status, 0, missing.stderr);
  assert.deepEqual(JSON.parse(missing.stdout), {
    source: 'missing',
    value: null
  });
  for (const value of [['duxt', 'duxt'], ['duxt\n'], { duxt: false }]) {
    writeFileSync(
      join(cwd, records),
      JSON.stringify({ declinedProductSkills: value })
    );
    const invalid = read(cwd, owners[0], 'declinedProductSkills');
    assert.notEqual(invalid.status, 0, invalid.stdout);
    assert.match(
      invalid.stderr,
      /records\.json: invalid declinedProductSkills/
    );
  }
});

test('a fresh clone and a linked worktree read their checked-out records', () => {
  const main = mkdtempSync(join(scratch, 'main-'));
  git(main, 'init', '-q', '-b', 'main');
  const commit = (value: string) => {
    writeFileSync(
      join(main, records),
      JSON.stringify({
        featuresOffered: value,
        syncTemplate: { tag: `v${value}` }
      })
    );
    git(main, 'add', records);
    git(
      main,
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      '-c',
      'commit.gpgsign=false',
      'commit',
      '-qm',
      value
    );
  };
  commit('1.0.0');
  const linked = join(scratch, 'linked');
  git(main, 'worktree', 'add', '-q', '--detach', linked, 'HEAD');
  commit('1.1.0');
  const clone = join(scratch, 'clone');
  git(scratch, 'clone', '-q', main, clone);

  for (const [cwd, version] of [
    [clone, '1.1.0'],
    [linked, '1.0.0']
  ] as const) {
    const history = read(cwd, owners[0], 'featuresOffered');
    assert.equal(history.status, 0, history.stderr);
    assert.deepEqual(JSON.parse(history.stdout), {
      source: 'records',
      value: version
    });
    const sync = read(cwd, owners[1], 'syncTemplate');
    assert.equal(sync.status, 0, sync.stderr);
    assert.deepEqual(JSON.parse(sync.stdout), {
      source: 'records',
      value: { tag: `v${version}` }
    });
  }
});

test('missing history and corrupt history produce different results', () => {
  const cwd = mkdtempSync(join(scratch, 'missing-'));
  git(cwd, 'init', '-q');
  const missing = read(cwd, owners[0], 'featuresOffered');
  assert.equal(missing.status, 0, missing.stderr);
  assert.deepEqual(JSON.parse(missing.stdout), {
    source: 'missing',
    value: null
  });
  writeFileSync(join(cwd, records), '{"featuresOffered": null}');
  const corrupt = read(cwd, owners[0], 'featuresOffered');
  assert.notEqual(corrupt.status, 0);
  assert.match(corrupt.stderr, /records\.json: invalid featuresOffered null/);
  assert.equal(
    readFileSync(join(cwd, records), 'utf8'),
    '{"featuresOffered": null}'
  );
  writeFileSync(join(cwd, records), '{"featuresOffered":');
  const broken = read(cwd, owners[1], 'syncTemplate');
  assert.notEqual(broken.status, 0);
  assert.match(broken.stderr, /records\.json: unreadable records/);
});

for (const [filename, invalid] of [
  [records, /records\.json: invalid /],
  ['.tituskirch-skills.json', /base config: invalid legacy /]
] as const) {
  const cases = [
    ['featuresOffered', owners[0], 'featuresOffered', '1.0.0\n'],
    ['syncTemplate.tag', owners[1], 'syncTemplate', { tag: 'v1.0.0\n' }],
    [
      'syncTemplate.deviations[].revision',
      owners[1],
      'syncTemplate',
      {
        tag: 'v1.0.0',
        deviations: [
          {
            item: 'README.md',
            verdict: 'skip',
            reason: 'Local docs',
            revision: 'v1.1.0\n'
          }
        ]
      }
    ]
  ] as const;

  for (const [field, owner, key, value] of cases) {
    test(`${filename} rejects a trailing newline in ${field}`, () => {
      const cwd = mkdtempSync(join(scratch, 'version-'));
      git(cwd, 'init', '-q');
      writeFileSync(join(cwd, filename), JSON.stringify({ [key]: value }));

      const result = read(cwd, owner, key);
      assert.notEqual(result.status, 0, result.stdout);
      assert.match(result.stderr, invalid);
      assert.ok(result.stderr.includes(key), result.stderr);
    });
  }
}

test('an interrupted YAML move can resume only when both copies agree', () => {
  const cwd = mkdtempSync(join(scratch, 'legacy-'));
  git(cwd, 'init', '-q');
  const preferences = 'work: false # preserved\nfeaturesOffered: 1.0.0\n';
  const config = join(cwd, '.tituskirch-skills.yaml');
  writeFileSync(config, preferences);
  const legacy = read(cwd, owners[0], 'featuresOffered');
  assert.equal(legacy.status, 0, legacy.stderr);
  assert.deepEqual(JSON.parse(legacy.stdout), {
    source: 'legacy',
    value: '1.0.0'
  });
  writeFileSync(join(cwd, records), '{"featuresOffered":"1.0.0"}');
  const inFlight = read(cwd, owners[0], 'featuresOffered');
  assert.equal(inFlight.status, 0, inFlight.stderr);
  assert.deepEqual(JSON.parse(inFlight.stdout), {
    source: 'both',
    value: '1.0.0'
  });
  writeFileSync(join(cwd, records), '{"featuresOffered":"1.1.0"}');
  const conflict = read(cwd, owners[0], 'featuresOffered');
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /legacy "1\.0\.0", records "1\.1\.0"/);
  assert.equal(readFileSync(config, 'utf8'), preferences);
});

test('only one writer can replace the records file at a time', () => {
  const cwd = mkdtempSync(join(scratch, 'lock-'));
  git(cwd, 'init', '-q');
  const result = runRecipe(
    cwd,
    owners[1],
    'lock',
    `
write_records() { printf '%s\n' "$1" > .tituskirch-skills.records.json; }
confirmed_plan() {
  with_records_lock write_records '{"featuresOffered":"1.0.0"}' && return 9
  write_records '{"syncTemplate":{"tag":"v1.0.0"}}'
}
with_records_lock confirmed_plan && with_records_lock cat .tituskirch-skills.records.json
`
  );
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /records.lock/);
  assert.deepEqual(JSON.parse(result.stdout), {
    syncTemplate: { tag: 'v1.0.0' }
  });
});
