// A migration changes nothing on the tracker that nobody looked at.
//
// The preview of implement-issue decides what a tracker run would do. Both sides come from the
// migration tool, so each case checks the tool's snapshots, that preview and the confirmation.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { world } from './fixtures/migration.ts';
import { checkoutRuntime, ROOT } from './helpers.ts';

const consumer = join(ROOT, 'skills/work/implement-issue');
const templates = join(consumer, 'templates');
const defaults = JSON.parse(
  spawnSync('sh', [join(templates, 'work-loop.sh'), 'mappings'], {
    env: { ...process.env, ...checkoutRuntime(consumer) },
    encoding: 'utf8'
  }).stdout
) as { states: Record<string, string>; markers: Record<string, string> };
const canonical = [
  ...Object.values(defaults.states),
  'needs triage',
  'ai: hold'
];

interface Plan {
  status: number | null;
  transitions: { key: string; from: string; to: string }[];
  newlyEligible: (number | string)[];
  current: { decisions: { decision: string }[]; diagnostics: string[] };
  proposed: { decisions: { decision: string }[]; diagnostics: string[] };
}

/** A repository whose committed config is `old`, with the snapshots and the preview of a change. */
function tracker(t: TestContext, old: object) {
  const box = world(t);
  const source = join(box.repo, '.tituskirch-skills.json');
  writeFileSync(source, JSON.stringify(old));
  box.git('add', '-A');
  box.git('commit', '-qm', 'config');
  const snapshot = (...args: string[]) =>
    spawnSync('python3', [join(box.skill, 'templates/migrate.py'), ...args], {
      cwd: box.repo,
      env: { PATH: process.env.PATH, HOME: box.xdg },
      encoding: 'utf8'
    });
  const preview = (
    provider: string,
    next: object,
    issue: object,
    profile: string[] = [],
    evidence: object = {}
  ): Plan => {
    const file = join(box.xdg, 'next.json');
    writeFileSync(file, JSON.stringify(next));
    const sides = [
      snapshot('--mapping-revision', 'HEAD', ...profile),
      snapshot('--mapping-candidate', file, ...profile)
    ];
    for (const side of sides) assert.equal(side.status, 0, side.stderr);
    const [current, proposed] = sides.map((side) => JSON.parse(side.stdout));
    const input = {
      provider,
      defaults,
      current,
      proposed,
      evidence: {
        complete: true,
        leases: [],
        issues: [
          {
            id: 1,
            createdAt: '2026-12-01',
            prerequisitesLanded: true,
            ...issue
          }
        ],
        ...evidence
      }
    };
    const run = spawnSync(
      'jq',
      ['-sc', '-f', join(templates, 'lifecycle-preview.jq')],
      { input: JSON.stringify(input), encoding: 'utf8' }
    );
    assert.ok(run.stdout, run.stderr);
    return { ...JSON.parse(run.stdout), status: run.status };
  };
  return { ...box, snapshot, preview };
}

suite('tracker evidence', { concurrency: 4 }, () => {
  test('a hold that only a profile knows is seen as a hold before it ends', async (t) => {
    const root = { issue: { tracker: 'github' } };
    const doc = {
      ...root,
      profiles: { ci: { work: { labels: { hold: 'pause' } } } }
    };
    const box = tracker(t, doc);
    // The confirmation needs evidence, and says for which profile.
    const { questions } = await box.show(doc);
    const refused = await box.accepts(root, { [questions[0]!]: 'take' });
    assert.match(refused.stderr, /observe .*profile\[1\]/);
    box.observe({ 'work.labels.hold': 'ai: hold' });
    assert.ok((await box.accepts(root, { [questions[0]!]: 'take' })).ok);
    // The preview sees the same change.
    const issue = { labels: ['ai: approved', 'pause'] };
    const labels = { labels: [...canonical, 'pause'] };
    const plan = box.preview('github', root, issue, ['ci'], labels);
    assert.equal(plan.current.decisions[0]!.decision, 'held');
    assert.equal(plan.proposed.decisions[0]!.decision, 'eligible');
    assert.deepEqual(plan.transitions, [
      { id: 1, key: 'hold', from: 'pause', to: 'ai: hold' }
    ]);
    assert.equal(plan.status, 1);
    // Runs without the profile never knew that name.
    const other = box.preview('github', root, issue, [], labels);
    assert.deepEqual([other.status, other.transitions], [0, []]);
    // A mistyped profile must not pass for the root.
    assert.notEqual(box.snapshot('--mapping-revision', 'HEAD', 'cl').status, 0);
  });

  test('a former label name means the same in the preview as in the confirmation', (t) => {
    const root = { issue: { tracker: 'github' } };
    const issue = { labels: ['release-ok'] };
    const labels = { labels: [...canonical, 'release-ok'] };
    const moved = [
      { id: 1, key: 'approved', from: 'release-ok', to: 'ai: approved' }
    ];
    const work = { labels: { ready: 'release-ok' } };
    const direct = tracker(t, { ...root, work });
    assert.deepEqual(
      direct.preview('github', root, issue, [], labels).transitions,
      moved
    );
    const nested = tracker(t, { ...root, profiles: { ci: { work } } });
    assert.deepEqual(
      nested.preview('github', root, issue, ['ci'], labels).transitions,
      moved
    );
    // Two names for one state say nothing a preview could show.
    const both = tracker(t, {
      ...root,
      work: { labels: { ready: 'release-ok', approved: 'go' } }
    });
    assert.match(
      both.snapshot('--mapping-revision', 'HEAD').stderr,
      /held: .*work\.labels\.approved/
    );
  });

  test('a profile that narrows a Linear queue cannot end unnoticed', async (t) => {
    const linear = { team: 'ENG', workspace: 'acme', statuses: ['Todo'] };
    const root = {
      issue: { tracker: 'linear', linear: { team: 'ENG' } },
      work: { labels: { repo: false }, linear }
    };
    const scope = {
      labels: [...canonical, 'repo: backend', 'repo: other'],
      states: ['Todo', 'Ready'],
      scope: { workspace: ['acme'], team: ['ENG', 'OPS'] }
    };
    const issue = {
      id: 'ENG-1',
      labels: ['ai: approved', 'repo: other'],
      priority: 2,
      status: 'Todo'
    };
    for (const [work, seen] of [
      [{ labels: { repo: 'repo: backend' } }, { 'work.labels.repo': false }],
      [{ linear: { team: 'OPS' } }, { 'work.linear.team': 'ENG' }],
      [
        { linear: { statuses: ['Ready'] } },
        { 'work.linear.statuses': ['Todo'] }
      ]
    ] as const) {
      const doc = { ...root, profiles: { ci: { work } } };
      const box = tracker(t, doc);
      const { questions } = await box.show(doc);
      const take = { [questions[0]!]: 'take' };
      assert.match((await box.accepts(root, take)).stderr, /observe/);
      box.observe(seen);
      assert.ok((await box.accepts(root, take)).ok);
      const plan = box.preview('linear', root, issue, ['ci'], scope);
      assert.equal(plan.status, 1, JSON.stringify(work));
      if (!('linear' in work && 'statuses' in work.linear))
        assert.match(plan.current.diagnostics.join(), /different Linear/);
      else assert.deepEqual(plan.newlyEligible, ['ENG-1']);
    }
  });
});
