// Where a worker may act, what a review may leave behind and what stays private.
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  renameSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { join } from 'node:path';
import { describe, it } from 'node:test';
import { harness } from './fixtures/t3.ts';

const head = 'a'.repeat(40);
const review = {
  use: 'review',
  skill: 'review-issue',
  fresh: true,
  readOnly: true,
  independent: true,
  reviewed: head
};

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

  it('names no private path when nobody shows that the operator set the run up', () => {
    using h = harness();
    h.t3.change('main', { createdBy: 'agent', creationSource: 'mcp' });
    for (const storedOutput of [false, true]) {
      const r = h.call(
        'main',
        ['preflight'],
        h.selection({
          issue: 'local:7',
          private: true,
          storedOutput,
          prompt: undefined
        })
      );
      h.held(r, storedOutput ? /operator/ : /store private/);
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
      checkout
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
