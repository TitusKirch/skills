import assert from 'node:assert/strict';
import { test } from 'node:test';
import { join } from 'node:path';
import { readFileSync, writeFileSync, mkdirSync, existsSync } from 'node:fs';
import { spawnSync } from 'node:child_process';
import { reference, worker } from './fixtures/herdr.ts';
import { world } from './fixtures/workspace.ts';
import { ROOT } from './helpers.ts';

const guard = join(worker, 'templates/worker-guard.py');
const mode = 'TITUSKIRCH_SKILLS_UNATTENDED=1';

test('workspace preview can inspect active guard coverage without even initializing a directory', () => {
  using w = world();
  const cwd = w.rows[0]!.localPath;
  const status = (...args: string[]) =>
    spawnSync('python3', ['-I', guard, ...args], {
      cwd,
      env: w.env,
      encoding: 'utf8'
    });
  const r = status('status');
  assert.equal(r.status, 0, r.stderr);
  assert.deepEqual(JSON.parse(r.stdout).rules, []);
  assert.equal(existsSync(join(cwd, '.git/tituskirch-worker-guard')), false);
  const a = status(
    'restrict',
    'codex',
    '-',
    '-',
    'workspace',
    '-',
    '--operator'
  );
  assert.equal(a.status, 0, a.stderr);
  assert.equal(JSON.parse(status('status').stdout).rules[0].run, 'workspace');
});

test('the installed workspace handoff exercises Herdr preflight, lifetime, caller chain and original restrictions', () => {
  handoff(false);
});

test('a rehearsal gets one read-only Herdr start in the coordinator and no persistent supervisor', () => {
  handoff(true);
});

function handoff(describe: boolean) {
  using w = world();
  Object.assign(w.choices[0]!, { constraints: ['sensitive-private-note'] });
  if (describe)
    Object.assign(w.pre[0]!, {
      outcome: 'blocked',
      next: null,
      reason: 'verify trust'
    });
  const plan = describe
    ? { ...w.preview, rehearsal: w.rehearsal() }
    : w.preview;
  const auth = w.confirm(plan);
  const first = w.call('begin', w.dispatch(auth));
  const e = describe
    ? w.call('rehearse', {
        ...auth,
        trust: true,
        launcher: 't1',
        reconciled: true,
        workers: [],
        locks: [],
        charges: []
      })
    : first;
  const cwd = e.path;
  const hc = join(w.bin, 'hc'),
    resolver = join(w.bin, 'resolver'),
    client = join(w.bin, 'codex'),
    tool = join(w.bin, 'env');
  const proof = {
    address: 't1',
    core: 'core1',
    confirmed: 't1',
    created_ms: 10
  };
  const calls = join(w.home, 'trace'),
    child = join(w.home, 'latest');
  const dispatch = join(w.home, 'launch');
  mkdirSync(dispatch);
  const script = (file: string, body: string) =>
    writeFileSync(file, '#!/bin/sh\nset -eu\n' + body + '\n', { mode: 0o700 });
  const jq = spawnSync('sh', ['-c', 'command -v jq'], {
    env: w.env,
    encoding: 'utf8'
  }).stdout.trim();
  script(
    join(w.bin, 'jq'),
    `for value do case "$value" in *sensitive-private-note*) exit 95;; esac; done
exec "${jq}" "$@"`
  );
  script(tool, 'exit 92');
  script(client, 'exit 93');
  script(resolver, 'test "$1" = --project && echo \'{"mode":"ordinary"}\'');
  script(
    hc,
    `case "$1" in
 server) echo '{"core":{"id":"core1"}}';;
 get) if test "$3" = t1; then echo '{"address":"t1","state":"live","created_ms":10}';else cat "$latest";fi;;
 run)
   printf '%s\\n' "$@" >> "$trace"
   shift;die=true
   while test "$1" != --; do
     case "$1" in
       --bg|--json) shift;;
       --outlive-parent) die=false;shift;;
       --cwd) dir=$2;shift 2;;
       --parent) boss=$2;shift 2;;
       --name) label=$2;shift 2;;
       --label) case "$2" in run=*) id=\${2#run=};;issue=*) ref=\${2#issue=};;esac;shift 2;;
       *) exit 91;;
     esac
   done
   jq -cn --arg dir "$dir" --arg boss "$boss" --arg name "$label" --arg id "$id" --arg ref "$ref" --argjson die "$die" --argjson born "$born" \\
    '{address:"t2",state:"live",cwd:$dir,name:$name,parent:$boss,labels:{issue:$ref,run:$id},die_with_parent:$die,created_ms:$born}' > "$latest"
   cat "$latest";;
 *) exit 94;;
 esac`
  );
  const scriptOf = (where: string, section: string) => {
    const block = reference('work/' + where)
      .split('# ' + section + ':begin\n')[1]
      ?.split('# ' + section + ':end')[0];
    assert.ok(block, 'missing ' + section);
    return block;
  };
  const recipe =
    scriptOf('implement-issue', 'hc-launch') +
    '\n' +
    scriptOf('supervise-workspace', 'workspace-launch');
  const launchScript = join(w.home, 'launch.sh');
  writeFileSync(launchScript, recipe, { flag: 'wx', mode: 0o600 });
  const callers = [
    'supervise-workspace',
    'supervise-repo',
    'implement-issue'
  ].map((k) => join(ROOT, 'skills/work', k, 'REFERENCE.md'));
  const selection = {
    ...w.client,
    hc,
    client,
    env: tool,
    checkout: cwd,
    callers,
    trust: true,
    effortSupported: true,
    capability: true,
    billingVerified: true,
    readOnly: describe,
    use: e.kind,
    authorization: {
      run: auth.run,
      current: true,
      issues: [e.task],
      uses: [e.kind],
      until: e.deadline
    }
  };
  const launch = (update: object = {}, change: object = {}) =>
    spawnSync(
      'sh',
      [
        '-e',
        '--',
        launchScript,
        tool,
        mode,
        client,
        '--no-daemon',
        '--no-alt-screen',
        '-m',
        w.client.model,
        '-c',
        'model_reasoning_effort="medium"',
        'private task reference'
      ],
      {
        cwd,
        env: {
          ...w.env,
          hc,
          dispatch,
          resolver,
          workspace_ref: callers[0]!,
          supervisor_ref: callers[1]!,
          worker_ref: callers[2]!,
          expected_project: 'null',
          guard,
          TITUSKIRCH_SKILLS_UNATTENDED: '1',
          proof: JSON.stringify(proof),
          ticket: JSON.stringify({ ...e, ...change }),
          selection: JSON.stringify({ ...selection, ...update }),
          trace: calls,
          latest: child,
          born: String(e.started * 1000 + 105)
        },
        encoding: 'utf8'
      }
    );
  for (const update of [
    { trust: false },
    { billingVerified: false },
    { callers: callers.slice(1) },
    { authorization: { ...selection.authorization, until: null } }
  ]) {
    assert.notEqual(launch(update).status, 0);
  }
  assert.notEqual(launch({}, { launcher: 't8' }).status, 0);
  assert.notEqual(launch({}, { actions: ['review'] }).status, 0);
  if (!describe)
    assert.notEqual(launch({}, { constraints: ['describe-only'] }).status, 0);
  if (describe) assert.notEqual(launch({ readOnly: false }).status, 0);
  assert.notEqual(
    launch({}, { limits: { ...e.limits, starts: e.used.starts } }).status,
    0
  );
  const operator = (...args: string[]) =>
    spawnSync('python3', ['-I', guard, ...args], {
      cwd,
      env: w.env,
      encoding: 'utf8'
    });
  const id = JSON.parse(
    operator('restrict', 'codex', '-', '-', auth.run, '-', '--operator').stdout
  ).id;
  assert.notEqual(launch().status, 0);
  assert.equal(existsSync(calls), false);
  assert.equal(operator('revoke', id, '--operator').status, 0);
  const r = launch();
  assert.equal(r.status, 0, r.stderr);
  const receipt = JSON.parse(r.stdout),
    terminal = JSON.parse(readFileSync(child, 'utf8'));
  assert.equal(terminal.die_with_parent, describe);
  assert.equal(w.call('receipt', { ...auth, receipt, terminal }).address, 't2');
  assert.notEqual(launch().status, 0);
  const args = readFileSync(calls, 'utf8').trimEnd().split('\n');
  assert.equal(args.filter((x) => x === 'run').length, 1);
  assert.ok(args.includes(mode));
  assert.equal(args.at(-1), 'private task reference');
}
