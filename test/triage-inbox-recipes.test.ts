// The recipes `triage-inbox` prints, run as printed.
//
// The first version rewrote a local issue file by scanning it whole for a marker prefix, so a
// Markdown example of the marker in an issue's own text deleted everything after it. It bound
// an assessment to the body alone, so a request changed only in its title kept its old
// revision. It read the posting switch from the working tree, so an uncommitted edit approved
// posting. It took the newest issues up to the cap on every run, so report-only runs never got
// past them. And it judged a local file by its commit history while assessing its working copy.
//
// The second version still replaced any complete trailing entry, the author's own example
// included. Its revision trimmed trailing whitespace and named content only, so an edit inside
// a code block, or a retitle undone, kept the id an adoption named. A hold outlived the comment
// that caused it, an unwritable local file was reported on every run, and GitHub read the same
// first 100,000 issues each time.
//
// The third version anchored a local file to its last commit even where the text assessed was
// an uncommitted edit, so an edit made and undone there kept the id an adoption named. GitLab
// read its notes through a call that stops at 20, so an edit past the twentieth note was not
// seen. And a GitHub page read that failed with no output lost its status in the pipe to jq,
// and the walk took the empty output for the last page.
//
// The fourth version matched GitLab's edit notes by the Markdown prefixes its documentation
// quotes. The API returns a retitle as HTML with a leading <p>, and a checklist toggle as a
// task-status note in place of "changed the description", so a retitle or a toggle and its
// reversal read as an issue nobody edited, and their authors were never checked.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  chmodSync,
  mkdirSync,
  mkdtempSync,
  readdirSync,
  readFileSync,
  rmSync,
  statSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { checkoutRuntime, forgeIdentity, ROOT } from './helpers.ts';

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
      env: {
        PATH: process.env.PATH ?? '',
        HOME: dir,
        TMPDIR: tmpdir(),
        ...checkoutRuntime(SKILL),
        destination:
          '{"provider":"github","host":"github.com","repository":"o/r","id":42}',
        ...env
      }
    });
  return { dir, git, commit, run };
}

const REVISION = () => recipe('REFERENCE.md', 'revision');
const LEDGER = () => recipe('REFERENCE.md', 'ledger');
const LOCAL = (dir = '.') => [
  REVISION(),
  LEDGER(),
  recipe('REFERENCE.md', 'post-approval'),
  recipe('trackers/local.md', 'local-entry'),
  `resolved='${JSON.stringify({ issue: { tracker: 'local', local: { dir } }, triageInbox: { comment: true } })}'
store_stamp=$(local_store "$resolved") || exit 1`
];

const ENTRY = (rev: string, text = 'assessment text') =>
  [
    `<!-- triage-inbox:assessment rev=${rev} -->`,
    '',
    text,
    '<!-- triage-inbox:end -->'
  ].join('\n');

describe('the revision binds the title, the body and the edit behind them', () => {
  const rev = (
    title: string,
    body: string,
    anchor = 'body:0@none;title:0@none'
  ) => {
    const r = repo().run([REVISION()], 'revision "$1" "$2" "$3"', [
      title,
      body,
      anchor
    ]);
    assert.equal(r.status, 0, r.stderr);
    return r.stdout.trim();
  };

  it('is twelve hex digits, the same for the same text and edit', () => {
    const a = rev('Export fails', 'It crashes.\n');
    assert.match(a, /^[0-9a-f]{12}$/);
    assert.equal(rev('Export fails', 'It crashes.\n'), a);
  });

  it('changes when only the title changes', () => {
    assert.notEqual(rev('Add a CSV export', ''), rev('Add a JSON export', ''));
    assert.notEqual(rev('Fix A', 'Same body.'), rev('Fix B', 'Same body.'));
  });

  it('changes when an edit was undone, because the edit record moved', () => {
    assert.notEqual(
      rev('Fix A', 'Same body.', 'body:0@none;title:0@none'),
      rev('Fix A', 'Same body.', 'body:0@none;title:2@2026-12-03T10:00:00Z')
    );
  });

  it('changes with trailing whitespace inside the text, a code block’s included', () => {
    const block = (out: string) => `Expected:\n\n\`\`\`text\n${out}\n\`\`\`\n`;
    assert.notEqual(rev('T', block('ok')), rev('T', block('ok  ')));
    assert.notEqual(rev('T', 'one\r\ntwo'), rev('T', 'one\ntwo'));
  });

  it('ignores only the empty lines at the very end', () => {
    assert.equal(rev('T', 'one\ntwo\n\n\n'), rev('T', 'one\ntwo'));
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

  it('leaves a file somebody keeps beside the issue alone, and the issue’s mode', () => {
    const w = issue('---\nid: 1\n---\n\nBody.\n');
    writeFileSync(`${w.f}.tmp`, 'My draft\n');
    chmodSync(w.f, 0o640);
    for (const rev of ['aaaaaaaaaaaa', 'bbbbbbbbbbbb'])
      assert.equal(w.write(ENTRY(rev)).status, 0);
    assert.equal(readFileSync(`${w.f}.tmp`, 'utf8'), 'My draft\n');
    assert.equal(statSync(w.f).mode & 0o777, 0o640);
    assert.deepEqual(
      readdirSync(w.dir).filter((name) => name !== '.git'),
      ['0001-issue.md', '0001-issue.md.tmp']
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

  it('preserves a complete trailing entry it has no record of writing', () => {
    const original = [
      '# Docs',
      '',
      'An assessment ends the file like this:',
      '',
      ENTRY('123456789abc', 'an example the author typed'),
      ''
    ].join('\n');
    const w = issue(original);
    assert.equal(w.write(ENTRY('aaaaaaaaaaaa')).status, 3);
    assert.equal(w.text(), original);
  });

  it('reads an unrecognised trailing entry as the author’s text', () => {
    const w = issue(`# Docs\n\n${ENTRY('123456789abc', 'example')}\n`);
    assert.equal(w.body().stdout, w.text());
  });

  it('recognises its own entry once the ledger is gone as the author’s text', () => {
    const w = issue('Body.\n');
    assert.equal(w.write(ENTRY('aaaaaaaaaaaa')).status, 0);
    w.run(LOCAL(), 'rm -f "$(ledger_file local)"');
    assert.equal(w.write(ENTRY('bbbbbbbbbbbb')).status, 3);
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

  it('fails for a trailing-space edit inside a code block', () => {
    const r = repo();
    const f = join(r.dir, '0001-issue.md');
    writeFileSync(f, 'Expected:\n\n```text\nok\n```\n');
    r.commit('docs: file an issue');
    writeFileSync(f, 'Expected:\n\n```text\nok  \n```\n');
    assert.equal(
      r.run(LOCAL(), 'entry_committed "$1"', ['0001-issue.md']).status,
      1
    );
  });

  it('holds once the repo commits the entry this clone wrote', () => {
    const t = tracked();
    t.run(LOCAL(), 'write_entry "$1" "$2"', [
      '0001-issue.md',
      ENTRY('aaaaaaaaaaaa')
    ]);
    t.commit('docs: record the assessment');
    assert.equal(t.committed(), 0);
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

describe('a local revision is bound to the commit that last changed the text', () => {
  const history = () => {
    const r = repo();
    const f = join(r.dir, '0001-issue.md');
    const anchor = () =>
      r.run(LOCAL(), 'local_anchor "$1"', ['0001-issue.md']).stdout.trim();
    return { ...r, f, anchor };
  };

  it('is unknown for a file never committed', () => {
    const h = history();
    h.commit('chore: empty');
    writeFileSync(h.f, 'A\n');
    assert.equal(h.anchor(), 'unknown');
  });

  it('is unknown while the text differs from the commit, an edit there undone included', () => {
    const h = history();
    writeFileSync(h.f, 'Committed\n');
    h.commit('docs: file');
    const rev = () =>
      h
        .run(
          LOCAL(),
          'revision "" "$(entry_body "$1")" "$(local_anchor "$1")"',
          ['0001-issue.md']
        )
        .stdout.trim();
    writeFileSync(h.f, 'Draft\n');
    assert.equal(h.anchor(), 'unknown');
    const draft = rev();
    writeFileSync(h.f, 'Second\n');
    assert.equal(h.anchor(), 'unknown');
    writeFileSync(h.f, 'Draft\n');
    // Git keeps no record of the uncommitted edit, so the id names content only — and the
    // anchor says so, which is what sends the route to a fresh adoption.
    assert.equal(rev(), draft);
    assert.equal(h.anchor(), 'unknown');
  });

  it('stays on the commit with only this skill’s uncommitted entry added', () => {
    const h = history();
    writeFileSync(h.f, 'A\n');
    h.commit('docs: A');
    const first = h.anchor();
    h.run(LOCAL(), 'write_entry "$1" "$2"', [
      '0001-issue.md',
      ENTRY('aaaaaaaaaaaa')
    ]);
    assert.equal(h.anchor(), first);
  });

  it('moves with an edit that is later undone', () => {
    const h = history();
    writeFileSync(h.f, 'A\n');
    h.commit('docs: A');
    const first = h.anchor();
    assert.match(first, /^[0-9a-f]{40}$/);
    writeFileSync(h.f, 'B\n');
    h.commit('docs: B');
    writeFileSync(h.f, 'A\n');
    h.commit('docs: A again');
    assert.notEqual(h.anchor(), first);
    assert.equal(h.anchor(), h.git('rev-parse', 'HEAD').stdout.trim());
  });

  it('stays put when only this skill’s entry is committed', () => {
    const h = history();
    writeFileSync(h.f, 'A\n');
    h.commit('docs: A');
    const first = h.anchor();
    h.run(LOCAL(), 'write_entry "$1" "$2"', [
      '0001-issue.md',
      ENTRY('aaaaaaaaaaaa')
    ]);
    h.commit('docs: record the assessment');
    assert.equal(h.anchor(), first);
  });
});

it('tightens refinement from either policy and takes bot grants only from the governing tip', () => {
  const r = repo();
  const bot = { id: 123, login: 'test[bot]' };
  const policy = (pushed: object, selected: object) => {
    writeFileSync(
      join(r.dir, '.tituskirch-skills.json'),
      JSON.stringify(pushed)
    );
    r.commit('chore: configure refinement');
    const out = r.run(
      [recipe('REFERENCE.md', 'trust-config')],
      `printf '%s' "$authority" | jq -c --arg p "$policy" '[$p, [.trustedBots[]?.id]]'`,
      [],
      { skill: SKILL, governing: 'HEAD', resolved: JSON.stringify(selected) }
    );
    assert.equal(out.status, 0, out.stderr);
    return JSON.parse(out.stdout);
  };
  const manual = { trust: { refine: 'manual' } };
  assert.deepEqual(policy({}, { ...manual, trustedBots: [bot] }), [
    'manual',
    []
  ]);
  assert.deepEqual(
    policy(
      { ...manual, trustedBots: [bot] },
      { trust: { refine: 'authority' } }
    ),
    ['manual', [123]]
  );
  assert.deepEqual(policy({}, { trust: { test: 'manual' } }), [
    'authority',
    []
  ]);
});

describe('posting is approved by the committed config only', () => {
  const withForge = () => {
    const r = repo();
    const target = 'github.com/o/r';
    const bin = join(r.dir, '.git', 'test-bin');
    mkdirSync(bin);
    r.git('remote', 'add', 'origin', `https://${target}.git`);
    writeFileSync(
      join(bin, 'gh'),
      `#!/bin/sh\n${forgeIdentity('github', [target])}\nexit 1\n`,
      { mode: 0o755 }
    );
    return { ...r, path: `${bin}:${process.env.PATH}` };
  };
  const post = `resolved=$(sh "$1/templates/resolve-config.sh") || exit
destination=$(sh "$1/templates/resolve-config.sh" --forge --remote origin --provider github) || exit
post_approval "$1" "$resolved" "$2" "$destination"`;
  it('retains the selected web endpoint when approving a post', () => {
    const r = repo();
    const bin = join(r.dir, '.git', 'test-bin');
    mkdirSync(bin);
    writeFileSync(
      join(r.dir, '.tituskirch-skills.json'),
      JSON.stringify({
        issue: { tracker: 'gitlab' },
        triageInbox: { comment: true }
      })
    );
    r.commit('chore: configure posting');
    r.git('remote', 'add', 'origin', 'ssh://git@ssh.example.test:2222/o/r.git');
    writeFileSync(
      join(bin, 'glab'),
      `#!/bin/sh
case "$*" in
  'auth status --hostname web.example.test:8443') exit 0 ;;
  'api projects/o%2Fr --hostname web.example.test:8443')
    printf '%s\\n' '{"id":42,"path_with_namespace":"o/r","web_url":"https://web.example.test:8443/o/r","http_url_to_repo":"https://web.example.test:8443/o/r.git","ssh_url_to_repo":"ssh://git@ssh.example.test:2222/o/r.git"}' ;;
  *) exit 1 ;;
esac
`,
      { mode: 0o755 }
    );
    const out = r.run(
      [recipe('REFERENCE.md', 'post-approval')],
      `
resolved=$(sh "$1/templates/resolve-config.sh") || exit 1
target=web.example.test:8443/o/r
destination=$(sh "$1/templates/resolve-config.sh" --forge --remote origin --provider gitlab --target "$target") || exit 1
post_approval "$1" "$resolved" HEAD "$destination" "$target"`,
      [SKILL],
      { PATH: `${bin}:${process.env.PATH}`, GITLAB_HOST: 'other.example.test' }
    );
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout.trim(), 'true');
  });
  const approval = (
    governing: object | null,
    head: object,
    options: {
      dirty?: object;
      personal?: object;
      env?: Record<string, string>;
    } = {}
  ) => {
    const r = withForge();
    const cfg = join(r.dir, '.tituskirch-skills.json');
    if (governing) writeFileSync(cfg, JSON.stringify(governing));
    r.commit('chore: governing policy');
    const tip = r.git('rev-parse', 'HEAD').stdout.trim();
    writeFileSync(cfg, JSON.stringify(head));
    if (head !== governing) r.commit('chore: checkout policy');
    if (options.dirty) writeFileSync(cfg, JSON.stringify(options.dirty));
    if (options.personal) {
      const dir = join(r.dir, '.config', 'tituskirch-skills');
      mkdirSync(dir, { recursive: true });
      const privateConfig = JSON.stringify(options.personal);
      writeFileSync(join(dir, 'config.json'), privateConfig);
      writeFileSync(
        join(r.dir, '.tituskirch-skills.local.json'),
        privateConfig
      );
    }
    const out = r.run(
      [recipe('REFERENCE.md', 'post-approval')],
      post,
      [SKILL, tip],
      { PATH: r.path, ...options.env }
    );
    assert.equal(out.status, 0, out.stderr);
    return out.stdout.trim();
  };
  const on = { issue: { tracker: 'github' }, triageInbox: { comment: true } };
  const off = { ...on, triageInbox: { comment: false } };

  it('checks the physical main store even when all posting scopes agree', () => {
    const r = repo();
    const other = repo();
    const linked = join(other.dir, 'linked');
    const store = join(r.dir, 'my issues');
    mkdirSync(store);
    symlinkSync(other.dir, join(r.dir, 'alias'));
    mkdirSync(join(r.dir, 'nested'));
    symlinkSync(other.dir, join(r.dir, 'nested', 'outside'));
    symlinkSync(join(other.dir, 'missing'), join(r.dir, 'dangling'));
    const approve = (dir: string) => {
      const policy = JSON.stringify({
        ...on,
        issue: { tracker: 'local', local: { dir } }
      });
      writeFileSync(join(r.dir, '.tituskirch-skills.json'), policy);
      r.commit('chore: select inbox');
      const result = r.run(
        [recipe('REFERENCE.md', 'post-approval')],
        'post_approval "$1" "$2" HEAD',
        [SKILL, policy]
      );
      assert.equal(result.status, 0, result.stderr);
      return result.stdout.trim();
    };
    for (const dir of [
      '../app.skills/issues',
      other.dir,
      'alias',
      'nested/outside/new',
      'dangling',
      '.git/issues'
    ]) {
      assert.equal(approve(dir), 'false', dir);
    }
    assert.equal(approve(store), 'true');
    assert.equal(approve('my issues'), 'true');
    assert.equal(r.git('worktree', 'add', '-q', '--detach', linked).status, 0);
    symlinkSync(other.dir, join(linked, 'my issues'));
    const file = 'my issues/0001-a.md';
    writeFileSync(join(r.dir, file), 'body');
    const out = r.run(
      LOCAL('my issues'),
      `cd "$1" &&
      can_post "$2" "$resolved" HEAD &&
      write_entry "$3" "$4"`,
      [linked, SKILL, file, ENTRY('abc')]
    );
    assert.equal(out.status, 0, out.stderr);
    assert.equal(
      readFileSync(join(r.dir, file), 'utf8'),
      `body\n\n${ENTRY('abc')}\n`
    );
  });

  it('refuses a redirected or replaced store and a substituted file after approval', () => {
    const r = repo();
    const other = repo();
    const file = '0001-a.md';
    const victim = join(other.dir, file);
    writeFileSync(victim, 'private');
    mkdirSync(join(r.dir, 'issues'));
    writeFileSync(join(r.dir, 'issues', file), 'original');
    writeFileSync(
      join(r.dir, '.tituskirch-skills.json'),
      JSON.stringify({
        ...on,
        issue: { tracker: 'local', local: { dir: 'issues' } }
      })
    );
    r.commit('chore: configure local posting');
    const out = r.run(
      LOCAL('issues'),
      `
      can_post "$1" "$resolved" HEAD || exit 1
      refuse() { write_entry "$1" "$entry"; [ "$?" = 3 ] || exit 1; }
      refuse "$2/$3"
      refuse "issues/../.tituskirch-skills.json"
      ln -s "$2/$3" issues/link.md || exit 1
      refuse issues/link.md
      root=$PWD outside=$2
      cp() {
        command cp "$@" && mv "$root/issues" "$root/old" && ln -s "$outside" "$root/issues"
      }
      refuse "issues/$3"
      unset -f cp
      test -L issues || exit 1
      refuse "issues/$3"
      unlink issues && mkdir issues && cp "old/$3" issues || exit 1
      can_post "$1" "$resolved" HEAD && exit 1
      refuse "issues/$3"`,
      [SKILL, other.dir, file],
      { entry: ENTRY('abc') }
    );
    assert.equal(out.status, 0, out.stderr);
    assert.equal(readFileSync(victim, 'utf8'), 'private');
    assert.deepEqual(readdirSync(other.dir).sort(), ['.git', file]);
    assert.equal(readFileSync(join(r.dir, 'old', file), 'utf8'), 'original');
    assert.equal(readFileSync(join(r.dir, 'issues', file), 'utf8'), 'original');
  });

  it('requires the opt-in at the governing tip and in the current checkout', () => {
    assert.equal(approval(off, off, { dirty: on }), 'false');
    assert.equal(approval(null, on), 'false');
    assert.equal(approval(off, on), 'false');
    assert.equal(approval(on, off), 'false');
    assert.equal(approval(on, on, { dirty: off }), 'false');
    assert.equal(
      approval(on, on, { dirty: { ...on, triageInbox: false } }),
      'false'
    );
    assert.equal(approval(on, on), 'true');
    const byOrigin = { triageInbox: on.triageInbox };
    assert.equal(approval(byOrigin, byOrigin), 'true');
  });

  it('keeps a bound private inbox read-only despite a committed local posting grant', () => {
    const local = { ...on, issue: { tracker: 'local' } };
    assert.equal(approval(local, local), 'true');
    const r = repo();
    const tool = join(r.dir, 'store.py');
    writeFileSync(
      tool,
      `import json,sys
assert sys.argv[1:] == ['resolve'] and json.load(sys.stdin) == {}
print(json.dumps(dict(mode='external', issues='/private')))
`
    );
    // Isolate the consumer check from the installed resolver's own binding checks.
    const raw = JSON.stringify(local);
    writeFileSync(join(r.dir, '.tituskirch-skills.json'), raw);
    r.commit('chore: configure local posting');
    mkdirSync(join(r.dir, 'templates'));
    writeFileSync(join(r.dir, 'templates/resolve-config.sh'), 'echo "$policy"');
    const result = r.run(
      [recipe('REFERENCE.md', 'post-approval')],
      'post_approval . "$policy" HEAD',
      [],
      { policy: raw, TITUSKIRCH_PROJECT_TOOL: tool }
    );
    assert.equal(result.status, 0, result.stderr);
    assert.equal(result.stdout.trim(), 'false');
  });

  it('ignores personal files for both grants and destination changes', () => {
    const target = { issue: on.issue };
    assert.equal(approval(target, target, { personal: on }), 'false');
    assert.equal(
      approval(on, on, {
        personal: {
          ...off,
          forgeHost: 'git.example.com',
          defaultProfile: 'laptop'
        }
      }),
      'true'
    );
  });

  it('holds retired policy even with an explicit unattended invocation', () => {
    const env = { TITUSKIRCH_SKILLS_UNATTENDED: '1' };
    for (const legacy of [
      { attended: false },
      { profiles: { laptop: { triageInbox: off.triageInbox } } },
      { work: { labels: { approved: 'ready' } } }
    ]) {
      assert.equal(approval({ ...on, ...legacy }, on, { env }), 'false');
    }
    assert.equal(approval(on, on, { env }), 'true');
    const r = withForge();
    const out = r.run([], post, [SKILL, 'HEAD'], {
      PATH: r.path,
      TITUSKIRCH_SKILLS_PROFILE: 'laptop'
    });
    assert.equal(out.status, 11);
    assert.match(out.stderr, /TITUSKIRCH_SKILLS_PROFILE/);
  });

  it('refuses another tracker, local store or unconfirmed forge destination', () => {
    assert.equal(
      approval(on, { ...on, issue: { tracker: 'gitlab' } }),
      'false'
    );
    assert.equal(
      approval(on, on, { dirty: { ...on, forgeHost: 'git.example.com' } }),
      'false'
    );
    const local = { ...on, issue: { tracker: 'local' } };
    assert.equal(approval(local, local), 'true');
    assert.equal(
      approval(local, { ...local, work: { local: { dir: 'elsewhere' } } }),
      'false'
    );
    assert.equal(
      approval(on, { ...on, work: { linear: { workspace: 'beta' } } }),
      'true'
    );
  });

  it('binds Linear workspace, team and repo across independent fallbacks', () => {
    const issue = {
      tracker: 'linear',
      linear: { team: 'ENG', workspace: 'alpha' }
    };
    const labels = { repo: 'project' };
    const linear = { ...on, issue, work: { labels } };
    const scoped = (fields: object) => ({
      ...linear,
      work: { labels, ...fields }
    });
    assert.equal(approval(linear, scoped({ linear: { team: 'ENG' } })), 'true');
    for (const change of [
      { linear: { workspace: 'beta' } },
      { linear: { team: 'OPS' } },
      { labels: { repo: false } },
      { labels: { repo: 'different' } }
    ])
      assert.equal(approval(linear, scoped(change)), 'false');
    const single = scoped({ labels: { repo: false } });
    assert.equal(approval(single, single), 'true');
    assert.equal(approval(single, scoped({ labels: {} })), 'false');
  });
});

describe('the ledger lets report-only runs get past the newest issues', () => {
  it('leaves old cursors and coverage behind when origin changes in the same checkout', () => {
    const r = repo();
    r.git('remote', 'add', 'origin', 'https://github.com/o/first.git');
    const bin = join(r.dir, '.git', 'test-bin');
    mkdirSync(bin);
    writeFileSync(
      join(bin, 'gh'),
      `#!/bin/sh\n${forgeIdentity('github', [
        'github.com/o/first',
        'github.com/o/second'
      ])}\nexit 1\n`,
      { mode: 0o755 }
    );
    const out = r.run(
      [REVISION(), LEDGER(), recipe('REFERENCE.md', 'walk')],
      `
resolve() { sh "$1/templates/resolve-config.sh" --forge --remote origin --provider github; }
destination=$(resolve "$1") || exit 2
inbox_page() {
  case "$1" in
    '') printf '{"next":"old-page","issues":[]}' ;;
    old-page) printf '{"next":null,"issues":[{"number":7}]}' ;;
  esac
}
take() { :; }
walk_inbox github 1 >/dev/null
[ "$?" = 4 ] && ledger_add github 7 unchanged reported &&
  ledger_covers github 7 unchanged false || exit 3
git remote set-url origin https://github.com/o/second.git || exit 4
destination=$(resolve "$1") || exit 5
ledger_covers github 7 unchanged false && exit 6
inbox_page() {
  case "$1" in
    '') printf '{"next":null,"issues":[{"number":8}]}' ;;
    *) printf '{"next":null,"issues":[{"number":99}]}' ;;
  esac
}
walk_inbox github 2`,
      [SKILL],
      { PATH: `${bin}:${process.env.PATH}` }
    );
    assert.equal(out.status, 0, out.stderr);
    assert.equal(JSON.parse(out.stdout).number, 8);
  });
  const ledger = () => {
    const r = repo();
    const call = (script: string, args: string[]) =>
      r.run([REVISION(), LEDGER()], script, args);
    return {
      add: (...args: string[]) => call('ledger_add "$@"', args).status,
      covers: (...args: string[]) => call('ledger_covers "$@"', args).status,
      print: (id: string, body: string) =>
        call('comment_print "$1" "$2"', [id, body]).stdout.trim()
    };
  };

  it('covers a reported revision only while nothing is posted', () => {
    const l = ledger();
    assert.equal(l.covers('github', '11', 'aaaaaaaaaaaa', 'false'), 1);
    assert.equal(l.add('github', '11', 'aaaaaaaaaaaa', 'reported'), 0);
    assert.equal(l.covers('github', '11', 'aaaaaaaaaaaa', 'false'), 0);
    assert.equal(l.covers('github', '11', 'aaaaaaaaaaaa', 'true'), 1);
  });

  it('covers a revision held for its own text either way, and no other revision', () => {
    const l = ledger();
    l.add('github', '12', 'bbbbbbbbbbbb', 'held', 'issue');
    assert.equal(l.covers('github', '12', 'bbbbbbbbbbbb', 'true'), 0);
    assert.equal(l.covers('github', '12', 'bbbbbbbbbbbb', 'false'), 0);
    assert.equal(l.covers('github', '12', 'cccccccccccc', 'false'), 1);
    assert.equal(l.covers('gitlab', '12', 'bbbbbbbbbbbb', 'false'), 1);
  });

  it('lets a hold go once the comment that caused it is edited or gone', () => {
    const l = ledger();
    const bad = l.print('901', 'text that held the issue');
    assert.match(bad, /^comment:901:[0-9a-f]{12}$/);
    l.add('github', '13', 'dddddddddddd', 'held', bad);
    const other = l.print('902', 'an unrelated comment');
    assert.equal(
      l.covers('github', '13', 'dddddddddddd', 'false', other, bad),
      0
    );
    const edited = l.print('901', 'the author took it out');
    assert.equal(
      l.covers('github', '13', 'dddddddddddd', 'false', edited, other),
      1
    );
    assert.equal(l.covers('github', '13', 'dddddddddddd', 'true', other), 1);
    assert.equal(l.covers('github', '13', 'dddddddddddd', 'false'), 1);
  });

  it('covers an unwritable local file in both modes until its revision changes', () => {
    const l = ledger();
    l.add('local', '.agents/issues/0001-a.md', 'eeeeeeeeeeee', 'unwritable');
    assert.equal(
      l.covers('local', '.agents/issues/0001-a.md', 'eeeeeeeeeeee', 'true'),
      0
    );
    assert.equal(
      l.covers('local', '.agents/issues/0001-a.md', 'eeeeeeeeeeee', 'false'),
      0
    );
    assert.equal(
      l.covers('local', '.agents/issues/0001-a.md', 'ffffffffffff', 'true'),
      1
    );
  });
});

describe('the inbox walk resumes where the last run stopped', () => {
  // Three pages of two issues, newest first; a page's cursor is its first issue's number.
  const PAGES = `inbox_page() {
  case $1 in
  '') printf '{"next":"4","issues":[{"number":6},{"number":5}]}' ;;
  4) printf '{"next":"2","issues":[{"number":4},{"number":3}]}' ;;
  2) printf '{"next":null,"issues":[{"number":2},{"number":1}]}' ;;
  *) return 1 ;;
  esac
}
take() { ! grep -qx "$(printf '%s' "$1" | jq -r .number)" covered 2>/dev/null; }`;
  const walker = () => {
    const r = repo();
    const walk = (cap: number | null) => {
      const out = r.run(
        [REVISION(), LEDGER(), recipe('REFERENCE.md', 'walk'), PAGES],
        'walk_inbox github "$1"',
        [String(cap)]
      );
      const taken = out.stdout
        .trim()
        .split('\n')
        .filter(Boolean)
        .map((line) => JSON.parse(line).number as number);
      for (const n of taken)
        writeFileSync(join(r.dir, 'covered'), `${n}\n`, { flag: 'a' });
      return { status: out.status, taken };
    };
    return { ...r, walk };
  };

  it('walks every remaining page after resuming without an explicit ceiling', () => {
    const w = walker();
    w.walk(1);
    assert.deepEqual(w.walk(null), { status: 0, taken: [5, 4, 3, 2, 1] });
  });
  it('takes up to the cap and says the walk stopped there', () => {
    const w = walker();
    assert.deepEqual(w.walk(3), { status: 4, taken: [6, 5, 4] });
  });

  it('leaves the saved cursor through capped preview, full preview and zero-balance inventory', () => {
    const w = walker();
    w.walk(3);
    const cursor = () =>
      w
        .run([REVISION(), LEDGER()], 'cat "$(ledger_file github).cursor"')
        .stdout.trim();
    const inspect = (cap: number, mode: string) =>
      w.run(
        [REVISION(), LEDGER(), recipe('REFERENCE.md', 'walk'), PAGES],
        'walk_inbox github "$1" "$2"',
        [String(cap), mode]
      );
    assert.equal(inspect(3, 'preview').status, 4);
    assert.equal(cursor(), '4');
    assert.equal(inspect(10, 'preview').status, 0);
    assert.equal(cursor(), '4');
    const exhausted = inspect(0, '');
    assert.equal(exhausted.status, 4);
    assert.equal(exhausted.stdout, '');
    assert.equal(cursor(), '4');
  });

  it('starts the next run on the page it stopped in, past what the newest pages hold', () => {
    const w = walker();
    w.walk(3);
    writeFileSync(join(w.dir, 'covered'), '6\n5\n4\n3\n');
    assert.deepEqual(w.walk(1), { status: 4, taken: [2] });
  });

  it('wraps round to the newest page and stops where it began', () => {
    const w = walker();
    w.walk(3);
    writeFileSync(join(w.dir, 'covered'), '4\n3\n2\n1\n6\n');
    assert.deepEqual(w.walk(5), { status: 0, taken: [5] });
    assert.deepEqual(w.walk(5), { status: 0, taken: [] });
  });

  it('reaches an issue on the last page however many covered issues come first', () => {
    const w = walker();
    writeFileSync(join(w.dir, 'covered'), '6\n5\n4\n3\n2\n');
    assert.deepEqual(w.walk(1), { status: 4, taken: [1] });
  });

  it('takes no issue twice when a new one moved the pages since the last run', () => {
    // The last run stopped in the page behind #5, with #3 to #6 covered. Since then #7 was filed,
    // so the newest pages are 7 6, 5 4, 3 2 and 1, and none of them begins behind #5.
    const out = repo().run(
      [REVISION(), LEDGER(), recipe('REFERENCE.md', 'walk')],
      String.raw`inbox_page() {
  jq -nc --arg c "$1" '[range(if $c == "" then 7 else ($c | tonumber) - 1 end; 0; -1)][:2]
    | {next: (if .[-1] > 1 then "\(.[-1])" else null end), issues: map({number: ., title: "a  \\ b"})}'
}
take() { case $1 in '{"number":'[3-6],*) return 1 ;; esac; }
mkdir -p "$(dirname "$(ledger_file github)")" && echo 5 > "$(ledger_file github).cursor"
walk_inbox github 10`
    );
    assert.equal(out.status, 0, out.stderr);
    const taken = out.stdout
      .trim()
      .split('\n')
      .map((line) => JSON.parse(line));
    assert.deepEqual(
      taken.map((issue) => issue.number),
      [2, 1, 7]
    );
    assert.equal(taken[0].title, 'a  \\ b'); // the issue as the page had it
  });

  it('fails, keeping its cursor, when a page read fails', () => {
    const w = walker();
    w.walk(3);
    const out = w.run(
      [REVISION(), LEDGER(), recipe('REFERENCE.md', 'walk')],
      'inbox_page() { return 1; }; take() { :; }; walk_inbox github 1'
    );
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '');
    const cursor = w.run(
      [REVISION(), LEDGER()],
      'cat "$(ledger_file github).cursor"'
    );
    assert.equal(cursor.stdout.trim(), '4');
  });

  it('fails, keeping its cursor, when an issue cannot be read to decide on it', () => {
    const w = walker();
    w.walk(3); // the cursor is the page of #4 and #3
    const out = w.run(
      [REVISION(), LEDGER(), recipe('REFERENCE.md', 'walk'), PAGES],
      `take() { case $1 in *4*) ;; *) return 2 ;; esac; }; walk_inbox github 5`
    );
    assert.equal(out.status, 1);
    assert.equal(out.stdout, '{"number":4}\n');
    const cursor = w.run(
      [REVISION(), LEDGER()],
      'cat "$(ledger_file github).cursor"'
    );
    assert.equal(cursor.stdout.trim(), '4');
  });

  it('fails on a page that is not one, never reading it as the last page', () => {
    for (const body of ['', 'not json', '{"issues":[]}', '{"next":null}']) {
      const out = repo().run(
        [REVISION(), LEDGER(), recipe('REFERENCE.md', 'walk')],
        'inbox_page() { printf "%s" "$1"; }; take() { :; }; walk_inbox github 5'.replace(
          '"$1"',
          `'${body}'`
        )
      );
      assert.equal(out.status, 1, `page ${JSON.stringify(body)}`);
    }
  });

  it('completes on a successful page with no issues', () => {
    const out = repo().run(
      [REVISION(), LEDGER(), recipe('REFERENCE.md', 'walk')],
      `inbox_page() { printf '{"next":null,"issues":[]}'; }; take() { :; }; walk_inbox github 5`
    );
    assert.equal(out.status, 0);
    assert.equal(out.stdout, '');
  });

  it('starts from the newest page when the saved cursor is no longer accepted', () => {
    const w = walker();
    w.run(
      [REVISION(), LEDGER()],
      'mkdir -p "$(dirname "$(ledger_file github)")" && echo stale > "$(ledger_file github).cursor"'
    );
    assert.deepEqual(w.walk(1), { status: 4, taken: [6] });
  });
});

describe('the GitHub inbox page carries the cursor, the lifecycle filter and the anchor', () => {
  it('excludes enabled lifecycle states only, even when approval is disabled', () => {
    const r = repo();
    writeFileSync(
      join(r.dir, '.tituskirch-skills.json'),
      JSON.stringify({
        issue: { tracker: 'github' },
        work: { labels: { approved: false, repo: 'project' } }
      })
    );
    r.commit('chore: disable approval');
    const out = r.run(
      [],
      `skill=$1
${recipe('REFERENCE.md', 'inbox-config')}
printf '%s' "$lifecycle"`,
      [SKILL]
    );
    assert.equal(out.status, 0, out.stderr);
    const labels: string[] = JSON.parse(out.stdout);
    assert.ok(labels.includes('ai: implementing'));
    for (const name of [
      'ai: approved',
      'needs triage',
      'ai: hold',
      'project'
    ]) {
      assert.ok(!labels.includes(name));
    }
  });

  // A stand-in for gh: records its arguments and prints what --jq would have left.
  const GH = `gh() { printf '%s\\n' "$@" > gh-args; cat page.json; }`;
  const page = (
    cursor: string,
    lifecycle = ['ai: approved', 'ai: implementing'],
    inLoop = 'ai: approved'
  ) => {
    const r = repo();
    writeFileSync(
      join(r.dir, 'page.json'),
      JSON.stringify({
        pageInfo: { hasNextPage: true, endCursor: 'Y3Vyc29yOnYy' },
        nodes: [
          {
            number: 9,
            title: 'Fix A',
            body: 'Same body.',
            createdAt: '2026-12-01T00:00:00Z',
            lastEditedAt: null,
            author: { login: 'someone' },
            labels: { nodes: [{ name: 'needs triage' }] },
            userContentEdits: { totalCount: 0 },
            timelineItems: {
              totalCount: 2,
              nodes: [{ createdAt: '2026-12-02T00:00:00Z' }]
            }
          },
          {
            number: 8,
            title: 'In the loop',
            body: '',
            createdAt: '2026-11-30T00:00:00Z',
            lastEditedAt: null,
            author: { login: 'someone' },
            labels: { nodes: [{ name: inLoop }] },
            userContentEdits: { totalCount: 0 },
            timelineItems: { totalCount: 0, nodes: [] }
          }
        ]
      })
    );
    const out = r.run(
      [recipe('trackers/github.md', 'inbox-page'), GH],
      'inbox_page "$1"',
      [cursor],
      {
        lifecycle: JSON.stringify(lifecycle),
        host: 'ghe.example.test',
        repository: 'verified/inbox',
        GH_REPO: 'github.com/other/default',
        GH_HOST: 'github.com'
      }
    );
    assert.equal(out.status, 0, out.stderr);
    const args = readFileSync(join(r.dir, 'gh-args'), 'utf8').split('\n');
    return { result: JSON.parse(out.stdout), args };
  };

  it('opens the newest page without a cursor and the next one after it', () => {
    assert.ok(!page('').args.some((a) => a.startsWith('after=')));
    assert.ok(page('Y3Vyc29yOnYy').args.includes('after=Y3Vyc29yOnYy'));
    assert.equal(page('').result.next, 'Y3Vyc29yOnYy');
  });

  it('pins the inbox read even with conflicting CLI defaults', () => {
    const { args } = page('');
    assert.equal(args[args.indexOf('--hostname') + 1], 'ghe.example.test');
    assert.ok(args.includes('o=verified'));
    assert.ok(args.includes('r=inbox'));
  });

  it('leaves out issues in the lifecycle and anchors the rest to their edit record', () => {
    const { issues } = page('').result;
    assert.deepEqual(
      issues.map((i: { number: number }) => i.number),
      [9]
    );
    assert.equal(issues[0].anchor, 'body:0@none;title:2@2026-12-02T00:00:00Z');
  });

  it('compares the labels without case, as GitHub does, and nothing but whole names', () => {
    const left = (lifecycle: string[]) =>
      page('', lifecycle).result.issues.map(
        (i: { number: number }) => i.number
      );
    assert.deepEqual(left(['AI: Refining', 'AI: Approved']), [9]);
    assert.deepEqual(left(['ai: refining', 'Needs Triage']), [8]);
    assert.deepEqual(left(['approved', 'ai: .*', 'triage']), [9, 8]);
  });

  it('excludes every shared lifecycle state, including both refinement states, while keeping triage', () => {
    const intake = spawnSync(
      'sh',
      [join(ROOT, 'scripts/work-loop.sh'), 'mappings'],
      { cwd: ROOT, encoding: 'utf8' }
    );
    assert.equal(intake.status, 0, intake.stderr);
    const lifecycle = Object.values<string>(JSON.parse(intake.stdout).states);
    for (const state of [
      'ai: refining',
      'ai: awaiting approval',
      'ai: approved',
      'ai: implementing',
      'ai: awaiting review',
      'ai: reviewing',
      'ai: changes requested',
      'ai: escalated',
      'ai: blocked',
      'ai: accepted'
    ]) {
      const { issues } = page('', lifecycle, state).result;
      assert.deepEqual(
        issues.map((i: { number: number }) => i.number),
        [9],
        state
      );
    }
  });
});

describe('a failed GitHub page read is a failure, not an empty page', () => {
  const run = (gh: string) =>
    repo().run(
      [recipe('trackers/github.md', 'inbox-page'), gh],
      'inbox_page ""',
      [],
      {
        lifecycle: '[]'
      }
    );

  it('returns non-zero when gh fails with no output', () => {
    const out = run(`gh() { echo 'HTTP 502' >&2; return 1; }`);
    assert.notEqual(out.status, 0);
    assert.equal(out.stdout, '');
  });

  it('returns non-zero when gh prints something that is not a page', () => {
    for (const body of ['', 'null', '{"message":"Bad credentials"}']) {
      const out = run(`gh() { printf '%s' '${body}'; }`);
      assert.notEqual(out.status, 0, `gh printed ${JSON.stringify(body)}`);
    }
  });

  it('passes a successful page with zero issues', () => {
    const out = run(
      `gh() { printf '%s' '{"pageInfo":{"hasNextPage":false,"endCursor":null},"nodes":[]}'; }`
    );
    assert.equal(out.status, 0, out.stderr);
    assert.deepEqual(JSON.parse(out.stdout), { next: null, issues: [] });
  });
});

describe('the GitLab anchor and notes are read over every page', () => {
  const note = (id: number, body: string, system: boolean, at: string) => ({
    id,
    body,
    system,
    created_at: at,
    author: { id: 7, username: 'someone' }
  });
  // Twenty earlier notes, then a retitle and its reversal on the second page.
  const PAGE1 = Array.from({ length: 20 }, (_, i) =>
    note(
      i + 1,
      `comment ${i + 1}`,
      false,
      `2026-12-01T00:00:${String(i).padStart(2, '0')}Z`
    )
  );
  const PAGE2 = [
    note(21, 'changed title from **A** to **B**', true, '2026-12-02T00:00:00Z'),
    note(22, 'changed title from **B** to **A**', true, '2026-12-02T01:00:00Z'),
    note(23, 'changed the description', true, '2026-12-02T02:00:00Z')
  ];
  const run = (glab: string, script: string) => {
    const r = repo();
    writeFileSync(join(r.dir, 'p1.json'), JSON.stringify(PAGE1));
    writeFileSync(join(r.dir, 'p2.json'), JSON.stringify(PAGE2));
    return r.run([recipe('trackers/gitlab.md', 'gitlab-notes'), glab], script);
  };
  /** glab with these two pages: the one a call names, or both in a row as `--paginate` has them. */
  const paged = (second: string, first = 'cat p1.json') =>
    `glab() { case $2 in *'&page=1') ${first} ;; *'&page=2') ${second} ;; *'&page='*) echo '[]' ;; *) ${first}; ${second} ;; esac; }`;
  const PAGED = paged('cat p2.json');

  it('reads every page of notes, not the first twenty', () => {
    const out = run(PAGED, 'issue_notes 5 | jq length');
    assert.equal(out.status, 0, out.stderr);
    assert.equal(out.stdout.trim(), '23');
  });

  it('counts a retitle and its reversal beyond the twentieth note', () => {
    const out = run(PAGED, 'notes_anchor 5');
    assert.equal(out.status, 0, out.stderr);
    assert.equal(
      out.stdout.trim(),
      'title:2@2026-12-02T01:00:00Z;body:1@2026-12-02T02:00:00Z'
    );
  });

  it('names no edit for an issue nobody edited', () => {
    const out = run(paged("echo '[]'"), 'notes_anchor 5');
    assert.equal(out.stdout.trim(), 'title:0@none;body:0@none');
  });

  it('is unknown, and the notes read fails, where a page cannot be read', () => {
    for (const glab of [
      paged(`echo 'HTTP 500' >&2; return 1`),
      paged(`printf '{"message":"500"}'`),
      paged(':'), // a blank page, which `--paginate` passes over
      paged("echo '[]'", ':'),
      `glab() { return 1; }`
    ]) {
      assert.equal(run(glab, 'notes_anchor 5').stdout.trim(), 'unknown', glab);
      assert.notEqual(run(glab, 'issue_notes 5').status, 0, glab);
      assert.equal(run(glab, 'notes_editors 5').stdout.trim(), 'unknown', glab);
    }
  });
});

describe('the GitLab anchor and editors read the notes in the forms the API returns', () => {
  // The bodies GitLab stores and the REST API returns: a retitle is HTML with a leading <p>
  // and the titles in idiff spans (SystemNotes::IssuablesService#change_title), a checklist
  // toggle is a task-status note, not "changed the description" (#change_task_status).
  const idiff = (from: string, to: string) =>
    `<p>changed title from <code class="idiff">${from}</code> to <code class="idiff">${to}</code></p>`;
  const note = (id: number, body: string, at: string, author = 7) => ({
    id,
    body,
    system: true,
    created_at: at,
    author: { id: author, username: `user${author}` }
  });
  const NOTES = [
    note(1, 'added ~1 label', '2026-12-01T00:00:00Z', 9),
    note(
      2,
      idiff(
        'Fix <span class="idiff left right deletion">A</span>',
        'Fix <span class="idiff left right addition">B</span>'
      ),
      '2026-12-02T00:00:00Z',
      7
    ),
    note(3, idiff('Fix B', 'Fix A'), '2026-12-02T01:00:00Z', 7),
    note(
      4,
      'marked the checklist item **ship it** as completed',
      '2026-12-02T02:00:00Z',
      8
    ),
    note(
      5,
      'marked the checklist item **ship it** as incomplete',
      '2026-12-02T03:00:00Z',
      8
    ),
    note(
      6,
      'marked the task table item **row** as completed',
      '2026-12-02T04:00:00Z',
      10
    ),
    note(7, 'mentioned in issue #4', '2026-12-02T05:00:00Z', 11)
  ];
  const run = (notes: unknown[], script: string) => {
    const r = repo();
    writeFileSync(join(r.dir, 'notes.json'), JSON.stringify(notes));
    return r.run(
      [
        recipe('trackers/gitlab.md', 'gitlab-notes'),
        `glab() { case $2 in *'&page=1') cat notes.json ;; *) echo '[]' ;; esac; }`
      ],
      script
    );
  };

  it('counts an HTML retitle and its reversal, and a checklist toggle and its reversal', () => {
    const out = run(NOTES, 'notes_anchor 5');
    assert.equal(out.status, 0, out.stderr);
    assert.equal(
      out.stdout.trim(),
      'title:2@2026-12-02T01:00:00Z;body:3@2026-12-02T04:00:00Z'
    );
  });

  it('gives a retitle undone, or a checkbox toggled back, a revision of its own', () => {
    const untouched = run([NOTES[0]], 'notes_anchor 5').stdout.trim();
    assert.equal(untouched, 'title:0@none;body:0@none');
    for (const pair of [NOTES.slice(1, 3), NOTES.slice(3, 5)]) {
      assert.notEqual(
        run([NOTES[0], ...pair], 'notes_anchor 5').stdout.trim(),
        untouched
      );
    }
  });

  it('still reads the Markdown forms older GitLab versions wrote', () => {
    const out = run(
      [
        note(1, 'changed title from **A** to **B**', '2026-12-02T00:00:00Z'),
        note(2, 'changed the description', '2026-12-02T01:00:00Z'),
        note(
          3,
          'marked the task **ship it** as completed',
          '2026-12-02T02:00:00Z'
        )
      ],
      'notes_anchor 5'
    );
    assert.equal(
      out.stdout.trim(),
      'title:1@2026-12-02T00:00:00Z;body:2@2026-12-02T02:00:00Z'
    );
  });

  it('names everyone who changed the title, the description or a checklist item', () => {
    const out = run(
      [
        ...NOTES,
        note(8, 'changed the description', '2026-12-02T06:00:00Z', 12)
      ],
      'notes_editors 5'
    );
    assert.equal(out.status, 0, out.stderr);
    assert.deepEqual(
      JSON.parse(out.stdout).map((u: { id: number }) => u.id),
      [7, 8, 10, 12]
    );
  });

  it('names no editor where only label and mention notes were written', () => {
    const out = run([NOTES[0], NOTES[6]], 'notes_editors 5');
    assert.deepEqual(JSON.parse(out.stdout), []);
  });
});
