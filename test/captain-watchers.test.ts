import { initial, released, result, wake } from './triage-queue-fixture.ts';
import assert from 'node:assert/strict';
import { test } from 'node:test';
import { index, watcher, bind, notice, route } from './fixtures/captain.ts';
import { dry, harness } from './fixtures/t3.ts';

const core = ['review', 'implement', 'refine'];
const extra = ['triage', 'deliver', 'recover-ci'];
const start = { owner: 'main', now: 1, project: 'project-a', routed: true };

test('only selected watchers can reserve, including each optional queue on its own', () => {
  for (const roles of [
    core,
    ...extra.map((role) => [role]),
    [...core, ...extra]
  ]) {
    using h = harness();
    const send = index(h.clone);
    assert.deepEqual(
      Object.keys(send('begin', { ...start, roles }).roles),
      roles
    );
    for (const role of roles.filter((role) => core.includes(role)))
      bind(send, role);
    for (const role of extra) {
      const attempt = 'watch-' + role;
      if (!roles.includes(role)) {
        assert.equal(send('start', { role, attempt }).action, 'hold');
        continue;
      }
      if (roles.length > 1) {
        bind(send, role);
        continue;
      }
      const queue = watcher(h, attempt, role);
      h.ok(dry(h, queue));
      assert.equal(send('start', { role, attempt }).action, 'reserve');
      const w = h.begin(queue);
      h.ok(h.accept(w.id, w.child));
      assert.equal(
        send('bind', { role, attempt, thread: w.child, assignment: w.id })
          .action,
        'bound'
      );
    }
  }
});

test('rebuild external bug intake from the assessment and require current human approval before implementation', () => {
  using h = harness();
  const send = index(h.clone);
  send('begin', { ...start, roles: ['triage', ...core] });
  for (const role of ['triage', ...core]) bind(send, role);
  const event = notice('triage', 'refine', 'needsRefinement');
  const facts = {
    kind: 'bug',
    history: [],
    expected: 'header',
    actual: 'empty',
    reproduction: 'case 8'
  };
  const intake = (verified: object, mode = 'intake') =>
    wake(h.env.HOME, { ...released, verified }, mode);
  assert.equal(intake(facts).action, 'hold');
  const verified = {
    ...facts,
    brief: {
      tracker: 'github',
      issue: initial.issue,
      revision: 'v1',
      head: 'abc',
      discussion: 'd1',
      expected: 'header',
      actual: 'empty',
      reproduction: 'case 8'
    }
  };
  assert.equal(wake(h.env.HOME).action, 'assess');
  assert.equal(wake(h.env.HOME, result(verified)).add, 'needsRefinement');
  assert.equal(wake(h.env.HOME, released).action, 'done');
  assert.equal(intake(verified).action, 'refineEvidence');
  for (const changed of [
    { revision: 'old' },
    { item: 'other' },
    { project: 'other' },
    { task: 'other' },
    { source: event.recipient },
    { recipient: event.source }
  ]) {
    assert.equal(route(send, { ...event, ...changed }, event), 'hold');
  }
  assert.equal(route(send, event), 'refine');
  assert.equal(intake(verified, 'consume').action, 'consumed');
  assert.equal(route(send, event), 'hold');
  const approved = notice('refine', 'implement', 'approved', {
    revision: 'v2'
  });
  assert.equal(
    route(send, approved, { ...approved, outcome: 'awaitingApproval' }),
    'hold'
  );
  assert.equal(route(send, approved, { ...approved, revision: 'v3' }), 'hold');
  assert.equal(send('status').roles.implement.pending, false);
  assert.equal(route(send, approved), 'implement');
  const pr = { head: 'sha1', target: 'dev', pr: '51', revision: 'v2' };
  assert.equal(
    route(send, notice('implement', 'review', 'awaitingReview', pr)),
    'review'
  );
  assert.equal(
    route(send, notice('review', 'implement', 'changesRequested', pr)),
    'implement'
  );
  const next = { ...pr, head: 'sha2' };
  assert.equal(
    route(send, notice('implement', 'review', 'awaitingReview', next)),
    'review'
  );
  assert.equal(
    route(send, notice('review', 'deliver', 'accepted', next)),
    'excluded'
  );
});

test('disabled intake leaves direct refinement available and omitted triage cannot release a routed report', () => {
  for (const routed of [false, true]) {
    using h = harness();
    const send = index(h.clone);
    const roles = routed ? ['refine'] : ['refine', 'triage'];
    assert.deepEqual(
      Object.keys(send('begin', { ...start, roles, routed }).roles),
      ['refine']
    );
    bind(send, 'refine');
    assert.equal(
      send('start', { role: 'triage', attempt: 'disabled' }).action,
      'hold'
    );
    assert.equal(
      route(send, notice('triage', 'refine', 'needsRefinement')),
      'excluded'
    );
    assert.equal(
      wake(h.env.HOME, { ...released, enabled: routed }, 'intake').action,
      routed ? 'hold' : 'direct'
    );
  }
});

test('shared branch handoffs bind the issue head and survive restart in both directions', () => {
  const branch = 'release/v1';
  const head = 'a'.repeat(40);
  const roles = ['review', 'implement', 'deliver'];
  for (const shared of [false, true]) {
    using h = harness();
    const send = index(h.clone);
    send('begin', { ...start, roles, ...(shared && { branch }) });
    for (const role of roles) bind(send, role);
    const restarted = index(h.launch);
    for (const [from, to, outcome] of [
      ['implement', 'review', 'awaitingReview'],
      ['review', 'implement', 'changesRequested'],
      ['review', 'deliver', 'accepted']
    ] as const) {
      const event = notice(from, to, outcome, { target: branch, head });
      assert.equal(
        route(send, event, { ...event, head: 'b'.repeat(40) }),
        'hold'
      );
      if (shared) {
        assert.equal(route(send, { ...event, target: 'dev' }), 'hold');
        assert.equal(route(send, { ...event, head: 'abc' }), 'hold');
      }
      assert.equal(send('status').roles[to].pending, false);
      if (!shared || to === 'deliver') {
        assert.equal(route(send, event), 'hold');
        assert.equal(send('status').roles[to].pending, false);
        if (!shared) assert.equal(route(send, { ...event, pr: '51' }), to);
        continue;
      }
      assert.equal(route(send, event), to);
      assert.equal(route(send, { ...event, pr: '51' }), 'hold');
      assert.equal(restarted('status').roles[to].pending, true);
      assert.equal(route(restarted, event), 'hold');
      assert.equal(route(send, { ...event, head: 'b'.repeat(40) }), to);
    }
  }
});
