// Real repositories and independent CLI processes. No personal config or tracker.
import assert from 'node:assert/strict';
import { execFileSync, spawn, spawnSync } from 'node:child_process';
import {
  chmodSync,
  closeSync,
  constants,
  cpSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempDisposableSync,
  openSync,
  readdirSync,
  readFileSync,
  renameSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { describe, it } from 'node:test';
import {
  ROOT,
  checkoutRuntime,
  copyStandalone,
  forgeIdentity,
  readWithMode
} from './helpers.ts';

const tool = join(
  ROOT,
  'skills/meta/update-tituskirch-skills/templates/project-store.py'
);

// The operation under test must have created the file itself.
function overwriteExisting(path: string, text: string) {
  const fd = openSync(
    path,
    constants.O_WRONLY | constants.O_NOFOLLOW | constants.O_TRUNC
  );
  try {
    writeFileSync(fd, text);
  } finally {
    closeSync(fd);
  }
}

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
  it('requires a new preview before restoring a declined project config', () => {
    using p = fixture();
    p.files();
    p.choose({ refuse: true });
    const selection = { config: p.config };
    const accepted = {
      ...selection,
      operator: true,
      token: p.run('preview', selection).token
    };
    p.run('bind', accepted);
    p.choose({ refuse: true });
    p.hold('bind', accepted);
    assert.equal(p.run('resolve').mode, 'ordinary');
    assert.equal(p.choose(selection).config, p.config);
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
  it('never replaces an unconfigured private issue store with the origin tracker', () => {
    using p = fixture();
    p.git(p.source, 'remote', 'set-url', 'origin', 'git@github.com:o/app.git');
    writeFileSync(
      join(p.source, '.tituskirch-skills.json'),
      '{"pr":{"base":"dev"},"triageInbox":{"comment":true}}'
    );
    p.git(p.source, 'add', '.');
    p.git(p.source, 'commit', '-qm', 'config');
    const bin = join(p.home, 'bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'gh'),
      `#!/bin/sh\n${forgeIdentity('github', ['github.com/o/app'])}\nexit 1\n`,
      { mode: 0o755 }
    );
    writeFileSync(join(bin, 'glab'), '#!/bin/sh\nexit 1\n', { mode: 0o755 });
    const run = (name: string, script: string, extra = {}) => {
      const skill = join(ROOT, 'skills', name);
      const text = readFileSync(join(skill, 'REFERENCE.md'), 'utf8');
      const snippet = (marker: string) =>
        text.slice(
          text.indexOf(`# ${marker}:begin`),
          text.indexOf(`# ${marker}:end`)
        );
      const r = spawnSync(
        'sh',
        [
          '-c',
          `resolved=$(sh "$skill/templates/resolve-config.sh") || exit 1
${script.replace(/<(.+)>/, (_, marker: string) => snippet(marker))}`
        ],
        {
          cwd: p.source,
          encoding: 'utf8',
          env: {
            ...p.env,
            ...checkoutRuntime(skill),
            ...extra,
            PATH: `${bin}:${p.env.PATH}`,
            skill
          }
        }
      );
      assert.equal(r.status, 0, r.stderr);
      return r.stdout.trim();
    };
    const selected = (extra = {}) => [
      run(
        'work/triage-inbox',
        'sh "$skill/templates/work-loop.sh" mappings resolved | jq -r .tracker',
        extra
      ),
      run('repo/review-external-pr', '<review-target>\necho "$tracker"', extra),
      run(
        'work/triage-inbox',
        `<post-approval>
destination=$(sh "$skill/templates/resolve-config.sh" --forge --remote origin --provider github) || exit 1
post_approval "$skill" "$resolved" HEAD "$destination"`,
        extra
      )
    ];
    assert.deepEqual(selected(), ['github', 'github', 'true']);
    p.files();
    const bound = p.choose({ config: null, issues: p.issues });
    assert.deepEqual(
      selected({
        TITUSKIRCH_PROJECT_TOOL: tool,
        TITUSKIRCH_PROJECT_STATE: bound.state,
        TITUSKIRCH_PROJECT_BINDING: bound.id
      }),
      ['null', 'off', 'false']
    );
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
  it('rejects a foreign 0755 ancestor even when the issue directory is ours', () => {
    using p = fixture();
    p.files();
    chmodSync(p.sibling, 0o755);
    const probe = `
import os,runpy,stat,sys
project=runpy.run_path(sys.argv[1])["Project"]()
target=project.outside(project.candidate/"issues")
original=os.stat
def foreign(path,*args,**kwargs):
    s=original(path,*args,**kwargs)
    if path!=project.candidate: return s
    fields=list(s)
    fields[stat.ST_UID]=os.geteuid()+1
    return os.stat_result(fields)
os.stat=foreign
try: project.outside(target)
except ValueError as err: assert str(err)=="unsafe parent directory"
else: raise AssertionError("accepted foreign ancestor")
`;
    execFileSync('python3', ['-I', '-c', probe, tool], {
      cwd: p.source,
      env: p.env
    });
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
  it('re-previews only the original selection if config drifts before the first intent', () => {
    using p = fixture();
    p.files();
    const selection = { config: p.config, issues: p.issues };
    const token = p.run('preview', selection).token;
    const go = { ...selection, operator: true, token };
    interrupt(p, 1, 'bind', go);
    writeFileSync(p.config + '.new', '{}');
    renameSync(p.config + '.new', p.config);
    p.hold('bind', go);
    p.hold('resolve');
    p.hold('preview', { refuse: true });
    p.hold('preview', { issues: p.issues });
    renameSync(p.issues, p.issues + '.old');
    mkdirSync(p.issues);
    p.hold('preview', selection);
    renameSync(p.issues + '.old', p.issues);
    p.hold('bind', {
      ...selection,
      token: p.run('preview', selection).token
    });
    assert.equal(p.choose(selection).issues, p.issues);
  });
  it('holds a changed config after settling either side of the confirmation switch', () => {
    for (const step of [2, 5]) {
      using p = fixture();
      p.files();
      const selection = { config: p.config, issues: p.issues };
      const token = p.run('preview', selection).token;
      interrupt(p, step, 'bind', { ...selection, operator: true, token });
      const marker = join(p.issues, '.tkstack-owner');
      if (step === 2) {
        writeFileSync(p.config + '.new', '{}');
        renameSync(p.config + '.new', p.config);
        writeFileSync(marker, '{"store":"other","binding":"other"}');
        p.hold('recover-binding', { operator: true });
        assert.equal(existsSync(join(p.issues, '.tkstack-journal')), false);
        unlinkSync(marker);
      } else {
        writeFileSync(join(p.source, '.tituskirch-skills.json'), '{}');
        p.git(p.source, 'add', '.');
        p.git(p.source, 'commit', '-qm', 'main preferences');
      }
      p.hold('preview', selection);
      p.hold('recover-binding');
      assert.deepEqual(p.run('recover-binding', { operator: true }), {
        mode: 'unconfirmed',
        reconfirm: true
      });
      p.hold('resolve');
      p.hold('bind', { ...selection, operator: true, token });
      const original = readFileSync(marker, 'utf8');
      assert.equal(p.choose(selection).id, JSON.parse(original).binding);
      assert.equal(readFileSync(marker, 'utf8'), original);
      assert.deepEqual(p.run('history').entries, []);
    }
  });
  it('recovers the exact confirmed store after interruption, even from a linked checkout', () => {
    using p = fixture();
    p.files();
    const linked = join(p.home, 'worker');
    p.git(p.source, 'worktree', 'add', '-q', '--detach', linked);
    const selection = { config: p.config, issues: p.issues };
    interrupt(p, 6, 'bind', {
      ...selection,
      token: p.run('preview', selection).token,
      operator: true
    });
    p.hold('resolve');
    p.hold('recover-binding');
    const recovered = p.run('recover-binding', { operator: true }, linked);
    assert.deepEqual(p.run('resolve'), recovered);
    assert.equal(recovered.issues, p.issues);
    assert.equal(recovered.config, p.config);
    assert.equal(existsSync(join(recovered.state, 'confirming.json')), false);
    writeFileSync(join(p.source, '.tituskirch-skills.json'), '{}');
    p.git(p.source, 'add', '.');
    p.git(p.source, 'commit', '-qm', 'settings');
    p.hold('resolve', {}, linked);
    p.hold('resolve', {}, linked, {
      TITUSKIRCH_PROJECT_STATE: recovered.state
    });
  });
});

type Box = ReturnType<typeof fixture>;
const lock = join(ROOT, 'scripts/worklock.sh');
const acquire = (p: Box, run = 'store-run', name = 'store') => {
  const cmd = (verb: string) =>
    execFileSync('sh', [lock, verb, name, run, '1'], {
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

// Build older or synthetic records through the same independent receipt as a live writer.
function seedBinding(p: Box, data: object) {
  const script = `
import json,runpy,sys
project=runpy.run_path(sys.argv[1])["Project"]()
project.lock()
project.data=json.load(sys.stdin)
project.persist()
`;
  execFileSync('python3', ['-I', '-c', script, tool], {
    cwd: p.source,
    env: p.env,
    input: JSON.stringify(data)
  });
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
  it('recovers a create killed inside atomic before or immediately after publication', () => {
    // Trace the real write. A kill on the first line after publication also
    // catches the old link/unlink window, before the directory sync.
    const probe = `
import json,os,runpy,signal,sys
module=runpy.run_path(sys.argv[1])
def watch(frame,event,arg):
    if frame.f_code is not module["atomic"].__code__: return
    path=frame.f_locals["path"]
    if path.suffix!=".md": return
    if event=="line":
        if sys.argv[2]=="after":
            if path.exists(): os.kill(os.getpid(),signal.SIGKILL)
        elif any(f.stat().st_size for f in path.parent.glob(".write-*")):
            os.kill(os.getpid(),signal.SIGKILL)
    return watch
sys.settrace(watch)
module["Project"]().run("create",json.load(sys.stdin))
`;
    for (const phase of ['before', 'after']) {
      using p = fixture();
      const meta = bound(p);
      using _ = acquire(p);
      const request = { ...meta, ...example };
      const killed = spawnSync('python3', ['-I', '-c', probe, tool, phase], {
        cwd: p.source,
        env: p.env,
        input: JSON.stringify(request),
        encoding: 'utf8'
      });
      assert.equal(killed.signal, 'SIGKILL', killed.stderr);
      const file = join(p.issues, '0001-example.md');
      const applied = phase === 'after';
      assert.equal(existsSync(file), applied);
      if (applied) {
        assert.equal(statSync(file).nlink, 1);
        assert.ok(!readdirSync(p.issues).some((f) => f.startsWith('.write-')));
        // A lookalike temp is no proof that this process owns the other link.
        const foreign = join(p.issues, '.write-' + 'a'.repeat(32));
        linkSync(file, foreign);
        p.hold('recover', meta);
        assert.equal(statSync(foreign).ino, statSync(file).ino);
        unlinkSync(foreign);
      }
      const outcome = applied ? 'complete' : 'not-applied';
      assert.deepEqual(p.run('recover', meta), { outcome, seq: 1 });
      assert.equal(p.run('recover', meta).outcome, 'idle');
      const log = p.run('history').entries;
      assert.equal(log.length, 1);
      assert.equal(log[0].outcome, outcome);
      if (!applied) {
        assert.deepEqual(p.run('list').issues, []);
        assert.equal(p.run('create', request).number, 1);
      }
      const issue = p.run('read', { number: 1 });
      assert.equal(issue.hash, log[0].after);
      assert.equal(issue.adopted, true);
      assert.equal(issue.state, null);
    }
  });
  it('holds a create on collision or missing exclusive rename support', () => {
    using p = fixture();
    const probe = `
import ctypes,runpy,sys
from pathlib import Path
atomic=runpy.run_path(sys.argv[1])["atomic"]
path=Path("occupied")
path.write_bytes(b"other")
try: atomic(path,b"new",new=True)
except FileExistsError: pass
else: raise AssertionError("replaced existing file")
assert path.read_bytes()==b"other"
ctypes.CDLL=lambda *args,**kwargs: object()
path=Path("absent")
try: atomic(path,b"new",new=True)
except ValueError: pass
else: raise AssertionError("published without exclusive rename")
assert not path.exists()
`;
    execFileSync('python3', ['-I', '-c', probe, tool], {
      cwd: p.home,
      env: p.env
    });
  });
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
    // Each binding switch writes intent, binding and receipt around the
    // journal intent, issue replacement and journal completion.
    for (let n = 1; n <= 9; n++) {
      const before = p.run('read', { number });
      const prior = readFileSync(file, 'utf8');
      interrupt(p, n, 'hold', {
        ...meta,
        expected: before.hash,
        number,
        operator: true,
        held: !before.held
      });
      if (n < 7) p.hold('list');
      p.run('recover', meta);
      const after = p.run('read', { number });
      assert.equal(after.held, n >= 5 ? !before.held : before.held);
      const log = p.run('history');
      const entry = log.entries.at(-1);
      assert.equal(entry.outcome, n >= 5 ? 'complete' : 'not-applied');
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
  it('settles only the pinned issue intent across config replacement or a new committed alternative', () => {
    for (const applied of [false, true]) {
      using p = fixture();
      p.files();
      const selection = { config: p.config, issues: p.issues };
      const { id, state } = p.choose(selection);
      const meta = { binding: id, run: 'store-run' };
      const create = { ...meta, ...example };
      using _ = acquire(p);
      if (applied) {
        interrupt(p, 5, 'create', create);
        writeFileSync(p.config + '.new', '{}');
        renameSync(p.config + '.new', p.config);
      } else {
        const { hash } = p.run('create', create);
        interrupt(p, 1, 'hold', {
          ...meta,
          number: 1,
          operator: true,
          expected: hash,
          held: true
        });
        writeFileSync(join(p.source, '.tituskirch-skills.json'), '{}');
        p.git(p.source, 'add', '.');
        p.git(p.source, 'commit', '-qm', 'new committed alternative');
      }
      const file = join(p.issues, '0001-example.md');
      const original = readFileSync(file);
      p.hold('preview', selection);
      p.hold('recover', { ...meta, run: 'wrong' });
      p.hold('recover', { ...meta, binding: 'wrong' });
      p.hold('recover', meta, p.source, {
        TITUSKIRCH_PROJECT_STATE: state,
        TITUSKIRCH_PROJECT_BINDING: 'wrong'
      });
      for (const name of ['.tkstack-owner', '.tkstack-journal']) {
        const path = join(p.issues, name);
        const saved = readFileSync(path, 'utf8');
        const other = JSON.parse(saved);
        if (other.entries) other.entries.at(-1).claim = 'other';
        else other.binding = 'other';
        writeFileSync(path, JSON.stringify(other));
        p.hold('recover', meta);
        writeFileSync(path, saved);
      }
      const outcome = applied ? 'complete' : 'not-applied';
      const seq = applied ? 1 : 2;
      assert.deepEqual(p.run('recover', meta), { outcome, seq });
      assert.deepEqual(readFileSync(file), original);
      p.hold('resolve');
      p.hold('create', create);
      p.hold('plan', { action: 'grant-append' });
      assert.equal(p.choose(selection).id, id);
      assert.equal(p.run('recover', meta).outcome, 'idle');
      const log = p.run('history').entries;
      assert.equal(log.length, seq);
      assert.equal(log.at(-1).outcome, outcome);
      const doc = p.run('read', { number: 1 });
      assert.equal(doc.held, false);
      assert.equal(doc.adopted, true);
      assert.equal(doc.state, null);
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
    interrupt(p, 4, 'hold', {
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
  for (const [action, revoke] of [
    ['grant-append', 'revoke-append'],
    ['grant-replaceBody', 'revoke-replaceBody'],
    ['adopt-approve', 'revoke']
  ]) {
    it(`rejects a stale confirmation of ${action} after revocation`, () => {
      using p = fixture();
      p.files();
      const { destination } = host(p);
      const file = join(p.issues, '0001-ready.md');
      writeFileSync(
        file,
        '---\nnumber: 1\ntitle: Ready\nstate: approved\n---\nReady\n'
      );
      const { id: binding, state } = p.choose({ issues: p.issues });
      using _ = acquire(p);
      const meta = { binding, run: 'store-run' };
      const doc = p.run('read', { number: 1 });
      const target =
        action === 'adopt-approve'
          ? { ...meta, number: 1, expected: doc.hash, destination }
          : meta;
      const request = { ...target, action };
      const { token } = p.run('plan', request);
      const saved = { ...request, operator: true, token };
      p.run('authorize', saved);
      act(p, { ...target, action: revoke });
      assert.equal(p.run('read', { number: 1 }).hash, doc.hash);
      const before = readFileSync(join(state, 'binding.json'));
      p.hold('authorize', saved);
      assert.deepEqual(readFileSync(join(state, 'binding.json')), before);
      assert.notEqual(p.run('plan', request).token, token);
      act(p, request);
    });
  }

  it('honors committed and pushed intake refusals beside an active external config', () => {
    using p = fixture();
    p.files();
    writeFileSync(p.config, '{"issue":{"tracker":"local"}}');
    const settings = (disabled: boolean) => {
      writeFileSync(
        join(p.source, '.tituskirch-skills.json'),
        JSON.stringify({
          issue: disabled ? false : { tracker: 'local' },
          work: { tracker: 'local' }
        })
      );
      p.git(p.source, 'add', '.');
      p.git(p.source, 'commit', '-qm', 'issue intake');
      return p.git(p.source, 'rev-parse', 'HEAD');
    };
    const refused = settings(true);
    host(p);
    const select = () => p.choose({ config: p.config, issues: p.issues });
    const create = { binding: select().id, run: 'store-run', ...example };
    using _ = acquire(p);
    p.hold('create', create);
    const enabled = settings(false);
    select();
    p.hold('create', { ...create, governing: refused });
    p.hold('create', create);
    p.hold('create', { ...create, governing: enabled });
    assert.equal(p.run('history').entries.length, 0);
    p.git(p.source, 'update-ref', 'refs/remotes/origin/dev', enabled);
    p.hold('create', { ...create, governing: refused });
    assert.equal(p.run('create', { ...create, governing: enabled }).number, 1);
  });

  it('respects disabled work and markers in private, main, caller and pushed policy', () => {
    using p = fixture();
    const { destination } = host(p);
    const ref = 'refs/remotes/origin/dev';
    const linked = join(p.home, 'linked');
    p.git(p.source, 'worktree', 'add', '-q', '--detach', linked);
    p.files();
    const select = (work: object | false) => {
      writeFileSync(p.config, JSON.stringify({ work }));
      return p.choose({ config: p.config, issues: p.issues });
    };
    const policy = (cwd: string, work: object | false) => {
      writeFileSync(
        join(cwd, '.tituskirch-skills.json'),
        JSON.stringify({ work, issue: false })
      );
      p.git(cwd, 'add', '.');
      p.git(cwd, 'commit', '-qm', 'change work policy');
      return p.git(cwd, 'rev-parse', 'HEAD');
    };
    const meta = { binding: select(false).id, run: 'store-run' };
    using _ = acquire(p);
    const labels = ['keep', 'needs triage'];
    const { hash: expected } = p.run('create', { ...meta, ...example, labels });
    const target = { ...meta, number: 1, expected, destination };
    const request = { ...target, action: 'adopt-approve' };
    const hold = { ...target, operator: true, held: true };
    p.hold('plan', request);
    p.hold('hold', hold);
    select({ labels: { hold: false, needsTriage: false } });
    p.hold('hold', hold);
    p.hold('create', {
      ...meta,
      ...example,
      labels: ['ai: hold'],
      confirmHold: true
    });
    const { token, remove } = p.run('plan', request, linked);
    assert.equal(remove, undefined);
    policy(linked, false);
    p.hold('plan', request, linked);
    p.hold('authorize', { ...request, operator: true, token }, linked);
    const refused = policy(linked, { labels: { approved: false } });
    const enabled = policy(linked, {});
    policy(p.source, false);
    select({});
    p.hold('plan', request, linked);
    policy(p.source, { labels: { needsTriage: false } });
    select({});
    p.git(p.source, 'update-ref', ref, refused);
    p.hold('plan', request, linked);
    p.git(p.source, 'update-ref', ref, enabled);
    const approved = act(p, { ...request, action: 'approve' });
    assert.deepEqual(approved.labels, labels);
    const check = { ...target, expected: approved.hash };
    assert.equal(p.run('check', check, linked).approved, true);
    p.git(p.source, 'update-ref', ref, refused);
    p.hold('check', check, linked);
    p.git(p.source, 'update-ref', ref, enabled);
    select(false);
    p.hold('check', check, linked);
    assert.equal(p.run('history').entries.length, 2);
  });

  it('checks private refinement authority before launching, claiming and publishing', () => {
    using p = fixture();
    p.files();
    const { destination, set } = host(p);
    const governing = p.git(p.source, 'rev-parse', 'HEAD');
    writeFileSync(p.config, '{"issue":{"tracker":"local"}}');
    const select = () => p.choose({ config: p.config, issues: p.issues });
    const meta = { binding: select().id, run: 'store-run' };
    using _refine = acquire(p, meta.run, 'refine:1');
    using _ = acquire(p);
    const original = p.run('create', { ...meta, ...example });
    const expected = original.hash;
    const target = { ...meta, number: 1, destination, expected };
    const claim = { ...target, from: null, to: 'refining' };
    const eligible = () => p.run('can-append', { governing });
    p.hold('transition', claim);
    assert.equal(eligible().allowed, false);
    act(p, { ...meta, action: 'grant-append' });
    p.hold('can-append', { governing: 'HEAD' });
    const policy = (work: object) => {
      writeFileSync(
        join(p.source, '.tituskirch-skills.json'),
        JSON.stringify({ work })
      );
      p.git(p.source, 'add', '.');
      p.git(p.source, 'commit', '-qm', 'policy');
      select();
    };
    for (const work of [
      { refine: { append: false } },
      { labels: { awaitingApproval: false } }
    ]) {
      policy(work);
      assert.equal(eligible().allowed, false);
      p.hold('transition', claim);
      p.hold('refine', { ...target, mode: 'append', body: 'No' });
    }
    policy({ labels: { refining: false } });
    p.hold('transition', claim);
    policy({});
    assert.deepEqual(eligible(), { binding: meta.binding, allowed: true });
    act(p, { ...meta, action: 'revoke-append' });
    p.hold('transition', claim);
    act(p, { ...meta, action: 'grant-append' });
    assert.equal(p.run('history').entries.length, 1);
    const held = p.run('transition', claim);
    const publish = {
      ...target,
      expected: held.hash,
      mode: 'append',
      body: 'No'
    };
    set(94);
    p.hold('refine', publish);
    set(53);
    policy({ labels: { refining: false } });
    p.hold('refine', publish);
    policy({});
    act(p, { ...meta, action: 'revoke-append' });
    p.hold('refine', publish);
    const released = p.run('transition', {
      ...target,
      expected: held.hash,
      from: 'refining',
      to: null
    });
    // The verified state edit can reorder frontmatter without changing the text.
    assert.deepEqual(released, { ...original, hash: released.hash });
    assert.deepEqual(p.run('read', { number: 1 }), released);
  });

  it('binds distinct API and SSH hostnames for both remote roles', () => {
    using p = fixture();
    p.git(
      p.source,
      'remote',
      'set-url',
      'origin',
      'ssh://git@ssh.example.test:2222/group/tools/kit.git'
    );
    host(p);
    writeFileSync(
      join(p.home, 'bin', 'glab'),
      `#!/bin/sh
case "$*" in
  'auth status --hostname code.example.test:8443') exit 0 ;;
  'api projects/group%2Ftools%2Fkit --hostname code.example.test:8443')
    echo '{"id":42,"path_with_namespace":"group/tools/kit","web_url":"https://code.example.test:8443/group/tools/kit","http_url_to_repo":"https://code.example.test:8443/group/tools/kit.git","ssh_url_to_repo":"ssh://git@ssh.example.test:2222/group/tools/kit.git"}' ;;
  *) exit 1 ;;
esac
`
    );
    const meta = bound(p);
    using _ = acquire(p);
    const created = p.run('create', { ...meta, ...example });
    const role = {
      provider: 'gitlab',
      remote: 'origin',
      target: 'code.example.test:8443/group/tools/kit'
    };
    const destination = { base: 'dev', fetch: role, push: role };
    const request = { ...meta, destination, number: 1, expected: created.hash };
    const approved = act(p, { ...request, action: 'approve' });
    const check = { ...request, expected: approved.hash };
    assert.equal(p.run('check', check).approved, true);
    for (const side of ['fetch', 'push']) {
      const wrong = { ...role, target: 'code.example.test:8443/group/other' };
      p.hold('check', {
        ...check,
        destination: { ...destination, [side]: wrong }
      });
    }
  });

  it('respects each refinement refusal across private, main and linked settings', () => {
    using p = fixture();
    const { destination } = host(p);
    p.files();
    const linked = join(p.home, 'linked');
    p.git(p.source, 'worktree', 'add', '--detach', '-q', linked);
    const policy = (append: boolean) =>
      JSON.stringify({ work: { refine: { append, replaceBody: !append } } });
    const select = () => p.choose({ config: p.config, issues: p.issues });
    writeFileSync(p.config, policy(false));
    const meta = { binding: select().id, run: 'store-run' };
    using _refine = acquire(p, meta.run, 'refine:1');
    using _ = acquire(p);
    const { hash: expected } = p.run('create', { ...meta, ...example });
    const request = { ...meta, destination, number: 1, expected, body: 'New' };
    const append = { ...request, mode: 'append' };
    const replace = { ...request, mode: 'replaceBody' };
    p.hold('refine', replace, linked);
    act(p, { ...meta, action: 'grant-append' });
    act(p, { ...meta, action: 'grant-replaceBody' });
    p.hold('refine', append, linked);
    writeFileSync(p.config, policy(true));
    select();
    p.hold('refine', replace);
    writeFileSync(p.config, '{}');
    const refuse = (cwd: string, value: boolean) => {
      writeFileSync(join(cwd, '.tituskirch-skills.json'), policy(value));
      p.git(cwd, 'add', '.');
      p.git(cwd, 'commit', '-qm', 'local refusal');
    };
    refuse(linked, false);
    refuse(p.source, true);
    select();
    p.hold('refine', append, linked);
    p.hold('refine', replace, linked);
    p.choose({ issues: p.issues });
    p.hold('refine', append, linked);
    p.hold('refine', replace, linked);
    assert.equal(p.run('history').entries.length, 1);
    assert.ok(p.run('refine', append).body.endsWith('New'));
  });
  it('holds rework on config or destination drift and requires approval of the new text', () => {
    using p = fixture();
    const { destination, set } = host(p);
    p.files();
    const { id } = p.choose({ config: p.config, issues: p.issues });
    const meta = { binding: id, run: 'store-run' };
    using _refine = acquire(p, meta.run, 'refine:1');
    using _ = acquire(p);
    const doc = p.run('create', { ...meta, ...example });
    act(p, { ...meta, action: 'grant-append' });
    const target = { ...meta, destination, number: 1 };
    const approved = act(p, {
      ...target,
      action: 'approve',
      expected: doc.hash
    });
    const req = {
      ...target,
      expected: approved.hash,
      mode: 'append',
      body: 'New'
    };
    writeFileSync(p.config, '{}');
    p.hold('check', req);
    p.hold('refine', req);
    p.choose({ config: p.config, issues: p.issues });
    set(94);
    p.hold('check', req);
    p.hold('refine', req);
    set(53);
    assert.equal(p.run('check', req).revision, doc.revision);
    const refined = p.run('refine', req);
    assert.equal(refined.adopted, true);
    assert.notEqual(refined.revision, doc.revision);
    p.hold('check', { ...target, expected: refined.hash });
  });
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
  it('allows fresh approval of unlinked changesRequested text after revocation', () => {
    using p = fixture();
    const { destination } = host(p);
    p.files();
    writeFileSync(
      join(p.issues, '0001-existing.md'),
      '---\nnumber: 1\ntitle: Existing\nstate: changesRequested\n---\nRework\n'
    );
    const { id: binding } = p.choose({ issues: p.issues });
    using _ = acquire(p);
    const target = { binding, run: 'store-run', number: 1, destination };
    const doc = p.run('read', target);
    const request = { ...target, expected: doc.hash };
    act(p, { ...request, action: 'adopt' });
    act(p, { ...request, action: 'revoke' });
    p.hold('plan', { ...request, action: 'approve' });
    const approved = act(p, { ...request, action: 'adopt-approve' });
    assert.equal(
      p.run('check', { ...target, expected: approved.hash }).revision,
      doc.revision
    );
  });
  it('binds a combined decision to the displayed revision and never to a held issue', () => {
    using p = fixture();
    const { destination } = host(p);
    const meta = bound(p);
    using _ = acquire(p);
    const doc = p.run('create', {
      ...meta,
      ...example,
      labels: ['keep', 'needs triage', 'last']
    });
    assert.equal(doc.adopted, true);
    const target = { ...meta, destination, number: 1 };
    p.hold('check', { ...target, expected: doc.hash });
    const intent = { ...target, expected: doc.hash, action: 'adopt-approve' };
    const old = p.run('plan', intent);
    assert.equal(old.remove, 'needs triage');
    assert.equal(old.state, 'approved');
    assert.deepEqual(p.run('read', { number: 1 }).labels, [
      'keep',
      'needs triage',
      'last'
    ]);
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
    assert.deepEqual(approved.labels, ['keep', 'last']);
    assert.equal(approved.revision, doc.revision);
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
    using _refine = acquire(p, meta.run, 'refine:1');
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
    // Leave only the pushed refusal in force.
    p.git(p.source, 'revert', '--no-edit', 'HEAD');
    p.hold('refine', { ...next, mode: 'replaceBody' });
    assert.equal(p.run('read', { number: 1 }).hash, refined.hash);
  });
});

describe('external linkage', () => {
  const prText = { title: 'Handle empty rows', body: 'Adds a fallback' };
  const message = 'fix: handle empty rows';

  function work(
    p: Box,
    meta: ReturnType<typeof bound>,
    branch = 'fix/empty-rows'
  ) {
    const { set, destination } = host(p);
    const { hash, number } = p.run('create', {
      ...meta,
      ...example,
      title: 'Orchard inbox',
      body: 'Confidential orchard correspondence'
    });
    const request = {
      ...meta,
      number,
      expected: hash,
      action: 'approve',
      destination
    };
    const planApproval = p.run('plan', request);
    const role = planApproval.destination.fetch;
    const approved = p.run('authorize', {
      ...request,
      operator: true,
      token: planApproval.token
    });
    let expected = approved.hash;
    const git = (...args: string[]) => p.git(p.source, ...args);
    const head = () => git('rev-parse', 'HEAD');
    const baseSha = head();
    const fetched = 'refs/remotes/origin/dev';
    git('update-ref', fetched, baseSha);
    const shared = branch === 'dev';
    if (!shared) git('switch', '-qc', branch);
    const stage = (value: string, file = 'table') => {
      writeFileSync(join(p.source, file), value);
      git('add', '--', file);
    };
    const plan = { branch, shared, baseSha, message };
    const push = (sha = head()) => ({
      source: planApproval.destination.push,
      branch,
      head: sha
    });
    const pr = () => ({
      ...push(),
      target: role,
      base: 'dev',
      number: 42,
      ...prText,
      state: 'open'
    });
    function call(cmd: string, args: object = {}, hold = false) {
      const row = { ...meta, number, expected, destination, ...args };
      if (hold) return p.hold(cmd, row);
      const result = p.run(cmd, row);
      if (cmd === 'transition') expected = result.hash;
      return result;
    }
    const claim = () =>
      call('transition', { from: 'approved', to: 'implementing' });
    function commit(value = 'fallback') {
      stage(value);
      call('link-plan', plan);
      git('commit', '-qm', message);
      return call('link', { commits: [head()] });
    }
    return {
      git,
      head,
      branch,
      plan,
      stage,
      push,
      pr,
      call,
      claim,
      commit,
      fetched,
      set,
      role
    };
  }

  for (const versioned of [false, true])
    it(`rechecks disabled lifecycle states, private Git = ${versioned}`, () => {
      using p = fixture();
      const meta = bound(p);
      if (versioned) p.git(p.issues, 'init', '-q');
      const upstream = join(p.home, 'upstream');
      p.git(p.source, 'worktree', 'add', '-q', '--detach', upstream);
      const ref = 'refs/remotes/origin/dev';
      const original = p.git(p.source, 'rev-parse', 'HEAD');
      const disable = (...names: string[]) => {
        let sha = original;
        if (names.length) {
          const labels = Object.fromEntries(names.map((name) => [name, false]));
          writeFileSync(
            join(upstream, '.tituskirch-skills.json'),
            JSON.stringify({ work: { labels } })
          );
          p.git(upstream, 'add', '.');
          p.git(upstream, 'commit', '-qm', 'change lifecycle policy');
          sha = p.git(upstream, 'rev-parse', 'HEAD');
        }
        p.git(p.source, 'update-ref', ref, sha);
      };
      const submit = () => {
        using _tree = acquire(p, meta.run, 'tree');
        using _job = acquire(p, meta.run, 'implement:1');
        using _store = acquire(p);
        const w = work(p, meta);
        const claim = { from: 'approved', to: 'implementing' };
        disable('implementing');
        w.call('transition', claim, true);
        disable();
        w.claim();
        disable('blocked', 'escalated');
        for (const to of ['blocked', 'escalated'])
          w.call('transition', { from: 'implementing', to }, true);
        disable();
        w.commit();
        w.call('link-plan', { prText });
        const receipt = { push: w.push(), pr: w.pr() };
        w.call('link', receipt);
        const handoff = {
          ...receipt,
          from: 'implementing',
          to: 'awaitingReview'
        };
        disable('awaitingReview');
        w.call('transition', handoff, true);
        disable();
        w.call('transition', handoff);
        return { w, receipt };
      };
      const { w, receipt } = submit();
      const run = 'critic';
      using _review = acquire(p, run, 'review:1');
      using _store = acquire(p, run);
      const verdict = {
        ...receipt,
        run,
        from: 'awaitingReview',
        round: 1,
        feedback: 'Verified empty rows'
      };
      const history = p.run('history');
      disable('approved');
      w.call('linkage', {}, true);
      w.call('transition', { ...verdict, to: 'accepted' }, true);
      disable('awaitingReview');
      w.call('check', {}, true);
      w.call('transition', { ...verdict, to: 'accepted' }, true);
      const states = ['accepted', 'changesRequested', 'escalated'];
      disable(...states);
      for (const to of states) w.call('transition', { ...verdict, to }, true);
      assert.deepEqual(p.run('history'), history);
      disable();
      const result = w.call('transition', { ...verdict, to: 'accepted' });
      assert.equal(result.state, 'accepted');
    });

  it('lets only the lease owner return to the captured state after revocation', () => {
    using p = fixture();
    const meta = bound(p);
    const claim = {
      from: 'approved',
      to: 'implementing',
      assignee: 'developer'
    };
    const release = { from: 'implementing', to: 'approved' };
    let w;
    {
      using _tree = acquire(p, meta.run, 'tree');
      using _job = acquire(p, meta.run, 'implement:1');
      using _store = acquire(p);
      w = work(p, meta);
      w.call('transition', claim);
      writeFileSync(p.config, '{"work":false}');
      p.choose({ config: p.config, issues: p.issues });
      w.call('check', {}, true);
      w.call('transition', { ...release, to: 'blocked' }, true);
      w.set(94);
      w.call('transition', release, true);
      w.set(53);
      assert.equal(w.call('transition', release).assignee, null);
      w.call('check', {}, true);
      p.choose({ issues: p.issues });
      assert.equal(w.call('check').approved, true);
      w.call('transition', claim);
      const { token } = w.call('plan', { action: 'revoke' });
      const revoked = w.call('authorize', {
        action: 'revoke',
        operator: true,
        token
      });
      assert.equal(revoked.adopted, false);
      w.call('check', {}, true);
      w.call('plan', { action: 'adopt' }, true);
      w.call('transition', { ...release, to: 'blocked' }, true);
      w.call('transition', { ...release, to: 'changesRequested' }, true);
    }
    {
      const run = 'other';
      using _tree = acquire(p, run, 'tree');
      using _job = acquire(p, run, 'implement:1');
      using _store = acquire(p, run);
      w.call('transition', { ...release, run }, true);
    }
    using _tree = acquire(p, meta.run, 'tree');
    using _job = acquire(p, meta.run, 'implement:1');
    using _store = acquire(p);
    const returned = w.call('transition', release);
    assert.equal(returned.state, 'approved');
    assert.equal(returned.assignee, null);
    assert.equal(returned.adopted, false);
    w.call('check', {}, true);
    w.call('transition', claim, true);
  });

  it('retains the implementing run when linked work returns to approved', () => {
    using p = fixture();
    const meta = bound(p);
    using _tree = acquire(p, meta.run, 'tree');
    using _job = acquire(p, meta.run, 'implement:1');
    using _ = acquire(p);
    const w = work(p, meta);
    w.claim();
    w.commit();
    w.call('plan', { action: 'adopt' }, true);
    w.call('transition', { from: 'implementing', to: 'approved' });
    for (const action of ['adopt', 'approve', 'adopt-approve'])
      w.call('plan', { action }, true);
    assert.deepEqual(w.call('linkage').commits, [w.head()]);
    assert.equal(w.call('check').approved, true);
    w.claim();
  });

  it('holds missing authority, private artifacts and commits that differ from the staged plan', () => {
    using p = fixture();
    const meta = bound(p);
    using _tree = acquire(p, meta.run, 'tree');
    using _job = acquire(p, meta.run, 'implement:1');
    using _ = acquire(p);
    const w = work(p, meta);
    w.stage('fallback');
    w.call('linkage', {}, true);
    const branch = { branch: w.branch, shared: false, baseSha: w.plan.baseSha };
    assert.deepEqual(w.call('link-plan', branch), branch);
    w.call('link-plan', w.plan, true);
    w.claim();
    for (const name of ['fix/example', 'fix/orchard-inbox', 'fix/1-rows'])
      w.call('link-plan', { ...branch, branch: name }, true);
    w.call('linkage', {}, true);
    for (const change of [
      { destination: { base: 'other', fetch: w.role, push: w.role } },
      { expected: 'old' },
      { run: 'other' },
      { message: 'fix: orchard-inbox' },
      { message: 'Refs #1' },
      { message: 'Approval by owner' }
    ])
      w.call('link-plan', { ...w.plan, ...change }, true);
    for (const text of [
      p.issues,
      'Confidential orchard correspondence',
      '0001-example.md'
    ]) {
      w.stage(text);
      w.call('link-plan', w.plan, true);
    }
    w.stage('fallback');
    w.set(73);
    w.call('link-plan', w.plan, true);
    w.set(53);
    const pending = w.call('link-plan', w.plan);
    w.stage('different');
    w.git('commit', '-qm', message);
    w.call('link', { commits: [w.head()] }, true);
    w.call('reconcile', { push: w.push(), pr: w.pr() }, true);
    assert.deepEqual(w.call('linkage'), pending);
    const held = p.run('hold', {
      ...meta,
      number: 1,
      expected: p.run('read', { number: 1 }).hash,
      operator: true,
      held: true
    });
    w.call('linkage', { expected: held.hash }, true);
  });

  it('checks root changes from a subdirectory even with relative diffs enabled', () => {
    using p = fixture();
    const meta = bound(p);
    const sub = join(p.source, 'nested');
    const publish = () => {
      using _tree = acquire(p, meta.run, 'tree');
      using _job = acquire(p, meta.run, 'implement:1');
      using _ = acquire(p);
      const w = work(p, meta);
      w.claim();
      mkdirSync(sub);
      w.git('config', 'diff.relative', 'true');
      const item = {
        ...meta,
        number: 1,
        expected: p.run('read', { number: 1 }).hash,
        destination: { base: 'dev', fetch: w.role, push: w.role }
      };
      w.stage('visible', 'nested/table');
      w.stage('Confidential orchard correspondence');
      p.hold('link-plan', { ...item, ...w.plan }, sub);
      w.git('restore', '--staged', 'table');
      p.run('link-plan', { ...item, ...w.plan }, sub);
      w.git('commit', '-qm', message);
      const head = w.head();
      p.run('link', { ...item, commits: [head] }, sub);
      w.call('link-plan', { prText });
      const push = w.push();
      const pr = w.pr();
      w.call('link', { push, pr });
      const handoff = w.call('transition', {
        from: 'implementing',
        to: 'awaitingReview',
        push,
        pr
      });
      return { w, item: { ...item, expected: handoff.hash }, push, pr };
    };
    const { w, item, push, pr } = publish();
    w.git('switch', '-q', 'dev');
    w.git('merge', '--squash', w.branch);
    w.stage('unrelated root change');
    w.git('commit', '-qm', 'squashed');
    const landed = w.head();
    w.git('update-ref', w.fetched, landed);
    const run = 'landing';
    using _review = acquire(p, run, 'review:1');
    const merged = { ...pr, state: 'merged', landed };
    {
      using _store = acquire(p, run);
      p.hold('link', { ...item, run, push, pr: merged }, sub);
    }
    // The exact squash is valid, even if the request merged before verdict.
    w.git('restore', '--source', w.branch, '--staged', '--worktree', 'table');
    w.git('commit', '--amend', '--no-edit', '-q');
    merged.landed = w.head();
    w.git('update-ref', w.fetched, merged.landed);
    using _store = acquire(p, run);
    p.run('link', { ...item, run, push, pr: merged }, sub);
    assert.equal(p.run('read', { number: 1 }).state, 'awaitingReview');
  });

  it('requires both long locks and the original lease before recording work', () => {
    using p = fixture();
    const meta = bound(p);
    const other = 'other';
    let w;
    {
      using _tree = acquire(p, meta.run, 'tree');
      using _job = acquire(p, meta.run, 'implement:1');
      {
        using _store = acquire(p);
        w = work(p, meta);
        w.claim();
      }
      w.stage('fallback');
      using _store = acquire(p, other);
      w.call('link-plan', { ...w.plan, run: other, treeRun: meta.run }, true);
    }
    for (const [tree, issue, run] of [
      [other, meta.run, meta.run],
      [meta.run, other, meta.run],
      [other, other, other]
    ]) {
      using _tree = acquire(p, tree, 'tree');
      using _job = acquire(p, issue, 'implement:1');
      using _store = acquire(p, run);
      w.call('link-plan', { ...w.plan, run }, true);
    }
    w.call('linkage', {}, true);
    using _tree = acquire(p, meta.run, 'tree');
    using _job = acquire(p, meta.run, 'implement:1');
    {
      using _store = acquire(p);
      w.commit();
      w.call('link-plan', { prText });
    }
    using _store = acquire(p, other);
    w.call('link', { run: other, push: w.push(), pr: w.pr() }, true);
    assert.equal(w.call('linkage').push, undefined);
  });

  it('rejects additional work as a replay of the submitted head', () => {
    using p = fixture();
    const meta = bound(p);
    using _tree = acquire(p, meta.run, 'tree');
    using _job = acquire(p, meta.run, 'implement:1');
    using _store = acquire(p);
    const w = work(p, meta);
    w.claim();
    w.commit();
    w.call('link-plan', { prText });
    const first = { push: w.push(), pr: w.pr() };
    w.call('link', first);
    w.call('transition', {
      ...first,
      from: 'implementing',
      to: 'awaitingReview'
    });
    w.stage('more work');
    w.call('link-plan', w.plan, true);
    assert.equal(w.call('linkage').submitted, first.push.head);
  });

  it('keeps exact request evidence across restarts, rebase and landing without publishing the tracker', () => {
    using p = fixture();
    const meta = bound(p);
    const journal = join(p.issues, '.tkstack-journal');
    const publish = () => {
      using _tree = acquire(p, meta.run, 'tree');
      using _job = acquire(p, meta.run, 'implement:1');
      using _ = acquire(p);
      const w = work(p, meta);
      w.claim();
      const before = readFileSync(journal);
      const original = w.commit();
      const push = w.push();
      w.call('link', { push });
      w.call('reconcile', { push }, true);
      w.call('link-plan', { prText: { ...prText, body: 'See #1' } }, true);
      w.call('link-plan', { prText });
      const evidence = { push, pr: w.pr() };
      w.call('link', evidence);
      assert.deepEqual(w.call('reconcile', evidence).range, original.commits);
      w.call('link', { push, pr: { ...w.pr(), number: 43 } }, true);
      w.call(
        'reconcile',
        { push, pr: { ...w.pr(), target: { ...w.role, id: 'other' } } },
        true
      );
      w.git('switch', '-q', 'dev');
      w.stage('other', 'upstream');
      w.git('commit', '-qm', 'upstream');
      const baseSha = w.head();
      w.git('update-ref', w.fetched, baseSha);
      w.git('switch', '-q', w.branch);
      w.git('rebase', '-q', 'dev');
      const update = { rebase: true, baseSha, commits: [w.head()] };
      const changed = w.call('link', update);
      assert.deepEqual(changed.history[0].commits, original.commits);
      assert.equal(changed.push, undefined);
      w.call('link', evidence, true);
      w.call('link-plan', { prText });
      const current = { push: w.push(), pr: w.pr() };
      w.call('link', current);
      assert.deepEqual(readFileSync(journal), before);
      w.call('transition', {
        ...current,
        from: 'implementing',
        to: 'awaitingReview'
      });
      return { w, current, baseSha };
    };
    const { w, current, baseSha } = publish();
    const run = 'reviewer';
    const merged = {
      ...current,
      run,
      pr: { ...current.pr, state: 'merged', landed: w.head() }
    };
    {
      using _review = acquire(p, run, 'review:1');
      using _store = acquire(p, run);
      w.call('transition', {
        ...current,
        run,
        from: 'awaitingReview',
        to: 'accepted',
        round: 1,
        feedback: 'Verified the result'
      });
      w.call(
        'link',
        { ...merged, pr: { ...merged.pr, landed: baseSha } },
        true
      );
      w.call('link', merged, true);
    }
    const before = readFileSync(journal);
    w.git('update-ref', w.fetched, w.head());
    const refs = w.git('show-ref');
    {
      using _store = acquire(p, run);
      w.call('link', merged, true);
    }
    {
      using _review = acquire(p, run, 'review:1');
      using _store = acquire(p, run);
      w.call('link', merged);
      w.call('link', { ...current, run }, true);
    }
    assert.equal(w.call('reconcile', merged).landed, w.head());
    assert.equal(w.git('show-ref'), refs);
    assert.equal(w.git('status', '--porcelain'), '');
    assert.deepEqual(readFileSync(journal), before);
  });

  it('distinguishes the gated shared tip from the issue range and rejects mixed local history', () => {
    using p = fixture();
    const meta = bound(p);
    using _tree = acquire(p, meta.run, 'tree');
    using _job = acquire(p, meta.run, 'implement:1');
    using _ = acquire(p);
    const w = work(p, meta, 'dev');
    w.claim();
    const first = w.commit().commits[0];
    w.git('update-ref', w.fetched, first);
    w.call('link', { push: w.push() });
    w.stage('sibling', 'other');
    w.git('commit', '-qm', 'sibling');
    const sibling = w.head();
    w.stage('follow-up');
    w.call('link-plan', w.plan, true);
    w.git('update-ref', w.fetched, sibling);
    const readback = w.call('reconcile', { push: w.push() });
    assert.equal(readback.tip, sibling);
    assert.deepEqual(readback.range, [first]);
    w.call('link-plan', { ...w.plan, baseSha: sibling });
    w.git('commit', '-qm', message);
    const last = w.head();
    w.call('link', { commits: [sibling, last] }, true);
    w.call('link', { commits: [last] });
    w.git('update-ref', w.fetched, last);
    const evidence = { push: w.push() };
    w.call('link', evidence);
    assert.deepEqual(w.call('reconcile', evidence).range, [first, last]);
    assert.deepEqual(w.call('reconcile', { ...evidence, since: first }).range, [
      last
    ]);
    w.call('reconcile', { ...evidence, since: sibling }, true);
  });
});

describe('private lifecycle', () => {
  for (const versioned of [false, true])
    it(`reviews privately across restarts, private Git = ${versioned}`, () => {
      using p = fixture();
      const { destination } = host(p);
      const git = (...args: string[]) => p.git(p.source, ...args);
      p.files();
      if (versioned) {
        p.git(p.issues, 'init', '-q');
        p.git(p.issues, 'commit', '--allow-empty', '-qm', 'private initial');
      }
      const original = versioned ? p.git(p.issues, 'rev-parse', 'HEAD') : null;
      const linked = join(p.home, 'linked');
      git('worktree', 'add', '-q', '--detach', linked);
      writeFileSync(join(p.source, '.git', 'info', 'exclude'), 'cache\n');
      writeFileSync(join(p.source, 'cache'), 'personal');
      writeFileSync(join(p.source, 'note'), 'private note');
      const before = () => {
        const snapshot = (directory: string) => [
          p.git(directory, 'status', '--porcelain', '--ignored'),
          p.git(directory, 'diff', '--cached', '--binary'),
          p.git(directory, 'diff', '--binary'),
          p.git(directory, 'rev-parse', 'HEAD'),
          p.git(directory, 'stash', 'list')
        ];
        return [
          snapshot(p.source),
          snapshot(linked),
          git('show-ref'),
          readFileSync(join(p.source, '.git', 'info', 'exclude'), 'utf8'),
          readFileSync(join(p.source, 'cache'), 'utf8'),
          readFileSync(join(p.source, 'note'), 'utf8')
        ];
      };
      const prior = before();
      const selection = p.choose({ issues: p.issues });
      const env = {
        TITUSKIRCH_PROJECT_STATE: selection.state,
        TITUSKIRCH_PROJECT_BINDING: selection.id
      };
      const options = { binding: selection.id, number: 1, destination };
      const edit = (
        cmd: string,
        data: object,
        run = 'impl',
        where = p.source
      ) => {
        using _store = acquire(p, run);
        return p.run(cmd, { ...options, run, ...data }, where, env);
      };
      const document = edit('create', {
        ...example,
        body: 'Orchard correspondence',
        title: 'Private orchard'
      });
      {
        using _store = acquire(p, 'impl');
        act(p, { ...options, run: 'impl', action: 'grant-append' });
      }
      const proposal = {
        expected: document.hash,
        mode: 'append',
        body: 'Include edge cases'
      };
      {
        using _wrong = acquire(p, 'other', 'refine:1');
        using _store = acquire(p, 'impl');
        p.hold('refine', { ...options, run: 'impl', ...proposal });
      }
      let refined;
      {
        using _refine = acquire(p, 'impl', 'refine:1');
        refined = edit('refine', proposal);
      }
      let current: ReturnType<typeof act>;
      {
        using _store = acquire(p, 'impl');
        current = act(p, {
          ...options,
          run: 'impl',
          expected: refined.hash,
          action: 'approve'
        });
      }
      const revision = current.revision;
      assert.equal(current.state, 'approved');
      const item = () => ({ ...options, expected: current.hash });
      const step = (to: string, extra: object, run: string) => {
        current = edit(
          'transition',
          { ...item(), from: current.state, to, ...extra },
          run,
          current.state === 'awaitingReview' ? linked : p.source
        );
        assert.equal(current.state, to);
      };
      const source = git('rev-parse', 'HEAD');
      const branch = 'fix/handle-rows';
      const meta = { branch, shared: false, baseSha: source };
      const prText = {
        title: 'Insert a fallback',
        body: 'Return a useful empty result.'
      };
      const plan = p.run('plan', { ...item(), action: 'approve' });
      for (const round of [1, 2]) {
        const author = round === 1 ? 'impl' : 'rework';
        const reviewer = round === 1 ? 'critic' : 'fresh';
        const implement = () => {
          const treeRun = round === 1 ? 'drain' : author;
          using _tree = acquire(p, treeRun, 'tree');
          using _job = acquire(p, author, 'implement:1');
          if (round === 1) {
            using _store = acquire(p, author);
            const change = {
              ...item(),
              run: author,
              from: current.state,
              to: 'implementing'
            };
            p.hold('transition', change);
            p.hold('transition', { ...change, treeRun: 'different' });
            p.hold('transition', { ...change, treeRun, run: 'drain' });
          }
          step('implementing', { assignee: 'developer', treeRun }, author);
          assert.equal(current.assignee, 'developer');
          const claimed = { ...item(), treeRun };
          if (round === 1) {
            assert.deepEqual(before(), prior);
            p.run('link-plan', { ...item(), ...meta });
            git('switch', '-qc', branch);
          }
          writeFileSync(
            join(p.source, 'table'),
            round === 1 ? 'fallback' : 'fallback on empty input'
          );
          git('add', 'table');
          const message = 'fix: handle empty rows';
          edit('link-plan', { ...claimed, ...meta, message }, author);
          git('commit', '-qm', message);
          const head = git('rev-parse', 'HEAD');
          edit('link', { ...claimed, commits: [head] }, author);
          edit('link-plan', { ...claimed, prText }, author);
          const push = { source: plan.destination.push, branch, head };
          const pr = {
            ...push,
            ...prText,
            number: 93,
            target: plan.destination.fetch,
            base: 'dev',
            state: 'open'
          };
          const receipt = { push, pr };
          {
            using _store = acquire(p, author);
            p.hold('transition', {
              ...claimed,
              from: 'implementing',
              to: 'awaitingReview',
              ...receipt,
              run: author
            });
          }
          edit('link', { ...claimed, ...receipt }, author);
          const handedOff = before();
          step('awaitingReview', { ...receipt, treeRun }, author);
          assert.equal(current.assignee, null);
          assert.deepEqual(before(), handedOff);
          return receipt;
        };
        const receipt = implement();
        const { push, pr } = receipt;
        let { head } = push;
        if (round === 1) {
          const history = p.run('history');
          const run = 'republish';
          const resubmit = head;
          const original = { push: { ...push }, pr: { ...pr } };
          {
            const replay = 'rebase';
            using _tree = acquire(p, replay, 'tree');
            using _job = acquire(p, replay, 'implement:1');
            git('switch', '-q', 'dev');
            writeFileSync(join(p.source, 'upstream'), 'other');
            git('add', 'upstream');
            git('commit', '-qm', 'upstream');
            meta.baseSha = git('rev-parse', 'HEAD');
            git('update-ref', 'refs/remotes/origin/dev', meta.baseSha);
            git('switch', '-q', branch);
            git('rebase', '-q', 'dev');
            head = git('rev-parse', 'HEAD');
            edit(
              'link',
              {
                ...item(),
                rebase: true,
                baseSha: meta.baseSha,
                commits: [head]
              },
              replay
            );
          }
          push.head = head;
          pr.head = head;
          const from = current.state;
          const update = {
            ...item(),
            from,
            to: from,
            resubmit,
            run,
            ...receipt
          };
          const reject = <T extends { run: string }>(req: T) => {
            using _store = acquire(p, req.run);
            p.hold('transition', req);
          };
          const verdict = {
            ...item(),
            from,
            to: 'accepted',
            run: 'critic',
            round,
            feedback: 'Looks fine',
            ...receipt
          };
          {
            using _tree = acquire(p, run, 'tree');
            using _job = acquire(p, run, 'implement:1');
            edit('link-plan', { ...item(), prText }, run);
            edit('link', { ...item(), push }, run);
            reject(update);
            edit('link', { ...item(), ...receipt }, run);
          }
          {
            using _review = acquire(p, 'critic', 'review:1');
            reject(verdict);
          }
          {
            using _job = acquire(p, run, 'implement:1');
            reject(update);
          }
          {
            using _tree = acquire(p, run, 'tree');
            reject(update);
            using _job = acquire(p, run, 'implement:1');
            reject({ ...update, binding: 'different' });
            reject({ ...update, resubmit: source });
            reject({ ...update, ...original });
            assert.equal(edit('transition', update, run).submitted, head);
            reject(update);
          }
          assert.deepEqual(p.run('history'), history);
          assert.equal(p.run('linkage', item()).submitted, head);
          using _review = acquire(p, 'critic', 'review:1');
          reject({ ...verdict, ...original });
        }
        const planned = before();
        {
          const stale = {
            ...item(),
            from: 'awaitingReview',
            to: 'accepted',
            ...receipt,
            run: reviewer,
            feedback: 'Looks fine',
            round
          };
          for (const run of new Set([author, 'rebase', 'republish', 'impl'])) {
            using _review = acquire(p, run, 'review:1');
            using _store = acquire(p, run);
            p.hold('transition', { ...stale, run });
          }
          using _review = acquire(p, reviewer, 'review:1');
          const status = p.run(
            'reconcile',
            { ...item(), ...receipt },
            linked,
            env
          );
          assert.equal(status.commits.at(-1), head);
          assert.equal(status.revision, revision);
          {
            using _store = acquire(p, reviewer);
            p.hold('transition', { ...stale, round: round + 1 });
            p.hold('transition', { ...stale, to: 'reviewing' });
            p.hold(
              'transition',
              { ...stale, pr: { ...pr, head: source } },
              linked,
              env
            );
            p.hold(
              'transition',
              { ...stale, pr: { ...pr, source: { ...pr.source, id: 77 } } },
              linked,
              env
            );
            p.hold('transition', { ...stale, pr: [pr, pr] }, linked, env);
            assert.equal(
              p.run('read', { number: 1 }, linked, env).hash,
              current.hash
            );
          }
          step(
            round === 1 ? 'changesRequested' : 'accepted',
            {
              ...receipt,
              round,
              feedback:
                round === 1 ? 'Handle an empty row' : 'Verified empty rows'
            },
            reviewer
          );
          using _store = acquire(p, reviewer);
          p.hold('transition', stale);
          assert.equal(p.run('check', item(), linked, env).revision, revision);
        }
        if (round === 1) {
          assert.notEqual(current.revision, revision);
          for (const action of ['approve', 'adopt-approve'])
            p.hold('plan', { ...item(), action });
          assert.equal(p.run('linkage', item()).revision, revision);
        }
        assert.deepEqual(before(), planned);
      }
      assert.equal(current.body.match(/^## AI review — round /gm)?.length, 2);
      assert.equal(p.run('linkage', item()).revision, revision);
      {
        using _store = acquire(p, 'operator');
        act(p, { ...item(), run: 'operator', action: 'revoke' });
        p.hold('check', item());
        p.hold('linkage', item());
      }
      const history = p.run('history', options);
      assert.equal(
        history.entries.filter(
          (x: { transition: string }) => x.transition === 'accepted'
        ).length,
        1
      );
      assert.doesNotMatch(
        JSON.stringify(history),
        /example\.org|fix\/handle-rows/
      );
      assert.doesNotMatch(
        git('log', '--format=%B', '-p'),
        /Orchard|orchard|tkstack|Private|AI review|#1\b/
      );
      if (versioned)
        assert.equal(p.git(p.issues, 'rev-parse', 'HEAD'), original);
    });
});

// The printed reader uses a stub. Exercise actual binding, Git and private
// replacement across processes, including drift that leaves the value intact.
describe('private project records', () => {
  const name = '.tituskirch-skills.records.json';
  const base = '.tituskirch-skills.json';
  const sync = {
    tag: 'v1.2.3',
    deviations: [
      { item: 'a', reason: 'local', verdict: 'keep', revision: 'v1.0.0' }
    ]
  };
  function commit(p: Box) {
    p.git(p.source, 'add', '.');
    p.git(p.source, 'commit', '-qm', 'records');
  }

  it('holds direct writes before touching private records, grants or journal on tracker conflicts', () => {
    using p = fixture();
    p.files();
    const linked = join(p.home, 'linked');
    p.git(p.source, 'worktree', 'add', '--detach', '-q', linked);
    const conflict = JSON.stringify({
      issue: { local: { dir: 'one' } },
      work: { local: { dir: 'two' } }
    });
    const records = (cwd: string, reason: RegExp) => {
      const { id, records } = p.run('resolve', {}, cwd);
      const req = { id, key: 'featuresOffered' };
      const { token } = p.run('records', req, cwd);
      const update = { ...req, token, value: '1.0.0' };
      assert.match(p.call('records', update, cwd).stderr, reason);
      assert.equal(existsSync(records), false);
    };
    writeFileSync(p.config, '{"work":{"tracker":"local"}}');
    const { id, state } = p.choose({ config: p.config });
    records(linked, /confirm an external issue store/);
    writeFileSync(p.config, conflict);
    const selection = { config: p.config, issues: p.issues };
    interrupt(p, 1, 'bind', {
      ...selection,
      token: p.run('preview', selection).token,
      operator: true
    });
    assert.equal(p.run('recover-binding', { operator: true }, linked).id, id);
    using _ = acquire(p);
    const meta = { binding: id, run: 'store-run' };
    const blocked = () => {
      const prior = readFileSync(join(state, 'binding.json'));
      records(linked, /conflicting tracker paths/);
      const grant = { ...meta, action: 'grant-append' };
      const { token } = p.run('plan', grant);
      p.hold('authorize', { ...grant, token, operator: true }, linked);
      p.hold('create', { ...meta, ...example }, linked);
      const pending = spawnSync(
        'python3',
        ['-I', tool, 'pending', 'a'.repeat(40), 'b'.repeat(40), ''],
        {
          cwd: linked,
          env: {
            ...p.env,
            TITUSKIRCH_PROJECT_STATE: state,
            TITUSKIRCH_PROJECT_BINDING: id
          },
          input: 'draft',
          encoding: 'utf8'
        }
      );
      assert.match(pending.stderr, /conflicting tracker paths/);
      assert.equal(existsSync(join(state, id)), false);
      assert.deepEqual(readFileSync(join(state, 'binding.json')), prior);
      assert.deepEqual(p.run('history').entries, []);
      assert.deepEqual(p.run('list').issues, []);
    };
    blocked();
    p.choose({ issues: p.issues });
    writeFileSync(join(p.source, base), conflict);
    commit(p);
    blocked();
    writeFileSync(join(p.source, base), '{"issue":{"tracker":"local"}}');
    commit(p);
    assert.equal(p.run('create', { ...meta, ...example }, linked).number, 1);
  });

  it('overlays main HEAD per key and only replaces private data beside the selected YAML', () => {
    using p = fixture();
    const linked = join(p.home, 'linked');
    p.git(p.source, 'worktree', 'add', '-q', '--detach', linked);
    const file = join(p.source, name);
    writeFileSync(
      file,
      JSON.stringify({ syncTemplate: sync, featuresOffered: '0.1.0' })
    );
    writeFileSync(join(p.source, base), '{"featuresOffered":"0.1.0"}');
    commit(p);
    writeFileSync(file, 'dirty');
    writeFileSync(join(linked, name), 'untracked');
    const config = join(p.home, 'custom.yml');
    const yaml = 'language: de\nfeaturesOffered: "2.0.0"\n';
    writeFileSync(config, yaml);
    const records = join(p.home, name);
    const prior = { $schema: 'schema', featuresOffered: '2.0.0' };
    writeFileSync(records, JSON.stringify(prior), { mode: 0o600 });
    const { id } = p.choose({ config }, linked);
    const selected = p.run('resolve');
    assert.equal(selected.main, p.source);
    assert.equal(selected.records, records);
    const key = 'syncTemplate';
    const preview = p.run('records', { id, key }, linked);
    assert.deepEqual(preview.legacy, {
      language: 'de',
      featuresOffered: '2.0.0'
    });
    assert.deepEqual(preview.stored, { ...prior, syncTemplate: sync });
    const value = { tag: 'v2.0.0' };
    const after = p.run('records', { id, key, token: preview.token, value });
    assert.deepEqual(after, p.run('records', { id, key }, linked));
    assert.deepEqual(after.stored, { ...prior, syncTemplate: value });
    assert.deepEqual(JSON.parse(readFileSync(records, 'utf8')), after.stored);
    assert.equal(readFileSync(config, 'utf8'), yaml);
    assert.equal(readFileSync(file, 'utf8'), 'dirty');
    assert.equal(readFileSync(join(linked, name), 'utf8'), 'untracked');
  });

  it('serializes tracker-only confirmations and never copies inherited keys into state', async () => {
    using p = fixture();
    p.files();
    writeFileSync(join(p.source, name), JSON.stringify({ syncTemplate: sync }));
    writeFileSync(join(p.source, '.tituskirch-skills.yaml'), 'language: en\n');
    commit(p);
    const { id, state, records } = p.choose({ issues: p.issues });
    assert.equal(records, join(state, name));
    const key = 'declinedProductSkills';
    const { token, legacy } = p.run('records', { id, key });
    assert.deepEqual(legacy, {});
    assert.equal(existsSync(records), false);
    const answers = await Promise.all(
      ['one', 'two'].map((product) =>
        parallel(p, 'records', { id, key, token, value: [product] })
      )
    );
    const winners = answers.filter((a) => a.status === 0);
    assert.equal(winners.length, 1);
    assert.ok(winners[0]);
    const result = JSON.parse(winners[0].out);
    const saved = readWithMode(records);
    assert.equal(saved.mode, 0o600);
    assert.deepEqual(result, p.run('records', { id, key }));
    assert.deepEqual(readWithMode(records), saved);
    assert.deepEqual(JSON.parse(saved.bytes.toString('utf8')), {
      declinedProductSkills: result.stored[key]
    });
    const read = p.run('records', { id, key: 'syncTemplate' });
    assert.deepEqual(read.legacy, { language: 'en' });
    assert.deepEqual(read.stored.syncTemplate, sync);
    assert.equal(p.git(p.source, 'status', '--porcelain'), '');
  });

  it('binds confirmation to the key, selection, HEAD, modes, absence and exact bytes', () => {
    using p = fixture();
    p.files();
    const { id, records } = p.choose({ config: p.config });
    const key = 'featuresOffered';
    const preview = () => p.run('records', { id, key }).token;
    const update = () => ({ id, key, token: preview(), value: '1.2.3' });
    const initial = update();
    p.hold('records', { ...initial, id: 'foreign' });
    p.hold('records', { ...initial, key: 'syncTemplate', value: sync });
    p.hold('records', { ...initial, extra: true });
    p.hold('records', { id, key, value: initial.value });
    p.hold('records', { id, key, token: initial.token });
    p.git(p.source, 'commit', '--allow-empty', '-qm', 'next');
    p.hold('records', initial);
    const current = update();
    chmodSync(p.config, 0o400);
    p.hold('records', current);
    const moved = update();
    const next = join(p.sibling, 'next.json');
    cpSync(p.config, next);
    p.choose({ config: next });
    p.hold('records', moved);
    chmodSync(next, 0o600);
    const previous = update();
    writeFileSync(next, '{"language":"de"}\n');
    p.hold('records', previous);
    p.choose({ config: next });
    p.hold('records', previous);
    const absent = update();
    writeFileSync(records, '{}', { mode: 0o600 });
    p.hold('records', absent);
    const empty = update();
    writeFileSync(records, '{}\n');
    p.hold('records', empty);
    const changed = update();
    chmodSync(records, 0o400);
    p.hold('records', changed);
    assert.equal(readFileSync(records, 'utf8'), '{}\n');
  });

  it('rejects invalid documents even when shadowed and prevents creating a legacy conflict', () => {
    using p = fixture();
    p.files();
    const { id, records } = p.choose({ issues: p.issues });
    const key = 'featuresOffered';
    const value = '1.2.3';
    const req = { id, key };
    writeFileSync(join(p.source, base), JSON.stringify({ [key]: value }));
    commit(p);
    const { token } = p.run('records', req);
    p.hold('records', { ...req, token, value: '1.2.4' });
    assert.throws(() => readFileSync(records), { code: 'ENOENT' });
    p.run('records', { ...req, token, value });
    const proposed = { id, key: 'syncTemplate' };
    const before = p.run('records', proposed);
    p.hold('records', {
      ...proposed,
      token: before.token,
      value: { ...sync, extra: 1 }
    });
    assert.deepEqual(p.run('records', proposed), before);
    for (const bad of [
      '{}{}',
      '{"$schema":0}',
      '{"extra":1}',
      '{"syncTemplate":{"tag":"v1.2.3","tag":"v1.2.3"}}',
      '{"featuresOffered":"1.2.4"}',
      '{"featuresOffered":"1.2.3\\n"}',
      '{"declinedProductSkills":["dup","dup"]}',
      '{"declinedProductSkills":["bad-"]}',
      JSON.stringify({
        syncTemplate: {
          ...sync,
          deviations: [{ ...sync.deviations[0], reason: '' }]
        }
      })
    ]) {
      overwriteExisting(records, bad);
      p.hold('records', req);
    }
    overwriteExisting(records, JSON.stringify({ [key]: value }));
    writeFileSync(join(p.source, name), '{"featuresOffered":false}');
    commit(p);
    p.hold('records', req);
    writeFileSync(join(p.source, name), '{}');
    writeFileSync(join(p.source, base), '{"a":NaN}');
    commit(p);
    p.hold('records', req);
  });

  it('holds unsafe files and collisions, including a committed symlink', async () => {
    const { linkSync } = await import('node:fs');
    using p = fixture();
    p.files();
    const records = join(p.sibling, name);
    writeFileSync(records, '{}', { mode: 0o600 });
    const key = 'syncTemplate';
    const { id } = p.choose({ config: p.config });
    const req = { id, key };
    chmodSync(records, 0o644);
    p.hold('records', req);
    chmodSync(records, 0o600);
    const { token } = p.run('records', req);
    renameSync(records, records + '.saved');
    symlinkSync(records + '.saved', records);
    p.hold('records', { ...req, token, value: sync });
    p.hold('records', req);
    renameSync(records, records + '.link');
    linkSync(records + '.saved', records);
    p.hold('records', req);
    renameSync(records, records + '.hardlink');
    symlinkSync('elsewhere', join(p.source, name));
    commit(p);
    p.hold('records', req);
    using other = fixture(true);
    other.files();
    const config = join(other.sibling, name);
    writeFileSync(config, '{}', { mode: 0o600 });
    const bound = other.choose({ config });
    other.hold('records', { id: bound.id, key });
    assert.equal(readFileSync(config, 'utf8'), '{}');
    const bare = other.choose({ config: other.config });
    assert.equal(bare.main, other.source);
    assert.deepEqual(other.run('records', { id: bare.id, key }).stored, {});
  });
});

describe('project resolver bridge', () => {
  function probe(
    p: ReturnType<typeof fixture>,
    args: string[] = [],
    cwd = p.source,
    vars: Record<string, string> = {}
  ) {
    return spawnSync('sh', [join(ROOT, 'scripts/resolve-config.sh'), ...args], {
      cwd,
      env: { ...p.env, TITUSKIRCH_PROJECT_TOOL: tool, ...vars },
      encoding: 'utf8'
    });
  }
  function loaded(r: ReturnType<typeof probe>) {
    assert.equal(r.status, 0, r.stderr);
    return JSON.parse(r.stdout);
  }
  it('resumes only the original confirmation after recording the state location', () => {
    using p = fixture();
    p.files();
    const req = { issues: p.issues };
    const go = { ...req, operator: true, token: p.run('preview', req).token };
    interrupt(p, 1, 'bind', go);
    p.hold('resolve');
    p.hold('bind', { ...go, token: 'different' });
    p.hold('bind', { ...go, operator: false });
    const { state, id } = p.run('bind', go);
    assert.equal(p.run('resolve').id, id);
    const pin = state + '.selected';
    assert.equal(statSync(pin).mode & 0o777, 0o600);
    renameSync(pin, pin + '.saved');
    p.hold('resolve');
    symlinkSync(pin + '.saved', pin);
    p.hold('resolve');
    p.hold('preview', req);
  });

  it('holds a hidden project directory when a state ancestor is not a directory', () => {
    using p = fixture();
    const env = { TITUSKIRCH_PROJECT_TOOL: '' };
    assert.equal(
      loaded(probe(p, ['--project'], p.source, env)).mode,
      'ordinary'
    );
    const issues = join(p.home, 'custom');
    mkdirSync(issues);
    const chosen = p.choose({ issues });
    const holder = join(p.env.XDG_STATE_HOME, 'tituskirch-skills');
    const saved = holder + '.moved';
    renameSync(holder, saved);
    writeFileSync(holder, 'occupied');
    for (const args of [['--project'], ['--check', 'write']]) {
      assert.equal(probe(p, args, p.source, env).status, 15);
      assert.equal(probe(p, args).status, 15);
    }
    unlinkSync(holder);
    renameSync(saved, holder);
    assert.equal(loaded(probe(p, ['--project'])).id, chosen.id);
  });

  it('holds a missing project directory with and without the tool before local fallback', () => {
    using p = fixture();
    const file = '.tituskirch-skills.json';
    writeFileSync(join(p.source, file), '{"issue":{"tracker":"local"}}');
    p.git(p.source, 'add', file);
    p.git(p.source, 'commit', '-qm', 'tracker');
    const issues = join(p.home, 'private');
    mkdirSync(issues);
    const chosen = p.choose({ issues });
    renameSync(chosen.state, chosen.state + '.moved');
    for (const args of [['--project'], ['--check', 'write']]) {
      assert.equal(probe(p, args).status, 15);
      assert.equal(
        probe(p, args, p.source, { TITUSKIRCH_PROJECT_TOOL: '' }).status,
        15
      );
    }
    p.hold('status');
    p.hold('resolve');
    p.hold('preview', { refuse: true });
    assert.ok(!existsSync(chosen.state));
    assert.ok(!existsSync(join(p.source, '.agents')));
  });

  it('holds a moved clone with a custom store even without a sibling or helper', () => {
    using p = fixture();
    const issues = join(p.home, 'private');
    mkdirSync(issues);
    const selected = p.choose({ issues });
    const moved = join(p.home, 'renamed');
    renameSync(p.source, moved);
    p.hold('status', {}, moved);
    p.hold('resolve', {}, moved);
    p.hold('preview', { refuse: true }, moved);
    for (const args of [['--project'], ['--check', 'write']]) {
      assert.equal(probe(p, args, moved).status, 15);
      assert.equal(
        probe(p, args, moved, { TITUSKIRCH_PROJECT_TOOL: '' }).status,
        15
      );
    }
    assert.ok(!existsSync(join(moved, '.agents')));
    renameSync(moved, p.source);
    assert.deepEqual(p.run('resolve'), selected);
  });

  it('rejects an in-place rollback of a revoked approval or store grant', () => {
    using p = fixture();
    const { destination } = host(p);
    const meta = bound(p);
    using _refine = acquire(p, meta.run, 'refine:1');
    using _ = acquire(p);
    const { hash } = p.run('create', { ...meta, ...example });
    const target = { ...meta, destination, number: 1 };
    const path = join(p.run('resolve').state, 'binding.json');
    const refine = { ...target, expected: hash, mode: 'append', body: 'More' };
    act(p, { ...meta, action: 'grant-append' });
    const granted = readFileSync(path);
    act(p, { ...meta, action: 'revoke-append' });
    const revoked = readFileSync(path);
    writeFileSync(path, granted);
    p.hold('refine', refine);
    p.hold('resolve');
    writeFileSync(path, revoked);
    p.hold('refine', refine);
    const approved = act(p, { ...target, expected: hash, action: 'approve' });
    const check = { ...target, expected: approved.hash };
    assert.equal(p.run('check', check).approved, true);
    const previous = readFileSync(path);
    const revoke = { ...check, action: 'revoke' };
    interrupt(p, 1, 'authorize', {
      ...revoke,
      operator: true,
      token: p.run('plan', revoke).token
    });
    p.hold('check', check);
    const current = readFileSync(path);
    writeFileSync(path, previous);
    p.hold('check', check);
    assert.equal(probe(p, ['--check', 'write']).status, 15);
    writeFileSync(path, current);
    assert.equal(p.run('read', { number: 1 }).adopted, false);
  });

  it('rejects a restored project directory after revocation', () => {
    using p = fixture();
    const { destination } = host(p);
    const meta = bound(p);
    using _ = acquire(p);
    const created = p.run('create', { ...meta, ...example });
    const target = { ...meta, destination, number: 1 };
    const approved = act(p, {
      ...target,
      expected: created.hash,
      action: 'approve'
    });
    const state = p.run('resolve').state;
    const check = { ...target, expected: approved.hash };
    assert.equal(p.run('check', check).approved, true);
    cpSync(state, state + '.copy', { recursive: true });
    act(p, { ...check, action: 'revoke' });
    p.hold('check', check);
    renameSync(state, state + '.current');
    renameSync(state + '.copy', state);
    p.hold('check', check);
    assert.equal(probe(p, ['--check', 'write']).status, 15);
  });

  it('disabled issue intake leaves explicit local work enabled', () => {
    using p = fixture();
    const meta = bound(p);
    using _refine = acquire(p, meta.run, 'refine:1');
    using _ = acquire(p);
    const created = p.run('create', { ...meta, ...example });
    const file = '.tituskirch-skills.json';
    writeFileSync(
      join(p.source, file),
      '{"issue":false,"work":{"tracker":"local"}}'
    );
    p.git(p.source, 'add', file);
    p.git(p.source, 'commit', '-qm', 'existing work only');
    const { destination } = host(p);
    const target = { ...meta, destination, number: 1 };
    act(p, { ...meta, action: 'grant-append' });
    const refined = p.run('refine', {
      ...target,
      expected: created.hash,
      mode: 'append',
      body: 'existing'
    });
    const approved = act(p, {
      ...target,
      action: 'approve',
      expected: refined.hash
    });
    assert.equal(
      p.run('check', { ...target, expected: approved.hash }).approved,
      true
    );
    p.hold('create', { ...meta, ...example });
    writeFileSync(join(p.source, file), '{"work":false}');
    p.git(p.source, 'commit', '-qam', 'disable work');
    p.git(p.source, 'update-ref', 'refs/remotes/origin/dev', 'HEAD');
    p.hold('check', { ...target, expected: approved.hash });
  });

  it('holds a damaged custom binding even without a sibling candidate', () => {
    using p = fixture();
    const issues = join(p.home, 'private');
    mkdirSync(issues);
    const chosen = p.choose({ issues });
    renameSync(join(chosen.state, 'binding.json'), join(p.home, 'saved'));
    p.hold('status');
    p.hold('resolve');
    p.hold('preview', { refuse: true });
    for (const args of [['--project'], ['--check', 'write']])
      assert.equal(probe(p, args).status, 15);
    assert.equal(p.git(p.source, 'status', '--porcelain'), '');
    assert.ok(!existsSync(join(p.source, '.agents')));
  });

  it('checks a selected revision for conflicting local stores before writes', () => {
    using p = fixture();
    const file = '.tituskirch-skills.json';
    writeFileSync(
      join(p.source, file),
      JSON.stringify({
        issue: { tracker: 'local', local: { dir: 'one' } },
        work: { tracker: 'local', local: { dir: 'two' } }
      })
    );
    p.git(p.source, 'add', file);
    p.git(p.source, 'commit', '-qm', 'earlier paths');
    const old = p.git(p.source, 'rev-parse', 'HEAD');
    p.git(p.source, 'rm', '-q', file);
    p.git(p.source, 'commit', '-qm', 'clear');
    p.files();
    p.choose({ issues: p.issues });
    assert.equal(loaded(probe(p, ['--revision', old])).work.local.dir, 'two');
    assert.equal(probe(p, ['--revision', old, '--check', 'write']).status, 14);
    assert.equal(probe(p, ['--check', 'write']).status, 0);
  });

  it('distinguishes absence, a candidate and refusal even from linked checkouts', () => {
    using p = fixture();
    const linked = join(p.home, 'linked');
    p.git(p.source, 'worktree', 'add', '--detach', '-q', linked);
    mkdirSync(linked + '.tkstack');
    assert.equal(loaded(probe(p, ['--project'], linked)).mode, 'ordinary');
    p.files();
    for (const dir of [p.source, linked]) {
      assert.notEqual(probe(p, [], dir).status, 0);
      assert.notEqual(
        probe(p, [], dir, { TITUSKIRCH_PROJECT_TOOL: '' }).status,
        0
      );
    }
    p.hold('preview', { config: null });
    const refused = p.choose({ refuse: true });
    const recorded = loaded(probe(p, ['--project'], linked));
    assert.deepEqual(recorded, refused);
    assert.equal(recorded.mode, 'ordinary');
    const { state, id: binding } = refused;
    // The guard's own comparison, with the real resolver and store on both sides.
    const worker = join(ROOT, 'skills/work/implement-issue');
    const guard = join(worker, 'templates/worker-guard.py');
    const verify = (project: object | null, mode = 'ordinary') =>
      spawnSync(
        'python3',
        [
          '-I',
          '-c',
          `import json, runpy, sys
guard = runpy.run_path(sys.argv[1])
guard["project_check"](*json.loads(sys.argv[2]))`,
          guard,
          JSON.stringify([linked, project, mode])
        ],
        {
          env: { ...p.env, ...checkoutRuntime(worker) },
          cwd: linked,
          encoding: 'utf8'
        }
      );
    // The guard refuses a tool below a directory that others may write.
    const setup = join(p.home, 'setup');
    copyStandalone('meta/update-tituskirch-skills', setup);
    const own = join(setup, 'templates/project-store.py');
    for (const path of [setup, dirname(own), own]) chmodSync(path, 0o700);
    const project = { state, binding, tool: own };
    const same = verify(project);
    assert.equal(same.status, 0, same.stderr);
    for (const [changed, mode] of [
      [null, 'ordinary'],
      [{ ...project, tool: '' }, 'ordinary'],
      [{ ...project, binding: 'a'.repeat(32) }, 'ordinary'],
      [project, 'external']
    ] as const)
      assert.notEqual(verify(changed, mode).status, 0, mode);
    const proposal = spawnSync(
      'sh',
      [
        join(ROOT, 'scripts/work-loop.sh'),
        'pending-write',
        'local:0017',
        'a'.repeat(40)
      ],
      {
        cwd: linked,
        input: 'new proposal',
        env: {
          ...p.env,
          TITUSKIRCH_PROJECT_STATE: state,
          TITUSKIRCH_PROJECT_BINDING: binding,
          TITUSKIRCH_PROJECT_TOOL: tool
        },
        encoding: 'utf8'
      }
    );
    assert.equal(proposal.status, 0, proposal.stderr);
    assert.equal(loaded(probe(p, [], linked)).language, 'en');
    assert.equal(p.git(p.source, 'status', '--porcelain'), '');
  });
  it('selects one file, preserves detection and prevents private grants or a revision bypass', () => {
    using p = fixture();
    const repo = {
      language: 'en',
      pr: { base: 'release' },
      triageInbox: { comment: false },
      work: { refine: { append: false } }
    };
    writeFileSync(
      join(p.source, '.tituskirch-skills.json'),
      JSON.stringify(repo)
    );
    writeFileSync(
      join(p.source, 'package.json'),
      JSON.stringify({ scripts: { test: 'true' } })
    );
    p.git(p.source, 'add', '.');
    p.git(p.source, 'commit', '-qm', 'preferences');
    p.files();
    const attempted = {
      language: 'de',
      issue: { tracker: 'local' },
      work: {
        refine: { append: true },
        review: { hints: { followUp: { style: 'issue' } } }
      },
      trust: { test: true },
      trustedBots: [{ id: 3, login: 'unknown' }],
      release: { promote: 'auto' },
      mergeDeps: { merge: 'all' },
      triageInbox: { comment: true },
      superviseRepo: { closeAccepted: true }
    };
    writeFileSync(p.config, JSON.stringify(attempted));
    const selected = p.choose({ config: p.config, issues: p.issues });
    const linked = join(p.home, 'linked');
    p.git(p.source, 'worktree', 'add', '--detach', '-q', linked);
    const worker = {
      HOME: join(p.home, 'worker'),
      XDG_STATE_HOME: '',
      TITUSKIRCH_PROJECT_BINDING: selected.id,
      TITUSKIRCH_PROJECT_STATE: selected.state
    };
    for (const cwd of [p.source, linked]) {
      const project = loaded(probe(p, ['--project'], cwd, worker));
      assert.equal(project.id, selected.id);
      assert.equal(project.issues, p.issues);
      assert.equal(project.config, p.config);
      assert.equal(project.preferences, undefined);
      const effective = loaded(probe(p, ['--with-provenance'], cwd, worker));
      assert.equal(effective.config.language, 'de');
      assert.equal(effective.config.work.tracker, 'local');
      assert.equal(effective.config.verify, 'npm run test');
      assert.notEqual(effective.config.pr?.base, 'release');
      assert.ok(
        effective.keys.some(
          (k: { layer: string; path: string[] }) =>
            k.layer === 'external' && k.path.join('.') === 'language'
        )
      );
      assert.equal(
        loaded(probe(p, ['--detect'], cwd, worker)).sources.language,
        'external'
      );
      for (const path of [
        'trust.test',
        'trustedBots',
        'release.promote',
        'mergeDeps.merge',
        'triageInbox.comment',
        'superviseRepo.closeAccepted',
        'work.refine.append',
        'work.review.hints.followUp.style'
      ]) {
        assert.ok(
          !path.split('.').reduce((v, k) => v?.[k], effective.config),
          path
        );
      }
      const evidence = loaded(probe(p, ['--grant-evidence'], cwd, worker));
      assert.notEqual(evidence.committed?.work?.refine?.append, true);
      assert.deepEqual(
        loaded(
          probe(p, ['--committed-only', '--revision', 'HEAD'], cwd, worker)
        ),
        repo
      );
    }
    assert.notEqual(
      probe(p, ['--project'], linked, {
        ...worker,
        TITUSKIRCH_PROJECT_BINDING: 'a'.repeat(32)
      }).status,
      0
    );
    assert.notEqual(
      probe(p, [], linked, { ...worker, TITUSKIRCH_PROJECT_TOOL: '' }).status,
      0
    );
    writeFileSync(p.config, '{}');
    assert.notEqual(probe(p, ['--check', 'write']).status, 0);
    assert.equal(existsSync(join(p.source, '.agents')), false);
  });
  it('preserves tracker-only preferences and stops incomplete or ambiguous local writes', () => {
    using p = fixture();
    p.files();
    const cfg = join(p.sibling, 'config.yml');
    writeFileSync(cfg, 'language: de\nissue:\n  tracker: local\n');
    p.choose({ config: cfg });
    assert.equal(loaded(probe(p)).language, 'de');
    assert.notEqual(probe(p, ['--check', 'work']).status, 0);
    assert.notEqual(probe(p, ['--check', 'write']).status, 0);
    assert.equal(existsSync(join(p.source, '.agents')), false);
    writeFileSync(
      cfg,
      'issue:\n  tracker: local\n  local:\n    dir: first\nwork:\n  local:\n    dir: second\n'
    );
    p.choose({ config: cfg, issues: p.issues });
    assert.notEqual(probe(p, ['--check', 'refine']).status, 0);
    assert.notEqual(probe(p, ['--check', 'write']).status, 0);
    p.choose({ issues: p.issues });
    const active = loaded(probe(p, ['--project']));
    assert.equal(active.issues, p.issues);
    assert.equal(active.config, null);
    assert.equal(loaded(probe(p)).language, 'en');
    assert.equal(loaded(probe(p)).issue?.tracker, undefined);
    assert.equal(p.git(p.source, 'status', '--porcelain'), '');
  });
});

describe('external transfer', () => {
  const ordinary = '.tituskirch-skills.json';
  const records = '.tituskirch-skills.records.json';
  const filename = '0042-item.md';
  const raw =
    "---\r\nnumber: 42\r\ntitle: 'Plan'\r\nstate: approved\r\n---\r\nbytes";
  const evidence = 'Loops stopped, drafts and pending work reconciled';
  const confirm = (p: Box, request: object) => ({
    ...request,
    operator: true,
    token: p.run('transfer-preview', request).token
  });
  const commit = (p: Box) => {
    p.git(p.source, 'add', '.');
    p.git(p.source, 'commit', '-qm', 'separate approved change');
  };
  const migration = (p: Box) => ({
    domain: 'issues',
    action: 'migrate',
    source: join(p.source, '.agents/issues'),
    target: p.issues,
    evidence
  });

  it('withdraws a checkout migration when setup selects private preferences', () => {
    using p = fixture();
    const source = join(p.source, ordinary);
    const original = '{"work":{"parallel":true}}';
    const candidate = join(p.home, 'candidate');
    writeFileSync(source, original);
    commit(p);
    writeFileSync(candidate, '{}');
    const env = { ...p.env, TITUSKIRCH_PROJECT_TOOL: tool };
    const migrate = (action: string, ...args: string[]) =>
      spawnSync(
        'python3',
        [
          join(dirname(tool), 'migrate.py'),
          action,
          join(ROOT, 'tituskirch-skills.schema.json'),
          candidate,
          ...args,
          '--claims',
          '0'
        ],
        { cwd: p.source, env, encoding: 'utf8' }
      );
    const tokenFromPreview = () => {
      const plan = migrate('preview');
      assert.equal(plan.status, 0, plan.stderr);
      return /^Confirm: (\w+)$/m.exec(plan.stdout)![1]!;
    };
    const token = tokenFromPreview();
    assert.equal(migrate('confirm', token).status, 0);
    const refused = p.choose({ refuse: true });
    Object.assign(env, {
      TITUSKIRCH_PROJECT_STATE: refused.state,
      TITUSKIRCH_PROJECT_BINDING: refused.id
    });
    assert.equal(p.run('resolve').mode, 'ordinary');
    assert.notEqual(migrate('confirm', token).status, 0);
    const fresh = tokenFromPreview();
    const confirmed = migrate('confirm', fresh);
    assert.equal(confirmed.status, 0, confirmed.stderr);
    const receipt = /^Read-back: (\w+)$/m.exec(confirmed.stdout)![1]!;
    p.files();
    p.choose({ config: p.config });
    assert.equal(p.run('resolve').mode, 'external');
    for (const result of [migrate('confirm', fresh), migrate('preview')]) {
      assert.notEqual(result.status, 0);
      assert.match(result.stderr, /private.*unchanged.*preview/);
      assert.doesNotMatch(
        result.stdout + result.stderr,
        /Confirm:|Read-back:|language/
      );
    }
    p.choose({ refuse: true });
    assert.equal(p.run('resolve').mode, 'ordinary');
    const stale = migrate('confirm', fresh);
    assert.notEqual(stale.status, 0);
    assert.match(stale.stderr, /preview changed/);
    assert.doesNotMatch(stale.stdout, /Read-back:/);
    assert.equal(readFileSync(candidate, 'utf8'), '{}');
    assert.equal(readFileSync(source, 'utf8'), original);
    assert.equal(readFileSync(p.config, 'utf8'), '{"language":"de"}');

    const current = migrate('confirm', tokenFromPreview());
    assert.equal(current.status, 0, current.stderr);
    const renewed = /^Read-back: (\w+)$/m.exec(current.stdout)![1]!;
    overwriteExisting(source, '{}');
    assert.notEqual(migrate('read-back', receipt).status, 0);
    assert.equal(migrate('read-back', renewed).status, 0);
  });

  it('keeps both config copies when a newer choice lands after publication', () => {
    using p = fixture();
    const source = join(p.source, ordinary);
    const target = p.config;
    const req = {
      domain: 'config',
      action: 'migrate',
      source,
      target,
      evidence
    };
    const original = '{"work":{"cap":2},"grilling":false}';
    const newer = '{"work":{"cap":1},"grilling":false}';
    mkdirSync(p.sibling);
    writeFileSync(source, original);
    commit(p);
    const go = confirm(p, req);
    interrupt(p, 3, 'transfer', go);
    assert.equal(readFileSync(target, 'utf8'), original);
    overwriteExisting(source, newer);
    commit(p);
    p.hold('transfer', go);
    const conflict = p.call('transfer-preview', req);
    assert.notEqual(conflict.status, 0);
    assert.match(conflict.stderr, /config transfer.*keep both.*preview/);
    assert.doesNotMatch(conflict.stderr, /cap|grilling/);
    assert.equal(readFileSync(source, 'utf8'), newer);
    assert.equal(readFileSync(target, 'utf8'), original);
    p.hold('resolve');

    // With the newer choice preserved in Git, restore the confirmed input.
    overwriteExisting(source, original);
    commit(p);
    p.hold('transfer', go);
    const fresh = confirm(p, req);
    assert.notEqual(fresh.token, go.token);
    assert.equal(p.run('transfer', fresh).config, target);
    assert.equal(p.git(p.source, 'show', 'HEAD~:' + ordinary), newer);
    assert.equal(readFileSync(target, 'utf8'), original);
  });

  it('requires fresh confirmation of an interrupted first migration across main config drift', () => {
    for (const step of [1, 4]) {
      using p = fixture();
      const req = migration(p);
      mkdirSync(req.source, { recursive: true });
      mkdirSync(req.target, { recursive: true });
      writeFileSync(join(req.source, filename), raw);
      commit(p);
      const initial = p.git(p.source, 'rev-parse', 'HEAD');
      const go = confirm(p, req);
      interrupt(p, step, 'transfer', go);
      writeFileSync(join(p.source, ordinary), '{}');
      commit(p);
      const head = p.git(p.source, 'rev-parse', 'HEAD');
      p.hold('resolve');
      p.hold('preview', { refuse: true });
      p.hold('transfer', go);
      const other = join(p.home, 'other');
      mkdirSync(other);
      p.hold('transfer-preview', { ...req, target: other });
      const renewed = p.run('transfer-preview', req);
      assert.equal(renewed.head, head);
      assert.notEqual(renewed.token, go.token);
      assert.equal(renewed.origin.revision, step === 1 ? head : initial);
      assert.equal(
        p.run('transfer', { ...go, token: renewed.token }).issues,
        req.target
      );
      assert.deepEqual(p.run('history').origin, renewed.origin);
      assert.equal(readFileSync(join(req.target, filename), 'utf8'), raw);
    }
  });
  it('resumes fresh migration at durable boundaries and switches only after readback', () => {
    using p = fixture();
    const req = migration(p);
    mkdirSync(req.source, { recursive: true });
    mkdirSync(req.target, { recursive: true });
    const file = join(req.source, filename);
    writeFileSync(file, raw);
    p.hold('transfer-preview', req);
    commit(p);
    const head = p.git(p.source, 'rev-parse', 'HEAD');
    const linked = join(p.home, 'linked');
    p.git(p.source, 'worktree', 'add', '--detach', '-q', linked);
    const info = p.run('transfer-preview', req, linked);
    assert.deepEqual(info.renew, [42]);
    assert.equal(info.origin.revision, head);
    const go = { ...req, token: info.token, operator: true };
    p.hold('transfer', { ...go, operator: false });
    p.hold('transfer', { ...go, evidence: 'changed' });
    // The independent directory receipt precedes the four migration writes.
    for (let n = 0; n < 5; n++) {
      interrupt(p, 1, 'transfer', go);
      assert.equal(p.run('status', {}, linked).mode, 'unconfirmed');
    }
    const copy = join(req.target, filename);
    writeFileSync(copy, 'outside edit');
    p.hold('transfer', go);
    assert.equal(readFileSync(copy, 'utf8'), 'outside edit');
    writeFileSync(copy, raw);
    interrupt(p, 1, 'transfer', go);
    assert.equal(p.run('resolve', {}, linked).issues, req.target);
    p.hold('transfer', go);
    const log = p.run('history');
    assert.deepEqual(log.origin, info.origin);
    assert.deepEqual(log.entries, []);
    assert.equal(
      p.run('read', { number: 42 }).hash,
      log.origin.hashes[filename]
    );
    assert.equal(readFileSync(file, 'utf8'), raw);
    assert.equal(p.git(p.source, 'rev-parse', 'HEAD'), head);
    assert.equal(p.git(p.source, 'status', '--porcelain'), '');
  });

  it('holds common and linked locks, active leases, proposals, drafts and interrupted writes', () => {
    using p = fixture();
    const meta = bound(p);
    const req = {
      ...migration(p),
      source: p.issues,
      target: join(p.home, 'new')
    };
    mkdirSync(req.target);
    const linked = join(p.home, 'linked');
    p.git(p.source, 'worktree', 'add', '--detach', '-q', linked);
    const admin = p.git(linked, 'rev-parse', '--absolute-git-dir');
    const tree = join(admin, 'tituskirch-skills/work/tree.lock');
    const go = confirm(p, req);
    const alias = join(p.home, 'redirected');
    symlinkSync(linked, alias);
    for (const target of [linked, alias, join(p.source, '.git'), req.source])
      p.hold('transfer-preview', { ...req, target });
    mkdirSync(tree, { recursive: true });
    p.hold('transfer', go);
    renameSync(tree, tree + '-released');
    const lease = join(admin, 'tituskirch-skills/work/leases/42');
    mkdirSync(lease, { recursive: true });
    p.hold('transfer-preview', { ...req, preserved: 'separate copy' });
    renameSync(lease, tree + '-old');
    const path = join(p.issues, filename);
    for (const state of ['refining', 'implementing']) {
      writeFileSync(path, raw.replace('approved', state));
      p.hold('transfer-preview', req);
    }
    writeFileSync(path, raw);
    const draft = join(p.issues, '.draft');
    writeFileSync(draft, 'private');
    p.hold('transfer-preview', req);
    const keep = { ...req, preserved: 'separate private archive' };
    const prior = confirm(p, keep);
    const proposal = join(
      p.source,
      '.git/tituskirch-skills/work/refine-proposals'
    );
    mkdirSync(proposal, { recursive: true });
    writeFileSync(join(proposal, 'pending'), 'more');
    p.hold('transfer', prior);
    const next = confirm(p, keep);
    {
      using _ = acquire(p);
      p.hold('transfer', next);
      interrupt(p, 1, 'create', { ...meta, ...example });
    }
    p.hold('transfer-preview', keep);
    assert.equal(existsSync(join(req.target, '.tkstack-owner')), false);
    assert.equal(readFileSync(draft, 'utf8'), 'private');
  });

  it('pins real private proposals and drafts through both transfer scans', () => {
    using p = fixture();
    const { binding } = bound(p);
    const boundInfo = p.run('resolve');
    const target = join(p.home, 'different');
    mkdirSync(target);
    const req = { ...migration(p), source: p.issues, target };
    const prior = confirm(p, req);
    const write = spawnSync(
      'sh',
      [
        join(ROOT, 'scripts/work-loop.sh'),
        'pending-write',
        'local:0042',
        'a'.repeat(40)
      ],
      {
        cwd: p.source,
        input: 'private pending',
        encoding: 'utf8',
        env: {
          ...p.env,
          TITUSKIRCH_PROJECT_STATE: boundInfo.state,
          TITUSKIRCH_PROJECT_BINDING: binding,
          TITUSKIRCH_PROJECT_TOOL: tool
        }
      }
    );
    assert.equal(write.status, 0, write.stderr);
    const proposal = JSON.parse(write.stdout).path;
    assert.equal(readFileSync(proposal, 'utf8'), 'private pending');
    p.hold('transfer', prior);
    p.hold('transfer-preview', req);
    const keep = { ...req, preserved: 'private offline preservation' };
    const preview = p.run('transfer-preview', keep);
    assert.deepEqual(Object.keys(preview.pending), [proposal]);
    const drafts = join(boundInfo.state, binding, 'drafts');
    mkdirSync(drafts, { mode: 0o700 });
    writeFileSync(join(drafts, 'new'), 'changed');
    p.hold('transfer', { ...keep, token: preview.token, operator: true });
    const after = p.run('transfer', confirm(p, keep));
    assert.notEqual(after.id, binding);
    assert.equal(readFileSync(proposal, 'utf8'), 'private pending');
    assert.equal(readFileSync(join(drafts, 'new'), 'utf8'), 'changed');
  });

  it('never merges stores or carries authority and keeps the original journal', () => {
    using p = fixture();
    const meta = bound(p);
    {
      using _ = acquire(p);
      p.run('create', { ...meta, ...example });
    }
    const req = {
      ...migration(p),
      source: p.issues,
      target: join(p.home, 'private store')
    };
    const state = join(p.run('resolve').state, 'binding.json');
    const prior = JSON.parse(readFileSync(state, 'utf8'));
    const rights = { authority: [1], grants: [2], links: [3] };
    seedBinding(p, { ...prior, ...rights });
    const journal = join(p.issues, '.tkstack-journal');
    const before = readFileSync(journal);
    mkdirSync(req.target);
    const collision = join(req.target, filename);
    writeFileSync(collision, raw);
    assert.deepEqual(p.run('transfer-preview', req).collisions, [filename]);
    p.hold('transfer', confirm(p, req));
    assert.equal(readFileSync(collision, 'utf8'), raw);
    renameSync(collision, join(p.home, 'saved'));
    const move = confirm(p, req);
    interrupt(p, 2, 'transfer', move);
    assert.equal(p.run('resolve').issues, p.issues);
    const after = p.run('transfer', move);
    assert.equal(after.issues, req.target);
    assert.equal(p.run('history').origin.checkpoint, prior.issues.checkpoint);
    assert.deepEqual(readFileSync(journal), before);
    const current = JSON.parse(readFileSync(state, 'utf8'));
    for (const key of Object.keys(rights)) assert.equal(key in current, false);
    assert.equal(p.run('list').issues[0].number, 1);
  });

  it('requires a separate verified stage and exact committed tracker before returning', () => {
    using p = fixture();
    bound(p);
    writeFileSync(join(p.issues, filename), raw);
    const target = join(p.home, 'for return');
    mkdirSync(target);
    const req = { ...migration(p), source: p.issues, action: 'stage', target };
    const repo = migration(p).source;
    const back = { ...req, action: 'return', repo };
    mkdirSync(repo, { recursive: true });
    const path = join(repo, filename);
    writeFileSync(path, raw);
    commit(p);
    p.hold('transfer-preview', back);
    const stage = confirm(p, req);
    interrupt(p, 2, 'transfer', stage);
    p.hold('transfer-preview', back);
    assert.equal(p.run('transfer', stage).staged, target);
    assert.equal(p.run('resolve').issues, p.issues);
    p.hold('transfer-preview', { ...back, repo: target });
    writeFileSync(path, raw + 'different');
    commit(p);
    writeFileSync(path, raw);
    p.hold('transfer-preview', back);
    commit(p);
    const go = confirm(p, back);
    writeFileSync(join(target, filename), 'lost');
    p.hold('transfer', go);
    writeFileSync(join(target, filename), raw);
    assert.equal(p.run('transfer', go).mode, 'ordinary');
    assert.equal(readFileSync(join(p.issues, filename), 'utf8'), raw);
    assert.equal(readFileSync(path, 'utf8'), raw);
    assert.equal(p.git(p.source, 'status', '--porcelain'), '');
  });

  it('keeps records opt-in and checks committed leases even for a config-only move', () => {
    using p = fixture();
    const source = join(p.source, ordinary);
    writeFileSync(source, '{}');
    writeFileSync(join(p.source, records), '{}');
    const directory = migration(p).source;
    mkdirSync(directory, { recursive: true });
    const issue = join(directory, filename);
    writeFileSync(issue, raw.replace('approved', 'implementing'));
    commit(p);
    mkdirSync(p.sibling);
    const req = {
      domain: 'config',
      action: 'migrate',
      source,
      target: p.config,
      evidence
    };
    writeFileSync(issue, raw);
    p.hold('transfer-preview', req);
    commit(p);
    const go = confirm(p, req);
    p.hold('transfer', { ...go, records: true });
    assert.equal(p.run('transfer', go).config, p.config);
    assert.equal(existsSync(join(p.sibling, records)), false);
    assert.equal(readFileSync(join(p.source, records), 'utf8'), '{}');
    assert.equal(p.run('resolve').issues, null);
  });

  it('moves config and optional records independently while preserving the active tracker', () => {
    using p = fixture();
    bound(p);
    const source = join(p.source, ordinary);
    const target = join(p.sibling, 'private.json');
    const localRecords = join(p.source, records);
    const externalRecords = join(p.sibling, records);
    writeFileSync(source, '{}\n');
    writeFileSync(localRecords, '{}\n');
    commit(p);
    const state = join(p.run('resolve').state, 'binding.json');
    const prior = JSON.parse(readFileSync(state, 'utf8'));
    prior.grants = ['private'];
    seedBinding(p, prior);
    const req = {
      domain: 'config',
      action: 'migrate',
      source,
      target,
      records: true,
      evidence
    };
    writeFileSync(externalRecords, 'occupied');
    p.hold('transfer', confirm(p, req));
    assert.throws(() => readFileSync(target), { code: 'ENOENT' });
    renameSync(externalRecords, externalRecords + '.saved');
    const go = confirm(p, req);
    interrupt(p, 2, 'transfer', go);
    assert.equal(p.run('resolve').config, null);
    assert.equal(p.run('transfer', go).config, target);
    assert.equal(readFileSync(externalRecords, 'utf8'), '{}\n');
    overwriteExisting(target, '{"language":"en"}\n');
    p.choose({ config: target, issues: p.issues });
    const folder = join(p.home, 'out');
    mkdirSync(folder);
    const stage = {
      ...req,
      action: 'stage',
      source: target,
      target: join(folder, 'config.json')
    };
    p.run('transfer', confirm(p, stage));
    const back = { ...stage, action: 'return', repo: source };
    p.hold('transfer-preview', back);
    cpSync(stage.target, source);
    commit(p);
    const result = p.run('transfer', confirm(p, back));
    assert.equal(result.config, null);
    assert.equal(result.issues, p.issues);
    const current = JSON.parse(readFileSync(state, 'utf8'));
    assert.deepEqual(current.issues, prior.issues);
    assert.deepEqual(current.grants, prior.grants);
    assert.equal(readFileSync(localRecords, 'utf8'), '{}\n');
    assert.equal(readFileSync(source, 'utf8'), readFileSync(target, 'utf8'));
  });
});

describe('external issue numbering', () => {
  // Simulate stores written before the binding recorded an allocation limit.
  const legacy = (p: Box) => {
    const path = join(p.run('resolve').state, 'binding.json');
    const data = JSON.parse(readFileSync(path, 'utf8'));
    delete data.highest;
    seedBinding(p, data);
  };

  it('reserves unadopted inventory even if removed before confirmation recovery', () => {
    using p = fixture();
    p.files();
    const path = join(p.issues, '0042-plan.md');
    writeFileSync(path, '---\nnumber: 42\ntitle: Plan\n---\nNotes');
    const selection = { issues: p.issues };
    interrupt(p, 2, 'bind', {
      ...selection,
      token: p.run('preview', selection).token,
      operator: true
    });
    unlinkSync(path);
    const { id } = p.run('recover-binding', { operator: true });
    using _ = acquire(p);
    const request = { ...example, binding: id, run: 'store-run' };
    assert.equal(p.run('create', request).number, 43);
  });

  it('reserves an existing issue even if its first edit was not applied', () => {
    using p = fixture();
    const meta = bound(p);
    using _ = acquire(p);
    const path = join(p.issues, '0005-plan.md');
    writeFileSync(path, '---\nnumber: 5\ntitle: Plan\n---\nNotes');
    const { hash } = p.run('read', { number: 5 });
    interrupt(p, 4, 'hold', {
      ...meta,
      expected: hash,
      number: 5,
      operator: true,
      held: true
    });
    assert.equal(p.run('recover', meta).outcome, 'not-applied');
    unlinkSync(path);
    assert.equal(p.run('create', { ...meta, ...example }).number, 6);
  });

  for (const versioned of [false, true]) {
    it(`keeps completed numbers after removal and revocation, private Git = ${versioned}`, () => {
      using p = fixture();
      const meta = bound(p);
      if (versioned) p.git(p.issues, 'init', '-q');
      using _ = acquire(p);
      const request = { ...meta, ...example };
      const first = p.run('create', request);
      if (versioned) {
        p.git(p.issues, 'add', '.');
        p.git(p.issues, 'commit', '-qm', 'private snapshot');
      }
      const path = join(p.issues, '0001-example.md');
      renameSync(path, join(p.home, 'saved'));
      assert.equal(p.run('create', request).number, 2);
      renameSync(join(p.home, 'saved'), path);
      assert.equal(p.run('read', { number: 1 }).hash, first.hash);
      const { hash } = p.run('read', { number: 2 });
      act(p, { ...meta, action: 'revoke', number: 2, expected: hash });
      unlinkSync(join(p.issues, '0002-example.md'));
      if (versioned) legacy(p);
      assert.equal(p.run('create', request).number, 3);
      assert.deepEqual(
        p.run('history').entries.map((e: { number: number }) => e.number),
        [1, 2, 3]
      );
    });

    it(`reserves handwritten numbers without journal writes, private Git = ${versioned}`, () => {
      using p = fixture();
      const { destination } = host(p);
      const meta = bound(p);
      if (versioned) p.git(p.issues, 'init', '-q');
      using _ = acquire(p);
      for (const number of [7, 12]) {
        const path = join(
          p.issues,
          `${String(number).padStart(4, '0')}-found.md`
        );
        writeFileSync(
          path,
          `---\nnumber: ${number}\ntitle: Plan\nstate: approved\n---\nNotes`
        );
        const expected = p.run('read', { number }).hash;
        const request = { ...meta, number, expected };
        act(p, { ...request, action: 'adopt' });
        if (number === 7) {
          act(p, { ...request, action: 'approve', destination });
          if (versioned) legacy(p);
        } else {
          act(p, { ...request, action: 'revoke' });
        }
        unlinkSync(path);
        assert.equal(
          p.run('create', { ...meta, ...example }).number,
          number + 1
        );
      }
      const { entries } = p.run('history');
      assert.deepEqual(
        entries.map((e: { transition: string }) => e.transition),
        ['create', 'create']
      );
    });

    it(`carries missing numbers across migrations, private Git = ${versioned}`, () => {
      using p = fixture();
      const source = join(p.source, '.agents/issues');
      mkdirSync(source, { recursive: true });
      const name = '0042-item.md';
      writeFileSync(
        join(source, name),
        '---\nnumber: 42\ntitle: Plan\n---\nBody'
      );
      p.git(p.source, 'add', '.');
      p.git(p.source, 'commit', '-qm', 'original tracker');
      const migrate = (from: string, target: string) => {
        mkdirSync(target, { recursive: true });
        if (versioned) p.git(target, 'init', '-q');
        const req = {
          domain: 'issues',
          action: 'migrate',
          source: from,
          target,
          evidence: 'Drained and reconciled'
        };
        const { token } = p.run('transfer-preview', req);
        const { id } = p.run('transfer', { ...req, token, operator: true });
        return { binding: id, run: 'store-run' };
      };
      const first = migrate(source, p.issues);
      if (versioned) legacy(p);
      unlinkSync(join(p.issues, name));
      {
        using _ = acquire(p);
        assert.equal(p.run('create', { ...first, ...example }).number, 43);
      }
      unlinkSync(join(p.issues, '0043-example.md'));
      if (versioned) legacy(p);
      const second = migrate(p.issues, join(p.home, 'new store'));
      using _ = acquire(p);
      assert.equal(p.run('create', { ...second, ...example }).number, 44);
    });
  }
});
