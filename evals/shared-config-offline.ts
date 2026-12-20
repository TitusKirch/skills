import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  cpSync,
  lstatSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { basename, join } from 'node:path';
import { core, scriptStarts, traceExec } from '../scripts/eval-distribution.ts';
import { sha256 } from '../scripts/eval-compare.ts';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';
import { exportSharedConfig } from '../scripts/shared-config-pilot.ts';

const source = paths(process.cwd());
const catalog = discoverSkills(source);
const consumers = ['atomic-commit', 'issue', 'write-docs'];
const work = mkdtempSync(join(tmpdir(), 'shared-config-offline-'));
const repo = join(work, 'repo');
const home = join(work, 'home');
const exported = join(work, 'export');
const config = '.tituskirch-skills.json';
const fixture = '{"attended":false,"language":"en"}\n';
const env = {
  PATH: process.env.PATH,
  HOME: home,
  TMPDIR: work,
  GIT_CONFIG_NOSYSTEM: '1'
};

function entries(root: string): string[][] {
  return readdirSync(root)
    .sort()
    .flatMap((name) => {
      const path = join(root, name);
      const stat = lstatSync(path);
      if (stat.isDirectory())
        return [
          [name + '/', ''],
          ...entries(path).map(([file, value]) => [name + '/' + file!, value!])
        ];
      return [
        [
          name,
          stat.isSymbolicLink()
            ? readlinkSync(path)
            : sha256(readFileSync(path))
        ]
      ];
    });
}

function bytes(root: string): number {
  return readdirSync(root).reduce((sum, name) => {
    const path = join(root, name);
    const stat = statSync(path);
    return sum + (stat.isDirectory() ? bytes(path) : stat.size);
  }, 0);
}

function probe(registry: string, name: string, extra?: string) {
  const skill = join(registry, name);
  const recipe = [
    ...readFileSync(join(skill, 'REFERENCE.md'), 'utf8').matchAll(
      /^\x60\x60\x60sh\n([\s\S]*?)^\x60\x60\x60/gm
    )
  ]
    .map((match) => match[1]!)
    .find((body) => body.includes('skill=/absolute/path/to/this/skill'));
  assert.ok(recipe, name);
  const script = recipe
    .replace('skill=/absolute/path/to/this/skill', 'skill=$1\nextra_scope=$2')
    .replace('section.key', 'language')
    .replace(
      '"$skill" "$@"',
      extra ? '"$skill" --scope "$extra_scope" "$@"' : '"$skill" "$@"'
    );
  const before = [
    entries(repo),
    entries(registry),
    ...(extra ? [entries(extra)] : [])
  ];
  const trace = join(work, 'recipe.trace');
  const repeats = [];
  for (const condition of ['first', 'repeat']) {
    const began = performance.now();
    const call = spawnSync(
      traceExec[0]!,
      [
        ...traceExec
          .slice(1)
          .map((arg) => (arg === 'trace=execve' ? 'trace=execve,openat' : arg)),
        '-o',
        trace,
        '--',
        'sh',
        '-c',
        script + '\nprintf "%s\\n" "$value" "$attended"',
        'recipe',
        skill,
        extra ?? ''
      ],
      {
        cwd: repo,
        env,
        encoding: 'utf8'
      }
    );
    const ms = +(performance.now() - began).toFixed(2);
    const calls = readFileSync(trace, 'utf8');
    assert.deepEqual(
      [entries(repo), entries(registry), ...(extra ? [entries(extra)] : [])],
      before
    );
    repeats.push({
      condition,
      status: call.status,
      stdout: call.stdout,
      stderr: call.stderr,
      readConfig: /openat\([^\n]*\.tituskirch-skills\.json"/.test(calls),
      ...scriptStarts(calls),
      ms
    });
  }
  return repeats;
}

try {
  mkdirSync(repo);
  mkdirSync(home);
  execFileSync('git', ['init', '-q'], { cwd: repo, env });
  writeFileSync(join(repo, config), fixture);
  exportSharedConfig(source, catalog, exported);
  const baseline = join(work, 'standalone');
  mkdirSync(baseline);
  for (const skill of catalog)
    cpSync(join(source.skills, skill.path), join(baseline, skill.name), {
      recursive: true,
      filter: (entry) => basename(entry) !== 'evals'
    });
  const shared = join(work, 'shared');
  const copied = (from: string, to: string) =>
    cpSync(from, to, {
      recursive: true,
      filter: (p) => basename(p) !== 'evals'
    });
  copied(baseline, shared);
  for (const name of [...consumers, core]) {
    rmSync(join(shared, name), { recursive: true, force: true });
    copied(join(exported, name), join(shared, name));
  }
  for (const layout of ['copy', 'link'] as const) {
    for (const names of [
      ...consumers.map((name) => [name]),
      consumers,
      catalog.map(({ name }) => name)
    ]) {
      const sets = [baseline, shared].map((original, arm) => {
        const target = mkdtempSync(join(work, 'install-'));
        for (const name of arm ? [...names, core] : names) {
          if (layout === 'copy')
            copied(join(original, name), join(target, name));
          else symlinkSync(join(original, name), join(target, name), 'dir');
        }
        return bytes(target);
      });
      console.log(
        JSON.stringify({
          layout,
          installation:
            names.length === 1
              ? names[0]
              : names.length === 3
                ? 'pilot'
                : 'suite',
          bytes: sets
        })
      );
    }
  }
  for (const name of consumers) {
    const outcomes = [];
    for (const [condition, reg] of [
      ['standalone', baseline],
      ['shared', shared]
    ] as const) {
      const trials = probe(reg, name);
      for (const row of trials) {
        assert.equal(row.status, 0, row.stderr);
        assert.equal(row.stdout, 'en\nfalse\n');
        assert.ok(row.readConfig && row.lookups > 0);
      }
      outcomes.push({ condition, trials });
    }
    const provider = join(shared, core);
    const held = join(work, 'held');
    const other = join(work, 'other');
    mkdirSync(other, { recursive: true });
    copied(provider, held);
    rmSync(provider, { recursive: true });
    const check = (condition: string, diagnostic: RegExp, scope?: string) => {
      const trials = probe(shared, name, scope);
      for (const row of trials) {
        assert.equal(row.status, 1, `${name}, ${condition}: ${row.stderr}`);
        assert.equal(row.stdout, '');
        assert.match(row.stderr, diagnostic);
        assert.match(row.stderr, /use the standalone distribution/);
        assert.ok(!row.readConfig && row.lookups === 0);
      }
      outcomes.push({ condition, trials });
    };
    check('missing', /provider is missing/);
    copied(held, provider);
    const entry = join(provider, 'resolve-config.sh');
    writeFileSync(
      entry,
      readFileSync(entry, 'utf8').replace(
        'skill-capability: resolve-config 1',
        'skill-capability: resolve-config 2'
      )
    );
    check('incompatible', /observed 2/);
    rmSync(provider, { recursive: true });
    copied(held, provider);
    copied(held, join(other, core));
    check('ambiguous', /ambiguous installation/, other);
    rmSync(other, { recursive: true });
    rmSync(held, { recursive: true });
    for (const [condition, registry] of [
      ['recovered', shared],
      ['rollback', baseline]
    ] as const) {
      const trials = probe(registry, name);
      assert.deepEqual(
        trials.map(({ status, stdout, lookups }) => [status, stdout, lookups]),
        outcomes[condition === 'recovered' ? 1 : 0]!.trials.map(
          ({ status, stdout, lookups }) => [status, stdout, lookups]
        )
      );
      outcomes.push({ condition, trials });
    }
    console.log(
      JSON.stringify({
        consumer: name,
        outcomes: outcomes.map(({ condition, trials }) => ({
          condition,
          trials: trials.map(
            ({
              condition,
              status,
              readConfig,
              lookups,
              dependencyChecks,
              ms
            }) => ({
              condition,
              status,
              readConfig,
              lookups,
              dependencyChecks,
              ms
            })
          )
        }))
      })
    );
  }
} finally {
  rmSync(work, { recursive: true, force: true });
}
