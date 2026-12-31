// What rewrite-adr-refs.sh promises, checked against a real git repository. The script is
// the mechanical half of prune-adrs: the map carries every judgement, so the same map has to
// produce the same tree, a dry run has to touch nothing, and a removed id must never survive
// silently anywhere a reader could follow it.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdtempSync,
  mkdirSync,
  readdirSync,
  statSync,
  writeFileSync,
  readFileSync,
  existsSync,
  rmSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join, dirname } from 'node:path';
import { test, describe, serial, after } from './farm.ts';
import { ROOT } from './helpers.ts';

const SCRIPT = join(
  ROOT,
  'skills',
  'docs',
  'prune-adrs',
  'templates',
  'rewrite-adr-refs.sh'
);

const dirs: string[] = [];
after(() => dirs.forEach((d) => rmSync(d, { recursive: true, force: true })));

const FILES: Record<string, string> = {
  'docs/99.adr/0001-keep-a.md':
    '# ADR-0001 — Keep a\n\n## Context\n\nStands alone.\n',
  'docs/99.adr/0002-old-b.md':
    '# ADR-0002 — Old b\n\n## Context\n\nSee ADR-0001.\n',
  'docs/99.adr/0003-feature-c.md': '# ADR-0003 — Feature c\n\nRules.\n',
  'docs/99.adr/0004-feature-d.md': '# ADR-0004 — Feature d\n\nRules.\n',
  'docs/de-DE/99.adr/0003-feature-c.md': '# ADR-0003 — Feature c\n',
  'docs/99.adr/index.md': [
    '| ADR | Decision |',
    '| :-- | :------- |',
    '| [ADR-0001](0001-keep-a.md) | a |',
    '| [ADR-0002](0002-old-b.md) | b |',
    '| [ADR-0003](0003-feature-c.md) | c |',
    '| [ADR-0004](0004-feature-d.md) | d |',
    ''
  ].join('\n'),
  'docs/2.concepts/c.md': '---\ntitle: c\n---\n\n# C\n',
  'docs/2.concepts/other.md': [
    'See [ADR-0002](../99.adr/0002-old-b.md#context) and [ADR-0003](../99.adr/0003-feature-c.md).',
    'Also ADR-0030 and ADR-00031 stay; ADR-0003 moves.',
    'Rendered: [ADR-0004](/adr/0004-feature-d).',
    ''
  ].join('\n'),
  'src/a.ts': '// ADR-0003: rules\n// ADR-0002\nconst x = 1;\n',
  'CHANGELOG.md': 'Released with ADR-0002.\n'
};

const MAP = [
  '# id\taction\ttarget\tlabel',
  '0001\tkeep',
  '0002\tmerge\t0001',
  '0003\tmove\tdocs/2.concepts/c.md\tthe c concept',
  '0004\tmove\t/concepts/d\tthe d concept',
  ''
].join('\n');

function repo(files: Record<string, string> = FILES): string {
  const dir = mkdtempSync(join(tmpdir(), 'prune-adrs-'));
  dirs.push(dir);
  for (const [path, body] of Object.entries(files)) {
    mkdirSync(dirname(join(dir, path)), { recursive: true });
    writeFileSync(join(dir, path), body);
  }
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q');
  git('add', '-A');
  git(
    '-c',
    'user.name=t',
    '-c',
    'user.email=t@example.invalid',
    'commit',
    '-qm',
    'init'
  );
  return dir;
}

function run(dir: string, map: string, ...flags: string[]) {
  writeFileSync(join(dir, '..', `${dir.split('/').pop()}.tsv`), map);
  const mapPath = join(dir, '..', `${dir.split('/').pop()}.tsv`);
  dirs.push(mapPath);
  return spawnSync('sh', [SCRIPT, ...flags, mapPath], {
    cwd: dir,
    encoding: 'utf8'
  });
}

const read = (dir: string, path: string) =>
  readFileSync(join(dir, path), 'utf8');

describe('a dry run', () => {
  test('reports what would change and touches nothing', () => {
    const dir = repo();
    const out = run(dir, MAP);
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /would change: src\/a\.ts/);
    assert.match(out.stdout, /would remove: docs\/99\.adr\/0002-old-b\.md/);
    for (const [path, body] of Object.entries(FILES)) {
      assert.equal(read(dir, path), body, `${path} changed in a dry run`);
    }
  });
});

serial('apply', () => {
  const dir = repo();
  const out = run(dir, MAP, '--apply');

  test('finishes clean', () => {
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.match(out.stdout, /clean/);
  });

  test('a merge points every reference at the survivor, link and token alike', () => {
    const other = read(dir, 'docs/2.concepts/other.md');
    assert.match(
      other,
      /\[ADR-0001\]\(\.\.\/99\.adr\/0001-keep-a\.md#context\)/
    );
    assert.match(read(dir, 'src/a.ts'), /\/\/ ADR-0001\n/);
  });

  test('a move to a repo path is written relative to each linking file', () => {
    const other = read(dir, 'docs/2.concepts/other.md');
    assert.match(other, /\[the c concept\]\(c\.md\)/);
    assert.match(read(dir, 'src/a.ts'), /\/\/ the c concept: rules/);
  });

  test('a move to a site path is written as given', () => {
    assert.match(
      read(dir, 'docs/2.concepts/other.md'),
      /\[the d concept\]\(\/concepts\/d\)/
    );
  });

  test('a move refuses mixed file and site destinations before applying', () => {
    const at = 'https://book.invalid/adr/0004-feature-d';
    const blob = 'https://forge.invalid/o/r/blob/main/docs';
    const readme =
      `[d](${at}?view=full) <${at}/> [de](https://book.invalid/de-DE/adr/0004-feature-d?view=full#details)\n` +
      '[site](/adr/0004-feature-d) [file](docs/99.adr/0004-feature-d.md?plain=1)\n' +
      `[blob](${blob}/99.adr/0004-feature-d.md?plain=1)\n`;
    const dir = repo({
      ...FILES,
      'README.md': readme,
      'docs/2.concepts/d.md': '# D\n',
      'docs/de-DE/99.adr/0004-feature-d.md': '# ADR-0004 — D\n\n## Details\n',
      'docs/de-DE/2.concepts/d.md': '# D auf Deutsch\n\n## Details\n'
    });
    const flags = [
      '--site-url=https://book.invalid/',
      '--repo-url=https://forge.invalid/o/r/blob/main'
    ];
    for (const mode of ['--diff', '--apply']) {
      const refused = run(dir, MAP, ...flags, mode);
      assert.equal(refused.status, 1, refused.stdout + refused.stderr);
      assert.match(refused.stdout, /move target cannot preserve this link/);
      assert.match(refused.stdout, /#fragment/);
      assert.match(refused.stdout, /README\.md:2:.*\[file\]/);
      assert.match(refused.stdout, /README\.md:3:.*\[blob\]/);
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');
    }

    // Apply the separately verified per-link corrections to the disposable fixture.
    const approved = readme
      .replace('/de-DE/adr/0004-feature-d', '/de-DE/concepts/d')
      .replaceAll('docs/99.adr/0004-feature-d.md', 'docs/2.concepts/d.md');
    writeFileSync(join(dir, 'README.md'), approved);
    const preview = run(dir, MAP, ...flags, '--diff');
    assert.equal(preview.status, 0, preview.stdout + preview.stderr);
    assert.match(
      preview.stdout,
      /\+\[d\]\(https:\/\/book.invalid\/concepts\/d\?view=full\)/
    );
    assert.equal(read(dir, 'README.md'), approved);
    const out = run(dir, MAP, ...flags, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const to = 'https://book.invalid/concepts/d';
    assert.equal(
      read(dir, 'README.md'),
      `[d](${to}?view=full) <${to}> [de](https://book.invalid/de-DE/concepts/d?view=full#details)\n` +
        '[site](/concepts/d) [file](docs/2.concepts/d.md?plain=1)\n' +
        '[blob](https://forge.invalid/o/r/blob/main/docs/2.concepts/d.md?plain=1)\n'
    );

    git(dir, 'add', '-A');
    const before = git(dir, 'write-tree').stdout;
    const again = run(dir, MAP, ...flags, '--apply');
    assert.equal(again.status, 1, again.stdout + again.stderr);
    assert.match(again.stdout, /already holds every row/);
    git(dir, 'add', '-A');
    assert.equal(git(dir, 'write-tree').stdout, before);
  });

  test('keeps literal files, forge refs and a localized version route', () => {
    const readme =
      '[file](docs/99.adr/0003-feature-c.md?plain=1) ' +
      '[blob](https://forge.invalid/o/r/blob/main/docs/99.adr/0003-feature-c.md?plain=1)\n' +
      '[de](https://book.invalid/de-DE/v2/adr/0004-feature-d?view=full&tab=api)\n';
    const dir = repo({ ...FILES, 'README.md': readme });
    const map =
      '0003\tmove\tdocs/2.concepts/c.md\tthe c concept\n' +
      '0004\tmove\t/de-DE/v2/concepts/d\tthe d concept\n';
    writeFileSync(join(dir, 'docs/2.concepts/other.md'), 'See ADR-0003.\n');
    const flags = [
      '--route=/v2/adr/',
      '--site-url=https://book.invalid',
      '--repo-url=https://forge.invalid/o/r/blob/main'
    ];
    const preview = run(dir, map, ...flags, '--diff');
    assert.equal(preview.status, 0, preview.stdout + preview.stderr);
    assert.match(preview.stdout, /\/de-DE\/v2\/concepts\/d\?view=full&tab=api/);
    assert.equal(read(dir, 'README.md'), readme);
    const out = run(dir, map, ...flags, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(
      read(dir, 'README.md'),
      '[file](docs/2.concepts/c.md?plain=1) ' +
        '[blob](https://forge.invalid/o/r/blob/main/docs/2.concepts/c.md?plain=1)\n' +
        '[de](https://book.invalid/de-DE/v2/concepts/d?view=full&tab=api)\n'
    );
  });

  // Translated destination pages can predate the first translated ADR. The mixed-
  // destination case above has a German ADR, so it cannot detect that omission.
  for (const [kind, link, translated, original] of [
    [
      'site',
      'https://book.invalid/adr/0004-feature-d?view=full',
      '/de-DE/concepts/d',
      '/concepts/d'
    ],
    [
      'file',
      'docs/99.adr/0004-feature-d.md?plain=1',
      'docs/de-DE/2.concepts/d.md',
      'docs/2.concepts/d.md'
    ]
  ] as const)
    test(`a ${kind} move cannot switch locale without a translated ADR`, () => {
      const dir = repo({
        '.tituskirch-skills.json':
          '{"docs":{"language":"en","locales":["de-DE"]}}\n',
        'docs/99.adr/0004-feature-d.md': '# D\n',
        'docs/2.concepts/d.md': '# Data\n',
        'docs/de-DE/2.concepts/d.md': '# Daten\n',
        'README.md': `[en](${link})\n`
      });
      const move = (to: string) => `0004\tmove\t${to}\tData\n`;
      const site = '--site-url=https://book.invalid/';
      for (const mode of ['--diff', '--apply']) {
        const denied = run(dir, move(translated), site, mode);
        assert.equal(denied.status, 1, denied.stdout + denied.stderr);
        assert.match(denied.stdout, /move target cannot preserve this link/);
        assert.equal(git(dir, 'status', '--porcelain').stdout, '');
      }
      const accepted = run(dir, move(original), site, '--apply');
      assert.equal(accepted.status, 0, accepted.stdout + accepted.stderr);
      assert.equal(
        read(dir, 'README.md'),
        kind === 'site'
          ? '[en](https://book.invalid/concepts/d?view=full)\n'
          : '[en](docs/2.concepts/d.md?plain=1)\n'
      );
    });

  // One route is published under the site's prefix, while the Markdown source
  // links inside that site. A test with only published URLs misses stale links.
  test('a prefixed move cannot leave a logical docs route behind', () => {
    const source = 'docs/1.guides/test.md';
    const dir = repo({
      'docs/99.adr/0004-feature-d.md': '# D\n',
      'README.md':
        '[Data](https://book.invalid/sdk/v2/adr/0004-feature-d?view=full)\n',
      [source]:
        '[Data](/adr/0004-feature-d?view=full)\nSee /adr/0004-feature-d.\n'
    });
    const map = '0004\tmove\t/sdk/v2/concepts/d\tData\n';
    const flags = ['--route=/sdk/v2/adr/', '--site-url=https://book.invalid/'];
    for (const mode of ['--diff', '--apply']) {
      const denied = run(dir, map, ...flags, mode);
      assert.equal(denied.status, 1, denied.stdout + denied.stderr);
      assert.match(denied.stdout, /move target cannot preserve this link/);
      assert.ok(denied.stdout.includes(`${source}:1:`));
      assert.ok(denied.stdout.includes(`${source}:2:`));
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');
    }
    const repaired = '[Data](/concepts/d?view=full)\n';
    writeFileSync(join(dir, source), repaired);
    const out = run(dir, map, ...flags, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(read(dir, source), repaired);
    assert.equal(
      read(dir, 'README.md'),
      '[Data](https://book.invalid/sdk/v2/concepts/d?view=full)\n'
    );
  });

  // The Duxt menu is a TypeScript string, outside Markdown and the docs tree.
  test('the logical ADR route in Duxt navigation blocks a prefixed move', () => {
    const source = 'docs/99.adr/0004-feature-d.md';
    const menu = 'app/app.config.ts';
    const dir = repo({
      [source]: '# D\n',
      'README.md':
        '[Data](https://book.invalid/sdk/v2/adr/0004-feature-d?view=full)\n',
      [menu]:
        "export default defineAppConfig({ duxt: { navigation: [{ label: 'Data', to: '/adr/0004-feature-d' }] } })\n"
    });
    const map = '0004\tmove\t/sdk/v2/concepts/d\tData\n';
    const flags = ['--route=/sdk/v2/adr/', '--site-url=https://book.invalid/'];
    for (const mode of ['--diff', '--apply']) {
      const out = run(dir, map, ...flags, mode);
      assert.equal(out.status, 1, out.stdout + out.stderr);
      assert.ok(out.stdout.includes(menu + ':1:'));
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');
    }
    rmSync(join(dir, source));
    writeFileSync(
      join(dir, 'README.md'),
      '[Data](https://book.invalid/sdk/v2/concepts/d?view=full)\n'
    );
    const check = run(dir, map, ...flags, '--check');
    assert.equal(check.status, 1, check.stdout + check.stderr);
    assert.ok(check.stdout.includes(menu + ':1:'));
  });

  for (const action of ['drop', 'merge'])
    test('a logical ADR route blocks ' + action + ' before writes', () => {
      const page = 'docs/1.guides/test.md';
      const dir = repo({
        'docs/99.adr/0001-a.md': '# ADR-0001 — A\n',
        'docs/99.adr/0004-feature-d.md': '# ADR-0004 — Data\n',
        [page]:
          '[Data](/adr/0004-feature-d?view=full)\n[Other version](/v3/sdk/v2/adr/0004-feature-d)\n'
      });
      const map = action === 'merge' ? '0004\tmerge\t0001\n' : '0004\tdrop\n';
      for (const mode of ['--diff', '--apply']) {
        const flags = ['--route=/sdk/v2/adr/', mode];
        const out = run(dir, map, ...flags);
        assert.equal(out.status, 1, out.stdout + out.stderr);
        assert.ok(out.stdout.includes(page + ':1:'));
        assert.ok(out.stdout.includes(page + ':2:'));
        assert.equal(git(dir, 'status', '--porcelain').stdout, '');
      }
    });

  test('an unrelated house route keeps its destination when a custom log loses the same id', () => {
    const menu = "export default { to: '/adr/0004-house' }\n";
    const dir = repo({
      'docs/99.adr/0004-house.md': '# House\n',
      'billing/adr/0004-invoices.md': '# Invoices\n',
      'app/app.config.ts': menu
    });
    const out = run(
      dir,
      '0004\tdrop\n',
      '--log=billing/adr',
      '--route=/billing/adr/',
      '--apply'
    );
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(read(dir, 'app/app.config.ts'), menu);
    assert.equal(read(dir, 'docs/99.adr/0004-house.md'), '# House\n');
    assert.ok(!existsSync(join(dir, 'billing/adr/0004-invoices.md')));
  });

  test('refuses an unverified prefix or a conflicting target suffix without writes', () => {
    const dir = repo({
      'docs/99.adr/0004-feature-d.md': '# D\n',
      'README.md': '[d](/v2/adr/0004-feature-d?view=full#details)\n'
    });
    const move = (href: string) => `0004\tmove\t${href}\tthe concept\n`;
    for (const mode of ['--diff', '--apply']) {
      const prefix = run(dir, move('/concepts/d'), mode);
      assert.equal(prefix.status, 1, prefix.stdout + prefix.stderr);
      assert.match(prefix.stdout, /cannot preserve this link/);
      const fragment = run(
        dir,
        move('/v2/concepts/d'),
        '--route=/v2/adr/',
        mode
      );
      assert.equal(fragment.status, 1, fragment.stdout + fragment.stderr);
      assert.match(fragment.stdout, /#fragment/);
      const conflict = run(
        dir,
        move('/v2/concepts/d?view=other'),
        '--route=/v2/adr/',
        mode
      );
      assert.equal(conflict.status, 2, conflict.stdout + conflict.stderr);
      assert.match(conflict.stderr, /without a query or fragment/);
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');
    }
  });

  test('an id is matched whole, never as a prefix of another', () => {
    assert.match(
      read(dir, 'docs/2.concepts/other.md'),
      /ADR-0030 and ADR-00031 stay/
    );
  });

  test('removed records go, in every locale tree, and so do their index rows', () => {
    for (const path of [
      'docs/99.adr/0002-old-b.md',
      'docs/99.adr/0003-feature-c.md',
      'docs/99.adr/0004-feature-d.md',
      'docs/de-DE/99.adr/0003-feature-c.md'
    ]) {
      assert.ok(!existsSync(join(dir, path)), `${path} survived`);
    }
    const index = read(dir, 'docs/99.adr/index.md');
    assert.match(index, /\[ADR-0001\]/);
    assert.doesNotMatch(index, /ADR-000[234]/);
    assert.ok(existsSync(join(dir, 'docs/99.adr/0001-keep-a.md')));
  });

  test('released history is left alone', () => {
    assert.equal(read(dir, 'CHANGELOG.md'), FILES['CHANGELOG.md']);
  });

  test('a second run of the same map changes nothing more', () => {
    const again = run(dir, MAP, '--check');
    assert.equal(again.status, 0, again.stdout + again.stderr);
  });
});

describe('a bare path to a record that moves to a page', () => {
  test('is written from where it was resolved: the repo root, or its own file', () => {
    const script = (path: string) =>
      `cat ${path}\ncat "$(git rev-parse --show-toplevel)/${path}"\n`;
    const dir = repo({
      'docs/99.adr/0001-backups.md': '# ADR-0001 — Backups\n\nNightly.\n',
      'docs/1.guides/1.backups.md': '# Backups\n\nNightly.\n',
      'scripts/show.sh': script('docs/99.adr/0001-backups.md'),
      'docs/2.concepts/own.md': 'Read `../99.adr/0001-backups.md`\n'
    });
    const show = () =>
      spawnSync('sh', ['scripts/show.sh'], { cwd: dir, encoding: 'utf8' });
    assert.equal(show().status, 0);
    const out = run(
      dir,
      '0001\tmove\tdocs/1.guides/1.backups.md\tthe backup guide\n',
      '--apply'
    );
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(
      read(dir, 'scripts/show.sh'),
      script('docs/1.guides/1.backups.md')
    );
    assert.equal(show().status, 0, show().stderr);
    assert.equal(
      read(dir, 'docs/2.concepts/own.md'),
      'Read `../1.guides/1.backups.md`\n'
    );
  });
});

describe("a move into a component's own design notes", () => {
  test('a relative target outside docs/ is a repo path too', () => {
    const dir = repo({
      ...FILES,
      'skills/x/DESIGN.md': '# x — design\n'
    });
    const out = run(
      dir,
      '0003\tmove\tskills/x/DESIGN.md\tthe x design notes\n0001\tsplit\n',
      '--apply'
    );
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.match(
      read(dir, 'docs/2.concepts/other.md'),
      /\[the x design notes\]\(\.\.\/\.\.\/skills\/x\/DESIGN\.md\)/
    );
    assert.ok(
      existsSync(join(dir, 'docs/99.adr/0001-keep-a.md')),
      'a split record stays'
    );
  });
});

describe('a page the batch has just written', () => {
  test('is rewritten and checked although git does not track it yet', () => {
    const dir = repo();
    writeFileSync(join(dir, 'docs/2.concepts/new.md'), 'Builds on ADR-0002.\n');
    const out = run(dir, MAP, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(read(dir, 'docs/2.concepts/new.md'), 'Builds on ADR-0001.\n');
  });
});

serial('listing the citations of a trimmed record', () => {
  const dir = repo();
  const out = run(dir, '0002\ttrim\n0001\tsplit\n0003\tkeep\n', '--cites');

  test('lists every citing line, grouped by id, and exits 0', () => {
    assert.equal(out.status, 0, out.stderr);
    assert.match(out.stdout, /ADR-0002 — 3 citing lines/);
    assert.match(out.stdout, /docs\/2\.concepts\/other\.md:1:/);
    assert.match(out.stdout, /src\/a\.ts:2:\/\/ ADR-0002/);
    assert.match(out.stdout, /docs\/99\.adr\/0002-old-b\.md:5:See ADR-0001/);
  });

  test('leaves out the record itself, changelogs and kept records', () => {
    assert.doesNotMatch(out.stdout, /0002-old-b\.md:1:/);
    assert.doesNotMatch(out.stdout, /CHANGELOG/);
    assert.doesNotMatch(out.stdout, /ADR-0003 —/);
  });

  test('touches nothing', () => {
    for (const [path, body] of Object.entries(FILES)) {
      assert.equal(read(dir, path), body, `${path} changed`);
    }
  });
});

describe('what the check refuses to call clean', () => {
  test('a survivor that would now cite itself', () => {
    const dir = repo({
      ...FILES,
      'docs/99.adr/0001-keep-a.md':
        '# ADR-0001 — Keep a\n\nSupersedes ADR-0002.\n'
    });
    const out = run(dir, MAP, '--apply');
    assert.equal(out.status, 1);
    assert.match(out.stdout, /reference themselves/);
    assert.match(out.stdout, /0001-keep-a\.md:3:Supersedes ADR-0001/);
  });

  test('a dropped record something still references', () => {
    const dir = repo();
    const out = run(dir, '0002\tdrop\n', '--apply');
    assert.equal(out.status, 1);
    assert.match(out.stdout, /src\/a\.ts:2:\/\/ ADR-0002/);
  });
});

describe('a link into a surviving record', () => {
  test('whose anchor left in a trim is refused by the check', () => {
    const dir = repo({
      ...FILES,
      'docs/99.adr/0002-old-b.md': '# ADR-0002 — Old b\n\nSee ADR-0001.\n'
    });
    const out = run(dir, '0002\ttrim\n', '--check');
    assert.equal(out.status, 1, out.stdout);
    assert.match(out.stdout, /anchor no longer exists/);
    assert.match(
      out.stdout,
      /other\.md:1:See \[ADR-0002\]\(\.\.\/99\.adr\/0002-old-b\.md#context\)/
    );
  });

  test('whose anchor still exists passes', () => {
    const dir = repo();
    const out = run(dir, '0002\ttrim\n', '--check');
    assert.equal(out.status, 0, out.stdout);
  });
});

describe('a trim checked for rewording', () => {
  const RECORD = 'docs/99.adr/0001-keep-a.md';
  const base = {
    ...FILES,
    [RECORD]:
      '# ADR-0001 — Keep a\n\n## Context\n\nStands alone, and it was weighed with care. It reads well.\n'
  };
  const trimmed = (body: string) => {
    const dir = repo(base);
    writeFileSync(
      join(dir, RECORD),
      `# ADR-0001 — Keep a\n\n## Context\n\n${body}\n`
    );
    return run(dir, '0001\ttrim\n', '--reworded');
  };

  test('a pure deletion passes, capitalised where a clause went', () => {
    const out = trimmed('Stands alone. Reads well.');
    assert.equal(out.status, 0, out.stdout);
  });

  test('a sentence carrying the added link is exempt', () => {
    const out = trimmed('Stands alone. The rest is in [the page](c.md).');
    assert.equal(out.status, 0, out.stdout);
  });

  test('a reworded sentence is named', () => {
    const out = trimmed('Stands apart, weighed with care.');
    assert.equal(out.status, 1, out.stdout);
    assert.match(out.stdout, /0001-keep-a\.md: Stands apart/);
  });
});

describe('an invalid map stops before anything is written', () => {
  const cases: Record<string, string> = {
    'an unknown action': '0002\tsquash\n',
    'a merge into a removed record': '0002\tmerge\t0003\n0003\tdrop\n',
    'a merge into itself': '0002\tmerge\t0002\n',
    'a move to a page that does not exist':
      '0003\tmove\tdocs/2.concepts/missing.md\tlabel\n',
    'a move with no label': '0003\tmove\t/concepts/c\n',
    'an id listed twice': '0002\tkeep\n0002\tdrop\n',
    'an id with no record': '0099\tdrop\n',
    'an id that is not four digits': '2\tdrop\n'
  };
  for (const [name, map] of Object.entries(cases)) {
    test(name, () => {
      const dir = repo();
      const out = run(dir, map, '--apply');
      assert.equal(out.status, 2, `${name}: ${out.stdout}${out.stderr}`);
      for (const [path, body] of Object.entries(FILES)) {
        assert.equal(read(dir, path), body, `${path} changed on ${name}`);
      }
    });
  }
});

serial('only a link that lands on a record of the log is rewritten', () => {
  const dir = repo({
    ...FILES,
    'guide/0002-jobs.md': '# Jobs\n',
    'guide/index.md': 'See [Jobs](0002-jobs.md).\n',
    'docs/2.concepts/far.md': [
      'Elsewhere: <https://example.org/adr/0002-unrelated>.',
      'Dotted: [b](../99.adr/./0002-old-b.md).',
      'Rooted: [b](/docs/99.adr/0002-old-b.md).',
      ''
    ].join('\n'),
    'docs/2.concepts/München.md': 'Umlaut: ADR-0002.\n'
  });
  const out = run(dir, MAP, '--apply');

  test('finishes clean', () => {
    assert.equal(out.status, 0, out.stdout + out.stderr);
  });

  test('a same-numbered page outside the log is left alone', () => {
    assert.equal(read(dir, 'guide/index.md'), 'See [Jobs](0002-jobs.md).\n');
  });

  test("another site's ADR url is left alone, and named", () => {
    assert.ok(
      read(dir, 'docs/2.concepts/far.md').includes(
        '<https://example.org/adr/0002-unrelated>'
      )
    );
    assert.match(out.stdout, /another site's ADR path/);
  });

  test('a dotted and a rooted path are resolved before they are compared', () => {
    const far = read(dir, 'docs/2.concepts/far.md');
    assert.match(far, /\[b\]\(\.\.\/99\.adr\/\.\/0001-keep-a\.md\)/);
    assert.match(far, /\[b\]\(\/docs\/99\.adr\/0001-keep-a\.md\)/);
  });

  test('a file name outside ASCII is read and rewritten', () => {
    assert.equal(
      read(dir, 'docs/2.concepts/München.md'),
      'Umlaut: ADR-0001.\n'
    );
  });

  test('the batch is written into the protocol', () => {
    const protocol = read(dir, 'docs/99.adr/migration.tsv');
    assert.match(protocol, /\t0002\tmerge\t0001\t/);
    assert.match(protocol, /\t0004\tmove\t\/concepts\/d\tthe d concept/);
  });
});

describe('the origin remote', () => {
  test('matches the web host and preserves the repository case when resolving blob links', () => {
    for (const [remote, web, other] of [
      [
        'https://Git.example:8443/Octo/App.git',
        'https://git.example:8443/Octo/App',
        'https://git.example/Octo/App'
      ],
      [
        'https://Git.example:443/Octo/App.git',
        'https://git.example/Octo/App',
        'https://git.example:8443/Octo/App'
      ],
      [
        'git+ssh://git@Git.example:2222/Octo/App.git',
        'https://git.example/Octo/App',
        'https://git.example:2222/Octo/App'
      ]
    ] as const) {
      const link = (origin: string, record: string) =>
        `[b](${origin}/blob/main/docs/99.adr/${record}.md)\n`;
      const mismatches =
        link(other, '0002-old-b') +
        link(web.replace('/Octo/', '/octo/'), '0002-old-b');
      const dir = repo({
        ...FILES,
        'README.md': link(web, '0002-old-b') + mismatches
      });
      spawnSync('git', ['remote', 'add', 'origin', remote], { cwd: dir });
      const out = run(dir, MAP, '--apply');
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.equal(
        read(dir, 'README.md'),
        link(web, '0001-keep-a') + mismatches
      );
    }
  });

  test("a blob url into the repo's own log is a repo path", () => {
    const dir = repo({
      ...FILES,
      'docs/2.concepts/blob.md':
        '[b](https://github.com/o/r/blob/main/docs/99.adr/0002-old-b.md)\n'
    });
    spawnSync('git', ['remote', 'add', 'origin', 'git@github.com:o/r.git'], {
      cwd: dir
    });
    const out = run(dir, MAP, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(
      read(dir, 'docs/2.concepts/blob.md'),
      '[b](https://github.com/o/r/blob/main/docs/99.adr/0001-keep-a.md)\n'
    );
  });

  // The full stop rode along as the last byte of the name, so a merge lost the `.md` with it
  // and a move lost the stop.
  test('a bare url or path that ends a sentence keeps its suffix and its full stop', () => {
    const blob = 'https://forge.invalid/o/r/blob/main/docs/99.adr';
    const dir = repo({
      ...FILES,
      'README.md': [
        `See ${blob}/0002-old-b.md.`,
        'See docs/99.adr/0002-old-b.md.',
        'See docs/99.adr/0002-old-b.md, then /adr/0002-old-b.',
        'See docs/99.adr/0003-feature-c.md.',
        'See docs/99.adr/0001-keep-a.md.',
        ''
      ].join('\n')
    });
    spawnSync(
      'git',
      ['remote', 'add', 'origin', 'https://forge.invalid/o/r.git'],
      { cwd: dir }
    );
    const out = run(dir, MAP, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.deepEqual(read(dir, 'README.md').split('\n'), [
      `See ${blob}/0001-keep-a.md.`,
      'See docs/99.adr/0001-keep-a.md.',
      'See docs/99.adr/0001-keep-a.md, then /adr/0001-keep-a.',
      'See docs/2.concepts/c.md.',
      'See docs/99.adr/0001-keep-a.md.',
      ''
    ]);
  });

  test('an elided name of a removed record is still reported', () => {
    const dir = repo({ ...FILES, 'README.md': 'See docs/99.adr/0002-...\n' });
    const out = run(dir, '0002\tdrop\n');
    assert.match(out.stdout, /README\.md:1:See docs\/99\.adr\/0002-\.\.\./);
  });
});

describe('an apply refused before anything is written', () => {
  const untouched = (dir: string, extra: Record<string, string> = {}) => {
    for (const [path, body] of Object.entries({ ...FILES, ...extra })) {
      assert.equal(read(dir, path), body, `${path} changed`);
    }
  };

  test('a dropped record something still references', () => {
    const dir = repo();
    const out = run(dir, '0002\tdrop\n', '--apply');
    assert.equal(out.status, 1);
    assert.match(out.stdout, /src\/a\.ts:2:\/\/ ADR-0002/);
    assert.ok(
      existsSync(join(dir, 'docs/99.adr/0002-old-b.md')),
      'the record went'
    );
    untouched(dir);
  });

  test('a wiki link to a removed record', () => {
    const extra = { 'docs/2.concepts/wiki.md': 'See [[0003-feature-c]].\n' };
    const dir = repo({ ...FILES, ...extra });
    const out = run(dir, MAP, '--apply');
    assert.equal(out.status, 1, out.stdout);
    assert.match(out.stdout, /cannot rewrite/);
    untouched(dir, extra);
  });

  test('a move that would collapse a #fragment, unless told to', () => {
    const map = '0002\tmove\tdocs/2.concepts/c.md\tthe c concept\n';
    const dir = repo();
    const out = run(dir, map, '--apply');
    assert.equal(out.status, 1, out.stdout);
    assert.match(out.stdout, /#fragment/);
    untouched(dir);
    const forced = run(dir, map, '--apply', '--fragments=drop');
    assert.equal(forced.status, 0, forced.stdout + forced.stderr);
    assert.match(
      read(dir, 'docs/2.concepts/other.md'),
      /\[ADR-0002\]|\[the c concept\]\(c\.md\)/
    );
  });
});

describe('what the check resolves', () => {
  test('a link to a record under a wrong slug', () => {
    const dir = repo({
      ...FILES,
      'docs/2.concepts/slug.md': '[a](../99.adr/0001-wrong.md#context)\n'
    });
    const out = run(dir, '0001\tkeep\n', '--check');
    assert.equal(out.status, 1, out.stdout);
    assert.match(out.stdout, /does not exist[^\n]*\n[^\n]*slug\.md:1:/);
  });

  test("a locale link is checked against the locale's own record", () => {
    const files = {
      ...FILES,
      'docs/de-DE/99.adr/0001-keep-a.md':
        '# ADR-0001 — Behalte a\n\n## Entscheidung\n',
      'docs/2.concepts/de.md':
        '[a](../de-DE/99.adr/0001-keep-a.md#entscheidung)\n'
    };
    assert.equal(run(repo(files), '0001\tkeep\n', '--check').status, 0);
    const dead = repo({
      ...files,
      'docs/2.concepts/de.md': '[a](../de-DE/99.adr/0001-keep-a.md#context)\n'
    });
    assert.equal(run(dead, '0001\tkeep\n', '--check').status, 1);
  });
});

serial('a mixed batch after its apply', () => {
  const dir = repo();
  const map = '0002\ttrim\n0003\tmove\tdocs/2.concepts/c.md\tthe c concept\n';
  const applied = run(dir, map, '--apply');

  test('applies', () =>
    assert.equal(applied.status, 0, applied.stdout + applied.stderr));

  test('still lists citations and checks rewording, the moved record gone', () => {
    assert.equal(run(dir, map, '--cites').status, 0);
    const reworded = run(dir, map, '--reworded');
    assert.equal(reworded.status, 0, reworded.stdout + reworded.stderr);
    assert.match(reworded.stdout, /compared 2 pages/);
  });

  test('refuses a base that does not resolve', () => {
    assert.equal(run(dir, map, '--reworded', '--base=no-such-rev').status, 2);
  });
});

describe('a split checked for rewording', () => {
  const base = {
    ...FILES,
    'docs/99.adr/0001-keep-a.md':
      '# ADR-0001 — Keep a\n\n## Context\n\nStands alone. It was not weighed lightly.\n'
  };
  const split = (record: string) => {
    const dir = repo(base);
    writeFileSync(
      join(dir, 'docs/99.adr/0001-keep-a.md'),
      '# ADR-0001 — Keep a\n\n## Context\n\nStands alone.\n'
    );
    writeFileSync(join(dir, 'docs/99.adr/0005-weigh-a.md'), record);
    return run(dir, '0001\tsplit\t0005\n', '--reworded');
  };

  test('a new record may have its own head, then only moved sentences', () => {
    const out = split(
      '# ADR-0005 — Weigh a\n\nPartly supersedes [ADR-0001](/adr/0001-keep-a).\n\nSplit off a.\n\n## Context\n\nIt was not weighed lightly.\n'
    );
    assert.equal(out.status, 0, out.stdout);
  });

  test('a sentence it invents is named', () => {
    const out = split(
      '# ADR-0005 — Weigh a\n\nSplit off a.\n\n## Context\n\nIt was weighed with great care.\n'
    );
    assert.equal(out.status, 1, out.stdout);
    assert.match(
      out.stdout,
      /0005-weigh-a\.md: It was weighed with great care/
    );
  });

  test('a head without an introduction exempts nothing below the next heading', () => {
    const out = split(
      '# ADR-0005 — Weigh a\n\n## Context\n\nThe customer asked for it.\n\n## Decision\n\nIt was not weighed lightly.\n'
    );
    assert.equal(out.status, 1, out.stdout);
    assert.match(out.stdout, /0005-weigh-a\.md: The customer asked for it/);
  });

  test('a deletion that drops a negation is listed for review', () => {
    const out = split(
      '# ADR-0005 — Weigh a\n\nSplit off a.\n\n## Context\n\nIt was weighed lightly.\n'
    );
    assert.equal(out.status, 0, out.stdout);
    assert.match(
      out.stdout,
      /dropped a negation[^\n]*\n[^\n]*It was weighed lightly/
    );
  });
});

test('a survivor with a conflicting heading or no default record stops the batch', () => {
  for (const [file, body] of [
    ['docs/99.adr/0001-keep-a.md', '# ADR-0002 — A\n'],
    ['docs/de-DE/99.adr/0003-feature-c.md', '# ADR-0001 — C\n'],
    ['docs/de-DE/99.adr/0008-orphan.md', '# ADR-0008 — Orphan\n']
  ] as const) {
    const dir = repo({ ...FILES, [file]: body });
    for (const mode of ['--check', '--apply']) {
      const out = run(dir, '0002\tmerge\t0001\n', mode);
      assert.notEqual(out.status, 0);
      assert.ok(
        (out.stdout + out.stderr).includes(file),
        out.stdout + out.stderr
      );
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');
    }
  }
});

test('closing a migration preserves external citations across locales and a fresh clone', () => {
  const routes = ['/adr/0003-feature-c', '/de-DE/adr/0003-feature-c'];
  const citation = repo({ 'release.txt': routes.join('\n') });
  const previous = 'legacy\tabc\t0009\tdrop\t\t'; // No final newline.
  const dir = repo({
    ...FILES,
    'routes.md': routes.join('\n'),
    'docs/99.adr/migration.tsv': previous
  });
  const map = '0002\tmerge\t0001\n0004\tmove\t/concepts/d\tthe d concept\n';
  const base = git(dir, 'rev-parse', '--short=12', 'HEAD').stdout.trim();
  const applied = run(dir, map, '--batch=retire', '--apply');
  assert.equal(applied.status, 0, applied.stdout + applied.stderr);
  commit(dir, 'retire middle and highest');
  const clone = join(dir, '..', dir.split('/').pop() + '-clone');
  dirs.push(clone);
  assert.equal(git(dir, 'clone', '-q', dir, clone).status, 0);
  const protocol = read(clone, 'docs/99.adr/migration.tsv');
  assert.deepEqual(protocol.split('\n'), [
    previous,
    `retire\t${base}\t0002\tmerge\t0001\t`,
    `retire\t${base}\t0004\tmove\t/concepts/d\tthe d concept`,
    ''
  ]);
  assert.equal(read(clone, 'routes.md'), read(citation, 'release.txt'));
  for (const route of read(citation, 'release.txt').split('\n')) {
    const file = 'docs' + route.replace('/adr/', '/99.adr/') + '.md';
    assert.equal(read(clone, file), FILES[file]);
  }
  assert.match(
    read(clone, 'docs/99.adr/index.md'),
    /\[ADR-0003\]\(0003-feature-c\.md\)/
  );
  for (const flags of [
    ['--renumber'],
    ['--renumber', '--apply'],
    ['--apply', '--renumber']
  ]) {
    const legacy = spawnSync('sh', [SCRIPT, ...flags], {
      cwd: clone,
      encoding: 'utf8'
    });
    assert.equal(legacy.status, 2, legacy.stdout + legacy.stderr);
    assert.match(legacy.stderr, /--check/);
  }
  for (const mode of ['--check', '--apply', '--check']) {
    const result = run(clone, map, '--batch=retire', mode);
    assert.equal(
      result.status,
      mode === '--apply' ? 1 : 0,
      result.stdout + result.stderr
    );
    assert.equal(git(clone, 'status', '--porcelain').stdout, '');
    assert.equal(read(clone, 'docs/99.adr/migration.tsv'), protocol);
  }
});

// ---------------------------------------------------------------------------------------
// What the script must never report as clean: a reference it did not look at, a run that
// was cut short, an engine that failed, and a batch nobody can sign off against.

const commit = (dir: string, message: string) => {
  spawnSync('git', ['add', '-A'], { cwd: dir });
  spawnSync(
    'git',
    [
      '-c',
      'user.name=t',
      '-c',
      'user.email=t@example.invalid',
      'commit',
      '-qm',
      message
    ],
    { cwd: dir }
  );
};

/** A directory holding one fake command that wraps the real one. */
function shim(name: string, script: string): string {
  const bin = mkdtempSync(join(tmpdir(), 'prune-adrs-bin-'));
  dirs.push(bin);
  const real = spawnSync('sh', ['-c', `command -v ${name}`], {
    encoding: 'utf8'
  }).stdout.trim();
  writeFileSync(join(bin, name), `#!/bin/sh\nREAL=${real}\n${script}\n`);
  chmodSync(join(bin, name), 0o755);
  return bin;
}

function runIn(
  dir: string,
  map: string,
  env: Record<string, string>,
  ...flags: string[]
) {
  const mapPath = join(dir, '..', `${dir.split('/').pop()}.tsv`);
  writeFileSync(mapPath, map);
  dirs.push(mapPath);
  return spawnSync('sh', [SCRIPT, ...flags, mapPath], {
    cwd: dir,
    encoding: 'utf8',
    env: { ...process.env, ...env }
  });
}

describe('a reference the scan must not walk past', () => {
  test('a file whose name holds a newline stops the run before anything is written', () => {
    const dir = repo({
      ...FILES,
      'notes\nmore.md': 'See ADR-0004 for the rule.\n'
    });
    const out = run(dir, '0004\tdrop\n', '--apply');
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.match(out.stderr, /holds a newline or a tab/);
    assert.ok(existsSync(join(dir, 'docs/99.adr/0004-feature-d.md')));
    assert.doesNotMatch(out.stdout, /clean/);
  });

  test('a link to a record whose slug starts with a digit is found', () => {
    const dir = repo({
      'docs/99.adr/0001-2fa.md': '# ADR-0001 — Two-factor\n',
      'docs/99.adr/0002-keep.md': '# ADR-0002 — Keep\n',
      'docs/99.adr/index.md':
        '| [ADR-0001](0001-2fa.md) | a |\n| [ADR-0002](0002-keep.md) | b |\n',
      'notes.md': '[decision](docs/99.adr/0001-2fa.md)\n'
    });
    const out = run(dir, '0001\tdrop\n', '--apply');
    assert.equal(out.status, 1, out.stdout + out.stderr);
    assert.match(out.stdout, /notes\.md:1:/);
    assert.ok(existsSync(join(dir, 'docs/99.adr/0001-2fa.md')));
  });

  test('a file the search names and the engine cannot read is a failed scan', () => {
    const dir = repo();
    // The file goes between the search that named it and the engine that opens it — the
    // one way to make a read fail that does not depend on who runs the test.
    const bin = shim(
      'awk',
      `case "$*" in *MODE=rewrite*engine.awk*) rm -f "$VICTIM" ;; esac\nexec "$REAL" "$@"`
    );
    const out = runIn(
      dir,
      MAP,
      { PATH: `${bin}:${process.env.PATH}`, VICTIM: join(dir, 'src/a.ts') },
      '--apply'
    );
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.match(out.stderr, /cannot read: src\/a\.ts/);
    assert.ok(existsSync(join(dir, 'docs/99.adr/0002-old-b.md')));
    assert.doesNotMatch(out.stdout, /clean/);
  });

  test('a record nothing references can still be dropped', () => {
    const dir = repo({
      'docs/99.adr/0001-keep.md': '# ADR-0001 — Keep\n',
      'docs/99.adr/0002-orphan.md': '# ADR-0002 — Orphan\n',
      'docs/99.adr/index.md':
        '| [ADR-0001](0001-keep.md) | a |\n| [ADR-0002](0002-orphan.md) | b |\n'
    });
    const out = run(dir, '0002\tdrop\n', '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.ok(!existsSync(join(dir, 'docs/99.adr/0002-orphan.md')));
  });

  test('an excluded path is neither rewritten nor counted as a reference', () => {
    const files = {
      ...FILES,
      'vendor/their log/notes.md': 'Their ADR-0002 is not ours.\n'
    };
    const kept = repo(files);
    const refused = run(kept, '0002\tdrop\n', '--apply');
    assert.equal(refused.status, 1, refused.stdout + refused.stderr);

    const dir = repo({ ...files, 'src/a.ts': 'const x = 1;\n' });
    writeFileSync(
      join(dir, 'docs/2.concepts/other.md'),
      'Nothing here names it.\n'
    );
    const out = run(
      dir,
      '0002\tdrop\n',
      '--exclude=vendor/their log',
      '--apply'
    );
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(
      read(dir, 'vendor/their log/notes.md'),
      'Their ADR-0002 is not ours.\n'
    );
    assert.ok(!existsSync(join(dir, 'docs/99.adr/0002-old-b.md')));
  });
});

describe('a batch that removes nothing is still a batch', () => {
  const TRIM = '0001\ttrim\n0003\tkeep\n';
  const PROTOCOL = 'docs/99.adr/migration.tsv';

  test('a search that fails stops it before the protocol is written', () => {
    const dir = repo();
    const bin = shim(
      'git',
      `"$REAL" "$@"; rc=$?\ncase "$1" in grep) echo "error: 'guide.md': Permission denied" >&2 ;; esac\nexit $rc`
    );
    const out = runIn(
      dir,
      TRIM,
      { PATH: `${bin}:${process.env.PATH}` },
      '--apply'
    );
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.ok(!existsSync(join(dir, PROTOCOL)));
  });

  for (const source of ['explicit', 'filename']) {
    const apply = (dir: string, name: string, map = '0001\tkeep\n') => {
      if (source === 'explicit')
        return run(dir, map, `--batch=${name}`, '--apply');
      const path = join(dir, '.git', `${name}.tsv`);
      writeFileSync(path, map);
      return spawnSync('sh', [SCRIPT, '--apply', path], {
        cwd: dir,
        encoding: 'utf8'
      });
    };

    test(`${source} batch named for an issue number prevents replay after commit`, () => {
      const dir = repo({
        ...FILES,
        [PROTOCOL]: '#1047\tbase\t0001\tkeep\t\t\n'
      });
      const base = git(dir, 'rev-parse', '--short=12', 'HEAD').stdout.trim();
      const first = apply(dir, '#1047');
      assert.equal(first.status, 0, first.stderr);
      commit(dir, 'record #1047');
      const saved = read(dir, PROTOCOL);
      assert.ok(saved.endsWith(`#1047\t${base}\t0001\tkeep\t\t\n`));
      const again = apply(dir, '#1047');
      assert.equal(again.status, 1, again.stdout + again.stderr);
      assert.match(again.stdout, /already holds every row/);
      assert.equal(read(dir, PROTOCOL), saved);
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');
    });

    test(`${source} batch names preserve literal backslashes`, () => {
      const dir = repo();
      const name = 'release\\notes';
      const first = apply(dir, name);
      assert.equal(first.status, 0, first.stderr);
      const saved = read(dir, PROTOCOL);
      assert.ok(saved.includes(`\n${name}\t`), saved);
      const annotated = saved + '# example\tbase\tid\trenumber\t0004\t\n';
      writeFileSync(join(dir, PROTOCOL), annotated);
      assert.equal(apply(dir, name).status, 1);
      assert.equal(read(dir, PROTOCOL), annotated);
    });

    test(`${source} batch names must fit one field before any removal`, () => {
      const dir = repo();
      for (const name of ['', 'a\tb', 'a\nb', 'a\rb']) {
        const out = apply(dir, name, '0002\tmerge\t0001\n');
        assert.equal(
          out.status,
          2,
          JSON.stringify(name) + out.stdout + out.stderr
        );
        assert.equal(git(dir, 'status', '--porcelain').stdout, '');
      }
    });
  }

  test('a row from before a renumbering is another record', () => {
    const dir = repo();
    const row = (id: string, action: string, target: string) =>
      `${dir.split('/').pop()}\tabc\t${id}\t${action}\t${target}\t\n`;
    writeFileSync(
      join(dir, PROTOCOL),
      row('0001', 'trim', '') + row('0005', 'renumber', '0004')
    );
    const out = run(dir, '0001\ttrim\n', '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(read(dir, PROTOCOL).match(/\t0001\ttrim\t/g)?.length, 2);
  });

  test('a dry run writes no protocol', () => {
    const dir = repo();
    const out = run(dir, TRIM);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.ok(!existsSync(join(dir, PROTOCOL)));
  });

  test('an apply writes every row once, and the same map again is refused', () => {
    const dir = repo();
    const out = run(dir, TRIM, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const rows = () =>
      read(dir, PROTOCOL)
        .split('\n')
        .filter((l) => l && !l.startsWith('#'));
    assert.equal(rows().length, 2, read(dir, PROTOCOL));
    assert.match(read(dir, PROTOCOL), /\t0001\ttrim\t/);

    for (const when of ['before', 'after']) {
      if (when === 'after') commit(dir, 'batch');
      const again = run(dir, TRIM, '--apply');
      assert.equal(again.status, 1, `${when}: ${again.stdout}${again.stderr}`);
      assert.match(again.stdout, /already holds every row/);
      assert.equal(rows().length, 2, read(dir, PROTOCOL));
    }

    // A row the protocol does not hold makes it another map, and only that row is added.
    const more = run(dir, `${TRIM}0004\tkeep\n`, '--apply');
    assert.equal(more.status, 0, more.stdout + more.stderr);
    assert.equal(rows().length, 3, read(dir, PROTOCOL));
  });
});

describe('a run that is cut short', () => {
  test('a TERM during the apply ends it, with no file emptied and nothing left beside', () => {
    const dir = repo();
    const mark = join(dir, '..', `${dir.split('/').pop()}.mark`);
    dirs.push(mark);
    // The first rename over a target also signals the script. It has to stop there.
    const bin = shim(
      'mv',
      `case "$*" in *rewrite-tmp*) [ -f "$MARK" ] || { : > "$MARK"; kill -TERM "$PPID"; } ;; esac\nexec "$REAL" "$@"`
    );
    const out = runIn(
      dir,
      MAP,
      { PATH: `${bin}:${process.env.PATH}`, MARK: mark },
      '--apply'
    );
    assert.equal(out.status, 143, out.stdout + out.stderr);
    assert.doesNotMatch(out.stdout, /clean/);
    for (const path of Object.keys(FILES))
      if (existsSync(join(dir, path)))
        assert.ok(statSync(join(dir, path)).size > 0, `${path} is empty`);
    const left = spawnSync('git', ['status', '--porcelain'], {
      cwd: dir,
      encoding: 'utf8'
    }).stdout;
    assert.doesNotMatch(left, /rewrite-tmp/);

    // The same map does not carry on from there: the tree is restored first.
    const again = run(dir, MAP, '--apply');
    assert.equal(again.status, 2, again.stdout + again.stderr);
    assert.match(again.stderr, /restore the tree with git/);
    assert.doesNotMatch(again.stdout, /clean/);
    spawnSync('git', ['restore', '.'], { cwd: dir });
    rmSync(join(dir, 'docs/99.adr/migration.tsv.pending'));
    const fresh = run(dir, MAP, '--apply');
    assert.equal(fresh.status, 0, fresh.stdout + fresh.stderr);
    assert.match(fresh.stdout, /clean/);
  });

  test('a replaced file keeps its mode', () => {
    const dir = repo({ ...FILES, 'tool.sh': '#!/bin/sh\n# ADR-0002\n' });
    chmodSync(join(dir, 'tool.sh'), 0o755);
    commit(dir, 'mode');
    const out = run(dir, MAP, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(read(dir, 'tool.sh'), '#!/bin/sh\n# ADR-0001\n');
    assert.equal(statSync(join(dir, 'tool.sh')).mode & 0o777, 0o755);
  });

  test('records parked by an interrupted renumbering stop every later run', () => {
    const dir = repo();
    writeFileSync(
      join(dir, 'docs/99.adr/0004-feature-d.md.renumber-tmp'),
      '# ADR-0004 — Feature d\n'
    );
    rmSync(join(dir, 'docs/99.adr/0004-feature-d.md'));
    for (const flags of [[], ['--check'], ['--apply']]) {
      const out = run(dir, MAP, ...flags);
      assert.match(out.stderr, /0004-feature-d.md.renumber-tmp/);
      assert.equal(out.status, 2, `${flags}: ${out.stdout}${out.stderr}`);
      assert.match(out.stderr, /interrupted run left files behind/);
      assert.doesNotMatch(out.stdout, /clean/);
    }
  });

  test('an engine that fails is a failed run, not a clean check', () => {
    const dir = repo();
    const bin = shim(
      'awk',
      `case "$*" in *engine.awk*) exit 9 ;; esac\nexec "$REAL" "$@"`
    );
    const out = runIn(
      dir,
      MAP,
      { PATH: `${bin}:${process.env.PATH}` },
      '--check'
    );
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.match(out.stderr, /the engine failed/);
    assert.doesNotMatch(out.stdout, /clean/);
  });
});

serial('what counts as a reference to this log', () => {
  const dir = repo({
    ...FILES,
    'docs/2.concepts/other.md': [
      'Their MADR-0002 is another scheme, and so is X_ADR-0002.',
      'Ours: ADR-0002, and (ADR-0002).',
      'Elsewhere: https://wiki.example.org/decisions/ADR-0002 stays as written.',
      ''
    ].join('\n')
  });
  const out = run(dir, MAP, '--apply');
  const page = () => read(dir, 'docs/2.concepts/other.md').split('\n');

  test('finishes clean', () =>
    assert.equal(out.status, 0, out.stdout + out.stderr));

  test('a longer token that merely ends in the id is left alone', () => {
    assert.equal(
      page()[0],
      'Their MADR-0002 is another scheme, and so is X_ADR-0002.'
    );
  });

  test('the bare id is rewritten, in brackets too', () => {
    assert.equal(page()[1], 'Ours: ADR-0001, and (ADR-0001).');
  });

  test("another site's url is left alone although it ends in the id", () => {
    assert.equal(
      page()[2],
      'Elsewhere: https://wiki.example.org/decisions/ADR-0002 stays as written.'
    );
  });
});

describe('a link does not turn new prose into a pointer', () => {
  const RECORD = 'docs/99.adr/0001-keep-a.md';
  const base = {
    ...FILES,
    [RECORD]:
      '# ADR-0001 — Keep a\n\n## Context\n\nStands alone, and it was weighed with care. It reads well.\n'
  };
  const trimmed = (body: string) => {
    const dir = repo(base);
    writeFileSync(
      join(dir, RECORD),
      `# ADR-0001 — Keep a\n\n## Context\n\n${body}\n`
    );
    return run(dir, '0001\ttrim\n', '--reworded');
  };

  test('a claim written around a link is not clean', () => {
    const out = trimmed(
      'Stands alone. This rule was wrong and is replaced by [the page](c.md).'
    );
    assert.equal(out.status, 1, out.stdout);
    assert.match(out.stdout, /add words of their own around a link/);
    assert.match(out.stdout, /0001-keep-a\.md: This rule was wrong/);
    assert.doesNotMatch(out.stdout, /^clean/m);
  });

  test('a sentence that only says where the rest went still passes', () => {
    for (const pointer of [
      'The rest is in [the page](c.md).',
      'See [the page](c.md).',
      'The rationale now lives in [the design note](c.md).'
    ]) {
      const out = trimmed(`Stands alone. ${pointer}`);
      assert.equal(out.status, 0, `${pointer}\n${out.stdout}`);
      assert.match(out.stdout, /only point at a link/);
    }
  });
});

serial('a tree checked out with CRLF', () => {
  const crlf = (text: string) => text.replace(/\n/g, '\r\n');
  const files = Object.fromEntries(
    Object.entries({
      ...FILES,
      'docs/2.concepts/other.md': [
        'See [the old one][d] and [ADR-0003](../99.adr/0003-feature-c.md#rules).',
        '',
        '[d]: ../99.adr/0002-old-b.md',
        ''
      ].join('\n'),
      'docs/99.adr/0003-feature-c.md':
        '# ADR-0003 — Feature c\n\n## Rules\n\nRules.\n'
    }).map(([path, body]) => [path, crlf(body)])
  );
  const dir = repo(files);
  const out = run(dir, '0001\tkeep\n0002\tmerge\t0001\n', '--apply');

  test('finishes clean, anchors and all', () =>
    assert.equal(out.status, 0, out.stdout + out.stderr));

  test('a reference definition keeps its file extension', () => {
    assert.match(
      read(dir, 'docs/2.concepts/other.md'),
      /^\[d\]: \.\.\/99\.adr\/0001-keep-a\.md\r$/m
    );
  });

  test('every line still ends the way it did', () => {
    const text = read(dir, 'docs/2.concepts/other.md');
    assert.equal(text.split('\r\n').length, text.split('\n').length);
  });
});

test('no run leaves a temp file beside a target', () => {
  const dir = repo();
  run(dir, MAP, '--apply');
  const walk = (d: string): string[] =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) =>
      e.name === '.git'
        ? []
        : e.isDirectory()
          ? walk(join(d, e.name))
          : [join(d, e.name)]
    );
  assert.deepEqual(
    walk(dir).filter((f) => /rewrite-tmp|renumber-tmp/.test(f)),
    []
  );
});

// Four ways a run could look finished without being so, found by a second reviewer running
// the script against cases the suite above did not have.
describe('a run that looks finished and is not', () => {
  test('a search that could not open a file is a failed scan, whatever its status', () => {
    const dir = repo({ ...FILES, 'guide.md': 'The rule lives in ADR-0004.\n' });
    // What git does for a file it cannot read: it carries on, exits 0 or 1 as if nothing had
    // happened, and says so on stderr. Simulated, because root reads everything.
    const bin = shim(
      'git',
      `"$REAL" "$@"; rc=$?\ncase "$1" in grep) echo "error: failed to stat 'guide.md': Permission denied" >&2 ;; esac\nexit $rc`
    );
    for (const flags of [[], ['--apply']]) {
      const out = runIn(
        dir,
        '0004\tdrop\n',
        { PATH: `${bin}:${process.env.PATH}` },
        ...flags
      );
      assert.equal(out.status, 2, `${flags}: ${out.stdout}${out.stderr}`);
      assert.match(out.stderr, /search failed/);
      assert.doesNotMatch(out.stdout, /clean|would remove|nothing to remove/);
      assert.ok(existsSync(join(dir, 'docs/99.adr/0004-feature-d.md')));
    }
  });

  test('an empty protocol file still receives the rows of the batch', () => {
    for (const before of [undefined, '', 'present']) {
      const dir = repo();
      const protocol = join(dir, 'docs/99.adr/migration.tsv');
      if (before === '') writeFileSync(protocol, '');
      if (before === 'present')
        writeFileSync(
          protocol,
          '# batch\tbase\tid\taction\ttarget\tlabel\n9\tabc\t0009\ttrim\t\t\n'
        );
      const out = run(dir, '0001\ttrim\n', '--apply');
      assert.equal(out.status, 0, `${before}: ${out.stdout}${out.stderr}`);
      const rows = read(dir, 'docs/99.adr/migration.tsv')
        .split('\n')
        .filter((line) => /\t0001\ttrim\t/.test(line));
      assert.equal(
        rows.length,
        1,
        `${JSON.stringify(before)}: ${read(dir, 'docs/99.adr/migration.tsv')}`
      );
      assert.match(read(dir, 'docs/99.adr/migration.tsv'), /^# /);
    }
  });

  test('a sentence that only opens like a pointer is read like any other', () => {
    const base = {
      'docs/99.adr/index.md': '# ADRs\n\n- [ADR-0001](0001-keep-a.md)\n',
      'docs/99.adr/0001-keep-a.md':
        '# ADR-0001 — Keep a\n\n## Context\n\nStands alone.\n'
    };
    const reworded = (body: string) => {
      const dir = repo(base);
      writeFileSync(
        join(dir, 'docs/99.adr/0001-keep-a.md'),
        `# ADR-0001 — Keep a\n\n## Context\n\n${body}\n`
      );
      return run(dir, '0001\ttrim\n', '--reworded');
    };
    const claim = reworded(
      'Stands alone. Supersedes [the old text](index.md) and guarantees unlimited storage.'
    );
    assert.equal(claim.status, 1, claim.stdout + claim.stderr);
    assert.match(claim.stdout, /guarantees unlimited storage/);
    for (const pointer of [
      'Supersedes [ADR-0002](index.md).',
      'Partly superseded by ADR-0002 and ADR-0003.'
    ]) {
      const out = reworded(`Stands alone. ${pointer}`);
      assert.equal(out.status, 0, `${pointer}\n${out.stdout}${out.stderr}`);
    }
  });
});

// ---------------------------------------------------------------------------------------
// Cases an audit reproduced: each one ended in exit 0 and `clean` with a record or a
// citation lost.

const git = (dir: string, ...args: string[]) =>
  spawnSync('git', args, { cwd: dir, encoding: 'utf8' });

describe('an interrupted run is undone, never resumed', () => {
  const PENDING = 'docs/99.adr/migration.tsv.pending';
  const LOG = {
    'docs/99.adr/0002-queue.md': '# ADR-0002 — Queue\n',
    'docs/99.adr/0003-cache.md': '# ADR-0003 — Cache\n',
    'docs/99.adr/0005-cache.md': '# ADR-0005 — Cache again\n',
    'README.md': 'Cache policy: ADR-0003, then ADR-0005.\n'
  };
  const tree = (dir: string) =>
    git(dir, 'ls-files', '--cached', '--others')
      .stdout.split('\n')
      .filter((f, i, all) => f && all.indexOf(f) === i)
      .filter((f) => existsSync(join(dir, f)))
      .sort()
      .map((f) => [f, read(dir, f).replace(/^(\S+)\t\w+\t/gm, '$1\tbase\t')]);
  /** The environment in which `name`, once it ran on `when`, also ends the script. */
  const cutAt = (name: string, when: string) => ({
    PATH: `${shim(
      name,
      `"$REAL" "$@"; rc=$?\ncase "$*" in ${when}) kill -TERM $PPID ;; esac\nexit $rc`
    )}:${process.env.PATH}`
  });
  /** Does what the message says, and nothing else. */
  const undo = (dir: string, stderr: string, ...paths: string[]) => {
    assert.match(stderr, /restore the tree with git/);
    const named = stderr.trim().split('\n').slice(1);
    assert.equal(named.at(-1), PENDING);
    assert.equal(git(dir, 'restore', '--', ...paths).status, 0);
    for (const f of named) rmSync(join(dir, f));
    assert.equal(git(dir, 'status', '--porcelain').stdout, '');
  };

  for (const [name, when] of [
    ['after the first citing file', '*" README.md"'],
    ['after the protocol was written', '*99.adr/migration.tsv']
  ] as const)
    test(`a merge cut off ${name}`, () => {
      const dir = repo(LOG);
      const map = '0005\tmerge\t0003\n';
      const cut = runIn(
        dir,
        map,
        cutAt('mv', when),
        '--batch=merge',
        '--apply'
      );
      assert.equal(cut.status, 143, cut.stdout + cut.stderr);
      const left = tree(dir);
      for (const out of [
        run(dir, map, '--apply'),
        run(dir, map),
        run(dir, '0002\tkeep\n', '--check'),
        run(dir, '0002\ttrim\n', '--apply')
      ]) {
        assert.equal(out.status, 2, out.stdout + out.stderr);
        assert.doesNotMatch(out.stdout, /clean/);
      }
      assert.deepEqual(tree(dir), left);

      undo(
        dir,
        run(dir, map, '--apply').stderr,
        'README.md',
        'docs/99.adr/0005-cache.md'
      );
      const fresh = run(dir, map, '--batch=merge', '--apply');
      assert.equal(fresh.status, 0, fresh.stdout + fresh.stderr);
      const whole = repo(LOG);
      run(whole, map, '--batch=merge', '--apply');
      assert.deepEqual(tree(dir), tree(whole));
    });

  test('a batch that had finished its writes is undone too, whatever the options', () => {
    const dir = repo({ ...LOG, 'README.md': 'Nothing.\n' });
    const cut = runIn(
      dir,
      '0002\tdrop\n',
      cutAt('rm', '*0002-queue.md'),
      '--apply'
    );
    assert.equal(cut.status, 143, cut.stdout + cut.stderr);
    const left = tree(dir);
    for (const [map, ...flags] of [
      ['0002\tdrop\n'],
      ['0002\tdrop\n', '--exclude=docs/old'],
      ['0003\tdrop\n'],
      ['0003\ttrim\n']
    ] as [string, ...string[]][]) {
      const out = run(dir, map, ...flags, '--apply');
      assert.equal(out.status, 2, out.stdout + out.stderr);
    }
    assert.deepEqual(tree(dir), left);
    undo(
      dir,
      run(dir, '0002\tdrop\n', '--apply').stderr,
      'docs/99.adr/0002-queue.md'
    );
    const fresh = run(dir, '0002\tdrop\n', '--apply');
    assert.equal(fresh.status, 0, fresh.stdout + fresh.stderr);
  });

  test('a removed record that is gone already is no record to apply', () => {
    const dir = repo({ ...LOG, 'README.md': 'Nothing.\n' });
    rmSync(join(dir, 'docs/99.adr/0002-queue.md'));
    const out = run(dir, '0002\tdrop\n', '--apply');
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.match(out.stderr, /0002: no record/);
  });
});

describe('an excluded path beside the log', () => {
  const files = {
    'docs/99.adr/0001-use-queue.md': '# ADR-0001 — Queue\n',
    'docs/99.adr/0003-api.md': '# ADR-0003 — Api\n',
    'docs/archive v1/99.adr/0001-independent.md': '# ADR-0001 — Theirs\n',
    'docs/old/99.adr/0001-older.md': '# ADR-0001 — Older\n',
    'docs/page.md': '[older](old/99.adr/0001-older.md)\n'
  };
  const THEIRS = 'docs/archive v1/99.adr/0001-independent.md';

  test('keeps its records through the closing check', () => {
    const flags = ['--exclude=docs/archive v1', '--exclude=docs/old/'];
    const dir = repo(files);
    const out = run(dir, '0001\tdrop\n', ...flags, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.match(out.stdout, /removed 1 records/);
    assert.ok(existsSync(join(dir, THEIRS)));
    assert.ok(existsSync(join(dir, 'docs/old/99.adr/0001-older.md')));
    assert.equal(read(dir, 'docs/page.md'), files['docs/page.md']);

    const again = run(dir, '0001\tdrop\n', ...flags, '--check');
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.ok(existsSync(join(dir, 'docs/99.adr/0003-api.md')));
    assert.ok(existsSync(join(dir, THEIRS)));
    assert.equal(read(dir, 'docs/page.md'), files['docs/page.md']);
  });

  for (const spelled of [
    'docs/adr',
    './docs/adr',
    'docs//adr/',
    'docs/x/../adr',
    'ABS'
  ])
    test(`keeps its records when both paths are spelled like ${spelled}`, () => {
      const dir = repo({
        'docs/adr/0001-queue.md': '# ADR-0001 — Queue\n',
        'docs/archive/adr/0001-theirs.md': '# ADR-0001 — Theirs\n'
      });
      const top = git(dir, 'rev-parse', '--show-toplevel').stdout.trim();
      const out = run(
        dir,
        '0001\tdrop\n',
        `--log=${spelled.replace('ABS', `${top}/docs/adr`)}`,
        `--exclude=${spelled.replace('ABS', `${top}/docs/adr`).replace(/adr\/?$/, 'archive')}`,
        '--apply'
      );
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.ok(!existsSync(join(dir, 'docs/adr/0001-queue.md')));
      assert.ok(existsSync(join(dir, 'docs/archive/adr/0001-theirs.md')));
    });

  test('is refused where it covers a record of the log, or part of a locale tree', () => {
    const own = {
      'docs/99.adr/0001-frozen.md': '# ADR-0001 — Frozen\n',
      'docs/99.adr/0003-frozen.md': '# ADR-0003 — New\n',
      'docs/de/99.adr/0001-frozen.md': '# ADR-0001 — Alt\n',
      'docs/de/99.adr/0003-frozen.md': '# ADR-0003 — Neu\n',
      'README.md': 'ADR-0001 and ADR-0003.\n'
    };
    for (const covers of [
      'docs/99.adr/0001-frozen.md',
      './docs/99.adr/0001-frozen.md',
      'docs/99.adr',
      'docs',
      'docs/de/99.adr/0001-frozen.md'
    ]) {
      const dir = repo(own);
      for (const out of [
        run(dir, '0003\tmerge\t0001\n', `--exclude=${covers}`, '--check'),
        run(dir, '0003\tmerge\t0001\n', `--exclude=${covers}`, '--apply')
      ]) {
        assert.equal(out.status, 2, `${covers}: ${out.stdout}${out.stderr}`);
        assert.match(out.stderr, /--exclude covers records of the log/);
        assert.match(out.stderr, /0001-frozen\.md/);
      }
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');
    }
    const whole = run(
      repo(own),
      '0003\tmerge\t0001\n',
      '--exclude=docs/de',
      '--apply'
    );
    assert.equal(whole.status, 0, whole.stdout + whole.stderr);
  });

  test('keeps them where it is a repository of its own', () => {
    const dir = repo({
      'docs/99.adr/0001-use-queue.md': '# ADR-0001 — Queue\n'
    });
    mkdirSync(join(dir, 'docs/vendor/99.adr'), { recursive: true });
    const theirs = join(dir, 'docs/vendor/99.adr/0001-x.md');
    writeFileSync(theirs, '# ADR-0001 — X\n');
    git(join(dir, 'docs/vendor'), 'init', '-q');
    const out = run(dir, '0001\tdrop\n', '--exclude=docs/vendor', '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.ok(existsSync(theirs));
  });
});

describe('a log beside the one being worked on', () => {
  const files = (sibling: string, name = '0001-round-invoices.md') => ({
    'docs/adr/0001-use-shared-cache.md': '# 1. Use a shared cache\n',
    'docs/adr/0002-use-queues.md': '# 2. Use queues\n',
    [`docs/${sibling}/adr/${name}`]: '# 1. Round invoices\n',
    'docs/99.adr/0001-use-shared-cache.md': '# Use a shared cache\n'
  });
  const MOVE =
    '0001\tmove\tdocs/99.adr/0001-use-shared-cache.md\tADR-new-0001\n';

  test('that is no translation of it stops every mode until it is excluded', () => {
    for (const sibling of ['billing', 'api', 'hr-policies', '2.billing']) {
      const dir = repo(files(sibling));
      for (const flags of [[], ['--apply'], ['--check'], ['--cites']]) {
        const out = run(dir, MOVE, '--log=docs/adr', ...flags);
        assert.equal(out.status, 2, `${sibling}: ${out.stdout}${out.stderr}`);
        assert.ok(
          out.stderr.endsWith(`--exclude=docs/${sibling}/adr\n`),
          out.stderr
        );
      }
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');

      const out = run(
        dir,
        MOVE,
        '--log=docs/adr',
        `--exclude=docs/${sibling}/adr`,
        '--apply'
      );
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.ok(!existsSync(join(dir, 'docs/adr/0001-use-shared-cache.md')));
      assert.equal(
        read(dir, `docs/${sibling}/adr/0001-round-invoices.md`),
        '# 1. Round invoices\n'
      );
    }
  });

  test('follows it as a locale tree by its name, or by the file names it shares', () => {
    for (const [sibling, name] of [
      ['de', '0001-gemeinsamer-cache.md'],
      ['pt-BR', '0001-cache-partilhada.md'],
      ['zh_CN', '0001-cache.md'],
      ['zh-Hans-CN', '0001-cache.md'],
      ['es-419', '0001-cache.md'],
      ['fil', '0001-cache.md'],
      ['german', '0001-use-shared-cache.md']
    ] as const) {
      const dir = repo(files(sibling, name));
      const out = run(dir, MOVE, '--log=docs/adr', '--apply');
      assert.equal(out.status, 0, `${sibling}: ${out.stdout}${out.stderr}`);
      assert.ok(!existsSync(join(dir, `docs/${sibling}/adr/${name}`)));
    }
  });
});

describe('a link out of a log that is left out', () => {
  const THEIRS = 'docs/billing/99.adr/0001-invoices.md';
  const LEFT_OUT = '--exclude=docs/billing/99.adr';
  const files = (theirs: string) => ({
    'docs/99.adr/0001-cache.md': '# ADR-0001 — Cache\n',
    'docs/99.adr/0003-api.md': '# ADR-0003 — Api\n',
    'docs/guide.md': '# Guide\n',
    [THEIRS]: `# ADR-0001 — Invoices\n\n${theirs}\n`
  });
  const CACHE = '[cache](../../99.adr/0001-cache.md)';

  test('holds every removal of its target before the first write', () => {
    for (const link of [
      CACHE,
      '[cache](../../99.adr/0001-cache.md#context)',
      '[cache]: ../../99.adr/0001-cache.md',
      '[cache](/adr/0001-cache)'
    ])
      for (const map of [
        '0001\tdrop\n',
        '0001\tmerge\t0003\n',
        '0001\tmove\tdocs/guide.md\tthe guide\n'
      ]) {
        const dir = repo(files(link));
        for (const flags of [[], ['--apply']]) {
          const out = run(dir, map, LEFT_OUT, ...flags);
          assert.equal(out.status, 1, `${link}: ${out.stdout}${out.stderr}`);
          assert.ok(out.stdout.includes(`${THEIRS}:3:${link}\n`), out.stdout);
          assert.match(out.stdout, /nothing (would be|was) written/);
        }
        assert.equal(git(dir, 'status', '--porcelain').stdout, '');
      }
  });

  test('is found whatever the numbering, the page or the folder, never in an ignored file', () => {
    const link = '[cache](../../99.adr/0001-cache.md)\n';
    for (const [at, text] of [
      ['001-invoices.md', link],
      ['index.mdx', link],
      ['archived/0002-receipts.md', '[cache](../../../99.adr/0001-cache.md)\n']
    ] as const) {
      const dir = repo({
        ...files('Nothing.'),
        [`docs/billing/99.adr/${at}`]: text
      });
      const out = run(dir, '0001\tdrop\n', LEFT_OUT, '--apply');
      assert.equal(out.status, 1, `${at}: ${out.stdout}${out.stderr}`);
      assert.ok(out.stdout.includes(`docs/billing/99.adr/${at}:1:`));
      assert.ok(existsSync(join(dir, 'docs/99.adr/0001-cache.md')));
    }
    // Numbered in its own way throughout.
    const own = repo({
      'docs/99.adr/0001-cache.md': '# ADR-0001 — Cache\n',
      'docs/99.adr/0003-api.md': '# ADR-0003 — Api\n',
      'docs/billing/99.adr/001-invoices.md': link
    });
    const held = run(own, '0001\tdrop\n', LEFT_OUT, '--apply');
    assert.equal(held.status, 1, held.stdout + held.stderr);
    const dir = repo({ ...files('Nothing.'), '.gitignore': '*.local.md\n' });
    writeFileSync(join(dir, 'docs/billing/99.adr/draft.local.md'), link);
    const out = run(dir, '0001\tdrop\n', LEFT_OUT, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
  });

  test('is not looked for in another tree that is left out', () => {
    const dir = repo({
      '0001-cache.md': '# ADR-0001 — Cache\n',
      '0003-api.md': '# ADR-0003 — Api\n',
      'vendor/example.md': '[cache](/adr/0001-cache)\n'
    });
    const flags = ['--log=.', '--exclude=vendor', '--apply'];
    const out = run(dir, '0001\tdrop\n', ...flags);
    assert.equal(out.status, 0, out.stdout + out.stderr);
  });

  test('is named by the closing check too, and settled by its owner', () => {
    const dir = repo(files('Nothing yet.'));
    const applied = run(dir, '0001\tmerge\t0003\n', LEFT_OUT, '--apply');
    assert.equal(applied.status, 0, applied.stdout + applied.stderr);
    writeFileSync(join(dir, THEIRS), `${CACHE}\n`);
    const open = run(dir, '0001\tmerge\t0003\n', LEFT_OUT, '--check');
    assert.equal(open.status, 1, open.stdout + open.stderr);
    assert.ok(open.stdout.includes(`${THEIRS}:1:${CACHE}\n`), open.stdout);
    assert.doesNotMatch(open.stdout, /clean/);
    writeFileSync(join(dir, THEIRS), '[api](../../99.adr/0003-api.md)\n');
    const settled = run(dir, '0001\tmerge\t0003\n', LEFT_OUT, '--check');
    assert.equal(settled.status, 0, settled.stdout + settled.stderr);
  });

  test('changes nothing where its target stays or is a record of its own', () => {
    const theirs = [
      '[api](../../99.adr/0003-api.md) and [api](/adr/0003-api)',
      'ADR-0001, [own](0001-invoices.md), [own](/adr/0001-invoices)',
      '[renamed since](0001-bills.md), [[0001-invoices]]',
      '[elsewhere](https://example.org/adr/0001-cache)'
    ].join('\n');
    const dir = repo(files(theirs));
    const before = read(dir, THEIRS);
    const plain = repo(files('Nothing.'));
    for (const flags of [[], ['--apply'], ['--check']]) {
      const out = run(dir, '0001\tdrop\n', LEFT_OUT, ...flags);
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.equal(
        out.stdout,
        run(plain, '0001\tdrop\n', LEFT_OUT, ...flags).stdout
      );
    }
    assert.equal(read(dir, THEIRS), before);
  });

  test('is no question where the import keeps the route it names', () => {
    const dir = repo({
      'docs/adr/0001-cache.md': '# 1. Cache\n',
      'docs/99.adr/0001-cache.md': '# ADR-new-0001\n',
      'docs/billing/adr/0001-invoices.md': '[cache](/adr/0001-cache)\n'
    });
    const out = run(
      dir,
      '0001\tmove\tdocs/99.adr/0001-cache.md\tADR-new-0001\n',
      '--log=docs/adr',
      '--exclude=docs/billing/adr',
      '--apply'
    );
    assert.equal(out.status, 0, out.stdout + out.stderr);
  });
});

describe('two records with one id', () => {
  test('stop every mode, and both are named', () => {
    const dir = repo({
      'docs/99.adr/0001-cache.md': '# ADR-0001 — Cache\n',
      'docs/99.adr/0001-queue.md': '# ADR-0001 — Queue\n',
      'docs/99.adr/0003-api.md': '# ADR-0003 — Api\n'
    });
    for (const out of [
      run(dir, '0001\tdrop\n'),
      run(dir, '0001\tdrop\n', '--apply'),
      run(dir, '0001\tdrop\n', '--check')
    ]) {
      assert.equal(out.status, 2, out.stdout + out.stderr);
      assert.match(out.stderr, /0001-cache\.md/);
      assert.match(out.stderr, /0001-queue\.md/);
    }
    assert.ok(existsSync(join(dir, 'docs/99.adr/0001-cache.md')));
    assert.ok(existsSync(join(dir, 'docs/99.adr/0001-queue.md')));
  });

  test('are no collision across two locale trees', () => {
    const out = run(repo(), MAP);
    assert.equal(out.status, 0, out.stdout + out.stderr);
  });
});

describe('a tracked file the search would not open', () => {
  const files = {
    'docs/99.adr/0001-a.md': '# ADR-0001 — A\n',
    'docs/99.adr/0002-b.md': '# ADR-0002 — B\n',
    'manual/why.md': 'See ADR-0001.\n'
  };

  test('a sparse checkout that omits one stops the run, excluded or not', () => {
    const dir = repo(files);
    git(dir, 'sparse-checkout', 'set', 'docs');
    assert.ok(!existsSync(join(dir, 'manual/why.md')));
    for (const flags of [
      [],
      ['--apply'],
      ['--check'],
      ['--exclude=manual', '--apply']
    ]) {
      const out = run(dir, '0001\tdrop\n', ...flags);
      assert.equal(out.status, 2, out.stdout + out.stderr);
      assert.match(out.stderr, /manual\/why\.md/);
      assert.match(out.stderr, /git sparse-checkout disable/);
      assert.doesNotMatch(out.stdout, /clean/);
    }
    assert.ok(existsSync(join(dir, 'docs/99.adr/0001-a.md')));
  });

  test('a name no list can carry stops a batch that does not touch its reference', () => {
    const dir = repo({ ...files, 'manual/a\tb.md': 'See ADR-0002.\n' });
    writeFileSync(join(dir, 'manual/why.md'), 'Nothing.\n');
    const out = run(dir, '0001\tdrop\n', '--apply');
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.match(out.stderr, /holds a newline or a tab/);
    assert.ok(existsSync(join(dir, 'docs/99.adr/0001-a.md')));
    assert.ok(!existsSync(join(dir, 'docs/99.adr/migration.tsv')));
  });

  test('a tracked file an ignore rule matches is searched like any other', () => {
    const dir = repo(files);
    writeFileSync(join(dir, '.gitignore'), 'manual/\n');
    const out = run(dir, '0001\tdrop\n', '--apply');
    assert.equal(out.status, 1, out.stdout + out.stderr);
    assert.match(out.stdout, /manual\/why\.md:1:/);
    assert.ok(existsSync(join(dir, 'docs/99.adr/0001-a.md')));
  });
});

describe('a Markdown link whose target is not beside its label', () => {
  for (const [name, text, after] of [
    [
      'a definition over two lines',
      '[old]:\n  0001-old.md\n',
      '[old]:\n  0002-new.md\n'
    ],
    [
      'one in angle brackets',
      '[old]:\n<0001-old.md>\n',
      '[old]:\n<0002-new.md>\n'
    ],
    [
      'one in a quote',
      '> [old]:\n> 0001-old.md "t"\n',
      '> [old]:\n> 0002-new.md "t"\n'
    ],
    [
      'one in a quote on one line',
      '> [old]: 0001-old.md\n',
      '> [old]: 0002-new.md\n'
    ],
    [
      'one in a list item',
      '- [old]:\n  0001-old.md\n',
      '- [old]:\n  0002-new.md\n'
    ],
    [
      'one in a numbered list on one line',
      '1. [old]: 0001-old.md\n',
      '1. [old]: 0002-new.md\n'
    ],
    [
      'one right after an empty one',
      '[empty]:\n[old]: 0001-old.md\n',
      '[empty]:\n[old]: 0002-new.md\n'
    ],
    [
      'a link in a footnote that starts on the next line',
      '[^why]:\n    [choice](0001-old.md)\n',
      '[^why]:\n    [choice](0002-new.md)\n'
    ],
    [
      'a link that opens a footnote',
      '[^why]: [choice](0001-old.md)\n',
      '[^why]: [choice](0002-new.md)\n'
    ],
    [
      'an inline link over two lines',
      '[x](\n0001-old.md)\n',
      '[x](\n0002-new.md)\n'
    ],
    [
      'an inline link after a space',
      '[x]( 0001-old.md )\n',
      '[x]( 0002-new.md )\n'
    ],
    [
      'a CRLF definition',
      '[old]:\r\n  0001-old.md\r\n',
      '[old]:\r\n  0002-new.md\r\n'
    ]
  ] as const)
    test(`${name} refuses a drop and follows a merge`, () => {
      const files = {
        'docs/99.adr/0001-old.md': '# ADR-0001 — Old\n',
        'docs/99.adr/0002-new.md': '# ADR-0002 — New\n',
        'docs/99.adr/0003-cites.md': `# ADR-0003 — Cites\n\nSee [history][old].\n\n${text}`
      };
      const dropped = repo(files);
      const out = run(dropped, '0001\tdrop\n', '--apply');
      assert.equal(out.status, 1, out.stdout + out.stderr);
      assert.match(out.stdout, /0003-cites\.md:\d+:/);
      assert.ok(existsSync(join(dropped, 'docs/99.adr/0001-old.md')));

      const merged = repo(files);
      const ok = run(merged, '0001\tmerge\t0002\n', '--apply');
      assert.equal(ok.status, 0, ok.stdout + ok.stderr);
      assert.ok(read(merged, 'docs/99.adr/0003-cites.md').endsWith(after));
    });

  test('an empty definition does not reach past a blank line', () => {
    const dir = repo({
      'docs/99.adr/0001-old.md': '# ADR-0001 — Old\n',
      'docs/99.adr/0002-new.md': '# ADR-0002 — New\n\n[old]:\n\n0001-old.md\n'
    });
    const out = run(dir, '0001\tdrop\n');
    assert.equal(out.status, 0, out.stdout + out.stderr);
  });
});

test('a definition with a URL is left as it is in a file that changes', () => {
  const defs =
    '[a]: https://example.org/spec\n[b]: <https://example.org/b> "B"\n';
  const dir = repo({
    'docs/99.adr/0001-old.md': '# ADR-0001 — Old\n',
    'docs/99.adr/0002-new.md': '# ADR-0002 — New\n',
    'README.md': `See ADR-0001.\n\n${defs}`
  });
  const out = run(dir, '0001\tmerge\t0002\n', '--apply');
  assert.equal(out.status, 0, out.stdout + out.stderr);
  assert.equal(read(dir, 'README.md'), `See ADR-0002.\n\n${defs}`);
});

describe('the file name of a removed record in a form no rewrite knows', () => {
  const OLD = 'docs/99.adr/0001-old.md';
  const GUIDE = '# Guide\n\nSee [old](99.adr/0001-old.md).\n';
  const base = {
    [OLD]: '# ADR-0001 — Old\n',
    'docs/99.adr/0002-new.md': '# ADR-0002 — New\n',
    'docs/guide.md': '# Guide\n'
  };
  const ROWS = [
    '0001\tdrop\n',
    '0001\tmerge\t0002\n',
    '0001\tmove\tdocs/guide.md\tthe guide\n'
  ] as const;
  const noted = (out: { stdout: string }) =>
    out.stdout.match(
      /^note: a removed record's file name.*\n(?:\S+:\d+:.*\n)+/m
    )?.[0] ?? '';
  // Every file but the page in question, the commit in the protocol's rows aside.
  const tree = (dir: string, page: string) =>
    git(dir, 'ls-files', '--cached', '--others')
      .stdout.split('\n')
      .filter((f) => f && f !== page && existsSync(join(dir, f)))
      .map((f) => [f, read(dir, f).replace(/\t[0-9a-f]{12}\t/g, '\t')]);

  for (const [page, line] of [
    ['README.adoc', `See xref:${OLD}[the decision].`],
    ['docs/99.adr/README.rst', 'See `the decision <0001-old.md>`_.'],
    ['docs/99.adr/0003-x.md', "See <a href='0001-old.md'>it</a>."],
    ['docs/99.adr/nav.js', "const href = '0001-old.md';"]
  ] as const)
    test(`${page}: ${line} is noted, and the batch runs as without it`, () => {
      for (const row of ROWS) {
        const body = `# X\n\n${line}\n`;
        const dir = repo({ ...base, [page]: body });
        const plain = repo({ ...base, [page]: '# X\n\nNothing.\n' });
        for (const flags of [['--check'], [], ['--apply']]) {
          const out = run(dir, row, '--batch=b', ...flags);
          const without = run(plain, row, '--batch=b', ...flags);
          assert.equal(out.status, without.status, out.stdout + out.stderr);
          assert.ok(noted(out).endsWith(`:\n${page}:3:${line}\n`), out.stdout);
          assert.equal(noted(without), '');
          assert.equal(read(dir, page), body);
          assert.deepEqual(tree(dir, page), tree(plain, page));
        }
        assert.ok(!existsSync(join(dir, OLD)));
        // The map holds ids: with the record gone, a check cannot know its name.
        const later = run(dir, row, '--check');
        assert.equal(later.status, 0, later.stdout + later.stderr);
        assert.equal(noted(later), '');
      }
    });

  test('a link the script resolves is no such line, whatever it becomes', () => {
    const files = { ...base, 'docs/x.md': GUIDE };
    for (const row of [...ROWS, '0001\tmove\t/handbook/0001-old.md\tit\n'])
      assert.equal(noted(run(repo(files), row)), '', row);
  });

  test('a plan lists them by a dry run of the removals as drops', () => {
    const line = `xref:${OLD}[x]`;
    const dir = repo({ ...base, 'docs/x.md': GUIDE, 'docs/y.adoc': line });
    const planned = run(dir, '0001\tmove\tdocs/later.md\tit\n');
    assert.equal(planned.status, 2, planned.stdout); // the page is not written yet
    const out = run(dir, ROWS[0]);
    assert.equal(out.status, 1, out.stdout + out.stderr);
    assert.ok(noted(out).endsWith(`:\ndocs/y.adoc:1:${line}\n`), out.stdout);
    assert.equal(git(dir, 'status', '--porcelain').stdout, '');
  });

  test('a merge notes the link that now leads to its own record', () => {
    const line = 'Supersedes [the original](0001-old.md).';
    const dir = repo({
      ...base,
      'docs/99.adr/0002-new.md': `# ADR-0002 — New\n\n${line}\n`,
      'docs/x.md': GUIDE
    });
    const out = run(dir, ROWS[1], '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.ok(noted(out).endsWith(`:\ndocs/99.adr/0002-new.md:3:${line}\n`));
  });
});

// An ordinary Duxt page renders the frontmatter title. Its introduction
// can be new, but a second H1 or a new claim under a section cannot slip by.
describe('a new Duxt page checked for rewording', () => {
  const title = '---\ntitle: Cache\ndescription: Caching rules.\n---\n\n';
  const intro = 'These rules govern the cache.\n\n';
  const check = (body: string) => {
    const dir = repo({
      'docs/99.adr/0001-cache.md':
        '# ADR-0001 — Cache\n\nOnly read cached responses online.\n'
    });
    mkdirSync(join(dir, 'docs/1.guides'));
    writeFileSync(join(dir, 'docs/1.guides/1.cache.md'), body);
    return run(
      dir,
      '0001\tmove\tdocs/1.guides/1.cache.md\tCache\n',
      '--reworded'
    );
  };

  test('uses the rendered title for the introduction', () => {
    const out = check(
      title + intro + '## Details\n\nOnly read cached responses online.\n'
    );
    assert.equal(out.status, 0, out.stdout + out.stderr);
  });

  test('cannot use a body H1 instead of or alongside the title', () => {
    for (const prefix of ['', title]) {
      const out = check(prefix + '# Cache\n\n' + intro);
      assert.equal(out.status, 1, out.stdout + out.stderr);
      assert.match(out.stdout, /1\.cache\.md: # Cache/);
    }
  });

  test('limits the introduction exception to one paragraph', () => {
    for (const prefix of [intro, '## Details\n\n', '- ']) {
      const out = check(title + prefix + 'Always serve offline responses.\n');
      assert.equal(out.status, 1, out.stdout + out.stderr);
      assert.match(out.stdout, /Always serve offline responses/);
      assert.doesNotMatch(out.stdout, /These rules govern the cache/);
    }
  });
});

describe('the pages a trim moved sentences to', () => {
  const trim = (page: string, target: string) => {
    const dir = repo({
      'docs/99.adr/0001-cache.md':
        '# ADR-0001 — Cache\n\nCache it. Only read cached responses online.\n',
      'docs/the cache.md': '# Cache\n\nA page.\n'
    });
    writeFileSync(
      join(dir, 'docs/99.adr/0001-cache.md'),
      '# ADR-0001 — Cache\n\nCache it. See [the page](<../the cache.md>).\n'
    );
    writeFileSync(join(dir, 'docs/the cache.md'), page);
    return run(dir, `0001\ttrim\t${target}\n`, '--reworded');
  };

  test('are compared with their own text and the record', () => {
    const invented = trim(
      '# Cache\n\nA page.\n\nAlways serve offline responses.\n',
      'docs/the cache.md'
    );
    assert.equal(invented.status, 1, invented.stdout + invented.stderr);
    assert.match(invented.stdout, /Always serve offline responses/);

    const moved = trim(
      '# Cache\n\nA page.\n\nOnly read cached responses online.\n',
      'docs/the cache.md'
    );
    assert.equal(moved.status, 0, moved.stdout + moved.stderr);
    assert.match(moved.stdout, /compared 2 pages/);
  });

  test('that cannot be read fail the comparison', () => {
    const page = 'docs/the cache.md';
    const dir = repo({
      'docs/99.adr/0001-cache.md': '# ADR-0001 — Cache\n\nCache it.\n',
      [page]: '# Cache\n\nA page.\n'
    });
    // Gone between the check that it exists and the read, as root reads everything.
    const bin = shim(
      'awk',
      `case "$*" in *reworded.awk*) rm -f "$VICTIM" ;; esac\nexec "$REAL" "$@"`
    );
    const out = runIn(
      dir,
      `0001\ttrim\t${page}\n`,
      { PATH: `${bin}:${process.env.PATH}`, VICTIM: join(dir, page) },
      '--reworded'
    );
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.match(out.stderr, /cannot read: docs\/the cache\.md/);
    assert.doesNotMatch(out.stdout, /clean/);
  });

  test('have to exist', () => {
    const out = trim('# Cache\n\nA page.\n', 'docs/the cache.md,docs/gone.md');
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.match(out.stderr, /docs\/gone\.md/);
  });
});

describe('a table row a trim moved into an existing table', () => {
  const HEAD = '| Route | Purpose |\n| --- | --- |\n';
  const USERS = '| /users | List users. Never cached. |\n';
  const ORDERS = '| /orders | List orders |\n';
  const moved = (table: string) => {
    const dir = repo({
      'docs/99.adr/0001-api.md': `# ADR-0001 — Api\n\nServe it.\n\n${HEAD}| /carts | List carts |\n${ORDERS}`,
      'docs/reference.md': `# Api\n\nThe routes:\n${HEAD}${USERS}`
    });
    writeFileSync(
      join(dir, 'docs/99.adr/0001-api.md'),
      `# ADR-0001 — Api\n\nServe it.\n\n${HEAD}| /carts | List carts |\n`
    );
    writeFileSync(
      join(dir, 'docs/reference.md'),
      `# Api\n\nThe routes:\n${table}`
    );
    return run(dir, '0001\ttrim\tdocs/reference.md\n', '--reworded');
  };

  test('is compared on its own, whatever the rows around it', () => {
    for (const table of [
      HEAD + USERS + ORDERS,
      HEAD + ORDERS + USERS,
      // A formatter pads the table to its widest row.
      '| Route   | Purpose                   |\n| :------ | ------------------------- |\n' +
        '| /users  | List users. Never cached. |\n| /orders | List orders               |\n'
    ]) {
      const out = moved(table);
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.doesNotMatch(out.stdout, /dropped a negation/);
    }
  });

  test('is a finding once it is rewritten, or joined from two rows', () => {
    for (const row of [
      '| /orders | Delete orders |',
      '| /carts | List orders |'
    ]) {
      const out = moved(`${HEAD}${USERS}${row}\n`);
      assert.equal(out.status, 1, out.stdout + out.stderr);
      assert.ok(
        out.stdout.endsWith(
          `not a deletion from committed text:\ndocs/reference.md: ${row}\n`
        ),
        out.stdout
      );
    }
  });

  test('may gain a sentence that moved into its cell', () => {
    const out = moved(
      `${HEAD}| /users | List users. Never cached. Serve it. |\n`
    );
    assert.equal(out.status, 0, out.stdout + out.stderr);
  });
});

describe('a list a trim shortened', () => {
  const trimmed = (before: string, after: string) => {
    const dir = repo({
      'docs/99.adr/0001-access.md': `# ADR-0001 — Access\n\n## Decision\n\n${before}`
    });
    writeFileSync(
      join(dir, 'docs/99.adr/0001-access.md'),
      `# ADR-0001 — Access\n\n## Decision\n\n${after}`
    );
    return run(dir, '0001\ttrim\n', '--reworded');
  };

  test('is a finding where one item is joined from two', () => {
    for (const [before, after] of [
      ['- Allow reads\n- Reject writes\n', '- Allow writes\n'],
      ['* Allow reads\n* Reject writes\n', 'Allow writes\n'],
      ['1) Allow reads\n2) Reject writes\n', '1) Allow writes\n'],
      ['1. Allow reads\n2. Reject writes\n', '1. Allow writes\n'],
      ['- Allow\n  - reads\n  - no writes\n', '- Allow writes\n'],
      ['> - Allow reads\n> - Reject writes\n', '> - Allow writes\n'],
      ['We allow\n- reads\n- no writes\n', 'We allow writes\n'],
      // The same boundary on the side that is checked.
      ['Allow reads and reject writes\n', 'Allow\n- writes\n']
    ] as const) {
      const out = trimmed(before, after);
      assert.equal(out.status, 1, `${before}${out.stdout}${out.stderr}`);
      assert.match(out.stdout, /not a deletion from committed text/);
    }
  });

  test('is clean where items left whole, lost words or were wrapped anew', () => {
    for (const [before, after] of [
      ['- Allow reads\n- Reject all writes\n', '- Reject writes\n'],
      [
        '- Allow reads\n  from any host\n- B\n',
        '- Allow reads from any host\n'
      ],
      ['- Allow reads from any host\n- B\n', '- Allow reads\nfrom any host\n'],
      ['1) Allow\n2) Log\n3) Reject\n', '1) Allow\n2) Reject\n'],
      ['1. Allow\n2. Log\n3. Reject\n', '1. Allow\n2. Reject\n'],
      // A wrapped line that starts with a number is no item.
      [
        'We chose it in\n2019) and kept it\n',
        'We chose it in 2019) and kept it\n'
      ],
      [
        '- We chose it in\n  2019. It held\n',
        '- We chose it in 2019. It held\n'
      ]
    ] as const) {
      const out = trimmed(before, after);
      assert.equal(out.status, 0, `${before}${out.stdout}${out.stderr}`);
    }
  });
});

describe('importing a log whose ids overlap the new ones', () => {
  const reference = readFileSync(
    join(ROOT, 'skills/docs/prune-adrs/REFERENCE.md'),
    'utf8'
  );
  const files = {
    'docs/adr/0002-cache.md': '# 2. Cache\n',
    'docs/adr/0003-queue.md': '# 3. Queue\n',
    'README.md': 'Cache: ADR-0002. Queue: [ADR-0003](docs/adr/0003-queue.md).\n'
  };
  const landed = (dir: string, prefix: string) => {
    mkdirSync(join(dir, 'docs/99.adr'));
    for (const [id, name, body] of [
      ['0001', 'cache', 'Cache first.'],
      ['0002', 'queue', 'Builds on ADR-0002.']
    ])
      writeFileSync(
        join(dir, `docs/99.adr/${id}-${name}.md`),
        `# ${prefix}${id} — ${name}\n\n${body}\n`
      );
    writeFileSync(
      join(dir, 'docs/99.adr/index.md'),
      `| [${prefix}0001](0001-cache.md) |\n| [${prefix}0002](0002-queue.md) |\n`
    );
  };
  const map = (prefix: string) =>
    `0002\tmove\tdocs/99.adr/0001-cache.md\t${prefix}0001\n0003\tmove\tdocs/99.adr/0002-queue.md\t${prefix}0002\n`;

  test('a label is read with the boundaries of the rewrite', () => {
    const own = {
      'docs/99.adr/0001-old.md': '# ADR-0001 — Old\n',
      'docs/99.adr/0002-guide.md': '# ADR-0002 — Guide\n',
      'docs/guide.md': '# Guide\n',
      'README.md': 'ADR-0001.\n'
    };
    for (const label of [
      'ADR-0001-based policy',
      'x/ADR-0001',
      '[[0001-old]]'
    ]) {
      const dir = repo(own);
      const out = run(dir, `0001\tmove\tdocs/guide.md\t${label}\n`, '--apply');
      assert.equal(out.status, 2, `${label}: ${out.stdout}${out.stderr}`);
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');
    }
    for (const label of ['the ADR-0002 guide', 'the MADR-0001 page']) {
      const dir = repo(own);
      const out = run(dir, `0001\tmove\tdocs/guide.md\t${label}\n`, '--apply');
      assert.equal(out.status, 0, `${label}: ${out.stdout}${out.stderr}`);
      assert.equal(read(dir, 'README.md'), `${label}.\n`);
    }
  });

  test('a label that is also an id of the source log is refused', () => {
    const dir = repo(files);
    landed(dir, 'ADR-');
    const out = run(dir, map('ADR-'), '--log=docs/adr', '--apply');
    assert.equal(out.status, 2, out.stdout + out.stderr);
    assert.match(out.stderr, /ADR-0002/);
    assert.match(read(dir, 'docs/99.adr/0002-queue.md'), /^# ADR-0002 — queue/);
    assert.ok(existsSync(join(dir, 'docs/adr/0002-cache.md')));
  });

  test('marked labels, and the printed recipe that unmarks them, keep every id right', () => {
    const dir = repo(files);
    landed(dir, 'ADR-new-');
    const out = run(dir, map('ADR-new-'), '--log=docs/adr', '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const PROTOCOL = 'docs/adr/migration.tsv';
    const protocol = read(dir, PROTOCOL);
    const from = reference.indexOf('# unmark-imported:begin');
    const to = reference.indexOf('# unmark-imported:end');
    assert.ok(from !== -1 && to > from, 'the recipe lost its markers');
    const tmp = mkdtempSync(join(tmpdir(), 'prune-adrs-tmp-'));
    dirs.push(tmp);
    // From a subdirectory, with no variable of the caller's.
    const done = spawnSync('sh', ['-uc', reference.slice(from, to)], {
      cwd: join(dir, 'docs/99.adr'),
      encoding: 'utf8',
      env: { PATH: process.env.PATH, TMPDIR: tmp }
    });
    assert.equal(done.status, 0, done.stderr);
    assert.deepEqual(readdirSync(tmp), [], 'the recipe left its scratch file');
    assert.equal(read(dir, PROTOCOL), protocol);
    assert.equal(
      read(dir, 'README.md'),
      'Cache: ADR-0001. Queue: [ADR-0002](docs/99.adr/0002-queue.md).\n'
    );
    assert.equal(
      read(dir, 'docs/99.adr/0002-queue.md'),
      '# ADR-0002 — queue\n\nBuilds on ADR-0001.\n'
    );
    assert.equal(
      read(dir, 'docs/99.adr/index.md'),
      '| [ADR-0001](0001-cache.md) |\n| [ADR-0002](0002-queue.md) |\n'
    );

    // Those ids are the new log's now: the same map again would read them as old ones.
    for (const when of ['before', 'after']) {
      if (when === 'after') commit(dir, 'import');
      const before = git(dir, 'diff').stdout;
      const again = run(dir, map('ADR-new-'), '--log=docs/adr', '--apply');
      assert.equal(again.status, 1, `${when}: ${again.stdout}${again.stderr}`);
      assert.match(again.stdout, /already holds every row/);
      assert.equal(git(dir, 'diff').stdout, before);
      assert.match(read(dir, 'docs/99.adr/0002-queue.md'), /^# ADR-0002/);
      assert.equal(read(dir, PROTOCOL), protocol);
    }
  });
});

describe('importing beside a log that renders under the same route', () => {
  const row = (id: string, to: string) =>
    `${id}\tmove\tdocs/99.adr/${to}.md\tADR-new-${to.slice(0, 4)}\n`;
  const CACHE = row('0001', '0002-cache-reads');
  const files = {
    'docs/99.adr/0001-use-postgres.md': '# ADR-0001 — Use Postgres\n',
    'docs/adr/0001-cache.md': '# 1. Cache\n'
  };

  test('a route is followed by id and slug, never by the id alone', () => {
    const dir = repo({
      ...files,
      'docs/guide.md':
        '[Postgres](/adr/0001-use-postgres) [cache](/adr/0001-cache)\n' +
        'Read /adr/0001-use-postgres.\n' +
        '[new](/adr/0002-cache-reads)\n'
    });
    writeFileSync(join(dir, 'docs/99.adr/0002-cache-reads.md'), '# New\n');
    const out = run(dir, CACHE, '--log=docs/adr', '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(
      read(dir, 'docs/guide.md'),
      '[Postgres](/adr/0001-use-postgres) [cache](/adr/0002-cache-reads)\n' +
        'Read /adr/0001-use-postgres.\n' +
        '[new](/adr/0002-cache-reads)\n'
    );
    const check = run(dir, CACHE, '--log=docs/adr', '--check');
    assert.equal(check.status, 0, check.stdout + check.stderr);
    // A route to a record that is gone is still a finding afterwards.
    writeFileSync(join(dir, 'docs/late.md'), '[cache](/adr/0001-cache)\n');
    const late = run(dir, CACHE, '--log=docs/adr', '--check');
    assert.equal(late.status, 1, late.stdout + late.stderr);
    assert.match(late.stdout, /late\.md:1:/);
  });

  test('a route that fits both logs or neither stops before the first write', () => {
    for (const [extra, link] of [
      [{ 'docs/99.adr/0001-cache.md': '# Another\n' }, '/adr/0001-cache'],
      [{}, '/adr/0001-renamed']
    ] as const) {
      const dir = repo({
        ...files,
        ...extra,
        'docs/guide.md': `[x](${link})\n`
      });
      if ('docs/99.adr/0001-cache.md' in extra)
        rmSync(join(dir, 'docs/99.adr/0001-use-postgres.md'));
      writeFileSync(join(dir, 'docs/99.adr/0002-cache-reads.md'), '# New\n');
      for (const flags of [[], ['--apply']]) {
        const out = run(dir, CACHE, '--log=docs/adr', ...flags);
        assert.equal(out.status, 1, out.stdout + out.stderr);
        assert.match(
          out.stdout,
          /could name a record of.*\ndocs\/guide\.md:1:/
        );
      }
      assert.equal(read(dir, 'docs/guide.md'), `[x](${link})\n`);
      assert.ok(existsSync(join(dir, 'docs/adr/0001-cache.md')));
    }
  });

  for (const [of, log, route] of [
    ['with a route of its own', 'billing/adr', '/billing/'],
    ['in another docs tree', 'services/api/docs/adr', '/adr/'],
    ['in a docs tree inside docs/', 'docs/api/docs/adr', '/adr/']
  ])
    test(`the own batch of a log ${of} does not look at docs/99.adr`, () => {
      const flags = [`--log=${log}`, `--route=${route}`];
      const billing = {
        'docs/99.adr/0001-use-postgres.md': '# ADR-0001 — Use Postgres\n',
        [`${log}/0002-b.md`]: '# ADR-0002 — B\n',
        'guide.md': `[x](${route}0001-use-postgres)\n`
      };
      // Both logs have the name: the link follows this log's merge.
      const merged = repo({
        ...billing,
        [`${log}/0001-use-postgres.md`]: '# ADR-0001 — Use Postgres\n'
      });
      const out = run(merged, '0001\tmerge\t0002\n', ...flags, '--apply');
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.equal(read(merged, 'guide.md'), `[x](${route}0002-b)\n`);
      // Only the other log has it: the link is broken here.
      const broken = repo({
        ...billing,
        [`${log}/0001-use-redis.md`]: '# ADR-0001 — Use Redis\n'
      });
      const check = run(broken, '0001\tkeep\n', ...flags, '--check');
      assert.equal(check.status, 1, check.stdout + check.stderr);
      assert.match(check.stdout, /guide\.md:1:/);
    });

  test('a record that keeps its id and slug is no question', () => {
    const dir = repo({
      'docs/adr/0001-cache.md': '# 1. Cache\n',
      'docs/guide.md': '[x](/adr/0001-cache)\n'
    });
    mkdirSync(join(dir, 'docs/99.adr'));
    writeFileSync(join(dir, 'docs/99.adr/0001-cache.md'), '# ADR-new-0001\n');
    const out = run(
      dir,
      row('0001', '0001-cache'),
      '--log=docs/adr',
      '--apply'
    );
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(read(dir, 'docs/guide.md'), '[x](/adr/0001-cache)\n');
  });

  test('a batch that only moves to pages tells the two logs apart too', () => {
    for (const [target, written, log] of [
      ['/guides/cache', '/guides/cache', 'docs/adr'],
      ['/guides/cache', '/guides/cache', 'docs/architecture/decisions']
    ] as const) {
      const page = (cache: string) =>
        `[Postgres](/adr/0001-use-postgres) [cache](${cache})\n`;
      const dir = repo({
        'docs/99.adr/0001-use-postgres.md': '# ADR-0001 — Use Postgres\n',
        [`${log}/0001-cache.md`]: '# 1. Cache\n',
        'docs/1.guides/1.cache.md': '# Cache\n',
        'docs/guide.md': page('/adr/0001-cache')
      });
      const map = `0001\tmove\t${target}\tthe cache guide\n`;
      const out = run(dir, map, `--log=${log}`, '--apply');
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.equal(read(dir, 'docs/guide.md'), page(written));
    }
  });

  test('a page that keeps the name of a record both logs have settles nothing', () => {
    const dir = repo({
      'docs/99.adr/0001-cache.md': '# ADR-0001 — Cache\n',
      'docs/adr/0001-cache.md': '# 1. Cache\n',
      'docs/guides/0001-cache.md': '# Cache\n',
      'docs/guide.md': '[x](/adr/0001-cache)\n'
    });
    const map = '0001\tmove\tdocs/guides/0001-cache.md\tthe cache guide\n';
    const out = run(dir, map, '--log=docs/adr', '--apply');
    assert.equal(out.status, 1, out.stdout + out.stderr);
    assert.equal(git(dir, 'status', '--porcelain').stdout, '');
  });

  test('a site route to an imported record stays one, a file link stays a file link', () => {
    for (const [route, flags] of [
      ['/adr/', []],
      ['/decisions/', ['--route=/decisions/']]
    ] as const) {
      const dir = repo({
        'docs/adr/0001-cache.md': '# 1. Cache\n',
        'docs/1.guides/1.setup.md':
          `[a](${route}0001-cache) [b](${route}0001-cache/)\n` +
          `[c](../adr/0001-cache.md)\n`,
        'README.md': `[a](https://book.invalid${route}0001-cache)\n`
      });
      mkdirSync(join(dir, 'docs/99.adr'));
      writeFileSync(join(dir, 'docs/99.adr/0002-cache-reads.md'), '# New\n');
      const out = run(
        dir,
        CACHE,
        '--log=docs/adr',
        '--site-url=https://book.invalid',
        ...flags,
        '--apply'
      );
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.equal(
        read(dir, 'docs/1.guides/1.setup.md'),
        '[a](/adr/0002-cache-reads) [b](/adr/0002-cache-reads/)\n' +
          '[c](../99.adr/0002-cache-reads.md)\n'
      );
      assert.equal(
        read(dir, 'README.md'),
        '[a](https://book.invalid/adr/0002-cache-reads)\n'
      );
    }
  });

  test('a localized site route keeps its locale where that tree has the new record', () => {
    for (const [route, flags, target] of [
      ['/adr/', [], '/adr/'],
      ['/decisions/', ['--route=/decisions/'], '/adr/'],
      ['/v2/adr/', ['--route=/v2/adr/'], '/v2/adr/'],
      ['/v2/decisions/', ['--route=/v2/decisions/'], '/v2/adr/']
    ] as const) {
      const dir = repo({
        'docs/adr/0001-cache.md': '# 1. Cache\n',
        'docs/de-DE/adr/0001-cache.md': '# 1. Cache\n',
        'docs/99.adr/0002-cache-reads.md': '# New\n',
        // Its own language link still names the old route: the file is read and looked up.
        'docs/de-DE/99.adr/0002-cache-reads.md': `# Neu\n\n[de](/de-DE${route}0001-cache)\n`,
        'README.md':
          `[en](${route}0001-cache) [de](/de-DE${route}0001-cache/)\n` +
          `[de](https://book.invalid/de-DE${route}0001-cache)\n`
      });
      const out = run(
        dir,
        CACHE,
        '--log=docs/adr',
        '--site-url=https://book.invalid',
        ...flags,
        '--apply'
      );
      assert.equal(out.status, 0, out.stdout + out.stderr);
      assert.equal(
        read(dir, 'README.md'),
        `[en](${target}0002-cache-reads) [de](/de-DE${target}0002-cache-reads/)\n` +
          `[de](https://book.invalid/de-DE${target}0002-cache-reads)\n`
      );
    }
  });

  test('a localized imported route without its destination refuses the batch', () => {
    const dir = repo({
      'docs/adr/0001-cache.md': '# Cache\n',
      'docs/fr/adr/0001-cache.md': '# Cache en français\n',
      'docs/99.adr/0002-cache-reads.md': '# New\n',
      'README.md': '[fr](/fr/adr/0001-cache)\n'
    });
    for (const mode of ['--diff', '--apply']) {
      const out = run(dir, CACHE, '--log=docs/adr', mode);
      assert.equal(out.status, 1, out.stdout + out.stderr);
      assert.match(out.stdout, /cannot preserve this link/);
      assert.equal(git(dir, 'status', '--porcelain').stdout, '');
    }
  });
});

describe('a link pinned to a commit', () => {
  test('keeps the path that commit has', () => {
    const at = (rev: string) =>
      `https://forge.invalid/acme/book/blob/${rev}/docs/99.adr/0003-old.md`;
    const sha = 'a'.repeat(39) + '1';
    const page = `[then](${at(sha)}) and ${at(sha)}\n[now](${at('main')})\n`;
    const dir = repo({
      'docs/99.adr/0001-a.md': '# ADR-0001 — A\n',
      'docs/99.adr/0003-old.md': '# ADR-0003 — Old\n',
      'README.md': page
    });
    git(dir, 'remote', 'add', 'origin', 'https://forge.invalid/acme/book.git');
    const out = run(dir, '0003\tmerge\t0001\n', '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.equal(
      read(dir, 'README.md'),
      page.replace('main/docs/99.adr/0003-old', 'main/docs/99.adr/0001-a')
    );
  });
});
