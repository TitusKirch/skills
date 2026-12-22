// Execute the documented launch boundary with a private core that retains an
// attempted start even when the caller never receives its reply.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  realpathSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = (skill: string) =>
  readFileSync(join(ROOT, 'skills', skill, 'REFERENCE.md'), 'utf8');

function recipe() {
  const match = reference('work/implement-issue').match(
    /^# hc-launch:begin\n([\s\S]*?)^# hc-launch:end$/gm
  );
  assert.equal(match?.length, 1, 'one executable, marked hc launch recipe');
  return match![0];
}

// The real CLI attaches client argv after "--". Neither this fake nor any test
// executes it. Using a real file for the core also covers independent shells.
const fake = String.raw`#!/bin/sh
set -eu
# Keep the frequent read-only probes in this shell. Record all action
# attempts, including unsupported ones, with their original argv.
case "$1" in
  get|server) ;;
  *) jq -cn --args '$ARGS.positional' -- "$@" >> calls ;;
esac
case "$1" in
  server) echo '{"core":{"id":"fixture"}}' ;;
  get)
    if [ -f "$3" ]; then cat "$3"; exit; fi
    live="live-$3"
    if [ -n "$fault" ] && ! jq -e --arg run "$worker_run" '.labels.run==$run' "$live" >/dev/null; then
      cat "$live"; exit
    fi
    case "$fault" in
      missing) exit 3 ;;
      malformed) echo '{' ;;
      double) cat "$live" "$live" ;;
      foreign) jq '.address="t88"' "$live" ;;
      null) jq '.parent=null' "$live" ;;
      wrong) jq '.parent="t8"' "$live" ;;
      wrong_cwd) jq '.cwd="/different"' "$live" ;;
      unnamed) jq 'del(.parent)' "$live" ;;
      old) jq '.labels.run="old"' "$live" ;;
      *) cat "$live" ;;
    esac ;;
  run)
    shift
    lifetime=true
    while [ "$1" != -- ]; do
      case "$1" in
        --bg|--json) shift ;;
        --parent) boss=$2; shift 2 ;;
        --name) worker=$2; shift 2 ;;
        --cwd) dir=$2; shift 2 ;;
        --label)
          case "$2" in
            run=*) id=${'$'}{2#run=} ;;
            issue=*) item=${'$'}{2#issue=} ;;
          esac
          shift 2 ;;
        --outlive-parent) lifetime=false; shift ;;
        *) exit 55 ;;
      esac
    done
    case "$worker" in ''|*[!0-9a-z_-]*) exit 4 ;; esac
    [ "${'$'}{#worker}" -le 32 ] || exit 4
    n=2
    while [ -e "t$n" ] || [ -d "id-$n" ] || ! mkdir "id-$n" 2>/dev/null; do n=$((n+1)); [ "$n" -lt 100 ] || exit 1; done
    live="live-t$n"
    jq -cn --arg addr "t$n" --argjson born "$((n*10))" --arg p "$boss" --arg n "$worker" --arg r "$id" --arg i "$item" --arg d "$dir" --argjson die "$lifetime" \
      '{address:$addr,parent:$p,name:$n,state:"live",created_ms:$born,cwd:$d,
        labels:{run:$r,issue:$i},die_with_parent:$die}' >"$live"
    case "$fault" in
      lost) exit 1 ;;
      ambiguous) echo '{}'; cat "$live" ;;
      bad) echo 'not json' ;;
      newline) jq '.address += "\n"' "$live" ;;
      falseParent) jq '.parent=null' "$live" ;;
      *) jq '{address,parent,name,state}' "$live" ;;
    esac ;;
  wait) echo '{"reason":"done"}' ;;
  *) exit 54 ;;
esac
`;

const root = {
  core: 'fixture',
  confirmed: 't1',
  address: 't1',
  created_ms: 10
};
function harness(project?: { state: string; binding: string; tool: string }) {
  const scratch = mkdtempDisposableSync(join(tmpdir(), 'herdr-'));
  const dir = scratch.path;
  const hc = join(dir, 'checked hc');
  writeFileSync(hc, fake, { mode: 0o700 });
  const resolver = join(dir, 'resolver');
  writeFileSync(
    resolver,
    'test "$1" = --project && printf "%s\n" "$resolved"\n'
  );
  execFileSync('git', ['init', '-q'], { cwd: dir });
  for (const client of ['codex', 'claude', 'env'])
    writeFileSync(join(dir, client), '#!/bin/sh\nexit 99\n', { mode: 0o700 });
  for (const [address, parent, run] of [
    ['t1', null, 'main'],
    ['t8', null, 'other']
  ] as const) {
    writeFileSync(
      join(dir, address),
      JSON.stringify({
        address,
        parent,
        name: 'assigned-' + run,
        created_ms: Number(address.slice(1)) * 10,
        state: 'live',
        labels: { run }
      }) + '\n'
    );
  }
  function call(
    script: string,
    proof: unknown = root,
    vars: Record<string, string> = {}
  ) {
    return spawnSync('sh', ['-ec', recipe() + '\n' + script], {
      cwd: dir,
      encoding: 'utf8',
      env: {
        PATH: process.env.PATH,
        hc,
        resolver,
        expected_project: JSON.stringify(project ?? null),
        resolved: JSON.stringify(
          project
            ? { mode: 'external', state: project.state, id: project.binding }
            : { mode: 'ordinary' }
        ),
        guard: join(
          ROOT,
          'skills/work/implement-issue/templates/worker-guard.py'
        ),
        cwd: dir,
        client_dir: dir,
        worker_use: 'review',
        TITUSKIRCH_SKILLS_UNATTENDED: '1',
        ...Object.fromEntries(
          ['codex', 'claude'].map((provider) => [
            'selection_' + provider,
            JSON.stringify({
              project,
              provider,
              model: provider === 'codex' ? 'model' : 'opus',
              effort: 'high',
              use: 'review',
              authorization: { provider, use: 'review' },
              checkout: dir,
              client: join(dir, provider),
              env: join(dir, 'env'),
              hc,
              trust: true,
              capability: true,
              effortSupported: true,
              billing: 'subscription',
              fresh: true,
              readOnly: true
            })
          ])
        ),
        dispatch: dir,
        proof: JSON.stringify(proof),
        name: 'review-825-a',
        issue: '825',
        run: 'drain-a',
        worker_run: 'review-a',
        HC_TERMINAL_ID: 't8',
        fault: '',
        ...vars
      }
    });
  }
  const calls = (command: string): string[][] => {
    const file = join(dir, 'calls');
    if (!existsSync(file)) return [];
    return readFileSync(file, 'utf8')
      .trim()
      .split('\n')
      .map((line): string[] => JSON.parse(line))
      .filter((a) => a[0] === command);
  };
  function dispatch(name: string) {
    const path = join(dir, 'dispatch-' + name);
    mkdirSync(path, { mode: 0o700 });
    return path;
  }
  return {
    call,
    calls,
    dir,
    dispatch,
    [Symbol.dispose]: () => scratch.remove()
  };
}

const codex = [
  'env',
  'TITUSKIRCH_SKILLS_UNATTENDED=1',
  'codex',
  '--no-daemon',
  '--no-alt-screen',
  '-m',
  'model',
  '-c',
  'model_reasoning_effort="high"',
  'task $HOME ; "quoted"'
];
const claude = [
  'env',
  'TITUSKIRCH_SKILLS_UNATTENDED=1',
  'CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1',
  'claude',
  '--model',
  'opus',
  '--effort',
  'high',
  'task'
];
const executable = (s: string) => ['env', 'codex', 'claude'].includes(s);
const argv = (cwd: string, args: string[]) =>
  args.map((s) => (executable(s) ? join(cwd, s) : s));
const launch = (args = codex, action = 'hc_start') =>
  'selection="$selection_' +
  (args.includes('claude') ? 'claude' : 'codex') +
  '" ' +
  action +
  ' ' +
  args
    .map((s) => (executable(s) ? '"$client_dir/' + s + '"' : `'${s}'`))
    .join(' ');
const pass = (r: ReturnType<ReturnType<typeof harness>['call']>) =>
  assert.equal(r.status, 0, r.stderr);
const parentOf = (args: string[]) => args[args.indexOf('--parent') + 1];

describe('the Herdr launch in implement-issue', () => {
  it('passes the private selection literally to both clients and checks it again at start', () => {
    using files = mkdtempDisposableSync(join(tmpdir(), 'private $HOME='));
    const base = realpathSync(files.path);
    const state = join(base, 'state');
    const binding = 'ab'.repeat(16);
    const tool = join(base, 'templates', 'project-store.py');
    mkdirSync(state, { mode: 0o700 });
    mkdirSync(join(base, 'templates'));
    writeFileSync(
      tool,
      `import json, os, sys
assert sys.flags.isolated and sys.argv[1:] == ["resolve"]
assert json.load(sys.stdin) == {"worker": True}
print(json.dumps({"mode": os.getenv("mode", "external"), "state": os.environ["TITUSKIRCH_PROJECT_STATE"],
                  "id": os.environ["TITUSKIRCH_PROJECT_BINDING"]}))
`,
      { mode: 0o600 }
    );
    const vars = {
      TITUSKIRCH_PROJECT_STATE: state,
      TITUSKIRCH_PROJECT_BINDING: binding,
      TITUSKIRCH_PROJECT_TOOL: tool
    };
    using h = harness({ state, binding, tool });
    const assignments = Object.entries(vars).map(([k, v]) => k + '=' + v);
    const relay = (client: string[], action = 'hc_start') =>
      launch(client.slice(2), 'hc_private ' + action + ' "$client_dir/env"');
    for (const client of [codex, claude]) {
      const args = client.toSpliced(2, 0, ...assignments);
      const result = h.call(relay(client), root, {
        ...vars,
        worker_run: client.includes('claude') ? 'b' : 'a'
      });
      pass(result);
      const run = h.calls('run').at(-1)!;
      assert.deepEqual(run.slice(run.indexOf('--') + 1), argv(h.dir, args));
      for (const value of Object.values(vars))
        assert.ok(!(result.stdout + result.stderr).includes(value));
    }
    pass(h.call('hc_project', root, vars));
    const stale: Record<string, string>[] = [
      { expected_project: '' },
      { expected_project: 'null' },
      { TITUSKIRCH_PROJECT_TOOL: tool + '.other' },
      {
        resolved: JSON.stringify({
          mode: 'external',
          state,
          id: '00'.repeat(16)
        })
      },
      { resolved: JSON.stringify({ mode: 'ordinary' }) }
    ];
    for (const change of stale)
      assert.notEqual(
        h.call('hc_project', root, { ...vars, ...change }).status,
        0
      );
    const unavailable = h.call(
      relay(codex, 'hc_preflight') + '\ntouch claimed',
      root,
      {
        ...vars,
        mode: 'ordinary'
      }
    );
    assert.notEqual(unavailable.status, 0);
    assert.ok(!existsSync(join(h.dir, 'claimed')));
    const refusal = {
      ...vars,
      mode: 'ordinary',
      expected_project: JSON.stringify({
        state,
        binding,
        tool,
        mode: 'ordinary'
      }),
      resolved: JSON.stringify({ state, id: binding, mode: 'ordinary' }),
      worker_run: 'declined'
    };
    pass(h.call(relay(codex), root, refusal));
    assert.equal(h.calls('run').length, 3);
    assert.notEqual(
      h.call('hc_project', root, { ...refusal, mode: 'external' }).status,
      0
    );
    const held = h.call(
      [
        relay(codex, 'hc_preflight'),
        'chmod 666 "$TITUSKIRCH_PROJECT_TOOL"',
        relay(codex)
      ].join('\n'),
      root,
      vars
    );
    assert.notEqual(held.status, 0);
    assert.equal(h.calls('run').length, 3);
    assert.ok(!existsSync(join(h.dir, 'pending')));
    assert.equal(statSync(tool).mode & 0o777, 0o666);
  });

  it('holds a worker on a lost environment, missing assignment or redirected tool', () => {
    using h = harness();
    using files = mkdtempDisposableSync(join(tmpdir(), 'handoff-'));
    const dir = realpathSync(files.path);
    const tool = join(dir, 'templates', 'project-store.py');
    const state = join(dir, 'state');
    const binding = 'ab'.repeat(16);
    const assignment = join(dir, 'assignment');
    const receive = 'expected_project=$(cat "$assignment")\nhc_project';
    writeFileSync(assignment, JSON.stringify({ state, binding, tool }));
    // A changed HOME can make the resolver see ordinary defaults.
    assert.notEqual(h.call(receive, root, { assignment }).status, 0);
    assert.notEqual(h.call('unset expected_project; hc_project').status, 0);

    mkdirSync(state, { mode: 0o700 });
    mkdirSync(join(dir, 'templates'));
    const target = join(dir, 'redirected');
    writeFileSync(target, 'open("executed", "w").close()\n');
    symlinkSync(target, tool);
    const held = h.call(receive, root, {
      assignment,
      TITUSKIRCH_PROJECT_STATE: state,
      TITUSKIRCH_PROJECT_BINDING: binding,
      TITUSKIRCH_PROJECT_TOOL: tool,
      resolved: JSON.stringify({ mode: 'external', state, id: binding })
    });
    assert.notEqual(held.status, 0);
    assert.ok(!existsSync(join(h.dir, 'executed')));
    assert.ok(!(held.stdout + held.stderr).includes(tool));
  });

  it('requires an operator or a fresh bound assignment before acquiring or charging', () => {
    for (const proof of [
      null,
      {},
      [root, root],
      { address: 't8' },
      { ...root, core: 'other' },
      { ...root, created_ms: 9 },
      { ...root, address: 't8' },
      { ...root, address: 't99' }
    ]) {
      using h = harness();
      const r = h.call(
        'hc_prove && touch locked || exit 1\n' + launch(),
        proof
      );
      assert.notEqual(r.status, 0, JSON.stringify(proof));
      assert.ok(!existsSync(join(h.dir, 'locked')));
      assert.equal(h.calls('run').length, 0);
    }
  });

  it('holds before claim and never falls back when a delegation precondition fails', () => {
    for (const missing of [
      'hc',
      'authorization',
      'wrong_use',
      'relative',
      'trust',
      'checkout',
      'capability',
      'effortSupported',
      'fresh',
      'readOnly',
      'paid',
      'unknown',
      'missing_billing',
      'model',
      'disabled',
      'restriction',
      'retired_profile',
      'tampered_argv'
    ]) {
      using h = harness();
      const plan: Record<string, unknown> = {
        provider: 'codex',
        model: 'model',
        effort: 'high',
        use: 'review',
        authorization: { provider: 'codex', use: 'review' },
        checkout: h.dir,
        client: join(h.dir, 'codex'),
        env: join(h.dir, 'env'),
        hc: join(h.dir, 'checked hc'),
        trust: true,
        capability: true,
        effortSupported: true,
        billing: 'subscription',
        fresh: true,
        readOnly: true
      };
      const vars: Record<string, string> = {};
      if (missing === 'hc') vars.hc = '/absent';
      else if (missing === 'wrong_use')
        plan.authorization = { provider: 'codex', use: 'implement' };
      else if (missing === 'relative') plan.checkout = vars.cwd = '.';
      else if (missing === 'missing_billing') delete plan.billing;
      else if (missing === 'paid' || missing === 'unknown')
        plan.billing = missing === 'paid' ? 'api' : 'unknown';
      else if (missing === 'disabled') vars.TITUSKIRCH_SKILLS_UNATTENDED = '0';
      else if (missing === 'retired_profile')
        vars.TITUSKIRCH_SKILLS_PROFILE = 'legacy';
      else if (missing === 'restriction')
        execFileSync(
          'python3',
          [
            '-I',
            join(ROOT, 'skills/work/implement-issue/templates/worker-guard.py'),
            'restrict',
            'codex',
            '-',
            '825',
            'drain-a',
            '-',
            '--operator'
          ],
          { cwd: h.dir }
        );
      else delete plan[missing];
      vars.selection_codex = JSON.stringify(plan);
      const args =
        missing === 'tampered_argv' ? [...codex, '--invalid'] : codex;
      const r = h.call(
        [launch(args, 'hc_preflight'), 'touch claimed', launch(args)].join(
          '\n'
        ),
        root,
        vars
      );
      assert.notEqual(r.status, 0, missing);
      assert.ok(!existsSync(join(h.dir, 'claimed')), missing);
      assert.equal(h.calls('run').length, 0, missing);
    }
  });

  it('rechecks permission and restrictions between admission and the actual start', () => {
    using h = harness();
    const r = h.call(
      [
        launch(codex, 'hc_preflight'),
        'touch claimed',
        'python3 -I "$guard" restrict codex - - - - --operator',
        launch()
      ].join('\n')
    );
    assert.notEqual(r.status, 0);
    assert.ok(existsSync(join(h.dir, 'claimed')));
    assert.equal(h.calls('run').length, 0);
    assert.ok(!existsSync(join(h.dir, 'pending')));
  });

  it('rechecks the live instance immediately before dispatch', () => {
    using h = harness();
    const r = h.call('hc_prove\nsed -i s/10/11/ t1\n' + launch());
    assert.notEqual(r.status, 0);
    assert.equal(h.calls('run').length, 0);
  });

  it('uses the immediate coordinator at every hop, including after the main exits', () => {
    using h = harness();
    const stale = h.call(launch(), root, {
      HC_TERMINAL_ID: 't99',
      outlive: 'yes'
    });
    pass(stale);
    assert.match(stale.stderr, /t99/);
    const child = JSON.parse(stale.stdout);
    assert.deepEqual(child, {
      core: root.core,
      address: 't2',
      created_ms: 20,
      launcher: 't1',
      persistent: true,
      issue: '825',
      run: 'review-a',
      name: 'review-825-a'
    });
    writeFileSync(join(h.dir, 't1'), '{}');
    const supervisor = h.dispatch('surviving-supervisor');
    for (const change of [
      { core: 'other' },
      { created_ms: 9 },
      { name: 'other' },
      { issue: 'other' },
      { launcher: 't8' },
      { run: 'old' },
      { confirmed: 't1' },
      { address: 't8' }
    ]) {
      const bad = h.call(
        'hc_prove && touch locked || exit 1\n' + launch(),
        { ...child, ...change },
        { dispatch: supervisor }
      );
      assert.notEqual(bad.status, 0);
      assert.ok(!existsSync(join(h.dir, 'locked')));
    }
    assert.equal(h.calls('run').length, 1);
    const second = h.call(launch(claude), child, {
      dispatch: supervisor,
      worker_run: 'refill',
      name: 'refill-825'
    });
    pass(second);
    const queue = JSON.parse(second.stdout);
    pass(
      h.call(launch(), queue, {
        dispatch: h.dispatch('queue'),
        worker_run: 'review-b',
        name: 'review-825-b'
      })
    );
    const wait = reference('work/implement-issue').match(
      /`([^`\n]*wait --children any[^`\n]*)`/
    )?.[1];
    assert.ok(wait);
    pass(
      h.call('hc_prove\n' + wait, queue, {
        dispatch: join(h.dir, 'dispatch-queue'),
        seconds: '6'
      })
    );
    assert.ok(h.calls('wait')[0]?.includes('t3'));
    assert.deepEqual(h.calls('run').map(parentOf), ['t1', 't2', 't3']);
    assert.ok(h.calls('run')[0]?.includes('--outlive-parent'));
    assert.ok(!h.calls('run')[1]?.includes('--outlive-parent'));
    for (const [i, args] of h.calls('run').entries()) {
      assert.deepEqual(
        args.slice(args.indexOf('--') + 1),
        argv(h.dir, i === 1 ? claude : codex)
      );
      assert.ok(args.includes('--bg'));
      assert.equal(args[args.indexOf('--cwd') + 1], h.dir);
    }
  });

  it('keeps one attempted start unresolved on an uncertain reply, without cleanup or retry', () => {
    for (const fault of [
      'lost',
      'ambiguous',
      'bad',
      'newline',
      'falseParent',
      'missing',
      'malformed',
      'double',
      'foreign',
      'null',
      'wrong',
      'wrong_cwd',
      'unnamed',
      'old'
    ]) {
      using h = harness();
      const r = h.call(launch(), root, { fault });
      assert.notEqual(r.status, 0, fault);
      assert.ok(existsSync(join(h.dir, 'live-t2')), fault);
      assert.ok(existsSync(join(h.dir, 'pending')), fault);
      assert.notEqual(
        h.call(launch(), root, { worker_run: 'again', name: 'new' }).status,
        0
      );
      assert.equal(h.calls('run').length, 1);
      assert.equal(h.calls('kill').length + h.calls('rm').length, 0);
      assert.match(r.stderr, /review-825-a/);
      assert.match(r.stderr, /review-a/);
      assert.match(r.stderr, /t1/);
    }
  });

  it('selects the proven parent for child waits and uses the same boundary across callers', () => {
    for (const skill of ['work/refine-issue', 'work/implement-issue']) {
      const text = reference(skill);
      const wait = text.match(/`([^`\n]*wait --children any[^`\n]*)`/)?.[1];
      assert.ok(wait, skill);
      using h = harness();
      const first = h.call(launch());
      pass(first);
      pass(
        h.call('hc_prove\n' + wait, JSON.parse(first.stdout), {
          dispatch: h.dispatch('wait'),
          seconds: '6'
        })
      );
      assert.ok(h.calls('wait')[0]?.includes('t2'));
    }
    for (const skill of [
      'work/implement-issue',
      'work/refine-issue',
      'work/supervise-repo',
      'repo/maintain-repo',
      'docs/design-brand'
    ]) {
      const text = reference(skill);
      assert.doesNotMatch(text, /default parent/);
      if (skill === 'docs/design-brand') assert.match(text, /--parent/);
      else if (skill !== 'work/implement-issue')
        assert.match(text, /implement-issue/);
    }
  });

  it('uses a bounded alias without shortening tracker or attempt IDs', () => {
    using h = harness();
    const id = { issue: 'ENG-123', worker_run: '1797920406-1296348-1234abcd' };
    for (const name of ['', 'with space', 'ENG-123', 'x'.repeat(33)]) {
      assert.notEqual(h.call(launch(), root, { ...id, name }).status, 0);
      assert.ok(!existsSync(join(h.dir, 'pending')));
    }
    assert.equal(h.calls('run').length, 0);
    const started = h.call(launch(), root, { ...id, name: 'w-1234abcd' });
    pass(started);
    const receipt = JSON.parse(started.stdout);
    assert.equal(receipt.name, 'w-1234abcd');
    assert.equal(receipt.run, id.worker_run);
    assert.equal(receipt.issue, id.issue);
    assert.ok(h.calls('run')[0]?.includes('issue=' + id.issue));
  });

  it('requires reconciled exit and operator reconfirmation when a survivor loses its parent', () => {
    for (const outlive of ['yes', 'no']) {
      using h = harness();
      const session = h.call(launch(), root, { outlive });
      pass(session);
      const proof = JSON.parse(session.stdout);
      const file = join(h.dir, 'live-' + proof.address);
      const before = JSON.parse(readFileSync(file, 'utf8'));
      const dispatch = h.dispatch('resumed');
      const vars = { dispatch, name: 'resumed', worker_run: 'new-session' };
      const confirmed = { ...proof, confirmed: proof.address, exited: 't1' };
      for (const parent of ['t8', undefined, null]) {
        writeFileSync(file, JSON.stringify({ ...before, parent }));
        for (const unverified of [
          proof,
          { ...proof, confirmed: proof.address },
          { ...proof, exited: 't1' },
          { ...confirmed, exited: 't8' },
          { ...confirmed, run: 'stale' }
        ])
          assert.notEqual(h.call(launch(), unverified, vars).status, 0);
        if (parent !== null || outlive !== 'yes')
          assert.notEqual(h.call(launch(), confirmed, vars).status, 0);
      }
      assert.equal(h.calls('run').length, 1);
      if (outlive === 'yes') {
        pass(h.call(launch(), confirmed, vars));
        assert.deepEqual(h.calls('run').map(parentOf), ['t1', 't2']);
      }
    }
  });

  it('keeps the same drain through two distinct serial review workers', () => {
    using h = harness();
    const wait = reference('work/implement-issue').match(
      /^sh .+ worker-result --drain .+$/m
    )?.[0];
    assert.ok(wait);
    const templates = join(h.dir, 'templates');
    mkdirSync(templates);
    writeFileSync(
      join(templates, 'work-loop.sh'),
      'printf "%s " "$@" >> drain-log\n'
    );
    const both = h.call(
      [
        launch(),
        wait,
        'worker_run=review-b\nname=review-825-b',
        launch(claude),
        wait
      ].join('\n'),
      root,
      {
        station: 'review',
        ref: 'dev',
        skill: h.dir
      }
    );
    pass(both);
    assert.deepEqual(
      h.calls('run').map((args) => args.find((a) => a.startsWith('run='))),
      ['run=review-a', 'run=review-b']
    );
    assert.equal(
      readFileSync(join(h.dir, 'drain-log'), 'utf8'),
      'worker-result --drain drain-a t2 review 825 dev worker-result --drain drain-a t3 review 825 dev '
    );
    for (const run of ['review-a', 'review-b'])
      assert.ok(existsSync(join(h.dir, 'start-' + run)));
  });

  it('retains the unresolved attempt if the launcher cannot deliver the receipt', () => {
    using h = harness();
    const first = h.call(launch() + ' </dev/null >&0');
    assert.notEqual(first.status, 0);
    assert.match(first.stderr, /Hold 825/);
    assert.ok(existsSync(join(h.dir, 'pending')));
    const again = h.call(launch(), root, {
      worker_run: 'retry-b',
      name: 'new-worker'
    });
    assert.notEqual(again.status, 0);
    assert.ok(existsSync(join(h.dir, 'pending')));
    assert.ok(existsSync(join(h.dir, 'live-t2')));
    assert.equal(h.calls('run').length, 1);
  });

  it('never resumes an unproven coordinator or starts a duplicate on lost acknowledgement', () => {
    using h = harness();
    const first = h.call(launch(), root, { fault: 'lost' });
    assert.notEqual(first.status, 0);
    assert.ok(existsSync(join(h.dir, 'pending')));
    assert.notEqual(
      h.call(launch(), root, { name: 'new-worker', worker_run: 'other' })
        .status,
      0
    );
    const later = h.call('hc_prove && ' + launch(), {
      ...root,
      confirmed: 't8'
    });
    assert.notEqual(later.status, 0);
    assert.ok(existsSync(join(h.dir, 'live-t2')));
    assert.equal(h.calls('run').length, 1);
    assert.equal(
      h.calls('ls').length + h.calls('kill').length + h.calls('rm').length,
      0
    );
  });

  it('keeps parallel workers live through refills, consensus and authorized retries', () => {
    for (const [group, phases] of [
      ['implementation', ['implement', 'implement', 'refill', 'review']],
      ['review', ['review', 'review', 'escalation']],
      ['refine', ['draft', 'draft', 'cross', 'cross', 'check', 'check']],
      ['design', ['design', 'design']],
      ['maintenance', ['upkeep', 'retry']]
    ] as const) {
      using h = harness();
      const session = h.call(launch());
      pass(session);
      const proof = JSON.parse(session.stdout);
      const dispatch = h.dispatch(group);
      const survivors = new Map<string, string>();
      for (const [i, phase] of phases.entries()) {
        const client = i % 2 === 0 ? codex : claude;
        const id = phase + '-' + i;
        const result = h.call(launch(client), proof, {
          worker_run: id,
          name: group + '-825-' + id,
          dispatch
        });
        pass(result);
        const child = JSON.parse(result.stdout);
        assert.equal(child.launcher, proof.address);
        assert.equal(child.run, id);
        assert.equal(child.name, group + '-825-' + id);
        assert.ok(!survivors.has(child.address));
        const args = h.calls('run').at(-1)!;
        assert.deepEqual(
          args.slice(args.indexOf('--') + 1),
          argv(h.dir, client)
        );
        for (const [address, body] of survivors)
          assert.equal(
            readFileSync(join(h.dir, 'live-' + address), 'utf8'),
            body
          );
        survivors.set(
          child.address,
          readFileSync(join(h.dir, 'live-' + child.address), 'utf8')
        );
      }
      assert.equal(h.calls('run').length, 1 + phases.length);
    }
  });

  it('isolates concurrent coordinator dispatches even in the same checkout', () => {
    using h = harness();
    const first = h.call(launch());
    pass(first);
    const child = h.dispatch('child');
    const main = h.dispatch('main');
    const simultaneous = h.call(
      [
        '(dispatch="$main"; worker_run=main-b; name=main-b; ' +
          launch(claude) +
          ' > main-proof) &',
        'pid=$!',
        '(dispatch="$child_dir"; proof="$handoff"; worker_run=queue-a; name=queue-a; ' +
          launch() +
          ' > queue-proof)',
        'wait "$pid"'
      ].join('\n'),
      root,
      { main, child_dir: child, handoff: first.stdout }
    );
    pass(simultaneous);
    const mainResult = JSON.parse(
      readFileSync(join(h.dir, 'main-proof'), 'utf8')
    );
    const queueResult = JSON.parse(
      readFileSync(join(h.dir, 'queue-proof'), 'utf8')
    );
    assert.equal(mainResult.launcher, 't1');
    assert.equal(queueResult.launcher, 't2');
    assert.notEqual(mainResult.address, queueResult.address);
    assert.deepEqual(h.calls('run').map(parentOf).sort(), ['t1', 't1', 't2']);
    assert.ok(existsSync(join(main, 'start-main-b')));
    assert.ok(existsSync(join(child, 'start-queue-a')));
    const stale = h.call(launch(), JSON.parse(first.stdout), {
      dispatch: child,
      worker_run: 'queue-b',
      fault: 'wrong'
    });
    assert.notEqual(stale.status, 0);
    assert.ok(existsSync(join(child, 'pending')));
    assert.notEqual(
      h.call(launch(), JSON.parse(first.stdout), {
        dispatch: child,
        worker_run: 'queue-c'
      }).status,
      0
    );
    pass(
      h.call(launch(), root, {
        dispatch: main,
        worker_run: 'main-c',
        name: 'main-c'
      })
    );
    assert.deepEqual(h.calls('run').slice(-2).map(parentOf), ['t2', 't1']);
    assert.equal(h.calls('run').length, 5);
    assert.equal(h.calls('kill').length + h.calls('rm').length, 0);
  });
});
