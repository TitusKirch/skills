// Where a worker may act, what a review may leave behind and what stays private.
import assert from 'node:assert/strict';
import {
  chmodSync,
  existsSync,
  mkdirSync,
  readFileSync,
  renameSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { execFile, execFileSync } from 'node:child_process';
import { promisify } from 'node:util';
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
  it('gives two writers different working directories even with a dirty coordinator', async () => {
    using h = harness();
    const read = (cwd: string) => readFileSync(join(cwd, 'file.txt'), 'utf8');
    writeFileSync(join(h.clone, 'file.txt'), 'draft');
    const writers = [
      h.begin(),
      h.begin({ issue: 'github:org/project#826', attempt: 'second' })
    ];
    const paths = writers.map(({ id, child }) => h.ok(h.accept(id, child)).cwd);
    assert.equal(new Set(paths).size, 2);
    await Promise.all(
      writers.map(async ({ id, child }, i) => {
        const { stdout } = await promisify(execFile)(
          'sh',
          [
            '-ec',
            'enter=$(python3 -I "$guard" enter "$id"); eval "$enter"; pwd; printf %s "$id" >file.txt'
          ],
          {
            cwd: h.t3.get(child).worktreePath,
            env: { ...h.env, T3CODE_THREAD_ID: child, guard: h.guard, id }
          }
        );
        assert.equal(stdout.trim(), paths[i]);
      })
    );
    assert.deepEqual(
      paths.map(read),
      writers.map((w) => w.id)
    );
    assert.deepEqual([read(h.clone), read(h.launch)], ['draft', 'one\n']);
  });

  it('delivers serial maintenance edits to the advanced pass or its major trial', () => {
    using h = harness();
    const pass = join(h.clone, '.git/tituskirch-skills/work/maintain-1');
    const trial = pass + '.major.123456';
    h.git(h.clone, 'worktree', 'add', '-qb', 'maintain/1', pass);
    writeFileSync(join(pass, 'file.txt'), 'earlier step');
    h.git(pass, 'commit', '-qam', 'earlier step');
    const head = h.git(pass, 'rev-parse', 'HEAD');
    h.git(pass, 'worktree', 'add', '-q', '--detach', trial);
    const step = {
      use: 'maintenance',
      writes: true,
      phase: 'deps',
      skill: 'update-deps'
    };
    for (const [i, checkout] of [pass, trial].entries()) {
      const w = h.begin({ ...step, checkout, attempt: 'step-' + i });
      const accepted = h.ok(h.accept(w.id, w.child));
      assert.deepEqual([accepted.cwd, accepted.head], [checkout, head]);
      const overlap = h.selection({
        ...step,
        checkout,
        attempt: 'overlap',
        issue: 'maintenance:docs'
      });
      h.held(h.call('main', ['preflight'], overlap), /owns/);
      const entered = h.call(w.child, ['enter', w.id]);
      assert.equal(entered.status, 0, entered.stderr);
      execFileSync('sh', [
        '-ec',
        entered.stdout +
          'test "$(cat file.txt)" = "earlier step"; echo edit >file.txt'
      ]);
      assert.equal(readFileSync(join(checkout, 'file.txt'), 'utf8'), 'edit\n');
      assert.equal(h.git(checkout, 'rev-parse', 'HEAD'), head);
      h.git(checkout, 'commit', '-qam', 'pass advances');
      h.held(h.call(w.child, ['enter', w.id]), /worktree changed/);
      h.t3.change(w.child, { activeRunId: null });
      h.ok(h.call('main', ['settle', w.id]));
    }
    assert.equal(readFileSync(join(h.launch, 'file.txt'), 'utf8'), 'one\n');
    h.held(
      h.call(
        'main',
        ['preflight'],
        h.selection({ ...step, checkout: h.launch })
      )
    );
  });

  it('stops a worker whose checkout was replaced at the same path', () => {
    using h = harness();
    const w = h.begin();
    h.ok(h.accept(w.id, w.child));
    const enter = () => h.call(w.child, ['enter', w.id]);
    const dir = h.t3.get(w.child).worktreePath!;
    h.git(dir, 'commit', '-q', '--allow-empty', '-m', 'work');
    assert.equal(enter().status, 0);
    renameSync(dir, dir + '-moved');
    mkdirSync(dir);
    h.seed(dir);
    h.held(enter(), /checkout moved/);
    // The original directory is still the assigned one once it is back.
    renameSync(dir, dir + '-foreign');
    renameSync(dir + '-moved', dir);
    assert.equal(enter().status, 0);
  });

  it('rejects a checkout redirected to a sibling index in the same clone', () => {
    using h = harness();
    const w = h.begin();
    const dir = h.ok(h.accept(w.id, w.child)).cwd;
    writeFileSync(join(dir, '.git'), readFileSync(join(h.launch, '.git')));
    h.held(h.call(w.child, ['enter', w.id]), /checkout moved/);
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

  it('shares a stable checkout for tracker analysis without creating a worktree', () => {
    using h = harness();
    const before = h.git(h.clone, 'worktree', 'list', '--porcelain');
    const w = h.begin({
      use: 'refine',
      skill: 'refine-issue',
      worktree: undefined
    });
    assert.equal(h.ok(h.accept(w.id, w.child)).cwd, h.clone);
    assert.equal(h.git(h.clone, 'worktree', 'list', '--porcelain'), before);
    const write = h.selection({
      use: 'refine',
      writes: true,
      worktree: undefined,
      attempt: 'tool'
    });
    h.held(h.call('main', ['preflight'], write), /worktree/);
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

  it('allows only blocked or escalated verdicts without a reviewed head', () => {
    using h = harness();
    const w = h.begin({ ...review, reviewed: null });
    h.ok(h.accept(w.id, w.child));
    const verdict = (...args: string[]) =>
      h.call(w.child, ['verdict', w.id, ...args]);
    for (const args of [
      [],
      [head],
      ['accepted'],
      ['changesRequested'],
      ['blocked', head]
    ])
      h.held(verdict(...args));
    for (const outcome of ['blocked', 'escalated'])
      assert.equal(h.ok(verdict(outcome)).outcome, outcome);
    h.ok(h.call('main', ['revoke-assignment', w.id]));
    h.held(verdict('blocked'), /revoked/);
  });

  it('checks a pinned snapshot and refuses a verdict on a newer source head', () => {
    using h = harness();
    const reviewed = h.git(h.clone, 'rev-parse', 'HEAD');
    const w = h.begin({ ...review, reviewed, treeHeld: true });
    const accepted = h.ok(h.accept(w.id, w.child));
    const verdict = (sha: string) => h.call(w.child, ['verdict', w.id, sha]);
    h.ok(verdict(reviewed));
    h.held(verdict('blocked'), /reviewed/);
    writeFileSync(join(h.clone, 'file.txt'), 'newer');
    h.git(h.clone, 'commit', '-qam', 'next revision');
    const scratch = join(h.base, 'isolated');
    h.git(
      h.clone,
      'worktree',
      'add',
      '-q',
      '--detach',
      scratch,
      accepted.reviewed
    );
    execFileSync(
      'sh',
      ['-ec', 'test "$(cat file.txt)" = one; echo cache > file.txt'],
      { cwd: scratch }
    );
    assert.equal(readFileSync(join(h.clone, 'file.txt'), 'utf8'), 'newer');
    h.held(verdict(h.git(h.clone, 'rev-parse', 'HEAD')), /reviewed/);
    h.ok(h.call('main', ['revoke-assignment', w.id]));
    h.held(verdict(reviewed), /revoked/);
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
