import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { test, type TestContext } from 'node:test';
import { ROOT } from './helpers.ts';

const cases = 'skills/repo/example/evals/evals.json';

function repository(t: TestContext) {
  const cwd = mkdtempSync(join(tmpdir(), 'eval-inventory-'));
  t.after(() => rmSync(cwd, { force: true, recursive: true }));
  const env = {
    ...process.env,
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CONFIG_NOSYSTEM: '1'
  };
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, env, encoding: 'utf8' }).trim();
  const write = (path: string, text: string) => {
    const file = join(cwd, path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
  };
  git('init', '-q');
  const commit = () => {
    git('add', '.');
    git(
      '-c',
      'user.name=Tester',
      '-c',
      'user.email=test@example.com',
      'commit',
      '-qm',
      'Inventory inputs'
    );
    return git('rev-parse', 'HEAD');
  };
  const run = (revision: string) =>
    spawnSync(
      process.execPath,
      [join(ROOT, 'scripts/eval-inventory.ts'), revision],
      {
        cwd,
        env,
        encoding: 'utf8'
      }
    );
  return { write, commit, run, git, cwd };
}

test('fixture coverage counts cases at the requested revision', (t) => {
  const { write, commit, run } = repository(t);
  write('skills/repo/example/SKILL.md', '# Example\n');
  write('skills/work/other/SKILL.md', '# Other\n');
  write(
    cases,
    JSON.stringify({
      evals: [
        { fixture: 'world' },
        { fixture: 'world', loads: false },
        { setup: 'Stage a world' },
        {}
      ]
    })
  );
  const revision = commit();
  write(cases, '{"evals":[]}');
  commit();
  write(cases, 'uncommitted edit');

  const result = run(revision);
  assert.equal(result.status, 0, result.stderr);
  assert.deepEqual(JSON.parse(result.stdout), {
    commit: revision,
    skills: 2,
    skillsWithFixtures: 1,
    cases: 4,
    runnable: 2,
    setupOnly: 1,
    decision: 1
  });
});

test('invalid case data exits without totals', (t) => {
  const { write, commit, run } = repository(t);
  write('skills/repo/example/SKILL.md', '# Example\n');
  write(cases, '{"evals":[{"fixture":"valid"},{"fixture":42}]}');

  const result = run(commit());
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.ok(result.stderr.includes(cases), result.stderr);
});

test('a missing tracked blob exits without totals', (t) => {
  const { write, commit, run, git, cwd } = repository(t);
  write('skills/repo/example/SKILL.md', '# Example\n');
  write(cases, '{"evals":[]}');
  const revision = commit();
  const blob = git('rev-parse', `${revision}:${cases}`);
  rmSync(join(cwd, '.git', 'objects', blob.slice(0, 2), blob.slice(2)));

  const result = run(revision);
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.ok(result.stderr.includes(cases), result.stderr);
});

test('an unresolved revision exits without totals', (t) => {
  const { run } = repository(t);

  const result = run('missing');
  assert.equal(result.status, 1);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, /missing/);
});
