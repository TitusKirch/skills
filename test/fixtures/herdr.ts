// Execute the documented launch boundary with a private core that retains an
// attempted start even when the caller never receives its reply.
import assert from 'node:assert/strict';
import { execFileSync, spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { ROOT } from '../helpers.ts';

const reference = (skill: string) =>
  readFileSync(join(ROOT, 'skills', skill, 'REFERENCE.md'), 'utf8');

const worker = join(ROOT, 'skills/work/implement-issue');
function recipe(file: string) {
  const match = readFileSync(file, 'utf8').match(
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
  *) printf '%s\0' "$#" "$@" >> calls ;;
esac
case "$1" in
  server) echo '{"core":{"id":"fixture"}}' ;;
  get)
    if [ -f "$3" ]; then exec cat "$3"; fi
    live="live-$3"
    if [ -n "$fault" ] && ! jq -e --arg run "$worker_run" '.labels.run==$run' "$live" >/dev/null; then
      exec cat "$live"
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
      *) exec cat "$live" ;;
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
const authorization = {
  run: 'task-a',
  issues: 'backlog',
  uses: ['implement', 'review', 'refine', 'design', 'maintenance'],
  current: true,
  until: null
};
function harness(
  providerDir = worker,
  project?: { state: string; binding: string; tool: string }
) {
  const guidance = join(providerDir, 'REFERENCE.md');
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
    vars: Record<string, string> = {},
    callers: string[] = []
  ) {
    return spawnSync('sh', ['-ec', recipe(guidance) + '\n' + script], {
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
        guard: join(providerDir, 'templates/worker-guard.py'),
        cwd: dir,
        client_dir: dir,
        worker_use: 'review',
        task_run: authorization.run,
        TITUSKIRCH_SKILLS_UNATTENDED: '1',
        ...Object.fromEntries(
          ['codex', 'claude'].map((provider) => [
            'selection_' + provider,
            JSON.stringify({
              project,
              provider,
              model: provider === 'codex' ? 'model' : 'opus',
              effort: 'high',
              use: vars.worker_use ?? 'review',
              authorization,
              callers: [...callers, guidance],
              checkout: dir,
              client: join(dir, provider),
              env: join(dir, 'env'),
              hc,
              trust: true,
              capability: true,
              effortSupported: true,
              billing: 'subscription',
              billingVerified: true,
              independent: true,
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
    // NUL cannot occur in an argument. Keep boundaries and empty arguments
    // without starting another jq process for each recorded action.
    const fields = readFileSync(file, 'utf8').split('\0');
    assert.equal(fields.pop(), '');
    const found: string[][] = [];
    for (let i = 0; i < fields.length;) {
      const argc = Number(fields[i++]);
      assert.ok(
        Number.isInteger(argc) && argc > 0 && i + argc <= fields.length
      );
      if (fields[i] === command) found.push(fields.slice(i, i + argc));
      i += argc;
    }
    return found;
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
const admit = (args = codex) =>
  [launch(args, 'hc_preflight'), 'touch charged claimed', launch(args)].join(
    '\n'
  );

export {
  reference,
  worker,
  root,
  authorization,
  harness,
  codex,
  claude,
  argv,
  launch,
  pass,
  parentOf,
  admit
};
