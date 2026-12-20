// The template fetch and the marker check `sync-template` prints, run as printed.
//
// A failed fetch used to fall through to the cached tags and exit 0, so a stale cache read
// as the template's current state. The marker check looked for three of the four lines
// `git merge-file --diff3` writes, so a lone separator let the tag advance. The merge of a
// nested file had no directory to write to, and its exit status read as two conflicts.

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
  join(ROOT, 'skills/repo/sync-template/REFERENCE.md'),
  'utf8'
);
const recipe = (name: string) => {
  const from = reference.indexOf(`# ${name}:begin`);
  const to = reference.indexOf(`# ${name}:end`);
  assert.ok(from !== -1 && to > from, `the ${name} recipe lost its markers`);
  return reference.slice(from, to);
};

const base = mkdtempSync(join(tmpdir(), 'sync-template-'));
after(() => rmSync(base, { recursive: true, force: true }));

const sh = (cwd: string, script: string, env: Record<string, string> = {}) =>
  spawnSync('sh', ['-c', script], {
    cwd,
    encoding: 'utf8',
    env: {
      ...process.env,
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_ALLOW_PROTOCOL: 'file',
      ...env
    }
  });

describe('fetching the template', () => {
  const template = join(base, 'template');
  const repo = join(base, 'repo');
  const made = sh(
    base,
    `git init -q -b main template && git init -q -b main repo &&
     git -C template -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false commit -q --allow-empty -m init &&
     git -C template tag v1.0.0`
  );
  assert.equal(made.status, 0, made.stderr);

  /** The recipe as printed, with the template's address swapped for a local path. */
  const fetch = (url: string) => {
    const printed = recipe('template-fetch');
    const local = printed.replace(/^url=.*$/m, `url='${url}'`);
    assert.notEqual(local, printed);
    return sh(repo, local, { base: 'v1.0.0' });
  };

  it('stops where the template cannot be cloned', () => {
    const run = fetch(join(base, 'missing'));
    assert.equal(run.status, 1);
    assert.equal(run.stdout, 'stop: cannot clone the template\n');
  });

  it('lists the tags, and stops instead of listing a stale cache', () => {
    const fresh = fetch(template);
    assert.equal(fresh.status, 0, fresh.stderr);
    assert.match(fresh.stdout, /^v1\.0\.0\n/);

    const stale = fetch(join(base, 'missing'));
    assert.equal(stale.status, 1);
    assert.equal(stale.stdout, 'stop: cannot fetch the template\n');
  });
});

it('holds a skip across a partial retry until the upstream item changes', () => {
  const template = mkdtempSync(join(base, 'skip-'));
  const git = (args: string) => {
    const result = sh(
      template,
      `git -c user.name=t -c user.email=t@example.invalid -c commit.gpgsign=false ${args}`
    );
    assert.equal(result.status, 0, result.stderr);
  };
  git('init -q -b main');
  for (const [tag, item, other] of [
    ['v1.0.0', 'old', 'old'],
    ['v1.1.0', 'skipped', 'old'],
    ['v1.2.0', 'skipped', 'changed'],
    ['v1.3.0', 'later', 'changed']
  ] as const) {
    writeFileSync(join(template, 'renovate.json'), item);
    writeFileSync(join(template, 'other'), other);
    git('add .');
    git(`commit -qm ${tag}`);
    git(`tag ${tag}`);
  }
  const skip = recipe('held-skip');
  for (const [baseline, target, status] of [
    ['v1.0.0', 'v1.1.0', 0],
    ['v1.0.0', 'v1.2.0', 0],
    ['v1.0.0', 'v1.3.0', 1],
    ['v1.2.0', 'v1.3.0', 1]
  ] as const) {
    const result = sh(template, `${skip}\nheld_skip "$revision" "$new"`, {
      cache: template,
      base: baseline,
      revision: 'v1.1.0',
      target,
      new: 'renovate.json'
    });
    assert.equal(
      result.status,
      status,
      `${baseline} → ${target}: ${result.stderr}`
    );
  }
});

// Step 4 printed a merge of its own, which lacked the directory a nested file needs.
it('the merge is printed once, in the reference', () => {
  const skill = readFileSync(
    join(ROOT, 'skills/repo/sync-template/SKILL.md'),
    'utf8'
  );
  assert.doesNotMatch(skill, /^git merge-file /m);
  assert.match(
    skill,
    /`git merge-file` recipe of \[The change set\]\(REFERENCE\.md#the-change-set\)/
  );
});

describe('a conflict marker left in a written file', () => {
  const merge =
    /^(?:mkdir .*\n)?git merge-file [^>]*> "\$run\/merged\/\$new"$/m.exec(
      reference
    )?.[0];
  const parent = /^parent\(\) \{[^]*?^\}$/m.exec(reference)?.[0];
  assert.ok(merge && parent, 'the merge or the parent check is gone');

  /** The printed merge of three versions of one file. */
  const merged = (
    local: string,
    old: string,
    target: string,
    path = 'a.md'
  ) => {
    const run = mkdtempSync(join(base, 'merge-'));
    for (const [side, text] of Object.entries({ local, base: old, target })) {
      mkdirSync(dirname(join(run, side, path)), { recursive: true });
      writeFileSync(join(run, side, path), text);
    }
    mkdirSync(join(run, 'merged'));
    const { status } = sh(run, merge, {
      run,
      base: 'v1.0.0',
      target: 'v1.1.0',
      local: join(run, 'local', path),
      old: path,
      new: path
    });
    return { status, text: readFileSync(join(run, 'merged', path), 'utf8') };
  };
  const check = (dir: string) =>
    sh(dir, `${parent}\n${recipe('marker-check')}`, { new: 'a.md' }).stdout;
  const written = (text: string) => {
    const dir = mkdtempSync(join(base, 'written-'));
    writeFileSync(join(dir, 'a.md'), text);
    return dir;
  };

  for (const [name, end] of [
    ['LF', '\n'],
    ['CRLF', '\r\n']
  ] as const)
    it(`finds each line of a real conflict on its own, ${name}`, () => {
      const title = (text: string) => `${text}${end}=======${end}`;
      const { status, text } = merged(
        title('Ours'),
        title('Old'),
        title('Theirs')
      );
      assert.equal(status, 1);
      const own = /^(Ours|Old|Theirs|=======)?\r?$/;
      const markers = text.split('\n').filter((line) => !own.test(line));
      assert.equal(markers.length, 4);
      // The human kept their own heading and overlooked one line.
      // What an older sync left behind, in git's usual length.
      for (const marker of [...markers, '<<<<<<< repo', '>>>>>>> v1.0.0'])
        assert.equal(
          check(written(`${title('Ours')}${marker}\n`)),
          'marker left: a.md\n',
          marker.slice(90)
        );
      assert.equal(check(written(title('Ours'))), '');
    });

  it('merges the first file of a nested directory', () => {
    const { status, text } = merged(
      'ours\nb\nc\nd\n',
      'a\nb\nc\nd\n',
      'a\nb\nc\ntheirs\n',
      '.github/workflows/ci.yml'
    );
    assert.equal(status, 0);
    assert.equal(text, 'ours\nb\nc\ntheirs\n');
  });

  it('leaves a clean merge alone that keeps an underline of each side', () => {
    const body = 'a\nb\nc\nd\ne\n';
    const { status, text } = merged(
      `Ours\n=======\n${body}`,
      body,
      `${body}Theirs\n=======\n`
    );
    assert.equal(status, 0);
    assert.equal(text.match(/^=======$/gm)?.length, 2);
    assert.equal(check(written(text)), '');
  });

  it('reads nothing through a link, the file itself or a parent of it', () => {
    const { text } = merged('a\n', 'b\n', 'c\n');
    const shared = written(text);
    const dir = mkdtempSync(join(base, 'linked-'));
    symlinkSync(join(shared, 'a.md'), join(dir, 'a.md'));
    symlinkSync(shared, join(dir, 'sub'));
    assert.equal(check(dir), '');
    const script = `${parent}\n${recipe('marker-check')}`;
    assert.equal(sh(dir, script, { new: 'sub/a.md' }).stdout, '');
  });
});
