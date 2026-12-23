// What an update leaves in a config until somebody decides, and when it may not write at all.

import assert from 'node:assert/strict';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { suite, test } from 'node:test';
import { world } from './fixtures/migration.ts';

suite('config holds', { concurrency: 4 }, () => {
  test('a deferred profile map survives whole, and an unreadable one holds the file', async (t) => {
    const box = world(t);
    const profiles = { local: false, ci: { work: { concurrency: 2 } } };
    const shown = await box.show({ work: { parallel: true }, profiles });
    // The refusal and the limit are two decisions.
    assert.equal(shown.questions.length, 2, shown.stdout);
    assert.match(shown.stdout, /concurrency question .*\(2\)/);
    const keep = Object.fromEntries(
      shown.questions.map((row) => [row, 'keep'])
    );
    for (const choices of [{}, keep]) {
      assert.equal((await box.accepts({}, choices)).ok, false);
      assert.equal((await box.accepts({ profiles }, choices)).ok, true);
    }
    const limit = shown.row('repo.profile[2] work.concurrency');
    assert.equal(
      (await box.accepts({ profiles: { local: false } }, { [limit]: 'take' }))
        .ok,
      true
    );

    for (const broken of [{ ci: 'fast' }, ['ci'], 'ci'])
      assert.match(
        (await box.show({ work: { parallel: true }, profiles: broken })).stderr,
        /no migration rule for .*profile/
      );
  });

  test('an unknown key is named at any depth before anything can be taken', async (t) => {
    const box = world(t);
    const followUp = { hardening: 'issue', extra: 1 };
    const deep = { work: { review: { hints: { followUp } } } };
    const tier = { verifyTiers: [{ paths: ['a'], verify: 'b', extra: 1 }] };
    for (const [doc, name] of [
      [deep, 'work.review.hints.followUp.extra'],
      [tier, 'verifyTiers[0].extra'],
      [
        { profiles: { ci: deep } },
        'profile[1].work.review.hints.followUp.extra'
      ],
      [{ profiles: { ci: tier } }, 'profile[1].verifyTiers[0].extra'],
      [
        {
          work: {
            review: { hints: { followUp: { style: { collect: 1, extra: 1 } } } }
          }
        },
        'work.review.hints.followUp.style.extra'
      ],
      [
        { work: { priorityLabels: [{ urgent: 'P0' }] } },
        'work.priorityLabels[0].urgent'
      ],
      // A retired text setting that holds a section is no setting this tool knows.
      [{ work: { admission: { limit: 3 } } }, 'work.admission.limit'],
      [
        { maintainRepo: { schedule: { 'merge-deps': { days: 7, at: 5 } } } },
        'maintainRepo.schedule.merge-deps.at'
      ]
    ] as const) {
      const shown = await box.show({ ...doc, preset: 'x' });
      assert.ok(
        shown.stderr.includes(`held: no migration rule for ${name};`),
        `${name}\n${shown.stdout}${shown.stderr}`
      );
    }
    assert.match(
      (await box.show({ work: { cap: null }, preset: 'x' })).stderr,
      /does not match the schema/
    );
  });

  test('an active claim holds the config even when no lock is left', async (t) => {
    const box = world(t);
    const issue = join(box.repo, '.agents/issues/0001-example.md');
    mkdirSync(dirname(issue), { recursive: true });
    const local = { issue: { tracker: 'local' } };
    const state = (value: string, body = '') => {
      writeFileSync(
        issue,
        `---\nnumber: 1\nstate: ${value}\nassignee: 'someone'\n---\n\n${body}\n`
      );
      box.git('add', '-A');
      box.git('commit', '-qm', 'state');
    };
    const migrate = async (...claims: string[]) => {
      await box.show({ ...local, work: { parallel: true } });
      return box.accepts(local, {}, ...claims);
    };
    state("'implementing'");
    assert.match((await migrate()).stderr, /active claims/);
    // An attested zero cannot overrule the store.
    assert.equal((await migrate('--claims', '0')).ok, false);
    // Another tree of the clone sees the same store.
    state("'approved'", 'state: implementing');
    assert.equal((await migrate('--run', 'mine')).ok, true);
    writeFileSync(issue, 'no frontmatter');
    assert.match((await migrate()).stderr, /active claims/);
    rmSync(issue);

    // Claims on a server are invisible here, so the caller has to have read them.
    await box.show({ work: { parallel: true } });
    assert.match(
      (await box.accepts({}, {}, '--run', 'mine')).stderr,
      /--claims/
    );
    assert.equal((await box.accepts({}, {}, '--claims', '1')).ok, false);
    assert.equal((await box.accepts({}, {}, '--claims', '0')).ok, true);
  });

  test('settings whose prerequisite is switched off are reported and kept', async (t) => {
    const box = world(t);
    const idle = async (doc: object) => {
      const shown = await box.show(doc);
      assert.match(shown.stdout, /^Config is current\.$/m, shown.stderr);
      return [...shown.stdout.matchAll(/^No effect: (\S+)/gm)].map(
        (match) => match[1]
      );
    };
    assert.deepEqual(
      (
        await idle({
          release: { stages: ['main'], promote: 'auto' },
          superviseRepo: { review: false, closeAccepted: true }
        })
      ).sort(),
      ['release.promote', 'superviseRepo.closeAccepted']
    );
    assert.deepEqual(await idle({ release: { promote: 'create' } }), [
      'release.promote'
    ]);
    assert.deepEqual(
      await idle({ work: false, superviseRepo: { closeAccepted: true } }),
      ['superviseRepo.closeAccepted']
    );
    assert.deepEqual(
      await idle({
        release: { stages: ['dev', 'main'], promote: 'auto' },
        superviseRepo: { closeAccepted: true }
      }),
      []
    );
    assert.deepEqual(
      await idle({ pr: { base: 'dev' }, release: { promote: 'auto' } }),
      []
    );
  });
});
