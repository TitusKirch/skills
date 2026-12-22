// Real repositories and independent CLI processes. No personal config or tracker.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const tool = join(
  ROOT,
  'skills/meta/tituskirch-skills-setup/templates/project-store.py'
);
function fixture(bare = false) {
  const temp = mkdtempDisposableSync(join(tmpdir(), 'external project '));
  const home = temp.path;
  const source = join(home, 'customer');
  const sibling = source + '.tkstack';
  const issues = join(sibling, 'issues');
  const config = join(sibling, 'config.json');
  const env = {
    PATH: process.env.PATH,
    HOME: home,
    XDG_STATE_HOME: join(home, 'state'),
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_OPTIONAL_LOCKS: '0'
  };
  const git = (cwd: string, ...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=t',
        '-c',
        'user.email=t@example.org',
        '-c',
        'commit.gpgsign=false',
        ...args
      ],
      { cwd, env, encoding: 'utf8', stdio: 'pipe' }
    ).trim();
  git(home, 'init', '-q', ...(bare ? ['--bare'] : []), '-b', 'dev', source);
  if (!bare) git(source, 'commit', '--allow-empty', '-qm', 'seed');
  git(source, 'remote', 'add', 'origin', 'https://example.org/org/source.git');
  const call = (
    cmd: string,
    data: object = {},
    cwd = source,
    overrides: Record<string, string> = {}
  ) =>
    spawnSync('python3', ['-I', tool, cmd], {
      cwd,
      env: { ...env, ...overrides },
      encoding: 'utf8',
      input: JSON.stringify(data)
    });
  const run = (
    cmd: string,
    data: object = {},
    cwd = source,
    overrides: Record<string, string> = {}
  ) => {
    const r = call(cmd, data, cwd, overrides);
    assert.equal(r.status, 0, r.stderr + ' ' + cmd);
    return JSON.parse(r.stdout);
  };
  const hold = (
    cmd: string,
    data: object = {},
    cwd = source,
    overrides: Record<string, string> = {}
  ) => {
    const r = call(cmd, data, cwd, overrides);
    assert.notEqual(r.status, 0, cmd);
    assert.match(r.stderr, /hold/i);
  };
  const choose = (selection: object = {}, cwd = source) => {
    const preview = run('preview', selection, cwd);
    return run(
      'bind',
      { ...selection, token: preview.token, operator: true },
      cwd
    );
  };
  function files() {
    mkdirSync(issues, { recursive: true });
    writeFileSync(config, '{"language":"de"}');
  }
  return {
    home,
    source,
    sibling,
    config,
    issues,
    env,
    git,
    call,
    run,
    hold,
    choose,
    files,
    [Symbol.dispose]: () => temp.remove()
  };
}

describe('external project location', () => {
  it('only discovers the main sibling and honors refusal without touching the source', () => {
    using p = fixture();
    mkdirSync(p.source + '.skills/issues', { recursive: true });
    assert.equal(p.run('status').mode, 'ordinary');
    p.files();
    const found = p.run('status');
    assert.equal(found.mode, 'unconfirmed');
    assert.equal(found.candidate, p.sibling);
    p.hold('resolve');
    p.hold('bind', { operator: true });
    const preview = p.run('preview', { config: p.config, issues: p.issues });
    assert.deepEqual(preview.config.text, '{"language":"de"}');
    assert.deepEqual(preview.issues.files, []);
    p.hold('bind', {
      token: preview.token,
      config: p.config,
      issues: p.issues
    });
    writeFileSync(p.config, '{}');
    p.hold('bind', {
      operator: true,
      token: preview.token,
      config: p.config,
      issues: p.issues
    });
    p.choose({ refuse: true });
    assert.equal(p.run('resolve').mode, 'ordinary');
    assert.equal(existsSync(join(p.issues, '.tkstack-owner')), false);
    assert.equal(p.git(p.source, 'status', '--porcelain'), '');
  });
  it('selects independently and shares one binding across linked worktrees and workers', () => {
    for (const choice of ['config', 'issues', 'both']) {
      using p = fixture();
      p.files();
      const tree = join(p.home, 'linked');
      p.git(p.source, 'worktree', 'add', '--detach', '-q', tree);
      mkdirSync(tree + '.tkstack/issues', { recursive: true });
      const selected = {
        config: choice === 'issues' ? null : p.config,
        issues: choice === 'config' ? null : p.issues
      };
      const bound = p.choose(selected, tree);
      assert.equal(bound.mode, 'external');
      assert.equal(bound.config, selected.config);
      assert.equal(bound.issues, selected.issues);
      assert.deepEqual(p.run('resolve'), p.run('resolve', {}, tree));
      const worker = {
        TITUSKIRCH_PROJECT_STATE: bound.state,
        TITUSKIRCH_PROJECT_BINDING: bound.id,
        HOME: join(p.home, 'other'),
        XDG_STATE_HOME: ''
      };
      assert.equal(
        p.run('resolve', { worker: true }, tree, worker).id,
        bound.id
      );
      p.hold('resolve', { worker: true }, tree, {
        HOME: worker.HOME,
        XDG_STATE_HOME: ''
      });
      p.hold('resolve', { worker: true }, tree, {
        ...worker,
        TITUSKIRCH_PROJECT_BINDING: 'wrong'
      });
      assert.equal(existsSync(join(p.source, '.agents')), false);
    }
  });
  it('accepts explicit custom locations including .skills and requires them for bare clones', () => {
    using p = fixture(true);
    p.files();
    assert.equal(p.run('status').mode, 'ordinary');
    p.hold('preview', {});
    const custom = p.source + '.skills';
    mkdirSync(custom);
    const file = join(custom, 'settings.yaml');
    writeFileSync(file, 'language: de\n');
    const chosen = p.choose({ config: file, issues: p.issues });
    assert.equal(chosen.config, file);
    assert.equal(chosen.issues, p.issues);
  });
  it('rejects source overlap, writable locations, redirected files and unsafe state roots', () => {
    using p = fixture();
    p.files();
    const other = join(p.home, 'linked');
    p.git(p.source, 'worktree', 'add', '--detach', '-q', other);
    for (const dest of [p.source, other, join(p.source, '.git'), p.home])
      p.hold('preview', { issues: dest });
    const link = join(p.home, 'redirected');
    symlinkSync(other, link);
    p.hold('preview', { issues: link });
    chmodSync(p.issues, 0o777);
    p.hold('preview', { issues: p.issues });
    chmodSync(p.issues, 0o700);
    const hidden = join(p.source, 'customer.json');
    writeFileSync(hidden, '{}');
    symlinkSync(hidden, join(p.home, 'alias'));
    p.hold('preview', { config: join(p.home, 'alias') });
    p.hold('preview', { config: p.config }, p.source, {
      XDG_STATE_HOME: p.source
    });
    assert.equal(existsSync(join(p.source, 'tituskirch-skills')), false);
  });
  it('pins paths, owning clone, private markers and repository identity on every read', () => {
    using p = fixture();
    p.files();
    p.choose({ config: p.config, issues: p.issues });
    const next = join(p.home, 'second');
    p.git(p.home, 'clone', '-q', p.source, next);
    p.git(
      next,
      'remote',
      'set-url',
      'origin',
      'https://example.org/org/source.git'
    );
    p.hold('preview', { issues: p.issues }, next);
    p.git(
      p.source,
      'remote',
      'set-url',
      'origin',
      'https://example.org/foreign'
    );
    p.hold('resolve');
    p.git(
      p.source,
      'remote',
      'set-url',
      'origin',
      'https://example.org/org/source.git'
    );
    const backup = p.issues + '-saved';
    renameSync(p.issues, backup);
    p.hold('resolve');
    cpSync(backup, p.issues, { recursive: true });
    p.hold('resolve');
    renameSync(p.issues, p.issues + '-copy');
    renameSync(backup, p.issues);
    assert.equal(p.run('resolve').issues, p.issues);
    writeFileSync(join(p.issues, '.tkstack-owner'), '{}');
    p.hold('resolve');
  });
  it('holds a new or changed committed alternative until an exact reconfirmation', () => {
    using p = fixture();
    p.files();
    p.choose({ config: p.config });
    const file = join(p.source, '.tituskirch-skills.json');
    writeFileSync(file, '{"language":"en"}');
    p.git(p.source, 'add', '.');
    p.git(p.source, 'commit', '-qm', 'ordinary settings');
    p.hold('resolve');
    const preview = p.run('preview', { config: p.config });
    assert.equal(preview.committed.text, '{"language":"en"}');
    p.choose({ config: p.config });
    assert.equal(p.run('resolve').config, p.config);
    writeFileSync(p.config, '{"language":"fr"}');
    p.hold('resolve');
    p.choose({ config: null });
    assert.equal(p.run('resolve').mode, 'ordinary');
    assert.equal(readFileSync(p.config, 'utf8'), '{"language":"fr"}');
  });
  it('recovers the exact confirmed store after interruption, even from a linked checkout', () => {
    using p = fixture();
    p.files();
    const linked = join(p.home, 'worker');
    p.git(p.source, 'worktree', 'add', '-q', '--detach', linked);
    const bound = p.choose({ config: p.config, issues: p.issues });
    const pending = join(bound.state, 'confirming.json');
    renameSync(join(bound.state, 'binding.json'), pending);
    p.hold('resolve');
    p.hold('recover-binding');
    const recovered = p.run('recover-binding', { operator: true }, linked);
    assert.deepEqual(recovered, bound);
    assert.equal(existsSync(pending), false);
    writeFileSync(join(p.source, '.tituskirch-skills.json'), '{}');
    p.git(p.source, 'add', '.');
    p.git(p.source, 'commit', '-qm', 'settings');
    p.hold('resolve', {}, linked);
    p.hold('resolve', {}, linked, { TITUSKIRCH_PROJECT_STATE: bound.state });
  });
});
