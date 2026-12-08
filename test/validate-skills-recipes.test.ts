// The throwaway install `validate-skills` prints, run with a stand-in for Python.
//
// It used to create its environment at `.venv`, the usual name of the project's own one,
// and so rewrote that environment and installed the validator into it.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/meta/validate-skills/REFERENCE.md'),
  'utf8'
);
const recipe = /^# 3\. pip into[^]*?\n\n/m.exec(reference)?.[0];
const version = /^version=.*$/m.exec(reference)?.[0];
const report = /^.*# after 3\b.*$/m.exec(reference)?.[0];
assert.ok(recipe && version && report, 'the throwaway install is gone');

const base = mkdtempSync(join(tmpdir(), 'validate-skills-'));
after(() => rmSync(base, { recursive: true, force: true }));

/** Run the recipe in a project with a `.venv`; `python -m venv` exits with `status`. */
function run(status: number, script = recipe as string) {
  const dir = mkdtempSync(join(base, 'run-'));
  const bin = join(dir, 'bin');
  const project = join(dir, 'project');
  const temp = join(dir, 'temp');
  const log = join(dir, 'log');
  for (const path of [bin, temp, join(project, '.venv', 'bin')])
    mkdirSync(path, { recursive: true });
  writeFileSync(join(project, '.venv', 'pyvenv.cfg'), 'the project’s own\n');
  // `python -m venv <dir>` makes an environment whose own python logs what it is asked.
  writeFileSync(
    join(bin, 'python'),
    `#!/bin/sh
printf '%s %s\\n' "$0" "$*" >> '${log}'
[ "$1 $2" = '-m venv' ] || exit 0
mkdir -p "$3/bin" && cp "$0" "$3/bin/python" && : > "$3/pyvenv.cfg"
exit ${status}
`,
    { mode: 0o755 }
  );
  // A recipe that calls a bare pip must not reach the machine's own.
  writeFileSync(join(bin, 'pip'), `#!/bin/sh\necho "pip $*" >> '${log}'\n`, {
    mode: 0o755
  });
  const result = spawnSync('sh', ['-c', script], {
    cwd: project,
    encoding: 'utf8',
    env: { PATH: `${bin}:${process.env.PATH ?? ''}`, TMPDIR: temp }
  });
  return {
    status: result.status,
    calls: readFileSync(log, 'utf8').trim().split('\n'),
    temp,
    project
  };
}

describe('the throwaway environment of the validator', () => {
  it('leaves the project’s own .venv alone and runs from a temporary one', () => {
    const { status, calls, temp, project } = run(0);
    assert.equal(status, 0);
    assert.equal(
      readFileSync(join(project, '.venv', 'pyvenv.cfg'), 'utf8'),
      'the project’s own\n'
    );
    assert.equal(existsSync(join(project, '.venv', 'bin', 'python')), false);
    assert.equal(calls.length, 3);
    for (const call of calls.slice(1)) assert.ok(call.startsWith(temp), call);
    assert.match(calls[1] as string, / -m pip install skills-ref==/);
    assert.match(calls[2] as string, / -m skills_ref\.cli validate /);
  });

  it('reports the version from that environment, then removes it', () => {
    const { calls, temp } = run(0, `${recipe}\n${version}\n${report}`);
    assert.equal(calls.length, 4);
    const last = calls[3] as string;
    assert.ok(last.startsWith(temp), last);
    assert.match(last, /m\.version\("skills-ref"\)/);
    assert.deepEqual(readdirSync(temp), []);
  });

  it('asks no other Python for the version where there is no environment', () => {
    const { status, calls } = run(0, `python -V\n${version}\n${report}`);
    assert.notEqual(status, 0);
    assert.equal(calls.length, 1);
  });

  it('installs nothing where the environment could not be made', () => {
    const { status, calls } = run(1);
    assert.notEqual(status, 0);
    assert.equal(calls.length, 1);
  });
});
