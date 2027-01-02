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
    /** A commit on a branch of the remote that rewrites this note. */
    repark: (branch: string, file: string, note: string) => {
      git(remote, 'checkout', '-q', branch);
      writeFileSync(join(remote, '.agents/handoffs', file), note);
      git(remote, 'add', '-A');
      git(remote, 'commit', '-qm', 'park again');
      git(remote, 'checkout', '-q', 'main');
    },
    head: () => run(work, 'git', ['rev-parse', 'HEAD']).stdout.trim(),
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
      const said = done.stdout + done.stderr;
      return { status: done.status, said, on: on.stdout.trim() };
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

  it('on the local branch where there is one, and nowhere else on a failure', () => {
    const c = clone({ 'feat/auth': ['0003-auth.md'] });
    c.git('branch', 'feat/auth');
    const done = c.resume('feat/auth');
    assert.deepEqual([done.status, done.on], [0, 'feat/auth'], done.said);
    c.git('checkout', '-q', 'main');
    const gone = c.resume('feat/none');
    assert.notEqual(gone.status, 0);
    assert.equal(gone.on, 'main');
  });

  describe('with a local copy from an earlier session', () => {
    const note = '.agents/handoffs/0003-auth.md';
    const resumed = () => {
      const c = clone({ 'feat/auth': ['0003-auth.md'] });
      c.git('config', 'user.name', 't');
      c.git('config', 'user.email', 't@example.invalid');
      c.git('config', 'commit.gpgsign', 'false');
      assert.equal(c.resume('feat/auth').status, 0);
      return { ...c, read: () => readFileSync(join(c.work, note), 'utf8') };
    };

    /** The printed command, with the commit the recipe named. */
    const takeOver = (c: ReturnType<typeof resumed>, said: string) => {
      const sha = /^parked again since: ([0-9a-f]{40})$/m.exec(said)?.[1];
      assert.ok(sha, said);
      const command = /`git (merge --ff-only [^`]*)<sha>`/.exec(text)?.[1];
      assert.ok(command);
      return spawnSync('git', [...command.trim().split(' '), sha], {
        cwd: c.work,
        encoding: 'utf8'
      }).status;
    };

    it('names what was parked on it since, from the branch and from another', () => {
      const c = resumed();
      c.repark('feat/auth', '0003-auth.md', 'JSON\n');
      assert.equal(takeOver(c, c.resume('feat/auth').said), 0);
      assert.equal(c.read(), 'JSON\n');
      c.git('checkout', '-q', 'main');
      c.repark('feat/auth', '0003-auth.md', 'XML\n');
      const done = c.resume('feat/auth');
      assert.deepEqual([done.status, done.on], [0, 'feat/auth'], done.said);
      assert.equal(c.read(), 'JSON\n');
      assert.equal(takeOver(c, done.said), 0);
      assert.equal(c.read(), 'XML\n');
    });

    it('keeps a diverged branch and an ignored file the newer work would replace', () => {
      const diverged = resumed();
      diverged.repark('feat/auth', '0003-auth.md', 'JSON\n');
      diverged.git('commit', '-q', '--allow-empty', '-m', 'mine');
      assert.notEqual(takeOver(diverged, diverged.resume('feat/auth').said), 0);
      assert.equal(diverged.read(), '---\n');

      const ignored = resumed();
      writeFileSync(join(ignored.work, '.git/info/exclude'), '0004-mine.md\n');
      const own = join(ignored.work, '.agents/handoffs/0004-mine.md');
      writeFileSync(own, 'mine\n');
      ignored.repark('feat/auth', '0004-mine.md', 'theirs\n');
      assert.notEqual(takeOver(ignored, ignored.resume('feat/auth').said), 0);
      assert.equal(readFileSync(own, 'utf8'), 'mine\n');
    });

    it('asks the remote the branch is published on, not a fork of the same branch', () => {
      const c = resumed();
      c.git('remote', 'rename', 'origin', 'upstream');
      c.git('config', 'branch.feat/auth.remote', 'upstream');
      c.git('config', 'branch.feat/auth.merge', 'refs/heads/feat/auth');
      const fork = join(c.work, '../fork');
      c.git('clone', '-q', '--bare', '.', fork);
      c.git('remote', 'add', 'origin', fork);
      c.git('commit', '-q', '--allow-empty', '-m', 'of the fork');
      c.git('push', '-q', 'origin', 'feat/auth');
      c.git('reset', '-q', '--hard', 'HEAD~1');
      assert.doesNotMatch(c.resume('feat/auth').said, /parked again/);
      c.repark('feat/auth', '0003-auth.md', 'JSON\n');
      const { said } = c.resume('feat/auth');
      assert.equal(takeOver(c, said), 0);
      assert.equal(c.read(), 'JSON\n');
      // Published on the fork instead, by its own setting.
      c.git('push', '-qf', 'origin', 'feat/auth');
      c.git('config', 'remote.pushDefault', 'origin');
      c.repark('feat/auth', '0003-auth.md', 'XML\n');
      assert.doesNotMatch(c.resume('feat/auth').said, /parked again/);
    });

    it('reads a sole remote of another name too', () => {
      const c = resumed();
      c.git('remote', 'rename', 'origin', 'team');
      c.repark('feat/auth', '0003-auth.md', 'JSON\n');
      assert.equal(takeOver(c, c.resume('feat/auth').said), 0);
    });

    it('goes on where the remote holds nothing newer, a dirty tree included', () => {
      const c = resumed();
      c.git('commit', '-q', '--allow-empty', '-m', 'mine');
      writeFileSync(join(c.work, 'sub/a'), 'mine\n');
      const before = c.head();
      const quiet = () => {
        const done = c.resume('feat/auth');
        assert.equal(done.status, 0);
        assert.doesNotMatch(done.said, /parked again/);
      };
      quiet();
      c.remote('branch', '-D', 'feat/auth');
      quiet();
      assert.equal(c.head(), before);
    });

    it('is not measured against the base it was cut from and still tracks', () => {
      const c = resumed();
      c.git('branch', '-q', '--set-upstream-to=origin/main', 'feat/auth');
      c.remote('commit', '-q', '--allow-empty', '-m', 'base moved');
      c.repark('feat/auth', '0003-auth.md', 'JSON\n');
      const done = c.resume('feat/auth');
      assert.deepEqual([done.status, done.on], [0, 'feat/auth'], done.said);
      assert.equal(takeOver(c, done.said), 0);
      assert.equal(c.read(), 'JSON\n');
    });
  });

  it('keeps an ignored file the branch would replace, and stays where it was', () => {
    const c = clone({ 'feat/auth': ['0003-auth.md'] });
    writeFileSync(join(c.work, '.git/info/exclude'), '.agents/\n');
    const own = join(c.work, '.agents/handoffs/0003-auth.md');
    const refused = () => {
      mkdirSync(join(c.work, '.agents/handoffs'), { recursive: true });
      writeFileSync(own, 'mine\n');
      const done = c.resume('feat/auth');
      assert.notEqual(done.status, 0);
      assert.equal(done.on, 'main');
      assert.match(done.said, /\.agents\/handoffs\/0003-auth\.md/);
      assert.equal(readFileSync(own, 'utf8'), 'mine\n');
    };
    refused();
    // The same with a local branch; a file the branch does not carry is in nobody's way.
    rmSync(own);
    writeFileSync(join(c.work, '.agents/notes'), 'mine\n');
    assert.equal(c.resume('feat/auth').on, 'feat/auth');
    c.git('checkout', '-q', 'main');
    refused();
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

  it('counts a note another machine pushed, and one whose branch is gone since', () => {
    const c = clone({ 'feat/export': ['0001-export.md'] });
    c.git('config', 'fetch.prune', 'true');
    assert.equal(c.highest(), '0001');
    c.remote('branch', '-D', 'feat/export');
    assert.equal(c.highest('work/sub'), '0001');
    const named = clone({ 'feat/export': ['0001-export.md'] });
    named.git('remote', 'rename', 'origin', 'team');
    assert.equal(named.highest(), '0001');
  });

  it('counts what the clone knows where the remote cannot be read', () => {
    const c = clone({ 'feat/export': ['0001-export.md'] });
    c.git('fetch', '-q', 'origin', '+refs/heads/*:refs/remotes/origin/*');
    c.git('remote', 'set-url', 'origin', join(c.work, 'gone'));
    assert.equal(c.highest(), '0001');
    c.git('remote', 'remove', 'origin');
    assert.equal(c.highest(), '0001');
  });
});

describe('session transfer', () => {
  function next(work: string, facts: Record<string, string>) {
    const result = spawnSync('sh', ['-c', printed('handoff-route')], {
      cwd: work,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        state: 'new',
        owner: 'source',
        access: 'yes',
        request: 'context',
        effect: 'context',
        ...facts
      }
    });
    assert.equal(result.status, 0, result.stderr);
    return result.stdout.trim();
  }

  it('only offers a note for a bundled transfer, denied access or absent host', () => {
    const { work, git, head } = clone({});
    const prior = join(work, '.agents/handoffs/0001-export.md');
    mkdirSync(join(work, '.agents/handoffs'), { recursive: true });
    writeFileSync(prior, 'keep');
    writeFileSync(join(work, 'sub/a'), 'staged');
    git('add', 'sub/a');
    writeFileSync(join(work, 'sub/a'), 'working');
    writeFileSync(join(work, 'draft'), 'untracked');
    const snapshot = () => [
      head(),
      readFileSync(join(work, '.git/index')),
      spawnSync('git', ['show-ref'], { cwd: work }).stdout,
      spawnSync('git', ['status', '--porcelain', '-uall'], {
        cwd: work,
        env: { ...process.env, GIT_OPTIONAL_LOCKS: '0' }
      }).stdout,
      readFileSync(join(work, 'sub/a')),
      readFileSync(prior),
      readFileSync(join(work, 'draft'))
    ];
    const before = snapshot();
    assert.equal(next(work, { effect: 'files' }), 'offer-note');
    assert.equal(next(work, { access: 'denied' }), 'offer-note');
    assert.equal(next(work, { effect: 'unsupported' }), 'offer-note');
    assert.equal(next(work, {}), 'send-context');
    assert.deepEqual(snapshot(), before);
  });

  it('reconciles one lost move and checks the receiving checkout before continuing', () => {
    const { work, git, head } = clone({});
    const target = join(work, '../target');
    git('clone', '-q', '.', target);
    writeFileSync(join(work, 'sub/a'), 'local');
    const actions: string[] = [];
    const step = (state: string, owner: string, goal = '') => {
      const inputs =
        readFileSync(join(target, 'sub/a'), 'utf8') === 'local'
          ? 'match'
          : 'missing';
      const action = next(owner === 'source' ? work : target, {
        request: 'files',
        effect: 'files',
        state,
        owner,
        inputs,
        revision: head(),
        goal
      });
      actions.push(action);
      if (action === 'continue')
        writeFileSync(join(target, 'sub/a'), 'finished');
    };
    step('new', 'source');
    for (const state of ['proposed', 'unknown', 'accepted'])
      step(state, 'source');
    step('accepted', 'destination', 'continue');
    assert.equal(readFileSync(join(target, 'sub/a'), 'utf8'), 'a\n');
    writeFileSync(join(target, 'sub/a'), 'local');
    step('accepted', 'destination');
    step('accepted', 'destination', 'continue');
    step('completed', 'destination', 'continue');
    assert.deepEqual(actions, [
      'send-files',
      'reconcile',
      'reconcile',
      'reconcile',
      'uncertain',
      'check-goal',
      'continue',
      'reconcile'
    ]);
    assert.equal(readFileSync(join(target, 'sub/a'), 'utf8'), 'finished');
  });

  it('preserves the work when the current target already meets the goal', () => {
    const { work, head } = clone({});
    const facts = {
      state: 'accepted',
      owner: 'destination',
      revision: head(),
      inputs: 'match',
      goal: 'already satisfied'
    };
    writeFileSync(join(work, 'sub/a'), 'redundant edit');
    assert.equal(
      next(work, { ...facts, revision: '0'.repeat(40) }),
      'uncertain'
    );
    assert.equal(next(work, { ...facts, access: 'denied' }), 'uncertain');
    assert.equal(next(work, facts), 'already satisfied');
    assert.equal(readFileSync(join(work, 'sub/a'), 'utf8'), 'redundant edit');
    assert.equal(head(), facts.revision);
  });

  it('keeps an explicit note local until its commit and push are covered', () => {
    const { work, git, head, find } = clone({});
    const start = head();
    const file = '.agents/handoffs/0001-export.md';
    const note = (grant: string) => {
      const action = next(work, {
        request: 'note',
        effect: 'unsupported',
        grant
      });
      if (action === 'write-note') {
        mkdirSync(join(work, '.agents/handoffs'), { recursive: true });
        writeFileSync(join(work, file), 'Resume export');
      }
      if (action === 'commit-note' || action === 'publish-note') {
        git('add', file);
        git(
          '-c',
          'user.name=t',
          '-c',
          'user.email=t@example.invalid',
          '-c',
          'commit.gpgsign=false',
          'commit',
          '-qm',
          'note'
        );
      }
      if (action === 'publish-note')
        git('push', '-q', 'origin', 'HEAD:refs/heads/feat/export');
    };
    git('switch', '-qc', 'feat/export');
    note('');
    assert.equal(readFileSync(join(work, file), 'utf8'), 'Resume export');
    assert.equal(head(), start);
    assert.deepEqual(find().lines, []);
    assert.equal(
      next(work, { request: 'note', grant: 'commit' }),
      'commit-note'
    );
    note('commit+push');
    assert.deepEqual(find().lines, ['refs/handoff-search/feat/export:' + file]);
  });
});
