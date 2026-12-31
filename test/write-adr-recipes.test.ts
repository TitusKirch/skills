// The recipes `write-adr` prints for an id and for a record's shape, run as printed.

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

const allocation = `${recipe('adr-setup')}\n${recipe('adr-next-id')}`;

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
  const allocate = () =>
    spawnSync('sh', ['-c', allocation], {
      cwd: dir,
      encoding: 'utf8'
    });
  const next = () => {
    const out = allocate();
    assert.equal(out.status, 0, out.stderr);
    return out.stdout.trim();
  };
  return { dir, adr, git, record, commit, next, allocate };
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

  it('keeps the old maximum before and after a legacy renumbering lands', () => {
    const w = log();
    w.record('0009');
    w.commit('original');
    rmSync(join(w.adr, '0009-decide-0009.md'));
    w.record('0003');
    const protocol = join(w.adr, 'migration.tsv');
    writeFileSync(protocol, 'renumber\tabc\t0009\trenumber\t0003\t\n');
    assert.equal(w.next(), 'next=0010');
    w.commit('renumber');
    assert.equal(w.next(), 'next=0010');
    rmSync(protocol);
    w.commit('remove protocol');
    assert.equal(w.next(), 'next=0010');
  });

  it('counts protocol-only assignments on both sides, even after deletion', () => {
    const w = log();
    w.record('0001');
    const protocol = join(w.adr, 'migration.tsv');
    const rows = 'batch\tabc\t0009\tmove\t9999\tpage\n';
    writeFileSync(protocol, rows);
    w.commit('import history');
    assert.equal(w.next(), 'next=0010');
    writeFileSync(protocol, rows + 'renumber\tdef\t0004\trenumber\t0012\t\n');
    assert.equal(w.next(), 'next=0013');
    w.commit('legacy assignments');
    rmSync(protocol);
    w.commit('sign-off under old rules');
    assert.equal(w.next(), 'next=0013');
  });

  it('combines drafts and other refs without counting other logs', () => {
    const w = log();
    w.record('0001');
    mkdirSync(join(w.adr, 'archive'));
    writeFileSync(join(w.adr, 'archive/9999-unrelated.md'), '');
    w.commit('original');
    w.git('switch', '-qc', 'parallel');
    w.record('0017');
    w.commit('another branch');
    w.git('switch', '-q', 'main');
    assert.equal(w.next(), 'next=0018');
    w.record('0019');
    assert.equal(w.next(), 'next=0020');
  });

  it('issues nothing when history cannot be read or a locale is parked', () => {
    const w = log();
    w.record('0001');
    w.commit('original');
    const locale = join(w.dir, 'docs/de/99.adr');
    mkdirSync(locale, { recursive: true });
    const parked = join(locale, '0002-de.md.renumber-tmp');
    writeFileSync(parked, '');
    const out = w.allocate();
    assert.equal(out.stdout, '');
    assert.notEqual(out.status, 0);
    assert.ok(out.stderr.includes('0002-de.md.renumber-tmp'));
    rmSync(parked);
    const head = w.git('rev-parse', 'HEAD');
    rmSync(join(w.dir, '.git/objects', head.slice(0, 2), head.slice(2)));
    const broken = w.allocate();
    assert.notEqual(broken.status, 0);
    assert.equal(broken.stdout, '');
  });

  it('hands out none while the journal of an interrupted migration is there', () => {
    const w = log();
    for (const id of ['0001', '0002', '0003']) w.record(id);
    w.commit('docs: three records');
    rmSync(join(w.adr, '0003-decide-0003.md'));
    w.commit('docs: retire the third');
    const journal = join(w.adr, 'migration.tsv.pending');
    writeFileSync(journal, 'in flight\n');
    const out = w.allocate();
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
      spawnSync('sh', ['-c', allocation], {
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
    const said = spawnSync('sh', ['-c', allocation], {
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
  const check = (dir: string, reserved: string) =>
    spawnSync(
      'sh',
      [
        '-c',
        `${recipe('adr-setup')}\nnext=$reserved\n${recipe('adr-landing-check')}`
      ],
      {
        cwd: dir,
        encoding: 'utf8',
        env: { ...process.env, reserved, integration: 'main' }
      }
    );
  const rows = (link: string) => {
    const w = log();
    w.record('0001');
    w.commit('docs: one record');
    w.record('0002');
    writeFileSync(
      join(w.adr, 'index.md'),
      `| [ADR-0001](${link.replaceAll('NNNN', '0001')}) | One | accepted |\n| [ADR-0002](${link.replaceAll('NNNN', '0002')}) | Two | accepted |\n`
    );
    const done = check(w.dir, '0002');
    assert.equal(done.status, 0, done.stderr);
    return done.stdout.trim().split('\n');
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

  it('accepts a committed draft rename but rejects two live files with its id', () => {
    const w = log();
    w.record('0001');
    w.commit('original');
    w.git('switch', '-qc', 'draft');
    const draft = (slug: string, title: string) => {
      const file = `0002-${slug}.md`;
      writeFileSync(join(w.adr, file), `# ADR-0002 — ${title}\n`);
      writeFileSync(
        join(w.adr, 'index.md'),
        `| [ADR-0002](${file}) | ${title} |\n`
      );
      w.commit(title);
    };
    draft('keep-history', 'Keep history');
    assert.equal(check(w.dir, '0002').status, 0);
    rmSync(join(w.adr, '0002-keep-history.md'));
    draft('preserve-history', 'Preserve history');
    const renamed = check(w.dir, '0002');
    assert.equal(renamed.status, 0, renamed.stderr);
    assert.match(renamed.stdout, /^0002-preserve-history\.md$/m);

    w.record('0002');
    const duplicate = check(w.dir, '0002');
    assert.equal(duplicate.status, 1);
    assert.match(duplicate.stderr, /draft collision/);
  });

  it('checks the last reservation even when no further id is available', () => {
    const w = log();
    w.record('9998');
    w.commit('original');
    assert.equal(w.next(), 'next=9999');
    w.record('9999');
    writeFileSync(
      join(w.adr, 'index.md'),
      '| [ADR-9999](9999-decide-9999.md) |\n'
    );
    const exhausted = w.allocate();
    assert.equal(exhausted.status, 1);
    assert.equal(exhausted.stdout, '');
    assert.match(exhausted.stderr, /no four-digit id left/);
    const reserved = check(w.dir, '9999');
    assert.equal(reserved.status, 0, reserved.stderr);
  });

  it('detects a collision on another branch and keeps the other draft reservation', () => {
    const w = log();
    w.record('0001');
    w.commit('original');
    assert.equal(w.next(), 'next=0002');
    w.git('switch', '-qc', 'drafts');
    w.record('0002');
    w.record('0003');
    const index = join(w.adr, 'index.md');
    const row = (id: string) => `| [ADR-${id}](/adr/${id}-decide-${id}) |\n`;
    writeFileSync(index, row('0002') + row('0003'));
    w.commit('two drafts');
    w.git('switch', '-q', 'main');
    writeFileSync(join(w.adr, '0002-landed.md'), '# ADR-0002 — Landed\n');
    w.commit('another change landed first');
    w.git('switch', '-q', 'drafts');
    assert.notEqual(check(w.dir, '0002').status, 0);
    assert.equal(check(w.dir, '0003').status, 0);
    assert.equal(w.next(), 'next=0004');
    rmSync(join(w.adr, '0002-decide-0002.md'));
    w.record('0004');
    writeFileSync(index, row('0003') + row('0004'));
    assert.equal(check(w.dir, '0004').status, 0);
    writeFileSync(index, row('0004').replace('decide', 'wrong'));
    assert.notEqual(check(w.dir, '0004').status, 0);
    writeFileSync(index, row('0004').repeat(2));
    assert.notEqual(check(w.dir, '0004').status, 0);
  });

  it('reserves an id retired by an issue-number batch even after protocol deletion', () => {
    const w = log();
    w.record('0001');
    const protocol = join(w.adr, 'migration.tsv');
    writeFileSync(
      protocol,
      '# example\tbase\tid\trenumber\t9999\t\n#1047\tabc\t0002\tdrop\t\t\n'
    );
    const pending = w.next();
    w.commit('import #1047');
    const landed = w.next();
    rmSync(protocol);
    w.commit('legacy sign-off');
    const deleted = w.next();
    w.record('0002');
    writeFileSync(
      join(w.adr, 'index.md'),
      '| [ADR-0002](0002-decide-0002.md) |\n'
    );
    assert.deepEqual(
      [pending, landed, deleted, check(w.dir, '0002').status],
      ['next=0003', 'next=0003', 'next=0003', 1]
    );
  });

  it('rejects only reservations assigned in the integration log’s deleted protocol', () => {
    const w = log();
    w.record('0001');
    w.commit('original');
    assert.equal(w.next(), 'next=0002');
    w.git('switch', '-qc', 'drafts');
    const ids = ['0002', '0003', '0004', '0005'];
    for (const id of ids) w.record(id);
    writeFileSync(
      join(w.adr, 'index.md'),
      ids.map((id) => `| [ADR-${id}](${id}-decide-${id}.md) |\n`).join('')
    );
    w.commit('reserve drafts');
    w.git('switch', '-q', 'main');
    const protocol = join(w.adr, 'migration.tsv');
    writeFileSync(
      protocol,
      'batch\tabc\t0002\tdrop\t\t\nrenumber\tdef\t0005\trenumber\t0004\t\n'
    );
    w.commit('import legacy history');
    rmSync(protocol);
    w.commit('legacy sign-off');
    w.git('switch', '-q', 'drafts');
    assert.deepEqual(
      ids.map((id) => check(w.dir, id).status),
      [1, 0, 1, 1]
    );
  });

  it('checks the ADR link itself against this log, even with other links in the row', () => {
    const w = log();
    w.record('0001');
    w.commit('original');
    w.record('0002');
    const file = '0002-decide-0002.md';
    const landing = (target: string, extra = '') => {
      writeFileSync(
        join(w.adr, 'index.md'),
        `| [ADR-0002](${target}) | ${extra} |\n`
      );
      return check(w.dir, '0002').status;
    };
    assert.equal(landing(`../other-log/${file}`), 1);
    assert.equal(landing(`/other/${file}`, `[also](${file})`), 1);
    assert.equal(landing(`../99.adr/${file}`, '[notes](../notes.md)'), 0);
  });

  it('pairs each index ID with its own record exactly once, in order', () => {
    const dir = join(ROOT, 'docs/99.adr');
    const records = readdirSync(dir)
      .filter((file) => /^\d{4}-.*\.md$/.test(file))
      .toSorted()
      .map((file) => [file.slice(0, 4), file.slice(0, -3)]);
    const index = readFileSync(join(dir, 'index.md'), 'utf8');
    const rows = [...index.matchAll(/^\| \[ADR-(\d{4})\]\(\/adr\/([^)]+)\)/gm)];
    assert.deepEqual(
      rows.map(([, id, slug]) => [id, slug]),
      records
    );
    assert.equal(new Set(records.map(([id]) => id)).size, records.length);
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
    assert.deepEqual(off, ['ADR-0041', 'ADR-0042']);
    for (const id of off)
      assert.ok(
        index.slice(index.indexOf('## Known deviations')).includes(id),
        `${id} is out of order and the index does not say so`
      );
  });
});

describe('the index distinguishes old numbers from current IDs', () => {
  it('preserves the seven decisions moved to design files', () => {
    const index = readFileSync(join(ROOT, 'docs/99.adr/index.md'), 'utf8');
    const moved = [
      ...index.matchAll(
        /^\| `(\d{4})` +\|[^|]*\| `(skills\/[^\n`]+\/DESIGN\.md)` *\|/gm
      )
    ];
    assert.deepEqual(
      moved.map(([, id]) => id),
      ['0032', '0033', '0034', '0035', '0036', '0037', '0038']
    );
    for (const [, , path] of moved)
      assert.ok(
        readFileSync(join(ROOT, path as string), 'utf8').length > 0,
        `${path} is empty`
      );
  });
});
