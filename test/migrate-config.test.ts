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
    assert.equal((await box.accepts(off, { [row]: 'move' })).ok, true);
    assert.equal((await box.accepts({}, {})).ok, false);

    // A switched-off section replaces the root section, but no question that is still open there.
    const root = { work: { cap: 2, concurrency: 3 } };
    const whole = await box.show({
      ...root,
      profiles: { ci: { work: false } }
    });
    assert.match(
      whole.stdout,
      /replaces the whole root section → move: work: false/
    );
    const limit = whole.row('repo work.concurrency');
    const section = whole.row('repo.profile[1] work');
    const moved = { [section]: 'move' };
    assert.match(
      (await box.accepts({ work: false }, moved)).stderr,
      /open question/
    );
    assert.equal(
      (await box.accepts({ work: false }, { ...moved, [limit]: 'take' })).ok,
      true
    );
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
