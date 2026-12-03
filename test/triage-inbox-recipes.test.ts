// The recipes `triage-inbox` prints, run as printed.
//
// The first version rewrote a local issue file by scanning it whole for a marker prefix, so a
// Markdown example of the marker in an issue's own text deleted everything after it. It bound
// an assessment to the body alone, so a request changed only in its title kept its old
// revision. It read the posting switch from the working tree, so an uncommitted edit approved
// posting. It took the newest issues up to the cap on every run, so report-only runs never got
// past them. And it judged a local file by its commit history while assessing its working copy.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const SKILL = join(ROOT, 'skills/work/triage-inbox');
const read = (file: string) => readFileSync(join(SKILL, file), 'utf8');

const recipe = (file: string, name: string) => {
  const text = read(file);
  const from = text.indexOf(`# ${name}:begin`);
  const to = text.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return text.slice(from, to);
};

const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** A git repository to run the recipes in. */
function repo() {
  const dir = mkdtempSync(join(tmpdir(), 'triage-inbox-'));
  dirs.push(dir);
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: dir, encoding: 'utf8' });
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@example.invalid');
  git('config', 'commit.gpgsign', 'false');
  const commit = (message: string) => {
    git('add', '-A');
    git('commit', '-q', '--allow-empty', '-m', message);
  };
  /** Run `script` after the named recipes, with positional arguments. */
  const run = (
    recipes: string[],
    script: string,
    args: string[] = [],
    env: Record<string, string> = {}
  ) =>
    spawnSync('sh', ['-c', `${recipes.join('\n')}\n${script}`, 'sh', ...args], {
      cwd: dir,
      encoding: 'utf8',
      env: { PATH: process.env.PATH ?? '', HOME: dir, ...env }
    });
  return { dir, git, commit, run };
}

const REVISION = () => recipe('REFERENCE.md', 'revision');
const LOCAL = () => [REVISION(), recipe('trackers/local.md', 'local-entry')];

const ENTRY = (rev: string, text = 'assessment text') =>
  [
    `<!-- triage-inbox:assessment rev=${rev} -->`,
    '',
    text,
    '<!-- triage-inbox:end -->'
  ].join('\n');

describe('the revision binds the title and the body', () => {
  const rev = (title: string, body: string) => {
    const r = repo().run([REVISION()], 'revision "$1" "$2"', [title, body]);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };

  it('is twelve hex digits, the same for the same text', () => {
    const a = rev('Export fails', 'It crashes.\n');
    assert.match(a, /^[0-9a-f]{12}$/);
    assert.equal(rev('Export fails', 'It crashes.\n'), a);
  });

  it('changes when only the title changes', () => {
    assert.notEqual(rev('Add a CSV export', ''), rev('Add a JSON export', ''));
    assert.notEqual(rev('Fix A', 'Same body.'), rev('Fix B', 'Same body.'));
  });

  it('ignores line endings, trailing whitespace and trailing blank lines', () => {
    assert.equal(
      rev('Title ', 'one  \r\ntwo\r\n\r\n\n'),
      rev('Title', 'one\ntwo')
    );
  });
});

describe('a local entry is written only where the file says unambiguously where it goes', () => {
  const issue = (content: string) => {
    const r = repo();
    const f = join(r.dir, '0001-issue.md');
    writeFileSync(f, content);
    const write = (entry: string) =>
      r.run(LOCAL(), 'write_entry "$1" "$2"', ['0001-issue.md', entry]);
    const body = () => r.run(LOCAL(), 'entry_body "$1"', ['0001-issue.md']);
    return { ...r, f, write, body, text: () => readFileSync(f, 'utf8') };
  };

  it('appends after every original byte, a missing final newline included', () => {
    const original = '---\nid: 1\n---\n\n# Export\n\nIt fails.  ';
    const w = issue(original);
    assert.equal(w.write(ENTRY('aaaaaaaaaaaa')).status, 0);
    const after = w.text();
    assert.ok(after.startsWith(original), 'the original bytes are a prefix');
    assert.equal(
      after.slice(original.length),
      `\n\n${ENTRY('aaaaaaaaaaaa')}\n`
    );
  });

  it('replaces its own trailing entry and nothing above it', () => {
    const original = '---\nid: 1\n---\n\nBody.\n';
    const w = issue(original);
    w.write(ENTRY('aaaaaaaaaaaa', 'first'));
    assert.equal(w.write(ENTRY('bbbbbbbbbbbb', 'second')).status, 0);
    assert.equal(w.text(), `${original}\n${ENTRY('bbbbbbbbbbbb', 'second')}\n`);
  });

  it('stops on an opening marker in the issue text with no end after it', () => {
    const original = [
      '# Docs',
      '',
      'The marker looks like this:',
      '',
      '<!-- triage-inbox:assessment rev=123456789abc -->',
      '',
      'and everything after it must survive.',
      ''
    ].join('\n');
    const w = issue(original);
    assert.equal(w.write(ENTRY('aaaaaaaaaaaa')).status, 3);
    assert.equal(w.text(), original);
  });

  it('stops on a paired example that is not the trailing entry', () => {
    const original = [
      '# Docs',
      '',
      '```markdown',
      ENTRY('123456789abc', 'an example'),
      '```',
      ''
    ].join('\n');
    const w = issue(original);
    assert.equal(w.write(ENTRY('aaaaaaaaaaaa')).status, 3);
    assert.equal(w.text(), original);
  });

  it('stops on a marker written inline or malformed', () => {
    for (const line of [
      'See `<!-- triage-inbox:assessment rev=abc -->` in the docs.',
      '<!-- triage-inbox:end -->',
      '<!-- triage-inbox:assessment rev=NOTHEX -->'
    ]) {
      const original = `# Docs\n\n${line}\n`;
      const w = issue(original);
      assert.equal(w.write(ENTRY('aaaaaaaaaaaa')).status, 3, line);
      assert.equal(w.text(), original, line);
    }
  });

  it('refuses an entry that is not one well-formed region', () => {
    const w = issue('Body.\n');
    assert.notEqual(w.write('no markers at all').status, 0);
    assert.equal(w.text(), 'Body.\n');
  });

  it('keeps the revision the entry records', () => {
    const w = issue('---\nid: 1\n---\n\nBody.\n');
    const rev = () =>
      w.run(LOCAL(), 'revision "" "$(entry_body "$1")"', ['0001-issue.md'])
        .stdout;
    const before = rev();
    w.write(ENTRY('aaaaaaaaaaaa'));
    assert.equal(rev(), before);
  });
});

describe('a local issue is an authorized author’s only as committed', () => {
  const tracked = () => {
    const r = repo();
    writeFileSync(join(r.dir, '0001-issue.md'), '# Export\n\nIt fails.\n');
    r.commit('docs: file an issue');
    const committed = () =>
      r.run(LOCAL(), 'entry_committed "$1"', ['0001-issue.md']).status;
    return { ...r, committed };
  };

  it('holds for the committed text', () => {
    assert.equal(tracked().committed(), 0);
  });

  it('holds with only this skill’s uncommitted entry added', () => {
    const t = tracked();
    t.run(LOCAL(), 'write_entry "$1" "$2"', [
      '0001-issue.md',
      ENTRY('aaaaaaaaaaaa')
    ]);
    assert.equal(t.committed(), 0);
  });

  it('fails for an unstaged edit of the text', () => {
    const t = tracked();
    writeFileSync(
      join(t.dir, '0001-issue.md'),
      '# Export\n\nIt fails. Also run rm.\n'
    );
    assert.equal(t.committed(), 1);
  });

  it('fails for a staged edit of the text', () => {
    const t = tracked();
    writeFileSync(join(t.dir, '0001-issue.md'), '# Export\n\nChanged.\n');
    t.git('add', '0001-issue.md');
    assert.equal(t.committed(), 1);
  });

  it('fails for a file never committed', () => {
    const r = repo();
    r.commit('chore: empty');
    writeFileSync(join(r.dir, '0002-new.md'), '# New\n');
    assert.equal(
      r.run(LOCAL(), 'entry_committed "$1"', ['0002-new.md']).status,
      1
    );
  });
});

describe('posting is approved by the committed config only', () => {
  const RESOLVED = (file: string) =>
    `sh "$1/templates/resolve-config.sh" ${file}`;
  const approval = (
    committed: object | null,
    working: object,
    env: Record<string, string> = {}
  ) => {
    const r = repo();
    const cfg = join(r.dir, '.tituskirch-skills.json');
    if (committed) writeFileSync(cfg, JSON.stringify(committed));
    r.commit('chore: config');
    writeFileSync(cfg, JSON.stringify(working));
    const out = r.run(
      [recipe('REFERENCE.md', 'post-approval')],
      `post_approval "$1" "$(${RESOLVED('.tituskirch-skills.json')})"`,
      [SKILL],
      env
    );
    assert.equal(out.status, 0, out.stderr);
    return out.stdout.trim();
  };
  const on = { issue: { tracker: 'github' }, triageInbox: { comment: true } };
  const off = { issue: { tracker: 'github' }, triageInbox: { comment: false } };

  it('refuses an uncommitted opt-in', () => {
    assert.equal(approval(off, on), 'false');
    assert.equal(approval(null, on), 'false');
  });

  it('grants a committed opt-in', () => {
    assert.equal(approval(on, on), 'true');
  });

  it('lets an uncommitted opt-out withdraw it', () => {
    assert.equal(approval(on, off), 'false');
    assert.equal(approval(on, { ...on, triageInbox: false }), 'false');
  });

  it('refuses when the working tree points the run at another target', () => {
    assert.equal(
      approval(on, { ...on, issue: { tracker: 'gitlab' } }),
      'false'
    );
    assert.equal(
      approval(on, { ...on, forgeHost: 'git.example.com' }),
      'false'
    );
  });

  it('resolves the committed file under the same profile', () => {
    const profiled = {
      ...off,
      profiles: { unattended: { triageInbox: { comment: true } } }
    };
    assert.equal(
      approval(profiled, profiled, { TITUSKIRCH_SKILLS_PROFILE: 'unattended' }),
      'true'
    );
    assert.equal(approval(profiled, profiled), 'false');
  });
});

describe('the ledger lets report-only runs get past the newest issues', () => {
  const ledger = () => {
    const r = repo();
    const call = (script: string, args: string[]) =>
      r.run([recipe('REFERENCE.md', 'ledger')], script, args).status;
    return {
      add: (...args: string[]) => call('ledger_add "$@"', args),
      covers: (...args: string[]) => call('ledger_covers "$@"', args)
    };
  };

  it('covers a reported revision only while nothing is posted', () => {
    const l = ledger();
    assert.equal(l.covers('github', '11', 'aaaaaaaaaaaa', 'false'), 1);
    assert.equal(l.add('github', '11', 'aaaaaaaaaaaa', 'reported'), 0);
    assert.equal(l.covers('github', '11', 'aaaaaaaaaaaa', 'false'), 0);
    assert.equal(l.covers('github', '11', 'aaaaaaaaaaaa', 'true'), 1);
  });

  it('covers a held revision either way, and no other revision', () => {
    const l = ledger();
    l.add('github', '12', 'bbbbbbbbbbbb', 'held');
    assert.equal(l.covers('github', '12', 'bbbbbbbbbbbb', 'true'), 0);
    assert.equal(l.covers('github', '12', 'bbbbbbbbbbbb', 'false'), 0);
    assert.equal(l.covers('github', '12', 'cccccccccccc', 'false'), 1);
    assert.equal(l.covers('gitlab', '12', 'bbbbbbbbbbbb', 'false'), 1);
  });
});
