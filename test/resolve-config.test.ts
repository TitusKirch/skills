// What resolve-config.sh promises, checked against a real repo and a real copy of
// the script. Every case here was a bug at some point or is a rule a skill relies
// on; none of them is theoretical.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { execFileSync, spawnSync } from 'node:child_process';
import { join } from 'node:path';
import {
  ROOT,
  sandbox,
  resolve,
  pathWithoutJq,
  type Sandbox
} from './helpers.ts';

const boxes: Sandbox[] = [];
const open = (fixture: string | null, skill?: string) => {
  const box = sandbox(fixture, skill);
  boxes.push(box);
  return box;
};
after(() => boxes.forEach((b) => b.cleanup()));

const parse = (stdout: string) => JSON.parse(stdout) as Record<string, unknown>;

describe('profile selection', () => {
  test('no profile selected leaves the base config alone', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box).stdout);
    assert.equal((out.work as Record<string, unknown>).branch, 'branch:dev');
    assert.deepEqual(out.release, { promote: 'auto' });
  });

  test('TITUSKIRCH_SKILLS_PROFILE selects the overlay', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'ci' }).stdout);
    assert.equal((out.work as Record<string, unknown>).branch, 'worktree');
    assert.equal(out.release, false, 'a profile can disable a skill');
  });

  test('CI=true selects the ci profile', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box, { CI: 'true' }).stdout);
    assert.equal((out.work as Record<string, unknown>).branch, 'worktree');
  });

  test('CI=false does NOT select it — a non-empty value is not a truthy one', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box, { CI: 'false' }).stdout);
    assert.equal((out.work as Record<string, unknown>).branch, 'branch:dev');
  });

  test('an explicit profile beats CI detection', () => {
    const box = open('with-profiles.json');
    const out = parse(
      resolve(box, { CI: 'true', TITUSKIRCH_SKILLS_PROFILE: 'audit' }).stdout
    );
    assert.equal((out.work as Record<string, unknown>).branch, 'branch:dev');
    assert.deepEqual(out.commit, { scopeVocab: ['only-this'] });
  });

  test('an explicitly named unknown profile fails with exit 11, and says so', () => {
    const box = open('with-profiles.json');
    const run = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'typo' });
    assert.equal(run.status, 11);
    assert.equal(
      run.stdout,
      '',
      'no base config leaks out as if it were the overlay'
    );
    assert.match(run.stderr, /names no profile 'typo'/);
  });

  test('a detected ci the config does not define degrades to the base, and says so', () => {
    const box = open('minimal.json');
    const run = resolve(box, { CI: 'true' });
    assert.equal(run.status, 0);
    assert.deepEqual(parse(run.stdout), { language: 'de' });
    assert.match(run.stderr, /no profile named 'ci'/);
  });
});

describe('merge semantics', () => {
  test('objects merge recursively — siblings survive', () => {
    const box = open('with-profiles.json');
    const out = parse(resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'ci' }).stdout);
    const work = out.work as Record<string, unknown>;
    const labels = work.labels as Record<string, unknown>;
    assert.equal(labels.approved, 'ci: queued', 'overlay wins');
    assert.equal(
      labels.awaitingReview,
      'ai: awaiting review',
      'untouched sibling survives'
    );
    assert.equal(labels.accepted, 'ai: accepted');
    assert.equal(work.cap, 10, 'untouched key in the same section survives');
  });

  test('arrays are replaced, never concatenated', () => {
    const box = open('with-profiles.json');
    const out = parse(
      resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'audit' }).stdout
    );
    assert.deepEqual((out.commit as Record<string, unknown>).scopeVocab, [
      'only-this'
    ]);
  });

  test('an explicit null sets null rather than deleting the key', () => {
    const box = open('with-profiles.json');
    const out = parse(
      resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'audit' }).stdout
    );
    assert.ok('verify' in out, 'the key is still present');
    assert.equal(out.verify, null);
  });

  test('profiles never appear in the resolved output', () => {
    const box = open('with-profiles.json');
    const envs: Record<string, string>[] = [
      {},
      { TITUSKIRCH_SKILLS_PROFILE: 'ci' }
    ];
    for (const env of envs) {
      assert.equal('profiles' in parse(resolve(box, env).stdout), false);
    }
  });

  test('a config without profiles resolves to itself', () => {
    const box = open('minimal.json');
    assert.deepEqual(parse(resolve(box).stdout), { language: 'de' });
  });
});

describe('exit codes — the difference between "nothing to do" and "broken"', () => {
  test('no config at all is exit 0 with no output, not an error', () => {
    const box = open(null);
    const run = resolve(box);
    assert.equal(run.status, 0);
    assert.equal(run.stdout.trim(), '');
  });

  test('a missing jq is exit 10, which routes the skill to reading the file', () => {
    const box = open('with-profiles.json');
    const run = resolve(box, { PATH: pathWithoutJq(box) });
    assert.equal(run.status, 10);
  });

  test('a wrong path is NOT mistaken for a missing jq', () => {
    // The reason 10 was chosen: `sh missing.sh` exits 2 on its own, so a low code
    // would make an unresolved path indistinguishable from an absent jq — and a
    // skill would silently proceed on defaults.
    const box = open('with-profiles.json');
    const run = resolve(
      box,
      {},
      join(box.skill, 'templates', 'does-not-exist.sh')
    );
    assert.notEqual(run.status, 0);
    assert.notEqual(run.status, 10, 'must not look like "no jq"');
  });

  // A file that exists is a config somebody wrote. Printing nothing for it reads, to every
  // caller, as "this repo has none" — and the skill then runs on its defaults.
  const broken: [name: string, content: string][] = [
    ['an empty file', ''],
    ['a file of whitespace', ' \n\t\n'],
    ['two JSON objects', '{"verify":"a"}\n{"verify":"b"}\n'],
    ['an array', '[{"verify":"a"}]\n'],
    ['a string', '"pnpm verify"\n'],
    ['text that is not JSON', '{ verify: pnpm verify\n']
  ];
  for (const [name, content] of broken)
    test(`${name} is exit 12 with no output, not an absent config`, () => {
      const box = open(null);
      writeFileSync(join(box.repo, '.tituskirch-skills.json'), content);
      const run = resolve(box);
      assert.equal(run.status, 12, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(run.stderr, /is not one JSON object/);
    });

  test('one object still resolves, whatever whitespace surrounds it', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      '\n\n  {"verify":"pnpm verify"}\n\n'
    );
    const run = resolve(box);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), { verify: 'pnpm verify' });
  });
});

// The lifecycle keys were renamed with no release accepting both. A config still using
// an old key would otherwise resolve cleanly, and every skill would read the new key as
// absent and fall back to a default string the tracker may not have.
describe('a renamed work.labels key', () => {
  const renamed: [old: string, now: string][] = [
    ['ready', 'approved'],
    ['working', 'implementing'],
    ['reviewRequested', 'awaitingReview'],
    ['needsHuman', 'escalated'],
    ['done', 'accepted']
  ];
  for (const [old, now] of renamed)
    test(`work.labels.${old} is exit 14, naming work.labels.${now}`, () => {
      const box = open(null);
      writeFileSync(
        join(box.repo, '.tituskirch-skills.json'),
        JSON.stringify({ work: { labels: { [old]: 'ai: x' } } })
      );
      const run = resolve(box);
      assert.equal(run.status, 14, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(
        run.stderr,
        new RegExp(`work\\.labels\\.${old} .*work\\.labels\\.${now}\\b`)
      );
    });

  test('an old key inside a profile fails too, whether selected or not', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({
        work: { labels: { approved: 'ai: approved' } },
        profiles: { ci: { work: { labels: { done: 'ci: done' } } } }
      })
    );
    const run = resolve(box);
    assert.equal(run.status, 14, run.stderr);
    assert.match(
      run.stderr,
      /profiles\.ci\.work\.labels\.done .*profiles\.ci\.work\.labels\.accepted\b/
    );
  });

  test('the new keys, and work: false, resolve as before', () => {
    const box = open(null);
    const labels = Object.fromEntries(renamed.map(([, now]) => [now, now]));
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({ work: { labels }, profiles: { off: { work: false } } })
    );
    const run = resolve(box);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(parse(run.stdout), { work: { labels } });
  });

  test('the config block names the exit code the resolver produces', () => {
    const block = readFileSync(
      join(ROOT, 'scripts', 'config-block.md'),
      'utf8'
    );
    assert.match(block, /a renamed `work\.labels` key[^.]*exits `14`/);
  });
});

// The skills renamed with no release accepting both names. A config keying a worker or a
// schedule entry by an old name would otherwise resolve cleanly, and the skill reading the
// new key would run as if the entry were absent.
describe('a skill keyed under its old name', () => {
  const keyed: [at: string[], old: string, now: string][] = [
    [['agents'], 'work-implement', 'implement-issue'],
    [['agents'], 'work-review', 'review-issue'],
    [['agents'], 'tituskirch-skills-config', 'configure-tituskirch-skills'],
    [
      ['maintainRepo', 'schedule'],
      'tituskirch-skills-config',
      'configure-tituskirch-skills'
    ]
  ];
  const nest = (at: string[], leaf: unknown): unknown =>
    at.reduceRight<unknown>((v, k) => ({ [k]: v }), leaf);
  for (const [at, old, now] of keyed)
    test(`${at.join('.')}.${old} is exit 14, an unknown skill naming ${now}`, () => {
      const box = open(null);
      writeFileSync(
        join(box.repo, '.tituskirch-skills.json'),
        JSON.stringify(nest(at, { [old]: { days: 7 } }))
      );
      const run = resolve(box);
      assert.equal(run.status, 14, run.stderr);
      assert.equal(run.stdout, '');
      assert.match(
        run.stderr,
        new RegExp(`${at.join('\\.')}\\.${old} .*unknown skill.*\\b${now}\\b`)
      );
    });

  test('an old name inside a profile fails too, whether selected or not', () => {
    const box = open(null);
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({
        profiles: { ci: { agents: { 'work-review': { run: 'x' } } } }
      })
    );
    const run = resolve(box);
    assert.equal(run.status, 14, run.stderr);
    assert.match(
      run.stderr,
      /profiles\.ci\.agents\.work-review .*unknown skill.*\breview-issue\b/
    );
  });

  test('the new names, and maintainRepo: false, resolve as before', () => {
    const box = open(null);
    const config = {
      agents: { 'implement-issue': { run: 'x' }, 'review-issue': { run: 'y' } },
      maintainRepo: {
        schedule: { 'configure-tituskirch-skills': { days: 7 } }
      },
      profiles: { off: { maintainRepo: false } }
    };
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify(config)
    );
    const run = resolve(box);
    assert.equal(run.status, 0, run.stderr);
    const { profiles: _, ...base } = config;
    assert.deepEqual(parse(run.stdout), base);
  });

  test('the config block names the old skill names as an exit-14 stop', () => {
    const block = readFileSync(
      join(ROOT, 'scripts', 'config-block.md'),
      'utf8'
    );
    assert.match(block, /exit `14` stops a skill keyed under its old name/);
  });
});

describe('installed in isolation', () => {
  test('the resolver works from a skill copied out of the repo', () => {
    // The copy has no repo root above it, so anything reaching outside the skill
    // folder would fail here — which is the whole point of the arrangement.
    const box = open('with-profiles.json', 'repo/atomic-commit');
    const run = resolve(box);
    assert.equal(run.status, 0);
    assert.equal(parse(run.stdout).language, 'en');
  });

  test('every skill shipping a resolver resolves identically', () => {
    const paths = [
      'work/implement-issue',
      'work/review-issue-queue',
      'repo/merge-deps',
      'docs/write-docs',
      'meta/configure-tituskirch-skills'
    ];
    const results = paths.map(
      (p) => resolve(open('with-profiles.json', p), { CI: 'true' }).stdout
    );
    const first = results[0];
    assert.ok(first, 'at least one skill must resolve');
    for (const out of results) {
      assert.deepEqual(parse(out), parse(first), 'copies must not drift');
    }
  });
});

// The block above `scripts/config-block.md` is mirrored into seventeen skills and
// drift-checked against that source, and the resolver beside it is copied byte-exact —
// but nothing held the source honest about the script it describes. Change the fallback
// profile or the exit code in the sh and the prose in every skill stays confidently
// wrong, on a green board, because the two were only ever checked apart.
//
// Each case below pins one sentence of the prose to the behaviour it claims, so neither
// can move alone: edit the script and the behaviour assertion fails; edit the sentence
// and the prose assertion fails, in the same test, next to each other.
describe('the config block describes the resolver it ships beside', () => {
  const block = readFileSync(join(ROOT, 'scripts', 'config-block.md'), 'utf8');

  test('the variable it names is the one that selects a profile', () => {
    assert.match(block, /The profile comes from `TITUSKIRCH_SKILLS_PROFILE`/);

    const box = open('with-profiles.json');
    const out = parse(
      resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'audit' }).stdout
    );
    assert.deepEqual(out.commit, { scopeVocab: ['only-this'] });
  });

  test('the CI fallback it names is the profile actually selected', () => {
    assert.match(block, /falling back to `ci` when `CI` holds a truthy value/);

    const box = open('with-profiles.json');
    const out = parse(resolve(box, { CI: 'true' }).stdout);
    assert.equal((out.work as Record<string, unknown>).branch, 'worktree');
  });

  test('a missing detected ci yields the base config, as it says', () => {
    assert.match(
      block,
      /An unset name, or a detected `ci` the config does not define, yields the base config unchanged/
    );

    const run = resolve(open('minimal.json'), { CI: 'true' });
    assert.equal(run.status, 0);
    assert.deepEqual(parse(run.stdout), { language: 'de' });
  });

  test('the exit code it names is the one an unknown explicit profile produces', () => {
    assert.match(
      block,
      /A `TITUSKIRCH_SKILLS_PROFILE` naming no defined profile exits `11`/
    );

    const run = resolve(open('with-profiles.json'), {
      TITUSKIRCH_SKILLS_PROFILE: 'typo'
    });
    assert.equal(run.status, 11);
  });

  test('the four-part merge rule it states is the merge performed', () => {
    assert.match(block, /Objects merge recursively at any depth/);
    assert.match(
      block,
      /arrays and scalars are replaced rather than concatenated/
    );
    assert.match(
      block,
      /an explicit `null` sets null rather than deleting a key/
    );
    assert.match(block, /`profiles` is dropped from the result/);

    const ci = parse(
      resolve(open('with-profiles.json'), { CI: 'true' }).stdout
    );
    const work = ci.work as Record<string, unknown>;
    // Recursive, at two levels: an overlaid label leaves its siblings and its
    // grandparent's siblings standing.
    assert.equal(
      (work.labels as Record<string, unknown>).approved,
      'ci: queued'
    );
    assert.equal(
      (work.labels as Record<string, unknown>).accepted,
      'ai: accepted',
      'a sibling two levels down survives'
    );
    assert.equal(work.cap, 10, 'a sibling one level down survives');
    assert.ok(!('profiles' in ci), 'profiles is dropped');

    const audit = parse(
      resolve(open('with-profiles.json'), {
        TITUSKIRCH_SKILLS_PROFILE: 'audit'
      }).stdout
    );
    assert.deepEqual(
      audit.commit,
      { scopeVocab: ['only-this'] },
      'an array is replaced, not concatenated'
    );
    assert.ok('verify' in audit, 'an explicit null is kept as a key');
    assert.equal(audit.verify, null, 'and its value is null');
  });

  test('the exit code it names is the one a missing jq produces', () => {
    assert.match(block, /`resolve-config\.sh` exits `10` in that case/);

    const box = open('with-profiles.json');
    assert.equal(resolve(box, { PATH: pathWithoutJq(box) }).status, 10);
  });
});

// The attended switch is a root key read through the resolver like every other, so the
// recipe the block shows for it is held to what that recipe actually prints.
describe('the config block reads attended the way it says', () => {
  const block = readFileSync(join(ROOT, 'scripts', 'config-block.md'), 'utf8');
  // The whole fenced recipe under the section's heading, not one line of it: the jq-free
  // branch is part of what the block promises.
  const section = block.slice(block.indexOf('### Attended or not'));
  const recipe = /```sh\n([\s\S]*?)```/.exec(section)?.[1];

  // `manual` is the recipe's blank to fill — what a reader's own read of the file found
  // when the resolver exited 10. Left unset, the blank stays empty, as an agent that
  // forgot it would leave it.
  const run = (
    resolved: string,
    opts: { manual?: string; path?: string } = {}
  ) => {
    assert.ok(recipe, 'the block shows no attended recipe');
    assert.match(recipe, /^manual=$/m, 'the recipe shows no manual= blank');
    const filled = recipe.replace(/^manual=$/m, `manual=${opts.manual ?? ''}`);
    return spawnSync(
      'sh',
      ['-c', `resolved=$1\n${filled}\nprintf '%s' "$attended"`, 'sh', resolved],
      {
        encoding: 'utf8',
        env: opts.path ? { PATH: opts.path } : process.env
      }
    );
  };
  const read = (resolved: string) => run(resolved).stdout;

  test('only an explicit false is unattended', () => {
    assert.equal(read('{"attended":false}'), 'false');
    assert.equal(read('{"attended":true}'), 'true');
    assert.equal(read('{}'), 'true', 'absent is attended');
    assert.equal(read(''), 'true', 'no config at all is attended');
    assert.equal(read('not json'), 'true', 'a failed read is attended');
  });

  test('the documented unattended profile resolves to attended: false', () => {
    assert.match(block, /`TITUSKIRCH_SKILLS_PROFILE=unattended`/);

    const box = open('with-profiles.json');
    const selected = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'unattended' });
    assert.equal(selected.status, 0);
    assert.equal(read(selected.stdout), 'false');
    assert.equal(read(resolve(box).stdout), 'true', 'the base stays attended');
  });

  // The supported no-jq path: the resolver exits 10 and the reader takes the value from
  // its own read of the file. An explicit false found there must stay false, and a blank
  // left unfilled must stop the run rather than read as attended — attended is the one
  // answer that has an unattended session wait for input nobody gives.
  test('without jq, the value read from the file decides, and an explicit false survives', () => {
    const box = open('with-profiles.json');
    const path = pathWithoutJq(box);
    const off = run('{"attended":false}', { manual: 'false', path });
    assert.equal(off.status, 0, off.stderr);
    assert.equal(off.stdout, 'false');
    const on = run('', { manual: 'true', path });
    assert.equal(on.status, 0, on.stderr);
    assert.equal(on.stdout, 'true');
  });

  test('without jq, an unfilled blank stops instead of reading as attended', () => {
    const box = open('with-profiles.json');
    const blank = run('{"attended":false}', { path: pathWithoutJq(box) });
    assert.notEqual(blank.status, 0, 'an unfilled blank must not pass');
    assert.notEqual(blank.stdout, 'true', 'and must not print attended');
    assert.match(blank.stderr, /manual/, 'it names the blank to fill');
  });
});

// The two private layers — the user's global file and the clone's repo-local file — sit
// around the committed config, and each one may carry only what the schema designates as a
// personal or machine setting. Everything a reviewer of the repo relies on stays governed by
// the committed file, however a private layer tries to reach it.
describe('private layers', () => {
  const writeGlobal = (box: Sandbox, config: unknown) => {
    const dir = join(box.xdg, 'tituskirch-skills');
    mkdirSync(dir, { recursive: true });
    writeFileSync(join(dir, 'config.json'), JSON.stringify(config));
  };
  const writeLocal = (box: Sandbox, config: unknown, repo = box.repo) =>
    writeFileSync(
      join(repo, '.tituskirch-skills.local.json'),
      JSON.stringify(config)
    );
  const work = (out: Record<string, unknown>) =>
    out.work as Record<string, unknown>;

  test('later layers win: global, then repo, then repo-local', () => {
    const box = open('minimal.json');
    writeGlobal(box, { work: { concurrency: 2 }, attended: false });
    assert.equal(work(parse(resolve(box).stdout)).concurrency, 2);

    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({ language: 'de', work: { concurrency: 3, cap: 4 } })
    );
    let out = parse(resolve(box).stdout);
    assert.equal(work(out).concurrency, 3, 'the repo beats the global file');
    assert.equal(out.attended, false, 'an untouched global key survives');

    writeLocal(box, { work: { concurrency: 5 } });
    out = parse(resolve(box).stdout);
    assert.equal(work(out).concurrency, 5, 'the repo-local file beats both');
    assert.equal(work(out).cap, 4, 'a committed sibling survives');
    assert.equal(out.language, 'de');
  });

  test('a global file alone resolves, without any committed config', () => {
    const box = open(null);
    writeGlobal(box, { attended: false });
    const run = resolve(box);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(parse(run.stdout), { attended: false });
  });

  const undesignated: [
    layer: 'global' | 'local',
    config: unknown,
    path: string
  ][] = [
    ['local', { verify: 'true' }, 'verify'],
    [
      'global',
      { work: { labels: { approved: 'go' } } },
      'work.labels.approved'
    ],
    ['local', { trustedBots: [] }, 'trustedBots'],
    ['local', { mergeDeps: { merge: 'all' } }, 'mergeDeps.merge'],
    ['global', { work: false }, 'work'],
    ['local', { work: {} }, 'work'],
    ['local', { notAKey: 1 }, 'notAKey'],
    ['local', { profiles: { ci: { verify: 'true' } } }, 'profiles.ci.verify'],
    [
      'global',
      { profiles: { ci: { defaultProfile: 'x' } } },
      'profiles.ci.defaultProfile'
    ],
    [
      'local',
      { work: { concurrency: { extra: 1 } } },
      'work.concurrency.extra'
    ],
    ['global', { attended: { nested: true } }, 'attended.nested'],
    [
      'local',
      { profiles: { ci: { work: { concurrency: { extra: 1 } } } } },
      'profiles.ci.work.concurrency.extra'
    ],
    [
      'local',
      { work: { concurrency: [{ extra: 1 }] } },
      'work.concurrency.0.extra'
    ],
    ['global', { attended: [true] }, 'attended.0'],
    [
      'local',
      { profiles: { ci: { work: { concurrency: [{ extra: 1 }] } } } },
      'profiles.ci.work.concurrency.0.extra'
    ],
    ['local', { profiles: [{}] }, 'profiles.0'],
    [
      'global',
      { profiles: [{ work: { concurrency: 2 } }] },
      'profiles.0.work.concurrency'
    ],
    ['local', { $schema: { extra: 1 } }, '$schema.extra'],
    ['global', { $schema: [{ extra: 1 }] }, '$schema.0.extra'],
    ['local', { profiles: { ci: { $schema: 'x' } } }, 'profiles.ci.$schema']
  ];
  for (const [layer, config, path] of undesignated)
    test(`a ${layer} file setting ${path} is rejected with its path and layer`, () => {
      const box = open('with-profiles.json');
      if (layer === 'global') writeGlobal(box, config);
      else writeLocal(box, config);
      const run = resolve(box);
      assert.equal(run.status, 13, run.stderr);
      assert.equal(run.stdout, '', 'nothing resolves past a rejected layer');
      assert.ok(
        run.stderr.includes(`${layer} config`),
        `names the layer: ${run.stderr}`
      );
      assert.ok(run.stderr.includes(path), `names the path: ${run.stderr}`);
    });

  test('a private key never switches a committed work: false back on', () => {
    const box = open('minimal.json');
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({ language: 'de', work: false })
    );
    writeGlobal(box, { work: { concurrency: 2 } });
    writeLocal(box, { work: { concurrency: 3 } });
    assert.equal(parse(resolve(box).stdout).work, false, 'from a base layer');

    writeLocal(box, {
      defaultProfile: 'fast',
      profiles: { fast: { work: { concurrency: 8 } } }
    });
    assert.equal(
      parse(resolve(box).stdout).work,
      false,
      'from a private profile fragment'
    );

    const explained = JSON.parse(
      resolve(box, {}, box.resolver, ['--explain']).stdout
    ) as { keys: { path: string[]; layer: string }[] };
    assert.deepEqual(
      explained.keys.find((k) => k.path.join('.') === 'work'),
      { path: ['work'], layer: 'repo', profile: null },
      'the committed value is the one explained'
    );
  });

  test('a committed profile may still enable what the base disables', () => {
    const box = open('minimal.json');
    writeFileSync(
      join(box.repo, '.tituskirch-skills.json'),
      JSON.stringify({
        work: false,
        profiles: { on: { work: { cap: 2 } } }
      })
    );
    writeLocal(box, { defaultProfile: 'on', work: { concurrency: 3 } });
    assert.deepEqual(parse(resolve(box).stdout).work, {
      cap: 2,
      concurrency: 3
    });
  });

  test('a private file may carry $schema for its editor', () => {
    const box = open('minimal.json');
    writeLocal(box, {
      $schema:
        'https://raw.githubusercontent.com/TitusKirch/skills/main/tituskirch-skills.schema.json',
      attended: false
    });
    assert.equal(resolve(box).status, 0);
  });

  for (const [layer, config, shown] of [
    ['local', { '': 1 }, '""'],
    ['global', { work: { '': 1 } }, 'work.""']
  ] as const)
    test(`a ${layer} key with an empty name is rejected and shown as ${shown}`, () => {
      const box = open('minimal.json');
      if (layer === 'global') writeGlobal(box, config);
      else writeLocal(box, config);
      const run = resolve(box);
      assert.equal(run.status, 13, run.stderr);
      assert.equal(run.stdout, '');
      assert.ok(
        run.stderr.includes(`may not set ${shown} —`),
        `names the path: ${run.stderr}`
      );
    });

  test('a private file that is not one object is exit 12, naming it', () => {
    const box = open('minimal.json');
    writeFileSync(join(box.repo, '.tituskirch-skills.local.json'), '[]');
    const run = resolve(box);
    assert.equal(run.status, 12);
    assert.match(
      run.stderr,
      /tituskirch-skills\.local\.json is not one JSON object/
    );
  });

  test('a tracked repo-local file is rejected', () => {
    const box = open('minimal.json');
    writeLocal(box, { attended: false });
    execFileSync('git', ['add', '-f', '.tituskirch-skills.local.json'], {
      cwd: box.repo
    });
    const run = resolve(box);
    assert.equal(run.status, 13, run.stderr);
    assert.equal(run.stdout, '');
    assert.match(run.stderr, /tracked/);
  });

  describe('profiles across layers', () => {
    test('a private layer may define a profile and select it by default', () => {
      const box = open('minimal.json');
      writeLocal(box, {
        defaultProfile: 'fast',
        profiles: { fast: { work: { concurrency: 8 } } }
      });
      const out = parse(resolve(box).stdout);
      assert.equal(work(out).concurrency, 8);
      assert.ok(!('defaultProfile' in out), 'defaultProfile is dropped');
      assert.ok(!('profiles' in out), 'profiles is dropped');
    });

    test('the repo-local default beats the global one', () => {
      const box = open('with-profiles.json');
      writeGlobal(box, { defaultProfile: 'ci' });
      assert.equal(
        work(parse(resolve(box).stdout)).branch,
        'worktree',
        'the global default selects a committed profile'
      );
      writeLocal(box, { defaultProfile: 'unattended' });
      const out = parse(resolve(box).stdout);
      assert.equal(out.attended, false);
      assert.equal(work(out).branch, 'branch:dev');
    });

    test('the environment and CI detection beat a private default', () => {
      const box = open('with-profiles.json');
      writeLocal(box, { defaultProfile: 'unattended' });
      const env = parse(
        resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'audit' }).stdout
      );
      assert.ok(!('attended' in env));
      assert.equal(env.verify, null);
      const ci = parse(resolve(box, { CI: 'true' }).stdout);
      assert.ok(!('attended' in ci));
      assert.equal(work(ci).branch, 'worktree');
    });

    test('definitions merge by name, and the selected profile applies once, last', () => {
      const box = open('with-profiles.json');
      writeGlobal(box, { profiles: { ci: { work: { concurrency: 1 } } } });
      writeLocal(box, {
        work: { concurrency: 2 },
        profiles: { ci: { work: { concurrency: 3 } } }
      });
      const out = parse(resolve(box, { CI: 'true' }).stdout);
      assert.equal(
        work(out).branch,
        'worktree',
        'the committed fragment applies'
      );
      assert.equal(
        work(out).concurrency,
        3,
        'the repo-local fragment wins the merge by name, over every base layer'
      );

      writeLocal(box, { work: { concurrency: 2 } });
      assert.equal(
        work(parse(resolve(box, { CI: 'true' }).stdout)).concurrency,
        1,
        'a global fragment still lands after the repo-local base'
      );
    });

    test('a private default naming no profile falls back to the base, with a notice', () => {
      const box = open('with-profiles.json');
      writeGlobal(box, { defaultProfile: 'gone' });
      const run = resolve(box);
      assert.equal(run.status, 0, run.stderr);
      assert.equal(work(parse(run.stdout)).branch, 'branch:dev');
      assert.match(run.stderr, /'gone'/);
    });

    test('an undefined name in the environment stays an error', () => {
      const box = open('with-profiles.json');
      writeLocal(box, { defaultProfile: 'ci' });
      const run = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'gone' });
      assert.equal(run.status, 11);
      assert.equal(run.stdout, '');
    });

    test('a profile a private layer defines satisfies the environment variable', () => {
      const box = open('minimal.json');
      writeGlobal(box, { profiles: { mine: { attended: false } } });
      const run = resolve(box, { TITUSKIRCH_SKILLS_PROFILE: 'mine' });
      assert.equal(run.status, 0, run.stderr);
      assert.equal(parse(run.stdout).attended, false);
    });
  });

  describe('explain', () => {
    test('reports per leaf key the winning layer and profile, and no values', () => {
      const box = open('with-profiles.json');
      writeGlobal(box, { attended: true });
      writeLocal(box, {
        work: { concurrency: 4 },
        profiles: { ci: { work: { concurrency: 6 } } }
      });
      const run = resolve(box, { CI: 'true' }, box.resolver, ['--explain']);
      assert.equal(run.status, 0, run.stderr);
      const out = JSON.parse(run.stdout) as {
        profile: string | null;
        selectedBy: string | null;
        keys: { path: string[]; layer: string; profile: string | null }[];
      };
      assert.equal(out.profile, 'ci');
      assert.equal(out.selectedBy, 'ci');
      const at = (path: string) =>
        out.keys.find((k) => k.path.join('.') === path);
      assert.deepEqual(at('work.concurrency'), {
        path: ['work', 'concurrency'],
        layer: 'local',
        profile: 'ci'
      });
      assert.deepEqual(at('work.branch'), {
        path: ['work', 'branch'],
        layer: 'repo',
        profile: 'ci'
      });
      assert.deepEqual(at('work.cap'), {
        path: ['work', 'cap'],
        layer: 'repo',
        profile: null
      });
      assert.deepEqual(at('attended'), {
        path: ['attended'],
        layer: 'global',
        profile: null
      });
      assert.deepEqual(
        at('commit.scopeVocab')?.path,
        ['commit', 'scopeVocab'],
        'an array is one leaf'
      );
      assert.ok(
        !run.stdout.includes('pnpm check'),
        'the explanation dumps no values'
      );
    });

    test('names the layer whose default selected the profile', () => {
      const box = open('with-profiles.json');
      writeLocal(box, { defaultProfile: 'unattended' });
      const explain = (env: Record<string, string> = {}) =>
        JSON.parse(resolve(box, env, box.resolver, ['--explain']).stdout) as {
          profile: string | null;
          selectedBy: string | null;
          keys: { path: string[]; layer: string }[];
        };
      const local = explain();
      assert.equal(local.profile, 'unattended');
      assert.equal(local.selectedBy, 'local');
      assert.equal(
        local.keys.find((k) => k.path.join('.') === 'attended')?.layer,
        'repo',
        'the value itself is the committed one'
      );

      writeLocal(box, {});
      writeGlobal(box, { defaultProfile: 'audit' });
      assert.equal(explain().selectedBy, 'global');
      assert.equal(
        explain({ TITUSKIRCH_SKILLS_PROFILE: 'unattended' }).selectedBy,
        'env'
      );

      writeGlobal(box, { defaultProfile: 'gone' });
      const fallback = explain();
      assert.equal(fallback.profile, null);
      assert.equal(
        fallback.selectedBy,
        null,
        'a default that fell back selected nothing'
      );
    });

    test('normal output stays the resolved config', () => {
      const box = open('minimal.json');
      writeLocal(box, { attended: false });
      assert.deepEqual(parse(resolve(box).stdout), {
        language: 'de',
        attended: false
      });
    });
  });

  test('a linked worktree reads the main worktree’s local file and its own committed config', () => {
    const box = open('minimal.json');
    execFileSync('git', ['add', '.tituskirch-skills.json'], { cwd: box.repo });
    execFileSync(
      'git',
      ['-c', 'user.name=t', '-c', 'user.email=t@t', 'commit', '-qm', 'init'],
      { cwd: box.repo }
    );
    const linked = join(box.repo, '..', 'linked');
    execFileSync('git', ['worktree', 'add', '-q', linked], { cwd: box.repo });
    writeFileSync(
      join(linked, '.tituskirch-skills.json'),
      JSON.stringify({ language: 'fr' })
    );
    writeLocal(box, { attended: false });
    writeLocal(box, { attended: true, work: { concurrency: 9 } }, linked);

    const run = spawnSync('sh', [box.resolver], {
      cwd: linked,
      encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '', XDG_CONFIG_HOME: box.xdg }
    });
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), {
      language: 'fr',
      attended: false
    });
  });
});

describe('a committed revision read from a copy', () => {
  // A skill checking an approval resolves the committed file, written out to a temporary copy.
  test('--repo keeps the clone’s private layers and profile selection', () => {
    const box = open('with-profiles.json');
    writeFileSync(
      join(box.repo, '.tituskirch-skills.local.json'),
      JSON.stringify({ defaultProfile: 'unattended' })
    );
    const copy = join(box.xdg, '..', 'committed.json');
    writeFileSync(
      copy,
      readFileSync(join(box.repo, '.tituskirch-skills.json'), 'utf8')
    );

    const bare = resolve(box, {}, box.resolver, [copy]);
    assert.equal(bare.status, 0, bare.stderr);
    assert.ok(!('attended' in parse(bare.stdout)), 'a copy alone has no clone');

    const run = resolve(box, {}, box.resolver, ['--repo', box.repo, copy]);
    assert.equal(run.status, 0, run.stderr);
    assert.equal(parse(run.stdout).attended, false);

    const explained = resolve(box, {}, box.resolver, [
      '--explain',
      '--repo',
      box.repo,
      copy
    ]);
    assert.equal(JSON.parse(explained.stdout).selectedBy, 'local');
  });

  test('--repo without a directory is a usage error', () => {
    const box = open('minimal.json');
    const run = resolve(box, {}, box.resolver, ['--repo']);
    assert.equal(run.status, 2);
    assert.equal(run.stdout, '');
  });
});

// The resolver cannot read the schema — it ships alone inside each skill — so it carries the
// designation as a literal. The two are one list, held equal here.
describe('the private-layer designation is the schema’s', () => {
  type Node = {
    properties?: Record<string, Node>;
    $ref?: string;
    allOf?: Node[];
    oneOf?: Node[];
    'x-privateLayer'?: boolean;
  };
  const schema = JSON.parse(
    readFileSync(join(ROOT, 'tituskirch-skills.schema.json'), 'utf8')
  ) as Node & { $defs: Record<string, Node> };
  const marked = (node: Node, path: string[], seen: Set<Node>): string[][] => {
    if (seen.has(node)) return [];
    seen.add(node);
    const own = node['x-privateLayer'] ? [path] : [];
    const target = node.$ref
      ? [schema.$defs[node.$ref.replace('#/$defs/', '')] as Node]
      : [];
    const branches = [...(node.allOf ?? []), ...(node.oneOf ?? []), ...target];
    const children = Object.entries(node.properties ?? {})
      .filter(([key]) => !(path.length === 0 && key === 'profiles'))
      .flatMap(([key, child]) => marked(child, [...path, key], new Set(seen)));
    return [
      ...own,
      ...children,
      ...branches.flatMap((b) => marked(b, path, seen))
    ];
  };

  test('PRIVATE_KEYS in the resolver lists exactly the keys the schema marks', () => {
    const script = readFileSync(
      join(ROOT, 'scripts', 'resolve-config.sh'),
      'utf8'
    );
    const literal = /^PRIVATE_KEYS='(.*)'$/m.exec(script)?.[1];
    assert.ok(literal, 'the resolver carries no PRIVATE_KEYS literal');
    const key = (p: string[]) => p.join('.');
    const fromSchema = [
      ...new Set(marked(schema, [], new Set()).map(key))
    ].sort();
    assert.deepEqual(
      (JSON.parse(literal) as string[][]).map(key).sort(),
      fromSchema
    );
    assert.ok(fromSchema.length > 0, 'the schema marks some key');
  });
});

describe('the config block describes the private layers the resolver reads', () => {
  const block = readFileSync(join(ROOT, 'scripts', 'config-block.md'), 'utf8');

  test('the global path it names is the one read', () => {
    assert.match(
      block,
      /`\$XDG_CONFIG_HOME\/tituskirch-skills\/config\.json` \(else `~\/\.config\/tituskirch-skills\/config\.json`\)/
    );
    const box = open('minimal.json');
    const home = join(box.xdg, 'home');
    mkdirSync(join(home, '.config', 'tituskirch-skills'), { recursive: true });
    writeFileSync(
      join(home, '.config', 'tituskirch-skills', 'config.json'),
      '{"attended":false}'
    );
    const env = { HOME: home, XDG_CONFIG_HOME: '' };
    assert.equal(parse(resolve(box, env).stdout).attended, false);
  });

  test('the refusal exit it names is the one an unmarked private key produces', () => {
    assert.match(block, /refused a private layer with exit `13`/);
    const box = open('minimal.json');
    writeFileSync(
      join(box.repo, '.tituskirch-skills.local.json'),
      '{"verify":"true"}'
    );
    assert.equal(resolve(box).status, 13);
  });

  test('the selection order it states is the one applied', () => {
    assert.match(
      block,
      /then to the repo-local file's `defaultProfile`, then to the global file's/
    );
    assert.match(block, /the selected profile is applied once, last/);
  });

  test('the explanation it names prints layers, not values', () => {
    assert.match(block, /resolve-config\.sh" --explain` prints, per leaf key/);
    const box = open('minimal.json');
    const run = resolve(box, {}, box.resolver, ['--explain']);
    assert.equal(run.status, 0, run.stderr);
    assert.deepEqual(JSON.parse(run.stdout), {
      profile: null,
      selectedBy: null,
      keys: [{ path: ['language'], layer: 'repo', profile: null }]
    });
  });
});
