// A restriction is private operational state for a clone, never configuration.
import assert from 'node:assert/strict';
import { execFile, execFileSync, spawnSync } from 'node:child_process';
import {
  chmodSync,
  copyFileSync,
  existsSync,
  linkSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  realpathSync,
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
  it('requires the same complete private project in proof, environment and ordered argv', () => {
    using r = repo();
    using files = mkdtempDisposableSync(join(tmpdir(), 'private project '));
    const base = realpathSync(files.path);
    const state = join(base, 'private', 'state');
    const binding = 'ab'.repeat(16);
    const tool = join(base, 'templates', 'project-store.py');
    mkdirSync(state, { mode: 0o700, recursive: true });
    mkdirSync(join(base, 'templates'));
    writeFileSync(tool, 'open("executed", "w").close()\n', { mode: 0o600 });
    const client = join(r.cwd, 'codex');
    const env = join(r.cwd, 'env');
    const hc = join(r.cwd, 'hc');
    for (const path of [client, env, hc])
      writeFileSync(path, 'exit 99\n', { mode: 0o700 });
    const project = { state, binding, tool };
    const exportProject = (p: typeof project) => ({
      TITUSKIRCH_PROJECT_STATE: p.state,
      TITUSKIRCH_PROJECT_BINDING: p.binding,
      TITUSKIRCH_PROJECT_TOOL: p.tool
    });
    const argv = (values: Record<string, string>) =>
      Object.entries(values).map(([k, v]) => k + '=' + v);
    const vars = exportProject(project);
    const args = argv(vars);
    function check(
      proof: unknown,
      exported: Record<string, string>,
      forwarded: string[],
      allowed = false
    ) {
      const input = {
        project: proof,
        provider: 'codex',
        model: task[1],
        effort: 'high',
        use: 'implement',
        authorization: {
          run: 'task-group',
          issues: [task[2]],
          uses: ['implement'],
          current: true,
          until: null
        },
        callers: [join(ROOT, 'skills/work/implement-issue/REFERENCE.md')],
        billingVerified: true,
        billing: 'subscription',
        checkout: r.cwd,
        client,
        env,
        hc,
        trust: true,
        capability: true,
        effortSupported: true
      };
      const result = spawnSync(
        'python3',
        [
          '-I',
          guard,
          'preflight',
          'task-group',
          task[2]!,
          task[3]!,
          'attempt',
          r.cwd,
          hc,
          'implement',
          env,
          'TITUSKIRCH_SKILLS_UNATTENDED=0',
          ...forwarded,
          client,
          '--no-daemon',
          '--no-alt-screen',
          '-m',
          task[1]!,
          '-c',
          'model_reasoning_effort="high"',
          'task'
        ],
        {
          cwd: r.cwd,
          encoding: 'utf8',
          env: { PATH: process.env.PATH, ...exported },
          input: JSON.stringify(input)
        }
      );
      if (allowed) assert.equal(result.status, 0, result.stderr);
      else {
        assert.equal(result.status, 1);
        assert.match(result.stderr, /^Hold:/);
        assert.equal(result.stdout, '');
      }
      for (const value of Object.values(vars))
        assert.ok(!(result.stdout + result.stderr).includes(value));
    }
    check(project, vars, args, true);
    // Simulate a different owner without requiring privileged chown in CI.
    const probe = `
import json,os,runpy,stat,sys
check=runpy.run_path(sys.argv[1])["project_env"]
proof=json.load(sys.stdin)
check(proof)
original=os.lstat
def foreign(path,*args,**kwargs):
    s=original(path,*args,**kwargs)
    if path!=parent: return s
    fields=list(s)
    fields[stat.ST_UID]=os.geteuid()+1
    return os.stat_result(fields)
os.lstat=foreign
for parent in sys.argv[2:]:
    try: check(proof)
    except ValueError: pass
    else: raise AssertionError("accepted foreign ancestor")
`;
    const parents = [join(base, 'private'), join(base, 'templates')];
    for (const dir of parents) chmodSync(dir, 0o755);
    execFileSync('python3', ['-I', '-c', probe, guard, ...parents], {
      cwd: r.cwd,
      env: { PATH: process.env.PATH, ...vars },
      input: JSON.stringify({ project })
    });
    check(undefined, vars, []);
    check(project, {}, []);
    check(undefined, {}, args);
    check(null, {}, []);
    check(undefined, { TITUSKIRCH_PROJECT_BINDING: '' }, []);
    check({ ...project, trust: true }, vars, args);
    check({ ...project, binding: 'ef'.repeat(16) }, vars, args);
    check(project, { ...vars, TITUSKIRCH_PROJECT_STATE: base }, args);
    check(project, vars, args.toReversed());
    check(project, vars, [...args, args[0]!]);
    check(project, vars, [...args, 'CODEX_HOME=' + base]);
    for (const [i, field] of Object.keys(project).entries()) {
      check({ ...project, [field]: undefined }, vars, args);
      const partial = Object.fromEntries(Object.entries(vars).toSpliced(i, 1));
      check(project, partial, args);
      check(project, vars, args.toSpliced(i, 1));
    }
    const alias = join(base, 'alias');
    symlinkSync(base, alias);
    for (const change of [
      { binding: binding.toUpperCase() },
      { binding: binding.slice(1) },
      { state: join(alias, 'private', 'state') },
      { tool: join(alias, 'templates', 'project-store.py') },
      { tool: client }
    ]) {
      const changed = { ...project, ...change };
      const exported = exportProject(changed);
      check(changed, exported, argv(exported));
    }
    chmodSync(state, 0o755);
    check(project, vars, args);
    chmodSync(state, 0o700);
    chmodSync(join(base, 'templates'), 0o777);
    check(project, vars, args);
    chmodSync(join(base, 'templates'), 0o700);
    linkSync(tool, join(base, 'other'));
    check(project, vars, args);
    unlinkSync(join(base, 'other'));
    check(project, vars, args, true);
    const rule = read(
      r.cwd,
      'restrict',
      ...task.slice(0, 3),
      'attempt',
      '-',
      '--operator'
    );
    check(project, vars, args);
    read(r.cwd, 'revoke', rule.id, '--operator');
    unlinkSync(tool);
    check(project, vars, args);
    assert.ok(!existsSync(join(r.cwd, 'executed')));
  });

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

  it('checks private task evidence and exact paid scope anew for each preflight', () => {
    using r = repo();
    const client = join(r.cwd, 'codex');
    const env = join(r.cwd, 'env');
    const hc = join(r.cwd, 'hc');
    for (const path of [client, env, hc])
      writeFileSync(path, 'exit 99\n', { mode: 0o700 });
    const run = 'backlog-a';
    const issue = task[2]!;
    const use = 'implement';
    const authorization = {
      run,
      issues: [issue, 'github:org/project#824'],
      uses: [use],
      current: true,
      until: Math.floor(Date.now() / 1000) + 3600
    };
    const reference = join(ROOT, 'skills/work/implement-issue/REFERENCE.md');
    const plan = {
      callers: [reference],
      provider: 'codex',
      model: task[1],
      effort: 'high',
      use,
      authorization,
      billing: 'subscription',
      billingVerified: true,
      checkout: r.cwd,
      client,
      env,
      hc,
      trust: true,
      capability: true,
      effortSupported: true
    };
    const ids = [run, issue, task[3]!, 'attempt'];
    function check(
      ok: boolean,
      change = {},
      scope = ids,
      purpose = use,
      script = guard
    ) {
      const result = spawnSync(
        'python3',
        [
          '-I',
          script,
          'preflight',
          ...scope,
          r.cwd,
          hc,
          purpose,
          env,
          'TITUSKIRCH_SKILLS_UNATTENDED=0',
          client,
          '--no-daemon',
          '--no-alt-screen',
          '-m',
          task[1]!,
          '-c',
          'model_reasoning_effort="high"',
          'task'
        ],
        {
          cwd: r.cwd,
          encoding: 'utf8',
          env: { PATH: process.env.PATH },
          input: JSON.stringify({ ...plan, ...change })
        }
      );
      if (ok) {
        assert.equal(result.status, 0, result.stderr);
        assert.deepEqual(JSON.parse(result.stdout), { restricted: false });
      } else {
        assert.equal(result.status, 1, JSON.stringify({ change, scope }));
        assert.match(result.stderr, /^Hold:/);
        assert.equal(result.stdout, '');
      }
    }
    check(true);
    check(true, {}, [run, issue, run, 'retry']);
    check(true, { billing: 'local' });

    // A current caller list cannot vouch for a different recipe beside the guard.
    // Check both sides of an entry-linked installation, including a renamed guard.
    const source = join(r.cwd, 'source');
    const link = join(r.cwd, 'link');
    mkdirSync(join(source, 'templates'), { recursive: true });
    mkdirSync(link);
    symlinkSync(join(source, 'templates'), join(link, 'templates'));
    const alias = join(link, 'templates', 'alias.py');
    copyFileSync(guard, alias);
    const local = join(link, 'REFERENCE.md');
    const resolved = join(source, 'REFERENCE.md');
    for (const path of [local, resolved]) copyFileSync(reference, path);
    function linked(ok: boolean) {
      check(ok, {}, ids, use, alias);
      const result = spawnSync('python3', ['-I', alias, 'check', ...task], {
        cwd: r.cwd,
        encoding: 'utf8'
      });
      assert.equal(result.status, ok ? 0 : 1, result.stderr);
      if (!ok) assert.match(result.stderr, /^Hold:/);
    }
    linked(true);
    writeFileSync(
      local,
      '<!-- worker-preflight: task-v1 -->\n' + readFileSync(reference, 'utf8')
    );
    linked(false);
    copyFileSync(reference, local);
    unlinkSync(resolved);
    linked(false);

    // A readable relative path would otherwise silently bind to the checkout.
    const queue = join(r.cwd, 'SKILL.md');
    const marker = '<!-- worker-preflight: task-v2 -->';
    writeFileSync(queue, '# Queue\r\n' + marker + '\r\n');
    check(true, { callers: [queue, reference] });
    for (const callers of [
      undefined,
      [],
      reference,
      [null],
      ['SKILL.md'],
      [r.cwd],
      [join(r.cwd, 'missing')]
    ])
      check(false, { callers });
    writeFileSync(queue, 'Example: ' + marker + '\n' + marker + ' suffix\n');
    check(false, { callers: [queue, reference] });
    check(false, { callers: [reference, queue] });

    const old = { authorization: { provider: plan.provider, use } };
    check(false, old);
    check(false, old, ids.slice(1));
    check(false, {}, ids.slice(1));
    check(false, {}, ['different', ...ids.slice(1)]);
    check(false, {}, [run, issue, 'drain', run]);
    check(false, {}, [run, issue, 'drain', 'drain']);
    check(false, { authorization: { ...authorization, issues: 'backlog' } }, [
      run,
      ' ',
      'drain',
      'attempt'
    ]);
    check(false, {
      use: 'review',
      authorization: { ...authorization, uses: [use, 'review'] }
    });
    check(
      false,
      { use: ' ', authorization: { ...authorization, uses: [' '] } },
      ids,
      ' '
    );
    for (const change of [
      { current: 1 },
      { current: false },
      { current: undefined },
      { revoked: true },
      { until: undefined },
      { until: 1 },
      { until: String(authorization.until) },
      { until: authorization.until + 0.5 },
      { issues: issue },
      { issues: [issue, null] },
      { issues: '*' },
      { uses: use },
      { uses: [use, ''] },
      { uses: ['*'] }
    ])
      check(false, { authorization: { ...authorization, ...change } });
    check(false, { billingVerified: 1 });
    check(false, { billing: 'local', billingVerified: false });
    for (const billing of ['api', 'unknown']) {
      const paidConsent = { provider: plan.provider, use, billing };
      check(true, { billing, paidConsent, billingVerified: false });
      for (const wrong of [
        true,
        { ...paidConsent, provider: 'claude' },
        { ...paidConsent, use: 'review' },
        { ...paidConsent, billing: billing === 'api' ? 'unknown' : 'api' }
      ])
        check(false, { billing, paidConsent: wrong });
    }
    assert.deepEqual(read(r.cwd, 'status').rules, []);
    for (const id of [run, task[3]!, 'attempt']) {
      const rule = read(
        r.cwd,
        'restrict',
        ...task.slice(0, 3),
        id,
        '-',
        '--operator'
      );
      check(false);
      check(true, {}, [run, 'github:org/project#824', task[3]!, 'other']);
      read(r.cwd, 'revoke', rule.id, '--operator');
    }
    check(true);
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
