// The search `handoff` prints for a note that is not in the tree, the checkout of the branch
// it names and the highest id used, run as printed: the work and its note sit on whatever branch
// carried them, and another machine starts on the default one.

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

const text = readFileSync(join(ROOT, 'skills/work/handoff/SKILL.md'), 'utf8');
const printed = (name: string) =>
  text.split(`# ${name}\n`)[1]?.split('```')[0] ?? '';

const highestId =
  /```bash\n(# Highest handoff id[\s\S]*?)```/.exec(
    readFileSync(join(ROOT, 'skills/work/handoff/REFERENCE.md'), 'utf8')
  )?.[1] ?? '';

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A clone of `main` alone, its remote holding these notes by branch. */
function clone(notes: Record<string, string[]>) {
  const root = mkdtempSync(join(tmpdir(), 'handoff-'));
  dirs.push(root);
  const run = (cwd: string, command: string, args: string[]) =>
    spawnSync(command, args, { cwd, encoding: 'utf8' });
  const git = (cwd: string, ...args: string[]) => {
    const done = run(cwd, 'git', args);
    assert.equal(done.status, 0, `git ${args.join(' ')}: ${done.stderr}`);
  };
  const remote = join(root, 'remote');
  mkdirSync(remote);
  git(remote, 'init', '-q', '-b', 'main');
  git(remote, 'config', 'user.name', 't');
  git(remote, 'config', 'user.email', 't@example.invalid');
  git(remote, 'config', 'commit.gpgsign', 'false');
  mkdirSync(join(remote, 'sub'));
  writeFileSync(join(remote, 'sub/a'), 'a\n');
  git(remote, 'add', '-A');
  git(remote, 'commit', '-qm', 'init');
  for (const [branch, files] of Object.entries(notes)) {
    git(remote, 'checkout', '-qb', branch, 'main');
    mkdirSync(join(remote, '.agents/handoffs'), { recursive: true });
    for (const file of files)
      writeFileSync(join(remote, '.agents/handoffs', file), '---\n');
    git(remote, 'add', '-A');
    git(remote, 'commit', '-qm', branch);
  }
  git(remote, 'checkout', '-q', 'main');
  // A single-branch clone, whose plain fetch would never see the others.
  git(root, 'clone', '-q', '--single-branch', `file://${remote}`, 'work');
  const find = (cwd = 'work') => {
    const done = run(join(root, cwd), 'sh', ['-c', printed('remote-notes')]);
    return {
      status: done.status,
      lines: done.stdout.split('\n').filter(Boolean)
    };
  };
  const work = join(root, 'work');
  return {
    find,
    work,
    remote: (...args: string[]) => git(remote, ...args),
    git: (...args: string[]) => git(work, ...args),
    highest: (cwd = 'work') =>
      run(join(root, cwd), 'sh', ['-c', highestId]).stdout.trim(),
    /** The branch the work is on after the printed checkout, and what that said. */
    resume: (branch: string) => {
      const done = run(work, 'sh', [
        '-c',
        `branch='${branch}'\n${printed('resume-branch')}`
      ]);
      const on = run(work, 'git', ['symbolic-ref', '--short', 'HEAD']);
      return { status: done.status, said: done.stderr, on: on.stdout.trim() };
    }
  };
}

describe('a note that is not in the tree is looked for on every branch of the remote', () => {
  it('finds it on a feature branch and on a handoff branch, from anywhere in the repo', () => {
    const { find } = clone({
      'feat/auth': ['0003-auth.md'],
      'handoff/0004-flaky': ['0004-flaky.md']
    });
    const found = {
      status: 0,
      lines: [
        'refs/handoff-search/feat/auth:.agents/handoffs/0003-auth.md',
        'refs/handoff-search/handoff/0004-flaky:.agents/handoffs/0004-flaky.md'
      ]
    };
    assert.deepEqual(find(), found);
    assert.deepEqual(find('work/sub'), found);
  });

  it('none is exit 1, and a remote that cannot be read is not none', () => {
    assert.deepEqual(clone({}).find(), { status: 1, lines: [] });
    const c = clone({ 'feat/auth': ['0003-auth.md'] });
    c.git('remote', 'set-url', 'origin', join(c.work, 'gone'));
    const failed = c.find();
    assert.deepEqual(failed.lines, []);
    assert.ok((failed.status ?? 0) > 1, `exit ${failed.status}`);
    // A fetch that ends 1, as one refused a single ref does.
    const partly = clone({ 'feat/auth': ['0003-auth.md'] });
    partly.git('update-ref', 'refs/handoff-search/feat', 'HEAD');
    writeFileSync(join(partly.work, '.git/refs/handoff-search/feat.lock'), '');
    const refused = partly.find();
    assert.deepEqual(refused.lines, []);
    assert.ok((refused.status ?? 0) > 1, `exit ${refused.status}`);
  });

  it('a branch deleted on the remote is no handoff, also where another took its name over', () => {
    const c = clone({ 'feat/auth': ['0003-auth.md'] });
    assert.equal(c.find().status, 0);
    c.remote('branch', '-m', 'feat/auth', 'feat/auth/new');
    assert.deepEqual(c.find(), {
      status: 0,
      lines: ['refs/handoff-search/feat/auth/new:.agents/handoffs/0003-auth.md']
    });
    c.remote('branch', '-D', 'feat/auth/new');
    assert.deepEqual(c.find(), { status: 1, lines: [] });
  });

  it('leaves the refs the next id is read from', () => {
    const c = clone({ 'feat/auth': ['0003-auth.md'] });
    c.git('fetch', '-q', 'origin', '+refs/heads/*:refs/remotes/origin/*');
    c.remote('branch', '-D', 'feat/auth');
    assert.deepEqual(c.find(), { status: 1, lines: [] });
    c.git('rev-parse', '--verify', '-q', 'refs/remotes/origin/feat/auth');
  });
});

describe('resuming ends on the branch the note names', () => {
  it('in a single-branch clone that never had it', () => {
    const c = clone({ 'feat/auth': ['0003-auth.md'] });
    const done = c.resume('feat/auth');
    assert.deepEqual([done.status, done.on], [0, 'feat/auth'], done.said);
    assert.ok(readFileSync(join(c.work, '.agents/handoffs/0003-auth.md')));
  });

  it('on the local branch as it is where there is one, and nowhere else on a failure', () => {
    const c = clone({ 'feat/auth': ['0003-auth.md'] });
    c.git('branch', 'feat/auth');
    const done = c.resume('feat/auth');
    assert.deepEqual([done.status, done.on], [0, 'feat/auth'], done.said);
    c.git('checkout', '-q', 'main');
    const gone = c.resume('feat/none');
    assert.notEqual(gone.status, 0);
    assert.equal(gone.on, 'main');
  });

  it('on the local branch of a clone whose remote has another name', () => {
    const c = clone({ 'feat/auth': ['0003-auth.md'] });
    c.git('branch', 'feat/auth');
    c.git('remote', 'rename', 'origin', 'upstream');
    const done = c.resume('feat/auth');
    assert.deepEqual([done.status, done.on], [0, 'feat/auth'], done.said);
  });

  it('in the checkout as it is for a local note, which names no branch', () => {
    const c = clone({});
    c.git('checkout', '-qb', 'wip');
    const done = c.resume('');
    assert.deepEqual([done.status, done.on], [0, 'wip'], done.said);
  });
});

describe('the highest id is the repository’s, wherever the session stands', () => {
  it('a deleted note and an uncommitted one both count from a subdirectory', () => {
    const c = clone({});
    const notes = join(c.work, '.agents/handoffs');
    c.git('config', 'user.name', 't');
    c.git('config', 'user.email', 't@example.invalid');
    c.git('config', 'commit.gpgsign', 'false');
    const both = () => [c.highest(), c.highest('work/sub')];
    assert.deepEqual(both(), ['', '']);
    mkdirSync(notes, { recursive: true });
    writeFileSync(join(notes, '0001-export.md'), '---\n');
    assert.deepEqual(both(), ['0001', '0001']);
    writeFileSync(join(notes, '0002-import.md'), '---\n');
    c.git('add', '-A');
    c.git('commit', '-qm', 'notes');
    c.git('rm', '-q', '.agents/handoffs/0002-import.md');
    c.git('commit', '-qm', 'done');
    assert.deepEqual(both(), ['0002', '0002']);
  });
});
