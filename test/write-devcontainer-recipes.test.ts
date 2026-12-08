// The packages `write-devcontainer` scaffolds, against what the scripts a worker runs need.
//
// The slim base has no jq, and without it the config reader every skill ships stops. The probe
// checked HEAD against what the container had installed from an edited lockfile, and left out
// what it had installed for the members of a workspace.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { it, type TestContext } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/write-devcontainer/REFERENCE.md'),
  'utf8'
);

it('the scaffold installs what the shipped scripts call, each at a pin', () => {
  const install = /apt-get install [^&]*/.exec(
    reference.slice(reference.indexOf('## The scaffold'))
  )?.[0];
  assert.ok(install, 'the scaffold installs no packages');
  for (const name of ['bubblewrap', 'git', 'jq'])
    assert.ok(install.includes(` ${name}=<version>`), `${name} is missing`);
});

it('a reconcile adds the jq an earlier scaffold left out', () => {
  const rows = reference
    .slice(reference.indexOf('## Reconcile'), reference.indexOf('## The probe'))
    .split('\n')
    .filter((line) => /^\| .*`jq`.* missing /.test(line));
  assert.equal(rows.length, 1, 'no reconcile row covers a missing jq');
  assert.match(rows[0] as string, /\| \*\*add\*\*/);
});

const boundary =
  spawnSync('bwrap', ['--unshare-all', '--ro-bind', '/', '/', 'true'], {
    stdio: 'ignore'
  }).status === 0 &&
  spawnSync('sh', ['-c', 'command -v prlimit timeout'], { stdio: 'ignore' })
    .status === 0;

const skip = boundary
  ? false
  : 'bubblewrap, prlimit or timeout is missing or not allowed to work here';

const node = join(process.execPath, '..', '..');

/** Runs the probe's last step in `dir`, with this machine as the container. */
function probe(dir: string, verify: string, runner: string) {
  const from = reference.indexOf(
    'set --\nfor ref in',
    reference.indexOf('## The probe')
  );
  const to = reference.indexOf('\nstatus=$?', from);
  assert.ok(from !== -1 && to > from, 'the probe no longer runs the gate');
  const step = reference.slice(from, to);
  const here = step.replace(/--tool \S+ --expect "[^"]*"/, `--tool '${node}'`);
  assert.notEqual(here, step);
  const skill = mkdtempSync(join(tmpdir(), 'write-devcontainer-skill-'));
  try {
    mkdirSync(join(skill, 'templates'));
    writeFileSync(join(skill, 'templates/verify-run.sh'), runner);
    return spawnSync(
      'sh',
      [
        '-c',
        `devcontainer() { while [ "$1" != sh ]; do shift; done; "$@"; }\n${here}`
      ],
      {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, verify, refs: '', skill, config: 'c', id: 'i' }
      }
    );
  } finally {
    rmSync(skill, { recursive: true, force: true });
  }
}
const runner = readFileSync(join(ROOT, 'scripts/verify-run.sh'), 'utf8');

/** A repository with one commit holding `files`. */
function repo(t: TestContext, files: Record<string, string>): string {
  const dir = mkdtempSync(join(tmpdir(), 'write-devcontainer-'));
  t.after(() => rmSync(dir, { recursive: true, force: true }));
  for (const [name, text] of Object.entries(files)) {
    mkdirSync(join(dir, name, '..'), { recursive: true });
    writeFileSync(join(dir, name), text);
  }
  const made = spawnSync(
    'sh',
    [
      '-c',
      'git init -q && git add -A && git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -qm init'
    ],
    { cwd: dir }
  );
  assert.equal(made.status, 0, String(made.stderr));
  return dir;
}

it(
  'the probe runs the gate on the lockfile the container installed',
  { skip },
  (t) => {
    const dir = repo(t, {
      '.gitignore': 'node_modules\n',
      'pnpm-lock.yaml': 'committed\n'
    });
    mkdirSync(join(dir, 'node_modules'));
    writeFileSync(join(dir, 'pnpm-lock.yaml'), 'updated\n');
    const run = probe(dir, 'grep -x updated pnpm-lock.yaml', runner);
    assert.equal(run.status, 0, run.stdout + run.stderr);
  }
);

/** Installs `files` with the pnpm that runs these tests, from nothing but the files. */
function installed(t: TestContext, files: Record<string, string>): string {
  const dir = repo(t, { '.gitignore': 'node_modules\n', ...files });
  const install = spawnSync('pnpm', ['install', '--no-frozen-lockfile'], {
    cwd: dir,
    encoding: 'utf8',
    env: { PATH: process.env.PATH, HOME: join(dir, 'node_modules/.home') }
  });
  assert.equal(install.status, 0, install.stdout + install.stderr);
  return dir;
}
const manifest = (name: string, dependencies: Record<string, string> = {}) =>
  JSON.stringify({ name, version: '1.0.0', dependencies });
const workspace = {
  'package.json': manifest('root'),
  'pnpm-workspace.yaml': "packages: ['packages/*', '@scope/*', 'a']\n",
  'packages/lib/package.json': manifest('lib'),
  'packages/lib/index.js': '',
  'packages/app/package.json': manifest('app', { lib: 'workspace:*' }),
  'packages/app/check.cjs': "require('lib');\n",
  '@scope/app/package.json': manifest('scoped', { lib: 'workspace:*' }),
  'a/package.json': manifest('a', { lib: 'workspace:*' })
};

it(
  'the probe sees what the container installed for a workspace member',
  { skip },
  (t) => {
    const dir = installed(t, workspace);
    const run = probe(dir, 'node packages/app/check.cjs', runner);
    assert.equal(run.status, 0, run.stdout + run.stderr);
  }
);

it('the probe names each installed member, and nothing more without a workspace', (t) => {
  const given = (files: Record<string, string>) => {
    const run = probe(installed(t, files), 'v', 'echo "$*"\n');
    assert.equal(run.status, 0, run.stderr);
    return run.stdout.trim();
  };
  const plain = `--tree --tool ${node} --deps node_modules --lock pnpm-lock.yaml`;
  assert.equal(
    given({
      'package.json': manifest('root', { lib: 'link:lib' }),
      'lib/package.json': manifest('lib')
    }),
    `${plain} -- sh -c v`
  );
  assert.equal(
    given(workspace),
    `${plain} --deps @scope/app/node_modules --deps a/node_modules --deps packages/app/node_modules -- sh -c v`
  );
});
