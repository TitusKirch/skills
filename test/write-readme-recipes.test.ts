// The recipe that decides whether an unattended `write-readme` may overwrite README.md, run
// as printed.
//
// Unattended, a README write proceeds after the preview only where git can give back every
// byte it replaces. The first recipe asked `git status --porcelain --ignored`, and an empty
// answer is not that: with `status.showUntrackedFiles=no` an untracked README prints nothing,
// and so does a tracked one whose local edits hide behind the `skip-worktree` bit. Each case
// below is one way a README can look restorable without being so.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/docs/write-readme/REFERENCE.md'),
  'utf8'
);
const from = reference.indexOf('# readme-restorable:begin');
const to = reference.indexOf('# readme-restorable:end');
assert.ok(
  from !== -1 && to > from,
  'the readme-restorable recipe lost its markers'
);
const recipe = reference.slice(from, to);

const scratch = mkdtempSync(join(tmpdir(), 'readme-restorable-'));
after(() => rmSync(scratch, { recursive: true, force: true }));

let count = 0;
/** A fresh repository with one commit; `readme` says what README.md starts as. */
const repo = (readme: 'tracked' | 'none' = 'tracked') => {
  const dir = join(scratch, String(count++));
  mkdirSync(dir);
  const git = (...args: string[]) => {
    const r = spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
    assert.equal(r.status, 0, `git ${args.join(' ')}: ${r.stderr}`);
  };
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  writeFileSync(join(dir, 'a.txt'), 'a\n');
  if (readme === 'tracked') writeFileSync(join(dir, 'README.md'), '# A\n');
  git('add', '-A');
  git('commit', '-q', '-m', 'chore: initial');
  return { dir, git };
};

const verdict = (dir: string) => {
  const r = spawnSync('sh', ['-c', recipe], { cwd: dir, encoding: 'utf8' });
  return { status: r.status, out: r.stdout.trim() };
};

const holds = (dir: string, why: RegExp) => {
  const v = verdict(dir);
  assert.notEqual(v.status, 0, `it must hold, but said: ${v.out}`);
  assert.match(v.out, /^hold: /, 'a hold says so on its first line');
  assert.match(v.out, why);
};

describe('an unattended README write proceeds only where git can restore it', () => {
  it('a clean, tracked README proceeds', () => {
    const { dir } = repo();
    const v = verdict(dir);
    assert.equal(v.status, 0, v.out);
    assert.equal(v.out, 'restorable');
  });

  it('an untracked README holds, even where status hides untracked files', () => {
    const { dir, git } = repo('none');
    git('config', 'status.showUntrackedFiles', 'no');
    writeFileSync(join(dir, 'README.md'), '# mine, never committed\n');
    holds(dir, /not tracked/);
  });

  it('an ignored README holds', () => {
    const { dir } = repo('none');
    writeFileSync(join(dir, '.git/info/exclude'), 'README.md\n');
    writeFileSync(join(dir, 'README.md'), '# ignored\n');
    holds(dir, /not tracked/);
  });

  it('a missing README holds', () => {
    holds(repo('none').dir, /missing/);
  });

  it('edits hidden behind skip-worktree hold', () => {
    const { dir, git } = repo();
    git('update-index', '--skip-worktree', 'README.md');
    writeFileSync(join(dir, 'README.md'), '# local edits\n');
    holds(dir, /skip-worktree|assume-unchanged/);
  });

  it('edits hidden behind assume-unchanged hold', () => {
    const { dir, git } = repo();
    git('update-index', '--assume-unchanged', 'README.md');
    writeFileSync(join(dir, 'README.md'), '# local edits\n');
    holds(dir, /skip-worktree|assume-unchanged/);
  });

  it('an unstaged change holds', () => {
    const { dir } = repo();
    writeFileSync(join(dir, 'README.md'), '# local edits\n');
    holds(dir, /working tree/);
  });

  it('a staged change holds, even with the working tree matching the index', () => {
    const { dir, git } = repo();
    writeFileSync(join(dir, 'README.md'), '# staged\n');
    git('add', 'README.md');
    holds(dir, /staged/);
  });

  it('a draft a clean filter keeps out of the commit holds', () => {
    // Both diffs compare the *cleaned* working file with the index, so they pass while the
    // working file holds bytes no commit has: restoring would give back only the 4-byte line.
    const { dir, git } = repo('none');
    git('config', 'filter.nodraft.clean', "sed '/^DRAFT/d'");
    writeFileSync(join(dir, '.gitattributes'), 'README.md filter=nodraft\n');
    writeFileSync(join(dir, 'README.md'), '# A\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'chore: readme');
    writeFileSync(
      join(dir, 'README.md'),
      '# A\nDRAFT: a line the clean filter drops\n'
    );
    holds(dir, /byte for byte/);
  });

  it('a filter whose checkout fails holds', () => {
    const { dir, git } = repo('none');
    git('config', 'filter.broken.clean', 'cat');
    git('config', 'filter.broken.smudge', 'false');
    git('config', 'filter.broken.required', 'true');
    writeFileSync(join(dir, '.gitattributes'), 'README.md filter=broken\n');
    writeFileSync(join(dir, 'README.md'), '');
    git('add', '-A');
    git('commit', '-q', '-m', 'chore: readme');
    holds(dir, /byte for byte|could not/);
  });

  it('a clean, tracked README behind a filter that round-trips proceeds', () => {
    const { dir, git } = repo('none');
    git('config', 'filter.same.clean', 'cat');
    git('config', 'filter.same.smudge', 'cat');
    writeFileSync(join(dir, '.gitattributes'), 'README.md filter=same\n');
    writeFileSync(join(dir, 'README.md'), '# A\n');
    git('add', '-A');
    git('commit', '-q', '-m', 'chore: readme');
    const v = verdict(dir);
    assert.equal(v.status, 0, v.out);
    assert.equal(v.out, 'restorable');
  });

  it('a tracked symlink holds', () => {
    const { dir, git } = repo('none');
    symlinkSync('a.txt', join(dir, 'README.md'));
    git('add', 'README.md');
    git('commit', '-q', '-m', 'chore: link');
    holds(dir, /regular file/);
  });

  it('a check that cannot run holds instead of passing', () => {
    const dir = join(scratch, 'not-a-repo');
    mkdirSync(dir);
    writeFileSync(join(dir, 'README.md'), '# outside any repository\n');
    holds(dir, /git/);
  });
});
