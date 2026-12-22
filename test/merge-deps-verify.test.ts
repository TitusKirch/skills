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
import { ROOT, checkoutRuntime } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/merge-deps/REFERENCE.md'),
  'utf8'
);

function runRecipe(
  config: object,
  options: {
    cwd: string;
    skill: string;
    sha: string;
    install: string;
    detected?: string;
    args?: string[];
  }
) {
  const recipe =
    /# dependency-verification:begin\n([\s\S]*?)# dependency-verification:end/.exec(
      reference
    )?.[1];
  assert.ok(recipe, 'the dependency verification recipe is published');
  const { cwd, skill, sha, install, detected = '', args = [] } = options;
  return spawnSync('sh', ['-c', recipe, 'sh', ...args], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      ...(skill.startsWith(join(ROOT, 'skills/'))
        ? checkoutRuntime(skill)
        : {}),
      skill,
      sha,
      resolved: JSON.stringify(config),
      install,
      detected
    }
  });
}

function verify(config: object, detected = '') {
  const skill = mkdtempSync(join(tmpdir(), 'merge-deps-verify-'));
  try {
    mkdirSync(join(skill, 'templates'));
    writeFileSync(
      join(skill, 'templates/verify-run.sh'),
      'while [ "$1" != -- ]; do shift; done\nshift\nexec "$@"\n'
    );
    return runRecipe(config, {
      cwd: skill,
      skill,
      sha: '1111111111111111111111111111111111111111',
      install: 'echo install',
      detected
    });
  } finally {
    rmSync(skill, { recursive: true, force: true });
  }
}

it('installs once and runs an identical configured check once', () => {
  const done = verify({
    verify: 'echo project',
    mergeDeps: { verify: 'echo project' }
  });
  assert.equal(done.status, 0, done.stderr);
  assert.equal(done.stdout, 'install\nproject\n');
});

it('runs a distinct check after the full project gate and keeps its failure', () => {
  const done = verify({
    verify: 'echo project',
    mergeDeps: { verify: 'echo legacy; exit 7' },
    verifyTiers: [{ command: 'echo narrow' }]
  });
  assert.equal(done.status, 7);
  assert.equal(done.stdout, 'install\nproject\nlegacy\n');
  assert.match(done.stderr, /mergeDeps\.verify awaits a maintainer decision/);
  assert.match(done.stderr, /Project check exit: 0\nLegacy check exit: 7/);
});

it('keeps a failed project verdict when the legacy check passes', () => {
  const done = verify({
    verify: 'echo project; exit 5',
    mergeDeps: { verify: 'echo legacy' }
  });
  assert.equal(done.status, 5);
  assert.equal(done.stdout, 'install\nproject\nlegacy\n');
  assert.match(done.stderr, /Project check exit: 5\nLegacy check exit: 0/);
});

it('holds with no project command even when a legacy check is configured', () => {
  const done = verify({ verify: null, mergeDeps: { verify: 'echo legacy' } });
  assert.equal(done.status, 3);
  assert.equal(done.stdout, '');
  assert.match(done.stderr, /no project verification command/);
  assert.match(done.stderr, /mergeDeps\.verify awaits a maintainer decision/);
});

it('runs identical detected and legacy commands once but still reports migration', () => {
  const done = verify(
    { mergeDeps: { verify: 'echo project' } },
    'echo project'
  );
  assert.equal(done.status, 0, done.stderr);
  assert.equal(done.stdout, 'install\nproject\n');
  assert.match(done.stderr, /mergeDeps\.verify awaits a maintainer decision/);
});

it('compares literal strings, including trailing newlines', () => {
  const done = verify({
    verify: 'echo project',
    mergeDeps: { verify: 'echo project\n' }
  });
  assert.equal(done.status, 0, done.stderr);
  assert.equal(done.stdout, 'install\nproject\nproject\n');
});

function dependencyPolicy(cwd: string) {
  const skill = join(ROOT, 'skills/repo/merge-deps');
  const recipe =
    /# dependency-policy:begin\n([\s\S]*?)# dependency-policy:end/.exec(
      reference
    )?.[1];
  assert.ok(recipe);
  const resolved = spawnSync(
    'sh',
    ['-c', `${recipe}\nprintf '%s' "$resolved"`],
    {
      cwd,
      encoding: 'utf8',
      env: { ...process.env, ...checkoutRuntime(skill), skill }
    }
  );
  assert.equal(resolved.status, 0, resolved.stderr);
  return JSON.parse(resolved.stdout) as { verifyRefs: string[] };
}

it('uses only committed dependency checks and refs, even with conflicting private and draft overrides', () => {
  const cwd = mkdtempSync(join(tmpdir(), 'merge-deps-refs-'));
  try {
    const git = (...args: string[]) => {
      const result = spawnSync('git', args, { cwd, encoding: 'utf8' });
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    git('init', '-q');
    const config = join(cwd, '.tituskirch-skills.json');
    const policy = {
      verify: 'echo project',
      mergeDeps: { verify: 'echo legacy' },
      verifyRefs: ['origin/dev']
    };
    writeFileSync(config, JSON.stringify(policy));
    git('add', config);
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '-qm',
      'policy'
    );
    const pinned = git('rev-parse', 'HEAD');
    const next = { ...policy, verifyRefs: ['origin/main'] };
    writeFileSync(config, JSON.stringify(next));
    git(
      '-c',
      'user.name=Test',
      '-c',
      'user.email=test@example.invalid',
      'commit',
      '-qam',
      'next'
    );
    for (const file of [config, join(cwd, '.tituskirch-skills.local.json')]) {
      writeFileSync(
        file,
        JSON.stringify({
          verify: 'true',
          mergeDeps: { verify: 'true' },
          verifyRefs: []
        })
      );
    }
    const resolved = dependencyPolicy(cwd);
    assert.deepEqual(resolved, next);
    const skill = join(ROOT, 'skills/repo/merge-deps');
    const earlier = spawnSync(
      'sh',
      [
        join(skill, 'templates/resolve-config.sh'),
        '--with-provenance',
        '--revision',
        pinned,
        '--check',
        'verify'
      ],
      {
        cwd,
        encoding: 'utf8',
        env: { ...process.env, ...checkoutRuntime(skill) }
      }
    );
    assert.equal(earlier.status, 0, earlier.stderr);
    assert.deepEqual(
      JSON.parse(earlier.stdout).config.verifyRefs,
      policy.verifyRefs
    );
    assert.equal(verify(resolved).stdout, 'install\nproject\nlegacy\n');
  } finally {
    rmSync(cwd, { recursive: true, force: true });
  }
});

const isolated =
  spawnSync('bwrap', ['--unshare-all', '--ro-bind', '/', '/', 'true'], {
    stdio: 'ignore'
  }).status === 0 &&
  spawnSync('sh', ['-c', 'command -v prlimit timeout'], { stdio: 'ignore' })
    .status === 0;

it(
  'both checks see the dependency head lockfile and required ref in one isolated run',
  { skip: !isolated },
  () => {
    const cwd = mkdtempSync(join(tmpdir(), 'merge-deps-head-'));
    try {
      const git = (...args: string[]) => {
        const done = spawnSync('git', args, { cwd, encoding: 'utf8' });
        assert.equal(done.status, 0, done.stderr);
        return done.stdout.trim();
      };
      git('init', '-q');
      git('config', 'user.name', 'Test');
      git('config', 'user.email', 'test@example.invalid');
      const lockfile = join(cwd, 'pnpm-lock.yaml');
      writeFileSync(lockfile, 'base\n');
      git('add', 'pnpm-lock.yaml');
      git('commit', '-qm', 'base');
      const base = git('rev-parse', 'HEAD');
      git('update-ref', 'refs/remotes/origin/dev', base);
      writeFileSync(lockfile, 'dependency head\n');
      git('commit', '-qam', 'dependency head');
      const sha = git('rev-parse', 'HEAD');
      writeFileSync(lockfile, 'working tree\n');

      const config = {
        verify: `test "$(git rev-parse HEAD)" = ${sha} && test "$(git rev-parse origin/dev)" = ${base} && grep -qx 'dependency head' installed`,
        mergeDeps: { verify: "grep -qx 'dependency head' installed" }
      };
      const options = {
        cwd,
        skill: join(ROOT, 'skills/repo/merge-deps'),
        sha,
        install: 'cp pnpm-lock.yaml installed'
      };
      const runWithRef = (ref: string) => {
        const path = join(cwd, '.tituskirch-skills.json');
        writeFileSync(path, JSON.stringify({ ...config, verifyRefs: [ref] }));
        git('add', path);
        git('commit', '-qm', 'set required ref');
        writeFileSync(
          join(cwd, '.tituskirch-skills.local.json'),
          '{"verifyRefs":[]}'
        );
        const policy = dependencyPolicy(cwd);
        return runRecipe(policy, {
          ...options,
          args: policy.verifyRefs.flatMap((name) => ['--ref', name])
        });
      };
      const verified = runWithRef('origin/dev');
      assert.equal(verified.status, 0, verified.stderr);
      assert.match(verified.stdout, /"verdict":"green"/);
      assert.match(
        verified.stderr,
        /Project check exit: 0\nLegacy check exit: 0/
      );

      const unavailable = runWithRef('origin/missing');
      assert.equal(unavailable.status, 3, unavailable.stderr);
      assert.match(
        unavailable.stdout,
        /"verdict":"unavailable"[^\n]*origin\/missing/
      );
      assert.doesNotMatch(unavailable.stderr, /Project check exit/);

      assert.equal(readFileSync(lockfile, 'utf8'), 'working tree\n');
    } finally {
      rmSync(cwd, { recursive: true, force: true });
    }
  }
);
