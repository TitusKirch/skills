import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  readlinkSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { ROOT } from './helpers.ts';

const tool = join(
  ROOT,
  'skills/meta/tituskirch-skills-setup/templates/installation.py'
);

function fixture(t: TestContext) {
  const root = mkdtempSync(join(tmpdir(), 'installation-operations-'));
  t.after(() => rmSync(root, { force: true, recursive: true }));
  return root;
}

function write(path: string, text: string) {
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, text);
}

function skill(scope: string, name: string, rows = '') {
  const path = join(scope, name);
  write(join(path, 'SKILL.md'), `---\nname: ${name}\n---\nExample\n`);
  write(join(path, 'dependencies.tsv'), `skill\t${name}\n${rows}`);
  return path;
}

function core(scope: string, name: string, versions: string) {
  const path = join(scope, name);
  write(join(path, 'capabilities.tsv'), 'resolve-config\tresolver.sh\n');
  write(
    join(path, 'resolver.sh'),
    `#!/bin/sh\n# skill-capability: resolve-config ${versions}\nexit 99\n`
  );
  return path;
}

function run(...args: string[]) {
  const result = spawnSync('python3', [tool, ...args], { encoding: 'utf8' });
  assert.ifError(result.error);
  return { status: result.status, report: result.stdout + result.stderr };
}

function status(expected: number, ...args: string[]) {
  const out = run(...args);
  assert.equal(out.status, expected, out.report);
  return out.report;
}

test('doctor reads a copied skill with no core, then reports exactly the bound interface', (t) => {
  const root = fixture(t);
  const scope = join(root, '.agents/skills');
  const app = skill(
    scope,
    'app',
    'core\tresolve-config\t1\tshared\tcore-one\noptional\textra\textra\texternal\n'
  );
  write(
    join(root, '.tituskirch-skills.json'),
    '{"token":"fixture-private-value"}\n'
  );
  const broken = status(1, 'doctor', '--scope', scope);
  assert.match(broken, /app.*not runnable/);
  assert.match(broken, /resolve-config interface 1.*provider is missing/);
  assert.match(broken, /extra.*optional.*fallback/);
  assert.doesNotMatch(broken, /fixture-private-value/);
  assert.deepEqual(readdirSync(scope), ['app']);
  assert.deepEqual(readdirSync(app).sort(), ['SKILL.md', 'dependencies.tsv']);

  core(scope, 'core-one', '1 2');
  core(scope, 'core-two', '2');
  const healthy = status(0, 'doctor', '--scope', scope);
  assert.match(healthy, /app.*runnable/);
  assert.match(healthy, /resolve-config.*requires 1.*offers 1 2.*core-one/);
  assert.doesNotMatch(healthy, /fixture-private-value/);
  assert.equal(status(0, 'doctor', '--scope', scope), healthy);
  assert.deepEqual(readdirSync(scope).sort(), ['app', 'core-one', 'core-two']);
});

test('a selective plan installs its required closure and core on explicit apply', (t) => {
  const root = fixture(t);
  const scope = join(root, '.claude/skills');
  const source = join(root, 'release');
  skill(source, 'app', 'required\tworker\noptional\textra\textra\tsibling\n');
  skill(source, 'worker', 'core\tresolve-config\t1\tshared\tcore-one\n');
  skill(source, 'extra');
  core(source, 'core-one', '1');
  const args = [
    'install',
    '--scope',
    scope,
    '--source',
    source,
    '--skill',
    'app'
  ];
  const plan = status(0, ...args);
  assert.match(plan, /install.*app/);
  assert.match(plan, /install.*worker/);
  assert.match(plan, /install.*core-one/);
  assert.doesNotMatch(plan, /install.*extra/);
  assert.equal(existsSync(scope), false);
  assert.equal(status(0, ...args), plan);

  status(0, ...args, '--apply');
  assert.deepEqual(readdirSync(scope).sort(), ['app', 'core-one', 'worker']);
  const location = readlinkSync(join(scope, 'app'));
  assert.match(status(0, 'doctor', '--scope', scope), /app.*runnable/);
  assert.match(status(0, ...args, '--apply'), /No changes/);
  assert.equal(readlinkSync(join(scope, 'app')), location);
});

test('preflight leaves both a foreign entry and a locally modified owned entry intact', (t) => {
  const root = fixture(t);
  const scope = join(root, '.cursor/skills');
  const source = join(root, 'release');
  skill(source, 'app', 'required\tworker\n');
  skill(source, 'worker');
  const args = [
    'install',
    '--scope',
    scope,
    '--source',
    source,
    '--all',
    '--apply'
  ];
  const collision = skill(scope, 'app');
  assert.match(status(1, ...args), /foreign or unproven/);
  assert.deepEqual(readdirSync(scope), ['app']);
  rmSync(collision, { recursive: true });

  status(0, ...args);
  write(join(scope, 'app', 'SKILL.md'), 'locally modified\n');
  write(
    join(source, 'worker', 'SKILL.md'),
    '---\nname: worker\n---\nUpdated\n'
  );
  const worker = readlinkSync(join(scope, 'worker'));
  assert.match(status(1, ...args), /locally modified/);
  assert.equal(
    readFileSync(join(scope, 'app', 'SKILL.md'), 'utf8'),
    'locally modified\n'
  );
  assert.equal(readlinkSync(join(scope, 'worker')), worker);
});

test('updating a core protects another consumer and reports incomplete activation until repaired', (t) => {
  const root = fixture(t);
  const scope = join(root, 'opencode/skills');
  const first = join(root, 'release-1');
  const next = join(root, 'release-2');
  const bind = 'core\tresolve-config\t1\tshared\tcore-one\n';
  skill(first, 'app', bind);
  core(first, 'core-one', '1');
  const install = ['install', '--scope', scope, '--skill', 'app', '--apply'];
  status(0, ...install, '--source', first);
  const earlier = readlinkSync(join(scope, 'app'));
  skill(scope, 'independent', bind);
  skill(next, 'app', bind.replace('\t1\t', '\t2\t'));
  core(next, 'core-one', '2');
  assert.match(
    status(1, ...install, '--source', next),
    /independent.*requires resolve-config interface 1/
  );
  assert.equal(readlinkSync(join(scope, 'app')), earlier);
  core(next, 'core-one', '1 2');
  status(0, ...install, '--source', next);
  assert.ok(existsSync(earlier));
  const link = join(scope, 'app');
  rmSync(link);
  assert.match(status(1, 'doctor', '--scope', scope), /app.*missing/);
  status(0, ...install, '--source', next);
  const fixed = status(0, 'doctor', '--scope', scope);
  assert.match(fixed, /app.*runnable/);
  assert.match(fixed, /independent.*runnable/);
  assert.equal(status(0, 'doctor', '--scope', scope), fixed);
});

test('suite installs all supplied skills and the release core without external integrations', (t) => {
  const root = fixture(t);
  const scope = join(root, '.agents/skills');
  const source = join(root, 'release');
  skill(source, 'app', 'optional\textra\textra\texternal\n');
  skill(source, 'worker');
  core(source, 'core-one', '1');
  status(
    0,
    'install',
    '--scope',
    scope,
    '--source',
    source,
    '--all',
    '--apply'
  );
  assert.deepEqual(readdirSync(scope).sort(), ['app', 'core-one', 'worker']);
  const report = status(0, 'doctor', '--scope', scope);
  assert.match(report, /core-one.*resolve-config.*1/);
  assert.match(report, /extra.*optional.*fallback/);
});

test('the development linker carries the core into both client scopes', (t) => {
  const root = fixture(t);
  const repo = join(root, 'repo');
  const home = join(root, 'home');
  for (const script of [
    'skills-lib.sh',
    'link-skills.sh',
    'check-skill-links.sh',
    'unlink-skills.sh'
  ]) {
    mkdirSync(join(repo, 'scripts'), { recursive: true });
    cpSync(join(ROOT, 'scripts', script), join(repo, 'scripts', script));
  }
  write(
    join(repo, 'scripts/gen-skills.ts'),
    "console.log('skills/meta/app/SKILL.md');\n"
  );
  const app = skill(
    join(repo, 'skills/meta'),
    'app',
    'core\tresolve-config\t1\tshared\tcore-one\n'
  );
  mkdirSync(join(app, 'evals'));
  core(join(repo, 'cores'), 'core-one', '1');
  const scripts = (script: string) => {
    const out = spawnSync('bash', [join(repo, 'scripts', script)], {
      encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '', HOME: home }
    });
    assert.equal(out.status, 0, out.stdout + out.stderr);
    return out.stdout;
  };
  scripts('link-skills.sh');
  for (const client of ['.claude', '.agents']) {
    const scope = join(home, client, 'skills');
    assert.match(status(0, 'doctor', '--scope', scope), /app.*runnable/);
    assert.equal(
      readlinkSync(join(scope, 'core-one')),
      join(repo, 'cores/core-one')
    );
    assert.equal(existsSync(join(scope, 'app/evals')), false);
  }
  assert.match(scripts('check-skill-links.sh'), /correct core-one/);
  scripts('unlink-skills.sh');
  for (const client of ['.claude', '.agents']) {
    assert.deepEqual(readdirSync(join(home, client, 'skills')), []);
  }
});

test('doctor reports ambiguous providers and dependency cycles while unrelated skills still run', (t) => {
  const root = fixture(t);
  const scope = join(root, '.agents/skills');
  const user = join(root, 'user', '.agents/skills');
  skill(scope, 'app', 'core\tresolve-config\t1\tshared\tcore-one\n');
  core(scope, 'core-one', '1');
  core(user, 'core-one', '1 2');
  skill(scope, 'first', 'required\tsecond\n');
  skill(scope, 'second', 'required\tfirst\n');
  skill(scope, 'independent');
  const output = status(
    1,
    'doctor',
    '--scope',
    scope,
    '--additional-scope',
    user
  );
  assert.match(output, /app.*not runnable/);
  assert.match(output, /resolve-config interface 1.*ambiguous installation/);
  assert.match(output, /first -> second -> first: required cycle/);
  assert.match(output, /independent.*runnable/);
  assert.match(output, /core-one.*resolve-config offers 1 2/);
});

function startInstall(args: string[], afterOutput?: (output: string) => void) {
  return new Promise<{ code: number | null; output: string }>(
    (resolve, reject) => {
      const child = spawn('python3', [tool, 'install', ...args, '--apply'], {
        timeout: 45_000
      });
      let output = '';
      function receive(chunk: Buffer) {
        output += chunk.toString();
        afterOutput?.(output);
      }
      child.stdout.on('data', receive);
      child.stderr.on('data', receive);
      child.on('error', reject);
      child.on('close', (code) => resolve({ code, output }));
    }
  );
}

test('an intervening foreign entry stops activation without restoring or overwriting anything', async (t) => {
  const root = fixture(t);
  const scope = join(root, '.claude/skills');
  const source = join(root, 'release');
  core(source, 'core-one', '1');
  skill(source, 'app', 'core\tresolve-config\t1\tshared\tcore-one\n');
  const args = ['--scope', scope, '--source', source, '--all'];
  let intervened = false;
  const result = await startInstall(args, (output) => {
    if (!intervened && output.includes('Activated core-one\n')) {
      intervened = true;
      skill(scope, 'app');
    }
  });
  assert.equal(result.code, 1, result.output);
  assert.match(result.output, /Activated: core-one/);
  assert.match(result.output, /Pending: app/);
  assert.equal(
    readFileSync(join(scope, 'app/dependencies.tsv'), 'utf8'),
    'skill\tapp\n'
  );
  assert.match(status(1, 'doctor', '--scope', scope), /incomplete activation/);
  rmSync(join(scope, 'app'), { recursive: true });
  assert.match(status(1, 'doctor', '--scope', scope), /app: missing/);

  status(0, 'install', ...args, '--apply');
  assert.match(status(0, 'doctor', '--scope', scope), /app.*runnable/);
});

test('overlapping applies converge on one compatible installation', async (t) => {
  const root = fixture(t);
  const scope = join(root, '.agents/skills');
  const source = join(root, 'release');
  core(source, 'core-one', '1');
  skill(source, 'app', 'core\tresolve-config\t1\tshared\tcore-one\n');
  const args = ['--scope', scope, '--source', source, '--skill', 'app'];
  const results = await Promise.all([startInstall(args), startInstall(args)]);
  assert.ok(
    results.some((result) => result.code === 0),
    results.map((r) => r.output).join('\n')
  );
  assert.ok(results.every((result) => result.code === 0 || result.code === 1));
  assert.match(status(0, 'doctor', '--scope', scope), /app.*runnable/);
  assert.match(status(0, 'install', ...args, '--apply'), /No changes/);
});
