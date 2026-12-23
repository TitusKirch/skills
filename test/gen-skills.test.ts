// The generator writes seven artifacts that twenty published skills depend on, and
// until its functions took a root rather than a module constant, none of them could be
// run anywhere but this repo — so none of them had a test. These run the real thing
// against `test/fixtures/registry`, a miniature of this repo's own shape, copied to a
// throwaway directory so a `--write` run may rewrite it.
//
// The fixture is deliberately stale, which is what makes the round trip assertable:
// `--check` has something to report, `--write` has something to fix, and a second
// `--check` proves the write landed.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import {
  mkdirSync,
  readFileSync,
  existsSync,
  writeFileSync,
  rmSync
} from 'node:fs';
import { join } from 'node:path';
import { registry, type Registry } from './helpers.ts';
import {
  main,
  paths,
  discoverSkills,
  byCategory,
  parseFrontmatter,
  deriveSummary,
  lintFrontmatter,
  assertPlacement,
  renderTable,
  parseTable,
  expectedTableTokens,
  boundaries,
  type Skill
} from '../scripts/gen-skills.ts';

const boxes: Registry[] = [];
const open = () => {
  const box = registry();
  boxes.push(box);
  return box;
};
after(() => boxes.forEach((b) => b.cleanup()));

const skill = (over: Partial<Skill> = {}): Skill => ({
  category: 'repo',
  dir: 'x',
  path: 'repo/x',
  name: 'x',
  summary: 's',
  frontmatter: {},
  ...over
});

describe('a run reports, writes, and then has nothing left to do', () => {
  test('--check reports the stale artifacts and exits 1', () => {
    const { root } = open();
    const run = main(['--check-tree'], root);

    assert.equal(run.code, 1);
    assert.equal(run.stdout, '');
    assert.match(run.stderr, /^skills registry out of sync: /);
    assert.match(run.stderr, /run `pnpm skills:sync`/);
    // Every artifact class the fixture staged, named in the one report.
    for (const artifact of [
      'README.md table',
      'plugin.json skills array',
      'skills.sh.json groupings',
      'skills/repo/README.md',
      'skills/repo/alpha/SKILL.md config block',
      'skills/repo/beta/SKILL.md authority block',
      'skills/repo/beta/SKILL.md verify block',
      'skills/work/gamma/SKILL.md worklock block',
      'skills/work/gamma/SKILL.md plan block',
      'skills/work/gamma/SKILL.md tldr block',
      'skills/work/gamma/SKILL.md decision block',
      'skills/work/gamma/SKILL.md result block',
      'skills/work/gamma/SKILL.md outcome block',
      'skills/repo/beta/SKILL.md forge block'
    ]) {
      assert.ok(
        run.stderr.includes(artifact),
        `expected the report to name ${artifact}\n${run.stderr}`
      );
    }
  });

  test('--check writes nothing', () => {
    const { root } = open();
    const before = readFileSync(join(root, 'README.md'), 'utf8');
    main(['--check-tree'], root);
    assert.equal(readFileSync(join(root, 'README.md'), 'utf8'), before);
  });

  test('changing a call site requires regenerating the installed declaration', () => {
    const { root } = open();
    assert.equal(main(['--write'], root).code, 0);
    const entry = join(root, 'skills/repo/beta/SKILL.md');
    const declaration = join(root, 'skills/repo/beta/dependencies.tsv');
    const before = readFileSync(declaration, 'utf8');
    writeFileSync(
      entry,
      readFileSync(entry, 'utf8') +
        '\n**Optional** `alpha`. If unavailable, continue.\n'
    );
    const check = main(['--check-tree'], root);
    assert.equal(check.code, 1);
    assert.match(check.stderr, /skills\/repo\/beta\/dependencies.tsv/);
    assert.equal(readFileSync(declaration, 'utf8'), before);
    main(['--write'], root);
    assert.match(
      readFileSync(declaration, 'utf8'),
      /^optional\talpha\talpha\tsibling$/m
    );
  });

  test('only workspace discovery can require a named external skill', () => {
    const { root } = open();
    const workspace = join(root, 'skills/work/supervise-workspace');
    mkdirSync(workspace);
    const entry = join(workspace, 'SKILL.md');
    const header =
      '---\nname: supervise-workspace\ndescription: Check a workspace.\n---\n';
    const required = '**Required** `forgemap`';
    writeFileSync(entry, header + required);
    assert.equal(main(['--write'], root).code, 0);
    const manifest = readFileSync(join(workspace, 'dependencies.tsv'), 'utf8');
    assert.match(manifest, /^required-external\tforgemap$/m);
    assert.doesNotMatch(manifest, /^required\t/m);
    assert.ok(existsSync(join(workspace, 'templates/check-dependencies.sh')));

    for (const invalid of ['**Required** `another`', required + ' via `key`']) {
      writeFileSync(entry, header + invalid);
      assert.throws(
        () => main(['--check-tree'], root),
        /invalid required skill/
      );
    }
    writeFileSync(entry, header + required);
    const other = join(root, 'skills/repo/beta/SKILL.md');
    writeFileSync(other, readFileSync(other, 'utf8') + '\n' + required);
    assert.throws(
      () => main(['--check-tree'], root),
      /beta: invalid required skill forgemap/
    );
  });

  test('--write fixes them and says which', () => {
    const { root } = open();
    const run = main(['--write'], root);

    assert.equal(run.code, 0);
    assert.equal(run.stderr, '');
    assert.match(run.stdout, /^skills registry updated /);
  });

  test('a second --check after a write is clean', () => {
    const { root } = open();
    main(['--write'], root);
    const run = main(['--check-tree'], root);

    assert.equal(run.code, 0);
    assert.equal(run.stderr, '');
    assert.equal(run.stdout, 'skills registry in sync (3 skills)\n');
  });

  test('a second --write is a no-op, not a rewrite', () => {
    const { root } = open();
    main(['--write'], root);
    const run = main(['--write'], root);

    assert.equal(run.code, 0);
    assert.equal(run.stdout, 'skills registry already in sync (3 skills)\n');
  });

  test('the default mode is --write', () => {
    const { root } = open();
    assert.match(main([], root).stdout, /^skills registry updated /);
  });

  test('an unknown mode exits 2 and touches nothing', () => {
    const { root } = open();
    const before = readFileSync(join(root, 'README.md'), 'utf8');
    const run = main(['--rewrite'], root);

    assert.equal(run.code, 2);
    assert.equal(run.stderr, 'unknown mode: --rewrite\n');
    assert.equal(readFileSync(join(root, 'README.md'), 'utf8'), before);
  });
});

describe('what a write actually puts on disk', () => {
  test('removes the generated role inventory once and keeps guide text', () => {
    const { root } = open();
    const dir = join(root, 'docs', '8.configure-and-check');
    mkdirSync(dir, { recursive: true });
    const guide = join(dir, '1.update-tituskirch-skills.md');
    writeFileSync(
      guide,
      'Before\n\n<!-- worker-roles:start -->\n\n- routine\n\n<!-- worker-roles:end -->\n\nAfter\n'
    );
    assert.match(main(['--check-tree'], root).stderr, /retired role table/);
    assert.equal(main(['--write'], root).code, 0);
    assert.equal(readFileSync(guide, 'utf8'), 'Before\n\nAfter\n');
    assert.equal(main(['--check-tree'], root).code, 0);
  });

  test('refuses obsolete automatic worker selection', () => {
    const { root } = open();
    const entry = join(root, 'skills/repo/alpha/SKILL.md');
    writeFileSync(
      entry,
      readFileSync(entry, 'utf8').replace(
        'metadata:',
        'metadata:\n  worker-role: routine'
      )
    );
    assert.throws(() => main(['--write'], root), /retire worker-role/);
  });

  test('the README table lists every skill under its category', () => {
    const { root } = open();
    main(['--write'], root);
    const readme = readFileSync(join(root, 'README.md'), 'utf8');

    assert.match(readme, /### Repository & release/);
    assert.match(readme, /### Tracked work/);
    assert.match(readme, /\[`alpha`\]\(skills\/repo\/alpha\/SKILL\.md\)/);
    assert.match(readme, /\[`gamma`\]\(skills\/work\/gamma\/SKILL\.md\)/);
    // The stale row the fixture shipped is gone, not merely added to.
    assert.ok(!readme.includes('a stale summary'));
  });

  test('plugin.json and skills.sh.json carry the same three skills', () => {
    const { root } = open();
    main(['--write'], root);

    const plugin = JSON.parse(
      readFileSync(join(root, '.claude-plugin', 'plugin.json'), 'utf8')
    );
    assert.deepEqual(plugin.skills, [
      './skills/repo/alpha',
      './skills/repo/beta',
      './skills/work/gamma'
    ]);
    // Keys the generator does not own survive the rewrite.
    assert.equal(plugin.name, 'fixture');

    const sh = JSON.parse(readFileSync(join(root, 'skills.sh.json'), 'utf8'));
    assert.deepEqual(
      sh.groupings.map((g: { title: string; skills: string[] }) => [
        g.title,
        g.skills
      ]),
      [
        ['Repository & release', ['alpha', 'beta']],
        ['Tracked work', ['gamma']]
      ]
    );
  });

  test('a category README is generated per populated category', () => {
    const { root } = open();
    main(['--write'], root);

    const repo = readFileSync(
      join(root, 'skills', 'repo', 'README.md'),
      'utf8'
    );
    assert.match(repo, /^<!-- Generated by/);
    assert.match(repo, /# Repository & release/);
    assert.match(repo, /\*\*\[alpha\]\(\.\/alpha\/SKILL\.md\)\*\*/);
    assert.match(repo, /Back to \[all skills\]\(\.\.\/README\.md\)/);

    assert.ok(existsSync(join(root, 'skills', 'work', 'README.md')));
    // meta and docs hold no skills here, so they get no README.
    assert.ok(!existsSync(join(root, 'skills', 'meta', 'README.md')));
  });

  test('the mirrored bodies come from their sources', () => {
    const { root } = open();
    main(['--write'], root);

    const alpha = readFileSync(
      join(root, 'skills', 'repo', 'alpha', 'SKILL.md'),
      'utf8'
    );
    assert.match(alpha, /<skills-config>\n\n### Reading the config/);
    assert.ok(alpha.includes('Fixture config body,'));
    assert.ok(!alpha.includes('stale config body'));
    // The preamble above `<!-- config:body -->` is not part of the body.
    assert.ok(!alpha.includes('Fixture stand-in'));

    const beta = readFileSync(
      join(root, 'skills', 'repo', 'beta', 'SKILL.md'),
      'utf8'
    );
    assert.ok(beta.includes('Fixture full authority body.'));
    assert.ok(!beta.includes('stale authority body'));
    // `isolated` is base plus the install section; `<skills-verify>` is base alone.
    assert.ok(beta.includes('Fixture base verify body.'));
    assert.ok(!beta.includes('Fixture install section.'));

    const gamma = readFileSync(
      join(root, 'skills', 'work', 'gamma', 'SKILL.md'),
      'utf8'
    );
    assert.ok(gamma.includes('Fixture worklock body.'));
    assert.ok(!gamma.includes('stale worklock body'));
    // Two mirrored blocks in one file: the second must land without the first
    // block's rewrite dropping it.
    assert.ok(gamma.includes('Fixture plan body.'));
    assert.ok(!gamma.includes('stale plan body'));
    assert.ok(gamma.includes('Fixture decision body.'));
    assert.ok(!gamma.includes('stale decision body'));
    assert.ok(gamma.includes('Fixture result body.'));
    assert.ok(!gamma.includes('stale result body'));
    assert.ok(gamma.includes('Fixture journey contract.'));
    assert.ok(!gamma.includes('stale journey body'));
    assert.ok(gamma.includes('Fixture published docs contract.'));
    assert.ok(!gamma.includes('stale published docs body'));
  });

  test('sync renders the review unit result and check detects template drift', () => {
    const { root } = open();
    const doc = join(root, 'skills', 'work', 'gamma', 'SKILL.md');
    writeFileSync(
      doc,
      `${readFileSync(doc, 'utf8')}\n<skills-result-review>\n\nstale review result\n\n</skills-result-review>\n`
    );

    assert.equal(main(['--write'], root).code, 0);
    const rendered = readFileSync(doc, 'utf8');
    const review =
      /<skills-result-review>\n([\s\S]*?)<\/skills-result-review>/.exec(
        rendered
      )?.[1];
    assert.ok(review?.includes('Fixture review result instructions.'));
    const example = /```json\n([\s\S]*?)\n```/.exec(review ?? '')?.[1];
    assert.ok(example);
    assert.deepEqual(JSON.parse(example), {
      version: 2,
      station: 'review',
      issue: 'github:octo/app#42',
      outcome: 'accepted',
      recorded: null,
      branch: 'ai/42-review-unit-result',
      pr: 'https://github.com/octo/app/pull/43',
      head: '9f2c4e1a7b3d5f6e8a0c2b4d6f8e0a1c3b5d7f9e',
      round: 2,
      questions: []
    });
    assert.equal(main(['--check-tree'], root).code, 0);

    writeFileSync(
      doc,
      rendered.replace(example, example.replace('"review"', '"implement"'))
    );
    assert.match(
      main(['--check-tree'], root).stderr,
      /gamma\/SKILL\.md result block/
    );
  });

  test('the resolver ships to every skill that names it, byte-exact, and to nobody else', () => {
    const { root } = open();
    main(['--write'], root);

    const source = readFileSync(
      join(root, 'scripts', 'resolve-config.sh'),
      'utf8'
    );
    const resolverIn = (...segments: string[]) =>
      join(root, 'skills', ...segments, 'templates', 'resolve-config.sh');

    // alpha hosts the config block, and the body this run wrote into it names the
    // resolver — so the mention the shipping decision reads is one the same run
    // produced, not something that had to be on disk beforehand.
    assert.ok(existsSync(resolverIn('repo', 'alpha')), 'alpha hosts the block');
    assert.equal(readFileSync(resolverIn('repo', 'alpha'), 'utf8'), source);

    // gamma hosts no config block and names the script anyway — the queue-skill
    // shape: the contract's prose is left to a required sibling, the script is not.
    assert.ok(
      existsSync(resolverIn('work', 'gamma')),
      'a skill naming the resolver ships it without hosting the block'
    );
    assert.equal(readFileSync(resolverIn('work', 'gamma'), 'utf8'), source);

    // beta carries tagged blocks, hosts no config block and names no resolver.
    assert.ok(
      !existsSync(join(root, 'skills', 'repo', 'beta', 'templates')),
      'a skill that never names the resolver ships none'
    );
  });

  test('sync ships one brand renderer to both skills and repairs drift', () => {
    const { root } = open();
    const renderer = '# canonical brand renderer\n';
    writeFileSync(join(root, 'scripts', 'brand.py'), renderer);
    const skills = ['repo/alpha', 'repo/beta'].map((path) =>
      join(root, 'skills', path)
    );
    for (const dir of skills) {
      const doc = join(dir, 'SKILL.md');
      writeFileSync(
        doc,
        readFileSync(doc, 'utf8') + '\nUse [brand.py](templates/brand.py).\n'
      );
    }

    assert.equal(main(['--write'], root).code, 0);
    const copies = skills.map((dir) => join(dir, 'templates', 'brand.py'));
    for (const copy of copies)
      assert.equal(readFileSync(copy, 'utf8'), renderer);
    assert.equal(
      existsSync(
        join(root, 'skills', 'work', 'gamma', 'templates', 'brand.py')
      ),
      false
    );

    writeFileSync(copies[1]!, '# drifted\n');
    assert.match(
      main(['--check-tree'], root).stderr,
      /skills\/repo\/beta\/templates\/brand\.py/
    );
    assert.equal(main(['--write'], root).code, 0);
    assert.equal(main(['--check-tree'], root).code, 0);
  });

  test('a resolver left behind by a skill that stopped naming it is removed', () => {
    const { root } = open();
    // beta names the script nowhere, so this copy is exactly the orphan the mention-based
    // trigger can strand: shipped once, then unreferenced by the text that decides shipping.
    const orphan = join(
      root,
      'skills',
      'repo',
      'beta',
      'templates',
      'resolve-config.sh'
    );
    mkdirSync(join(root, 'skills', 'repo', 'beta', 'templates'), {
      recursive: true
    });
    writeFileSync(orphan, '# stranded\n');

    const check = main(['--check-tree'], root);
    assert.equal(check.code, 1);
    assert.match(check.stderr, /repo\/beta\/templates\/resolve-config\.sh/);

    main(['--write'], root);
    assert.ok(!existsSync(orphan), 'the orphaned resolver is still shipped');
    assert.equal(main(['--check-tree'], root).code, 0);
  });
});

describe('discovery', () => {
  test('--paths lists CATEGORIES order, alphabetical within a category', () => {
    const { root } = open();
    const run = main(['--paths'], root);

    assert.equal(run.code, 0);
    assert.equal(
      run.stdout,
      'skills/repo/alpha/SKILL.md\n' +
        'skills/repo/beta/SKILL.md\n' +
        'skills/work/gamma/SKILL.md\n'
    );
  });

  test('a directory holding no SKILL.md is skipped', () => {
    const { root } = open();
    const found = discoverSkills(paths(root)).map((s) => s.path);

    assert.ok(existsSync(join(root, 'skills', 'repo', 'not-a-skill')));
    assert.deepEqual(found, ['repo/alpha', 'repo/beta', 'work/gamma']);
  });

  test('a SKILL.md that exists but cannot be read is a loud failure', () => {
    const { root } = open();
    // A directory where the file belongs: readFileSync fails with EISDIR, standing in
    // for any non-ENOENT read failure. Swallowed, such a failure would drop the skill
    // from every artifact at once and still report success.
    mkdirSync(join(root, 'skills', 'repo', 'broken', 'SKILL.md'), {
      recursive: true
    });

    assert.throws(() => discoverSkills(paths(root)), { code: 'EISDIR' });
  });

  test('an unknown category is a loud failure, not a silent skip', () => {
    const { root } = open();
    mkdirSync(join(root, 'skills', 'bogus'), { recursive: true });

    assert.throws(() => discoverSkills(paths(root)), /not a known category/);
  });

  test('byCategory drops categories with no skills', () => {
    const { root } = open();
    const groups = byCategory(discoverSkills(paths(root)));

    assert.deepEqual(
      groups.map((g) => g.category),
      ['repo', 'work']
    );
  });
});

describe('optional files do not hide read failures', () => {
  for (const relative of [
    'skills/repo/alpha/REFERENCE.md',
    'skills/repo/README.md',
    'skills/repo/alpha/templates/resolve-config.sh'
  ]) {
    test(`${relative}: an existing unreadable file fails the run`, () => {
      const { root } = open();
      main(['--write'], root);
      const file = join(root, relative);
      rmSync(file, { force: true });
      mkdirSync(file);
      assert.throws(() => main(['--check-tree'], root), {
        code: 'EISDIR',
        path: file
      });
    });
  }

  test('a new run sees a document changed after the previous run', () => {
    const { root } = open();
    main(['--write'], root);
    const file = join(root, 'skills/repo/alpha/SKILL.md');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace(
        'summary: carries the config block',
        'summary: changed summary'
      )
    );
    assert.equal(main(['--check-tree'], root).code, 1);
    main(['--write'], root);
    assert.equal(main(['--check-tree'], root).code, 0);
    assert.match(
      readFileSync(join(root, 'README.md'), 'utf8'),
      /changed summary/
    );
  });
});

describe('the config block has to sit under its own heading', () => {
  const place = (heading: string) => {
    const content = `# s\n\n${heading}\n\n<skills-config>\n\nbody\n\n</skills-config>\n`;
    return () =>
      assertPlacement(
        content,
        content.indexOf('<skills-config>'),
        'skills/x/y'
      );
  };

  test('under "## Config" it passes', () => {
    assert.doesNotThrow(place('## Config'));
  });

  test('under any other heading it throws, naming the heading', () => {
    assert.throws(place('## Workflow'), /sits under ## Workflow/);
  });

  test('under no heading at all it throws too', () => {
    assert.throws(place('some prose'), /sits under no heading/);
  });

  test('a whole run refuses a misplaced block', () => {
    const { root } = open();
    const file = join(root, 'skills', 'repo', 'alpha', 'SKILL.md');
    writeFileSync(
      file,
      readFileSync(file, 'utf8').replace('## Config', '## Workflow')
    );

    assert.throws(
      () => main(['--check-tree'], root),
      /move it under a "## Config"/
    );
  });
});

describe('frontmatter the loose parser has to survive', () => {
  test('one level of nesting flattens to parent.child', () => {
    const fm = parseFrontmatter(
      '---\nname: a\nmetadata:\n  summary: s\ndescription: d\n---\nbody'
    );
    assert.equal(fm.name, 'a');
    assert.equal(fm['metadata.summary'], 's');
    assert.equal(fm.description, 'd');
  });

  test('a list-valued key does not swallow the keys after it', () => {
    const fm = parseFrontmatter(
      '---\nallowed-tools:\n  - Bash\n  - Read\nname: a\n---'
    );
    assert.equal(fm.name, 'a');
  });

  test('a file checked out with CRLF reads the same as its LF original', () => {
    const lf =
      '---\nname: a\nmetadata:\n  summary: s\ndescription: d\n---\nbody\n';
    assert.deepEqual(
      parseFrontmatter(lf.replace(/\n/g, '\r\n')),
      parseFrontmatter(lf)
    );
    assert.equal(parseFrontmatter(lf.replace(/\n/g, '\r\n')).name, 'a');
  });

  test('no frontmatter at all is empty, not a throw', () => {
    assert.deepEqual(parseFrontmatter('# just a heading\n'), {});
  });

  test('deriveSummary cuts at the first clause', () => {
    assert.equal(
      deriveSummary('Does a thing — and then some.'),
      'Does a thing'
    );
    assert.equal(deriveSummary('Does a thing. Then more.'), 'Does a thing.');
  });
});

describe('the two frontmatter faults nothing else catches', () => {
  test('a description over the house budget is reported', () => {
    const problems = lintFrontmatter([
      skill({ frontmatter: { description: 'x'.repeat(961) } })
    ]);
    assert.equal(problems.length, 1);
    assert.match(
      problems[0] as string,
      /961 chars — over the 960 house budget/
    );
  });

  test('a description exactly at the budget passes', () => {
    assert.deepEqual(
      lintFrontmatter([
        skill({ frontmatter: { description: 'x'.repeat(960) } })
      ]),
      []
    );
  });

  test('": " and " #" are reported in either field', () => {
    const problems = lintFrontmatter([
      skill({ frontmatter: { description: 'a: b', summary: 'c #d' } })
    ]);
    assert.equal(problems.length, 2);
    assert.ok(problems.some((p) => p.includes('colon+space')));
    assert.ok(problems.some((p) => p.includes('space+hash')));
  });

  test('a quoted value is exempt, because YAML reads it as one scalar', () => {
    assert.deepEqual(
      lintFrontmatter([skill({ frontmatter: { description: "'a: b'" } })]),
      []
    );
  });

  test('a run stops on a lint problem before writing anything', () => {
    const { root } = open();
    const file = join(root, 'skills', 'work', 'gamma', 'SKILL.md');
    // Matched by shape, not by the fixture's exact wording: a literal that stops
    // matching would leave this test passing against an unmodified fixture.
    const broken = readFileSync(file, 'utf8').replace(
      /^description: .*$/m,
      'description: has a colon: right here'
    );
    assert.match(broken, /has a colon: right here/, 'the fixture was modified');
    writeFileSync(file, broken);
    const before = readFileSync(join(root, 'README.md'), 'utf8');
    const run = main(['--write'], root);

    assert.equal(run.code, 1);
    assert.match(run.stderr, /skill frontmatter invalid:/);
    assert.match(run.stderr, /colon\+space/);
    assert.equal(readFileSync(join(root, 'README.md'), 'utf8'), before);
  });
});

describe('the table is compared semantically, not byte for byte', () => {
  test('a committed table round-trips to the tokens it renders from', () => {
    const { root } = open();
    const groups = byCategory(discoverSkills(paths(root)));

    assert.deepEqual(
      parseTable(renderTable(groups)),
      expectedTableTokens(groups)
    );
  });

  test('reflowed column padding is not drift', () => {
    const { root } = open();
    const groups = byCategory(discoverSkills(paths(root)));
    const padded = renderTable(groups)
      .split('\n')
      .map((line) =>
        line.startsWith('| [') ? line.replace('| [', '|  [') : line
      )
      .join('\n');

    assert.deepEqual(parseTable(padded), expectedTableTokens(groups));
  });

  test('a skill moving category is drift', () => {
    const { root } = open();
    const groups = byCategory(discoverSkills(paths(root)));
    const moved = renderTable(groups).replace(
      'skills/work/gamma/SKILL.md',
      'skills/repo/gamma/SKILL.md'
    );

    assert.notDeepEqual(parseTable(moved), expectedTableTokens(groups));
  });

  test("a category's description changing is drift", () => {
    // The paragraph under each heading is rendered too. Left out of the comparison, a
    // reworded description never reached the README: the check stayed green on the old text.
    const { root } = open();
    const groups = byCategory(discoverSkills(paths(root)));
    const first = groups[0];
    assert.ok(first, 'the fixture has at least one populated category');
    const reworded = renderTable(groups).replace(
      first.description,
      'A description nobody rendered.'
    );

    assert.notDeepEqual(parseTable(reworded), expectedTableTokens(groups));
  });
});

describe('names every install path flattens into one directory', () => {
  const write = (root: string, rel: string, name: string) => {
    mkdirSync(join(root, 'skills', rel), { recursive: true });
    writeFileSync(
      join(root, 'skills', rel, 'SKILL.md'),
      `---\nname: ${name}\ndescription: d\n---\n`
    );
  };

  test('the same name in two categories is a loud failure naming both', () => {
    const { root } = open();
    write(root, 'work/alpha', 'alpha');
    assert.throws(
      () => discoverSkills(paths(root)),
      /'alpha' is taken twice: skills\/repo\/alpha and skills\/work\/alpha/
    );
  });

  test('a name that differs from its folder is a loud failure', () => {
    const { root } = open();
    write(root, 'repo/delta', 'epsilon');
    assert.throws(
      () => discoverSkills(paths(root)),
      /name 'epsilon' differs from its folder 'delta'/
    );
  });
});

describe('a folded description', () => {
  test('is refused at the gate rather than read as its indicator', () => {
    // Every form of the header: a chomping sign, an indentation digit, either order.
    for (const indicator of [
      '>-',
      '>',
      '|',
      '|-',
      '>2-',
      '|2',
      '>-2',
      '|+',
      '>1'
    ]) {
      const problems = lintFrontmatter([
        skill({ frontmatter: { description: indicator } })
      ]);
      assert.equal(problems.length, 1, indicator);
      assert.match(problems[0] as string, /YAML block scalar/);
    }
  });

  test('the parser reads a one-line description whole', () => {
    assert.equal(
      parseFrontmatter('---\ndescription: Read a specific file.\n---\n')
        .description,
      'Read a specific file.'
    );
  });
});

// Three ways the generator called something "in sync" that was not, or wrote where it
// should have refused — each reproduced by a second review at the command line.
describe('a mirrored block is compared and found the way it is written', () => {
  const beta = (root: string) =>
    join(root, 'skills', 'repo', 'beta', 'SKILL.md');
  /** The fixture tree synced once, so that the only drift is the one a test stages. */
  const synced = () => {
    const box = open();
    assert.equal(main([], box.root).code, 0);
    assert.equal(main(['--check-tree'], box.root).code, 0);
    return box.root;
  };

  test('two lines of a code block run together are drift', () => {
    // The canonical block gets a fence of two commands, and the tree is synced to it.
    const box = open();
    const source = join(box.root, 'scripts', 'config-block.md');
    writeFileSync(
      source,
      `${readFileSync(source, 'utf8').trimEnd()}\n\n\`\`\`sh\nresolved=$(sh resolve.sh)\necho "$resolved"\n\`\`\`\n`
    );
    assert.equal(main([], box.root).code, 0);
    const file = join(box.root, 'skills', 'repo', 'alpha', 'SKILL.md');
    const before = readFileSync(file, 'utf8');
    assert.match(before, /resolved=\$\(sh resolve\.sh\)\necho/);
    // The line break between the two commands goes; every word is still there.
    const merged = before.replace(
      'resolved=$(sh resolve.sh)\necho',
      'resolved=$(sh resolve.sh) echo'
    );
    writeFileSync(file, merged);

    const run = main(['--check-tree'], box.root);
    assert.equal(run.code, 1, run.stdout + run.stderr);
    assert.match(run.stderr, /alpha\/SKILL\.md config block/);
    assert.equal(readFileSync(file, 'utf8'), merged, '--check wrote');
    // The same words re-wrapped as prose are no drift: only a fence keeps its lines.
    writeFileSync(
      file,
      before.replace(
        'Fixture config body, naming',
        'Fixture config body,\nnaming'
      )
    );
    assert.equal(main(['--check-tree'], box.root).code, 0);
  });

  test('a sentence that mentions an opening tag does not become the start of the block', () => {
    const root = synced();
    const file = beta(root);
    const before = readFileSync(file, 'utf8');
    const mentioned = before.replace(
      '<skills-authority>',
      "The block below is mirrored; it opens with <skills-authority> and must not be edited.\n\nThis paragraph is the skill's own and has to survive.\n\n<skills-authority>"
    );
    writeFileSync(file, mentioned);

    // A refusal is a throw; uncaught at the process boundary it is exit 1.
    assert.throws(
      () => main([], root),
      /stands inside a line of text.*nothing was written/s
    );
    assert.equal(readFileSync(file, 'utf8'), mentioned);
  });

  test('a block opened twice, closed twice or closed first is refused before anything is written', () => {
    for (const [name, damage] of [
      [
        'opened twice',
        (text: string) =>
          text.replace(
            '<skills-authority>',
            '<skills-authority>\n\n<skills-authority>'
          )
      ],
      [
        'never closed',
        (text: string) => text.replace('</skills-authority>', '')
      ],
      [
        'closed first',
        (text: string) =>
          text.replace(
            '<skills-authority>',
            '</skills-authority>\n\n<skills-authority>'
          )
      ]
    ] as const) {
      const root = synced();
      // An earlier document of the same run is stale too: it must not be rewritten either.
      const alpha = join(root, 'skills', 'repo', 'alpha', 'SKILL.md');
      const stale = readFileSync(alpha, 'utf8').replace(
        '</skills-config>',
        'a stale line\n\n</skills-config>'
      );
      writeFileSync(alpha, stale);
      const damaged = damage(readFileSync(beta(root), 'utf8'));
      writeFileSync(beta(root), damaged);

      assert.throws(() => main([], root), /nothing was written/, name);
      assert.equal(readFileSync(beta(root), 'utf8'), damaged, name);
      assert.equal(
        readFileSync(alpha, 'utf8'),
        stale,
        `${name}: an earlier file was rewritten`
      );
    }
  });

  test('a document without the block carries none, and a tag on its own lines is found', () => {
    assert.equal(
      boundaries('# Title\n\ntext\n', '<skills-x>', '</skills-x>', 'f'),
      null
    );
    const text = 'a\n<skills-x>\nbody\n</skills-x>\nz\n';
    const at = boundaries(text, '<skills-x>', '</skills-x>', 'f');
    assert.ok(at);
    assert.equal(text.slice(at.from, at.to), '<skills-x>\nbody\n</skills-x>');
  });
});

describe("a category's description is compared as the paragraph it is", () => {
  const groups = () => byCategory(discoverSkills(paths(open().root)));
  const withDescription = (text: string) => {
    const all = groups();
    const first = all[0];
    assert.ok(first);
    return {
      all,
      rendered: renderTable(all),
      description: first.description,
      text
    };
  };

  test('wrapped over several lines it is the same description', () => {
    const { all, rendered, description } = withDescription('');
    const words = description.split(' ');
    const wrapped = `${words.slice(0, 3).join(' ')}\n${words.slice(3).join(' ')}`;
    assert.deepEqual(
      parseTable(rendered.replace(description, wrapped)),
      expectedTableTokens(all)
    );
  });

  test('a second visible sentence under the heading is drift', () => {
    const { all, rendered, description } = withDescription('');
    const extra = rendered.replace(
      description,
      `${description}\nA sentence somebody added by hand.`
    );
    assert.notDeepEqual(parseTable(extra), expectedTableTokens(all));
  });

  test('a comment is not content, on one line or over several', () => {
    const { all, rendered, description } = withDescription('');
    for (const comment of ['<!-- a note -->', '<!--\na note\nover lines\n-->'])
      assert.deepEqual(
        parseTable(rendered.replace(description, `${comment}\n${description}`)),
        expectedTableTokens(all),
        comment
      );
  });

  test('emphasis the formatter rewrites is the same description', () => {
    const all = groups();
    const first = all[0];
    assert.ok(first);
    // What the source says, and what the formatter makes of it once it is in the README.
    first.description = 'Commits and *whole* upkeep passes.';
    const formatted = renderTable(all).replace('*whole*', '_whole_');
    assert.deepEqual(parseTable(formatted), expectedTableTokens(all));
    // …and a changed word is still a change.
    assert.notDeepEqual(
      parseTable(formatted.replace('_whole_', '_partial_')),
      expectedTableTokens(all)
    );
  });
});
