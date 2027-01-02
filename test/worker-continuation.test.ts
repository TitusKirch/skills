import assert from 'node:assert/strict';
import { execFileSync, spawn } from 'node:child_process';
import { once } from 'node:events';
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { it } from 'node:test';
import { harness } from './fixtures/t3.ts';

function delayed(h: ReturnType<typeof harness>, shared = true) {
  // Both snapshots predate the worktrees. Only B's receipt is delayed.
  const a = h.preflight({ phase: 'inspect' });
  const b = h.preflight({ issue: 'github:org/project#826', attempt: 'second' });
  const first = h.t3.start(a, 'main');
  const second = h.t3.start(b, 'main');
  const child = first.childThreadId;
  const other = second.childThreadId;
  h.ok(h.call('main', ['receipt', a.assignment], first));
  const checkout = h.ok(h.accept(a.assignment, child)).cwd;
  if (shared)
    h.t3.change(other, {
      worktreePath: checkout,
      branch: h.t3.get(child).branch
    });
  h.t3.change(child, { activeRunId: null });
  h.ok(h.call('main', ['settle', a.assignment]));
  h.held(h.call(child, ['enter', a.assignment]));
  h.t3.change('main', { activeRunId: 'resumed' });
  const next = h.selection({
    phase: 'check',
    attempt: 'next',
    follows: a.assignment,
    checkout
  });
  const receipt = () => h.call('main', ['receipt', b.assignment], second);
  const conflict = () =>
    h.held(
      h.call('main', ['receipt', a.assignment], {
        ...first,
        taskId: 'changed'
      }),
      /conflict/
    );
  return { child, other, checkout, next, receipt, conflict, id: b.assignment };
}

it('holds dry and real follow-ups while a delayed writer owns the tree', () => {
  using h = harness();
  const { other, checkout, next, receipt, id } = delayed(h);
  h.ok(h.call('main', ['preflight', '--dry-run'], next));
  h.ok(receipt());
  h.held(h.call('main', ['preflight'], next), /owns/);
  assert.equal(h.ok(h.accept(id, other)).cwd, checkout);
  h.t3.change('main', { activeRunId: 'resumed-again' });
  h.held(h.call('main', ['preflight', '--dry-run'], next), /owns/);
  h.held(h.call('main', ['preflight'], next), /owns/);
  const file = join(checkout, 'file.txt');
  writeFileSync(file, 'foreign draft');
  for (const args of [['preflight', '--dry-run'], ['preflight']])
    h.held(h.call('main', args, next), /owns/);
  assert.equal(h.call(other, ['enter', id]).status, 0);
  assert.equal(readFileSync(file, 'utf8'), 'foreign draft');
  assert.deepEqual(
    h
      .ok(h.call('main', ['status']))
      .assignments.map((a: { id: string }) => a.id),
    [id]
  );
});

it('reserves the continuation before its receipt and refuses the delayed writer', () => {
  using h = harness();
  const { child, other, checkout, next, receipt, id } = delayed(h);
  h.ok(h.call('main', ['preflight', '--dry-run'], next));
  const plan = h.preflight(next);
  h.held(receipt(), /owns/);
  h.ok(h.call('main', ['receipt', plan.assignment], h.t3.send(plan)));
  assert.equal(h.ok(h.accept(plan.assignment, child)).cwd, checkout);
  h.t3.change('main', { activeRunId: 'resumed-again' });
  h.held(receipt(), /owns/);
  const file = join(checkout, 'file.txt');
  writeFileSync(file, 'continuation draft');
  h.held(h.accept(id, other));
  h.held(h.call(other, ['enter', id]));
  assert.equal(h.call(child, ['enter', plan.assignment]).status, 0);
  assert.equal(readFileSync(file, 'utf8'), 'continuation draft');
});

it('rechecks ownership when the continuation receipt arrives', () => {
  using h = harness();
  const { child, next, conflict } = delayed(h);
  const plan = h.preflight(next);
  const reply = h.t3.send(plan);
  conflict();
  h.held(h.call('main', ['receipt', plan.assignment], reply), /owns/);
  h.held(h.accept(plan.assignment, child));
  h.held(h.call(child, ['enter', plan.assignment]));
});

for (const stage of ['accept', 'enter']) {
  it(
    'holds ' + stage + ' if the prior owner’s settlement becomes disputed',
    () => {
      using h = harness();
      const { other, id, receipt, conflict } = delayed(h);
      h.ok(receipt());
      if (stage === 'enter') h.ok(h.accept(id, other));
      conflict();
      if (stage === 'accept') h.held(h.accept(id, other), /owns/);
      h.held(h.call(other, ['enter', id]));
    }
  );
}

it('keeps the delayed writer and continuation independent in overlapping shells', async () => {
  using h = harness();
  const { child, other, next, receipt, id } = delayed(h, false);
  h.ok(receipt());
  const second = h.ok(h.accept(id, other)).cwd;
  const plan = h.preflight(next);
  h.ok(h.call('main', ['receipt', plan.assignment], h.t3.send(plan)));
  const first = h.ok(h.accept(plan.assignment, child)).cwd;
  assert.notEqual(first, second);

  const shell = spawn(
    'sh',
    [
      '-ec',
      `
    enter=$(python3 -I "$guard" enter "$id")
    eval "$enter"
    printf B >file.txt
    echo ready
    read -r signal
    test "$(cat file.txt)" = B
  `
    ],
    {
      cwd: second,
      env: { ...h.env, T3CODE_THREAD_ID: other, guard: h.guard, id },
      timeout: 10000
    }
  );
  const done = once(shell, 'close');
  let exit;
  try {
    const [ready] = await Promise.race([once(shell.stdout, 'data'), done]);
    assert.equal(String(ready), 'ready\n');
    const entered = h.call(child, ['enter', plan.assignment]);
    assert.equal(entered.status, 0, entered.stderr);
    execFileSync('sh', [
      '-ec',
      entered.stdout + 'test "$(cat file.txt)" = one; printf A >file.txt'
    ]);
  } finally {
    shell.stdin.end('done\n');
    [exit] = await done;
  }
  assert.equal(exit, 0);
  assert.deepEqual(
    [first, second].map((dir) => readFileSync(join(dir, 'file.txt'), 'utf8')),
    ['A', 'B']
  );
});
