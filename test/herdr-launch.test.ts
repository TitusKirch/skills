// Execute the documented launch boundary with a private core that retains an
// attempted start even when the caller never receives its reply.
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  existsSync,
  mkdtempDisposableSync,
  readFileSync,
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
jq -cn --args '$ARGS.positional' -- "$@" >> calls
case "$1" in
  server) echo '{"core":{"id":"fixture"}}' ;;
  get)
    case "$3" in
      t1|t2|t3|t8) cat "$3" ;;
      *)
        case "$fault" in
          missing) exit 3 ;;
          malformed) echo '{' ;;
          double) cat child child ;;
          foreign) jq '.address="t88"' child ;;
          null) jq '.parent=null' child ;;
          wrong) jq '.parent="t8"' child ;;
          unnamed) jq 'del(.parent)' child ;;
          old) jq '.labels.run="old"' child ;;
          *) cat child ;;
        esac ;;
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
          case "$2" in run=*) id=$(printf '%s' "$2"|cut -c5-) ;; esac
          shift 2 ;;
        --outlive-parent) lifetime=false; shift ;;
        *) exit 55 ;;
      esac
    done
    jq -cn --arg p "$boss" --arg n "$worker" --arg r "$id" --arg d "$dir" --argjson die "$lifetime" \
      '{address:"t9",parent:$p,name:$n,state:"live",created_ms:90,cwd:$d,
        labels:{run:$r},die_with_parent:$die}' >child
    case "$fault" in
      lost) exit 1 ;;
      ambiguous) echo '{}'; cat child ;;
      bad) echo 'not json' ;;
      falseParent) jq '.parent=null' child ;;
      *) jq '{address,parent,name,state}' child ;;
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
const nested = (address: string, parent: string, run: string) => ({
  core: root.core,
  address,
  created_ms: Number(address.slice(1)) * 10,
  name: 'assigned-' + run,
  run,
  launcher: parent
});

function harness() {
  const scratch = mkdtempDisposableSync(join(tmpdir(), 'herdr-'));
  const dir = scratch.path;
  const hc = join(dir, 'checked hc');
  writeFileSync(hc, fake, { mode: 0o700 });
  for (const [address, parent, run] of [
    ['t1', null, 'main'],
    ['t2', 't1', 'supervisor'],
    ['t3', 't2', 'queue'],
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
        cwd: dir,
        dispatch: dir,
        proof: JSON.stringify(proof),
        name: 'review-825-a',
        issue: '825',
        run: 'review-a',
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
  return { call, calls, dir, [Symbol.dispose]: () => scratch.remove() };
}

const codex = [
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
  'CLAUDE_CODE_DISABLE_ALTERNATE_SCREEN=1',
  'claude',
  '--model',
  'opus',
  '--effort',
  'high',
  'task'
];
const launch = (args = codex) =>
  'hc_start ' + args.map((s) => `'${s}'`).join(' ');
const pass = (r: ReturnType<ReturnType<typeof harness>['call']>) =>
  assert.equal(r.status, 0, r.stderr);
const parentOf = (args: string[]) => args[args.indexOf('--parent') + 1];

describe('the Herdr launch in implement-issue', () => {
  it('requires an operator or a fresh bound assignment before acquiring or charging', () => {
    for (const proof of [
      null,
      {},
      [root, root],
      { address: 't8' },
      { ...root, core: 'other' },
      { ...root, created_ms: 9 },
      { ...root, address: 't8' },
      { ...root, address: 't99' },
      { ...nested('t2', 't1', 'supervisor'), name: 'other' },
      { ...nested('t2', 't8', 'supervisor') },
      { ...nested('t2', 't1', 'supervisor'), run: 'old' },
      { ...nested('t2', 't1', 'supervisor'), confirmed: 't1' }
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
    const child = JSON.parse(stale.stdout) as {
      address: string;
      launcher: string;
      run: string;
      name: string;
    };
    assert.deepEqual(
      [child.address, child.launcher, child.run, child.name],
      ['t9', 't1', 'review-a', 'review-825-a']
    );
    // t1 is gone. t2 still has the launcher's private receipt for its own assignment.
    writeFileSync(join(h.dir, 't1'), '{}');
    pass(
      h.call(launch(claude), nested('t2', 't1', 'supervisor'), {
        run: 'refill',
        name: 'refill-825'
      })
    );
    pass(
      h.call(launch(), nested('t3', 't2', 'queue'), {
        run: 'review-b',
        name: 'review-825-b'
      })
    );
    assert.deepEqual(h.calls('run').map(parentOf), ['t1', 't2', 't3']);
    assert.ok(h.calls('run')[0]?.includes('--outlive-parent'));
    assert.ok(!h.calls('run')[1]?.includes('--outlive-parent'));
    for (const [i, args] of h.calls('run').entries()) {
      assert.deepEqual(
        args.slice(args.indexOf('--') + 1),
        i === 1 ? claude : codex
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
      'falseParent',
      'missing',
      'malformed',
      'double',
      'foreign',
      'null',
      'wrong',
      'unnamed',
      'old'
    ]) {
      using h = harness();
      const r = h.call(launch(), root, { fault });
      assert.notEqual(r.status, 0, fault);
      assert.ok(existsSync(join(h.dir, 'child')), fault);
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
      pass(
        h.call('hc_prove\n' + wait, nested('t2', 't1', 'supervisor'), {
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

  it('uses the same boundary for both clients, single starts, pairs, refills and re-entry', () => {
    for (const [mode, client] of [
      ['direct', codex],
      ['implement-serial', claude],
      ['implement-parallel', codex],
      ['review-serial', codex],
      ['review-parallel', claude],
      ['refine-serial', claude],
      ['refine-parallel', codex],
      ['refine', claude],
      ['draft', codex],
      ['cross', claude],
      ['check', codex],
      ['refill', codex],
      ['upkeep', claude],
      ['escalation', codex],
      ['design-pair', claude],
      ['retry', codex],
      ['resumed', claude]
    ] as const) {
      using h = harness();
      const p = nested('t2', 't1', 'supervisor');
      pass(h.call(launch(client), p, { run: mode, name: mode + '-825' }));
      const [args] = h.calls('run');
      assert.ok(args);
      assert.equal(parentOf(args), 't2');
      assert.ok(args.includes('run=' + mode));
      assert.ok(args.includes(mode + '-825'));
      assert.deepEqual(args.slice(args.indexOf('--') + 1), client);
    }
  });

  it('never resumes an unproven coordinator or starts a duplicate on lost acknowledgement', () => {
    using h = harness();
    const first = h.call(launch(), root, { fault: 'lost' });
    assert.notEqual(first.status, 0);
    assert.ok(existsSync(join(h.dir, 'pending')));
    assert.notEqual(
      h.call(launch(), root, { name: 'new-worker', run: 'other' }).status,
      0
    );
    const later = h.call('hc_prove && ' + launch(), {
      ...root,
      confirmed: 't8'
    });
    assert.notEqual(later.status, 0);
    assert.ok(existsSync(join(h.dir, 'child')));
    assert.equal(h.calls('run').length, 1);
    assert.equal(
      h.calls('ls').length + h.calls('kill').length + h.calls('rm').length,
      0
    );
  });

  it('selects by receipt across two coordinators using the same checkout', () => {
    using h = harness();
    pass(
      h.call(launch(), nested('t3', 't2', 'queue'), {
        name: 'q-825',
        run: 'queue-a'
      })
    );
    pass(h.call(launch(claude), root, { name: 'main-825', run: 'main-b' }));
    assert.deepEqual(h.calls('run').map(parentOf), ['t3', 't1']);
  });
});
