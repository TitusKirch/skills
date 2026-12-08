// The recipes `write-adr` prints for an id and for a record's shape, run as printed.
//
// The check before landing looked for a record's row as `(NNNN-` while this repo's index
// links `(/adr/NNNN-` — it found nothing, in the one log it was written beside. The next
// id was cut from history at a committed renumbering only, so a renumbering that was
// written and not committed yet counted the ids it was about to retire.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/docs/write-adr/REFERENCE.md'),
  'utf8'
);
const recipe = (name: string) => {
  const from = reference.indexOf(`# ${name}:begin`);
  const to = reference.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return reference.slice(from, to);
};

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A repository with a decision log, and helpers to change it. */
function log() {
  const dir = mkdtempSync(join(tmpdir(), 'adr-id-'));
  dirs.push(dir);
  const adr = join(dir, 'docs', '99.adr');
  mkdirSync(adr, { recursive: true });
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: dir, encoding: 'utf8' }).stdout.trim();
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  const record = (id: string) =>
    writeFileSync(join(adr, `${id}-decide-${id}.md`), `# ADR-${id}\n`);
  const commit = (message: string) => {
    git('add', '-A');
    git('commit', '-q', '-m', message);
  };
  const next = () =>
    spawnSync('sh', ['-c', recipe('adr-next-id')], {
      cwd: dir,
      encoding: 'utf8'
    }).stdout.trim();
  return { dir, adr, git, record, commit, next };
}

describe('the next id is one no record ever carried', () => {
  it('counts a record that was deleted', () => {
    const w = log();
    for (const id of ['0001', '0002', '0003']) w.record(id);
    w.commit('docs: three records');
    rmSync(join(w.adr, '0003-decide-0003.md'));
    w.commit('docs: remove the third');
    assert.equal(w.next(), 'next=0004');
  });

  it('counts from a committed renumbering on', () => {
    const w = log();
    for (const id of ['0001', '0005', '0009']) w.record(id);
    w.commit('docs: three records with gaps');
    // The renumbering: the files take their rank, and the protocol says so.
    rmSync(join(w.adr, '0005-decide-0005.md'));
    rmSync(join(w.adr, '0009-decide-0009.md'));
    w.record('0002');
    w.record('0003');
    writeFileSync(
      join(w.adr, 'migration.tsv'),
      'renumber\tabc\t0005\trenumber\t0002\nrenumber\tabc\t0009\trenumber\t0003\n'
    );
    w.commit('docs: renumber the log');
    assert.equal(w.next(), 'next=0004');
  });

  it('counts the tree while a renumbering is written and not committed', () => {
    const w = log();
    for (const id of ['0001', '0005', '0009']) w.record(id);
    w.commit('docs: three records with gaps');
    rmSync(join(w.adr, '0005-decide-0005.md'));
    rmSync(join(w.adr, '0009-decide-0009.md'));
    w.record('0002');
    w.record('0003');
    writeFileSync(
      join(w.adr, 'migration.tsv'),
      'renumber\tabc\t0005\trenumber\t0002\nrenumber\tabc\t0009\trenumber\t0003\n'
    );
    // Not committed: history still holds 0009, which this renumbering retires.
    assert.match(w.next(), /^next=0004 \(a renumbering is pending/);
  });

  it('hands out none while the journal of an interrupted migration is there', () => {
    const w = log();
    for (const id of ['0001', '0002', '0003']) w.record(id);
    w.commit('docs: three records');
    rmSync(join(w.adr, '0003-decide-0003.md'));
    w.commit('docs: retire the third');
    const journal = join(w.adr, 'migration.tsv.pending');
    writeFileSync(journal, 'in flight\n');
    const out = spawnSync('sh', ['-c', recipe('adr-next-id')], {
      cwd: w.dir,
      encoding: 'utf8'
    });
    assert.equal(out.stdout, '');
    assert.equal(out.status, 1);
    assert.match(out.stderr, /restore the tree with git/);
    assert.match(out.stderr, /docs\/99\.adr\/migration\.tsv\.pending/);

    rmSync(journal);
    assert.equal(w.next(), 'next=0004');
  });

  it('hands out none where a shallow clone hides the ids that were retired', () => {
    const w = log();
    for (const id of ['0001', '0002']) w.record(id);
    w.commit('docs: two records');
    rmSync(join(w.adr, '0002-decide-0002.md'));
    w.commit('docs: retire the second');
    const clone = join(w.dir, 'clone');
    w.git('clone', '-q', '--depth=1', `file://${w.dir}`, clone);
    const ask = () =>
      spawnSync('sh', ['-c', recipe('adr-next-id')], {
        cwd: clone,
        encoding: 'utf8'
      });
    const out = ask();
    assert.doesNotMatch(out.stdout, /next=/);
    assert.notEqual(out.status, 0);
    assert.match(out.stderr, /git fetch --unshallow/);

    spawnSync('git', ['fetch', '-q', '--unshallow'], { cwd: clone });
    assert.equal(ask().stdout.trim(), 'next=0003');
  });

  it("in this repo it is past every record's id", (t) => {
    const shallow = spawnSync('git', ['rev-parse', '--is-shallow-repository'], {
      cwd: ROOT,
      encoding: 'utf8'
    }).stdout.trim();
    if (shallow === 'true') return t.skip('this checkout is shallow');
    const said = spawnSync('sh', ['-c', recipe('adr-next-id')], {
      cwd: ROOT,
      encoding: 'utf8'
    }).stdout.trim();
    const highest = readdirSync(join(ROOT, 'docs/99.adr'))
      .map((name) => /^(\d{4})-/.exec(name)?.[1])
      .filter(Boolean)
      .toSorted()
      .at(-1) as string;
    assert.ok(/^next=\d{4}$/.test(said), said);
    assert.ok(Number(said.slice(5)) > Number(highest), `${said} ≤ ${highest}`);
  });
});

describe("the check before landing finds the record's one row", () => {
  const check = `${recipe('adr-next-id')}\n${recipe('adr-landing-check')}`;
  const rows = (link: string) => {
    const w = log();
    w.record('0001');
    w.commit('docs: one record');
    w.record('0002');
    writeFileSync(
      join(w.adr, 'index.md'),
      `| [ADR-0001](${link.replace('NNNN', '0001')}) | One | accepted |\n| [ADR-0002](${link.replace('NNNN', '0002')}) | Two | accepted |\n`
    );
    // The record to land is 0002: make it "the next one" by asking before it is counted.
    const done = spawnSync(
      'sh',
      ['-c', check.replace('next=$(printf', 'next=0002 #$(printf')],
      { cwd: w.dir, encoding: 'utf8' }
    );
    return done.stdout.trim().split('\n').slice(1);
  };

  for (const link of [
    '/adr/NNNN-decide-NNNN',
    'NNNN-decide-NNNN.md',
    'NNNN-decide-NNNN',
    './NNNN-decide-NNNN.md'
  ])
    it(`as ${link}`, () => {
      const [file, row, ...rest] = rows(link);
      assert.equal(file, '0002-decide-0002.md');
      assert.match(row as string, /ADR-0002/);
      assert.deepEqual(rest, []);
    });

  it("finds exactly one row for a record of this repo's index", () => {
    const index = readFileSync(join(ROOT, 'docs/99.adr/index.md'), 'utf8');
    const rows = index
      .split('\n')
      .filter((line) => /\]\(([^)]*\/)?0044-[^)]*\)/.test(line));
    // Its own row — and nothing else that merely links to it from prose.
    assert.equal(
      rows.filter((line) => line.startsWith('| [ADR-0044]')).length,
      1
    );
  });
});

describe('a record keeps the sections of the contract, in its order', () => {
  const order = (body: string) => {
    const dir = mkdtempSync(join(tmpdir(), 'adr-order-'));
    dirs.push(dir);
    const record = join(dir, 'r.md');
    writeFileSync(record, body);
    return spawnSync('sh', ['-c', recipe('adr-section-order')], {
      encoding: 'utf8',
      env: { ...process.env, record }
    }).stdout.trim();
  };
  const sections = (...names: string[]) =>
    names.map((name) => `## ${name}\n\ntext\n`).join('\n');

  it('accepts the three required ones, with and without the optional fourth', () => {
    assert.equal(order(sections('Context', 'Decision', 'Consequences')), '');
    assert.equal(
      order(
        sections(
          'Context',
          'Decision',
          'Consequences',
          'Alternatives considered'
        )
      ),
      ''
    );
  });

  it('names an optional section that came too early', () => {
    assert.match(
      order(
        sections(
          'Context',
          'Decision',
          'Alternatives considered',
          'Consequences'
        )
      ),
      /out of contract: Context>Decision>Alternatives considered>Consequences>/
    );
  });

  it('every record of this repo follows it, but the two the index names', () => {
    const dir = join(ROOT, 'docs/99.adr');
    const index = readFileSync(join(dir, 'index.md'), 'utf8');
    const off = readdirSync(dir)
      .filter((name) => /^\d{4}-.*\.md$/.test(name))
      .filter((name) => order(readFileSync(join(dir, name), 'utf8')) !== '')
      .map((name) => `ADR-${name.slice(0, 4)}`);
    assert.deepEqual(off, ['ADR-0048', 'ADR-0049']);
    for (const id of off)
      assert.ok(
        index.slice(index.indexOf('## Known deviations')).includes(id),
        `${id} is out of order and the index does not say so`
      );
  });
});

describe('the index accounts for every id the log ever used', () => {
  it('as a record, or as a number without one', () => {
    const dir = join(ROOT, 'docs/99.adr');
    const index = readFileSync(join(dir, 'index.md'), 'utf8');
    const records = readdirSync(dir)
      .map((name) => /^(\d{4})-/.exec(name)?.[1])
      .filter(Boolean) as string[];
    const gone = [...index.matchAll(/^\| ADR-(\d{4}) +\|/gm)].map((m) => m[1]);
    assert.deepEqual(gone, [
      '0032',
      '0033',
      '0034',
      '0035',
      '0036',
      '0037',
      '0038'
    ]);
    for (const id of records)
      assert.ok(index.includes(`| [ADR-${id}](`), `ADR-${id} has no row`);
    // Where each of the seven went is a file that exists.
    for (const [, path] of index.matchAll(
      /\| `(skills\/[^`]+\/DESIGN\.md)` *\|/g
    ))
      assert.ok(
        readFileSync(join(ROOT, path as string), 'utf8').length > 0,
        `${path} is empty`
      );
  });
});
