// Real repositories and independent CLI processes. No personal config or tracker.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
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

type Box = ReturnType<typeof fixture>;
const lock = join(ROOT, 'scripts/worklock.sh');
const acquire = (p: Box, run = 'store-run') => {
  const cmd = (verb: string) =>
    execFileSync('sh', [lock, verb, 'store', run], {
      cwd: p.source,
      env: p.env,
      encoding: 'utf8',
      stdio: 'pipe'
    });
  assert.match(cmd('acquire'), /acquired/);
  return { run, [Symbol.dispose]: () => cmd('release') };
};
function bound(p: Box) {
  p.files();
  const { id } = p.choose({ issues: p.issues });
  return { binding: id, run: 'store-run' };
}
const example = {
  slug: 'example',
  title: "A: user's example",
  body: "Plan\n\nstate: 'approved'\n",
  operator: true
};
function parallel(p: Box, cmd: string, data: object) {
  return new Promise<{ status: number | null; out: string; err: string }>(
    (resolve, reject) => {
      const child = spawn('python3', ['-I', tool, cmd], {
        env: p.env,
        cwd: p.source
      });
      let out = '',
        err = '';
      child.stdout.on('data', (buf) => (out += buf));
      child.stderr.on('data', (buf) => (err += buf));
      child.on('error', reject);
      child.on('close', (status) => resolve({ status, out, err }));
      child.stdin.end(JSON.stringify(data));
    }
  );
}

// Terminate the whole process between durable writes without adding a test mode to the CLI.
function interrupt(p: Box, n: number, cmd: string, data: object) {
  const r = spawnSync(
    'python3',
    [
      '-I',
      '-c',
      `
import json,os,runpy,sys
module=runpy.run_path(sys.argv[1])
save_file=module["atomic"]
def stop(*args,**kwargs):
    global count
    save_file(*args,**kwargs)
    count-=1
    if not count: os._exit(86)
count=int(sys.argv[2])
save_file.__globals__["atomic"]=stop
module["Project"]().run(sys.argv[3],json.load(sys.stdin))
`,
      tool,
      String(n),
      cmd
    ],
    { cwd: p.source, env: p.env, input: JSON.stringify(data), encoding: 'utf8' }
  );
  assert.equal(r.status, 86, r.stderr);
}
describe('external store journal', () => {
  it('requires the real short lock and binding before a create', () => {
    using p = fixture();
    const meta = bound(p);
    const request = { ...meta, ...example };
    p.hold('create', request);
    using _ = acquire(p);
    p.hold('create', { ...request, run: 'other' });
    p.hold('create', { ...request, binding: 'other' });
    p.hold('create', { ...request, slug: '../x' });
    p.hold('create', { ...request, operator: false });
    assert.deepEqual(p.run('list').issues, []);
  });
  it('allocates under contention and wins a hold exactly once', async () => {
    using p = fixture();
    const meta = bound(p);
    using _ = acquire(p);
    const requests = await Promise.all(
      [0, 1, 2].map(() => parallel(p, 'create', { ...meta, ...example }))
    );
    for (const result of requests) assert.equal(result.status, 0, result.err);
    assert.deepEqual(
      requests.map((r) => JSON.parse(r.out).number).sort(),
      [1, 2, 3]
    );
    const old = p.run('read', { number: 2 });
    const action = {
      ...meta,
      number: 2,
      operator: true,
      expected: old.hash,
      held: true
    };
    p.hold('hold', { ...action, operator: false });
    const holds = await Promise.all(
      [0, 1].map(() => parallel(p, 'hold', action))
    );
    assert.deepEqual(holds.map((r) => r.status).sort(), [0, 1]);
    const current = p.run('read', { number: 2 });
    assert.equal(current.held, true);
    assert.equal(current.state, null);
    assert.equal(current.body, example.body);
    assert.equal(current.revision, old.revision);
    p.hold('hold', { ...action, held: false });
    assert.equal(
      p.run('hold', { ...action, expected: current.hash, held: false }).held,
      false
    );
    assert.equal(p.run('history').entries.length, 5);
  });
  it('settles every interrupted write once, preserving prior contents and drafts', () => {
    using p = fixture();
    const meta = bound(p);
    using _ = acquire(p);
    const { number } = p.run('create', { ...meta, ...example });
    const file = join(p.issues, '0001-example.md');
    writeFileSync(join(p.issues, '.draft'), 'unfinished');
    for (let n = 1; n <= 5; n++) {
      const before = p.run('read', { number });
      const prior = readFileSync(file, 'utf8');
      interrupt(p, n, 'hold', {
        ...meta,
        expected: before.hash,
        number,
        operator: true,
        held: !before.held
      });
      if (n < 5) p.hold('list');
      p.run('recover', meta);
      const after = p.run('read', { number });
      assert.equal(after.held, n >= 3 ? !before.held : before.held);
      const log = p.run('history');
      const entry = log.entries.at(-1);
      assert.equal(entry.outcome, n >= 3 ? 'complete' : 'not-applied');
      assert.equal(entry.prior, prior);
      assert.equal(entry.before, before.hash);
      assert.equal(entry.seq, n + 1);
      assert.equal(entry.run, meta.run);
      p.run('recover', meta);
      assert.deepEqual(p.run('history'), log);
      assert.equal(
        readFileSync(join(p.issues, '.draft'), 'utf8'),
        'unfinished'
      );
    }
  });
  it('keeps outside edits while reconciling and rejects restored or missing history', () => {
    using p = fixture();
    const meta = bound(p);
    using _ = acquire(p);
    const journal = join(p.issues, '.tkstack-journal');
    const empty = readFileSync(journal);
    const { hash } = p.run('create', { ...meta, ...example });
    const active = readFileSync(journal);
    writeFileSync(journal, empty);
    p.hold('history');
    p.hold('create', { ...meta, ...example });
    renameSync(journal, journal + '.kept');
    p.hold('resolve');
    writeFileSync(journal, active, { mode: 0o600 });
    interrupt(p, 2, 'hold', {
      ...meta,
      operator: true,
      number: 1,
      held: true,
      expected: hash
    });
    const file = join(p.issues, '0001-example.md');
    const prior = readFileSync(file, 'utf8');
    writeFileSync(file, prior + 'Editor version\n');
    p.hold('recover', meta);
    assert.equal(readFileSync(file, 'utf8'), prior + 'Editor version\n');
    assert.equal(
      JSON.parse(readFileSync(journal, 'utf8')).entries.at(-1).prior,
      prior
    );
    writeFileSync(file, prior);
    p.run('recover', meta);
    assert.equal(p.run('read', { number: 1 }).held, false);
  });
});

function host(p: Box) {
  const bin = join(p.home, 'bin');
  mkdirSync(bin);
  p.env.PATH = bin + ':' + p.env.PATH;
  const set = (id: number) => {
    const data = {
      id,
      fork: false,
      full_name: 'org/source',
      html_url: 'https://example.org/org/source',
      clone_url: 'https://example.org/org/source.git',
      ssh_url: 'git@example.org:org/source.git'
    };
    writeFileSync(
      join(bin, 'gh'),
      `#!/bin/sh
case "$*" in
'auth status --hostname example.org') exit 0 ;;
'api repos/org/source --hostname example.org') echo '${JSON.stringify(data)}' ;;
*) exit 1 ;;
esac
`,
      { mode: 0o700 }
    );
  };
  set(53);
  writeFileSync(join(bin, 'glab'), '#!/bin/sh\nexit 1\n', { mode: 0o700 });
  p.git(p.source, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
  const role = { provider: 'github', remote: 'origin' };
  return { set, destination: { base: 'dev', fetch: role, push: role } };
}

function act(p: Box, request: object) {
  const plan = p.run('plan', request);
  return p.run('authorize', { ...request, operator: true, token: plan.token });
}

describe('external authority', () => {
  it('distinguishes location, adoption and explicit approval on a private Git store', () => {
    using p = fixture();
    const { set, destination } = host(p);
    p.files();
    const path = join(p.issues, '0001-existing.md');
    const found =
      "---\nnumber: 1\ntitle: 'Discuss issue'\nstate: 'approved'\nblockedBy: [2]\nparent: null\n---\n> Quoted words\n";
    writeFileSync(path, found);
    p.git(p.issues, 'init', '-q');
    p.git(p.issues, 'add', '.');
    p.git(p.issues, 'commit', '-qm', 'private file');
    const prior = p.git(p.issues, 'rev-parse', 'HEAD');
    const { id: binding } = p.choose({ issues: p.issues });
    const meta = {
      binding,
      run: 'store-run',
      number: 1,
      expected: p.run('read', { number: 1 }).hash
    };
    using _ = acquire(p);
    assert.equal(p.run('list').issues[0].adopted, false);
    const target = { ...meta, destination, action: 'approve' };
    p.hold('check', { ...meta, destination });
    p.hold('plan', target);
    const adopt = { ...meta, action: 'adopt' };
    const display = p.run('plan', adopt);
    assert.match(display.issue.body, /Quoted words/);
    p.hold('authorize', { ...adopt, token: display.token });
    act(p, adopt);
    assert.equal(p.run('read', { number: 1 }).adopted, true);
    p.hold('check', target);
    const preview = p.run('plan', target);
    set(94);
    p.hold('authorize', { ...target, token: preview.token, operator: true });
    set(53);
    act(p, target);
    assert.equal(p.run('check', target).approved, true);
    set(94);
    p.hold('check', target);
    set(53);
    const changed = found.replace('[2]', '[3]');
    writeFileSync(path, changed);
    assert.equal(p.run('read', { number: 1 }).adopted, false);
    p.hold('check', { ...target, expected: p.run('read', { number: 1 }).hash });
    writeFileSync(path, found);
    p.hold('check', target);
    assert.equal(p.git(p.issues, 'rev-parse', 'HEAD'), prior);
    assert.equal(p.git(p.issues, 'diff', '--cached', '--name-only'), '');
  });
  it('binds a combined decision to the displayed revision and never to a held issue', () => {
    using p = fixture();
    const { destination } = host(p);
    const meta = bound(p);
    using _ = acquire(p);
    const doc = p.run('create', { ...meta, ...example });
    assert.equal(doc.adopted, true);
    const target = { ...meta, destination, number: 1 };
    p.hold('check', { ...target, expected: doc.hash });
    const intent = { ...target, expected: doc.hash, action: 'adopt-approve' };
    const old = p.run('plan', intent);
    const held = p.run('hold', { ...intent, operator: true, held: true });
    p.hold('authorize', {
      ...intent,
      expected: held.hash,
      token: old.token,
      operator: true
    });
    const unheld = p.run('hold', {
      ...intent,
      expected: held.hash,
      operator: true,
      held: false
    });
    assert.equal(unheld.adopted, true);
    const approved = act(p, { ...intent, expected: unheld.hash });
    assert.equal(approved.state, 'approved');
    const checked = p.run('check', { ...target, expected: approved.hash });
    assert.equal(checked.approved, true);
    const review = p.run('hold', {
      ...target,
      expected: approved.hash,
      held: true,
      operator: true
    });
    p.hold('check', { ...target, expected: review.hash });
    const cleared = p.run('hold', {
      ...target,
      expected: review.hash,
      held: false,
      operator: true
    });
    assert.equal(
      p.run('check', { ...target, expected: cleared.hash }).approved,
      true
    );
    act(p, { ...target, expected: cleared.hash, action: 'revoke' });
    p.hold('check', { ...target, expected: cleared.hash });
    assert.doesNotMatch(
      readFileSync(join(p.issues, '.tkstack-journal'), 'utf8'),
      /binding|approval|verified_destination|example\\.org/
    );
  });
  it('requires separate revocable refinement grants and checks the pushed refusal first', () => {
    using p = fixture();
    const { destination } = host(p);
    const meta = bound(p);
    using _ = acquire(p);
    const doc = p.run('create', { ...meta, ...example });
    const target = { ...meta, destination, number: 1 };
    const proposed = {
      ...target,
      expected: doc.hash,
      body: 'Plan 2',
      mode: 'append'
    };
    p.hold('refine', proposed);
    act(p, { ...meta, action: 'grant-append' });
    p.hold('refine', { ...proposed, mode: 'replaceBody' });
    const refined = p.run('refine', proposed);
    assert.equal(refined.state, 'awaitingApproval');
    assert.equal(refined.adopted, true);
    assert.ok(refined.body.startsWith(example.body));
    const next = { ...proposed, expected: refined.hash };
    p.hold('check', next);
    act(p, { ...meta, action: 'revoke-append' });
    p.hold('refine', next);
    act(p, { ...meta, action: 'grant-replaceBody' });
    writeFileSync(
      join(p.source, '.tituskirch-skills.json'),
      '{"work":{"refine":{"replaceBody":false}}}'
    );
    p.git(p.source, 'add', '.');
    p.git(p.source, 'commit', '-qm', 'refuse');
    p.git(p.source, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
    p.hold('refine', { ...next, mode: 'replaceBody' });
    assert.equal(p.run('read', { number: 1 }).hash, refined.hash);
  });
});
