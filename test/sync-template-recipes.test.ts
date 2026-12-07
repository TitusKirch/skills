// The template fetch and the marker check `sync-template` prints, run as printed.
//
// A failed fetch used to fall through to the cached tags and exit 0, so a stale cache read
// as the template's current state. The marker check looked for three of the four lines
// `git merge-file --diff3` writes, so a lone `=======` let the tag advance.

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
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/sync-template/REFERENCE.md'),
  'utf8'
);
const recipe = (name: string) => {
  const from = reference.indexOf(`# ${name}:begin`);
  const to = reference.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return reference.slice(from, to);
};

const base = mkdtempSync(join(tmpdir(), 'sync-template-'));
after(() => rmSync(base, { recursive: true, force: true }));

const sh = (cwd: string, script: string, env: Record<string, string> = {}) =>
  spawnSync('sh', ['-c', script], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_ALLOW_PROTOCOL: 'file',
      ...env
    }
  });

describe('fetching the template', () => {
  const template = join(base, 'template');
  const repo = join(base, 'repo');
  const made = sh(
    base,
    `git init -q -b main template && git init -q -b main repo &&
     git -C template -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -q --allow-empty -m init &&
     git -C template tag v1.0.0`
  );
  assert.equal(made.status, 0, made.stderr);

  /** The recipe as printed, with the template's address swapped for a local path. */
  const fetch = (url: string) => {
    const printed = recipe('template-fetch');
    const local = printed.replace(/^url=.*$/m, `url='${url}'`);
    assert.notEqual(local, printed);
    return sh(repo, local, { base: 'v1.0.0' });
  };

  it('stops where the template cannot be cloned', () => {
    const run = fetch(join(base, 'missing'));
    assert.equal(run.status, 1);
    assert.equal(run.stdout, 'stop: cannot clone the template\n');
  });

  it('lists the tags, and stops instead of listing a stale cache', () => {
    const fresh = fetch(template);
    assert.equal(fresh.status, 0, fresh.stderr);
    assert.match(fresh.stdout, /^v1\.0\.0\n/);

    const stale = fetch(join(base, 'missing'));
    assert.equal(stale.status, 1);
    assert.equal(stale.stdout, 'stop: cannot fetch the template\n');
  });
});

describe('a conflict marker left in a written file', () => {
  const title = 'Title\n=======\n';

  /** What the check says about `written`, given the repo's and the template's side. */
  const check = (written: string, local: string, target: string) => {
    const dir = mkdtempSync(join(base, 'markers-'));
    const run = join(dir, 'run');
    for (const side of ['local', 'target'])
      mkdirSync(join(run, side), { recursive: true });
    writeFileSync(join(run, 'local', 'old.md'), local);
    writeFileSync(join(run, 'target', 'new.md'), target);
    writeFileSync(join(dir, 'new.md'), written);
    return sh(dir, recipe('marker-check'), {
      run,
      old: 'old.md',
      new: 'new.md'
    }).stdout;
  };

  for (const line of [
    '<<<<<<< repo',
    '||||||| v1.0.0',
    '=======',
    '>>>>>>> v1.1.0'
  ])
    it(`finds a lone ${line}`, () => {
      for (const end of ['\n', '\r\n'])
        assert.equal(
          check(
            `${title}a=3${end}${line}${end}`,
            `${title}a=2\n`,
            `${title}a=3\n`
          ),
          'marker left: new.md\n'
        );
    });

  it('leaves a Markdown underline alone, the template’s new one included', () => {
    assert.equal(check(`${title}a=3\n`, `${title}a=2\n`, `${title}a=3\n`), '');
    assert.equal(check(`${title}a=3\n`, 'a=2\n', `${title}a=3\n`), '');
  });
});
