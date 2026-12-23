// What the operator approved for a paid route and who may use it.
import assert from 'node:assert/strict';
import { execFile } from 'node:child_process';
import { readdirSync } from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import {
  api,
  approval,
  authorization,
  dry,
  harness,
  item,
  paid,
  parent,
  signIn
} from './fixtures/t3.ts';

describe('one approval for paid use', () => {
  it('covers its uses in this run and nothing beside them', () => {
    using h = harness();
    h.preflight({ ...paid, ...item(1) });
    h.ok(
      dry(h, {
        ...paid,
        ...item(2),
        use: 'refine',
        signIn,
        billing: 'subscription'
      })
    );
    for (const change of [
      { instance: 'work' },
      { signIn: { ...api, account: 'digest-b' } },
      { use: 'refine' },
      { billing: 'unknown' },
      { task: 'task-b', authorization: { ...authorization, run: 'task-b' } },
      { paid: { ...approval, limit: { starts: 9 } } },
      { paid: { ...approval, uses: ['implement', 'review', 'refine'] } },
      { paid: { ...approval, id: 'approval-b', limit: { starts: 0 } } },
      { paid: { ...approval, id: 'approval-b', limit: '20 EUR' } },
      { paid: { ...approval, id: 'approval-b', message: undefined } },
      { paid: true }
    ])
      h.held(dry(h, { ...paid, ...item(3), ...change }));
  });

  it('reaches a nested worker only as its parent holds it and never through the task text', () => {
    using h = harness();
    // A coordinator on the subscription can still hand the approved route on.
    const w = parent(h, { paid: approval });
    assert.ok(!JSON.stringify(w.arguments).includes(approval.id));
    assert.deepEqual(h.ok(h.call(w.child, ['paid', w.id])), approval);
    h.ok(
      w.dry({
        ...paid,
        use: 'review',
        skill: 'review-issue',
        fresh: true,
        readOnly: true,
        independent: true,
        reviewed: null
      })
    );
    h.ok(w.dry());
    h.held(
      w.dry({ ...paid, paid: { ...approval, limit: { starts: 9 } } }),
      /cannot add or change/
    );
    const plain = parent(h, { ...item(901), attempt: 'plain' });
    h.held(plain.dry(paid), /cannot add or change/);
  });

  it('counts nested, unresolved and parallel starts against one limit', async () => {
    using h = harness();
    const limited = {
      ...paid,
      paid: { ...approval, limit: { starts: 3 } }
    };
    const w = parent(h, { paid: limited.paid });
    // The coordinator itself runs on the subscription. This start stays unresolved.
    h.ok(h.call(w.child, ['preflight'], h.selection(limited), w.vars));
    const statuses = await Promise.all(
      [1, 2, 3, 4].map(
        (n) =>
          new Promise((resolve) => {
            const child = execFile(
              'python3',
              ['-I', h.guard, 'preflight'],
              {
                cwd: h.clone,
                env: {
                  ...h.env,
                  T3CODE_THREAD_ID: 'main',
                  TITUSKIRCH_SKILLS_UNATTENDED: '1'
                }
              },
              (error) => resolve(error ? 1 : 0)
            );
            child.stdin!.end(
              JSON.stringify(h.selection({ ...limited, ...item(n) }))
            );
          })
      )
    );
    assert.deepEqual(statuses.sort(), [0, 0, 1, 1]);
    h.held(dry(h, { ...limited, ...item(9) }), /starts are used/);
    h.ok(dry(h, item(9)));
    const vault = join(h.env.XDG_STATE_HOME, 'tituskirch-worker-guard');
    assert.equal(readdirSync(vault).length, 4);
  });

  it('leaves restrictions and review independence in force', () => {
    using h = harness();
    const review = {
      ...paid,
      use: 'review',
      skill: 'review-issue',
      fresh: true,
      readOnly: true,
      reviewed: null
    };
    h.held(dry(h, { ...review, independent: false }));
    h.ok(dry(h, { ...review, independent: true }));
    h.ok(
      h.call('main', ['restrict', 'codex', '-', '-', '-', '-', '--operator'])
    );
    h.held(dry(h, paid), /restriction applies/);
  });
});
