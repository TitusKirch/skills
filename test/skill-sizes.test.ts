// The size budget, run through the generator the way `pnpm skills:check` and
// `pnpm skills:sync` run it, against the registry fixture.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import {
  mkdirSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { dirname, join } from 'node:path';
import { landRegistry, registry, type Registry } from './helpers.ts';
import { authenticateSizeApprovals } from '../scripts/skill-size-baseline.ts';
import { main } from '../scripts/gen-skills.ts';
import { configConsumers } from '../scripts/shared-config-pilot.ts';

interface Sizes {
  aboveLimit: Record<string, number>;
  blocks: Record<string, number>;
  skills: Record<string, { skillMd: number; markdown: number }>;
}

const totalOf = (sizes: Sizes) =>
  [
    ...Object.values(sizes.blocks),
    ...Object.values(sizes.skills).map((s) => s.markdown)
  ].reduce((sum, size) => sum + size, 0);

const boxes: Registry[] = [];
after(() => boxes.forEach((b) => b.cleanup()));

/** A fixture tree whose sizes are recorded and whose check is green. */
const settled = () => {
  const box = registry();
  boxes.push(box);
  assert.equal(main(['--write'], box.root).code, 0);
  landRegistry(box.root);
  const file = join(box.root, 'scripts', 'skill-sizes.json');
  return {
    root: box.root,
    git: (...args: string[]) =>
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
        { cwd: box.root, encoding: 'utf8' }
      ).trim(),
    land: () => landRegistry(box.root),
    check: () => main(['--check'], box.root),
    sync: () => main(['--write'], box.root),
    put: (path: string, text: string) => {
      mkdirSync(dirname(join(box.root, path)), { recursive: true });
      writeFileSync(join(box.root, path), text);
    },
    read: (path: string) => readFileSync(join(box.root, path), 'utf8'),
    drop: (path: string) =>
      rmSync(join(box.root, path), { recursive: true, force: true }),
    sizes: () => JSON.parse(readFileSync(file, 'utf8')) as Sizes,
    edit: (change: (sizes: Sizes) => void) => {
      const sizes = JSON.parse(readFileSync(file, 'utf8')) as Sizes;
      change(sizes);
      writeFileSync(file, `${JSON.stringify(sizes, null, 2)}\n`);
    }
  };
};

function beforeManifests(padding = 0) {
  const box = settled();
  for (const path of Object.keys(box.sizes().skills))
    box.drop('skills/' + path);
  const folder = 'skills/repo/tiny';
  const skill = '---\nname: tiny\ndescription: Fixture skill.\n---\n';
  box.put(folder + '/SKILL.md', skill);
  box.put(folder + '/templates/data.txt', 'ü—');
  box.put(folder + '/evals/case.md', 'excluded');
  assert.equal(box.sync().code, 0);
  box.land();
  const current = box.git('rev-parse', 'HEAD');
  const old = box.sizes();
  for (const name of ['journey', 'outcome', 'docs-url', 'records']) {
    box.drop(`scripts/${name}-block.md`);
    delete old.blocks[`${name}-block.md`];
  }
  for (const name of [
    'skill-dependencies',
    'shared-config-pilot',
    'shared-work-helpers'
  ])
    box.drop(`scripts/${name}.ts`);
  box.drop(folder + '/dependencies.tsv');
  if (padding) {
    box.put(folder + '/REFERENCE.md', 'x'.repeat(padding));
    old.skills['repo/tiny']!.markdown += padding;
  }
  box.put(
    'scripts/skill-sizes.json',
    JSON.stringify({ ...old, total: totalOf(old) })
  );
  box.land();
  const legacy = box.git('rev-parse', 'HEAD');
  const restoreCurrent = () =>
    box.git('restore', '--source=' + current, '--staged', '--worktree', '.');
  restoreCurrent();
  return { box, folder, skill, legacy, restoreCurrent };
}

describe('installed suite bytes drive aggregate enforcement', () => {
  test('a pre-manifest catalog charges its whole payload in both comparisons', () => {
    const { box, folder, skill, legacy, restoreCurrent } = beforeManifests();
    const report = main(['--size-report'], box.root);
    assert.match(report.stderr, /standalone suite installs/);
    const { standalone, shared } = JSON.parse(report.stdout).suites;
    for (const suite of [standalone, shared]) {
      assert.equal(suite.before, Buffer.byteLength(skill) + 5);
      assert.equal(suite.single.before.tiny, suite.before);
      assert.ok(suite.after > suite.before);
    }
    assert.equal(report.code, 1);

    // Incomplete newer layouts must not silently revert to raw files.
    box.git('restore', '--source=' + legacy, '--staged', '--worktree', '.');
    box.put(folder + '/dependencies.tsv', 'skill\ttiny\n');
    box.land();
    restoreCurrent();
    assert.match(box.check().stderr, /inconsistent legacy catalog/);
  });

  test('the suite budget charges text moved into a shipped runtime file', () => {
    const box = settled();
    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(100));
    box.sync();
    box.land();

    box.drop('skills/repo/alpha/REFERENCE.md');
    box.put('skills/repo/alpha/templates/payload.txt', 'x'.repeat(110));
    box.sync();

    assert.match(box.check().stderr, /standalone.*10 bytes over/);
  });

  test('a 1,000-byte installation can shrink to 980 while source Markdown grows', () => {
    const box = settled();
    for (const path of ['repo/alpha', 'repo/beta', 'work/gamma'])
      box.drop(`skills/${path}`);
    const tiny = 'skills/repo/tiny';
    box.put(
      `${tiny}/SKILL.md`,
      '---\nname: tiny\ndescription: Fixture skill.\n---\n'
    );
    assert.equal(box.sync().code, 0);
    box.land();
    const report = () =>
      JSON.parse(main(['--size-report'], box.root).stdout).suites;
    const overhead = report().standalone.before;
    box.put(`${tiny}/templates/data.txt`, 'x'.repeat(1000 - overhead));
    box.land();
    const before = totalOf(box.sizes());

    box.put(`${tiny}/templates/data.txt`, 'x'.repeat(975 - overhead));
    box.put(`${tiny}/DESIGN.md`, 'ü—');
    box.put(`${tiny}/evals/case.md`, 'x'.repeat(500));
    assert.match(box.check().stderr, /out of sync: scripts\/skill-sizes\.json/);
    assert.equal(box.sync().code, 0);
    assert.equal(totalOf(box.sizes()), before + 5);
    assert.equal(box.check().code, 0);
    const { standalone } = report();
    assert.equal(standalone.before, 1000);
    assert.equal(standalone.after, 980);
    assert.deepEqual(
      standalone.files.map(
        ({ file, delta }: { file: string; delta: number }) => [file, delta]
      ),
      [
        ['tiny/DESIGN.md', 5],
        ['tiny/templates/data.txt', -25]
      ]
    );
  });

  test('links count a second installed copy and broken links stop the gate', () => {
    const box = settled();
    const prefix = 'skills/repo/alpha/templates';
    box.put(`${prefix}/data.txt`, 'abc');
    box.put(`${prefix}/copy.txt`, 'abc');
    box.land();
    box.drop(`${prefix}/copy.txt`);
    symlinkSync('data.txt', join(box.root, prefix, 'copy.txt'));
    assert.equal(box.check().code, 0);

    box.drop(`${prefix}/data.txt`);
    assert.match(box.check().stderr, /copy\.txt/);
  });

  test('shipped .markdown growth is recorded automatically and still needs bytes', () => {
    const box = settled();
    const total = totalOf(box.sizes());
    box.put('skills/repo/alpha/templates/how-to.markdown', 'x'.repeat(50));
    assert.equal(box.sync().code, 0);
    assert.equal(totalOf(box.sizes()), total + 50);
    assert.match(box.check().stderr, /standalone.*50 bytes over/);
  });

  test('suite budgets cannot offset each other and a shared dependency installs one core', () => {
    const box = settled();
    const previousExporter = readFileSync(
      new URL('../scripts/shared-config-pilot.ts', import.meta.url),
      'utf8'
    )
      .replace('export const configConsumers', 'const configConsumers')
      .replace(
        'export const configCore = coreName;',
        "const configCore = 'historical-skills-core';"
      )
      .replace(
        'mkdirSync(provider);',
        "mkdirSync(provider); writeFileSync(join(provider, 'old-release.txt'), 'abc');"
      );
    box.put('scripts/shared-config-pilot.ts', previousExporter);
    const block = 'scripts/config-block.md';
    box.put(
      block,
      box.read(block) +
        '\n# Resolve all keys as JSON.\nsh "$skill/templates/resolve-config.sh"\n\n### Attended or not\n'
    );
    for (const path of [
      'repo/atomic-commit',
      'work/issue',
      'repo/triage-security',
      'docs/write-docs'
    ]) {
      const name = path.split('/')[1];
      box.put(
        `skills/${path}/SKILL.md`,
        `---\nname: ${name}\ndescription: Fixture skill.\n---\n`
      );
      const required =
        name === 'issue' ? '**Required** `atomic-commit`\n\n' : '';
      box.put(
        `skills/${path}/REFERENCE.md`,
        `${required}## Config\n\n<skills-config>\n\nold\n\n</skills-config>\n`
      );
    }
    const asset = 'skills/repo/alpha/templates/offset.txt';
    const resolver = 'scripts/resolve-config.sh';
    const original = box.read(resolver) + 'x'.repeat(2048);
    box.put(resolver, original + 'x'.repeat(12));
    box.put(asset, 'x'.repeat(100));
    assert.equal(box.sync().code, 0);
    box.land();

    box.put(resolver, original);
    box.put(asset, 'x'.repeat(172));
    assert.equal(box.sync().code, 0);
    const report = main(['--size-report'], box.root);
    const { standalone, shared } = JSON.parse(report.stdout).suites;
    assert.equal(standalone.delta, 0);
    assert.equal(shared.delta, 33);
    assert.match(report.stderr, /shared.*33 bytes over/);
    assert.doesNotMatch(report.stderr, /standalone.*over/);
    assert.deepEqual(
      shared.files
        .filter(({ file }: { file: string }) =>
          file.endsWith('resolve-config.sh')
        )
        .map(({ file }: { file: string }) => file),
      [
        'alpha/templates/resolve-config.sh',
        'gamma/templates/resolve-config.sh',
        'historical-skills-core/resolve-config.sh',
        'tituskirch-skills-core/resolve-config.sh'
      ]
    );
    assert.equal(shared.single.after.issue - shared.single.before.issue, -15);

    const index = configConsumers.indexOf('write-docs');
    configConsumers.splice(index, 1);
    try {
      const withStandaloneConsumer = main(['--size-report'], box.root);
      const changed = JSON.parse(withStandaloneConsumer.stdout).suites.shared;
      assert.equal(changed.before, shared.before);
      assert.ok(changed.after > shared.after);
      assert.match(withStandaloneConsumer.stderr, /shared.*bytes over/);
    } finally {
      configConsumers.splice(index, 0, 'write-docs');
    }
  });

  test('a trusted target missing a required dependency row cannot set the budget', () => {
    const box = settled();
    const path = 'skills/work/gamma/dependencies.tsv';
    box.put('skills/work/gamma/REFERENCE.md', '**Required** `alpha`\n');
    assert.equal(box.sync().code, 0);
    box.land();
    assert.equal(box.check().code, 0);

    const original = box.read(path);
    const incomplete = original.replace('required\talpha\n', '');
    assert.notEqual(incomplete, original);
    box.put(path, incomplete);
    box.land();
    const target = box.git('rev-parse', 'HEAD');
    box.put(path, original);

    const check = box.check();
    assert.equal(check.code, 1);
    assert.match(
      check.stderr,
      new RegExp(
        `Cannot reconstruct installed skill payload at ${target}.*${path}`
      )
    );
  });

  test('a target whose plugin catalog names an installable core still sets the budget', () => {
    const box = settled();
    const core = 'cores/tituskirch-skills-core';
    box.put(`${core}/capabilities.tsv`, 'resolve-config\tresolve-config.sh\n');
    box.put(`${core}/resolve-config.sh`, box.read('scripts/resolve-config.sh'));
    box.put(
      `${core}/SKILL.md`,
      '---\nname: tituskirch-skills-core\ndescription: Fixture core.\n---\n'
    );
    assert.equal(box.sync().code, 0);
    box.land();
    const manifest = '.claude-plugin/plugin.json';
    assert.ok(JSON.parse(box.read(manifest)).skills.includes(`./${core}`));
    const check = box.check();
    assert.equal(check.code, 0, check.stderr);
  });

  test('an integrated cut lowers the next installed budget', () => {
    const box = settled();
    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(50));
    box.sync();
    box.land();
    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(20));
    assert.equal(box.sync().code, 0);
    assert.equal(box.check().code, 0);
    box.land();

    box.put('skills/repo/alpha/REFERENCE.md', 'x'.repeat(21));
    box.sync();
    assert.match(box.check().stderr, /1 bytes over/);
  });

  test('growth requires authenticated evidence for each suite and exact candidate tree', () => {
    const box = settled();
    const baseline = box.git('rev-parse', 'HEAD');
    box.put('skills/repo/alpha/REFERENCE.md', 'x');
    box.sync();
    box.git('add', '.');
    const tree = box.git('write-tree');
    const grant = (scope: string) =>
      `Skill-Size-Approval: #42 ${baseline} ${tree} ${scope} +1`;
    const trailer = (scope: string, id: number) => `${grant(scope)} ${id}`;
    box.git('commit', '-qm', 'Grow alpha', '-m', trailer('standalone', 123));
    const proposal = box.git('rev-parse', 'HEAD');
    assert.match(box.check().stderr, /standalone.*1 bytes over/);

    box.git('switch', '--detach', '-q', baseline);
    box.git(
      'commit',
      '--allow-empty',
      '-qm',
      'Approve one byte',
      '-m',
      trailer('standalone', 123) + '\n' + trailer('shared', 124)
    );
    const target = box.git('rev-parse', 'HEAD');
    box.git('update-ref', 'refs/remotes/origin/dev', target);
    box.git('cherry-pick', proposal);

    const url = 'https://api.github.com/repos/TitusKirch/skills/issues';
    const comment = (id: number, scope: string) => ({
      id,
      body: grant(scope),
      issue_url: `${url}/42`,
      html_url: `https://github.com/TitusKirch/skills/issues/42#issuecomment-${id}`,
      user: { type: 'User' },
      author_association: 'OWNER',
      performed_via_github_app: null,
      created_at: '2026-12-20T01:00:00Z',
      updated_at: '2026-12-20T01:00:00Z'
    });
    const good = comment(123, 'standalone');
    for (const invalid of [
      null,
      { ...good, issue_url: `${url}/702` },
      { ...good, author_association: 'CONTRIBUTOR' },
      { ...good, body: good.body.replace('+1', '+2') },
      { ...good, updated_at: '2026-12-20T02:00:00Z' }
    ]) {
      assert.throws(
        () => authenticateSizeApprovals(box.root, target, () => invalid),
        /Could not authenticate/
      );
    }
    const evidence = authenticateSizeApprovals(
      box.root,
      target,
      (requestedUrl) =>
        requestedUrl === `${url}/comments/123` ? good : comment(124, 'shared')
    );
    const path = join(dirname(box.root), 'evidence.json');
    const check = () =>
      main(['--check'], box.root, { SKILL_SIZE_EVIDENCE: path });
    writeFileSync(path, JSON.stringify(evidence));
    assert.match(box.check().stderr, /standalone.*1 bytes over/);
    assert.equal(check().stderr, '');

    writeFileSync(
      path,
      JSON.stringify({ ...evidence, grants: evidence.grants.slice(0, 1) })
    );
    assert.match(check().stderr, /does not bind target/);
    writeFileSync(path, JSON.stringify(evidence));
    box.put('skills/repo/alpha/REFERENCE.md', 'y');
    assert.match(check().stderr, /does not bind target/);
    box.git('add', '.');
    box.git('commit', '-qm', 'Change the approved tree');
    assert.match(check().stderr, /Invalid skill size grant/);
  });
});

describe('the integration candidate is measured against its trusted predecessor', () => {
  const setTarget = (
    box: ReturnType<typeof settled>,
    branch: string,
    sha: string
  ) => {
    box.git('update-ref', `refs/remotes/origin/${branch}`, sha);
  };

  const eventCheck = (
    box: ReturnType<typeof settled>,
    name: string,
    event: object,
    head = box.git('rev-parse', 'HEAD'),
    ref?: string
  ) => {
    const path = join(dirname(box.root), 'event.json');
    writeFileSync(path, JSON.stringify(event));
    return main(['--check'], box.root, {
      GITHUB_ACTIONS: 'true',
      GITHUB_EVENT_NAME: name,
      GITHUB_EVENT_PATH: path,
      GITHUB_REF: ref,
      GITHUB_SHA: head
    });
  };

  test('promotion keeps both original limits and requires unambiguous export history', () => {
    const { box, legacy } = beforeManifests();
    setTarget(box, 'main', legacy);
    box.land();
    const check = () =>
      main(['--check'], box.root, { SKILL_SIZE_TARGET: 'main' });
    const marker = 'scripts/installed-skill-sizes.ts';
    assert.match(check().stderr, /missing or ambiguous introduction/);

    box.put(marker, '// Introduce the two installed budgets.\n');
    box.land();
    box.put('extra.txt', 'No installation changes.');
    box.land();
    const result = check();
    assert.match(result.stderr, /regular installation is 11 bytes over/);
    assert.match(result.stderr, /source measurements are \d+ bytes over/);

    box.drop(marker);
    box.land();
    box.put(marker, '// Introduce the budgets a second time.\n');
    box.land();
    box.put('extra.txt', 'A new candidate.');
    box.land();
    assert.match(check().stderr, /missing or ambiguous introduction/);
  });

  test('the first promotion charges the regular catalog and both subsequent exports separately', () => {
    const { box, folder, legacy } = beforeManifests(1000);
    setTarget(box, 'main', legacy);
    const asset = folder + '/templates/data.txt';
    box.put(asset, 'a'.repeat(50));
    box.land();
    const first = box.git('rev-parse', 'HEAD');
    box.put(
      'scripts/installed-skill-sizes.ts',
      '// Introduce the two installed budgets.\n'
    );
    box.land();
    const activation = box.git('rev-parse', 'HEAD');
    box.put(asset, 'a'.repeat(40));
    box.land();
    const prior = box.git('rev-parse', 'HEAD');
    box.put(asset, 'a'.repeat(39));
    const smaller = main(['--check'], box.root, { SKILL_SIZE_TARGET: 'main' });
    assert.equal(smaller.code, 0, smaller.stderr);
    box.put(asset, 'a'.repeat(41));
    const report = main(['--size-report'], box.root, {
      SKILL_SIZE_TARGET: 'main'
    });
    assert.match(report.stderr, /standalone.*1 bytes over/);
    assert.match(report.stderr, /shared.*1 bytes over/);
    const { target, migration } = JSON.parse(report.stdout);
    assert.equal(target, legacy);
    // The 1,000-byte guide and 5-byte asset give way to a 41-byte asset
    // and an 11-byte "skill\ttiny\n" declaration.
    assert.equal(migration.regular.delta, -953);
    assert.deepEqual(migration.revisions, [first, activation, prior]);

    // Publishing the new head must not turn it into its own allowance.
    box.land();
    const head = box.git('rev-parse', 'HEAD');
    const local = () =>
      main(['--check'], box.root, { SKILL_SIZE_TARGET: 'main' });
    const clean = local();
    assert.match(clean.stderr, /standalone.*1 bytes over/);
    box.put('notes.txt', 'Local notes outside the installation.');
    const withNotes = local();
    box.drop('notes.txt');
    box.put('scripts/notes.txt', 'New file beside the checker.');
    assert.deepEqual(local(), clean);
    box.drop('scripts/notes.txt');
    box.git('switch', '--detach', '-q', legacy);
    box.git('merge', '--no-ff', '--no-edit', head);
    const repo = { id: 42 };
    const event = {
      pull_request: {
        base: { ref: 'main', sha: legacy, repo },
        head: { ref: 'dev', sha: head, repo }
      }
    };
    const ci = eventCheck(box, 'pull_request', event);
    assert.match(ci.stderr, /standalone.*1 bytes over/);
    assert.match(ci.stderr, /shared.*1 bytes over/);
    assert.deepEqual(local(), ci);
    assert.deepEqual(withNotes, clean);
    event.pull_request.head.repo = { id: 43 };
    assert.match(
      eventCheck(box, 'pull_request', event).stderr,
      /requires a same-repository dev promotion/
    );
    event.pull_request.head.repo = repo;
    setTarget(box, 'dev', prior);
    assert.match(
      eventCheck(box, 'pull_request', event).stderr,
      /not in the fetched history/
    );
  });

  test('a larger dev predecessor cannot loosen the initial export limit', () => {
    const { box, folder, legacy } = beforeManifests(1000);
    setTarget(box, 'main', legacy);
    box.land();
    box.put('scripts/installed-skill-sizes.ts', '// Installed sizes.\n');
    box.land();
    box.put(folder + '/templates/data.txt', 'a'.repeat(100));
    box.land();
    box.put(folder + '/templates/data.txt', 'a'.repeat(6));
    const result = main(['--check'], box.root, { SKILL_SIZE_TARGET: 'main' });
    assert.match(result.stderr, /standalone.*1 bytes over/);
    assert.match(result.stderr, /shared.*1 bytes over/);
  });

  test('two individually green edits can overrun the budget on the merge group', () => {
    const { box, predecessor, topics } = competingCuts();
    setTarget(box, 'dev', predecessor);
    box.git('switch', '--detach', '-q', predecessor);
    for (const topic of topics) box.git('merge', '--no-ff', '--no-edit', topic);
    const head = box.git('rev-parse', 'HEAD');
    const ref = 'refs/heads/gh-readonly-queue/dev/pr-2-example';
    const result = eventCheck(
      box,
      'merge_group',
      {
        action: 'checks_requested',
        merge_group: {
          base_ref: 'refs/heads/dev',
          base_sha: predecessor,
          head_ref: ref,
          head_sha: head
        }
      },
      head,
      ref
    );
    assert.equal(result.code, 1);
    assert.match(result.stderr, /standalone.*1 bytes over/);
  });

  const competingCuts = () => {
    const box = settled();
    box.put('skills/work/gamma/REFERENCE.md', 'xy');
    box.edit((ledger) => {
      ledger.skills['work/gamma']!.markdown += 2;
    });
    box.land();
    const predecessor = box.git('rev-parse', 'HEAD');
    const makeTopic = (skill: 'alpha' | 'beta') => {
      box.git('switch', '--detach', '-q', predecessor);
      box.put('skills/work/gamma/REFERENCE.md', 'x');
      box.put(`skills/repo/${skill}/REFERENCE.md`, 'x');
      box.edit((ledger) => {
        ledger.skills['work/gamma']!.markdown -= 1;
        ledger.skills[`repo/${skill}`]!.markdown += 1;
      });
      assert.equal(box.check().stderr, '');
      box.git('add', '.');
      box.git('commit', '-qm', `Spend the cut in ${skill}`);
      return box.git('rev-parse', 'HEAD');
    };
    return {
      box,
      predecessor,
      topics: [makeTopic('alpha'), makeTopic('beta')] as const
    };
  };

  test('both merge orders catch two changes spending the same cut', () => {
    const { box, predecessor, topics } = competingCuts();
    for (const [base, head] of [topics, [...topics].reverse()]) {
      setTarget(box, 'dev', base!);
      box.git('switch', '--detach', '-q', base!);
      box.git('merge', '--no-ff', '--no-edit', head!);
      const event = {
        pull_request: {
          base: { ref: 'dev', sha: predecessor },
          head: { sha: head }
        }
      };
      assert.match(
        eventCheck(box, 'pull_request', event).stderr,
        /1 bytes over/
      );
      assert.match(
        eventCheck(box, 'pull_request', event, head).stderr,
        /does not match the GitHub candidate/
      );
    }
  });

  test('merge groups use the event base and reject double-spending an earlier cut', () => {
    const {
      box,
      topics: [base, head]
    } = competingCuts();
    setTarget(box, 'dev', base);
    box.git('switch', '--detach', '-q', base);
    box.git('merge', '--no-ff', '--no-edit', head);
    const candidate = box.git('rev-parse', 'HEAD');
    const ref = 'refs/heads/gh-readonly-queue/dev/pr-2-example';
    const group = {
      base_ref: 'refs/heads/dev',
      base_sha: base,
      head_ref: ref,
      head_sha: candidate
    };
    const check = (merge_group: typeof group, workflowRef = ref) =>
      eventCheck(
        box,
        'merge_group',
        { action: 'checks_requested', merge_group },
        candidate,
        workflowRef
      );
    assert.match(check(group).stderr, /standalone.*1 bytes over/);
    assert.match(
      check({ ...group, base_sha: head }).stderr,
      /not in the fetched history/
    );
    for (const invalid of [
      { ...group, head_sha: head },
      { ...group, base_sha: candidate },
      { ...group, base_ref: 'refs/heads/main' },
      { ...group, head_ref: 'refs/heads/dev' }
    ])
      assert.match(check(invalid).stderr, /invalid dev merge group endpoints/);
    assert.match(
      check(group, 'refs/heads/dev').stderr,
      /invalid dev merge group endpoints/
    );
  });

  test('moving main during a run keeps the checked-out promotion baseline', () => {
    const {
      box,
      predecessor,
      topics: [base, head]
    } = competingCuts();
    box.git('switch', '--detach', '-q', predecessor);
    box.git('merge', '--no-ff', '--no-edit', head);
    setTarget(box, 'main', predecessor);
    const event = {
      pull_request: {
        base: { ref: 'main', sha: predecessor },
        head: { sha: head }
      }
    };
    assert.equal(eventCheck(box, 'pull_request', event).code, 0);

    const tip = box.git(
      'commit-tree',
      `${base}^{tree}`,
      '-p',
      base,
      '-m',
      'Advance main'
    );
    setTarget(box, 'main', tip);
    assert.equal(eventCheck(box, 'pull_request', event).stderr, '');

    box.git('switch', '--detach', '-q', base);
    box.git('merge', '--no-ff', '--no-edit', head);
    assert.match(eventCheck(box, 'pull_request', event).stderr, /1 bytes over/);
  });

  test('a foreign target parent is rejected even when it matches the event base', () => {
    const {
      box,
      predecessor,
      topics: [foreign, head]
    } = competingCuts();
    setTarget(box, 'dev', predecessor);
    box.git('switch', '--detach', '-q', foreign);
    box.git('merge', '--no-ff', '--no-edit', head);
    assert.match(
      eventCheck(box, 'pull_request', {
        pull_request: {
          base: { ref: 'dev', sha: foreign },
          head: { sha: head }
        }
      }).stderr,
      /target .* is not in the fetched history of refs\/remotes\/origin\/dev/
    );
  });

  test('a dev stack layer verifies its immediate parent and uses the trusted trunk ledger', () => {
    const box = settled();
    const trunk = box.git('rev-parse', 'HEAD');
    setTarget(box, 'dev', trunk);
    box.git('switch', '-qc', 'lower-layer', trunk);
    box.put('skills/work/gamma/REFERENCE.md', 'x');
    assert.equal(box.sync().code, 0);
    box.git('add', '.');
    box.git('commit', '-qm', 'Unapproved growth from the lower layer');
    const parent = box.git('rev-parse', 'HEAD');
    setTarget(box, 'lower-layer', parent);
    box.git('switch', '--detach', '-q', parent);
    box.put('notes', 'An independent change in the upper layer');
    box.git('add', '.');
    box.git('commit', '-qm', 'Upper layer');
    const head = box.git('rev-parse', 'HEAD');
    box.git('switch', '--detach', '-q', parent);
    box.git('merge', '--no-ff', '--no-edit', head);
    const event = {
      pull_request: {
        base: { ref: 'lower-layer', sha: parent },
        head: { sha: head },
        stack: { base: { ref: 'dev', sha: trunk } }
      }
    };
    assert.match(
      eventCheck(box, 'pull_request', event).stderr,
      /standalone.*1 bytes over/
    );
    setTarget(box, 'lower-layer', trunk);
    assert.match(
      eventCheck(box, 'pull_request', event).stderr,
      /is not in the fetched history of refs\/remotes\/origin\/lower-layer/
    );
  });

  test('an unverifiable target branch fails closed', () => {
    const {
      box,
      predecessor,
      topics: [head]
    } = competingCuts();
    setTarget(box, 'main', predecessor);
    box.git('switch', '--detach', '-q', predecessor);
    box.git('merge', '--no-ff', '--no-edit', head);
    const event = {
      pull_request: {
        base: { ref: 'main', sha: predecessor },
        head: { sha: head }
      }
    };
    box.git('update-ref', '-d', 'refs/remotes/origin/main');
    assert.match(
      eventCheck(box, 'pull_request', event).stderr,
      /Cannot verify skill size baseline.*refs\/remotes\/origin\/main/s
    );
  });

  test('independent cuts pass when main advances before the candidate is built', () => {
    const box = settled();
    const skills = ['alpha', 'beta'] as const;
    for (const skill of skills) {
      box.put(`skills/repo/${skill}/REFERENCE.md`, 'xx');
      box.edit((ledger) => {
        ledger.skills[`repo/${skill}`]!.markdown += 2;
      });
    }
    box.land();
    const predecessor = box.git('rev-parse', 'HEAD');
    const topics = skills.map((skill) => {
      box.git('switch', '--detach', '-q', predecessor);
      box.put(`skills/repo/${skill}/REFERENCE.md`, 'x');
      assert.equal(box.sync().stderr, '');
      box.git('add', '.');
      box.git('commit', '-qm', `Cut one byte in ${skill}`);
      return box.git('rev-parse', 'HEAD');
    });
    for (const [base, head] of [topics, [...topics].reverse()]) {
      setTarget(box, 'main', base!);
      box.git('switch', '--detach', '-q', base!);
      box.git('merge', '--no-ff', '--no-edit', head!);
      const event = {
        pull_request: {
          base: { ref: 'main', sha: predecessor },
          head: { sha: head }
        }
      };
      assert.equal(eventCheck(box, 'pull_request', event).stderr, '');
    }
  });

  test('compatible group candidates pass and superseded evidence cannot verify their replacements', () => {
    const box = settled();
    for (const skill of ['alpha', 'beta']) {
      box.put(`skills/repo/${skill}/REFERENCE.md`, 'xx');
      box.edit((ledger) => {
        ledger.skills[`repo/${skill}`]!.markdown += 2;
      });
    }
    box.land();
    const base = box.git('rev-parse', 'HEAD');
    const eventFor = (sha: string, n: number) => ({
      action: 'checks_requested',
      merge_group: {
        base_ref: 'refs/heads/dev',
        base_sha: base,
        head_ref: `refs/heads/gh-readonly-queue/dev/pr-${n}-example`,
        head_sha: sha
      }
    });
    const verify = (
      event: ReturnType<typeof eventFor>,
      head = event.merge_group.head_sha
    ) =>
      eventCheck(box, 'merge_group', event, head, event.merge_group.head_ref);

    box.put('skills/repo/alpha/REFERENCE.md', 'x');
    assert.equal(box.sync().stderr, '');
    box.git('add', '.');
    box.git('commit', '-qm', 'Cut alpha');
    const first = eventFor(box.git('rev-parse', 'HEAD'), 1);
    assert.equal(verify(first).code, 0);

    box.put('skills/repo/beta/REFERENCE.md', 'x');
    assert.equal(box.sync().stderr, '');
    box.git('add', '.');
    box.git('commit', '-qm', 'Cut beta');
    const combined = eventFor(box.git('rev-parse', 'HEAD'), 2);
    assert.equal(verify(combined).code, 0);
    assert.match(verify(first).stderr, /does not match the GitHub candidate/);
    assert.match(
      verify(first, combined.merge_group.head_sha).stderr,
      /invalid dev merge group endpoints/
    );
    assert.match(
      verify({ ...combined, action: 'destroyed' }).stderr,
      /invalid dev merge group endpoints/
    );

    box.put('README.md', '<!-- skills:start -->\n<!-- skills:end -->\n');
    box.git('add', 'README.md');
    box.git('commit', '-qm', 'Stale generated artifact');
    assert.match(
      verify(eventFor(box.git('rev-parse', 'HEAD'), 3)).stderr,
      /README\.md/
    );
  });

  test('dev push verifies the whole push against before, even after tracking HEAD', () => {
    const box = settled();
    const before = box.git('rev-parse', 'HEAD');
    box.put('skills/repo/alpha/REFERENCE.md', 'x');
    box.edit((ledger) => {
      ledger.skills['repo/alpha']!.markdown += 1;
    });
    box.land();
    box.put('skills/repo/beta/REFERENCE.md', 'x');
    box.edit((ledger) => {
      ledger.skills['repo/beta']!.markdown += 1;
    });
    box.land();
    const after = box.git('rev-parse', 'HEAD');
    const event = { ref: 'refs/heads/dev', before, after };
    assert.match(eventCheck(box, 'push', event).stderr, /2 bytes over/);
    assert.match(
      eventCheck(box, 'push', {
        ...event,
        before: '0'.repeat(40)
      }).stderr,
      /invalid dev push endpoints/
    );
  });

  test('a missing or inconsistent trusted ledger stops sync before writing', () => {
    const box = settled();
    const path = 'scripts/skill-sizes.json';
    const pristine = box.read(path);
    box.git('update-ref', '-d', 'refs/remotes/origin/dev');
    assert.match(
      box.sync().stderr,
      /Cannot verify skill size baseline at refs\/remotes\/origin\/dev/
    );
    assert.equal(box.read(path), pristine);

    box.put(path, JSON.stringify({ ...box.sizes(), total: 0 }));
    box.land();
    const invalid = box.read(path);
    assert.match(
      box.sync().stderr,
      /legacy total 0 disagrees with recorded sum/
    );
    assert.equal(box.read(path), invalid);
  });
});

describe('a SKILL.md stays under 20,000 counted bytes', () => {
  /** alpha's SKILL.md at `size` counted bytes, its growth and the total already raised. */
  const alphaAt = (size: number) => {
    const box = settled();
    const was = box.sizes().skills['repo/alpha']!.skillMd;
    const text = box.read('skills/repo/alpha/SKILL.md');
    const to = (next: number) => {
      box.put(
        'skills/repo/alpha/SKILL.md',
        `${text.trimEnd()}\n${'x'.repeat(next - was)}`
      );
      box.edit((sizes) => {
        sizes.skills['repo/alpha'] = { skillMd: next, markdown: next };
      });
    };
    to(size);
    return { ...box, to };
  };

  for (const [path, ceiling] of [
    ['repo/merge-deps', 21_142],
    ['repo/update-deps', 24_641],
    ['work/refine-issue-queue', 26_969]
  ] as const) {
    test(`${path} retains its independent shrink-only ceiling of ${ceiling}`, () => {
      const box = settled();
      const name = path.split('/')[1];
      const prefix = `---\nname: ${name}\ndescription: Fixture skill.\n---\n`;
      const file = `skills/${path}/SKILL.md`;
      box.put(file, prefix);
      box.put('skills/repo/alpha/templates/offset.txt', 'xx');
      assert.equal(box.sync().code, 0);
      box.put(file, prefix + 'x'.repeat(ceiling - prefix.length));
      box.edit((ledger) => {
        ledger.aboveLimit[path] = ceiling;
        ledger.skills[path] = { skillMd: ceiling, markdown: ceiling };
      });
      box.land();
      assert.equal(box.check().code, 0);

      box.drop('skills/repo/alpha/templates/offset.txt');
      box.put(file, box.read(file) + 'x');
      assert.match(
        box.check().stderr,
        new RegExp(`only shrink, from ${ceiling}`)
      );
    });
  }

  test('19,999 passes and 20,000 does not, paid for or not', () => {
    const box = alphaAt(19_999);
    box.land();
    assert.equal(box.check().stderr, '');

    box.to(20_000);
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 20_000;
    });
    const run = box.check();
    assert.equal(run.code, 1);
    assert.match(
      run.stderr,
      /skills\/repo\/alpha\/SKILL\.md is 20000 counted bytes.*under 20000/
    );
  });

  test('one already above may shrink and not grow', () => {
    const box = alphaAt(21_000);
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 21_000;
    });
    box.land();
    assert.equal(box.check().stderr, '');

    box.to(21_001);
    const run = box.check();
    assert.equal(run.code, 1);
    assert.match(run.stderr, /21001 counted bytes.*only shrink.*21000/);

    box.to(20_500);
    assert.equal(box.check().code, 1);
    assert.equal(box.sync().code, 0);
    assert.equal(box.sizes().aboveLimit['repo/alpha'], 20_500);
    box.land();
    assert.equal(box.check().code, 0);
  });

  test('sync restores a ceiling record to the measured value', () => {
    const box = alphaAt(21_000);
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 21_000;
    });
    box.land();
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 20_999;
    });

    assert.match(box.check().stderr, /out of sync: scripts\/skill-sizes\.json/);
    assert.equal(box.sync().code, 0);
    assert.equal(box.sizes().aboveLimit['repo/alpha'], 21_000);
  });

  test('one that came under the limit stays under it', () => {
    const box = alphaAt(21_000);
    box.edit((sizes) => {
      sizes.aboveLimit['repo/alpha'] = 21_000;
    });
    box.land();

    box.to(19_000);
    assert.equal(box.sync().code, 0);

    assert.deepEqual(box.sizes().aboveLimit, {});
    box.to(20_000);
    assert.equal(box.check().code, 1);
  });
});
