// What a user installs is what the README's installer copies, not what `skills:link`
// links — and the installer copies a skill folder whole, evals/ included.
//
// One inventory judges an installation, whoever made it: every skill once, by name, with its
// entry point, every file that entry point and its reference link to, its scripts still
// executable, no second SKILL.md below a skill's root, and no manifest anywhere in it — a
// `package.json` under an installed skill is something a dependency bot opens pull requests
// for. The inventory runs three times: on a copy of the skill folders as the installer
// would make it, on that copy broken on purpose, and on what the real installer lands where
// it is on PATH (`skills`, the skills.sh CLI). CI does not install the CLI, so there the
// third is skipped and says so; the first two always run.

import { test, describe, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import {
  cpSync,
  existsSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  realpathSync,
  rmSync,
  statSync
} from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, relative } from 'node:path';
import { ROOT } from './helpers.ts';
import { discoverSkills, paths } from '../scripts/gen-skills.ts';
import { documentNames } from '../scripts/skill-dependencies.ts';

function walk(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((e) => {
    const p = join(dir, e.name);
    return e.isDirectory() ? walk(p) : [p];
  });
}

const nestedSkillMd = (root: string) =>
  walk(root)
    .map((f) => relative(root, f))
    .filter((f) => f.endsWith('SKILL.md') && f !== 'SKILL.md');

/** A file a package manager, a build tool or a forge treats as "a project starts here". */
const MANIFEST =
  /(^|\/)(package\.json|pnpm-workspace\.yaml|composer\.json|Cargo\.toml|go\.mod|pom\.xml|(build|settings)\.gradle(\.kts)?|pyproject\.toml|Gemfile)$|(^|\/)\.github\/workflows\//;

/**
 * The files a Markdown document links to, relative to itself. Links inside a code block or a
 * code span are examples of what a skill writes, not something its reader is sent to.
 */
const linked = (file: string) =>
  [
    ...readFileSync(file, 'utf8')
      .replace(/^(`{3,}|~{3,})[\s\S]*?^\1[ \t]*$/gm, '')
      .replace(/`[^`\n]*`/g, '')
      .matchAll(/\]\(([^)#\s]+)(?:#[^)]*)?\)/g)
  ]
    .map((match) => match[1] as string)
    .filter(
      (target) =>
        !/^[a-z]+:/i.test(target) &&
        !target.startsWith('/') &&
        !/[…<{]/.test(target)
    );

const skills = discoverSkills(paths(ROOT));
const dirs: string[] = [];
after(() => {
  for (const dir of dirs) rmSync(dir, { recursive: true, force: true });
});

/** Everything that is wrong with an installation of all skills under `installed`. */
function problems(installed: string): string[] {
  const found: string[] = [];
  const present = existsSync(installed) ? readdirSync(installed).sort() : [];
  const expected = skills.map((s) => s.name).sort();
  for (const name of expected)
    if (!present.includes(name)) found.push(`${name}: not installed`);
  for (const name of present)
    if (!expected.includes(name))
      found.push(`${name}: installed, and no skill of this repo`);
  for (const skill of skills) {
    const dir = join(installed, skill.name);
    if (!existsSync(dir)) continue;
    const source = join(ROOT, 'skills', skill.path);
    if (!existsSync(join(dir, 'SKILL.md'))) {
      found.push(`${skill.name}: no SKILL.md — the skill has no entry point`);
      continue;
    }
    for (const nested of nestedSkillMd(dir))
      found.push(`${skill.name}: a second SKILL.md at ${nested}`);
    // What the entry point and its reference send a reader to has to be there.
    for (const doc of documentNames.filter((d) => existsSync(join(dir, d))))
      for (const target of linked(join(dir, doc)))
        if (!existsSync(join(dir, dirname(doc), target)))
          found.push(
            `${skill.name}: ${doc} links to ${target}, which is not installed`
          );
    for (const f of walk(source).filter((file) => file.endsWith('.sh'))) {
      if (relative(source, f).startsWith('evals/')) continue;
      const copy = join(dir, relative(source, f));
      if (!existsSync(copy))
        found.push(`${skill.name}: ${relative(source, f)} is missing`);
      else if ((statSync(copy).mode & 0o111) !== (statSync(f).mode & 0o111))
        found.push(`${skill.name}: ${relative(source, f)} lost its mode`);
    }
    for (const f of walk(dir).map((file) => relative(dir, file)))
      if (MANIFEST.test(f)) found.push(`${skill.name}: a manifest at ${f}`);
  }
  return found;
}

/** The skill folders copied whole, one per name — what a copying installer makes. */
function copied(): string {
  const dir = mkdtempSync(join(tmpdir(), 'skills-copied-'));
  dirs.push(dir);
  for (const skill of skills)
    cpSync(join(ROOT, 'skills', skill.path), join(dir, skill.name), {
      recursive: true
    });
  return dir;
}

test('no skill carries a SKILL.md below its own root', () => {
  for (const skill of skills) {
    assert.deepEqual(
      nestedSkillMd(join(ROOT, 'skills', skill.path)),
      [],
      `skills/${skill.path} — rename a fixture to SKILL.md.fixture`
    );
  }
});

describe('one inventory for every installation', () => {
  test('the skill folders, copied whole, are a sound installation', () => {
    assert.deepEqual(problems(copied()), []);
  });

  test('the installed freshness inspector keeps independent copies without provenance unknown', () => {
    const installed = copied();
    const setup = join(installed, 'update-tituskirch-skills');
    const other = mkdtempSync(join(tmpdir(), 'skills-freshness-copy-'));
    dirs.push(other);
    cpSync(setup, other, { recursive: true });
    const out = spawnSync(
      'python3',
      [
        join(setup, 'templates', 'installation.py'),
        'freshness',
        '--loaded',
        join(setup, 'SKILL.md'),
        '--loaded',
        join(other, 'SKILL.md')
      ],
      { encoding: 'utf8' }
    );
    assert.equal(out.status, 0, out.stderr);
    const results = JSON.parse(out.stdout) as Array<{
      copy: string;
      status: string;
      mismatch: boolean;
    }>;
    assert.deepEqual(
      results.map(({ copy, status, mismatch }) => ({ copy, status, mismatch })),
      [
        { copy: realpathSync(setup), status: 'unknown', mismatch: false },
        { copy: realpathSync(other), status: 'unknown', mismatch: false }
      ]
    );
  });

  test('an installation broken on purpose is not', () => {
    const [first, second, third, fourth] = skills.map((s) => s.name) as [
      string,
      string,
      string,
      string
    ];
    // No entry point.
    const a = copied();
    rmSync(join(a, first, 'SKILL.md'));
    assert.deepEqual(problems(a), [
      `${first}: no SKILL.md — the skill has no entry point`
    ]);

    // An entry point that sends its reader to a file that is not there.
    const b = copied();
    const withReference = skills.find((s) =>
      existsSync(join(ROOT, 'skills', s.path, 'REFERENCE.md'))
    )?.name as string;
    rmSync(join(b, withReference, 'REFERENCE.md'));
    assert.match(
      problems(b).join('\n'),
      /links to REFERENCE\.md, which is not installed/
    );

    // A skill that was not installed at all, and a manifest that came along.
    const c = copied();
    rmSync(join(c, second), { recursive: true });
    cpSync(join(ROOT, 'package.json'), join(c, third, 'evals', 'package.json'));
    assert.deepEqual(problems(c).sort(), [
      `${second}: not installed`,
      `${third}: a manifest at evals/package.json`
    ]);

    // A script that lost its executable bit — where a skill ships one that has it.
    const executable = skills
      .flatMap((s) =>
        walk(join(ROOT, 'skills', s.path))
          .filter((f) => f.endsWith('.sh') && (statSync(f).mode & 0o111) !== 0)
          .map(
            (f) => [s.name, relative(join(ROOT, 'skills', s.path), f)] as const
          )
      )
      .find(([, file]) => !file.startsWith('evals/'));
    if (executable) {
      const d = copied();
      spawnSync('chmod', ['-x', join(d, executable[0], executable[1])]);
      assert.deepEqual(problems(d), [
        `${executable[0]}: ${executable[1]} lost its mode`
      ]);
    }
    assert.ok(fourth);
  });

  const cli = spawnSync('skills', ['--version'], { encoding: 'utf8' });
  test(
    'the README installer lands exactly that',
    { skip: cli.status !== 0 && 'the skills CLI is not installed' },
    () => {
      const project = mkdtempSync(join(tmpdir(), 'skills-install-'));
      dirs.push(project);
      spawnSync('git', ['init', '-q'], { cwd: project });
      const out = spawnSync(
        'skills',
        ['add', ROOT, '--skill', '*', '--agent', 'codex', '--copy', '-y'],
        { cwd: project, encoding: 'utf8', timeout: 120_000 }
      );
      assert.equal(out.status, 0, out.stdout + out.stderr);
      const installed = join(project, '.agents', 'skills');
      assert.ok(existsSync(installed), `nothing installed under ${installed}`);
      assert.deepEqual(problems(installed), []);
    }
  );
});
