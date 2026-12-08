// The packages `write-devcontainer` scaffolds, against what the scripts a worker runs need.
//
// The slim base has no jq, and without it the config reader every skill ships stops. The probe
// checked HEAD against what the container had installed from an edited lockfile.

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
import { it } from 'node:test';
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

it(
  'the probe runs the gate on the lockfile the container installed',
  {
    skip: boundary
      ? false
      : 'bubblewrap, prlimit or timeout is missing or not allowed to work here'
  },
  (t) => {
    const probe =
      /^  (sh -s -- [^]*?) < "\$skill\/templates\/verify-run\.sh"$/m.exec(
        reference
      )?.[1];
    assert.ok(probe, 'the probe no longer hands the runner in on stdin');
    const here = probe.replace(/--tool \S+ --expect "[^"]*"/, '');
    assert.notEqual(here, probe);

    const dir = mkdtempSync(join(tmpdir(), 'write-devcontainer-'));
    t.after(() => rmSync(dir, { recursive: true, force: true }));
    const lock = join(dir, 'pnpm-lock.yaml');
    writeFileSync(join(dir, '.gitignore'), 'node_modules\n');
    writeFileSync(lock, 'committed\n');
    const made = spawnSync(
      'sh',
      [
        '-c',
        'git init -q && git add -A && git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -qm init'
      ],
      { cwd: dir }
    );
    assert.equal(made.status, 0, String(made.stderr));
    mkdirSync(join(dir, 'node_modules'));
    writeFileSync(lock, 'updated\n');

    const run = spawnSync('sh', ['-c', here], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, verify: 'grep -x updated pnpm-lock.yaml' },
      input: readFileSync(join(ROOT, 'scripts/verify-run.sh'))
    });
    assert.equal(run.status, 0, run.stdout + run.stderr);
  }
);
