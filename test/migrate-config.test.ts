// Which config changes an update may write without a question.

import assert from 'node:assert/strict';
import { suite, test } from 'node:test';
import { world } from './fixtures/migration.ts';

suite('config changes', { concurrency: 4 }, () => {
  test('a refusal in a profile can be kept, and its question says when it ends', async (t) => {
    const box = world(t);
    const labels = { ready: false };
    const asked = await box.show({ profiles: { ci: { work: { labels } } } });
    assert.match(
      asked.stdout,
      /labels\.ready question take ends the refusal → move: work\.labels\.approved: false; take: removed/
    );
    const [row] = asked.questions as [number];
    const off = { work: { labels: { approved: false } } };
    // Either way the live approval label changes, so somebody has to look at the tracker first.
    const move = { [row]: 'move' };
    assert.match((await box.accepts(off, move)).stderr, /observe/);
    for (const [seen, ok] of [
      [{ 'work.labels.approved': 'ai: approved' }, false],
      [{ 'work.labels.approved': false }, true]
    ] as const) {
      box.observe(seen);
      assert.equal((await box.accepts(off, move)).ok, ok);
    }
    assert.equal((await box.accepts({}, {})).ok, false);
  });

  test('switching a live approval label off needs the same evidence as renaming it', async (t) => {
    const box = world(t);
    const shown = await box.show({
      work: { labels: { approved: 'ready-for-work', ready: false } }
    });
    const [row] = shown.questions as [number];
    for (const [choice, result, value] of [
      ['off', { work: { labels: { approved: false } } }, false],
      ['take', {}, 'ai: approved']
    ] as const) {
      const answer = { [row]: choice };
      box.observe(null);
      assert.match((await box.accepts(result, answer)).stderr, /observe/);
      box.observe({ 'work.labels.approved': value });
      assert.equal((await box.accepts(result, answer)).ok, true, choice);
    }
  });

  test('a permission or a limit never leaves a profile for the root', async (t) => {
    const box = world(t);
    const root = { mergeDeps: { merge: 'all', confirm: 'always' } };
    const shown = await box.show({
      ...root,
      profiles: {
        ci: {
          mergeDeps: {
            confirm: 'major',
            gitlab: { bot: { id: 4, login: 'renovate' } }
          },
          verifyCi: { workflow: 'ci.yml', jobs: ['test'] }
        }
      }
    });
    assert.equal(shown.questions.length, 3, shown.stdout);
    assert.equal(shown.stdout.match(/set it separately/g)?.length, 3);
    for (const row of shown.questions)
      assert.match(
        (await box.accepts(root, { [row]: 'move' })).stderr,
        /unknown answer/
      );
    const take = Object.fromEntries(
      shown.questions.map((row) => [row, 'take'])
    );
    assert.equal((await box.accepts(root, take)).ok, true);
  });

  test('an order of a profile stays a question while Linear is only the intake', async (t) => {
    const box = world(t);
    const issue = { tracker: 'linear', linear: { team: 'ENG' } };
    const priorityLabels = ['high', 'urgent', 'medium', 'low'];
    for (const tracker of ['github', 'gitlab', 'local']) {
      const root = { work: { tracker }, issue };
      const shown = await box.show({
        ...root,
        profiles: {
          ci: { issue: { tracker: 'linear' }, work: { priorityLabels } }
        }
      });
      assert.equal(shown.questions.length, 1, shown.stdout);
      assert.match((await box.accepts(root)).stderr, /changes decisions/);
    }
  });

  test('a profile is compared with an open refusal at the root', async (t) => {
    const box = world(t);
    const doc = {
      grillWith: false,
      profiles: { ci: { grillWith: 'grilling' } }
    };
    const shown = await box.show(doc);
    assert.equal(shown.questions.length, 2, shown.stdout);
    const row = shown.row('repo grillWith');
    assert.equal(
      (await box.accepts({ grilling: false }, { [row]: 'take' })).ok,
      false
    );
    assert.equal(
      (
        await box.accepts(
          { grilling: false, profiles: doc.profiles },
          { [row]: 'take' }
        )
      ).ok,
      true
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
    // Where releases go is set at the root on purpose, never by an answer about a profile.
    assert.doesNotMatch(routes.stdout, /\[move/);
    const open = await box.show({ release: { head: 'dev' } });
    assert.match(open.stdout, /release\.head question .*\[take\|keep\]/);
  });
});
