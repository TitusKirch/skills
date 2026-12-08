// The recipes `write-agent-instructions` prints, run as printed.
//
// Two of them decide what a run sees before it plans anything. The inventory used to miss a
// tracked `AGENTS.override.md`, a local file nobody ignored, a rule in a nested folder and a
// `CLAUDE.md` above the repo, and it gave an untracked `CLAUDE.md` no status at all — so a
// plan offered to delete a file git could not bring back. The status scan missed the
// examples of its own table and reported two real rules. Both are cut out of the reference
// here and held to the cases they got wrong.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/docs/write-agent-instructions/REFERENCE.md'),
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

describe('the inventory names every instruction file with what git knows about it', () => {
  // A parent directory that holds a CLAUDE.md of its own, and the repo inside it.
  const parent = mkdtempSync(join(tmpdir(), 'inventory-'));
  dirs.push(parent);
  const repo = join(parent, 'repo');
  const write = (path: string, body = 'rule\n') => {
    mkdirSync(dirname(join(repo, path)), { recursive: true });
    writeFileSync(join(repo, path), body);
  };
  const git = (...args: string[]) =>
    spawnSync('git', args, { cwd: repo, encoding: 'utf8' });
  writeFileSync(join(parent, 'CLAUDE.md'), 'above the repo\n');
  mkdirSync(repo);
  git('init', '-q', '-b', 'main');
  git('config', 'user.name', 't');
  git('config', 'user.email', 't@example.invalid');
  // What is committed.
  write('AGENTS.md');
  write('AGENTS.override.md', 'the override somebody committed\n');
  write('.cursor/rules/api/routes.mdc', '---\nglobs: src/api/**\n---\nrule\n');
  write('.clinerules/style.md');
  write('.rules');
  write('AGENT.md');
  write('.github/copilot-instructions.md');
  write('packages/a/CLAUDE.md');
  write('packages/b/AGENTS.md');
  write('.gitignore', 'packages/a/CLAUDE.local.md\n');
  symlinkSync('AGENTS.md', join(repo, 'GEMINI.md'));
  git('add', '-A');
  git('commit', '-qm', 'init');
  // What is in no commit: one file nobody ignored, one that is ignored, one never added.
  write('CLAUDE.local.md', 'mine\n');
  write('packages/a/CLAUDE.local.md', 'mine too\n');
  write('CLAUDE.md', 'private notes: my token lives in ~/.secrets\n');
  // What the index names and git still cannot give back: added to read its diff, staged, edited.
  write('packages/c/CLAUDE.md', 'never committed\n');
  git('add', '-N', 'packages/c/CLAUDE.md');
  write('packages/d/CLAUDE.md', 'staged only\n');
  git('add', 'packages/d/CLAUDE.md');
  write('packages/a/CLAUDE.md', 'rule\nand one more\n');

  // The recipe is four commands; each is run by itself, as the skill runs them.
  const commands = recipe('instruction-inventory')
    .replaceAll('\\\n', ' ')
    .split('\n')
    .filter((line) => line.startsWith('git '));
  const listing = (flag: string, from = '.') => {
    const command = commands.find((line) => line.includes(flag));
    assert.ok(command, `no listing with ${flag}`);
    const out = spawnSync('sh', ['-c', command], {
      cwd: join(repo, from),
      encoding: 'utf8'
    });
    assert.equal(out.status, 0, out.stderr);
    return out.stdout.split('\n').filter(Boolean);
  };
  // `--stage` prints "<mode> <object> <stage>\t<path>".
  const tracked = new Map(
    listing('--cached').map((line) => {
      const [meta, path] = line.split('\t');
      return [path as string, (meta as string).split(' ')[0] as string];
    })
  );
  const untracked = listing('--others --exclude-standard');
  const ignored = listing('--ignored');

  it('is four single git calls and nothing else', () => {
    assert.equal(commands.length, 4);
    for (const command of commands) assert.doesNotMatch(command, /[;&|`$]/);
  });

  it('a committed override is tracked — it is the file Codex reads instead of AGENTS.md, for everyone', () => {
    assert.equal(tracked.get('AGENTS.override.md'), '100644');
  });

  it('a local file nobody ignored is found, and is untracked', () => {
    assert.ok(untracked.includes('CLAUDE.local.md'));
    assert.ok(!tracked.has('CLAUDE.local.md'));
  });

  it('an ignored local file is found too, as ignored', () => {
    assert.deepEqual(ignored, ['packages/a/CLAUDE.local.md']);
  });

  it('a CLAUDE.md nobody committed stands apart from the tracked files', () => {
    assert.ok(untracked.includes('CLAUDE.md'));
    assert.ok(!tracked.has('CLAUDE.md'));
    assert.ok(tracked.has('packages/a/CLAUDE.md'));
  });

  it('a tracked file whose text no commit holds is named with its status', () => {
    assert.deepEqual(listing('git status').toSorted(), [
      ' A packages/c/CLAUDE.md',
      ' M packages/a/CLAUDE.md',
      'A  packages/d/CLAUDE.md'
    ]);
  });

  it('a rule in a nested folder, a rules directory and the names of other clients are listed', () => {
    for (const path of [
      '.cursor/rules/api/routes.mdc',
      '.clinerules/style.md',
      '.rules',
      'AGENT.md',
      '.github/copilot-instructions.md',
      'packages/b/AGENTS.md'
    ])
      assert.ok(tracked.has(path), `${path} is not listed as tracked`);
  });

  it('a link is told from a file by its mode', () => {
    assert.equal(tracked.get('GEMINI.md'), '120000');
    assert.equal(tracked.get('AGENTS.md'), '100644');
  });

  it('the directory it starts in changes nothing', () => {
    for (const flag of [
      '--cached',
      '--others --exclude-standard',
      '--ignored',
      'git status'
    ])
      assert.deepEqual(listing(flag, 'packages/b'), listing(flag), flag);
  });

  it('nothing is listed twice and nothing else is listed', () => {
    const all = [...tracked.keys(), ...untracked, ...ignored];
    assert.equal(new Set(all).size, all.length);
    assert.equal(all.length, 15);
  });
});

describe('the status scan knows the wording of its own table', () => {
  const dir = mkdtempSync(join(tmpdir(), 'status-scan-'));
  dirs.push(dir);
  const hits = (text: string) => {
    writeFileSync(join(dir, 'AGENTS.md'), `${text}\n`);
    const out = spawnSync('sh', ['-c', recipe('status-scan')], {
      cwd: dir,
      encoding: 'utf8'
    });
    return out.stdout.trim();
  };

  it('every example of an open item or a status note is a candidate', () => {
    for (const sentence of [
      'TODO: wire up the importer',
      'FIXME before release',
      'Next steps: move the queue',
      '- [ ] document the hook',
      'See the roadmap for the rest.',
      'A v2 API is planned.',
      'Coming soon: a CLI.',
      'This is not final yet.',
      'Work in progress.',
      'The project is at an early stage.',
      'The cache layer is experimental.',
      'This layout may change.',
      'Use the old client for now.',
      'The payments module is migrating to the SDK.',
      'We recently moved to pnpm.',
      'Das Projekt ist noch nicht final.',
      'Die Schnittstelle ist vorläufig.',
      'Ein Export ist geplant.',
      'Der Importer ist in Arbeit.',
      'Das Format kann sich noch ändern.',
      'Das Zahlungsmodul wird gerade migriert.'
    ])
      assert.notEqual(hits(sentence), '', `not found: ${sentence}`);
  });

  it('a rule that only shares a word with a status note is not', () => {
    for (const sentence of [
      'Use the currently checked-out branch as the base.',
      'Temporary files go in `tmp/`, which is ignored.',
      'Run `pnpm verify` before every push.',
      'Never edit `dist/` — run `scripts/build.sh`.',
      'Temporäre Dateien gehören nach `tmp/`.'
    ])
      assert.equal(hits(sentence), '', `reported as a candidate: ${sentence}`);
  });
});

describe('a planned file is measured without being written', () => {
  it('the word count of a text comes from the text', () => {
    const out = spawnSync(
      'sh',
      [
        '-c',
        "wc -w <<'DRAFT'\n# AGENTS.md\n\nRun `make check` before every push.\nDRAFT"
      ],
      {
        encoding: 'utf8'
      }
    );
    assert.equal(out.stdout.trim(), '8');
  });
});

// A relative import resolves from the file that holds it, so `@AGENTS.md` in `.claude/`
// named a file nobody has, and the session lost the rules.
describe('the pointer line kept in .claude/CLAUDE.md', () => {
  const skill = readFileSync(
    join(ROOT, 'skills/docs/write-agent-instructions/SKILL.md'),
    'utf8'
  );
  for (const [name, text, printed] of [
    ['SKILL.md', skill, /\(in `\.claude\/`: `@([^`]+)`\)/],
    ['REFERENCE.md', reference, /`@([^`]+)` in `\.claude\/CLAUDE\.md`/]
  ] as const)
    it(`reaches the root file, ${name}`, () => {
      const target = printed.exec(text)?.[1];
      assert.ok(target, 'no pointer is printed for .claude/CLAUDE.md');
      assert.equal(join('.claude', target), 'AGENTS.md');
    });
});
