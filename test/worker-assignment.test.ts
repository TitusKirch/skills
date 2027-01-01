// What the coordinator must prove before a worker starts, and exactly what it then sends.
import assert from 'node:assert/strict';
import {
  cpSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  realpathSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { ROOT, copyStandalone } from './helpers.ts';
import { authorization, harness, issue } from './fixtures/t3.ts';

const head = 'a'.repeat(40);
const review = {
  use: 'review',
  skill: 'review-issue',
  fresh: true,
  readOnly: true,
  independent: true,
  reviewed: head
};

describe('checks before a worker starts', () => {
  it('holds before anything is stored when a precondition fails, and a dry run stores nothing either', () => {
    using h = harness();
    const wrong: Record<string, Record<string, unknown>> = {
      'no authorization': { authorization: undefined },
      'withdrawn authorization': {
        authorization: { ...authorization, current: false }
      },
      'expired authorization': {
        authorization: { ...authorization, until: 1 }
      },
      'other task': { task: 'another' },
      'purpose outside the grant': {
        authorization: { ...authorization, uses: ['review'] }
      },
      'issue outside the grant': {
        authorization: { ...authorization, issues: ['github:org/project#1'] }
      },
      'attempt reused as run': { attempt: 'drain-a' },
      'no callers': { callers: [] },
      'unknown driver': { driver: 'grok' },
      'model T3 does not offer': { model: 'gpt-7' },
      'no effort support': { effortSupported: false },
      'client not checked': { capability: false },
      'no sign-in evidence': { signIn: undefined },
      'relative checkout': { checkout: '.' },
      'review by an involved worker': { ...review, independent: false },
      'review without a decided SHA': { ...review, reviewed: undefined },
      'no prompt': { prompt: undefined }
    };
    for (const [name, change] of Object.entries(wrong)) {
      const r = h.call('main', ['preflight'], h.selection(change));
      assert.equal(r.status, 1, name);
      assert.match(r.stderr, /^Hold: /, name);
    }
    h.held(h.call('nobody', ['preflight'], h.selection()), /T3 Code/);
    h.held(
      h.call('main', ['preflight'], h.selection(), {
        T3CODE_THREAD_ID: undefined
      }),
      /Start the task in T3 Code/
    );
    h.held(
      h.call('main', ['preflight'], h.selection(), {
        TITUSKIRCH_SKILLS_PROFILE: 'legacy'
      })
    );
    assert.equal(
      h.ok(h.call('main', ['preflight', '--dry-run'], h.selection()))
        .restricted,
      false
    );
    assert.deepEqual(h.ok(h.call('main', ['status'])).assignments, []);
  });

  it('asks T3 for exactly the chosen instance, model and effort in the coordinator project', () => {
    using h = harness();
    const plan = h.preflight();
    const { task, title, clientRequestId, ...rest } = plan.arguments;
    assert.deepEqual(rest, {
      role: 'implementation',
      mode: 'async',
      isolation: 'worktree',
      target: {
        providerInstanceId: 'codex',
        model: 'gpt-6.3-astra',
        options: { reasoningEffort: 'high' }
      }
    });
    assert.ok(title.includes(issue));
    assert.match(clientRequestId, /^w-[0-9a-f]{24}$/);
    const lines = task.split('\n');
    assert.ok(lines.includes('Worker run id: attempt-a'));
    assert.ok(lines.some((line: string) => /You own this item/.test(line)));
    assert.ok(task.includes('Start no workers.'));
    const other = h.preflight({
      ...h.claude,
      issue: 'github:org/project#826',
      nested: true
    });
    assert.deepEqual(other.arguments.target.options, { effort: 'high' });
    assert.ok(other.arguments.task.includes('delegate_task'));
    // A consensus member or contributor works under somebody else's lock.
    for (const [i, use] of ['refine', 'implement', 'maintenance'].entries()) {
      const member = h.preflight({
        issue: `github:org/project#90${i}`,
        use,
        phase: 'blind'
      });
      assert.ok(!/You own this item/.test(member.arguments.task));
      assert.ok(member.arguments.task.includes('Worker run id: attempt-a'));
    }
  });

  it('holds a writer before dispatch without support, project or parent commit proof', () => {
    using h = harness();
    for (const worktree of [
      undefined,
      ...[{ supported: false }, { projectId: 'other' }, { base: head }].map(
        (change) => ({ ...h.selection().worktree, ...change })
      )
    ])
      for (const args of [['preflight'], ['preflight', '--dry-run']])
        h.held(h.call('main', args, h.selection({ worktree })), /worktree/);
    assert.deepEqual(h.ok(h.call('main', ['status'])).assignments, []);
  });

  it('binds only the prepared checkout of the receipted child and rechecks on entry', () => {
    using h = harness();
    const a = h.preflight();
    const b = h.preflight({
      issue: 'github:org/project#826',
      attempt: 'second'
    });
    const first = h.t3.start(a, 'main');
    const second = h.t3.start(b, 'main');
    const receipt = () => h.call('main', ['receipt', a.assignment], first);
    h.held(h.call('main', ['receipt', a.assignment], second));
    const child = first.childThreadId;
    const original = h.t3.get(child);
    for (const change of [
      { worktreePath: h.clone },
      { projectId: 'wrong' },
      { worktreePath: undefined }
    ]) {
      h.t3.change(child, change);
      h.held(receipt());
      h.t3.change(child, original);
    }
    const dir = original.worktreePath!;
    h.git(dir, 'commit', '-q', '--allow-empty', '-m', 'wrong base');
    h.held(receipt(), /base/);
    h.git(dir, 'reset', '--soft', 'HEAD~');
    h.ok(receipt());
    h.t3.change(second.childThreadId, {
      worktreePath: dir,
      branch: original.branch
    });
    h.held(h.call('main', ['receipt', b.assignment], second), /owns/);
    h.held(
      h.call(child, ['accept', a.assignment, '0'], undefined, {}, h.clone)
    );
    h.ok(h.accept(a.assignment, child));
    h.t3.change(child, { worktreePath: h.clone });
    h.held(h.call(child, ['enter', a.assignment]), /worktree/);
  });

  it('applies restrictions by provider across instances and holds on a model name T3 does not use', () => {
    using h = harness();
    const rule = (...args: string[]) =>
      h.ok(h.call('main', ['restrict', ...args, '-', '--operator'])).id;
    const lift = (id: string) =>
      h.ok(h.call('main', ['revoke', id, '--operator']));
    const all = rule('claude', '-', '-', '-');
    h.held(
      h.call(
        'main',
        ['preflight'],
        h.selection({ ...h.claude, instance: 'claude-second' })
      ),
      /restriction applies/
    );
    lift(all);
    // Recorded before the upgrade. It must neither be dropped nor translated.
    const alias = rule('claude', 'opus', '-', '-');
    for (const model of h.claude.catalog)
      h.held(
        h.call('main', ['preflight'], h.selection({ ...h.claude, model })),
        /record it again/
      );
    h.preflight();
    lift(alias);
    rule('claude', 'claude-opus-5-6', '-', '-');
    const next = { issue: 'github:org/project#826' };
    h.held(
      h.call('main', ['preflight'], h.selection({ ...h.claude, ...next })),
      /restriction applies/
    );
    h.preflight({ ...h.claude, ...next, model: 'claude-sonnet-5-6' });
  });

  it('reads restrictions and the clone identity in the coordinating clone only', () => {
    using h = harness();
    const target = join(h.base, 'target');
    mkdirSync(target);
    h.seed(target);
    const visit = {
      use: 'refine',
      skill: 'refine-issue',
      checkout: target,
      setup: {
        run: authorization.run,
        clone: join(target, '.git'),
        message: 'message-9'
      }
    };
    h.held(h.call('main', ['preflight'], h.selection(visit)), /another clone/);
    const restrict = ['restrict', 'codex', '-', '-', '-', '-', '--operator'];
    h.ok(h.call('main', restrict));
    h.preflight(visit, 'main', {}, target);
    h.ok(h.call('main', restrict, undefined, {}, target));
    h.held(
      h.call(
        'main',
        ['preflight'],
        h.selection({ ...visit, issue: 'github:org/project#826' }),
        {},
        target
      ),
      /restriction applies/
    );
  });

  for (const layout of ['standalone', 'shared']) {
    it(`holds a legacy caller in a real ${layout} installation`, () => {
      using install = mkdtempDisposableSync(join(tmpdir(), 'nested launch '));
      const base = realpathSync(install.path);
      const add = (name: string) => {
        const path = join(base, name);
        if (layout === 'standalone') copyStandalone('work/' + name, path);
        else cpSync(join(ROOT, 'skills/work', name), path, { recursive: true });
        return path;
      };
      if (layout === 'shared')
        cpSync(
          join(ROOT, 'cores/tituskirch-skills-core'),
          join(base, 'tituskirch-skills-core'),
          {
            recursive: true
          }
        );
      const queue = join(add('implement-issue-queue'), 'SKILL.md');
      using h = harness(add('implement-issue'));
      const callers = [queue, h.reference];
      const current = readFileSync(queue, 'utf8');
      writeFileSync(queue, current.replace('task-v4', 'task-v3'));
      h.held(
        h.call('main', ['preflight'], h.selection({ callers })),
        /incompatible worker recipe/
      );
      writeFileSync(queue, current);
      const w = h.begin({ callers });
      h.ok(h.accept(w.id, w.child));
    });
  }
});
