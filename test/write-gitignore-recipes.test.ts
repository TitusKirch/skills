// The backup and the two snapshots `write-gitignore` prints, run as printed.
//
// Both used to live at one path per clone, so a migration in a second worktree overwrote
// the first one's backup. The tracked-file snapshot handed NUL-separated paths to a reader
// of lines and came out empty whatever the rules said. The ignored-file snapshot folded a
// wholly ignored directory into one line, so the file a migration un-ignored in it was in
// neither side of the diff. Migration was sent to `add`, which refuses a file without a region,
// and then to `init` before either snapshot, which left nothing to compare with.

import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { after, describe, it } from 'node:test';
import { ROOT } from './helpers.ts';

const reference = readFileSync(
  join(ROOT, 'skills/repo/write-gitignore/REFERENCE.md'),
  'utf8'
);
const recipe = (name: string) => {
  const from = reference.indexOf(`# ${name}:begin`);
  const to = reference.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return reference.slice(from, to);
};

it('a migration is written by init, which takes a file without a region', () => {
  const skill = readFileSync(
    join(ROOT, 'skills/repo/write-gitignore/SKILL.md'),
    'utf8'
  );
  const step = skill.slice(
    skill.indexOf('### 6. Apply'),
    skill.indexOf('### 7. Verify')
  );
  const migration = /^- \*\*Migration\*\*: .*$/m.exec(step)?.[0];
  assert.ok(migration, 'step 6 has no instruction for migrate mode');
  assert.deepEqual(migration.match(/`gitignore-sync [^`]+`/g), [
    '`gitignore-sync init --stacks=<list>`'
  ]);
  assert.match(
    migration,
    /after step 7's backup and its `when=before` snapshots, `gitignore-sync init /
  );
});

// Without a terminal a bare `init` takes its own detection and writes, and no one is asked.
it('an adoption is written with the set a human confirmed', () => {
  const skill = readFileSync(
    join(ROOT, 'skills/repo/write-gitignore/SKILL.md'),
    'utf8'
  );
  const adoption = /^- \*\*Adoption\*\*: .*$/m.exec(skill)?.[0];
  assert.ok(adoption, 'step 6 has no instruction for adopt mode');
  assert.deepEqual(adoption.match(/`gitignore-sync [^`]+`/g), [
    '`gitignore-sync init --stacks=<list>`',
    '`gitignore-sync init --dry-run`'
  ]);
});

const base = mkdtempSync(join(tmpdir(), 'write-gitignore-'));
after(() => rmSync(base, { recursive: true, force: true }));

const sh = (cwd: string, script: string, env: Record<string, string> = {}) =>
  spawnSync('sh', ['-c', script], {
    cwd,
    encoding: 'utf8',
    env: { ...process.env, GIT_CONFIG_GLOBAL: '/dev/null', ...env }
  });

/** A repository with one commit holding `files`. */
function repo(name: string, files: string[]): string {
  const dir = join(base, name);
  const made = spawnSync('git', ['init', '-q', '-b', 'main', dir]);
  assert.equal(made.status, 0);
  for (const file of files) writeFileSync(join(dir, file), 'x\n');
  const commit = sh(
    dir,
    'git add -A && git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -qm init'
  );
  assert.equal(commit.status, 0, commit.stderr);
  return dir;
}

const backup = (cwd: string) => {
  const run = sh(cwd, recipe('behaviour-backup'));
  assert.equal(run.status, 0, run.stderr);
  return run.stdout.trim();
};
const snapshot = (cwd: string, run: string, when: string) =>
  sh(cwd, recipe('behaviour-snapshot'), { run, when });

describe('the backup a migration is restored from', () => {
  it('belongs to one migration, also where two worktrees migrate at once', () => {
    const first = repo('first', ['a']);
    const second = join(base, 'second');
    assert.equal(sh(first, `git worktree add -q '${second}'`).status, 0);
    writeFileSync(join(first, '.gitignore'), 'first-only\n');
    writeFileSync(join(second, '.gitignore'), 'second-only\n');

    const a = backup(first);
    const b = backup(second);
    assert.notEqual(a, b);
    assert.equal(
      readFileSync(join(a, 'gitignore.before'), 'utf8'),
      'first-only\n'
    );
    assert.equal(
      readFileSync(join(b, 'gitignore.before'), 'utf8'),
      'second-only\n'
    );
  });
});

describe('the ignored-file snapshot', () => {
  it('names the file that a removed smothering rule un-ignores, and no other', () => {
    const dir = repo('smothered', ['alpha']);
    mkdirSync(join(dir, '.vscode'));
    for (const name of ['extensions.json', 'local.json'])
      writeFileSync(join(dir, '.vscode', name), '{}\n');
    const rules = '.vscode/*\n!.vscode/extensions.json\n';
    writeFileSync(join(dir, '.gitignore'), `${rules}.vscode\n`);
    const run = backup(dir);
    assert.equal(snapshot(dir, run, 'before').status, 0);
    writeFileSync(join(dir, '.gitignore'), rules);
    assert.equal(snapshot(dir, run, 'after').status, 0);

    const ignored = (when: string) =>
      readFileSync(join(run, `ignored.${when}`), 'utf8');
    assert.equal(
      ignored('before'),
      '.vscode/extensions.json\n.vscode/local.json\n'
    );
    assert.equal(ignored('after'), '.vscode/local.json\n');
  });
});

describe('the tracked-file snapshot', () => {
  it('names a tracked file a new rule covers, with the rule', () => {
    const dir = repo('tracked', ['alpha', 'tracked.log', 'kept.log', 'ä b']);
    writeFileSync(join(dir, '.gitignore'), '');
    const run = backup(dir);
    assert.equal(snapshot(dir, run, 'before').status, 0);
    assert.equal(readFileSync(join(run, 'tracked.before'), 'utf8'), '');

    writeFileSync(join(dir, '.gitignore'), '*.log\n!kept.log\nä b\n');
    assert.equal(snapshot(dir, run, 'after').status, 0);
    assert.equal(
      readFileSync(join(run, 'tracked.after'), 'utf8'),
      'tracked.log\t.gitignore: *.log\nä b\t.gitignore: ä b\n'
    );
  });

  it('stops where git cannot read the repository', () => {
    const dir = repo('broken', ['alpha']);
    writeFileSync(join(dir, '.gitignore'), '');
    const run = backup(dir);
    writeFileSync(join(dir, '.git', 'index'), 'not an index');
    assert.notEqual(snapshot(dir, run, 'before').status, 0);
  });
});
