// What rewrite-adr-refs.sh promises, checked against a real git repository. The script is
// the mechanical half of prune-adrs: the map carries every judgement, so the same map has to
// produce the same tree, a dry run has to touch nothing, and a removed id must never survive
// silently anywhere a reader could follow it.

import { test, describe, after } from 'node:test';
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

describe('apply', () => {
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

describe('listing the citations of a trimmed record', () => {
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

describe('only a link that lands on a record of the log is rewritten', () => {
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

describe('a mixed batch after its apply', () => {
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

describe('renumbering', () => {
  const files: Record<string, string> = {
    'docs/99.adr/0001-a.md': '# ADR-0001 — A\n\nSee ADR-0004.\n',
    'docs/99.adr/0003-c.md':
      '# ADR-0003 — C\n\n## Why\n\nAfter [ADR-0001](0001-a.md).\n',
    'docs/99.adr/0004-d.md':
      '# ADR-0004 — D\n\nBuilds on [ADR-0003](0003-c.md#why).\n',
    'docs/de-DE/99.adr/0004-d.md': '# ADR-0004 — D\n',
    'docs/99.adr/index.md':
      '| [ADR-0001](0001-a.md) |\n| [ADR-0003](0003-c.md) |\n| [ADR-0004](0004-d.md) |\n',
    'src/x.ts': '// ADR-0003 then ADR-0004, see /adr/0004-d\n',
    'CHANGELOG.md': 'ADR-0004.\n'
  };

  test('a dry run names every rename and touches nothing', () => {
    const dir = repo(files);
    const out = spawnSync('sh', [SCRIPT, '--renumber'], {
      cwd: dir,
      encoding: 'utf8'
    });
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.match(
      out.stdout,
      /would rename: docs\/99\.adr\/0004-d\.md -> docs\/99\.adr\/0003-d\.md/
    );
    for (const [path, body] of Object.entries(files))
      assert.equal(read(dir, path), body);
  });

  const dir = repo(files);
  const out = spawnSync('sh', [SCRIPT, '--renumber', '--apply'], {
    cwd: dir,
    encoding: 'utf8'
  });

  test('finishes clean', () =>
    assert.equal(out.status, 0, out.stdout + out.stderr));

  test('every reference moves once, never along a chain', () => {
    assert.equal(
      read(dir, 'src/x.ts'),
      '// ADR-0002 then ADR-0003, see /adr/0003-d\n'
    );
    assert.equal(
      read(dir, 'docs/99.adr/0003-d.md'),
      '# ADR-0003 — D\n\nBuilds on [ADR-0002](0002-c.md#why).\n'
    );
    assert.equal(
      read(dir, 'docs/99.adr/0001-a.md'),
      '# ADR-0001 — A\n\nSee ADR-0003.\n'
    );
  });

  test('files are renamed in every locale tree, and the index follows', () => {
    assert.ok(existsSync(join(dir, 'docs/99.adr/0002-c.md')));
    assert.ok(existsSync(join(dir, 'docs/de-DE/99.adr/0003-d.md')));
    assert.ok(!existsSync(join(dir, 'docs/99.adr/0004-d.md')));
    assert.match(
      read(dir, 'docs/99.adr/index.md'),
      /\[ADR-0003\]\(0003-d\.md\)/
    );
  });

  test('history stays, and the protocol maps the old ids', () => {
    assert.equal(read(dir, 'CHANGELOG.md'), 'ADR-0004.\n');
    const protocol = read(dir, 'docs/99.adr/migration.tsv');
    assert.match(protocol, /^renumber\t\w+\t0003\trenumber\t0002\t$/m);
    assert.match(protocol, /^renumber\t\w+\t0004\trenumber\t0003\t$/m);
  });

  test('a second renumbering has nothing to do', () => {
    const again = spawnSync('sh', [SCRIPT, '--renumber'], {
      cwd: dir,
      encoding: 'utf8'
    });
    assert.equal(again.status, 0);
    assert.match(again.stdout, /nothing to renumber/);
  });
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
      'tr',
      `"$REAL" "$@"; rc=$?\ncase "$1" in '\\000') rm -f "$VICTIM" ;; esac\nexit $rc`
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

  test('a dry run writes no protocol', () => {
    const dir = repo();
    const out = run(dir, TRIM);
    assert.equal(out.status, 0, out.stdout + out.stderr);
    assert.ok(!existsSync(join(dir, PROTOCOL)));
  });

  test('an apply writes every row once, and a rerun on a later commit adds none', () => {
    const dir = repo();
    const out = run(dir, TRIM, '--apply');
    assert.equal(out.status, 0, out.stdout + out.stderr);
    const rows = () =>
      read(dir, PROTOCOL)
        .split('\n')
        .filter((l) => l && !l.startsWith('#'));
    assert.equal(rows().length, 2, read(dir, PROTOCOL));
    assert.match(read(dir, PROTOCOL), /\t0001\ttrim\t/);

    commit(dir, 'batch');
    const again = run(dir, TRIM, '--apply');
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.equal(rows().length, 2, read(dir, PROTOCOL));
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

    // And the same map still finishes: what the cut run wrote is whole, the rest follows.
    const again = run(dir, MAP, '--apply');
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.match(again.stdout, /clean/);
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
    for (const flags of [['--renumber'], ['--check'], ['--apply']]) {
      const out =
        flags[0] === '--renumber'
          ? spawnSync('sh', [SCRIPT, '--renumber'], {
              cwd: dir,
              encoding: 'utf8'
            })
          : run(dir, MAP, ...flags);
      assert.equal(out.status, 2, `${flags}: ${out.stdout}${out.stderr}`);
      assert.match(out.stderr, /interrupted run left files behind/);
      assert.doesNotMatch(out.stdout, /clean|nothing to renumber/);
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

describe('what counts as a reference to this log', () => {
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

describe('a tree checked out with CRLF', () => {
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
      for (let attempt = 1; attempt <= 2; attempt += 1) {
        const out = run(dir, '0001\ttrim\n', '--apply');
        assert.equal(
          out.status,
          0,
          `${before}/${attempt}: ${out.stdout}${out.stderr}`
        );
      }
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

  test('a run cut off after its last rename leaves a record the next run completes', () => {
    const dir = repo({
      'docs/99.adr/index.md':
        '# ADRs\n\n- [ADR-0001](0001-a.md)\n- [ADR-0003](0003-c.md)\n',
      'docs/99.adr/0001-a.md': '# ADR-0001 — A\n',
      'docs/99.adr/0003-c.md': '# ADR-0003 — C\n'
    });
    // `mv` carries out the last rename of the renumbering and then the run is terminated —
    // every file is in its final place, and nothing has been written to the protocol.
    const bin = shim(
      'mv',
      `"$REAL" "$@"; rc=$?\ncase "$*" in *.renumber-tmp*0002-c.md) kill -TERM $PPID ;; esac\nexit $rc`
    );
    const cut = spawnSync('sh', [SCRIPT, '--renumber', '--apply'], {
      cwd: dir,
      encoding: 'utf8',
      env: { ...process.env, PATH: `${bin}:${process.env.PATH}` }
    });
    assert.equal(cut.status, 143, cut.stdout + cut.stderr);
    assert.ok(
      existsSync(join(dir, 'docs/99.adr/0002-c.md')),
      'the rename had happened'
    );
    assert.ok(
      !existsSync(join(dir, 'docs/99.adr/migration.tsv')),
      'the protocol had not'
    );

    // Any other command refuses to report on a log whose migration is on record nowhere…
    const other = spawnSync('sh', [SCRIPT, '--renumber'], {
      cwd: dir,
      encoding: 'utf8'
    });
    assert.equal(other.status, 2, other.stdout + other.stderr);
    assert.match(
      other.stderr,
      /finish it first by running the same command again/
    );
    assert.doesNotMatch(other.stdout, /nothing to renumber/);

    // …and the same command completes the record.
    const again = spawnSync('sh', [SCRIPT, '--renumber', '--apply'], {
      cwd: dir,
      encoding: 'utf8'
    });
    assert.equal(again.status, 0, again.stdout + again.stderr);
    assert.match(
      again.stdout,
      /completed the protocol of an interrupted renumbering/
    );
    assert.match(
      read(dir, 'docs/99.adr/migration.tsv'),
      /^renumber\t\S+\t0003\trenumber\t0002\t$/m
    );
    assert.ok(!existsSync(join(dir, 'docs/99.adr/migration.tsv.pending')));

    // A third run has nothing left to do and adds nothing.
    const third = spawnSync('sh', [SCRIPT, '--renumber', '--apply'], {
      cwd: dir,
      encoding: 'utf8'
    });
    assert.match(third.stdout, /nothing to renumber/);
    assert.equal(
      read(dir, 'docs/99.adr/migration.tsv')
        .split('\n')
        .filter((l) => l.startsWith('renumber')).length,
      1
    );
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
