// Which config changes an update may write without a question.

import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { mkdirSync, rmSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { suite, test, type TestContext } from 'node:test';
import { ROOT, sandbox } from './helpers.ts';
import { finish } from './fixtures/finish.ts';

const schema = join(ROOT, 'tituskirch-skills.schema.json');

function world(t: TestContext) {
  const box = sandbox(null, 'meta/update-tituskirch-skills');
  t.after(box.cleanup);
  mkdirSync(box.xdg, { recursive: true });
  const source = join(box.repo, '.tituskirch-skills.json');
  const candidate = join(box.xdg, 'candidate');
  const answers = join(box.xdg, 'answers');
  const env = {
    PATH: process.env.PATH,
    HOME: box.xdg,
    XDG_CONFIG_HOME: join(box.xdg, 'config'),
    GIT_CONFIG_NOSYSTEM: '1',
    TITUSKIRCH_SKILLS_UNATTENDED: '1'
  };
  const git = (...args: string[]) =>
    execFileSync(
      'git',
      [
        '-c',
        'user.name=Fixture',
        '-c',
        'user.email=fixture@example.test',
        '-c',
        'commit.gpgsign=false',
        ...args
      ],
      { cwd: box.repo, env }
    );
  const call = (...args: string[]) =>
    finish(
      'python3',
      [
        join(box.skill, 'templates/migrate.py'),
        args[0]!,
        schema,
        ...args.slice(1)
      ],
      { cwd: box.repo, env }
    );
  const show = async (doc: object) => {
    writeFileSync(source, JSON.stringify(doc));
    const { stdout, stderr } = await call('preview');
    const asked = /^Questions: (\[.*\])$/m.exec(stdout)?.[1];
    return {
      stdout,
      stderr,
      questions: JSON.parse(asked ?? '[]') as number[],
      row: (path: string) => {
        const line = stdout
          .split('\n')
          .find((entry) => entry.split(' ').slice(1, 3).join(' ') === path);
        assert.ok(line, `${path}\n${stdout}${stderr}`);
        return Number.parseInt(line, 10);
      }
    };
  };
  // Whether the tool would let this result be written, with these answers.
  const accepts = async (
    result: object,
    choices: Record<number, string> = {},
    ...rest: string[]
  ) => {
    writeFileSync(candidate, JSON.stringify(result));
    writeFileSync(answers, JSON.stringify(choices));
    const claims = rest.length ? rest : ['--claims', '0'];
    const run = await call(
      'preview',
      candidate,
      '--answers',
      answers,
      ...claims
    );
    return { ok: /^Confirm:/m.test(run.stdout), stderr: run.stderr };
  };
  return { ...box, git, show, accepts };
}

suite('config changes', { concurrency: 4 }, () => {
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
