// Which config changes an update may write without a question.

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { world } from './fixtures/migration.ts';

suite('config changes', { concurrency: 4 }, () => {
  test('a renamed profile setting is compared with the root before it goes', async (t) => {
    const box = world(t);
    const former = 'tituskirch-skills-setup';
    const current = 'update-tituskirch-skills';
    const profiles = { ci: { maintainRepo: { schedule: { [former]: true } } } };
    const shown = await box.show({ profiles });
    assert.equal(shown.questions.length, 1, shown.stdout);
    assert.equal((await box.accepts({})).ok, false);
    const root = { maintainRepo: { schedule: { [current]: true } } };
    assert.equal(
      (await box.accepts(root, { [shown.questions[0]!]: 'move' })).ok,
      true
    );
    assert.deepEqual((await box.show({ ...root, profiles })).questions, []);
    assert.deepEqual(
      (
        await box.show({
          grilling: false,
          profiles: { ci: { grillWith: 'grilling' } }
        })
      ).questions.length,
      1
    );
  });

  test('former step names that disagree become one question that can wait', async (t) => {
    const box = world(t);
    const [setup, config] = [
      'tituskirch-skills-setup',
      'tituskirch-skills-config'
    ];
    const step = 'update-tituskirch-skills';
    const held = {
      maintainRepo: { schedule: { [setup]: true, [config]: false } }
    };
    const shown = await box.show(held);
    assert.equal(shown.questions.length, 1, shown.stdout + shown.stderr);
    const row = shown.questions[0]!;
    assert.equal((await box.accepts(held)).ok, true);
    for (const [choice, value] of [
      ['take', true],
      ['off', false]
    ] as const)
      assert.equal(
        (
          await box.accepts(
            { maintainRepo: { schedule: { [step]: value } } },
            { [row]: choice }
          )
        ).ok,
        true,
        choice
      );
    // Names that agree need no answer, also with a former interval of today's length.
    const agreed = await box.show({
      maintainRepo: { schedule: { [setup]: { days: 30 }, [config]: true } }
    });
    assert.deepEqual(agreed.questions, [], agreed.stdout);
    assert.equal(
      (await box.accepts({ maintainRepo: { schedule: { [step]: true } } })).ok,
      true
    );
  });

  test('an explicit false or null on a retired key is never redundant', async (t) => {
    const box = world(t);
    const doc = { grilling: false, grillWith: null, defaultProfile: null };
    const shown = await box.show(doc);
    assert.equal(shown.questions.length, 2, shown.stdout);
    assert.equal((await box.accepts(doc)).ok, true);
    assert.equal((await box.accepts({ grilling: false })).ok, false);
    const take = Object.fromEntries(
      shown.questions.map((row) => [row, 'take'])
    );
    assert.equal((await box.accepts({ grilling: false }, take)).ok, true);
    const linear = { issue: { tracker: 'linear' } };
    for (const retired of [
      { work: { priorityLabels: false }, ...linear },
      { work: { labels: { ready: false, approved: false } } },
      { work: { loop: false } },
      { work: { lock: 5 } },
      { docs: { render: null } },
      { profiles: null }
    ])
      assert.equal(
        (await box.show(retired)).questions.length,
        1,
        JSON.stringify(retired)
      );
  });

  test('a former release route can become the matching stages in the same commit', async (t) => {
    const box = world(t);
    const shown = await box.show({ release: { head: 'dev', base: 'main' } });
    assert.equal(shown.questions.length, 1, shown.stdout);
    const row = shown.questions[0]!;
    const staged = { release: { stages: ['dev', 'main'] } };
    assert.equal((await box.accepts(staged)).ok, false);
    assert.equal((await box.accepts(staged, { [row]: 'move' })).ok, true);
    assert.equal((await box.accepts({}, { [row]: 'take' })).ok, true);
    // The former default for a missing head was pr.base. A missing base is a fact of the forge.
    const pr = { pr: { base: 'dev' } };
    const half = await box.show({ ...pr, release: { base: 'main' } });
    assert.equal(
      (
        await box.accepts(
          { ...pr, ...staged },
          { [half.questions[0]!]: 'move' }
        )
      ).ok,
      true
    );
    // Two profiles with one head but different bases are two routes.
    const profiles = {
      a: { release: { head: 'dev', base: 'main' } },
      b: { release: { head: 'dev', base: 'stable' } }
    };
    const routes = await box.show({ profiles });
    assert.equal(routes.questions.length, 2, routes.stdout);
    assert.equal(
      (
        await box.accepts(
          { release: { stages: ['dev', 'stable'] } },
          { [routes.questions[0]!]: 'take', [routes.questions[1]!]: 'move' }
        )
      ).ok,
      true
    );
    const open = await box.show({ release: { head: 'dev' } });
    assert.match(open.stdout, /release\.head question .*\[take\|keep\]/);
  });
});
