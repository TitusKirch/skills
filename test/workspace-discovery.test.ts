import assert from 'node:assert/strict';
import { test } from 'node:test';
import { execFileSync } from 'node:child_process';
import { mkdirSync, renameSync, symlinkSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { world } from './fixtures/workspace.ts';

test('a complete local Forgemap read is the only inventory, including an empty selection', () => {
  using w = world();
  const hidden = join(w.cwd, 'not-in-the-map');
  mkdirSync(hidden);
  const read = (source: object) => w.call('scan', { source });
  assert.deepEqual(
    read(w.source).candidates.map((c: { repo: string }) => c.repo),
    ['github:team/work']
  );
  assert.deepEqual(
    read({ ...w.source, listing: { ...w.list(), rows: [] } }).candidates,
    []
  );
  for (const listing of [
    w.list(1),
    { ...w.list(), complete: false },
    { status: 0, complete: true, rows: 'not JSON' },
    { ...w.list(), rows: [{ repo: 'damaged' }] }
  ]) {
    assert.match(
      w.call('scan', { source: { ...w.source, listing } }, false),
      /Forgemap/
    );
  }
  const path = w.rows[0]!.localPath;
  const unknown = read({
    ...w.source,
    listing: { ...w.list(), rows: [{ ...w.rows[0], localPath: null }] }
  });
  assert.equal(unknown.candidates.length, 0);
  assert.match(unknown.excluded[0].reason, /path/);
  const frozen = read({
    ...w.source,
    tags: { [path]: { status: 0, path, frozen: true } }
  });
  assert.equal(frozen.candidates.length, 0);
  assert.match(frozen.excluded[0].reason, /frozen/);
  const alias = join(w.cwd, 'alias');
  symlinkSync(path, alias);
  const row = (localPath: string) => ({ ...w.rows[0], localPath });
  const outside = join(w.home, 'elsewhere');
  const temp = join(w.cwd, 'app.tkstack');
  const linked = join(w.cwd, 'trees', 'link');
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: path, env: w.env });
  git(
    '-c',
    'user.name=A',
    '-c',
    'user.email=a@example.invalid',
    'commit',
    '-qm',
    'seed',
    '--allow-empty'
  );
  git('worktree', 'add', '-q', '--detach', linked);
  const excluded = read({
    ...w.source,
    listing: { ...w.list(), rows: [alias, temp, outside, linked].map(row) }
  });
  assert.equal(excluded.candidates.length, 0);
  assert.equal(excluded.excluded.length, 3);
  assert.ok(!JSON.stringify(excluded).includes(outside));
  const child = join(path, 'child');
  git(
    '-c',
    'protocol.file.allow=always',
    'submodule',
    'add',
    '-q',
    '--',
    path,
    child
  );
  execFileSync(
    'git',
    ['remote', 'set-url', 'origin', 'git@github.com:team/work.git'],
    { cwd: child, env: w.env }
  );
  const visible = (name: string, role: string) =>
    read({
      ...w.source,
      listing: { ...w.list(), rows: [row(name)] },
      tags: { [name]: { status: 0, path: name, frozen: false, role } }
    });
  assert.match(visible(child, 'main').excluded[0].reason, /main clone/);
  assert.match(visible(linked, 'main').excluded[0].reason, /main clone/);
  assert.match(visible(path, 'temporary').excluded[0].reason, /role/);
  git('remote', 'set-url', 'origin', 'git@github.com:else/work.git');
  assert.equal(read(w.source).candidates.length, 0);
  w.call('preview', w.preview, false);
});

test('origin is a verified remote URL and fetch rewrites cannot redirect it', () => {
  using w = world();
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd: w.rows[0]!.localPath, env: w.env });
  const count = () => w.call('scan', { source: w.source }).candidates.length;
  for (const origin of [
    'github.com/team/work.git',
    'https://github.com:team/work.git',
    'file:///team/work'
  ]) {
    git('remote', 'set-url', 'origin', origin);
    assert.equal(count(), 0, origin);
  }
  for (const origin of [
    'ssh://git@github.com:22/team/work',
    'https://github.com/team/work.git'
  ]) {
    git('remote', 'set-url', 'origin', origin);
    assert.equal(count(), 1, origin);
  }
  git('config', 'url.https://else.invalid/.insteadOf', 'https://github.com/');
  assert.equal(count(), 0);
});
test('loss of provider, CLI, or configuration blocks starts without losing the run', () => {
  using w = world();
  const auth = w.confirm();
  const dispatch = w.dispatch(auth);
  const reject = (over: object) =>
    w.call('begin', { ...dispatch, source: { ...w.source, ...over } }, false);
  reject({ listing: w.list(2) });
  reject({ config: '' });
  reject({ plan: '' });
  const cli = join(w.bin, 'forgemap');
  renameSync(cli, cli + '.old');
  reject({});
  renameSync(cli + '.old', cli);
  writeFileSync(w.provider, 'changed');
  reject({});
  assert.equal(w.call('status', auth).intent, null);
});
