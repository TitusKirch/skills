import assert from 'node:assert/strict';
import { tmpdir } from 'node:os';
import {
  realpathSync,
  mkdtempDisposableSync,
  statSync,
  symlinkSync,
  existsSync,
  mkdirSync,
  readFileSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  reference,
  worker,
  root,
  harness,
  codex,
  claude,
  argv,
  launch,
  pass,
  parentOf
} from './fixtures/herdr.ts';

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
    using h = harness(worker, { state, binding, tool });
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
