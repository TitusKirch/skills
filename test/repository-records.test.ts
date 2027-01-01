import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, test } from 'node:test';
import { ROOT } from './helpers.ts';

const scratch = mkdtempSync(join(tmpdir(), 'repository-records-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

const records = '.tituskirch-skills.records.json';
const owners = ['meta/update-tituskirch-skills', 'repo/sync-template'] as const;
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
        HOME: scratch,
        XDG_STATE_HOME: join(scratch, 'xdg'),
        TITUSKIRCH_PROJECT_STATE: undefined,
        TITUSKIRCH_PROJECT_BINDING: undefined,
        resolver: join(skill, 'templates/resolve-config.sh')
      }
    }
  );
}

const read = (cwd: string, owner: string, key: string) =>
  runRecipe(cwd, owner, 'read', 'read_record "$1"', key);

// Ordinary tests never change the selected project between preview and apply.
// Exercise the printed dispatch across that boundary. The project tool owns
// locking, main HEAD lookup, token generation and safe file replacement.
test('both owners use the current external binding and never the checkout writer', () => {
  const cwd = mkdtempSync(join(scratch, 'source-'));
  git(cwd, 'init', '-q');
  const checkout = join(cwd, records);
  writeFileSync(checkout, 'unreadable checkout records');
  const config = mkdtempSync(join(scratch, 'custom config-'));
  const state = mkdtempSync(join(scratch, 'state-'));
  const selection = join(scratch, 'selection.json');
  const resolver = join(scratch, 'resolver.sh');
  const tool = join(scratch, 'project.py');
  writeFileSync(resolver, '[ "$1" = --project ] && cat "$selection"\n');
  writeFileSync(
    tool,
    `import json, os, sys
from pathlib import Path
assert sys.flags.isolated and sys.argv[1:] == ["records"]
project = json.loads(Path(os.environ["selection"]).read_text())
request = json.load(sys.stdin)
assert request.pop("id") == project["id"]
key = request.pop("key")
token = project["id"] + "-" + key
file = Path(project["records"])
private = json.loads(file.read_text()) if file.exists() else {}
if request:
    if request.pop("token") != token:
        sys.exit("stale preview")
    private[key] = request.pop("value")
    assert not request
    file.write_text(json.dumps(private))
print(json.dumps(dict(stored={"featuresOffered":"1.0.0", **private},
                      legacy=project["legacy"], token=token)))
if project.get("interrupt"):
    sys.exit("interrupted after replacement")
`
  );
  const run = (owner: string, command: string, lock = false) =>
    runRecipe(
      cwd,
      owner,
      lock ? 'lock' : 'read',
      `resolver=$1
export TITUSKIRCH_PROJECT_TOOL=$2 selection=$3
${command}`,
      resolver,
      tool,
      selection
    );
  const select = (dir: string, legacy = {}, interrupt = false) =>
    writeFileSync(
      selection,
      JSON.stringify({
        mode: 'external',
        id: dir === config ? 'custom' : 'tracker',
        config: dir === config ? join(config, 'custom.yml') : null,
        state,
        records: join(dir, records),
        legacy,
        interrupt
      })
    );
  const checkLock = () => {
    const result = run(owners[1], 'with_records_lock touch leaked', true);
    assert.notEqual(result.status, 0);
    assert.equal(existsSync(join(cwd, 'leaked')), false);
  };
  select(config, { featuresOffered: '2.0.0' });
  const lookup = 'read_record featuresOffered /unused/snapshot';
  const conflict = run(owners[0], lookup);
  assert.notEqual(conflict.status, 0);
  assert.match(conflict.stderr, /differs/);
  select(config, { featuresOffered: '1.0.0' });
  const preview = run(owners[0], lookup);
  assert.equal(preview.status, 0, preview.stderr);
  assert.deepEqual(JSON.parse(preview.stdout), {
    source: 'both',
    value: '1.0.0',
    token: 'custom-featuresOffered'
  });
  checkLock();
  const token = (owner: string, key: string) => {
    const result = run(owner, `read_record ${key}`);
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout).token as string;
  };
  const decline = token(owners[0], 'declinedProductSkills');
  const refusal = run(
    owners[0],
    `write_private_record declinedProductSkills "${decline}" '["duxt"]'`
  );
  assert.equal(refusal.status, 0, refusal.stderr);
  const apply = (previewToken: string) =>
    run(
      owners[1],
      `write_private_record syncTemplate "${previewToken}" '{"tag":"v1.2.3"}'`
    );
  const before = token(owners[1], 'syncTemplate');
  select(state);
  const stale = apply(before);
  assert.notEqual(stale.status, 0);
  assert.match(stale.stderr, /stale preview/);
  assert.equal(existsSync(join(state, records)), false);
  const afterTransfer = token(owners[1], 'syncTemplate');
  select(state, {}, true);
  const interrupted = apply(afterTransfer);
  assert.notEqual(interrupted.status, 0);
  assert.match(interrupted.stderr, /interrupted after replacement/);
  assert.equal(interrupted.stdout, '');
  select(state);
  const updated = run(owners[1], 'read_record syncTemplate');
  assert.equal(updated.status, 0, updated.stderr);
  assert.deepEqual(JSON.parse(updated.stdout), {
    source: 'records',
    value: { tag: 'v1.2.3' },
    token: 'tracker-syncTemplate'
  });
  assert.deepEqual(JSON.parse(readFileSync(join(state, records), 'utf8')), {
    syncTemplate: { tag: 'v1.2.3' }
  });
  assert.deepEqual(JSON.parse(readFileSync(join(config, records), 'utf8')), {
    declinedProductSkills: ['duxt']
  });
  const snapshot = 'read_record declinedProductSkills "$HOME"';
  writeFileSync(selection, '{"mode":"ordinary"}');
  assert.notEqual(apply(before).status, 0);
  assert.equal(run(owners[0], snapshot).status, 0);
  writeFileSync(selection, '{"mode":"ordinary"} malformed');
  assert.notEqual(run(owners[0], snapshot).status, 0);
  writeFileSync(selection, '{"mode":"ordinary"}');
  writeFileSync(resolver, 'cat "$selection"; exit 1');
  checkLock();
  assert.notEqual(run(owners[0], snapshot).status, 0);
  assert.equal(readFileSync(checkout, 'utf8'), 'unreadable checkout records');
});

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

test('restoring the current offer for an older client preserves the other owner', () => {
  const cwd = mkdtempSync(join(scratch, 'restore-'));
  git(cwd, 'init', '-q');
  const config = join(cwd, '.tituskirch-skills.yaml');
  const history = join(cwd, records);
  const preferences = 'work: false # preserved\n';
  const other = {
    syncTemplate: { tag: 'v1.0.0' },
    declinedProductSkills: ['duxt']
  };
  const entry = { ...other, featuresOffered: '1.1.0' };
  writeFileSync(config, preferences);
  writeFileSync(history, JSON.stringify(entry));
  const offer = () => {
    const result = read(cwd, owners[0], 'featuresOffered');
    assert.equal(result.status, 0, result.stderr);
    return JSON.parse(result.stdout);
  };
  const current = offer();
  assert.deepEqual(current, { source: 'records', value: '1.1.0' });
  const restored = preferences + 'featuresOffered: ' + current.value + '\n';
  // The owner confirms each inverse diff separately. A conflicting save
  // after the first write invalidates the second.
  const replace = (file: string, before: string, after: string) => {
    const candidate = file + '.candidate';
    writeFileSync(candidate, after);
    const result = runRecipe(
      cwd,
      owners[0],
      'lock',
      `
apply() {
  printf '%s' "$2" | cmp - "$1" && mv "$3" "$1"
}
with_records_lock apply "$@"
`,
      file,
      before,
      candidate
    );
    assert.equal(result.status, 0, result.stderr);
  };
  replace(config, preferences, restored);
  assert.deepEqual(offer(), { source: 'both', value: current.value });
  const edit = restored.replace('1.1.0', '1.2.0');
  writeFileSync(config, edit);
  assert.notEqual(read(cwd, owners[0], 'featuresOffered').status, 0);
  assert.equal(readFileSync(config, 'utf8'), edit);
  assert.equal(readFileSync(history, 'utf8'), JSON.stringify(entry));

  // Reconcile to the newer decision before confirming removal.
  const reconciled = JSON.stringify({ ...other, featuresOffered: '1.2.0' });
  replace(history, JSON.stringify(entry), reconciled);
  assert.deepEqual(offer(), { source: 'both', value: '1.2.0' });
  replace(history, reconciled, JSON.stringify(other));
  assert.deepEqual(offer(), { source: 'legacy', value: '1.2.0' });
  assert.equal(readFileSync(config, 'utf8'), edit);
  assert.deepEqual(JSON.parse(readFileSync(history, 'utf8')), other);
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
