// A worker acts only with both keys: the coordinator's checked assignment and its receipt.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import { cpSync, realpathSync, symlinkSync, unlinkSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { dry, harness } from './fixtures/t3.ts';

describe('the receipt and acceptance', () => {
  it('lets the named child accept once and gives every later shell its checkout and exports', () => {
    using h = harness();
    const w = h.begin();
    const accepted = h.ok(h.accept(w.id, w.child));
    assert.equal(accepted.cwd, h.t3.get(w.child).worktreePath);
    assert.equal(accepted.attempt, 'attempt-a');
    h.held(h.accept(w.id, w.child), /already accepted/);
    const shell = spawnSync(
      'sh',
      [
        '-c',
        'enter=$(python3 -I "$guard" enter "$id") && eval "$enter" || exit 1; pwd; echo "$TITUSKIRCH_SKILLS_UNATTENDED $TITUSKIRCH_ASSIGNMENT"'
      ],
      {
        cwd: h.launch,
        encoding: 'utf8',
        env: { ...h.env, guard: h.guard, id: w.id, T3CODE_THREAD_ID: w.child }
      }
    );
    assert.equal(shell.stdout, `${accepted.cwd}\n1 ${w.id}\n`, shell.stderr);
    h.held(h.call('main', ['enter', w.id]), /did not accept/);
  });

  it('restores a linked registry for a fresh child and its later shells', () => {
    using h = harness('linked');
    const w = h.begin({}, 'main', {
      TITUSKIRCH_RUNTIME_SCOPES: h.registry,
      TITUSKIRCH_RUNTIME_BINDINGS: 'unrelated coordinator bindings'
    });
    h.ok(h.accept(w.id, w.child));
    const shell = spawnSync(
      'sh',
      [
        '-ec',
        'enter=$(python3 -I "$guard" enter "$id"); eval "$enter"; sh "${guard%/*}/resolve-config.sh" --attended'
      ],
      {
        cwd: h.launch,
        encoding: 'utf8',
        env: { ...h.env, guard: h.guard, id: w.id, T3CODE_THREAD_ID: w.child }
      }
    );
    assert.equal(shell.status, 0, shell.stderr);
    assert.equal(shell.stdout.trim(), 'false');
  });

  it('names the missing core and scope setting before reserving a linked registry launch', () => {
    using h = harness('linked');
    h.held(dry(h), /tituskirch-skills-core.*TITUSKIRCH_RUNTIME_SCOPES/);
  });

  it('refuses a linked registry provider replaced by an identical copy before acceptance', () => {
    using h = harness('linked');
    const w = h.begin({}, 'main', { TITUSKIRCH_RUNTIME_SCOPES: h.registry });
    const link = join(h.registry, 'tituskirch-skills-core');
    const replacement = join(h.base, 'replacement');
    cpSync(realpathSync(link), replacement, { recursive: true });
    unlinkSync(link);
    symlinkSync(replacement, link);
    h.held(h.accept(w.id, w.child), /provider changed/);
    assert.equal(h.record(w.id).accepted, null);
  });

  it('refuses swapped siblings and any difference between the start and the assignment', () => {
    using h = harness();
    const a = h.begin();
    const b = h.begin({ issue: 'github:org/project#826', attempt: 'b' });
    h.held(h.accept(a.id, b.child), /another thread or run/);
    h.held(h.accept(b.id, a.child), /another thread or run/);
    const real = h.t3.get(a.child);
    for (const [change, why] of [
      [{ parentThreadId: 'other' }, /another parent/],
      [{ relationshipToParent: null }, /another parent/],
      [{ model: 'gpt-6.2-sol' }, /model/],
      [{ providerInstanceId: 'codex-second' }, /provider/],
      [{ runtimeMode: 'auto' }, /permission mode/],
      [{ activeRunId: 'run:other' }, /another thread or run/]
    ] as const) {
      h.t3.change(a.child, change);
      h.held(h.accept(a.id, a.child), why);
      h.t3.change(a.child, real);
    }
    const c = h.preflight({ issue: 'github:org/project#827', attempt: 'c' });
    c.arguments.target.options.reasoningEffort = 'low';
    const reply = h.t3.start(c, 'main');
    h.ok(h.call('main', ['receipt', c.assignment], reply));
    h.held(h.accept(c.assignment, reply.childThreadId), /effort/);
    h.git(real.worktreePath!, 'commit', '-q', '--allow-empty', '-m', 'moved');
    h.held(h.accept(a.id, a.child), /checkout changed/);
    assert.equal(h.record(a.id).accepted, null);
  });

  it('holds the item after a lost reply until someone settles what started', () => {
    using h = harness();
    const lost = h.preflight();
    const reply = h.t3.start(lost, 'main');
    h.held(h.accept(lost.assignment, reply.childThreadId), /no launch receipt/);
    assert.deepEqual(h.record(lost.assignment).gaveUp, {
      thread: reply.childThreadId,
      run: reply.childRunId
    });
    const retry = () =>
      h.call('main', ['preflight'], h.selection({ attempt: 'retry' }));
    h.held(retry(), /unresolved/);
    h.ok(h.call('main', ['revoke-assignment', lost.assignment]));
    // Revocation proves neither completion nor non-start.
    h.held(retry(), /unresolved/);
    h.ok(h.call('main', ['receipt', lost.assignment], reply));
    h.held(h.accept(lost.assignment, reply.childThreadId), /revoked/);
    const open = h.ok(h.call('main', ['status'])).assignments;
    assert.deepEqual(
      open.map((a: { id: string }) => a.id),
      [lost.assignment]
    );
    h.held(h.call('main', ['settle', lost.assignment]));
    h.t3.change(reply.childThreadId, { activeRunId: null });
    h.ok(h.call('main', ['settle', lost.assignment]));
    assert.equal(h.ok(retry()).tool, 'delegate_task');
  });

  it('keeps the item held when the receipt arrives after the worker gave up or was revoked', () => {
    using h = harness();
    for (const late of ['revoked', 'gave up']) {
      const item = {
        issue: `github:org/project#${late === 'revoked' ? 7 : 8}`,
        attempt: late.replace(' ', '-')
      };
      const plan = h.preflight(item);
      const reply = h.t3.start(plan, 'main');
      if (late === 'revoked')
        h.ok(h.call('main', ['revoke-assignment', plan.assignment]));
      else h.held(h.accept(plan.assignment, reply.childThreadId), /no launch/);
      const retry = h.selection({ ...item, attempt: item.attempt + '-2' });
      const held = () => {
        // The coordinator charges between these two calls.
        for (const args of [['preflight', '--dry-run'], ['preflight']])
          h.held(h.call('main', args, retry), /unresolved/);
      };
      held();
      h.ok(h.call('main', ['receipt', plan.assignment], reply));
      held();
      // The worker itself reported that it does nothing, so it stays out as well.
      h.held(h.accept(plan.assignment, reply.childThreadId));
      h.held(h.call(reply.childThreadId, ['enter', plan.assignment]));
      h.held(h.call('main', ['settle', plan.assignment]));
      h.t3.change(reply.childThreadId, { activeRunId: null });
      h.ok(h.call('main', ['settle', plan.assignment]));
      h.ok(h.call('main', ['preflight', '--dry-run'], retry));
      h.ok(h.call('main', ['preflight'], retry));
    }
  });

  it('starts one attempt once, because the attempt owns the issue lock', () => {
    using h = harness();
    const first = h.begin();
    const again = () => {
      for (const args of [['preflight', '--dry-run'], ['preflight']])
        h.held(h.call('main', args, h.selection()), /already started/);
    };
    again();
    h.ok(h.accept(first.id, first.child));
    again();
    h.ok(h.call('main', ['settle', first.id]));
    again();
    // The second member of a pair and another item are different starts.
    h.preflight({ attempt: 'attempt-b' });
    h.preflight({ issue: 'github:org/project#826' });
  });

  it('waits for a late receipt and only takes one from the coordinator', async () => {
    using h = harness();
    const plan = h.preflight();
    const reply = h.t3.start(plan, 'main');
    const child = spawn(
      'python3',
      ['-I', h.guard, 'accept', plan.assignment, '20'],
      {
        cwd: h.t3.get(reply.childThreadId).worktreePath,
        env: { ...h.env, T3CODE_THREAD_ID: reply.childThreadId }
      }
    );
    const done = once(child, 'close');
    h.held(
      h.call(reply.childThreadId, ['receipt', plan.assignment], reply),
      /only the coordinator/
    );
    h.ok(h.call('main', ['receipt', plan.assignment], reply));
    assert.equal((await done)[0], 0);
    h.held(
      h.call('main', ['receipt', plan.assignment], {
        ...reply,
        childThreadId: 'thread:other'
      })
    );
  });

  it('gives a racing accept and revocation exactly one winner', async () => {
    using h = harness();
    for (let i = 0; i < 4; i++) {
      const w = h.begin({
        issue: `github:org/project#${i + 1}`,
        attempt: 'r' + i
      });
      const race = (thread: string, verb: string) =>
        once(
          spawn('python3', ['-I', h.guard, verb, w.id], {
            cwd: h.t3.get(w.child).worktreePath,
            env: { ...h.env, T3CODE_THREAD_ID: thread }
          }),
          'close'
        );
      const [[code]] = await Promise.all([
        race(w.child, 'accept'),
        race('main', 'revoke-assignment')
      ]);
      const after = h.record(w.id);
      assert.ok(after.revoked);
      assert.equal(code === 0, after.accepted !== null);
      // Either way the revoked worker cannot go on.
      h.held(h.call(w.child, ['enter', w.id]), /revoked/);
    }
  });
});
