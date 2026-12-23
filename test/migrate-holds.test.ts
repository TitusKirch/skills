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
      [
        { agents: { 'implement-issue': { newLimit: 1 } } },
        'agents.implement-issue.newLimit'
      ],
      [
        { profiles: { ci: { agents: { roles: { review: { extra: 1 } } } } } },
        'profile[1].agents.roles.review.extra'
      ],
      [{ syncTemplate: { tag: 'v1.0.0', extra: 1 } }, 'syncTemplate.extra'],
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
    const records = join(box.repo, '.tituskirch-skills.records.json');
    for (const [history, reason] of [
      ['{"extra":1}', /no migration rule for records\.extra/],
      ['{"featuresOffered":7}', /records file is invalid/],
      ['{"$schema":null}', /records file is invalid/]
    ] as const) {
      writeFileSync(records, history);
      assert.match((await box.show({ preset: 'x' })).stderr, reason);
    }
    rmSync(records);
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

  test('claims are read from the fetched base, and an unreadable base holds', async (t) => {
    const box = world(t);
    const issue = join(box.repo, '.agents/issues/0001-example.md');
    const commit = (state: string) => {
      mkdirSync(dirname(issue), { recursive: true });
      writeFileSync(issue, `---\nnumber: 1\nstate: '${state}'\n---\n`);
      box.git('add', '-A');
      box.git('commit', '-qm', state);
      box.git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
    };
    box.git('commit', '-qm', 'empty', '--allow-empty');
    box.git('remote', 'add', 'origin', 'https://example.test/a/b');
    const doc = { issue: { tracker: 'local' } };
    const migrate = async (extra: object) => {
      await box.show({ ...doc, ...extra, work: { parallel: true } });
      return box.accepts({ ...doc, ...extra }, {}, '--claims', '0');
    };
    const pr = { pr: { base: 'dev' } };
    // Nothing was fetched, so nothing is known about claims.
    for (const extra of [pr, {}])
      assert.match((await migrate(extra)).stderr, /cannot read issues/);
    for (const [state, reason] of [
      ['implementing', /active claims/],
      ['approved', null]
    ] as const) {
      commit(state);
      // The main checkout stays on another branch, without a local base branch.
      box.git('reset', '-q', '--hard', 'HEAD~1');
      for (const extra of [pr, {}]) {
        const { ok, stderr } = await migrate(extra);
        assert.equal(ok, reason === null, stderr);
        if (reason) assert.match(stderr, reason);
      }
    }
    // A base without the folder is read and has no claims.
    box.git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
    assert.equal((await migrate(pr)).ok, true);
  });

  test('an offer record leaves the config only if its owner reads the same record', async (t) => {
    const box = world(t);
    const records = join(box.repo, '.tituskirch-skills.records.json');
    const doc = { featuresOffered: '0.31.0' };
    const schema = 'https://example.test/records.schema.json';
    for (const [record, asked] of [
      [{ ...doc, $schema: schema }, 1],
      [{ featuresOffered: '0.30.0' }, 0],
      [{ $schema: schema }, 0]
    ] as const) {
      writeFileSync(records, JSON.stringify(record));
      const shown = await box.show(doc);
      assert.equal(shown.questions.length, asked, shown.stdout + shown.stderr);
      if (asked)
        assert.equal(
          (await box.accepts({}, { [shown.questions[0]!]: 'take' })).ok,
          true
        );
    }
    // The owner refuses this file, so its equal copy is no destination.
    writeFileSync(records, JSON.stringify({ ...doc, $schema: null }));
    const refused = await box.show(doc);
    assert.match(refused.stderr, /records file is invalid/);
    assert.deepEqual(refused.questions, []);
  });

  test('a profile that works on local issues, or a state nobody knows, counts as a claim', async (t) => {
    const box = world(t);
    const issue = join(box.repo, '.agents/issues/0001-example.md');
    mkdirSync(dirname(issue), { recursive: true });
    const profiles = { ci: { work: { tracker: 'local' } } };
    const migrate = async (state: string, doc: object) => {
      writeFileSync(issue, `---\nnumber: 1\nstate: '${state}'\n---\n`);
      box.git('add', '-A');
      box.git('commit', '-qm', state);
      await box.show({ ...doc, work: { parallel: true } });
      return box.accepts(doc, {}, '--claims', '0');
    };
    const root = { issue: { tracker: 'github' }, profiles };
    assert.match((await migrate('implementing', root)).stderr, /active claims/);
    assert.equal((await migrate('approved', root)).ok, true);
    const local = { issue: { tracker: 'local' } };
    assert.match((await migrate('building', local)).stderr, /active claims/);
    assert.equal((await migrate('accepted', local)).ok, true);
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
    // Without pr.base a remote dev is the base, so the chain has an edge.
    box.git('commit', '--allow-empty', '-qm', 'base');
    box.git('update-ref', 'refs/remotes/origin/dev', 'HEAD');
    assert.deepEqual(await idle({ release: { promote: 'create' } }), []);
    box.git('update-ref', '-d', 'refs/remotes/origin/dev');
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
    const ci = {
      verifyTiers: [{ name: 'a', paths: ['a'], verify: 'b' }],
      verifyCi: { workflow: 'ci.yml', jobs: ['test'] }
    };
    assert.deepEqual(await idle(ci), []);
    for (const off of [{ work: false }, { issue: { tracker: 'gitlab' } }])
      assert.deepEqual(await idle({ ...ci, ...off }), ['verifyCi']);
  });
});
