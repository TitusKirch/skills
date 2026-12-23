// A worker acts only with both keys: the coordinator's checked assignment and its receipt.
import assert from 'node:assert/strict';
import { spawn, spawnSync } from 'node:child_process';
import { once } from 'node:events';
import {
  chmodSync,
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempDisposableSync,
  readFileSync,
  realpathSync,
  renameSync,
  symlinkSync,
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
      'unproven billing': { billingVerified: false },
      'unapproved API use': { billing: 'api' },
      'relative checkout': { checkout: '.', trust: ['.', h.launch] },
      'untrusted launch directory': { trust: [h.clone] },
      'untrusted checkout': { trust: [h.launch] },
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
    assert.deepEqual(
      h.ok(h.call('main', ['preflight', '--dry-run'], h.selection())),
      { restricted: false }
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
      isolation: 'shared',
      target: {
        providerInstanceId: 'codex',
        model: 'gpt-6.3-astra',
        options: { reasoningEffort: 'high' }
      }
    });
    assert.ok(title.includes(issue));
    assert.ok(!clientRequestId.includes('825'));
    assert.ok(task.split('\n').includes('Worker run id: attempt-a'));
    assert.ok(task.includes('Start no workers.'));
    const other = h.preflight({
      ...h.claude,
      issue: 'github:org/project#826',
      nested: true
    });
    assert.deepEqual(other.arguments.target.options, { effort: 'high' });
    assert.ok(other.arguments.task.includes('delegate_task'));
  });

  it('binds paid consent to one provider instance', () => {
    using h = harness();
    const paidConsent = {
      provider: 'codex',
      instance: 'codex',
      use: 'implement',
      billing: 'api'
    };
    const paid = { billing: 'api', billingVerified: false, paidConsent };
    h.held(
      h.call('main', ['preflight'], h.selection({ ...paid, instance: 'work' })),
      /billing/
    );
    h.held(
      h.call(
        'main',
        ['preflight'],
        h.selection({ ...paid, billing: 'unknown' })
      )
    );
    h.preflight(paid);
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
    const visit = { checkout: target, trust: [target, h.launch] };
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
          join(ROOT, 'cores/tituskirch-core'),
          join(base, 'tituskirch-core'),
          {
            recursive: true
          }
        );
      const queue = join(add('implement-issue-queue'), 'SKILL.md');
      using h = harness(add('implement-issue'));
      const callers = [queue, h.reference];
      const current = readFileSync(queue, 'utf8');
      writeFileSync(queue, current.replace('task-v3', 'task-v2'));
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

describe('the receipt and acceptance', () => {
  it('lets the named child accept once and gives every later shell its checkout and exports', () => {
    using h = harness();
    const w = h.begin();
    const accepted = h.ok(h.accept(w.id, w.child));
    assert.equal(accepted.cwd, h.clone);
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
    assert.equal(shell.stdout, `${h.clone}\n1 ${w.id}\n`, shell.stderr);
    h.held(h.call('main', ['enter', w.id]), /did not accept/);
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
    h.git(h.clone, 'commit', '-q', '--allow-empty', '-m', 'moved');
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
      h.ok(h.call('main', ['settle', plan.assignment]));
      h.ok(h.call('main', ['preflight', '--dry-run'], retry));
      h.ok(h.call('main', ['preflight'], retry));
    }
  });

  it('waits for a late receipt and only takes one from the coordinator', async () => {
    using h = harness();
    const plan = h.preflight();
    const reply = h.t3.start(plan, 'main');
    const child = spawn(
      'python3',
      ['-I', h.guard, 'accept', plan.assignment, '20'],
      {
        cwd: h.launch,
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
            cwd: h.launch,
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

  it('stops a worker that wakes again after it was cancelled or settled', () => {
    using h = harness();
    for (const [i, verb] of ['revoke-assignment', 'settle'].entries()) {
      const w = h.begin({
        issue: `github:org/project#${i + 1}`,
        attempt: 'w' + i
      });
      h.ok(h.accept(w.id, w.child));
      h.t3.change(w.child, { activeRunId: 'run:woken:ordinal:2' });
      assert.equal(h.call(w.child, ['enter', w.id]).status, 0);
      h.ok(h.call('main', [verb, w.id]));
      h.held(h.call(w.child, ['enter', w.id]), /revoked or is finished/);
    }
  });

  it('lets only a live worker with permission start its own, with explicit attendance', () => {
    using h = harness();
    const w = h.begin({ nested: true });
    const inner = { issue: 'github:org/project#825:pair', attempt: 'inner' };
    const start = (vars: Record<string, string | undefined>) =>
      h.call(w.child, ['preflight'], h.selection(inner), vars);
    const own = { TITUSKIRCH_ASSIGNMENT: w.id };
    h.held(start(own), /did not accept/);
    h.ok(h.accept(w.id, w.child));
    h.held(start({}), /no assignment/);
    h.held(
      start({ ...own, TITUSKIRCH_SKILLS_UNATTENDED: undefined }),
      /attendance/
    );
    const pair = h.begin(inner, w.child, own);
    h.ok(h.accept(pair.id, pair.child));
    h.held(
      h.call(pair.child, ['preflight'], h.selection({ issue: 'x' }), {
        TITUSKIRCH_ASSIGNMENT: pair.id
      }),
      /may not start others/
    );
    h.ok(h.call('main', ['revoke-assignment', w.id]));
    h.held(start(own), /revoked/);
  });

  it('continues the same worker phase by phase, each with its own assignment', () => {
    using h = harness();
    const first = h.begin({ phase: 'refine', use: 'refine' });
    h.ok(h.accept(first.id, first.child));
    const next = { phase: 'cross', use: 'refine', follows: first.id };
    h.held(h.call('main', ['preflight'], h.selection(next)), /has not settled/);
    h.ok(h.call('main', ['settle', first.id]));
    h.held(
      h.call('main', ['preflight'], h.selection({ ...next, effort: 'low' })),
      /does not match/
    );
    const plan = h.preflight(next);
    assert.equal(plan.arguments.threadId, first.child);
    const reply = h.t3.send(plan);
    // A lost reply to the follow-up holds the phase, also against a second delivery.
    h.held(h.call('main', ['preflight'], h.selection(next)), /unresolved/);
    h.held(
      h.call('main', ['receipt', plan.assignment], {
        ...reply,
        threadId: 'thread:other'
      })
    );
    // The first phase's reply proves nothing about this one.
    h.held(
      h.call('main', ['receipt', plan.assignment], {
        ...first.reply,
        threadId: first.child
      }),
      /another assignment/
    );
    h.ok(h.call('main', ['receipt', plan.assignment], reply));
    h.held(h.call('main', ['preflight'], h.selection(next)), /successor/);
    h.ok(h.accept(plan.assignment, first.child));
    h.t3.send(plan);
    h.held(h.accept(plan.assignment, first.child));
    h.ok(h.call('main', ['settle', plan.assignment]));
    h.held(h.call('main', ['preflight'], h.selection(next)), /successor/);
    h.preflight({ ...next, follows: plan.assignment, phase: 'check' });
  });

  it('allows a new follow-up once the lost one is proven never to have started', () => {
    using h = harness();
    const first = h.begin({ phase: 'refine', use: 'refine' });
    h.ok(h.accept(first.id, first.child));
    h.ok(h.call('main', ['settle', first.id]));
    const next = { phase: 'cross', use: 'refine', follows: first.id };
    const lost = h.preflight(next);
    h.held(h.call('main', ['preflight'], h.selection(next)));
    h.ok(h.call('main', ['revoke-assignment', lost.assignment]));
    h.ok(h.call('main', ['settle', lost.assignment]));
    h.preflight(next);
  });
});

describe('directories and private work', () => {
  it('stops a worker whose checkout was replaced at the same path', () => {
    using h = harness();
    const w = h.begin();
    h.ok(h.accept(w.id, w.child));
    const enter = () => h.call(w.child, ['enter', w.id]);
    h.git(h.clone, 'commit', '-q', '--allow-empty', '-m', 'work');
    assert.equal(enter().status, 0);
    renameSync(h.clone, h.clone + '-moved');
    mkdirSync(h.clone);
    h.seed(h.clone);
    h.held(enter(), /checkout moved/);
    // The original directory is still the assigned one once it is back.
    renameSync(h.clone, h.clone + '-foreign');
    renameSync(h.clone + '-moved', h.clone);
    assert.equal(enter().status, 0);
  });

  it('names no private path when a checkout is not trusted', () => {
    using h = harness();
    for (const storedOutput of [false, true]) {
      const r = h.call(
        'main',
        ['preflight'],
        h.selection({
          issue: 'local:7',
          private: true,
          storedOutput,
          prompt: undefined,
          trust: [h.launch]
        })
      );
      h.held(r, storedOutput ? /does not trust/ : /store private/);
      assert.ok(!(r.stdout + r.stderr).includes(h.clone));
    }
  });

  it('accepts a design folder without Git only inside the owned scratch root', () => {
    using h = harness();
    const scratch = join(h.base, 'scratch');
    const checkout = join(scratch, 'one');
    mkdirSync(checkout, { recursive: true });
    const design = {
      use: 'design',
      phase: 'proposal',
      checkout,
      trust: [checkout, h.launch]
    };
    h.held(h.call('main', ['preflight'], h.selection(design)));
    h.held(
      h.call(
        'main',
        ['preflight'],
        h.selection({ ...design, scratch: h.launch })
      )
    );
    const w = h.begin({ ...design, scratch });
    assert.equal(h.ok(h.accept(w.id, w.child)).head, null);
  });

  it('names what a reviewer changed and ignores other refs and expected tracker commits', () => {
    using h = harness();
    const w = h.begin(review);
    h.ok(h.accept(w.id, w.child));
    const tree = (...args: string[]) => h.call('main', ['tree', w.id, ...args]);
    assert.deepEqual(h.ok(tree()), { tree: 'unchanged' });
    h.git(h.clone, 'branch', 'unrelated');
    h.ok(tree());
    writeFileSync(join(h.clone, 'file.txt'), 'two\n');
    h.held(tree(), /file\.txt/);
    writeFileSync(join(h.clone, 'file.txt'), 'one\n');
    h.ok(tree());
    h.git(h.clone, 'commit', '-q', '--allow-empty', '-m', 'verdict');
    h.held(tree(), /HEAD/);
    h.ok(tree(h.git(h.clone, 'rev-parse', 'HEAD')));
    // A tracker commit covers its own paths and nothing beside them.
    writeFileSync(join(h.clone, 'other.txt'), 'draft\n');
    const second = h.begin({
      ...review,
      issue: 'github:org/project#827',
      attempt: 'second'
    });
    const later = (...args: string[]) =>
      h.call('main', ['tree', second.id, ...args]);
    writeFileSync(join(h.clone, 'issue.md'), 'verdict\n');
    h.git(h.clone, 'add', 'issue.md');
    h.git(h.clone, 'commit', '-q', '-m', 'tracker');
    const landed = h.git(h.clone, 'rev-parse', 'HEAD');
    h.ok(later(landed));
    writeFileSync(join(h.clone, 'other.txt'), 'edited by the reviewer\n');
    h.held(later(landed), /other\.txt/);
    writeFileSync(join(h.clone, 'other.txt'), 'draft\n');
    writeFileSync(join(h.clone, 'issue.md'), 'edited after the commit\n');
    h.held(later(landed), /issue\.md/);
    writeFileSync(join(h.clone, 'issue.md'), 'verdict\n');
    h.ok(later(landed));
    const shared = h.begin({
      ...review,
      issue: 'github:org/project#826',
      attempt: 'shared',
      treeHeld: true
    });
    writeFileSync(join(h.clone, 'file.txt'), 'theirs\n');
    h.ok(h.call('main', ['tree', shared.id]));
  });

  it('hands the private binding over without printing it and holds when an end resolves another', () => {
    using h = harness();
    const state = join(h.base, 'private-state');
    const templates = join(h.base, 'templates');
    const tool = join(templates, 'project-store.py');
    const binding = 'ab'.repeat(16);
    mkdirSync(state, { mode: 0o700 });
    mkdirSync(templates, { mode: 0o700 });
    writeFileSync(
      tool,
      `import json, os, sys
assert sys.argv[1:] == ["resolve"] and json.load(sys.stdin) == {"worker": True}
print(json.dumps({"mode": "external", "state": os.environ["TITUSKIRCH_PROJECT_STATE"],
                  "id": os.environ["TITUSKIRCH_PROJECT_BINDING"]}))
`,
      { mode: 0o600 }
    );
    const project = { state, binding, tool };
    const resolved = JSON.stringify({ mode: 'external', state, id: binding });
    const secret = 'customer secret';
    const work = {
      issue: 'local:7',
      private: true,
      storedOutput: true,
      prompt: undefined,
      project,
      input: { brief: secret }
    };
    const change = (values: object) =>
      h.call('main', ['preflight'], h.selection({ ...work, ...values }), {
        resolved
      });
    h.held(change({ storedOutput: false }), /store private/);
    h.held(change({ prompt: secret }), /store private/);
    h.held(change({ project: undefined }), /binding is missing/);
    h.held(change({ project: { ...project, binding: 'cd'.repeat(16) } }));
    h.held(change({ private: false }));
    chmodSync(state, 0o755);
    h.held(change({}));
    chmodSync(state, 0o700);
    const link = join(h.base, 'link');
    symlinkSync(templates, link);
    h.held(
      change({ project: { ...project, tool: join(link, 'project-store.py') } })
    );

    const plan = h.ok(change({}));
    const text = JSON.stringify(plan);
    for (const value of [secret, state, binding, tool, h.clone, 'local:7'])
      assert.ok(!text.includes(value), value);
    const reply = h.t3.start(plan, 'main');
    h.ok(h.call('main', ['receipt', plan.assignment], reply));
    const child = reply.childThreadId;
    // The worker's installation resolves the ordinary default.
    h.held(h.accept(plan.assignment, child), /binding differs/);
    const accepted = h.ok(
      h.call(child, ['accept', plan.assignment, '0'], undefined, { resolved })
    );
    assert.deepEqual(accepted, { accepted: plan.assignment });
    const enter = h.call(child, ['enter', plan.assignment]).stdout;
    assert.ok(enter.includes('export TITUSKIRCH_PROJECT_STATE='));
    assert.deepEqual(
      h.ok(h.call(child, ['input', plan.assignment])),
      work.input
    );
    h.ok(h.call(child, ['result', plan.assignment], { found: secret }));
    assert.deepEqual(h.record(plan.assignment).result, { found: secret });
    assert.ok(!existsSync(join(h.clone, '.tituskirch-skills.json')));
  });
});
