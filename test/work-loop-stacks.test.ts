import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { join } from 'node:path';
import { it } from 'node:test';
import { ROOT } from './helpers.ts';

const sha = (digit: number) => String(digit).repeat(40);
const repo = { id: 19 };
const pull = (
  issue: number,
  number: number,
  base: string,
  head: string,
  tip: number
) => ({
  issue,
  number,
  state: 'open',
  merged_at: null as string | null,
  head: { ref: head, repo, sha: sha(tip) },
  base: { ref: base, repo },
  draft: true
});
const root = pull(31, 51, 'dev', 'ai/31-root', 1);
const middle = pull(32, 52, root.head.ref, 'ai/32-middle', 2);
const top = pull(33, 53, middle.head.ref, 'ai/33-top', 3);
const sibling = pull(34, 54, 'dev', 'ai/34-sibling', 4);
const edge = (number: number, landed = false) => ({
  number,
  repoId: 19,
  landed
});
const issue = (number: number, parent?: number) => ({
  number,
  state: 'open',
  held: false,
  lifecycle: 'awaitingReview',
  handoff: true,
  approval:
    parent === undefined
      ? null
      : { parent, revision: sha(number === 32 ? 7 : 8) },
  prerequisites: parent === undefined ? [] : [edge(parent)]
});
const native = (pull_requests = [root, middle, top]) => ({
  id: 123,
  number: 7,
  open: true,
  base: { ref: 'dev' },
  pull_requests
});
const fixture = () => ({
  repoId: 19,
  forgeRepository: 'github.com/octo/app',
  trunk: 'dev',
  issue: 33,
  issues: [issue(31), issue(32, 31), issue(33, 32), issue(34)] as const,
  pulls: [root, middle, top, sibling],
  native: native() as ReturnType<typeof native> | null,
  refs: {
    dev: sha(9),
    [root.head.ref]: sha(1),
    [middle.head.ref]: sha(2),
    [top.head.ref]: sha(3),
    [sibling.head.ref]: sha(4)
  },
  ancestry: [
    [sha(1), sha(2)],
    [sha(2), sha(3)]
  ],
  previous: null as unknown,
  history: null as unknown,
  trunkBase: sha(9),
  landed: [] as number[]
});
function run(mode: string, snapshot: ReturnType<typeof fixture>) {
  return spawnSync(
    'sh',
    [join(ROOT, 'scripts/work-loop.sh'), 'stack-check', mode],
    {
      input: JSON.stringify(snapshot),
      encoding: 'utf8'
    }
  );
}
function read(mode: string, snapshot: ReturnType<typeof fixture>) {
  const result = run(mode, snapshot);
  assert.equal(result.status, 0, result.stderr);
  return JSON.parse(result.stdout);
}
function stops(
  mode: string,
  snapshot: ReturnType<typeof fixture>,
  reason: RegExp
) {
  const result = run(mode, snapshot);
  assert.equal(result.status, 1, result.stdout || result.stderr);
  assert.equal(result.stdout, '');
  assert.match(result.stderr, reason);
}

it('starts a third layer from its published predecessor in an existing native stack', () => {
  const input = fixture();
  input.pulls = [root, middle, sibling];
  input.native = native([root, middle]);
  input.issues[2].lifecycle = 'approved';
  input.issues[2].handoff = false;
  const result = read('start', input);
  assert.deepEqual(result.parent, {
    issue: 32,
    pr: 52,
    branch: middle.head.ref,
    sha: sha(2)
  });
  assert.equal(result.trunk, 'dev');
  assert.equal(result.action, 'append');
});

it('binds a three-layer stack without including an independent sibling', () => {
  const result = read('bind', fixture());
  assert.deepEqual(result.stack, { id: 123, number: 7 });
  assert.deepEqual(
    result.layers.map(({ pr }: { pr: number }) => pr),
    [51, 52, 53]
  );
  assert.deepEqual(result.parent, {
    issue: 32,
    pr: 52,
    branch: middle.head.ref,
    sha: sha(2)
  });
  assert.equal(result.diffBase, sha(2));
});

it('refuses an unlinked branch chain and duplicate artifact candidates', () => {
  const input = fixture();
  stops('bind', { ...input, native: null }, /missing native stack membership/);
  stops(
    'bind',
    {
      ...input,
      pulls: [...input.pulls, { ...top, number: 60 }]
    },
    /ambiguous PR for issue #33/
  );
});

it('invalidates reviewed evidence when the parent moves without changing the child SHA', () => {
  const input = fixture();
  input.previous = read('bind', input);
  const moved = { ...middle, head: { ...middle.head, sha: sha(5) } };
  input.pulls = [root, moved, top, sibling];
  input.native = native([root, moved, top]);
  input.refs[middle.head.ref] = sha(5);
  stops('bind', input, /diverges from its published predecessor/);

  input.ancestry = [
    [sha(1), sha(5)],
    [sha(5), sha(3)]
  ];
  stops('bind', input, /stack evidence changed/);
  input.previous = null;
  assert.equal(read('bind', input).diffBase, sha(5));
});

it('cannot reuse a native stack binding across hosts with matching numeric IDs', () => {
  const input = fixture();
  input.previous = read('bind', input);
  input.forgeRepository = 'enterprise.example.test/octo/app';
  stops('bind', input, /stack evidence changed/);
});

it('preserves ordinary gates for a release dependency and a held issue', () => {
  const input = fixture();
  input.issues[2].prerequisites.push(edge(45));
  stops('start', input, /without one authorized stack edge/);
  input.issues[2].prerequisites = [edge(32)];
  input.issues[2].held = true;
  stops('start', input, /issue #33 is held or closed/);
  input.issues[2].held = false;
  input.issues[1].held = true;
  stops('start', input, /issue #32 is held or closed/);
});

it('accepts a native prefix only with a unique, published and completed handoff', () => {
  const input = fixture();
  input.pulls = [root, sibling];
  input.native = null;
  input.issue = 32;
  assert.equal(read('start', input).action, 'create');
  input.issues[0].handoff = false;
  stops('start', input, /predecessor issue #31 has no eligible handoff/);
  input.issues[0].handoff = true;
  input.refs[root.head.ref] = sha(5);
  stops('start', input, /invalid or unpublished head/);
  input.refs[root.head.ref] = sha(1);
  input.pulls = [{ ...root, state: 'closed' }, sibling];
  stops('start', input, /invalid or unpublished head/);
});

const merged = (pr: typeof root) => ({
  ...pr,
  state: 'closed',
  merged_at: '2026-12-20T01:00:00Z',
  base: { ref: 'dev', repo }
});

it('requires proof for a merged prefix before refreshing the remaining layer binding', () => {
  const input = fixture();
  input.history = read('bind', input);
  const retargeted = { ...middle, base: { ref: 'dev', repo } };
  input.issues[0].state = 'closed';
  input.issues[1].prerequisites = [edge(31, true)];
  input.pulls = [merged(root), retargeted, top, sibling];
  input.native = native([retargeted, top]);
  stops(
    'bind',
    input,
    /removed predecessor lacks a matching authorized trunk merge/
  );
  input.landed = [51];
  const result = read('bind', input);
  assert.deepEqual(
    result.layers.map(({ pr }: { pr: number }) => pr),
    [52, 53]
  );
  assert.equal(result.diffBase, sha(2));
  input.native = { ...input.native, number: 8 };
  stops('bind', input, /native stack identity changed/);
});

it('rebinds the last layer using each refreshed binding after its predecessors merge', () => {
  const input = fixture();
  const original = read('bind', input);
  const retargeted = { ...top, base: { ref: 'dev', repo } };
  input.issues[0].state = 'closed';
  input.issues[1].state = 'closed';
  input.issues[2].prerequisites = [edge(32, true)];
  input.pulls = [merged(root), merged(middle), retargeted, sibling];
  input.native = null;
  input.landed = [51, 52];
  stops('bind', input, /missing native stack membership/);

  input.history = original;
  const refreshed = read('bind', input);
  assert.deepEqual(refreshed.stack, { id: 123, number: 7 });
  assert.deepEqual(
    refreshed.layers.map(({ pr }: { pr: number }) => pr),
    [53]
  );
  assert.deepEqual(
    refreshed.landedLayers.map(({ pr }: { pr: number }) => pr),
    [51, 52]
  );
  assert.equal(refreshed.diffBase, sha(9));
  assert.equal(refreshed.parent, null);

  input.history = refreshed;
  const rebound = read('bind', input);
  assert.deepEqual(rebound, refreshed);
  input.history = rebound;
  assert.deepEqual(read('bind', input), refreshed);
  input.landed = [52];
  stops(
    'bind',
    input,
    /removed predecessor lacks a matching authorized trunk merge/
  );
});

it('keeps acceptance separate from verified landing on trunk', () => {
  const input = fixture();
  input.previous = read('bind', input);
  input.issues[2].lifecycle = 'accepted';
  input.landed = [51, 52];
  input.pulls = [merged(root), merged(middle), top, sibling];
  stops('landing', input, /lack authorized matching trunk merges/);
  input.landed.push(53);
  input.pulls = [merged(root), merged(middle), merged(top), sibling];
  assert.equal(read('landing', input).action, 'landed');
  input.issues[2].approval = { parent: 32, revision: sha(6) };
  stops('landing', input, /missing matching stack acceptance/);
});

it('rejects fork layers, dependency cycles and divergent native order', () => {
  const input = fixture();
  const fork = { ...middle, head: { ...middle.head, repo: { id: 20 } } };
  stops(
    'bind',
    { ...input, pulls: [root, fork, top] },
    /invalid or unpublished head/
  );
  stops(
    'bind',
    { ...input, native: native([root, top, middle]) },
    /native stack order/
  );
  input.issues[0].approval = { parent: 33, revision: sha(6) };
  input.issues[0].prerequisites = [edge(33)];
  stops('bind', input, /stack dependency cycle/);
});

it('reuses an exact partial draft and rejects an unexpected child base', () => {
  const input = fixture();
  input.native = native([root, middle]);
  assert.deepEqual(read('start', input).draft, {
    issue: 33,
    pr: 53,
    branch: top.head.ref,
    sha: sha(3)
  });
  input.pulls = [root, middle, { ...top, base: { ref: 'dev', repo } }, sibling];
  stops('start', input, /existing child PR does not match/);
});
