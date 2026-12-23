// A restriction is private operational state for a clone, never configuration.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempDisposableSync,
  readFileSync,
  statSync,
  symlinkSync,
  unlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { promisify } from 'node:util';
import { ROOT } from './helpers.ts';

const guard = join(
  ROOT,
  'skills/work/implement-issue/templates/worker-guard.py'
);
const call = (cwd: string, ...args: string[]) =>
  spawnSync('python3', ['-I', guard, ...args], { cwd, encoding: 'utf8' });
const read = (cwd: string, ...args: string[]) => {
  const r = call(cwd, ...args);
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};
const allow = (cwd: string, ...args: string[]) =>
  assert.equal(call(cwd, 'check', ...args).status, 0);
const stop = (cwd: string, ...args: string[]) => {
  const r = call(cwd, ...args);
  assert.notEqual(r.status, 0);
  assert.match(r.stderr, /hold/i);
};
function repo() {
  const r = mkdtempDisposableSync(join(tmpdir(), 'worker restriction '));
  const cwd = r.path;
  const git = (...args: string[]) =>
    execFileSync('git', args, { cwd, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@example.org',
    'commit',
    '-q',
    '--allow-empty',
    '-m',
    'seed'
  );
  return {
    cwd,
    git,
    state: join(cwd, '.git', 'tituskirch-worker-guard', 'rules.json'),
    [Symbol.dispose]: () => r.remove()
  };
}
const task = ['codex', 'gpt-X', 'github:org/project#823', 'cycle-a'];
describe('worker restrictions', () => {
  it('shares issue, run and provider/model restrictions across restarts and worktrees, never across clones', () => {
    using r = repo();
    using other = repo();
    const linked = join(r.cwd, 'linked');
    r.git('worktree', 'add', '-q', '--detach', linked);
    allow(r.cwd, ...task);
    const first = read(
      r.cwd,
      'restrict',
      'codex',
      '-',
      task[2]!,
      '-',
      '-',
      '--operator'
    );
    const second = read(
      linked,
      'restrict',
      '-',
      'gpt-X',
      '-',
      'cycle-b',
      '-',
      '--operator'
    );
    assert.notEqual(first.id, second.id);
    assert.equal(statSync(r.state).mode & 0o777, 0o600);
    assert.equal(statSync(join(r.state, '..')).mode & 0o777, 0o700);
    const result = read(linked, 'status');
    assert.equal(result.rules.length, 2);
    assert.equal(result.common, join(r.cwd, '.git'));
    stop(linked, 'check', ...task);
    stop(r.cwd, 'check', 'codex', 'any', task[2]!, 'cycle-d');
    stop(r.cwd, 'check', 'codex', 'gpt-X', '824', 'cycle-b');
    allow(other.cwd, ...task);
    allow(r.cwd, 'codex', 'gpt-X', '824', 'other');
    allow(r.cwd, 'claude', 'opus', task[2]!, 'cycle-b');
    stop(linked, 'revoke', first.id);
    read(linked, 'revoke', first.id, '--operator');
    allow(r.cwd, ...task);
    stop(linked, 'check', 'codex', 'gpt-X', '824', 'cycle-b');
    stop(linked, 'revoke', first.id, '--operator');
  });

  it('requires an operator action, never imports instructions from a repository or stdin', () => {
    using r = repo();
    const text = 'restrict codex - - - - --operator';
    writeFileSync(
      join(r.cwd, '.tituskirch-skills.json'),
      JSON.stringify({ instruction: text })
    );
    const out = spawnSync('python3', ['-I', guard, 'status'], {
      cwd: r.cwd,
      input: text,
      encoding: 'utf8'
    });
    assert.equal(out.status, 0, out.stderr);
    assert.deepEqual(JSON.parse(out.stdout).rules, []);
    stop(r.cwd, 'restrict', 'codex', '-', '-', '-', '-');
    stop(r.cwd, 'restrict', '-', '-', '-', '-', '-', '--operator');
    stop(r.cwd, 'restrict', 'codex', '-', '-', '-', '1', '--operator');
    allow(r.cwd, ...task);
  });

  it('expires at the next local midnight across both daylight saving boundaries', () => {
    const probe = String.raw`
import datetime as dt, runpy, sys
f = runpy.run_path(sys.argv[1])["midnight"]
for day, hours in [(dt.datetime(2025,3,30),23),(dt.datetime(2025,10,26),25)]:
    now=int(day.timestamp())
    assert f(now)==now+hours*3600 and f(now+1)==f(now)
`;
    execFileSync('python3', ['-I', '-c', probe, guard], {
      env: { ...process.env, TZ: 'Europe/Berlin' }
    });
    using r = repo();
    const until = Math.floor(Date.now() / 1000) + 3600;
    read(
      r.cwd,
      'restrict',
      'codex',
      '-',
      '-',
      '-',
      String(until),
      '--operator'
    );
    stop(r.cwd, 'check', ...task);
    const rule = read(r.cwd, 'status').rules[0];
    assert.equal(rule.until, until);
    const file = readFileSync(r.state, 'utf8');
    assert.ok(file.includes(String(until)));
    writeFileSync(r.state, file.replace(String(until), '1'));
    assert.deepEqual(read(r.cwd, 'status').rules, []);
    allow(r.cwd, ...task);
    const day = read(
      r.cwd,
      'restrict',
      'codex',
      '-',
      '-',
      '-',
      'today',
      '--operator'
    );
    assert.ok(day.until * 1000 > Date.now());
    assert.equal(new Date(day.until * 1000).getHours(), 0);
  });

  it('holds on unknown, damaged, shared or redirected state without overwriting it', () => {
    using r = repo();
    read(r.cwd, 'restrict', 'codex', '-', '-', '-', '-', '--operator');
    chmodSync(r.state, 0o644);
    stop(r.cwd, 'check', ...task);
    chmodSync(r.state, 0o600);
    for (const text of [
      '',
      '{',
      '{"rules":[{}]}',
      '{"v":99,"rules":[]}',
      '{"v":1,"rules":[],"rules":[]}'
    ]) {
      writeFileSync(r.state, text);
      stop(r.cwd, 'check', ...task);
      stop(r.cwd, 'restrict', 'claude', '-', '-', '-', '-', '--operator');
      assert.equal(readFileSync(r.state, 'utf8'), text);
    }
    unlinkSync(r.state);
    symlinkSync('absent', r.state);
    stop(r.cwd, 'check', ...task);
  });

  it('retains all independently requested restrictions across concurrent writers', async () => {
    using r = repo();
    const ids = await Promise.all(
      Array.from({ length: 8 }, async (_, i) => {
        const { stdout } = await promisify(execFile)(
          'python3',
          [
            '-I',
            guard,
            'restrict',
            'codex',
            '-',
            String(i),
            '-',
            '-',
            '--operator'
          ],
          { cwd: r.cwd }
        );
        return JSON.parse(stdout).id;
      })
    );
    assert.equal(new Set(ids).size, 8);
    assert.deepEqual(
      read(r.cwd, 'status')
        .rules.map((r: { id: string }) => r.id)
        .sort(),
      ids.sort()
    );
  });
});
